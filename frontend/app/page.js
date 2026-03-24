"use client";

import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-6xl flex-col justify-center">
        <div className="max-w-3xl">
          <div className="inline-flex rounded-full border border-neutral-200/80 bg-white/80 px-4 py-2 text-xs font-medium uppercase tracking-[0.25em] text-neutral-600 shadow-sm backdrop-blur-sm">
            Society Subscription Management
          </div>
          <h1 className="mt-6 max-w-4xl text-5xl font-bold tracking-tight text-neutral-900 sm:text-6xl">
            One place to manage society billing, resident dues, and payment visibility.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-neutral-600">
            Clean workflows for admins and residents with monthly billing, subscription plans, payment history, reports, and notifications.
          </p>
        </div>

        <div className="mt-12 grid w-full max-w-5xl gap-6 lg:grid-cols-2">
          <Link
            href="/login"
            className="group rounded-[1.8rem] border border-emerald-200/80 bg-white/88 p-8 shadow-[var(--shadow-soft)] transition-all duration-300 hover:-translate-y-1 hover:border-emerald-300 hover:shadow-2xl"
          >
            <div className="mb-6 inline-flex rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
              Resident Portal
            </div>
            <h2 className="text-3xl font-bold text-neutral-900">Track bills with clarity</h2>
            <p className="mt-3 max-w-md text-neutral-600">
              Residents can check monthly status, pay dues, open detailed bills, and revisit old receipts without confusion.
            </p>
            <div className="mt-8 text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">
              Open Resident Login
            </div>
          </Link>
          <Link
            href="/admin/login"
            className="group rounded-[1.8rem] border border-blue-200/80 bg-white/88 p-8 shadow-[var(--shadow-soft)] transition-all duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-2xl"
          >
            <div className="mb-6 inline-flex rounded-2xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
              Admin Portal
            </div>
            <h2 className="text-3xl font-bold text-neutral-900">Control collections and operations</h2>
            <p className="mt-3 max-w-md text-neutral-600">
              Admins can manage flats, subscription plans, monthly records, manual payments, reports, and resident reminders.
            </p>
            <div className="mt-8 text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
              Open Admin Login
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
