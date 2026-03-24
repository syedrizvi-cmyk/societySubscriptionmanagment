const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const bcrypt = require("bcryptjs");
const pool = require("../config/db");

async function seed() {
  const adminPass = "pass123";
  const userPass = "pass123";
  const adminHash = bcrypt.hashSync(adminPass, 10);
  const userHash = bcrypt.hashSync(userPass, 10);

  await pool.query("BEGIN");
  await pool.query("DELETE FROM notification_recipients");
  await pool.query("DELETE FROM notification_tokens");
  await pool.query("DELETE FROM notifications");
  await pool.query("DELETE FROM payments");
  await pool.query("DELETE FROM monthly_records");
  await pool.query("DELETE FROM subscription_plan_breakdown_versions");
  await pool.query("DELETE FROM subscription_plans");
  await pool.query("DELETE FROM flat_resident_assignments");
  await pool.query("DELETE FROM flat_ownership_history");
  await pool.query("DELETE FROM flat_society_assignments");
  await pool.query("DELETE FROM users");
  await pool.query("DELETE FROM flats");
  await pool.query("DELETE FROM societies");

  const flatRes = await pool.query(
    "INSERT INTO flats (flat_number, owner_name, email, phone, flat_type) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    ["A-101", "Resident One", "res@example.com", "9999999999", "2BHK"]
  );
  const flatId = flatRes.rows[0].id;

  await pool.query(
    "INSERT INTO users (name, email, password, role, phone) VALUES ($1,$2,$3,$4,$5)",
    ["Admin One", "admin@example.com", adminHash, "admin", "8888888888"]
  );

  await pool.query(
    "INSERT INTO users (name, email, password, role, phone, flat_id) VALUES ($1,$2,$3,$4,$5,$6)",
    ["Resident One", "res@example.com", userHash, "resident", "9999999999", flatId]
  );

  await pool.query(
    "INSERT INTO subscription_plans (flat_type, monthly_amount, effective_from) VALUES ($1,$2,DATE_TRUNC('month', CURRENT_DATE)::date)",
    ["2BHK", 1500]
  );

  const societyRes = await pool.query(
    "INSERT INTO societies (name, code, created_on) VALUES ('Test Society', 'TEST', CURRENT_DATE) RETURNING id"
  );
  const societyId = societyRes.rows[0].id;

  await pool.query(
    "UPDATE flats SET society_id = $1 WHERE id = $2",
    [societyId, flatId]
  );
  await pool.query(
    "INSERT INTO flat_society_assignments (flat_id, society_id, starts_on) VALUES ($1, $2, CURRENT_DATE)",
    [flatId, societyId]
  );
  await pool.query(
    "INSERT INTO flat_ownership_history (flat_id, owner_name, starts_on) VALUES ($1, $2, CURRENT_DATE)",
    [flatId, "Resident One"]
  );
  await pool.query(
    "INSERT INTO flat_resident_assignments (flat_id, user_id, starts_on) VALUES ($1, (SELECT id FROM users WHERE email='res@example.com'), CURRENT_DATE)",
    [flatId]
  );
  await pool.query("COMMIT");

  console.log("Seed complete. Admin/User password: pass123");
  await pool.end();
}

seed().catch((err) => {
  pool.query("ROLLBACK").catch(() => {});
  console.error(err);
  process.exit(1);
});
