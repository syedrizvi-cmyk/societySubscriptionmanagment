const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { upsertResidentAssignment, normalizeDate } = require("../services/history");

function normalizeName(name) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "").slice(0, 10);
}

function validateResidentInput({ name, email, phone }) {
  const normalizedName = normalizeName(name);
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone);

  if (!/^[A-Za-z ]+$/.test(normalizedName)) {
    return "Name must contain letters only";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return "Enter a valid email address";
  }
  if (phone !== undefined && normalizedPhone.length !== 10) {
    return "Phone must be exactly 10 digits";
  }

  return null;
}

async function createResident(req, res) {
  const { name, email, phone, password, flat_id, resident_start_date, assignment_reason } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "Missing fields" });
  }

  const validationError = validateResidentInput({ name, email, phone });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const normalizedName = normalizeName(name);
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhone(phone);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
const existing = await client.query("SELECT id FROM users WHERE email = $1", [normalizedEmail]);

    if (existing.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Email already exists" });
    }

    const hash = await bcrypt.hash(password, 10);
    if (flat_id) {
const check = await client.query("SELECT id FROM users WHERE flat_id = $1", [flat_id]);

      if (check.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Flat already assigned" });
      }
    }

    const result = await client.query(
      "INSERT INTO users (name, email, password, role, phone, flat_id) VALUES ($1,$2,$3,'resident',$4,$5) RETURNING id, name, email, role, phone, flat_id",
      [normalizedName, normalizedEmail, hash, normalizedPhone || null, flat_id || null]
    );

    if (flat_id) {
      await upsertResidentAssignment(client, {
        flatId: flat_id,
        userId: result.rows[0].id,
        startsOn: normalizeDate(resident_start_date),
        assignmentReason: assignment_reason || null
      });
    }

    await client.query("COMMIT");
    res.status(201).json(result.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function listResidents(req, res) {
  const unassigned = req.query.unassigned === "true";
  const role = req.query.role;
  const sql = role
    ? (unassigned
        ? "SELECT id, name, email, phone, flat_id, role, google_id FROM users WHERE role = $1 AND flat_id IS NULL ORDER BY id DESC"
        : "SELECT id, name, email, phone, flat_id, role, google_id FROM users WHERE role = $1 ORDER BY id DESC")
    : (unassigned
        ? "SELECT id, name, email, phone, flat_id, role, google_id FROM users WHERE flat_id IS NULL ORDER BY id DESC"
        : "SELECT id, name, email, phone, flat_id, role, google_id FROM users ORDER BY id DESC");
  const result = role ? await pool.query(sql, [role]) : await pool.query(sql);
  res.json(result.rows);
}

async function updateUserRole(req, res) {
  const { id } = req.params;
  const { role } = req.body;
  if (!["admin", "resident"].includes(role)) {
    return res.status(400).json({ error: "role must be admin or resident" });
  }
  if (Number(id) === Number(req.user.id) && role !== "admin") {
    return res.status(409).json({ error: "You cannot remove admin access from your own account" });
  }

  const result = await pool.query(
    "UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, phone, flat_id, role, google_id",
    [role, id]
  );
  if (!result.rows[0]) {
    return res.status(404).json({ error: "User not found" });
  }
  res.json(result.rows[0]);
}

async function deleteResident(req, res) {
  const { id } = req.params;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const user = await client.query("SELECT flat_id FROM users WHERE id = $1", [id]);
    if (!user.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "User not found" });
    }

    const flatId = user.rows[0].flat_id;
    if (flatId) {
      // Check payments/bills
      const payments = await client.query("SELECT 1 FROM payments WHERE flat_id = $1 LIMIT 1", [flatId]);
      const bills = await client.query("SELECT 1 FROM monthly_records WHERE flat_id = $1 LIMIT 1", [flatId]);
      if (payments.rows[0] || bills.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Cannot delete user for flat with bills or payments - subscription history preserved" });
      }
    }

    await client.query("DELETE FROM users WHERE id = $1", [id]);
    await client.query("COMMIT");
    res.json({ deleted: true });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { createResident, listResidents, updateUserRole, deleteResident };
