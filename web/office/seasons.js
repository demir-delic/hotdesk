// The real calendar. What is on today is the place's own business (its `calendar`, a function of
// the date); this is the date it is asked about, and the arithmetic any calendar needs. The
// office and the grounds dress for the day when they are built, so a change shows after the
// next reload or journey.
//
// ?date=2027-05-03 pretends it is that day, for looking at the rest of the year.

/** Today, or the day asked for in the address. */
export function today() {
  const asked = new URLSearchParams(globalThis.location?.search ?? "").get("date");
  const date = asked ? new Date(`${asked}T12:00:00`) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

/** The day `days` after `date`, at midnight. */
export const plus = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** True from the start of `from` to the end of `to`. */
export const within = (date, from, to) => date >= from && date < plus(to, 1);

/** Easter Sunday of a year (the Gregorian computus). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}
