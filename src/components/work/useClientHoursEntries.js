import { useEffect, useState } from "react";
import { loadClientHoursEntries } from "../../store/db";
import { isAdmin } from "../../store/permissions";
import { useStore } from "../../store/store";

/**
 * Everyone's clockings on clients with client hours, for the Billing cycles chart. The admin already has
 * them all. A member's own data only has their own time, so theirs comes (without names, and only for the
 * clients they work in) from the database: on load, when their clockings change, and every 2 minutes.
 * Null until the first load, so "not known yet" is never shown as 0h.
 */
export function useClientHoursEntries() {
  const { me, entries, teamEntries } = useStore();
  const admin = isAdmin(me);
  const [list, setList] = useState(null);
  const ownKey = admin ? "" : entries.map((e) => `${e.id}:${e.end ?? ""}`).join("|");
  useEffect(() => {
    if (admin) return;
    let alive = true;
    const load = () => document.visibilityState === "visible" && loadClientHoursEntries().then((l) => alive && setList(l)).catch(() => {});
    load();
    const timer = setInterval(load, 120_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [admin, ownKey]);
  return admin ? teamEntries : list;
}
