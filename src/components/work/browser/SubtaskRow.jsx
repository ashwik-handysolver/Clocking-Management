import { createdLabel, dueInfo, formatHours } from "../../../lib/time";
import { assigneesOf, isDone, runningEntryOf, statusChoices } from "../../../store/model";
import { canChangeStatus, creatorOf } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { DoneName, DonePop } from "../../motion";
import { AvatarStack, PillSelect, STATUS_STYLE, cx } from "../../ui";
import { ClockButton, RunningClock } from "../ClockCard";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";
import { ROW_HOVER } from "./ClientsColumn";

const DUE_TONE = { danger: "font-medium text-red-600", warning: "font-medium text-amber-700 dark:text-amber-300", default: "text-stone-500", muted: "text-stone-400" };

/** A status pill that can be changed by whoever is allowed to. */
export function StatusPill({ item }) {
  const { actions, me } = useStore();
  return (
    <DonePop item={item}>
      <PillSelect
        label="Status"
        readOnly={!canChangeStatus(me, item)}
        value={item.status || "To do"}
        options={statusChoices(item.status || "To do")}
        styleFor={(s) => STATUS_STYLE[s]?.pill}
        dotFor={(s) => STATUS_STYLE[s]?.dot}
        onChange={(status) => actions.updateItem(item.id, { status })}
      />
    </DonePop>
  );
}

/**
 * One subtask, the same shape as a My work row: play · name and where it belongs · people · time · status · ⋯ (on hover).
 * `context`: also say which project and task it's in (lists that mix them).
 */
export default function SubtaskRow({ subtask, seconds, flash, context = false }) {
  const { memberById, entries, me } = useStore();
  const menu = useWorkActions(subtask);
  const people = assigneesOf(subtask).map((id) => memberById.get(id)).filter(Boolean);
  const due = subtask.due ? dueInfo(subtask.due, isDone(subtask)) : null;
  const running = runningEntryOf(entries, me.id);
  const onThis = running?.subtaskId === subtask.id;
  const created = subtask.createdAt ? createdLabel(subtask.createdAt, memberById.get(creatorOf(subtask))?.name) : null;

  return (
    <li
      data-row
      data-item-id={subtask.id}
      tabIndex={0}
      aria-label={subtask.name}
      onKeyDown={(e) => {
        // Space starts (or stops) the timer on the focused row
        if (e.key !== " " || e.target !== e.currentTarget) return;
        e.preventDefault();
        e.currentTarget.querySelector("[data-clock]")?.click();
      }}
      className={cx(
        "row-hover flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 transition-colors duration-500 focus-visible:outline-offset-[-2px] @xl/pane:flex-nowrap",
        flash ? "bg-indigo-50 dark:bg-indigo-400/10" : onThis ? "bg-accent/5" : ROW_HOVER,
      )}
    >
      <ClockButton subtask={subtask} />
      <div className="min-w-0 flex-1 basis-0">
        <p title={subtask.name} className={cx("truncate text-[13px] font-semibold text-stone-900", isDone(subtask) && "!text-stone-500")}>
          <DoneName item={subtask}>{subtask.name}</DoneName>
        </p>
        {/* One line under the name, so rows stay short */}
        {(context || due || created) && (
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
            {context && <ItemContext id={subtask.id} hide={["client"]} />}
            {context && due && (
              <span aria-hidden="true" className="text-stone-300">
                ·
              </span>
            )}
            {due && <span className={cx("shrink-0 whitespace-nowrap", DUE_TONE[due.tone])}>{due.label}</span>}
            {created && (context || due) && (
              <span aria-hidden="true" className="text-stone-300">
                ·
              </span>
            )}
            {created && (
              <span title={created} className="min-w-0 truncate text-stone-400">
                {created}
              </span>
            )}
          </p>
        )}
      </div>
      {/* Fixed widths, so people, time and status line up from row to row */}
      <span className="ml-11 flex basis-full items-center gap-3 @xl/pane:ml-0 @xl/pane:basis-auto">
        <span title={people.map((m) => m.name).join(", ")} className="flex shrink-0 @xl/pane:w-16 @xl/pane:justify-end">
          <AvatarStack members={people} max={3} size="xs" />
        </span>
        <span className="w-16 shrink-0 text-right whitespace-nowrap">
          {onThis ? <RunningClock entry={running} className="text-xs font-semibold text-accent" /> : <span className="tabular-nums text-xs text-stone-500">{seconds > 0 ? formatHours(seconds) : "—"}</span>}
        </span>
        <span className="flex shrink-0 @xl/pane:w-28">
          <StatusPill item={subtask} />
        </span>
        <ItemMenu actions={menu} />
      </span>
    </li>
  );
}
