const pool = require("../config/db");
const flatQueries = require("../queries/flatQueries");
const { ALLOWED_FLAT_TYPES } = require("../constants/flatTypes");
const {
  assignFlatToSociety,
  ensureSocietyExists,
  insertOwnershipHistory,
  normalizeDate,
  upsertResidentAssignment,
  endResidentAssignment
} = require("../services/history");
const monthlyQueries = require("../queries/monthlyQueries");
const subscriptionQueries = require("../queries/subscriptionQueries");

async function ensureCurrentMonthPendingBill(flatId, flatType, effectiveStartDate = null) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const billingDate = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00.000Z`);

  if (effectiveStartDate) {
    const startDate = new Date(`${effectiveStartDate}T00:00:00.000Z`);
    if (startDate > billingDate) {
      return null;
    }
  }

  const client = await pool.connect();
  try {
    const existing = await client.query(monthlyQueries.getRecordByFlatMonth, [flatId, month, year]);
    if (existing.rows[0]) {
      return existing.rows[0];
    }

    const planDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const planRes = await client.query(subscriptionQueries.getPlanForMonth, [flatType, planDate]);
    if (!planRes.rows[0]) {
      return null;
    }

    const inserted = await client.query(monthlyQueries.insertRecord, [flatId, month, year, planRes.rows[0].monthly_amount]);
    return inserted.rows[0] || null;
  } finally {
    client.release();
  }
}

function normalizeFlatNumber(flatNumber) {
  return String(flatNumber || "").trim();
}

function normalizeFlatType(flatType) {
  return String(flatType || "").trim();
}

function normalizeOwnerName(ownerName) {
  return String(ownerName || "").trim().replace(/\s+/g, " ");
}

function normalizeOwnerEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizeOwnerPhone(phone) {
  return String(phone || "").replace(/\D/g, "").slice(0, 10);
}

function validateOwnerFields({ owner_name, email, phone }) {
  if (owner_name !== undefined) {
    const normalizedName = normalizeOwnerName(owner_name);
    if (normalizedName && !/^[A-Za-z ]+$/.test(normalizedName)) {
      return "Owner name must contain letters only";
    }
  }

  if (email !== undefined) {
    const normalizedEmail = normalizeOwnerEmail(email);
    if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return "Enter a valid email address";
    }
  }

  if (phone !== undefined) {
    const normalizedPhone = normalizeOwnerPhone(phone);
    if (normalizedPhone && normalizedPhone.length !== 10) {
      return "Phone must be exactly 10 digits";
    }
  }

  return null;
}

function validateFlatType(flatType) {
  const normalized = normalizeFlatType(flatType);
  if (!normalized) {
    return "flat_type is required";
  }
  if (!ALLOWED_FLAT_TYPES.includes(normalized)) {
    return `flat_type must be one of: ${ALLOWED_FLAT_TYPES.join(", ")}`;
  }
  if (normalized.length > 10) {
    return "flat_type must be 10 characters or fewer";
  }
  return null;
}

async function findActiveFlatByNumber(client, flatNumber, excludeId = null) {
  const params = [flatNumber.toLowerCase()];
  let query = `
    SELECT id FROM flats
    WHERE deleted_at IS NULL AND LOWER(TRIM(flat_number)) = $1
  `;

  if (excludeId) {
    params.push(excludeId);
    query += " AND id <> $2";
  }

  query += " LIMIT 1";
  const result = await client.query(query, params);
  return result.rows[0] || null;
}

async function listFlats(req, res) {
  const result = await pool.query(flatQueries.selectFlats);
  res.json(result.rows);
}

async function createFlat(req, res) {
  const {
    flat_number,
    owner_name,
    email,
    phone,
    flat_type,
    user_id,
    society_id,
    ownership_start_date,
    resident_start_date,
    society_start_date,
    transfer_reason
  } = req.body;
  const normalizedFlatNumber = normalizeFlatNumber(flat_number);
  const normalizedFlatType = normalizeFlatType(flat_type);
  if (!normalizedFlatNumber || !normalizedFlatType) {
    return res.status(400).json({ error: "flat_number and flat_type are required" });
  }

  const ownerValidationError = validateOwnerFields({ owner_name, email, phone });
  if (ownerValidationError) {
    return res.status(400).json({ error: ownerValidationError });
  }

  const flatTypeError = validateFlatType(normalizedFlatType);
  if (flatTypeError) {
    return res.status(400).json({ error: flatTypeError });
  }

  const normalizedOwnerName = owner_name !== undefined ? normalizeOwnerName(owner_name) : null;
  const normalizedEmail = email !== undefined ? normalizeOwnerEmail(email) : null;
  const normalizedPhone = phone !== undefined ? normalizeOwnerPhone(phone) : null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const duplicateFlat = await findActiveFlatByNumber(client, normalizedFlatNumber);
    if (duplicateFlat) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "An active flat with this flat number already exists" });
    }

    const society = await ensureSocietyExists(client, society_id);
    if (society_id && !society) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Invalid society" });
    }

    const result = await client.query(
      "INSERT INTO flats (flat_number, owner_name, email, phone, flat_type, society_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
      [normalizedFlatNumber, normalizedOwnerName || null, normalizedEmail || null, normalizedPhone || null, normalizedFlatType, society_id || null]
    );
    const flat = result.rows[0];

    if (society_id) {
      const startDate = normalizeDate(society_start_date || ownership_start_date || resident_start_date || society.created_on);
      if (startDate < society.created_on) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Flat cannot be assigned to a society before the society was created" });
      }
      await assignFlatToSociety(client, {
        flatId: flat.id,
        societyId: society_id,
        startsOn: startDate,
        moveReason: transfer_reason || null
      });
    }

    if (user_id) {
      const userRes = await client.query("SELECT id, role, flat_id, name, email, phone FROM users WHERE id = $1", [user_id]);
      const user = userRes.rows[0];
      if (!user || user.role !== "resident") {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "Invalid resident user" });
      }
      if (user.flat_id) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Resident already has a flat" });
      }
      await client.query("UPDATE users SET flat_id = $1 WHERE id = $2", [flat.id, user_id]);
      await client.query(
        "UPDATE flats SET owner_name = COALESCE(owner_name, $1), email = COALESCE(email, $2), phone = COALESCE(phone, $3) WHERE id = $4",
        [user.name, user.email, user.phone, flat.id]
      );
      await upsertResidentAssignment(client, {
        flatId: flat.id,
        userId: user_id,
        startsOn: resident_start_date || ownership_start_date,
        assignmentReason: transfer_reason || null
      });
    }

    const latestFlatRes = await client.query("SELECT owner_name, email, phone FROM flats WHERE id = $1", [flat.id]);
    const latestFlat = latestFlatRes.rows[0];
    const finalOwner = {
      ownerName: latestFlat.owner_name || null,
      ownerEmail: latestFlat.email || null,
      ownerPhone: latestFlat.phone || null,
      ownerUserId: user_id || null
    };
    if (finalOwner.ownerName && (ownership_start_date || resident_start_date || user_id)) {
      await insertOwnershipHistory(client, {
        flatId: flat.id,
        ownerUserId: finalOwner.ownerUserId,
        ownerName: finalOwner.ownerName,
        ownerEmail: finalOwner.ownerEmail,
        ownerPhone: finalOwner.ownerPhone,
        startsOn: ownership_start_date || resident_start_date,
        transferReason: transfer_reason || null
      });
    }

    await client.query("COMMIT");
    const effectiveStartDate = ownership_start_date || resident_start_date || society_start_date || null;
    const shouldCreatePendingBill = Boolean(user_id || ownership_start_date || resident_start_date || society_start_date);
    const generatedBill = shouldCreatePendingBill
      ? await ensureCurrentMonthPendingBill(flat.id, flat.flat_type, effectiveStartDate)
      : null;

    res.status(201).json({
      ...flat,
      billGenerated: Boolean(generatedBill),
      generatedBill: generatedBill || null
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function getFlat(req, res) {
  const result = await pool.query(flatQueries.selectFlatById, [req.params.id]);
  if (!result.rows[0]) return res.status(404).json({ error: "Not found" });
  res.json(result.rows[0]);
}

async function updateFlat(req, res) {
  const {
    flat_number,
    owner_name,
    email,
    phone,
    flat_type,
    user_id,
    society_id,
    ownership_start_date,
    resident_start_date,
    resident_end_date,
    society_start_date,
    transfer_reason
  } = req.body;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT * FROM flats WHERE id = $1", [req.params.id]);
    if (!existing.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Not found" });
    }

    const current = existing.rows[0];
    const nextFlatNumber = flat_number !== undefined ? normalizeFlatNumber(flat_number) : current.flat_number;
    if (!nextFlatNumber) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "flat_number is required" });
    }

    if (flat_type !== undefined) {
      const flatTypeError = validateFlatType(flat_type);
      if (flatTypeError) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: flatTypeError });
      }
    }

    if (flat_type !== undefined && !normalizeFlatType(flat_type)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "flat_type is required" });
    }

    const ownerValidationError = validateOwnerFields({ owner_name, email, phone });
    if (ownerValidationError) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: ownerValidationError });
    }

    const duplicateFlat = await findActiveFlatByNumber(client, nextFlatNumber, req.params.id);
    if (duplicateFlat) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "An active flat with this flat number already exists" });
    }

    const usage = await client.query(
      `SELECT
         EXISTS(SELECT 1 FROM monthly_records WHERE flat_id = $1) AS has_bills,
         EXISTS(SELECT 1 FROM payments WHERE flat_id = $1) AS has_payments`,
      [req.params.id]
    );

    if (nextFlatNumber !== current.flat_number && (usage.rows[0].has_bills || usage.rows[0].has_payments)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "Cannot change flat number after bills or payments exist" });
    }

    if (flat_type && flat_type !== current.flat_type) {
      if (usage.rows[0].has_bills || usage.rows[0].has_payments) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Cannot change flat type after bills or payments exist" });
      }
    }

    const society = await ensureSocietyExists(client, society_id);
    if (society_id && !society) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Invalid society" });
    }

    const result = await client.query(
      `UPDATE flats
       SET flat_number=$1, owner_name=$2, email=$3, phone=$4, flat_type=$5, society_id=$6
       WHERE id=$7
       RETURNING *`,
      [
      nextFlatNumber,
      owner_name !== undefined ? (normalizeOwnerName(owner_name) || null) : current.owner_name,
      email !== undefined ? (normalizeOwnerEmail(email) || null) : current.email,
      phone !== undefined ? (normalizeOwnerPhone(phone) || null) : current.phone,
      normalizeFlatType(flat_type) || current.flat_type,
      society_id !== undefined ? society_id : current.society_id,
      req.params.id
      ]
    );
    const flat = result.rows[0];

    const ownerChanged = owner_name !== undefined || email !== undefined || phone !== undefined;
    if (ownerChanged && flat.owner_name) {
      await insertOwnershipHistory(client, {
        flatId: flat.id,
        ownerUserId: user_id || null,
        ownerName: flat.owner_name,
        ownerEmail: flat.email,
        ownerPhone: flat.phone,
        startsOn: ownership_start_date,
        transferReason: transfer_reason || null
      });
    }

    if (society_id !== undefined && String(society_id || "") !== String(current.society_id || "")) {
      if (!society_id) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "society_id cannot be cleared once assigned through this endpoint" });
      }
      const startDate = normalizeDate(society_start_date || ownership_start_date || resident_start_date || society.created_on);
      if (startDate < society.created_on) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Flat cannot be assigned to a society before the society was created" });
      }
      await assignFlatToSociety(client, {
        flatId: flat.id,
        societyId: society_id,
        startsOn: startDate,
        moveReason: transfer_reason || null
      });
    }

    if (user_id !== undefined) {
      const currentResident = await client.query("SELECT id FROM users WHERE flat_id = $1 AND role='resident'", [flat.id]);
      if (currentResident.rows[0] && String(currentResident.rows[0].id) !== String(user_id)) {
        await client.query("UPDATE users SET flat_id = NULL WHERE id = $1", [currentResident.rows[0].id]);
        await endResidentAssignment(client, {
          flatId: flat.id,
          endsOn: resident_end_date || resident_start_date || ownership_start_date,
          assignmentReason: transfer_reason || null
        });
      }

      if (user_id) {
        const userRes = await client.query("SELECT id, role, flat_id, name, email, phone FROM users WHERE id = $1", [user_id]);
        const user = userRes.rows[0];
        if (!user || user.role !== "resident") {
          await client.query("ROLLBACK");
          return res.status(400).json({ error: "Invalid resident user" });
        }
        if (user.flat_id && String(user.flat_id) !== String(flat.id)) {
          await client.query("ROLLBACK");
          return res.status(409).json({ error: "Resident already has a flat" });
        }
        await client.query("UPDATE users SET flat_id = $1 WHERE id = $2", [flat.id, user_id]);
        await client.query(
          "UPDATE flats SET owner_name = COALESCE(owner_name, $1), email = COALESCE(email, $2), phone = COALESCE(phone, $3) WHERE id = $4",
          [user.name, user.email, user.phone, flat.id]
        );
        await upsertResidentAssignment(client, {
          flatId: flat.id,
          userId: user_id,
          startsOn: resident_start_date || ownership_start_date,
          assignmentReason: transfer_reason || null
        });
      } else {
        await endResidentAssignment(client, {
          flatId: flat.id,
          endsOn: resident_end_date || resident_start_date || ownership_start_date,
          assignmentReason: transfer_reason || null
        });
      }
    }

    await client.query("COMMIT");
    res.json(flat);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function deleteFlat(req, res) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const flatRes = await client.query("SELECT id FROM flats WHERE id = $1 AND deleted_at IS NULL", [req.params.id]);
    if (!flatRes.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Flat not found or already deactivated" });
    }

    const result = await client.query(flatQueries.softDeleteFlat, [req.params.id]);
    await client.query("UPDATE users SET flat_id = NULL WHERE flat_id = $1", [req.params.id]);
    await endResidentAssignment(client, {
      flatId: req.params.id,
      endsOn: new Date().toISOString().slice(0, 10),
      assignmentReason: "flat_deactivated"
    });
    await client.query(
      `UPDATE flat_ownership_history
       SET ends_on = COALESCE(ends_on, CURRENT_DATE)
       WHERE flat_id = $1 AND ends_on IS NULL`,
      [req.params.id]
    );
    await client.query(
      `UPDATE flat_society_assignments
       SET ends_on = COALESCE(ends_on, CURRENT_DATE)
       WHERE flat_id = $1 AND ends_on IS NULL`,
      [req.params.id]
    );
    await client.query("COMMIT");
    res.json(result.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { listFlats, createFlat, getFlat, updateFlat, deleteFlat };
