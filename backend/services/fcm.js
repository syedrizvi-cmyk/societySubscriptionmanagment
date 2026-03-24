const admin = require("firebase-admin");

let app;

function isConfiguredValue(value) {
  if (!value) return false;
  return !String(value).includes("your_firebase_") && !String(value).includes("...");
}

function init() {
  if (app) return app;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!isConfiguredValue(projectId) || !isConfiguredValue(clientEmail) || !isConfiguredValue(privateKey)) {
    return null;
  }

  try {
    app = admin.initializeApp({
      credential: admin.credential.cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n")
      })
    });
    return app;
  } catch (error) {
    console.error("FCM init failed:", error.message);
    return null;
  }
}

async function sendToTokens(tokens, payload) {
  const app = init();
  if (!app || !tokens.length) return { successCount: 0, failureCount: 0, skipped: true };
  try {
    return await admin.messaging().sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.message
      },
      data: payload.data || {}
    });
  } catch (error) {
    console.error("FCM send failed:", error.message);
    return { successCount: 0, failureCount: tokens.length, skipped: false, error: error.message };
  }
}

module.exports = { sendToTokens };
