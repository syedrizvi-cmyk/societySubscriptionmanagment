const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const { Client } = require("pg");
const bcrypt = require("bcryptjs");

process.env.NODE_ENV = "test";
process.env.PORT = "0";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1d";
process.env.FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "test-google-client";
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "test-google-secret";
process.env.GOOGLE_CALLBACK_URL = process.env.GOOGLE_CALLBACK_URL || "http://localhost:4000/auth/google/callback";
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || "test_razorpay_key";
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || "test_razorpay_secret";
process.env.RAZORPAY_WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || "test_webhook_secret";

function buildDatabaseUrl(databaseName) {
  if (process.env.DATABASE_URL_TEST) return process.env.DATABASE_URL_TEST;
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${databaseName}`;
    return url.toString();
  }

  const user = process.env.DB_USER || "postgres";
  const password = process.env.DB_PASSWORD || "postgres";
  const host = process.env.DB_HOST || "localhost";
  const port = process.env.DB_PORT || "5432";
  return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${databaseName}`;
}

const baseDbName = process.env.DB_NAME || "society_db2";
process.env.DATABASE_URL = buildDatabaseUrl(`${baseDbName}_test`);

const databaseUrl = new URL(process.env.DATABASE_URL);
const databaseName = databaseUrl.pathname.slice(1);
const adminDatabaseUrl = new URL(process.env.DATABASE_URL);
adminDatabaseUrl.pathname = "/postgres";

let app;
let pool;
let server;
let baseUrl;
let residentToken;
let adminToken;

async function recreateDatabase() {
  const adminClient = new Client({ connectionString: adminDatabaseUrl.toString() });
  await adminClient.connect();
  const exists = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = $1", [databaseName]);
  if (!exists.rows[0]) {
    await adminClient.query(`CREATE DATABASE ${databaseName}`);
  }
  await adminClient.end();

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE");
  await client.query("CREATE SCHEMA public");
  const schema = fs.readFileSync(path.join(__dirname, "../database/schema.sql"), "utf8");
  await client.query(schema);

  const society = await client.query(
    "INSERT INTO societies (name, code, created_on) VALUES ($1,$2,$3) RETURNING id",
    ["Default Society", "DEFAULT", "2025-01-01"]
  );

  const adminHash = bcrypt.hashSync("pass123", 10);
  const residentHash = bcrypt.hashSync("pass123", 10);

  const flatOne = await client.query(
    "INSERT INTO flats (flat_number, owner_name, email, phone, flat_type, society_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    ["A-101", "Resident One", "res@example.com", "9999999999", "2BHK", society.rows[0].id, "2025-01-01"]
  );
  const flatTwo = await client.query(
    "INSERT INTO flats (flat_number, owner_name, email, phone, flat_type, society_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    ["A-202", "Resident Two", "two@example.com", "8888888888", "2BHK", society.rows[0].id, "2025-01-01"]
  );

  await client.query(
    "INSERT INTO users (name, email, password, role, phone) VALUES ($1,$2,$3,'admin',$4)",
    ["Admin One", "admin@example.com", adminHash, "7777777777"]
  );
  await client.query(
    "INSERT INTO users (name, email, password, role, phone, flat_id) VALUES ($1,$2,$3,'resident',$4,$5)",
    ["Resident One", "res@example.com", residentHash, "9999999999", flatOne.rows[0].id]
  );
  await client.query(
    "INSERT INTO users (name, email, password, role, phone, flat_id) VALUES ($1,$2,$3,'resident',$4,$5)",
    ["Resident Two", "two@example.com", residentHash, "8888888888", flatTwo.rows[0].id]
  );

  await client.query(
    "INSERT INTO subscription_plans (flat_type, monthly_amount, effective_from) VALUES ($1,$2,$3)",
    ["2BHK", 1500, "2026-01-01"]
  );

  await client.query(
    "INSERT INTO monthly_records (flat_id, month, year, amount, status) VALUES ($1,$2,$3,$4,$5), ($6,$7,$8,$9,$10), ($11,$12,$13,$14,$15)",
    [
      flatOne.rows[0].id, 5, 2026, 1500, "PENDING",
      flatOne.rows[0].id, 4, 2026, 1500, "PAID",
      flatTwo.rows[0].id, 5, 2026, 1500, "PENDING"
    ]
  );
  await client.query(
    "INSERT INTO payments (flat_id, month, year, amount, payment_mode, transaction_id) VALUES ($1,$2,$3,$4,$5,$6)",
    [flatOne.rows[0].id, 4, 2026, 1500, "ONLINE", "pay_seed_1"]
  );
  await client.query(
    "UPDATE monthly_records SET payment_mode = 'ONLINE', payment_date = NOW() WHERE flat_id = $1 AND month = 4 AND year = 2026",
    [flatOne.rows[0].id]
  );

  await client.end();
}

