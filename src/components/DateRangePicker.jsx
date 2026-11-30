import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, formatDate, fromDateKey, startOfWeek, toDateKey, todayKey } from "../lib/time";
import { Popover, cx } from "./ui";

/** @typedef {[from: string, to: string]} Range  "YYYY-MM-DD", both included */

const FULL = { day: "numeric", month: "short", year: "numeric" };
const NAV = "grid size-8 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-30";

function rangeLabel(from, to) {
  if (from === to) return formatDate(from, FULL);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${formatDate(from, sameYear ? { day: "numeric", month: "short" } : FULL)} – ${formatDate(to, FULL)}`;
}

/**
 * One button for a day or a range of days. In the calendar, the first click starts a range and the
 * second ends it (the same day twice for a single day). Nothing past today.
 *
 * @param {{ from: string, to: string, all?: boolean, onChange: (range: Range) => void, className?: string }} props
 *        `all`: no dates are applied, so the button says so
 */
export default function DateRangePicker({ from, to, all = false, onChange, className }) {
  return (
    <Popover
      fit="content"
      align="left"
      className="w-[19rem]"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cx(
            "flex h-9 items-center gap-2 rounded-lg bg-stone-100 px-3 text-sm whitespace-nowrap text-stone-800 transition-colors hover:bg-stone-200/70",
            open && "ring-2 ring-brand-500/40",
            className,
          )}
        >
          <Calendar className="size-4 text-stone-500" />
          <span className="tabular-nums">{all ? "All dates" : rangeLabel(from, to)}</span>
          <ChevronDown className={cx("size-3.5 text-stone-500 transition-transform", open && "rotate-180")} />
        </button>
      )}
    >
      {(close) => (
        <Month
          from={all ? "" : from}
          to={all ? "" : to}
          onPick={(range) => {
            onChange(range);
            close();
          }}
        />
      )}
    </Popover>
  );
}

function Month({ from, to, onPick }) {
  const today = todayKey();
  const [month, setMonth] = useState(() => (to || today).slice(0, 7));
  const [start, setStart] = useState(null); // first click, waiting for the second
  const [hover, setHover] = useState(null);
  const [focus, setFocus] = useState(null); // a day reached with the arrow keys
  const grid = useRef(null);
  useEffect(() => {
    if (focus) grid.current?.querySelector(`[data-day="${focus}"]`)?.focus();
  }, [focus, month]);

  const first = fromDateKey(`${month}-01`);
  const days = Array.from({ length: 42 }, (_, i) => toDateKey(addDays(startOfWeek(first), i)));
  const weeks = days[35].startsWith(month) ? 6 : 5;
  const [lo, hi] = start ? [start, hover ?? start].sort() : [from, to];
  const step = (n) => {
    const d = new Date(first);
    setMonth(toDateKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7));
  };
  const pick = (day) => {
    if (!start) return setStart(day);
    const [a, b] = [start, day].sort();
    onPick([a, b]);
  };

  // Arrow keys move a day or a week, turning the page when needed.
  const onKeyDown = (e) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const day = e.target.dataset?.day;
    if (!n || !day) return;
    e.preventDefault();
    const next = toDateKey(addDays(fromDateKey(day), n));
    if (next > today) return;
    setMonth(next.slice(0, 7));
    setHover(next);
    setFocus(next);
  };

  return (
    <div className="p-2">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" onClick={() => step(-1)} className={NAV}>
          <ChevronLeft className="size-4" />
        </button>
        <p aria-live="polite" className="text-sm font-semibold text-stone-900">{formatDate(first, { month: "long", year: "numeric" })}</p>
        <button type="button" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => step(1)} className={NAV}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-[11px] text-stone-500">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <span key={d} className="py-1">{d}</span>
        ))}
      </div>
      <div ref={grid} onKeyDown={onKeyDown} onMouseLeave={() => setHover(null)} className="grid grid-cols-7">
        {days.slice(0, weeks * 7).map((day) => {
          const edge = day === lo || day === hi;
          const inside = lo && day > lo && day < hi;
          return (
            <span key={day} className={cx("py-px", (inside || edge) && lo !== hi && "bg-stone-100", day === lo && "rounded-l-lg", day === hi && "rounded-r-lg")}>
              <button
                type="button"
                data-day={day}
                disabled={day > today}
                aria-label={formatDate(day, { weekday: "long", ...FULL })}
                aria-pressed={edge}
                onClick={() => pick(day)}
                onMouseEnter={() => setHover(day)}
                className={cx(
                  "grid h-9 w-full place-items-center rounded-lg font-mono text-xs tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-30",
                  edge ? "bg-stone-900 font-bold text-surface" : day.startsWith(month) ? "text-stone-800 hover:bg-stone-200/70" : "text-stone-400 hover:bg-stone-200/70",
                  day === today && !edge && "ring-1 ring-stone-300 ring-inset",
                )}
              >
                {Number(day.slice(8))}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}
