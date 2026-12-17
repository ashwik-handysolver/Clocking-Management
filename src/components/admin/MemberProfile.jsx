import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Briefcase, MonitorPause, Calendar, Camera, ChevronLeft, ChevronRight, Clock, Copy, Crown, Mail,
  Pencil, PencilLine, Plus, RotateCcw, Settings2, Timer, Trash, UserMinus, UserRound,
} from "lucide-react";
import { useNow } from "../../hooks/useNow";
import { navigate, openItem } from "../../lib/router";
import {
  DAY, dueInfo, formatDate, formatHours, formatTime, fromDateKey, startOfDay, startOfWeek, timeAgo, toDateKey, todayKey,
} from "../../lib/time";
import { ancestry, assigneesOf, entryBilling, entrySeconds, isDone } from "../../store/model";
import { listSnapshots, snapshotUrls } from "../../store/db";
import { useStore } from "../../store/store";
import QuickAdd from "../quickadd/QuickAdd";
import DateRangePicker from "../DateRangePicker";
import { Legend, StackedBars } from "../charts";
import { useDialogs } from "../dialogs";
import { CountUp, DoneName, useReveal } from "../motion";
import { Avatar, Button, Card, EmptyState, Popover, Select, StatusIcon, cx, inputClass } from "../ui";
import { StatStrip, StatTile } from "../work/DashboardParts";
import { OTHER, byProject } from "../work/admin/data";
import { CardHead, Empty, LiveDot, Panel, Pill, Legend as ProjectLegend, StackedBarChart, useProjectColorMap } from "../kit";
import { loadSameScreenCounts } from "../../lib/sameScreen";
import { AdminPage, Segmented } from "./AdminPage";
import { EditMember, sortedTeam, useMemberActions } from "./TeamPage";
import { ItemContext } from "../work/ContextBadges";

/*
 * One team member's profile (admin, from the Team page): who they are, their hours (this week,
 * this month, all time or a custom range), billable share, day-by-day hours, the clients and projects they worked on,
 * their subtasks, latest clockings and latest screenshots.
 */

const RANGES = [
  ["week", "This week"],
  ["month", "This month"],
  ["all", "All time"],
  ["custom", "Custom"],
];
/** `ts` moved by `n` whole months (day clamped to the month's length). */
const addMonths = (ts, n) => {
  const d = new Date(ts);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
};

const monthStart = (now) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};

/** Seconds of `entries` inside [from, to), clipping entries that cross the edges. */
function secondsBetween(entries, from, to, now) {
  let total = 0;
  for (const e of entries) {
    const s = Math.max(e.start, from);
    const end = Math.min(e.end ?? now, to);
    if (end > s) total += (end - s) / 1000;
  }
  return total;
}

/** A card's title row, as on the dashboard (kit CardHead). */
function SectionTitle({ title, sub, children }) {
  return (
    <CardHead title={title} sub={sub}>
      {children}
    </CardHead>
  );
}

