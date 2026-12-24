import { useState } from "react";
import { saveOrgSettings } from "../../store/db";
import { useStore } from "../../store/store";
import { Row, SettingsCard, Switch } from "../account/parts";
import { useDialogs } from "../dialogs";
import { Select } from "../ui";
import { AdminPage } from "./AdminPage";

/**
 * Where the daily averages show: client by client for client hours, project by project inside projects.
 * The admin's; saved for everyone in the organization, and off until switched on.
 */
export default function SettingsPage() {
  const { state, index } = useStore();
  const byName = (a, b) => a.label.localeCompare(b.label);
  const open = state.items.filter((i) => !i.archived);
  // Only clients with client hours have averages to show.
  const clients = open.filter((i) => i.type === "client" && i.budgetHours).map((c) => ({ value: c.id, label: c.name })).sort(byName);
  const projects = open
    .filter((i) => i.type === "project")
    .map((p) => ({ project: p, client: index.get(p.parentId) }))
    .filter((x) => x.client && !x.client.archived && x.client.budgetHours)
    .map((x) => ({ value: x.project.id, label: `${x.client.name} · ${x.project.name}` }))
    .sort(byName);

  return (
    <AdminPage title="Settings">
      <div className="@container/settings max-w-2xl">
        <SettingsCard title="Daily averages">
          <Choice
            label="Client hours"
            kind="client"
            setting="clientIds"
            options={clients}
            about="Current and Required Average on the dashboard, client page and reports."
          />
          <Choice
            label="Projects"
            kind="project"
            setting="projectIds"
            options={projects}
            about="The project's Current Average and the client's Required Average inside the project."
          />
        </SettingsCard>
      </div>
    </AdminPage>
  );
}

/** Pick one from the list, then switch its averages on or off. Below: everything switched on. */
function Choice({ label, kind, setting, options, about }) {
  const { state, reload } = useStore();
  const { toast } = useDialogs();
  const [picked, setPicked] = useState(null);
  const [saving, setSaving] = useState(null); // the list being saved
  const current = options.find((o) => o.value === picked) ?? options[0];
  const ids = saving ?? state.settings?.[setting] ?? [];
  const shown = options.filter((o) => ids.includes(o.value));

  const change = async (on) => {
    const next = on ? [...ids, current.value] : ids.filter((id) => id !== current.value);
    setSaving(next);
    try {
      await saveOrgSettings({ [setting]: next });
      await reload();
    } catch (err) {
      toast(`Couldn't save the setting: ${err.message ?? err}`, "error");
    } finally {
      setSaving(null);
    }
  };

  return (
    <Row label={label}>
      {!current ? (
        <p className="pt-2 text-sm text-stone-500">No {kind} with client hours yet</p>
      ) : (
        <>
          <div className="flex items-start gap-3">
            <Select
              aria-label={`Choose a ${kind}`}
              value={current.value}
              onChange={(e) => setPicked(e.target.value)}
              options={options.map((o) => ({ value: o.value, label: ids.includes(o.value) ? `${o.label} (shown)` : o.label }))}
              className="!h-9 min-w-0 flex-1"
            />
            <Switch label={`Show daily averages for ${current.label}`} on={ids.includes(current.value)} disabled={!!saving} onChange={change} />
          </div>
          <p className="mt-2 text-xs text-stone-500">{about}</p>
          <p className="mt-1 text-xs text-stone-500">
            {shown.length ? (
              <>
                Shown for: <span className="font-medium text-stone-700">{shown.map((o) => o.label).join(", ")}</span>
              </>
            ) : (
              `Hidden for every ${kind}`
            )}
          </p>
        </>
      )}
    </Row>
  );
}
