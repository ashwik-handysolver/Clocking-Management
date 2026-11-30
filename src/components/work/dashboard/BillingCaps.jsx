import { useMemo, useState } from "react";
import { Gauge } from "lucide-react";
import { formatDate, formatHours, todayKey } from "../../../lib/time";
import { byUrgency, cycleStats } from "../../../store/clientHours";
import { ancestry, assigneesOf, clientCycle } from "../../../store/model";
import { useStore } from "../../../store/store";
import { Card, IconChip, cx } from "../../ui";
import { useClientHoursEntries } from "../useClientHoursEntries";

const STATUS = {
  over: { label: "Over budget", pill: "border-red-400/20 bg-red-400/10 text-red-700", dot: "bg-red-500", bar: "bg-red-500" },
  behind: { label: "Under pace", pill: "border-amber-400/20 bg-amber-400/10 text-amber-700", dot: "bg-amber-500", bar: "bg-orange-500" },
  "on-track": { label: "On pace", pill: "border-emerald-400/20 bg-emerald-400/10 text-emerald-700", dot: "bg-emerald-500", bar: "bg-orange-500" },
  ahead: { label: "Ahead of pace", pill: "border-sky-400/20 bg-sky-400/10 text-sky-700", dot: "bg-sky-500", bar: "bg-orange-500" },
  upcoming: { label: "Not started", pill: "border-stone-200 bg-stone-100 text-stone-600", dot: "bg-stone-400", bar: "bg-stone-400" },
};
const plural = (n) => `${n} workday${n === 1 ? "" : "s"}`;

/**
 * Each client's agreed hours in its current billing cycle: the whole team's billable time against the cap.
 * Only clients you have work in (that's all the database gives a team member).
 */
export default function BillingCaps({ holidays, now }) {
  const { state, allIndex: index, me } = useStore();
  const entries = useClientHoursEntries(); // null until they've loaded
  const [pickedId, setPickedId] = useState(null);
  const today = todayKey();

  const rows = useMemo(() => {
    if (!entries) return [];
    const clientOf = (id) => ancestry(index, id)[0]?.id;
    const mine = new Set(state.items.filter((i) => i.type === "subtask" && assigneesOf(i).includes(me.id)).map((i) => clientOf(i.id)));
    return state.items
      .filter((i) => i.type === "client" && !i.archived && (me.isAdmin || mine.has(i.id)))
      .map((client) => ({ client, cycle: clientCycle(client, today) }))
      .filter((r) => r.cycle)
      .map((r) => ({ ...r, stats: cycleStats({ cycle: r.cycle, entries: entries.filter((e) => clientOf(e.subtaskId) === r.client.id), index, holidays, now, today }) }));
  }, [entries, index, state.items, me, holidays, now, today]);

  if (!rows.length) return null;
  const byName = [...rows].sort((a, b) => a.client.name.localeCompare(b.client.name));
  const { client, cycle, stats } = rows.find((r) => r.client.id === pickedId) ?? [...rows].sort(byUrgency)[0];
  const look = STATUS[stats.status];
  const left = stats.status === "upcoming" ? `starts ${formatDate(cycle.start)}` : stats.daysLeft ? `${plural(stats.daysLeft)} left` : "last day";

  return (
    <Card className="px-5 py-4">
      <div className="mb-3 flex min-w-0 items-center gap-3">
        <h2 className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-heading">
          <IconChip icon={Gauge} size="sm" />
          Client billing caps
        </h2>
        <div role="group" aria-label="Client" className="ml-auto flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
          {byName.map((r) => {
            const on = r.client.id === client.id;
            return (
              <button
                key={r.client.id}
                type="button"
                aria-pressed={on}
                title={r.client.name}
                onClick={() => setPickedId(r.client.id)}
                className={cx("max-w-32 shrink-0 truncate rounded-full px-2.5 py-1 text-xs transition-colors", on ? "tab-on bg-stone-100 font-medium text-stone-900" : "text-stone-600 hover:bg-stone-50 hover:text-stone-900")}
              >
                {r.client.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-mono text-sm font-medium text-stone-900 tabular-nums">
          {formatHours(stats.used)} <span className="text-stone-500">/ {cycle.hours}h {cycle.months === 1 ? "monthly " : ""}cap</span>
        </p>
        <span className={cx("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap", look.pill)}>
          <span className={cx("size-1.5 rounded-full", look.dot)} />
          {look.label}
        </span>
      </div>
      <div role="img" aria-label={`${Math.round(stats.pct)}% of the cap used`} className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
        <div className={cx("h-full rounded-full transition-[width] duration-500 ease-smooth", look.bar)} style={{ width: `${Math.min(100, stats.pct)}%` }} />
      </div>
      <p className="mt-2 font-mono text-xs text-stone-500 tabular-nums">
        {formatDate(cycle.start)} – {formatDate(cycle.end)} · {left}
      </p>
    </Card>
  );
}
