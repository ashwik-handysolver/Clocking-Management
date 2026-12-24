// Marks the page as running inside the desktop app and lets it seal/open its offline data. Nothing from Node is exposed.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktopApp", {
  isDesktop: true,
  platform: process.platform,
  seal: (bytes) => ipcRenderer.invoke("clockwork:seal", bytes),
  unseal: (bytes) => ipcRenderer.invoke("clockwork:unseal", bytes),
  log: (line) => ipcRenderer.send("clockwork:log", line),
  setClockedIn: (on) => ipcRenderer.send("clockwork:clocked-in", Boolean(on)),
  updates: {
    status: () => ipcRenderer.invoke("clockwork:update-status"),
    onStatus: (cb) => {
      const listener = (_e, s) => cb(s);
      ipcRenderer.on("clockwork:update", listener);
      return () => ipcRenderer.removeListener("clockwork:update", listener);
    },
    download: () => ipcRenderer.send("clockwork:update-download"),
    install: () => ipcRenderer.send("clockwork:update-install"),
    openDownload: () => ipcRenderer.send("clockwork:update-open"),
  },
});
