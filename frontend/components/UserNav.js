"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui/cn";
import { apiRequestAuth } from "../services/api";
import { subscribeForegroundMessages } from "../services/fcm";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/pay-now", label: "Pay Now" },
  { href: "/profile", label: "Profile" }
];

export default function UserNav() {
  const pathname = usePathname();
  const [notes, setNotes] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const panelRef = useRef(null);
  const unreadCount = notes.filter((note) => !note.is_read).length;

  useEffect(() => {
    let active = true;

    async function loadNotifications() {
      try {
        const result = await apiRequestAuth("/api/user/notifications");
        if (!active) return;
        setNotes(Array.isArray(result) ? result : []);
        setError("");
      } catch (err) {
        if (!active || err.status === 401 || err.status === 403) return;
        setError("Notifications unavailable");
      }
    }

    loadNotifications();
    const intervalId = window.setInterval(loadNotifications, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    let unsubscribe;

    async function bindForegroundNotifications() {
      try {
        unsubscribe = await subscribeForegroundMessages((payload) => {
          const item = {
            id: `fg-${Date.now()}`,
            title: payload.notification?.title || "Notification",
            message: payload.notification?.body || "",
            created_at: new Date().toISOString(),
            is_read: false
          };
          setNotes((current) => [item, ...current]);
        });
      } catch {
      }
    }

    bindForegroundNotifications();
    return () => {
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (panelRef.current && !panelRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!open || unreadCount === 0) return;

    let active = true;

    async function markAsRead() {
      try {
        await apiRequestAuth("/api/user/notifications/read", { method: "POST" });
        if (!active) return;
        setNotes((current) => current.map((note) => ({ ...note, is_read: true })));
      } catch {
      }
    }

    markAsRead();
    return () => {
      active = false;
    };
  }, [open, unreadCount]);

  return (
    <nav className="relative z-50 mb-8">
      <div className="relative rounded-[1.75rem] border border-white/70 bg-white/85 shadow-[var(--shadow-soft)] backdrop-blur-sm">
        <div className="rounded-t-[1.75rem] bg-gradient-to-r from-emerald-900 via-teal-800 to-cyan-800 px-5 py-5 text-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.2em] text-emerald-100/80">Resident Portal</div>
            <div className="mt-1 font-semibold text-lg">Society Subscription</div>
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <div className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs text-emerald-50/90">
              Bills, receipts, payments
            </div>
            <div className="relative z-50" ref={panelRef}>
              <button
                type="button"
                onClick={() => setOpen((current) => !current)}
                className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white transition hover:bg-white/15"
                aria-label="Open notifications"
              >
                <span className="text-lg">🔔</span>
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 min-w-[1.35rem] rounded-full bg-amber-400 px-1.5 py-0.5 text-center text-[10px] font-semibold text-emerald-950">
                    {unreadCount}
                  </span>
                ) : null}
              </button>

              {open ? (
                <div className="absolute right-0 z-[100] mt-3 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-emerald-100 bg-white text-neutral-900 shadow-2xl shadow-emerald-950/15">
                  <div className="border-b border-neutral-100 bg-neutral-50 px-4 py-3">
                    <div className="text-sm font-semibold">Notifications</div>
                    <div className="text-xs text-neutral-500">Admin reminders and updates</div>
                  </div>
                  <div className="max-h-96 overflow-y-auto">
                    {error ? <div className="px-4 py-3 text-sm text-red-600">{error}</div> : null}
                    {!error && notes.length === 0 ? (
                      <div className="px-4 py-6 text-sm text-neutral-500">No notifications yet.</div>
                    ) : null}
                    {notes.slice(0, 8).map((note) => (
                      <div key={note.id} className="border-b border-neutral-100 px-4 py-3 last:border-b-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-sm font-semibold">{note.title}</div>
                          {!note.is_read ? <span className="mt-1 h-2.5 w-2.5 rounded-full bg-amber-400" /> : null}
                        </div>
                        <div className="mt-1 text-sm text-neutral-600">{note.message}</div>
                        {note.created_at ? (
                          <div className="mt-2 text-xs text-neutral-400">{String(note.created_at).slice(0, 16).replace("T", " ")}</div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-neutral-100 bg-neutral-50 px-4 py-2 text-xs text-neutral-500">
                    {unreadCount} unread of {notes.length} notification(s)
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        </div>
        <div className="overflow-x-auto rounded-b-[1.75rem] px-3 py-3">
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
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-600/20"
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
