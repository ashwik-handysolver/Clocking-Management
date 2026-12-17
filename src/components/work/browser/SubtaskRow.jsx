import { dueInfo, formatHours } from "../../../lib/time";
import { assigneesOf, isDone, runningEntryOf, statusChoices } from "../../../store/model";
import { canChangeStatus } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { DoneName, DonePop } from "../../motion";
import { AvatarStack, PillSelect, STATUS_STYLE, cx } from "../../ui";
import { ClockButton, RunningClock } from "../ClockCard";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";

const DUE_TONE = { danger: "font-semibold text-red-600", warning: "font-semibold text-amber-600", default: "text-stone-500", muted: "text-stone-400" };

/** A status pill that can be changed by whoever is allowed to. */
export function StatusPill({ item }) {
  const { actions, me } = useStore();
  return (
    <DonePop item={item}>
      <PillSelect
        label="Status"
        readOnly={!canChangeStatus(me, item)}
        value={item.status}
        options={statusChoices(item.status)}
        styleFor={(s) => STATUS_STYLE[s]?.pill}
        onChange={(status) => actions.updateItem(item.id, { status })}
      />
    </DonePop>
  );
}

/** One subtask in column 3: name, people and due date, then status, time, Clock in / Stop and the menu.
 * `context`: also say which project and task it's in (lists that mix them). */
export default function SubtaskRow({ subtask, seconds, flash, context = false }) {
  const { memberById, entries, me } = useStore();
  const menu = useWorkActions(subtask);
  const people = assigneesOf(subtask).map((id) => memberById.get(id)).filter(Boolean);
  const due = subtask.due ? dueInfo(subtask.due, isDone(subtask)) : null;
  const running = runningEntryOf(entries, me.id);
  const onThis = running?.subtaskId === subtask.id;

  return (
    <li
      data-row
      data-item-id={subtask.id}
      tabIndex={0}
      aria-label={subtask.name}
      className={cx(
        "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 transition-colors duration-500 focus-visible:outline-offset-[-2px] @xl/pane:flex-nowrap",
        flash ? "bg-indigo-50 dark:bg-indigo-400/10" : onThis ? "bg-accent/5" : "hover:bg-stone-50",
      )}
    >
      <div className="min-w-0 flex-1 basis-full @xl/pane:basis-0">
        <p title={subtask.name} className={cx("truncate text-sm font-semibold text-stone-900", isDone(subtask) && "!text-stone-400")}>
          <DoneName item={subtask}>{subtask.name}</DoneName>
        </p>
        {/* One line under the name, so rows stay short */}
        {(context || due) && (
          <p className="mt-1 flex min-w-0 items-center gap-2">
            {context && <ItemContext id={subtask.id} className="[&>:first-child]:hidden" />}
            {due && <span className={cx("shrink-0 text-[11px]", DUE_TONE[due.tone])}>{due.label}</span>}
          </p>
        )}
      </div>
      {/* Fixed widths, so people and status line up from row to row */}
      <span title={people.map((m) => m.name).join(", ")} className="flex shrink-0 @xl/pane:w-16 @xl/pane:justify-end">
        <AvatarStack members={people} max={3} size="xs" />
      </span>
      <span className="shrink-0 @xl/pane:w-28">
        <StatusPill item={subtask} />
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2 @xl/pane:ml-0">
        <span className="w-16 text-right whitespace-nowrap">
          {onThis ? <RunningClock entry={running} className="text-xs font-bold text-accent" /> : <span className="tabular-nums text-xs text-stone-500">{formatHours(seconds)}</span>}
        </span>
        <ClockButton subtask={subtask} labelled />
        <ItemMenu actions={menu} />
      </span>
    </li>
  );
}
