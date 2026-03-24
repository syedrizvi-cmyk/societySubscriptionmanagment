module.exports = {
  insertPayment: `INSERT INTO payments (flat_id, month, year, amount, payment_mode, transaction_id)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
  getPaymentByTxn: `SELECT * FROM payments WHERE transaction_id = $1`,
  getPaymentReceipt: `SELECT * FROM payments WHERE id = $1`,
  getPaymentsByFlat: `SELECT * FROM payments WHERE flat_id = $1 ORDER BY created_at DESC`
};
