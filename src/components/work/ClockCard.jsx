import { Play, Square } from "lucide-react";
import { useNow } from "../../hooks/useNow";
import { formatClock } from "../../lib/time";
import { entrySeconds, isDone, runningEntryOf } from "../../store/model";
import { canClockOn } from "../../store/permissions";
import { useStore } from "../../store/store";
import { useClock } from "../clock";
import { useDialogs } from "../dialogs";
import { cx } from "../ui";

/** Play/stop toggle for the current user on one subtask. `labelled` spells it out: "Clock in" / "Stop". */
export function ClockButton({ subtask, labelled = false }) {
  const { entries, me } = useStore();
  const { toast } = useDialogs();
  const { clockIn, clockOut, busyElsewhere } = useClock();
  const running = runningEntryOf(entries, me.id);
  const onThis = running?.subtaskId === subtask.id;
  const done = isDone(subtask);
  const allowed = canClockOn(me, subtask); // only assignees can start a timer

  return (
    <button
      type="button"
      disabled={!onThis && (busyElsewhere || done || !allowed)}
      title={onThis ? "Stop timer" : busyElsewhere ? "You're clocked in from another tab or device" : !allowed ? "Only people assigned to this subtask can clock in" : done ? "Subtask is completed" : "Start timer"}
      aria-label={onThis ? `Stop timer on ${subtask.name}` : `Start timer on ${subtask.name}`}
      onClick={async (e) => {
        e.stopPropagation();
        if (onThis) {
          if (clockOut()) toast("Timer stopped and time logged");
        } else if (await clockIn(subtask.id)) {
          toast(running ? `Switched timer to “${subtask.name}”` : "Timer started · screenshots on");
        }
      }}
      className={cx(
        labelled ? "inline-flex h-8 w-24 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap" : "grid size-8 place-items-center rounded-full",
        "shrink-0 transition duration-200 ease-out active:scale-95 disabled:cursor-not-allowed disabled:opacity-50",
        // Solid orange while it's running; otherwise a raised grey button that warms up on hover (when it can be used).
        onThis
          ? "bg-accent text-white hover:scale-105 hover:bg-accent-strong"
          : "border border-stone-200 bg-stone-100 text-stone-600 enabled:hover:border-orange-500/40 enabled:hover:bg-orange-500/15 enabled:hover:text-orange-700 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-300 dark:enabled:hover:border-orange-500/40 dark:enabled:hover:bg-orange-500/15 dark:enabled:hover:text-orange-400",
      )}
    >
      {/* Keyed so the icon spins in whenever it switches between play and stop */}
      {onThis ? (
        <Square key="stop" className="size-3 animate-icon-swap" fill="currentColor" />
      ) : (
        <Play key="play" className={cx("animate-icon-swap", labelled ? "size-3" : "ml-0.5 size-3.5")} fill="currentColor" />
      )}
      {labelled && (onThis ? "Stop" : "Clock in")}
    </button>
  );
}

/** The running time of one clocking. Its own component, so only it redraws every second. */
export function RunningClock({ entry, className }) {
  const now = useNow();
  return <span className={cx("font-mono tabular-nums", className)}>{formatClock(entrySeconds(entry, now))}</span>;
}
