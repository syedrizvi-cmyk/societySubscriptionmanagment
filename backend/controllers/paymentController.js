const pool = require("../config/db");
const paymentQueries = require("../queries/paymentQueries");
const monthlyQueries = require("../queries/monthlyQueries");
const subscriptionQueries = require("../queries/subscriptionQueries");
const { createOrder, verifyPaymentSignature, verifyWebhookSignature } = require("../services/razorpay");

async function getResidentFlatId(userId) {
  const userRes = await pool.query("SELECT flat_id FROM users WHERE id = $1 AND role = 'resident'", [userId]);
  return userRes.rows[0]?.flat_id || null;
}

async function lockBillAndValidatePayment(client, flatId, month, year) {
  const recordRes = await client.query(
    "SELECT * FROM monthly_records WHERE flat_id = $1 AND month = $2 AND year = $3 FOR UPDATE",
    [flatId, month, year]
  );
  const record = recordRes.rows[0];
  if (!record) {
    return { error: { status: 404, body: { error: "Monthly record missing" } } };
  }

  const paymentsRes = await client.query(
    "SELECT COALESCE(SUM(amount), 0) AS paid_amount FROM payments WHERE flat_id = $1 AND month = $2 AND year = $3",
    [flatId, month, year]
  );
  const paidAmount = Number(paymentsRes.rows[0].paid_amount);
  if (record.status === "PAID" || paidAmount >= Number(record.amount)) {
    return { error: { status: 409, body: { error: "Already paid" } } };
  }

  return { record, paidAmount };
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

async function ensureManualPaymentBill(client, flatId, month, year) {
  const existing = await client.query(monthlyQueries.getRecordByFlatMonth, [flatId, month, year]);
  if (existing.rows[0]) {
    return { record: existing.rows[0] };
  }

  const billingDate = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00.000Z`);
  const currentMonthStart = new Date();
  currentMonthStart.setUTCDate(1);
  currentMonthStart.setUTCHours(0, 0, 0, 0);
  if (billingDate > currentMonthStart) {
    return { error: "Cannot create a manual payment for a future month" };
  }

  const flatRes = await client.query(
    `SELECT id, flat_number, flat_type, owner_name, created_at, deleted_at, is_active,
            EXISTS(SELECT 1 FROM users u WHERE u.flat_id = flats.id AND u.role = 'resident') AS has_resident
     FROM flats
     WHERE id = $1`,
    [flatId]
  );
  const flat = flatRes.rows[0];
  if (!flat || flat.deleted_at || flat.is_active === false) {
    return { error: "Selected flat is inactive or missing" };
  }
  if (!flat.flat_type) {
    return { error: "Selected flat has no flat type" };
  }

  const effectiveStart = await getFlatEffectiveStartDate(client, flatId, flat.created_at);
  if (effectiveStart && new Date(`${effectiveStart}T00:00:00.000Z`) > billingDate) {
    return { error: "Selected month is before this flat became billable" };
  }

  const planDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const planRes = await client.query(subscriptionQueries.getPlanForMonth, [flat.flat_type, planDate]);
  if (!planRes.rows[0]) {
    return { error: `No subscription plan found for ${flat.flat_type} in ${String(month).padStart(2, "0")}/${year}` };
  }

  const inserted = await client.query(monthlyQueries.insertRecord, [flatId, month, year, planRes.rows[0].monthly_amount]);
  if (!inserted.rows[0]) {
    const created = await client.query(monthlyQueries.getRecordByFlatMonth, [flatId, month, year]);
    if (created.rows[0]) {
      return { record: created.rows[0] };
    }
    return { error: "Monthly bill could not be created" };
  }
  return { record: inserted.rows[0] };
}

async function manualPayment(req, res) {
  const { flat_id, month, year, amount, payment_mode } = req.body;
  if (!flat_id || !month || !year) {
    return res.status(400).json({ error: "Missing fields" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ensuredBill = await ensureManualPaymentBill(client, Number(flat_id), Number(month), Number(year));
    if (ensuredBill.error) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: ensuredBill.error });
    }

    const validation = await lockBillAndValidatePayment(client, flat_id, month, year);
    if (validation.error) {
      await client.query("ROLLBACK");
      return res.status(validation.error.status).json(validation.error.body);
    }
    const { record, paidAmount } = validation;

    const remaining = Number(record.amount) - paidAmount;
    const paymentAmount = amount === undefined || amount === null || amount === ""
      ? remaining
      : Number(amount);

    if (!Number.isFinite(paymentAmount)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "amount must be a valid number" });
    }
    if (paymentAmount <= 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "amount must be greater than 0" });
    }
    if (remaining <= 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Payment records already cover this bill" });
    }
    if (paymentAmount > remaining) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: `Payment exceeds remaining balance of ${remaining}` });
    }
    if (paymentAmount < remaining) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: `Partial payment is not supported. Remaining balance is ${remaining}` });
    }

    const payment = await client.query(paymentQueries.insertPayment, [flat_id, month, year, paymentAmount, payment_mode || "CASH", `MANUAL-${Date.now()}`]);
    await client.query(monthlyQueries.markPaid, [payment_mode || "CASH", record.id]);
    await client.query("COMMIT");

    res.status(201).json(payment.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function createRazorpayOrder(req, res) {
  const { month, year } = req.body;
  if (!month || !year) return res.status(400).json({ error: "Missing fields" });

  const flatId = await getResidentFlatId(req.user.id);
  if (!flatId) return res.status(400).json({ error: "Resident is not assigned to a flat" });

  const record = await pool.query(monthlyQueries.getRecordByFlatMonth, [flatId, month, year]);
  if (!record.rows[0]) return res.status(404).json({ error: "Monthly record missing" });
  const paidAmountRes = await pool.query(
    "SELECT COALESCE(SUM(amount), 0) AS paid_amount FROM payments WHERE flat_id = $1 AND month = $2 AND year = $3",
    [flatId, month, year]
  );
  if (record.rows[0].status === "PAID" || Number(paidAmountRes.rows[0].paid_amount) >= Number(record.rows[0].amount)) {
    return res.status(409).json({ error: "Already paid" });
  }

  const amount = record.rows[0].amount;
  const order = await createOrder({
    amount,
    receipt: `${flatId}-${month}-${year}`,
    notes: { flat_id: flatId, month, year }
  });
  res.json({ order });
}

async function verifyRazorpayPayment(req, res) {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, month, year } = req.body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !month || !year) {
    return res.status(400).json({ error: "Missing signature data" });
  }

  const flatId = await getResidentFlatId(req.user.id);
  if (!flatId) return res.status(400).json({ error: "Resident is not assigned to a flat" });

  const ok = verifyPaymentSignature({
    order_id: razorpay_order_id,
    payment_id: razorpay_payment_id,
    signature: razorpay_signature
  });
  if (!ok) return res.status(400).json({ error: "Invalid signature" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(paymentQueries.getPaymentByTxn, [razorpay_payment_id]);
    if (existing.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Duplicate payment" });
    }

    const validation = await lockBillAndValidatePayment(client, flatId, month, year);
    if (validation.error) {
      await client.query("ROLLBACK");
      return res.status(validation.error.status).json(validation.error.body);
    }

    const payment = await client.query(paymentQueries.insertPayment, [
      flatId,
      month,
      year,
      validation.record.amount,
      "ONLINE",
      razorpay_payment_id
    ]);
    await client.query(monthlyQueries.markPaid, ["ONLINE", validation.record.id]);
    await client.query("COMMIT");

    res.json(payment.rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Duplicate payment" });
    }
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Razorpay webhook for async updates
async function razorpayWebhook(req, res) {
  const signature = req.headers["x-razorpay-signature"];
  const rawBody = req.rawBody;

  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.status(400).json({ error: "Invalid webhook signature" });
  }

  const event = req.body.event;
  if (event === "payment.captured") {
    const paymentEntity = req.body.payload.payment.entity;
    const txnId = paymentEntity.id;

    const existing = await pool.query(paymentQueries.getPaymentByTxn, [txnId]);
    if (!existing.rows[0]) {
      const notes = paymentEntity.notes || {};
      const flat_id = notes.flat_id;
      const month = notes.month;
      const year = notes.year;
      const amount = paymentEntity.amount / 100;

      if (flat_id && month && year) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const validation = await lockBillAndValidatePayment(client, flat_id, month, year);
          if (!validation.error) {
            await client.query(paymentQueries.insertPayment, [flat_id, month, year, amount, "ONLINE", txnId]);
            await client.query(monthlyQueries.markPaid, ["ONLINE", validation.record.id]);
          }
          await client.query("COMMIT");
        } catch (err) {
          await client.query("ROLLBACK");
          if (err.code !== "23505") {
            throw err;
          }
        } finally {
          client.release();
        }
      }
    }
  }

  res.json({ received: true });
}

module.exports = { manualPayment, createRazorpayOrder, verifyRazorpayPayment, razorpayWebhook };
