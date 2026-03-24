module.exports = {
getRecordsByMonth: `SELECT
      mr.*,
      f.flat_number,
      f.owner_name,
      COALESCE(u.name, '') AS resident_name,
      COALESCE(u.email, '') AS resident_email,
      COALESCE(SUM(p.amount), 0) AS paid_amount
    FROM monthly_records mr
    JOIN flats f ON f.id = mr.flat_id
    LEFT JOIN users u ON u.flat_id = f.id AND u.role = 'resident'
    LEFT JOIN payments p ON p.flat_id = mr.flat_id AND p.month = mr.month AND p.year = mr.year
    WHERE mr.month = $1 AND mr.year = $2
    GROUP BY mr.id, f.flat_number, f.owner_name, u.name, u.email
    ORDER BY f.flat_number`,
  getRecordByFlatMonth: `SELECT * FROM monthly_records WHERE flat_id=$1 AND month=$2 AND year=$3`,
  insertRecord: `INSERT INTO monthly_records (flat_id, month, year, amount, status)
    VALUES ($1,$2,$3,$4,'PENDING')
    ON CONFLICT (flat_id, month, year) DO NOTHING RETURNING *`,
  markPaid: `UPDATE monthly_records SET status='PAID', payment_mode=$1, payment_date=NOW() WHERE id=$2 RETURNING *`
};
