/*
 * Offline support for the DESKTOP app only (the web app never loads any of this: everything is behind `isDesktop`).
 *
 * What it does
 *  - When a change can't reach Supabase because there is no connection, it is NOT thrown away. The screen keeps
 *    it and it is saved here, on disk (IndexedDB), in an outbox that survives closing the app.
 *  - When the connection is back the outbox is replayed in order. Replays are safe to repeat: rows are
 *    inserted only if they don't exist yet (same ids), and time entries go through the database function
 *    `desktop_sync_entry` (docs/desktop-offline-sync.sql), which also ignores an entry it already has. So a retry,
 *    a crash half-way or a double click can never create a duplicate.
 *  - The last loaded workspace is cached, so the app opens and works with no connection at all.
 *  - Screenshots taken offline are kept on disk until they can be uploaded.
 */
import { supabase, toServerMs } from "../lib/supabase";
import { _rows } from "../store/db";

export const isDesktop = typeof window !== "undefined" && Boolean(window.desktopApp?.isDesktop);

/** Writes a line to the desktop app's diagnostic log (offline.log in its data folder). */
export function trace(...parts) {
  if (!isDesktop) return;
  try {
    window.desktopApp?.log?.(parts.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  } catch {
    /* logging must never break the app */
  }
}

/* ---------- tiny IndexedDB key-value store ---------- */

let dbp = null;
const open = () =>
  (dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("clockwork-offline", 1);
    req.onupgradeneeded = () => ["meta", "shots"].forEach((s) => req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

async function idb(store, mode, run) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const request = run(t.objectStore(store));
    t.oncomplete = () => resolve(request?.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}
const getKey = (store, key) => idb(store, "readonly", (s) => s.get(key));
const putKey = (store, key, value) => idb(store, "readwrite", (s) => s.put(value, key));
const delKey = (store, key) => idb(store, "readwrite", (s) => s.delete(key));

/* ---------- sealing: stored data can't be edited ---------- */
/*
 * Everything kept on disk is sealed by the app's main process (AES-256-GCM, key held by the operating system,
 * never visible to this page). A file that was edited, copied from somewhere else or written by anything other than
 * the app fails to open: it is thrown away, counted in `tampered` and the user is told. Each value is also tied to the
 * place it was saved in, so a sealed file can't be moved into another slot (e.g. a screenshot into the queue).
 */
const enc = new TextEncoder();
const dec = new TextDecoder();
let tampered = []; // things found changed on disk and discarded: [{ slot, at }]

function noteTamper(slot) {
  console.error(`Stored offline data failed its integrity check and was discarded: ${slot}`);
  tampered = [...tampered, { slot, at: Date.now() }];
  emit();
}
const sealer = () => {
  const api = typeof window !== "undefined" ? window.desktopApp : null;
  if (!api?.seal || !api?.unseal) throw new Error("sealing is not available"); // never store offline data unsealed
  return api;
};

async function putSealed(store, key, slot, value, bytes) {
  const head = enc.encode(JSON.stringify({ slot, v: value }));
  const body = new Uint8Array(4 + head.length + (bytes?.length ?? 0));
  new DataView(body.buffer).setUint32(0, head.length);
  body.set(head, 4);
  if (bytes) body.set(bytes, 4 + head.length);
  await putKey(store, key, await sealer().seal(body));
}

/** The value saved in `slot` ({ v, bytes }), undefined if nothing is there or it was tampered with (then it's removed). */
async function getSealed(store, key, slot) {
  const raw = await getKey(store, key);
  if (raw == null) return undefined;
  try {
    if (!(raw instanceof Uint8Array)) throw new Error("not sealed");
    const body = new Uint8Array(await sealer().unseal(raw));
    const n = new DataView(body.buffer, body.byteOffset).getUint32(0);
    const { slot: found, v } = JSON.parse(dec.decode(body.subarray(4, 4 + n)));
    if (found !== slot) throw new Error("wrong slot");
    return { v, bytes: body.subarray(4 + n) };
  } catch {
    noteTamper(slot);
    await delKey(store, key).catch(() => {});
    return undefined;
  }
}

/* ---------- connection state ---------- */

/** "Online" means we can really reach Supabase, not just that the computer has a network. */
let netDown = false;
const listeners = new Set();
let snapshot = { online: true, pending: 0, syncing: false, rejected: [], synced: 0, tampered: [] };

const emit = () => {
  snapshot = { ...snapshot, online: typeof navigator === "undefined" ? true : navigator.onLine && !netDown, pending: queue.filter(mine).length, rejected, tampered };
  listeners.forEach((fn) => fn());
};
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const getStatus = () => snapshot;

export function markNetwork(up) {
  if (netDown === !up) return;
  netDown = !up;
  emit();
}

/** A failure because the connection is down (as opposed to the database saying "no"). */
export function isNetworkError(err) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err?.code) return false; // a database / API answer
  return /failed to fetch|network|load failed|fetch failed|timed? ?out|econn|enotfound|err_internet|aborted/i.test(`${err?.message ?? err}`);
}
const isAuthExpired = (err) => err?.status === 401 || err?.code === "PGRST301" || /jwt expired/i.test(err?.message ?? "");
const rpcMissing = (err) => err?.code === "PGRST202" || err?.code === "42883";

/** Quick "can we reach Supabase?" check, used while we believe we're offline. */
export async function probe() {
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(6000),
    });
    markNetwork(res.status < 500);
  } catch {
    markNetwork(false);
  }
  return !netDown;
}
if (isDesktop) {
  window.addEventListener("offline", () => emit());
  window.addEventListener("online", () => (netDown = false, emit()));
}

