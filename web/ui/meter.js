// How the frames are coming right now, on a plate in the corner of the page: how many a second
// and how many were due, how long each was waited for, which came late, how long the page
// itself worked on one, and what was drawn. For looking at while something is wrong, by a
// person (⇧F, "Frames" in the palette, `?meter=1`) and by whoever drives the page from a
// script: `hotdesk.meter.read()` gives the same numbers whether the plate shows or not.
//
//   const meter = new Meter({ box, about: () => ({ place, art, … }), memory: () => renderer.info });
//   meter.frame(ts, wait, due, pulse, mode, scale, aside, after);   // a frame is about to be drawn (as art/frames.js is told)
//   meter.done(ms, drawn);                                          // and that is what the page did for it
//   meter.toggle();   meter.read();   meter.reset();
//
// It is no second log: what the frames did over days, by place and style, is art/frames.js and
// `npm run frames`. This is the last few seconds, and what has come late since the plate was
// shown or last clicked (a click begins that count anew: do the thing in doubt, and read it).
// Late and missed mean here what they mean there.
//
// It must not be what it measures. A frame costs it a dozen numbers written into rows that are
// there already; the plate is written twice a second, and only while it shows.

/** How many frames are kept: what the picture on the plate shows, and four seconds of a view that moves. */
const KEPT = 240;
/** How often the plate is written, ms. */
const EVERY = 500;
/** The numbers are of the frames of this long, ms. */
const SPAN = 1000;
/** A wait as long as this, as in art/frames.js, was a window nobody was looking at. */
const AWAY = 2000;
/** How many of the frames that came late are kept to be named. */
const LATES = 4;
/** The picture's height is a wait of this long, ms: a thirtieth of a second is two thirds of the way up. */
const TALL = 50;
const KEY = "hotdesk.meter";

