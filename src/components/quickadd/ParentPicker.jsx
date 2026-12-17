import { useMemo, useRef, useState } from "react";
import { Building2, ChevronDown, ChevronRight, CornerDownLeft, Folder, ListChecks, Search } from "lucide-react";
import { ancestry } from "../../store/model";
import { useStore } from "../../store/store";
import { Popover, cx } from "../ui";
import { ItemContext } from "../work/ContextBadges";
import { clientsOf, openTasksOf, projectsOf, searchPlaces } from "./places";

const ICON = { client: Building2, project: Folder, task: ListChecks };
const HOVER_MS = 90; // so crossing other clients on the way to the right column doesn't switch to them
const ROW = "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm";
const HEAD = "px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-stone-500 uppercase";

/**
 * Where the new item goes, as one breadcrumb button. It opens a place browser: recent ones, then clients
 * beside their projects and tasks, with a search across all of them.
 *
 * @param {{ type: "task" | "project", value: string, onChange: (id: string) => void, recent: string[],
 *   clientId?: string, invalid?: boolean, onDone?: () => void }} props
 *        `type`: what can be chosen; `recent`: ids offered first; `clientId`: the client to open on
 */
export default function ParentPicker({ type, value, onChange, recent, clientId, invalid, onDone }) {
  const { index } = useStore();
  const chain = value ? ancestry(index, value) : [];
  return (
    <Popover
      fit
      align="left"
      className="w-[min(36rem,calc(100vw-1rem))]"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          data-parent
          onClick={toggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={chain.length ? `In ${chain.map((x) => x.name).join(", ")}` : `Choose a ${type}`}
          className={cx(
            "field flex h-9 max-w-full min-w-0 items-center gap-2 rounded-lg border px-3 text-sm transition-colors hover:bg-stone-50",
            invalid ? "is-invalid border-red-400" : "border-stone-200",
            open && "ring-2 ring-indigo-500/40",
          )}
        >
          {chain.length ? (
            chain.map((x, i) => {
              const Icon = ICON[x.type];
              return (
                <span key={x.id} title={x.name} className={cx("flex min-w-0 items-center gap-1.5", i === chain.length - 1 ? "font-medium text-stone-900" : "text-stone-500")}>
                  {i > 0 && <span className="text-stone-400">/</span>}
                  <Icon className="size-3.5 shrink-0" />
                  <span className="truncate">{x.name}</span>
                </span>
              );
            })
          ) : (
            <span className="text-stone-500">Choose a {type}</span>
          )}
          <ChevronDown className="size-3.5 shrink-0 text-stone-500" />
        </button>
      )}
    >
      {(close) => (
        <Places
          type={type}
          value={value}
          recent={recent}
          clientId={chain[0]?.id ?? clientId}
          onClose={() => {
            close();
            onDone?.();
          }}
          onPick={(id) => {
            onChange(id);
            close();
            onDone?.();
          }}
        />
      )}
    </Popover>
  );
}

/**
 * The browser itself. The search box keeps the keyboard throughout: Up/Down move, Right/Left cross between
 * clients and their tasks, Enter picks. `at` is the highlighted row: which list, and how far down it.
 */
