const nodemailer = require("nodemailer");

let transporter;

function isConfiguredValue(value, placeholder) {
  return Boolean(value) && value !== placeholder;
}

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (
    !host ||
    !isConfiguredValue(user, "your_email@gmail.com") ||
    !isConfiguredValue(pass, "your_app_password")
  ) {
    return null;
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass
    }
  });

  return transporter;
}

async function sendEmails(recipients, { title, message }) {
  if (process.env.NODE_ENV === "test") {
    return { successCount: 0, failureCount: 0, skipped: true, error: null };
  }

  const mailer = getTransporter();
  if (!mailer || !recipients.length) {
    return { successCount: 0, failureCount: 0, skipped: true, error: null };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  let successCount = 0;
  let failureCount = 0;
  let error = null;

  for (const recipient of recipients) {
    try {
      await mailer.sendMail({
        from,
        to: recipient.email,
        subject: title,
        text: message,
        html: `<div><h2>${title}</h2><p>${message}</p></div>`
      });
      successCount += 1;
    } catch (err) {
      failureCount += 1;
      error = err.message;
      console.error("Email send failed:", recipient.email, err.message);
    }
  }

  return { successCount, failureCount, skipped: false, error };
}

module.exports = { sendEmails };
