import { useMemo } from "react";
import { ListChecks } from "lucide-react";
import { formatHours, startOfDay, todayKey } from "../../../lib/time";
import { cycleStats } from "../../../store/clientHours";
import { assigneesOf, clientCycle, descendants, isDone, isOverdue } from "../../../store/model";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { EmptyState } from "../../ui";
import { secondsBetween } from "../dashboard/metrics";
import ClientCyclesCard from "../ClientCyclesCard";
import { useClientHoursEntries } from "../useClientHoursEntries";
import { Bar, MetricRow } from "./Metrics";
import SubtaskRow from "./SubtaskRow";

const ROWS = 8;
const CYCLE_TONE = { over: "bg-red-500", behind: "bg-amber-400", "on-track": "bg-emerald-500", ahead: "bg-emerald-500", upcoming: "bg-stone-400" };

/** Column 3 while no task is open: the client's numbers and the subtasks worked on last. */
export default function ClientPane({ client, seconds, timed, now }) {
  const { index, allIndex, me, state } = useStore();
  const today = todayKey();
  const cycleEntries = useClientHoursEntries();
  const subs = useMemo(() => descendants(index, client.id).filter((x) => x.type === "subtask"), [index, client.id]);
  const ids = new Set(subs.map((s) => s.id));
  const here = timed.filter((e) => ids.has(e.subtaskId));
  const open = subs.filter((s) => !isDone(s));
  const overdue = open.filter((s) => isOverdue(s, today)).length;

  // The billing cycle needs everyone's time, so only the admin's is right.
  const cycle = isAdmin(me) ? clientCycle(client, today) : null;
  const stats = cycle && cycleStats({ cycle, entries: here, index: allIndex, holidays: new Set((state.holidays ?? []).map((h) => h.day)), now, today });

  // Last worked on first; then what's assigned to you.
  const last = new Map();
  for (const e of here) last.set(e.subtaskId, Math.max(last.get(e.subtaskId) ?? 0, e.end ?? now));
  const rank = (s) => (last.get(s.id) ?? 0) + (assigneesOf(s).includes(me.id) ? 1 : 0);
  const recent = [...open].sort((a, b) => rank(b) - rank(a)).slice(0, ROWS);

  return (
    <div className="@container/pane flex min-h-0 flex-1 animate-page-in flex-col overflow-y-auto scrollbar-thin" data-lenis-prevent>
      {/* No title: column 2 already names the client */}
      <MetricRow
        className="shrink-0 border-b border-[var(--line)]"
        items={[
          { label: "Today", value: formatHours(secondsBetween(here, startOfDay(now), now + 1, now)) },
          { label: "Total", value: formatHours(seconds.get(client.id) ?? 0) },
          { label: "Open", value: open.length },
          { label: "Overdue", value: overdue, tone: overdue ? "text-red-600" : undefined },
        ]}
      />
      {stats && (
        <div className="space-y-2 border-b border-[var(--line)] px-4 py-3">
          <p className="flex items-center justify-between text-xs text-stone-500">
            This cycle
            <span className="font-mono tabular-nums">
              <span className="font-bold text-stone-900">{formatHours(stats.used)}</span> / {cycle.hours}h
            </span>
          </p>
          <Bar pct={stats.pct} label={`${Math.round(stats.pct)}% of this cycle's hours`} tone={CYCLE_TONE[stats.status]} />
        </div>
      )}
      <h3 className="px-4 pt-4 pb-1.5 text-xs font-semibold tracking-wider text-stone-500 uppercase">Recent subtasks</h3>
      {recent.length ? (
        <ul className="divide-y divide-stone-200/60">
          {recent.map((s) => (
            <SubtaskRow key={s.id} subtask={s} seconds={seconds.get(s.id) ?? 0} context />
          ))}
        </ul>
      ) : (
        <EmptyState icon={ListChecks} title="No open subtasks" />
      )}
      <div className="calm border-t border-[var(--line)]">
        {cycleEntries && <ClientCyclesCard clientId={client.id} entries={cycleEntries} now={now} />}
      </div>
    </div>
  );
}
