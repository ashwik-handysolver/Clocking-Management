import { useNow } from "../../hooks/useNow";
import { formatHours } from "../../lib/time";
import { workingMembers } from "../../store/model";
import { useStore } from "../../store/store";
import { LiveDot, PageHeader, PeriodNavigator, Strong, useProjectColorMap, usePeriod } from "../kit";
import { useReveal } from "../motion";
import ClientPace, { useClientPace } from "./admin/ClientPace";
import { clip, touching } from "./admin/data";
import KpiStrip from "./admin/KpiStrip";
import LatestShots from "./admin/LatestShots";
import LiveNow from "./admin/LiveNow";
import TeamActivity from "./admin/TeamActivity";
import TeamByDay from "./admin/TeamByDay";
import TeamTasks from "./admin/TeamTasks";

/*
 * Admin dashboard, in the order an admin asks: who's working now, how much has the team done,
 * on what, are clients on track, what happened. One period control drives the cards
 * (except Team hours, which has its own week/month; client pace follows each billing cycle).
 */

export const greeting = (h) => (h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening");

export default function AdminDashboard() {
  const { state, teamEntries, me } = useStore();
  const revealRef = useReveal();
  const team = workingMembers(state.members, state.items, teamEntries);
  const anyRunning = teamEntries.some((e) => e.end == null);
  // Numbers refresh every 30 s while someone is clocked in; only the live clocks tick every second.
  const now = useNow(true, anyRunning ? 30_000 : 120_000);

  const period = usePeriod(now);
  const { p } = period;

  const colors = useProjectColorMap();
  const pace = useClientPace(teamEntries, now);
  const live = new Set(teamEntries.filter((e) => e.end == null).map((e) => e.memberId));
  const liveCount = team.filter((m) => live.has(m.id)).length;
  const total = touching(teamEntries, p.from, p.end, now).reduce((a, e) => a + clip(e, p.from, p.end, now), 0);

  return (
    <div ref={revealRef} className="reveal space-y-gutter">
      <PageHeader
        title={`${greeting(new Date(now).getHours())}, ${me.name.split(" ")[0]}`}
        sub={
          <>
            {liveCount > 0 && <LiveDot />}
            <span>
              <Strong>
                {liveCount} of {team.length}
              </Strong>{" "}
              tracking now
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{formatHours(total)}</Strong> {p.label.toLowerCase()}
            </span>
          </>
        }
      >
        {/* The one period control: drives every card below */}
        <PeriodNavigator period={period} />
      </PageHeader>

      <KpiStrip p={p} team={team} entries={teamEntries} now={now} />

      <div className="grid gap-gutter lg:grid-cols-12 [&>*]:min-w-0">
        <div className="lg:col-span-8">
          <TeamByDay p={p} entries={teamEntries} now={now} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <LiveNow team={team} entries={teamEntries} colors={colors} />
        </div>

        <div className="lg:col-span-8">
          <TeamTasks team={team} entries={teamEntries} now={now} colors={colors} />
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
