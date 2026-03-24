"use client";

const ONE_DAY = 60 * 60 * 24;
const THIRTY_DAYS = ONE_DAY * 30;

function cookieOptions(maxAge) {
  return `path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function setCookie(name, value, maxAge = THIRTY_DAYS) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)}; ${cookieOptions(maxAge)}`;
}

export function getCookie(name) {
  if (typeof document === "undefined") return null;
  const target = `${name}=`;
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(target));
  return match ? decodeURIComponent(match.slice(target.length)) : null;
}

export function removeCookie(name) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
}

export function setAuthCookies(token, user) {
  setCookie("auth_token", token);
  setCookie("auth_user", JSON.stringify(user));
}

export function getAuthToken() {
  return getCookie("auth_token");
}

export function getAuthUser() {
  const rawUser = getCookie("auth_user");
  if (!rawUser) return null;
  try {
    return JSON.parse(rawUser);
  } catch {
    removeCookie("auth_user");
    return null;
  }
}

export function updateAuthUser(user) {
  setCookie("auth_user", JSON.stringify(user));
}

export function clearAuthCookies() {
  removeCookie("auth_token");
  removeCookie("auth_user");
}

export function getFcmTokenCookie() {
  return getCookie("fcm_token");
}

export function setFcmTokenCookie(token) {
  setCookie("fcm_token", token, THIRTY_DAYS);
}
