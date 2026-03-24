module.exports = {
  insertNotification: `INSERT INTO notifications (title, message, audience_type) VALUES ($1,$2,$3) RETURNING *`,
  insertRecipients: `INSERT INTO notification_recipients (notification_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
  listAdminNotifications: `SELECT
      n.*,
      COUNT(nr.user_id) AS recipients_count
    FROM notifications n
    LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
    GROUP BY n.id
    ORDER BY n.created_at DESC`,
  listResidentNotifications: `SELECT DISTINCT n.*
    FROM notifications n
    LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
    WHERE n.audience_type = 'all' OR nr.user_id = $1
    ORDER BY n.created_at DESC`
};
