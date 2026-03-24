"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import UserNav from "../../components/UserNav";
import { clearAuthCookies, updateAuthUser } from "../../services/cookies";
import Button from "../../components/ui/Button";
import Input from "../../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";
import { apiRequestAuth } from "../../services/api";
import { useAuthGuard } from "../../services/useAuthGuard";

export default function UserProfile() {
  const user = useAuthGuard("resident");
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [message, setMessage] = useState("");
  const [passForm, setPassForm] = useState({ current_password: "", new_password: "" });
  const [passMsg, setPassMsg] = useState("");

  useEffect(() => {
    if (user) {
      setForm({ name: user.name || "", email: user.email || "", phone: user.phone || "" });
    }
  }, [user]);

  function onChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function onSubmit(e) {
    e.preventDefault();
    setMessage("");
    try {
      const res = await apiRequestAuth("/api/user/profile", {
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
      await apiRequestAuth("/api/user/profile/password", {
        method: "PUT",
        body: JSON.stringify(passForm)
      });
      setPassMsg("Password updated");
      setPassForm({ current_password: "", new_password: "" });
    } catch (err) {
      setPassMsg("Password update failed");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
      <UserNav />
      <h1 className="text-2xl font-semibold">Profile</h1>
      <p className="mt-2 text-sm text-neutral-600">
        Update your contact details, keep your account secure, and sign out when needed.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Resident Details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
              <Input name="name" placeholder="Name" value={form.name} onChange={onChange} />
              <Input name="email" placeholder="Email" value={form.email} onChange={onChange} />
              <Input className="sm:col-span-2" name="phone" placeholder="Phone" value={form.phone} onChange={onChange} />
              <Button className="sm:col-span-2 sm:w-fit" type="submit" variant="success">Save Profile</Button>
            </form>
            {message ? <p className="mt-3 text-sm text-neutral-700">{message}</p> : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Password</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={onChangePassword} className="grid gap-3">
                <Input
                  name="current_password"
                  type="password"
                  placeholder="Current Password"
                  value={passForm.current_password}
                  onChange={(e) => setPassForm({ ...passForm, current_password: e.target.value })}
                />
                <Input
                  name="new_password"
                  type="password"
                  placeholder="New Password"
                  value={passForm.new_password}
                  onChange={(e) => setPassForm({ ...passForm, new_password: e.target.value })}
                />
                <Button className="w-full sm:w-fit" type="submit" variant="success">Change Password</Button>
              </form>
              {passMsg ? <p className="mt-3 text-sm text-neutral-700">{passMsg}</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Session</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-neutral-600">Sign out from this device and return to the home page.</p>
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
      </div>
    </main>
  );
}
