import { initializeApp } from "firebase/app";
import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";

let app;
let messagingInstance;

function isConfiguredValue(value) {
  if (!value) return false;
  return !String(value).includes("your_firebase_");
}

function isLikelyValidVapidKey(value) {
  const normalized = String(value || "").trim();
  return /^[A-Za-z0-9_-]+$/.test(normalized) && normalized.length >= 80;
}

function ensureFirebaseConfigured() {
  const required = [
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY
  ];

  if (!required.every(isConfiguredValue)) {
    throw new Error("Firebase notification config is missing");
  }

  if (!isLikelyValidVapidKey(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY)) {
    throw new Error("Firebase VAPID key is invalid");
  }
}

function initFirebase() {
  if (app) return app;
  ensureFirebaseConfigured();
  app = initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  });
  return app;
}

async function getMessagingInstance() {
  ensureFirebaseConfigured();
  const supported = await isSupported();
  if (!supported) throw new Error("This browser does not support Firebase messaging");
  initFirebase();
  if (!messagingInstance) {
    messagingInstance = getMessaging(app);
  }
  return messagingInstance;
}

export async function registerFcmToken() {
  ensureFirebaseConfigured();
  if (!window.isSecureContext) throw new Error("Notifications need a secure context (localhost is okay)");
  if (!("Notification" in window)) throw new Error("Notifications not supported");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notification permission denied");

  if (!("serviceWorker" in navigator)) throw new Error("Service workers are not supported in this browser");
  const serviceWorkerRegistration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  await navigator.serviceWorker.ready;

  const messaging = await getMessagingInstance();
  const token = await getToken(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration
  });
  if (!token) throw new Error("FCM token was not generated");
  return token;
}

export async function subscribeForegroundMessages(callback) {
  const messaging = await getMessagingInstance();
  return onMessage(messaging, callback);
}
