// What the page shows of a journey besides the flight itself. The flight (web/journey/flight.js)
// is a picture drawn in the place of the office, and the one dissolves into the other
// (`keep` and `fade`: a cut is too abrupt). Here is that, the cover the
// office opens under (main.js lays it, `reveal` takes it off), and a small plate with the
// route and the way to cut the flight short. Name tags and bubbles
// are out of the way meanwhile (style.css, "body.flying"); the top bar, the roster and an open
// card stay as they are.
import { $, setText } from "./dom.js";

const later = (ms) => new Promise((done) => setTimeout(done, ms));
// The picture comes slowly nearer from the word to go until it has faded off the flight: how far, and over how long.
const PUSH = [[{ transform: "scale(1)" }, { transform: "scale(1.08)" }], { duration: 1400, easing: "cubic-bezier(0.25, 0.25, 0.6, 1)", fill: "forwards" }];

export class Journey {
  /** @param on { skip() }: cut the flight short */
  constructor(on) {
    this.on = on;
    this.shifted = null;
    $("journey-skip").onclick = () => on.skip();
  }

  /**
   * The word to go has been given: the picture begins to come nearer, at once. The new place
   * is 0.3 to 0.75 s in the making before the flight can be seen, and that was a wait in
   * which nothing answered: the work was made smaller first, and what is left of the wait is
   * made to look meant. The
   * browser moves the picture by itself, so the making, which holds the page up for 30 to
   * 130 ms at a time, is not seen in it. `keep` has the kept picture go on from where the
   * canvas is; `settle` puts the canvas back, under it.
   */
  depart() {
    this.settle();
    this.push = $("scene").animate?.(...PUSH) ?? null;
  }
  /** The canvas is as it always is again: for the flight, drawn under the kept picture, or because there is no journey after all. */
  settle() {
    this.push?.cancel();
    this.push = null;
  }

  /**
   * Keeps the `picture` (the office's canvas) as it is at this moment and lays it over
   * whatever is drawn from now on, until `fade`. To be called in the frame that drew it,
   * before the browser has taken the picture away: a canvas of WebGL is empty after that.
   * Kept at `share` of its pixels each way: the scene is drawn no finer than that.
   * Whatever is long at work is at work under it, where a picture that stands is not seen to
   * stand: the first frames of what comes, and a new office taking the old one's place.
   */
  keep(picture, share = 0.75) {
    const over = $("dissolve"), w = Math.ceil(picture.width * share), h = Math.ceil(picture.height * share);
    if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
    over.getContext("2d").drawImage(picture, 0, 0, w, h);
    clearTimeout(this.fading);
    over.style.transitionDuration = "0ms";
    over.classList.remove("off");
    over.hidden = false;
    this.pushed?.cancel();
    this.pushed = this.push ? over.animate(...PUSH) : null; // it comes nearer as the canvas does, from where that has got to
    if (this.pushed) this.pushed.currentTime = this.push.currentTime;
  }

  /** The kept picture fades off what is drawn under it, over `ms`. The browser does that by itself: no frame of the page's is needed for it. */
  fade(ms = 500) {
    const over = $("dissolve");
    if (over.hidden) return;
    over.getBoundingClientRect(); // so that it fades from the whole picture
    over.style.transitionDuration = `${ms}ms`;
    over.classList.add("off");
    clearTimeout(this.fading);
    this.fading = setTimeout(() => {
      over.hidden = true;
      this.pushed?.cancel();
      this.pushed = null;
    }, ms + 60);
  }

  /**
   * Puts the `picture` by, as it is at this moment (see `keep`), without showing it: the
   * office a journey goes to, drawn once before the flight. `rise` fades it in over whatever
   * is drawn then, which goes on moving under it (the aircraft must not stand still in the
   * air before the new place fades in); `clear` takes it away once the office
   * itself is what is drawn under it.
   */
  store(picture, share = 0.75) {
    const over = $("arrival"), w = Math.ceil(picture.width * share), h = Math.ceil(picture.height * share);
    if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
    over.getContext("2d").drawImage(picture, 0, 0, w, h);
    over.style.transitionDuration = "0ms";
    over.classList.remove("on");
    over.hidden = true;
  }
  rise(ms = 500) {
    const over = $("arrival");
    over.hidden = false;
    over.getBoundingClientRect(); // so that it fades in from nothing
    over.style.transitionDuration = `${ms}ms`;
    over.classList.add("on");
  }
  clear() {
    const over = $("arrival");
    over.style.transitionDuration = "0ms";
    over.classList.remove("on");
    over.hidden = true;
  }

  /** Name tags and bubbles come back, and the cover, where there is one (the opening's), fades off over `ms`. */
  async reveal(ms = 350) {
    document.body.classList.remove("flying");
    const cloud = $("cloud");
    cloud.style.transitionDuration = `${ms}ms`;
    cloud.classList.remove("on");
    if (ms > 0) await later(ms + 30);
    if (!cloud.classList.contains("on")) cloud.hidden = true;
  }

  /** The journey is on screen from here on: tags out of the way; with a `caption` (`{ title, detail }`) the plate says the route. */
  board(caption = null) {
    document.body.classList.add("flying");
    $("journey").hidden = !caption;
    if (!caption) return;
    setText($("journey-route"), caption.title ?? "");
    setText($("journey-detail"), caption.detail ?? "");
  }

  /** The flight is over: the plate goes. The tags come back with the office (`reveal`). */
  land() {
    $("journey").hidden = true;
  }

  /** The picture is moved `px` to the left because a card covers the right of the window: the plate stays in the middle of what is left. */
  shift(px) {
    const by = Math.round(px);
    if (by === this.shifted) return;
    this.shifted = by;
    $("journey").style.left = `calc(50% - ${by}px)`;
  }
}
