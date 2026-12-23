import { useMemo } from "react";
import { todayKey } from "../../../lib/time";
import { cycleStats } from "../../../store/clientHours";
import { ancestry, assigneesOf, clientCycle } from "../../../store/model";
import { useStore } from "../../../store/store";
import { CardHead, Empty, Panel, Skeleton } from "../../kit";
import { PaceRows, paceOf } from "../admin/ClientPace";
import { useClientHoursEntries } from "../useClientHoursEntries";

/**
 * Each client's agreed hours in its current billing cycle: the whole team's billable time against them.
 * Only clients you have work in (that's all the database gives a team member).
 */
export default function BillingCaps({ holidays, now }) {
  const { state, allIndex: index, me } = useStore();
  const entries = useClientHoursEntries(); // null until they've loaded
  const today = todayKey();

  const rows = useMemo(() => {
    if (!entries) return null;
    const clientOf = (id) => ancestry(index, id)[0]?.id;
    const mine = new Set(state.items.filter((i) => i.type === "subtask" && assigneesOf(i).includes(me.id)).map((i) => clientOf(i.id)));
    return state.items
      .filter((i) => i.type === "client" && !i.archived && (me.isAdmin || mine.has(i.id)))
      .map((client) => ({ client, cycle: clientCycle(client, today) }))
      .filter((r) => r.cycle)
      .map((r) => {
        const stats = cycleStats({ cycle: r.cycle, entries: entries.filter((e) => clientOf(e.subtaskId) === r.client.id), index, holidays, now, today });
        return { ...r, stats, pace: paceOf(stats) };
      })
      .sort((a, b) => a.pace.rank - b.pace.rank || a.stats.pace - b.stats.pace || b.stats.pct - a.stats.pct);
  }, [entries, index, state.items, me, holidays, now, today]);

  return (
    <Panel>
      <CardHead title="Client hours" sub="Current billing cycle" />
      {!rows ? (
        <div className="space-y-3">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : !rows.length ? (
        <Empty title="No client hours set" />
      ) : (
        <PaceRows rows={rows} />
      )}
    </Panel>
  );
}
