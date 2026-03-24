const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { signToken } = require("../services/jwt");
const pool = require("../config/db");
const userQueries = require("../queries/userQueries");
const { sendEmails } = require("../services/email");

async function adminLogin(req, res) {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  const result = await pool.query(userQueries.findByEmail, [email]);
  const user = result.rows[0];
  if (!user || user.role !== "admin") return res.status(401).json({ error: "Invalid admin" });

  const ok = await bcrypt.compare(password, user.password || "");
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });

  const token = signToken(user);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone, flat_id: user.flat_id } });
}

async function userLogin(req, res) {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });

  const result = await pool.query(userQueries.findByEmail, [email]);
  const user = result.rows[0];
  if (!user || user.role !== "resident") return res.status(401).json({ error: "Invalid user" });

  const ok = await bcrypt.compare(password, user.password || "");
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });

  const token = signToken(user);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone, flat_id: user.flat_id } });
}

function frontendBase() {
  return process.env.FRONTEND_URL || "http://localhost:3000";
}

function resetPathForRole(role) {
  return role === "admin" ? "/admin/reset-password" : "/reset-password";
}

async function forgotPassword(req, res) {
  const { email, role } = req.body;
  if (!email || !["admin", "resident"].includes(role)) {
    return res.status(400).json({ error: "Email and valid role are required" });
  }

  const result = await pool.query(userQueries.findByEmail, [email]);
  const user = result.rows[0];
  if (!user || user.role !== role) {
    return res.json({ message: "If an account exists for this email, a reset link has been prepared." });
  }

  const token = jwt.sign(
    {
      purpose: "password_reset",
      id: user.id,
      role: user.role,
      email: user.email
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.RESET_TOKEN_EXPIRES_IN || "15m" }
  );

  const resetLink = `${frontendBase()}${resetPathForRole(role)}?token=${encodeURIComponent(token)}`;
  const emailResult = await sendEmails(
    [{ email: user.email }],
    {
      title: `${role === "admin" ? "Admin" : "Resident"} password reset`,
      message: `Open this link to reset your password: ${resetLink}`
    }
  );

  const response = {
    message: "If an account exists for this email, a reset link has been prepared."
  };

  if (process.env.NODE_ENV !== "production" || emailResult.skipped) {
    response.reset_link = resetLink;
  }

  res.json(response);
}

async function resetPassword(req, res) {
  const { token, new_password } = req.body;
  if (!token || !new_password) {
    return res.status(400).json({ error: "Token and new_password are required" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired reset token" });
  }

  if (decoded.purpose !== "password_reset" || !decoded.id || !decoded.role) {
    return res.status(401).json({ error: "Invalid reset token" });
  }

  const userRes = await pool.query("SELECT id, role FROM users WHERE id = $1", [decoded.id]);
  const user = userRes.rows[0];
  if (!user || user.role !== decoded.role) {
    return res.status(404).json({ error: "User not found" });
  }

  const hash = await bcrypt.hash(new_password, 10);
  await pool.query("UPDATE users SET password = $1 WHERE id = $2", [hash, user.id]);
  res.json({ updated: true, role: user.role });
}

module.exports = { adminLogin, userLogin, forgotPassword, resetPassword };
