/*
 * A green dot on the app's icon while the signed-in person is clocked in. It never goes out: it starts small,
 * grows slowly and shrinks back.
 *  - macOS and Linux: the Dock / window icon, with the dot at its top right.
 *  - Windows: the small badge on the taskbar button (Windows decides the corner). It is the one that still shows
 *    when the app is pinned; a swapped window icon would not.
 */
const { app, ipcMain, nativeImage } = require("electron");
const path = require("node:path");

const STEP_MS = 65;
const STEPS = 12; // smallest to biggest: about 0.7 s, and the same back
const GREEN = [94, 197, 34]; // blue, green, red (the order bitmaps use)
const WHITE = [255, 255, 255];

/** Paints a smooth-edged round dot with a white rim over a BGRA bitmap. */
function paintDot(pixels, size, cx, cy, radius) {
  const rim = radius * 0.2;
  const cover = (r, d) => Math.min(1, Math.max(0, r - d + 0.5)); // how much of a pixel is inside radius r
  for (let y = Math.max(0, Math.floor(cy - radius - 1)); y < Math.min(size, Math.ceil(cy + radius + 1)); y++) {
    for (let x = Math.max(0, Math.floor(cx - radius - 1)); x < Math.min(size, Math.ceil(cx + radius + 1)); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const outer = cover(radius, d);
      if (!outer) continue;
      const green = cover(radius - rim, d);
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const colour = WHITE[c] + (GREEN[c] - WHITE[c]) * green;
        pixels[i + c] = Math.round(colour * outer + pixels[i + c] * (1 - outer));
      }
      pixels[i + 3] = Math.round(255 * outer + pixels[i + 3] * (1 - outer));
    }
  }
}

/** The plain icon, and one picture per size of the dot, smallest first. */
function icons(platform) {
  const SIZE = 256;
  const plain = nativeImage.createFromPath(path.join(__dirname, "build", "icon.png")).resize({ width: SIZE, height: SIZE, quality: "best" });
  const base = plain.toBitmap();
  const frames = Array.from({ length: STEPS }, (_, k) => {
    const grown = (1 - Math.cos((Math.PI * k) / (STEPS - 1))) / 2; // 0 to 1, easing at both ends
    const badge = platform === "win32";
    const size = badge ? 32 : SIZE;
    const pixels = badge ? Buffer.alloc(size * size * 4) : Buffer.from(base);
    if (badge) paintDot(pixels, size, 16, 16, 7 + 4 * grown);
    else paintDot(pixels, size, SIZE * 0.81, SIZE * 0.19, SIZE * (0.1 + 0.06 * grown));
    return nativeImage.createFromBitmap(pixels, { width: size, height: size });
  });
  return { plain, frames };
}

function setupRecordingDot({ getWindow, fromApp, platform = process.platform }) {
  const art = icons(platform);
  let timer = null;
  let tick = 0;

  const paint = (frame) => {
    const win = getWindow();
    if (platform === "win32") win?.setOverlayIcon(frame, frame ? "Clocked in" : "");
    else if (platform === "darwin") app.dock?.setIcon(frame ?? art.plain);
    else win?.setIcon(frame ?? art.plain);
  };
  const set = (clockedIn) => {
    if (clockedIn === Boolean(timer)) return;
    clearInterval(timer);
    timer = null;
    tick = 0;
    if (!clockedIn) return paint(null);
    paint(art.frames[0]);
    timer = setInterval(() => {
      tick = (tick + 1) % (2 * STEPS - 2); // up to the biggest, then back down
      paint(art.frames[tick < STEPS ? tick : 2 * STEPS - 2 - tick]);
    }, STEP_MS);
  };

  ipcMain.on("clockwork:clocked-in", (e, value) => { if (fromApp(e)) set(value === true); });
  // A reload or a closed window forgets the page's state; the page says again if it is still clocked in.
  app.on("web-contents-created", (_e, contents) => {
    contents.on("did-start-navigation", (details) => { if (details.isMainFrame && !details.isSameDocument) set(false); });
    contents.on("destroyed", () => set(false));
  });
  return { set };
}

module.exports = { setupRecordingDot };
