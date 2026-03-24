"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiRequest } from "../../services/api";
import Button from "../../components/ui/Button";
import Input from "../../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";

export default function ResidentResetPassword() {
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
      setMessage("Password updated. Redirecting to login...");
      setTimeout(() => router.push("/login"), 1200);
    } catch (err) {
      setError(err.message || "Failed to reset password");
    }
  }

  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="max-w-xl">
          <div className="inline-flex rounded-full border border-emerald-200/80 bg-white/80 px-4 py-2 text-xs font-medium uppercase tracking-[0.22em] text-emerald-700 shadow-sm">
            Resident Reset
          </div>
          <h1 className="mt-6 text-5xl font-bold tracking-tight text-neutral-900">Set a new password.</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">
            Opened from your reset link. Enter a new resident password to continue.
          </p>
        </div>

        <Card className="border-emerald-100/90">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl">Reset Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-3">
              <Input type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button className="w-full" variant="success" type="submit" disabled={!token}>
                Update Password
              </Button>
            </form>
            {!token ? <p className="mt-3 text-sm text-red-600">Reset token missing or invalid.</p> : null}
            {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
            {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
            <div className="mt-6">
              <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/login">
                Back to resident login
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
