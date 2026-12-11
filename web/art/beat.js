// Which refresh of the screen it is. The browser asks for a frame once for every refresh, but
// not on the refresh: an asking comes after it by however long the page and the graphics card
// were still busy with the frame before, so the time from one asking to the next says little.
// (Measured in WebKit on a screen that refreshes 120 times a second: an empty page is asked
// every 8 or 9 ms, Hotdesk every 1 to 30.) Whoever decides by those times when to draw
// draws at uneven steps, and that is a stutter with every frame done in time.
//
//   const beat = new Beat();
//   const n = beat.tick(ts);   // on every asking, drawn or not: the number of the refresh it belongs to
//   beat.drew();               // a frame was drawn on this asking, or the page was long at something else (the next may come late for it)
//   beat.period                // ms from one refresh to the next
//   beat.behind                // ms this asking came after its refresh
//   beat.soon                  // the refresh to draw for: the next one, when this asking came just before it
//   beat.at(n)                 // when the asking for refresh n is to be looked for, in the askings' own time
//
// A frame is then drawn every so many refreshes, counted, and what moves is moved by that
// many refreshes' time: equal steps, shown at equal steps.
//
// How it is known: askings are never early, and those that are in time fall on one spot of
// the screen's period while the late ones are spread over it. Every WINDOW askings the spot
// where most fell is looked for, among those that came after an asking on which nothing was
// drawn where there are enough of them (after a frame they are late by about the same each
// time, and would pass for the spot), and the count is moved towards it, and the period with
// it. Until a spot is found the count goes by lines a period apart that lie anywhere. The
// period itself is the wait for an asking that came after three on which nothing was drawn;
// until it has been measured, and no spot is found, the rates screens have are tried.

/** What screens refresh at, a second: a period measured near one of them is taken to be it. */
const RATES = [240, 165, 144, 120, 100, 90, 75, 72, 60, 50, 30];
/** The spot is looked for anew after this many askings. */
const WINDOW = 32;
/** A wait this long is a window nobody looked at: the count goes on, the spot is looked for anew. */
const AWAY = 400;

const snap = (period, within) => {
  let best = period, off = within;
  for (const rate of RATES) {
    const d = Math.abs(1000 / rate / period - 1);
    if (d < off) { off = d; best = 1000 / rate; }
  }
  return best;
};

export class Beat {
  /** ms from one refresh of the screen to the next. */
  period = 1000 / 60;
  /** The refresh the last asking belonged to: a count that only goes up. */
  index = 0;
  /** How long after its refresh the last asking came, ms. */
  behind = 0;
  /**
   * The refresh a frame drawn on the last asking is for: the next, when the asking came within
   * a quarter of a period before it. (An asking now and then comes a ms or two before its
   * refresh, and one that came late for the refresh before is as good a moment to begin: to
   * let it go by costs a whole refresh, to draw on it nothing.)
   */
  soon = 0;
  /** Whether the spot the askings fall on is known. */
  locked = false;

  #origin = 0; // refresh n is at #origin + n * period, less the lead
  #prev = null; // when the last asking came
  #rested = true; // nothing was drawn on the asking before
  #at = []; // the askings of this window: when, and whether they came after a rest
  #after = [];
  #misses = 0; // windows on end in which no spot was found
  #held = 0; // and windows in which one was, since the lines were last laid
  #calm = 0; // nor on this many before that
  #clean = []; // the period: the waits for askings that were in time, after one that was
  #sure = false; // the period is not to be doubted: it was measured, or askings have kept to a spot of it for long
  #measured = false; // it was measured (askings on a screen twice as fast keep to a spot of it as well)
  #other = 0; // a period that was measured and is not the one in use, and how often running
  #votes = 0;

  /** The askings in time are kept this long after the line between two refreshes, so that none of them falls before it. */
  get #lead() { return Math.min(1.5, this.period / 4); }

