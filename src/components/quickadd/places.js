import { addDays, startOfDay } from "../../lib/time";
import { ancestry, isDone } from "../../store/model";

const newestFirst = (entries) => [...entries].sort((a, b) => (b.end ?? Infinity) - (a.end ?? Infinity));
const byName = (a, b) => a.name.localeCompare(b.name);

/** Your places, newest first: the open tasks you last clocked on, and their projects. A running one comes first. */
export function recentPlaces(index, entries) {
  const tasks = [];
  const projects = [];
  for (const e of newestFirst(entries)) {
    const chain = ancestry(index, e.subtaskId);
    const task = chain.find((x) => x.type === "task");
    const project = chain.find((x) => x.type === "project");
    if (task && !isDone(task) && !tasks.includes(task.id)) tasks.push(task.id);
    if (project && !projects.includes(project.id)) projects.push(project.id);
  }
  return { tasks, projects };
}

/** The same, from today and yesterday only. */
export const latelyPlaces = (index, entries, now = Date.now()) =>
  recentPlaces(index, entries.filter((e) => (e.end ?? now) >= addDays(startOfDay(now), -1)));

/** The client last clocked on: yours; else the team's (`timed`); else the first by name. */
export function recentClient(index, own, timed) {
  for (const list of [own, timed]) {
    for (const e of newestFirst(list)) {
      const client = ancestry(index, e.subtaskId).find((x) => x.type === "client");
      if (client) return client;
    }
  }
  return clientsOf(index)[0] ?? null;
}

export const clientsOf = (index) => index.childrenOf(null).filter((c) => c.type === "client").sort(byName);
export const projectsOf = (index, clientId) => [...index.childrenOf(clientId)].sort(byName);
export const openTasksOf = (index, projectId) => index.childrenOf(projectId).filter((t) => !isDone(t)).sort(byName);

/**
 * Clients, projects and (for a subtask) open tasks whose path contains every word typed. Its own name
 * matching beats a match further up the path.
 */
export function searchPlaces(index, items, type, query, limit = 60) {
  const words = query.trim().toLowerCase().split(/\s+/);
  const types = type === "task" ? ["client", "project", "task"] : ["client", "project"];
  return items
    .filter((i) => types.includes(i.type) && !(i.type === "task" && isDone(i)))
    .map((i) => ({ i, path: ancestry(index, i.id).map((x) => x.name).join(" / ").toLowerCase(), own: words.filter((w) => i.name.toLowerCase().includes(w)).length }))
    .filter(({ path }) => words.every((w) => path.includes(w)))
    .sort((a, b) => b.own - a.own || a.path.localeCompare(b.path))
    .slice(0, limit)
    .map(({ i }) => i);
}
