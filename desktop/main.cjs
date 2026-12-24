/*
 * Electron shell for Clockwork (HandySolver).
 * - dev:  loads the Vite dev server (npm run dev (in desktop/))
 * - prod: serves the built `dist/` from a fixed local address, so the page has a real, stable
 *         origin. The app uses window.location.origin for Supabase sign-in / password-reset links,
 *         and keeps its session in localStorage, so file:// would break both.
 *         Add http://127.0.0.1:47831 under Supabase → Authentication → URL Configuration → Redirect URLs.
 */
const { app, BrowserWindow, Menu, Notification, desktopCapturer, dialog, ipcMain, safeStorage, session, shell, screen, systemPreferences } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createSealer, loadKey } = require("./seal.cjs");
const { pickScreen, macCaptureProblem } = require("./picker.cjs");
const { setupUpdates } = require("./updater.cjs");
const { setupRecordingDot } = require("./recording.cjs");

const PROD_HOST = "127.0.0.1";
// CLOCKWORK_PORT only exists for testing an unpackaged copy; an installed app ignores it.
const TEST_PORT = !app.isPackaged ? Number(process.env.CLOCKWORK_PORT) : 0;
const PROD_PORT = TEST_PORT || 47831;
const DEV_URL = process.env.ELECTRON_DEV_URL || "";
const ORIGIN = DEV_URL ? new URL(DEV_URL).origin : `http://${PROD_HOST}:${PROD_PORT}`;
const isMac = process.platform === "darwin";

app.setAppUserModelId("com.handysolver.clockwork"); // needed for Windows notifications

// One window only: a second launch just focuses the first.
if (TEST_PORT) app.setPath("userData", path.join(app.getPath("temp"), "clockwork-test")); // test copy: separate profile, so it can run beside the installed app
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let server = null;

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".txt": "text/plain", ".map": "application/json", ".webp": "image/webp",
};

/*
 * Sign-in hand-off. Google sign-in, password-reset and confirmation links open in the user's browser
 * and come back to this same address, but the browser has no access to the desktop window's session.
 * The app's own requests carry a marker header; a request without it (a real browser) gets this page,
 * which passes the sign-in tokens from the address to the desktop window and tells the user to switch back.
 */
const APP_HEADER = "x-clockwork-app";
const HANDOFF_PAGE = `<!doctype html><meta charset="utf-8"><title>Clockwork</title>
<style>body{font:16px system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#fff7f0;color:#222}
div{max-width:420px;text-align:center;padding:24px}h1{font-size:22px}p{color:#555}</style>
<div><h1 id="t">Opening Clockwork…</h1><p id="m"></p></div>
<script>
(async()=>{const t=document.getElementById("t"),m=document.getElementById("m");
const hasAuth=/access_token|refresh_token|code=|error|type=/.test(location.hash+location.search);
if(!hasAuth){t.textContent="Clockwork runs as a desktop app";m.textContent="Open the Clockwork app on this computer.";return;}
try{const r=await fetch("/__handoff",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({search:location.search,hash:location.hash})});
if(!r.ok)throw 0;history.replaceState(null,"","/");
t.textContent="You're signed in";m.textContent="Switch back to the Clockwork app. You can close this tab.";setTimeout(()=>window.close(),1500);}
catch{t.textContent="The Clockwork app isn't running";m.textContent="Start Clockwork, then open the link again.";}})();
</script>`;

function startStaticServer() {
  const root = path.join(__dirname, "web");
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      if (req.method === "POST" && req.url === "/__handoff") {
        // Only the handoff page itself (same origin) may post here, not other websites.
        if (req.headers.origin !== ORIGIN) { res.writeHead(403).end(); return; }
        let body = "";
        req.on("data", (c) => { body += c; if (body.length > 20000) req.destroy(); });
        req.on("end", () => {
          try {
            const { search = "", hash = "" } = JSON.parse(body);
            if (win) { { const q = new URLSearchParams(search); q.set("_handoff", Date.now()); win.loadURL(`${ORIGIN}/?${q}${hash}`).catch(() => {}); } /* different query = full reload; a hash-only change would not reload the page */ if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
            res.writeHead(win ? 204 : 503).end();
          } catch { res.writeHead(400).end(); }
        });
        return;
      }
      let file = path.normalize(path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        file = path.join(root, "index.html"); // SPA fallback
        if (!req.headers[APP_HEADER]) { res.writeHead(200, { "Content-Type": MIME[".html"] }).end(HANDOFF_PAGE); return; }
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    server.once("error", reject);
    server.listen(PROD_PORT, PROD_HOST, resolve);
  });
}

