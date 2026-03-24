module.exports = {
  insertNotification: `INSERT INTO notifications (title, message, audience_type) VALUES ($1,$2,$3) RETURNING *`,
  insertRecipients: `INSERT INTO notification_recipients (notification_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
  markResidentNotificationsRead: `INSERT INTO notification_reads (notification_id, user_id, read_at)
    SELECT DISTINCT n.id, $1::int, CURRENT_TIMESTAMP
    FROM notifications n
    LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
    WHERE n.audience_type = 'all' OR nr.user_id = $1::int
    ON CONFLICT (notification_id, user_id) DO UPDATE SET read_at = EXCLUDED.read_at`,
  listAdminNotifications: `SELECT
      n.*,
      COUNT(nr.user_id) AS recipients_count
    FROM notifications n
    LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
    GROUP BY n.id
    ORDER BY n.created_at DESC`,
  listResidentNotifications: `SELECT DISTINCT
      n.*,
      (nread.notification_id IS NOT NULL) AS is_read
    FROM notifications n
    LEFT JOIN notification_recipients nr ON nr.notification_id = n.id
    LEFT JOIN notification_reads nread ON nread.notification_id = n.id AND nread.user_id = $1
    WHERE n.audience_type = 'all' OR nr.user_id = $1
    ORDER BY n.created_at DESC`
};
