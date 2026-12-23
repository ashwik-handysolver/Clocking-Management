/*
 * Current average against required average for a client's billing cycle (numbers from cycleStats).
 *   current  = billable hours clocked on finished days / working days gone
 *   required = client hours still to do at the start of today / working days left (today included)
 * Every place that shows client hours takes its status and colour from here, so they always agree.
 * `tone` is one of the kit's TONES; `required` goes negative once the hours are used up.
 */

/** Averages this close (seconds a day) count as equal: the screen shows whole minutes. */
const SAME = 60;

export function averagePace(s) {
  const current = s.avgPerDay;
  const done = s.budget > 0 && s.used >= s.budget;
  const over = Math.max(0, s.used - s.budget);
  const make = (tone, label, rank, required, diff = null) => ({ tone, label, rank, current, required, diff, done, over });

  if (s.status === "upcoming") return make("none", "Not started", 3, s.daysLeft ? s.neededPerDay : null);
  // Under half a minute over reads as exactly reached.
  if (done) return make("good", "Target achieved", 2, over < 30 ? 0 : -(s.daysLeft ? over / s.daysLeft : over));
  if (!s.daysLeft) return make("bad", "No working days left", 0, null);
  if (current == null) return make("none", "Just started", 3, s.neededPerDay);
  const diff = current - s.neededPerDay;
  if (Math.abs(diff) < SAME) return make("none", "On track", 1, s.neededPerDay, 0);
  return diff > 0
    ? make("good", "Ahead of target", 2, s.neededPerDay, diff)
    : make("bad", "Below required pace", 0, s.neededPerDay, diff);
}
