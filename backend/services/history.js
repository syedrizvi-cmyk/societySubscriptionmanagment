function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeDate(value, fallback = todayDate()) {
  if (!value) return fallback;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date");
  }
  return date.toISOString().slice(0, 10);
}

async function ensureSocietyExists(client, societyId) {
  if (!societyId) return null;
  const result = await client.query("SELECT id, created_on FROM societies WHERE id = $1", [societyId]);
  return result.rows[0] || null;
}

async function insertOwnershipHistory(client, {
  flatId,
  ownerUserId = null,
  ownerName,
  ownerEmail = null,
  ownerPhone = null,
  startsOn,
  transferReason = null
}) {
  if (!ownerName) return null;

  const normalizedStart = normalizeDate(startsOn);
  const activeRes = await client.query(
    `SELECT * FROM flat_ownership_history
     WHERE flat_id = $1 AND ends_on IS NULL
     ORDER BY starts_on DESC
     LIMIT 1
     FOR UPDATE`,
    [flatId]
  );
  const active = activeRes.rows[0];
  if (active) {
    const sameOwner = active.owner_name === ownerName
      && (active.owner_email || null) === (ownerEmail || null)
      && (active.owner_phone || null) === (ownerPhone || null)
      && String(active.owner_user_id || "") === String(ownerUserId || "");
    if (sameOwner) return active;
    if (normalizedStart <= active.starts_on) {
      throw new Error("Ownership transfer date must be after the current ownership start date");
    }
    await client.query(
      "UPDATE flat_ownership_history SET ends_on = ($1::date - INTERVAL '1 day')::date WHERE id = $2",
      [normalizedStart, active.id]
    );
  }

  const result = await client.query(
    `INSERT INTO flat_ownership_history
       (flat_id, owner_user_id, owner_name, owner_email, owner_phone, starts_on, transfer_reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [flatId, ownerUserId, ownerName, ownerEmail, ownerPhone, normalizedStart, transferReason]
  );
  return result.rows[0];
}

async function upsertResidentAssignment(client, {
  flatId,
  userId,
  startsOn,
  assignmentReason = null,
  assignmentType = "resident"
}) {
  const normalizedStart = normalizeDate(startsOn);
  const activeFlatRes = await client.query(
    `SELECT * FROM flat_resident_assignments
     WHERE flat_id = $1 AND ends_on IS NULL
     ORDER BY starts_on DESC
     LIMIT 1
     FOR UPDATE`,
    [flatId]
  );
  const activeFlat = activeFlatRes.rows[0];

  const activeUserRes = await client.query(
    `SELECT * FROM flat_resident_assignments
     WHERE user_id = $1 AND ends_on IS NULL
     ORDER BY starts_on DESC
     LIMIT 1
     FOR UPDATE`,
    [userId]
  );
  const activeUser = activeUserRes.rows[0];

  if (activeFlat && String(activeFlat.user_id) === String(userId)) {
    return activeFlat;
  }

  if (activeFlat) {
    if (normalizedStart <= activeFlat.starts_on) {
      throw new Error("Resident assignment date must be after the current assignment start date");
    }
    await client.query(
      "UPDATE flat_resident_assignments SET ends_on = ($1::date - INTERVAL '1 day')::date WHERE id = $2",
      [normalizedStart, activeFlat.id]
    );
  }

  if (activeUser && String(activeUser.flat_id) !== String(flatId)) {
    if (normalizedStart <= activeUser.starts_on) {
      throw new Error("Resident reassignment date must be after the current assignment start date");
    }
    await client.query(
      "UPDATE flat_resident_assignments SET ends_on = ($1::date - INTERVAL '1 day')::date WHERE id = $2",
      [normalizedStart, activeUser.id]
    );
  }

  const result = await client.query(
    `INSERT INTO flat_resident_assignments
       (flat_id, user_id, assignment_type, starts_on, assignment_reason)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING *`,
    [flatId, userId, assignmentType, normalizedStart, assignmentReason]
  );
  return result.rows[0];
}

async function endResidentAssignment(client, {
  flatId,
  endsOn,
  assignmentReason = null
}) {
  const normalizedEnd = normalizeDate(endsOn);
  const activeRes = await client.query(
    `SELECT * FROM flat_resident_assignments
     WHERE flat_id = $1 AND ends_on IS NULL
     ORDER BY starts_on DESC
     LIMIT 1
     FOR UPDATE`,
    [flatId]
  );
  const active = activeRes.rows[0];
  if (!active) return null;
  if (normalizedEnd < active.starts_on) {
    throw new Error("Resident assignment end date cannot be before the start date");
  }
  const result = await client.query(
    `UPDATE flat_resident_assignments
     SET ends_on = $1, assignment_reason = COALESCE($2, assignment_reason)
     WHERE id = $3
     RETURNING *`,
    [normalizedEnd, assignmentReason, active.id]
  );
  return result.rows[0];
}

async function assignFlatToSociety(client, {
  flatId,
  societyId,
  startsOn,
  moveReason = null
}) {
  if (!societyId) return null;
  const normalizedStart = normalizeDate(startsOn);
  const activeRes = await client.query(
    `SELECT * FROM flat_society_assignments
     WHERE flat_id = $1 AND ends_on IS NULL
     ORDER BY starts_on DESC
     LIMIT 1
     FOR UPDATE`,
    [flatId]
  );
  const active = activeRes.rows[0];
  if (active && String(active.society_id) === String(societyId)) {
    return active;
  }
  if (active) {
    if (normalizedStart <= active.starts_on) {
      throw new Error("Society move date must be after the current society assignment start date");
    }
    await client.query(
      "UPDATE flat_society_assignments SET ends_on = ($1::date - INTERVAL '1 day')::date WHERE id = $2",
      [normalizedStart, active.id]
    );
  }

  const result = await client.query(
    `INSERT INTO flat_society_assignments
       (flat_id, society_id, starts_on, move_reason)
     VALUES ($1,$2,$3,$4)
     RETURNING *`,
    [flatId, societyId, normalizedStart, moveReason]
  );
  return result.rows[0];
}

function defaultBreakdown(flatType, amount) {
  return [
    {
      label: `Monthly maintenance for ${flatType || "flat"}`,
      amount: Number(amount)
    }
  ];
}

async function createSubscriptionBreakdownVersion(client, {
  subscriptionPlanId,
  breakdown,
  notificationSnapshot = null,
  reportSnapshot = null,
  createdByUserId = null
}) {
  const versionRes = await client.query(
    "SELECT COALESCE(MAX(version_no), 0) + 1 AS next_version FROM subscription_plan_breakdown_versions WHERE subscription_plan_id = $1",
    [subscriptionPlanId]
  );
  const result = await client.query(
    `INSERT INTO subscription_plan_breakdown_versions
       (subscription_plan_id, version_no, breakdown, notification_snapshot, report_snapshot, created_by_user_id)
     VALUES ($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6)
     RETURNING *`,
    [
      subscriptionPlanId,
      Number(versionRes.rows[0].next_version),
      JSON.stringify(breakdown),
      notificationSnapshot ? JSON.stringify(notificationSnapshot) : null,
      reportSnapshot ? JSON.stringify(reportSnapshot) : null,
      createdByUserId
    ]
  );
  return result.rows[0];
}

module.exports = {
  assignFlatToSociety,
  createSubscriptionBreakdownVersion,
  defaultBreakdown,
  endResidentAssignment,
  ensureSocietyExists,
  insertOwnershipHistory,
  normalizeDate,
  upsertResidentAssignment
};
