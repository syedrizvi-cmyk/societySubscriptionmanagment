module.exports = {
  findByEmail: `SELECT * FROM users WHERE email = $1`,
  findById: `SELECT * FROM users WHERE id = $1`,
  updateProfile: `UPDATE users SET name=$1, email=$2, phone=$3 WHERE id=$4
    RETURNING id, name, email, role, phone, flat_id`
};
