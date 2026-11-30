import { formatTime } from "../../lib/time";
import { cx } from "../ui";

const LOOK = {
  active: { label: "Active", bar: "h-full bg-emerald-500" },
  still: { label: "Same screen", bar: "h-1/2 bg-amber-400" },
  none: { label: "No screenshot", bar: "h-1 bg-stone-300" },
};

/** A session at a glance: one bar per slot, tall when active, half when the screen didn't change. */
export default function ActivityStrip({ slots, className }) {
  const pct = Math.round((slots.filter((s) => s.state === "active").length / slots.length) * 100);
  return (
    <div role="img" aria-label={`${pct}% active`} className={cx("flex items-center gap-3", className)}>
      <div className="flex h-4 min-w-0 flex-1 items-end gap-px">
        {slots.map((s) => (
          <span key={s.from} title={`${formatTime(s.from)}–${formatTime(s.to)} · ${LOOK[s.state].label}`} className="flex h-full min-w-0 flex-1 items-end">
            <span className={cx("w-full rounded-[1px]", LOOK[s.state].bar)} />
          </span>
        ))}
      </div>
      <span className="w-20 shrink-0 text-right font-mono text-xs text-stone-500 tabular-nums">{pct}% active</span>
    </div>
  );
}

export function ActivityLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
      {Object.values(LOOK).map(({ label, bar }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span className="flex size-2.5 items-end">
            <span className={cx("w-full rounded-[1px]", bar)} />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
