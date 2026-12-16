import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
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

/** "Fri, 19 Dec" (with the year when it isn't this year). */
function dayLabel(day) {
  const other = day.slice(0, 4) !== todayKey().slice(0, 4);
  return `${formatDate(day, { weekday: "short" })}, ${formatDate(day, { day: "numeric", month: "short", ...(other && { year: "numeric" }) })}`;
}

/**
 * One date, as a field that opens the calendar. Same "YYYY-MM-DD" value as a native date input ("" for none).
 *
 * @param {{ value: string, onChange: (day: string) => void, min?: string, max?: string, placeholder?: string,
 *           invalid?: boolean, className?: string, "aria-label"?: string }} props
 */
export function DateField({ value, onChange, min, max, placeholder = "Date", invalid, className, ...props }) {
  const last = useRef(-1000);
  return (
    <Popover
      fit="content"
      align="left"
      className="w-[19rem]"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          aria-label={props["aria-label"] ?? placeholder}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          onClick={(e) => {
            e.preventDefault();
            // A wrapping <label> re-sends the click to its control; ignore that echo.
            if (e.timeStamp - last.current < 50) return;
            last.current = e.timeStamp;
            toggle();
          }}
          className={cx(
            "field flex h-10 w-full min-w-0 items-center gap-2 rounded-xl bg-stone-100 px-3 text-left text-sm whitespace-nowrap transition-colors hover:bg-stone-200/70",
            invalid && "is-invalid",
            className,
          )}
        >
          <Calendar className="size-4 shrink-0 text-stone-500" />
          <span className={cx("min-w-0 flex-1 truncate tabular-nums", value ? "text-stone-900" : "text-stone-500")}>{value ? dayLabel(value) : placeholder}</span>
        </button>
      )}
    >
      {(close) => (
        <>
          <Month
            single
            from={value}
            to={value}
            min={min}
            max={max ?? null}
            onPick={([day]) => {
              onChange(day);
              close();
            }}
          />
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                close();
              }}
              className="mx-2 mb-2 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <X className="size-3.5" /> Clear
            </button>
          )}
        </>
      )}
    </Popover>
  );
}

/** `single`: one click picks the day. `max` defaults to today (null: no limit). */
function Month({ from, to, onPick, single = false, min, max }) {
  const today = todayKey();
  const top = max === undefined ? today : max; // latest pickable day, or null
  const blocked = (day) => (top && day > top) || (min && day < min);
  const [month, setMonth] = useState(() => (to || (top && top < today ? top : min && min > today ? min : today)).slice(0, 7));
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
  const [lo, hi] = start && !single ? [start, hover ?? start].sort() : [from, to];
  const step = (n) => {
    const d = new Date(first);
    setMonth(toDateKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7));
  };
  const pick = (day) => {
    if (single) return onPick([day, day]);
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
    if (blocked(next)) return;
    setMonth(next.slice(0, 7));
    setHover(next);
    setFocus(next);
  };

  return (
    <div className="p-2">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" disabled={!!min && month <= min.slice(0, 7)} onClick={() => step(-1)} className={NAV}>
          <ChevronLeft className="size-4" />
        </button>
        <p aria-live="polite" className="text-sm font-semibold text-stone-900">{formatDate(first, { month: "long", year: "numeric" })}</p>
        <button type="button" aria-label="Next month" disabled={!!top && month >= top.slice(0, 7)} onClick={() => step(1)} className={NAV}>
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
                disabled={!!blocked(day)}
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
