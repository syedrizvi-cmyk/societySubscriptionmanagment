"use client";

import { useEffect, useState } from "react";
import UserNav from "../../components/UserNav";
import { apiRequestAuth } from "../../services/api";
import { useAuthGuard } from "../../services/useAuthGuard";
import FcmRegister from "../../components/FcmRegister";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../components/ui/Table";
import Badge from "../../components/ui/Badge";

function currency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

export default function UserDashboard() {
  useAuthGuard("resident");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const res = await apiRequestAuth("/api/user/dashboard");
        setData(res);
      } catch (err) {
        if (err.status === 401 || err.status === 403) return;
        setError("Failed to load dashboard");
      }
    }
    load();
  }, []);

  return (
    <main className="max-w-5xl mx-auto p-8">
      <UserNav />
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}
      <p className="mt-2 text-sm text-neutral-600">
        Quick summary of your current month subscription status, pending amount, payment history overview, and notifications.
      </p>

      {data?.flat ? (
        <Card className="mt-4">
          <CardContent className="py-5 text-sm">
            <div className="text-neutral-500">Your Flat</div>
            <div className="mt-1 font-semibold">
              {data.flat.flat_number} {data.flat.flat_type ? <span className="text-neutral-600 font-medium">({data.flat.flat_type})</span> : null}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-4 border rounded p-4 text-sm text-amber-800 bg-amber-50 border-amber-200">
          Your account is not linked to a flat yet. Ask admin to assign your resident to a flat.
        </div>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Pending Amount</div>
            <div className="mt-1 text-2xl font-semibold">{data ? currency(data.pending.total) : "--"}</div>
            <div className="text-sm text-neutral-700">{data ? `${data.pending.count} pending bill(s)` : "--"}</div>
            {data && Number(data.pending.total) > 0 && (
              <div className="mt-3">
                <a href={`/pay-now?month=${data.recentBills?.[0]?.month || ''}&year=${data.recentBills?.[0]?.year || ''}`} className="block bg-emerald-600 text-white text-center rounded px-4 py-2 font-medium hover:bg-emerald-700">
                  Pay Now {currency(data.pending.total)}
                </a>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Payment History</div>
            <div className="mt-1 text-2xl font-semibold">{data ? data.paid?.count : "--"}</div>
            <div className="text-sm text-neutral-700">{data ? `${currency(data.paid?.total)} paid till date` : "--"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Alerts</div>
            <div className="mt-1 text-2xl font-semibold">Bell Icon</div>
            <div className="text-sm text-neutral-700">Open the top-right bell to view notifications</div>
          </CardContent>
        </Card>
      </div>

      <FcmRegister />

      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Current Month Status</CardTitle>
            <Badge
              variant={
                data?.currentBill?.status === "PAID"
                  ? "success"
                  : data?.currentBill?.status === "PENDING"
                    ? "warning"
                    : "neutral"
              }
            >
              {data?.currentBill?.status || "NOT GENERATED"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="text-sm">
          {data?.currentBill ? (
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Billing Month</div>
                <div className="font-semibold">{data.currentBill.month}/{data.currentBill.year}</div>
              </div>
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Amount</div>
                <div className="font-semibold">{currency(data.currentBill.amount)}</div>
              </div>
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Payment Mode</div>
                <div className="font-semibold">{data.currentBill.payment_mode_paid || data.currentBill.payment_mode || "-"}</div>
              </div>
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Payment Date</div>
                <div className="font-semibold">{data.currentBill.payment_created_at ? String(data.currentBill.payment_created_at).slice(0, 10) : "-"}</div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-neutral-200 p-4 text-neutral-600">
              No current month record has been generated yet for {data?.currentMonth}/{data?.currentYear}.
            </div>
          )}
        </CardContent>
      </Card>

      {data?.recentBills?.[0] ? (
        <Card className="mt-6">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Latest Billed Record</CardTitle>
              <Badge variant={data.recentBills[0].status === "PAID" ? "success" : "warning"}>{data.recentBills[0].status}</Badge>
            </div>
          </CardHeader>
          <CardContent className="text-sm">
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Month</div>
                <div className="font-semibold">{data.recentBills[0].month}/{data.recentBills[0].year}</div>
              </div>
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Amount</div>
                <div className="font-semibold">{currency(data.recentBills[0].amount)}</div>
              </div>
              <div className="rounded-lg border border-neutral-200 p-3">
                <div className="text-neutral-500">Mode</div>
                <div className="font-semibold">{data.recentBills[0].payment_mode_paid || data.recentBills[0].payment_mode || "-"}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Recent Bills</CardTitle>
            <Badge variant="neutral">Last 6</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
              <tr>
                <TH>Month</TH>
                <TH>Amount</TH>
                <TH>Status</TH>
                <TH>Mode</TH>
              </tr>
            </THead>
            <TBody>
              {(data?.recentBills || []).map((r) => (
                <TR key={r.id}>
                  <TD>{r.month}/{r.year}</TD>
                  <TD className="font-medium">{currency(r.amount)}</TD>
                  <TD>
                    <Badge variant={r.status === "PAID" ? "success" : "warning"}>{r.status}</Badge>
                  </TD>
                  <TD>{r.payment_mode_paid || r.payment_mode || "-"}</TD>
                </TR>
              ))}
              {data && (data.recentBills || []).length === 0 ? (
                <TR><TD className="text-neutral-500" colSpan={4}>No bills yet</TD></TR>
              ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </main>
  );
}
