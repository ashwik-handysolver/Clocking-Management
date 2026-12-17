import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import { formatHours, startOfWeek, toDateKey } from "../lib/time";
import { useStore } from "../store/store";
import { Segmented } from "./admin/AdminPage";
import DateRangePicker from "./DateRangePicker";
import { CountUp } from "./motion";
import { Card, cx } from "./ui";
import { PERIODS, periodOf, useProjectColors } from "./work/admin/data";

/*
 * The shared look, first built for the admin dashboard: glass cards, card and page headers,
 * the period control, KPI tiles, the stacked bar chart, chips, and the empty / loading / error states.
 * Every page uses these instead of styling its own.
 */

/* ---------- Shell ---------- */

/** The page background: soft violet, pink and teal glows the glass surfaces blur. Mount once per layout; put content in a `relative z-[1]` wrapper. */
export function GlowCanvas() {
  return <div className="app-canvas" aria-hidden="true" />;
}

/* ---------- Cards ---------- */

/** A dashboard-style card: padded, stretches to its row's height. `hero`: the violet Live now glass. */
export function Panel({ className, hero, children, ...props }) {
  return (
    <Card variant={hero ? "hero" : "data"} className={cx("flex h-full min-w-0 flex-col p-5", className)} {...props}>
      {children}
    </Card>
  );
}