async function jsonRequest(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  return {
    status: res.status,
    body: text ? JSON.parse(text) : null
  };
}

test.before(async () => {
  await recreateDatabase();
  app = require("../app");
  pool = require("../config/db");
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  const adminLogin = await jsonRequest(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.com", password: "pass123" })
  });
  adminToken = adminLogin.body.token;

  const residentLogin = await jsonRequest(`${baseUrl}/api/user/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "res@example.com", password: "pass123" })
  });
  residentToken = residentLogin.body.token;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
  if (pool) {
    await pool.end();
  }
});

test("health endpoint responds", async () => {
  const res = await jsonRequest(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: "ok" });
});

test("admin and resident login succeed", async () => {
  assert.ok(adminToken);
  assert.ok(residentToken);
});

test("resident forgot password flow issues reset link and updates password", async () => {
  const forgot = await jsonRequest(`${baseUrl}/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "res@example.com",
      role: "resident"
    })
  });

  assert.equal(forgot.status, 200);
  assert.ok(forgot.body.reset_link);

  const token = new URL(forgot.body.reset_link).searchParams.get("token");
  assert.ok(token);

  const reset = await jsonRequest(`${baseUrl}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token,
      new_password: "pass456"
    })
  });

  assert.equal(reset.status, 200);

  const login = await jsonRequest(`${baseUrl}/api/user/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "res@example.com",
      password: "pass456"
    })
  });
  assert.equal(login.status, 200);
});

test("admin dashboard returns financial health summary", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/dashboard`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.totalFlats, 2);
  assert.equal(res.body.totalCollected, 1500);
  assert.equal(res.body.pendingPayments, 2);
  assert.equal(res.body.pendingAmount, 3000);
  assert.ok(Array.isArray(res.body.paymentModeBreakdown));
  assert.ok(Array.isArray(res.body.monthlyTrend));
});

test("monthly records list shows every active flat for a selected month", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records?month=6&year=2026`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.length, 2);
  assert.ok(res.body.every((row) => row.status === "PENDING"));
  assert.ok(res.body.every((row) => row.can_mark_paid === true));
});

test("resident dashboard returns current month status summary", async () => {
  const res = await jsonRequest(`${baseUrl}/api/user/dashboard`, {
    headers: {
      Authorization: `Bearer ${residentToken}`
    }
  });

  assert.equal(res.status, 200);
  assert.ok("currentMonth" in res.body);
  assert.ok("currentYear" in res.body);
  assert.ok("currentBill" in res.body);
  assert.ok(Array.isArray(res.body.history));
});

test("admin can create a society", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/societies`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Sunrise Residency",
      code: "SUN-1",
      created_on: "2025-01-01"
    })
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.name, "Sunrise Residency");
});

test("admin can update another user's role but not remove their own admin role", async () => {
  const createResidentRes = await jsonRequest(`${baseUrl}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Role Target",
      email: "role-target@example.com",
      phone: "9000000000",
      password: "pass123"
    })
  });
  assert.equal(createResidentRes.status, 201);

  const promoteRes = await jsonRequest(`${baseUrl}/api/admin/users/${createResidentRes.body.id}/role`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ role: "admin" })
  });
  assert.equal(promoteRes.status, 200);
  assert.equal(promoteRes.body.role, "admin");

  const selfDemoteRes = await jsonRequest(`${baseUrl}/api/admin/users/1/role`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ role: "resident" })
  });
  assert.equal(selfDemoteRes.status, 409);
});

