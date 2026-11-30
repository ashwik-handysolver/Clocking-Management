import { dueInfo } from "../../../lib/time";
import { STATUSES, isDone } from "../../../store/model";

/** @typedef {"due" | "status"} GroupBy */

const BY_DUE = [
  ["now", "Clocked in"],
  ["overdue", "Overdue"],
  ["today", "Today"],
  ["week", "This week"],
  ["later", "Later"],
  ["none", "No due date"],
  ["done", "Completed"],
];
// What needs attention first.
const BY_STATUS = [["now", "Clocked in"], ...["Blocked", "In progress", "In review", "To do", "Completed"].map((s) => [s, s])];
const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

function dueKey(sub) {
  if (isDone(sub)) return "done";
  const { days } = dueInfo(sub.due);
  if (days == null) return "none";
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days < 7 ? "week" : "later";
}

/**
 * The queue in sections, empty ones left out: [{ key, label, subs }].
 * The one you're clocked in on always comes first, on its own.
 * @param {GroupBy} by
 */
export function groupQueue(subs, by, runningId) {
  const defs = by === "status" ? BY_STATUS : BY_DUE;
  const keyOf = (s) => (s.id === runningId ? "now" : by === "status" ? (STATUSES.includes(s.status) ? s.status : "To do") : dueKey(s));
  const dueFirst = (a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
  const newest = (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0);
  return defs
    .map(([key, label]) => ({ key, label, subs: subs.filter((s) => keyOf(s) === key).sort(key === "done" || key === "Completed" ? newest : dueFirst) }))
    .filter((g) => g.subs.length);
}
