import { Suspense, createContext, lazy, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import AuthPage from "../components/AuthPage";
import { clearInvite, pendingInvite } from "../lib/invite";
import { navigate } from "../lib/router";
import { openedFromRecoveryLink, supabase, supabaseConfigured } from "../lib/supabase";
import { acceptInvite, createOrg, joinOrgByLink, loadAll, myClientAccess, myOrgs, pushChanges, subscribeAll, saveEntryNote, switchOrg } from "./db";
import * as offline from "../desktop/offline"; // desktop app only: everything from it is behind offline.isDesktop
import { flushSnapshots, waitingEntryIds } from "../lib/snapshotStore";

// Client accounts get their own view-only app, loaded only for them.
const ClientPortal = lazy(() => import("../components/client/ClientPortal"));
// Signed in but in no organization yet: create one or accept an invite.
const OrgSetup = lazy(() => import("../components/OrgSetup"));

/** After changing org: start over on the dashboard with the new org's data. */
function restartOnDashboard() {
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/dashboard`);
  window.location.reload();
}
import { formatHours, formatTime } from "../lib/time";
import { DEVICE_ID } from "../lib/clockLock";
import { BILLING, billingOf, buildIndex, isArchived, descendants, dueProblem, entrySeconds, hasAssignee, uid } from "./model";
import {
  canArchive, canClockOn, canCreate, canChangeStatus, canDeleteItem, canEditAssignees, canEditDetails, canEditEntry, canLogManualTime, canMoveEntryBilling,
  canSeeActivity, canSeeEntry, canSeeItem, canSetSnapshotInterval, canStopOthersTimer, isAdmin,
} from "./permissions";

const MAX_ACTIVITY = 500;

function withLog(state, action, itemId, kind, text) {
  const entry = { id: `${action.logId}-${kind}`, itemId, memberId: state.currentUserId, at: action.at, kind, text };
  return { ...state, activity: [entry, ...state.activity].slice(0, MAX_ACTIVITY) };
}

const MAX_AUDIT = 1000;

/**
 * For debugging "my timer stopped by itself": every start and stop in the activity log says why, and from where
 * (website or desktop app, and which computer or browser).
 */
const whereAmI = () => `${window.desktopApp?.isDesktop ? "desktop app" : "website"} #${DEVICE_ID.slice(0, 4)}`;
const tagged = (action, text) => [text, action.why, action.where].filter(Boolean).join(" · ");
const stopText = (running, action, why = action.why) =>
  tagged({ ...action, why }, `stopped the timer · logged ${formatHours(entrySeconds({ ...running, end: action.at }))}`);

/** "1h 30m · 27 Oct 09:00–10:30" — how an entry reads in the change history. */
function describeEntry(e) {
  const day = new Date(e.start).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `${formatHours(entrySeconds(e))} · ${day} ${formatTime(e.start)}–${e.end ? formatTime(e.end) : "now"}`;
}

/** Record a change to someone's time (who did what to which entry), for the admin's history. */
function withAudit(state, action, entry, kind, text) {
  const row = {
    id: `${action.logId}-${kind}`, at: action.at, by: state.currentUserId,
    entryId: entry.id, memberId: entry.memberId, subtaskId: entry.subtaskId, kind, text,
  };
  return { ...state, audit: [row, ...(state.audit ?? [])].slice(0, MAX_AUDIT) };
}

/** Close the member's running timer (if any) at `at`. */
function stopRunning(state, memberId, at) {
  return state.entries.map((e) => (e.memberId === memberId && e.end == null ? { ...e, end: at } : e));
}

function reducer(state, action) {
  const memberName = (id) => state.members.find((m) => m.id === id)?.name ?? "someone";
  const user = state.members.find((m) => m.id === state.currentUserId) ?? { id: state.currentUserId };
  // Nobody assigns work to the admin account, except the admin to themself.
  const noAdmins = (ids) => (ids ?? []).filter((id) => !state.members.find((m) => m.id === id)?.isAdmin || (isAdmin(user) && id === user.id));

  switch (action.type) {
    case "addItem": {
      // Tasks record who created them; subtasks are "assigned by" whoever creates them.
      let item = action.item;
      if (!canCreate(user, item.type)) return state; // clients and projects: admin only
      if (item.type === "project" && !canSetSnapshotInterval(user)) delete item.snapshotIntervalMinutes;
      // Due dates nest: a subtask by its task, a task by its project.
      if (dueProblem(state.items, item, item.due)) return state;
      if (item.type === "task") {
        const { assignedTo: _to, assignedBy: _by, ...rest } = item;
        item = { ...rest, createdBy: state.currentUserId, billing: BILLING.includes(item.billing) ? item.billing : "billable" };
      } else if (item.type === "subtask") {
        const { assignedTo: _legacy, ...rest } = item;
        item = { ...rest, assignees: noAdmins(item.assignees), assignedBy: state.currentUserId };
      }
      return withLog({ ...state, items: [...state.items, item] }, action, item.id, "created", `created this ${item.type}`);
    }

    case "updateItem": {
      const old = state.items.find((i) => i.id === action.id);
      if (!old) return state;
      // createdBy / assignedBy are never edited directly. Only subtasks have assignees;
      // changing who's on one makes you the assigner.
      const { assignedBy: _by, createdBy: _created, assignedTo: _legacy, billing: _billing, archived: _archived, ...all } = action.changes;
      // Assigned a subtask by someone else? Then only its status can change. Just viewing it? Nothing.
      const c = canEditDetails(user, old) ? all : canChangeStatus(user, old) && "status" in all ? { status: all.status } : {};
      if (!Object.keys(c).length) return state;
      if (c.assignees) c.assignees = noAdmins(c.assignees);
      // Billing never changes: a subtask can't move to a task of the other category.
      if (c.parentId && c.parentId !== old.parentId && old.type === "subtask") {
        const index = buildIndex(state.items);
        if (billingOf(index, c.parentId) !== billingOf(index, old.id)) delete c.parentId;
      }
      if (!hasAssignee(old) || !canEditAssignees(user, old)) delete c.assignees;
      if (!canSetSnapshotInterval(user)) delete c.snapshotIntervalMinutes;
      if (dueProblem(state.items, { ...old, parentId: c.parentId ?? old.parentId }, c.due ?? old.due)) delete c.due;
      const assigneesChanged = c.assignees && [...c.assignees].sort().join() !== [...(old.assignees ?? [])].sort().join();
      if (assigneesChanged) c.assignedBy = state.currentUserId;
      const next = { ...state, items: state.items.map((i) => (i.id === action.id ? { ...i, ...c } : i)) };
      if (c.status && c.status !== old.status) return withLog(next, action, action.id, "status", `changed status to ${c.status}`);
      if (assigneesChanged)
        return withLog(next, action, action.id, "assign", `assigned this to ${c.assignees.map(memberName).join(", ") || "nobody"}`);
      if (c.priority && c.priority !== old.priority) return withLog(next, action, action.id, "edit", `set priority to ${c.priority}`);
      return withLog(next, action, action.id, "edit", "updated the details");
    }

    case "deleteItem": {
      const index = buildIndex(state.items);
      const target = index.get(action.id);
      const ids = new Set(descendants(index, action.id).map((x) => x.id));
      const hasTime = state.entries.some((e) => ids.has(e.subtaskId));
      if (!target || !canDeleteItem(user, target, hasTime)) return state;
      const next = {
        ...state,
        items: state.items.filter((i) => !ids.has(i.id)),
        entries: state.entries.filter((e) => !ids.has(e.subtaskId)),
        activity: state.activity.filter((a) => !ids.has(a.itemId)),
      };
      return target.parentId ? withLog(next, action, target.parentId, "delete", `deleted ${target.type} “${target.name}”`) : next;
    }

    // Admin: hide a finished client or project (and everything in it) without losing its time.
    case "archiveItem": {
      const target = state.items.find((i) => i.id === action.id);
      if (!canArchive(user, target)) return state;
      const next = { ...state, items: state.items.map((i) => (i.id === action.id ? { ...i, archived: action.archived } : i)) };
      return withLog(next, action, action.id, "edit", action.archived ? `archived this ${target.type}` : `restored this ${target.type}`);
    }

    // Timers and time entries always belong to the signed-in user.
    case "startTimer": {
      const memberId = state.currentUserId;
      const sub = state.items.find((i) => i.id === action.subtaskId);
      if (!canClockOn({ id: memberId }, sub)) return state; // only assignees can clock in
      const entry = { id: action.entryId, subtaskId: action.subtaskId, memberId, start: action.at, end: null, note: "", source: "timer" };
      if (action.screenCapture) entry.screenCapture = true; // screenshots are taken while this runs
      // Starting work moves a "To do" subtask (and its task) into progress.
      const items = state.items.map((i) =>
        (i.id === sub?.id || i.id === sub?.parentId) && i.status === "To do" ? { ...i, status: "In progress" } : i,
      );
      let next = { ...state, items, entries: [...stopRunning(state, memberId, action.at), entry] };
      const before = state.entries.find((e) => e.memberId === memberId && e.end == null);
      if (before) next = withLog(next, { ...action, logId: `${action.logId}-s` }, before.subtaskId, "timer", stopText(before, action, "another timer was started"));
      return withLog(next, action, action.subtaskId, "timer", tagged(action, "started the timer"));
    }

    case "stopTimer": {
      const memberId = state.currentUserId;
      const running = state.entries.find((e) => e.memberId === memberId && e.end == null);
      if (!running) return state;
      const next = { ...state, entries: stopRunning(state, memberId, action.at) };
      return withLog(next, action, running.subtaskId, "timer", stopText(running, action));
    }

    case "addEntry": {
      // Manual time is logged by the admin, for a member assigned to the subtask.
      if (!canLogManualTime(user)) return state;
      const entry = { ...action.entry, source: "manual", loggedBy: user.id };
      if (!canClockOn({ id: entry.memberId }, state.items.find((i) => i.id === entry.subtaskId))) return state;
      const next = { ...state, entries: [...state.entries, entry] };
      const spent = formatHours(entrySeconds(entry));
      const logged = withLog(next, action, entry.subtaskId, "timer", `logged ${spent} manually for ${memberName(entry.memberId)}`);
      return withAudit(logged, action, entry, "logged", `Logged ${describeEntry(entry)}`);
    }

    // Admin: move a clocking between billable and non-billable (its task's category stays).
    case "setEntryBilling": {
      const old = state.entries.find((e) => e.id === action.id);
      if (!old || !canMoveEntryBilling(user) || !BILLING.includes(action.billing)) return state;
      const next = { ...state, entries: state.entries.map((e) => (e.id === action.id ? { ...e, billing: action.billing } : e)) };
      return withAudit(next, action, old, "billing", `Moved ${describeEntry(old)} to ${action.billing}`);
    }

    case "updateEntry": {
      const old = state.entries.find((e) => e.id === action.id);
      if (!old || !canEditEntry(user, old)) return state;
      const { memberId: _ignored, billing: _billing, ...changes } = action.changes;
      const updated = { ...old, ...changes };
      const next = { ...state, entries: state.entries.map((e) => (e.id === action.id ? updated : e)) };
      // Corrections to someone else's time are recorded.
      if (old.memberId === user.id) return next;
      // Say what changed: times, subtask, note.
      const parts = [];
      if (describeEntry(old) !== describeEntry(updated)) parts.push(`${describeEntry(old)} → ${describeEntry(updated)}`);
      if (updated.subtaskId !== old.subtaskId) {
        const name = (id) => state.items.find((i) => i.id === id)?.name ?? "a deleted subtask";
        parts.push(`moved from “${name(old.subtaskId)}” to “${name(updated.subtaskId)}”`);
      }
      if ((updated.note ?? "") !== (old.note ?? "")) parts.push(updated.note ? `note set to “${updated.note}”` : "note removed");
      if (!parts.length) return next;
      const what = describeEntry(old) === describeEntry(updated) ? `${describeEntry(old)}: ` : "";
      return withAudit(next, action, updated, "edited", `Edited ${what}${parts.join("; ")}`);
    }

    case "deleteEntry": {
      const old = state.entries.find((e) => e.id === action.id);
      if (!old || !canEditEntry(user, old)) return state;
      const next = { ...state, entries: state.entries.filter((e) => e.id !== action.id) };
      return old.memberId === user.id ? next : withAudit(next, action, old, "deleted", `Deleted ${describeEntry(old)}`);
    }

    // Admin: stop a member's running timer (they forgot to clock out).
    case "stopMemberTimer": {
      const running = state.entries.find((e) => e.memberId === action.memberId && e.end == null);
      if (!running || !canStopOthersTimer(user)) return state;
      const stopped = { ...running, end: action.at };
      const next = { ...state, entries: state.entries.map((e) => (e.id === running.id ? stopped : e)) };
      const logged = withLog(next, action, running.subtaskId, "timer", `stopped ${memberName(action.memberId)}'s timer · ${formatHours(entrySeconds(stopped))}`);
      return withAudit(logged, action, stopped, "stopped", `Stopped the timer · ${describeEntry(stopped)}`);
    }

    // Desktop app: time worked while the connection was down, added as a finished clocking.
    // Its id is fixed by the caller, so adding it twice (here or in the database) is impossible.
    case "offlineEntry": {
      const { id, subtaskId, start, end, screenCapture } = action.entry;
      if (state.entries.some((e) => e.id === id) || !(end > start)) return state;
      if (!canClockOn({ id: state.currentUserId }, state.items.find((i) => i.id === subtaskId))) return state;
      const entry = { id, subtaskId, memberId: state.currentUserId, start, end, note: "", source: "timer", ...(screenCapture && { screenCapture: true }) };
      return withLog({ ...state, entries: [...state.entries, entry] }, action, subtaskId, "timer", `offline time added · ${formatHours(entrySeconds(entry))}`);
    }

    case "addMember":
      return { ...state, members: [...state.members, action.member] };

    case "updateMember": {
      // You edit your own profile; the admin edits anyone's. Admin status never changes here.
      if (!isAdmin(user) && action.id !== user.id) return state;
      const { isAdmin: makeAdmin, authUserId: _auth, removedAt, ...changes } = action.changes;
      if (isAdmin(user) && removedAt !== undefined) changes.removedAt = removedAt;
      // Only the admin changes someone's access, and never their own (so there's always an admin).
      if (isAdmin(user) && action.id !== user.id && makeAdmin !== undefined) changes.isAdmin = !!makeAdmin;
      return { ...state, members: state.members.map((m) => (m.id === action.id ? { ...m, ...changes } : m)) };
    }

    // Fresh data from Supabase (first load, or someone changed something).
    case "hydrate":
      return { ...action.state, currentUserId: state.currentUserId };

    // The result of an action, already worked out by send() (see StoreProvider).
    case "replace":
      return action.state;

    case "signedIn":
      return { ...state, currentUserId: action.memberId };

    default:
      return state;
  }
}

const StoreContext = createContext(null);

const EMPTY = { members: [], items: [], entries: [], activity: [], audit: [], holidays: [], settings: {}, currentUserId: null };

/**
 * Data lives in Supabase. Each action updates the screen straight away, then the change is
 * written to the database; any change (yours or a teammate's) arrives back over Realtime
 * and reloads the data, so every open screen stays current.
 */
export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [status, setStatus] = useState(supabaseConfigured ? "loading" : "unconfigured"); // loading | signedOut | noOrg | client | ready | error | unconfigured
  const [problem, setProblem] = useState("");
  const [orgs, setOrgs] = useState([]); // the orgs you belong to (for the switcher)
  const [notice, setNotice] = useState(null); // { text, tone } to show once the app is up (invite accepted or refused)
  const [clientAccess, setClientAccess] = useState(null); // signed in as a client (view-only): { clientId, email }
  const [recovering, setRecovering] = useState(openedFromRecoveryLink); // signed in from a reset link, new password not set yet
  const latest = useRef(state);
  latest.current = state;
  const authId = useRef(null);

  // Writes still on their way to Supabase. A reload while any are pending would briefly show
  // the old data (the change "jumps back"), so reloads wait until the queue is empty.
  const pending = useRef(0);
  const reloadWanted = useRef(false);
  const ready = useRef(false);
  // A slow reload must not undo something newer: count the writes made, and the reloads started and shown.
  const writes = useRef(0);
  const loads = useRef(0);
  const shown = useRef(0);

  const reload = useCallback(async () => {
    if (offline.isDesktop) {
      await offline.ready();
      // Opening the app with changes still waiting from an offline session: save them before loading.
      if (!ready.current && offline.hasPending() && navigator.onLine && authId.current) await offline.drain(authId.current).catch(() => {});
    }
    // Waiting changes (desktop offline queue) would be wiped by a reload, so it waits until they're saved.
    if (pending.current > 0 || (offline.isDesktop && ready.current && offline.hasPending())) {
      reloadWanted.current = true;
      return;
    }
    try {
      // Opened an invite link: join that org (and switch to it) before loading.
      const link = pendingInvite();
      if (link) {
        clearInvite();
        try {
          await (link.kind === "join" ? joinOrgByLink(link.token) : acceptInvite(link.token));
          setNotice({ text: "You've joined the organization", tone: "ok" });
        } catch (err) {
          setNotice({ text: `Couldn't join: ${err.message ?? err}`, tone: "error" });
        }
      }
      const load = ++loads.current;
      const writesBefore = writes.current;
      const [data, orgList] = await Promise.all([loadAll(), myOrgs().catch(() => [])]);
      if (load < shown.current) return; // a reload that started after this one is already on screen
      setOrgs(orgList);
      if (pending.current > 0 || (offline.isDesktop && offline.hasPending())) {
        reloadWanted.current = true; // a write started meanwhile; this data may be stale
        return;
      }
      // A write was made and saved while this was loading: the data may be from before it (a just-started timer
      // would look stopped, and screen sharing would end). Read again instead.
      if (writes.current !== writesBefore) return reload();
      shown.current = load;
      const member = data.members.find((m) => m.authUserId === authId.current);
      // Hidden accounts (e.g. the starter "Admin") never show anywhere in the app, except to themselves.
      data.members = data.members.filter((m) => !m.hidden || m === member);
      if (!member) {
        // Not on the team: nothing goes into the team app's store (it needs a signed-in member).
        // A client account opens the client portal instead, which loads its own data.
        dispatch({ type: "hydrate", state: EMPTY });
        const access = await myClientAccess(authId.current);
        if (access) {
          setClientAccess(access);
          return setStatus("client");
        }
        return setStatus("noOrg");
      }
      dispatch({ type: "hydrate", state: data });
      dispatch({ type: "signedIn", memberId: member.id });
      if (offline.isDesktop) {
        offline.setMember(member.id);
        offline.markNetwork(true);
        offline.cacheLocal(authId.current, data, member.id); // so the app can open offline
      }
      ready.current = true;
      setStatus("ready");
    } catch (err) {
      // Background refresh failed (e.g. offline): keep showing what we have; only a failed first load shows the error screen.
      if (ready.current) {
        console.warn("Refresh failed", err);
        if (offline.isDesktop && offline.isNetworkError(err)) offline.markNetwork(false);
        return;
      }
      // Desktop, opened with no connection: show the last workspace we saved (with any offline changes).
      if (offline.isDesktop && offline.isNetworkError(err)) {
        const cached = await offline.loadCache(authId.current);
        if (cached) {
          offline.setMember(cached.memberId);
          offline.markNetwork(false);
          dispatch({ type: "hydrate", state: cached.data });
          dispatch({ type: "signedIn", memberId: cached.memberId });
          ready.current = true;
          return setStatus("ready");
        }
      }
      setProblem(err.message ?? String(err));
      setStatus("error");
    }
  }, []);

  // Follow the Supabase session: load data when someone is signed in.
  useEffect(() => {
    if (!supabaseConfigured) return;
    const onSession = (session) => {
      authId.current = session?.user?.id ?? null;
      if (!authId.current) {
        ready.current = false;
        dispatch({ type: "hydrate", state: EMPTY });
        // Signed out: drop the page you were on (e.g. #/screenshots) so the sign-in page has a clean address.
        // Only app pages ("#/…"); sign-in and reset links carry their own codes in the address and are left alone.
        if (window.location.hash.startsWith("#/")) window.history.replaceState(null, "", window.location.pathname + window.location.search);
        return setStatus("signedOut");
      }
      reload();
    };
    const start = async () => {
      // Desktop, no connection: use the remembered account. (A stored sign-in older than an hour can't be
      // refreshed offline, and waiting for that would leave the app stuck on the loading screen.)
      if (offline.isDesktop && !navigator.onLine) {
        const owner = await offline.cachedOwner();
        if (owner) return onSession({ user: { id: owner } });
      }
      const { data } = await supabase.auth.getSession();
      onSession(data.session);
    };
    start();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true); // opened a reset-password link: choose a new password first
      // A fresh sign-in (not a page refresh): start on the dashboard. Note the signed-in account first,
      // so the "clear the address while signed out" rule below doesn't wipe #/dashboard straight away.
      const freshSignIn = event === "SIGNED_IN" && !authId.current && session;
      if (event !== "INITIAL_SESSION") onSession(session);
      if (freshSignIn) navigate("dashboard");
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);

  // Say how an invite went once the app (and its toasts) are up.
  useEffect(() => {
    if (status !== "ready" || !notice) return;
    window.dispatchEvent(new CustomEvent("store:notice", { detail: notice }));
    setNotice(null);
  }, [status, notice]);

  // While signed out, app pages typed into the address (e.g. #/screenshots) are cleared too.
  useEffect(() => {
    if (status !== "signedOut") return;
    const clear = () =>
      !authId.current && // only while nobody is signed in (not during a sign-in that's under way)
      window.location.hash.startsWith("#/") &&
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    clear();
    window.addEventListener("hashchange", clear);
    return () => window.removeEventListener("hashchange", clear);
  }, [status]);

  // Live updates: reload whenever any table changes. One action (e.g. clocking in) changes several
  // tables at once, so changes are gathered and reloaded together: within a second while you're
  // looking at the tab, and at most every 15 s while it's in the background (it still has to notice,
  // say, its timer being stopped elsewhere, to stop screen sharing).
  useEffect(() => {
    if (status !== "ready") return;
    let timer = null;
    const off = subscribeAll(() => {
      const visible = document.visibilityState === "visible";
      if (timer && !visible) return; // background: one reload per 15 s is enough
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        reload();
      }, visible ? 1000 : 15_000);
    });
    // After sleep or a dropped connection, live updates may have been missed: refresh when the tab
    // comes back into view or the network returns.
    const refresh = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      clearTimeout(timer);
      off();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [status === "ready", reload]); // eslint-disable-line react-hooks/exhaustive-deps

  // Desktop: send the changes saved while offline as soon as the connection is back (and keep checking), then refresh.
  useEffect(() => {
    if (!offline.isDesktop || status !== "ready") return;
    let busy = false;
    const run = async () => {
      if (busy || !authId.current || !navigator.onLine) return;
      busy = true;
      pending.current++; // no reload until the queue is empty, or the screen would jump back
      let changed = false;
      try {
        await offline.ready();
        if (offline.hasPending()) {
          const refusedBefore = offline.getStatus().rejected.length;
          const { synced } = await offline.drain(authId.current);
          const refused = offline.getStatus().rejected;
          changed = synced > 0 || refused.length > refusedBefore;
          if (refused.length > refusedBefore) {
            window.dispatchEvent(new CustomEvent("store:save-failed", { detail: `a change made offline was refused (${refused.at(-1).message})` }));
          }
          if (synced) await flushSnapshots();
        } else if (!offline.getStatus().online && (await offline.probe())) {
          changed = true; // the connection is back and nothing was waiting
        }
        // Once an offline clocking's screenshots are uploaded, the database checks their number against its length.
        await offline.runVerify(waitingEntryIds());
      } finally {
        pending.current--;
        busy = false;
        if ((changed || reloadWanted.current) && pending.current === 0 && !offline.hasPending()) {
          reloadWanted.current = false;
          reload();
        }
      }
    };
    run();
    const timer = setInterval(run, 15_000);
    window.addEventListener("online", run);
    const off = offline.onQueued(run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
      off();
    };
  }, [status === "ready", reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = useMemo(() => {
    // Ids and timestamps are made here so the reducer stays pure.
    // Writes go out one at a time so they reach the database in the order they happened.
    let queue = Promise.resolve();
    // Desktop: offline changes can only be saved while their organization is the current one.
    const savedBeforeLeaving = async () => {
      if (!offline.isDesktop) return;
      if (navigator.onLine && offline.hasPending()) await offline.drain(authId.current).catch(() => {});
      if (!offline.hasPending()) return;
      const message = "Some offline changes aren't saved yet. Connect to the internet, wait for them to sync, then try again.";
      throw new Error(message);
    };
    const send = (action) => {
      const prev = latest.current;
      const next = reducer(prev, { at: Date.now(), logId: uid("a"), where: whereAmI(), ...action });
      if (next === prev) return;
      latest.current = next;
      dispatch({ type: "replace", state: next });
      pending.current++;
      writes.current++;
      queue = queue
        .then(() =>
          offline.isDesktop
            ? // Desktop: with no connection the change is kept on disk and sent later, instead of being lost.
              offline.push(prev, next, pushChanges, { owner: authId.current, member: next.currentUserId }, { force: action.type === "offlineEntry" })
            : pushChanges(prev, next),
        )
        .catch((err) => {
          console.error("Couldn't save to Supabase", err);
          window.dispatchEvent(new CustomEvent("store:save-failed", { detail: err.message ?? String(err) }));
          reloadWanted.current = true; // put the screen back in line with the database
        })
        .finally(() => {
          pending.current--;
          if (pending.current === 0 && reloadWanted.current) {
            reloadWanted.current = false;
            reload();
          }
        });
    };
    return {
      addItem(fields) {
        const item = { ...fields, id: uid(fields.type[0]), createdAt: Date.now() };
        send({ type: "addItem", item });
        return item.id;
      },
      updateItem: (id, changes) => send({ type: "updateItem", id, changes }),
      deleteItem: (id) => send({ type: "deleteItem", id }),
      // UI should clock in/out through useClock() (components/clock.jsx), which handles screenshots.
      // Returns the new clocking's id (the tab that clocks in captures screenshots for that clocking only).
      startTimer(subtaskId, { screenCapture = false, why } = {}) {
        const entryId = uid("e");
        send({ type: "startTimer", subtaskId, screenCapture, entryId, why });
        return entryId;
      },
      stopTimer: (why, at) => send({ type: "stopTimer", why, ...(at && { at }) }),
      // Desktop only: time worked while offline that the server had no clocking for. `id` must be fixed (e.g. `${entryId}-g`).
      logOfflineTime: (entry) => send({ type: "offlineEntry", entry }),
      addEntry: (entry) => send({ type: "addEntry", entry: { source: "manual", note: "", ...entry, id: uid("e") } }),
      setEntryBilling: (id, billing) => send({ type: "setEntryBilling", id, billing }),
      stopMemberTimer: (memberId) => send({ type: "stopMemberTimer", memberId }),
      archiveItem: (id, archived = true) => send({ type: "archiveItem", id, archived }),
      updateEntry: (id, changes) => send({ type: "updateEntry", id, changes }),
      deleteEntry: (id) => send({ type: "deleteEntry", id }),
      // Confirmed by the database first, then shown; rejects if it wasn't kept. After any writes already on their way.
      setEntryNote(id, note) {
        const job = queue.catch(() => {}).then(async () => {
          if (offline.isDesktop) await offline.saveNote({ owner: authId.current, member: latest.current.currentUserId }, id, note, saveEntryNote);
          else await saveEntryNote(id, note);
          const state = latest.current;
          const next = { ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, note } : e)) };
          latest.current = next;
          dispatch({ type: "replace", state: next });
        });
        queue = job.catch(() => {});
        return job;
      },
      addMember(fields) {
        const member = { ...fields, id: uid("m") };
        send({ type: "addMember", member });
        return member.id;
      },
      updateMember: (id, changes) => send({ type: "updateMember", id, changes }),
      // Changing org clocks you out first (your timer belongs to this org), then starts over with the other org's data.
      async switchOrg(orgId) {
        send({ type: "stopTimer", why: "switched organization" });
        await queue.catch(() => {});
        await savedBeforeLeaving();
        await switchOrg(orgId);
        restartOnDashboard();
      },
      async createOrg(name) {
        send({ type: "stopTimer", why: "created an organization" });
        await queue.catch(() => {});
        await savedBeforeLeaving();
        await createOrg(name);
        restartOnDashboard();
      },
      async joinOrg(token) {
        send({ type: "stopTimer", why: "joined an organization" });
        await queue.catch(() => {});
        await savedBeforeLeaving();
        await acceptInvite(token);
        restartOnDashboard();
      },
      // Signing out clocks you out first, and waits until that is saved (afterwards the database would refuse it).
      async signOut() {
        send({ type: "stopTimer", why: "signed out" });
        await queue.catch(() => {});
        if (offline.isDesktop) await offline.clearCache(); // signed out on purpose: don't reopen this account offline
        await supabase.auth.signOut({ scope: "local" }); // this device only (other devices stay signed in)
      },
    };
  }, [reload]);

  const memberById = useMemo(() => new Map(state.members.map((m) => [m.id, m])), [state.members]);
  const me = memberById.get(state.currentUserId) ?? state.members[0];

  /*
   * What the signed-in user may see (store/permissions.js). UI code reads `items`, `index`,
   * `entries` and `activity` from here — never state.items / state.entries / state.activity.
   */
  const seen = useMemo(() => state.items.filter((i) => canSeeItem(me, i)), [state.items, me]);
  // `allIndex` includes archived clients/projects (for naming old time); `items`/`index` leave them out.
  const allIndex = useMemo(() => buildIndex(seen), [seen]);
  const items = useMemo(() => seen.filter((i) => !isArchived(allIndex, i.id)), [seen, allIndex]);
  const index = useMemo(() => buildIndex(items), [items]);
  const audit = useMemo(() => (isAdmin(me) ? state.audit ?? [] : []), [state.audit, me]);
  // `entries` is always your own time; `teamEntries` is everything you may see (everyone's, for the admin).
  const entries = useMemo(() => state.entries.filter((e) => e.memberId === me?.id), [state.entries, me]);
  const teamEntries = useMemo(() => state.entries.filter((e) => canSeeEntry(me, e)), [state.entries, me]);
  const activity = useMemo(() => state.activity.filter((a) => canSeeActivity(me, a)), [state.activity, me]);

  const org = orgs.find((o) => o.current) ?? null;
  const value = useMemo(
    () => ({ state, items, index, allIndex, actions, memberById, me, entries, teamEntries, activity, audit, orgs, org, reload, reloadOrgs: () => myOrgs().then(setOrgs) }),
    [state, items, index, allIndex, actions, memberById, me, entries, teamEntries, activity, audit, orgs, org, reload],
  );

  if (recovering && status !== "signedOut" && status !== "unconfigured") return <AuthPage mode="recovery" onRecovered={() => setRecovering(false)} />;
  if (status === "signedOut") return <AuthPage />;
  if (status === "client" && clientAccess)
    return (
      <Suspense fallback={<LoadingSkeleton />}>
        <ClientPortal access={clientAccess} />
      </Suspense>
    );
  if (status === "noOrg")
    return (
      <Suspense fallback={<LoadingSkeleton />}>
        <OrgSetup notice={notice} onDone={restartOnDashboard} />
      </Suspense>
    );
  if (status !== "ready" || !me) return <StoreStatus status={status} problem={problem} onRetry={reload} />;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

