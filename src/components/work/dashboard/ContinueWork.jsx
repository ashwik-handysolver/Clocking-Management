import { ArrowRight } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { formatHours, timeAgo } from "../../../lib/time";
import { entrySeconds, isDone, runningEntryOf } from "../../../store/model";
import { useStore } from "../../../store/store";
import { CardHead, Empty, LiveDot, Panel } from "../../kit";
import { Button, StatusIcon } from "../../ui";
import { ClockButton } from "../ClockCard";
import { ItemContext } from "../ContextBadges";

const ROWS = 5;

/** The open subtasks you clocked on most recently, newest first, ready to pick back up. */
export default function ContinueWork({ entries, now }) {
  const { index, me } = useStore();
  const runningId = runningEntryOf(entries, me.id)?.subtaskId;
  const bySub = new Map();
  for (const e of entries) {
    const r = bySub.get(e.subtaskId) ?? { last: 0, secs: 0 };
    r.last = Math.max(r.last, e.end ?? now);
    r.secs += entrySeconds(e, now);
    bySub.set(e.subtaskId, r);
  }
  const rows = [...bySub]
    .map(([id, r]) => ({ sub: index.get(id), ...r }))
    .filter((r) => r.sub && !isDone(r.sub))
    .sort((a, b) => b.last - a.last)
    .slice(0, ROWS);

  return (
    <Panel>
      <CardHead title="Continue where you left off">
        <Button variant="ghost" size="sm" onClick={() => navigate("my")}>
          My work <ArrowRight className="size-3.5" />
        </Button>
      </CardHead>
      {!rows.length ? (
        <Empty title="Nothing to continue yet" />
      ) : (
        <ul className="-mx-2 -my-1">
          {rows.map(({ sub, last, secs }) => (
            <li key={sub.id} className="flex min-h-14 items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-stone-900/[0.03] dark:hover:bg-white/5">
              <button type="button" onClick={() => openItem(sub.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <StatusIcon status={sub.status} className="size-4" />
                <span className="min-w-0 flex-1">
                  <span title={sub.name} className="block truncate text-sm font-medium text-stone-900">
                    {sub.name}
                  </span>
                  <ItemContext id={sub.id} className="mt-1" />
                </span>
                <span className="shrink-0 text-right text-xs leading-tight text-stone-500 tabular-nums">
                  <span className="block font-semibold text-stone-900">{formatHours(secs)}</span>
                  {timeAgo(last, now)}
                </span>
              </button>
              {/* Stop lives in the header; here the running one is only marked. */}
              {sub.id === runningId ? <ClockedIn /> : <ClockButton subtask={sub} />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ClockedIn() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-500/25 bg-orange-500/10 px-2 py-1 text-xs font-medium whitespace-nowrap text-orange-700 dark:text-orange-300">
      <LiveDot className="scale-75" />
      Clocked in
    </span>
  );
}
