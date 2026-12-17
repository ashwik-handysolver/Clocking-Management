import { formatHours } from "../../../lib/time";
import { CardHead, Empty, Legend, Panel, StackedBarChart } from "../../kit";
import { OTHER, bucketsOf, byProject, touching } from "../admin/data";

/** Your hours per day (per hour on Today), stacked by project, with your daily target dashed. `perDay`: hours. */
export default function HoursByDay({ p, entries, now, colors, perDay }) {
  const inPeriod = touching(entries, p.from, p.to, now);
  const buckets = bucketsOf(p, inPeriod, now).map((b) => {
    const parts = byProject(inPeriod, b.from, Math.min(b.to, p.end), now, colors);
    return { ...b, parts, total: Object.values(parts).reduce((a, s) => a + s, 0) };
  });
  const keys = [...colors.named, OTHER].filter((k) => buckets.some((b) => b.parts[k.id]));
  const target = p.unit === "day" ? perDay * 3600 : 0;
  const total = buckets.reduce((a, b) => a + b.total, 0);

  return (
    <Panel>
      <CardHead title={p.unit === "hour" ? "Hours by hour" : "Hours by day"} sub={`${formatHours(total)} · ${p.label}`}>
        <Legend keys={keys} />
      </CardHead>
      {!total ? <Empty title="No time yet">{p.label}</Empty> : <StackedBarChart buckets={buckets} keys={keys} target={target} targetLabel={`Target ${formatHours(target)}/day`} />}
    </Panel>
  );
}
