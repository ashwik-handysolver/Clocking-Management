import { useState } from "react";
import { CircleCheck, Pencil, Play, Plus, ScanEye, Square, Trash2, UserPlus } from "lucide-react";
import { navigate, openItem } from "../../../lib/router";
import { addDays, formatDate, formatTime, startOfDay, timeAgo } from "../../../lib/time";
import { useStore } from "../../../store/store";
import { Segmented } from "../../admin/AdminPage";
import { cx } from "../../ui";
import { CardHead, Empty, Panel, Pill, ProjectChip } from "./parts";

/* What happened in the period, as a timeline grouped by day. Each kind of event has its own icon and colour. */

const PAGE = 8;
const FILTERS = [
  ["all", "All"],
  ["timers", "Timers"],
  ["tasks", "Tasks"],
  ["shots", "Screenshots"],
];

const TEAL = "bg-teal-500/10 text-teal-700 dark:text-teal-300";
const GREY = "bg-stone-100 text-stone-500";
const INDIGO = "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
const AMBER = "bg-amber-500/15 text-amber-700 dark:text-amber-300";
const TASK_ICON = { created: Plus, assign: UserPlus, status: CircleCheck, edit: Pencil, delete: Trash2 };

/** { group, icon, tone } for one activity row. */
function kindOf(a) {
  if (a.kind === "same_screen") return { group: "shots", icon: ScanEye, tone: AMBER };
  if (a.kind === "timer") return a.text?.startsWith("started") ? { group: "timers", icon: Play, tone: TEAL } : { group: "timers", icon: Square, tone: GREY };
  return { group: "tasks", icon: TASK_ICON[a.kind] ?? Pencil, tone: INDIGO };
}

function dayLabel(day, now) {
  const today = startOfDay(now);
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return formatDate(day, { weekday: "long", day: "numeric", month: "short" });
}

export default function TeamActivity({ p, now, colors }) {
  const { activity, allIndex: index, memberById } = useStore();
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const inPeriod = activity.filter((a) => a.at >= p.from && a.at < p.end);
  const rows = inPeriod.filter((a) => filter === "all" || kindOf(a).group === filter);
  const visible = rows.slice(0, shown);

  // Group by day, newest first.
  const days = [];
  for (const a of visible) {
    const day = startOfDay(a.at);
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1).items.push(a);
  }

  return (
    <Panel>
      <CardHead title="Team activity" sub={p.label}>
        <Segmented size="sm" label="Show" value={filter} onChange={(f) => (setFilter(f), setShown(PAGE))} options={FILTERS} />
      </CardHead>

      {!rows.length ? (
        <Empty title="Nothing here yet">{p.label}</Empty>
      ) : (
        <div className="space-y-5">
          {days.map(({ day, items }) => (
            <section key={day}>
              <h3 className="mb-3 text-xs font-medium text-stone-500">{dayLabel(day, now)}</h3>
              <ol>
                {items.map((a, i) => {
                  const m = memberById.get(a.memberId);
                  const item = index.get(a.itemId);
                  const project = item && colors.projectOf(item.id);
                  const k = kindOf(a);
                  const Icon = k.icon;
                  const minutes = a.kind === "same_screen" ? a.text?.match(/(\d+)\s*min/)?.[1] : null;
                  return (
                    <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < items.length - 1 && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[13px] w-px bg-[var(--line)]" />}
                      <span className={cx("grid size-7 shrink-0 place-items-center rounded-full", k.tone)}>
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <p className="text-sm text-stone-600">
                          <span className="font-medium text-stone-900">{m?.name.split(" ")[0] ?? "Someone"}</span>{" "}
                          {a.kind === "same_screen" ? (
                            <>
                              <Pill tone="warn" className="align-middle">
                                Same screen{minutes ? ` ${minutes} min` : ""}
                              </Pill>{" "}
                              {m && (
                                <button type="button" onClick={() => navigate("screenshots", null, { member: m.id })} className="text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300">
                                  Screenshots
                                </button>
                              )}
                            </>
                          ) : (
                            a.text
                          )}
                        </p>
                        {item && (
                          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-stone-500">
                            {project && project.id !== item.id && <ProjectChip name={project.name} color={colors.colorOf(project.id)} className="max-w-[40%] shrink-0" />}
                            <button type="button" onClick={() => openItem(item.id)} className="min-w-0 truncate hover:text-indigo-700 dark:hover:text-indigo-300">
                              {item.name}
                            </button>
                          </p>
                        )}
                      </div>
                      <time dateTime={new Date(a.at).toISOString()} title={timeAgo(a.at, now)} className="shrink-0 pt-0.5 text-xs text-stone-500 tabular-nums">
                        {formatTime(a.at)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      {rows.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-auto pt-4 text-left text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300">
          Show more
        </button>
      )}
    </Panel>
  );
}
