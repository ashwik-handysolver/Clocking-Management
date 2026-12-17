import { ancestry } from "../../store/model";
import { useStore } from "../../store/store";
import { ProjectDot, useProjectColorMap } from "../kit";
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

/**
 * Where a piece of work belongs, as one muted line: Client · ● Project · Task (the dot in the project's
 * colour). Only the last part shortens; every part has its full name on hover. Spans only: it sits inside buttons too.
 * @param {WorkContext & { color?: string, className?: string }} props
 */
export default function ContextBadges({ client, project, task, color, className }) {
  const parts = [
    client && { key: "client", name: client.name },
    project && { key: "project", name: project.name, dot: color },
    task && { key: "task", name: task.name },
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <span className={cx("flex min-w-0 items-center gap-1.5 overflow-hidden text-xs text-stone-500", className)}>
      {parts.map((p, i) => (
        <span key={p.key} title={p.name} className={cx("flex items-center gap-1.5", i === parts.length - 1 ? "min-w-0" : "shrink-0")}>
          {i > 0 && (
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
          )}
          {p.dot && <ProjectDot color={p.dot} />}
          <span className={cx(i === parts.length - 1 ? "truncate" : "max-w-[160px] truncate")}>{p.name}</span>
        </span>
      ))}
    </span>
  );
}

/** ContextBadges for an item already in the store. `hide`: parts to leave out (e.g. "client" where the page names it). */
export function ItemContext({ id, hide = [], className }) {
  const { allIndex } = useStore(); // archived places still name old time
  const colors = useProjectColorMap();
  const ctx = contextOf(allIndex, id);
  for (const k of hide) delete ctx[k];
  return <ContextBadges {...ctx} color={ctx.project && colors.colorOf(ctx.project.id)} className={className} />;
}
