import { useState } from "react";
import { openItem } from "../../../lib/router";
import { formatHours } from "../../../lib/time";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { CardHead, Empty, LiveDot, MiniBar, Monogram, SearchField, TONES } from "../../kit";
import { ADD_HINT, Card, cx } from "../../ui";
import { matchesText } from "./filters";

/** Selected rows: a quiet fill with an indigo line on the left edge. */
export const ROW = "relative block w-full text-left transition-colors focus-visible:outline-offset-[-2px]";
export const ROW_ON = "bg-stone-900/[0.04] dark:bg-white/[0.06] before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-indigo-500 dark:before:bg-indigo-400";
export const ROW_HOVER = "hover:bg-stone-900/[0.03] dark:hover:bg-white/5";

const CAP_TONE = { over: "bad", behind: "warn", "on-track": "good", ahead: "good", upcoming: "none" };

/**
 * The client rail: every client with its hours for the period, and how far into its cap it is (the admin's).
 * The search also finds clients by what's inside them.
 * @param {{ selectedId: string | null, seconds: Map<string, number>, live: Set<string>, caps: Map<string, { pct: number, status: string, used: number, hours: number }> }} props
 */
export default function ClientsColumn({ selectedId, seconds, live, caps }) {
  const { index, me } = useStore();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const all = index.childrenOf(null).filter((c) => c.type === "client");
  const clients = all.filter((c) => matchesText(index, c, q)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Card className="flex max-h-[calc(100dvh-var(--header-h)-3rem)] min-h-0 flex-col overflow-clip">
      <div className="shrink-0 px-4 pt-4 pb-3">
        <CardHead className="mb-3" title="Clients" sub={`${all.length} ${all.length === 1 ? "client" : "clients"}`} />
        <SearchField value={query} onChange={setQuery} label="Search clients" className="[&_input]:!w-full" />
      </div>
      <nav aria-label="Clients" className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--line)] scrollbar-thin" data-lenis-prevent>
        <ul className="divide-y divide-[var(--line)]">
          {clients.map((c) => {
            const on = c.id === selectedId;
            const projects = index.childrenOf(c.id).length;
            const cap = caps.get(c.id);
            return (
              <li key={c.id}>
                <button type="button" data-row aria-current={on} onClick={() => openItem(c.id)} className={cx(ROW, "flex min-h-14 items-center gap-3 px-4 py-2.5", on ? ROW_ON : ROW_HOVER)}>
                  <Monogram name={c.name} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span title={c.name} className={cx("truncate text-[13px] text-stone-900", on ? "font-semibold" : "font-medium")}>
                        {c.name}
                      </span>
                      {live.has(c.id) && <LiveDot className="scale-75" />}
                    </span>
                    <span className="block text-xs text-stone-500">
                      {projects} {projects === 1 ? "project" : "projects"}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-stone-600">{formatHours(seconds.get(c.id) ?? 0)}</span>
                  {cap && (
                    <MiniBar
                      value={cap.pct / 100}
                      tone={TONES[CAP_TONE[cap.status] ?? "none"].bar}
                      label={`${formatHours(cap.used)} of ${cap.hours}h this cycle`}
                      className="absolute right-4 bottom-1.5 left-[60px] h-0.5"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {!clients.length && (all.length ? <Empty title="No matches" /> : <Empty title="No clients yet">{isAdmin(me) ? ADD_HINT : undefined}</Empty>)}
      </nav>
    </Card>
  );
}
