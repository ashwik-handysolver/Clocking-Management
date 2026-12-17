import { CardHead } from "../kit";
import { Card, cx } from "../ui";

/** One settings card: its title, then its rows. */
export function SettingsCard({ title, children }) {
  return (
    <Card className="p-5">
      <CardHead title={title} />
      <div className="divide-y divide-[var(--line)]">{children}</div>
    </Card>
  );
}

/** Every text box in settings. */
export const settingsInput =
  "h-9 w-full rounded-lg border border-stone-200 bg-surface px-3 text-sm text-stone-900 outline-none transition-colors placeholder:text-stone-400 hover:border-stone-300 focus:border-transparent focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-stone-100 disabled:text-stone-600 dark:border-white/10 dark:bg-white/[0.04]";

/** One setting: its name on the left, its control on the right (stacked on phones). */
export function Row({ label, htmlFor, required, error, children }) {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className="grid gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0 @xl/settings:grid-cols-[10rem_minmax(0,1fr)]">
      <Label htmlFor={htmlFor} className="pt-2 text-sm font-medium text-stone-700">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </Label>
      <div className="min-w-0 max-w-md">
        {children}
        {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
      </div>
    </div>
  );
}

export function Switch({ on, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cx("relative mt-2 block h-5 w-9 rounded-full transition-colors disabled:opacity-50", on ? "bg-indigo-600 dark:bg-indigo-500" : "bg-stone-300")}
    >
      <span className={cx("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
    </button>
  );
}