/*
 * Without "Screen Recording" permission macOS shows an app only its own windows and the bare wallpaper, so
 * screenshots would be useless. Say how to fix it. Resolves true if the user may share anyway.
 */
// "Share anyway" on the "can't see your other apps" message is remembered for this version of the app, so a Mac where
// the check is wrong is not asked at every clock-in. A real "no permission" is never remembered.
const SHARE_OK_FILE = () => path.join(app.getPath("userData"), "share-anyway.json");
const shareAnywayRemembered = () => { try { return JSON.parse(fs.readFileSync(SHARE_OK_FILE(), "utf8")).version === app.getVersion(); } catch { return false; } };
const rememberShareAnyway = () => { try { fs.writeFileSync(SHARE_OK_FILE(), JSON.stringify({ version: app.getVersion() })); } catch {} };

async function explainMacCapture(problem, details) {
  // "unsure": permission reads as granted but no other app's window is visible, so let the user decide.
  const buttons = ["Open settings", "Restart Clockwork", problem === "unsure" ? "Share anyway" : "Cancel"];
  const { response } = await dialog.showMessageBox(win, {
    type: "warning",
    message: problem === "unsure" ? "Clockwork can't see your other apps" : "Clockwork needs permission to record your screen",
    detail:
      "Open System Settings → Privacy & Security → Screen & System Audio Recording and turn on Clockwork, then restart Clockwork.\n\n" +
      "Already on? This happens after every update. Quit Clockwork, open Terminal and run:\n" +
      "tccutil reset ScreenCapture com.handysolver.clockwork\n" +
      "Then open Clockwork, clock in and allow it again.\n\n" +
      `Details for support: ${details}`,
    buttons,
    cancelId: 2,
  });
  if (response === 0) shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
  if (response === 1) { app.relaunch(); app.quit(); }
  const shareAnyway = response === 2 && problem === "unsure";
  if (shareAnyway) rememberShareAnyway();
  return shareAnyway;
}

function setupPermissions() {
  const ses = session.defaultSession;
  const allowed = new Set(["notifications", "media", "display-capture", "clipboard-sanitized-write", "fullscreen"]);
  const trusted = (url) => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };
  ses.setPermissionRequestHandler((wc, permission, cb, details) => cb(allowed.has(permission) && trusted(details.requestingUrl || wc.getURL())));
  ses.setPermissionCheckHandler((wc, permission, origin) => allowed.has(permission) && trusted(origin));

  // Mark the app's own requests so the local server can tell them from a browser opening the same address.
  if (!DEV_URL) ses.webRequest.onBeforeSendHeaders({ urls: [`${ORIGIN}/*`] }, (d, cb) => cb({ requestHeaders: { ...d.requestHeaders, [APP_HEADER]: "1" } }));

  // Screenshots: the app calls getDisplayMedia() from a click. Electron has no built-in picker, so ours asks
  // which screen or window to share, like the browser does. Nothing is recorded; the app only grabs still frames.
  ses.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      // Refusing = "the user pressed Cancel". Electron can throw when given no stream, which is expected.
      const deny = () => { try { callback({}); } catch {} };
      try {
        // Asking for the list also makes macOS add Clockwork to its Screen Recording settings. It can fail without permission.
        const sources = await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 480, height: 270 } }).catch(() => []);
        if (isMac) {
          const problem = macCaptureProblem(
            systemPreferences.getMediaAccessStatus("screen"),
            sources,
            BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId()),
          );
          const windows = sources.filter((s) => s.id.startsWith("window:")).length;
          const details = `macOS ${process.getSystemVersion()}, app ${app.getVersion()}, permission ${systemPreferences.getMediaAccessStatus("screen")}, ${windows} windows and ${sources.length - windows} screens listed`;
          if (problem && !(problem === "unsure" && shareAnywayRemembered()) && !(await explainMacCapture(problem, details))) return deny();
        }
        if (!sources.length) return deny();
        const source = await pickScreen(win, sources, String(screen.getPrimaryDisplay().id));
        if (source) callback({ video: source }); else deny();
      } catch {
        deny();
      }
    },
    // macOS 15 and later: use the system's own picker. It lists every window and screen without the Screen Recording
    // permission (which macOS often keeps hiding from an updated app), and then this handler is not called at all.
    // Older macOS, and every other system, keep using the handler above. CLOCKWORK_NO_SYSTEM_PICKER=1 switches it off.
    { useSystemPicker: isMac && !process.env.CLOCKWORK_NO_SYSTEM_PICKER },
  );
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(900, height),
    minWidth: 420,
    minHeight: 600,
    show: false,
    backgroundColor: "#ffffff",
    title: "Clockwork · HandySolver",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: Boolean(DEV_URL), // no DevTools in the installed app: its stored data is sealed, and the page is not for poking at
      backgroundThrottling: false, // keep timers & screenshots ticking while the window is hidden/minimised
    },
  });
  win.once("ready-to-show", () => win.show());
  win.on("closed", () => (win = null));

  // Anything that isn't the app itself opens in the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (new URL(url).origin !== ORIGIN) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  // Clicking a desktop notification should bring the app forward.
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  win.loadURL(DEV_URL || ORIGIN).catch(() => {});
}

