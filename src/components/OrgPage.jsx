import { useEffect, useState } from "react";
import { ArrowRightLeft, Crown, LogIn, Pencil, Plus, UserPlus } from "lucide-react";
import { myInvites, renameOrg } from "../store/db";
import { useStore } from "../store/store";
import { AdminPage } from "./admin/AdminPage";
import { InviteDialog, PendingInvites } from "./admin/Invites";
import { sortedTeam } from "./admin/TeamPage";
import { useDialogs } from "./dialogs";
import { CardHead, Empty, Monogram, Pill, Strong } from "./kit";
import { Button, Card, Field, Modal, inputClass } from "./ui";

/** "Admin" with a crown, or "Team member": a quiet chip. */
const RoleChip =({ admin }) => (
  <Pill>
    {admin && <Crown className="size-3" />}
    {admin ? "Admin" : "Team member"}
  </Pill>
);

const ROW = "flex min-h-14 items-center gap-3 px-5 py-2.5";

/** The organization you're in: its name, invites (admins), and your other orgs. */
export default function OrgPage() {
  const { org, orgs, me, state, actions } = useStore();
  const { toast } = useDialogs();
  const [invites, setInvites] = useState([]);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(null); // "invite" | "rename" | "new"
  const [invitesVersion, setInvitesVersion] = useState(0);
  const people = sortedTeam(state.members).length;
  const name = org?.name ?? "—";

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
  const elsewhere = others.length + invites.length;

  return (
    <AdminPage
      title="Organization"
      everyone
      text={
        <>
          <span>
            <Strong>{people}</Strong> {people === 1 ? "person" : "people"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <Strong>{others.length + 1}</Strong> {others.length ? "organizations" : "organization"}
          </span>
        </>
      }
      action={
        me.isAdmin && (
          <Button variant="primary" icon={UserPlus} onClick={() => setDialog("invite")}>
            Invite
          </Button>
        )
      }
    >
      <div className="grid items-start gap-gutter @4xl:grid-cols-2">
        <div className="space-y-gutter">
          <Card className="flex items-center gap-4 p-5">
            <Monogram name={name} className="size-12 rounded-xl text-sm" />
            <div className="min-w-0 flex-1">
              <h2 title={name} className="truncate text-[15px] font-semibold text-stone-900">
                {name}
              </h2>
              <p className="mt-1 flex items-center gap-2 text-xs text-stone-500">
                <RoleChip admin={me.isAdmin} />
                <span className="tabular-nums">
                  {people} {people === 1 ? "person" : "people"}
                </span>
              </p>
            </div>
            {me.isAdmin && (
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setDialog("rename")}>
                Rename
              </Button>
            )}
          </Card>

          {me.isAdmin && <PendingInvites version={invitesVersion} />}
        </div>

        <Card className="overflow-hidden">
          <CardHead title="Other organizations" sub={elsewhere ? String(elsewhere) : null} className="mb-0 px-5 pt-5 pb-3">
            <Button size="sm" variant="ghost" icon={Plus} onClick={() => setDialog("new")}>
              New organization
            </Button>
          </CardHead>
          {!elsewhere ? (
            <Empty title="None yet" className="py-10" />
          ) : (
            <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {others.map((o) => (
                <li key={o.id} className={ROW}>
                  <Monogram name={o.name} />
                  <span title={o.name} className="min-w-0 flex-1 truncate text-[13px] font-medium text-stone-900">
                    {o.name}
                  </span>
                  {o.isClient && !o.isAdmin ? <Pill>Client</Pill> : <RoleChip admin={o.isAdmin} />}
                  <Button size="sm" variant="ghost" icon={ArrowRightLeft} disabled={busy} onClick={() => go(() => actions.switchOrg(o.id))}>
                    Switch
                  </Button>
                </li>
              ))}
              {invites.map((inv) => (
                <li key={inv.token} className={ROW}>
                  <Monogram name={inv.orgName} />
                  <span title={inv.orgName} className="min-w-0 flex-1 truncate text-[13px] font-medium text-stone-900">
                    {inv.orgName}
                  </span>
                  <Pill>Invited</Pill>
                  <Button size="sm" variant="primary" icon={LogIn} disabled={busy} onClick={() => go(() => actions.joinOrg(inv.token))}>
                    Join
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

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
