import { addDays, formatDate, startOfDay, toDateKey } from "../../../lib/time";
import { entryBilling } from "../../../store/model";

const DAY_HOURS = 8; // a workday, when someone hasn't set hours of their own
const MAX_DAYS = 92; // a custom range is cut to about three months so the bars stay readable

/** Seconds of `entries` that fall inside [from, to), clipping entries that cross the edges. */
export function secondsBetween(entries, from, to, now) {
  let total = 0;
  for (const e of entries) {
    const start = Math.max(e.start, from);
    const end = Math.min(e.end ?? now, to);
    if (end > start) total += (end - start) / 1000;
  }
  return total;
}

const isWeekend = (day) => [0, 6].includes(new Date(day).getDay());
const isWorkday = (day, holidays) => !isWeekend(day) && !holidays.has(toDateKey(day));

/**
 * Chart slots from `first` to `last` (inclusive): every Mon–Fri, plus a Saturday or Sunday only
 * when it has time on it, so weekend work shows up and counts in the total.
 */
export function daySlots(first, last, short, entries, now) {
  const out = [];
  for (let day = startOfDay(first); day <= last && out.length < MAX_DAYS; day = addDays(day, 1)) {
    if (isWeekend(day) && !secondsBetween(entries, day, addDays(day, 1), now)) continue;
    out.push({
      start: day,
      label: short ? formatDate(day, { weekday: "short" }) : String(new Date(day).getDate()),
      name: formatDate(day, { weekday: "short", day: "numeric", month: "short" }),
    });
  }
  return out;
}

/** One day: seconds, how many subtasks, and the billable share (0–100, null with no time). */
export function daySummary(entries, index, day, now) {
  const end = addDays(day, 1);
  const inDay = entries.filter((e) => e.start < end && (e.end ?? now) > day);
  const seconds = secondsBetween(inDay, day, end, now);
  const billable = secondsBetween(inDay.filter((e) => entryBilling(index, e) === "billable"), day, end, now);
  return { seconds, subtasks: new Set(inDay.map((e) => e.subtaskId)).size, billablePct: seconds ? Math.round((billable / seconds) * 100) : null };
}

/**
 * Workdays in a row (Mon–Fri, not a holiday) with any time clocked, counting back from today.
 * Today only adds to the streak once you've clocked in; an empty morning doesn't break it.
 */
export function workdayStreak(entries, holidays, now) {
  const days = new Set(entries.map((e) => toDateKey(e.start)));
  let streak = 0;
  let day = startOfDay(now);
  for (let i = 0; i < 3660; i++, day = addDays(day, -1)) {
    if (!isWorkday(day, holidays)) continue; // days off don't count either way
    if (days.has(toDateKey(day))) streak++;
    else if (i > 0) break; // today without time yet: keep looking back
  }
  return streak;
}

/**
 * This month against the hours someone set for it (null: 8h for each workday; undefined: still loading), spread evenly over its workdays,
 * counted from the day they joined. `perDay` is a workday's share, in hours; `diff` is seconds ahead of (or behind) the workdays already over; today only ever helps.
 */
export function monthProgress(entries, holidays, joinedAt, hours, now) {
  const d = new Date(now);
  const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  const today = startOfDay(now);
  let goalDays = 0;
  let pastDays = 0;
  for (let day = Math.max(first, startOfDay(joinedAt ?? first)); day < next; day = addDays(day, 1)) {
    if (!isWorkday(day, holidays)) continue;
    goalDays++;
    if (day < today) pastDays++;
  }
  const logged = secondsBetween(entries, first, next, now);
  if (hours === undefined) return { logged, goal: 0, perDay: 0, pct: 0, diff: 0, pace: null };
  const goal = (hours ?? goalDays * DAY_HOURS) * 3600;
  const perDay = hours === null ? DAY_HOURS : goalDays ? hours / goalDays : 0;
  const diff = logged - pastDays * perDay * 3600;
  const todayGoal = isWorkday(today, holidays) ? perDay * 3600 : 0;
  return { logged, goal, perDay, pct: goal ? Math.min(100, (logged / goal) * 100) : 0, diff, pace: diff < -30 ? "behind" : diff > todayGoal ? "ahead" : "on" };
}
