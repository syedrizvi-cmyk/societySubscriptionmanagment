const express = require("express");
const passport = require("../services/passport");
const { signToken } = require("../services/jwt");
const { forgotPassword, resetPassword } = require("../controllers/authController");
const asyncHandler = require("../middleware/asyncHandler");

const router = express.Router();

function frontendBase() {
  return process.env.FRONTEND_URL || "http://localhost:3000";
}

function redirectWithError(res, error) {
  return res.redirect(`${frontendBase()}/oauth/callback?error=${error}`);
}

function strategyEnabled(name) {
  return Boolean(passport._strategies && passport._strategies[name]);
}

router.get("/google", (req, res, next) => {
  if (!strategyEnabled("google")) {
    return res.status(503).json({ error: "Google login not configured" });
  }
  const role = req.query.role === "admin" ? "admin" : "resident";
  passport.authenticate("google", {
    scope: ["profile", "email"],
    state: role,
    session: false
  })(req, res, next);
});

router.get("/google/callback", (req, res, next) => {
  if (!strategyEnabled("google")) {
    return redirectWithError(res, "google_not_configured");
  }
  passport.authenticate("google", { failureRedirect: `${frontendBase()}/oauth/callback?error=oauth_failed`, session: false })(req, res, next);
}, (req, res) => {
  const role = req.query.state === "admin" ? "admin" : "resident";
  if (role === "admin" && req.user.role !== "admin") {
    return redirectWithError(res, "not_admin");
  }

  const token = signToken(req.user);
  res.redirect(`${frontendBase()}/oauth/callback?token=${token}`);
});

router.post("/forgot-password", asyncHandler(forgotPassword));
router.post("/reset-password", asyncHandler(resetPassword));

module.exports = router;
