const pool = require("../config/db");
const monthlyQueries = require("../queries/monthlyQueries");
const subscriptionQueries = require("../queries/subscriptionQueries");

function isValidBillingPeriod(month, year) {
  const parsedMonth = Number(month);
  const parsedYear = Number(year);
  return Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
    && Number.isInteger(parsedYear) && parsedYear >= 2000;
}

function getBillingPeriodDate(month, year) {
  return new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00.000Z`);
}

async function getFlatEffectiveStartDate(client, flatId, fallbackCreatedAt) {
  const result = await client.query(
    `SELECT MIN(start_date)::date AS effective_start
     FROM (
       SELECT starts_on AS start_date FROM flat_society_assignments WHERE flat_id = $1
       UNION ALL
       SELECT starts_on AS start_date FROM flat_ownership_history WHERE flat_id = $1
       UNION ALL
       SELECT starts_on AS start_date FROM flat_resident_assignments WHERE flat_id = $1
    ) dates`,
    [flatId]
  );
  if (result.rows[0]?.effective_start) {
    return result.rows[0].effective_start;
  }
  if (!fallbackCreatedAt) {
    return null;
  }
  if (fallbackCreatedAt instanceof Date) {
    return fallbackCreatedAt.toISOString().slice(0, 10);
  }
  return String(fallbackCreatedAt).slice(0, 10);
}

async function listMonthlyRecords(req, res) {
  const { month, year } = req.query;
  if (!month || !year) return res.status(400).json({ error: "month and year required" });
  if (!isValidBillingPeriod(month, year)) {
    return res.status(400).json({ error: "Invalid billing period" });
  }

  const billingDate = getBillingPeriodDate(month, year);
  const client = await pool.connect();
  try {
    const flatsRes = await client.query(
      `SELECT f.id, f.flat_number, f.owner_name, f.email, f.phone, f.flat_type, f.created_at,
              EXISTS(SELECT 1 FROM users u WHERE u.flat_id = f.id AND u.role = 'resident') AS has_resident,
              COALESCE((
                SELECT u.name FROM users u WHERE u.flat_id = f.id AND u.role = 'resident' LIMIT 1
              ), '') AS resident_name,
              COALESCE((
                SELECT u.email FROM users u WHERE u.flat_id = f.id AND u.role = 'resident' LIMIT 1
              ), '') AS resident_email
       FROM flats f
       WHERE f.is_active = true AND f.deleted_at IS NULL
       ORDER BY f.flat_number`
    );
    const recordsRes = await client.query(monthlyQueries.getRecordsByMonth, [month, year]);
    const recordsByFlatId = new Map(recordsRes.rows.map((row) => [Number(row.flat_id), row]));
    const planCache = new Map();

    const rows = [];
    for (const flat of flatsRes.rows) {
      const effectiveStart = await getFlatEffectiveStartDate(client, flat.id, flat.created_at);
      const startDate = effectiveStart ? new Date(`${String(effectiveStart).slice(0, 10)}T00:00:00.000Z`) : null;
      const existingRecord = recordsByFlatId.get(Number(flat.id)) || null;
      const planKey = `${flat.flat_type || "missing"}-${year}-${month}`;
      let plan = null;

      if (flat.flat_type) {
        if (!planCache.has(planKey)) {
          const planRes = await client.query(subscriptionQueries.getPlanForMonth, [flat.flat_type, `${year}-${String(month).padStart(2, "0")}-01`]);
          planCache.set(planKey, planRes.rows[0] || null);
        }
        plan = planCache.get(planKey);
      }

      let derivedStatus = existingRecord?.status || "PENDING";
      let derivedReason = "";
      let actionable = true;
      let amount = existingRecord ? Number(existingRecord.amount) : Number(plan?.monthly_amount || 0);

      if (startDate && startDate > billingDate) {
        derivedStatus = "NOT_STARTED";
        derivedReason = "Flat became billable after this month";
        actionable = false;
      } else if (!flat.flat_type) {
        derivedStatus = "MISSING_PLAN";
        derivedReason = "Flat type missing";
        actionable = false;
      } else if (!flat.owner_name && !flat.has_resident) {
        derivedStatus = "NOT_BILLABLE";
        derivedReason = "Owner or resident details missing";
        actionable = false;
      } else if (!plan) {
        derivedStatus = "MISSING_PLAN";
        derivedReason = "No subscription plan for this month";
        actionable = false;
      } else if (existingRecord?.status === "PAID") {
        derivedStatus = "PAID";
        actionable = false;
      } else {
        derivedStatus = "PENDING";
      }

      rows.push({
        id: existingRecord?.id || null,
        flat_id: flat.id,
        flat_number: flat.flat_number,
        owner_name: flat.owner_name,
        resident_name: existingRecord?.resident_name || flat.resident_name,
        resident_email: existingRecord?.resident_email || flat.resident_email,
        amount,
        status: derivedStatus,
        payment_mode: existingRecord?.payment_mode || null,
        payment_date: existingRecord?.payment_date || null,
        paid_amount: Number(existingRecord?.paid_amount || 0),
        source: existingRecord ? "record" : "derived",
        reason: derivedReason,
        can_mark_paid: actionable
      });
    }

    res.json(rows);
  } finally {
    client.release();
  }
}

async function generateMonthlyRecords(req, res) {
  const { month, year } = req.body;
  if (!month || !year) return res.status(400).json({ error: "month and year required" });
  if (!isValidBillingPeriod(month, year)) {
    return res.status(400).json({ error: "Invalid billing period" });
  }

  const billingDate = getBillingPeriodDate(month, year);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1, $2)", [Number(year), Number(month)]);

    const flats = await client.query(
      `SELECT f.*,
              EXISTS(SELECT 1 FROM users u WHERE u.flat_id = f.id AND u.role = 'resident') AS has_resident
       FROM flats f
      WHERE f.is_active = true AND f.deleted_at IS NULL
      ORDER BY f.id`
    );
    const existingRecords = await client.query(
      "SELECT flat_id FROM monthly_records WHERE month = $1 AND year = $2",
      [month, year]
    );
    const existingFlatIds = new Set(existingRecords.rows.map((row) => Number(row.flat_id)));
    const activeFlatIds = flats.rows.map((flat) => Number(flat.id));
    const missingActiveFlatIds = activeFlatIds.filter((flatId) => !existingFlatIds.has(flatId));

    if (missingActiveFlatIds.length === 0 && existingFlatIds.size > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Bills already exist for this month" });
    }

    // Allow current month
    const currentMonthEnd = new Date();
    currentMonthEnd.setUTCDate(1);
    currentMonthEnd.setUTCHours(23, 59, 59, 999);
    currentMonthEnd.setUTCMonth(currentMonthEnd.getUTCMonth());
    if (existingFlatIds.size > 0 && billingDate > currentMonthEnd) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Bills already exist for this month" });
    }
    if (billingDate > currentMonthEnd) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Cannot generate bills for future months" });
    }

    let created = 0;
    const skipped = [];

    for (const flat of flats.rows) {
      if (existingFlatIds.has(Number(flat.id))) {
        continue;
      }

      if (!flat.flat_type) {
        skipped.push({ flat_id: flat.id, flat_number: flat.flat_number, reason: "missing_flat_type" });
        continue;
      }

      // Simplified - fallback to flat.created_at if no history
      const effectiveStart = await getFlatEffectiveStartDate(client, flat.id, flat.created_at);
      if (effectiveStart && new Date(`${effectiveStart}T00:00:00.000Z`) > billingDate) {
        skipped.push({ flat_id: flat.id, flat_number: flat.flat_number, reason: "created_after_billing_period" });
        continue;
      }

      // Flat has owner or resident
      if (!flat.owner_name && !flat.has_resident) {
        skipped.push({ flat_id: flat.id, flat_number: flat.flat_number, reason: "missing_owner_resident" });
        continue;
      }

      const plan = await client.query(subscriptionQueries.getPlanForMonth, [flat.flat_type, `${year}-${String(month).padStart(2, "0")}-01`]);
      if (!plan.rows[0]) {
        skipped.push({ flat_id: flat.id, flat_number: flat.flat_number, reason: "missing_subscription_plan" });
        continue;
      }
      const amount = plan.rows[0].monthly_amount;

      const record = await client.query(monthlyQueries.insertRecord, [flat.id, month, year, amount]);
      if (record.rows[0]) {
        created += 1;
      }
    }

    await client.query("COMMIT");
    res.status(201).json({ created, skipped_count: skipped.length, skipped });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function markPaid(req, res) {
  const { payment_mode } = req.body;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const recordRes = await client.query("SELECT * FROM monthly_records WHERE id = $1 FOR UPDATE", [req.params.id]);
    const record = recordRes.rows[0];
    if (!record) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Not found" });
    }
    if (record.status === "PAID") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Already paid" });
    }

    const paymentTotals = await client.query(
      "SELECT COALESCE(SUM(amount), 0) AS paid_amount FROM payments WHERE flat_id = $1 AND month = $2 AND year = $3",
      [record.flat_id, record.month, record.year]
    );
    if (Number(paymentTotals.rows[0].paid_amount) > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Payment records already exist for this bill" });
    }

    await client.query(
      "INSERT INTO payments (flat_id, month, year, amount, payment_mode, transaction_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        record.flat_id,
        record.month,
        record.year,
        record.amount,
        payment_mode || "CASH",
        `ADMIN-MARK-PAID-${record.id}-${Date.now()}`
      ]
    );
    const result = await client.query(monthlyQueries.markPaid, [payment_mode || "CASH", req.params.id]);
    await client.query("COMMIT");
    res.json(result.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function generatePendingBills(req, res) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    
    // Get active flats
    const flats = await client.query(`
      SELECT f.*, 
      MIN(COALESCE((
        SELECT starts_on FROM flat_society_assignments WHERE flat_id = f.id
        UNION ALL SELECT starts_on FROM flat_ownership_history WHERE flat_id = f.id
        UNION ALL SELECT starts_on FROM flat_resident_assignments WHERE flat_id = f.id
        ORDER BY 1 LIMIT 1
      ), f.created_at))::date AS effective_start
      FROM flats f 
      WHERE f.is_active = true AND f.deleted_at IS NULL
      GROUP BY f.id
    `);
    
    let totalGenerated = 0;
    const results = [];
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    
    for (const flat of flats.rows) {
      const startDate = new Date(flat.effective_start);
      const endDate = new Date(now.getFullYear(), now.getMonth(), 0); // Last day previous month
      
      let current = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
      
      while (current <= endDate) {
        const month = current.getMonth() + 1;
        const year = current.getFullYear();
        
        // Check if record exists
        const existing = await client.query(monthlyQueries.getRecordByFlatMonth, [flat.id, month, year]);
        if (existing.rows[0]) {
          current.setMonth(current.getMonth() + 1);
          continue;
        }
        
        // Reuse generate logic for this flat/month
        const billingDate = getBillingPeriodDate(month, year);
        if (billingDate >= now) {
          break; // Future months skip
        }
        
        const plan = await client.query(subscriptionQueries.getPlanForMonth, [flat.flat_type, `${year}-${String(month).padStart(2, '0')}-01`]);
        if (!plan.rows[0]) {
          results.push({flat_id: flat.id, month, year, skipped: 'missing_plan'});
          current.setMonth(current.getMonth() + 1);
          continue;
        }
        
        const amount = plan.rows[0].monthly_amount;
        const record = await client.query(monthlyQueries.insertRecord, [flat.id, month, year, amount]);
        if (record.rows[0]) {
          totalGenerated++;
          results.push({flat_id: flat.id, month, year, generated: true});
        }
        
        current.setMonth(current.getMonth() + 1);
      }
    }
    
    await client.query("COMMIT");
    res.json({ totalGenerated, results });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { listMonthlyRecords, generateMonthlyRecords, markPaid, generatePendingBills };
