function errorHandler(err, req, res, next) {
  console.error(err);
  if (err.code === "23505") {
    return res.status(409).json({ error: "Duplicate record" });
  }
  if (err.code === "23514") {
    return res.status(400).json({ error: "Invalid data" });
  }
  res.status(500).json({ error: "Internal Server Error" });
}

module.exports = { errorHandler };
