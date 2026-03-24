"use client";

import { useEffect, useState } from "react";
import { registerFcmToken } from "../services/fcm";
import { apiRequestAuth } from "../services/api";
import { getFcmTokenCookie, setFcmTokenCookie } from "../services/cookies";
import Button from "./ui/Button";
import Badge from "./ui/Badge";
import { Card, CardContent } from "./ui/Card";

function readPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export default function FcmRegister() {
  const [status, setStatus] = useState("");
  const [savedToken, setSavedToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [permission, setPermission] = useState("default");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const existing = getFcmTokenCookie();
    if (existing) {
      setSavedToken(existing);
    }

    function syncPermission() {
      setPermission(readPermission());
    }

    syncPermission();
    window.addEventListener("focus", syncPermission);
    document.addEventListener("visibilitychange", syncPermission);

    return () => {
      window.removeEventListener("focus", syncPermission);
      document.removeEventListener("visibilitychange", syncPermission);
    };
  }, []);

  async function enable() {
    setStatus("");
    setLoading(true);
    try {
      const token = await registerFcmToken();
      await apiRequestAuth("/api/user/notifications/token", {
        method: "POST",
        body: JSON.stringify({ token })
      });
      setFcmTokenCookie(token);
      setSavedToken(token);
      setPermission(readPermission());
      setStatus("Notifications enabled and token saved");
    } catch (err) {
      setPermission(readPermission());
      setStatus(err.message || "Failed to enable notifications");
    } finally {
      setLoading(false);
    }
  }

  const enabled = permission === "granted" && Boolean(savedToken);
  const blocked = permission === "denied";
  const unsupported = permission === "unsupported";

  return (
    <Card className="mt-4">
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-neutral-800">Browser Notifications</span>
            <Badge variant={enabled ? "success" : blocked ? "warning" : "neutral"}>
              {enabled ? "Enabled" : blocked ? "Blocked" : unsupported ? "Unsupported" : "Not Enabled"}
            </Badge>
          </div>

          {status ? <p className="text-sm text-neutral-700">{status}</p> : null}

          {savedToken ? (
            <p className="break-all text-xs text-emerald-700">
              Token saved: {savedToken.slice(0, 24)}...
            </p>
          ) : null}

          {!status && !savedToken && !blocked && !unsupported ? (
            <p className="text-xs text-neutral-500">
              Allow browser notifications when prompted to receive admin reminders.
            </p>
          ) : null}

          {blocked ? (
            <p className="text-xs text-amber-800">
              Notifications are blocked in your browser. Use the site settings near the address bar to allow notifications, then reload this page.
            </p>
          ) : null}

          {unsupported ? (
            <p className="text-xs text-amber-800">
              This browser does not support notifications for this app.
            </p>
          ) : null}
        </div>

        <Button onClick={enable} disabled={loading || blocked || unsupported} variant="success">
          {loading ? "Enabling..." : enabled ? "Recheck Notifications" : "Enable Notifications"}
        </Button>
      </CardContent>
    </Card>
  );
}
