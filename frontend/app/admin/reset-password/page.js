"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiRequest } from "../../../services/api";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";

export default function AdminResetPassword() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const search = new URLSearchParams(window.location.search);
    setToken(search.get("token") || "");
  }, []);

  async function onSubmit(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: password })
      });
      setMessage("Password updated. Redirecting to admin login...");
      setTimeout(() => router.push("/admin/login"), 1200);
    } catch (err) {
      setError(err.message || "Failed to reset password");
    }
  }

  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="max-w-xl">
          <div className="inline-flex rounded-full border border-blue-200/80 bg-white/80 px-4 py-2 text-xs font-medium uppercase tracking-[0.22em] text-blue-700 shadow-sm">
            Admin Reset
          </div>
          <h1 className="mt-6 text-5xl font-bold tracking-tight text-neutral-900">Set a new admin password.</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">
            Opened from your reset link. Enter a new password to regain admin access.
          </p>
        </div>

        <Card className="border-blue-100/90">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl">Admin Reset Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-3">
              <Input type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button className="w-full" variant="primary" type="submit" disabled={!token}>
                Update Password
              </Button>
            </form>
            {!token ? <p className="mt-3 text-sm text-red-600">Reset token missing or invalid.</p> : null}
            {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
            {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
            <div className="mt-6">
              <Link className="text-sm font-medium text-blue-700 hover:underline" href="/admin/login">
                Back to admin login
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
