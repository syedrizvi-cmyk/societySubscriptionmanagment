const fs = require("fs");
const path = require("path");

function isConfiguredValue(value) {
  if (!value) return false;
  return !String(value).includes("your_firebase_");
}

function loadEnv() {
  const envPath = path.join(process.cwd(), ".env");
  const envLocalPath = path.join(process.cwd(), ".env.local");
  const envFiles = [envPath, envLocalPath];
  const env = { ...process.env };
  for (const file of envFiles) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, "utf8");
    content.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (!m) return;
      const key = m[1].trim();
      let val = m[2].trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      env[key] = val;
    });
  }
  return env;
}

const env = loadEnv();
const required = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID"
];

const missing = required.filter((k) => !isConfiguredValue(env[k]));
if (missing.length) {
  console.log("Skipping FCM service worker generation. Missing or placeholder:", missing.join(", "));
  process.exit(0);
}

const templatePath = path.join(process.cwd(), "public", "firebase-messaging-sw.template.js");
const outPath = path.join(process.cwd(), "public", "firebase-messaging-sw.js");
const template = fs.readFileSync(templatePath, "utf8");
const output = template
  .replace(/__FIREBASE_API_KEY__/g, env.NEXT_PUBLIC_FIREBASE_API_KEY)
  .replace(/__FIREBASE_AUTH_DOMAIN__/g, env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN)
  .replace(/__FIREBASE_PROJECT_ID__/g, env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)
  .replace(/__FIREBASE_STORAGE_BUCKET__/g, env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET)
  .replace(/__FIREBASE_MESSAGING_SENDER_ID__/g, env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID)
  .replace(/__FIREBASE_APP_ID__/g, env.NEXT_PUBLIC_FIREBASE_APP_ID);

fs.writeFileSync(outPath, output, "utf8");
console.log("Generated firebase-messaging-sw.js");
