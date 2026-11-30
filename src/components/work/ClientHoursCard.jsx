import { useMemo, useState } from "react";
import { CalendarClock, CalendarOff, ChevronDown, ExternalLink, Gauge, History } from "lucide-react";
import { openItem } from "../../lib/router";
import { formatHours, shortDate, todayKey } from "../../lib/time";
import { byUrgency, cycleStats } from "../../store/clientHours";
import { ancestry, clientCycle, descendants } from "../../store/model";
import { useStore } from "../../store/store";
import { Button, Card, IconChip, cx } from "../ui";
import { Collapse } from "../motion";
import HolidaysDialog from "./HolidaysDialog";

/*
 * Client hours (admin dashboard): each client's current billing cycle as an accordion.
 * The collapsed row shows name, status and a progress bar; opening it shows pace, hours needed
 * per day (and per person on the client's team), today's progress and the last cycle.
 * Only billable time counts. Most urgent clients first, and the most urgent starts open.
 */

const SHOWN = 5;

const STATUS = {
  over: { label: "Over", pill: "border border-red-400/20 bg-red-400/10 text-red-700", bar: "bg-red-500", dot: "bg-red-500" },
  behind: { label: "Behind", pill: "border border-amber-400/20 bg-amber-400/10 text-amber-800", bar: "bg-orange-500", dot: "bg-amber-500" },
  "on-track": { label: "On track", pill: "border border-emerald-400/20 bg-emerald-400/10 text-emerald-700", bar: "bg-orange-500", dot: "bg-emerald-500" },
  ahead: { label: "Ahead", pill: "border border-sky-400/20 bg-sky-400/10 text-sky-700", bar: "bg-orange-500", dot: "bg-sky-500" },
  upcoming: { label: "Not started", pill: "bg-stone-100 text-stone-600", bar: "bg-stone-400", dot: "bg-stone-400" },
};

export default function ClientHoursCard({ entries, now, className }) {
  const { allIndex: index, state, memberById } = useStore();
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState(null); // all clients start collapsed
  const [editingHolidays, setEditingHolidays] = useState(false);
  const today = todayKey();
  const holidays = useMemo(() => new Set((state.holidays ?? []).map((h) => h.day)), [state.holidays]);

  const entriesByClient = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const client = ancestry(index, e.subtaskId).find((x) => x.type === "client");
      if (!client) continue;
      if (!map.has(client.id)) map.set(client.id, []);
      map.get(client.id).push(e);
    }
    return map;
  }, [entries, index]);

  const rows = state.items
    .filter((i) => i.type === "client" && !i.archived)
    .map((client) => ({ client, cycle: clientCycle(client, today) }))
    .filter((r) => r.cycle)
    .map((r) => {
      const stats = cycleStats({ cycle: r.cycle, entries: entriesByClient.get(r.client.id) ?? [], index, holidays, now, today });
      // The client's team: everyone assigned to its subtasks, plus anyone who logged billable time this cycle.
      const ids = new Set(stats.byMember.keys());
      for (const s of descendants(index, r.client.id)) if (s.type === "subtask") (s.assignees ?? []).forEach((id) => ids.add(id));
      const team = [...ids].map((id) => memberById.get(id)).filter((m) => m && !m.isAdmin);
      return { ...r, stats, team };
    })
    .sort(byUrgency);
  const visible = all ? rows : rows.slice(0, SHOWN);
  const open = openId;
  const needsLook = rows.filter((r) => r.stats.status === "over" || r.stats.status === "behind").length;

  return (
    <Card className={cx("relative flex flex-col overflow-hidden p-5", className)}>
      <div className="relative mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-heading">
          <IconChip icon={Gauge} tone="brand" size="sm" />
          Client hours
          {needsLook > 0 && <span className="rounded-md border border-red-400/20 bg-red-400/10 px-2 py-0.5 text-xs font-medium text-red-700">{needsLook} need a look</span>}
        </h2>
        <Button size="xs" variant="ghost" icon={CalendarOff} onClick={() => setEditingHolidays(true)}>
          Holidays{holidays.size ? ` (${holidays.size})` : ""}
        </Button>
      </div>

      {!rows.length ? (
        <div className="relative flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <p className="text-sm font-bold text-stone-700">No client has hours set yet</p>
        </div>
      ) : (
        <>
          <ul className="relative divide-y divide-stone-100">
            {visible.map((r) => (
              <ClientItem key={r.client.id} {...r} open={open === r.client.id} onToggle={() => setOpenId(open === r.client.id ? null : r.client.id)} />
            ))}
          </ul>
          {rows.length > SHOWN && (
            <div className="relative mt-3 flex justify-center">
              <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
                {all ? "Show fewer" : `Show all ${rows.length} clients`}
              </Button>
            </div>
          )}
        </>
      )}

      {editingHolidays && <HolidaysDialog onClose={() => setEditingHolidays(false)} />}
    </Card>
  );
}

