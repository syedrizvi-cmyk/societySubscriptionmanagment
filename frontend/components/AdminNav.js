"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui/cn";

const links = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/flats", label: "Flats" },
  { href: "/admin/subscriptions", label: "Subscriptions" },
  { href: "/admin/monthly-records", label: "Monthly Records" },
  { href: "/admin/payment-entry", label: "Payment Entry" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/notifications", label: "Notifications" },
  { href: "/admin/profile", label: "Profile" }
];

export default function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="mb-8">
      <div className="overflow-hidden rounded-[1.75rem] border border-white/70 bg-white/85 shadow-[var(--shadow-soft)] backdrop-blur-sm">
        <div className="flex flex-col gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-blue-900 px-5 py-5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-blue-100/80">Admin Portal</div>
            <div className="mt-1 font-semibold text-lg">Society Subscription</div>
          </div>
          <div className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs text-blue-50/90">
            Secure admin controls
          </div>
        </div>
        <div className="overflow-x-auto px-3 py-3">
          <div className="flex min-w-max gap-2">
          {links.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200",
                  active
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/20"
                    : "text-neutral-700 hover:bg-neutral-100"
                )}
              >
                {l.label}
              </Link>
            );
          })}
          </div>
        </div>
      </div>
    </nav>
  );
}
