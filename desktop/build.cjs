// Builds the web app from the repo root, copies it to desktop/web, then packages it with electron-builder.
// Usage: node build.cjs [--dir] [--win|--mac|--linux]   (--dir = unpacked app only, faster; default target = this computer's system)
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: "inherit" });
if (!fs.existsSync(path.join(root, "node_modules"))) run("npm install", root);
run("npm run build", root); // uses the root .env.local for Supabase
fs.rmSync(path.join(__dirname, "web"), { recursive: true, force: true });
fs.cpSync(path.join(root, "dist"), path.join(__dirname, "web"), { recursive: true });
const arg = (n) => process.argv.includes(n);
const target = arg("--mac") ? "--mac" : arg("--linux") ? "--linux" : arg("--win") ? "--win" : process.platform === "darwin" ? "--mac" : process.platform === "linux" ? "--linux" : "--win";
// CI sets MAC_SIGN_IDENTITY to sign the Mac app with the team certificate instead of ad hoc (see the workflow).
const identity = target === "--mac" && process.env.MAC_SIGN_IDENTITY ? ` "-c.mac.identity=${process.env.MAC_SIGN_IDENTITY}"` : "";
run(`npx electron-builder ${arg("--dir") ? "--dir" : target} --publish never${identity}`, __dirname);
