"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { setAuthCookies } from "../../../services/cookies";

function decodeJwt(token) {
  try {
    const payload = token.split(".")[1];
    const decoded = JSON.parse(atob(payload));
    return decoded;
  } catch {
    return null;
  }
}

function OAuthCallbackContent() {
  const router = useRouter();
  const search = useSearchParams();
  const [error, setError] = useState("");

  useEffect(() => {
    const token = search.get("token");
    const err = search.get("error");
    if (err) {
      setError(err);
      return;
    }
    if (!token) {
      setError("Missing token");
      return;
    }

    const user = decodeJwt(token);
    if (!user) {
      setError("Invalid token");
      return;
    }

    setAuthCookies(token, user);

    if (user.role === "admin") {
      router.push("/admin/dashboard");
    } else {
      router.push("/dashboard");
    }
  }, [search, router]);

  return (
    <main className="max-w-xl mx-auto p-8">
      <h1 className="text-2xl font-semibold">OAuth Callback</h1>
      {error ? <p className="text-red-600 text-sm mt-2">{error}</p> : <p>Signing in...</p>}
    </main>
  );
}

export default function OAuthCallback() {
  return (
    <Suspense fallback={<main className="max-w-xl mx-auto p-8"><h1 className="text-2xl font-semibold">OAuth Callback</h1><p>Signing in...</p></main>}>
      <OAuthCallbackContent />
    </Suspense>
  );
}
