import { useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, formatDate, formatHours, fromDateKey, startOfDay, startOfWeek, toDateKey } from "../../../lib/time";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import DateRangePicker from "../../DateRangePicker";
import { cx } from "../../ui";
import { daySlots, daySummary } from "./metrics";
import Section from "./Section";

const PLOT = "h-40";
const MIN_TOP = 8; // hours: the shortest the scale gets
const ARROW = "grid size-8 place-items-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-30";

/** The period on show: { first, last, title }. */
function periodOf(mode, offset, from, to, now) {
  if (mode === "week") {
    const first = addDays(startOfWeek(now), offset * 7);
    // Sat and Sun only appear when they have time
    return { first, last: addDays(first, 6), title: offset === 0 ? "This week" : offset === -1 ? "Last week" : `${formatDate(first)} – ${formatDate(addDays(first, 4))}` };
  }
  if (mode === "month") {
    const d = new Date(now);
    const first = new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime();
    return { first, last: new Date(d.getFullYear(), d.getMonth() + offset + 1, 0).getTime(), title: formatDate(first, { month: "long", year: "numeric" }) };
  }
  const first = fromDateKey(from);
  const last = fromDateKey(to);
  return { first, last, title: from === to ? formatDate(first, { weekday: "long", day: "numeric", month: "short" }) : `${formatDate(first)} – ${formatDate(last)}` };
}

/** Hours per working day. Grey bars; today's is the one in orange. `target`: hours a day, 0 for no line. */
export default function HoursChart({ entries, target, now }) {
  const { allIndex } = useStore();
  const [mode, setMode] = useState("week"); // week | month | custom
  const [offset, setOffset] = useState(0); // weeks or months back from the current one
  const [from, setFrom] = useState(() => toDateKey(startOfWeek(now)));
  const [to, setTo] = useState(() => toDateKey(now));
  const [hover, setHover] = useState(null);

  const { first, last, title } = periodOf(mode, offset, from, to, now);
  const short = mode === "week" || (mode === "custom" && last - first < 7 * 24 * 3600 * 1000);
  const slots = daySlots(first, last, short, entries, now);
  const days = slots.map((s) => daySummary(entries, allIndex, s.start, now));
  const today = startOfDay(now);
  const total = days.reduce((sum, d) => sum + d.seconds, 0);
  // Fixed scale: at least 8h (or the target), rounded up to an even number of hours, so the
  // same bar height means the same hours from one period to the next.
  const top = Math.max(MIN_TOP, Math.ceil(Math.max(target, ...days.map((d) => d.seconds)) / 3600 / 2) * 2);
  const ticks = [0, top / 4, top / 2, (top * 3) / 4, top];
  const many = slots.length > 10;
  const gap = many ? "gap-0.5 sm:gap-1" : "gap-2 sm:gap-4";

  return (
    <Section
      icon={BarChart3}
      title="Hours by day"
      action={
        <Segmented
          size="sm"
          label="Period"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setOffset(0);
          }}
          options={[["week", "Week"], ["month", "Month"], ["custom", "Custom"]]}
        />
      }
    >
      <div className="mb-6 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <p className="flex items-baseline gap-2 text-sm text-stone-500">
          <span className="font-mono text-2xl font-bold tracking-tight text-stone-900 tabular-nums">{formatHours(total)}</span>
          {title}
        </p>
        {mode === "custom" ? (
          <DateRangePicker from={from} to={to} onChange={([f, t]) => (setFrom(f), setTo(t))} />
        ) : (
          <span className="flex items-center gap-1">
            <button type="button" aria-label={`Previous ${mode}`} onClick={() => setOffset((o) => o - 1)} className={ARROW}>
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" aria-label={`Next ${mode}`} disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} className={ARROW}>
              <ChevronRight className="size-4" />
            </button>
          </span>
        )}
      </div>

      {!slots.length ? (
        <p className="py-14 text-center text-sm text-stone-400">No working days in these dates</p>
      ) : (
        <div className="flex gap-2">
          <div aria-hidden="true" className={cx("relative w-8 shrink-0 text-right font-mono text-[11px] text-stone-400 tabular-nums", PLOT)}>
            {ticks.map((h) => (
              <span key={h} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(h / top) * 100}%` }}>
                {+h.toFixed(1)}h
              </span>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            {target > 0 && (
              <div aria-hidden="true" className={cx("pointer-events-none absolute inset-x-0 top-0", PLOT)}>
                <div className="absolute inset-x-0 border-t border-dashed border-target" style={{ bottom: `${(target / top) * 100}%` }}>
                  <span className="absolute -top-4 right-0 font-mono text-[11px] text-stone-400">Target {+target.toFixed(1)}h</span>
                </div>
              </div>
            )}
            <div key={`${mode}${offset}${from}${to}`} className={cx("relative flex items-end", PLOT, gap)} onMouseLeave={() => setHover(null)}>
              {days.map((d, i) => {
                const isToday = slots[i].start === today;
                return (
                  <div
                    key={slots[i].start}
                    tabIndex={0}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    aria-label={`${slots[i].name}: ${formatHours(d.seconds)}, ${d.subtasks} subtasks${d.billablePct == null ? "" : `, ${d.billablePct}% billable`}`}
                    className="group relative flex h-full flex-1 items-end justify-center rounded"
                  >
                    {hover === i && <DayTip name={slots[i].name} day={d} side={i < slots.length * 0.25 ? "left" : i >= slots.length * 0.75 ? "right" : "center"} />}
                    {/* A pillar for the whole day, filled from the bottom with the time worked */}
                    <div className="flex h-full w-full max-w-3 items-end overflow-hidden rounded-full bg-zinc-200/60 transition-colors group-hover:bg-zinc-200 dark:bg-zinc-800/60 dark:group-hover:bg-zinc-800">
                      {d.seconds > 0 && (
                        <div
                          className={cx("w-full origin-bottom animate-grow-y rounded-full transition-colors", isToday ? "bg-accent" : "bg-zinc-400 group-hover:bg-zinc-500 dark:bg-zinc-600 dark:group-hover:bg-zinc-500")}
                          style={{ height: `max(${(d.seconds / 3600 / top) * 100}%, 12px)`, animationDelay: `${i * (many ? 15 : 50)}ms` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={cx("mt-2 flex", gap)}>
              {slots.map((s, i) => (
                // Phones: every third day of a month, and today, so the numbers don't touch
                <span key={s.start} className={cx(many && i % 3 !== 0 && s.start !== today && "max-sm:invisible", "min-w-0 flex-1 text-center font-mono font-medium", many ? "text-[10px]" : "text-[11px]", s.start === today ? "text-stone-900" : "text-stone-400")}>
                  {s.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

function DayTip({ name, day, side }) {
  return (
    <div
      role="tooltip"
      className={cx(
        "pointer-events-none absolute bottom-full z-10 mb-1 w-40 rounded-lg border border-stone-200 bg-surface p-2.5 text-xs text-stone-500 shadow-float",
        side === "left" ? "left-0" : side === "right" ? "right-0" : "left-1/2 -translate-x-1/2",
      )}
    >
      <p className="mb-1.5 font-medium text-stone-900">{name}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-y-0.5 [&>dd]:text-right [&>dd]:font-mono [&>dd]:text-stone-900 [&>dd]:tabular-nums">
        <dt>Time</dt>
        <dd>{formatHours(day.seconds)}</dd>
        <dt>Subtasks</dt>
        <dd>{day.subtasks}</dd>
        <dt>Billable</dt>
        <dd>{day.billablePct == null ? "—" : `${day.billablePct}%`}</dd>
      </dl>
    </div>
  );
}
