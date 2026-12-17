import { useEffect, useState } from "react";
import { Copy, Crown, Mail, X } from "lucide-react";
import { cancelInvite, inviteLink, inviteMembers, listInvites } from "../../store/db";
import { useDialogs } from "../dialogs";
import { Segmented } from "./AdminPage";
import { Button, Card, Field, Modal, cx, inputClass } from "../ui";

const RESULT = { invited: "Invited", pending: "Already invited", member: "Already in the team", invalid: "Not an email" };

const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function useCopy() {
  const { toast } = useDialogs();
  return async (text, done = "Link copied") => {
    try {
      await navigator.clipboard.writeText(text);
      toast(done);
    } catch {
      toast("Couldn't copy", "error");
    }
  };
}

/** Admin: paste any number of emails (from a sheet, a chat, one per line), pick their access, invite them all. */
export function InviteDialog({ onClose, onInvited }) {
  const [text, setText] = useState("");
  const [admin, setAdmin] = useState("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState(null); // [{ email, result, token }]
  const copy = useCopy();

  const emails = [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];

  const send = async (e) => {
    e.preventDefault();
    if (!emails.length) return setError("Add at least one email");
    if (emails.length > 200) return setError("Up to 200 at a time");
    setBusy(true);
    setError("");
    try {
      const rows = await inviteMembers(emails, admin === "admin");
      const open = new Map((await listInvites()).map((i) => [i.email, i.token]));
      setResults(rows.map((r) => ({ ...r, token: open.get(r.email) })));
      onInvited?.();
    } catch (err) {
      setError(err.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  if (results) {
    const withLinks = results.filter((r) => r.token);
    const sent = results.filter((r) => r.result === "invited").length;
    return (
      <Modal
        title={`${sent} invited`}
        icon={Mail}
        onClose={onClose}
        footer={
          <>
            {withLinks.length > 1 && (
              <Button icon={Copy} onClick={() => copy(withLinks.map((r) => `${r.email}  ${inviteLink(r.token)}`).join("\n"), "Links copied")}>
                Copy all links
              </Button>
            )}
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        }
      >
        <ul className="divide-y divide-stone-100">
          {results.map((r) => (
            <li key={r.email} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-stone-900">{r.email}</span>
                <span className={cx("text-xs", r.result === "invalid" ? "text-red-600" : r.result === "invited" ? "text-emerald-700" : "text-stone-500")}>
                  {RESULT[r.result] ?? r.result}
                </span>
              </span>
              {r.token && <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(inviteLink(r.token))}>Copy link</Button>}
            </li>
          ))}
        </ul>
      </Modal>
    );
  }

  return (
    <Modal
      as="form"
      onSubmit={send}
      noValidate
      title="Invite people"
      icon={Mail}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !emails.length}>
            {emails.length > 1 ? `Invite ${emails.length}` : "Invite"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Emails" error={error}>
          <textarea
            data-autofocus
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"amy@company.com\nraj@company.com"}
            className={cx(inputClass, "h-auto resize-y py-2.5 leading-relaxed")}
          />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-bold text-stone-600">Access</span>
          <Segmented
            label="Access"
            value={admin}
            onChange={setAdmin}
            options={[
              ["member", "Team member"],
              ["admin", "Admin"],
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}

/** Admin: invites nobody has accepted yet, with their link and a way to cancel. `version` reloads the list. */
export function PendingInvites({ version }) {
  const [invites, setInvites] = useState([]);
  const { toast } = useDialogs();
  const copy = useCopy();

  useEffect(() => {
    let alive = true;
    listInvites()
      .then((rows) => alive && setInvites(rows))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [version]);

  if (!invites.length) return null;

  const cancel = async (inv) => {
    try {
      await cancelInvite(inv.id);
      setInvites((list) => list.filter((i) => i.id !== inv.id));
      toast("Invite cancelled");
    } catch (err) {
      toast(`Couldn't cancel: ${err.message ?? err}`, "error");
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-[var(--line)] bg-stone-50 px-4 py-1.5">
        <p className="text-xs font-medium text-stone-600">Invited ({invites.length})</p>
      </div>
      <ul className="divide-y divide-stone-200/60">
        {invites.map((inv) => {
          const expired = inv.expiresAt < Date.now();
          return (
            <li key={inv.id} className="flex items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-stone-900">
                  {inv.email}
                  {inv.isAdmin && (
                    <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">
                      <Crown className="size-3" /> Admin
                    </span>
                  )}
                </span>
                <span className={cx("text-xs", expired ? "text-amber-600" : "text-stone-500")}>{expired ? "Expired" : `Until ${day(inv.expiresAt)}`}</span>
              </span>
              {!expired && (
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(inviteLink(inv.token))}>
                  Copy link
                </Button>
              )}
              <Button size="sm" variant="dangerGhost" iconOnly icon={X} aria-label={`Cancel invite for ${inv.email}`} title="Cancel invite" onClick={() => cancel(inv)} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
