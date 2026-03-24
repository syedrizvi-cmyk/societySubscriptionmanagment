const pool = require("../config/db");
const userQueries = require("../queries/userQueries");
const bcrypt = require("bcryptjs");

function monthKey(date = new Date()) {
  return {
    month: date.getUTCMonth() + 1,
    year: date.getUTCFullYear()
  };
}

async function dashboardStats(req, res) {
  const { month: currentMonth, year: currentYear } = monthKey();
  const [
    totalFlats,
    totalCollected,
    pendingPayments,
    pendingAmount,
    pendingList,
    recentPayments,
    currentMonthCollected,
    currentMonthPending,
    paymentModes,
    monthlyTrend
  ] = await Promise.all([
    pool.query("SELECT COUNT(*) FROM flats WHERE is_active = true"),
    pool.query("SELECT COALESCE(SUM(amount),0) AS total FROM payments"),
    pool.query("SELECT COUNT(*) FROM monthly_records WHERE status = 'PENDING'"),
    pool.query("SELECT COALESCE(SUM(amount),0) AS total FROM monthly_records WHERE status = 'PENDING'"),
    pool.query(
      `SELECT mr.id, mr.month, mr.year, mr.amount, mr.status, f.flat_number, f.owner_name
       FROM monthly_records mr
       JOIN flats f ON f.id = mr.flat_id
       WHERE mr.status = 'PENDING'
       ORDER BY mr.year DESC, mr.month DESC
       LIMIT 10`
    ),
    pool.query(
      `SELECT p.id, p.month, p.year, p.amount, p.payment_mode, p.transaction_id, p.created_at, f.flat_number
       FROM payments p
       JOIN flats f ON f.id = p.flat_id
       ORDER BY p.created_at DESC
       LIMIT 10`
    ),
    pool.query(
      "SELECT COALESCE(SUM(amount),0) AS total FROM payments WHERE month = $1 AND year = $2",
      [currentMonth, currentYear]
    ),
    pool.query(
      "SELECT COUNT(*) AS bills, COALESCE(SUM(amount),0) AS total FROM monthly_records WHERE month = $1 AND year = $2 AND status = 'PENDING'",
      [currentMonth, currentYear]
    ),
    pool.query(
      `SELECT payment_mode, COALESCE(SUM(amount),0) AS total
       FROM payments
       GROUP BY payment_mode
       ORDER BY total DESC, payment_mode ASC`
    ),
    pool.query(
      `WITH month_series AS (
         SELECT generate_series(
           DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '5 months',
           DATE_TRUNC('month', CURRENT_DATE),
           INTERVAL '1 month'
         )::date AS month_start
       )
       SELECT
         EXTRACT(MONTH FROM ms.month_start)::int AS month,
         EXTRACT(YEAR FROM ms.month_start)::int AS year,
         TO_CHAR(ms.month_start, 'Mon YYYY') AS label,
         COALESCE(SUM(p.amount), 0) AS total_collected
       FROM month_series ms
       LEFT JOIN payments p
         ON p.year = EXTRACT(YEAR FROM ms.month_start)::int
        AND p.month = EXTRACT(MONTH FROM ms.month_start)::int
       GROUP BY ms.month_start
       ORDER BY ms.month_start`
    )
  ]);

  const totalPendingAmount = Number(pendingAmount.rows[0].total);
  const thisMonthCollected = Number(currentMonthCollected.rows[0].total);
  const thisMonthPendingAmount = Number(currentMonthPending.rows[0].total);
  const thisMonthBills = Number(currentMonthPending.rows[0].bills);
  const thisMonthExpected = thisMonthCollected + thisMonthPendingAmount;
  const collectionRate = thisMonthExpected > 0
    ? Math.round((thisMonthCollected / thisMonthExpected) * 100)
    : 100;

  res.json({
    totalFlats: Number(totalFlats.rows[0].count),
    totalCollected: Number(totalCollected.rows[0].total),
    pendingPayments: Number(pendingPayments.rows[0].count),
    pendingAmount: totalPendingAmount,
    currentMonth,
    currentYear,
    thisMonthCollected,
    thisMonthPendingAmount,
    thisMonthBills,
    collectionRate,
    paymentModeBreakdown: paymentModes.rows.map((row) => ({
      payment_mode: row.payment_mode || "UNKNOWN",
      total: Number(row.total)
    })),
    monthlyTrend: monthlyTrend.rows.map((row) => ({
      month: Number(row.month),
      year: Number(row.year),
      label: row.label,
      total_collected: Number(row.total_collected)
    })),
    pendingList: pendingList.rows,
    recentPayments: recentPayments.rows
  });
}

async function updateAdminProfile(req, res) {
  const existing = await pool.query("SELECT name, email, phone FROM users WHERE id = $1", [req.user.id]);
  const current = existing.rows[0];
  if (!current) return res.status(404).json({ error: "Admin not found" });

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
  if (!new_password) return res.status(400).json({ error: "Missing fields" });

  if (current_password) {
    const userRes = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
    const user = userRes.rows[0];
    const ok = await bcrypt.compare(current_password, user.password || "");
    if (!ok) return res.status(401).json({ error: "Invalid password" });
  }

  const hash = await bcrypt.hash(new_password, 10);
  await pool.query("UPDATE users SET password=$1 WHERE id=$2", [hash, req.user.id]);
  res.json({ updated: true });
}

module.exports = { dashboardStats, updateAdminProfile, changePassword };
