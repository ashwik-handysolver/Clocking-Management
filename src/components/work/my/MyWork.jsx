import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useNow } from "../../../hooks/useNow";
import { openItem } from "../../../lib/router";
import { formatHours, startOfDay } from "../../../lib/time";
import { ancestry, assigneesOf, isDone, pathLabel, rollupSeconds, runningEntryOf } from "../../../store/model";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { Empty, LiveDot, PageHeader, Strong } from "../../kit";
import { Card, Select, cx } from "../../ui";
import { secondsBetween } from "../dashboard/metrics";
import Inspector from "./Inspector";
import QueueRow from "./QueueRow";
import { groupQueue } from "./queue";

const VIEWS = [
  ["to", "Assigned to me"],
  ["by", "Assigned by me"],
  ["done", "Completed"],
];

/**
 * Your subtasks (or the ones you handed out) as a queue, with the picked one's details beside it.
 * Where there's no room for the details, picking one opens its page instead.
 */
export default function MyWork() {
  const { items, index, entries, teamEntries, me, memberById } = useStore();
  const [view, setView] = useState("to");
  const [groupBy, setGroupBy] = useState(/** @type {import("./queue").GroupBy} */ ("due"));
  const [query, setQuery] = useState("");
  const [clientId, setClientId] = useState("");
  const [pickedId, setPickedId] = useState(null);
  const pane = useRef(null);

  const running = runningEntryOf(entries, me.id);
  const timed = isAdmin(me) ? teamEntries : entries;
  const now = useNow(timed.some((e) => e.end == null), 30_000);
  const seconds = useMemo(() => rollupSeconds(index, entries, now), [index, entries, now]);
  const byMe = view === "by";
  const doneView = view === "done"; // finished subtasks you were on or handed out

  const assignedToMe = (i) => assigneesOf(i).includes(me.id);
  const assignedByMe = (i) => i.assignedBy === me.id && assigneesOf(i).some((id) => id !== me.id);
  const subtasks = items.filter((i) => i.type === "subtask");
  const mine = subtasks.filter((i) => (byMe ? assignedByMe(i) : assignedToMe(i)));
  // Open work on the first two tabs, finished work on Completed.
  const list = doneView ? subtasks.filter((i) => isDone(i) && (assignedToMe(i) || assignedByMe(i))) : mine.filter((i) => !isDone(i));

  // Client filter: only the clients that appear in this tab's list.
  const clientOf = (s) => ancestry(index, s.id).find((x) => x.type === "client");
  const clients = [...new Map(list.map(clientOf).filter(Boolean).map((c) => [c.id, c])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const client = clients.some((c) => c.id === clientId) ? clientId : ""; // a client missing from this tab means "All"
  const q = query.trim().toLowerCase();
  const namesOf = (s) => assigneesOf(s).map((id) => memberById.get(id)?.name ?? "").join(" ").toLowerCase();
  const matches = list.filter(
    (s) => (!client || clientOf(s)?.id === client) && (!q || pathLabel(index, s.id, { includeSelf: true }).toLowerCase().includes(q) || ((byMe || doneView) && namesOf(s).includes(q))),
  );

  const groups = groupQueue(matches, groupBy, byMe || doneView ? null : running?.subtaskId);
  const inOrder = groups.flatMap((g) => g.subs);
  // Yours to pick; until then the one you're clocked in on, or the first.
  const selected = inOrder.find((s) => s.id === pickedId) ?? inOrder[0] ?? null;
  const select = (id) => (pane.current?.offsetParent ? setPickedId(id) : openItem(id));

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

  return (
    <div className="@container space-y-6">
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
            <span>
              {running && <LiveDot className="mr-1.5 inline-flex" />}
              <Strong>{formatHours(today)}</Strong> today
            </span>
          </>
        }
      >
        <div className="max-w-full overflow-x-auto whitespace-nowrap scrollbar-thin">
          <Segmented label="Which subtasks" value={view} onChange={setView} options={VIEWS} />
        </div>
      </PageHeader>

      <div className="grid items-start gap-6 @4xl:grid-cols-3">
        <Card className="@container/queue min-w-0 overflow-hidden @4xl:col-span-2">
          <div className="flex flex-wrap items-center gap-2 p-4">
            <div className="relative min-w-40 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                aria-label="Search subtasks"
                className="h-9 w-full rounded-lg bg-stone-100 pr-3 pl-9 text-sm outline-none placeholder:text-stone-400 focus:bg-surface focus:ring-2 focus:ring-indigo-500 dark:bg-white/5"
              />
            </div>
            {clients.length > 1 && (
              <div className="w-40">
                <Select aria-label="Client" value={client} onChange={(e) => setClientId(e.target.value)} options={[{ value: "", label: "All clients" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]} className="!h-9" />
              </div>
            )}
            {!doneView && <Segmented size="sm" label="Group by" value={groupBy} onChange={setGroupBy} options={[["due", "Due date"], ["status", "Status"]]} />}
          </div>

          {!list.length ? (
            <Empty className="py-14" title={doneView ? "Nothing completed yet" : byMe ? "You haven't assigned anything" : mine.length ? "Nothing open right now" : "Nothing assigned to you"} />
          ) : !matches.length ? (
            <Empty className="py-14" title="No matches" />
          ) : (
            <div onKeyDown={onKeyDown}>
              {groups.map((g) => (
                <section key={g.key} aria-label={g.label}>
                  <h2 className={cx("flex items-center gap-2 border-y border-[var(--line)] bg-stone-900/[0.025] px-4 py-1.5 text-xs font-medium dark:bg-white/[0.03]", g.key === "overdue" || g.key === "Blocked" ? "text-rose-700 dark:text-rose-300" : "text-stone-600")}>
                    {g.label}
                    <span className="tabular-nums text-stone-500">{g.subs.length}</span>
                  </h2>
                  <ul className="divide-y divide-[var(--line)]">
                    {g.subs.map((s) => (
                      <QueueRow key={s.id} sub={s} byMe={byMe || (doneView && !assignedToMe(s))} secs={seconds.get(s.id) ?? 0} selected={selected?.id === s.id} onSelect={() => select(s.id)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <aside ref={pane} aria-label="Details" className="hidden min-w-0 @4xl:sticky @4xl:top-[84px] @4xl:block">
          <Card className="max-h-[calc(100dvh-108px)] overflow-y-auto scrollbar-thin" data-lenis-prevent>
            {selected ? <Inspector subtask={selected} entries={timed} now={now} /> : <Empty className="py-14" title="Nothing selected" />}
          </Card>
        </aside>
      </div>
    </div>
  );
}
