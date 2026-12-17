/*
 * Invite links look like …/#/invite/<token>. The token is kept (in this browser) through sign-in,
 * sign-up and email confirmation, and the store accepts it once someone is signed in.
 * Read when the app starts, before anything tidies the address bar.
 */
const KEY = "clockwork-invite";

const read = () => window.location.hash.match(/^#\/invite\/([A-Za-z0-9]+)/);

function keep(token) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    /* private mode: the link just won't survive a sign-up */
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

const match = read();
if (match) keep(match[1]);

// An invite link opened in a tab where the app is already running: keep it and start over, so it's used.
window.addEventListener("hashchange", () => {
  const m = read();
  if (!m) return;
  keep(m[1]);
  window.location.reload();
});

export function pendingInvite() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return match?.[1] ?? null;
  }
}

export function clearInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing kept */
  }
}
