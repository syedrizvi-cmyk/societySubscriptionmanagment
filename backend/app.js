const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const passport = require("./services/passport");
const adminRoutes = require("./routes/adminRoutes");
const userRoutes = require("./routes/userRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const authRoutes = require("./routes/authRoutes");
const { errorHandler } = require("./middleware/errorHandler");

const app = express();

app.set("etag", false);

app.use(cors());
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString();
    }
  })
);
app.use(morgan("dev"));
app.use(passport.initialize());

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/admin", adminRoutes);
app.use("/api/user", userRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/auth", authRoutes);

app.use(errorHandler);

module.exports = app;