/* ---------- the outbox ---------- */

let queue = []; // [{ key, owner, member, at, rows }]
let rejected = []; // changes the database refused for good: [{ key, at, message }]
let verify = []; // clockings synced from offline whose screenshots still have to be checked against their length
let loaded = null;
let writing = Promise.resolve();

export const ready = () =>
  (loaded ??= (async () => {
    if (!isDesktop) return;
    try {
      queue = (await getSealed("meta", "queue", "queue"))?.v ?? [];
      rejected = (await getSealed("meta", "rejected", "rejected"))?.v ?? [];
      verify = (await getSealed("meta", "verify", "verify"))?.v ?? [];
    } catch (err) {
      console.warn("Offline storage unavailable", err);
    }
    emit();
  })());
if (isDesktop) ready();

const persist = () =>
  (writing = writing
    .then(() => Promise.all([putSealed("meta", "queue", "queue", queue), putSealed("meta", "rejected", "rejected", rejected), putSealed("meta", "verify", "verify", verify)]))
    .catch((err) => console.warn("Couldn't save offline queue", err)));

/*
 * A change belongs to one organization (the one its member row is in), and the database only accepts it while that
 * organization is the current one. Changes of another organization are kept until the user is back in it.
 */
let currentMember = null;
const mine = (op) => !currentMember || op.member === currentMember;
export const setMember = (id) => {
  currentMember = id ?? null;
  emit();
};
/** The member row you are in the current organization (the database only shows that one), or null if unknown. */
async function lookupMember(owner) {
  try {
    const { data, error } = await supabase.from("members").select("id").eq("auth_user_id", owner);
    return !error && data.length === 1 ? data[0].id : null;
  } catch {
    return null;
  }
}

export const hasPending = () => queue.some(mine);

const TYPE_RANK = { client: 0, project: 1, task: 2, subtask: 3 };
const diff = (prev = [], next = []) => {
  const before = new Map(prev.map((x) => [x.id, x]));
  const after = new Map(next.map((x) => [x.id, x]));
  return { added: next.filter((x) => !before.has(x.id)), changed: next.filter((x) => before.has(x.id) && before.get(x.id) !== x), removed: prev.filter((x) => !after.has(x.id)) };
};

