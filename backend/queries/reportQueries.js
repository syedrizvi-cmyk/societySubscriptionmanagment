module.exports = {
  monthlyReport: `SELECT
      $1::int AS month,
      $2::int AS year,
      SUM(amount) AS total_collected,
      COUNT(*) AS payments_count,
      SUM(amount) FILTER (WHERE payment_mode='CASH') AS cash_total,
      SUM(amount) FILTER (WHERE payment_mode='UPI') AS upi_total,
      SUM(amount) FILTER (WHERE payment_mode='BANK') AS bank_total,
      SUM(amount) FILTER (WHERE payment_mode='ONLINE') AS online_total
    FROM payments WHERE month=$1 AND year=$2`,
  yearlyReport: `SELECT month, SUM(amount) AS total_collected
    FROM payments WHERE year=$1 GROUP BY month ORDER BY month`
};
