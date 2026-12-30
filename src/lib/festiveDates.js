// The festival calendar runs each theme for seven days. Clockwork stops it after
// the event itself (New Year: after 3 January), so these are the days left over.
const EVERY_YEAR = [
  ["01-04", "01-04"], // New Year
  ["01-27", "01-29"], // Republic Day
  ["08-16", "08-18"], // Independence Day
  ["12-26", "12-28"], // Christmas
];

// These move each year: add the next year's dates when the calendar gets them
const DATED = [
  ["2027-03-23", "2027-03-25"], // Holi is 22 March
  ["2027-10-10", "2027-10-12"], // Dussehra is 9 October
  ["2027-10-30", "2027-11-01"], // Diwali is 29 October
];

const pad = (n) => String(n).padStart(2, "0");

/** True on the days after a festival's event, by the device's own date. */
export function festivalIsOver(now = new Date()) {
  const day = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const date = `${now.getFullYear()}-${day}`;
  const within = (value) => ([from, to]) => value >= from && value <= to;
  return EVERY_YEAR.some(within(day)) || DATED.some(within(date));
}