/** What changed between two app states, as database rows (JSON, so it can be stored). */
export function makeDelta(prev, next) {
  const { memberTo, itemTo, entryTo, activityTo, auditTo } = _rows;
  const m = diff(prev.members, next.members);
  const i = diff(prev.items, next.items);
  const e = diff(prev.entries, next.entries);
  return {
    members: { add: m.added.map(memberTo), upd: m.changed.map(memberTo) },
    items: {
      add: [...i.added].sort((a, b) => TYPE_RANK[a.type] - TYPE_RANK[b.type]).map(itemTo),
      upd: i.changed.map(itemTo),
      del: i.removed.map((x) => x.id),
    },
    // changed first: the timer that was running stops before the new one starts
    entries: { put: [...e.changed, ...e.added].map(entryTo), del: e.removed.map((x) => x.id) },
    activity: diff(prev.activity, next.activity).added.map(activityTo),
    audit: diff(prev.audit, next.audit).added.map(auditTo),
    notes: [],
  };
}

const isEmpty = (d) =>
  !d.members.add.length && !d.members.upd.length && !d.items.add.length && !d.items.upd.length && !d.items.del.length &&
  !d.entries.put.length && !d.entries.del.length && !d.activity.length && !d.audit.length && !d.notes.length;

/* ---------- replaying a change ---------- */

const ok = ({ data, error }) => {
  if (error) throw error;
  return data;
};
const insertMissing = async (table, rows) => {
  if (rows.length) ok(await supabase.from(table).upsert(rows, { onConflict: "id", ignoreDuplicates: true }));
};
const updateEach = async (table, rows) => {
  for (const r of rows) ok(await supabase.from(table).update(r).eq("id", r.id));
};

/** Someone else's time (the admin correcting it): the normal write, made safe to repeat. */
async function putEntryPlain(row) {
  const { id, ...rest } = row;
  const updated = ok(await supabase.from("time_entries").update(rest).eq("id", id).select("id"));
  if (!updated.length) ok(await supabase.from("time_entries").insert(row));
}

/** Your own time: saved by the database function, which checks it and ignores one it already has. */
async function putOwnEntry(row) {
  let saved;
  // The device clock's gap from the server is sent along, so the admin can see if a clock was changed.
  const sent = { ...row, device_offset_ms: Math.round(toServerMs(0)) };
  trace("sync entry", row.id, row.start_at, "->", row.end_at ?? "running");
  try {
    saved = ok(await supabase.rpc("desktop_sync_entry", { p: sent }));
    trace("sync entry ok", row.id, "server end:", saved?.end_at ?? "running", "source:", saved?.source);
  } catch (err) {
    trace("sync entry FAILED", row.id, err?.code ?? "", err?.message ?? err);
    if (rpcMissing(err)) return putEntryPlain(row).then(() => []); // the one-time SQL hasn't been run yet: behave like the web app
    throw err;
  }
  const check = row.screen_capture ? [row.id] : [];
  // The server's clean-up job had already stopped this timer (we were offline, so nothing checked in).
  // Time worked after that is saved as one more entry with a fixed id, so retrying can't duplicate it.
  if (row.end_at && saved?.end_at && Date.parse(row.end_at) - Date.parse(saved.end_at) > 1500) {
    trace("sync rest of", row.id, "as", `${row.id}-g`, saved.end_at, "->", row.end_at);
    ok(await supabase.rpc("desktop_sync_entry", { p: { ...sent, id: `${row.id}-g`, start_at: saved.end_at, note: "" } }));
    if (row.screen_capture) check.push(`${row.id}-g`);
  }
  return check; // clockings whose screenshots the server should compare with their length once they're uploaded
}

/** Saves one queued change; returns the ids of the clockings to check afterwards. */
async function applyDelta(d, member) {
  const toVerify = [];
  await insertMissing("members", d.members.add);
  await updateEach("members", d.members.upd);
  await insertMissing("items", d.items.add);
  await updateEach("items", d.items.upd);
  for (const row of d.entries.put) {
    if (row.member_id === member) {
      const ids = await putOwnEntry(row);
      toVerify.push(...ids);
    } else await putEntryPlain(row);
  }
  if (d.entries.del.length) ok(await supabase.from("time_entries").delete().in("id", d.entries.del));
  if (d.items.del.length) ok(await supabase.from("items").delete().in("id", d.items.del));
  await insertMissing("activity", d.activity);
  await insertMissing("audit_log", d.audit);
  for (const n of d.notes) ok(await supabase.from("time_entries").update({ note: n.note }).eq("id", n.id));
  return toVerify;
}

