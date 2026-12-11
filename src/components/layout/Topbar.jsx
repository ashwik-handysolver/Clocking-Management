import { useEffect, useState } from "react";
import { FestiveGarland, FestiveHeaderBackdrop, FestiveSurface } from "@handysolver/festive";
import { Bell, BellRing, LogOut, Menu, Moon, Search, Square, Sun } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";
import { RunningClock } from "../work/ClockCard";
import { navigate, openItem } from "../../lib/router";
import { runningEntryOf } from "../../store/model";
import { useStore } from "../../store/store";
import { useClock } from "../clock";
import { useDialogs } from "../dialogs";
import { Avatar, Popover, cx } from "../ui";
import CommandPalette from "./CommandPalette";
import AddMenu from "./AddMenu";
import NotificationBell from "./NotificationBell";
import { desktopNotificationsOn, desktopPermission, sendTestNotification, setDesktopNotifications } from "../Notifications";

const PAGE_TITLE = { my: "My work", dashboard: "Dashboard", account: "My account", team: "Team", timesheets: "Timesheets", reports: "Reports", screenshots: "Screenshots", archive: "Archive" };

/** The one live timer: what you're clocked in on, for how long, and Stop. Dark in both themes. */
function TimerPill() {
  const { state, allIndex, me } = useStore();
  const { clockOut, busyElsewhere } = useClock();
  const { toast } = useDialogs();
  const running = runningEntryOf(state.entries, me.id);
  if (!running) return null;

  const sub = allIndex.get(running.subtaskId);
  return (
    <div
      key={running.id}
      role="status"
      aria-label={`Clocked in on ${sub?.name}`}
      className="flex shrink-0 animate-clock-in items-center gap-2 rounded-full border border-[var(--line)] bg-zinc-900/90 px-3 py-1.5 font-mono text-xs text-white tabular-nums motion-reduce:animate-none dark:bg-zinc-800/90"
    >
      <button type="button" onClick={() => openItem(running.subtaskId)} title={`Open “${sub?.name}”`} className="flex min-w-0 items-center gap-2 rounded-full">
        <span className="relative flex size-2 shrink-0">
          <span className="absolute inset-0 animate-ping-soft rounded-full bg-accent motion-reduce:animate-none" />
          <span className="relative size-2 rounded-full bg-accent" />
        </span>
        <span className="hidden max-w-40 truncate font-sans text-zinc-300 md:block">{sub?.name}</span>
        <RunningClock entry={running} className="font-medium" />
      </button>
      <button
        type="button"
        aria-label="Stop timer"
        title={busyElsewhere ? "Stop timer (running in another tab or device)" : "Stop timer"}
        onClick={() => clockOut() && toast("Timer stopped and time logged")}
        className="-mr-1.5 inline-flex h-6 items-center gap-1.5 rounded-full bg-orange-500/20 px-2 font-sans font-medium text-orange-300 transition-colors hover:bg-orange-500/35 hover:text-orange-200"
      >
        <Square className="size-2.5" fill="currentColor" />
        <span className="max-sm:hidden">Stop</span>
      </button>
    </div>
  );
}

/** Thin orange shimmer along the bottom of the header while clocked in. */
function ClockingAccent() {
  const { state, me } = useStore();
  if (!runningEntryOf(state.entries, me.id)) return null;
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px] animate-fade-in overflow-hidden rounded-full bg-accent/15">
      <span className="block h-full w-1/4 animate-sweep rounded-full bg-gradient-to-r from-transparent via-accent to-transparent motion-reduce:animate-none" />
    </span>
  );
}

/** The section you're in. Item pages carry their own name and path, so it isn't repeated here. */
function PageName({ selectedId, page }) {
  const title = PAGE_TITLE[page] ?? "Clients & Projects";
  if (selectedId)
    return (
      <button type="button" onClick={() => navigate(page)} className="block max-w-full truncate text-base font-extrabold tracking-tight text-stone-900 hover:text-brand-700">
        {title}
      </button>
    );
  return <p className="truncate text-base font-extrabold tracking-tight text-stone-900">{title}</p>;
}

export default function Topbar({ selectedId, page, onOpenMenu }) {
  const { state, me } = useStore();

  const [searchOpen, setSearchOpen] = useState(false);
  const clocking = Boolean(runningEntryOf(state.entries, me.id));
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <header
        className={cx(
          // Flat bar on the page: a hairline underneath, and a soft shadow once the page scrolls under it.
          // Side padding matches the cards' inner padding, so the title lines up with their content.
          "sticky top-0 isolate z-30 -mt-3 flex h-16 items-center gap-2 border-b border-stone-200/80 bg-canvas/90 px-2 backdrop-blur transition-shadow sm:gap-3 sm:px-4",
          scrolled && "shadow-[0_6px_16px_-10px_rgb(28_25_23/0.25)]",
        )}
      >
        <FestiveHeaderBackdrop />
        <FestiveSurface />
        <ClockingAccent />
        <button type="button" onClick={onOpenMenu} aria-label="Open menu" className="grid size-10 shrink-0 place-items-center rounded-xl text-stone-600 hover:bg-stone-100 lg:hidden">
          <Menu className="size-5" />
        </button>
        {/* Clocked in on a phone: the timer takes the place of the page name and search. */}
        <div className={cx("min-w-0 flex-1", clocking && "hidden sm:block")}>
          <PageName selectedId={selectedId} page={page} />
        </div>

        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className={cx("h-10 items-center gap-2 rounded-xl bg-stone-100/80 px-3 text-sm text-stone-400 transition hover:bg-stone-100 hover:text-stone-600 xl:w-64", clocking ? "hidden sm:flex" : "flex")}
          >
            <Search className="size-4" />
            <span className="hidden flex-1 text-left xl:block">Search work…</span>
            <kbd className="hidden rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-bold text-stone-500 shadow-sm xl:block">Ctrl K</kbd>
          </button>
          <TimerPill />
          {/* The app's one Add button: a menu of what you may add, aware of the page you're on. */}
          <AddMenu contextId={selectedId} page={page} />
          <span className={cx(clocking && "max-[359px]:hidden")}>
            <NotificationBell />
          </span>
          <ProfileMenu />
        </div>
        <FestiveGarland />
      </header>
      {searchOpen && <CommandPalette onClose={() => setSearchOpen(false)} />}
    </>
  );
}

