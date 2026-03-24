/* global self */
importScripts("https://www.gstatic.com/firebasejs/10.12.3/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.3/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyDOpdA6DBCx0Ku3PA2DgWH8lKWzlLkWJsc",
  authDomain: "society-sub-managment-5be9d.firebaseapp.com",
  projectId: "society-sub-managment-5be9d",
  storageBucket: "society-sub-managment-5be9d.firebasestorage.app",
  messagingSenderId: "931574575179",
  appId: "1:931574575179:web:aebd6067bb53a07dfa9dce"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage(function (payload) {
  const title = payload.notification?.title || "Notification";
  const options = {
    body: payload.notification?.body
  };
  self.registration.showNotification(title, options);
});
