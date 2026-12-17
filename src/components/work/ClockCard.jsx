import { Play, Square } from "lucide-react";
import { useNow } from "../../hooks/useNow";
import { formatClock } from "../../lib/time";
import { entrySeconds, isDone, runningEntryOf } from "../../store/model";
import { canClockOn } from "../../store/permissions";
import { useStore } from "../../store/store";
import { useClock } from "../clock";
import { useDialogs } from "../dialogs";
import { cx } from "../ui";

/**
 * Play/stop toggle for the current user on one subtask. `labelled` spells it out: "Clock in" / "Stop".
 * Someone else's subtask gets no button (the round one leaves an empty slot, so rows still line up).
 */
export function ClockButton({ subtask, labelled = false }) {
  const { entries, me } = useStore();
  const { toast } = useDialogs();
  const { clockIn, clockOut, busyElsewhere } = useClock();
  const running = runningEntryOf(entries, me.id);
  const onThis = running?.subtaskId === subtask.id;
  const done = isDone(subtask);
  const allowed = canClockOn(me, subtask); // only assignees can start a timer

  if (!onThis && !allowed) return labelled ? null : <span aria-hidden="true" title="Assigned to someone else" className="size-8 shrink-0" />;

  return (
    <button
      type="button"
      data-clock
      disabled={!onThis && (busyElsewhere || done || !allowed)}
      title={onThis ? "Stop timer" : busyElsewhere ? "You're clocked in from another tab or device" : done ? "Subtask is completed" : "Start timer"}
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
        // Solid orange only while it's running. The spelled-out one is the primary action (indigo); the round one stays quiet until hovered.
        onThis
          ? "bg-accent text-white hover:scale-105 hover:bg-accent-strong"
          : labelled
            ? "bg-indigo-600 text-white shadow-sm enabled:hover:bg-indigo-700 dark:bg-indigo-500 dark:enabled:hover:bg-indigo-400"
            : "text-stone-500 ring-1 ring-stone-900/10 ring-inset enabled:hover:bg-indigo-500/10 enabled:hover:text-indigo-600 enabled:hover:ring-indigo-500/30 dark:ring-white/10 dark:enabled:hover:bg-indigo-400/15 dark:enabled:hover:text-indigo-300",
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
  return <span className={cx("tabular-nums", className)}>{formatClock(entrySeconds(entry, now))}</span>;
}