function ClientItem({ client, cycle, stats: s, team, open, onToggle }) {
  const st = STATUS[s.status];
  const over = s.status === "over";
  const paceText = over
    ? `Over by ${formatHours(s.used - s.budget)}`
    : s.status === "upcoming"
      ? `Starts ${shortDate(cycle.start)}`
      : Math.abs(s.pace) < 60
        ? "Exactly on pace"
        : `${s.pace < 0 ? "Behind" : "Ahead"} by ${formatHours(Math.abs(s.pace))}`;
  const todayPct = s.neededPerDay ? Math.min(100, (s.todayUsed / s.neededPerDay) * 100) : 0;
  const perPerson = team.length ? s.neededPerDay / team.length : s.neededPerDay;
  const panelId = `client-hours-${client.id}`;

  return (
    <li>
      {/* Summary row */}
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className="flex w-full items-center gap-3 px-1 py-3 text-left transition-colors hover:bg-stone-50">
        <span className={cx("size-2.5 shrink-0 rounded-full", st.dot)} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-stone-900">{client.name}</span>
            <span className="shrink-0 font-mono text-xs text-stone-500 tabular-nums">
              <span className="font-bold text-stone-900">{formatHours(s.used)}</span> / {cycle.hours}h
            </span>
          </span>
          <span className="relative mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            <span className={cx("block h-full rounded-full", st.bar)} style={{ width: `${Math.min(100, s.pct)}%` }} />
          </span>
        </span>
        <span className={cx("hidden shrink-0 rounded-md px-2 py-0.5 text-xs font-medium sm:inline", st.pill)}>{st.label}</span>
        <ChevronDown className={cx("size-4 shrink-0 text-stone-400 transition-transform", open && "rotate-180")} />
      </button>

      {/* Details */}
      <Collapse open={open}>
        <div id={panelId} className="space-y-3 pb-4 pl-6">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5 font-mono text-stone-500 tabular-nums">
              <CalendarClock className="size-3.5" />
              {shortDate(cycle.start)} – {shortDate(cycle.end)}
            </span>
            <span className={cx("font-bold", over ? "text-red-600" : s.status === "behind" ? "text-amber-700" : "text-stone-600")}>{paceText}</span>
          </div>

          {/* progress vs where it should be */}
          <div className="relative h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
            <div className={cx("h-full rounded-full transition-[width] duration-500 ease-smooth", st.bar)} style={{ width: `${Math.min(100, s.pct)}%` }} />
            {s.status !== "upcoming" && s.totalDays > 0 && (
              <span className="absolute top-0 h-full w-0.5 bg-stone-900/40" style={{ left: `${Math.min(100, (s.expected / s.budget) * 100)}%` }} title="Where usage should be by now" />
            )}
          </div>
          {s.nonBillableUsed > 0 && <p className="-mt-1.5 text-[11px] font-semibold text-stone-400">+{formatHours(s.nonBillableUsed)} non-billable, not counted</p>}

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <Stat label={over ? "Over by" : "Hours left"} value={formatHours(over ? s.used - s.budget : s.left)} danger={over} />
            <Stat label="Working days left" value={s.daysLeft} sub={`of ${s.totalDays}`} />
            <Stat label="Needed per day" value={s.left ? formatHours(s.neededPerDay) : "—"} sub={s.left ? `${formatHours(s.neededPerWeek)} per week` : "All used"} />
            <Stat
              label="Per person / day"
              value={s.left ? formatHours(perPerson) : "—"}
              sub={team.length ? `${team.length} ${team.length === 1 ? "person" : "people"}` : "No one assigned"}
              strong
            />
          </dl>

          {s.status !== "upcoming" && (
            <div>
              {s.todayIsWorkday ? (
                <>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-bold text-stone-700">Today</span>
                    <span className="font-semibold text-stone-500 tabular-nums">
                      <span className="font-mono font-bold text-stone-900 tabular-nums">{formatHours(s.todayUsed)}</span>
                      {s.neededPerDay > 0 && ` of ${formatHours(s.neededPerDay)} needed`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                    <div className={cx("h-full rounded-full transition-all", todayPct >= 100 ? "bg-emerald-500" : "bg-stone-500")} style={{ width: `${todayPct}%` }} />
                  </div>
                </>
              ) : (
                <p className="text-xs font-semibold text-stone-500">Today is a day off · {formatHours(s.todayUsed)} logged</p>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1 font-semibold text-stone-500">
              <History className="size-3.5" />
              {s.prevUsed == null ? "First cycle" : `Last cycle: ${formatHours(s.prevUsed)} of ${cycle.hours}h`}
            </span>
            <button type="button" onClick={() => openItem(client.id)} className="flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900">
              Open client <ExternalLink className="size-3" />
            </button>
          </div>
        </div>
      </Collapse>
    </li>
  );
}

/** One number in an opened client: plain label / value, no box. "strong" marks the number to act on (accent colour). */
function Stat({ label, value, sub, danger, strong }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-stone-500">{label}</dt>
      <dd className={cx("font-mono text-sm font-bold tabular-nums", danger ? "text-red-600" : "text-stone-900")}>{value}</dd>
      {sub && <dd className="truncate text-xs text-stone-400">{sub}</dd>}
    </div>
  );
}
