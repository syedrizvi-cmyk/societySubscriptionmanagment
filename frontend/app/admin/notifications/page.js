"use client";

import { useEffect, useState } from "react";
import AdminNav from "../../../components/AdminNav";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import Select from "../../../components/ui/Select";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../../components/ui/Table";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";

export default function AdminNotifications() {
  useAuthGuard("admin");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [list, setList] = useState([]);
  const [residents, setResidents] = useState([]);
  const [audienceType, setAudienceType] = useState("all");
  const [selectedResidents, setSelectedResidents] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function load() {
    try {
      const [notifications, residentList] = await Promise.all([
        apiRequestAuth("/api/admin/notifications"),
        apiRequestAuth("/api/admin/users?role=resident")
      ]);
      setList(notifications);
      setResidents(residentList);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return;
      setError("Failed to load notifications");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    try {
      const res = await apiRequestAuth("/api/admin/notifications", {
        method: "POST",
        body: JSON.stringify({
          title,
          message,
          audience_type: audienceType,
          recipient_user_ids: audienceType === "selected" ? selectedResidents : []
        })
      });
      setTitle("");
      setMessage("");
      setAudienceType("all");
      setSelectedResidents([]);
      if (res.push || res.email) {
        const pushText = res.push
          ? `Push ${res.push.success} success, ${res.push.failure} failed${res.push.skipped ? " (skipped)" : ""}`
          : "Push unavailable";
        const emailText = res.email
          ? `Email ${res.email.success} success, ${res.email.failure} failed${res.email.skipped ? " (skipped)" : ""}`
          : "Email unavailable";
        setInfo(`${pushText}. ${emailText}.`);
      }
      await load();
    } catch (err) {
      setError(err.message || "Failed to send notification");
    }
  }

  function toggleResident(id) {
    setSelectedResidents((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <AdminNav />
      <h1 className="text-2xl font-semibold">Notifications</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Send announcements to all residents or target selected recipients, then review your recent notification history.
      </p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Compose Notification</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea
              className="min-h-32 w-full rounded-xl border border-neutral-300/90 bg-white/95 px-3.5 py-3 text-sm outline-none transition duration-200 placeholder:text-neutral-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              placeholder="Message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            <div className="space-y-2 text-sm">
              <label className="block font-medium">Send To</label>
              <Select value={audienceType} onChange={(e) => setAudienceType(e.target.value)}>
                <option value="all">All Residents</option>
                <option value="selected">Selected Residents</option>
              </Select>
            </div>
            {audienceType === "selected" ? (
              <div className="max-h-56 overflow-auto rounded-[1.2rem] border border-neutral-200 bg-white/80 p-3 text-sm space-y-2">
                {residents.map((resident) => (
                  <label key={resident.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-neutral-50">
                    <input
                      type="checkbox"
                      checked={selectedResidents.includes(resident.id)}
                      onChange={() => toggleResident(resident.id)}
                    />
                    <span>{resident.name} ({resident.email})</span>
                  </label>
                ))}
                {residents.length === 0 ? <p className="text-neutral-500">No residents found</p> : null}
              </div>
            ) : null}
            <Button type="submit">Send Notification</Button>
          </form>
        </CardContent>
      </Card>

      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : null}
      {info ? <p className="text-emerald-700 text-sm mt-2">{info}</p> : null}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent Notifications</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead>
            <tr>
              <TH>Title</TH>
              <TH>Message</TH>
              <TH>Audience</TH>
              <TH>Created</TH>
            </tr>
            </THead>
            <TBody>
            {list.map((n) => (
              <TR key={n.id}>
                <TD>{n.title}</TD>
                <TD>{n.message}</TD>
                <TD>
                  {n.audience_type === "selected" ? `Selected (${n.recipients_count || 0})` : "All Residents"}
                </TD>
                <TD>{String(n.created_at).slice(0, 10)}</TD>
              </TR>
            ))}
            {list.length === 0 ? (
              <TR><TD className="text-neutral-500" colSpan={4}>No notifications</TD></TR>
            ) : null}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </main>
  );
}
