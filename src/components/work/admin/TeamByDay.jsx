import { formatHours } from "../../../lib/time";
import { OTHER, bucketsOf, byProject, clip, touching } from "./data";
import { CardHead, Empty, Legend, Panel, StackedBarChart } from "./parts";

export { niceTop } from "./parts";

/*
 * Team hours per day (or per hour on Today), stacked by project in the project colours,
 * with a dashed target: 8h a workday for everyone who tracked time in the period.
 */

const DAY_TARGET = 8 * 3600;

export default function TeamByDay({ p, entries, now, colors }) {
  const inPeriod = touching(entries, p.from, p.to, now);
  const buckets = bucketsOf(p, inPeriod, now).map((b) => {
    const parts = byProject(inPeriod, b.from, Math.min(b.to, p.end), now, colors);
    return { ...b, parts, total: Object.values(parts).reduce((a, s) => a + s, 0) };
  });
  const keys = [...colors.named, OTHER].filter((k) => buckets.some((b) => b.parts[k.id]));
  const active = new Set(inPeriod.filter((e) => clip(e, p.from, p.end, now) > 0).map((e) => e.memberId)).size;
  const target = p.unit === "day" ? active * DAY_TARGET : 0;
  const total = buckets.reduce((a, b) => a + b.total, 0);

  return (
    <Panel>
      <CardHead title={p.unit === "hour" ? "Team hours by hour" : "Team hours by day"} sub={`${formatHours(total)} · ${p.label}`}>
        <Legend keys={keys} />
      </CardHead>
      {!total ? <Empty title="No time yet">{p.label}</Empty> : <StackedBarChart buckets={buckets} keys={keys} target={target} targetLabel={`Target ${formatHours(target)}/day`} />}
    </Panel>
  );
}
