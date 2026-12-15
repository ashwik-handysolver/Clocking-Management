import { useEffect, useState } from "react";
import { navigate } from "../../../lib/router";
import { formatTime } from "../../../lib/time";
import { listSnapshots, snapshotUrls } from "../../../store/db";
import { useStore } from "../../../store/store";
import { Avatar } from "../../ui";
import { CardHead, Empty, LoadError, Panel, Skeleton } from "./parts";

/* The newest screenshots in the period. Reloads every 2 minutes while the period is running. */

const COUNT = 6;

export default function LatestShots({ p, now }) {
  const { memberById } = useStore();
  const [state, setState] = useState({ status: "loading", shots: [] });
  const [tries, setTries] = useState(0);
  const slot = p.live ? Math.floor(now / 120_000) : 0;

  useEffect(() => {
    let alive = true;
    listSnapshots({ from: p.from, to: p.to, limit: COUNT })
      .then(async (rows) => {
        const urls = await snapshotUrls(rows.map((r) => r.path));
        return rows.map((r) => ({ ...r, url: urls.get(r.path) }));
      })
      .then((shots) => alive && setState({ status: "ready", shots }))
      .catch(() => alive && setState({ status: "error", shots: [] }));
    return () => {
      alive = false;
    };
  }, [p.from, p.to, tries, slot]);

  return (
    <Panel>
      <CardHead title="Latest screenshots" sub={p.label}>
        <button type="button" onClick={() => navigate("screenshots")} className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-400/10">
          All
        </button>
      </CardHead>

      {state.status === "error" ? (
        <LoadError onRetry={() => (setState({ status: "loading", shots: [] }), setTries((t) => t + 1))} />
      ) : state.status === "loading" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
          {Array.from({ length: COUNT }, (_, i) => (
            <div key={i}>
              <Skeleton className="aspect-video w-full rounded-lg" />
              <Skeleton className="mt-1.5 h-3 w-2/3" />
            </div>
          ))}
        </div>
      ) : !state.shots.length ? (
        <Empty title="No screenshots">{p.label}</Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2">
          {state.shots.map((s) => {
            const m = memberById.get(s.memberId);
            return (
              <li key={s.id}>
                <button type="button" onClick={() => navigate("screenshots", null, m ? { member: m.id } : null)} className="group block w-full text-left">
                  <span className="block overflow-hidden rounded-lg bg-stone-100 ring-1 ring-[var(--line)]">
                    {s.url ? <img src={s.url} alt={`${m?.name ?? "Screenshot"}, ${formatTime(s.takenAt)}`} loading="lazy" className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" /> : <span className="block aspect-video" />}
                  </span>
                  <span className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-500">
                    <Avatar member={m} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-stone-700">{m?.name.split(" ")[0] ?? "—"}</span>
                    <span className="tabular-nums">{formatTime(s.takenAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