let draining = null;

/** Replays the saved changes of `owner` in order. Stops (keeping them) while the connection is down. */
export function drain(owner) {
  if (draining) return draining;
  draining = (async () => {
    await ready();
    let synced = 0;
    if (queue.some((o) => o.owner === owner)) {
      const id = await lookupMember(owner); // may have changed: switched organization here or in the browser
      if (id) currentMember = id;
    }
    trace("drain start: waiting", queue.length, "for this account", queue.filter((o) => o.owner === owner).length);
    snapshot = { ...snapshot, syncing: queue.some((o) => o.owner === owner && mine(o)) };
    emit();
    for (;;) {
      const op = queue.find((o) => o.owner === owner && mine(o));
      if (!op) break;
      try {
        const toVerify = await applyDelta(op.rows, op.member);
        markNetwork(true);
        verify = [...new Set([...verify, ...toVerify])];
        queue = queue.filter((o) => o !== op); // removed only after it was fully saved
        synced++;
        await persist();
      } catch (err) {
        if (isNetworkError(err)) {
          trace("drain: connection down, will retry", err?.message ?? err);
          markNetwork(false);
          break;
        }
        if (isAuthExpired(err)) {
          trace("drain: sign-in needs refresh, will retry");
          break; // signed-in session needs a refresh: try again shortly
        }
        trace("drain: change REFUSED", err?.code ?? "", err?.message ?? err);
        console.error("Offline change refused", err);
        queue = queue.filter((o) => o !== op);
        rejected = [...rejected, { key: op.key, at: Date.now(), message: err.message ?? String(err) }];
        await persist();
      }
      emit();
    }
    snapshot = { ...snapshot, syncing: false, synced: snapshot.synced + synced };
    emit();
    return { synced };
  })().finally(() => (draining = null));
  return draining;
}

const queuedListeners = new Set();
/** Calls `fn` whenever a change is added to the outbox (so the app can try to send it right away). */
export const onQueued = (fn) => (queuedListeners.add(fn), () => queuedListeners.delete(fn));

async function enqueue(delta, ctx) {
  trace("queued change: entries", delta.entries.put.map((r) => `${r.id} ${r.start_at}->${r.end_at ?? "running"}`), "items", delta.items.add.length + delta.items.upd.length, "notes", delta.notes.length);
  queue = [...queue, { key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, owner: ctx.owner, member: ctx.member, at: Date.now(), rows: delta }];
  emit();
  await persist();
  queuedListeners.forEach((fn) => fn());
}

/**
 * Saves one action's change. Online with nothing waiting: exactly what the web app does (`direct`).
 * Otherwise, or if the connection fails while saving, it goes to the outbox instead of being lost.
 * `force` always uses the outbox (time worked offline must go through the sync function).
 */
export async function push(prev, next, direct, ctx, { force = false } = {}) {
  await ready();
  const delta = makeDelta(prev, next);
  if (isEmpty(delta)) return;
  if (!force && !queue.length && navigator.onLine && !netDown) {
    try {
      await direct(prev, next);
      return;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      markNetwork(false);
    }
  }
  await enqueue(delta, ctx);
  cacheLocal(ctx.owner, next);
}

/** Saves a clocking's note: straight away when online with nothing waiting, otherwise through the outbox (after the entry itself). */
export async function saveNote(ctx, id, note, direct) {
  await ready();
  if (!queue.length && navigator.onLine && !netDown) {
    try {
      await direct(id, note);
      return;
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      markNetwork(false);
    }
  }
  const empty = { members: [], items: [], entries: [], activity: [], audit: [] };
  const delta = makeDelta(empty, empty);
  delta.notes = [{ id, note }];
  await enqueue(delta, ctx);
}

