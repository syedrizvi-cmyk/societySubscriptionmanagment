"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { clearAuthCookies, getAuthToken, getAuthUser } from "./cookies";

export function useAuthGuard(role) {
  const router = useRouter();
  const [user, setUser] = useState(null);

  useEffect(() => {
    const token = getAuthToken();
    const parsed = getAuthUser();

    if (!token || !parsed) {
      clearAuthCookies();
      router.push(role === "admin" ? "/admin/login" : "/login");
      return;
    }

    if (role && parsed.role !== role) {
      router.push(role === "admin" ? "/admin/login" : "/login");
      return;
    }

    setUser(parsed);
  }, [role, router]);

  return user;
}
