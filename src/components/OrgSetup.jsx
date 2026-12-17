import { useEffect, useState } from "react";
import { LogIn, Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { acceptInvite, createOrg, myInvites } from "../store/db";
import { Monogram } from "./kit";
import { Button, Card, Field, inputClass } from "./ui";

/**
 * Signed in, but in no organization yet: join one you were invited to, or start your own
 * (you become its admin). `notice` says how an invite link went, if one was used.
 */
export default function OrgSetup({ notice, onDone }) {
  const [email, setEmail] = useState("");
  const [invites, setInvites] = useState([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice?.tone === "error" ? notice.text : "");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
    myInvites().then(setInvites).catch(() => {});
  }, []);

  const run = async (job) => {
    setBusy(true);
    setError("");
    try {
      await job();
      onDone();
    } catch (err) {
      setError(err.message ?? String(err));
      setBusy(false);
    }
  };

  const create = (e) => {
    e.preventDefault();
    if (!name.trim()) return setError("Enter a name");
    run(() => createOrg(name.trim()));
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-4">
      <div className="app-canvas" aria-hidden="true" />
      <Card className="relative z-[1] w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10 shrink-0 rounded-[8px] shadow-soft" />
          <h1 className="text-lg font-semibold text-stone-900">Set up your organization</h1>
        </div>

        {invites.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-2 text-xs font-medium text-stone-500">Invitations</h2>
            <ul className="divide-y divide-[var(--line)] rounded-xl ring-1 ring-[var(--line)]">
              {invites.map((inv) => (
                <li key={inv.token} className="flex min-h-14 items-center gap-3 px-3 py-2.5">
                  <Monogram name={inv.orgName} />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-stone-900">{inv.orgName}</span>
                  <Button size="sm" variant="primary" icon={LogIn} disabled={busy} onClick={() => run(() => acceptInvite(inv.token))}>
                    Join
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <form onSubmit={create} noValidate className="space-y-4">
          {invites.length > 0 && <h2 className="text-xs font-medium text-stone-500">Or start your own</h2>}
          <Field label="Organization name">
            <input data-autofocus autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputClass} />
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" icon={Plus} disabled={busy} className="w-full">
            Create organization
          </Button>
        </form>

        <p className="mt-6 flex items-center justify-between gap-2 text-xs text-stone-500">
          <span className="truncate">{email}</span>
          <button type="button" onClick={() => supabase.auth.signOut({ scope: "local" })} className="shrink-0 font-medium text-stone-600 hover:text-stone-900">
            Sign out
          </button>
        </p>
      </Card>
    </div>
  );
}