/**
 * After a clocking made offline is saved AND its screenshots are uploaded, the database compares the number of
 * screenshots with the clocking's length and tells the admin if too few were taken ("Needs review").
 * `waiting`: ids of clockings that still have screenshots waiting to upload (checked later).
 */
const verifyAt = new Map();
let verifyDelay = 30_000;
export const _verifyDelay = (ms) => { verifyDelay = ms; verifyAt.clear(); }; // test hook
export async function runVerify(waiting = new Set()) {
  await ready();
  if (!verify.length) return;
  for (const id of [...verify]) {
    // Give screenshots that were taken offline time to finish uploading before they are counted.
    if (!verifyAt.has(id)) verifyAt.set(id, Date.now() + verifyDelay);
    if (Date.now() < verifyAt.get(id)) continue;
    if (waiting.has(id) ||waiting.has(id.replace(/-g$/, ""))) continue; // a gap entry's screenshots belong to the clocking it continues
    try {
      const r = ok(await supabase.rpc("desktop_verify_entry", { p_entry: id }));
      if (r?.status === "running") continue; // not finished yet
    } catch (err) {
      if (isNetworkError(err)) break;
      // function missing or nothing to check: nothing more to do for this one
    }
    verify = verify.filter((x) => x !== id);
  }
  await persist();
}

export const dismissTampered = () => {
  tampered = [];
  emit();
};

export const dismissRejected = () => {
  rejected = [];
  emit();
  persist();
};

/* ---------- cached workspace (so the app opens offline) ---------- */

const strip = (state) => ({ members: state.members, items: state.items, entries: state.entries, activity: state.activity, audit: state.audit, holidays: state.holidays });

let cacheTimer = null;
/** Remembers the latest data of `owner` (also called after local changes made offline). Throttled. */
export function cacheLocal(owner, state, memberId = state.currentUserId) {
  if (!isDesktop || !owner) return;
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => putSealed("meta", "cache", "cache", { owner, memberId, data: strip(state), at: Date.now() }).catch(() => {}), 800);
}
export const cachedOwner = async () => (isDesktop ? (await getSealed("meta", "cache", "cache").catch(() => null))?.v?.owner ?? null : null);
export const loadCache = async (owner) => {
  const c = (await getSealed("meta", "cache", "cache").catch(() => null))?.v;
  return c && c.owner === owner ? c : null;
};
export const clearCache = () => (clearTimeout(cacheTimer), delKey("meta", "cache").catch(() => {}));

/* ---------- screenshots kept on disk while offline ---------- */

export async function persistShot(shot) {
  try {
    const { blob, ...info } = shot;
    await putSealed("shots", shot.id, `shot:${shot.id}`, { ...info, type: blob.type }, new Uint8Array(await blob.arrayBuffer()));
  } catch (err) {
    console.warn("Couldn't keep screenshot on disk", err);
  }
}
export const forgetShot = (id) => delKey("shots", id).catch(() => {});
/** Screenshots kept from an earlier session. Any that were edited are dropped. */
export async function savedShots() {
  try {
    const out = [];
    for (const key of await idb("shots", "readonly", (s) => s.getAllKeys())) {
      const r = await getSealed("shots", key, `shot:${key}`);
      if (r) out.push({ ...r.v, blob: new Blob([r.bytes], { type: r.v.type || "image/jpeg" }) });
    }
    return out;
  } catch {
    return [];
  }
}

/** Test hook: lets tests swap in a fake client. */
export const _reset = async () => {
  queue = [];
  rejected = [];
  verify = [];
  tampered = [];
  loaded = null;
  draining = null;
  currentMember = null;
  netDown = false;
  await persist(); // also empties what is stored on disk
};

/** Test hook: forget everything in memory, as if the app had been closed and opened again (disk is kept). */
export const _restart = () => {
  queue = [];
  rejected = [];
  verify = [];
  tampered = [];
  loaded = null;
  draining = null;
};
