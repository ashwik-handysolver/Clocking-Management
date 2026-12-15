import { useLayoutEffect, useRef, useState } from "react";
import { formatHours } from "../../../lib/time";
import { Avatar, cx } from "../../ui";
import { OTHER } from "./data";
import { Empty, Tip } from "./parts";
import { niceTop } from "./TeamByDay";

/*
 * Team hours as a chart: one stacked column per person, highest first.
 * It draws the same rows the list does, so the two always add up the same.
 * Segments go bottom-up by project (legend order), then biggest first, so colours line up across columns.
 * In a narrow card it turns into horizontal bars, so names still fit.
 */

const MAX_BUSY = 8; // people with time shown as columns
const MAX_COLS = 10; // columns in all, counting the 0h stubs
const NARROW = 560;
export const NO_TASK = { id: "none", name: "No task", color: "var(--color-stone-400)" };

/** "6 hours 31 minutes" for screen readers. */
function spoken(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [h && `${h} ${h === 1 ? "hour" : "hours"}`, (m || !h) && `${m} ${m === 1 ? "minute" : "minutes"}`].filter(Boolean).join(" ");
}

/** One person's segments, bottom first. Neighbours from the same project alternate full colour and a tint. */
function stackOf(row, by, colors) {
  const rank = (pid) => {
    if (pid == null) return 999;
    const i = colors.named.findIndex((n) => n.id === pid);
    return i < 0 ? 100 : i;
  };
  let segs;
  if (by === "project") {
    const map = new Map();
    for (const t of row.tasks) {
      const id = t.project?.id ?? NO_TASK.id;
      const s = map.get(id) ?? { key: id, label: t.project?.name ?? NO_TASK.name, sub: null, project: t.project, seconds: 0, color: t.color, count: 0 };
      s.seconds += t.seconds;
      s.count += 1;
      map.set(id, s);
    }
    segs = [...map.values()].map((s) => ({ ...s, sub: `${s.count} ${s.count === 1 ? "task" : "tasks"}` }));
  } else {
    segs = row.tasks.map((t) => ({ key: t.id ?? NO_TASK.id, label: t.id ? (t.sub?.name ?? "Subtask") : NO_TASK.name, sub: t.project?.name, project: t.project, seconds: t.seconds, color: t.color }));
  }
  segs.sort((a, b) => rank(a.project?.id) - rank(b.project?.id) || String(a.project?.id ?? "").localeCompare(String(b.project?.id ?? "")) || b.seconds - a.seconds);
  let tint = false;
  return segs.map((s, i) => {
    tint = i > 0 && by === "task" && s.project?.id != null && s.project?.id === segs[i - 1].project?.id ? !tint : false;
    return { ...s, fill: tint ? `color-mix(in srgb, ${s.color} 65%, var(--chart-tint-bg))` : s.color };
  });
}

/** The legend: the project colours that appear, in their fixed order. */
function legendOf(cols, colors) {
  const seen = new Set(cols.flatMap((c) => c.segs.map((s) => (s.project ? colors.keyOf(s.project.id) : NO_TASK.id))));
  return [...colors.named, OTHER, NO_TASK].filter((k) => seen.has(k.id));
}

