import { formatHours } from "../../lib/time";
import { averagePace } from "../../store/averagePace";
import { TONES } from "../kit";
import { cx } from "../ui";

const perDay = (seconds) => `${seconds < 0 ? "−" : ""}${formatHours(Math.abs(seconds))}/day`;

// The required average is the mark to hit, so it has its own colour; the current average shows the status.
const REQUIRED = "bg-indigo-500/10 text-indigo-800 ring-indigo-600/20 dark:text-indigo-300 dark:ring-indigo-400/25";

/** One average: a small tinted tile. */
function Tile({ label, value, colors }) {
  return (
    <span className={cx("flex min-w-0 flex-col justify-between rounded-lg px-2 py-1 ring-1 ring-inset", colors)}>
      <span className="block text-[10px] leading-tight font-medium opacity-80">{label}</span>
      <span className="block truncate text-xs font-bold tabular-nums">{value}</span>
    </span>
  );
}

/**
 * Current Average and Required Average as two small tiles. The current one is coloured by the status (green
 * ahead, red behind, neutral when equal), with the working days left under them.
 * `projectAverage` (seconds a day, or null): one project inside the client. The first tile is then the
 * project's own average; the required average and the status colour stay the client's, since only the client has hours.
 * Built from spans so it can sit inside a clickable row.
 */
export default function PaceAverages({ stats, projectAverage, className }) {
  const p = averagePace(stats);
  const project = projectAverage !== undefined;
  const current = project ? projectAverage : p.current;
  return (
    <span className={cx("block", className)}>
      <span className="grid grid-cols-2 gap-1.5">
        <Tile label="Current Average" value={current == null ? "—" : perDay(current)} colors={TONES[p.tone].pill} />
        <Tile label={project ? "Required Average (client)" : "Required Average"} value={p.required == null ? "—" : perDay(p.required)} colors={REQUIRED} />
      </span>
      {stats.status !== "upcoming" && (
        <span className="mt-1 block text-right text-[11px] text-stone-500 tabular-nums">
          {stats.daysLeft === 1 ? "1 working day" : `${stats.daysLeft} working days`} left
        </span>
      )}
    </span>
  );
}
