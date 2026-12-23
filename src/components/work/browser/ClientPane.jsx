import { useMemo } from "react";
import { Mail, UserRound } from "lucide-react";
import { formatHours, startOfDay, todayKey } from "../../../lib/time";
import { assigneesOf, clientCycle, descendants, isDone, isOverdue } from "../../../store/model";
import { useStore } from "../../../store/store";
import { cycleStats } from "../../../store/clientHours";
import { RichDescription } from "../../Attachments";
import { CardHead, Empty, KpiTile, Monogram, Ring, StackedProgressBar, useProjectColorMap } from "../../kit";
import { Card } from "../../ui";
import { OTHER } from "../admin/data";
import { secondsBetween } from "../dashboard/metrics";
import { paceOf } from "../admin/ClientPace";
import PaceAverages from "../PaceAverages";
import ClientCyclesCard from "../ClientCyclesCard";
import ItemMenu from "../ItemMenu";
import { useClientHoursEntries } from "../useClientHoursEntries";
import SubtaskRow from "./SubtaskRow";
import ProjectsCard, { usePlaceActions } from "./TasksColumn";

const ROWS = 6;

/**
 * One client: its header (numbers, client hours, hours by project), its projects and tasks, the subtasks worked on last,
 * and (for the admin) its billing cycles. `periodSeconds` are the period's hours; `cap` the current cycle, when it has one.
 */
export default function ClientPane({ client, projectId, periodSeconds, period, timed, now, live, cap, filters, onFilters }) {
  const { index, allIndex, state, me } = useStore();
  const colors = useProjectColorMap();
  const today = todayKey();
  const cycleEntries = useClientHoursEntries();
  const { menu, dialog } = usePlaceActions(client);
  const subs = useMemo(() => descendants(index, client.id).filter((x) => x.type === "subtask"), [index, client.id]);
  const ids = new Set(subs.map((s) => s.id));
  const here = timed.filter((e) => ids.has(e.subtaskId));
  const open = subs.filter((s) => !isDone(s));
  const overdue = open.filter((s) => isOverdue(s, today)).length;

  // This cycle's daily averages, for the client and each of its projects. From the whole team's billable
  // time, so team members see the same figures as the admin.
  const cycle = clientCycle(client, today);
  let pace = null;
  if (cycle && cycleEntries) {
    const holidays = new Set((state.holidays ?? []).map((h) => h.day));
    const statsFor = (itemId) => {
      const inside = new Set(descendants(index, itemId).map((x) => x.id));
      return cycleStats({ cycle, entries: cycleEntries.filter((e) => inside.has(e.subtaskId)), index: allIndex, holidays, now, today });
    };
    pace = { stats: statsFor(client.id), projects: new Map(index.childrenOf(client.id).map((p) => [p.id, statsFor(p.id).avgPerDay])) };
  }

  // Last worked on first; then what's assigned to you.
  const last = new Map();
  for (const e of here) last.set(e.subtaskId, Math.max(last.get(e.subtaskId) ?? 0, e.end ?? now));
  const rank = (s) => (last.get(s.id) ?? 0) + (assigneesOf(s).includes(me.id) ? 1 : 0);
  const recent = [...open].sort((a, b) => rank(b) - rank(a)).slice(0, ROWS);

  // Hours by project for the period: the coloured projects, then the rest as one grey "Other".
  const parts = [];
  let other = 0;
  for (const p of index.childrenOf(client.id)) {
    const s = periodSeconds.get(p.id) ?? 0;
    if (!s) continue;
    if (colors.keyOf(p.id) === p.id) parts.push({ id: p.id, name: p.name, color: colors.colorOf(p.id), seconds: s });
    else other += s;
  }
  parts.sort((a, b) => b.seconds - a.seconds);
  if (other) parts.push({ ...OTHER, seconds: other });

  return (
    <>
      {dialog}
      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
          <Monogram name={client.name} className="size-10 text-xs" />
          <div className="min-w-0 flex-1">
            <h2 title={client.name} className="truncate text-[15px] font-semibold text-stone-900">
              {client.name}
            </h2>
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-stone-500">
              {client.budgetHours ? <span>{client.budgetHours} client hours / {(client.cycleMonths || 1) === 1 ? "month" : `${client.cycleMonths} months`}</span> : <span>No client hours</span>}
              {client.contactName && client.contactName !== client.name && (
                <span className="flex min-w-0 items-center gap-1">
                  <UserRound className="size-3 shrink-0 text-stone-400" />
                  <span className="truncate">{client.contactName}</span>
                </span>
              )}
              {client.contactEmail && (
                <a href={`mailto:${client.contactEmail}`} title={client.contactEmail} className="flex min-w-0 items-center gap-1 hover:text-indigo-700 dark:hover:text-indigo-300">
                  <Mail className="size-3 shrink-0 text-stone-400" />
                  <span className="truncate">{client.contactEmail}</span>
                </a>
              )}
            </p>
          </div>
          {cap && (
            <div className="order-last flex basis-full items-center justify-between gap-2.5 sm:order-none sm:basis-auto sm:justify-start">
              <div className="sm:text-right">
                <p className="text-xs text-stone-500">This cycle</p>
                <p className="text-sm font-semibold tabular-nums text-stone-900">
                  {formatHours(cap.used)} <span className="font-normal text-stone-500">/ {cap.hours}h</span>
                </p>
              </div>
              <Ring pct={cap.pct} tone={paceOf(cap.stats).tone} label={`${Math.round(cap.pct)}% of this cycle's hours`} />
            </div>
          )}
          <ItemMenu actions={menu} label="Client actions" className="-mr-2" />
        </div>
        {client.description && <RichDescription text={client.description} className="mt-3 text-xs leading-relaxed text-stone-500" />}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <KpiTile size="sm" label="Today" value={formatHours(secondsBetween(here, startOfDay(now), now + 1, now))} />
          <KpiTile size="sm" label={period.label} value={formatHours(periodSeconds.get(client.id) ?? 0)} />
          <KpiTile size="sm" label="Open" value={String(open.length)} />
          <KpiTile size="sm" label="Overdue" value={String(overdue)} tone={overdue ? "text-rose-700 dark:text-rose-300" : undefined} />
        </div>
        {pace && (
          <div className="mt-3" title="Working days only: weekends and holidays don't count">
            <PaceAverages stats={pace.stats} big />
          </div>
        )}

        {parts.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium text-stone-600">Hours by project</p>
            <StackedProgressBar parts={parts} />
          </div>
        )}
      </Card>

      <ProjectsCard client={client} projectId={projectId} seconds={periodSeconds} live={live} filters={filters} onFilters={onFilters} pace={pace} />

      <Card className="@container/pane overflow-clip">
        <CardHead className="mb-0 px-5 pt-5 pb-4" title="Recent tasks" sub={`${open.length} open`} />
        {recent.length ? (
          <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {recent.map((s) => (
              <SubtaskRow key={s.id} subtask={s} seconds={periodSeconds.get(s.id) ?? 0} context />
            ))}
          </ul>
        ) : (
          <Empty className="border-t border-[var(--line)]" title="No open subtasks" />
        )}
      </Card>

      {cycleEntries && client.budgetHours > 0 && (
        <Card>
          <ClientCyclesCard clientId={client.id} entries={cycleEntries} now={now} />
        </Card>
      )}
    </>
  );
}
