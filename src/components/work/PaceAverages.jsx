import { CheckCircle2, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatHours } from "../../lib/time";
import { averagePace } from "../../store/averagePace";
import { TONES } from "../kit";
import { cx } from "../ui";

const perDay = (seconds) => `${seconds < 0 ? "−" : ""}${formatHours(Math.abs(seconds))}/day`;
const ICON = { good: TrendingUp, bad: TrendingDown, none: Minus };

/** The working days behind the averages, in words. */
export const daysText = (s) => `${s.daysLeft === 1 ? "1 working day" : `${s.daysLeft} working days`} left`;

/** What separates the two averages, or how far past the client's hours. */
function gapText(p) {
  if (p.done) return p.over >= 30 ? `${formatHours(p.over)} over the hours` : "All hours used";
  if (p.required == null) return "Hours still remaining";
  if (!p.diff) return null;
  return `${perDay(Math.abs(p.diff))} ${p.diff > 0 ? "above" : "short"}`;
}

/** One average: a tile tinted with the status colour. */
function Tile({ label, value, tone, big }) {
  return (
    <span className={cx("min-w-0 flex flex-col justify-between rounded-xl px-2.5 py-1.5 ring-1 ring-inset", TONES[tone].pill)}>
      <span className="block text-[11px] leading-tight font-medium opacity-80">{label}</span>
      <span className={cx("block truncate font-bold tabular-nums", big ? "text-lg" : "text-sm")}>{value}</span>
    </span>
  );
}

/**
 * Current Average and Required Average as two highlighted tiles, with the status under them.
 * `projectAverage` (seconds a day, or null): one project inside the client. The first tile is then the
 * project's own average; the required average and the status stay the client's, since only the client has hours.
 * Built from spans so it can sit inside a clickable row.
 */
export default function PaceAverages({ stats, projectAverage, big, className }) {
  const p = averagePace(stats);
  const project = projectAverage !== undefined;
  const current = project ? projectAverage : p.current;
  const Icon = p.done ? CheckCircle2 : ICON[p.tone];
  const gap = gapText(p);
  return (
    <span className={cx("block", className)}>
      <span className="grid grid-cols-2 gap-2">
        <Tile label="Current Average" value={current == null ? "—" : perDay(current)} tone={p.tone} big={big} />
        <Tile label={project ? "Required Average (client)" : "Required Average"} value={p.required == null ? "—" : perDay(p.required)} tone={p.tone} big={big} />
      </span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
        <span className={cx("inline-flex items-center gap-1 font-semibold", TONES[p.tone].text)}>
          <Icon className="size-3.5 shrink-0" />
          {project && "Client: "}
          {p.label}
        </span>
        {gap && <span className="text-stone-500 tabular-nums">{gap}</span>}
        {stats.status !== "upcoming" && <span className="ml-auto text-stone-500 tabular-nums">{daysText(stats)}</span>}
      </span>
    </span>
  );
}
