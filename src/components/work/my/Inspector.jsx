import { useState } from "react";
import { ArrowUpRight, Camera } from "lucide-react";
import { openItem } from "../../../lib/router";
import { addDays, createdLabel, dueInfo, formatDate, formatHours, formatTime, startOfDay, startOfWeek } from "../../../lib/time";
import { assigneesOf, isDone, runningEntryOf, sumSeconds } from "../../../store/model";
import { canWriteNote, creatorOf } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { RichDescription } from "../../Attachments";
import { KpiTile, SparkBars, useProjectColorMap } from "../../kit";
import Lightbox from "../../shots/Lightbox";
import Thumb, { SHOT_TILE } from "../../shots/Thumb";
import { AvatarStack, Button, cx } from "../../ui";
import { StatusPill } from "../browser/SubtaskRow";
import { ClockButton, RunningClock } from "../ClockCard";
import { ItemContext } from "../ContextBadges";
import ItemMenu, { useWorkActions } from "../ItemMenu";
import { secondsBetween } from "../dashboard/metrics";
import SessionNote from "./SessionNote";
import { useNotesAllowed } from "./useNotesAllowed";
import { useSubtaskShots } from "./useSubtaskShots";

const NOTES = 4;
const DUE_TONE = { danger: "font-medium text-red-600", warning: "font-medium text-amber-700 dark:text-amber-300", default: "text-stone-600", muted: "text-stone-500" };

