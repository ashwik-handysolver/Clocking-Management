/*
 * Join links look like …/#/join/<token> (older email invites: …/#/invite/<token>). The link is kept
 * (in this browser) through sign-in, sign-up and email confirmation, and the store uses it once
 * someone is signed in. Read when the app starts, before anything tidies the address bar.
 */
const KEY = "clockwork-invite";

const read = () => {
  const m = window.location.hash.match(/^#\/(invite|join)\/([A-Za-z0-9]+)/);
  return m && { kind: m[1], token: m[2] };
};

function keep(link) {
  try {
    localStorage.setItem(KEY, `${link.kind}:${link.token}`);
  } catch {
    /* private mode: the link just won't survive a sign-up */
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

const opened = read();
if (opened) keep(opened);

// A link opened in a tab where the app is already running: keep it and start over, so it's used.
window.addEventListener("hashchange", () => {
  const link = read();
  if (!link) return;
  keep(link);
  window.location.reload();
});

/** The link waiting to be used: { kind: "join" | "invite", token }, or null. */
export function pendingInvite() {
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    return opened;
  }
  if (!saved) return null;
  const [kind, token] = saved.includes(":") ? saved.split(":") : ["invite", saved];
  return { kind, token };
}

export function clearInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing kept */
  }
}
