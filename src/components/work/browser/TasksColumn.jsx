import { useEffect, useRef, useState } from "react";
import { Archive, ChevronRight, KeyRound, Pencil, Trash } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { dueInfo, formatHours, todayKey } from "../../../lib/time";
import { BILLING_LABEL, descendants, isDone, TYPE_LABEL } from "../../../store/model";
import { canArchive, canCreate, canDeleteItem, canEditDetails, isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import ClientAccessDialog from "../../admin/ClientAccessDialog";
import { useDialogs } from "../../dialogs";
import { CardHead, Empty, LiveDot, MiniBar, Pill, ProjectDot, useProjectColorMap } from "../../kit";
import { DoneName } from "../../motion";
import { ADD_HINT, Button, Card, StatusDot, cx } from "../../ui";
import ItemMenu from "../ItemMenu";
import { useDeleteItem } from "../useDeleteItem";
import { ROW, ROW_HOVER, ROW_ON } from "./ClientsColumn";
import { NO_FILTERS, TaskFilterBar, filtersOn, taskPasses } from "./filters";
import PaceAverages from "../PaceAverages";

/** Edit, client access, archive and delete for a client or project (the admin's). */
export function usePlaceActions(item) {
  const { me, index, teamEntries, actions } = useStore();
  const { openItemForm, confirm, toast } = useDialogs();
  const askDelete = useDeleteItem();
  const [accessOpen, setAccessOpen] = useState(false);
  const goUp = () => (item.parentId ? openItem(item.parentId) : navigate("work"));
  const ids = new Set(descendants(index, item.id).map((x) => x.id));
  const hasTime = teamEntries.some((e) => ids.has(e.subtaskId));
  const archive = () =>
    confirm({
      title: `Archive ${TYPE_LABEL[item.type].toLowerCase()}?`,
      message: `“${item.name}” and everything in it will be hidden from the team. Its time stays in timesheets and invoices. Restore it any time from Archive.`,
      confirmLabel: "Archive",
      onConfirm: () => {
        actions.archiveItem(item.id);
        goUp();
        toast(`${TYPE_LABEL[item.type]} archived`);
      },
    });
  return {
    menu: [
      { icon: Pencil, label: "Edit", onClick: () => openItemForm({ id: item.id }), hidden: !(canCreate(me, item.type) && canEditDetails(me, item)) },
      { icon: KeyRound, label: "Client access", onClick: () => setAccessOpen(true), hidden: !(item.type === "client" && isAdmin(me)) },
      { icon: Archive, label: "Archive", onClick: archive, hidden: !canArchive(me, item) },
      { icon: Trash, label: "Delete", danger: true, onClick: () => askDelete(item, { after: goUp }), hidden: canArchive(me, item) || !canDeleteItem(me, item, hasTime) },
    ],
    dialog: accessOpen && <ClientAccessDialog client={item} onClose={() => setAccessOpen(false)} />,
  };
}

/**
 * The client's projects, each opening onto its tasks, with the task filters in the card head.
 * Hours are the period's; the bar beside them compares the projects.
 */
export default function ProjectsCard({ client, projectId, seconds, live, filters, onFilters, pace }) {
  const { index, me, state } = useStore();
  const colors = useProjectColorMap();
  const today = todayKey();
  const list = useRef(null);
  const projects = index.childrenOf(client.id);
  const filtering = filtersOn(filters);
  // Few projects: all open. Otherwise the one in the address, and whatever you open.
  const [open, setOpen] = useState(() => new Set(projects.length <= 3 ? projects.map((p) => p.id) : projectId ? [projectId] : []));
  useEffect(() => {
    if (projectId) setOpen((s) => (s.has(projectId) ? s : new Set([...s, projectId])));
  }, [projectId]);

  const groups = projects.map((p) => ({ project: p, tasks: index.childrenOf(p.id).filter((t) => taskPasses(index, t, filters, me.id, today)) }));
  const shown = filtering ? groups.filter((g) => g.tasks.length || g.project.id === projectId) : groups;
  const top = Math.max(1, ...projects.map((p) => seconds.get(p.id) ?? 0));
  // Billing is marked only where it's the exception for this client.
  const tasks = groups.flatMap((g) => index.childrenOf(g.project.id));
  const usual = tasks.filter((t) => (t.billing ?? "billable") === "billable").length * 2 >= tasks.length ? "billable" : "non-billable";

  // A project opened by link: bring it into view.
  useEffect(() => {
    if (projectId) list.current?.querySelector(`[data-place="${CSS.escape(projectId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [projectId]);

  const toggle = (p) => {
    const willOpen = !open.has(p.id);
    setOpen((s) => {
      const n = new Set(s);
      if (willOpen) n.add(p.id);
      else n.delete(p.id);
      return n;
    });
    if (p.id !== projectId) openItem(p.id);
  };

  return (
    <Card className="overflow-clip">
      <CardHead className="mb-0 px-5 pt-5 pb-4" title="Projects" sub={`${projects.length} ${projects.length === 1 ? "project" : "projects"} · ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`}>
        {projects.length > 0 && <TaskFilterBar filters={filters} onChange={onFilters} members={state.members.filter((m) => !m.removedAt)} />}
      </CardHead>

      <div ref={list} className="border-t border-[var(--line)]">
        {shown.map(({ project, tasks: rows }) => {
          const expanded = filtering || open.has(project.id);
          const secs = seconds.get(project.id) ?? 0;
          const all = index.childrenOf(project.id);
          const openCount = all.filter((t) => !isDone(t)).length;
          return (
            <section key={project.id} aria-label={project.name} className="border-b border-[var(--line)] last:border-b-0">
              <ProjectRow
                project={project}
                on={project.id === projectId}
                expanded={expanded}
                onToggle={() => toggle(project)}
                color={colors.colorOf(project.id)}
                meta={`${all.length} ${all.length === 1 ? "task" : "tasks"}${openCount ? ` · ${openCount} open` : ""}`}
                seconds={secs}
                share={secs / top}
                live={live.has(project.id)}
              />
              {expanded && pace && (
                <div className="border-t border-[var(--line)] px-5 py-3" title="This project's billable time per working day, against what the client still needs">
                  <PaceAverages stats={pace.stats} projectAverage={pace.projects.get(project.id) ?? null} className="max-w-xl" />
                </div>
              )}
              {expanded && (
                <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)] bg-stone-900/[0.015] dark:bg-white/[0.015]">
                  {rows.map((t) => (
                    <TaskRow key={t.id} task={t} seconds={seconds.get(t.id) ?? 0} live={live.has(t.id)} subtasks={index.childrenOf(t.id)} billing={(t.billing ?? "billable") !== usual} />
                  ))}
                  {!rows.length && <li className="py-3 pl-14 text-xs text-stone-500">No tasks</li>}
                </ul>
              )}
            </section>
          );
        })}
        {!projects.length ? (
          <Empty title="No projects yet">{isAdmin(me) ? ADD_HINT : undefined}</Empty>
        ) : (
          !shown.length && (
            <Empty
              title="No matches"
              action={
                <Button size="sm" onClick={() => onFilters(NO_FILTERS)}>
                  Clear filters
                </Button>
              }
            />
          )
        )}
      </div>
    </Card>
  );
}

function ProjectRow({ project, on, expanded, onToggle, color, meta, seconds, share, live }) {
  const { menu } = usePlaceActions(project);
  return (
    <div data-place={project.id} className={cx("row-hover relative flex items-center", on && ROW_ON)}>
      <button
        type="button"
        data-row
        aria-current={on}
        aria-expanded={expanded}
        onClick={onToggle}
        title={project.description || undefined}
        className={cx(ROW, "flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pr-2 pl-4", !on && ROW_HOVER)}
      >
        <ChevronRight className={cx("size-4 shrink-0 text-stone-400 transition-transform duration-150", expanded && "rotate-90")} />
        <ProjectDot color={color} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-stone-900">{project.name}</span>
            {live && <LiveDot className="scale-75" />}
          </span>
          <span className="block text-xs text-stone-500">{meta}</span>
        </span>
        <MiniBar value={share} color={color} label={`${formatHours(seconds)} this period`} className="hidden w-16 shrink-0 sm:block" />
        <span className="w-16 shrink-0 text-right text-xs tabular-nums text-stone-600">{formatHours(seconds)}</span>
      </button>
      <ItemMenu actions={menu} label="Project actions" className="pr-3" />
    </div>
  );
}

function TaskRow({ task, seconds, live, subtasks, billing }) {
  const due = task.due ? dueInfo(task.due, isDone(task)) : null;
  const done = subtasks.filter(isDone).length;
  return (
    <li>
      <button
        type="button"
        data-row
        data-item-id={task.id}
        data-place={task.id}
        onClick={() => openItem(task.id)}
        className={cx(ROW, "flex min-h-12 items-center gap-3 py-2 pr-5 pl-[52px]", ROW_HOVER)}
      >
        <StatusDot status={task.status} />
        <span className="min-w-0 flex-1">
          <span title={task.name} className={cx("block truncate text-[13px] font-medium text-stone-800", isDone(task) && "!text-stone-500")}>
            <DoneName item={task}>{task.name}</DoneName>
          </span>
          {(due || subtasks.length > 0) && (
            <span className="flex gap-1.5 text-xs text-stone-500">
              {subtasks.length > 0 && (
                <span className="tabular-nums">
                  {done}/{subtasks.length} done
                </span>
              )}
              {due && subtasks.length > 0 && <span aria-hidden="true">·</span>}
              {due && <span className={due.tone === "danger" ? "font-medium text-red-600" : due.tone === "warning" ? "text-amber-700 dark:text-amber-300" : undefined}>{due.label}</span>}
            </span>
          )}
        </span>
        {billing && <Pill>{BILLING_LABEL[task.billing ?? "billable"]}</Pill>}
        {live && <LiveDot className="scale-75" />}
        <span className="w-16 shrink-0 text-right text-xs tabular-nums text-stone-600">{formatHours(seconds)}</span>
      </button>
    </li>
  );
}
