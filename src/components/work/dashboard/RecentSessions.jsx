import { useState } from "react";
import { Camera, Clock, History, PencilLine } from "lucide-react";
import { openItem } from "../../../lib/router";
import { formatDate, formatHours, formatTime } from "../../../lib/time";
import { entrySeconds } from "../../../store/model";
import { useStore } from "../../../store/store";
import { Button, EmptyState } from "../../ui";
import { ItemContext } from "../ContextBadges";
import Section from "./Section";
import SessionShots from "./SessionShots";
import { useShotCounts } from "./useShotCounts";

const PAGE = 5; // sessions shown at first, and added per "Load more"

/** Your latest clockings, each with its screenshots a click away. */
export default function RecentSessions({ entries, now }) {
  const { allIndex } = useStore();
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState(null);
  const sorted = [...entries].sort((a, b) => b.start - a.start);
  const recent = sorted.slice(0, shown);
  const left = sorted.length - recent.length;
  const counts = useShotCounts(recent);
  const opened = openId ? entries.find((e) => e.id === openId) : null;

  return (
    <Section icon={History} title="Recent sessions">
      {opened && <SessionShots entry={opened} onClose={() => setOpenId(null)} />}
      {!recent.length ? (
        <EmptyState icon={Clock} title="No sessions yet" />
      ) : (
        <ul className="-mx-2 divide-y divide-stone-200/60">
          {recent.map((e) => {
            const sub = allIndex.get(e.subtaskId);
            const live = e.end == null;
            const shots = counts.get(e.id) ?? 0;
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 px-2 py-2.5 transition-colors hover:bg-stone-50 @2xl/sessions:grid @2xl/sessions:grid-cols-[minmax(0,30rem)_11rem_4.5rem_6rem] @2xl/sessions:gap-x-5">
                <button type="button" disabled={!sub} onClick={() => openItem(sub.id)} className="min-w-0 basis-full text-left">
                  <span title={sub?.name} className="block truncate text-sm font-semibold text-stone-900">{sub?.name ?? "Deleted subtask"}</span>
                  {sub && <ItemContext id={sub.id} className="mt-1" />}
                </button>
                <span className="font-mono text-xs whitespace-nowrap text-stone-500 tabular-nums">
                  {formatDate(e.start)} · {formatTime(e.start)}–{live ? "now" : formatTime(e.end)}
                </span>
                <span className="ml-auto inline-flex items-center justify-center @2xl/sessions:ml-0 gap-1.5 rounded-md bg-stone-100 px-2 py-1 font-mono text-xs font-medium whitespace-nowrap text-stone-900 tabular-nums">
                  {live && <span className="size-1.5 animate-pulse-dot rounded-full bg-accent" />}
                  {formatHours(entrySeconds(e, now))}
                </span>
                <span className="flex shrink-0">
                  {e.source === "manual" ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-stone-400">
                      <PencilLine className="size-3.5" /> Manual
                    </span>
                  ) : shots ? (
                    <button
                      type="button"
                      onClick={() => setOpenId(e.id)}
                      className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-xs whitespace-nowrap text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-900"
                    >
                      <Camera className="size-3.5" />
                      <span className="tabular-nums">{shots}</span> {shots === 1 ? "shot" : "shots"}
                    </button>
                  ) : (
                    <span className="px-2 text-xs text-stone-400">—</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {(left > 0 || shown > PAGE) && (
        <div className="mt-3 flex justify-center gap-2">
          {left > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE)}>
              Load more ({left})
            </Button>
          )}
          {shown > PAGE && (
            <Button variant="ghost" size="sm" onClick={() => setShown(PAGE)}>
              Show less
            </Button>
          )}
        </div>
      )}
    </Section>
  );
}
