import { Clock, Flame } from "lucide-react";
import { openItem } from "../../../lib/router";
import { formatHours } from "../../../lib/time";
import { runningEntryOf } from "../../../store/model";
import { useStore } from "../../../store/store";
import { cx } from "../../ui";
import { RunningClock } from "../ClockCard";

const greeting = (h) => (h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
const CHIP = "card-edge inline-flex h-8 min-w-0 items-center gap-2 rounded-lg bg-surface px-3 text-xs font-medium text-stone-600";

/** Greeting, then the live session (while clocked in), today's hours and the streak. */
export default function GreetingHeader({ today, streak }) {
  const { entries, allIndex, me } = useStore();
  const running = runningEntryOf(entries, me.id);
  const sub = running && allIndex.get(running.subtaskId);

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1">
      <h1 className="text-xl font-semibold tracking-tight text-stone-900">
        {greeting(new Date().getHours())}, {me.name.split(" ")[0]}
      </h1>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {running && (
          <button type="button" onClick={() => sub && openItem(sub.id)} title={sub?.name} className={cx(CHIP, "max-w-full transition-colors hover:bg-stone-50")}>
            <span className="relative flex size-2 shrink-0">
              <span className="absolute inset-0 animate-ping-soft rounded-full bg-accent motion-reduce:animate-none" />
              <span className="relative size-2 rounded-full bg-accent" />
            </span>
            <span className="max-w-52 min-w-0 truncate text-stone-900">{sub?.name ?? "Subtask"}</span>
            <RunningClock entry={running} className="font-bold text-accent" />
          </button>
        )}
        <span className={CHIP}>
          <Clock className="size-3.5 text-stone-400" />
          Today
          <span className="font-mono font-bold text-stone-900 tabular-nums">{formatHours(today)}</span>
        </span>
        <span className={CHIP}>
          <Flame className="size-3.5 text-stone-400" />
          Streak
          <span className="font-mono font-bold text-stone-900 tabular-nums">{streak}d</span>
        </span>
      </div>
    </header>
  );
}
