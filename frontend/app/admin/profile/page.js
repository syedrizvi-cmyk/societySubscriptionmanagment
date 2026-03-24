"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminNav from "../../../components/AdminNav";
import { clearAuthCookies, updateAuthUser } from "../../../services/cookies";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import Badge from "../../../components/ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";
import { apiRequestAuth } from "../../../services/api";
import { useAuthGuard } from "../../../services/useAuthGuard";

export default function AdminProfile() {
  const user = useAuthGuard("admin");
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [message, setMessage] = useState("");
  const [passForm, setPassForm] = useState({ new_password: "" });
  const [passMsg, setPassMsg] = useState("");
  const [users, setUsers] = useState([]);
  const [roleMsg, setRoleMsg] = useState("");

  useEffect(() => {
    if (user) {
      setForm({ name: user.name || "", email: user.email || "", phone: user.phone || "" });
    }
  }, [user]);

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    try {
      const data = await apiRequestAuth("/api/admin/users");
      setUsers(data);
    } catch {
      // ignore
    }
  }

  function onChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setMessage("");
    try {
      const res = await apiRequestAuth("/api/admin/profile", {
        method: "PUT",
        body: JSON.stringify(form)
      });
      updateAuthUser(res);
      setMessage("Profile updated");
    } catch (err) {
      setMessage("Update failed");
    }
  }

  async function onChangePassword(e) {
    e.preventDefault();
    setPassMsg("");
    try {
      await apiRequestAuth("/api/admin/profile/password", {
        method: "PUT",
        body: JSON.stringify(passForm)
      });
      setPassMsg("Password updated");
      setPassForm({ new_password: "" });
    } catch (err) {
      setPassMsg("Password update failed");
    }
  }

  async function updateRole(targetUser, nextRole) {
    setRoleMsg("");
    try {
      const updated = await apiRequestAuth(`/api/admin/users/${targetUser.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: nextRole })
      });
      setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      if (user && user.id === updated.id) {
        updateAuthUser({ ...user, role: updated.role });
      }
      setRoleMsg(`Updated ${updated.email} to ${updated.role}`);
    } catch (err) {
      setRoleMsg(err.message || "Role update failed");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <AdminNav />
      <h1 className="text-2xl font-semibold">Admin Profile</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Manage your admin details, reset your password, and adjust roles for linked users.
      </p>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Admin Details</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
                <Input name="name" placeholder="Name" value={form.name} onChange={onChange} />
                <Input name="email" placeholder="Email" value={form.email} onChange={onChange} />
                <Input className="sm:col-span-2" name="phone" placeholder="Phone" value={form.phone} onChange={onChange} />
                <Button className="sm:col-span-2 sm:w-fit" type="submit">Save Profile</Button>
              </form>
              {message ? <p className="mt-3 text-sm text-neutral-700">{message}</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Password</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={onChangePassword} className="grid gap-3">
                <Input
                  name="new_password"
                  type="password"
                  placeholder="New Password"
                  value={passForm.new_password}
                  onChange={(e) => setPassForm({ ...passForm, new_password: e.target.value })}
                />
                <Button className="w-full sm:w-fit" type="submit">Change Password</Button>
              </form>
              {passMsg ? <p className="mt-3 text-sm text-neutral-700">{passMsg}</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Session</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-neutral-600">Log out of the admin portal on this device.</p>
              <Button
                variant="outline"
                onClick={() => {
                  clearAuthCookies();
                  router.push("/");
                }}
              >
                Logout
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>User Roles</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-neutral-600">Promote or demote Google-linked users between resident and admin.</p>
            <div className="mt-4 space-y-3">
              {users.map((item) => (
                <div key={item.id} className="flex flex-col gap-3 rounded-[1.1rem] border border-neutral-200/80 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <div className="font-medium">{item.name || "Unnamed user"}</div>
                    <div className="text-neutral-600">{item.email || "No email"} {item.google_id ? "• Google linked" : ""}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={item.role === "admin" ? "info" : "neutral"}>Current: {item.role}</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={item.role === "resident"}
                      onClick={() => updateRole(item, "resident")}
                    >
                      Make Resident
                    </Button>
                    <Button
                      size="sm"
                      disabled={item.role === "admin"}
                      onClick={() => updateRole(item, "admin")}
                    >
                      Make Admin
                    </Button>
                  </div>
                </div>
              ))}
              {users.length === 0 ? <p className="text-sm text-neutral-500">No users found.</p> : null}
            </div>
            {roleMsg ? <p className="mt-3 text-sm text-neutral-700">{roleMsg}</p> : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
