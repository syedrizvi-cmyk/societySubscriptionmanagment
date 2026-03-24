import { getAuthToken } from "./cookies";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

async function readResponse(res) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res.text();
}

export async function apiRequest(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  if (!res.ok) {
    const payload = await readResponse(res);
    const message = typeof payload === "string" ? payload : payload?.error || "Request failed";
    const err = new Error(message || "Request failed");
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return readResponse(res);
}

export async function apiRequestAuth(path, options = {}) {
  const token = typeof window !== "undefined" ? getAuthToken() : null;
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(`${BASE}${path}`, { ...options, headers, cache: "no-store" });
  if (!res.ok) {
    const payload = await readResponse(res);
    const message = typeof payload === "string" ? payload : payload?.error || "Request failed";
    const err = new Error(message || "Request failed");
    err.status = res.status;
    err.payload = payload;
    throw err;
  }
  return readResponse(res);
}