/** Your avatar (with name on wide screens) in the header; opens a profile card with Sign out. */
function ProfileMenu() {
  const { me, actions, state } = useStore();
  const { dark, toggle: toggleTheme } = useTheme();
  // "on" | "off" | "blocked" | "unsupported"
  const [notify, setNotify] = useState(() =>
    desktopPermission() === "unsupported" ? "unsupported" : desktopNotificationsOn() ? "on" : "off",
  );
  const [testSent, setTestSent] = useState(false);
  const clocking = Boolean(runningEntryOf(state.entries, me.id));
  const role =me.isAdmin ? "Admin" : me.role || "Team member";
  return (
    <Popover
      align="right"
      className="w-72 !p-0 overflow-hidden"
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-label="Profile menu"
          aria-expanded={open}
          className={cx(
            // Just the picture; name and role are inside the menu.
            "flex shrink-0 items-center rounded-full p-0.5 transition",
            open ? "ring-2 ring-brand-300" : "hover:ring-2 hover:ring-stone-200",
          )}
          title={me.name}
        >
          <span className="relative">
            <Avatar member={me} />
            <span className={cx("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface", clocking ? "bg-emerald-500" : "bg-stone-300")} />
          </span>
        </button>
      )}
    >
      {(close) => (
        <>
          {/* Banner: picture, name, email, role and clock status — nothing overlaps */}
          <div className="relative overflow-hidden border-b border-brand-100 bg-gradient-to-br from-brand-100 via-brand-50 to-surface p-4">
            <div className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full bg-[radial-gradient(closest-side,var(--accent-glow),transparent)]" />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgb(120_53_15/0.07)_1px,transparent_1px)] [background-size:14px_14px]" />
            <div className="relative flex items-center gap-3">
              <Avatar member={me} size="lg" className="shadow-soft ring-2 ring-surface" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
                  <span className="truncate">{me.name}</span>
                </p>
                <p className="truncate text-xs text-stone-500">{me.email}</p>
              </div>
            </div>
            <div className="relative mt-3 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-brand-500 px-2.5 py-0.5 text-[11px] font-bold text-white">{role}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-bold text-stone-700 ring-1 ring-stone-200">
                <span className={cx("size-2 rounded-full", clocking ? "animate-pulse-dot bg-emerald-500" : "bg-stone-300")} />
                {clocking ? "Clocked in" : "Not clocked in"}
              </span>
            </div>
          </div>
          {/* Actions */}
          <div className="space-y-0.5 p-2">
            {notify !== "unsupported" && (
              <div className="rounded-xl px-2.5 py-2 hover:bg-stone-50">
                <button
                  type="button"
                  role="switch"
                  aria-checked={notify === "on"}
                  onClick={async () => setNotify(await setDesktopNotifications(notify !== "on"))}
                  className="flex w-full items-center gap-2.5 text-left text-sm font-semibold text-stone-700"
                >
                  {notify === "on" ? <BellRing className="size-4 text-brand-500" /> : <Bell className="size-4 text-stone-400" />}
                  <span className="flex-1">Push notifications</span>
                  {/* switch */}
                  <span className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors", notify === "on" ? "bg-brand-500 dark:bg-orange-600" : "bg-stone-300")}>
                    <span className={cx("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", notify === "on" && "translate-x-4")} />
                  </span>
                </button>
                {notify === "on" && (
                  <button
                    type="button"
                    onClick={() => {
                      sendTestNotification();
                      setTestSent(true);
                      setTimeout(() => setTestSent(false), 6000);
                    }}
                    className="mt-1 pl-[26px] text-left text-[11px] font-semibold text-brand-600 hover:underline"
                  >
                    {testSent ? "Sending in 5 seconds… switch to another tab" : "Send a test notification"}
                  </button>
                )}
                {notify === "blocked" && (
                  <p className="mt-1 pl-[26px] text-[11px] leading-snug text-red-600">Blocked by your browser. Allow notifications for this site (padlock icon in the address bar), then switch on again.</p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              {dark ? <Sun className="size-4 text-stone-400" /> : <Moon className="size-4 text-stone-400" />}
              {dark ? "Light mode" : "Dark mode"}
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                actions.signOut();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <LogOut className="size-4" /> Sign out
              {clocking && <span className="ml-auto text-[11px] font-medium text-stone-400">stops your timer</span>}
            </button>
          </div>
        </>
      )}
    </Popover>
  );
}