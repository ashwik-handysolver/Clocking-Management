import { useEffect, useRef, useState } from "react";
import { Archive, ArrowLeft, Folder, KeyRound, ListChecks, Mail, Pencil, SearchX, Trash, UserRound } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { dueInfo, formatHours, todayKey } from "../../../lib/time";
import { BILLING_LABEL, descendants, isDone, TYPE_LABEL } from "../../../store/model";
import { canArchive, canCreate, canDeleteItem, canEditDetails, isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import ClientAccessDialog from "../../admin/ClientAccessDialog";
import { RichDescription } from "../../Attachments";
import { useDialogs } from "../../dialogs";
import { DoneName } from "../../motion";
import { ADD_HINT, Button, EmptyState, StatusIcon, cx } from "../../ui";
import ItemMenu from "../ItemMenu";
import { useDeleteItem } from "../useDeleteItem";
import { ROW, ROW_ON } from "./ClientsColumn";
import { NO_FILTERS, TaskFilterBar, filtersOn, taskPasses } from "./filters";

/** Edit, client access, archive and delete for a client or project (the admin's). */
function usePlaceActions(item) {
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

/** Column 2: the client's projects as headings, with their tasks beneath. */
export default function TasksColumn({ client, projectId, taskId, seconds, live, filters, onFilters }) {
  const { index, me, state } = useStore();
  const { menu, dialog } = usePlaceActions(client);
  const today = todayKey();
  const scroller = useRef(null);
  const projects = index.childrenOf(client.id);
  // The open task stays listed whatever the filters say.
  const groups = projects.map((p) => ({
    project: p,
    tasks: index.childrenOf(p.id).filter((t) => t.id === taskId || taskPasses(index, t, filters, me.id, today)),
  }));
  const filtering = filtersOn(filters);
  const shown = filtering ? groups.filter((g) => g.tasks.length || g.project.id === projectId) : groups;

  // A project or task opened by link: bring it into view.
  useEffect(() => {
    const id = taskId ?? projectId;
    if (id) scroller.current?.querySelector(`[data-place="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [taskId, projectId]);

  return (
    <>
      {dialog}
      <div className="shrink-0 space-y-2.5 border-b border-stone-200/60 p-3">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" iconOnly icon={ArrowLeft} aria-label="Back" title="Back" onClick={() => navigate("work")} className="@3xl/browser:hidden" />
          <div className="min-w-0 flex-1 pl-1">
            <h1 title={client.name} className="truncate text-sm font-semibold text-stone-900">{client.name}</h1>
            {(client.contactName || client.contactEmail) && (
              <p className="flex items-center gap-2.5 text-xs text-stone-500">
                {client.contactName && client.contactName !== client.name && (
                  <span className="flex min-w-0 items-center gap-1">
                    <UserRound className="size-3 shrink-0 text-stone-400" />
                    <span className="truncate">{client.contactName}</span>
                  </span>
                )}
                {client.contactEmail && (
                  <a href={`mailto:${client.contactEmail}`} title={client.contactEmail} className="flex min-w-0 items-center gap-1 hover:text-indigo-700 dark:hover:text-indigo-300">
                    <Mail className="size-3 shrink-0 text-stone-400" />
                    <span className="truncate">{client.contactEmail}</span>
                  </a>
                )}
              </p>
            )}
          </div>
          <ItemMenu actions={menu} label="Client actions" />
        </div>
        {projects.length > 0 && <TaskFilterBar filters={filters} onChange={onFilters} members={state.members.filter((m) => !m.removedAt)} />}
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pb-3 scrollbar-thin" data-lenis-prevent>
        {client.description && <RichDescription text={client.description} className="px-4 pt-3 text-xs leading-relaxed text-stone-500" />}
        {shown.map(({ project, tasks }) => (
          <section key={project.id} aria-label={project.name}>
            <ProjectHeading project={project} on={project.id === projectId} seconds={seconds.get(project.id) ?? 0} />
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} on={t.id === taskId} seconds={seconds.get(t.id) ?? 0} live={live.has(t.id)} subtasks={index.childrenOf(t.id)} />
            ))}
            {!tasks.length && <p className="px-4 py-1.5 text-xs text-stone-400">No tasks</p>}
          </section>
        ))}
        {!projects.length ? (
          <EmptyState icon={Folder} title="No projects yet" text={isAdmin(me) ? ADD_HINT : undefined} />
        ) : (
          !shown.length && (
            <EmptyState
              icon={SearchX}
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
    </>
  );
}

function ProjectHeading({ project, on, seconds }) {
  const { menu } = usePlaceActions(project);
  return (
    <div data-place={project.id} className="sticky top-0 z-[1] flex h-9 items-center gap-2 bg-surface pr-3 pl-4">
      <h2 className={cx("min-w-0 flex-1 truncate text-xs font-semibold tracking-wider uppercase", on ? "text-indigo-700 dark:text-indigo-300" : "text-stone-500")} title={[project.name, project.description].filter(Boolean).join("\n")}>
        {project.name}
      </h2>
      <span className="shrink-0 tabular-nums text-[11px] text-stone-400">{formatHours(seconds)}</span>
      <ItemMenu actions={menu} label="Project actions" className="-mr-1" />
    </div>
  );
}

function TaskRow({ task, on, seconds, live, subtasks }) {
  const due = task.due ? dueInfo(task.due, isDone(task)) : null;
  const done = subtasks.filter(isDone).length;
  const nonBillable = task.billing === "non-billable";
  return (
    <button
      type="button"
      data-row
      data-item-id={task.id}
      data-place={task.id}
      aria-current={on}
      onClick={() => openItem(task.id)}
      className={cx(ROW, "flex scroll-mt-9 items-center gap-2.5 px-4 py-2", on ? ROW_ON : "hover:bg-stone-50")}
    >
      <StatusIcon status={task.status} className="size-4" />
      <span className="min-w-0 flex-1">
        <span title={task.name} className={cx("block truncate text-sm", on ? "font-semibold text-stone-900" : "font-medium text-stone-700", isDone(task) && "!text-stone-400")}>
          <DoneName item={task}>{task.name}</DoneName>
        </span>
        {(due || nonBillable) && (
          <span className="flex gap-2 text-[11px] text-stone-400">
            {due && <span className={due.tone === "danger" ? "font-semibold text-red-600" : due.tone === "warning" ? "text-amber-600" : undefined}>{due.label}</span>}
            {nonBillable && <span>{BILLING_LABEL["non-billable"]}</span>}
          </span>
        )}
      </span>
      {live && <span title="Clocked in" className="size-1.5 shrink-0 animate-pulse-dot rounded-full bg-emerald-500" />}
      {subtasks.length > 0 && (
        <span title={`${done} of ${subtasks.length} subtasks done`} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-stone-200/60 px-1.5 tabular-nums text-[11px] leading-4 text-stone-600">
          <ListChecks className="size-3" />
          {subtasks.length}
        </span>
      )}
      <span className="w-14 shrink-0 text-right tabular-nums text-xs whitespace-nowrap text-stone-500">{formatHours(seconds)}</span>
    </button>
  );
}
