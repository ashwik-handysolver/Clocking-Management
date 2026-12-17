import { useEffect, useState } from "react";
import { ArrowRightLeft, Building2, Crown, LogIn, Pencil, Plus, UserPlus } from "lucide-react";
import { myInvites, renameOrg } from "../store/db";
import { useStore } from "../store/store";
import { AdminPage } from "./admin/AdminPage";
import { InviteDialog, PendingInvites } from "./admin/Invites";
import { sortedTeam } from "./admin/TeamPage";
import { useDialogs } from "./dialogs";
import { Button, Card, Field, Modal, inputClass } from "./ui";

const Badge = ({ admin }) => (
  <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">
    {admin && <Crown className="size-3" />}
    {admin ? "Admin" : "Team member"}
  </span>
);

/** The organization you're in: its name, invites (admins), and your other orgs. */
export default function OrgPage() {
  const { org, orgs, me, state, actions } = useStore();
  const { toast } = useDialogs();
  const [invites, setInvites] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // "invite" | "rename" | "new"
  const [invitesVersion, setInvitesVersion] = useState(0);
  const people = sortedTeam(state.members).length;

  useEffect(() => {
    myInvites().then(setInvites).catch(() => {});
  }, []);

  // Switching or joining reloads the app; only a failure comes back here.
  const go = async (job) => {
    setBusy(true);
    try {
      await job();
    } catch (err) {
      setBusy(false);
      toast(`Couldn't switch: ${err.message ?? err}`, "error");
    }
  };

  const others = orgs.filter((o) => !o.current);

  return (
    <AdminPage
      title="Organization"
      everyone
      action={
        me.isAdmin && (
          <Button variant="primary" icon={UserPlus} onClick={() => setDialog("invite")}>
            Invite
          </Button>
        )
      }
    >
      <Card className="flex items-center gap-4 p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">
          <Building2 className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold text-stone-900">{org?.name ?? "—"}</h2>
          <p className="mt-0.5 flex items-center gap-2 text-xs text-stone-500">
            <Badge admin={me.isAdmin} />
            {people} {people === 1 ? "person" : "people"}
          </p>
        </div>
        {me.isAdmin && (
          <Button variant="ghost" icon={Pencil} onClick={() => setDialog("rename")}>
            Rename
          </Button>
        )}
      </Card>

      {me.isAdmin && <PendingInvites version={invitesVersion} />}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--line)] bg-stone-50 px-4 py-1.5">
          <p className="text-xs font-medium text-stone-600">Other organizations</p>
          <Button size="xs" variant="ghost" icon={Plus} onClick={() => setDialog("new")}>
            New organization
          </Button>
        </div>
        {!others.length && !invites.length ? (
          <p className="px-4 py-3 text-sm text-stone-400">None</p>
        ) : (
          <ul className="divide-y divide-stone-200/60">
            {others.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-2.5">
                <Building2 className="size-4 shrink-0 text-stone-400" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{o.name}</span>
                {o.isClient && !o.isAdmin ? (
                  <span className="text-xs text-stone-500">Client</span>
                ) : (
                  <Badge admin={o.isAdmin} />
                )}
                <Button size="sm" variant="ghost" icon={ArrowRightLeft} disabled={busy} onClick={() => go(() => actions.switchOrg(o.id))}>
                  Switch
                </Button>
              </li>
            ))}
            {invites.map((inv) => (
              <li key={inv.token} className="flex items-center gap-3 px-4 py-2.5">
                <Building2 className="size-4 shrink-0 text-stone-400" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{inv.orgName}</span>
                <span className="text-xs text-stone-500">Invited</span>
                <Button size="sm" variant="primary" icon={LogIn} disabled={busy} onClick={() => go(() => actions.joinOrg(inv.token))}>
                  Join
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {dialog === "invite" && <InviteDialog onClose={() => setDialog(null)} onInvited={() => setInvitesVersion((v) => v + 1)} />}
      {(dialog === "rename" || dialog === "new") && <OrgNameDialog kind={dialog} onClose={() => setDialog(null)} />}
    </AdminPage>
  );
}

/** Name a new organization, or rename the current one. */
function OrgNameDialog({ kind, onClose }) {
  const { org, actions, reloadOrgs } = useStore();
  const { toast } = useDialogs();
  const renaming = kind === "rename";
  const [name, setName] = useState(renaming ? (org?.name ?? "") : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return setError("Enter a name");
    setBusy(true);
    try {
      if (renaming) {
        await renameOrg(org.id, value);
        await reloadOrgs();
        toast("Renamed");
        onClose();
      } else {
        await actions.createOrg(value); // reloads into the new org
      }
    } catch (err) {
      setBusy(false);
      setError(err.message ?? String(err));
    }
  };

  return (
    <Modal
      as="form"
      onSubmit={save}
      noValidate
      title={renaming ? "Rename organization" : "New organization"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {renaming ? "Save" : "Create"}
          </Button>
        </>
      }
    >
      <Field label="Name" error={error}>
        <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputClass} />
      </Field>
    </Modal>
  );
}
