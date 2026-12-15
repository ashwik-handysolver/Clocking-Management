// Builds the web app from the repo root, copies it to desktop/web, then packages it with electron-builder.
// Usage: node build.cjs [--dir]   (--dir = unpacked app only, faster)
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: "inherit" });
if (!fs.existsSync(path.join(root, "node_modules"))) run("npm install", root);
run("npm run build", root); // uses the root .env.local for Supabase
fs.rmSync(path.join(__dirname, "web"), { recursive: true, force: true });
fs.cpSync(path.join(root, "dist"), path.join(__dirname, "web"), { recursive: true });
run(`npx electron-builder ${process.argv.includes("--dir") ? "--dir" : "--win"}`, __dirname);
