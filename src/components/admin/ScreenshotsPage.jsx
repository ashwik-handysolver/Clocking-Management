import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, LayoutGrid, Rows3, Search, Trash, X } from "lucide-react";
import { addDays, formatDate, formatHours, formatTime, fromDateKey, startOfWeek, toDateKey } from "../../lib/time";
import { navigate, openItem, useRoute } from "../../lib/router";
import { ancestry, assigneesOf, pathLabel, workingMembers } from "../../store/model";
import { deleteSnapshot, listSnapshots, snapshotUrls } from "../../store/db";
import { useDialogs } from "../dialogs";
import { isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";
import { CardHead, DayTimeline, Empty, FilterPill, GroupLabel, Legend, LiveDot, Panel, Pill, Skeleton, StackedBarChart, Strong, useProjectColorMap } from "../kit";
import { Avatar, Card, Popover, cx, inputClass } from "../ui";
import { OTHER } from "../work/admin/data";
import { AdminPage, Pager, Segmented } from "./AdminPage";
import DateRangePicker from "../DateRangePicker";
import RangeArrows from "../RangeArrows";
import { snapshotMinutesFor } from "../../config";
import { useNow } from "../../hooks/useNow";
import ActivityStrip, { ActivityLegend, activePct } from "../shots/ActivityStrip";
import { activitySlots, stillStretches } from "../shots/activity";
import Lightbox from "../shots/Lightbox";
import Thumb, { SHOT_TILE } from "../shots/Thumb";
import { ItemContext } from "../work/ContextBadges";

/*
 * Screenshots (admin only): filter by client, team member and date range, or open it for one task
 * or subtask (#/screenshots?task=<id> or ?subtask=<id>) from that item's page.
 * Images live in the private "snapshots" bucket; the page shows them through
 * short-lived signed links. Screenshots are grouped by clocking session under day headings;
 * a collapsed session shows a few thumbnails spread across it.
 */

const SESSIONS_PER_PAGE = 10;
const DENSITY_KEY = "handysolver-screenshot-density";
// Thumbnails shown on a collapsed session (spread evenly across it), per density.
const PREVIEW = { compact: 8, large: 6 };
const GRID = {
  compact: "grid-cols-4 @lg:grid-cols-6 @3xl:grid-cols-8",
  large: "grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-4",
};

/** `count` items spread evenly across `list` (first and last included). */
function spread(list, count) {
  if (list.length <= count) return list;
  return Array.from({ length: count }, (_, i) => list[Math.round((i * (list.length - 1)) / (count - 1))]);
}

/** Quick date ranges: [from, to] as "YYYY-MM-DD". */
function rangeFor(key, now = Date.now()) {
  const today = toDateKey(now);
  if (key === "today") return [today, today];
  if (key === "week") return [toDateKey(startOfWeek(now)), today];
  return null;
}


export default function ScreenshotsPage() {
  const { state, teamEntries, allIndex: index, memberById, me, activity } = useStore();
  const now = useNow(true, 60_000); // running sessions' strips grow
  // The admin sees (and can delete) everyone's; a team member sees only their own (the database enforces this too).
  const admin = isAdmin(me);
  const clients = state.items.filter((i) => i.type === "client").sort((a, b) => a.name.localeCompare(b.name));
  const team = workingMembers(state.members, state.items, teamEntries);

  // Opened from a task or subtask page ("View screenshots"): only that work, from when it was created.
  const { params } = useRoute();
  const scopeId = params.subtask || params.task || "";
  const scope = scopeId ? index.get(scopeId) : null;
  const scopeClient = scope ? ancestry(index, scope.id).find((x) => x.type === "client") : null;

  const [clientId, setClientId] = useState(() => scopeClient?.id ?? "");
  // From a team member's profile (#/screenshots?member=<id>): that person, this week.
  const fromProfile = admin && params.member ? params.member : "";
  const [memberId, setMemberId] = useState(fromProfile);
  const [subtaskId, setSubtaskId] = useState("");
  // Today by default; from a task or subtask page, everything since it was created.
  // ?date=YYYY-MM-DD (e.g. a day picked on someone's profile): just that day.
  const oneDay = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") ? params.date : "";
  const [range, setRange] = useState(scope || oneDay ? "custom" : fromProfile ? "week" : "today");
  const [from, setFrom] = useState(() =>
    oneDay || (scope ? toDateKey(scope.createdAt ?? startOfWeek(Date.now())) : fromProfile ? toDateKey(startOfWeek(Date.now())) : toDateKey(Date.now())),
  );
  const [to, setTo] = useState(() => oneDay || toDateKey(Date.now()));
  const [density, setDensity] = useState(() => {
    try {
      return localStorage.getItem(DENSITY_KEY) === "large" ? "large" : "compact";
    } catch {
      return "compact";
    }
  });
  const [page, setPage] = useState(0);
  const [shots, setShots] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [urls, setUrls] = useState(new Map());
  const [expanded, setExpanded] = useState(new Set()); // session keys showing every screenshot
  const [open, setOpen] = useState(null); // { key, i }: a session's screenshot shown large
  const { confirm, toast } = useDialogs();

  const pickRange = (key) => {
    setRange(key);
    const r = rangeFor(key);
    if (r) {
      setFrom(r[0]);
      setTo(r[1]);
    }
    setPage(0);
  };
  const pickDensity = (d) => {
    setDensity(d);
    try {
      localStorage.setItem(DENSITY_KEY, d);
    } catch {
      /* remembered for this visit only */
    }
  };

  // Delete a screenshot (image + record) after confirming.
  const askDelete = (s) =>
    confirm({
      title: "Delete this screenshot?",
      message: `The screenshot from ${memberById.get(s.memberId)?.name ?? "this team member"} taken ${formatDate(s.takenAt)} at ${formatTime(s.takenAt)} will be permanently deleted. This can't be undone.`,
      confirmLabel: "Delete screenshot",
      danger: true,
      onConfirm: async () => {
        try {
          await deleteSnapshot(s);
          setShots((list) => list.filter((x) => x.id !== s.id));
          setOpen(null);
          toast("Screenshot deleted");
        } catch (err) {
          toast(`Couldn't delete: ${err.message ?? err}`, "error");
        }
      },
    });

  // Load the records for the member + date range from Supabase.
  useEffect(() => {
    let alive = true;
    setShots(null);
    setError("");
    const all = range === "all"; // every screenshot, no date limit
    listSnapshots({ memberId: memberId || undefined, from: all ? undefined : fromDateKey(from), to: all ? undefined : addDays(fromDateKey(to), 1) })
      .then((list) => alive && setShots(list))
      .catch((err) => alive && (setError(err.message ?? String(err)), setShots([])));
    return () => {
      alive = false;
    };
  }, [memberId, from, to, range]);

  // Subtask, project and client come from the clocking the screenshot was taken during.
  const entryById = useMemo(() => new Map(teamEntries.map((e) => [e.id, e])), [teamEntries]);
  const filtered = useMemo(
    () =>
      (shots ?? [])
        .map((s) => {
          const entry = entryById.get(s.entryId);
          const chain = entry ? ancestry(index, entry.subtaskId) : [];
          return {
            ...s,
            entry,
            chain,
            subtask: chain.find((x) => x.type === "subtask"),
            project: chain.find((x) => x.type === "project"),
            client: chain.find((x) => x.type === "client"),
          };
        })
        // Team members: only screenshots from subtasks they're assigned to.
        .filter((s) => admin || (s.subtask && assigneesOf(s.subtask).includes(me.id)))
        .filter((s) => !clientId || s.client?.id === clientId)
        .filter((s) => !subtaskId || s.subtask?.id === subtaskId)
        .filter((s) => !scopeId || s.chain.some((x) => x.id === scopeId)),
    [shots, entryById, index, clientId, subtaskId, scopeId, admin, me.id],
  );

  // One session per clocking (clock in → clock out), newest first; its screenshots oldest first.
  const sessions = useMemo(() => {
    const byKey = new Map();
    for (const s of filtered) {
      const key = s.entryId ?? `${s.memberId}-${toDateKey(s.takenAt)}`;
      if (!byKey.has(key)) byKey.set(key, { key, entry: s.entry, memberId: s.memberId, subtask: s.subtask, project: s.project, client: s.client, shots: [] });
      byKey.get(key).shots.push(s);
    }
    return [...byKey.values()]
      .map((x) => {
        const shotsAsc = x.shots.sort((a, b) => a.takenAt - b.takenAt);
        const start = x.entry?.start ?? shotsAsc[0].takenAt;
        const end = x.entry ? x.entry.end : shotsAsc.at(-1).takenAt;
        return { ...x, shots: shotsAsc, start, end, day: toDateKey(start) };
      })
      .sort((a, b) => b.start - a.start);
  }, [filtered]);

  // Subtask choices: in the chosen client (and task scope); for team members, only ones assigned to them.
  const subtaskOptions = useMemo(
    () =>
      state.items
        .filter((s) => s.type === "subtask" && (admin || assigneesOf(s).includes(me.id)))
        .filter((s) => {
          const chain = ancestry(index, s.id);
          return (!clientId || chain.some((x) => x.id === clientId)) && (!scopeId || chain.some((x) => x.id === scopeId));
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.items, admin, me.id, index, clientId, scopeId],
  );

  const visibleSessions = sessions.slice(page * SESSIONS_PER_PAGE, (page + 1) * SESSIONS_PER_PAGE);
  const shownShots = (x) => (expanded.has(x.key) ? x.shots : spread(x.shots, PREVIEW[density]));
  // Visible sessions grouped under day headings.
  const days = [];
  for (const x of visibleSessions) {
    if (days.at(-1)?.day !== x.day) days.push({ day: x.day, sessions: [] });
    days.at(-1).sessions.push(x);
  }

  // Signed links for the thumbnails on screen.
  const visibleKey = visibleSessions.flatMap((x) => shownShots(x).map((s) => s.path)).join("|");
  useEffect(() => {
    const missing = visibleKey ? visibleKey.split("|").filter((p) => !urls.has(p)) : [];
    if (!missing.length) return;
    let alive = true;
    snapshotUrls(missing)
      .then((m) => alive && setUrls((old) => new Map([...old, ...m])))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  const stillByMember = useMemo(() => {
    const ids = new Set(sessions.map((x) => x.memberId));
    return new Map([...ids].map((id) => [id, stillStretches(activity, id)]));
  }, [sessions, activity]);
  const addUrls = (paths) => snapshotUrls(paths).then((m) => setUrls((old) => new Map([...old, ...m]))).catch(() => {});

  const toggle = (key) =>
    setExpanded((old) => {
      const next = new Set(old);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const viewing = open ? sessions.find((x) => x.key === open.key) : null;
  const viewingShot = viewing?.shots[open.i];

  const colors = useProjectColorMap();
  const pickCustom = ([f, t]) => {
    setFrom(f);
    setTo(t);
    setRange("custom");
    setPage(0);
  };

  // Hours by day, stacked by project, for a range longer than a day (its last 31 days at most).
  const { dayBuckets, dayKeys } = useMemo(() => {
    const today = toDateKey(Date.now());
    const firstKey = range === "all" ? (sessions.at(-1)?.day ?? today) : from;
    const lastKey = range === "all" ? (sessions[0]?.day ?? today) : to > today ? today : to;
    const lastDay = fromDateKey(lastKey);
    const start = Math.max(fromDateKey(firstKey), addDays(lastDay, -30));
    const count = Math.round((lastDay - start) / 86_400_000) + 1;
    const buckets = [];
    const used = new Set();
    for (let d = start; d <= lastDay; d = addDays(d, 1)) {
      const end = addDays(d, 1);
      const parts = {};
      let total = 0;
      for (const x of sessions) {
        const s = Math.max(0, Math.min(x.end ?? now, end) - Math.max(x.start, d)) / 1000;
        if (!s) continue;
        const k = colors.keyOf(x.project?.id);
        parts[k] = (parts[k] ?? 0) + s;
        total += s;
        used.add(k);
      }
      buckets.push({
        from: d,
        to: end,
        end,
        label: formatDate(d, count <= 7 ? { weekday: "short" } : { day: "numeric" }),
        long: formatDate(d, { weekday: "short", day: "numeric", month: "short" }),
        current: toDateKey(d) === today,
        parts,
        total,
      });
    }
    return { dayBuckets: buckets, dayKeys: [...colors.named.filter((n) => used.has(n.id)), ...(used.has(OTHER.id) ? [OTHER] : [])] };
  }, [range, from, to, sessions, colors, now]);

  // Per session: the activity slots (for the strip and its "% active").
  const slotsByKey = useMemo(
    () =>
      new Map(
        sessions
          .filter((x) => x.entry)
          .map((x) => [x.key, activitySlots({ start: x.start, end: x.end ?? now, shots: x.shots, still: stillByMember.get(x.memberId) ?? [], everyMin: snapshotMinutesFor(x.project) })]),
      ),
    [sessions, stillByMember, now],
  );
  const lengthOf = (x) => Math.max(0, (x.end ?? now) - x.start) / 1000;
  const tracked = sessions.reduce((a, x) => a + lengthOf(x), 0);
  const allSlots = [...slotsByKey.values()].flat();
  const singleDay = range !== "all" && from === to;

  // Click a block on the timeline: go to its session.
  const goTo = (key) => {
    const i = sessions.findIndex((x) => x.key === key);
    if (i < 0) return;
    setPage(Math.floor(i / SESSIONS_PER_PAGE));
    setTimeout(() => document.getElementById(`session-${key}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  const pickDay = (key) => {
    setRange("today");
    setFrom(key);
    setTo(key);
    setPage(0);
  };

  const dateControls = (
    <>
      <Segmented
        label="Date range"
        value={range === "custom" ? "" : range}
        onChange={pickRange}
        options={[
          ["today", "Day"],
          ["week", "Week"],
          ["all", "All"],
        ]}
      />
      {range === "today" || range === "week" ? (
        <RangeArrows
          kind={range === "today" ? "day" : "week"}
          from={from}
          to={to}
          onStep={([f, t]) => {
            setFrom(f);
            setTo(t);
            setPage(0);
          }}
        >
          <DateRangePicker from={from} to={to} onChange={pickCustom} />
        </RangeArrows>
      ) : (
        <DateRangePicker from={from} to={to} all={range === "all"} onChange={pickCustom} />
      )}
    </>
  );

  return (
    <AdminPage
      title={admin ? "Screenshots" : "My screenshots"}
      text={
        shots == null ? null : (
          <>
            <span>
              <Strong>{filtered.length}</Strong> {filtered.length === 1 ? "screenshot" : "screenshots"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{sessions.length}</Strong> {sessions.length === 1 ? "session" : "sessions"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <Strong>{formatHours(tracked)}</Strong> tracked
            </span>
          </>
        )
      }
      action={dateControls}
      everyone
    >
      {/* Filters: one row of pills, no card */}
      <div className="flex flex-wrap items-center gap-2">
        {scope && (
          <span className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-lg bg-indigo-500/10 pr-1 pl-2.5 text-xs text-indigo-700 ring-1 ring-indigo-500/25 ring-inset dark:text-indigo-300">
            <span className="text-stone-500">{scope.type === "task" ? "Task" : "Subtask"}:</span>
            <button type="button" onClick={() => openItem(scope.id)} className="min-w-0 truncate font-medium hover:underline">
              {scope.name}
            </button>
            <button type="button" onClick={() => navigate("screenshots")} aria-label="Clear" title="Clear" className="grid size-6 place-items-center rounded-md hover:bg-indigo-500/15">
              <X className="size-3.5" />
            </button>
          </span>
        )}
        <FilterPill
          label="Client"
          value={clientId}
          onChange={(v) => {
            setClientId(v);
            setSubtaskId(""); // the subtask may not belong to the new client
            setPage(0);
          }}
          options={[{ value: "", label: "All" }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
        />
        <SubtaskPicker
          value={subtaskId}
          options={subtaskOptions}
          index={index}
          onChange={(id) => {
            setSubtaskId(id);
            setPage(0);
          }}
        />
        {admin && (
          <FilterPill
            label="Member"
            value={memberId}
            onChange={(v) => {
              setMemberId(v);
              setPage(0);
            }}
            options={[{ value: "", label: "Everyone" }, ...team.map((m) => ({ value: m.id, label: m.name }))]}
          />
        )}
      </div>

      {/* The day at a glance (or the days, for a longer range) */}
      <Panel className="!h-auto">
        <CardHead
          title={singleDay ? formatDate(fromDateKey(from), { weekday: "long", day: "numeric", month: "short" }) : "By day"}
          sub={shots == null ? "Loading…" : `${formatHours(tracked)} tracked · ${activePct(allSlots)}% active · ${filtered.length} ${filtered.length === 1 ? "shot" : "shots"}`}
        />
        {shots == null ? (
          <Skeleton className="h-10" />
        ) : !sessions.length ? (
          <Empty className="py-6" title={singleDay ? `No screenshots on ${formatDate(fromDateKey(from), { weekday: "short", day: "numeric", month: "short" })}` : "No screenshots for these filters"} />
        ) : singleDay ? (
          <DayTimeline
            day={fromDateKey(from)}
            ticks={filtered.map((s) => s.takenAt)}
            onPick={(b) => goTo(b.id)}
            blocks={sessions.map((x) => ({
              id: x.key,
              from: x.start,
              to: x.end ?? now,
              live: x.end == null,
              color: colors.colorOf(x.project?.id),
              title: x.subtask?.name ?? "Deleted subtask",
              label: `${admin ? `${memberById.get(x.memberId)?.name ?? "Someone"} · ` : ""}${formatTime(x.start)}–${x.end ? formatTime(x.end) : "now"}`,
              value: formatHours(lengthOf(x)),
            }))}
          />
        ) : (
          <>
            <StackedBarChart buckets={dayBuckets} keys={dayKeys} minHeight="min-h-32" onPick={(b) => pickDay(toDateKey(b.from))} />
            <Legend keys={dayKeys} className="mt-3" />
          </>
        )}
      </Panel>

      <Card className="@container overflow-clip">
        <CardHead className="mb-0 px-5 pt-5 pb-4" title="Sessions" sub={shots == null ? null : <ActivityLegend />}>
          <Segmented
            size="sm"
            label="Thumbnail size"
            value={density}
            onChange={pickDensity}
            options={[
              ["compact", <Rows3 key="c" className="size-3.5" />, "Compact"],
              ["large", <LayoutGrid key="l" className="size-3.5" />, "Large"],
            ]}
          />
        </CardHead>
        {error && <p className="mx-5 mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {shots == null ? (
          // Loading: pale placeholders shaped like a couple of sessions
          <div aria-hidden="true" className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {[0, 1].map((n) => (
              <div key={n} className="space-y-3 px-5 py-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-7 rounded-full" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-1.5 w-full" />
                <div className={cx("grid gap-2", GRID[density])}>
                  {Array.from({ length: PREVIEW[density] }, (_, i) => (
                    <Skeleton key={i} className="aspect-[16/10] rounded-lg" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : !sessions.length ? (
          <Empty className="border-t border-[var(--line)] py-14" title="No sessions" />
        ) : (
          <div className="border-t border-[var(--line)]">
            {days.map(({ day, sessions: list }) => {
              const all = sessions.filter((x) => x.day === day);
              return (
                <section key={day} aria-label={formatDate(fromDateKey(day), { weekday: "long", day: "numeric", month: "short" })}>
                  <GroupLabel className="top-[var(--header-h)] px-5" count={formatHours(all.reduce((a, x) => a + lengthOf(x), 0))} extra={`${all.reduce((a, x) => a + x.shots.length, 0)} shots`}>
                    {formatDate(fromDateKey(day), { weekday: "long", day: "numeric", month: "short" })}
                  </GroupLabel>
                  <ul className="divide-y divide-[var(--line)]">
                    {list.map((x) => {
                      const member = memberById.get(x.memberId);
                      const isOpen = expanded.has(x.key);
                      const shown = shownShots(x);
                      const hidden = x.shots.length - shown.length;
                      const slots = slotsByKey.get(x.key);
                      const pct = slots ? activePct(slots) : null;
                      return (
                        <li key={x.key} id={`session-${x.key}`} className="scroll-mt-28 space-y-3 px-5 py-4">
                          {/* Session: who, what, where it belongs, when and how long, how active */}
                          <button type="button" onClick={() => toggle(x.key)} aria-expanded={isOpen} className="group flex w-full items-center gap-3 text-left">
                            <Avatar member={member} size="sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold text-stone-900">
                                {admin && <span className="font-medium text-stone-500">{member?.name ?? "Someone"} · </span>}
                                {x.subtask?.name ?? "Deleted subtask"}
                              </span>
                              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-stone-500">
                                {x.subtask && <ItemContext id={x.subtask.id} className="min-w-0" />}
                                {x.subtask && (
                                  <span aria-hidden="true" className="text-stone-300">
                                    ·
                                  </span>
                                )}
                                <span className="shrink-0 tabular-nums">
                                  {formatTime(x.start)}–{x.end ? formatTime(x.end) : "now"} · {formatHours(lengthOf(x))}
                                </span>
                                {x.end == null && <LiveDot className="scale-75" />}
                              </span>
                            </span>
                            {pct != null && <Pill tone={pct >= 80 ? "good" : pct >= 50 ? "warn" : "none"}>{pct}% active</Pill>}
                            <ChevronDown className={cx("size-4 shrink-0 text-stone-400 transition-transform group-hover:text-stone-700", isOpen && "rotate-180")} />
                          </button>
                          {slots && <ActivityStrip slots={slots} />}
                          <ul className={cx("grid gap-2", GRID[density])}>
                            {shown.map((s, i) => {
                              // Compact: the last tile stands for the rest; the viewer has them all.
                              const last = density === "compact" && !isOpen && hidden > 0 && i === shown.length - 1;
                              return (
                                <li key={s.id} className="group/shot relative">
                                  {/* Delete (admin): shows on hover (and keyboard focus) */}
                                  {admin && !last && (
                                    <button
                                      type="button"
                                      onClick={() => askDelete(s)}
                                      aria-label={`Delete screenshot from ${formatDate(s.takenAt)} ${formatTime(s.takenAt)}`}
                                      title="Delete screenshot"
                                      className="absolute top-1.5 right-1.5 z-10 grid size-7 place-items-center rounded-lg bg-white/95 text-red-600 opacity-0 shadow-soft ring-1 ring-stone-900/10 transition group-hover/shot:opacity-100 hover:bg-red-600 hover:text-white focus-visible:opacity-100"
                                    >
                                      <Trash className="size-3.5" />
                                    </button>
                                  )}
                                  <button type="button" onClick={() => setOpen({ key: x.key, i: x.shots.indexOf(s) })} aria-label={`Screenshot at ${formatTime(s.takenAt)}`} className={SHOT_TILE}>
                                    <Thumb url={urls.get(s.path)} />
                                    {last ? (
                                      <span className="palette-fixed absolute inset-0 grid place-items-center bg-black/60 text-white">
                                        <span className="tabular-nums text-lg font-semibold">+{hidden + 1}</span>
                                      </span>
                                    ) : (
                                      <span className={cx("palette-fixed absolute bottom-1 left-1 rounded-md bg-black/60 px-1.5 py-0.5 font-semibold text-white tabular-nums", density === "compact" ? "text-[10px]" : "text-xs")}>
                                        {formatTime(s.takenAt)}
                                      </span>
                                    )}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                          {(isOpen ? x.shots.length > PREVIEW[density] : density === "large" && hidden > 0) && (
                            <button type="button" onClick={() => toggle(x.key)} className="text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300">
                              {isOpen ? "Show fewer" : `Show all ${x.shots.length}`}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            <div className="px-5 pb-4">
              <Pager page={page} total={sessions.length} perPage={SESSIONS_PER_PAGE} onPage={setPage} />
            </div>
          </div>
        )}
      </Card>

      {viewingShot && (
        <Lightbox
          shots={viewing.shots}
          index={open.i}
          onIndex={(i) => setOpen({ ...open, i })}
          onClose={() => setOpen(null)}
          urls={urls}
          needUrls={addUrls}
          subtask={viewing.subtask}
          member={memberById.get(viewingShot.memberId)}
          onDelete={
            admin
              ? (s) => {
                  setOpen(null); // close the viewer so the confirmation shows on top
                  askDelete(s);
                }
              : null
          }
        />
      )}
    </AdminPage>
  );
}

/** A subtask filter as a pill ("Subtask: All ▾") with a search box. `options` are subtask items. */
function SubtaskPicker({ value, options, index, onChange }) {
  const [query, setQuery] = useState("");
  const selected = value ? index.get(value) : null;
  const q = query.trim().toLowerCase();
  const shown = options
    .map((s) => ({ s, path: pathLabel(index, s.id).replaceAll(" / ", " › ") }))
    .filter(({ s, path }) => !q || s.name.toLowerCase().includes(q) || path.toLowerCase().includes(q));
  const row = "flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-stone-100";
  return (
    <Popover
      align="left"
      className="w-80 max-w-[calc(100vw-2rem)]"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label="Subtask"
          className={cx(
            "flex h-8 max-w-60 items-center gap-1 rounded-lg px-2.5 text-xs whitespace-nowrap ring-1 ring-inset transition-colors",
            selected ? "bg-indigo-500/10 text-indigo-700 ring-indigo-500/25 dark:text-indigo-300" : "text-stone-600 ring-stone-900/10 hover:bg-stone-900/[0.03] dark:ring-white/10 dark:hover:bg-white/5",
            open && "ring-2 ring-indigo-500/40",
          )}
        >
          <span className="text-stone-500">Subtask:</span>
          <span className="min-w-0 truncate font-medium">{selected?.name ?? "All"}</span>
          <ChevronDown className="size-3 shrink-0 opacity-60" />
        </button>
      )}
    >
      {(close) => {
        const choose = (id) => {
          onChange(id);
          setQuery("");
          close();
        };
        return (
          <>
            <label className="relative mb-1 block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400" />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search subtasks…" className={cx(inputClass, "h-10 pl-9")} />
            </label>
            <ul className="max-h-72 overflow-y-auto scrollbar-thin">
              {!q && (
                <li>
                  <button type="button" onClick={() => choose("")} className={row}>
                    <span className="flex-1 text-sm font-semibold text-stone-700">All subtasks</span>
                    {!value && <Check className="size-4 shrink-0 text-indigo-600 dark:text-indigo-400" />}
                  </button>
                </li>
              )}
              {shown.map(({ s, path }) => (
                <li key={s.id}>
                  <button type="button" onClick={() => choose(s.id)} className={row}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-stone-800">{s.name}</span>
                      <ItemContext id={s.id} className="mt-1" />
                    </span>
                    {value === s.id && <Check className="size-4 shrink-0 text-indigo-600 dark:text-indigo-400" />}
                  </button>
                </li>
              ))}
              {!shown.length && <li className="px-2.5 py-4 text-center text-sm text-stone-400">No subtasks match “{query}”.</li>}
            </ul>
          </>
        );
      }}
    </Popover>
  );
}

