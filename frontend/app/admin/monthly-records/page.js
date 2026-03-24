"use client";

import { useEffect, useMemo, useState } from "react";
import AdminNav from "../../../components/AdminNav";
import Button from "../../../components/ui/Button";
import Badge from "../../../components/ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../../components/ui/Table";
import { apiRequestAuth } from "../../../services/api";
import { getAuthToken } from "../../../services/cookies";
import { useAuthGuard } from "../../../services/useAuthGuard";

function currency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

export default function AdminMonthlyRecords() {
  useAuthGuard("admin");
  const [period, setPeriod] = useState("");
  const [records, setRecords] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const { month, year } = useMemo(() => {
    if (!period || !period.includes("-")) return { month: "", year: "" };
    const [y, m] = period.split("-");
    return { month: String(Number(m)), year: String(Number(y)) };
  }, [period]);

  useEffect(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    setPeriod(`${y}-${m}`);
  }, []);

  useEffect(() => {
    if (!month || !year) return;
    loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year]);

  async function loadRecords() {
    try {
      setError("");
      const data = await apiRequestAuth(`/api/admin/monthly-records?month=${month}&year=${year}`);
      setRecords(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
      setError("Failed to load records");
    }
  }

  async function downloadPDF() {
    if (!month || !year) return;
    try {
      const token = getAuthToken();
      const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
      const response = await fetch(`${base}/api/admin/monthly-records/${month}/${year}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `monthly-records-${month}-${year}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(`PDF download failed: ${err.message}`);
    }
  }

  async function generatePending() {
    try {
      setError("");
      setMessage("");
      await apiRequestAuth("/api/admin/monthly-records/generate", {
        method: "POST",
        body: JSON.stringify({ month: Number(month), year: Number(year) })
      });
      setMessage(`Pending bills generated for ${month}/${year}`);
      await loadRecords();
    } catch (err) {
      setError(err?.message || "Failed to generate selected month");
    }
  }

  async function backfillAllGaps() {
    try {
      setError("");
      setMessage("");
      await apiRequestAuth("/api/admin/monthly-records/pending", {
        method: "POST"
      });
      setMessage("Pending bills generated for historical gaps");
      await loadRecords();
    } catch (err) {
      setError(err?.message || "Failed to generate pending");
    }
  }

  async function markPaid(record) {
    try {
      setError("");
      setMessage("");
      await apiRequestAuth("/api/admin/payment-entry", {
        method: "POST",
        body: JSON.stringify({
          flat_id: record.flat_id,
          month: Number(month),
          year: Number(year),
          payment_mode: "CASH"
        })
      });
      setMessage(`Marked ${record.flat_number} as paid for ${month}/${year}`);
      await loadRecords();
    } catch (err) {
      setError(err?.message || "Failed to mark paid");
    }
  }

  const summary = useMemo(() => {
    return records.reduce((acc, record) => {
      if (record.status === "PAID") {
        acc.paid += 1;
        acc.paidAmount += Number(record.amount || 0);
      } else if (record.status === "PENDING") {
        acc.pending += 1;
        acc.pendingAmount += Number(record.amount || 0);
      } else {
        acc.other += 1;
      }
      return acc;
    }, { paid: 0, pending: 0, other: 0, paidAmount: 0, pendingAmount: 0 });
  }, [records]);

  const filteredRecords = useMemo(() => {
    if (statusFilter === "all") return records;
    if (statusFilter === "paid") {
      return records.filter((record) => record.status === "PAID");
    }
    if (statusFilter === "pending") {
      return records.filter((record) => record.status === "PENDING");
    }
    if (statusFilter === "issues") {
      return records.filter((record) => !["PAID", "PENDING"].includes(record.status));
    }
    return records;
  }, [records, statusFilter]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <AdminNav />
      <h1 className="text-2xl font-semibold">Monthly Records</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Shows every active flat for the selected month with paid or pending status. Admin can manually mark pending subscriptions as paid.
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <input
          className="h-11 rounded-xl border border-neutral-300/90 bg-white/95 px-3.5 text-sm outline-none transition duration-200 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        />
        <Button variant="success" onClick={downloadPDF} disabled={!month || !year}>Download PDF</Button>
        <Button onClick={generatePending}>Generate Selected Month</Button>
        <Button variant="secondary" onClick={backfillAllGaps}>Backfill All Gaps</Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="py-5">
          <div className="text-xs text-neutral-500">Paid Flats</div>
          <div className="mt-1 text-xl font-semibold">{summary.paid}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
          <div className="text-xs text-neutral-500">Pending Flats</div>
          <div className="mt-1 text-xl font-semibold">{summary.pending}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
          <div className="text-xs text-neutral-500">Paid Amount</div>
          <div className="mt-1 text-xl font-semibold">{currency(summary.paidAmount)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
          <div className="text-xs text-neutral-500">Pending Amount</div>
          <div className="mt-1 text-xl font-semibold">{currency(summary.pendingAmount)}</div>
          </CardContent>
        </Card>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className={`rounded px-3 py-2 text-sm ${statusFilter === "all" ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700"}`}
          onClick={() => setStatusFilter("all")}
          type="button"
        >
          All ({records.length})
        </button>
        <button
          className={`rounded px-3 py-2 text-sm ${statusFilter === "paid" ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-700"}`}
          onClick={() => setStatusFilter("paid")}
          type="button"
        >
          Paid ({summary.paid})
        </button>
        <button
          className={`rounded px-3 py-2 text-sm ${statusFilter === "pending" ? "bg-amber-600 text-white" : "bg-amber-50 text-amber-800"}`}
          onClick={() => setStatusFilter("pending")}
          type="button"
        >
          Pending ({summary.pending})
        </button>
        <button
          className={`rounded px-3 py-2 text-sm ${statusFilter === "issues" ? "bg-red-600 text-white" : "bg-red-50 text-red-700"}`}
          onClick={() => setStatusFilter("issues")}
          type="button"
        >
          Not Billable / Missing Plan ({summary.other})
        </button>
      </div>
      {message ? <p className="text-emerald-700 text-sm mt-2">{message}</p> : null}
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Monthly Entries</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
            <tr>
              <TH>Flat</TH>
              <TH>Owner</TH>
              <TH>Resident</TH>
              <TH>Amount</TH>
              <TH>Status</TH>
              <TH>Payment Mode</TH>
              <TH>Action</TH>
            </tr>
            </THead>
            <TBody>
            {filteredRecords.map((r) => (
              <TR key={`${r.flat_id}-${r.id || "derived"}`}>
                <TD>{r.flat_number}</TD>
                <TD>{r.owner_name || "-"}</TD>
                <TD>{r.resident_name || "-"}</TD>
                <TD>{r.amount ? currency(r.amount) : "-"}</TD>
                <TD>
                  <Badge
                    variant={
                      r.status === "PAID" ? "success" : r.status === "PENDING" ? "warning" : "neutral"
                    }
                  >
                    {r.status}
                  </Badge>
                  {r.reason ? <div className="text-xs text-neutral-500 mt-1">{r.reason}</div> : null}
                </TD>
                <TD>{r.payment_mode || "-"}</TD>
                <TD>
                  {!r.can_mark_paid ? "-" : (
                    <button className="text-blue-700" onClick={() => markPaid(r)}>Mark Paid</button>
                  )}
                </TD>
              </TR>
            ))}
            {filteredRecords.length === 0 ? (
              <TR><TD className="text-neutral-500" colSpan={7}>No records</TD></TR>
            ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </main>
  );
}