test("resident payment order uses resident flat and returns order", async () => {
  const res = await jsonRequest(`${baseUrl}/api/payments/order`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${residentToken}`
    },
    body: JSON.stringify({ month: 5, year: 2026, flat_id: 9999 })
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.order.notes.flat_id, 1);
  assert.equal(res.body.order.receipt, "1-5-2026");
});

test("resident cannot read another flat receipt", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const inserted = await client.query(
    "INSERT INTO payments (flat_id, month, year, amount, payment_mode, transaction_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [2, 4, 2026, 1500, "ONLINE", "pay_seed_other"]
  );
  await client.end();

  const res = await jsonRequest(`${baseUrl}/api/user/receipt/${inserted.rows[0].id}`, {
    headers: { Authorization: `Bearer ${residentToken}` }
  });

  assert.equal(res.status, 404);
});

test("resident subscription detail returns bill breakdown", async () => {
  const res = await jsonRequest(`${baseUrl}/api/user/subscriptions/2026/5`, {
    headers: { Authorization: `Bearer ${residentToken}` }
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.summary.flat_number, "A-101");
  assert.equal(res.body.summary.amount, 1500);
  assert.equal(res.body.breakdown.length, 1);
  assert.equal(res.body.breakdown[0].amount, 1500);
  assert.equal(res.body.totals.total, 1500);
});

test("admin mark paid creates payment record", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/1/mark-paid`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ payment_mode: "CASH" })
  });

  assert.equal(res.status, 200);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const payments = await client.query("SELECT * FROM payments WHERE flat_id = 1 AND month = 5 AND year = 2026");
  await client.end();

  assert.equal(payments.rows.length, 1);
  assert.equal(payments.rows[0].payment_mode, "CASH");
});

test("admin notifications save cleanly when FCM is not configured", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/notifications`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ title: "Test Notice", message: "Check notification path" })
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.push.skipped, true);
  assert.equal(res.body.email.skipped, true);
});

test("duplicate active flat number is rejected", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: " a-101 ",
      flat_type: "2BHK"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "An active flat with this flat number already exists");
});

test("flat with bills or payments can be deactivated while keeping history", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "H-900",
      flat_type: "2BHK",
      owner_name: "History Owner",
      ownership_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query(
    "INSERT INTO monthly_records (flat_id, month, year, amount, status, payment_mode, payment_date) VALUES ($1,$2,$3,$4,$5,$6,NOW())",
    [createFlatRes.body.id, 2, 2026, 1500, "PAID", "CASH"]
  );
  await client.query(
    "INSERT INTO payments (flat_id, month, year, amount, payment_mode, transaction_id) VALUES ($1,$2,$3,$4,$5,$6)",
    [createFlatRes.body.id, 2, 2026, 1500, "CASH", "pay_history_flat"]
  );
  await client.end();

  const res = await jsonRequest(`${baseUrl}/api/admin/flats/${createFlatRes.body.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` }
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.is_active, false);
});

test("flat with an assigned resident can be deactivated and the flat number can be reused", async () => {
  const residentRes = await jsonRequest(`${baseUrl}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Resident Three",
      email: "three@example.com",
      phone: "7770000000",
      password: "pass123"
    })
  });
  assert.equal(residentRes.status, 201);

  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "C-404",
      flat_type: "2BHK",
      user_id: residentRes.body.id
    })
  });
  assert.equal(createFlatRes.status, 201);

  const res = await jsonRequest(`${baseUrl}/api/admin/flats/${createFlatRes.body.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` }
  });

  assert.equal(res.status, 200);

  const reuseRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "C-404",
      flat_type: "2BHK"
    })
  });

  assert.equal(reuseRes.status, 201);
});

test("flat creation writes society, ownership, and resident history", async () => {
  const residentRes = await jsonRequest(`${baseUrl}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Resident History",
      email: "history@example.com",
      phone: "7000000000",
      password: "pass123"
    })
  });
  assert.equal(residentRes.status, 201);

  const flatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "H-101",
      flat_type: "2BHK",
      owner_name: "Owner History",
      society_id: 1,
      user_id: residentRes.body.id,
      ownership_start_date: "2025-02-01",
      resident_start_date: "2025-02-01",
      society_start_date: "2025-02-01"
    })
  });
  assert.equal(flatRes.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const ownership = await client.query("SELECT * FROM flat_ownership_history WHERE flat_id = $1", [flatRes.body.id]);
  const residents = await client.query("SELECT * FROM flat_resident_assignments WHERE flat_id = $1", [flatRes.body.id]);
  const societies = await client.query("SELECT * FROM flat_society_assignments WHERE flat_id = $1", [flatRes.body.id]);
  await client.end();

  assert.equal(ownership.rows.length, 1);
  assert.equal(residents.rows.length, 1);
  assert.equal(societies.rows.length, 1);
});

test("flat type cannot be changed after billing exists", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/flats/1`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "A-101",
      flat_type: "3BHK"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "Cannot change flat type after bills or payments exist");
});

