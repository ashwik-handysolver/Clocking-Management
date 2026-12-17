import { useMemo } from "react";
import { addDays, formatDate, fromDateKey, startOfDay, startOfWeek } from "../../../lib/time";
import { ancestry } from "../../../store/model";

/*
 * Numbers behind the admin dashboard: the page period, project colours and per-bucket sums.
 * Everything is worked out on the device from the clockings the admin can already see.
 */

export const PERIODS = [
  ["today", "Today"],
  ["week", "Week"],
  ["month", "Month"],
  ["custom", "Custom"],
];

const VS = { today: "vs yesterday", week: "vs last week", month: "vs last month", custom: "vs previous" };

/**
 * The period on show. `from`–`to` is the whole period; `end` is the part that has happened.
 * The previous period is cut to the same length, so "vs last week" on a Wednesday compares Mon–Wed with Mon–Wed.
 */
export function periodOf(mode, offset, fromKey, toKey, now) {
  let from, to, label, prevFrom;
  if (mode === "today") {
    from = addDays(startOfDay(now), offset);
    to = addDays(from, 1);
    prevFrom = addDays(from, -1);
    label = offset === 0 ? "Today" : offset === -1 ? "Yesterday" : formatDate(from, { weekday: "short", day: "numeric", month: "short" });
  } else if (mode === "week") {
    from = addDays(startOfWeek(now), offset * 7);
    to = addDays(from, 7);
    prevFrom = addDays(from, -7);
    label = offset === 0 ? "This week" : offset === -1 ? "Last week" : `${formatDate(from)} – ${formatDate(addDays(from, 6))}`;
  } else if (mode === "month") {
    const d = new Date(now);
    from = new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime();
    to = new Date(d.getFullYear(), d.getMonth() + offset + 1, 1).getTime();
    prevFrom = new Date(d.getFullYear(), d.getMonth() + offset - 1, 1).getTime();
    label = offset === 0 ? "This month" : formatDate(from, { month: "long", year: "numeric" });
  } else {
    from = fromDateKey(fromKey);
    to = addDays(fromDateKey(toKey), 1);
    prevFrom = from - (to - from);
    label = fromKey === toKey ? formatDate(from, { weekday: "short", day: "numeric", month: "short" }) : `${formatDate(from)} – ${formatDate(fromDateKey(toKey))}`;
  }
  const end = Math.min(to, now + 1);
  return { mode, from, to, end, prevFrom, prevEnd: Math.min(prevFrom + Math.max(0, end - from), from), label, vs: VS[mode], unit: mode === "today" ? "hour" : "day", live: now >= from && now < to };
}

/** Seconds of one clocking inside [from, to). */
export const clip = (e, from, to, now) => Math.max(0, (Math.min(e.end ?? now, to) - Math.max(e.start, from)) / 1000);

/** Clockings that touch [from, to). */
export const touching = (entries, from, to, now) => entries.filter((e) => e.start < to && (e.end ?? now) > from);

/**
 * The chart's buckets: hours of the day, or days. Weekend days and early or late hours only appear when they have time.
 * Each: { from, to, label, long, current }.
 */
export function bucketsOf(p, entries, now) {
  const out = [];
  if (p.unit === "hour") {
    const used = entries.flatMap((e) => [new Date(Math.max(e.start, p.from)).getHours(), new Date(Math.min(e.end ?? now, p.to - 1)).getHours()]);
    const first = Math.min(8, ...used);
    const last = Math.max(18, ...used);
    for (let h = first; h <= last; h++) {
      const from = p.from + h * 3600e3;
      out.push({ from, to: from + 3600e3, label: String(h), long: `${String(h).padStart(2, "0")}:00`, current: now >= from && now < from + 3600e3 });
    }
    return out;
  }
  for (let d = p.from; d < p.to; d = addDays(d, 1)) {
    const next = addDays(d, 1);
    const wd = new Date(d).getDay();
    const weekend = wd === 0 || wd === 6;
    if (weekend && !entries.some((e) => clip(e, d, next, now) > 0)) continue;
    out.push({
      from: d,
      to: next,
      label: p.mode === "week" ? formatDate(d, { weekday: "short" }) : String(new Date(d).getDate()),
      long: formatDate(d, { weekday: "short", day: "numeric", month: "short" }),
      current: now >= d && now < next,
      weekend,
    });
  }
  return out;
}

/* ---------- Project colours ---------- */

/** The validated chart palette (index.css). A project keeps its colour everywhere on the page. */
export const SERIES = ["var(--color-series-1)", "var(--color-series-2)", "var(--color-series-3)", "var(--color-series-4)"];
export const OTHER = { id: "other", name: "Other", color: "var(--color-stone-300)" };

/**
 * Colours by project: the four projects with the most team time (all time, so switching the period
 * never repaints a project) get the four palette colours; the rest share grey "Other".
 * Returns { projectOf(subtaskId), colorOf(projectId), named: [{ id, name, color }] }.
 */
export function useProjectColors(entries, index) {
  return useMemo(() => projectColors(entries, index), [entries, index]);
}

// One answer per (entries, index) pair, so a colour dot on every row doesn't redo the sums.
const colorCache = new WeakMap();

function projectColors(entries, index) {
  const byIndex = colorCache.get(entries) ?? new WeakMap();
  colorCache.set(entries, byIndex);
  if (!byIndex.has(index)) byIndex.set(index, buildProjectColors(entries, index));
  return byIndex.get(index);
}

function buildProjectColors(entries, index) {
  const cache = new Map();
  const projectOf = (subtaskId) => {
    if (!cache.has(subtaskId)) cache.set(subtaskId, ancestry(index, subtaskId).find((x) => x.type === "project") ?? null);
    return cache.get(subtaskId);
  };
  const totals = new Map();
  for (const e of entries) {
    const p = projectOf(e.subtaskId);
    if (p) totals.set(p.id, (totals.get(p.id) ?? 0) + ((e.end ?? e.start) - e.start));
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, SERIES.length);
  const named = top.map(([id], i) => ({ id, name: index.get(id)?.name ?? "Project", color: SERIES[i] }));
  const colors = new Map(named.map((n) => [n.id, n.color]));
  return { projectOf, named, colorOf: (id) => colors.get(id) ?? OTHER.color, keyOf: (id) => (colors.has(id) ? id : OTHER.id) };
}

/** Seconds per colour key ({ [projectId | "other"]: seconds }) for the clockings inside [from, to). */
export function byProject(entries, from, to, now, colors) {
  const out = {};
  for (const e of entries) {
    const s = clip(e, from, to, now);
    if (!s) continue;
    const key = colors.keyOf(colors.projectOf(e.subtaskId)?.id);
    out[key] = (out[key] ?? 0) + s;
  }
  return out;
}

/** "+12%" style change, or null when there's nothing to compare with. */
export function change(current, previous) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}
