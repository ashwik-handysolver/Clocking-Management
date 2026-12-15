import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useNow } from "../../hooks/useNow";
import { formatHours, startOfWeek, toDateKey } from "../../lib/time";
import { workingMembers } from "../../store/model";
import { useStore } from "../../store/store";
import { Segmented } from "../admin/AdminPage";
import DateRangePicker from "../DateRangePicker";
import { useReveal } from "../motion";
import ClientPace, { useClientPace } from "./admin/ClientPace";
import { PERIODS, clip, periodOf, touching, useProjectColors } from "./admin/data";
import KpiStrip from "./admin/KpiStrip";
import LatestShots from "./admin/LatestShots";
import LiveNow from "./admin/LiveNow";
import { LiveDot } from "./admin/parts";
import TeamActivity from "./admin/TeamActivity";
import TeamByDay from "./admin/TeamByDay";
import TeamTasks from "./admin/TeamTasks";

/*
 * Admin dashboard, in the order an admin asks: who's working now, how much has the team done,
 * on what, are clients on track, what happened. One period control drives every card
 * (client pace follows each client's billing cycle).
 */

const greeting = (h) => (h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");
const ARROW = "grid size-8 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-30";

export default function AdminDashboard() {
  const { state, teamEntries, allIndex: index, me } = useStore();
  const revealRef = useReveal();
  const team = workingMembers(state.members, state.items, teamEntries);
  const anyRunning = teamEntries.some((e) => e.end == null);
  // Numbers refresh every 30 s while someone is clocked in; only the live clocks tick every second.
  const now = useNow(true, anyRunning ? 30_000 : 120_000);

  const [mode, setMode] = useState("week");
  const [offset, setOffset] = useState(0);
  const [fromKey, setFromKey] = useState(() => toDateKey(startOfWeek(Date.now())));
  const [toKey, setToKey] = useState(() => toDateKey(Date.now()));
  const p = periodOf(mode, offset, fromKey, toKey, now);

  const colors = useProjectColors(teamEntries, index);
  const pace = useClientPace(teamEntries, now);
  const live = new Set(teamEntries.filter((e) => e.end == null).map((e) => e.memberId));
  const liveCount = team.filter((m) => live.has(m.id)).length;
  const total = touching(teamEntries, p.from, p.end, now).reduce((a, e) => a + clip(e, p.from, p.end, now), 0);
  const pick = (m) => (setMode(m), setOffset(0));

  return (
    <div ref={revealRef} className="calm reveal space-y-6 min-[1440px]:space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
            {greeting(new Date(now).getHours())}, {me.name.split(" ")[0]}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-stone-600 dark:text-stone-500">
            {liveCount > 0 && <LiveDot />}
            <span>
              <span className="font-medium text-stone-900 tabular-nums">
                {liveCount} of {team.length}
              </span>{" "}
              tracking now
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className="font-medium text-stone-900 tabular-nums">{formatHours(total)}</span> {p.label.toLowerCase()}
            </span>
          </p>
        </div>

        {/* The one period control: drives every card below */}
        <div className="flex flex-wrap items-center gap-2">
          {mode === "custom" ? (
            <DateRangePicker from={fromKey} to={toKey} onChange={([f, t]) => (setFromKey(f), setToKey(t))} />
          ) : (
            <span className="flex items-center gap-1">
              <button type="button" aria-label={`Previous ${mode === "today" ? "day" : mode}`} onClick={() => setOffset((o) => o - 1)} className={ARROW}>
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-24 text-center text-sm font-medium text-stone-900" aria-live="polite">
                {p.label}
              </span>
              <button type="button" aria-label={`Next ${mode === "today" ? "day" : mode}`} disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} className={ARROW}>
                <ChevronRight className="size-4" />
              </button>
            </span>
          )}
          <Segmented label="Period" value={mode} onChange={pick} options={PERIODS} />
        </div>
      </header>

      <KpiStrip p={p} team={team} entries={teamEntries} now={now} pace={pace} />

      <div className="grid gap-6 lg:grid-cols-12 min-[1440px]:gap-8 [&>*]:min-w-0">
        <div className="lg:col-span-8">
          <TeamByDay p={p} entries={teamEntries} now={now} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <LiveNow team={team} entries={teamEntries} colors={colors} />
        </div>

        <div className="lg:col-span-8">
          <TeamTasks p={p} team={team} entries={teamEntries} now={now} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <ClientPace pace={pace} />
        </div>

        <div className="lg:col-span-8">
          <TeamActivity p={p} now={now} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <LatestShots p={p} now={now} />
        </div>
      </div>
    </div>
  );
}
