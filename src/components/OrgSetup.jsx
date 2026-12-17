import { useEffect, useState } from "react";
import { Building2, LogIn, Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { acceptInvite, createOrg, myInvites } from "../store/db";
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
          <h1 className="text-xl font-black tracking-tight text-stone-900">Set up your organization</h1>
        </div>

        {invites.length > 0 && (
          <section className="mb-6">
            <h2 className="mb-2 text-xs font-bold text-stone-600">Invitations</h2>
            <ul className="space-y-2">
              {invites.map((inv) => (
                <li key={inv.token} className="flex items-center gap-3 rounded-xl bg-stone-50 px-3 py-2.5 ring-1 ring-stone-900/5">
                  <Building2 className="size-4 shrink-0 text-stone-400" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{inv.orgName}</span>
                  <Button size="sm" variant="primary" icon={LogIn} disabled={busy} onClick={() => run(() => acceptInvite(inv.token))}>
                    Join
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <form onSubmit={create} noValidate className="space-y-4">
          {invites.length > 0 && <h2 className="text-xs font-bold text-stone-600">Or start your own</h2>}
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
          <button type="button" onClick={() => supabase.auth.signOut({ scope: "local" })} className="shrink-0 font-bold text-stone-600 hover:text-stone-900">
            Sign out
          </button>
        </p>
      </Card>
    </div>
  );
}
