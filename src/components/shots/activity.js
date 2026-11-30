import { MINUTE } from "../../lib/time";

/** @typedef {"active" | "still" | "none"} SlotState */

const MAX_SLOTS = 60;

/**
 * The stretches where someone's screen stayed the same, from the same-screen alerts in the activity log
 * ("same screen for N min", logged when the stretch was noticed): [{ from, to }].
 */
export function stillStretches(activity, memberId) {
  return activity
    .filter((a) => a.kind === "same_screen" && a.memberId === memberId)
    .map((a) => ({ from: a.at - (Number(a.text.match(/(\d+) min/)?.[1]) || 0) * MINUTE, to: a.at }));
}

/**
 * A session cut into equal slots, each at least one screenshot interval long:
 *  - active: a screenshot was taken, and the screen wasn't reported unchanged
 *  - still:  the same-screen alert covers it
 *  - none:   no screenshot
 * This is everything the app records about activity; keyboard and mouse aren't tracked.
 */
export function activitySlots({ start, end, shots, still, everyMin }) {
  const every = everyMin * MINUTE;
  const length = Math.max(every, (end - start) / MAX_SLOTS);
  const count = Math.max(1, Math.round((end - start) / length));
  const times = shots.map((s) => s.takenAt);
  return Array.from({ length: count }, (_, i) => {
    const from = start + ((end - start) * i) / count;
    const to = start + ((end - start) * (i + 1)) / count;
    // Screenshots drift a little, so one just outside the slot still counts for it.
    const shot = times.some((t) => t >= from - every / 2 && t <= to + every / 2);
    const same = still.some((s) => Math.min(to, s.to) - Math.max(from, s.from) > (to - from) / 2);
    return { from, to, state: /** @type {SlotState} */ (same ? "still" : shot ? "active" : "none") };
  });
}