  /** When the asking for refresh `n` usually comes: the spot of the period the askings fall on, ms as the askings are timed. */
  at(n) { return this.#origin + n * this.period + this.#lead; }

  /** A frame was drawn on the asking just counted, or the page was at other work that takes as long (an office being built). */
  drew() { this.#rested = false; }

  /** An asking came at `ts`. @returns the number of the refresh it belongs to */
  tick(ts) {
    const prev = this.#prev, rested = this.#rested;
    this.#prev = ts;
    this.#rested = true;
    if (prev === null || !(ts - prev < AWAY) || !(ts > prev)) { // the first, or the first in a while
      this.locked = false;
      this.#at.length = this.#after.length = 0;
      this.#calm = 0;
      this.behind = 0;
      this.soon = this.index += prev !== null && ts > prev ? Math.max(1, Math.round((ts - prev) / this.period)) : 1; // (the refreshes that went by meanwhile are counted: a stall is to show as one)
      this.#regrid(ts);
      return this.index;
    }
    this.#rate(ts, prev, rested);
    const P = this.period;
    // (Until the spot is known the lines between refreshes are anywhere, but a period apart: a count that went by
    // the time since the asking before would run ahead of the screen wherever askings come unevenly.)
    const n = Math.floor((ts - this.#origin) / P), into = ts - this.#origin - n * P;
    const early = this.locked && into > P * 0.75; // in the last quarter before the next refresh: taken for that one's
    this.behind = this.locked && !early ? Math.max(0, into - this.#lead) : 0;
    // (never back, and after a spot moved never the same twice running where a period has gone by)
    this.index = Math.max(n, this.index + (ts - prev > P * 0.75 ? 1 : 0));
    this.soon = Math.max(this.index, early ? n + 1 : n);
    this.#at.push(ts);
    this.#after.push(rested);
    if (this.#at.length >= WINDOW) this.#settle(ts);
    return this.index;
  }

  /**
   * What the screen's period is: the time from one asking to the next where both were in time,
   * which they are when nothing was drawn on the three before (an asking after a frame is late, and
   * the one after that is then early by as much). Never how many askings there were in a second:
   * while the graphics card is behind, the browser leaves askings out.
   */
  #rate(ts, prev, rested) {
    // (Three, not two: at rest on a fast screen the card is longer at a frame than a refresh, so the second asking
    // after it is late as well and the third comes the sooner for it.)
    const clean = rested && this.#calm >= 2;
    this.#calm = rested ? this.#calm + 1 : 0;
    if (!clean) return;
    this.#clean.push(ts - prev);
    if (this.#clean.length < (this.#measured ? 48 : 24)) return;
    const waits = this.#clean.sort((a, b) => a - b), usual = waits[waits.length >> 1];
    let sum = 0, n = 0;
    for (const w of waits) if (Math.abs(w - usual) < 1.5) { sum += w; n++; } // (a browser's clock may tick in whole ms)
    this.#clean = [];
    if (n < waits.length * 0.7) return; // all sorts of waits: the page was busy with something else (an office being built), and these say nothing
    const seen = snap(sum / n, 0.05);
    if (Math.abs(seen / this.period - 1) < 0.04) { this.#sure = this.#measured = true; this.#other = 0; return; }
    // Another period than was thought. One that screens have is taken at once the first time and after that when it
    // is measured twice running; any other when it is measured three times running (a page at work in slices of a
    // few ms is asked in those slices, and that is no screen).
    if (Math.abs(seen / this.#other - 1) < 0.04) this.#votes++;
    else { this.#other = seen; this.#votes = 1; }
    if (this.#votes < (RATES.some((rate) => Math.abs(1000 / rate / seen - 1) < 1e-6) ? (this.#measured ? 2 : 1) : 3)) return;
    this.#sure = this.#measured = true;
    this.#other = 0;
    this.period = seen;
    this.#regrid(ts);
  }

  /** The period is another, or nothing is known of where its lines are: they are laid so that the count goes on from here. */
  #regrid(ts) {
    this.locked = false;
    this.#misses = this.#held = 0;
    this.#at.length = this.#after.length = 0;
    this.#origin = ts - this.index * this.period - this.#lead;
  }

  /** The spot of a period `P` that most of `where` (ms into the period, each) fell on: `{ most, centre }`. */
  #spot(where, P) {
    const width = Math.min(Math.max(1.5, P * 0.12), P / 5); // (no wider than a fifth: askings spread all over must not pass for a spot)
    let most = 0, centre = 0;
    for (const from of where) {
      let n = 0, sum = 0;
      for (const e of where) {
        const d = e >= from ? e - from : e - from + P;
        if (d < width) { n++; sum += d; }
      }
      if (n > most) { most = n; centre = from + sum / n; }
    }
    return { most, centre };
  }

  /** Looks for the spot of the period that most askings of this window fell on, and moves the count to it. */
  #settle(ts) {
    const P = this.period, lead = this.#lead, at = this.#at, after = this.#after;
    const rested = after.reduce((n, yes) => n + (yes ? 1 : 0), 0), only = rested >= 8;
    const into = (period, origin) => {
      const where = [];
      for (let i = 0; i < at.length; i++) {
        if (only && !after[i]) continue;
        const e = (at[i] - origin) % period;
        where.push(e < 0 ? e + period : e);
      }
      return where;
    };
    const where = into(P, this.#origin);
    const { most, centre } = this.#spot(where, P);
    if (most < Math.max(6, where.length / 2)) { // spread all over (by chance a fifth of them fall on one spot): nothing is known from these
      // (The count goes on by the lines it has: a card that is long at every frame has the browser ask late every
      // time, by another while each time, and that says nothing against the lines.)
      if (++this.#misses >= 8) this.locked = false;
      // Where the period was never measured, it may be the period that is wrong (the window opened on a screen
      // faster than sixty, and frames drawn from the first asking on): the rate that these askings fall on one
      // spot of is looked for, the slowest of those that do as well. Never once it was measured: with the card
      // behind, askings spread all over fall on a spot of some rate or other by chance (it took 120 for 144).
      if (!this.#sure && this.#misses >= 2) {
        let best = most * 1.3, found = 0;
        for (let i = RATES.length - 1; i >= 0; i--) { // (slowest first: what falls on one spot of a period does of half that period too)
          const rate = RATES[i], n = this.#spot(into(1000 / rate, 0), 1000 / rate).most;
          if (n >= where.length * 0.6 && n > best * 1.1 && Math.abs(1000 / rate / P - 1) > 0.04) { best = n; found = 1000 / rate; }
        }
        if (found) { this.period = found; this.#regrid(ts); return; }
      }
      at.length = after.length = 0;
      return;
    }
    at.length = after.length = 0;
    this.#misses = 0;
    if (this.locked && ++this.#held >= 8) this.#sure = true; // askings that keep to one spot of a period for this long are a screen's
    let off = (centre - lead) % P; // how far the spot is from where the count has it
    if (off > P / 2) off -= P;
    if (!this.locked) {
      // the count stays what it is, and the lines between refreshes go where the spot says
      const line = this.#origin + off, r = (((ts - line) % P) + P) % P;
      this.#origin = ts - r - this.index * P;
      this.locked = true;
      return;
    }
    // The spot has wandered: the lines follow it half way, and the period by a little, about the refresh this is.
    const n = this.index, here = this.#origin + n * P + off * 0.5;
    const period = Math.min(Math.max(P + (off * 0.1) / WINDOW, snap(P, 0.02) * 0.98), snap(P, 0.02) * 1.02);
    this.period = period;
    this.#origin = here - n * period;
  }
}
