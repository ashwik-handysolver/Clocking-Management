import { ArrowRight } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { formatTime, timeAgo } from "../../../lib/time";
import { isDone, runningEntryOf } from "../../../store/model";
import { useStore } from "../../../store/store";
import { CardHead, Empty, LiveDot, Panel, ProjectChip } from "../../kit";
import { Button } from "../../ui";
import { ClockButton, RunningClock } from "../ClockCard";

/** The timer you have running, or the last open subtask to pick back up. */
export default function NowCard({ entries, now, colors }) {
  const { index, me } = useStore();
  const running = runningEntryOf(entries, me.id);
  const last = running
    ? null
    : entries
        .filter((e) => e.end)
        .sort((a, b) => b.end - a.end)
        .map((e) => ({ e, sub: index.get(e.subtaskId) }))
        .find((r) => r.sub && !isDone(r.sub));
  const entry = running ?? last?.e;
  const sub = running ? index.get(running.subtaskId) : last?.sub;
  const project = entry && colors.projectOf(entry.subtaskId);

  return (
    <Panel hero>
      <CardHead title={running ? "Clocked in" : "Pick up"} sub={running ? `Since ${formatTime(running.start)}` : last ? `Last worked ${timeAgo(last.e.end, now)}` : null}>
        {running && <LiveDot />}
      </CardHead>

      {!sub ? (
        <Empty
          title="Nothing to pick up"
          action={
            <Button size="sm" onClick={() => navigate("my")}>
              My work <ArrowRight className="size-3.5" />
            </Button>
          }
        />
      ) : (
        <div className="flex flex-1 flex-col">
          <button type="button" onClick={() => openItem(sub.id)} title={sub.name} className="block max-w-full truncate text-left text-base font-semibold text-stone-900 hover:text-indigo-700 dark:hover:text-indigo-300">
            {sub.name}
          </button>
          {project && <ProjectChip name={project.name} color={colors.colorOf(project.id)} className="mt-1 max-w-full" />}
          <div className="mt-auto flex items-end justify-between gap-3 pt-6">
            {running ? <RunningClock entry={running} className="text-3xl font-semibold tracking-tight text-stone-900" /> : <span />}
            <ClockButton subtask={sub} labelled />
          </div>
        </div>
      )}
    </Panel>
  );
}
