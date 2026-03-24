module.exports = {
  insertFlat: `INSERT INTO flats (flat_number, owner_name, email, phone, flat_type)
    VALUES ($1,$2,$3,$4,$5) RETURNING *`,
  selectFlats: `SELECT f.*, u.id AS user_id, u.name AS user_name, u.email AS user_email
    FROM flats f
    LEFT JOIN users u ON u.flat_id = f.id AND u.role = 'resident'
    WHERE f.is_active = true
    ORDER BY f.id DESC`,
selectFlatById: `SELECT f.*, u.id AS user_id, u.name AS user_name, u.email AS user_email
    FROM flats f
    LEFT JOIN users u ON u.flat_id = f.id AND u.role = 'resident'
    WHERE f.id = $1 AND f.is_active = true AND f.deleted_at IS NULL`,
  updateFlat: `UPDATE flats SET flat_number=$1, owner_name=$2, email=$3, phone=$4, flat_type=$5 WHERE id=$6 RETURNING *`,
  softDeleteFlat: `UPDATE flats SET is_active=false, deleted_at=NOW() WHERE id=$1 RETURNING *`
};
