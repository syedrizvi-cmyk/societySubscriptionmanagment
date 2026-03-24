"use client";

import { useEffect, useMemo, useState } from "react";
import AdminNav from "../../../components/AdminNav";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import Select from "../../../components/ui/Select";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";

export default function AdminPaymentEntry() {
  useAuthGuard("admin");
  const [period, setPeriod] = useState("");
  const [records, setRecords] = useState([]);
  const [flats, setFlats] = useState([]);
  const [form, setForm] = useState({ flat_id: "", payment_mode: "CASH", amount: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const { month, year } = useMemo(() => {
    if (!period || !period.includes("-")) return { month: "", year: "" };
    const [y, m] = period.split("-");
    return { month: Number(m), year: Number(y) };
  }, [period]);

  const pending = useMemo(() => {
    return records.filter((r) => {
      if (r.status !== "PENDING") return false;
      const paid = Number(r.paid_amount || 0);
      return paid <= 0;
    });
  }, [records]);
  const selectedRecord = useMemo(
    () => pending.find((r) => String(r.flat_id) === String(form.flat_id)) || null,
    [pending, form.flat_id]
  );
  const selectedFlat = useMemo(
    () => flats.find((flat) => String(flat.id) === String(form.flat_id)) || null,
    [flats, form.flat_id]
  );

  useEffect(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    setPeriod(`${y}-${m}`);
  }, []);

  useEffect(() => {
    if (!month || !year) return;
    loadPending();
  }, [month, year]);

  function onChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function loadPending() {
    setError("");
    setMessage("");
    try {
      const data = await apiRequestAuth(`/api/admin/monthly-records?month=${month}&year=${year}`);
      setRecords(data);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
      setError("Failed to load pending payments");
    }
  }

  async function loadFlats() {
    try {
      const data = await apiRequestAuth("/api/admin/flats");
      setFlats(data);
      setForm((current) => ({
        ...current,
        flat_id: current.flat_id || (data[0]?.id ? String(data[0].id) : "")
      }));
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
      setError("Failed to load flats");
    }
  }

  useEffect(() => {
    loadFlats();
  }, []);

  async function generateBills() {
    setError("");
    setMessage("");
    if (!month || !year) {
      setError("Select a billing month");
      return;
    }
    try {
      const res = await apiRequestAuth("/api/admin/monthly-records/generate", {
        method: "POST",
        body: JSON.stringify({ month: Number(month), year: Number(year) })
      });
      const count = res.created ?? 0;
      setMessage(
        count > 0
          ? `Generated ${count} missing bill(s) for ${month}/${year}.`
          : `No new bills needed for ${month}/${year}.`
      );
      await loadPending();
    } catch (err) {
      setError(err?.message || "Failed to generate bills");
    }
  }

  async function onSubmit(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    if (!form.flat_id) {
      setError("Select a flat");
      return;
    }
    try {
      const resolvedAmount = form.amount !== "" ? Number(form.amount) : undefined;
      await apiRequestAuth("/api/admin/payment-entry", {
        method: "POST",
        body: JSON.stringify({
          flat_id: Number(form.flat_id),
          month: Number(month),
          year: Number(year),
          amount: resolvedAmount,
          payment_mode: form.payment_mode
        })
      });
      setMessage("Payment recorded");
      setForm((current) => ({ ...current, payment_mode: "CASH", amount: "" }));
      await loadPending();
    } catch (err) {
      setError(err?.message || "Failed to record payment");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <AdminNav />
      <h1 className="text-2xl font-semibold">Manual Payment Entry</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Record offline payments against the selected month and generate missing bills when required.
      </p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Record Payment</CardTitle>
        </CardHeader>
        <CardContent>
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
          <Input className="w-auto" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
          <Button type="button" variant="outline" onClick={loadPending} disabled={!month || !year}>Refresh</Button>
          <Button
            type="button"
            variant="success"
            onClick={generateBills}
            disabled={!month || !year}
          >
            Generate missing bills
          </Button>
        </div>
        <p className="text-sm text-neutral-500 sm:col-span-2">
          Choose any flat. If the monthly bill is missing, the system will create that month&apos;s pending bill first when possible.
        </p>

        <Select className="sm:col-span-2" name="flat_id" value={form.flat_id} onChange={onChange}>
          {flats.map((flat) => {
            const displayName = flat.owner_name || flat.user_name || "—";
            return (
              <option key={flat.id} value={String(flat.id)}>
                {flat.flat_number} — {displayName}
              </option>
            );
          })}
          {flats.length === 0 ? <option value="">No flats found</option> : null}
        </Select>

        <div className="sm:col-span-2 text-sm text-neutral-600">
          {selectedFlat ? (
            <span>
              {selectedRecord
                ? `Pending bill found for ${selectedFlat.flat_number} — full amount ₹${selectedRecord.amount}`
                : `No pending bill found for ${selectedFlat.flat_number}. A bill will be created automatically for ${month}/${year} if the flat has a valid plan and is billable.`}
            </span>
          ) : (
            <span>Select a flat above.</span>
          )}
        </div>

        <Input
          name="amount"
          placeholder={selectedRecord ? `Default ₹${selectedRecord.amount}` : "Leave blank for full bill amount"}
          value={form.amount}
          onChange={onChange}
        />
        <Select name="payment_mode" value={form.payment_mode} onChange={onChange}>
          <option value="CASH">CASH</option>
          <option value="UPI">UPI</option>
          <option value="BANK">BANK</option>
        </Select>
        <Button type="submit" disabled={!form.flat_id || !month || !year}>Submit</Button>
      </form>
        </CardContent>
      </Card>
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}
      {message ? <p className="text-sm mt-2">{message}</p> : null}
    </main>
  );
}
