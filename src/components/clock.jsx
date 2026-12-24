import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { snapshotMinutesFor } from "../config";
import { DEVICE_ID, acquireLock, lockHeldElsewhere, lockIsLive, readLock, releaseLock, watchLock } from "../lib/clockLock";
import { startScreenCapture } from "../lib/screenCapture";
import { backgroundInterval } from "../lib/ticker";
import { flushSnapshots, saveOrQueueSnapshot } from "../lib/snapshotStore";
import { SAME_SCREEN_SHOTS, fingerprint, logSameScreen, sameScreen, sameScreenAlertsOn } from "../lib/sameScreen";
import { readBeat, runningElsewhere, sendBeat } from "../store/db";
import { ancestry, runningEntryOf, uid } from "../store/model";
import { useStore } from "../store/store";
import { isDesktop, trace } from "../desktop/offline";
import { useDialogs } from "./dialogs";
import { notifyTimer } from "./Notifications";

/*
 * Clocking in = timer + screen sharing. While clocked in, a screenshot is saved right away
 * and then every N minutes (config.js). If sharing stops for any reason (Stop sharing button,
 * tab closed or reloaded), the timer stops at that moment; screenshots go to the private Supabase bucket.
 * Only one tab can be clocked in at a time: tabs in this browser use lib/clockLock.js, other browsers
 * and devices see the check-ins in Supabase (clock_beats). A server job stops timers that stop checking in.
 */

const BEAT_MS = 30_000; // how often the clocked-in tab checks in
// No check-in for this long = abandoned. Check-ins are every 30 s, but Chrome can slow a background tab
// to about one a minute, so allow two missed ones. The server's clean-up job uses 3 minutes.
const STALE_MS = 150_000;
const ASK_EVERY_MS = 10_000; // how often other tabs/devices look at the latest check-in

const ClockContext = createContext(null);

