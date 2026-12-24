import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CloudUpload, Wifi, WifiOff } from "lucide-react";
import { useStore } from "../store/store";
import { runningEntryOf } from "../store/model";
import { cx } from "../components/ui";
import { dismissRejected, dismissTampered } from "./offline";
import { useOfflineStatus } from "./useOffline";
import UpdateNotice from "./UpdateNotice";

/** Desktop app version of the connection banner: offline work is saved here and synced when the connection is back. */
export default function DesktopBanner() {
  const { state, me } = useStore();
  const { online, pending, syncing, rejected, tampered } = useOfflineStatus();
  const clocking = Boolean(runningEntryOf(state.entries, me.id));
  // The app icon shows a pulsing green dot while clocked in (desktop/recording.cjs).
  useEffect(() => {
    window.desktopApp?.setClockedIn?.(clocking);
    return () => window.desktopApp?.setClockedIn?.(false); // signed out
  }, [clocking]);
  const wasOffline = useRef(false);
  const [backAt, setBackAt] = useState(0);

  // "Back online" shows for 5 seconds, once everything waiting has been saved.
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current && !pending && !syncing) {
      wasOffline.current = false;
      setBackAt(Date.now());
    }
  }, [online, pending, syncing]);
  useEffect(() => {
    if (!backAt) return;
    const t = setTimeout(() => setBackAt(0), 5000);
    return () => clearTimeout(t);
  }, [backAt]);

  // The bars stay under the top bar while the page scrolls. Anything else that sticks there (side panels, list
  // headings) reads --header-h, so it is moved down by the height of the bars.
  const bars = useRef(null);
  useEffect(() => {
    const root = document.documentElement;
    const watch = new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize[0].blockSize;
      if (height) root.style.setProperty("--header-h", `calc(4.75rem + ${height}px)`);
      else root.style.removeProperty("--header-h");
    });
    watch.observe(bars.current);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--header-h");
    };
  }, []);

  const box = "mt-3 flex animate-fade-in items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-soft ring-1 backdrop-blur-xl";
  return (
    <div ref={bars} className="sticky top-[4.75rem] z-20">
      <UpdateNotice box={box} clocking={clocking} online={online} />
      {!online && (
        <div role="status" className={cx(box, "bg-amber-50 text-amber-900 ring-amber-200")}>
          <WifiOff className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-bold">You're offline.</span> Keep working: everything is saved on this computer and syncs by itself when the connection is back.
            {clocking && " Your timer keeps running and the time you work offline is counted. Screenshots are kept too."}
            {pending > 0 && <span className="font-semibold"> {pending} change{pending === 1 ? "" : "s"} waiting to sync.</span>}
          </p>
        </div>
      )}
      {online && (pending > 0 || syncing) && (
        <div role="status" className={cx(box, "bg-sky-50 text-sky-900 ring-sky-200")}>
          <CloudUpload className="mt-0.5 size-4 shrink-0 animate-pulse" />
          <p className="font-semibold">Syncing {pending} offline change{pending === 1 ? "" : "s"}…</p>
        </div>
      )}
      {online && !pending && !syncing && backAt > 0 && (
        <div role="status" className={cx(box, "bg-emerald-50 text-emerald-800 ring-emerald-200")}>
          <Wifi className="mt-0.5 size-4 shrink-0" />
          <p className="font-semibold">Back online. Everything you did offline is saved.</p>
        </div>
      )}
      {tampered.length > 0 && (
        <div role="alert" className={cx(box, "bg-red-50 text-red-900 ring-red-200")}>
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p className="flex-1">
            <span className="font-bold">Saved offline data on this computer was changed outside the app.</span> It failed its security check and was discarded, so it was not sent. If you worked offline, ask your admin to log that time.
          </p>
          <button type="button" onClick={dismissTampered} className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold hover:bg-red-100">
            Dismiss
          </button>
        </div>
      )}
      {rejected.length > 0 && (
        <div role="alert" className={cx(box, "bg-red-50 text-red-900 ring-red-200")}>
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p className="flex-1">
            <span className="font-bold">{rejected.length} change{rejected.length === 1 ? "" : "s"} made offline couldn't be saved.</span> {rejected.at(-1).message}
          </p>
          <button type="button" onClick={dismissRejected} className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold hover:bg-red-100">
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
