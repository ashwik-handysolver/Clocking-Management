import { useEffect, useRef, useState } from "react";
import { ArrowUpDown, ChartColumnBig, Check, ChevronDown, Images, List } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { formatHours, timeAgo } from "../../../lib/time";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { Collapse } from "../../motion";
import { Avatar, Popover, cx } from "../../ui";
import { OTHER, clip, touching } from "./data";
import MemberChart, { NO_TASK } from "./MemberChart";
import { CardHead, Empty, Panel, Pill, ProjectDot, Tip } from "./parts";

/*
 * Team hours, per person, split by the tasks they worked on (or by project).
 * Each bar is scaled to the busiest person; tasks under 5% of someone's time fold into grey "Other".
 * People with no time in the period fold into one line.
 * Chart view (the default) draws the same rows as columns; picking a column opens that person in the list.
 */

const VIEW_KEY = "cw.teamHours.view";
const VIEWS = [
  [
    "chart",
    <span key="c" className="inline-flex items-center gap-1">
      <ChartColumnBig className="size-3.5" aria-hidden="true" />
      Chart
    </span>,
  ],
  [
    "list",
    <span key="l" className="inline-flex items-center gap-1">
      <List className="size-3.5" aria-hidden="true" />
      List
    </span>,
  ],
];
const savedView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "chart";
  } catch {
    return "chart";
  }
};

const SMALL = 0.05;
const SORTS = [
  ["hours", "Most hours"],
  ["tasks", "Most tasks"],
  ["name", "A–Z"],
];

/** The bar's pieces for one person: [{ key, label, sub, seconds, color }]. */
function segmentsOf(row, by, colors) {
  let pieces;
  if (by === "project") {
    const map = new Map();
    for (const t of row.tasks) {
      const id = t.project?.id ?? "none";
      const p = map.get(id) ?? { key: id, label: t.project?.name ?? "No project", seconds: 0, color: t.color, count: 0 };
      p.seconds += t.seconds;
      p.count += 1;
      map.set(id, p);
    }
    pieces = [...map.values()].map((p) => ({ ...p, sub: `${p.count} ${p.count === 1 ? "task" : "tasks"}` }));
  } else {
    pieces = row.tasks.map((t) => ({ key: t.id ?? NO_TASK.id, label: t.id ? (t.sub?.name ?? "Subtask") : NO_TASK.name, sub: t.project?.name, seconds: t.seconds, color: t.color }));
  }
  pieces.sort((a, b) => b.seconds - a.seconds);
  const big = pieces.filter((x) => x.seconds >= row.total * SMALL);
  const small = pieces.filter((x) => x.seconds < row.total * SMALL);
  if (small.length) big.push({ key: OTHER.id, label: "Other", sub: `${small.length} small`, seconds: small.reduce((a, x) => a + x.seconds, 0), color: OTHER.color });
  return big;
}

