import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { openItem } from "../../../lib/router";
import { createdLabel, dueInfo, formatHours, shortDate, startOfDay } from "../../../lib/time";
import { assigneesOf, isDone } from "../../../store/model";
import { canCreate } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import QuickAdd from "../../quickadd/QuickAdd";
import { Segmented } from "../../admin/AdminPage";
import { RichDescription } from "../../Attachments";
import { Empty, KpiTile, MiniBar } from "../../kit";
import { DoneName } from "../../motion";
import { AvatarStack, Card, cx } from "../../ui";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";
import { secondsBetween } from "../dashboard/metrics";
import SubtaskRow, { StatusPill } from "./SubtaskRow";

/** @typedef {"to" | "by" | "all" | "done"} SubtaskTab */

const EMPTY = { to: "No open subtasks assigned to you", by: "No open subtasks assigned by you", all: "No open subtasks", done: "No completed subtasks yet" };

/** Which tab a subtask is listed under, for the signed-in person. */
const tabOf = (sub, meId) => (isDone(sub) ? "done" : assigneesOf(sub).includes(meId) ? "to" : sub.assignedBy === meId ? "by" : "all");

/** One task and its subtasks, ready to clock in. Mounted fresh for each task. */
export default function TaskPane({ task, focusId, seconds, timed, now }) {
  const { index, me, memberById } = useStore();
  const subtasks = index.childrenOf(task.id);
  const focused = focusId ? index.get(focusId) : null;
  // Opens on your own work when there is some, otherwise on everything.
  const [tab, setTab] = useState(() => /** @type {SubtaskTab} */ (focused ? tabOf(focused, me.id) : subtasks.some((s) => tabOf(s, me.id) === "to") ? "to" : "all"));
  const [flashId, setFlashId] = useState(null);
  const [adding, setAdding] = useState(false);
  const list = useRef(null);
  const goUp = () => openItem(task.parentId);
  const menu = useWorkActions(task, { afterDelete: goUp });
  const project = index.get(task.parentId);

  // A subtask opened by link: show its tab, scroll to it, highlight it briefly.
  useEffect(() => {
    if (!focused) return;
    setTab(tabOf(focused, me.id));
    setFlashId(focusId);
    const scroll = setTimeout(() => list.current?.querySelector(`[data-item-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: "nearest" }), 80);
    const off = setTimeout(() => setFlashId(null), 2400);
    return () => (clearTimeout(scroll), clearTimeout(off));
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  const doneCount = subtasks.filter(isDone).length;
  const shown = subtasks.filter((s) =>
    tab === "done" ? isDone(s) : !isDone(s) && (tab === "all" || (tab === "by" ? s.assignedBy === me.id : assigneesOf(s).includes(me.id))),
  );
  const people = [...new Set(subtasks.flatMap(assigneesOf))].map((id) => memberById.get(id)).filter(Boolean);
  const ids = new Set(subtasks.map((s) => s.id));
  const here = timed.filter((e) => ids.has(e.subtaskId));
  const creator = memberById.get(task.createdBy)?.name;
  const due = task.due ? dueInfo(task.due, isDone(task)) : null;

  return (
    <Card className="@container/pane animate-page-in overflow-clip">
      {adding && <QuickAdd contextId={task.id} onClose={() => setAdding(false)} />}
      <header className="space-y-3 px-5 pt-4 pb-4">
        <button type="button" onClick={goUp} className="-ml-1 inline-flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-xs font-medium text-stone-500 transition-colors hover:text-stone-900">
          <ArrowLeft className="size-3.5 shrink-0" />
          <span className="truncate">{project?.name ?? "Back"}</span>
        </button>
        <div className="flex items-start gap-2">
          <h2 className={cx("min-w-0 flex-1 text-[15px] leading-snug font-semibold break-words text-stone-900", isDone(task) && "!text-stone-500")}>
            <DoneName item={task}>{task.name}</DoneName>
          </h2>
          <ItemMenu actions={menu} className="-mt-1" />
        </div>
        {task.createdAt && <p className="text-xs text-stone-500">{createdLabel(task.createdAt, creator)}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <StatusPill item={task} />
          <ItemContext id={task.id} className="min-w-0 flex-1" />
          {people.length > 0 && (
            <span title={people.map((m) => m.name).join(", ")} className="ml-auto">
              <AvatarStack members={people} max={4} size="xs" />
            </span>
          )}
        </div>
      </header>

      <section aria-label="Numbers" className="space-y-3 border-t border-[var(--line)] px-5 py-4">
        <div className="grid grid-cols-2 gap-2 @lg/pane:grid-cols-4">
          <KpiTile size="sm" label="Today" value={formatHours(secondsBetween(here, startOfDay(now), now + 1, now))} />
          <KpiTile size="sm" label="Total" value={formatHours(seconds.get(task.id) ?? 0)} />
          <KpiTile size="sm" label="Done" value={`${doneCount} / ${subtasks.length}`} />
          <KpiTile size="sm" label="Due" value={task.due ? shortDate(task.due) : "—"} tone={due?.tone === "danger" ? "text-rose-700 dark:text-rose-300" : undefined} />
        </div>
        {subtasks.length > 0 && <MiniBar value={doneCount / subtasks.length} tone="bg-teal-500" label={`${doneCount} of ${subtasks.length} subtasks done`} className="h-1.5" />}
      </section>

      {task.description && <RichDescription text={task.description} className="border-t border-[var(--line)] px-5 py-4 text-sm leading-relaxed text-stone-600" />}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] px-5 py-3">
        {subtasks.length > 0 ? (
          <Segmented
            size="sm"
            label="Subtasks"
            value={tab}
            onChange={setTab}
            options={[
              ["to", "Assigned to me"],
              ["by", "Assigned by me"],
              ["all", "All"],
              ["done", doneCount ? `Completed · ${doneCount}` : "Completed"],
            ]}
          />
        ) : (
          <span className="text-xs font-medium text-stone-600">Subtasks</span>
        )}
        {canCreate(me, "subtask") && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-stone-600 ring-1 ring-stone-900/10 transition-colors ring-inset hover:bg-indigo-500/10 hover:text-indigo-700 dark:ring-white/10 dark:hover:text-indigo-300"
          >
            <Plus className="size-3.5" /> New subtask
          </button>
        )}
      </div>

      {shown.length ? (
        <ul ref={list} className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
          {shown.map((s) => (
            <SubtaskRow key={s.id} subtask={s} seconds={seconds.get(s.id) ?? 0} flash={flashId === s.id} />
          ))}
        </ul>
      ) : (
        <Empty className="border-t border-[var(--line)]" title={subtasks.length ? EMPTY[tab] : "No subtasks yet"} />
      )}
    </Card>
  );
}
