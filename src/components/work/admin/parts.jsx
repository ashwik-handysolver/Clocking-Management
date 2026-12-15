import { ArrowDownRight, ArrowUpRight, RotateCw } from "lucide-react";
import { cx } from "../../ui";

/* Small shared pieces of the admin dashboard. */

/** A dashboard card: one style everywhere, stretches to its row's height. */
/** `hero`: the one glass card on the page (Live now); the rest stay nearly solid so numbers stay crisp. */
export function Panel({ className, hero, children, ...props }) {
  return (
    <div className={cx(hero ? "glass-hero" : "card-glass", "flex h-full min-w-0 flex-col rounded-2xl p-5", className)} {...props}>
      {children}
    </div>
  );
}

/** Card title, an optional caption under it, and controls on the right. */
export function CardHead({ title, sub, children, className }) {
  return (
    <div className={cx("mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2", className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-stone-900">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Skeleton({ className }) {
  return <span aria-hidden="true" className={cx("block animate-pulse rounded-md bg-stone-100 motion-reduce:animate-none", className)} />;
}

export function Empty({ title, children, className }) {
  return (
    <div className={cx("flex flex-1 flex-col items-center justify-center gap-1 py-8 text-center", className)}>
      <p className="text-sm font-medium text-stone-900">{title}</p>
      {children && <div className="text-xs text-stone-500">{children}</div>}
    </div>
  );
}

export function LoadError({ onRetry, className }) {
  return (
    <div role="alert" className={cx("flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center", className)}>
      <p className="text-sm font-medium text-stone-900">Couldn't load</p>
      <button type="button" onClick={onRetry} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-400/10">
        <RotateCw className="size-3.5" /> Retry
      </button>
    </div>
  );
}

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

/** Project colour dot + name. */
export function ProjectChip({ name, color, className }) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1.5 text-xs text-stone-500", className)}>
      <ProjectDot color={color} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** Status colours: teal good, amber warning, rose danger, grey nothing yet. Always shown with a label. */
export const TONES = {
  good: { bar: "bg-teal-500", dot: "bg-teal-500", pill: "bg-teal-500/10 text-teal-800 ring-teal-600/20 dark:text-teal-300 dark:ring-teal-400/25", text: "text-teal-700 dark:text-teal-300", hex: "var(--color-teal-500)" },
  warn: { bar: "bg-amber-500", dot: "bg-amber-500", pill: "bg-amber-500/10 text-amber-800 ring-amber-600/25 dark:text-amber-300 dark:ring-amber-400/25", text: "text-amber-700 dark:text-amber-300", hex: "var(--color-amber-500)" },
  bad: { bar: "bg-rose-500", dot: "bg-rose-500", pill: "bg-rose-500/10 text-rose-800 ring-rose-600/20 dark:text-rose-300 dark:ring-rose-400/25", text: "text-rose-700 dark:text-rose-300", hex: "var(--color-rose-500)" },
  none: { bar: "bg-stone-300", dot: "bg-stone-300", pill: "bg-stone-100 text-stone-600 ring-stone-900/5", text: "text-stone-500", hex: "var(--color-stone-300)" },
};

export function Pill({ tone = "none", children, className }) {
  return <span className={cx("inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone].pill, className)}>{children}</span>;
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

/** Dark tooltip box (same look as the other charts). */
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
