import { BILLING, BILLING_LABEL, STATUSES, assigneesOf, isDone, isOverdue } from "../../../store/model";
import { FilterPill } from "../../kit";

/**
 * What narrows the task column.
 * @typedef {{ billing: string, assignee: string, status: string }} TaskFilters
 */

/** @type {TaskFilters} */
export const NO_FILTERS = { billing: "all", assignee: "all", status: "all" };
export const filtersOn = (f) => Object.values(f).some((v) => v !== "all");

/** Text search over names and tags; matches the item or anything beneath it. `q` is lower case. */
export function matchesText(index, item, q) {
  return (
    !q ||
    item.name.toLowerCase().includes(q) ||
    (item.tags ?? []).some((t) => t.toLowerCase().includes(q)) ||
    index.childrenOf(item.id).some((c) => matchesText(index, c, q))
  );
}

/** A task passes when it, or one of its subtasks, fits the person and status together. */
export function taskPasses(index, task, f, meId, today) {
  if (f.billing !== "all" && (task.billing ?? "billable") !== f.billing) return false;
  if (f.assignee === "all" && f.status === "all") return true;
  const who = f.assignee === "me" ? meId : f.assignee;
  return [task, ...index.childrenOf(task.id)].some((x) => {
    if (f.assignee !== "all" && !assigneesOf(x).includes(who)) return false;
    if (f.status === "open") return !isDone(x);
    if (f.status === "overdue") return isOverdue(x, today);
    return f.status === "all" || x.status === f.status;
  });
}

/** The three filters in the projects card head: "Billing: All", "Assignee: Anyone", "Status: Any". */
export function TaskFilterBar({ filters, onChange, members }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value });
  return (
    <>
      <FilterPill label="Billing" value={filters.billing} onChange={set("billing")} options={[{ value: "all", label: "All" }, ...BILLING.map((b) => ({ value: b, label: BILLING_LABEL[b] }))]} />
      <FilterPill label="Assignee" value={filters.assignee} onChange={set("assignee")} options={[{ value: "all", label: "Anyone" }, { value: "me", label: "Me" }, ...members.map((m) => ({ value: m.id, label: m.name }))]} />
      <FilterPill label="Status" value={filters.status} onChange={set("status")} options={[{ value: "all", label: "Any" }, { value: "open", label: "Open" }, { value: "overdue", label: "Overdue" }, ...STATUSES]} />
    </>
  );
}
