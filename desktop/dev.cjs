// npm run electron:dev — starts Vite, waits for it, then opens Electron pointed at it.
const { spawn } = require("node:child_process");
const http = require("node:http");
const PORT = 5173;
const url = `http://localhost:${PORT}`;
const vite = spawn("npx", ["vite", "--port", String(PORT), "--strictPort"], { stdio: "inherit", shell: true, cwd: require("node:path").join(__dirname, "..") });
const wait = () => http.get(url, (r) => { r.resume(); launch(); }).on("error", () => setTimeout(wait, 400));
function launch() {
  const electron = spawn(require("electron"), ["."], { stdio: "inherit", env: { ...process.env, ELECTRON_DEV_URL: url } });
  electron.on("exit", () => { vite.kill(); process.exit(0); });
}
wait();
process.on("exit", () => vite.kill());