test("flat number cannot be changed after billing exists", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/flats/1`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "Z-999",
      flat_type: "2BHK"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "Cannot change flat number after bills or payments exist");
});

test("flat creation rejects flat_type longer than 10 characters", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "LONG-1",
      flat_type: "12345678901"
    })
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "flat_type must be one of: 2BHK, 3BHK, 4BHK");
});

test("flat creation rejects flat_type outside allowed options", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "BAD-1",
      flat_type: "5BHK"
    })
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "flat_type must be one of: 2BHK, 3BHK, 4BHK");
});

test("subscription update rejects overlapping effective date", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "O-101",
      flat_type: "4BHK",
      owner_name: "Overlap Owner",
      ownership_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const initialPlanRes = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "4BHK",
      monthly_amount: 2600,
      effective_from: "2026-01-01"
    })
  });
  assert.equal(initialPlanRes.status, 201);

  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "4BHK",
      monthly_amount: 1800,
      effective_from: "2026-01-01"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "New subscription must start after the current active subscription");
});

test("subscription update requires the first day of the month", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "2BHK",
      monthly_amount: 1800,
      effective_from: "2026-07-15"
    })
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "effective_from must be the first day of a month");
});

test("subscription update rejects flat_type outside allowed options", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "5BHK",
      monthly_amount: 4000,
      effective_from: "2026-07-01"
    })
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.error, "flat_type must be one of: 2BHK, 3BHK, 4BHK");
});

test("subscription update stores breakdown version", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "2BHK",
      monthly_amount: 1700,
      effective_from: "2026-06-01",
      breakdown: [{ label: "Maintenance", amount: 1700 }],
      notification_snapshot: { title: "June update" },
      report_snapshot: { section: "monthly" }
    })
  });

  assert.equal(res.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const breakdowns = await client.query(
    "SELECT * FROM subscription_plan_breakdown_versions WHERE subscription_plan_id = $1",
    [res.body.id]
  );
  await client.end();

  assert.equal(breakdowns.rows.length, 1);
  assert.equal(breakdowns.rows[0].version_no, 1);
});

test("subscription update accepts explicit effective_to for a bounded plan", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "4BHK",
      monthly_amount: 2100,
      effective_from: "2024-01-01",
      effective_to: "2024-12-31"
    })
  });

  assert.equal(res.status, 201);
  assert.equal(String(res.body.effective_to).slice(0, 10), "2024-12-31");
});

test("subscription edit updates an existing plan", async () => {
  const createRes = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "3BHK",
      monthly_amount: 2100,
      effective_from: "2024-01-01",
      effective_to: "2024-12-31"
    })
  });
  assert.equal(createRes.status, 201);

  const updateRes = await jsonRequest(`${baseUrl}/api/admin/subscriptions/${createRes.body.id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "3BHK",
      monthly_amount: 2200,
      effective_from: "2024-02-01",
      effective_to: "2024-11-30"
    })
  });

  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.body.monthly_amount, 2200);
  assert.equal(String(updateRes.body.effective_from).slice(0, 10), "2024-02-01");
  assert.equal(String(updateRes.body.effective_to).slice(0, 10), "2024-11-30");
});

test("subscription update rejects dates before society creation", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "S-201",
      flat_type: "4BHK",
      owner_name: "Society Guard",
      society_id: 1,
      society_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const res = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "4BHK",
      monthly_amount: 2200,
      effective_from: "2024-12-01"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "Subscription effective date cannot be before the society creation date");
});

test("monthly generation rejects a month that already has bills", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ month: 5, year: 2026 })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "Bills already exist for this month");
});

