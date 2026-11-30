import { useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { canCreate, isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";
import { recentClient } from "../quickadd/places";
import QuickAdd from "../quickadd/QuickAdd";
import { useDialogs } from "../dialogs";
import { TYPE_ICON } from "../ItemForm";
import { Button, Popover, cx } from "../ui";

/*
 * The app's one Add button (header, everyone). Team members go straight to the quick-add dialog; the
 * admin first picks from a menu, since they can also add projects and clients.
 */

const KINDS = ["subtask", "task", "project", "client"];
const LABEL = { client: "Client", project: "Project", task: "Task", subtask: "Subtask" };

/** Typing, choosing from a list, or inside a dialog: letters mean something else there. */
const busyTyping = (el) =>
  el?.isContentEditable || el?.closest?.("input, textarea, select, [role=listbox], [role=menu]") || document.querySelector('[role="dialog"]');

export default function AddMenu({ contextId: routeId, page }) {
  const { me, index, entries, teamEntries } = useStore();
  // Clients & Projects with nothing opened shows the latest client, so that's the one you're looking at.
  const contextId = routeId ?? (page === "work" ? recentClient(index, entries, isAdmin(me) ? teamEntries : entries)?.id : undefined);
  const { openItemForm } = useDialogs();
  const [adding, setAdding] = useState(null); // kind being added
  const kinds = KINDS.filter((k) => canCreate(me, k));
  const quick = kinds.filter((k) => k === "subtask" || k === "task");
  // Subtasks and tasks: the one-screen dialog. Clients and projects (admin): their form.
  const add = (k) => (quick.includes(k) ? setAdding(k) : openItemForm({ type: k, lockType: true, contextId }));

  // C: quick add, from anywhere.
  const canQuick = quick.includes("subtask");
  useEffect(() => {
    if (!canQuick) return;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== "c" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.isComposing || e.defaultPrevented || busyTyping(e.target)) return;
      e.preventDefault(); // or the "c" lands in the title box
      setAdding("subtask");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canQuick]);

  return (
    <>
      <Popover
        align="right"
        className="w-52"
        trigger={({ toggle, open }) => (
          <Button
            variant="primary"
            iconOnly
            icon={Plus}
            onClick={() => (quick.length === kinds.length ? setAdding("subtask") : toggle())}
            aria-label="Add"
            aria-expanded={open}
            title="Add (C)"
            aria-keyshortcuts="c"
            // The + turns into an × while the menu is open.
            className={cx("[&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-smooth", open && "[&_svg]:rotate-[135deg]")}
          />
        )}
      >
        {(close) => (
          <div>
            <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-widest text-stone-400 uppercase">Add</p>
            <ul className="stagger">
              {kinds.map((k) => {
                const Icon = TYPE_ICON[k];
                return (
                  <li key={k}>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        add(k);
                      }}
                      className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-brand-50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 group-hover:bg-surface">
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-bold text-stone-800">{LABEL[k]}</span>
                      <ChevronRight className="size-4 shrink-0 text-stone-300 group-hover:text-brand-500" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Popover>
      {adding && <QuickAdd kind={adding} contextId={contextId} onClose={() => setAdding(null)} />}
    </>
  );
}
