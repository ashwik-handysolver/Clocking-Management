import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Search } from "lucide-react";
import { openItem } from "../../lib/router";
import { isDone, runningEntryOf } from "../../store/model";
import { canClockOn } from "../../store/permissions";
import { useStore } from "../../store/store";
import { useClock } from "../clock";
import { useDialogs } from "../dialogs";
import { TYPE_ICON } from "../ItemForm";
import { StatusIcon, cx } from "../ui";
import { ItemContext } from "../work/ContextBadges";
import { paletteGroups } from "./paletteResults";

const MOD = typeof navigator !== "undefined" && /mac/i.test(navigator.platform) ? "⌘" : "Ctrl";

/** Ctrl/⌘ + K: find anything. Enter opens it; Ctrl/⌘ + Enter clocks in on a subtask. */
export default function CommandPalette({ onClose }) {
  const { items, index, entries, me } = useStore(); // only what you're allowed to see
  const { clockIn, busyElsewhere } = useClock();
  const { toast } = useDialogs();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef(null);
  const sent = useRef(false);
  const running = runningEntryOf(entries, me.id);

  const groups = useMemo(() => paletteGroups(index, items, entries, query), [index, items, entries, query]);
  const flat = groups.flatMap((g) => g.items);
  const at = Math.min(active, flat.length - 1);

  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (n) => {
    const next = Math.max(0, Math.min(flat.length - 1, n));
    setActive(next);
    list.current?.querySelector(`[data-n="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const open = (item) => {
    openItem(item.id);
    onClose();
  };

  /** Why you can't clock in on it; "" when you can. */
  const blocked = (item) =>
    item.type !== "subtask"
      ? "Only subtasks can be clocked in on"
      : running?.subtaskId === item.id
        ? "You're already clocked in on this"
        : isDone(item)
          ? "Subtask is completed"
          : !canClockOn(me, item)
            ? "You're not assigned to this subtask"
            : busyElsewhere
              ? "You're clocked in from another tab or device"
              : "";

  // Straight from the click or key press: browsers only allow the share-screen prompt then.
  const clock = (item) => {
    const why = blocked(item);
    if (why) return toast(why);
    if (sent.current) return;
    sent.current = true;
    const switching = Boolean(running);
    const started = clockIn(item.id); // says why itself if it doesn't start
    onClose();
    started.then((ok) => ok && toast(switching ? `Switched timer to “${item.name}”` : "Timer started · screenshots on"));
  };

  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    const item = flat[at];
    if (e.key === "ArrowDown") move(at + 1);
    else if (e.key === "ArrowUp") move(at - 1);
    else if (e.key === "Enter" && item && !e.repeat) e.ctrlKey || e.metaKey ? clock(item) : open(item);
    else return;
    e.preventDefault();
  };

  let n = -1;
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex animate-veil items-start justify-center bg-slate-900/20 px-4 pt-[14vh] motion-reduce:animate-none dark:bg-black/60"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label="Search" className="glass-float flex max-h-[72vh] w-full max-w-2xl animate-dialog flex-col overflow-hidden rounded-2xl motion-reduce:animate-none">
        <label className="flex shrink-0 items-center gap-3 border-b border-[var(--line)] px-4">
          <Search className="size-4 shrink-0 text-stone-500" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={flat[at] ? `palette-${flat[at].id}` : undefined}
            aria-label="Search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              list.current?.scrollTo(0, 0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search work…"
            className="h-13 min-w-0 flex-1 bg-transparent text-base text-stone-900 outline-none placeholder:text-stone-500"
          />
          <kbd className="rounded bg-stone-100 px-1.5 py-0.5 tabular-nums text-[11px] text-stone-600">Esc</kbd>
        </label>
        <div id="palette-list" ref={list} role="listbox" aria-label="Results" className="min-h-0 overflow-y-auto p-2 scrollbar-thin" data-lenis-prevent>
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label}>
              <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-stone-500 uppercase">{g.label}</p>
              {g.items.map((item) => {
                const i = ++n;
                return <Row key={item.id} n={i} item={item} on={i === at} blocked={i === at ? blocked(item) : ""} onHover={() => setActive(i)} onOpen={() => open(item)} onClock={() => clock(item)} />;
              })}
            </div>
          ))}
          {!flat.length && <p className="px-3 py-10 text-center text-sm text-stone-500">No results</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Row({ n, item, on, blocked, onHover, onOpen, onClock }) {
  const Icon = TYPE_ICON[item.type];
  const work = item.type === "task" || item.type === "subtask";
  return (
    <div
      id={`palette-${item.id}`}
      data-n={n}
      role="option"
      aria-selected={on}
      onMouseMove={onHover}
      onClick={onOpen}
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-lg border px-2.5 py-2",
        on ? "border-slate-200/80 bg-slate-100 text-slate-900 dark:border-zinc-700/60 dark:bg-zinc-800 dark:text-zinc-100" : "border-transparent text-stone-800",
      )}
    >
      {work ? <StatusIcon status={item.status} className="size-4" /> : <Icon className="size-4 shrink-0 text-stone-500" />}
      <span className="min-w-0 flex-1">
        <span title={item.name} className="block truncate text-sm font-medium">{item.name}</span>
        {item.parentId && <ItemContext id={item.id} className="mt-1" />}
      </span>
      {on && (
        <span className="flex shrink-0 items-center gap-2">
          <span className="rounded px-1.5 py-1 text-xs whitespace-nowrap text-stone-600 max-sm:hidden">
            <kbd className="tabular-nums">↵</kbd> Open
          </span>
          {item.type === "subtask" && (
            <button
              type="button"
              tabIndex={-1}
              disabled={!!blocked}
              title={blocked || "Clock in"}
              aria-label="Clock in"
              onMouseDown={(e) => e.preventDefault()} // the search box keeps the keyboard
              onClick={(e) => {
                e.stopPropagation();
                onClock();
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[var(--card-glass-border)] bg-stone-100 px-2 py-1 text-xs font-medium whitespace-nowrap text-stone-700 transition-all enabled:hover:bg-indigo-600 enabled:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white/5 dark:text-stone-300"
            >
              <Play className="size-3" fill="currentColor" />
              <kbd className="tabular-nums max-sm:hidden">{MOD} ↵</kbd> Clock In
            </button>
          )}
        </span>
      )}
    </div>
  );
}
