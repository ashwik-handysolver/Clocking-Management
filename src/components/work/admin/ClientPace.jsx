import { useMemo, useState } from "react";
import { CalendarOff } from "lucide-react";
import { openItem } from "../../../lib/router";
import { formatHours, toDateKey } from "../../../lib/time";
import { cycleStats } from "../../../store/clientHours";
import { ancestry, clientCycle } from "../../../store/model";
import { useStore } from "../../../store/store";
import { cx } from "../../ui";
import HolidaysDialog from "../HolidaysDialog";
import { CardHead, Empty, Panel, Pill, TONES } from "./parts";

/*
 * Client pace: each client's billable hours against its cap for the current billing cycle.
 * Status comes from where the hours should be by now if spread over the cycle's working days.
 */

const SHOWN = 5;

/** One status per client. Riskiest first. */
export function paceOf(s) {
  if (s.budget && s.used >= s.budget)
    return { label: "At cap", tone: "bad", rank: 0 };
  if (s.status === "upcoming" || s.used < 60)
    return { label: "Not started", tone: "none", rank: 3 };
  if (s.status === "behind") return { label: "Behind", tone: "warn", rank: 1 };
  return { label: "On track", tone: "good", rank: 2 };
}

/** Every client with hours set, with its cycle numbers and status. */
export function useClientPace(entries, now) {
  const { allIndex: index, state } = useStore();
  const today = toDateKey(now);
  const holidays = useMemo(
    () => new Set((state.holidays ?? []).map((h) => h.day)),
    [state.holidays],
  );
  const byClient = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const client = ancestry(index, e.subtaskId).find(
        (x) => x.type === "client",
      );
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
      const stats = cycleStats({
        cycle: r.cycle,
        entries: byClient.get(r.client.id) ?? [],
        index,
        holidays,
        now,
        today,
      });
      return { ...r, stats, pace: paceOf(stats) };
    })
    .sort(
      (a, b) =>
        a.pace.rank - b.pace.rank ||
        a.stats.pace - b.stats.pace ||
        b.stats.pct - a.stats.pct,
    );
  return { rows, holidays };
}

/** Billed against all caps, split by status colour. */
function Donut({ rows }) {
  const budget = rows.reduce((a, r) => a + r.stats.budget, 0);
  const used = rows.reduce(
    (a, r) => a + Math.min(r.stats.used, r.stats.budget),
    0,
  );
  const r = 30;
  const c = 2 * Math.PI * r;
  let at = 0;
  const arcs = ["bad", "warn", "good"].map((tone) => {
    const s = rows
      .filter((x) => x.pace.tone === tone)
      .reduce((a, x) => a + Math.min(x.stats.used, x.stats.budget), 0);
    const len = budget ? (s / budget) * c : 0;
    const arc = { tone, len, at };
    at += len;
    return arc;
  });
  const pct = budget ? Math.round((used / budget) * 100) : 0;
  return (
    <div className="flex items-center gap-4">
      <svg
        viewBox="0 0 80 80"
        className="size-20 shrink-0"
        role="img"
        aria-label={`${formatHours(used)} billed of ${formatHours(budget)} across all caps, ${pct}%`}
      >
        <g transform="rotate(-90 40 40)">
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            strokeWidth="9"
            className="stroke-stone-100"
          />
          {arcs.map(
            (a) =>
              a.len > 0 && (
                <circle
                  key={a.tone}
                  cx="40"
                  cy="40"
                  r={r}
                  fill="none"
                  strokeWidth="9"
                  strokeDasharray={`${Math.max(0, a.len - 1.5)} ${c}`}
                  strokeDashoffset={-a.at}
                  style={{ stroke: TONES[a.tone].hex }}
                />
              ),
          )}
        </g>
        <text
          x="40"
          y="40"
          dominantBaseline="central"
          textAnchor="middle"
          className="fill-stone-900 text-[15px] font-semibold tabular-nums"
        >
          {pct}%
        </text>
      </svg>
      <div className="min-w-0 text-xs text-stone-500">
        <p>
          <span className="text-sm font-semibold text-stone-900 tabular-nums">
            {formatHours(used)}
          </span>{" "}
          of {formatHours(budget)}
        </p>
        <p className="mt-0.5">billed across caps</p>
      </div>
    </div>
  );
}

export default function ClientPace({ pace }) {
  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const { rows, holidays } = pace;

  return (
    <Panel>
      <CardHead title="Client pace" sub="Current billing cycle">
        <button
          type="button"
          onClick={() => setHolidaysOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
        >
          <CalendarOff className="size-3.5" />
          Holidays{holidays.size ? ` (${holidays.size})` : ""}
        </button>
      </CardHead>

      {!rows.length ? (
        <Empty title="No client has hours set" />
      ) : (
        <>
          <Donut rows={rows} />
          <PaceRows rows={rows} className="mt-4" />
        </>
      )}

      {holidaysOpen && (
        <HolidaysDialog onClose={() => setHolidaysOpen(false)} />
      )}
    </Panel>
  );
}

/**
 * Each client: hours against its cap, a bar with where it should be by now, and its status. Under it, the
 * hours a working day still needed to reach the cap (recounted each day from what's left) and the working days left.
 */
export function PaceRows({ rows, className }) {
  const [all, setAll] = useState(false);
  const visible = all ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <ul className={cx("space-y-1", className)}>
        {visible.map((r) => {
          const s = r.stats;
          const expected =
            s.budget && s.status !== "upcoming"
              ? Math.min(100, (s.expected / s.budget) * 100)
              : null;
          return (
            <li key={r.client.id}>
              <button
                type="button"
                onClick={() => openItem(r.client.id)}
                className="-mx-2 flex min-h-14 w-[calc(100%+1rem)] flex-col justify-center rounded-lg px-2 py-2 text-left transition-colors hover:bg-stone-50"
              >
                <span className="flex w-full items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-stone-900">
                    {r.client.name}
                  </span>
                  <span className="shrink-0 text-xs text-stone-500 tabular-nums">
                    <span className="font-semibold text-stone-900">
                      {formatHours(s.used)}
                    </span>{" "}
                    / {r.cycle.hours}h
                  </span>
                </span>
                <span className="mt-1.5 flex w-full items-center gap-2.5">
                  <span className="relative h-1.5 flex-1 rounded-full bg-stone-100">
                    <span
                      className={cx(
                        "absolute inset-y-0 left-0 origin-left animate-grow-x rounded-full motion-reduce:animate-none",
                        TONES[r.pace.tone].bar,
                      )}
                      style={{ width: `${Math.min(100, s.pct)}%` }}
                    />
                    {expected != null && (
                      <span
                        title="Where it should be by now"
                        className="absolute -inset-y-1 w-0.5 rounded-full bg-stone-500"
                        style={{ left: `${expected}%` }}
                      />
                    )}
                  </span>
                  <Pill
                    tone={r.pace.tone}
                    className="w-[5.5rem] justify-center"
                  >
                    {r.pace.label}
                  </Pill>
                </span>
                {s.status !== "upcoming" && (
                  <span className="mt-1 text-xs text-stone-500 tabular-nums">
                    {s.left > 0 && s.daysLeft > 0 && (
                      <>
                        <span className="font-semibold text-stone-700">{formatHours(s.neededPerDay)}</span>/day ·{" "}
                      </>
                    )}
                    {s.daysLeft === 1 ? "1 day left" : `${s.daysLeft} days left`}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="mt-auto pt-3 text-left text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300"
        >
          {all ? "Show fewer" : `Show all ${rows.length} clients`}
        </button>
      )}
    </>
  );
}
