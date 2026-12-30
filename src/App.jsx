import { useEffect, useState } from "react";
import ArchivePage from "./components/admin/ArchivePage";
import ScreenshotsPage from "./components/admin/ScreenshotsPage";
import TeamPage from "./components/admin/TeamPage";
import Reports from "./components/admin/Reports";
import Timesheets from "./components/admin/Timesheets";
import { ClockProvider } from "./components/clock";
import { DialogsProvider } from "./components/dialogs";
import Notifications from "./components/Notifications";
import Sidebar from "./components/layout/Sidebar";
import Topbar from "./components/layout/Topbar";
import AccountPage from "./components/AccountPage";
import OrgPage from "./components/OrgPage";
import SettingsPage from "./components/admin/SettingsPage";
import OfflineBanner from "./components/layout/OfflineBanner";
import Dashboard from "./components/work/Dashboard";
import WorkBrowser from "./components/work/browser/WorkBrowser";
import MyWork from "./components/work/my/MyWork";
import { GlowCanvas } from "./components/kit";
import { ADMIN_PAGES, navigate, useRoute } from "./lib/router";
import { StoreProvider, useStore } from "./store/store";
import { FestiveProvider } from "@handysolver/festive";
import { festivalIsOver } from "./lib/festiveDates";

// Checked every minute, so a theme also ends in a tab left open overnight.
// A ?festival= preview shows whatever the date.
function useFestivalOver() {
  const [over, setOver] = useState(festivalIsOver);
  useEffect(() => {
    const timer = setInterval(() => setOver(festivalIsOver()), 60000);
    return () => clearInterval(timer);
  }, []);
  return over && !window.location.search.includes("festival=");
}

const COLLAPSE_KEY = "handysolver-sidebar-collapsed";

function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      // Collapsed (opens on hover) unless the user chose to keep it open.
      return localStorage.getItem(COLLAPSE_KEY) !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* not critical */
    }
  }, [collapsed]);
  return [collapsed, setCollapsed];
}

const PAGES = ["my", "dashboard", "work", "account", "org", ...ADMIN_PAGES];
const PAGE_TITLE = {
  my: "My work", dashboard: "Dashboard", account: "My account", org: "Organization", work: "Clients & Projects", team: "Team", timesheets: "Timesheets", reports: "Reports", screenshots: "Screenshots", archive: "Archive", settings: "Settings",
};

function Shell() {
  const route = useRoute();
  const { index } = useStore();
  // Dashboard is home; anything unknown lands there.
  const page = PAGES.includes(route.page) ? route.page : "dashboard";
  const routeItem = page === "work" && route.id ? index.get(route.id) : null;
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [menuOpen, setMenuOpen] = useState(false);

  // No page in the address (e.g. back from Google sign-in): show it as #/dashboard, the page you're on.
  useEffect(() => {
    const h = window.location.hash;
    if (h === "" || h === "#" || h === "#/") window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/dashboard`);
  }, [route.page]);

  // Unknown pages or deleted items fall back to a list.
  useEffect(() => {
    // Skip if a navigation is already pending (e.g. delete → open parent).
    const stillHere = window.location.hash.includes(route.id ?? route.page);
    if (!stillHere) return;
    if (route.page !== page) navigate(page);
    else if (page === "work" && route.id && !routeItem) navigate(page); // a deleted item (other pages use the id themselves, e.g. #/team/<member>)
  }, [route.page, route.id, routeItem, page]);

  useEffect(() => {
    document.title = `${routeItem ? routeItem.name : PAGE_TITLE[page]} · Clockwork`;
    setMenuOpen(false);
  }, [routeItem, page]);


  return (
    <>
      {/* The page background: soft glows the glass surfaces blur. Everything else sits above it. */}
      <GlowCanvas />
      <div className="relative z-[1] min-h-screen">
        <Sidebar
          pinnedOpen={!collapsed}
          onTogglePinned={() => setCollapsed((c) => !c)}
          mobileOpen={menuOpen}
          onCloseMobile={() => setMenuOpen(false)}
        />

        {/* Left padding follows the sidebar via CSS (see .app-content), so hovering never re-renders the page. */}
        <div className="app-content pt-3 pr-3 pb-6 lg:pr-4">
          <Topbar selectedId={routeItem?.id} page={page} onOpenMenu={() => setMenuOpen(true)} />
          <OfflineBanner />

          {/* Every page: the same width and edges as the dashboard. */}
          <main key={page} className="relative mx-auto mt-7 max-w-7xl animate-page-in">
            {page === "team" ? (
              <TeamPage />
            ) : page === "timesheets" ? (
              <Timesheets />
            ) : page === "reports" ? (
              <Reports />
            ) : page === "screenshots" ? (
              <ScreenshotsPage />
            ) : page === "archive" ? (
              <ArchivePage />
            ) : page === "my" ? (
              <MyWork />
            ) : page === "dashboard" ? (
              <Dashboard />
            ) : page === "account" ? (
              <AccountPage />
            ) : page === "settings" ? (
              <SettingsPage />
            ) : page === "org" ? (
              <OrgPage />
            ) : (
              <WorkBrowser item={routeItem} />
            )}
          </main>
        </div>
      </div>
    </>
  );
}

export default function App() {
  const festivalOver = useFestivalOver();
  return (
    <StoreProvider>
      <DialogsProvider>
        <ClockProvider>
          <Notifications />
          <FestiveProvider app="clockwork" apiUrl="https://festival-api-coral.vercel.app" disabled={festivalOver}>
            <Shell />
          </FestiveProvider>
        </ClockProvider>
      </DialogsProvider>
    </StoreProvider>
  );
}
