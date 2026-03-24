"use client";

import { useEffect, useState } from "react";
import UserNav from "../../../components/UserNav";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";
import Badge from "../../../components/ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";

function currency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN")}`;
}

export default function SubscriptionDetail({ params }) {
  useAuthGuard("resident");
  const [detail, setDetail] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      try {
        const [year, month] = params.month.split("-");
        const data = await apiRequestAuth(`/api/user/subscriptions/${year}/${Number(month)}`);
        setDetail(data);
        if (data.summary?.payment_id) {
          const receiptData = await apiRequestAuth(`/api/user/receipt/${data.summary.payment_id}`);
          setReceipt(receiptData);
        } else {
          setReceipt(null);
        }
      } catch (err) {
        if (err.status === 401 || err.status === 403) return;
        setError("Failed to load subscription");
      }
    }
    load();
  }, [params.month]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <UserNav />
      <h1 className="text-2xl font-semibold">Subscription {params.month}</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Detailed monthly bill with full charge breakdown, payment date, and payment mode.
      </p>
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}

      <Card className="mt-6">
        <CardContent className="p-4 sm:p-6">
        {detail ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 text-sm">
              <Card>
                <CardHeader>
                  <CardTitle>Bill Summary</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                <p>Flat: {detail.summary.flat_number}</p>
                <p>Flat Type: {detail.summary.flat_type || "-"}</p>
                <p>
                  Status:{" "}
                  <Badge variant={detail.summary.status === "PAID" ? "success" : "warning"}>
                    {detail.summary.status}
                  </Badge>
                </p>
                <p>Total Amount: {currency(detail.summary.amount)}</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Payment Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                <p>Payment Mode: {detail.summary.payment_mode || "-"}</p>
                <p>Payment Date: {detail.summary.payment_date ? String(detail.summary.payment_date).slice(0, 10) : "-"}</p>
                <p>Transaction ID: {receipt?.transaction_id || detail.summary.transaction_id || "-"}</p>
                <p>Receipt ID: {receipt?.id || "-"}</p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Charge Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {detail.breakdown.map((item) => (
                  <div key={item.label} className="flex items-center justify-between">
                    <span>{item.label}</span>
                    <span>{currency(item.amount)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t pt-3">
                  <span>Subtotal</span>
                  <span>{currency(detail.totals.subtotal)}</span>
                </div>
                <div className="flex items-center justify-between font-semibold text-base">
                  <span>Total</span>
                  <span>{currency(detail.totals.total)}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <p className="text-neutral-500">Record not found</p>
        )}
        </CardContent>
      </Card>
    </main>
  );
}
