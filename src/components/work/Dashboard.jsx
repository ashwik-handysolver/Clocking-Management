import { useMemo } from "react";
import { useNow } from "../../hooks/useNow";
import { startOfDay } from "../../lib/time";
import { isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";
import { useReveal } from "../motion";
import AdminDashboard from "./AdminDashboard";
import BillingCaps from "./dashboard/BillingCaps";
import ContinueWork from "./dashboard/ContinueWork";
import DayRibbon from "./dashboard/DayRibbon";
import GreetingHeader from "./dashboard/GreetingHeader";
import HoursChart from "./dashboard/HoursChart";
import MonthTarget from "./dashboard/MonthTarget";
import RecentSessions from "./dashboard/RecentSessions";
import { monthProgress, secondsBetween, workdayStreak } from "./dashboard/metrics";
import { useMonthHours } from "./dashboard/useMonthHours";

/** The admin gets the team overview; everyone else sees their own time. */
export default function Dashboard() {
  const { me } = useStore();
  return isAdmin(me) ? <AdminDashboard /> : <PersonalDashboard />;
}

/** Only the signed-in person's own time (store/permissions.js). */
function PersonalDashboard() {
  const { entries, me, state } = useStore();
  const now = useNow(entries.some((e) => e.end == null), 30_000);
  const revealRef = useReveal(); // cards appear as you scroll to them
  const holidays = useMemo(() => new Set((state.holidays ?? []).map((h) => h.day)), [state.holidays]);
  const today = secondsBetween(entries, startOfDay(now), now + 1, now);
  const streak = useMemo(() => workdayStreak(entries, holidays, now), [entries, holidays, now]);

  const [hours, setHours] = useMonthHours(me.authUserId);
  const month = monthProgress(entries, holidays, me.createdAt, hours, now);

  return (
    <div ref={revealRef} className="calm reveal @container space-y-4">
      <GreetingHeader today={today} streak={streak} />

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          <HoursChart entries={entries} target={month.perDay} now={now} />
          <DayRibbon entries={entries} now={now} />
          <BillingCaps holidays={holidays} now={now} />
        </div>
        <div className="flex flex-col gap-4">
          <MonthTarget progress={month} hours={hours} onSave={setHours} now={now} />
          <ContinueWork entries={entries} now={now} />
        </div>
      </div>

      <div className="@container/sessions">
        <RecentSessions entries={entries} now={now} />
      </div>
    </div>
  );
}