/*
 * Sealing for offline data (see seal.cjs). The page asks this process to seal / open bytes; the key never leaves it.
 * Only the app's own page may ask.
 */
function setupSealing() {
  const keyFile = path.join(app.getPath("userData"), "seal.key");
  // Linux without a keyring (no gnome-keyring / kwallet) falls back to a "basic_text" store that protects nothing:
  // treat that as unavailable rather than pretending the key is safe.
  let canProtect = safeStorage.isEncryptionAvailable();
  if (canProtect && process.platform === "linux") {
    try { canProtect = safeStorage.getSelectedStorageBackend() !== "basic_text"; } catch { /* older API: keep as is */ }
  }
  const sealer = createSealer(
    loadKey(keyFile, {
      protect: (text) => (canProtect ? safeStorage.encryptString(text) : Buffer.from(text)),
      unprotect: (buf) => (canProtect ? safeStorage.decryptString(buf) : buf.toString()),
    }),
  );
  const fromApp = (e) => { try { return new URL(e.senderFrame.url).origin === ORIGIN; } catch { return false; } };
  ipcMain.handle("clockwork:seal", (e, data) => { if (!fromApp(e)) throw new Error("not allowed"); return sealer.seal(data); });
  // Diagnostic log of offline sync (ids, times, error messages; never screenshots or credentials).
  const logFile = path.join(app.getPath("userData"), "offline.log");
  try { if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1_000_000) fs.truncateSync(logFile, 0); } catch {}
  ipcMain.on("clockwork:log", (e, line) => {
    if (!fromApp(e)) return;
    fs.appendFile(logFile, `${new Date().toISOString()} ${String(line).slice(0, 600)}\n`, () => {});
  });
  ipcMain.handle("clockwork:unseal", (e, data) => { if (!fromApp(e)) throw new Error("not allowed"); return sealer.unseal(data); });
}

app.whenReady().then(async () => {
  // An installed app can't be started in a debugging mode that would expose its page or data.
  if (app.isPackaged && ["remote-debugging-port", "remote-debugging-pipe", "inspect", "inspect-brk"].some((f) => app.commandLine.hasSwitch(f))) return app.quit();
  setupSealing();
  if (!DEV_URL) {
    try { await startStaticServer(); }
    catch (err) {
      require("electron").dialog.showErrorBox("Clockwork can't start", `Port ${PROD_PORT} is in use or dist/ is missing.\n\n${err.message}`);
      return app.quit();
    }
  }
  setupPermissions();
  // Before the window exists, so it is watched for reloads and closing.
  setupRecordingDot({ getWindow: () => win, fromApp: (e) => { try { return new URL(e.senderFrame.url).origin === ORIGIN; } catch { return false; } } });
  if (!isMac) Menu.setApplicationMenu(null);
  createWindow();
  setupUpdates({ getWindow: () => win, fromApp: (e) => { try { return new URL(e.senderFrame.url).origin === ORIGIN; } catch { return false; } } });
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on("window-all-closed", () => { if (!isMac) app.quit(); });
app.on("before-quit", () => server?.close());
