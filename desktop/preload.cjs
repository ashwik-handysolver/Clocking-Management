// Marks the page as running inside the desktop app and lets it seal/open its offline data. Nothing from Node is exposed.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktopApp", {
  isDesktop: true,
  platform: process.platform,
  seal: (bytes) => ipcRenderer.invoke("clockwork:seal", bytes),
  unseal: (bytes) => ipcRenderer.invoke("clockwork:unseal", bytes),
  log: (line) => ipcRenderer.send("clockwork:log", line),
});
