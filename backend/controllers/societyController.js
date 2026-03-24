const pool = require("../config/db");

async function listSocieties(req, res) {
  const result = await pool.query("SELECT * FROM societies ORDER BY id DESC");
  res.json(result.rows);
}

async function createSociety(req, res) {
  const { name, code, address, created_on, go_live_on } = req.body;
  if (!name) return res.status(400).json({ error: "name is required" });

  const result = await pool.query(
    `INSERT INTO societies (name, code, address, created_on, go_live_on)
     VALUES ($1,$2,$3,COALESCE($4::date, CURRENT_DATE),$5)
     RETURNING *`,
    [name, code || null, address || null, created_on || null, go_live_on || null]
  );
  res.status(201).json(result.rows[0]);
}

module.exports = { createSociety, listSocieties };
