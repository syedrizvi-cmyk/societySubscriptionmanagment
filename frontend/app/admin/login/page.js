"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiRequest } from "../../../services/api";
import { setAuthCookies } from "../../../services/cookies";
import Button from "../../../components/ui/Button";
import Input from "../../../components/ui/Input";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/Card";

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      const res = await apiRequest("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      setAuthCookies(res.token, res.user);
      router.push("/admin/dashboard");
    } catch (err) {
      setError("Invalid admin credentials");
    }
  }

  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto grid min-h-[calc(100vh-5rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="max-w-xl">
          <div className="inline-flex rounded-full border border-blue-200/80 bg-white/80 px-4 py-2 text-xs font-medium uppercase tracking-[0.22em] text-blue-700 shadow-sm">
            Admin Access
          </div>
          <div className="mt-4">
            <Link href="/">
              <Button variant="outline">Back to Home</Button>
            </Link>
          </div>
          <h1 className="mt-6 text-5xl font-bold tracking-tight text-neutral-900">Control billing operations with one clean admin workspace.</h1>
          <p className="mt-5 text-lg leading-8 text-neutral-600">
            Manage flats, subscription plans, monthly records, manual payments, reports, and notifications from a single admin portal.
          </p>
        </div>

        <Card className="border-blue-100/90">
          <CardHeader className="pb-4">
            <CardTitle className="text-xl">Admin Login</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-3">
              <Input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <div className="text-right">
                <Link className="text-sm font-medium text-blue-700 hover:underline" href="/admin/forgot-password">
                  Forgot password?
                </Link>
              </div>
              <Button className="w-full" variant="primary" type="submit">
                Login
              </Button>
              {error ? <p className="text-red-600 text-sm">{error}</p> : null}
            </form>

            <div className="mt-6 space-y-2">
              <a
                className="inline-flex text-sm font-medium text-blue-700 hover:underline"
                href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/auth/google?role=admin`}
              >
                Continue with Google
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
