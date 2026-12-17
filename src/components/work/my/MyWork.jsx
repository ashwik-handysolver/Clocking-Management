import { useMemo, useRef, useState } from "react";
import { useNow } from "../../../hooks/useNow";
import { openItem } from "../../../lib/router";
import { formatHours, startOfDay, startOfWeek } from "../../../lib/time";
import { ancestry, assigneesOf, isDone, pathLabel, rollupSeconds, runningEntryOf } from "../../../store/model";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { CardHead, Empty, FilterPill, GroupLabel, LiveDot, PageHeader, SearchField, Strong } from "../../kit";
import { Card } from "../../ui";
import { secondsBetween } from "../dashboard/metrics";
import Inspector from "./Inspector";
import QueueRow from "./QueueRow";
import { groupQueue } from "./queue";

const WHO = [
  ["to", "Assigned to me"],
  ["by", "Assigned by me"],
];
const STATE = [
  ["open", "Open"],
  ["done", "Completed"],
];
const GROUPS = [
  { value: "due", label: "Due date" },
  { value: "project", label: "Project" },
  { value: "status", label: "Status" },
];

/**
 * Your subtasks (or the ones you handed out) as a queue, with the picked one's details beside it.
 * Where there's no room for the details, picking one opens its page instead.
 */
export default function MyWork() {
  const { items, index, entries, teamEntries, me, memberById } = useStore();
  const [who, setWho] = useState("to");
  const [state, setState] = useState("open");
  const [groupBy, setGroupBy] = useState(/** @type {import("./queue").GroupBy} */ ("due"));
  const [query, setQuery] = useState("");
  const [clientId, setClientId] = useState("");
  const [pickedId, setPickedId] = useState(null);
  const pane = useRef(null);

  const running = runningEntryOf(entries, me.id);
  const timed = isAdmin(me) ? teamEntries : entries;
  const now = useNow(timed.some((e) => e.end == null), 30_000);
  const seconds = useMemo(() => rollupSeconds(index, entries, now), [index, entries, now]);
  const byMe = who === "by";
  const doneView = state === "done";

  const assignedToMe = (i) => assigneesOf(i).includes(me.id);
  const assignedByMe = (i) => i.assignedBy === me.id && assigneesOf(i).some((id) => id !== me.id);
  const subtasks = items.filter((i) => i.type === "subtask");
  const mine = subtasks.filter((i) => (byMe ? assignedByMe(i) : assignedToMe(i)));
  const list = mine.filter((i) => isDone(i) === doneView);

  // Client filter: only the clients that appear in this list.
  const clientOf = (s) => ancestry(index, s.id).find((x) => x.type === "client");
  const projectOf = (id) => ancestry(index, id).find((x) => x.type === "project") ?? null;
  const clients = [...new Map(list.map(clientOf).filter(Boolean).map((c) => [c.id, c])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const client = clients.some((c) => c.id === clientId) ? clientId : ""; // a client missing from this list means "All"
  const q = query.trim().toLowerCase();
  const namesOf = (s) => assigneesOf(s).map((id) => memberById.get(id)?.name ?? "").join(" ").toLowerCase();
  const matches = list.filter(
    (s) => (!client || clientOf(s)?.id === client) && (!q || pathLabel(index, s.id, { includeSelf: true }).toLowerCase().includes(q) || (byMe && namesOf(s).includes(q))),
  );

  const groups = groupQueue(matches, doneView ? "due" : groupBy, byMe || doneView ? null : running?.subtaskId, projectOf);
  const inOrder = groups.flatMap((g) => g.subs);
  // Yours to pick; until then the one you're clocked in on, or the first.
  const selected = inOrder.find((s) => s.id === pickedId) ?? inOrder[0] ?? null;
  const select = (id) => (pane.current?.offsetParent ? setPickedId(id) : openItem(id));

  // Your time on each this week, for the small bars (scaled to the busiest row).
  const week = useMemo(() => {
    const from = startOfWeek(now);
    const m = new Map();
    for (const e of entries) if ((e.end ?? now) > from) m.set(e.subtaskId, (m.get(e.subtaskId) ?? 0) + secondsBetween([e], from, now + 1, now));
    return m;
  }, [entries, now]);
  const weekTop = Math.max(1, ...matches.map((s) => week.get(s.id) ?? 0));

  // Up / Down walk the queue.
  const onKeyDown = (e) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !e.target.hasAttribute("data-queue-row")) return;
    const rows = [...e.currentTarget.querySelectorAll("[data-queue-row]")];
    const next = rows[rows.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
    if (pane.current?.offsetParent) setPickedId(next.dataset.id);
  };

  const open = mine.filter((s) => !isDone(s)).length;
  const today = secondsBetween(entries, startOfDay(now), now + 1, now);
  const listed = matches.reduce((a, s) => a + (seconds.get(s.id) ?? 0), 0);

  return (
    <div className="@container space-y-gutter">
      <PageHeader
        quiet
        title="My work"
        sub={
          <>
            <span>
              <Strong>{open}</Strong> open
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{mine.length - open}</Strong> completed
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center">
              {running && <LiveDot className="mr-1.5" />}
              <Strong>{formatHours(today)}</Strong>&nbsp;today
            </span>
          </>
        }
      >
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Segmented label="Whose subtasks" value={who} onChange={setWho} options={WHO} />
          <Segmented label="Open or completed" value={state} onChange={setState} options={STATE} />
        </div>
      </PageHeader>

      <div className="grid items-start gap-gutter @4xl:grid-cols-3">
        <Card className="@container/queue min-w-0 overflow-clip @4xl:col-span-2">
          <CardHead className="mb-0 px-5 pt-5 pb-4" title="Tasks" sub={`${matches.length} ${doneView ? "completed" : "open"} · ${formatHours(listed)} total`}>
            <SearchField slash value={query} onChange={setQuery} label="Search subtasks" className="w-full sm:w-auto" />
            {clients.length > 1 && (
              <FilterPill label="Client" value={client} onChange={setClientId} options={[{ value: "", label: "All" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
            )}
            {!doneView && <FilterPill label="Group" value={groupBy} onChange={setGroupBy} options={GROUPS} />}
          </CardHead>

          {!list.length ? (
            <Empty className="border-t border-[var(--line)] py-14" title={doneView ? "Nothing completed yet" : byMe ? "You haven't assigned anything" : mine.length ? "Nothing open right now" : "Nothing assigned to you"} />
          ) : !matches.length ? (
            <Empty className="border-t border-[var(--line)] py-14" title="No matches" />
          ) : (
            <div onKeyDown={onKeyDown} className="border-t border-[var(--line)]">
              {groups.map((g) => (
                <section key={g.key} aria-label={g.label}>
                  {/* One group says nothing the card head doesn't */}
                  {groups.length > 1 && (
                    <GroupLabel
                      className="top-[var(--header-h)]"
                      count={g.subs.length}
                      extra={formatHours(g.subs.reduce((a, s) => a + (seconds.get(s.id) ?? 0), 0))}
                      tone={g.key === "overdue" || g.key === "Blocked" ? "text-rose-700 dark:text-rose-300" : undefined}
                    >
                      {g.label}
                    </GroupLabel>
                  )}
                  <ul className="divide-y divide-[var(--line)]">
                    {g.subs.map((s) => (
                      <QueueRow
                        key={s.id}
                        sub={s}
                        byMe={byMe}
                        secs={seconds.get(s.id) ?? 0}
                        week={(week.get(s.id) ?? 0) / weekTop}
                        weekSecs={week.get(s.id) ?? 0}
                        selected={selected?.id === s.id}
                        onSelect={() => select(s.id)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <aside ref={pane} aria-label="Details" className="hidden min-w-0 @4xl:sticky @4xl:top-[calc(var(--header-h)+1.5rem)] @4xl:block">
          <Card className="max-h-[calc(100dvh-var(--header-h)-3rem)] overflow-x-hidden overflow-y-auto scrollbar-thin" data-lenis-prevent>
            {selected ? <Inspector subtask={selected} entries={timed} now={now} /> : <Empty className="py-14" title="Nothing selected" />}
          </Card>
        </aside>
      </div>
    </div>
  );
}