const round = (n, to = 10) => Math.round(n * to) / to;
const thousands = (n) => (n >= 1e6 ? `${round(n / 1e6, 100)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : String(n));
const clock = (ms) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** Whether the plate is to show when the page opens: `?meter=` in the address wins, then what was chosen before. */
export function meterWanted() {
  const asked = new URLSearchParams(location.search).get("meter");
  if (asked !== null) return asked !== "0";
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export class Meter {
  #box;
  #about;
  #memory;
  #rows = {};
  #graph = null;
  #ink = null; // the picture's colours, read from the page when the plate is shown
  // the last KEPT frames, each a row across these: when it was drawn, how long it was waited for, when it was due, how
  // many refreshes went by without it (0: it came in time), how long the page worked on it and at other things before it
  #at = new Float64Array(KEPT);
  #wait = new Float32Array(KEPT);
  #due = new Float32Array(KEPT);
  #missed = new Uint16Array(KEPT);
  #work = new Float32Array(KEPT);
  #aside = new Float32Array(KEPT);
  #next = 0; // the row the next frame is written into
  #held = 0; // how many rows hold a frame
  #now = -1; // the row of the frame being drawn, or -1
  #last = { ts: 0, mode: "", scale: 1, pulse: 1000 / 60, due: 1000 / 30 };
  #drawn = { draws: 0, triangles: 0, shadowDraws: 0, shadowTriangles: 0 };
  #since = { at: 0, frames: 0, late: 0, missed: 0, longest: 0, unasked: 0 };
  #lates = [];
  #wrote = -Infinity;

  /**
   * @param box     the element the plate is made in
   * @param about   () => facts about the scene (the place, the style, the canvas' size, …), as art/frames.js is given
   * @param memory  () => what the graphics card holds: three.js's `renderer.info`
   */
  constructor({ box, about, memory }) {
    this.#box = box;
    this.#about = about;
    this.#memory = memory;
    box.addEventListener("click", () => this.reset());
  }

  /** Whether the plate shows. */
  get on() {
    return !this.#box.hidden;
  }

  /** Shows the plate or takes it away (`on`, or the other way round), and remembers which. @returns whether it shows */
  toggle(on = !this.on) {
    if (on && !this.#graph) this.#make();
    this.#box.hidden = !on;
    try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* private window */ }
    if (on) {
      const style = getComputedStyle(this.#box);
      this.#ink = { fine: style.getPropertyValue("--meter-fine").trim() || "#9aa3ad", late: style.getPropertyValue("--meter-late").trim() || "#ef4444", line: style.getPropertyValue("--meter-line").trim() || "#ffffff40" };
      this.reset();
      this.#write(performance.now());
    }
    return on;
  }

  /** What has come late is counted from now. */
  reset() {
    this.#since = { at: performance.now(), frames: 0, late: 0, missed: 0, longest: 0, unasked: 0 };
    this.#lates = [];
    this.#wrote = -Infinity;
  }

  /**
   * A frame is about to be drawn: the first six as `Frames.frame` is told them (art/frames.js).
   * @param aside  ms the page worked at what is no frame's since the frame before
   * @param after  what a late frame would be put down to, as the log says it, or null
   */
  frame(ts, wait, due, pulse, mode, scale, aside = 0, after = null) {
    const last = this.#last;
    last.ts = ts; last.mode = mode; last.scale = scale; last.pulse = pulse; last.due = due;
    if (!(wait < AWAY) || !(wait > 0)) { this.#now = -1; return; }
    const i = this.#now = this.#next, over = wait - due, missed = over > pulse / 2 ? Math.max(1, Math.round(over / pulse)) : 0;
    this.#next = (i + 1) % KEPT;
    if (this.#held < KEPT) this.#held++;
    this.#at[i] = ts; this.#wait[i] = wait; this.#due[i] = due; this.#missed[i] = missed; this.#work[i] = 0; this.#aside[i] = aside;
    const since = this.#since;
    since.frames++;
    if (wait > since.longest) since.longest = wait;
    if (missed) {
      since.late++;
      since.missed += missed;
      this.#lates.unshift({ at: ts, ms: Math.round(wait), due: round(due), mode, after });
      if (this.#lates.length > LATES) this.#lates.length = LATES;
    }
  }

  /** The frame told of last is one the browser did not ask for in time, and the page drew by itself. */
  unasked() {
    this.#since.unasked++;
  }

  /**
   * The frame is drawn, as far as the page is concerned.
   * @param ms     how long the page worked on it
   * @param drawn  what it had the graphics card draw: `{ draws, triangles }` of the scene and `{ shadowDraws, shadowTriangles }` of
   *               the shadows of whoever moves, where those were drawn anew; nothing where the frame was no picture of the office
   */
  done(ms, drawn = null) {
    if (this.#now >= 0) this.#work[this.#now] = ms;
    if (drawn) Object.assign(this.#drawn, drawn);
    if (this.on && this.#last.ts - this.#wrote >= EVERY) this.#write(this.#last.ts);
  }

  /**
   * How the frames are coming, in numbers: of the last second's frames unless it says otherwise.
   *
   *   fps, of        frames drawn, and how many were due (thirty while nothing moves; between the two where the second had both)
   *   wait, longest  ms from one frame to the next: the usual, and the longest
   *   late, missed   frames that came more than half a refresh after they were due, and the refreshes that went without a picture
   *   work, hardest  ms the page itself worked on a frame; `besides`: ms a frame it worked at what is no frame's
   *   mode, scale    what the view is doing, and the share of the canvas each way that the scene is drawn at
   *   draws, triangles, shadowDraws   of the frame last drawn
   *   programs, geometries, textures  what the graphics card holds
   *   since          what came late since the plate was shown or clicked: `{ secs, frames, late, missed, longest, unasked }`,
   *                  `unasked` the frames the browser did not ask for in time and the page drew by itself
   *   lates          the last few late frames, newest first: `{ ago, ms, due, mode, after }`
   *
   * and whatever `about()` says of the scene.
   */
  read() {
    const ts = this.#last.ts, from = ts - SPAN;
    let frames = 0, due = 0, wait = 0, longest = 0, late = 0, missed = 0, work = 0, hardest = 0, aside = 0;
    for (let k = 1; k <= this.#held; k++) {
      const i = (this.#next - k + KEPT) % KEPT;
      if (this.#at[i] <= from) break;
      frames++;
      due += this.#due[i];
      wait += this.#wait[i];
      if (this.#wait[i] > longest) longest = this.#wait[i];
      if (this.#missed[i]) { late++; missed += this.#missed[i]; }
      work += this.#work[i];
      if (this.#work[i] > hardest) hardest = this.#work[i];
      aside += this.#aside[i];
    }
    const n = Math.max(1, frames), since = this.#since, info = this.#memory?.(), last = this.#last;
    return {
      on: this.on,
      fps: frames, of: Math.round(1000 / (frames ? due / frames : last.due)),
      wait: round(wait / n), longest: Math.round(longest), late, missed,
      work: round(work / n), hardest: round(hardest), besides: round(aside / n),
      mode: last.mode, scale: last.scale,
      ...this.#drawn,
      programs: info?.programs?.length ?? 0, geometries: info?.memory.geometries ?? 0, textures: info?.memory.textures ?? 0,
      since: { secs: Math.round((ts - since.at) / 1000), frames: since.frames, late: since.late, missed: since.missed, longest: Math.round(since.longest), unasked: since.unasked },
      lates: this.#lates.map((l) => ({ ago: round((ts - l.at) / 1000), ms: l.ms, due: l.due, mode: l.mode, after: l.after })),
      ...this.#about(),
    };
  }

  #make() {
    const box = this.#box, row = (name) => {
      const p = document.createElement("p");
      p.className = name;
      box.append(p);
      return p;
    };
    for (const name of ["fps", "wait", "late", "work", "drawn", "size", "held"]) this.#rows[name] = row(name);
    const graph = this.#graph = document.createElement("canvas");
    graph.width = KEPT * 2; // two pixels to the frame, drawn at one point each
    graph.height = 80;
    box.append(graph);
    for (const name of ["since", "lates"]) this.#rows[name] = row(name);
    box.title = "How the frames are coming (⇧F takes this away). Click to count what comes late from now.";
  }

  #write(ts) {
    this.#wrote = ts;
    const r = this.read(), rows = this.#rows;
    const [w, h] = String(r.px ?? "").split("x").map(Number);
    rows.fps.textContent = `${String(r.fps).padStart(3)} fps of ${r.of}  ·  ${r.mode || "…"}`;
    rows.fps.classList.toggle("late", r.late > 0);
    rows.wait.textContent = `wait ${r.wait.toFixed(1)} ms, longest ${r.longest}`;
    rows.late.textContent = `late ${r.late}, missed ${r.missed}`;
    rows.work.textContent = `page ${r.work.toFixed(1)} ms, hardest ${r.hardest.toFixed(1)}, besides ${r.besides.toFixed(1)}`;
    rows.drawn.textContent = `${r.draws} draws, ${thousands(r.triangles)} triangles${r.shadowDraws ? `, shadows ${r.shadowDraws}` : ""}`;
    rows.size.textContent = `${[r.art, r.dark ? "dark" : "day"].filter(Boolean).join(", ")}, ${w && h ? `${Math.round(w * r.scale)}×${Math.round(h * r.scale)}${r.scale < 1 ? ` of ${w}×${h}` : ""}` : ""}`;
    rows.held.textContent = `${r.programs} programs, ${r.geometries} geometries, ${r.textures} textures`;
    const s = r.since;
    rows.since.textContent = `in ${clock(s.secs * 1000)}: ${s.late} late of ${s.frames.toLocaleString("en")}${s.frames ? ` (${round((100 * s.late) / s.frames)}%)` : ""}` + (s.unasked ? `, ${s.unasked} unasked` : "");
    rows.lates.textContent = r.lates.map((l) => `${String(l.ms).padStart(4)} ms  ${l.ago < 60 ? `${Math.round(l.ago)} s` : clock(l.ago * 1000)} ago  ${l.mode}${l.after ? `, after ${l.after}` : ""}`).join("\n");
    this.#draw();
  }

  /** The picture: every frame kept as a line as tall as its wait was long, the newest on the right, with a mark across at a sixtieth and at a thirtieth of a second. */
  #draw() {
    const graph = this.#graph, g = graph.getContext("2d"), ink = this.#ink, high = graph.height, y = (ms) => high - Math.min(1, ms / TALL) * high;
    g.clearRect(0, 0, graph.width, high);
    g.fillStyle = ink.line;
    for (const ms of [1000 / 60, 1000 / 30]) g.fillRect(0, Math.round(y(ms)), graph.width, 1);
    for (const late of [false, true]) { // those in time first, in one colour, then the late ones over them
      g.fillStyle = late ? ink.late : ink.fine;
      for (let k = 1; k <= this.#held; k++) {
        const i = (this.#next - k + KEPT) % KEPT;
        if (Boolean(this.#missed[i]) !== late) continue;
        const top = Math.floor(y(this.#wait[i]));
        g.fillRect((KEPT - k) * 2, top, 2, high - top);
      }
    }
  }
}
