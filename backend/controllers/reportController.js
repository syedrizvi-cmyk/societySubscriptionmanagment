const pool = require("../config/db");
const reportQueries = require("../queries/reportQueries");
const PDFDocument = require("pdfkit");

function sendCsv(res, filename, rows, headers) {
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename=${filename}`);
  res.write(headers.join(",") + "\n");
  for (const row of rows) {
    res.write(headers.map((h) => row[h]).join(",") + "\n");
  }
  res.end();
}

function sendPdf(res, title, rows, headers) {
  const doc = new PDFDocument();
  res.setHeader("Content-Type", "application/pdf");
  doc.pipe(res);
  doc.fontSize(16).text(title);
  doc.moveDown();
  doc.fontSize(10);
  doc.text(headers.join(" | "));
  doc.moveDown();
  rows.forEach((row) => {
    doc.text(headers.map((h) => row[h]).join(" | "));
  });
  doc.end();
}

async function monthlyReport(req, res) {
  const { month, year, format } = req.query;
  if (!month || !year) return res.status(400).json({ error: "month and year required" });
  const result = await pool.query(reportQueries.monthlyReport, [month, year]);
  const pendingRes = await pool.query(
    "SELECT COUNT(*) AS pending_count, COALESCE(SUM(amount),0) AS pending_amount FROM monthly_records WHERE month=$1 AND year=$2 AND status='PENDING'",
    [month, year]
  );
  const row = result.rows[0] || { month, year, total_collected: 0, payments_count: 0 };
  row.cash_total = row.cash_total || 0;
  row.upi_total = row.upi_total || 0;
  row.bank_total = row.bank_total || 0;
  row.online_total = row.online_total || 0;
  row.pending_count = Number(pendingRes.rows[0].pending_count);
  row.pending_amount = Number(pendingRes.rows[0].pending_amount);

  if (format === "csv") {
    return sendCsv(res, `monthly-${month}-${year}.csv`, [row], [
      "month",
      "year",
      "total_collected",
      "payments_count",
      "pending_count",
      "pending_amount",
      "cash_total",
      "upi_total",
      "bank_total",
      "online_total"
    ]);
  }
  if (format === "pdf") {
    return sendPdf(res, `Monthly Report ${month}/${year}`, [row], [
      "month",
      "year",
      "total_collected",
      "payments_count",
      "pending_count",
      "pending_amount",
      "cash_total",
      "upi_total",
      "bank_total",
      "online_total"
    ]);
  }

  res.json(row);
}

async function yearlyReport(req, res) {
  const { year, format } = req.query;
  if (!year) return res.status(400).json({ error: "year required" });
  const result = await pool.query(reportQueries.yearlyReport, [year]);
  const rows = result.rows;

  if (format === "csv") {
    return sendCsv(res, `yearly-${year}.csv`, rows, ["month", "total_collected"]);
  }
  if (format === "pdf") {
    return sendPdf(res, `Yearly Report ${year}`, rows, ["month", "total_collected"]);
  }

  res.json(rows);
}

module.exports = { monthlyReport, yearlyReport };
