const pool = require("../config/db");
const notificationQueries = require("../queries/notificationQueries");
const { sendToTokens } = require("../services/fcm");
const { sendEmails } = require("../services/email");

async function listNotifications(req, res) {
  const result = req.user?.role === "admin"
    ? await pool.query(notificationQueries.listAdminNotifications)
    : await pool.query(notificationQueries.listResidentNotifications, [req.user.id]);
  res.json(result.rows);
}

async function markNotificationsRead(req, res) {
  await pool.query(notificationQueries.markResidentNotificationsRead, [req.user.id]);
  res.json({ read: true });
}

async function createNotification(req, res) {
  const { title, message, audience_type, recipient_user_ids } = req.body;
  if (!title || !message) return res.status(400).json({ error: "Missing fields" });
  const audienceType = audience_type === "selected" ? "selected" : "all";
  const selectedUserIds = Array.isArray(recipient_user_ids)
    ? recipient_user_ids.map((id) => Number(id)).filter(Boolean)
    : [];

  if (audienceType === "selected" && selectedUserIds.length === 0) {
    return res.status(400).json({ error: "Select at least one resident" });
  }

  const client = await pool.connect();
  let notification;
  try {
    await client.query("BEGIN");
    const result = await client.query(notificationQueries.insertNotification, [title, message, audienceType]);
    notification = result.rows[0];

    if (audienceType === "selected") {
      const residentCheck = await client.query(
        "SELECT id FROM users WHERE role = 'resident' AND id = ANY($1::int[])",
        [selectedUserIds]
      );
      if (residentCheck.rows.length !== selectedUserIds.length) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "One or more selected users are invalid" });
      }

      for (const userId of selectedUserIds) {
        await client.query(notificationQueries.insertRecipients, [notification.id, userId]);
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const tokensRes = audienceType === "selected"
    ? await pool.query(
      "SELECT token FROM notification_tokens WHERE user_id = ANY($1::int[])",
      [selectedUserIds]
    )
    : await pool.query(
      "SELECT nt.token FROM notification_tokens nt JOIN users u ON u.id = nt.user_id WHERE u.role = 'resident'"
    );
  const tokens = tokensRes.rows.map((r) => r.token);
  const emailRes = audienceType === "selected"
    ? await pool.query(
      "SELECT id, email FROM users WHERE role = 'resident' AND id = ANY($1::int[]) AND email IS NOT NULL",
      [selectedUserIds]
    )
    : await pool.query(
      "SELECT id, email FROM users WHERE role = 'resident' AND email IS NOT NULL"
    );
  const pushResult = await sendToTokens(tokens, { title, message });
  const emailResult = await sendEmails(emailRes.rows, { title, message });
  res.status(201).json({
    notification,
    push: {
      success: pushResult.successCount,
      failure: pushResult.failureCount,
      skipped: Boolean(pushResult.skipped),
      error: pushResult.error || null
    },
    email: {
      success: emailResult.successCount,
      failure: emailResult.failureCount,
      skipped: Boolean(emailResult.skipped),
      error: emailResult.error || null
    }
  });
}

async function saveNotificationToken(req, res) {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: "Missing token" });

  await pool.query(
    "INSERT INTO notification_tokens (user_id, token) VALUES ($1,$2) ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id",
    [req.user.id, token]
  );

  res.status(201).json({ saved: true });
}

module.exports = { listNotifications, createNotification, saveNotificationToken, markNotificationsRead };
