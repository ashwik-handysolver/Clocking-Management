import { useEffect, useState } from "react";
import { latestSnapshotsFor, snapshotUrls } from "../../../store/db";

const COUNT = 6;
const ALL = 500; // most the gallery opens with
const REFRESH = 120_000; // while the timer runs on it
const LOOK_BACK = 30; // clockings searched, newest first

/**
 * The newest screenshots taken on a subtask, newest first: { shots, urls } (shots null while loading).
 * Who may see which is enforced by the database: your own, or everyone's for the admin.
 */
export function useSubtaskShots(subtaskId, entries) {
  const [data, setData] = useState({ id: null, shots: null, urls: new Map() });
  const mine = entries.filter((e) => e.subtaskId === subtaskId && e.source !== "manual").sort((a, b) => b.start - a.start).slice(0, LOOK_BACK);
  const ids = mine.map((e) => e.id).join(",");
  const running = mine.some((e) => e.end == null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const shots = ids ? await latestSnapshotsFor(ids.split(","), COUNT) : [];
        const urls = await snapshotUrls(shots.map((s) => s.path));
        if (alive) setData((d) => (d.id === subtaskId ? { ...d, shots, urls: new Map([...d.urls, ...urls]) } : { id: subtaskId, shots, urls }));
      } catch {
        // Keep what's there; with nothing yet, show none rather than loading for ever.
        if (alive) setData((d) => (d.id === subtaskId ? d : { id: subtaskId, shots: [], urls: new Map() }));
      }
    };
    load();
    const timer = running ? setInterval(() => document.visibilityState === "visible" && load(), REFRESH) : null;
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [subtaskId, ids, running]);

  // The gallery: every screenshot on the subtask, oldest first, fetched when it's opened.
  const loadAll = async () => {
    if (!ids) return;
    try {
      const list = (await latestSnapshotsFor(ids.split(","), ALL)).reverse();
      setData((d) => (d.id === subtaskId ? { ...d, all: list } : d));
    } catch {
      /* the six already showing still open */
    }
  };
  const addUrls = (paths) =>
    snapshotUrls(paths)
      .then((more) => setData((d) => ({ ...d, urls: new Map([...d.urls, ...more]) })))
      .catch(() => {});

  return data.id === subtaskId ? { all: null, ...data, loadAll, addUrls } : { shots: null, all: null, urls: new Map(), loadAll, addUrls };
}
