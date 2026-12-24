import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Archive, Building2, CalendarRange, Camera, CircleUserRound, FileBarChart, Settings, FolderKanban, LayoutDashboard, ListTodo, Pin, PinOff, Users, X,
} from "lucide-react";
import { ADMIN_PAGES, useRoute } from "../../lib/router";
import { isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";
import { cx } from "../ui";
import { BrandIcon, BrandWordmark } from "./BrandMark";
import MadeBy from "./MadeBy";

// Items without a `page` aren't built yet.
const NAV = [
  { icon: LayoutDashboard, label: "Dashboard", page: "dashboard" },
  { icon: ListTodo, label: "My work", page: "my" },
  { icon: FolderKanban, label: "Clients & Projects", page: "work" },
  { icon: Camera, label: "Screenshots", page: "screenshots" },
  { icon: CircleUserRound, label: "My account", page: "account" },
  { icon: Building2, label: "Organization", page: "org" },
];

// Shown only to the admin, under their own heading.
const ADMIN_NAV = [
  { icon: Users, label: "Team", page: "team" },
  { icon: CalendarRange, label: "Timesheets", page: "timesheets" },
  { icon: FileBarChart, label: "Reports", page: "reports" },
  { icon: Archive, label: "Archive", page: "archive" },
  { icon: Settings, label: "Settings", page: "settings" },
];

/*
 * Layout note: the collapsed sidebar is 84px wide with 12px padding, leaving a 60px column.
 * Every icon/avatar keeps the same left offset in both states (centred in that column),
 * so expanding only widens the panel and fades the labels in — nothing jumps.
 */

/** Fades labels out on desktop when the sidebar is narrow. */
const fade = (expanded) =>
  cx("transition-opacity ease-smooth", expanded ? "opacity-100 delay-150 duration-300" : "duration-150 lg:pointer-events-none lg:opacity-0");

function Logo({ labelClass }) {
  return (
    // Laid out like the first nav row: the 28px symbol is centred over the nav icons (41.5px in),
    // and the wordmark (letters ~17px type) starts where the nav labels start (63px in).
    <div className="flex items-center gap-[7.5px]">
      <BrandIcon className="size-7" />
      <BrandWordmark className={cx("h-[12.6px]", labelClass)} />
    </div>
  );
}

/** One sidebar link. Items without a `page` show "Soon". */
function NavLink({ icon: Icon, label, page, active, showLabels, onClick }) {
  return (
    <a
      href={page ? `#/${page}` : undefined}
      title={label}
      aria-current={active ? "page" : undefined}
      aria-disabled={!page || undefined}
      onClick={onClick}
      className={cx(
        "group flex h-11 items-center gap-3 overflow-hidden rounded-lg border border-l-2 border-transparent pr-3 pl-[18px] text-sm font-semibold whitespace-nowrap transition-colors duration-300",
        active
          ? "border-y-slate-200/80 border-r-slate-200/80 border-l-indigo-500 bg-white font-semibold text-slate-900 shadow-xs dark:border-y-indigo-400/20 dark:border-r-indigo-400/20 dark:bg-indigo-400/10 dark:font-medium dark:text-indigo-300"
          : page
            ? "text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-100"
            : "cursor-default text-slate-400",
      )}
    >
      <Icon className={cx("size-[19px] shrink-0", !active && page && "dark:text-zinc-400 dark:group-hover:text-zinc-200")} />
      <span className={cx("flex flex-1 items-center justify-between gap-2", fade(showLabels))}>
        {label}
        {!page && <span className="rounded-md bg-slate-200/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-white/5">Soon</span>}
      </span>
    </a>
  );
}

/**
 * Floating sidebar. On desktop it is either pinned open or collapsed to icons,
 * and a collapsed sidebar opens while hovered. The page reads `expanded` to make room.
 */
export default function Sidebar({ pinnedOpen, onTogglePinned, mobileOpen, onCloseMobile }) {
  // Hover state lives here (not in App) so hovering only re-renders the sidebar.
  const [hovered, setHovered] = useState(false);
  const hoverTimer = useRef();
  const setHover = (value, delay) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHovered(value), delay);
  };
  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  const expanded = pinnedOpen || hovered;
  const route = useRoute();
  const { me, actions } = useStore();
  const currentPage = ["work", "dashboard", "account", "org", ...ADMIN_PAGES].includes(route.page) ? route.page : "my";

  // The page reads this attribute in CSS (.app-content) to make room — same frame as our width change.
  useLayoutEffect(() => {
    document.documentElement.dataset.sidebar = expanded ? "expanded" : "collapsed";
  }, [expanded]);

  // On phones the drawer is always full width with labels visible.
  const showLabels = expanded || mobileOpen;

  // Scrolling over the sidebar never scrolls the page behind it: the wheel only moves a part of the
  // sidebar that can still scroll that way; otherwise it does nothing.
  const asideRef = useRef(null);
  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const onWheel = (e) => {
      for (let el = e.target; el && el !== aside; el = el.parentElement) {
        const { overflowY } = getComputedStyle(el);
        if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) {
          const canScroll = e.deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
          if (canScroll) return; // let this part of the sidebar scroll
        }
      }
      e.preventDefault();
    };
    aside.addEventListener("wheel", onWheel, { passive: false }); // passive: false so preventDefault works
    return () => aside.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <>
      <div
        onClick={onCloseMobile}
        className={cx(
          "palette-fixed fixed inset-0 z-40 bg-slate-900/20 dark:bg-black/60 transition-opacity duration-300 lg:hidden",
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        ref={asideRef}
        data-lenis-prevent // the page's smooth scrolling leaves the sidebar alone
        onMouseEnter={() => setHover(true, 60)}
        onMouseLeave={() => setHover(false, 160)}
        className={cx(
          // A drawer on phones; on desktop it floats, inset from the screen edges (.sidebar-edge in index.css).
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-hidden overscroll-contain glass-chrome sidebar-edge p-3",
          "transition-[width,transform] duration-[450ms] ease-smooth [contain:layout_paint]",
          expanded ? "lg:w-64" : "lg:w-[84px]",
          mobileOpen ? "translate-x-0" : "-translate-x-[calc(100%+1.5rem)] lg:translate-x-0",
        )}
      >
        <div className="flex h-12 items-center justify-between pl-[15.5px]">
          <Logo labelClass={fade(showLabels)} />
          {/* Pin: top corner, shown while the sidebar is open (pinned or hovered). */}
          <button
            type="button"
            onClick={() => {
              onTogglePinned();
              clearTimeout(hoverTimer.current);
              setHovered(false);
            }}
            title={pinnedOpen ? "Unpin sidebar" : "Keep sidebar open"}
            aria-label={pinnedOpen ? "Unpin sidebar" : "Keep sidebar open"}
            className={cx(
              "hidden size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-800 lg:grid dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-200",
              fade(showLabels),
            )}
          >
            {pinnedOpen ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </button>
          <button type="button" onClick={onCloseMobile} aria-label="Close menu" className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-200/60 lg:hidden dark:text-zinc-400 dark:hover:bg-white/10">
            <X className="size-5" />
          </button>
        </div>

        <nav className="mt-6 flex min-h-0 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-contain scrollbar-thin">
          <p className={cx("mb-1 px-4 text-[11px] font-bold tracking-widest whitespace-nowrap text-slate-600 uppercase dark:text-zinc-400", fade(showLabels))}>Workspace</p>
          {NAV.map((item) => (
            <NavLink key={item.label} {...item} active={item.page === currentPage} showLabels={showLabels} onClick={onCloseMobile} />
          ))}
          {isAdmin(me) && (
            <>
              <p className={cx("mt-4 mb-1 px-4 text-[11px] font-bold tracking-widest whitespace-nowrap text-slate-600 uppercase dark:text-zinc-400", fade(showLabels))}>Admin</p>
              {ADMIN_NAV.map((item) => (
                <NavLink key={item.label} {...item} active={item.page === currentPage} showLabels={showLabels} onClick={onCloseMobile} />
              ))}
            </>
          )}
        </nav>

        <div className="flex-1" />

        <div className="pt-3">
          {/* Open: centred (on wide screens by padding, so it doesn't jump while the sidebar animates). Collapsed: just the heart, in line with the nav icons. */}
          <MadeBy compact className={cx("h-6 justify-center transition-[padding] duration-300 ease-smooth lg:justify-start", showLabels ? "lg:pl-[14px]" : "lg:pl-[22px]")} textClass={fade(showLabels)} />
        </div>
      </aside>
    </>
  );
}
