import { useCallback, useEffect, useState } from "react";
import { loadMonthHours, saveMonthHours } from "../../../store/db";

const known = new Map(); // auth user id → hours, so coming back to the page doesn't flash

/**
 * The hours you set for a month. Kept on your own sign-in account, so it follows you between devices.
 * @param {string} userId
 * @returns {[hours: number | null | undefined, save: (hours: number | null) => Promise<void>]} null: none set (8h a workday); undefined: still loading
 */
export function useMonthHours(userId) {
  const [hours, setHours] = useState(() => known.get(userId));
  const keep = useCallback((h) => {
    known.set(userId, h);
    setHours(h);
  }, [userId]);

  useEffect(() => {
    let alive = true;
    loadMonthHours()
      .then((h) => alive && keep(h))
      .catch(() => alive && setHours((h) => h ?? null));
    return () => {
      alive = false;
    };
  }, [keep]);

  const save = async (h) => {
    await saveMonthHours(h);
    keep(h);
  };
  return [hours, save];
}
