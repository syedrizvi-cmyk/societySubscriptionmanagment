const pool = require("../config/db");
const subscriptionQueries = require("../queries/subscriptionQueries");
const { ALLOWED_FLAT_TYPES } = require("../constants/flatTypes");
const { createSubscriptionBreakdownVersion, defaultBreakdown } = require("../services/history");

function isValidDate(value) {
  return !Number.isNaN(Date.parse(value));
}

function isFirstDayOfMonth(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.getUTCDate() === 1;
}

function toDateOnlyString(value) {
  if (!value) return null;
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

async function listPlans(req, res) {
  const result = await pool.query(subscriptionQueries.getPlans);
  res.json(result.rows);
}

async function hasBillsInRange(client, flatType, effectiveFrom, effectiveTo, excludePlanId = null) {
  const params = [flatType, effectiveFrom, effectiveTo];
  let excludeClause = "";
  if (excludePlanId !== null) {
    params.push(excludePlanId);
    excludeClause = ` AND sp.id <> $4`;
  }

  const result = await client.query(
    `SELECT mr.id
     FROM monthly_records mr
     JOIN flats f ON f.id = mr.flat_id
     JOIN subscription_plans sp
       ON sp.flat_type = f.flat_type
      AND MAKE_DATE(mr.year, mr.month, 1) >= sp.effective_from
      AND (sp.effective_to IS NULL OR MAKE_DATE(mr.year, mr.month, 1) <= sp.effective_to)
     WHERE f.flat_type = $1
       AND MAKE_DATE(mr.year, mr.month, 1) >= DATE_TRUNC('month', $2::date)::date
       AND ($3::date IS NULL OR MAKE_DATE(mr.year, mr.month, 1) <= $3::date)
       ${excludeClause}
     LIMIT 1`,
    params
  );
  return Boolean(result.rows[0]);
}

async function updatePlan(req, res) {
  const { flat_type, monthly_amount, effective_from, effective_to, breakdown, notification_snapshot, report_snapshot } = req.body;
  const amount = Number(monthly_amount);
  if (!flat_type || !effective_from || !Number.isFinite(amount)) {
    return res.status(400).json({ error: "Missing fields" });
  }
  if (!ALLOWED_FLAT_TYPES.includes(flat_type)) {
    return res.status(400).json({ error: `flat_type must be one of: ${ALLOWED_FLAT_TYPES.join(", ")}` });
  }
  if (amount <= 0) {
    return res.status(400).json({ error: "monthly_amount must be greater than 0" });
  }
  if (!isValidDate(effective_from)) {
    return res.status(400).json({ error: "effective_from must be a valid date" });
  }
  if (!isFirstDayOfMonth(effective_from)) {
    return res.status(400).json({ error: "effective_from must be the first day of a month" });
  }
  if (effective_to && !isValidDate(effective_to)) {
    return res.status(400).json({ error: "effective_to must be a valid date" });
  }
  if (effective_to && toDateOnlyString(effective_to) < toDateOnlyString(effective_from)) {
    return res.status(400).json({ error: "effective_to must be on or after effective_from" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [flat_type]);

    const societyDateConflict = await client.query(
      `SELECT s.id, s.created_on
       FROM flats f
       JOIN societies s ON s.id = f.society_id
       WHERE f.flat_type = $1
         AND f.deleted_at IS NULL
         AND s.created_on > $2::date
       ORDER BY s.created_on DESC
       LIMIT 1`,
      [flat_type, effective_from]
    );
    if (societyDateConflict.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Subscription effective date cannot be before the society creation date" });
    }

    const nextPlanRes = await client.query(
      `SELECT * FROM subscription_plans
       WHERE flat_type = $1 AND effective_from > $2::date
       ORDER BY effective_from ASC
       LIMIT 1`,
      [flat_type, effective_from]
    );
    const nextPlan = nextPlanRes.rows[0] || null;
    const exactPlanRes = await client.query(
      `SELECT * FROM subscription_plans
       WHERE flat_type = $1 AND effective_from = $2::date
       LIMIT 1`,
      [flat_type, effective_from]
    );
    const exactPlan = exactPlanRes.rows[0] || null;
    if (exactPlan) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: exactPlan.effective_to === null
          ? "New subscription must start after the current active subscription"
          : "A subscription already covers part of this date range"
      });
    }

    const requestedEffectiveTo = effective_to ? toDateOnlyString(effective_to) : null;
    if (nextPlan && requestedEffectiveTo && requestedEffectiveTo >= toDateOnlyString(nextPlan.effective_from)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "effective_to must be before the next subscription starts" });
    }

    const computedEffectiveTo = requestedEffectiveTo || (nextPlan
      ? toDateOnlyString(new Date(new Date(`${toDateOnlyString(nextPlan.effective_from)}T00:00:00.000Z`).getTime() - 86400000))
      : null);

    if (!nextPlan) {
      await client.query(subscriptionQueries.closeActivePlan, [effective_from, flat_type]);
    }

    const overlap = await client.query(
      `SELECT id FROM subscription_plans
       WHERE flat_type = $1
         AND daterange(
           effective_from,
           COALESCE(effective_to + 1, 'infinity'::date),
           '[)'
         ) && daterange(
           $2::date,
           COALESCE($3::date + 1, 'infinity'::date),
           '[)'
         )
       LIMIT 1`,
      [flat_type, effective_from, computedEffectiveTo]
    );
    if (overlap.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "A subscription already covers part of this date range" });
    }

    const existingBills = await client.query(
      `SELECT mr.id
       FROM monthly_records mr
       JOIN flats f ON f.id = mr.flat_id
       WHERE f.flat_type = $1
         AND MAKE_DATE(mr.year, mr.month, 1) >= DATE_TRUNC('month', $2::date)::date
         AND ($3::date IS NULL OR MAKE_DATE(mr.year, mr.month, 1) <= $3::date)
       LIMIT 1`,
      [flat_type, effective_from, computedEffectiveTo]
    );
    if (existingBills.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Bills already exist in this subscription date range" });
    }

    const result = await client.query(subscriptionQueries.insertPlan, [flat_type, amount, effective_from, computedEffectiveTo]);
    await createSubscriptionBreakdownVersion(client, {
      subscriptionPlanId: result.rows[0].id,
      breakdown: Array.isArray(breakdown) && breakdown.length ? breakdown : defaultBreakdown(flat_type, amount),
      notificationSnapshot: notification_snapshot || null,
      reportSnapshot: report_snapshot || null,
      createdByUserId: req.user?.id || null
    });
    await client.query("COMMIT");
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "A subscription with this effective date already exists" });
    }
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function editPlan(req, res) {
  const planId = Number(req.params.id);
  if (!Number.isInteger(planId) || planId <= 0) {
    return res.status(400).json({ error: "Invalid subscription id" });
  }

  const { flat_type, monthly_amount, effective_from, effective_to, breakdown, notification_snapshot, report_snapshot } = req.body;
  const amount = Number(monthly_amount);
  if (!effective_from || !Number.isFinite(amount)) {
    return res.status(400).json({ error: "Missing fields" });
  }
  if (!isValidDate(effective_from)) {
    return res.status(400).json({ error: "effective_from must be a valid date" });
  }
  if (!isFirstDayOfMonth(effective_from)) {
    return res.status(400).json({ error: "effective_from must be the first day of a month" });
  }
  if (amount <= 0) {
    return res.status(400).json({ error: "monthly_amount must be greater than 0" });
  }
  if (effective_to && !isValidDate(effective_to)) {
    return res.status(400).json({ error: "effective_to must be a valid date" });
  }
  if (effective_to && toDateOnlyString(effective_to) < toDateOnlyString(effective_from)) {
    return res.status(400).json({ error: "effective_to must be on or after effective_from" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existingRes = await client.query(`${subscriptionQueries.getPlanById} FOR UPDATE`, [planId]);
    const existingPlan = existingRes.rows[0];
    if (!existingPlan) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Subscription not found" });
    }

    if (flat_type && flat_type !== existingPlan.flat_type) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "flat_type cannot be changed for an existing subscription" });
    }

    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [existingPlan.flat_type]);

    const normalizedEffectiveTo = effective_to ? toDateOnlyString(effective_to) : null;
    const overlap = await client.query(
      `SELECT id FROM subscription_plans
       WHERE flat_type = $1
         AND id <> $4
         AND daterange(
           effective_from,
           COALESCE(effective_to + 1, 'infinity'::date),
           '[)'
         ) && daterange(
           $2::date,
           COALESCE($3::date + 1, 'infinity'::date),
           '[)'
         )
       LIMIT 1`,
      [existingPlan.flat_type, effective_from, normalizedEffectiveTo, planId]
    );
    if (overlap.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "A subscription already covers part of this date range" });
    }

    const currentRangeHasBills = await hasBillsInRange(
      client,
      existingPlan.flat_type,
      existingPlan.effective_from,
      existingPlan.effective_to,
      planId
    );
    const requestedRangeHasBills = await hasBillsInRange(
      client,
      existingPlan.flat_type,
      effective_from,
      normalizedEffectiveTo,
      planId
    );
    if (currentRangeHasBills || requestedRangeHasBills) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Bills already exist in this subscription date range" });
    }

    const result = await client.query(subscriptionQueries.updatePlanById, [
      amount,
      effective_from,
      normalizedEffectiveTo,
      planId
    ]);
    await createSubscriptionBreakdownVersion(client, {
      subscriptionPlanId: planId,
      breakdown: Array.isArray(breakdown) && breakdown.length ? breakdown : defaultBreakdown(existingPlan.flat_type, amount),
      notificationSnapshot: notification_snapshot || null,
      reportSnapshot: report_snapshot || null,
      createdByUserId: req.user?.id || null
    });
    await client.query("COMMIT");
    res.json(result.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { listPlans, updatePlan, editPlan };