export default function TeamTasks({ p, team, entries, now, colors }) {
  const { allIndex: index } = useStore();
  const [by, setBy] = useState("task");
  const [sort, setSort] = useState("hours");
  const [open, setOpen] = useState(null);
  const [showIdle, setShowIdle] = useState(false);
  const [hover, setHover] = useState(null); // "memberId:segmentKey"
  const [view, setViewState] = useState(savedView);
  const scrollTo = useRef(null);
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: just don't remember */
    }
  };
  // A column was picked: open that person in the list.
  const pick = (id) => {
    setView("list");
    if (id) (setOpen(id), (scrollTo.current = id));
  };
  useEffect(() => {
    if (view !== "list" || !scrollTo.current) return;
    const el = document.getElementById(`team-row-${scrollTo.current}`);
    scrollTo.current = null;
    el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    el?.querySelector("button")?.focus({ preventScroll: true });
  }, [view, open]);

  const live = new Set(entries.filter((e) => e.end == null).map((e) => e.memberId));
  const inPeriod = touching(entries, p.from, p.end, now);
  const rows = team.map((m) => {
    const seconds = new Map();
    for (const e of inPeriod) {
      if (e.memberId !== m.id) continue;
      const s = clip(e, p.from, p.end, now);
      if (s) seconds.set(e.subtaskId, (seconds.get(e.subtaskId) ?? 0) + s);
    }
    const tasks = [...seconds].map(([id, s]) => {
      if (!id) return { id: null, sub: null, project: null, color: NO_TASK.color, seconds: s };
      const project = colors.projectOf(id);
      return { id, sub: index.get(id), project, color: colors.colorOf(project?.id), seconds: s };
    });
    tasks.sort((a, b) => b.seconds - a.seconds);
    return { m, tasks, total: tasks.reduce((a, t) => a + t.seconds, 0) };
  });
  const order = {
    hours: (a, b) => b.total - a.total,
    tasks: (a, b) => b.tasks.length - a.tasks.length || b.total - a.total,
    name: (a, b) => a.m.name.localeCompare(b.m.name),
  }[sort];
  const active = rows.filter((r) => r.total > 0).sort(order);
  const idle = rows.filter((r) => !r.total).sort((a, b) => a.m.name.localeCompare(b.m.name));
  const max = Math.max(...active.map((r) => r.total), 1);
  const lastWorked = (id) => Math.max(0, ...entries.filter((e) => e.memberId === id && e.end).map((e) => e.end));

  return (
    <Panel>
      <CardHead title="Team hours" sub={`Tasks worked on · ${p.label}`}>
        <Segmented size="sm" label="View" value={view} onChange={setView} options={VIEWS} />
        <Segmented
          size="sm"
          label="Split by"
          value={by}
          onChange={setBy}
          options={[
            ["task", "By task"],
            ["project", "By project"],
          ]}
        />
        {view === "list" && (
          <Popover
            align="right"
            className="w-40 p-1"
            trigger={({ toggle, open: menuOpen }) => (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={menuOpen}
                aria-label="Sort"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              >
                <ArrowUpDown className="size-3.5" />
                {SORTS.find(([k]) => k === sort)[1]}
              </button>
            )}
          >
            {(close) =>
              SORTS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => (setSort(k), close())}
                  className="flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-left text-sm text-stone-700 hover:bg-stone-100"
                >
                  {label}
                  {sort === k && <Check className="size-4 text-indigo-600 dark:text-indigo-300" />}
                </button>
              ))
            }
          </Popover>
        )}
      </CardHead>

      <div key={view} className="chart-fade flex flex-1 flex-col">
        {view === "chart" ? (
          <MemberChart rows={rows} by={by} colors={colors} live={live} label={p.label} onPick={pick} />
        ) : (
          <>
            {!active.length && <Empty title="No time yet">{p.label}</Empty>}

            <ul className="space-y-1">
              {active.map((r) => {
                const segs = segmentsOf(r, by, colors);
                const isOpen = open === r.m.id;
                const panelId = `team-tasks-${r.m.id}`;
                return (
                  <li key={r.m.id} id={`team-row-${r.m.id}`} className="-mx-2 scroll-mt-24 rounded-xl px-2 py-2 transition-colors hover:bg-stone-50/70">
                    <button type="button" onClick={() => setOpen(isOpen ? null : r.m.id)} aria-expanded={isOpen} aria-controls={panelId} className="flex w-full items-center gap-3 text-left">
                      <Avatar member={r.m} size="sm" className={cx(live.has(r.m.id) && "ring-2 ring-accent ring-offset-2 ring-offset-surface")} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-stone-900">{r.m.name}</span>
                        <span className="block text-xs text-stone-500">
                          {r.tasks.length} {r.tasks.length === 1 ? "task" : "tasks"}
                          {live.has(r.m.id) && " · live"}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-stone-900 tabular-nums">{formatHours(r.total)}</span>
                      <ChevronDown className={cx("size-4 shrink-0 text-stone-400 transition-transform", isOpen && "rotate-180")} />
                    </button>

                    {/* The bar: one piece per task (or project), each focusable for its numbers */}
                    <div className="mt-2 ml-10 flex h-2.5 gap-[2px]" style={{ width: `calc((100% - 2.5rem) * ${r.total / max})` }} onMouseLeave={() => setHover(null)}>
                      {segs.map((s, i) => {
                        const id = `${r.m.id}:${s.key}`;
                        const share = Math.round((s.seconds / r.total) * 100);
                        return (
                          <span
                            key={s.key}
                            tabIndex={0}
                            role="img"
                            aria-label={`${s.label}${s.sub ? `, ${s.sub}` : ""}: ${formatHours(s.seconds)}, ${share}%`}
                            onMouseEnter={() => setHover(id)}
                            onFocus={() => setHover(id)}
                            onBlur={() => setHover(null)}
                            className={cx("relative h-full min-w-[3px] origin-left animate-grow-x motion-reduce:animate-none", i === 0 && "rounded-l-full", i === segs.length - 1 && "rounded-r-full")}
                            style={{ flexGrow: s.seconds, flexBasis: 0, background: s.color }}
                          >
                            {hover === id && (
                              <Tip
                                className="bottom-full left-0 mb-2"
                                title={s.label}
                                rows={[
                                  ...(s.sub ? [{ label: s.sub, value: "" }] : []),
                                  { label: "Time", value: formatHours(s.seconds) },
                                  { label: `Share of ${r.m.name.split(" ")[0]}'s time`, value: `${share}%` },
                                ]}
                              />
                            )}
                          </span>
                        );
                      })}
                    </div>

                    <Collapse open={isOpen}>
                      <ul id={panelId} className="mt-3 ml-10 space-y-1 pb-1">
                        {r.tasks.map((t) => (
                          <li key={t.id ?? NO_TASK.id} className="flex min-h-9 items-center gap-2.5 text-sm">
                            <ProjectDot color={t.color} />
                            {t.id ? (
                              <button
                                type="button"
                                onClick={() => openItem(t.id)}
                                className="min-w-0 flex-1 truncate text-left text-stone-700 hover:text-indigo-700 dark:hover:text-indigo-300"
                                title={t.project?.name}
                              >
                                {t.sub?.name ?? "Subtask"}
                              </button>
                            ) : (
                              <span className="min-w-0 flex-1 truncate text-stone-500">{NO_TASK.name}</span>
                            )}
                            {t.sub?.status && <Pill tone={t.sub.status === "Completed" ? "good" : "none"}>{t.sub.status === "Completed" ? "Done" : t.sub.status}</Pill>}
                            <span className="w-16 shrink-0 text-right text-xs font-semibold text-stone-900 tabular-nums">{formatHours(t.seconds)}</span>
                            <button
                              type="button"
                              onClick={() => navigate("screenshots", null, { subtask: t.id, member: r.m.id })}
                              aria-label={`Screenshots of ${t.sub?.name ?? "this task"}`}
                              title="Screenshots"
                              className="grid size-8 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-900"
                            >
                              <Images className="size-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Collapse>
                  </li>
                );
              })}
            </ul>

            {idle.length > 0 && (
              <div className="mt-auto pt-3">
                <button
                  type="button"
                  onClick={() => setShowIdle((v) => !v)}
                  aria-expanded={showIdle}
                  className="flex min-h-10 w-full items-center gap-3 rounded-lg border-t border-[var(--line)] pt-3 text-left text-xs text-stone-500 hover:text-stone-900"
                >
                  <span className="flex -space-x-1.5">
                    {idle.slice(0, 3).map((r) => (
                      <Avatar key={r.m.id} member={r.m} size="xs" className="opacity-70 ring-2 ring-surface grayscale" />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium text-stone-700">
                      {idle.length} {idle.length === 1 ? "person" : "people"} with no time
                    </span>
                    {" · "}
                    {idle
                      .slice(0, 3)
                      .map((r) => r.m.name.split(" ")[0])
                      .join(", ")}
                    {idle.length > 3 && ` +${idle.length - 3}`}
                  </span>
                  <ChevronDown className={cx("size-4 shrink-0 transition-transform", showIdle && "rotate-180")} />
                </button>
                <Collapse open={showIdle}>
                  <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                    {idle.map((r) => {
                      const last = lastWorked(r.m.id);
                      return (
                        <li key={r.m.id}>
                          <button type="button" onClick={() => navigate("team", r.m.id)} className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 text-left hover:bg-stone-100">
                            <Avatar member={r.m} size="xs" />
                            <span className="min-w-0 flex-1 truncate text-sm text-stone-700">{r.m.name}</span>
                            <span className="shrink-0 text-xs text-stone-500">{last ? timeAgo(last, now) : "Never"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Collapse>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
