import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useNow } from "../../../hooks/useNow";
import { navigate, openItem } from "../../../lib/router";
import { formatHours, todayKey } from "../../../lib/time";
import { cycleStats } from "../../../store/clientHours";
import { ancestry, clientCycle, descendants, isDone, liveItemIds, rollupSeconds } from "../../../store/model";
import { canCreate, isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { useDialogs } from "../../dialogs";
import { Empty, PageHeader, PeriodNavigator, Strong, usePeriod } from "../../kit";
import { recentClient } from "../../quickadd/places";
import { Button, Card, cx } from "../../ui";
import ClientPane from "./ClientPane";
import ClientsColumn from "./ClientsColumn";
import { NO_FILTERS } from "./filters";
import TaskPane from "./TaskPane";
import { useColumnKeys } from "./useColumnKeys";

/**
 * Clients & Projects: the client rail, and beside it the picked client (its numbers, projects and tasks),
 * or the picked task and its subtasks. The address picks what's open (#/work/<id>), so any client,
 * project, task or subtask can be linked to. Phones show the rail until something is picked.
 *
 * Time is the team's for the admin, your own for everyone else. Hours on the rail and the client are the period's.
 *
 * @param {{ item: { id: string, type: string } | null }} props  the item in the address
 */
export default function WorkBrowser({ item }) {
  const { index, allIndex, entries, teamEntries, me, state } = useStore();
  const { openItemForm } = useDialogs();
  const admin = isAdmin(me);
  const timed = admin ? teamEntries : entries;
  const now = useNow(timed.some((e) => e.end == null), 30_000);
  const period = usePeriod(now, "month");
  const { p } = period;
  const seconds = useMemo(() => rollupSeconds(index, timed, now), [index, timed, now]);
  const periodSeconds = useMemo(() => {
    const clipped = timed
      .filter((e) => e.start < p.end && (e.end ?? now) > p.from)
      .map((e) => ({ ...e, start: Math.max(e.start, p.from), end: Math.min(e.end ?? now, p.end) }));
    return rollupSeconds(index, clipped, now);
  }, [index, timed, now, p.from, p.end]);
  const live = useMemo(() => liveItemIds(index, timed), [index, timed]);
  const [filters, setFilters] = useState(NO_FILTERS);

  const clients = useMemo(() => index.childrenOf(null).filter((c) => c.type === "client"), [index]);
  // Each client's current cycle against its cap; it needs everyone's time, so only the admin's is right.
  const caps = useMemo(() => {
    const m = new Map();
    if (!admin) return m;
    const today = todayKey();
    const holidays = new Set((state.holidays ?? []).map((h) => h.day));
    for (const c of clients) {
      const cycle = clientCycle(c, today);
      if (!cycle) continue;
      const ids = new Set(descendants(index, c.id).map((x) => x.id));
      const stats = cycleStats({ cycle, entries: timed.filter((e) => ids.has(e.subtaskId)), index: allIndex, holidays, now, today });
      m.set(c.id, { pct: stats.pct, status: stats.status, used: stats.used, hours: cycle.hours, stats });
    }
    return m;
  }, [admin, clients, index, allIndex, timed, now, state.holidays]);

  const chain = item ? ancestry(index, item.id) : [];
  const at = (type) => chain.find((x) => x.type === type) ?? null;
  // Nothing opened yet: show the client last worked on beside the rail (phones start on the rail itself).
  const client = at("client") ?? (item ? null : recentClient(index, entries, timed));
  const project = at("project");
  const task = at("task");

  const keys = useColumnKeys(item?.id ?? null, () => (task && client ? openItem(client.id) : navigate("work")));

  const openTasks = clients.reduce((a, c) => a + descendants(index, c.id).filter((x) => x.type === "task" && !isDone(x)).length, 0);
  const total = clients.reduce((a, c) => a + (periodSeconds.get(c.id) ?? 0), 0);

  return (
    <div className="space-y-gutter">
      <PageHeader
        quiet
        title="Clients & Projects"
        sub={
          <>
            <span>
              <Strong>{clients.length}</Strong> {clients.length === 1 ? "client" : "clients"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{openTasks}</Strong> open {openTasks === 1 ? "task" : "tasks"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{formatHours(total)}</Strong> {/^(this|last|today|yesterday)/i.test(p.label) ? p.label.toLowerCase() : `in ${p.label}`}
            </span>
          </>
        }
      >
        {canCreate(me, "client") && (
          <Button size="sm" icon={Plus} onClick={() => openItemForm({ type: "client", lockType: true })}>
            New client
          </Button>
        )}
        <PeriodNavigator period={period} />
      </PageHeader>

      <div {...keys} className="grid items-start gap-gutter lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside data-col="0" aria-label="Clients" className={cx("min-w-0 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:block", item ? "hidden" : "block")}>
          <ClientsColumn selectedId={client?.id ?? null} seconds={periodSeconds} live={live} caps={caps} />
        </aside>

        <div data-col="1" className={cx("min-w-0 space-y-gutter lg:block", item ? "block" : "hidden")}>
          {item && (
            <button type="button" onClick={() => (task && client ? openItem(client.id) : navigate("work"))} className="text-xs font-medium text-stone-500 hover:text-stone-900 lg:hidden">
              ← {task && client ? client.name : "Clients"}
            </button>
          )}
          {task ? (
            <TaskPane key={task.id} task={task} focusId={item.type === "subtask" ? item.id : null} seconds={seconds} timed={timed} now={now} />
          ) : client ? (
            <ClientPane
              key={client.id}
              client={client}
              projectId={project?.id ?? null}
              periodSeconds={periodSeconds}
              period={p}
              timed={timed}
              now={now}
              live={live}
              cap={caps.get(client.id)}
              filters={filters}
              onFilters={setFilters}
            />
          ) : (
            <Card>
              <Empty className="py-14" title={clients.length ? "No client selected" : "No clients yet"} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
