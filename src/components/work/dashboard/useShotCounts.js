import { useEffect, useRef, useState } from "react";
import { countSnapshotsForEntries } from "../../../store/db";

const REFRESH = 60_000; // how often a running session's count is looked up again

/** Screenshots per session: Map(entryId → count), filled in as they arrive. */
export function useShotCounts(sessions) {
  const [counts, setCounts] = useState(() => new Map());
  const asked = useRef(new Set());
  const key = sessions.map((e) => `${e.id}:${e.end ?? ""}`).join("|");

  useEffect(() => {
    let alive = true;
    const load = (e) => {
      // Asked once per state: again when a running session ends.
      const state = `${e.id}:${e.end ?? ""}`;
      asked.current.add(state);
      countSnapshotsForEntries([e.id])
        .then((n) => alive && setCounts((m) => new Map(m).set(e.id, n)))
        .catch(() => asked.current.delete(state));
    };
    sessions.filter((e) => e.source !== "manual" && !asked.current.has(`${e.id}:${e.end ?? ""}`)).forEach(load);
    const live = sessions.filter((e) => e.end == null && e.source !== "manual");
    const timer = live.length ? setInterval(() => document.visibilityState === "visible" && live.forEach(load), REFRESH) : null;
    return () => {
      alive = false;
      asked.current.clear(); // anything still on its way is asked for again
      clearInterval(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return counts;
}
