import { useMemo, useRef, useState } from "react";
import { Play } from "lucide-react";
import { shortDate } from "../../lib/time";
import { BILLING, BILLING_LABEL, ancestry, dueLimits, dueProblem, isDone } from "../../store/model";
import { assignableMembers, canCreate } from "../../store/permissions";
import { useStore } from "../../store/store";
import { Segmented } from "../admin/AdminPage";
import { useClock } from "../clock";
import { useDialogs } from "../dialogs";
import MemberPicker from "../MemberPicker";
import { Button, Modal, cx } from "../ui";
import ParentPicker from "./ParentPicker";
import { latelyPlaces, recentPlaces } from "./places";

const QUICK = 3; // recent places offered for one-click picking

/** @typedef {"subtask" | "task"} Kind */

const PARENT = { subtask: "task", task: "project" };
const LABEL = { subtask: "Subtask", task: "Task" };
const MAC = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);

/**
 * Add a subtask or task on one screen. Enter creates it; Ctrl/⌘ + Enter creates it and clocks you in.
 * You stay on the page you were on.
 *
 * @param {{ kind?: Kind, contextId?: string, assignees?: string[], onClose: () => void }} props
 *        `contextId`: the item being looked at, which decides where it goes
 */
export default function QuickAdd({ kind: initialKind = "subtask", contextId, assignees: presetAssignees, onClose }) {
  const { state, index, entries, actions, me, memberById } = useStore();
  const { toast, openItemForm } = useDialogs();
  const { clockIn, capturing, busyElsewhere } = useClock();
  const recent = useMemo(() => recentPlaces(index, entries), []); // eslint-disable-line react-hooks/exhaustive-deps
  const lately = useMemo(() => latelyPlaces(index, entries), []); // eslint-disable-line react-hooks/exhaustive-deps
  const assignable = assignableMembers(state.members, me);

  const startAt = (type) => {
    if (!contextId) return (type === "task" ? recent.tasks : recent.projects)[0] ?? "";
    const here = ancestry(index, contextId).find((x) => x.type === type);
    if (here) return here.id;
    // Looking at a client or project: your latest place inside it, or its only one.
    const inside = (id) => ancestry(index, id).some((x) => x.id === contextId);
    const places = [...index.byId.values()].filter((x) => x.type === type && !isDone(x) && inside(x.id));
    return (type === "task" ? recent.tasks : recent.projects).find(inside) ?? (places.length === 1 ? places[0].id : "");
  };

  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState(() => startAt(PARENT[initialKind]));
  const [assignees, setAssignees] = useState(() => presetAssignees ?? (assignable.some((m) => m.id === me.id) ? [me.id] : []));
  const [billing, setBilling] = useState("billable");
  const [due, setDue] = useState("");
  const [errors, setErrors] = useState({});
  const sent = useRef(false); // a double press must not create two
  const title = useRef(null);

  const subtask = kind === "subtask";
  const limits = dueLimits(state.items, { type: kind, parentId });
  const mine = assignees.includes(me.id);
  const cantClock = !mine ? "Assign it to yourself to clock in" : busyElsewhere ? "You're clocked in from another tab or device" : "";

  const switchKind = (k) => {
    // Keep the place: a task's project, or a task you work on in that project.
    const project = parentId ? ancestry(index, parentId).find((x) => x.type === "project")?.id : null;
    const taskIn = recent.tasks.find((id) => index.get(id)?.parentId === project);
    const only = project ? index.childrenOf(project).filter((t) => !isDone(t)) : [];
    setParentId(k === "task" ? project ?? startAt("project") : taskIn ?? (only.length === 1 ? only[0].id : project ? "" : startAt("task")));
    setKind(k);
    setErrors({});
    title.current?.focus();
  };

  /** Creates it and returns its id, or null when something's missing. */
  const create = () => {
    if (sent.current) return null;
    const errs = {};
    if (!name.trim()) errs.name = "Title is required";
    if (index.get(parentId)?.type !== PARENT[kind]) errs.parent = `Choose a ${PARENT[kind]}`;
    if (subtask && !assignees.length) errs.assignees = "Choose at least one person";
    const late = dueProblem(state.items, { type: kind, parentId }, due);
    if (late) errs.due = late;
    setErrors(errs);
    if (Object.keys(errs).length) return null;
    sent.current = true;
    return actions.addItem({
      type: kind, name: name.trim(), description: "", parentId, status: "To do", priority: "Medium", due, estimate: null, tags: [],
      ...(subtask ? { assignees } : { billing }),
    });
  };

  const onCreate = () => {
    if (!create()) return;
    const others = assignees.filter((id) => id !== me.id).map((id) => memberById.get(id)?.name.split(" ")[0]);
    toast(subtask && others.length && !mine ? `Subtask assigned to ${others.join(", ")}` : `${LABEL[kind]} created`);
    onClose();
  };

  // Straight from the click or key press: browsers only allow the share-screen prompt then.
  const onCreateAndClockIn = () => {
    if (cantClock) return;
    const id = create();
    if (!id) return;
    // Already sharing in this tab: the same screen share carries on, with no new prompt.
    const switching = capturing;
    const started = clockIn(id); // says why itself if it doesn't start
    onClose();
    started.then((ok) => toast(ok ? (switching ? "Created · timer switched" : "Created · timer started") : "Subtask created, timer not started"));
  };

  const onKeyDown = (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    subtask ? onCreateAndClockIn() : onCreate();
  };

  const moreFields = () => {
    onClose();
    openItemForm({ type: kind, lockType: true, contextId: parentId || undefined, name, assignees, due, billingStart: billing });
  };

  const error = errors.name ?? errors.parent ?? errors.assignees ?? errors.due;
  return (
    <Modal
      as="form"
      title={`New ${LABEL[kind].toLowerCase()}`}
      onClose={onClose}
      size="lg"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onCreate();
      }}
      onKeyDown={onKeyDown}
      headerExtra={
        canCreate(me, "task") && (
          <Segmented
            size="sm"
            label="What to add"
            value={kind}
            onChange={switchKind}
            options={[
              ["subtask", "Subtask"],
              ["task", "Task"],
            ]}
          />
        )
      }
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={moreFields}>
            More fields
          </Button>
          <Button type="submit" variant={subtask ? "secondary" : "primary"}>
            Create <Kbd>Enter</Kbd>
          </Button>
          {subtask && (
            <Button variant="primary" icon={Play} disabled={!!cantClock} title={cantClock || undefined} onClick={onCreateAndClockIn}>
              Create &amp; Clock In <Kbd>{MAC ? "⌘" : "Ctrl"} ↵</Kbd>
            </Button>
          )}
        </>
      }
    >
      <input
        ref={title}
        data-autofocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={`${LABEL[kind]} title…`}
        aria-label="Title"
        aria-invalid={!!errors.name}
        className="w-full bg-transparent py-1 text-xl font-medium tracking-tight text-stone-900 outline-none placeholder:text-stone-500"
      />
      <div className="mt-3">
        <ParentPicker
          type={PARENT[kind]}
          value={parentId}
          onChange={(id) => {
            setParentId(id);
            setErrors({});
          }}
          recent={(subtask ? lately.tasks : lately.projects).slice(0, QUICK)}
          clientId={contextId ? ancestry(index, contextId)[0]?.id : undefined}
          invalid={!!errors.parent}
          onDone={() => title.current?.focus()}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {subtask ? (
          <div className="w-52 max-w-full">
            <MemberPicker value={assignees} onChange={setAssignees} invalid={!!errors.assignees} />
          </div>
        ) : (
          <Segmented size="sm" label="Billing" value={billing} onChange={setBilling} options={BILLING.map((b) => [b, BILLING_LABEL[b]])} />
        )}
        <label className="flex items-center gap-2 text-sm text-stone-600" title={limits.max ? `By ${shortDate(limits.max)}` : undefined}>
          Due
          <input
            type="date"
            value={due}
            max={limits.max ?? undefined}
            onChange={(e) => setDue(e.target.value)}
            aria-invalid={!!errors.due}
            className={cx("h-9 rounded-lg border bg-surface px-2.5 text-sm text-stone-900 outline-none focus:ring-2 focus:ring-brand-500", errors.due ? "border-red-400" : "border-stone-200")}
          />
        </label>
      </div>
      <p role="alert" className="mt-2 h-4 text-xs font-medium text-red-600">{error}</p>
    </Modal>
  );
}

function Kbd({ children }) {
  return <kbd className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10px] font-medium max-sm:hidden dark:bg-white/10">{children}</kbd>;
}
