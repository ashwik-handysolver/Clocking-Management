import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { useNow } from "../../../hooks/useNow";
import { navigate, openItem } from "../../../lib/router";
import { formatClock, formatTime, timeAgo } from "../../../lib/time";
import { entrySeconds } from "../../../store/model";
import { latestSnapshotsFor, snapshotUrls } from "../../../store/db";
import { useStore } from "../../../store/store";
import { Avatar, cx } from "../../ui";
import { CardHead, Empty, LiveDot, LoadError, Panel, ProjectChip, Skeleton } from "./parts";

/* Who's clocked in right now: their task, a ticking clock and their latest screenshot. */

const SHOWN = 5;

/** The newest screenshot of each running clocking: Map(entryId → { url, takenAt }). Reloads every 2 minutes. */
function useLatestShots(entryIds) {
  const key = entryIds.join(",");
  const [state, setState] = useState({ status: "loading", shots: new Map() });
  const [tries, setTries] = useState(0);
  const slot = useNow(!!key, 120_000);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const ids = key.split(",");
    latestSnapshotsFor(ids, ids.length * 4)
      .then(async (rows) => {
        const newest = new Map();
        for (const r of rows) if (!newest.has(r.entryId)) newest.set(r.entryId, r);
        const urls = await snapshotUrls([...newest.values()].map((r) => r.path));
        return new Map([...newest].map(([id, r]) => [id, { url: urls.get(r.path), takenAt: r.takenAt }]));
      })
      .then((shots) => alive && setState({ status: "ready", shots }))
      .catch(() => alive && setState((s) => ({ ...s, status: "error" })));
    return () => {
      alive = false;
    };
  }, [key, tries, Math.floor(slot / 120_000)]);
  return { ...state, retry: () => setTries((t) => t + 1) };
}

export default function LiveNow({ team, entries, colors }) {
  const { allIndex: index } = useStore();
  const [all, setAll] = useState(false);
  const running = entries.filter((e) => e.end == null).sort((a, b) => a.start - b.start);
  const tick = useNow(running.length > 0, 1000);
  const byId = new Map(team.map((m) => [m.id, m]));
  const live = running.filter((e) => byId.has(e.memberId));
  const shots = useLatestShots(live.map((e) => e.id));
  const shown = all ? live : live.slice(0, SHOWN);

  // Nobody on: who stopped last, and when.
  const last = !live.length && entries.filter((e) => e.end && byId.has(e.memberId)).reduce((a, e) => (!a || e.end > a.end ? e : a), null);

  return (
    <Panel hero>
      <CardHead title="Live now" sub={live.length ? `${live.length} tracking` : null}>
        {live.length > 0 && <LiveDot />}
      </CardHead>

      {!live.length ? (
        <Empty title="No one is tracking right now">{last && `${byId.get(last.memberId).name.split(" ")[0]} stopped ${timeAgo(last.end, tick)}`}</Empty>
      ) : (
        <>
          {shots.status === "error" && <LoadError onRetry={shots.retry} className="!flex-none !py-2" />}
          <ul className="-my-1 divide-y divide-[var(--line)]">
            {shown.map((e) => {
              const m = byId.get(e.memberId);
              const sub = index.get(e.subtaskId);
              const project = colors.projectOf(e.subtaskId);
              const shot = shots.shots.get(e.id);
              return (
                <li key={e.id} className="flex min-h-14 items-center gap-3 py-2">
                  <button type="button" onClick={() => navigate("team", m.id)} aria-label={`Open ${m.name}'s profile`} className="relative shrink-0 rounded-full">
                    <Avatar member={m} size="sm" />
                    <LiveDot className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface" />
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
                  <button
                    type="button"
                    onClick={() => navigate("screenshots", null, { member: m.id })}
                    aria-label={shot?.takenAt ? `${m.name}'s screenshot from ${formatTime(shot.takenAt)}` : `${m.name}'s screenshots`}
                    className="shrink-0 overflow-hidden rounded-md ring-1 ring-[var(--line)] transition-transform hover:scale-[1.03]"
                  >
                    {shots.status === "loading" ? (
                      <Skeleton className="h-9 w-16 rounded-none" />
                    ) : shot?.url ? (
                      <img src={shot.url} alt="" loading="lazy" className="h-9 w-16 object-cover" />
                    ) : (
                      <span className={cx("grid h-9 w-16 place-items-center bg-stone-100 text-stone-400")}>
                        <ImageOff className="size-4" />
                      </span>
                    )}
                  </button>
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
