const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const pool = require("../config/db");

function configured(value, placeholder) {
  return Boolean(value) && value !== placeholder;
}

function present(value) {
  return Boolean(value);
}

async function findOrCreateGoogleUser({ googleId, email, name, role }) {
  const normalizedRole = role === "admin" ? "admin" : "resident";

  if (googleId) {
    const byGoogleId = await pool.query("SELECT * FROM users WHERE google_id = $1", [googleId]);
    if (byGoogleId.rows[0]) {
      const updated = await pool.query(
        `UPDATE users
         SET name = COALESCE($1, name),
             email = COALESCE($2, email),
             role = CASE WHEN $3 = 'admin' THEN 'admin' ELSE role END
         WHERE id = $4
         RETURNING *`,
        [name || null, email || null, normalizedRole, byGoogleId.rows[0].id]
      );
      return updated.rows[0];
    }
  }

  if (email) {
    const byEmail = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
    if (byEmail.rows[0]) {
      const updated = await pool.query(
        `UPDATE users
         SET name = COALESCE($1, name),
             google_id = COALESCE($2, google_id),
             role = $3
         WHERE id = $4
         RETURNING *`,
        [name || null, googleId || null, normalizedRole, byEmail.rows[0].id]
      );
      return updated.rows[0];
    }
  }

  const created = await pool.query(
    "INSERT INTO users (name, email, google_id, role) VALUES ($1,$2,$3,$4) RETURNING *",
    [name || "Google User", email || null, googleId || null, normalizedRole]
  );
  return created.rows[0];
}

if (
  configured(process.env.GOOGLE_CLIENT_ID, "your_google_client_id") &&
  configured(process.env.GOOGLE_CLIENT_SECRET, "your_google_client_secret") &&
  present(process.env.GOOGLE_CALLBACK_URL)
) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL,
        passReqToCallback: true
      },
      async function (req, accessToken, refreshToken, profile, done) {
        try {
          const requestedRole = req.query.state === "admin" ? "admin" : "resident";
          const email = profile.emails && profile.emails[0] ? profile.emails[0].value : null;
          const googleId = profile.id || null;
          const user = await findOrCreateGoogleUser({
            googleId,
            email,
            name: profile.displayName || "Google User",
            role: requestedRole
          });
          return done(null, user);
        } catch (err) {
          return done(err, null);
        }
      }
    )
  );
}

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const result = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
    done(null, result.rows[0] || null);
  } catch (err) {
    done(err, null);
  }
});

module.exports = passport;
