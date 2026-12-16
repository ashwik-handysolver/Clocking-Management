# Clockwork desktop (Electron)

Wraps the web app in the repo root. **Nothing in the root is changed by the desktop app** — it only
lives in this folder on the `desktop-app` branch, so merges from `main` never conflict.

## Keeping it in sync with the web app
```bash
git checkout desktop-app
git merge main        # brings in every web change; desktop/ is untouched
cd desktop && npm run dist
```

## Commands (run inside `desktop/`)
```bash
npm install
npm run dev     # Vite dev server + Electron window
npm start       # build the web app and run it in Electron
npm run dist    # Windows installer in desktop/release/
```
The web app is built from the repo root, so put `.env.local` (Supabase URL/key) in the **root**.

Add `http://127.0.0.1:47831` under Supabase → Authentication → URL Configuration → Redirect URLs.

## Offline data and tamper protection
- Anything kept on disk while offline (queued changes, cached workspace, screenshots) is sealed with AES-256-GCM by the
  app's main process (`seal.cjs`). The key is held by Windows (DPAPI) and never reaches the page. A file that was edited,
  copied from another place or sealed with another key fails to open, is discarded, and the user is told.
- The installed app has DevTools off, refuses debugging switches, and runs with Electron fuses that block "run as Node".
- The real checks are in the database (`docs/desktop-offline-sync.sql`): own time only, assigned subtasks only, no overlap,
  16 h per entry and per 24 h, must sync within 48 h, every offline entry is logged for the admin, and a screenshot-count
  check marks "NEEDS REVIEW" when a clocking has far fewer screenshots than its length implies.
- Limit: someone with full control of their own PC and real skill can still run a modified client. That is why the rules above
  live on the server and leave a trail, rather than relying on the app.

## Installers for Windows, macOS and Linux

An installer can only be built on its own system, so the three are built by GitHub Actions
(`.github/workflows/desktop-build.yml`):

1. One-time: in the GitHub repo, Settings → Secrets and variables → Actions, add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (the same values as in `.env.local`).
2. Actions → "Desktop installers" → Run workflow (choose the `desktop-app` branch). The installers appear as downloadable
   artifacts. Pushing a tag such as `desktop-v0.1.1` also attaches them to a GitHub release.

Outputs: `Clockwork-<version>-win-x64.exe`, `Clockwork-<version>-mac-x64.dmg` / `-arm64.dmg` (Intel / Apple silicon),
`Clockwork-<version>-linux-x86_64.AppImage` and `.deb`.

Building on your own machine: `cd desktop && npm run dist` builds for the system you are on.

First-run notes for the people you share it with (the installers are not code-signed):
- **Windows**: "Windows protected your PC" → More info → Run anyway.
- **macOS**: right-click the app → Open → Open (or System Settings → Privacy & Security → Open Anyway). The first time the
  timer starts, allow Screen Recording for Clockwork (System Settings → Privacy & Security), then restart the app.
- **Linux**: AppImage → `chmod +x` and run (on Ubuntu 24.04+ the `.deb` is easier: `sudo apt install ./Clockwork-*.deb`).
  Screen capture on Wayland asks for permission through the system dialog. Offline data is only encrypted with the system
  keyring when one is installed (gnome-keyring / KDE Wallet); otherwise tamper protection is weaker on that machine.
- Supabase: `http://127.0.0.1:47831` must stay in the Redirect URLs list (it is the same on every system).

## Releasing an update
Installed apps update themselves from the repository's latest GitHub release.
1. Merge what you want to ship into `desktop-app`.
2. Raise `version` in `desktop/package.json` (and `package-lock.json`), for example 0.1.2.
3. Commit, push, then push the tag `desktop-v0.1.2`. The release must include the `latest*.yml` files (the workflow adds them).

Windows and Linux download the update and offer "Restart to update". macOS (unsigned) only shows that a new version exists.
Keep the desktop release marked as "latest": another kind of release on this repository would hide it from the apps.