function LiveAvatar({ member, live }) {
  return (
    <span className="relative inline-flex">
      <Avatar member={member} size="xs" className="size-6" />
      {live && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-accent ring-2 ring-[var(--chart-tint-bg)]" aria-hidden="true" />}
    </span>
  );
}

export default function MemberChart({ rows, by, colors, live, label, onPick }) {
  const box = useRef(null);
  const btns = useRef([]);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState(null); // { col, seg } — seg null = the whole column (keyboard focus)
  const [focusAt, setFocusAt] = useState(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const busy = rows.filter((r) => r.total > 0).sort((a, b) => b.total - a.total);
  const idle = rows.filter((r) => !r.total).sort((a, b) => a.m.name.localeCompare(b.m.name));
  const shownBusy = busy.slice(0, MAX_BUSY);
  const shown = [...shownBusy, ...idle.slice(0, Math.max(0, MAX_COLS - shownBusy.length))];
  const more = rows.length - shown.length;
  const cols = shown.map((r) => ({ ...r, segs: stackOf(r, by, colors) }));
  const legend = legendOf(cols, colors);
  const top = niceTop(Math.max(3600, ...cols.map((c) => c.total)));
  const narrow = width > 0 && width < NARROW;

  if (!busy.length)
    return (
      <div ref={box}>
        <Empty title="No time tracked in this period">{label}</Empty>
      </div>
    );

  const ariaOf = (c) => `${c.m.name}, ${spoken(c.total)}, ${c.tasks.length} ${c.tasks.length === 1 ? "task" : "tasks"}`;
  const onKey = (e, i) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step == null && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next = e.key === "Home" ? 0 : e.key === "End" ? cols.length - 1 : Math.min(cols.length - 1, Math.max(0, i + step));
    setFocusAt(next);
    btns.current[next]?.focus();
  };
  const tipFor = (c, ci, s) => {
    if (s) {
      const share = Math.round((s.seconds / c.total) * 100);
      return {
        title: s.label,
        rows: [...(s.sub ? [{ label: s.sub, value: "" }] : []), { label: "Time", value: formatHours(s.seconds) }, { label: `Share of ${c.m.name.split(" ")[0]}'s time`, value: `${share}%` }],
      };
    }
    return { title: c.m.name, rows: c.segs.map((x) => ({ key: x.key, color: x.fill, label: x.label, value: formatHours(x.seconds) })), total: formatHours(c.total) };
  };
  const btnProps = (c, i) => ({
    ref: (el) => (btns.current[i] = el),
    type: "button",
    tabIndex: i === focusAt ? 0 : -1,
    "aria-label": ariaOf(c),
    onClick: () => onPick(c.m.id),
    onKeyDown: (e) => onKey(e, i),
    onFocus: () => (setFocusAt(i), setHover({ col: i, seg: null })),
    onBlur: () => setHover(null),
  });

  return (
    <div ref={box} className="flex flex-1 flex-col">
      <ul className="-mt-2 mb-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500" aria-label="Projects">
        {legend.map((k) => (
          <li key={k.id} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: k.color }} />
            {k.name}
          </li>
        ))}
      </ul>

      {narrow ? (
        /* Narrow: one bar per person */
        <ul className="space-y-1" onMouseLeave={() => setHover(null)}>
          {cols.map((c, i) => {
            const tip = hover?.col === i && tipFor(c, i, hover.seg != null ? c.segs[hover.seg] : null);
            return (
              <li key={c.m.id} className="relative">
                <button {...btnProps(c, i)} className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2.5 rounded-xl px-2 text-left hover:bg-stone-500/5">
                  <LiveAvatar member={c.m} live={live.has(c.m.id)} />
                  <span className="w-16 shrink-0 truncate text-xs font-medium text-stone-700" title={c.m.name}>
                    {c.m.name.split(" ")[0]}
                  </span>
                  <span className="flex h-2.5 min-w-0 flex-1">
                    {c.total ? (
                      <span className="chart-grow-x flex h-full gap-[2px] overflow-hidden rounded-r" style={{ width: `${(c.total / top) * 100}%` }}>
                        {c.segs.map((s, si) => (
                          <span key={s.key} onMouseEnter={() => setHover({ col: i, seg: si })} className="h-full min-w-[2px]" style={{ flexGrow: s.seconds, flexBasis: 0, background: s.fill }} />
                        ))}
                      </span>
                    ) : (
                      <span className="h-full w-1 rounded-r bg-stone-300" />
                    )}
                  </span>
                  <span className="w-14 shrink-0 text-right text-xs font-semibold text-stone-900 tabular-nums">{c.total ? formatHours(c.total) : "0h"}</span>
                </button>
                {tip && <Tip className="bottom-full left-24 mb-1" {...tip} />}
              </li>
            );
          })}
        </ul>
      ) : (
        /* Wide: one column per person */
        <div>
          <div className="relative mt-5 h-52">
            {[1, 0.5, 0].map((f) => (
              <div key={f} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${f * 100}%` }}>
                <span className="w-8 translate-y-1/2 text-right text-xs text-stone-500 tabular-nums">{Math.round((top * f) / 3600)}h</span>
                <span className={cx("h-px flex-1 translate-y-1/2", f ? "bg-[var(--line)]" : "bg-stone-300")} />
              </div>
            ))}
            <div className="absolute inset-y-0 right-0 left-10 flex gap-2" onMouseLeave={() => setHover(null)}>
              {cols.map((c, i) => {
                const pct = `${(c.total / top) * 100}%`;
                const tip = hover?.col === i && tipFor(c, i, hover.seg != null ? c.segs[hover.seg] : null);
                const edge = i < 2 ? "left-0" : i > cols.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                return (
                  <div key={c.m.id} className="relative flex h-full min-w-0 flex-1 justify-center">
                    <span className="absolute text-xs font-semibold whitespace-nowrap text-stone-900 tabular-nums" style={{ bottom: `calc(${c.total ? pct : "4px"} + 4px)` }}>
                      {c.total ? formatHours(c.total) : "0h"}
                    </span>
                    <button
                      {...btnProps(c, i)}
                      className={cx("absolute bottom-0 flex w-full max-w-11 flex-col-reverse gap-[2px] overflow-hidden rounded-t outline-offset-2", c.total ? "chart-grow" : "h-1 bg-stone-300")}
                      style={c.total ? { height: pct } : undefined}
                    >
                      {c.segs.map((s, si) => (
                        <span key={s.key} onMouseEnter={() => setHover({ col: i, seg: si })} className="block w-full min-h-[2px]" style={{ flexGrow: s.seconds, flexBasis: 0, background: s.fill }} />
                      ))}
                    </button>
                    {tip && <Tip className={cx("mb-2", edge)} style={{ bottom: `calc(${c.total ? pct : "4px"} + 1.25rem)` }} {...tip} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* who each column is */}
          <div className="mt-2 ml-10 flex gap-2">
            {cols.map((c) => (
              <div key={c.m.id} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <LiveAvatar member={c.m} live={live.has(c.m.id)} />
                <span className="w-full truncate text-center text-xs text-stone-600" title={c.m.name}>
                  {c.m.name.split(" ")[0]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {more > 0 && (
        <button type="button" onClick={() => onPick(null)} className="mt-3 self-end rounded-lg px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-500/10 dark:text-indigo-300">
          +{more} more
        </button>
      )}
    </div>
  );
}