export function ClockProvider({ children }) {
  const { state, index, actions, me } = useStore();
  const { toast, confirm } = useDialogs();
  const running = runningEntryOf(state.entries, me.id);
  const [capturing, setCapturing] = useState(false);
  const [busyElsewhere, setBusyElsewhere] = useState(lockHeldElsewhere);
  const session = useRef(null);
  const shotFor = useRef(null); // entry id that already got its first screenshot
  // The clocking THIS tab started. Screenshots and check-ins are only ever for it: if the same
  // account clocks in somewhere else, that new clocking is not this screen's to capture.
  const ownEntry = useRef(null); // entry id, "pending" while clocking in, or null
  const latest = useRef();
  // Same-screen watch: the last screenshot's fingerprint, when the unchanged stretch began, and
  // whether this stretch has already been alerted (one alert per stretch).
  const same = useRef({ entryId: null, print: null, since: 0, count: 0, alerted: false });
  latest.current = { running, index, name: me.name };

  const endCapture = useCallback(() => {
    session.current?.stop();
    session.current = null;
    ownEntry.current = null;
    setCapturing(false);
    releaseLock();
  }, []);

  /** Compares this screenshot with the last one; 4 identical in a row → toast, desktop notification, log. */
  const checkSameScreen = useCallback(
    async (blob, entry, takenAt) => {
      if (!sameScreenAlertsOn()) return;
      const print = await fingerprint(blob);
      if (!print) return;
      const st = same.current;
      if (st.entryId !== entry.id || !sameScreen(st.print, print)) {
        same.current = { entryId: entry.id, print, since: takenAt, count: 1, alerted: false }; // a new stretch starts here
        return;
      }
      st.print = print;
      st.count += 1;
      if (st.alerted || st.count < SAME_SCREEN_SHOTS) return;
      st.alerted = true;
      const minutes = Math.round((takenAt - st.since) / 60_000);
      const text = `Same screen for ${minutes} min`;
      toast(text);
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          const note = new Notification(text, { tag: "same-screen" });
          note.onclick = () => (window.focus(), note.close());
        }
      } catch {
        /* the toast still shows */
      }
      logSameScreen({ id: uid("act"), memberId: entry.memberId, subtaskId: entry.subtaskId, minutes }).catch((err) => console.warn("Same-screen alert not saved", err));
    },
    [toast],
  );

  const shoot = useCallback(async () => {
    const { running: entry } = latest.current;
    if (!session.current || !entry || entry.id !== ownEntry.current) return; // not this tab's clocking
    try {
      const { blob } = await session.current.grab();
      const takenAt = Date.now();
      checkSameScreen(blob, entry, takenAt); // runs alongside the upload
      // Offline: kept and uploaded when the connection is back.
      await saveOrQueueSnapshot({ id: uid("snap"), entryId: entry.id, memberId: entry.memberId, memberName: latest.current.name, takenAt, blob });
    } catch (err) {
      console.warn("Screenshot not uploaded yet", err);
    }
  }, [checkSameScreen]);

  // Screenshot now, then on the project's interval. Restarts when switching subtasks or when the interval is edited.
  const project = running ? ancestry(index, running.subtaskId).find((x) => x.type === "project") : null;
  const everyMs = snapshotMinutesFor(project) * 60_000;
  useEffect(() => {
    if (!capturing || !running || running.id !== ownEntry.current) return;
    if (shotFor.current !== running.id) {
      shotFor.current = running.id;
      shoot();
    }
    const timer = setInterval(shoot, everyMs);
    return () => clearInterval(timer);
    // Only the entry id matters, not the whole entry object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturing, running?.id, everyMs, shoot]);

  // Connection trouble: when check-ins last failed (or the browser went offline). Used to tell an
  // outage apart from a deliberate stop.
  const netTroubleAt = useRef(0);
  const lastSubtask = useRef(null); // the subtask this tab's clocking is on
  if (running && running.id === ownEntry.current) lastSubtask.current = running.subtaskId;
  useEffect(() => {
    const onOffline = () => (netTroubleAt.current = Date.now());
    window.addEventListener("offline", onOffline);
    return () => window.removeEventListener("offline", onOffline);
  }, []);

  // The timer stopped while this tab is still sharing its screen.
  // - After a connection drop: the server stopped it at the last check-in (it can't tell an outage from a
  //   closed tab). Start a new clocking on the same subtask with the same screen share, and say so;
  //   the offline gap isn't counted, since nothing checked in during it.
  // - Otherwise (e.g. the admin stopped it): stop sharing too.
  useEffect(() => {
    if (!capturing || running || ownEntry.current === "pending") return;
    const outage = Date.now() - netTroubleAt.current < (isDesktop ? 12 * 3600_000 : 15 * 60_000);
    const subtaskId = lastSubtask.current;
    trace("timer stopped while sharing: outage", outage, "session", Boolean(session.current), "subtask", subtaskId, "online", navigator.onLine, "own entry", ownEntry.current);
    if (outage && session.current && subtaskId && latest.current.index.get(subtaskId) && navigator.onLine) {
      netTroubleAt.current = 0;
      // Desktop app: the app kept running while offline, so the time since the server stopped the timer
      // (it saw no check-ins) was really worked. It's saved as its own entry, with a fixed id so it can't be added twice.
      const ended = isDesktop ? state.entries.find((e) => e.id === ownEntry.current) : null;
      const counted = Boolean(ended?.end && Date.now() - ended.end > 2000);
      trace("restart after outage: ended entry", ended?.id, "ended at", ended?.end, "counted", counted);
      if (counted) actions.logOfflineTime({ id: `${ended.id}-g`, subtaskId, start: ended.end, end: Date.now(), screenCapture: true });
      ownEntry.current = actions.startTimer(subtaskId, { screenCapture: true, why: "restarted after a connection drop" }) ?? null;
      toast(
        counted
          ? "You were offline. The time you worked has been saved, and your timer has started again."
          : "Your connection dropped, so the time you were offline wasn't counted. Your timer has started again.",
      );
      notifyTimer("Timer restarted", counted ? "Connection dropped. Offline time was saved." : "Connection dropped. Offline time wasn't counted.");
      return;
    }
    endCapture();
    toast("Your timer was stopped elsewhere, so screen sharing here stopped");
    notifyTimer("Timer stopped", "Stopped elsewhere");
  }, [capturing, running, endCapture, actions, toast]);

  // The account clocked in on another device (or tab), replacing this tab's clocking: stop sharing here.
  useEffect(() => {
    const own = ownEntry.current;
    if (capturing && running && own && own !== "pending" && running.id !== own) {
      endCapture();
      toast("Your timer was started on another device, so screen sharing here stopped");
      notifyTimer("Screen sharing stopped", "Timer started on another device");
    }
  }, [capturing, running, endCapture, toast]);

  // While this tab is clocked in, check in with Supabase every 30 s. Other devices (and the
  // server's cleanup job) treat a timer without recent check-ins as abandoned.
  useEffect(() => {
    if (!capturing || !running || running.id !== ownEntry.current) return;
    // A missed check-in is retried next time. Only a network failure counts as connection trouble:
    // the database answering "no" (e.g. the clocking itself wasn't saved) is not an outage, and
    // restarting the timer after it would only be refused again, over and over. A good check-in
    // also uploads any screenshots that were kept while offline.
    // The timer runs in a web worker, so a tab in the background keeps checking in (Chrome slows or
    // freezes ordinary timers there, and the server stops a timer that stays quiet for a few minutes).
    // If the database keeps refusing the check-in, say so before the timer is stopped over it.
    let refused = 0;
    let warned = false;
    const beat = () =>
      sendBeat(me.id, running.id, DEVICE_ID)
        .then(() => {
          refused = 0;
          warned = false;
          return flushSnapshots();
        })
        .catch((err) => {
          if (!err?.code || !navigator.onLine) {
            netTroubleAt.current = Date.now();
            return;
          }
          refused += 1;
          console.warn("Clock check-in refused:", err.code, err.message);
          if (refused >= 3 && !warned) {
            warned = true;
            toast("Your clock can't check in with the server, so it may stop by itself. Reload the page, and tell your admin if it keeps happening.", "error");
          }
        });
    beat();
    const stop = backgroundInterval(beat, BEAT_MS);
    const onVisible = () => document.visibilityState === "visible" && beat(); // right after the tab was asleep
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturing, running?.id, me.id]);

  // Is the running timer's screen sharing still alive somewhere? Checked every couple of seconds:
  // - this tab is sharing → fine;
  // - another tab in this browser is sharing (local lock) → busy elsewhere;
  // - another device checked in recently → busy elsewhere;
  // - otherwise it was abandoned (tab reloaded or closed) → stop it at its last check-in.
  const asking = useRef(false);
  const lastAsked = useRef(0);
  useEffect(() => {
    const check = async () => {
      const entry = latest.current.running;
      if (!entry?.screenCapture || (session.current && entry.id === ownEntry.current)) return setBusyElsewhere(lockHeldElsewhere());
      if (lockIsLive()) return setBusyElsewhere(true);
      if (asking.current || Date.now() - lastAsked.current < ASK_EVERY_MS) return;
      asking.current = true;
      lastAsked.current = Date.now();
      try {
        const beat = await readBeat(entry.memberId);
        const now = Date.now();
        const mine = beat?.entryId === entry.id ? beat : null;
        // A recent check-in for this clocking means some tab is still sharing its screen: another device,
        // or another tab in THIS browser (its local lock can look stale when Chrome slows a background tab's
        // timers, so the check-in is what counts). Only stop when nothing has checked in for a while...
        // ...unless the sharing tab was in this browser and has said goodbye (closed or refreshed: it
        // releases the lock on the way out). Then it's gone for sure, so stop now instead of waiting.
        const lockNow = readLock();
        const goneFromThisBrowser = mine?.deviceId === DEVICE_ID && !!lockNow?.released;
        const stillCheckingIn = mine && now - mine.beatAt < STALE_MS && !goneFromThisBrowser;
        const justStarted = !mine && now - entry.start < STALE_MS; // its first check-in may not be saved yet
        if (stillCheckingIn || justStarted) return setBusyElsewhere(true);
        if (latest.current.running?.id !== entry.id || session.current) return; // changed while we waited
        const lock = readLock();
        const lastSeen = Math.max(mine?.beatAt ?? 0, lock?.beat ?? 0) || entry.start;
        const why = goneFromThisBrowser
          ? "the clocked-in tab was closed or reloaded"
          : `no check-in from the clocked-in screen for ${Math.round((now - lastSeen) / 60000)} min`;
        actions.stopTimer(why, Math.max(entry.start, Math.min(lastSeen, now)));
        setBusyElsewhere(false);
        toast("Screen sharing ended, so your timer was stopped and time logged");
        notifyTimer("Timer stopped", "Screen sharing ended");
      } catch {
        /* offline: try again on the next check */
      } finally {
        asking.current = false;
      }
    };
    check();
    return watchLock(check);
  }, [actions, toast]);

  // Re-check straight away when the running timer changes (e.g. started on another device).
  useEffect(() => {
    lastAsked.current = 0;
  }, [running?.id]);
  // Release the lock if this provider unmounts while sharing.
  useEffect(() => () => session.current && endCapture(), [endCapture]);

  // Clocked in from another tab or another device (not this tab).
  const busyRef = useRef(false);
  busyRef.current = busyElsewhere;
  const elsewhere = () => lockHeldElsewhere() || (busyRef.current && !session.current);

  // Clocked in to another of your organizations (the database allows one timer per person).
  // Known ahead of time, because clocking in must open the share prompt straight from the click.
  const otherOrg = useRef(null);
  const checkOtherOrg = useCallback(async () => {
    try {
      otherOrg.current = await runningElsewhere();
    } catch {
      /* offline: the database still refuses a second timer */
    }
    return otherOrg.current;
  }, []);
  useEffect(() => {
    checkOtherOrg();
    window.addEventListener("focus", checkOtherOrg);
    return () => window.removeEventListener("focus", checkOtherOrg);
  }, [checkOtherOrg]);

  /** Must be called directly from a click (browser rule for the share prompt). Returns true if clocked in. */
  const clockIn = useCallback(
    async (subtaskId) => {
      if (elsewhere()) {
        toast("You're already clocked in from another tab or device");
        return false;
      }
      if (!session.current && otherOrg.current) {
        toast(`You're clocked in to ${otherOrg.current}`, "error");
        checkOtherOrg();
        return false;
      }
      if (!session.current) {
        try {
          session.current = await startScreenCapture({
            onEnded: () => {
              // Only stop the timer if it's still this tab's clocking (not one started on another device).
              const mine = latest.current.running && latest.current.running.id === ownEntry.current;
              if (mine) actions.stopTimer("screen sharing was ended by the browser or computer");
              endCapture();
              if (mine) {
                toast("Screen sharing stopped, so your timer was stopped and time logged");
                notifyTimer("Timer stopped", "Screen sharing ended");
              }
            },
          });
        } catch {
          toast("Share your screen to clock in");
          return false;
        }
        if (elsewhere()) {
          // Another tab or device clocked in while the prompt was open.
          session.current.stop();
          session.current = null;
          toast("You're already clocked in from another tab or device");
          return false;
        }
        const org = await checkOtherOrg(); // started in another org while the prompt was open
        if (org) {
          session.current.stop();
          session.current = null;
          toast(`You're clocked in to ${org}`, "error");
          return false;
        }
        acquireLock();
        ownEntry.current = "pending";
        setCapturing(true);
      }
      ownEntry.current = actions.startTimer(subtaskId, { screenCapture: true }) ?? null;
      return true;
    },
    [actions, endCapture, toast, checkOtherOrg],
  );

  // You can always stop your own timer, wherever it's running. If another tab or device is sharing its
  // screen for it, ask first; that tab then sees the timer has stopped and ends its screen sharing.
  const clockOut = useCallback(() => {
    if (elsewhere()) {
      confirm({
        title: "Stop your timer?",
        message: "It's running in another tab or on another device. Stopping it here logs the time and ends screen sharing there too.",
        confirmLabel: "Stop timer",
        onConfirm: () => {
          actions.stopTimer("pressed Stop while it ran in another tab or device");
          toast("Timer stopped and time logged");
        },
      });
      return false;
    }
    actions.stopTimer("pressed Stop");
    endCapture();
    return true;
  }, [actions, endCapture, toast, confirm]);

  const value = useMemo(() => ({ clockIn, clockOut, capturing, busyElsewhere }), [clockIn, clockOut, capturing, busyElsewhere]);
  return <ClockContext.Provider value={value}>{children}</ClockContext.Provider>;
}

/** { clockIn(subtaskId), clockOut(), capturing, busyElsewhere } */
export function useClock() {
  return useContext(ClockContext);
}