test("monthly generation skips flats without a matching subscription plan", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "B-303",
      flat_type: "3BHK",
      owner_name: "Planless Owner",
      ownership_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("UPDATE flats SET created_at = $1 WHERE id = $2", ["2025-01-01", createFlatRes.body.id]);
  await client.end();

  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ month: 1, year: 2026 })
  });

  assert.equal(res.status, 201);
  assert.ok(res.body.created >= 2);
  assert.ok(res.body.skipped_count >= 1);
  assert.deepEqual(res.body.skipped.find((item) => item.flat_id === createFlatRes.body.id), {
    flat_id: createFlatRes.body.id,
    flat_number: "B-303",
    reason: "missing_subscription_plan"
  });

  const verifyClient = new Client({ connectionString: process.env.DATABASE_URL });
  await verifyClient.connect();
  const generated = await verifyClient.query("SELECT * FROM monthly_records WHERE flat_id = $1 AND month = 1 AND year = 2026", [createFlatRes.body.id]);
  await verifyClient.end();
  assert.equal(generated.rows.length, 0);
});

test("monthly generation skips flats without an owner or resident", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "D-505",
      flat_type: "2BHK"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("UPDATE flats SET owner_name = NULL, email = NULL, phone = NULL WHERE id = $1", [createFlatRes.body.id]);
  await client.query("UPDATE flats SET created_at = $1 WHERE id = $2", ["2025-01-01", createFlatRes.body.id]);
  await client.end();

  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ month: 3, year: 2026 })
  });

  assert.equal(res.status, 201);
assert.ok(res.body.skipped.some((item) => item.flat_id === createFlatRes.body.id && item.reason === "missing_owner_resident"));
});

test("monthly generation skips flats created after the billing period", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "E-606",
      flat_type: "2BHK",
      owner_name: "Late Owner"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("UPDATE flats SET created_at = $1 WHERE id = $2", ["2026-08-10", createFlatRes.body.id]);
  await client.end();

  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ month: 2, year: 2026 })
  });

  assert.equal(res.status, 201);
assert.ok(res.body.skipped.some((item) => item.flat_id === createFlatRes.body.id && item.reason === "created_after_billing_period"));

  const verifyClient = new Client({ connectionString: process.env.DATABASE_URL });
  await verifyClient.connect();
  const generated = await verifyClient.query(
    "SELECT * FROM monthly_records WHERE flat_id = $1 AND month = 3 AND year = 2026",
    [createFlatRes.body.id]
  );
  await verifyClient.end();
  assert.equal(generated.rows.length, 0);
});

