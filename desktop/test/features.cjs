/*
 * CI check of the desktop-only features on the system it runs on: the share picker and update detection.
 * Run from desktop/:  npx electron test/features.cjs     (prints PASS / FAIL / SKIP lines, exit code 1 on any FAIL)
 */
const { app, BrowserWindow, desktopCapturer, session, screen, systemPreferences } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { pickScreen, macCaptureProblem } = require("../picker.cjs");
const { setupUpdates, isTeamSigned } = require("../updater.cjs");

const PORT = 47962;
const URL_ = `http://127.0.0.1:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const report = (ok, name, detail = "") => { if (ok === false) failed = true; console.log(`${ok === null ? "SKIP" : ok ? "PASS" : "FAIL"} ${name}${detail ? " - " + detail : ""}`); };

// A made-up newer release, with the file name each system looks for.
const payload = crypto.randomBytes(2 * 1024 * 1024);
const sha = crypto.createHash("sha512").update(payload).digest("base64");
const file = process.platform === "linux" ? "new.AppImage" : process.platform === "darwin" ? "new.zip" : "new.exe";
let latest = "999.0.0"; // raised mid-test to stand for a release published while the app is open
let forced = false; // the admin's "Require the latest version" switch
const yml = () => `version: ${latest}\nfiles:\n  - url: ${file}\n    sha512: ${sha}\n    size: ${payload.length}\npath: ${file}\nsha512: ${sha}\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`;
if (process.platform === "linux") { // the AppImage updater needs to know which file it would replace
  process.env.APPIMAGE = path.join(os.tmpdir(), "Clockwork-test.AppImage");
  fs.writeFileSync(process.env.APPIMAGE, "x");
}

async function testPicker(main) {
  if (process.platform === "darwin" && systemPreferences.getMediaAccessStatus("screen") !== "granted")
    return report(null, "share picker", "this machine has no Screen Recording permission");
  const sources = await desktopCapturer.getSources({ types: ["screen", "window"] });
  if (!sources.some((s) => s.id.startsWith("screen:"))) return report(null, "share picker", "no screen to share here");
  session.defaultSession.setDisplayMediaRequestHandler(async (_r, callback) => {
    const src = await pickScreen(main, await desktopCapturer.getSources({ types: ["screen", "window"] }), String(screen.getPrimaryDisplay().id));
    try { callback(src ? { video: src } : {}); } catch {}
  }, { useSystemPicker: false });
  const ask = () => main.webContents.executeJavaScript(`navigator.mediaDevices.getDisplayMedia({video:true}).then(s=>{const t=s.getVideoTracks()[0];const r="shared "+t.readyState;t.stop();return r},e=>"refused")`, true);
  const picker = async () => {
    for (let i = 0; i < 150; i++) {
      const w = BrowserWindow.getAllWindows().find((x) => x !== main);
      if (w && !w.webContents.isLoading() && w.isVisible()) return w;
      await wait(100);
    }
    throw new Error("the picker window did not appear");
  };
  const js = (w, code) => w.webContents.executeJavaScript(code, true).catch(() => {});
  let p = ask(); let w = await picker(); await wait(500);
  await js(w, "document.querySelector('#screen .card').click();document.getElementById('share').click()");
  let r = await p; report(r === "shared live", "picker: Share gives a live screen", r);
  p = ask(); w = await picker(); await js(w, "document.getElementById('cancel').click()");
  r = await p; report(r === "refused", "picker: Cancel refuses", r);
}

async function testUpdates(main) {
  process.env.CLOCKWORK_UPDATE_FEED = URL_;
  process.env.CLOCKWORK_POLICY_URL = URL_.replace(/\/$/, "") + "/policy";
  setupUpdates({ getWindow: () => main, fromApp: () => true });
  const state = async (want) => {
    let s = null;
    for (let i = 0; i < 40 && (s?.state !== want || s.version !== latest); i++) { await wait(500); s = await main.webContents.executeJavaScript("window.desktopApp.updates.status()"); }
    report(s?.state === want && s.version === latest, `updates: newer version is reported as "${want}"`, JSON.stringify(s));
    return s;
  };
  // macOS updates itself only when the app is signed with the team certificate; this test app is not.
  const team = "Authority=Clockwork Team Signing\nAuthority=Other\nSignature size=6112";
  report(isTeamSigned(team) && !isTeamSigned("Signature=adhoc\nTeamIdentifier=not set") && !isTeamSigned(team + "\nSignature=adhoc") && !isTeamSigned(""), "mac updates: only an app signed with the team certificate updates itself");
  if (process.platform === "darwin") return void (await state("manual"));
  await state("available");
  await wait(2000); // it must not download by itself
  await state("available");
  latest = "999.0.1";
  app.emit("browser-window-focus"); // the user switches back to the app
  await state("available");
  const required = async (want) => {
    let s = null;
    for (let i = 0; i < 20 && s?.required !== want; i++) { await wait(500); s = await main.webContents.executeJavaScript("window.desktopApp.updates.status()"); }
    report(s?.required === want, `updates: admin switch ${want ? "on requires" : "off does not require"} the update`, JSON.stringify(s));
  };
  await required(false);
  forced = true;
  app.emit("browser-window-focus");
  await required(true);
  forced = false;
  app.emit("browser-window-focus");
  await required(false);
  await main.webContents.executeJavaScript("window.desktopApp.updates.download(); 0");
  await state("ready");
}

app.on("window-all-closed", () => {});
function macPermissionLogic() {
  const own = ["window:11:0"];
  const mine = { id: "window:11:1" }, other = { id: "window:22:0" }, scr = { id: "screen:1:0" };
  const got = [
    macCaptureProblem("denied", [scr, other], own),
    macCaptureProblem("not-determined", [scr], own),
    macCaptureProblem("granted", [scr, mine], own),
    macCaptureProblem("granted", [scr, mine, other], own),
  ];
  report(JSON.stringify(got) === JSON.stringify(["denied", "denied", "unsure", null]), "mac permission: detects a missing permission", JSON.stringify(got));
}

app.whenReady().then(async () => {
  macPermissionLogic();
  const srv = http.createServer((q, res) => {
    const p = q.url.split("?")[0];
    if (/^\/latest(-mac|-linux)?\.yml$/.test(p)) return res.end(yml());
    if (p === "/policy") return res.end(JSON.stringify([{ force_update: forced }]));
    if (p === `/${file}`) return res.writeHead(200, { "Content-Length": payload.length }).end(payload);
    if (p === "/") return res.writeHead(200, { "Content-Type": "text/html" }).end("<p>test</p>");
    res.writeHead(404).end();
  }).listen(PORT, "127.0.0.1");
  try {
    const main = new BrowserWindow({ width: 900, height: 700, webPreferences: { preload: path.join(__dirname, "..", "preload.cjs"), sandbox: true, contextIsolation: true } });
    await main.loadURL(URL_);
    await testPicker(main).catch((e) => report(false, "share picker", e.message));
    await testUpdates(main).catch((e) => report(false, "updates", e.message));
  } catch (e) { report(false, "test setup", e.message); }
  srv.close();
  app.exit(failed ? 1 : 0); // exit() skips install-on-quit, so nothing is ever installed
});
setTimeout(() => { console.log("FAIL timed out"); app.exit(1); }, 120000);
