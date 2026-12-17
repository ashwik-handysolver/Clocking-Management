import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ListChecks, Plus } from "lucide-react";
import { openItem } from "../../../lib/router";
import { dueInfo, formatHours, shortDate, startOfDay } from "../../../lib/time";
import { assigneesOf, isDone } from "../../../store/model";
import { canCreate } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import QuickAdd from "../../quickadd/QuickAdd";
import { Segmented } from "../../admin/AdminPage";
import { RichDescription } from "../../Attachments";
import { DoneName } from "../../motion";
import { AvatarStack, Button, EmptyState, cx } from "../../ui";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";
import { secondsBetween } from "../dashboard/metrics";
import { Bar, MetricRow } from "./Metrics";
import SubtaskRow, { StatusPill } from "./SubtaskRow";

/** @typedef {"to" | "by" | "all" | "done"} SubtaskTab */

const EMPTY = { to: "No open subtasks assigned to you", by: "No open subtasks assigned by you", all: "No open subtasks", done: "No completed subtasks yet" };

/** Which tab a subtask is listed under, for the signed-in person. */
const tabOf = (sub, meId) => (isDone(sub) ? "done" : assigneesOf(sub).includes(meId) ? "to" : sub.assignedBy === meId ? "by" : "all");

/** Column 3: one task and its subtasks, ready to clock in. Mounted fresh for each task. */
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

  return (
    <div className="@container/pane flex min-h-0 flex-1 animate-page-in flex-col">
      {adding && <QuickAdd contextId={task.id} onClose={() => setAdding(false)} />}
      <header className="shrink-0 space-y-2.5 border-b border-stone-200/60 px-4 py-3">
        <div className="flex items-start gap-2">
          <Button size="sm" variant="ghost" iconOnly icon={ArrowLeft} aria-label="Back" title="Back" onClick={goUp} className="-ml-2 @3xl/browser:hidden" />
          <h1 title={creator && `Created by ${creator}`} className={cx("min-w-0 flex-1 pt-1 text-base leading-snug font-semibold tracking-tight break-words text-stone-900", isDone(task) && "!text-stone-400")}>
            <DoneName item={task}>{task.name}</DoneName>
          </h1>
          <ItemMenu actions={menu} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <ItemContext id={task.id} />
          <StatusPill item={task} />
          {people.length > 0 && (
            <span title={people.map((m) => m.name).join(", ")} className="ml-auto">
              <AvatarStack members={people} max={4} size="xs" />
            </span>
          )}
        </div>
      </header>
      <MetricRow
        className="shrink-0 border-b border-[var(--line)]"
        items={[
          { label: "Today", value: formatHours(secondsBetween(here, startOfDay(now), now + 1, now)) },
          { label: "Total", value: formatHours(seconds.get(task.id) ?? 0) },
          { label: "Done", value: `${doneCount} / ${subtasks.length}` },
          { label: "Due", value: task.due ? shortDate(task.due) : "—", tone: task.due && dueInfo(task.due, isDone(task)).tone === "danger" ? "text-red-600" : undefined },
        ]}
      />
      {subtasks.length > 0 && (
        <div className="shrink-0 border-b border-[var(--line)] px-4 py-2.5">
          <Bar pct={(doneCount / subtasks.length) * 100} label={`${doneCount} of ${subtasks.length} subtasks done`} />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin" data-lenis-prevent>
        {task.description && <RichDescription text={task.description} className="border-b border-stone-200/60 px-4 py-3 text-sm leading-relaxed text-stone-600" />}
        {subtasks.length > 0 && (
          <div className="overflow-x-auto px-4 py-3 whitespace-nowrap scrollbar-thin">
            <Segmented
              size="sm"
              label="Subtasks"
              value={tab}
              onChange={setTab}
              options={[
                ["to", "Assigned to me"],
                ["by", "Assigned by me"],
                ["all", "All"],
                ["done", doneCount ? `Completed (${doneCount})` : "Completed"],
              ]}
            />
          </div>
        )}
        {canCreate(me, "subtask") && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex w-full items-center gap-2 border-y border-dashed border-stone-200 px-4 py-2.5 text-left text-sm font-medium text-stone-500 transition-colors hover:bg-indigo-500/5 hover:text-indigo-700 focus-visible:outline-offset-[-2px] dark:hover:text-indigo-300"
          >
            <Plus className="size-4" /> New subtask
          </button>
        )}
        {shown.length ? (
          <ul ref={list} className="divide-y divide-[var(--line)]">
            {shown.map((s) => (
              <SubtaskRow key={s.id} subtask={s} seconds={seconds.get(s.id) ?? 0} flash={flashId === s.id} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={ListChecks} title={subtasks.length ? EMPTY[tab] : "No subtasks yet"} />
        )}
      </div>
    </div>
  );
}
