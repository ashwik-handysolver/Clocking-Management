import { useState } from "react";
import { useNow } from "../../../hooks/useNow";
import { openItem } from "../../../lib/router";
import { HOUR, addDays, formatHours, formatTime, startOfDay } from "../../../lib/time";
import { ancestry } from "../../../store/model";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { CardHead, Empty, LiveDot, Panel, ProjectChip, Tip } from "../../kit";
import { cx } from "../../ui";
import { useShotCounts } from "./useShotCounts";

const WORKDAY = [9, 19]; // hours; stretches to fit earlier or later work

/** Today's clockings as blocks on one line, in their project colours; the running one in orange, and what's left of the day dashed. */
export default function DayRibbon({ entries, now, colors }) {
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
      const project = chain.find((x) => x.type === "project") ?? { id: "", name: "Deleted project" };
      return {
        id: e.id,
        live: e.end == null,
        manual: e.source === "manual",
        from: Math.max(e.start, day),
        to: Math.min(e.end ?? now, end),
        subtask: chain.find((x) => x.type === "subtask"),
        project,
        color: colors.colorOf(project.id),
      };
    });

  // What each project got today, in the order they were worked on.
  const projects = new Map();
  for (const b of blocks) {
    const p = projects.get(b.project.id) ?? { ...b.project, color: b.color, seconds: 0, live: false };
    p.live ||= b.live;
    p.seconds += (b.to - b.from) / 1000;
    projects.set(b.project.id, p);
  }
  const total = blocks.reduce((a, b) => a + (b.to - b.from) / 1000, 0);

  const hourOf = (t) => (t - day) / HOUR;
  const firstHour = span === "full" ? 0 : Math.max(0, Math.floor(Math.min(WORKDAY[0], ...blocks.map((b) => hourOf(b.from)), hourOf(now))));
  const lastHour = span === "full" ? 24 : Math.min(24, Math.ceil(Math.max(WORKDAY[1], ...blocks.map((b) => hourOf(b.to)), hourOf(now))));
  const pos = (hour) => ((hour - firstHour) / (lastHour - firstHour)) * 100;
  const step = lastHour - firstHour > 12 ? 4 : 2;
  const ticks = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i).filter((h) => h % step === 0);
  const hovered = blocks.find((b) => b.id === hover);

  return (
    <Panel>
      <CardHead title="Today" sub={`${formatHours(total)} · ${blocks.length} ${blocks.length === 1 ? "session" : "sessions"}`}>
        <Segmented size="sm" label="Hours shown" value={span} onChange={setSpan} options={[["day", "Workday"], ["full", "24h"]]} />
      </CardHead>

      <div className="relative mt-2" onMouseLeave={() => setHover(null)}>
        {hovered && <BlockTip block={hovered} shots={hovered.manual ? null : shots.get(hovered.id)} at={(pos(hourOf(hovered.from)) + pos(hourOf(hovered.to))) / 2} />}
        <div className="relative h-10 rounded-lg">
          {/* The day so far, then what's left of it */}
          <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-l-lg bg-stone-100/70" style={{ width: `${pos(hourOf(now))}%` }} />
          <span aria-hidden="true" className="absolute inset-y-0 right-0 rounded-r-lg border border-l-0 border-dashed border-stone-300/80" style={{ left: `${pos(hourOf(now))}%` }} />
          {ticks.map((h) => (
            <span key={h} aria-hidden="true" className="absolute inset-y-0 w-px bg-[var(--line)]" style={{ left: `${pos(h)}%` }} />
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
                  "absolute inset-y-1 overflow-hidden rounded-[4px] transition-[filter] hover:brightness-95",
                  // orange only while it's running; a 2px gap of card between neighbours
                  b.live ? "border border-orange-500/40 bg-orange-500/20" : "border-r-2 border-transparent bg-clip-padding",
                )}
                style={{ left: `${left}%`, width: `max(4px, ${width}%)`, backgroundColor: b.live ? undefined : b.color }}
              >
                {b.live && <span aria-hidden="true" className="absolute inset-y-0 right-0 animate-pulse border-r-2 border-orange-500 motion-reduce:animate-none" />}
              </button>
            );
          })}
          <Needle at={(t) => pos(hourOf(t))} />
        </div>
        <div aria-hidden="true" className="relative mt-1.5 h-4 text-xs text-stone-500 tabular-nums">
          {ticks.map((h) => (
            <span key={h} className={cx("absolute", h === firstHour ? "" : h === lastHour ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${pos(h)}%` }}>
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </div>
      </div>

      {projects.size ? (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5">
          {[...projects.values()].map((p) => (
            <li key={p.id} className="flex min-w-0 items-center gap-1.5">
              <ProjectChip name={p.name} color={p.color} className="text-stone-700" />
              {p.live && <LiveDot className="scale-75" />}
              <span className="text-xs text-stone-500 tabular-nums">{formatHours(p.seconds)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No time yet" className="py-4" />
      )}
    </Panel>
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
  const extra = block.manual ? "Manual" : shots != null ? `${shots} ${shots === 1 ? "shot" : "shots"}` : null;
  return (
    <Tip
      className="bottom-full mb-1.5"
      style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
      title={block.subtask?.name ?? "Deleted subtask"}
      rows={[
        { key: "p", label: block.project.name, color: block.live ? "var(--color-accent)" : block.color, value: formatHours((block.to - block.from) / 1000) },
        { key: "t", label: `${formatTime(block.from)}–${block.live ? "now" : formatTime(block.to)}`, value: extra ?? "" },
      ]}
    />
  );
}
