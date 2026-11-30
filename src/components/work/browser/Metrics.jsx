import { cx } from "../../ui";

/** A row of small figures with hairlines between them. `items`: [{ label, value, tone? }]. */
export function MetricRow({ items, className }) {
  return (
    <dl className={cx("grid grid-cols-2 gap-px bg-[var(--line)] @lg/pane:grid-cols-4", className)}>
      {items.map(({ label, value, tone }) => (
        <div key={label} className="min-w-0 bg-surface px-4 py-2.5">
          <dt className="text-xs text-stone-500">{label}</dt>
          <dd className={cx("mt-0.5 truncate font-mono text-sm font-bold tabular-nums", tone ?? "text-stone-900")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A thin bar, 0–100. */
export function Bar({ pct, label, tone = "bg-emerald-500" }) {
  return (
    <div role="img" aria-label={label} className="h-1.5 overflow-hidden rounded-full bg-track">
      <div className={cx("h-full rounded-full transition-[width] duration-500 ease-smooth", tone)} style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}
