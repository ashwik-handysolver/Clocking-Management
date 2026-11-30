import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { removeAvatars, uploadAvatar } from "../../store/db";
import { useStore } from "../../store/store";
import { COLORS } from "../admin/TeamPage";
import { useDialogs } from "../dialogs";
import { Avatar, Button, cx } from "../ui";
import { squareJpeg } from "./avatarImage";
import { Row, settingsInput } from "./parts";

const MAX_BYTES = 15 * 1024 * 1024;

/** Picture: saved straight away, so it isn't part of the form's Save. */
function PictureRow({ children }) {
  const { me, actions } = useStore();
  const { toast, confirm } = useDialogs();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // picking the same file again still triggers
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Choose an image file (JPG, PNG or WebP)", "error");
    if (file.size > MAX_BYTES) return toast("That image is over 15 MB. Choose a smaller one.", "error");
    setBusy(true);
    try {
      const url = await uploadAvatar(me.authUserId, await squareJpeg(file));
      actions.updateMember(me.id, { avatarUrl: url });
      toast("Profile picture updated");
    } catch (err) {
      toast(`Couldn't upload: ${err.message ?? err}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    confirm({
      title: "Remove profile picture?",
      message: "Your initials will show instead.",
      confirmLabel: "Remove",
      danger: true,
      onConfirm: async () => {
        actions.updateMember(me.id, { avatarUrl: "" });
        await removeAvatars(me.authUserId).catch(() => {});
        toast("Profile picture removed");
      },
    });

  return (
    <Row label="Picture">
      <div className="flex items-center gap-4">
        <span className="relative">
          <Avatar member={me} size="lg" />
          {busy && (
            <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-white">
              <Loader2 className="size-5 animate-spin" />
            </span>
          )}
        </span>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} className="hidden" />
        <span className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            {me.avatarUrl ? "Change" : "Upload"}
          </Button>
          {me.avatarUrl && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={remove}>
              Remove
            </Button>
          )}
        </span>
      </div>
      {children}
    </Row>
  );
}

/** Name, job title and avatar colour. Email is the sign-in address: shown, not edited here. */
export default function ProfileSection() {
  const { me, actions } = useStore();
  const { toast } = useDialogs();
  const initial = { name: me.name, role: me.role ?? "", color: me.color };
  const [values, setValues] = useState(initial);
  const [error, setError] = useState("");
  // Pick up changes made elsewhere (e.g. the admin renamed you).
  const key = JSON.stringify(initial);
  const [savedKey, setSavedKey] = useState(key);
  useEffect(() => {
    if (key === savedKey) return;
    setValues(JSON.parse(key));
    setSavedKey(key);
  }, [key, savedKey]);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e?.target ? e.target.value : e }));
  const changed = JSON.stringify(values) !== key;
  const discard = () => {
    setValues(JSON.parse(key));
    setError("");
  };
  const save = (e) => {
    e.preventDefault();
    if (!values.name.trim()) return setError("Your name is required");
    setError("");
    const next = { name: values.name.trim(), role: values.role.trim(), color: values.color };
    actions.updateMember(me.id, next);
    setValues(next);
    toast("Profile saved");
  };

  return (
    <form onSubmit={save} noValidate>
      <div className="divide-y divide-[var(--line)]">
        <PictureRow>
          <div className="mt-4 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Avatar colour">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={values.color === c}
                aria-label={c}
                onClick={() => set("color")(c)}
                style={{ background: c }}
                className={cx("size-6 rounded-full transition", values.color === c ? "ring-2 ring-stone-900 ring-offset-2 ring-offset-surface" : "hover:scale-110")}
              />
            ))}
          </div>
        </PictureRow>
        <Row label="Full name" htmlFor="account-name" required error={error}>
          <input id="account-name" value={values.name} onChange={set("name")} autoComplete="name" aria-invalid={!!error} className={settingsInput} />
        </Row>
        <Row label="Job title" htmlFor="account-role">
          <input id="account-role" value={values.role} onChange={set("role")} placeholder="Team member" className={settingsInput} />
        </Row>
        <Row label="Email" htmlFor="account-email">
          <input id="account-email" value={me.email} disabled className={settingsInput} />
        </Row>
        <Row label="Access">
          <p className="pt-2 text-sm text-stone-900">{me.isAdmin ? "Admin" : "Team member"}</p>
        </Row>
      </div>
      <footer className="flex justify-end gap-2 border-t border-[var(--line)] bg-stone-50 px-5 py-3">
        <Button size="sm" variant="ghost" disabled={!changed} onClick={discard}>
          Discard
        </Button>
        <Button size="sm" type="submit" variant="primary" disabled={!changed}>
          Save changes
        </Button>
      </footer>
    </form>
  );
}
