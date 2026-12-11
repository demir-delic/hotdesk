// How the frames came while Hotdesk was really in use: a record kept by the page itself,
// of every frame it draws, so that whether there is a stutter, and where, is read from what
// the browser of whoever uses Hotdesk did on their own screen and not measured for the purpose.
//
//   const frames = new Frames({ about: () => ({ place, art, … }), send: (report) => … });
//   frames.frame(ts, wait, due, pulse, mode, scale);   // a frame is about to be drawn, `wait` ms after the one before
//   frames.done(ms);                                    // and that is how long the page itself worked on it
//   frames.note("sky");                                 // something out of the ordinary is done in this frame
//   frames.unasked();                                   // the frame told of last is drawn though the browser did not ask for it (main.js)
//   frames.came("passedOver");                          // and it is late: how it came (main.js, where the timer is)
//   besides.took("feed", ms);   timed("card", fn)       // work the page did that was no frame's: see `besides`
//
// A frame is **late** when it came more than half a refresh of the screen after it was due
// (`due`: a refresh when the view moves or somebody walks, a thirtieth of a second otherwise,
// main.js; `wait`: the refreshes that went by since the frame before, counted (beat.js), and
// how long after its own refresh the browser asked), and **missed** is how many refreshes
// went by without a picture. A wait of a tenth
// of a second or more is a **stall**, kept by itself with what the page was doing. A wait of
// two seconds or more is a window nobody was looking at and says nothing.
//
// Frames are counted in buckets: what the view was doing (`mode`), how large a moving view was
// being drawn (`scale`), and whatever `about()` says of the scene, asked once a second. Once a
// minute, and when the page is left, the buckets are sent and begun anew. The server writes
// them down (server/features/frames.js); `npm run frames` reads them.

/** A wait this long is not a frame that came late: the window was covered, or the machine asleep. */
const AWAY = 2000;
/** A wait this long is kept by itself. */
const STALL = 100;
/** No more stalls than this are kept between two reports: after that many, one more says nothing new. */
const STALLS = 24;
/** How often the buckets are sent, ms. */
const EVERY = 60_000;

/**
 * What the page does on its one thread that is no part of a frame (taking in the server's word,
 * the roster, the card's terminal) holds up the next frame as surely as a slow frame does, and
 * the frame's own work does not show it. Whoever does such work says how long it took; a late
 * frame is then said to have come after the longest of it, and the sum is kept beside the
 * frame's own work.
 */
export const besides = {
  ms: 0, most: 0, what: null,
  took(what, ms) {
    this.ms += ms;
    if (ms > this.most) { this.most = ms; this.what = what; }
  },
  /** A frame is about to be drawn: what is counted from here on is the next one's. */
  clear() {
    this.ms = this.most = 0;
    this.what = null;
  },
};
/** `fn`, with the time it takes counted as work of `what` besides the frames. */
export function timed(what, fn) {
  return function (...given) {
    const began = performance.now();
    try { return fn.apply(this, given); } finally { besides.took(what, performance.now() - began); }
  };
}

const round = (n, to = 10) => Math.round(n * to) / to;

export class Frames {
  #about;
  #send;
  #buckets = new Map();
  #stalls = [];
  #facts = null; // what `about()` last said, its key, and when it was asked
  #factsKey = "";
  #factsAt = -Infinity;
  #sentAt = null;
  #bucket = null; // the bucket of the frame being drawn
  #noted = null; // what the frame being drawn does besides, which the next one's wait will show
  #worked = 0; // how long the page worked on the frame before this one, ms

  /**
   * @param about  () => facts about the scene, a flat object of strings, numbers and booleans: frames are told apart by them
   * @param send   (report) => void, called once a minute at most with { buckets, stalls }
   */
  constructor({ about, send }) {
    this.#about = about;
    this.#send = send;
  }

  /** Something out of the ordinary is done in the frame being drawn (the light set anew, …): should the next come late, it is said to have come after this. */
  note(what) {
    this.#noted = what;
  }

