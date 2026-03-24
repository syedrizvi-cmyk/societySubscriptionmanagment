const PDFDocument = require('pdfkit');
const pool = require("../config/db");
const monthlyQueries = require("../queries/monthlyQueries");

async function generateMonthlyRecordsPDF(req, res) {
  const { month, year } = req.params;
if (!isValidBillingPeriod(Number(month), Number(year))) {
    return res.status(400).json({ error: "Invalid billing period" });
  }

  try {
    const records = await pool.query(monthlyQueries.getRecordsByMonth, [month, year]);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="monthly-records-${month}-${year}.pdf"`);

    const doc = new PDFDocument();
    doc.pipe(res);

    doc.fontSize(20).text('Monthly Records Report', 50, 50);
    doc.fontSize(12).text(`Month: ${month}/${year}`, 50, 80);
    doc.moveDown();

    if (records.rows.length === 0) {
      doc.text('No records found', 50, doc.y);
    } else {
      // Header
      doc.fontSize(12).text(['Flat', 'Owner', 'Amount', 'Status', 'Paid Amount'], 50, doc.y);
      doc.moveDown();

      records.rows.forEach((r) => {
        doc.text([
          r.flat_number,
          r.owner_name,
          `₹${r.amount}`,
          r.status,
          `₹${r.paid_amount || 0}`
        ], 50, doc.y);
        doc.moveDown(0.5);
      });
    }

    doc.end();
  } catch (err) {
    res.status(500).json({ error: 'PDF generation failed' });
  }
}

function isValidBillingPeriod(month, year) {
  const parsedMonth = Number(month);
  const parsedYear = Number(year);
  return Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12
    && Number.isInteger(parsedYear) && parsedYear >= 2000;
}

module.exports = { generateMonthlyRecordsPDF };
