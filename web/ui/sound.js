// Two quiet sounds, made here rather than loaded from files: someone needs you, and someone
// has finished.
//
// A browser lets a page make sound only once it has been clicked or typed in. So the audio is
// set up on the first click or key, and whatever happens before that stays silent; the button
// in the top bar says so while it waits.
import { recall, remember } from "./dom.js";

const KEY = "hotdesk.sound";
const LEVEL = 0.16; // of full scale, for the loudest note: meant to be noticed, not to startle

// Each note: [frequency in Hz, start in s, how long it rings in s, level 0..1, overtone level].
const TUNES = {
  // Someone asks: two soft wooden notes going up, the way a question does (D5, then G5).
  blocked: [[587.33, 0, 0.34, 1, 0.3], [783.99, 0.15, 0.5, 0.9, 0.3]],
  // Someone has finished: one desk bell that rings out (C6 with its fifth and octave on top).
  done: [[1046.5, 0, 1.3, 0.7, 0], [1567.98, 0, 0.9, 0.22, 0], [2093, 0, 0.5, 0.12, 0]],
};

/** Plays one of the tunes on `ctx` into `out`, starting at `at` (in the context's seconds). */
export function chime(ctx, out, kind, at) {
  for (const [freq, start, ring, level, overtone] of TUNES[kind] ?? []) {
    const t = at + start;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level * LEVEL, t + 0.012); // a soft attack: no click
    gain.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    gain.connect(out);
    const tone = ctx.createOscillator();
    tone.frequency.value = freq;
    tone.connect(gain);
    tone.start(t);
    tone.stop(t + ring + 0.05);
    if (overtone) { // what makes it wood rather than a beep: a fourth harmonic that dies at once
      const knock = ctx.createGain();
      knock.gain.setValueAtTime(overtone, t);
      knock.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      knock.connect(gain);
      const high = ctx.createOscillator();
      high.frequency.value = freq * 4;
      high.connect(knock);
      high.start(t);
      high.stop(t + 0.1);
    }
  }
}

export class Sound {
  /** @param button the toggle in the top bar */
  constructor(button) {
    this.button = button;
    this.on = recall(KEY) !== "off";
    this.ctx = null;
    this.played = []; // the last few, for checking from the console
    button.onclick = () => this.set(!this.on);
    // The events a browser counts as the person having touched the page. Capturing, so that
    // this comes before whatever the click or key is for.
    for (const type of ["pointerdown", "pointerup", "mousedown", "keydown", "touchend"]) {
      addEventListener(type, () => this.#wake(), { capture: true, passive: true });
    }
    this.#show();
  }

  get awake() {
    return this.ctx?.state === "running";
  }

  set(on) {
    this.on = on;
    remember(KEY, on ? "on" : "off");
    this.#show();
    if (on) this.play("done"); // switching it on is a click, so this one can always be heard
  }

  toggle() {
    this.set(!this.on);
    return this.on;
  }

  /** @returns whether it will be heard: not when switched off, nor while the browser still wants a click first */
  play(kind, delay = 0) {
    if (!this.on || !TUNES[kind]) return false;
    this.#wake();
    const ctx = this.ctx;
    if (!ctx) return false;
    const go = () => {
      chime(ctx, ctx.destination, kind, ctx.currentTime + 0.02 + delay);
      this.played.push({ kind, at: Date.now() });
      if (this.played.length > 20) this.played.shift();
    };
    if (ctx.state === "running") { go(); return true; }
    // Just woken: it starts a moment later. If it takes longer than that (the browser is holding
    // out for another click), the sound is dropped rather than played late and all at once.
    const due = performance.now();
    ctx.resume().then(() => { if (performance.now() - due < 400) go(); }, () => {});
    return true;
  }

  // Called from every click and key, and before playing. A context made before the page has
  // been touched starts out suspended and the browser warns about it, so none is made then.
  #wake() {
    if (!this.on || this.awake) return;
    const touched = navigator.userActivation;
    if (touched && !touched.hasBeenActive) return;
    try {
      this.ctx ??= new (window.AudioContext ?? window.webkitAudioContext)();
      this.ctx.onstatechange = () => this.#show();
      // Safari suspends it again when the window has been in the background for a while.
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    } catch { /* no audio in this browser: the office stays silent */ }
    this.#show();
  }

  #show() {
    const waiting = this.on && !this.awake;
    this.button.classList.toggle("off", !this.on);
    this.button.classList.toggle("waiting", waiting);
    this.button.setAttribute("aria-pressed", String(this.on));
    this.button.title = !this.on ? "Sound is off: switch it on (M)"
      : waiting ? "Sound is on. The browser lets it play after your first click or key in this window. (M switches it off)"
      : "Sound when someone needs you or has finished: switch it off (M)";
  }
}

/**
 * What is announced when the feed changes: a sound when someone becomes blocked and when
 * someone finishes, and `news(list)` with who it was (`[{ id, what: "waiting" | "finished" }]`).
 * Whoever was already in that state when the page opened is not announced, and a list that
 * blinks (the core restarting) does not announce everyone again: the last state of each
 * terminal is kept.
 * @returns (agents) => void, to be called with every word from the feed
 */
export function announcer(sound, news) {
  const lastState = new Map();
  let heardFirst = false;
  return (agents) => {
    let blocked = false, done = false;
    const list = []; // who it is: the page says it too when nobody is looking at the office (hud.js, news)
    for (const a of agents) {
      const before = lastState.get(a.id);
      lastState.set(a.id, a.state);
      if (!heardFirst || before === a.state) continue;
      if (a.state === "blocked" || a.state === "error") {
        if (before === "blocked" || before === "error") continue;
        blocked = true;
        list.push({ id: a.id, what: "waiting" });
      } else if (a.state === "done") {
        done = true;
        list.push({ id: a.id, what: "finished" });
      }
    }
    heardFirst = true;
    if (blocked) sound.play("blocked");
    if (done) sound.play("done", blocked ? 0.7 : 0); // both at once: one after the other
    if (list.length) news(list);
  };
}
