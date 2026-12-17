import { formatHours } from "../../../lib/time";
import { Delta, KpiTile, Sparkline } from "../../kit";
import { bucketsOf, change, clip, touching } from "../admin/data";

/* Your key numbers for the period: hours and tasks, each with the change and a small trend. `month`: the month tile, in the middle. */

export default function MyKpis({ p, entries, now, month }) {
  const inPeriod = touching(entries, p.from, p.end, now);
  const before = touching(entries, p.prevFrom, p.prevEnd, now);
  const seconds = inPeriod.reduce((a, e) => a + clip(e, p.from, p.end, now), 0);
  const prevSeconds = before.reduce((a, e) => a + clip(e, p.prevFrom, p.prevEnd, now), 0);
  const tasksIn = (list, from, to) => new Set(list.filter((e) => clip(e, from, to, now) > 0).map((e) => e.subtaskId)).size;
  const tasks = tasksIn(inPeriod, p.from, p.end);
  const prevTasks = tasksIn(before, p.prevFrom, p.prevEnd);

  const buckets = bucketsOf(p, inPeriod, now).filter((b) => b.from <= now);
  const hourPoints = buckets.map((b) => inPeriod.reduce((a, e) => a + clip(e, b.from, b.to, now), 0) / 3600);
  const taskPoints = buckets.map((b) => tasksIn(inPeriod, b.from, b.to));
  const describe = (vals, fmt) => buckets.map((b, i) => `${b.long} ${fmt(vals[i])}`).join(", ");

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-gutter lg:grid-cols-3">
      <KpiTile
        label="My hours"
        value={formatHours(seconds)}
        foot={
          <>
            <Delta value={change(seconds, prevSeconds)} vs={p.vs} />
            <Sparkline className="mt-2" points={hourPoints} label={`My hours: ${describe(hourPoints, (h) => formatHours(h * 3600))}`} />
          </>
        }
      />
      {month}
      <KpiTile
        label="Tasks worked on"
        value={String(tasks)}
        className="max-lg:col-span-2"
        foot={
          <>
            <Delta value={change(tasks, prevTasks)} vs={p.vs} />
            <Sparkline className="mt-2" points={taskPoints} label={`Tasks worked on: ${describe(taskPoints, (n) => n)}`} />
          </>
        }
      />
    </div>
  );
}
