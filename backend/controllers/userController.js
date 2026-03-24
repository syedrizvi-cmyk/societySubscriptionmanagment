const pool = require("../config/db");
const userQueries = require("../queries/userQueries");
const paymentQueries = require("../queries/paymentQueries");
const bcrypt = require("bcryptjs");

function currentBillingPeriod() {
  const now = new Date();
  return {
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear()
  };
}

async function userDashboard(req, res) {
  const userId = req.user.id;
  const userRes = await pool.query(
    "SELECT id, name, email, role, phone, flat_id FROM users WHERE id = $1",
    [userId]
  );
  const user = userRes.rows[0];

  const flat = user?.flat_id
    ? (await pool.query("SELECT id, flat_number, flat_type, owner_name, email, phone FROM flats WHERE id = $1", [user.flat_id])).rows[0]
    : null;

  const pending = user?.flat_id
    ? await pool.query(
        "SELECT COUNT(*) AS count, COALESCE(SUM(amount),0) AS total FROM monthly_records WHERE flat_id=$1 AND status='PENDING'",
        [user.flat_id]
      )
    : { rows: [{ count: "0", total: "0" }] };

  const paid = user?.flat_id
    ? await pool.query(
        "SELECT COUNT(*) AS count, COALESCE(SUM(amount),0) AS total FROM monthly_records WHERE flat_id=$1 AND status='PAID'",
        [user.flat_id]
      )
    : { rows: [{ count: "0", total: "0" }] };

  const recentBills = user?.flat_id
    ? await pool.query(
        `SELECT mr.id, mr.month, mr.year, mr.amount, mr.status, mr.payment_mode, mr.payment_date,
                p.id AS payment_id, p.transaction_id, p.payment_mode AS payment_mode_paid, p.created_at AS payment_created_at
         FROM monthly_records mr
         LEFT JOIN payments p ON p.flat_id = mr.flat_id AND p.month = mr.month AND p.year = mr.year
         WHERE mr.flat_id=$1
         ORDER BY mr.year DESC, mr.month DESC
         LIMIT 6`,
        [user.flat_id]
      )
    : { rows: [] };

  const history = user?.flat_id ? await pool.query(paymentQueries.getPaymentsByFlat, [user.flat_id]) : { rows: [] };
  const { month: currentMonth, year: currentYear } = currentBillingPeriod();
  const currentBill = user?.flat_id
    ? await pool.query(
        `SELECT mr.id, mr.month, mr.year, mr.amount, mr.status, mr.payment_mode, mr.payment_date,
                p.id AS payment_id, p.transaction_id, p.payment_mode AS payment_mode_paid, p.created_at AS payment_created_at
         FROM monthly_records mr
         LEFT JOIN payments p ON p.flat_id = mr.flat_id AND p.month = mr.month AND p.year = mr.year
         WHERE mr.flat_id = $1 AND mr.month = $2 AND mr.year = $3
         LIMIT 1`,
        [user.flat_id, currentMonth, currentYear]
      )
    : { rows: [] };

  res.json({
    user,
    flat,
    pending: pending.rows[0],
    paid: paid.rows[0],
    currentMonth,
    currentYear,
    currentBill: currentBill.rows[0] || null,
    recentBills: recentBills.rows,
    history: history.rows
  });
}

async function subscriptionHistory(req, res) {
  const userId = req.user.id;
  const userRes = await pool.query(userQueries.findById, [userId]);
  const user = userRes.rows[0];
  if (!user?.flat_id) {
    return res.json([]);
  }

  const records = await pool.query(
    `SELECT mr.*, p.id AS payment_id, p.transaction_id, p.payment_mode AS payment_mode_paid, p.created_at AS payment_created_at
     FROM monthly_records mr
     LEFT JOIN payments p ON p.flat_id = mr.flat_id AND p.month = mr.month AND p.year = mr.year
     WHERE mr.flat_id=$1
     ORDER BY mr.year DESC, mr.month DESC`,
    [user.flat_id]
  );
  res.json(records.rows);
}

