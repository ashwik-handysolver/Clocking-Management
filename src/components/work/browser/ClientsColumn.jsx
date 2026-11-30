import { useState } from "react";
import { Building, Search, SearchX } from "lucide-react";
import { openItem } from "../../../lib/router";
import { formatHours } from "../../../lib/time";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { ADD_HINT, EmptyState, cx } from "../../ui";
import { matchesText } from "./filters";

/** Selected rows in any column: a quiet fill with an accent line on the left edge. */
export const ROW = "relative block w-full text-left transition-colors focus-visible:outline-offset-[-2px]";
export const ROW_ON = "bg-stone-100 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-brand-500 dark:before:bg-orange-500";

/** Column 1: every client. The search also finds clients by what's inside them. */
export default function ClientsColumn({ selectedId, seconds, live }) {
  const { index, me } = useStore();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const all = index.childrenOf(null).filter((c) => c.type === "client");
  const clients = all.filter((c) => matchesText(index, c, q)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <div className="shrink-0 border-b border-stone-200/60 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search clients"
            className="h-9 w-full rounded-lg bg-stone-100 pr-3 pl-9 text-sm outline-none placeholder:text-stone-400 focus:bg-surface focus:ring-2 focus:ring-brand-500"
          />
        </div>
      </div>
      <nav aria-label="Clients" className="min-h-0 flex-1 overflow-y-auto py-1 scrollbar-thin" data-lenis-prevent>
        {clients.map((c) => {
          const on = c.id === selectedId;
          const projects = index.childrenOf(c.id).length;
          return (
            <button
              key={c.id}
              type="button"
              data-row
              aria-current={on}
              onClick={() => openItem(c.id)}
              className={cx(ROW, "flex items-center gap-2 px-4 py-2.5", on ? ROW_ON : "hover:bg-stone-50")}
            >
              <span title={c.name} className={cx("min-w-0 truncate text-sm", on ? "font-semibold text-stone-900" : "font-medium text-stone-700")}>
                {c.name}
              </span>
              {live.has(c.id) && <span title="Clocked in" className="size-1.5 shrink-0 animate-pulse-dot rounded-full bg-emerald-500" />}
              <span title={`${projects} ${projects === 1 ? "project" : "projects"}`} className="shrink-0 rounded-md bg-stone-200/60 px-1.5 font-mono text-[11px] leading-4 text-stone-600 tabular-nums">
                {projects}
              </span>
              <span className="ml-auto shrink-0 font-mono text-xs text-stone-500 tabular-nums">{formatHours(seconds.get(c.id) ?? 0)}</span>
            </button>
          );
        })}
        {!clients.length &&
          (all.length ? <EmptyState icon={SearchX} title="No matches" /> : <EmptyState icon={Building} title="No clients yet" text={isAdmin(me) ? ADD_HINT : undefined} />)}
      </nav>
    </>
  );
}
