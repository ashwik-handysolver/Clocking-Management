import { createClient } from "@supabase/supabase-js";

/*
 * The one Supabase client for the app.
 * Values come from .env.local (never committed):
 *   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
 *   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...   (or the legacy "anon" key)
 * Both are safe in the browser; access is controlled by Row Level Security in the database.
 * Never put the service_role / secret key here.
 */
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);

/**
 * Opened from a "reset password" email? Read before the client below consumes the link
 * (it removes the tokens from the address), since its PASSWORD_RECOVERY event can fire
 * before the app is listening.
 */
export const openedFromRecoveryLink = /type=recovery/.test(window.location.hash + window.location.search);

// Realtime heartbeats run in a web worker, so the live connection survives when Chrome slows down a background tab.
export const supabase = supabaseConfigured ? createClient(url, key, { realtime: { worker: true } }) : null;

/*
 * How far this device's clock is from the server's. The database only accepts a clock-in that starts
 * within a minute or two of its own time, so a phone set a few minutes wrong couldn't clock in at all.
 * A freshly issued sign-in token carries the server's time ("iat"), which gives the gap. Gaps under
 * 30s are ignored: iat is whole seconds and the request takes time, so small gaps are just noise.
 */
let clockOffset = 0;
/** Device time → server time (and back), for times sent to and read from the database. */
export const toServerMs = (t) => (t == null ? t : t + clockOffset);
export const fromServerMs = (t) => (t == null ? t : t - clockOffset);

function measureClock(session) {
  try {
    const b64 = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const gap = JSON.parse(atob(b64)).iat * 1000 - Date.now();
    if (Math.abs(gap) > 12 * 3600_000) return; // not a believable clock error
    clockOffset = Math.abs(gap) > 30_000 ? gap : 0;
  } catch {
    /* keep the last value */
  }
}

if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (!session) return;
    // Only a just-refreshed token is fresh. SIGNED_IN also fires when the tab regains focus, with the
    // stored token that may be up to an hour old, so reading it there would shift every time by that much.
    if (event === "INITIAL_SESSION") setTimeout(() => supabase.auth.refreshSession().catch(() => {}), 0);
    else if (event === "TOKEN_REFRESHED") measureClock(session);
  });
}

/** Quick check that the URL and key work: asks the auth server for its settings. */
export async function checkSupabaseConnection() {
  if (!supabaseConfigured) return { ok: false, reason: "VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY is missing from .env.local" };
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    return res.ok ? { ok: true } : { ok: false, reason: `Supabase answered ${res.status}. Check the key.` };
  } catch {
    return { ok: false, reason: "Couldn't reach Supabase. Check the URL." };
  }
}