function Block({ title, action, children }) {
  return (
    <section className="border-t border-[var(--line)] px-5 py-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-stone-500">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Everything about the picked subtask: time, people, latest screenshots and notes. */
export default function Inspector({ subtask, entries, now }) {
  const { memberById, me, entries: own } = useStore();
  const menu = useWorkActions(subtask);
  const colors = useProjectColorMap();
  const { shots, urls, all, loadAll, addUrls } = useSubtaskShots(subtask.id, entries);
  const [viewing, setViewing] = useState(null);

  const here = entries.filter((e) => e.subtaskId === subtask.id);
  const running = runningEntryOf(own, me.id);
  const onThis = running?.subtaskId === subtask.id;
  const due = dueInfo(subtask.due, isDone(subtask));
  const people = assigneesOf(subtask).map((id) => memberById.get(id)).filter(Boolean);
  const by = memberById.get(subtask.assignedBy);
  // The note box writes to your running clocking here, else your last one if it's recent.
  const notesAllowed = useNotesAllowed(me);
  const mine = here.filter((e) => e.memberId === me.id).sort((a, b) => (b.end ?? Infinity) - (a.end ?? Infinity))[0];
  const writing = notesAllowed && canWriteNote(me, mine, now) ? mine : null;
  const notes = here.filter((e) => e.note?.trim() && e.id !== writing?.id).sort((a, b) => b.start - a.start).slice(0, NOTES);
  // Oldest first in the lightbox, as everywhere else.
  const inOrder = all ?? (shots ? [...shots].reverse() : []);
  // Opens on the clicked one, then fills in the rest of the subtask's screenshots around it.
  const open = async (shot) => {
    setViewing(shot.id);
    await loadAll();
  };
  const at = inOrder.findIndex((s) => s.id === viewing);

  return (
    <div key={subtask.id} className="animate-fade-in">
      <header className="space-y-3 px-5 pt-5 pb-4">
        <div className="flex items-start gap-2">
          <h2 className={cx("min-w-0 flex-1 pt-1 text-[15px] leading-snug font-semibold break-words text-stone-900", isDone(subtask) && "!text-stone-500")}>{subtask.name}</h2>
          <Button size="sm" variant="ghost" iconOnly icon={ArrowUpRight} aria-label="Open in project" title="Open in project" onClick={() => openItem(subtask.id)} />
          <ItemMenu actions={menu} />
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-stone-500">
          <ItemContext id={subtask.id} className="min-w-0" />
          <span aria-hidden="true" className="text-stone-300">
            ·
          </span>
          <span className={cx("shrink-0 whitespace-nowrap", subtask.due ? DUE_TONE[due.tone] : "text-stone-500")}>{subtask.due ? `Due ${formatDate(subtask.due)}` : "No due date"}</span>
        </div>
        {subtask.createdAt && <p className="text-xs text-stone-500">{createdLabel(subtask.createdAt, memberById.get(creatorOf(subtask))?.name)}</p>}
        <div className="flex items-center justify-between gap-3 pt-1">
          <StatusPill item={subtask} />
          <span className="flex items-center gap-3">
            {onThis && <RunningClock entry={running} className="text-sm font-semibold text-accent" />}
            <ClockButton subtask={subtask} labelled />
          </span>
        </div>
      </header>

      <section aria-label="Time" className="space-y-4 border-t border-[var(--line)] px-5 py-4">
        <div className="grid grid-cols-3 gap-2">
          <KpiTile size="sm" label="Today" value={formatHours(secondsBetween(here, startOfDay(now), now + 1, now))} />
          <KpiTile size="sm" label="This week" value={formatHours(secondsBetween(here, startOfWeek(now), now + 1, now))} />
          <KpiTile size="sm" label="Total" value={formatHours(sumSeconds(here, now))} />
        </div>
        <SparkBars days={lastDays(here, now)} color={colors.colorOf(colors.projectOf(subtask.id)?.id)} />
      </section>

      <Block title={people.length > 1 ? "Assignees" : "Assignee"}>
        <p className="flex min-w-0 items-center gap-2 text-sm text-stone-800">
          {people.length > 0 && <AvatarStack members={people} max={3} size="xs" />}
          <span className="min-w-0 truncate">
            {people.map((m) => m.name).join(", ") || "Nobody"}
            {by && (
              <span className="text-stone-500">
                {" · "}
                {people.length === 1 && people[0].id === by.id ? "self-assigned" : `assigned by ${by.name}`}
              </span>
            )}
          </span>
        </p>
      </Block>

      <Block
        title="Screenshots"
        action={
          shots?.length > 0 && (
            <button type="button" onClick={() => open(shots[0])} className="text-xs font-medium text-stone-600 hover:text-stone-900">
              View all in gallery →
            </button>
          )
        }
      >
        {!shots ? (
          <div aria-busy="true" className="grid animate-skeleton grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-video rounded-lg bg-stone-100" />
            ))}
          </div>
        ) : !shots.length ? (
          <p className="flex items-center gap-2 text-sm text-stone-400">
            <Camera className="size-4" /> None yet
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {shots.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => open(s)} aria-label={`Screenshot at ${formatTime(s.takenAt)}`} className={SHOT_TILE}>
                  <Thumb url={urls.get(s.path)} />
                  <span className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 tabular-nums text-[10px] text-white backdrop-blur-sm">{formatTime(s.takenAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Block>

      {subtask.description && (
        <Block title="Description">
          <RichDescription text={subtask.description} className="text-sm leading-relaxed text-stone-700" />
        </Block>
      )}

      <Block title="Notes">
        {writing && <SessionNote key={writing.id} entry={writing} />}
        {notes.length ? (
          <ul className={cx("space-y-3", writing && "mt-3")}>
            {notes.map((e) => (
              <li key={e.id} className="text-sm text-stone-800">
                <p className="break-words">{e.note}</p>
                <p className="mt-0.5 tabular-nums text-[11px] text-stone-500">
                  {formatDate(e.start)} · {formatTime(e.start)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          !writing && <p className="text-xs text-stone-500">No notes</p>
        )}
      </Block>

      {at >= 0 && (
        <Lightbox
          shots={inOrder}
          index={at}
          onIndex={(i) => setViewing(inOrder[i].id)}
          onClose={() => setViewing(null)}
          urls={urls}
          needUrls={addUrls}
          subtask={subtask}
          member={memberById.get(inOrder[at].memberId)}
        />
      )}
    </div>
  );
}

/** The last seven days of time on it, oldest first, for the small bars. */
function lastDays(entries, now) {
  const today = startOfDay(now);
  return Array.from({ length: 7 }, (_, i) => {
    const from = addDays(today, i - 6);
    const d = new Date(from);
    return {
      key: from,
      label: d.toLocaleDateString(undefined, { weekday: "narrow" }),
      long: d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
      seconds: secondsBetween(entries, from, addDays(from, 1), now),
    };
  });
}
