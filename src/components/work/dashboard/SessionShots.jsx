import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, CircleAlert, X } from "lucide-react";
import { formatDate, formatTime } from "../../../lib/time";
import { listEntrySnapshots, snapshotUrls } from "../../../store/db";
import { useStore } from "../../../store/store";
import Lightbox from "../../shots/Lightbox";
import Thumb, { SHOT_TILE } from "../../shots/Thumb";
import { Button, EmptyState } from "../../ui";
import { ItemContext } from "../ContextBadges";

/** A drawer with one session's screenshots, oldest first. Clicking one opens it full screen. */
export default function SessionShots({ entry, onClose }) {
  const { allIndex, memberById } = useStore();
  const [shots, setShots] = useState(null); // null = loading
  const [urls, setUrls] = useState(() => new Map());
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(null); // the one open full screen
  const closeBtn = useRef(null);
  const sub = allIndex.get(entry.subtaskId);
  const viewing = at != null && shots ? shots[at] : null;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await listEntrySnapshots(entry.id);
        const links = await snapshotUrls(list.map((s) => s.path));
        if (!alive) return;
        setUrls(links);
        setShots(list);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [entry.id]);

  // Like a dialog: focus moves in, the page behind doesn't scroll, and both are put back after.
  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtn.current?.querySelector("button")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  // Escape closes the full-screen picture first (it listens itself), then the drawer.
  useEffect(() => {
    if (viewing) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing, onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex justify-end bg-slate-900/20 dark:bg-black/60" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label="Screenshots" className="flex h-full w-full max-w-md animate-panel-in flex-col border-l border-stone-200 bg-surface shadow-float motion-reduce:animate-none">
        <header className="flex items-start gap-3 border-b border-stone-200 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 title={sub?.name} className="truncate text-sm font-semibold text-stone-900">{sub?.name ?? "Deleted subtask"}</h2>
            {sub && <ItemContext id={sub.id} />}
            <p className="font-mono text-xs text-stone-500 tabular-nums">
              {formatDate(entry.start)} · {formatTime(entry.start)}–{entry.end ? formatTime(entry.end) : "now"}
            </p>
          </div>
          <span ref={closeBtn}>
            <Button variant="ghost" size="sm" iconOnly icon={X} aria-label="Close" onClick={onClose} />
          </span>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 scrollbar-thin" data-lenis-prevent>
          {failed ? (
            <EmptyState icon={CircleAlert} title="Couldn't load screenshots" />
          ) : !shots ? (
            <div aria-busy="true" className="grid animate-skeleton grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="aspect-video rounded-lg bg-stone-100" />
              ))}
            </div>
          ) : !shots.length ? (
            <EmptyState icon={Camera} title="No screenshots" />
          ) : (
            <ul className="grid grid-cols-2 gap-3">
              {shots.map((s, i) => (
                <li key={s.id}>
                  <button type="button" onClick={() => setAt(i)} aria-label={`Screenshot at ${formatTime(s.takenAt)}`} className={SHOT_TILE}>
                    <Thumb url={urls.get(s.path)} />
                  </button>
                  <span className="mt-1 block font-mono text-[11px] text-stone-500 tabular-nums">{formatTime(s.takenAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
      {viewing && (
        <Lightbox
          shots={shots}
          index={at}
          onIndex={setAt}
          onClose={() => setAt(null)}
          urls={urls}
          needUrls={() => {}}
          subtask={sub}
          member={memberById.get(viewing.memberId)}
        />
      )}
    </div>,
    document.body,
  );
}
