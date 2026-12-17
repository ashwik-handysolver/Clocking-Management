import { dueInfo, formatHours } from "../../../lib/time";
import { assigneesOf, isDone } from "../../../store/model";
import { useStore } from "../../../store/store";
import { DoneName } from "../../motion";
import { AvatarStack, cx } from "../../ui";
import { ROW_ON } from "../browser/ClientsColumn";
import { StatusPill } from "../browser/SubtaskRow";
import { ClockButton } from "../ClockCard";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";

const DUE_TONE = { danger: "text-red-600", warning: "text-amber-600", default: "text-stone-500", muted: "text-stone-400" };

/** One subtask in the queue. `byMe`: handed out to others, so their faces replace the clock button. */
export default function QueueRow({ sub, byMe, secs, selected, onSelect }) {
  const { memberById } = useStore();
  const menu = useWorkActions(sub);
  const people = assigneesOf(sub).map((id) => memberById.get(id)).filter(Boolean);
  const due = dueInfo(sub.due, isDone(sub));
  return (
    <li
      data-queue-row
      data-id={sub.id}
      role="button"
      tabIndex={0}
      aria-current={selected || undefined}
      onClick={onSelect}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onSelect()}
      className={cx(
        "relative flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 transition-colors focus-visible:outline-offset-[-2px] @xl/queue:flex-nowrap",
        selected ? ROW_ON : "hover:bg-stone-900/[0.03] dark:hover:bg-white/5",
      )}
    >
      {byMe ? (
        <span title={`Assigned to ${people.map((m) => m.name).join(", ")}`} className="flex w-8 shrink-0 justify-center">
          <AvatarStack members={people} max={2} size="xs" />
        </span>
      ) : (
        <ClockButton subtask={sub} />
      )}
      <div className="min-w-0 flex-1">
        <p title={sub.name} className={cx("truncate text-sm font-semibold text-stone-900", isDone(sub) && "!text-stone-400")}>
          <DoneName item={sub}>{sub.name}</DoneName>
        </p>
        <ItemContext id={sub.id} className="mt-1" />
      </div>
      <div className="ml-11 flex basis-full items-center gap-3 text-xs @xl/queue:ml-0 @xl/queue:basis-auto">
        {sub.due && <span className={cx("font-medium whitespace-nowrap", DUE_TONE[due.tone])}>{due.label}</span>}
        <span className="tabular-nums whitespace-nowrap text-stone-500 @xl/queue:w-16 @xl/queue:text-right">{secs > 0 ? formatHours(secs) : ""}</span>
        <span className="flex @xl/queue:w-28">
          <StatusPill item={sub} />
        </span>
        <ItemMenu actions={menu} />
      </div>
    </li>
  );
}
