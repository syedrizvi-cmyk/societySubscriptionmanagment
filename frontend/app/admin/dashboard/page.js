"use client";

import { useEffect, useState } from "react";
import AdminNav from "../../../components/AdminNav";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../../components/ui/Table";
import Badge from "../../../components/ui/Badge";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const CHART_COLORS = ["#0f766e", "#2563eb", "#d97706", "#dc2626", "#7c3aed"];

function currency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

function axisCurrency(value) {
  return `₹${Number(value || 0) / 1000}k`;
}

export default function AdminDashboard() {
  useAuthGuard("admin");
  const [stats, setStats] = useState(null);
  const [yearly, setYearly] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const data = await apiRequestAuth("/api/admin/dashboard");
        setStats(data);
        const year = new Date().getFullYear();
        const y = await apiRequestAuth(`/api/admin/reports/yearly?year=${year}`);
        setYearly(y);
      } catch (err) {
        if (err.status === 401 || err.status === 403) return;
        setError("Failed to load stats");
      }
    }
    load();
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="animate-slideUp">
      <AdminNav />
      <h1 className="text-3xl font-bold bg-gradient-to-r from-slate-700 to-slate-900 bg-clip-text text-transparent mb-8">
        Admin Dashboard
      </h1>
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}
      <p className="text-sm text-neutral-600">
        A bird&apos;s-eye view of the society&apos;s financial health with collections, pending dues, and monthly trends.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Total Flats</div>
            <div className="mt-1 text-2xl font-semibold">{stats ? stats.totalFlats : "--"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Total Collected</div>
            <div className="mt-1 text-2xl font-semibold">{stats ? currency(stats.totalCollected) : "--"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Pending Payments</div>
            <div className="mt-1 text-2xl font-semibold">{stats ? stats.pendingPayments : "--"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">Pending Amount</div>
            <div className="mt-1 text-2xl font-semibold">{stats ? currency(stats.pendingAmount) : "--"}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-5">
            <div className="text-sm text-neutral-500">This Month Collection Rate</div>
            <div className="mt-1 text-2xl font-semibold">{stats ? `${stats.collectionRate}%` : "--"}</div>
            <div className="mt-1 text-xs text-neutral-500">
              {stats ? `${currency(stats.thisMonthCollected)} collected` : ""}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-8 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Monthly Insights</CardTitle>
              <Badge variant="success">{stats ? `${stats.currentMonth}/${stats.currentYear}` : "Live"}</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-xl bg-emerald-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">Collected This Month</div>
                <div className="mt-2 text-2xl font-semibold text-emerald-900">
                  {stats ? currency(stats.thisMonthCollected) : "--"}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-amber-700">Pending This Month</div>
                <div className="mt-2 text-2xl font-semibold text-amber-900">
                  {stats ? currency(stats.thisMonthPendingAmount) : "--"}
                </div>
                <div className="mt-1 text-xs text-amber-800">
                  {stats ? `${stats.thisMonthBills} pending bills` : ""}
                </div>
              </div>
              <div className="rounded-xl bg-blue-50 p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-blue-700">Payment Modes</div>
                <div className="mt-2 space-y-2">
                  {stats?.paymentModeBreakdown?.slice(0, 3).map((item) => (
                    <div key={item.payment_mode} className="flex items-center justify-between gap-3 text-sm">
                      <span>{item.payment_mode}</span>
                      <span className="font-semibold">{currency(item.total)}</span>
                    </div>
                  ))}
                  {stats?.paymentModeBreakdown?.length === 0 ? <p className="text-sm text-neutral-500">No payment data yet</p> : null}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Collection Trend</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72">
              {stats && stats.monthlyTrend && stats.monthlyTrend.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.monthlyTrend} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#525252" }} />
                    <YAxis tickFormatter={axisCurrency} tick={{ fontSize: 12, fill: "#525252" }} width={54} />
                    <Tooltip formatter={(value) => currency(value)} />
                    <Line type="monotone" dataKey="total_collected" stroke="#059669" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-neutral-500">No trend data yet</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-8 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Payment Mode Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              {stats && stats.paymentModeBreakdown && stats.paymentModeBreakdown.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.paymentModeBreakdown}
                      dataKey="total"
                      nameKey="payment_mode"
                      innerRadius={60}
                      outerRadius={95}
                      paddingAngle={4}
                    >
                      {stats.paymentModeBreakdown.map((entry, index) => (
                        <Cell key={entry.payment_mode} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => currency(value)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-neutral-500">No payment data yet</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Yearly Collection Bars</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-80">
              {yearly.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={yearly} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#525252" }} />
                    <YAxis tickFormatter={axisCurrency} tick={{ fontSize: 12, fill: "#525252" }} width={54} />
                    <Tooltip formatter={(value) => currency(value)} />
                    <Bar dataKey="total_collected" radius={[8, 8, 0, 0]} fill="#2563eb" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-neutral-500">No yearly collection data</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-8">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Pending Payments</CardTitle>
            <Badge variant="warning">Latest 10</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
              <tr>
                <TH>Flat</TH>
                <TH>Owner</TH>
                <TH>Month</TH>
                <TH>Amount</TH>
              </tr>
            </THead>
            <TBody>
              {stats?.pendingList?.map((p) => (
                <TR key={p.id}>
                  <TD>{p.flat_number}</TD>
                  <TD>{p.owner_name}</TD>
                  <TD>{p.month}/{p.year}</TD>
                  <TD className="font-medium">{currency(p.amount)}</TD>
                </TR>
              ))}
              {stats && stats.pendingList && stats.pendingList.length === 0 ? (
                <TR><TD className="text-neutral-500" colSpan={4}>No pending payments</TD></TR>
              ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mt-8">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Recent Payments</CardTitle>
            <Badge variant="info">Latest 10</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
              <tr>
                <TH>Flat</TH>
                <TH>Month</TH>
                <TH>Amount</TH>
                <TH>Mode</TH>
                <TH>Date</TH>
              </tr>
            </THead>
            <TBody>
              {stats?.recentPayments?.map((p) => (
                <TR key={p.id}>
                  <TD>{p.flat_number}</TD>
                  <TD>{p.month}/{p.year}</TD>
                  <TD className="font-medium">{currency(p.amount)}</TD>
                  <TD>{p.payment_mode}</TD>
                  <TD>{String(p.created_at).slice(0, 10)}</TD>
                </TR>
              ))}
              {stats && stats.recentPayments && stats.recentPayments.length === 0 ? (
                <TR><TD className="text-neutral-500" colSpan={5}>No payments</TD></TR>
              ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Yearly Collections</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {yearly.map((row) => (
              <div key={row.month} className="flex items-center gap-3">
                <div className="w-10 text-sm text-neutral-600">{row.month}</div>
                <div className="h-3 rounded bg-emerald-500/80" style={{ width: `${Math.min(320, Number(row.total_collected || 0) / 10)}px` }}></div>
                <div className="text-sm font-medium">{currency(row.total_collected)}</div>
              </div>
            ))}
            {yearly.length === 0 ? <p className="text-neutral-500 text-sm">No data</p> : null}
          </div>
        </CardContent>
      </Card>
      </div>
    </main>
  );
}
