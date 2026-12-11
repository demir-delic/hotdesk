// The office's two clocks, and the time of day set by hand.
//
// `now` is the real clock, by which anything is timed (how long somebody has waited, a lift's
// door). `wall` is the time of day, by which the sun stands, the top bar tells the time and
// people go to lunch and home: the same, unless another time of day is asked for, with ?time=
// or while Hotdesk runs (T and ⇧T; `set`), for looking at the office in another light and
// then going back to the real time.
//
// A time of day by hand is a moment or an hour. A moment is where the sun stands over the
// place, not an hour: day is its highest of the computer's day, night its lowest, dawn and
// dusk where it is on the horizon. So the same moment falls at another hour in another place
// (`aheadIn`), and dusk by hand is still dusk after a journey. Nothing is remembered: a page
// that is loaded again has the real time.
import { sunPosition } from "../office/sky.js";

/** The moments, in the order T goes through them before it is back at the real time. */
export const MOMENTS = ["day", "dusk", "night", "dawn"];
const LOW_SUN = 0; // dawn and dusk are the sun on the horizon: half way between the day's light and the night's, the lamps coming on

/** How far ahead of the real clock "HH:MM" today is, in ms; null for anything else. */
export function aheadAt(text) {
  const [h, m = 0] = String(text ?? "").split(":").map(Number);
  if (!/^\d{1,2}(:\d{1,2})?$/.test(String(text ?? "")) || h > 23 || m > 59) return null;
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.getTime() - Date.now();
}

/** When each moment is over a place in the computer's day, in ms: `{ day, night, dusk, dawn }`, the last two only where the sun rises and sets. */
export function momentsAt(where) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const at = {};
  let high = -Infinity, low = Infinity, before = null;
  for (let t = start.getTime(), end = t + 86_400_000; t < end; t += 300_000) {
    const { elevation } = sunPosition(new Date(t), where);
    if (elevation > high) { high = elevation; at.day = t; }
    if (elevation < low) { low = elevation; at.night = t; }
    if (before !== null && (before < LOW_SUN) !== (elevation < LOW_SUN)) at[elevation > before ? "dawn" : "dusk"] = t;
    before = elevation;
  }
  return at;
}

export class TimeOfDay {
  /** @param asked "HH:MM" to begin at that time of day (the address's ?time=), or nothing */
  constructor(asked = null) {
    /** How far the time of day is ahead of the real clock, in ms. */
    this.ahead = aheadAt(asked) ?? 0;
    /** The time of day that is pretended: one of MOMENTS or "HH:MM"; null for the real one. */
    this.moment = this.ahead ? asked : null;
    /** The real clock, ms. */
    this.now = () => Date.now();
    /** The time of day, ms. */
    this.wall = () => Date.now() + this.ahead;
  }

  /** How far ahead of the real clock the time of day is at a place: the moment that is pretended falls at another hour there. */
  aheadIn(where) {
    const at = MOMENTS.includes(this.moment) ? momentsAt(where)[this.moment] : null;
    return at == null ? this.ahead : at - Date.now();
  }

  /**
   * Pretends it is another time of day at the place `where`, or stops pretending: a moment of
   * MOMENTS, "HH:MM" by the computer's clock, null (or "real") for the real time, and with
   * nothing the next of the moments and after the last the real time. The clock runs on from there.
   * @returns `{ set: true }` when the time of day is what was asked for; `{ set: false, missing }`
   *   when the sun does not stand at that moment here today; `{ set: false }` for anything not understood
   */
  set(to, where) {
    if (to === undefined) {
      const have = momentsAt(where), round = [...MOMENTS.filter((name) => have[name] != null), null];
      to = round[(round.indexOf(this.moment) + 1) % round.length]; // (from an hour that was asked for, the first of them)
    }
    if (to === "real" || to === "now") to = null;
    if (to === null) this.ahead = 0;
    else if (MOMENTS.includes(to)) {
      const at = momentsAt(where)[to];
      if (at == null) return { set: false, missing: to };
      this.ahead = at - Date.now();
    } else {
      const asked = aheadAt(to);
      if (asked === null) return { set: false };
      this.ahead = asked;
      to = String(to);
    }
    this.moment = to;
    return { set: true };
  }
}
