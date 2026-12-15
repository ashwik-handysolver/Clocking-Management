import { formatHours } from "../../../lib/time";
import { CountUp } from "../../motion";
import { Avatar, cx } from "../../ui";
import { bucketsOf, change, clip, touching } from "./data";
import { Delta, Panel, Sparkline, TONES } from "./parts";

/* Four key numbers for the period, each with a small picture of where it came from. */

function Kpi({ label, value, children, foot }) {
  return (
    <Panel className="gap-3 max-sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-stone-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-stone-900 tabular-nums">
            <CountUp text={value} />
          </p>
        </div>
        {children}
      </div>
      <div className="mt-auto">{foot}</div>
    </Panel>
  );
}

export default function KpiStrip({ p, team, entries, now, pace }) {
  const inPeriod = touching(entries, p.from, p.end, now);
  const before = touching(entries, p.prevFrom, p.prevEnd, now);
  const seconds = inPeriod.reduce((a, e) => a + clip(e, p.from, p.end, now), 0);
  const prevSeconds = before.reduce((a, e) => a + clip(e, p.prevFrom, p.prevEnd, now), 0);
  const tasksIn = (list, from, to) => new Set(list.filter((e) => clip(e, from, to, now) > 0).map((e) => e.subtaskId)).size;
  const tasks = tasksIn(inPeriod, p.from, p.end);
  const prevTasks = tasksIn(before, p.prevFrom, p.prevEnd);

  // One point per hour (Today) or per day, up to now.
  const buckets = bucketsOf(p, inPeriod, now).filter((b) => b.from <= now);
  const hourPoints = buckets.map((b) => inPeriod.reduce((a, e) => a + clip(e, b.from, b.to, now), 0) / 3600);
  const taskPoints = buckets.map((b) => tasksIn(inPeriod, b.from, b.to));
  const describe = (vals, fmt) => buckets.map((b, i) => `${b.long} ${fmt(vals[i])}`).join(", ");

  const running = new Set(entries.filter((e) => e.end == null).map((e) => e.memberId));
  const live = team.filter((m) => running.has(m.id));
  const risky = pace.rows.filter((r) => r.pace.tone === "bad" || r.pace.tone === "warn").length;

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <Kpi
        label="Team hours"
        value={formatHours(seconds)}
        foot={
          <>
            <Delta value={change(seconds, prevSeconds)} vs={p.vs} />
            <Sparkline className="mt-2" points={hourPoints} label={`Team hours: ${describe(hourPoints, (h) => formatHours(h * 3600))}`} />
          </>
        }
      />

      <Kpi
        label="Live now"
        value={`${live.length} / ${team.length}`}
        foot={
          live.length ? (
            <span className="flex items-center gap-2">
              <span className="flex -space-x-1.5">
                {live.slice(0, 5).map((m) => (
                  <Avatar key={m.id} member={m} size="sm" className="ring-2 ring-accent ring-offset-2 ring-offset-surface" />
                ))}
              </span>
              {live.length > 5 && <span className="text-xs text-stone-500">+{live.length - 5}</span>}
            </span>
          ) : (
            <span className="text-xs text-stone-500">No one tracking</span>
          )
        }
      />

      <Kpi
        label="Tasks worked on"
        value={String(tasks)}
        foot={
          <>
            <Delta value={change(tasks, prevTasks)} vs={p.vs} />
            <Sparkline className="mt-2" points={taskPoints} label={`Tasks worked on: ${describe(taskPoints, (n) => n)}`} />
          </>
        }
      />

      <Kpi
        label="Clients behind pace"
        value={String(risky)}
        foot={
          pace.rows.length ? (
            <>
              <p className="text-xs text-stone-500">of {pace.rows.length} with hours set</p>
              {/* One mark per client, coloured by its status */}
              <span role="img" aria-label={pace.rows.map((r) => `${r.client.name}: ${r.pace.label}`).join(", ")} className="mt-2 flex h-2 gap-[2px]">
                {pace.rows.map((r) => (
                  <span key={r.client.id} title={`${r.client.name} · ${r.pace.label}`} className={cx("h-full flex-1 rounded-full", TONES[r.pace.tone].bar)} />
                ))}
              </span>
            </>
          ) : (
            <p className="text-xs text-stone-500">No client has hours set</p>
          )
        }
      />
    </div>
  );
}
