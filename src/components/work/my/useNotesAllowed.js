import { useEffect, useState } from "react";
import { memberNotesEnabled } from "../../../store/db";
import { isAdmin } from "../../../store/permissions";

let asked = null; // asked once per visit

/**
 * May this person write notes on their own time? The admin always; members once the database allows it
 * (docs/member-notes.sql). Without it the database quietly discards their note, so they must not be offered one.
 */
export function useNotesAllowed(me) {
  const admin = isAdmin(me);
  const [allowed, setAllowed] = useState(admin);
  useEffect(() => {
    if (admin) return setAllowed(true);
    let alive = true;
    asked ??= memberNotesEnabled();
    asked.then((on) => alive && setAllowed(on));
    return () => {
      alive = false;
    };
  }, [admin]);
  return allowed;
}
