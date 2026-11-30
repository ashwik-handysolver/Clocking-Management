import { ancestry, isDone } from "../../store/model";

/** @typedef {{ label: string, items: object[] }} Group */

const CAP = { recent: 5, subtask: 8, task: 6, place: 6 };

/** Subtasks you've clocked on, newest first. */
function recentSubtasks(index, entries) {
  const newest = [...entries].sort((a, b) => (b.end ?? Infinity) - (a.end ?? Infinity));
  return [...new Set(newest.map((e) => e.subtaskId))].map((id) => index.get(id)).filter(Boolean);
}

/**
 * What the palette shows, in sections (empty ones left out). Every word typed has to appear in the item's
 * name, tags or path; matches in its own name come first, finished work last. Nothing is listed twice.
 * With nothing typed: what you worked on last, or the newest items if you haven't yet.
 * @returns {Group[]}
 */
export function paletteGroups(index, items, entries, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const recent = recentSubtasks(index, entries);
  if (!words.length) {
    const open = recent.filter((s) => !isDone(s)).slice(0, CAP.subtask);
    const newest = [...items].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, CAP.subtask);
    return [{ label: "Recent", items: open.length ? open : newest }].filter((g) => g.items.length);
  }

  const hit = (i) => {
    const own = `${i.name} ${(i.tags ?? []).join(" ")}`.toLowerCase();
    const path = `${ancestry(index, i.id).map((x) => x.name).join(" ")} ${own}`.toLowerCase();
    return words.every((w) => path.includes(w)) ? words.filter((w) => own.includes(w)).length + 1 : 0;
  };
  const scored = new Map(items.map((i) => [i.id, hit(i)]).filter(([, n]) => n));
  const best = (a, b) => isDone(a) - isDone(b) || scored.get(b.id) - scored.get(a.id) || a.name.localeCompare(b.name);
  const of = (...types) => items.filter((i) => types.includes(i.type) && scored.has(i.id)).sort(best);

  const top = recent.filter((s) => scored.has(s.id) && !isDone(s)).slice(0, CAP.recent);
  const inTop = new Set(top.map((s) => s.id));
  return [
    { label: "Recent", items: top },
    { label: "Subtasks", items: of("subtask").filter((s) => !inTop.has(s.id)).slice(0, CAP.subtask) },
    { label: "Tasks", items: of("task").slice(0, CAP.task) },
    { label: "Clients & Projects", items: of("client", "project").slice(0, CAP.place) },
  ].filter((g) => g.items.length);
}