/** What shows instead of the app until a signed-in team member's data has loaded. */
const STATUS_TEXT = {
  loading: ["Loading your workspace…", ""],
  unconfigured: ["Supabase isn't set up", "Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the dev server."],
  signedOut: ["You're not signed in", "Sign in to see your work."],
  error: ["Couldn't load your workspace", ""],
};

/** While the workspace loads: a pale outline of the app (sidebar, header, cards) instead of a spinner. */
function LoadingSkeleton() {
  const block = "rounded-3xl bg-surface/80 ring-1 ring-stone-900/5";
  return (
    <div className="min-h-dvh animate-skeleton bg-canvas p-3" role="status" aria-label="Loading your workspace">
      <div className="fixed inset-y-3 left-3 hidden w-[84px] rounded-[28px] bg-stone-200/70 lg:block" />
      <div className="space-y-4 lg:pl-[120px]">
        <div className={`${block} h-[68px]`} />
        <div className="h-36 rounded-3xl bg-stone-300/50" />
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={`${block} h-64`} />
          <div className={`${block} h-64`} />
        </div>
        <div className={`${block} h-48`} />
      </div>
    </div>
  );
}

function StoreStatus({ status, problem, onRetry }) {
  const [title, text] = STATUS_TEXT[status] ?? STATUS_TEXT.loading;
  if (status === "loading") return <LoadingSkeleton />;
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-6 text-center">
      <div className="max-w-sm">
        <h1 className="text-lg font-extrabold text-stone-900">{title}</h1>
        {(text || problem) && <p className="mt-1.5 text-sm text-stone-500">{status === "error" ? problem : text}</p>}
        {status === "error" && (
          <div className="mt-4 flex justify-center gap-2">
          <button type="button" onClick={onRetry} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-orange-500">
            Try again
          </button>
          <button type="button" onClick={() => supabase.auth.signOut({ scope: "local" })} className="rounded-xl px-4 py-2 text-sm font-bold text-stone-600 hover:bg-stone-100">
            Sign out
          </button>
          </div>
        )}
      </div>
    </div>
  );
}