test("monthly generation allows historical billing when history predates flat created_at", async () => {
  const residentRes = await jsonRequest(`${baseUrl}/api/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Historical Resident",
      email: "historical@example.com",
      phone: "9333333333",
      password: "pass123"
    })
  });
  assert.equal(residentRes.status, 201);

  const createSocietyRes = await jsonRequest(`${baseUrl}/api/admin/societies`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      name: "Historical Society",
      code: "HIST1",
      created_on: "2025-01-01"
    })
  });
  assert.equal(createSocietyRes.status, 201);

  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "HIS-101",
      flat_type: "3BHK",
      owner_name: "Historical Owner",
      society_id: createSocietyRes.body.id,
      user_id: residentRes.body.id,
      ownership_start_date: "2025-01-01",
      resident_start_date: "2025-01-01",
      society_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const planRes = await jsonRequest(`${baseUrl}/api/admin/subscriptions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_type: "3BHK",
      monthly_amount: 1900,
      effective_from: "2025-01-01"
    })
  });
  assert.equal(planRes.status, 201);

  const res = await jsonRequest(`${baseUrl}/api/admin/monthly-records/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({ month: 12, year: 2025 })
  });

  assert.equal(res.status, 201);
  assert.ok(res.body.created >= 1);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const generated = await client.query(
    "SELECT * FROM monthly_records WHERE flat_id = $1 AND month = 12 AND year = 2025",
    [createFlatRes.body.id]
  );
  await client.end();

  assert.equal(generated.rows.length, 1);
  assert.equal(generated.rows[0].amount, 1900);
});

test("manual payment rejects partial amounts", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/payment-entry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_id: 2,
      month: 5,
      year: 2026,
      amount: 1000,
      payment_mode: "CASH"
    })
  });

  assert.equal(res.status, 409);
  assert.equal(res.body.error, "Partial payment is not supported. Remaining balance is 1500");
});

test("manual payment creates a missing monthly bill before marking it paid", async () => {
  const createFlatRes = await jsonRequest(`${baseUrl}/api/admin/flats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_number: "PAY-101",
      flat_type: "2BHK",
      owner_name: "Manual Payment Owner",
      ownership_start_date: "2025-01-01"
    })
  });
  assert.equal(createFlatRes.status, 201);

  const res = await jsonRequest(`${baseUrl}/api/admin/payment-entry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      flat_id: createFlatRes.body.id,
      month: 2,
      year: 2026,
      payment_mode: "UPI"
    })
  });

  assert.equal(res.status, 201);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const record = await client.query(
    "SELECT * FROM monthly_records WHERE flat_id = $1 AND month = 2 AND year = 2026",
    [createFlatRes.body.id]
  );
  await client.end();

  assert.equal(record.rows.length, 1);
  assert.equal(record.rows[0].status, "PAID");
  assert.equal(record.rows[0].payment_mode, "UPI");
});

test("resident payment verification rejects a second payment for the same bill", async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query(
    "INSERT INTO monthly_records (flat_id, month, year, amount, status) VALUES ($1,$2,$3,$4,$5)",
    [1, 12, 2025, 1500, "PENDING"]
  );
  await client.end();

  const sign = (orderId, paymentId) => crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const first = await jsonRequest(`${baseUrl}/api/payments/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${residentToken}`
    },
    body: JSON.stringify({
      razorpay_order_id: "order_test_one",
      razorpay_payment_id: "pay_test_one",
      razorpay_signature: sign("order_test_one", "pay_test_one"),
      month: 12,
      year: 2025
    })
  });
  assert.equal(first.status, 200);

  const second = await jsonRequest(`${baseUrl}/api/payments/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${residentToken}`
    },
    body: JSON.stringify({
      razorpay_order_id: "order_test_two",
      razorpay_payment_id: "pay_test_two",
      razorpay_signature: sign("order_test_two", "pay_test_two"),
      month: 12,
      year: 2025
    })
  });
  assert.equal(second.status, 409);
  assert.equal(second.body.error, "Already paid");
});

test("selected notifications are only visible to selected resident", async () => {
  const res = await jsonRequest(`${baseUrl}/api/admin/notifications`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      title: "Private Notice",
      message: "Only one resident should see this",
      audience_type: "selected",
      recipient_user_ids: [2]
    })
  });

  assert.equal(res.status, 201);

  const residentOne = await jsonRequest(`${baseUrl}/api/user/notifications`, {
    headers: { Authorization: `Bearer ${residentToken}` }
  });
  assert.equal(residentOne.status, 200);
  assert.ok(residentOne.body.some((item) => item.title === "Private Notice"));

  const residentTwoLogin = await jsonRequest(`${baseUrl}/api/user/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "two@example.com", password: "pass123" })
  });
  const residentTwoNotifications = await jsonRequest(`${baseUrl}/api/user/notifications`, {
    headers: { Authorization: `Bearer ${residentTwoLogin.body.token}` }
  });
  assert.equal(residentTwoNotifications.status, 200);
  assert.ok(!residentTwoNotifications.body.some((item) => item.title === "Private Notice"));
});

test("resident notification count drops after marking notifications as read", async () => {
  const create = await jsonRequest(`${baseUrl}/api/admin/notifications`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      title: "Read State Notice",
      message: "This should become read after opening the bell",
      audience_type: "selected",
      recipient_user_ids: [2]
    })
  });

  assert.equal(create.status, 201);

  const before = await jsonRequest(`${baseUrl}/api/user/notifications`, {
    headers: { Authorization: `Bearer ${residentToken}` }
  });
  assert.equal(before.status, 200);
  assert.ok(before.body.some((item) => item.title === "Read State Notice" && item.is_read === false));

  const markRead = await jsonRequest(`${baseUrl}/api/user/notifications/read`, {
    method: "POST",
    headers: { Authorization: `Bearer ${residentToken}` }
  });
  assert.equal(markRead.status, 200);

  const after = await jsonRequest(`${baseUrl}/api/user/notifications`, {
    headers: { Authorization: `Bearer ${residentToken}` }
  });
  assert.equal(after.status, 200);
  assert.ok(after.body.some((item) => item.title === "Read State Notice" && item.is_read === true));
});