  /**
   * A frame is about to be drawn.
   * @param ts     the time the browser gave it, ms
   * @param wait   ms since the frame before
   * @param due    ms after the frame before at which it was due
   * @param pulse  ms from one refresh of the screen to the next
   * @param mode   what the view is doing: "still", "walk", "view", "journey"
   * @param scale  the share of the canvas each way that the scene is drawn at (1 unless the view moves)
   * @returns what this frame's lateness is put down to, if it is late (`after` in the log), or null
   */
  frame(ts, wait, due, pulse, mode, scale) {
    // what this frame's lateness would be put down to: what the frame before did out of the ordinary, else the page's
    // longest piece of other work since, where that was a good part of a refresh, else the frame before itself
    const aside = besides.ms, after = this.#noted ?? (besides.most > pulse / 4 ? besides.what : this.#worked > pulse / 2 ? "frame" : null);
    this.#noted = null;
    besides.clear();
    this.#sentAt ??= ts;
    if (!(wait < AWAY) || !(wait > 0)) { this.#bucket = null; return after; }
    if (ts - this.#factsAt > 1000) {
      this.#facts = this.#about();
      this.#factsKey = JSON.stringify(this.#facts);
      this.#factsAt = ts;
    }
    const key = `${mode} ${scale} ${this.#factsKey}`;
    let b = this.#buckets.get(key);
    if (!b) this.#buckets.set(key, b = { ...this.#facts, mode, scale, frames: 0, late: 0, missed: 0, unasked: 0, wait: 0, longest: 0, pulse: 0, work: 0, hardest: 0, besides: 0, after: {} });
    b.frames++;
    b.besides += aside;
    b.wait += wait;
    b.pulse += pulse;
    if (wait > b.longest) b.longest = wait;
    const over = wait - due;
    if (over > pulse / 2) {
      b.late++;
      b.missed += Math.max(1, Math.round(over / pulse));
      if (after) b.after[after] = (b.after[after] ?? 0) + 1;
    }
    if (wait >= STALL && this.#stalls.length < STALLS) this.#stalls.push({ at: Date.now(), ms: Math.round(wait), work: Math.round(this.#worked), besides: Math.round(aside), mode, ...(after ? { after } : {}), ...this.#facts });
    this.#bucket = b;
    if (ts - this.#sentAt >= EVERY) this.flush(ts);
    return after;
  }

  /** The frame told of last is one the browser did not ask for in time: the page drew it by itself (main.js, "A frame nobody asked for"). */
  unasked() {
    if (this.#bucket) this.#bucket.unasked++;
  }

  /**
   * How the frame told of last came late (main.js): counted under that name in the log. `slip` is how long after
   * its time the timer fired that drew it, ms: summed as `timerSlip` (a timer that fired on time and still drew
   * late means the lines between refreshes are not where the count has them).
   */
  came(how, slip = 0) {
    if (!this.#bucket) return;
    this.#bucket[how] = (this.#bucket[how] ?? 0) + 1;
    if (slip) this.#bucket.timerSlip = Math.round(((this.#bucket.timerSlip ?? 0) + slip) * 10) / 10;
  }

  /** The frame is drawn, as far as the page is concerned: it worked on it for `ms`. (What the graphics card then does with it is not in this.) */
  done(ms) {
    this.#worked = ms;
    const b = this.#bucket;
    if (!b) return;
    b.work += ms;
    if (ms > b.hardest) b.hardest = ms;
  }

  /** Sends what was counted and begins anew. Nothing is sent when no frame was drawn. */
  flush(ts = performance.now()) {
    this.#sentAt = ts;
    this.#bucket = null;
    const buckets = [];
    for (const b of this.#buckets.values()) {
      if (!b.frames) continue;
      // sums become what is usual: the wait, the screen's refresh and the page's own work, each per frame
      buckets.push({ ...b, secs: round(b.wait / 1000), wait: round(b.wait / b.frames), pulse: round(b.pulse / b.frames), work: round(b.work / b.frames), besides: round(b.besides / b.frames), longest: Math.round(b.longest), hardest: round(b.hardest) });
    }
    const stalls = this.#stalls;
    this.#buckets.clear();
    this.#stalls = [];
    if (buckets.length) this.#send({ buckets, stalls });
  }
}
