import { useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { formatTime } from "../../../lib/time";
import { useStore } from "../../../store/store";
import { cx } from "../../ui";

const WAIT = 800; // ms after the last key before saving
const MAX = 2000;

/**
 * The note on one of your own clockings, saved as you type. Mount it with key={entry.id}.
 * A save only counts once the database confirms it stored the text; otherwise what you typed stays
 * in the box and it says so.
 */
export default function SessionNote({ entry }) {
  const { actions } = useStore();
  const [text, setText] = useState(entry.note ?? "");
  const [state, setState] = useState(/** @type {"idle" | "saving" | "saved" | "failed"} */ ("idle"));
  const box = useRef(null);
  const saved = useRef(entry.note ?? ""); // what the database last confirmed
  const draft = useRef(text);
  const queue = useRef(Promise.resolve());
  const alive = useRef(true);
  draft.current = text;

  // One save at a time, always of the newest text.
  const save = () => {
    queue.current = queue.current.then(async () => {
      const value = draft.current.trim();
      if (value === saved.current) return;
      if (alive.current) setState("saving");
      try {
        await actions.setEntryNote(entry.id, value);
        saved.current = value;
        if (alive.current) setState("saved");
      } catch {
        if (alive.current) setState("failed");
      }
    });
  };
  const saveNow = useRef(save);
  saveNow.current = save;

  useEffect(() => {
    if (text.trim() === saved.current) return;
    const t = setTimeout(() => saveNow.current(), WAIT);
    return () => clearTimeout(t);
  }, [text]);

  // Leaving (another subtask, another page): save what's pending.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      saveNow.current();
    };
  }, []);

  // Changed elsewhere while nothing is being typed here.
  useEffect(() => {
    const incoming = entry.note ?? "";
    if (incoming === saved.current) return;
    if (draft.current.trim() === saved.current) setText(incoming);
    saved.current = incoming;
  }, [entry.note]);

  // Grows with its text.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  return (
    <div>
      <textarea
        ref={box}
        rows={1}
        value={text}
        maxLength={MAX}
        onChange={(e) => {
          setText(e.target.value);
          setState("idle");
        }}
        onBlur={save}
        placeholder="+ Add session notes…"
        aria-label="Session notes"
        className="block w-full resize-none overflow-hidden rounded-lg border border-transparent bg-stone-100 px-3 py-2 text-sm leading-relaxed text-stone-900 outline-none transition-colors placeholder:text-stone-500 hover:border-stone-200 focus:border-stone-300 focus:bg-surface"
      />
      <p aria-live="polite" className="mt-1.5 flex h-4 items-center justify-between font-mono text-[11px] text-stone-500 tabular-nums">
        <span>
          {formatTime(entry.start)}–{entry.end ? formatTime(entry.end) : "now"}
        </span>
        <span className={cx("flex items-center gap-1 font-sans", state === "failed" && "text-red-600")}>
          {state === "saving" && <Loader2 className="size-3 animate-spin" />}
          {state === "saved" && (
            <>
              <Check className="size-3" /> Saved
            </>
          )}
          {state === "failed" && "Not saved"}
        </span>
      </p>
    </div>
  );
}