function Places({ type, value, recent, clientId: startClient, onPick, onClose }) {
  const { items, index } = useStore();
  const [query, setQuery] = useState("");
  const clients = useMemo(() => clientsOf(index), [index]);
  const [clientId, setClientId] = useState(clients.some((c) => c.id === startClient) ? startClient : clients[0]?.id);
  const [at, setAt] = useState({ list: recent.length ? "recent" : "clients", i: 0 });
  const root = useRef(null);
  const timer = useRef(null);
  const searching = query.trim() !== "";

  const found = useMemo(() => (searching ? searchPlaces(index, items, type, query) : []), [searching, index, items, type, query]);
  // The right column: the client's projects, each with its tasks; or, for a new task, the projects themselves.
  const groups = useMemo(() => {
    if (!clientId) return [];
    const projects = projectsOf(index, clientId);
    return type === "task" ? projects.map((project) => ({ project, rows: openTasksOf(index, project.id) })) : [{ project: null, rows: projects }];
  }, [index, clientId, type]);
  const inside = groups.flatMap((g) => g.rows);
  const lists = { found: found.map((x) => x.id), recent, clients: clients.map((c) => c.id), inside: inside.map((x) => x.id) };

  const go = (list, i) => {
    const n = Math.max(0, Math.min(lists[list].length - 1, i));
    setAt({ list, i: n });
    if (list === "clients") setClientId(lists.clients[n]);
    root.current?.querySelector(`[data-place-row="${list}:${lists[list][n]}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const openClient = (id) => {
    setQuery("");
    setClientId(id);
    setAt({ list: "clients", i: lists.clients.indexOf(id) });
  };
  const choose = (id) => {
    const item = index.get(id);
    if (!item) return;
    if (item.type === type) return onPick(id);
    openClient(ancestry(index, id)[0].id); // a client or project: browse it
  };

  const current = searching ? { list: "found", i: at.list === "found" ? at.i : 0 } : at.list === "found" ? { list: "clients", i: lists.clients.indexOf(clientId) } : at;
  const onKeyDown = (e) => {
    e.stopPropagation(); // the dialog's own Enter shortcuts
    if (e.nativeEvent.isComposing) return;
    const { list, i } = current;
    const act = {
      ArrowDown: () => (list === "recent" && i === recent.length - 1 ? go("clients", 0) : go(list, i + 1)),
      ArrowUp: () => (list === "clients" && i === 0 && recent.length ? go("recent", recent.length - 1) : go(list, i - 1)),
      ArrowRight: !searching && list === "clients" && inside.length ? () => go("inside", 0) : null,
      ArrowLeft: !searching && list === "inside" ? () => go("clients", lists.clients.indexOf(clientId)) : null,
      Enter: () => {
        const id = lists[list][i];
        if (list === "clients") inside.length && go("inside", 0);
        else choose(id);
      },
      Escape: () => {
        e.nativeEvent.stopImmediatePropagation(); // closes this, not the dialog
        e.nativeEvent.stopPropagation();
        onClose();
      },
      Tab: () => {}, // focus stays in the search box; Esc leaves
    }[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  };

  const row = (list, id, i, children, extra) => {
    const on = current.list === list && current.i === i;
    return (
      <li
        key={id}
        id={`place-${list}-${id}`}
        data-place-row={`${list}:${id}`}
        role="option"
        aria-selected={id === value}
        onClick={() => choose(id)}
        {...extra}
        className={cx(ROW, on ? "bg-stone-100" : "hover:bg-stone-50", list === "clients" && id === clientId && !on && "bg-stone-100/70")}
      >
        {children}
      </li>
    );
  };
  const Icon = (t) => {
    const I = ICON[t];
    return <I className="size-4 shrink-0 text-stone-500" />;
  };

  return (
    <div ref={root} role="dialog" aria-label={`Choose a ${type}`} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col">
      <label className="flex shrink-0 items-center gap-2 border-b border-[var(--line)] px-2 pb-1.5">
        <Search className="size-4 shrink-0 text-stone-500" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="place-lists"
          aria-activedescendant={lists[current.list]?.[current.i] ? `place-${current.list}-${lists[current.list][current.i]}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(e.target.value.trim() ? { list: "found", i: 0 } : { list: "clients", i: lists.clients.indexOf(clientId) });
          }}
          placeholder="Search client, project, or task..."
          aria-label="Search client, project, or task"
          className="h-9 min-w-0 flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-500"
        />
      </label>

      <div id="place-lists" className="flex min-h-0 flex-1 flex-col">
        {searching ? (
          found.length ? (
            <ul role="listbox" aria-label="Results" className="min-h-0 overflow-y-auto pt-1 scrollbar-thin" data-lenis-prevent>
              {found.map((x, i) =>
                row("found", x.id, i, (
                  <>
                    {Icon(x.type)}
                    <span title={x.name} className={cx("min-w-0 flex-1 truncate", x.type === type ? "font-medium text-stone-900" : "text-stone-600")}>{x.name}</span>
                    <ItemContext id={x.id} className="max-w-[55%] shrink-0" />
                    {current.i === i && x.type === type && <CornerDownLeft className="size-3.5 shrink-0 text-stone-500" />}
                  </>
                )),
              )}
            </ul>
          ) : (
            <p className="px-3 py-8 text-center text-sm text-stone-500">No matches</p>
          )
        ) : (
          <>
            {recent.length > 0 && (
              <section className="shrink-0 border-b border-[var(--line)] pb-1.5">
                <h3 className={HEAD}>Recent {type}s</h3>
                <ul role="listbox" aria-label={`Recent ${type}s`}>
                  {recent.map((id, i) =>
                    row("recent", id, i, (
                      <>
                        {Icon(type)}
                        <span title={index.get(id)?.name} className="min-w-0 flex-1 truncate font-medium text-stone-900">{index.get(id)?.name}</span>
                        <ItemContext id={id} className="max-w-[55%] shrink-0" />
                      </>
                    )),
                  )}
                </ul>
              </section>
            )}
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <section className="flex min-h-0 flex-col border-r border-[var(--line)] pr-1.5">
                <h3 className={HEAD}>Clients</h3>
                <ul role="listbox" aria-label="Clients" className="min-h-0 flex-1 overflow-y-auto scrollbar-thin" data-lenis-prevent onMouseLeave={() => clearTimeout(timer.current)}>
                  {clients.map((c, i) =>
                    row(
                      "clients",
                      c.id,
                      i,
                      <>
                        {Icon("client")}
                        <span title={c.name} className={cx("min-w-0 flex-1 truncate", c.id === clientId ? "font-medium text-stone-900" : "text-stone-700")}>{c.name}</span>
                        <ChevronRight className={cx("size-3.5 shrink-0", c.id === clientId ? "text-stone-700" : "text-stone-400")} />
                      </>,
                      {
                        onMouseEnter: () => {
                          clearTimeout(timer.current);
                          timer.current = setTimeout(() => setClientId(c.id), HOVER_MS);
                        },
                      },
                    ),
                  )}
                </ul>
              </section>
              <section aria-label={index.get(clientId)?.name} className="min-h-0 overflow-y-auto pl-1.5 scrollbar-thin" data-lenis-prevent>
                {groups.map(({ project, rows }) => (
                  <div key={project?.id ?? "projects"}>
                    <h3 title={project?.name} className={cx(HEAD, "truncate")}>{project?.name ?? "Projects"}</h3>
                    {rows.length ? (
                      <ul role="listbox" aria-label={project?.name ?? "Projects"}>
                        {rows.map((x) =>
                          row("inside", x.id, inside.indexOf(x), (
                            <>
                              {Icon(x.type)}
                              <span title={x.name} className="min-w-0 flex-1 truncate font-medium text-stone-900">{x.name}</span>
                            </>
                          )),
                        )}
                      </ul>
                    ) : (
                      <p className="px-2 pb-1.5 text-xs text-stone-500">No open {type}s</p>
                    )}
                  </div>
                ))}
                {!groups.length && <p className="px-2 py-6 text-center text-sm text-stone-500">No projects</p>}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