/** Card title, a muted line under it (e.g. "50h 49m · This week"), and controls on the right. */
export function CardHead({ title, sub, children, className }) {
  return (
    <div className={cx("mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-stone-900">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/**
 * Page title, one summary line under it, and the page's controls (e.g. the period) on the right.
 * `quiet`: the top bar already names the page, so the title is for screen readers only.
 */
export function PageHeader({ title, sub, children, quiet }) {
  return (
    <header className={cx("flex flex-wrap justify-between gap-x-6 gap-y-4", quiet ? "items-center" : "items-end", quiet && !children && !sub && "sr-only")}>
      <div className="min-w-0">
        <h1 className={quiet ? "sr-only" : "text-2xl font-semibold tracking-tight text-stone-900"}>{title}</h1>
        {sub && <p className={cx("flex flex-wrap items-center gap-x-2 text-sm text-stone-600 dark:text-stone-500", !quiet && "mt-1")}>{sub}</p>}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

/** A number inside a summary line: darker, tabular. */
export const Strong = ({ children }) => <span className="font-medium text-stone-900 tabular-nums">{children}</span>;

/* ---------- Period ---------- */

/** The page period: Today / Week / Month / Custom, and how far back. `p` is the period (work/admin/data.js). */
export function usePeriod(now, initial = "week") {
  const [mode, setMode] = useState(initial);
  const [offset, setOffset] = useState(0);
  const [fromKey, setFromKey] = useState(() => toDateKey(startOfWeek(Date.now())));
  const [toKey, setToKey] = useState(() => toDateKey(Date.now()));
  return {
    p: periodOf(mode, offset, fromKey, toKey, now),
    mode,
    offset,
    fromKey,
    toKey,
    pick: (m) => (setMode(m), setOffset(0)),
    step: (d) => setOffset((o) => o + d),
    setRange: ([f, t]) => (setFromKey(f), setToKey(t)),
  };
}

const ARROW = "grid size-8 place-items-center rounded-lg text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:pointer-events-none disabled:opacity-30";

/** ‹ This week › and the Today | Week | Month | Custom switch. Takes what usePeriod returns. */
export function PeriodNavigator({ period }) {
  const { p, mode, offset, fromKey, toKey, pick, step, setRange } = period;
  const unit = mode === "today" ? "day" : mode;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode === "custom" ? (
        <DateRangePicker from={fromKey} to={toKey} onChange={setRange} />
      ) : (
        <span className="flex items-center gap-1">
          <button type="button" aria-label={`Previous ${unit}`} onClick={() => step(-1)} className={ARROW}>
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-24 text-center text-sm font-medium text-stone-900" aria-live="polite">
            {p.label}
          </span>
          <button type="button" aria-label={`Next ${unit}`} disabled={offset >= 0} onClick={() => step(1)} className={ARROW}>
            <ChevronRight className="size-4" />
          </button>
        </span>
      )}
      <Segmented label="Period" value={mode} onChange={pick} options={PERIODS} />
    </div>
  );
}

/* ---------- Numbers ---------- */

/** A duration such as "17h 27m": the app font with even-width digits. */
export function Duration({ seconds, className }) {
  return <span className={cx("tabular-nums", className)}>{formatHours(seconds)}</span>;
}

/** Change vs the previous period: teal up, rose down, with an arrow so it isn't colour alone. */
export function Delta({ value, vs }) {
  if (value == null) return <span className="text-xs text-stone-500">No earlier time</span>;
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-stone-500">
      <span className={cx("inline-flex items-center font-semibold tabular-nums", value > 0 ? TONES.good.text : value < 0 ? TONES.bad.text : "text-stone-600")}>
        <Icon className="size-3.5" />
        {Math.abs(value)}%
      </span>
      {vs}
    </span>
  );
}

/** A small trend line. `points`: numbers; `label`: the text alternative. */
export function Sparkline({ points, label, className }) {
  if (!points.some(Boolean)) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...points, 1);
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  const xy = points.map((v, i) => [i * step, h - 3 - (v / max) * (h - 6)]);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy.at(-1);
  return (
    <svg viewBox={`-3 0 ${w + 6} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} className={cx("h-8 w-full overflow-visible text-indigo-500 dark:text-indigo-400", className)}>
      {points.length > 1 && (
        <>
          <polygon points={`0,${h} ${line} ${w},${h}`} className="fill-current opacity-10" />
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </>
      )}
      {last && <circle cx={last[0]} cy={last[1]} r="2.5" className="fill-current" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** A key number: label, big value, something on the right (e.g. a ring), and a footer (delta + sparkline). */
export function KpiTile({ label, value, children, foot, className }) {
  return (
    <Panel className={cx("gap-3 max-sm:p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-stone-500">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-stone-900 tabular-nums">{typeof value === "string" ? <CountUp text={value} /> : value}</p>
        </div>
        {children}
      </div>
      {foot && <div className="mt-auto">{foot}</div>}
    </Panel>
  );
}

/* ---------- States ---------- */

export function Skeleton({ className }) {
  return <span aria-hidden="true" className={cx("block animate-pulse rounded-md bg-stone-100 motion-reduce:animate-none", className)} />;
}

export function Empty({ title, children, action, className }) {
  return (
    <div className={cx("flex flex-1 flex-col items-center justify-center gap-1 py-8 text-center", className)}>
      <p className="text-sm font-medium text-stone-900">{title}</p>
      {children && <div className="text-xs text-stone-500">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function LoadError({ onRetry, className }) {
  return (
    <div role="alert" className={cx("flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center", className)}>
      <p className="text-sm font-medium text-stone-900">Couldn't load</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-400/10">
          <RotateCw className="size-3.5" /> Retry
        </button>
      )}
    </div>
  );
}

/* ---------- Marks and chips ---------- */

/** Orange = live. A pulsing dot for someone on the clock. */
export function LiveDot({ className }) {
  return (
    <span className={cx("relative flex size-2 shrink-0", className)}>
      <span className="absolute inset-0 animate-ping-soft rounded-full bg-accent motion-reduce:animate-none" />
      <span className="relative size-2 rounded-full bg-accent" />
    </span>
  );
}

export function ProjectDot({ color, className }) {
  return <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", className)} style={{ background: color }} />;
}

const CHIP = "inline-flex min-w-0 items-center gap-1.5 rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-medium text-stone-600 ring-1 ring-stone-900/5 ring-inset dark:bg-white/5 dark:ring-white/10";

/** Project colour dot + name. `boxed`: as a neutral chip. */
export function ProjectChip({ name, color, boxed, className }) {
  return (
    <span className={cx(boxed ? CHIP : "inline-flex min-w-0 items-center gap-1.5 text-xs text-stone-500", className)}>
      <ProjectDot color={color} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** A client name as a neutral chip (clients carry no colour). */
export function ClientChip({ name, className }) {
  return (
    <span className={cx(CHIP, className)}>
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Status colours: teal good, amber warning (not the live orange), rose danger, grey nothing yet. Always shown with a label. */
export const TONES = {
  good: { bar: "bg-teal-500", dot: "bg-teal-500", pill: "bg-teal-500/10 text-teal-800 ring-teal-600/20 dark:text-teal-300 dark:ring-teal-400/25", text: "text-teal-700 dark:text-teal-300", hex: "var(--color-teal-500)" },
  warn: { bar: "bg-amber-500", dot: "bg-amber-500", pill: "bg-amber-500/10 text-amber-800 ring-amber-600/25 dark:text-amber-300 dark:ring-amber-400/25", text: "text-amber-700 dark:text-amber-300", hex: "var(--color-amber-500)" },
  bad: { bar: "bg-rose-500", dot: "bg-rose-500", pill: "bg-rose-500/10 text-rose-800 ring-rose-600/20 dark:text-rose-300 dark:ring-rose-400/25", text: "text-rose-700 dark:text-rose-300", hex: "var(--color-rose-500)" },
  none: { bar: "bg-stone-300", dot: "bg-stone-300", pill: "bg-stone-100 text-stone-600 ring-stone-900/5", text: "text-stone-500", hex: "var(--color-stone-300)" },
};

export function Pill({ tone = "none", children, className }) {
  return <span className={cx("inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone].pill, className)}>{children}</span>;
}
/** On track (teal), Behind (amber), Over (rose), Neutral. */
export const StatusChip = Pill;

/** Chart tooltip (same look on every chart). */
export function Tip({ title, rows, total, className, style }) {
  return (
    <span role="tooltip" style={style} className={cx("chart-tip pointer-events-none absolute z-30 min-w-40 rounded-xl px-3 py-2 text-xs whitespace-nowrap text-stone-900", className)}>
      {title && <span className="mb-1 block font-semibold">{title}</span>}
      {rows.map((r) => (
        <span key={r.key ?? r.label} className="flex items-center gap-2">
          {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}
          <span className="max-w-56 flex-1 truncate text-stone-500">{r.label}</span>
          <span className="font-semibold tabular-nums">{r.value}</span>
        </span>
      ))}
      {total && (
        <span className="mt-1 flex justify-between gap-4 border-t border-[var(--line)] pt-1 text-stone-500">
          Total <span className="font-semibold text-stone-900 tabular-nums">{total}</span>
        </span>
      )}
    </span>
  );
}

/** Project legend: a colour square and name per key ({ id, name, color }). */
export function Legend({ keys, className }) {
  if (!keys.length) return null;
  return (
    <ul className={cx("flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-500", className)} aria-label="Projects">
      {keys.map((k) => (
        <li key={k.id} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: k.color }} />
          {k.name}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Project colours ---------- */

/**
 * The one project-colour map for the app: built from all the time you can see, so a project has the
 * same colour on every page. { projectOf(subtaskId), colorOf(projectId), keyOf(projectId), named }.
 */
export function useProjectColorMap() {
  const { teamEntries, allIndex } = useStore();
  return useProjectColors(teamEntries, allIndex);
}

/* ---------- Stacked bar chart ---------- */

/** A round top for the scale, in seconds. */
export function niceTop(seconds) {
  const h = seconds / 3600;
  const step = h <= 4 ? 2 : h <= 12 ? 4 : h <= 40 ? 10 : h <= 100 ? 20 : 50;
  return Math.max(step, Math.ceil(h / step) * step) * 3600;
}

/**
 * Bars stacked by project in the project colours, with an optional dashed target.
 * buckets: [{ from, label, long, current, parts: { [key]: seconds }, total }]; keys: [{ id, name, color }].
 * The target's label sits above the plot so it never covers a bar. Today's label is bold.
 */
export function StackedBarChart({ buckets, keys, target = 0, targetLabel, minHeight = "min-h-52", onPick }) {
  const [hover, setHover] = useState(null);
  const top = niceTop(Math.max(target, ...buckets.map((b) => b.total), 3600));
  const pct = (s) => `${(s / top) * 100}%`;
  const dense = buckets.length > 16;

  return (
    <div className="flex flex-1 flex-col">
      {target > 0 && (
        <p className="mb-2 flex items-center justify-end gap-1.5 text-xs font-medium text-stone-600">
          <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-stone-400" />
          {targetLabel ?? `Target ${formatHours(target)}`}
        </p>
      )}
      <div className={cx("relative flex-1", minHeight)}>
        {/* scale */}
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${f * 100}%` }}>
            <span className="w-8 translate-y-1/2 text-right text-xs text-stone-500 tabular-nums">{Math.round((top * f) / 3600)}h</span>
            <span className={cx("h-px flex-1 translate-y-1/2", f ? "bg-[var(--line)]" : "bg-stone-300")} />
          </div>
        ))}

        {/* target line (its label is above the plot) */}
        {target > 0 && <div aria-hidden="true" className="pointer-events-none absolute right-0 left-10 z-10 border-t-2 border-dashed border-stone-400" style={{ bottom: pct(target) }} />}

        {/* bars */}
        <div className={cx("absolute inset-y-0 right-0 left-10 flex items-end", dense ? "gap-1" : "gap-2 sm:gap-3")} onMouseLeave={() => setHover(null)}>
          {buckets.map((b, i) => {
            const shown = keys.filter((k) => b.parts[k.id]);
            const label = `${b.long}: ${formatHours(b.total)}${shown.length ? ` (${shown.map((k) => `${k.name} ${formatHours(b.parts[k.id])}`).join(", ")})` : ""}`;
            const edge = i < 2 ? "left-0" : i > buckets.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
            return (
              <button
                key={b.from}
                type="button"
                aria-label={label}
                onClick={onPick && (() => onPick(b))}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-md outline-offset-2"
              >
                {hover === i && b.total > 0 && (
                  <Tip
                    className={edge}
                    style={{ bottom: `calc(${pct(b.total)} + 8px)` }}
                    title={b.long}
                    rows={shown.map((k) => ({ key: k.id, label: k.name, color: k.color, value: formatHours(b.parts[k.id]) }))}
                    total={formatHours(b.total)}
                  />
                )}
                <span
                  className="flex w-full max-w-12 origin-bottom animate-grow-y flex-col-reverse gap-[2px] transition-[filter] group-hover:brightness-95 motion-reduce:animate-none"
                  style={{ height: pct(b.total), animationDelay: `${i * 25}ms` }}
                >
                  {shown.map((k, j) => (
                    <span key={k.id} className={cx("block min-h-px", j === shown.length - 1 && "rounded-t-[4px]")} style={{ height: `${(b.parts[k.id] / b.total) * 100}%`, background: k.color }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* labels */}
      <div className={cx("mt-2 flex pl-10", dense ? "gap-1" : "gap-2 sm:gap-3")} aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={b.from} className={cx("min-w-0 flex-1 truncate text-center text-xs tabular-nums", b.current ? "font-semibold text-stone-900" : "text-stone-500", dense && i % 2 && "max-sm:invisible")}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}
