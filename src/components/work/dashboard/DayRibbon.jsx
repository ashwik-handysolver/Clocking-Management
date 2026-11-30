import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { useNow } from "../../../hooks/useNow";
import { openItem } from "../../../lib/router";
import { HOUR, addDays, formatHours, formatTime, startOfDay } from "../../../lib/time";
import { ancestry } from "../../../store/model";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { cx } from "../../ui";
import ContextBadges from "../ContextBadges";
import Section from "./Section";
import { useShotCounts } from "./useShotCounts";

const WORKDAY = [9, 19]; // hours; stretches to fit earlier or later work

/** Today's clockings as blocks on one line: finished ones calm, the running one lit, and what's left of the day dashed. */
export default function DayRibbon({ entries, now }) {
  const { allIndex } = useStore();
  const [span, setSpan] = useState("day"); // day | full
  const [hover, setHover] = useState(null);
  const day = startOfDay(now);
  const end = addDays(day, 1);

  const today = entries.filter((e) => e.start < end && (e.end ?? now) > day);
  const shots = useShotCounts(today);
  const blocks = today
    .sort((a, b) => a.start - b.start)
    .map((e) => {
      const chain = ancestry(allIndex, e.subtaskId);
      return {
        id: e.id,
        live: e.end == null,
        manual: e.source === "manual",
        from: Math.max(e.start, day),
        to: Math.min(e.end ?? now, end),
        subtask: chain.find((x) => x.type === "subtask"),
        project: chain.find((x) => x.type === "project") ?? { id: "", name: "Deleted project" },
        client: chain.find((x) => x.type === "client"),
      };
    });

  // What each project got today, in the order they were worked on.
  const projects = new Map();
  for (const b of blocks) {
    const p = projects.get(b.project.id) ?? { ...b.project, client: b.client, seconds: 0, live: false };
    p.live ||= b.live;
    p.seconds += (b.to - b.from) / 1000;
    projects.set(b.project.id, p);
  }

  const hourOf = (t) => (t - day) / HOUR;
  const firstHour = span === "full" ? 0 : Math.max(0, Math.floor(Math.min(WORKDAY[0], ...blocks.map((b) => hourOf(b.from)), hourOf(now))));
  const lastHour = span === "full" ? 24 : Math.min(24, Math.ceil(Math.max(WORKDAY[1], ...blocks.map((b) => hourOf(b.to)), hourOf(now))));
  const pos = (hour) => ((hour - firstHour) / (lastHour - firstHour)) * 100;
  const step = lastHour - firstHour > 12 ? 4 : 2;
  const ticks = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i).filter((h) => h % step === 0);
  const hovered = blocks.find((b) => b.id === hover);

  return (
    <Section icon={CalendarClock} title="Today" className="flex-1" action={<Segmented size="sm" label="Hours shown" value={span} onChange={setSpan} options={[["day", "Workday"], ["full", "24h"]]} />}>
      <div className="relative" onMouseLeave={() => setHover(null)}>
        {hovered && <BlockTip block={hovered} shots={hovered.manual ? null : shots.get(hovered.id)} at={(pos(hourOf(hovered.from)) + pos(hourOf(hovered.to))) / 2} />}
        <div className="relative h-9 rounded-lg">
          {/* The day so far, then what's left of it */}
          <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-l-lg bg-stone-50" style={{ width: `${pos(hourOf(now))}%` }} />
          <span aria-hidden="true" className="absolute inset-y-0 right-0 rounded-r-lg border border-l-0 border-dashed border-stone-200" style={{ left: `${pos(hourOf(now))}%` }} />
          {ticks.map((h) => (
            <span key={h} aria-hidden="true" className="absolute inset-y-0 w-px bg-stone-200/70" style={{ left: `${pos(h)}%` }} />
          ))}
          {blocks.map((b) => {
            const left = pos(hourOf(b.from));
            const width = pos(hourOf(b.to)) - left;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => b.subtask && openItem(b.subtask.id)}
                onMouseEnter={() => setHover(b.id)}
                onFocus={() => setHover(b.id)}
                onBlur={() => setHover(null)}
                aria-label={`${b.subtask?.name ?? "Deleted subtask"}, ${b.project.name}, ${formatTime(b.from)} to ${b.live ? "now" : formatTime(b.to)}`}
                className={cx(
                  "absolute inset-y-0 flex items-center overflow-hidden rounded-[3px] text-[11px] transition-colors",
                  width > 8 && "px-2",
                  b.live
                    ? "border border-orange-500/30 bg-orange-500/15 font-medium text-orange-700 hover:bg-orange-500/25 dark:text-orange-400"
                    : // the inset line keeps slate-100 visible on a white card
                      "border-r border-surface bg-slate-100 text-slate-700 inset-ring inset-ring-slate-300/70 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:inset-ring-white/10 dark:hover:bg-zinc-700",
                )}
                style={{ left: `${left}%`, width: `max(4px, ${width}%)` }}
              >
                {width > 8 && <span className="truncate">{b.project.name}</span>}
                {b.live && <span aria-hidden="true" className="absolute inset-y-0 right-0 animate-pulse border-r-2 border-orange-500 motion-reduce:animate-none" />}
              </button>
            );
          })}
          <Needle at={(t) => pos(hourOf(t))} />
        </div>
        <div aria-hidden="true" className="relative mt-1.5 h-4 font-mono text-[11px] text-stone-400 tabular-nums">
          {ticks.map((h) => (
            <span key={h} className={cx("absolute", h === firstHour ? "" : h === lastHour ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${pos(h)}%` }}>
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </div>
      </div>
      {projects.size ? (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-stone-600">
          {[...projects.values()].map((p) => (
            <li key={p.id} className="flex min-w-0 items-center gap-1.5">
              <ContextBadges client={p.client} project={p} />
              {p.live && <span title="Clocked in" className="size-1.5 shrink-0 animate-pulse-dot rounded-full bg-accent" />}
              <span className="ml-0.5 font-mono text-stone-500 tabular-nums">{formatHours(p.seconds)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-stone-400">No time logged</p>
      )}
    </Section>
  );
}

/** The wall clock: its own ticking component, so the line moves even when nothing is running. */
function Needle({ at }) {
  const t = useNow(true, 15_000);
  const left = at(t);
  if (left < 0 || left > 100) return null; // past midnight, until the page catches up
  return (
    <span aria-hidden="true" data-now className="pointer-events-none absolute -inset-y-1 w-px bg-stone-900" style={{ left: `${left}%` }}>
      <span className="absolute -top-0.5 -left-[2px] size-[5px] rounded-full bg-stone-900" />
    </span>
  );
}

function BlockTip({ block, shots, at }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute bottom-full z-10 mb-1.5 w-max max-w-60 rounded-lg border border-stone-200 bg-surface px-2.5 py-2 text-xs shadow-float"
      style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
    >
      <p className="truncate font-medium text-stone-900">{block.subtask?.name ?? "Deleted subtask"}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-stone-500">
        <span className="truncate">{block.project.name}</span>
      </p>
      <p className="mt-0.5 font-mono text-stone-500 tabular-nums">
        {formatTime(block.from)}–{block.live ? "now" : formatTime(block.to)} · {formatHours((block.to - block.from) / 1000)}
        {block.manual ? " · Manual" : shots != null && ` · ${shots} ${shots === 1 ? "shot" : "shots"}`}
      </p>
    </div>
  );
}
