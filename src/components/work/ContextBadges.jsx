import { ancestry } from "../../store/model";
import { useStore } from "../../store/store";
import { cx } from "../ui";

/**
 * @typedef {{ id: string, name: string }} Named
 * @typedef {{ client?: Named, project?: Named, task?: Named }} WorkContext
 */

/**
 * The client, project and task above a subtask (or task, or project), without the item itself.
 * @returns {WorkContext}
 */
export function contextOf(index, id) {
  const above = ancestry(index, id).slice(0, -1);
  return Object.fromEntries(above.map((x) => [x.type, x]));
}

// The colours (badge-…) are in index.css. Spans only: badges sit inside buttons too.
const BADGE = "min-w-8 max-w-[140px] truncate rounded px-2 py-0.5 text-xs leading-4";

/**
 * Where a piece of work belongs: client (orange), project (blue) and task (grey). Always one line;
 * long names shorten, with the full name on hover.
 * @param {WorkContext & { className?: string }} props
 */
export default function ContextBadges({ client, project, task, className }) {
  if (!client && !project && !task) return null;
  return (
    <span className={cx("flex min-w-0 items-center gap-1 overflow-hidden", className)}>
      {client && (
        <span title={client.name} className={cx(BADGE, "badge-client shrink-0 font-medium")}>
          {client.name}
        </span>
      )}
      {project && (
        <span title={project.name} className={cx(BADGE, "badge-project font-normal")}>
          {project.name}
        </span>
      )}
      {task && (
        <span title={task.name} className={cx(BADGE, "badge-task font-normal")}>
          {task.name}
        </span>
      )}
    </span>
  );
}

/** ContextBadges for an item already in the store. */
export function ItemContext({ id, className }) {
  const { allIndex } = useStore(); // archived places still name old time
  return <ContextBadges {...contextOf(allIndex, id)} className={className} />;
}
