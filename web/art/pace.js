// Whether frames come when they are due. Frames that are drawn one after the other, each a
// sixtieth of a second after the last, come late when the graphics card cannot keep up, and a
// frame that comes late is a stutter. Whoever draws them tells a Pace how long each took to
// come, and is told when it is time to do less, or when more may be tried:
//
//   const pace = new Pace();
//   const verdict = pace.frame(wait);   // ms since the frame before
//   // -1: too many came late of late.  1: none has for a good while.  0: carry on.
//
// The painter draws a moving view smaller by it (painter.js, MOTION); the page draws people
// who walk at the screen's own rate, or at half of it, by another (main.js).

/** A frame was due a sixtieth of a second, 16.7 ms, after the one before. On a screen that asks sixty times a second a late one comes after 33 ms, on one that asks a hundred and twenty times after 25. */
const LATE = 23;
/** A wait this long is not a frame that came late but a window nobody was looking at, or the page at something else: it says nothing. */
const AWAY = 400;
/** Frames are judged this many at a time ... */
const RUN = 30;
/**
 * ... of which this many may not be late. A card that cannot keep up is late with a third of
 * its frames or with all of them; one late frame in twenty is the page or the machine at
 * something else for a moment (a headless Chrome had that many whatever the size), and doing
 * less would not help it.
 */
const TOO_MANY = 6;
/** After this many frames in runs with one late frame at most (some ten seconds of them), more may be tried. */
const STEADY = 600;

export class Pace {
  #frames = 0;
  #late = 0;
  #steady = 0;

  /**
   * A frame came `wait` ms after the one before it, both drawn at the full rate.
   * @returns -1 when too many have come late (do less), 1 when none has for a good while (more may be tried), else 0
   */
  frame(wait) {
    if (!(wait < AWAY)) return 0;
    this.#frames++;
    if (wait > LATE) this.#late++;
    if (this.#late >= TOO_MANY) { // no need to see the run out
      this.#frames = this.#late = this.#steady = 0;
      return -1;
    }
    if (this.#frames < RUN) return 0;
    this.#steady += this.#late > 1 ? 0 : this.#frames; // a run with late frames in it neither counts nor starts the count again
    this.#frames = this.#late = 0;
    if (this.#steady < STEADY) return 0;
    this.#steady = 0;
    return 1;
  }
}
