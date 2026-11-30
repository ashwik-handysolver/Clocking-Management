import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, ChevronLeft, ChevronRight, Trash, X, ZoomIn, ZoomOut } from "lucide-react";
import { formatDate, formatTime } from "../../lib/time";
import { Avatar, cx } from "../ui";
import { ItemContext } from "../work/ContextBadges";
import Thumb from "./Thumb";

/** @typedef {{ id: string, path: string, takenAt: number, memberId: string }} Shot */

const ICON = "grid size-9 shrink-0 place-items-center rounded-lg text-white/80 transition-colors hover:bg-white/15 hover:text-white disabled:pointer-events-none disabled:opacity-30";

/**
 * One session's screenshots, full screen: arrows or the film strip to move, click the picture (or Z) to
 * zoom to actual size, Esc to close. Sits above any drawer or dialog it was opened from.
 *
 * @param {{
 *   shots: Shot[], index: number, onIndex: (i: number) => void, onClose: () => void,
 *   urls: Map<string, string>, needUrls: (paths: string[]) => void,
 *   subtask?: { id: string, name: string }, member?: object, onDelete?: ((shot: Shot) => void) | null,
 * }} props
 */
export default function Lightbox({ shots, index, onIndex, onClose, urls, needUrls, subtask, member, onDelete }) {
  const [zoom, setZoom] = useState(false);
  const root = useRef(null);
  const strip = useRef(null);
  const shot = shots[index];
  const url = urls.get(shot.path);
  const last = shots.length - 1;
  const go = (i) => {
    if (i < 0 || i > last || i === index) return;
    setZoom(false);
    onIndex(i);
  };

  // Links for the picture and the film strip.
  const paths = shots.map((s) => s.path).join("|");
  useEffect(() => {
    const missing = paths.split("|").filter((p) => !urls.has(p));
    if (missing.length) needUrls(missing);
  }, [paths]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    strip.current?.children[index]?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [index]);

  // Focus moves in and back out; the page behind doesn't scroll.
  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  // Caught before anything underneath sees it, so Esc closes only this.
  useEffect(() => {
    const keys = {
      Escape: onClose,
      ArrowLeft: () => go(index - 1),
      ArrowRight: () => go(index + 1),
      Home: () => go(0),
      End: () => go(last),
      z: () => setZoom((v) => !v),
    };
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      keys[e.key]();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const arrow = "absolute top-1/2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 disabled:pointer-events-none disabled:opacity-0";
  return createPortal(
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Screenshot" className="fixed inset-0 z-[80] flex animate-fade-in flex-col bg-black/90 outline-none">
      <header className="flex items-center gap-3 px-4 py-3">
        <Avatar member={member} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{subtask?.name ?? "Deleted subtask"}</p>
          <p className="truncate font-mono text-xs text-white/70 tabular-nums">
            {member?.name ?? "Someone"} · {formatDate(shot.takenAt, { weekday: "short", day: "numeric", month: "short" })} {formatTime(shot.takenAt)}
          </p>
        </div>
        {subtask && <ItemContext id={subtask.id} className="hidden md:flex" />}
        <span className="font-mono text-xs text-white/70 tabular-nums">
          {index + 1}/{shots.length}
        </span>
        <button type="button" onClick={() => setZoom((v) => !v)} aria-label={zoom ? "Fit to screen" : "Actual size"} title={zoom ? "Fit to screen (Z)" : "Actual size (Z)"} aria-pressed={zoom} className={ICON}>
          {zoom ? <ZoomOut className="size-5" /> : <ZoomIn className="size-5" />}
        </button>
        {onDelete && (
          <button type="button" onClick={() => onDelete(shot)} aria-label="Delete screenshot" title="Delete screenshot" className={cx(ICON, "!text-red-300 hover:!bg-red-600 hover:!text-white")}>
            <Trash className="size-5" />
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Close" title="Close (Esc)" className={ICON}>
          <X className="size-5" />
        </button>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          className={cx("absolute inset-0", zoom ? "overflow-auto scrollbar-thin" : "flex items-center justify-center overflow-hidden px-4")}
          onClick={(e) => e.target === e.currentTarget && onClose()}
          data-lenis-prevent
        >
          {url ? (
            <img
              key={shot.id}
              src={url}
              alt={`Screenshot at ${formatTime(shot.takenAt)}`}
              onClick={() => setZoom((v) => !v)}
              className={zoom ? "mx-auto max-w-none cursor-zoom-out" : "max-h-full min-h-0 max-w-full min-w-0 cursor-zoom-in rounded-lg object-contain"}
            />
          ) : (
            <Camera className="size-8 animate-pulse text-white/50" />
          )}
        </div>
        <button type="button" aria-label="Previous" disabled={index === 0} onClick={() => go(index - 1)} className={cx(arrow, "left-3")}>
          <ChevronLeft className="size-6" />
        </button>
        <button type="button" aria-label="Next" disabled={index === last} onClick={() => go(index + 1)} className={cx(arrow, "right-3")}>
          <ChevronRight className="size-6" />
        </button>
      </div>

      {shots.length > 1 && (
        <div ref={strip} className="flex shrink-0 gap-2 overflow-x-auto px-4 py-3 scrollbar-thin" data-lenis-prevent>
          {shots.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => go(i)}
              aria-label={`Screenshot at ${formatTime(s.takenAt)}`}
              aria-current={i === index}
              className={cx("w-20 shrink-0 overflow-hidden rounded-md border-2 transition", i === index ? "border-accent" : "border-transparent opacity-60 hover:opacity-100")}
            >
              <Thumb url={urls.get(s.path)} />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
