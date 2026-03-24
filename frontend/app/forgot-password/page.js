"use client";

import { useState } from "react";
import Link from "next/link";
import { apiRequest } from "../../services/api";
import Button from "../../components/ui/Button";
import Input from "../../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/Card";

export default function ResidentForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [resetLink, setResetLink] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e) {
    e.preventDefault();
    setMessage("");
    setError("");
    setResetLink("");
    try {
      const res = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email, role: "resident" })
      });
      setMessage(res.message || "Reset link prepared.");
      setResetLink(res.reset_link || "");
    } catch (err) {
      setError(err.message || "Failed to prepare reset link");
    }
  }

  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="max-w-xl">
          <div className="inline-flex rounded-full border border-emerald-200/80 bg-white/80 px-4 py-2 text-xs font-medium uppercase tracking-[0.22em] text-emerald-700 shadow-sm">
            Resident Password Reset
          </div>
          <h1 className="mt-6 text-5xl font-bold tracking-tight text-neutral-900">Forgot your resident password?</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">
            Enter your registered email. If the account exists, a reset link will be prepared for you.
          </p>
        </div>

        <Card className="border-emerald-100/90">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl">Forgot Password</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-3">
              <Input placeholder="Registered email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button className="w-full" variant="success" type="submit">
                Send Reset Link
              </Button>
            </form>
            {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
            {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
            {resetLink ? (
              <p className="mt-3 text-sm text-neutral-700 break-all">
                Dev reset link: <a className="text-emerald-700 hover:underline" href={resetLink}>{resetLink}</a>
              </p>
            ) : null}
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
