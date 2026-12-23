import { useState } from "react";
import { useNow } from "../../../hooks/useNow";
import { navigate, openItem } from "../../../lib/router";
import { formatClock, formatTime, timeAgo } from "../../../lib/time";
import { entrySeconds } from "../../../store/model";
import { useStore } from "../../../store/store";
import { Avatar } from "../../ui";
import { CardHead, Empty, LiveDot, Panel, ProjectChip } from "./parts";

/* Who's clocked in right now: their task and a ticking clock. */

const SHOWN = 5;

export default function LiveNow({ team, entries, colors }) {
  const { allIndex: index } = useStore();
  const [all, setAll] = useState(false);
  const running = entries.filter((e) => e.end == null).sort((a, b) => a.start - b.start);
  const tick = useNow(running.length > 0, 1000);
  const byId = new Map(team.map((m) => [m.id, m]));
  const live = running.filter((e) => byId.has(e.memberId));
  const shown = all ? live : live.slice(0, SHOWN);

  // Nobody on: who stopped last, and when.
  const last = !live.length && entries.filter((e) => e.end && byId.has(e.memberId)).reduce((a, e) => (!a || e.end > a.end ? e : a), null);

  return (
    <Panel hero>
      <CardHead title="Live now" sub={live.length ? `${live.length} tracking` : null}>
        {live.length > 0 && <LiveDot color="bg-emerald-500" />}
      </CardHead>

      {!live.length ? (
        <Empty title="No one is tracking right now">{last && `${byId.get(last.memberId).name.split(" ")[0]} stopped ${timeAgo(last.end, tick)}`}</Empty>
      ) : (
        <>
          <ul className="-my-1 divide-y divide-[var(--line)]">
            {shown.map((e) => {
              const m = byId.get(e.memberId);
              const sub = index.get(e.subtaskId);
              const project = colors.projectOf(e.subtaskId);
              return (
                <li key={e.id} className="flex min-h-14 items-center gap-3 py-2">
                  <button type="button" onClick={() => navigate("team", m.id)} aria-label={`Open ${m.name}'s profile`} className="relative shrink-0 rounded-full">
                    <Avatar member={m} size="sm" />
                    <span aria-hidden="true" className="absolute -inset-[3px] animate-blink rounded-full border-2 border-emerald-500 motion-reduce:animate-none" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-stone-900">{m.name}</span>
                      <span className="shrink-0 text-sm font-semibold text-stone-900 tabular-nums" title={`Since ${formatTime(e.start)}`}>
                        {formatClock(entrySeconds(e, tick))}
                      </span>
                    </p>
                    <button type="button" onClick={() => sub && openItem(sub.id)} className="block max-w-full truncate text-left text-xs text-stone-600 hover:text-indigo-700 dark:hover:text-indigo-300">
                      {sub?.name ?? "Subtask"}
                    </button>
                    {project && <ProjectChip name={project.name} color={colors.colorOf(project.id)} className="mt-0.5 max-w-full" />}
                  </div>
                </li>
              );
            })}
          </ul>
          {live.length > SHOWN && (
            <button type="button" onClick={() => setAll((v) => !v)} className="mt-auto pt-3 text-left text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300">
              {all ? "Show fewer" : `+${live.length - SHOWN} more`}
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
