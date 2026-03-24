const fs = require("fs");
const path = require("path");

const root = process.cwd();
const entries = fs.readdirSync(root, { withFileTypes: true });

for (const entry of entries) {
  if (!entry.isDirectory()) continue;
  if (!entry.name.startsWith(".next")) continue;

  const target = path.join(root, entry.name);
  fs.rmSync(target, { recursive: true, force: true });
  console.log(`Removed ${entry.name}`);
}
