import { useState } from "react";
import { Pencil } from "lucide-react";
import { formatHours } from "../../../lib/time";
import { settingsInput } from "../../account/parts";
import { useDialogs } from "../../dialogs";
import { KpiTile, Pill, Ring } from "../../kit";
import { CountUp } from "../../motion";
import { Button, Popover, cx } from "../../ui";

const MAX_HOURS = 400;
const PACE = {
  on: { label: () => "On pace", tone: "good" },
  ahead: { label: (s) => `${formatHours(s)} ahead`, tone: "good" },
  behind: { label: (s) => `${formatHours(s)} behind`, tone: "warn" },
};

/**
 * This month's hours against the hours you set for a month, or 8h a workday.
 * @param {{ progress: ReturnType<typeof import("./metrics").monthProgress>, hours: number | null | undefined, onSave: (hours: number | null) => Promise<void> }} props
 */
export default function MonthTarget({ progress, hours, onSave }) {
  const { logged, goal, pct, diff, pace } = progress;
  const target = goal / 3600;
  const look = PACE[pace];
  return (
    <KpiTile
      label="This month"
      value={
        <>
          <CountUp text={formatHours(logged)} />
          {pace && <span className="text-sm font-normal text-stone-500"> / {target}h</span>}
        </>
      }
      foot={
        pace && (
          <span className="flex flex-wrap items-center justify-between gap-2">
            <Pill tone={look.tone}>{look.label(Math.abs(diff))}</Pill>
            <SetHours target={target} custom={hours !== null} onSave={onSave} />
          </span>
        )
      }
    >
      {pace && <Ring pct={pct} tone={look.tone} label={`${Math.round(pct)}% of this month's hours`} />}
    </KpiTile>
  );
}

/** `custom`: the target is a number they set, so it can be reset. */
function SetHours({ target, custom, onSave }) {
  return (
    <Popover
      fit="content"
      className="w-60"
      trigger={({ toggle, open }) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-label="Set my hours" className={cx("inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900", open && "bg-stone-100 text-stone-900")}>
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
        <input autoFocus type="number" inputMode="decimal" min="1" max={MAX_HOURS} step="any" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={value !== "" && !valid} className={cx(settingsInput, "tabular-nums")} />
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
