/*
 * In-app updates. The app asks the latest GitHub release whether there is a newer version.
 * - Windows and Linux: says a new version exists; the user clicks "Download", then "Restart to update" (once downloaded,
 *   it also installs on quit). Nothing is downloaded until the user asks.
 * - macOS: an unsigned app cannot replace itself, so the app only says a new version exists and links to the download page.
 * It checks at start, every hour and when the window is opened again or brought to the front, so the bar appears while the app is open.
 * The page is told what is happening through window.desktopApp.updates (see preload.cjs).
 */
const { app, ipcMain, shell } = require("electron");

const DOWNLOAD_PAGE = "https://apps-download.vercel.app";
const CHECK_EVERY = 60 * 60 * 1000;
const FOCUS_GAP = 60 * 1000; // reopening or switching to the window checks too, but at most this often

function setupUpdates({ getWindow, fromApp }) {
  let status = { state: "idle" };
  const send = (next) => {
    status = next;
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send("clockwork:update", next);
  };
  ipcMain.handle("clockwork:update-status", (e) => (fromApp(e) ? status : null));

  const testFeed = !app.isPackaged ? process.env.CLOCKWORK_UPDATE_FEED : ""; // only for testing an unpackaged copy
  if (!app.isPackaged && !testFeed) return;

  const { autoUpdater } = require("electron-updater");
  const manual = process.platform === "darwin";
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
  autoUpdater.on("error", () => { if (status.state === "downloading") send({ state: "available", version: status.version, failed: true }); });

  ipcMain.on("clockwork:update-download", (e) => {
    if (!fromApp(e) || status.state !== "available") return;
    send({ state: "downloading", version: status.version, percent: 0 });
    autoUpdater.downloadUpdate().catch(() => {}); // failures arrive as the "error" event above
  });

  ipcMain.on("clockwork:update-install", (e) => { if (fromApp(e) && status.state === "ready") autoUpdater.quitAndInstall(true, true); });
  ipcMain.on("clockwork:update-open", (e) => { if (fromApp(e)) shell.openExternal(DOWNLOAD_PAGE); });

  let lastCheck = 0;
  const check = () => {
    if (status.state === "ready" || status.state === "downloading") return;
    lastCheck = Date.now();
    autoUpdater.checkForUpdates().catch(() => {});
  };
  app.on("browser-window-focus", () => { if (Date.now() - lastCheck >= (testFeed ? 0 : FOCUS_GAP)) check(); });
  setTimeout(check, testFeed ? 1000 : 8000);
  setInterval(check, CHECK_EVERY);
}

module.exports = { setupUpdates };