export default function MemberProfile({ memberId }) {
  const { state, items, allIndex: index, teamEntries, memberById, me } = useStore();
  const { openEntryForm, toast } = useDialogs();
  const { askRemove, askDelete, allowBack, askAccess } = useMemberActions();
  const member = memberById.get(memberId);
  const mine = useMemo(() => teamEntries.filter((e) => e.memberId === memberId), [teamEntries, memberId]);
  const live = mine.find((e) => e.end == null);
  const now = useNow(Boolean(live), 30_000);
  const [range, setRange] = useState("month");
  const [customFrom, setCustomFrom] = useState(() => toDateKey(monthStart(Date.now())));
  const [customTo, setCustomTo] = useState(() => todayKey());
  const [assigning, setAssigning] = useState(false);
  const [detailTab, setDetailTab] = useState("projects"); // the tabbed card beside the chart
  // Same-screen alerts in the last 30 days (their screenshots unchanged for 10+ minutes while clocked in).
  const [sameScreen, setSameScreen] = useState(null);
  useEffect(() => {
    let alive = true;
    loadSameScreenCounts(Date.now() - 30 * 86_400_000)
      .then((m) => alive && setSameScreen(m.get(memberId) ?? 0))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [memberId]);
  const [editing, setEditing] = useState(false);
  const revealRef = useReveal();

  // Previous / next person, in the Team list's order
  const team = sortedTeam(state.members);
  const at = team.findIndex((m) => m.id === memberId);
  const prev = at > 0 ? team[at - 1] : null;
  const next = at >= 0 && at < team.length - 1 ? team[at + 1] : null;

  if (!member) {
    return (
      <AdminPage title="Team member">
        <Card>
          <EmptyState icon={Briefcase} title="This team member doesn't exist any more" />
        </Card>
      </AdminPage>
    );
  }

  // The chosen period: [from, until)
  const from =
    range === "week" ? startOfWeek(now) : range === "month" ? monthStart(now) : range === "custom" ? fromDateKey(customFrom) : 0;
  const until = range === "custom" ? fromDateKey(customTo) + DAY : now + 1;
  const rangeKey = range === "custom" ? `${customFrom}-${customTo}` : range; // numbers count up again when it changes
  // Named on the tile, so it's clear the hours start again each month (the default).
  const periodLabel =
    range === "month"
      ? formatDate(now, { month: "long" })
      : range === "week"
        ? "this week"
        : range === "all"
          ? "all time"
          : `${formatDate(fromDateKey(customFrom))} – ${formatDate(fromDateKey(customTo))}`;
  const inRange = mine.filter((e) => (e.end ?? now) > from && e.start < until);
  const total = secondsBetween(inRange, from, until, now);
  const sessions = inRange.length;
  const daysWorked = new Set(inRange.map((e) => new Date(e.start).toDateString())).size;

  // Their subtasks
  const assigned = items.filter((s) => s.type === "subtask" && assigneesOf(s).includes(memberId));
  const open = assigned.filter((s) => !isDone(s));

  // Clients and projects they worked on, in the chosen range
  const projectRows = (() => {
    const byProject = new Map();
    for (const e of inRange) {
      const chain = ancestry(index, e.subtaskId);
      const project = chain.find((x) => x.type === "project");
      const client = chain.find((x) => x.type === "client");
      const key = project?.id ?? client?.id ?? "other";
      const row = byProject.get(key) ?? {
        key,
        label: project ? `${client?.name ?? ""} › ${project.name}` : client?.name ?? "Deleted work",
        billable: 0,
        non: 0,
        onClick: project ? () => openItem(project.id) : undefined,
      };
      const secs = secondsBetween([e], from, until, now);
      if (entryBilling(index, e) === "billable") row.billable += secs;
      else row.non += secs;
      byProject.set(key, row);
    }
    return [...byProject.values()].filter((r) => r.billable + r.non > 0).sort((a, b) => b.billable + b.non - (a.billable + a.non));
  })();

  // The team's average per day worked, same period: all hours ÷ every (person, day) with time logged.
  const teamAvg = (() => {
    const perPersonDay = new Map();
    for (const e of teamEntries) {
      if ((e.end ?? now) <= from || e.start >= until) continue;
      const key = `${e.memberId}|${new Date(e.start).toDateString()}`;
      perPersonDay.set(key, (perPersonDay.get(key) ?? 0) + secondsBetween([e], from, until, now));
    }
    const secs = [...perPersonDay.values()].reduce((a, b) => a + b, 0);
    return perPersonDay.size ? secs / perPersonDay.size : 0;
  })();

  const recent = [...mine].sort((a, b) => b.start - a.start).slice(0, 8);
  const lastWorked = mine.reduce((t, e) => Math.max(t, e.end ?? now), 0);
  const role = member.isAdmin ? "Admin" : member.role || "Team member";
  const self = member.id === me.id;
  // Same rules as the Team list: subtasks go to team members (or the admin to themself);
  // admins delete team members, or their own account while another admin remains.
  const canAssign = !member.removedAt && (!member.isAdmin || self);
  const adminCount = team.filter((m) => m.isAdmin).length;
  const canDelete = !member.isAdmin || (self && adminCount > 1);

  return (
    <AdminPage title="Team member">
      <div ref={revealRef} className="@container reveal space-y-4">
        {/* Back to the list, and step through the team without going back */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => navigate("team")}>
            Team
          </Button>
          {at >= 0 && (
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" iconOnly icon={ChevronLeft} disabled={!prev} onClick={() => prev && navigate("team", prev.id)} aria-label={prev ? `Previous: ${prev.name}` : "Previous"} title={prev?.name} />
              <Select
                value={memberId}
                onChange={(e) => navigate("team", e.target.value)}
                options={team.map((m) => ({ value: m.id, label: m.name }))}
                className="!h-9 w-48"
                aria-label="Switch person"
              />
              <span className="hidden shrink-0 tabular-nums text-xs whitespace-nowrap text-stone-500 sm:inline">
                {at + 1} of {team.length}
              </span>
              <Button size="sm" variant="ghost" iconOnly icon={ChevronRight} disabled={!next} onClick={() => next && navigate("team", next.id)} aria-label={next ? `Next: ${next.name}` : "Next"} title={next?.name} />
            </div>
          )}
        </div>

        {/* Who they are */}
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
          <span className="relative shrink-0">
            <Avatar member={member} size="lg" />
            {live && <LiveDot className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface" />}
          </span>
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight text-stone-900">
              {member.name}
              <span className="text-sm font-normal text-stone-500">{role}</span>
              {member.isAdmin && <Crown className="size-4 text-stone-500" aria-label="Admin" />}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 [&_svg]:text-stone-500">
              <span className="flex min-w-0 items-center gap-1.5">
                <Mail className="size-4 shrink-0" /> <span className="truncate">{member.email}</span>
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(member.email)
                      .then(() => toast("Email copied"))
                      .catch(() => toast("Couldn't copy the email", "error"))
                  }
                  aria-label="Copy email"
                  title="Copy email"
                  className="grid size-6 shrink-0 place-items-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                >
                  <Copy className="size-3.5" />
                </button>
              </span>
              {member.createdAt && (
                <span className="flex items-center gap-1.5">
                  <Calendar className="size-4" /> Joined {formatDate(member.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                </span>
              )}
              {sameScreen != null && (
                <span className="flex items-center gap-1.5" title="Last 30 days">
                  <MonitorPause className="size-4" />
                  {sameScreen} same screen
                </span>
              )}
              <span className="flex items-center gap-1.5">
                {live ? <LiveDot /> : <span className="size-2 rounded-full bg-stone-300" />}
                {live
                  ? `Clocked in now on ${index.get(live.subtaskId)?.name ?? "a subtask"}`
                  : lastWorked
                    ? `Last worked ${timeAgo(lastWorked, now)}`
                    : "Hasn't clocked in yet"}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {/* Quick actions */}
          {canAssign && (
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setAssigning(true)}>
              Assign subtask
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={Clock} onClick={() => openEntryForm({ memberId })}>
            Log time
          </Button>
          {/* Manage: the same actions as on the Team list */}
          <Popover
            align="right"
            className="w-60"
            trigger={({ toggle, open }) => (
              <Button size="sm" variant="secondary" icon={Settings2} onClick={toggle} aria-expanded={open}>
                Manage
              </Button>
            )}
          >
            {(close) => {
              const item = (icon, label, onClick, danger) => {
                const Icon = icon;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onClick();
                    }}
                    className={cx(
                      "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold",
                      danger ? "text-red-600 hover:bg-red-50" : "text-stone-700 hover:bg-stone-50",
                    )}
                  >
                    <Icon className="size-4" /> {label}
                  </button>
                );
              };
              return (
                <div className="space-y-0.5">
                  {item(Pencil, "Edit details", () => setEditing(true))}
                  {!self && !member.removedAt && item(member.isAdmin ? UserRound : Crown, member.isAdmin ? "Make team member" : "Make admin", () => askAccess(member))}
                  {!self && !member.isAdmin && !member.removedAt && item(UserMinus, "Remove from team", () => askRemove(member))}
                  {member.removedAt && item(RotateCcw, "Allow back", () => allowBack(member))}
                  {canDelete && item(Trash, self ? "Delete my account" : "Delete account", () => askDelete(member, () => navigate("team")), true)}
                </div>
              );
            }}
          </Popover>
          </div>
        </Card>

        {/* Hours in the chosen range */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {range === "custom" && (
              <DateRangePicker from={customFrom} to={customTo} onChange={([f, t]) => (setCustomFrom(f), setCustomTo(t))} />
            )}
            <Segmented label="Period" value={range} onChange={setRange} options={RANGES} size="sm" />
          </div>
          <StatStrip className="sm:grid-cols-[1fr_2fr]">
            <StatTile bare key={`t-${rangeKey}`} icon={Timer} tone="brand" label={`Hours clocked · ${periodLabel}`} value={formatHours(total)} sub={`${sessions} clocking${sessions === 1 ? "" : "s"} · ${daysWorked} day${daysWorked === 1 ? "" : "s"}`} />
            <CompareCard key={`c-${rangeKey}`} name={member.name.split(" ")[0]} mine={daysWorked ? total / daysWorked : 0} team={teamAvg} />
          </StatStrip>
        </div>

        {/* Last 14 days beside one tabbed card: where the time went, their subtasks, their latest clockings */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.3fr_1fr]">
          {/* Clicking a month shows that month in the numbers above */}
          <HoursChart
            entries={mine}
            onPick={(start, lastDay) => {
              setRange("custom");
              setCustomFrom(toDateKey(start));
              setCustomTo(toDateKey(lastDay));
            }}
          />
          <Card className="p-5">
            <div className="mb-4 flex min-h-8 items-center">
              <Segmented
                label="Show"
                value={detailTab}
                onChange={setDetailTab}
                size="sm"
                options={[
                  ["projects", "Clients & projects"],
                  ["subtasks", `Subtasks (${open.length})`],
                  ["clockings", "Clockings"],
                ]}
              />
            </div>
            {detailTab === "projects" ? (
              <>
            {projectRows.length ? (
              <>
                <StackedBars rows={projectRows} />
                <div className="mt-4">
                  <Legend />
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-sm text-stone-400">No time in this period.</p>
            )}
              </>
            ) : detailTab === "subtasks" ? (
              <>
            {assigned.length ? (
              <ul className="-mx-2 max-h-96 space-y-0.5 overflow-y-auto scrollbar-thin" data-lenis-prevent>
                {[...open, ...assigned.filter(isDone)].map((s) => {
                  const due = dueInfo(s.due, isDone(s));
                  return (
                    <li key={s.id}>
                      <button type="button" onClick={() => openItem(s.id)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-stone-50">
                        <StatusIcon status={s.status} className="size-[18px] shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className={cx("block truncate text-sm font-semibold text-stone-900", isDone(s) && "!text-stone-400")}>
                            <DoneName item={s}>{s.name}</DoneName>
                          </span>
                          <ItemContext id={s.id} className="mt-1" />
                        </span>
                        {s.due && <span className={cx("shrink-0 text-xs font-semibold", due.tone === "danger" ? "text-red-600" : "text-stone-500")}>{due.label}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-stone-400">No subtasks assigned.</p>
            )}
              </>
            ) : (
              <>
            {recent.length ? (
              <ul className="divide-y divide-stone-100">
                {recent.map((e) => {
                  const sub = index.get(e.subtaskId);
                  return (
                    <li key={e.id}>
                      <button type="button" onClick={() => sub && openItem(sub.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-stone-900">{sub?.name ?? "Deleted subtask"}</span>
                          <span className="block truncate tabular-nums text-xs text-stone-500">
                            {formatDate(e.start)} · {formatTime(e.start)}–{e.end ? formatTime(e.end) : "now"}
                            {e.source === "manual" && (
                              <>
                                {" "}
                                · <PencilLine className="mb-0.5 inline size-3" /> manual
                              </>
                            )}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums text-xs font-bold text-stone-900">
                          {e.end == null && <span className="mr-1.5 inline-block size-2 animate-pulse-dot rounded-full bg-emerald-500" />}
                          {formatHours(entrySeconds(e, now))}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-stone-400">No clockings yet.</p>
            )}
              </>
            )}
          </Card>
        </div>

        {/* Their latest screenshots */}
        <ShotsPreview member={member} />

      </div>

      {assigning && <QuickAdd assignees={[member.id]} onClose={() => setAssigning(false)} />}
      {editing && <EditMember member={member} onClose={() => setEditing(false)} />}
    </AdminPage>
  );
}

/** Their 4 latest screenshots, with a link to all of them. */
function ShotsPreview({ member }) {
  const [shots, setShots] = useState(null); // null = loading
  const [urls, setUrls] = useState(new Map());
  useEffect(() => {
    let alive = true;
    listSnapshots({ memberId: member.id, limit: 4 })
      .then(async (list) => {
        if (!alive) return;
        setShots(list);
        if (list.length) {
          const m = await snapshotUrls(list.map((s) => s.path));
          if (alive) setUrls(m);
        }
      })
      .catch(() => alive && setShots([]));
    return () => {
      alive = false;
    };
  }, [member.id]);

  return (
    <Card className="p-5">
      <SectionTitle icon={Camera} title="Latest screenshots">
        <Button size="sm" variant="ghost" onClick={() => navigate("screenshots", null, { member: member.id })}>
          View all <ChevronRight className="size-3.5" />
        </Button>
      </SectionTitle>
      {shots && !shots.length ? (
        <p className="py-6 text-center text-sm text-stone-400">No screenshots yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
          {(shots ?? [0, 1, 2, 3]).map((s, i) => (
            <li key={s?.id ?? i}>
              <button
                type="button"
                disabled={!s}
                onClick={() => s && navigate("screenshots", null, { member: member.id, date: toDateKey(s.takenAt) })}
                className="relative block w-full overflow-hidden rounded-lg border border-[var(--line)] bg-stone-100 text-left shadow-sm transition-all hover:border-indigo-500/50 hover:shadow-md"
              >
                <span className={cx("relative block aspect-video bg-stone-200/70", !s && "animate-skeleton")}>
                  {s && urls.get(s.path) && <img src={urls.get(s.path)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
                </span>
                {s && (
                  <span className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 tabular-nums text-[10px] text-white">
                    {formatDate(s.takenAt)} · {formatTime(s.takenAt)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Their average hours per day worked next to the team's, for the chosen period. */
function CompareCard({ name, mine, team }) {
  const diff = mine - team;
  const flat = Math.abs(diff) < 60; // within a minute
  return (
    <div className="card-glass flex flex-wrap items-center gap-x-8 gap-y-3 rounded-2xl p-5 max-sm:p-4">
      <div>
        <p className="text-xs text-stone-500">{name} · per day</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight text-stone-900 tabular-nums">
          <CountUp text={formatHours(mine)} />
        </p>
      </div>
      <Pill tone={flat ? "none" : diff > 0 ? "good" : "warn"} className="tabular-nums">
        {flat ? "=" : `${diff > 0 ? "+" : "−"}${formatHours(Math.abs(diff))}`}
      </Pill>
      <div>
        <p className="text-xs text-stone-500">Team · per day</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight text-stone-500 tabular-nums">
          <CountUp text={formatHours(team)} />
        </p>
      </div>
    </div>
  );
}

const SPANS = [
  ["2", "2 months"],
  ["3", "3 months"],
  ["6", "6 months"],
  ["custom", "Custom"],
];
const monthKey = (ts) => toDateKey(ts).slice(0, 7); // "2026-11"
const fromMonthKey = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).getTime();
};

/** Hours clocked per month: one bar each, with the hours on top. Click a month to show it in the numbers above. */
function HoursChart({ entries, onPick }) {
  const [span, setSpan] = useState("3"); // last 3 months by default
  const [customFrom, setCustomFrom] = useState(() => monthKey(addMonths(Date.now(), -5)));
  const [customTo, setCustomTo] = useState(() => monthKey(Date.now()));
  const now = Date.now();
  const thisMonth = monthStart(now);

  const first = span === "custom" ? fromMonthKey(customFrom) : addMonths(thisMonth, -(Number(span) - 1));
  const last = span === "custom" ? fromMonthKey(customTo) : thisMonth;
  const months = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const end = addMonths(m, 1);
    months.push({ start: m, end, secs: secondsBetween(entries, m, end, now) });
  }
  const colors = useProjectColorMap();
  const buckets = months.map((m) => {
    const parts = byProject(entries, m.start, m.end, now, colors);
    return {
      from: m.start,
      end: m.end,
      label: formatDate(m.start, { month: "short", ...(months.length > 1 && new Date(m.start).getMonth() === 0 && { year: "numeric" }) }),
      long: formatDate(m.start, { month: "long", year: "numeric" }),
      current: m.start === thisMonth,
      parts,
      total: m.secs,
    };
  });
  const keys = [...colors.named, OTHER].filter((k) => buckets.some((b) => b.parts[k.id]));
  const total = months.reduce((a, m) => a + m.secs, 0);

  return (
    <Panel>
      <SectionTitle title="Hours by month" sub={formatHours(total)}>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {span === "custom" && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-stone-500">
              <input type="month" aria-label="From" value={customFrom} max={customTo} onChange={(e) => e.target.value && setCustomFrom(e.target.value)} className={cx(inputClass, "!h-9 w-auto")} />
              to
              <input type="month" aria-label="To" value={customTo} min={customFrom} onChange={(e) => e.target.value && setCustomTo(e.target.value)} className={cx(inputClass, "!h-9 w-auto")} />
            </span>
          )}
          <Segmented label="Months" value={span} onChange={setSpan} options={SPANS} size="sm" />
        </div>
      </SectionTitle>

      <ProjectLegend keys={keys} className="mb-3" />
      {!total ? (
        <Empty title="No time yet" />
      ) : (
        <StackedBarChart key={`${span}-${customFrom}-${customTo}`} buckets={buckets} keys={keys} minHeight="min-h-44" onPick={(b) => onPick(b.from, Math.min(b.end, startOfDay(now) + DAY) - DAY)} />
      )}
    </Panel>
  );
}