async function subscriptionDetail(req, res) {
  const userRes = await pool.query(userQueries.findById, [req.user.id]);
  const user = userRes.rows[0];
  if (!user?.flat_id) return res.status(400).json({ error: "Resident is not assigned to a flat" });

  const { year, month } = req.params;
  const result = await pool.query(
    `SELECT
       mr.*,
       f.flat_number,
       f.flat_type,
       f.owner_name,
       p.id AS payment_id,
       p.transaction_id,
       p.payment_mode AS payment_mode_paid,
       p.created_at AS payment_created_at
     FROM monthly_records mr
     JOIN flats f ON f.id = mr.flat_id
     LEFT JOIN payments p ON p.flat_id = mr.flat_id AND p.month = mr.month AND p.year = mr.year
     WHERE mr.flat_id = $1 AND mr.year = $2 AND mr.month = $3`,
    [user.flat_id, year, month]
  );

  const record = result.rows[0];
  if (!record) return res.status(404).json({ error: "Not found" });

  const breakdownVersionRes = await pool.query(
    `SELECT spbv.breakdown
     FROM subscription_plans sp
     JOIN subscription_plan_breakdown_versions spbv ON spbv.subscription_plan_id = sp.id
     WHERE sp.flat_type = $1
       AND sp.effective_from <= MAKE_DATE($2::int, $3::int, 1)
       AND (sp.effective_to IS NULL OR sp.effective_to >= MAKE_DATE($2::int, $3::int, 1))
     ORDER BY sp.effective_from DESC, spbv.version_no DESC
     LIMIT 1`,
    [record.flat_type, year, month]
  );

  const breakdown = Array.isArray(breakdownVersionRes.rows[0]?.breakdown) && breakdownVersionRes.rows[0].breakdown.length
    ? breakdownVersionRes.rows[0].breakdown.map((item) => ({
        label: item.label,
        amount: Number(item.amount || 0)
      }))
    : [
        {
          label: `Monthly maintenance for ${record.flat_type || "flat"}`,
          amount: Number(record.amount || 0)
        }
      ];

  res.json({
    summary: {
      month: Number(record.month),
      year: Number(record.year),
      flat_number: record.flat_number,
      flat_type: record.flat_type,
      owner_name: record.owner_name,
      status: record.status,
      amount: Number(record.amount || 0),
      payment_mode: record.payment_mode_paid || record.payment_mode || null,
      payment_date: record.payment_created_at || record.payment_date || null,
      payment_id: record.payment_id || null,
      transaction_id: record.transaction_id || null
    },
    breakdown,
    totals: {
      subtotal: breakdown.reduce((sum, item) => sum + item.amount, 0),
      total: breakdown.reduce((sum, item) => sum + item.amount, 0)
    }
  });
}

async function paymentReceipt(req, res) {
  const userRes = await pool.query(userQueries.findById, [req.user.id]);
  const user = userRes.rows[0];
  if (!user?.flat_id) return res.status(400).json({ error: "Resident is not assigned to a flat" });

  const result = await pool.query("SELECT * FROM payments WHERE id = $1 AND flat_id = $2", [req.params.id, user.flat_id]);
  if (!result.rows[0]) return res.status(404).json({ error: "Not found" });
  res.json(result.rows[0]);
}

async function updateProfile(req, res) {
  const existing = await pool.query(userQueries.findById, [req.user.id]);
  const current = existing.rows[0];
  const { name, email, phone } = req.body;
  const result = await pool.query(userQueries.updateProfile, [
    name ?? current.name,
    email ?? current.email,
    phone ?? current.phone,
    req.user.id
  ]);
  res.json(result.rows[0]);
}

async function changePassword(req, res) {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password) return res.status(400).json({ error: "Missing fields" });

  const userRes = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
  const user = userRes.rows[0];
  const ok = await bcrypt.compare(current_password, user.password || "");
  if (!ok) return res.status(401).json({ error: "Invalid password" });

  const hash = await bcrypt.hash(new_password, 10);
  await pool.query("UPDATE users SET password=$1 WHERE id=$2", [hash, req.user.id]);
  res.json({ updated: true });
}

module.exports = { userDashboard, subscriptionHistory, subscriptionDetail, paymentReceipt, updateProfile, changePassword };
