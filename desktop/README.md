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
