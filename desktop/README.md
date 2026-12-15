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
