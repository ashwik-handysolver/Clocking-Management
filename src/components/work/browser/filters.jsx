import { ChevronDown } from "lucide-react";
import { BILLING, BILLING_LABEL, STATUSES, assigneesOf, isDone, isOverdue } from "../../../store/model";
import { Listbox, cx } from "../../ui";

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

/** The three small dropdowns above the tasks. */
export function TaskFilterBar({ filters, onChange, members }) {
  const set = (key) => (value) => onChange({ ...filters, [key]: value });
  return (
    <div className="flex gap-1.5">
      <FilterSelect label="Billing" value={filters.billing} onChange={set("billing")} options={[{ value: "all", label: "Billing" }, ...BILLING.map((b) => ({ value: b, label: BILLING_LABEL[b] }))]} />
      <FilterSelect label="Assignee" value={filters.assignee} onChange={set("assignee")} options={[{ value: "all", label: "Anyone" }, { value: "me", label: "Me" }, ...members.map((m) => ({ value: m.id, label: m.name }))]} />
      <FilterSelect label="Status" value={filters.status} onChange={set("status")} options={[{ value: "all", label: "Status" }, { value: "open", label: "Open" }, { value: "overdue", label: "Overdue" }, ...STATUSES]} />
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }) {
  return (
    <Listbox
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      triggerClass="flex-1 basis-0"
      renderTrigger={({ open, current }) => (
        <span
          className={cx(
            "flex h-7 w-full items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors",
            value !== "all" ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300" : "bg-stone-100 text-stone-600 hover:bg-stone-200/70",
            open && "ring-2 ring-indigo-500/40",
          )}
        >
          <span className="min-w-0 flex-1 truncate">{current?.label}</span>
          <ChevronDown className="size-3 shrink-0 opacity-60" />
        </span>
      )}
    />
  );
}
