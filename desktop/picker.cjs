/*
 * "Choose what to share" window. Chrome shows one of these for getDisplayMedia(); Electron does not,
 * so this gives the desktop app the same step: pick a screen, then Share, or Cancel.
 * The page needs no preload: its buttons "navigate" to clockwork-pick://…, which is caught here and never loaded.
 */
const { BrowserWindow } = require("electron");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function pageFor(items) {
  const cards = items.map((it, i) => `<button class="card" type="button" data-i="${i}"><img src="${it.thumb}" alt=""><span>${esc(it.label)}</span></button>`).join("");
  return `<!doctype html><meta charset="utf-8"><title>Choose what to share</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{background:#2b2c30;color:#ececf0;font:14px system-ui,"Segoe UI",sans-serif;display:flex;flex-direction:column;padding:22px 24px 18px;user-select:none}
h1{font-size:18px;margin:0 0 6px}p{margin:0 0 4px;color:#c3c4ca}
.tab{margin:12px 0 0;padding:0 0 10px;border-bottom:2px solid #a8c7fa;align-self:flex-start;font-weight:600}
.grid{flex:1;overflow:auto;display:flex;flex-wrap:wrap;gap:16px;align-content:flex-start;background:#323338;border-radius:10px;padding:18px;margin-top:10px}
.card{width:240px;background:none;border:2px solid transparent;border-radius:10px;padding:8px;color:inherit;font:inherit;cursor:pointer}
.card img{width:100%;height:135px;object-fit:contain;background:#000;border-radius:4px;display:block}
.card span{display:block;margin-top:8px}
.card:hover{background:#3b3c42}.card.on{border-color:#a8c7fa;background:#3b3c42}
.foot{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}
.btn{border:0;border-radius:999px;padding:10px 22px;font:600 14px system-ui,"Segoe UI",sans-serif;cursor:pointer;background:#45464d;color:#ececf0}
.btn.go{background:#a8c7fa;color:#062e6f}.btn.go:disabled{background:#45464d;color:#8d8e95;cursor:default}
.btn:focus-visible,.card:focus-visible{outline:2px solid #a8c7fa;outline-offset:2px}
</style>
<h1>Choose what to share with Clockwork</h1>
<p>Clockwork will be able to see the contents of your screen while your timer is running.</p>
<div class="tab">Entire screen</div>
<div class="grid">${cards}</div>
<div class="foot"><button class="btn go" id="share" type="button" disabled>Share</button><button class="btn" id="cancel" type="button" autofocus>Cancel</button></div>
<script>
let chosen = null;
const share = document.getElementById("share");
const go = (path) => { location.href = "clockwork-pick://" + path; };
for (const c of document.querySelectorAll(".card")) {
  c.onclick = () => { document.querySelectorAll(".card").forEach((x) => x.classList.remove("on")); c.classList.add("on"); chosen = c.dataset.i; share.disabled = false; };
  c.ondblclick = () => go("share/" + c.dataset.i);
}
share.onclick = () => chosen !== null && go("share/" + chosen);
document.getElementById("cancel").onclick = () => go("cancel");
addEventListener("keydown", (e) => { if (e.key === "Escape") go("cancel"); });
</script>`;
}

let open = null; // the picker currently on screen, if any

/** Shows the picker over `parent`. Resolves with the chosen source, or null when cancelled or closed. */
function pickScreen(parent, sources, primaryId) {
  if (open) { open.win.focus(); return Promise.resolve(null); }
  // Main screen first, named so that two monitors can be told apart.
  const ordered = [...sources].sort((a, b) => (b.display_id === primaryId) - (a.display_id === primaryId));
  const items = ordered.map((s, i) => ({
    source: s,
    thumb: s.thumbnail.toDataURL(),
    label: ordered.length === 1 ? "Entire screen" : `Screen ${i + 1}${s.display_id === primaryId ? " (main)" : ""}`,
  }));

  return new Promise((resolve) => {
    const win = new BrowserWindow({
      parent: parent || undefined,
      modal: Boolean(parent),
      width: 600,
      height: 500,
      useContentSize: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      title: "Choose what to share",
      backgroundColor: "#2b2c30",
      autoHideMenuBar: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
    });
    let done = false;
    const finish = (source) => {
      if (done) return;
      done = true;
      open = null;
      resolve(source);
      if (!win.isDestroyed()) win.close();
    };
    open = { win };
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e, url) => {
      e.preventDefault();
      const m = /^clockwork-pick:\/\/share\/(\d+)/.exec(url);
      finish(m && items[Number(m[1])] ? items[Number(m[1])].source : null);
    });
    win.on("closed", () => finish(null));
    win.once("ready-to-show", () => win.show());
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pageFor(items))}`).catch(() => finish(null));
  });
}

module.exports = { pickScreen };
