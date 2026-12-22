import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { navigate } from "../../../lib/router";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { usePeriod } from "../../kit";
import { clip, touching } from "./data";
import MemberChart, { NO_TASK } from "./MemberChart";
import { CardHead, Panel } from "./parts";

/*
 * Team hours, per person, split by the tasks they worked on (or by project), as columns.
 * It has its own Week / Month period with arrows, apart from the page's period.
 * Picking a person's column opens them on the Team page.
 */

const PERIODS = [
  ["week", "Week"],
  ["month", "Month"],
];

const ARROW = "grid size-8 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-30";

export default function TeamTasks({ team, entries, now, colors }) {
  const { allIndex: index } = useStore();
  const [by, setBy] = useState("task");
  const period = usePeriod(now, "week");
  const { p, mode, offset, pick, step } = period;

  const live = new Set(entries.filter((e) => e.end == null).map((e) => e.memberId));
  const inPeriod = touching(entries, p.from, p.end, now);
  const rows = team.map((m) => {
    const seconds = new Map();
    for (const e of inPeriod) {
      if (e.memberId !== m.id) continue;
      const s = clip(e, p.from, p.end, now);
      if (s) seconds.set(e.subtaskId, (seconds.get(e.subtaskId) ?? 0) + s);
    }
    const tasks = [...seconds].map(([id, s]) => {
      if (!id) return { id: null, sub: null, project: null, color: NO_TASK.color, seconds: s };
      const project = colors.projectOf(id);
      return { id, sub: index.get(id), project, color: colors.colorOf(project?.id), seconds: s };
    });
    tasks.sort((a, b) => b.seconds - a.seconds);
    return { m, tasks, total: tasks.reduce((a, t) => a + t.seconds, 0) };
  });

  return (
    <Panel>
      <CardHead title="Team hours" sub="Tasks worked on">
        <span className="flex items-center gap-0.5">
          <button type="button" aria-label={`Previous ${mode}`} onClick={() => step(-1)} className={ARROW}>
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-20 text-center text-xs font-medium text-stone-900" aria-live="polite">
            {p.label}
          </span>
          <button type="button" aria-label={`Next ${mode}`} disabled={offset >= 0} onClick={() => step(1)} className={ARROW}>
            <ChevronRight className="size-4" />
          </button>
        </span>
        <Segmented size="sm" label="Period" value={mode} onChange={pick} options={PERIODS} />
        <Segmented
          size="sm"
          label="Split by"
          value={by}
          onChange={setBy}
          options={[
            ["task", "By task"],
            ["project", "By project"],
          ]}
        />
      </CardHead>

      <div key={`${mode}:${offset}`} className="chart-fade flex flex-1 flex-col">
        <MemberChart rows={rows} by={by} colors={colors} live={live} label={p.label} onPick={(id) => navigate("team", id)} />
      </div>
    </Panel>
  );
}
