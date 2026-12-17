import { formatTime } from "../../lib/time";
import { cx } from "../ui";

// Teal active, amber (the status amber, not the live orange) for an unchanged screen, grey for no screenshot.
const LOOK = {
  active: { label: "Active", fill: "bg-teal-500/80" },
  still: { label: "Same screen", fill: "bg-amber-500/80" },
  none: { label: "No screenshot", fill: "bg-stone-900/10 dark:bg-white/10" },
};

/** Share of a session's slots that were active, 0–100. */
export const activePct = (slots) => (slots.length ? Math.round((slots.filter((s) => s.state === "active").length / slots.length) * 100) : 0);

/** A session at a glance: a thin bar, one segment per slot. */
export default function ActivityStrip({ slots, className }) {
  const pct = activePct(slots);
  return (
    <div role="img" aria-label={`${pct}% active`} className={cx("flex h-1.5 min-w-0 gap-px overflow-hidden rounded-full", className)}>
      {slots.map((s) => (
        <span key={s.from} title={`${formatTime(s.from)}–${formatTime(s.to)} · ${LOOK[s.state].label}`} className={cx("h-full min-w-0 flex-1 first:rounded-l-full last:rounded-r-full", LOOK[s.state].fill)} />
      ))}
    </div>
  );
}

export function ActivityLegend({ className }) {
  return (
    <ul className={cx("flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500", className)}>
      {Object.values(LOOK).map(({ label, fill }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span className={cx("size-2 rounded-full", fill)} />
          {label}
        </li>
      ))}
    </ul>
  );
}
