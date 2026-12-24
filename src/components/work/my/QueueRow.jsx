import { createdLabel, dueInfo, formatHours } from "../../../lib/time";
import { assigneesOf, isDone } from "../../../store/model";
import { creatorOf } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { MiniBar, useProjectColorMap } from "../../kit";
import { DoneName } from "../../motion";
import { AvatarStack, cx } from "../../ui";
import { ROW_ON } from "../browser/ClientsColumn";
import { StatusPill } from "../browser/SubtaskRow";
import { ClockButton } from "../ClockCard";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";

const DUE_TONE = { danger: "text-red-600", warning: "text-amber-700 dark:text-amber-300", default: "text-stone-500", muted: "text-stone-400" };

/**
 * One subtask in the queue: play · name and where it belongs · this week's share · time · status · ⋯ (on hover).
 * `byMe`: handed out to others, so their faces replace the play button. `week`: 0–1 of the busiest row this week.
 */
export default function QueueRow({ sub, byMe, secs, week, weekSecs, selected, onSelect }) {
  const { memberById } = useStore();
  const colors = useProjectColorMap();
  const menu = useWorkActions(sub);
  const people = assigneesOf(sub).map((id) => memberById.get(id)).filter(Boolean);
  const due = dueInfo(sub.due, isDone(sub));
  const project = colors.projectOf(sub.id);
  return (
    <li
      data-queue-row
      data-id={sub.id}
      role="button"
      tabIndex={0}
      aria-current={selected || undefined}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") onSelect();
        // Space starts (or stops) the timer on the focused row
        if (e.key === " ") {
          e.preventDefault();
          e.currentTarget.querySelector("[data-clock]")?.click();
        }
      }}
      className={cx(
        "row-hover relative flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 transition-colors focus-visible:outline-offset-[-2px] @xl/queue:flex-nowrap",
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
        <p title={sub.name} className={cx("truncate text-[13px] font-semibold text-stone-900", isDone(sub) && "!text-stone-500")}>
          <DoneName item={sub}>{sub.name}</DoneName>
        </p>
        <ItemContext id={sub.id} className="mt-0.5" />
        {sub.createdAt && <p className="truncate text-[11px] text-stone-400">{createdLabel(sub.createdAt, memberById.get(creatorOf(sub))?.name)}</p>}
      </div>
      <div className="ml-11 flex basis-full items-center gap-3 text-xs @xl/queue:ml-0 @xl/queue:basis-auto">
        {sub.due && <span className={cx("font-medium whitespace-nowrap", DUE_TONE[due.tone])}>{due.label}</span>}
        {!isDone(sub) && (
          <MiniBar
            value={week}
            color={colors.colorOf(project?.id)}
            label={`This week: ${formatHours(weekSecs)}`}
            className="hidden w-10 shrink-0 @2xl/queue:block"
          />
        )}
        <span className="tabular-nums whitespace-nowrap text-stone-500 @xl/queue:w-16 @xl/queue:text-right">{secs > 0 ? formatHours(secs) : "—"}</span>
        <span className="flex @xl/queue:w-28">
          <StatusPill item={sub} />
        </span>
        <ItemMenu actions={menu} />
      </div>
    </li>
  );
}
