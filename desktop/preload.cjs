// Marks the page as running inside the desktop app. Nothing from Node is exposed.
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("desktopApp", { isDesktop: true, platform: process.platform });
