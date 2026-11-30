import { Target } from "lucide-react";
import { formatDate, formatHours } from "../../../lib/time";
import { cx } from "../../ui";
import { monthProgress } from "./metrics";
import Section from "./Section";

const R = 42;
const ROUND = 2 * Math.PI * R;
const PACE = {
  on: { label: () => "On pace", pill: "border-emerald-400/20 bg-emerald-400/10 text-emerald-700", dot: "bg-emerald-500" },
  ahead: { label: (s) => `${formatHours(s)} ahead`, pill: "border-emerald-400/20 bg-emerald-400/10 text-emerald-700", dot: "bg-emerald-500" },
  behind: { label: (s) => `${formatHours(s)} behind`, pill: "border-amber-400/20 bg-amber-400/10 text-amber-700", dot: "bg-amber-500" },
};

/** This month's hours against 8h for each workday. */
export default function MonthTarget({ entries, holidays, joinedAt, now }) {
  const { logged, goal, pct, diff, pace } = monthProgress(entries, holidays, joinedAt, now);
  const { label, pill, dot } = PACE[pace];
  return (
    <Section icon={Target} title="Monthly target" action={<span className="font-mono text-xs text-stone-500">{formatDate(now, { month: "long" })}</span>}>
      <div className="flex items-center gap-5">
        <div className="relative size-24 shrink-0" role="img" aria-label={`${Math.round(pct)}% of this month's hours`}>
          <svg viewBox="0 0 100 100" className="size-full -rotate-90">
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="8" className="stroke-track" />
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * ROUND} ${ROUND}`}
              className={cx("transition-[stroke-dasharray] duration-700 ease-smooth", pct > 0 ? "stroke-stone-700" : "stroke-transparent")}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-mono text-sm font-bold text-stone-900 tabular-nums">{Math.round(pct)}%</span>
        </div>
        <div className="min-w-0 space-y-2">
          <p className="font-mono whitespace-nowrap tabular-nums">
            <span className="text-xl font-bold tracking-tight text-stone-900">{formatHours(logged)}</span>
            <span className="text-sm text-stone-500"> / {Math.round(goal / 3600)}h</span>
          </p>
          <span className={cx("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-medium tabular-nums", pill)}>
            <span className={cx("size-1.5 rounded-full", dot)} />
            {label(Math.abs(diff))}
          </span>
        </div>
      </div>
    </Section>
  );
}
