/*
 * In-app updates. The app asks the latest GitHub release whether there is a newer version.
 * - Windows and Linux: says a new version exists; the user clicks "Download", then "Restart to update" (once downloaded,
 *   it also installs on quit). Nothing is downloaded until the user asks.
 * - macOS: same as Windows when the running app is signed with the team certificate (every release is signed with the same
 *   one, which is what lets macOS accept an update). Otherwise, or if an update fails, the app only says a new version
 *   exists and links to the download page.
 * It checks at start, every hour and when the window is opened again or brought to the front, so the bar appears while the app is open.
 * If the admin switches on "Require the latest version" on the download site, status.required is true and the page
 * blocks an outdated app until it is updated.
 * The page is told what is happening through window.desktopApp.updates (see preload.cjs).
 */
const { app, ipcMain, net, shell } = require("electron");
const { execFile } = require("node:child_process");
const path = require("node:path");

const TEAM_CERTIFICATE = "Clockwork Team Signing";
/** True if the output of `codesign -dvv` says the app is signed with the team certificate (and not ad hoc). */
const isTeamSigned = (output) => output.includes(`Authority=${TEAM_CERTIFICATE}`) && !/Signature=adhoc/.test(output);
// The running app's own signature (macOS). Anything unexpected counts as "not signed by the team".
const readSignature = () =>
  new Promise((resolve) => {
    const bundle = path.resolve(app.getPath("exe"), "..", "..", "..");
    execFile("/usr/bin/codesign", ["-dvv", bundle], { timeout: 15000 }, (_err, stdout, stderr) => resolve(isTeamSigned(`${stdout}\n${stderr}`)));
  });

const DOWNLOAD_PAGE = "https://apps-download.vercel.app";
// The download site's database. The publishable key is public by design; its rules only let anyone read the app list.
const SITE_KEY = "sb_publishable_b-8i8vid0E5qJYxhClg__g__fP1XeZ3";
const POLICY_URL = "https://wizrjcrojisqgtshrxbn.supabase.co/rest/v1/apps?select=force_update&app_key=eq.clockwork";
const CHECK_EVERY = 60 * 60 * 1000;
const FOCUS_GAP = 60 * 1000; // reopening or switching to the window checks too, but at most this often

function setupUpdates({ getWindow, fromApp }) {
  let status = { state: "idle" };
  let required = false;
  const send = (next) => {
    status = { ...next, required };
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send("clockwork:update", status);
  };
  ipcMain.handle("clockwork:update-status", (e) => (fromApp(e) ? status : null));

  const testFeed = !app.isPackaged ? process.env.CLOCKWORK_UPDATE_FEED : ""; // only for testing an unpackaged copy
  if (!app.isPackaged && !testFeed) return;

  const { autoUpdater } = require("electron-updater");
  // macOS: only "manual" (download page) until the app is known to be signed with the team certificate.
  let manual = process.platform === "darwin";
  const signature = process.platform === "darwin" ? readSignature().then((ok) => { manual = !ok; autoUpdater.autoInstallOnAppQuit = !manual; }) : Promise.resolve();
  autoUpdater.autoDownload = false; // the user starts the download from the bar in the app
  // The Linux .deb asks for the admin password to install, so never do that unprompted while quitting.
  autoUpdater.autoInstallOnAppQuit = !manual && !(process.platform === "linux" && !process.env.APPIMAGE);
  if (testFeed) { autoUpdater.forceDevUpdateConfig = true; autoUpdater.setFeedURL({ provider: "generic", url: testFeed }); }

  autoUpdater.on("update-available", (i) => {
    // A later check must not undo a download in progress, or clear the "download failed" message for the same version.
    if (status.state === "downloading" || status.state === "ready") return;
    if (status.version === i.version) return;
    send({ state: manual ? "manual" : "available", version: i.version });
  });
  autoUpdater.on("download-progress", (p) => send({ state: "downloading", version: status.version, percent: Math.floor(p.percent) }));
  autoUpdater.on("update-downloaded", (i) => send({ state: "ready", version: i.version }));
  // A failed download goes back to "available", so the user can try again.
  autoUpdater.on("error", () => {
    // On a Mac a failed download or install is most likely macOS refusing the update: from here on, point to the download page.
    if (process.platform === "darwin" && (status.state === "downloading" || status.state === "ready")) {
      manual = true;
      return send({ state: "manual", version: status.version });
    }
    if (status.state === "downloading") send({ state: "available", version: status.version, failed: true });
  });

  ipcMain.on("clockwork:update-download", (e) => {
    if (!fromApp(e) || status.state !== "available") return;
    send({ state: "downloading", version: status.version, percent: 0 });
    autoUpdater.downloadUpdate().catch(() => {}); // failures arrive as the "error" event above
  });

  ipcMain.on("clockwork:update-install", (e) => { if (fromApp(e) && status.state === "ready") autoUpdater.quitAndInstall(true, true); });
  ipcMain.on("clockwork:update-open", (e) => { if (fromApp(e)) shell.openExternal(DOWNLOAD_PAGE); });

  // If the answer can't be read (offline, site down), keep the last one; it starts as "not required".
  const policyUrl = testFeed ? process.env.CLOCKWORK_POLICY_URL : POLICY_URL;
  const checkPolicy = async () => {
    if (!policyUrl) return;
    try {
      const res = await net.fetch(policyUrl, { headers: { apikey: SITE_KEY }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (!res.ok) return;
      const next = (await res.json())[0]?.force_update === true;
      if (next !== required) { required = next; send(status); }
    } catch {}
  };

  let lastCheck = 0;
  const check = () => {
    lastCheck = Date.now();
    checkPolicy();
    if (status.state === "ready" || status.state === "downloading") return;
    signature.then(() => autoUpdater.checkForUpdates()).catch(() => {});
  };
  app.on("browser-window-focus", () => { if (Date.now() - lastCheck >= (testFeed ? 0 : FOCUS_GAP)) check(); });
  setTimeout(check, testFeed ? 1000 : 8000);
  setInterval(check, CHECK_EVERY);
}

module.exports = { setupUpdates, isTeamSigned };
