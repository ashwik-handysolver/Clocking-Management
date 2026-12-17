import { useMemo } from "react";
import { useNow } from "../../hooks/useNow";
import { formatHours, startOfDay } from "../../lib/time";
import { runningEntryOf } from "../../store/model";
import { isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";
import { LiveDot, PageHeader, PeriodNavigator, Strong, useProjectColorMap, usePeriod } from "../kit";
import { useReveal } from "../motion";
import AdminDashboard, { greeting } from "./AdminDashboard";
import BillingCaps from "./dashboard/BillingCaps";
import ContinueWork from "./dashboard/ContinueWork";
import DayRibbon from "./dashboard/DayRibbon";
import HoursByDay from "./dashboard/HoursByDay";
import MonthTarget from "./dashboard/MonthTarget";
import MyKpis from "./dashboard/MyKpis";
import NowCard from "./dashboard/NowCard";
import RecentSessions from "./dashboard/RecentSessions";
import { monthProgress, secondsBetween, workdayStreak } from "./dashboard/metrics";
import { useMonthHours } from "./dashboard/useMonthHours";

/** The admin gets the team overview; everyone else sees their own time. */
export default function Dashboard() {
  const { me } = useStore();
  return isAdmin(me) ? <AdminDashboard /> : <PersonalDashboard />;
}

/** Only the signed-in person's own time (store/permissions.js), laid out like the admin dashboard. */
function PersonalDashboard() {
  const { entries, me, state } = useStore();
  const now = useNow(entries.some((e) => e.end == null), 30_000);
  const revealRef = useReveal(); // cards appear as you scroll to them
  const holidays = useMemo(() => new Set((state.holidays ?? []).map((h) => h.day)), [state.holidays]);
  const today = secondsBetween(entries, startOfDay(now), now + 1, now);
  const streak = useMemo(() => workdayStreak(entries, holidays, now), [entries, holidays, now]);
  const running = runningEntryOf(entries, me.id);

  const [hours, setHours] = useMonthHours(me.authUserId);
  const month = monthProgress(entries, holidays, me.createdAt, hours, now);

  const period = usePeriod(now);
  const { p } = period;
  const colors = useProjectColorMap();

  return (
    <div ref={revealRef} className="reveal space-y-6 min-[1440px]:space-y-8">
      <PageHeader
        title={`${greeting(new Date(now).getHours())}, ${me.name.split(" ")[0]}`}
        sub={
          <>
            {running && <LiveDot />}
            <span>
              <Strong>{formatHours(today)}</Strong> today
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{streak}</Strong>-day streak
            </span>
          </>
        }
      >
        <PeriodNavigator period={period} />
      </PageHeader>

      <MyKpis p={p} entries={entries} now={now} month={<MonthTarget progress={month} hours={hours} onSave={setHours} />} />

      <div className="grid gap-6 lg:grid-cols-12 min-[1440px]:gap-8 [&>*]:min-w-0">
        <div className="lg:col-span-8">
          <HoursByDay p={p} entries={entries} now={now} colors={colors} perDay={month.perDay} />
        </div>
        <div className="lg:col-span-4">
          <NowCard entries={entries} now={now} colors={colors} />
        </div>

        <div className="lg:col-span-8">
          <DayRibbon entries={entries} now={now} colors={colors} />
        </div>
        <div className="lg:col-span-4">
          <BillingCaps holidays={holidays} now={now} />
        </div>

        <div className="lg:col-span-5">
          <ContinueWork entries={entries} now={now} />
        </div>
        <div className="@container/sessions lg:col-span-7">
          <RecentSessions entries={entries} now={now} />
        </div>
      </div>
    </div>
  );
}
