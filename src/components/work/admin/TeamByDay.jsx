import { useState } from "react";
import { formatHours } from "../../../lib/time";
import { cx } from "../../ui";
import { OTHER, bucketsOf, byProject, clip, touching } from "./data";
import { CardHead, Empty, Panel, Tip } from "./parts";

/*
 * Team hours per day (or per hour on Today), stacked by project in the project colours,
 * with a dashed target: 8h a workday for everyone who tracked time in the period.
 */

const DAY_TARGET = 8 * 3600;

/** A round top for the scale, in seconds. */
export function niceTop(seconds) {
  const h = seconds / 3600;
  const step = h <= 4 ? 2 : h <= 12 ? 4 : h <= 40 ? 10 : h <= 100 ? 20 : 50;
  return Math.max(step, Math.ceil(h / step) * step) * 3600;
}

export default function TeamByDay({ p, entries, now, colors }) {
  const [hover, setHover] = useState(null);
  const inPeriod = touching(entries, p.from, p.to, now);
  const buckets = bucketsOf(p, inPeriod, now).map((b) => {
    const parts = byProject(inPeriod, b.from, Math.min(b.to, p.end), now, colors);
    return { ...b, parts, total: Object.values(parts).reduce((a, s) => a + s, 0) };
  });
  const keys = [...colors.named, OTHER].filter((k) => buckets.some((b) => b.parts[k.id]));
  const active = new Set(inPeriod.filter((e) => clip(e, p.from, p.end, now) > 0).map((e) => e.memberId)).size;
  const target = p.unit === "day" ? active * DAY_TARGET : 0;
  const top = niceTop(Math.max(target, ...buckets.map((b) => b.total), 3600));
  const total = buckets.reduce((a, b) => a + b.total, 0);
  const pct = (s) => `${(s / top) * 100}%`;
  const dense = buckets.length > 16;

  return (
    <Panel>
      <CardHead title={p.unit === "hour" ? "Team hours by hour" : "Team hours by day"} sub={`${formatHours(total)} · ${p.label}`}>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500" aria-label="Projects">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: k.color }} />
              {k.name}
            </li>
          ))}
        </ul>
      </CardHead>

      {!total ? (
        <Empty title="No time yet">{p.label}</Empty>
      ) : (
        <div className="flex flex-1 flex-col">
          <div className="relative min-h-52 flex-1">
            {/* scale */}
            {[1, 0.5, 0].map((f) => (
              <div key={f} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${f * 100}%` }}>
                <span className="w-8 translate-y-1/2 text-right text-xs text-stone-500 tabular-nums">{Math.round((top * f) / 3600)}h</span>
                <span className={cx("h-px flex-1 translate-y-1/2", f ? "bg-[var(--line)]" : "bg-stone-300")} />
              </div>
            ))}

            {/* target */}
            {target > 0 && (
              <div className="pointer-events-none absolute right-0 left-10 z-10 border-t-2 border-dashed border-stone-400" style={{ bottom: pct(target) }}>
                <span className="absolute right-0 bottom-1 rounded bg-surface/90 px-1 text-xs font-medium text-stone-600">Target {formatHours(target)}</span>
              </div>
            )}

            {/* bars */}
            <div className={cx("absolute inset-y-0 right-0 left-10 flex items-end", dense ? "gap-1" : "gap-2 sm:gap-3")} onMouseLeave={() => setHover(null)}>
              {buckets.map((b, i) => {
                const shown = keys.filter((k) => b.parts[k.id]);
                const label = `${b.long}: ${formatHours(b.total)}${shown.length ? ` (${shown.map((k) => `${k.name} ${formatHours(b.parts[k.id])}`).join(", ")})` : ""}`;
                const edge = i < 2 ? "left-0" : i > buckets.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                return (
                  <button
                    key={b.from}
                    type="button"
                    aria-label={label}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-md outline-offset-2"
                  >
                    {hover === i && b.total > 0 && (
                      <Tip
                        className={edge}
                        style={{ bottom: `calc(${pct(b.total)} + 8px)` }}
                        title={b.long}
                        rows={shown.map((k) => ({ key: k.id, label: k.name, color: k.color, value: formatHours(b.parts[k.id]) }))}
                        total={formatHours(b.total)}
                      />
                    )}
                    <span
                      className="flex w-full max-w-12 origin-bottom animate-grow-y flex-col-reverse gap-[2px] transition-[filter] group-hover:brightness-95 motion-reduce:animate-none"
                      style={{ height: pct(b.total), animationDelay: `${i * 25}ms` }}
                    >
                      {shown.map((k, j) => (
                        <span key={k.id} className={cx("block min-h-px", j === shown.length - 1 && "rounded-t-[4px]")} style={{ height: `${(b.parts[k.id] / b.total) * 100}%`, background: k.color }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* labels */}
          <div className={cx("mt-2 flex pl-10", dense ? "gap-1" : "gap-2 sm:gap-3")} aria-hidden="true">
            {buckets.map((b, i) => (
              <span key={b.from} className={cx("min-w-0 flex-1 truncate text-center text-xs tabular-nums", b.current ? "font-semibold text-stone-900" : "text-stone-500", dense && i % 2 && "max-sm:invisible")}>
                {b.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}
