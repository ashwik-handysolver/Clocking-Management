import { useState } from "react";
import { Pencil, Target } from "lucide-react";
import { formatDate, formatHours } from "../../../lib/time";
import { settingsInput } from "../../account/parts";
import { useDialogs } from "../../dialogs";
import { Button, Popover, cx } from "../../ui";
import Section from "./Section";

const R = 42;
const MAX_HOURS = 400;
const ROUND = 2 * Math.PI * R;
const PACE = {
  on: { label: () => "On pace", pill: "border-emerald-400/20 bg-emerald-400/10 text-emerald-700", dot: "bg-emerald-500" },
  ahead: { label: (s) => `${formatHours(s)} ahead`, pill: "border-emerald-400/20 bg-emerald-400/10 text-emerald-700", dot: "bg-emerald-500" },
  behind: { label: (s) => `${formatHours(s)} behind`, pill: "border-amber-400/20 bg-amber-400/10 text-amber-700", dot: "bg-amber-500" },
};

/**
 * This month's hours against the hours you set for a month, or 8h a workday.
 * @param {{ progress: ReturnType<typeof import("./metrics").monthProgress>, hours: number | null | undefined, onSave: (hours: number | null) => Promise<void>, now: number }} props
 */
export default function MonthTarget({ progress, hours, onSave, now }) {
  const { logged, goal, pct, diff, pace } = progress;
  const target = goal / 3600;
  const { label, pill, dot } = PACE[pace] ?? {};
  return (
    <Section
      icon={Target}
      title="Monthly target"
      action={
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs text-stone-500">{formatDate(now, { month: "long" })}</span>
          {pace && <SetHours target={target} custom={hours !== null} onSave={onSave} />}
        </span>
      }
    >
      <div className="flex items-center gap-5">
        <div className="relative size-24 shrink-0" role="img" aria-label={`${Math.round(pct)}% of this month's hours`}>
          <svg viewBox="0 0 100 100" className="size-full -rotate-90">
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="8" className="stroke-track" />
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * ROUND} ${ROUND}`}
              className={cx("transition-[stroke-dasharray] duration-700 ease-smooth", pct > 0 ? "stroke-stone-700" : "stroke-transparent")}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-mono text-sm font-bold text-stone-900 tabular-nums">{pace ? `${Math.round(pct)}%` : ""}</span>
        </div>
        <div className="min-w-0 space-y-2">
          <p className="font-mono whitespace-nowrap tabular-nums">
            <span className="text-xl font-bold tracking-tight text-stone-900">{formatHours(logged)}</span>
            {pace && <span className="text-sm text-stone-500"> / {target}h</span>}
          </p>
          {pace && (
          <span className={cx("inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-xs font-medium tabular-nums", pill)}>
            <span className={cx("size-1.5 rounded-full", dot)} />
            {label(Math.abs(diff))}
          </span>
          )}
        </div>
      </div>
    </Section>
  );
}

/** `custom`: the target is a number they set, so it can be reset. */
function SetHours({ target, custom, onSave }) {
  return (
    <Popover
      fit="content"
      className="w-60"
      trigger={({ toggle, open }) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-label="Set my hours" className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900", open && "bg-stone-100 text-stone-900")}>
          <Pencil className="size-3.5" />
          Set my hours
        </button>
      )}
    >
      {(close) => <HoursForm target={target} custom={custom} onSave={onSave} close={close} />}
    </Popover>
  );
}

function HoursForm({ target, custom, onSave, close }) {
  const { toast } = useDialogs();
  const [value, setValue] = useState(String(target));
  const [busy, setBusy] = useState(false);
  const number = Number(value);
  const valid = number >= 1 && number <= MAX_HOURS;

  const save = async (next) => {
    setBusy(true);
    try {
      await onSave(next);
      toast(next ? "Hours saved" : "Back to 8h a day");
      close();
    } catch (err) {
      toast(`Couldn't save: ${err.message ?? err}`, "error");
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      className="space-y-3 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) save(Math.round(number * 10) / 10);
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-stone-600">Hours per month</span>
        <input autoFocus type="number" inputMode="decimal" min="1" max={MAX_HOURS} step="any" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={value !== "" && !valid} className={cx(settingsInput, "font-mono tabular-nums")} />
        {value !== "" && !valid && <span className="mt-1.5 block text-xs font-medium text-red-600">1 to {MAX_HOURS}</span>}
      </label>
      <div className="flex justify-end gap-2">
        {custom && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => save(null)}>
            Reset
          </Button>
        )}
        <Button size="sm" type="submit" variant="primary" disabled={!valid || busy || number === target}>
          Save
        </Button>
      </div>
    </form>
  );
}
