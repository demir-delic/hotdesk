// Where the office is, and the way to take it somewhere else. The name of the place in the top
// bar is a button; under it hangs the list of places (web/places/index.js), the one the office
// is in marked, each with the time of day there. Choosing another one is a journey: main.js
// makes it, and says so in a toast when the place cannot be opened.
//
// The list is a menu: the arrows move through it, Enter chooses, Esc and a click anywhere else
// close it. Keys pressed in it are its own (main.js leaves them alone, see OWN_KEYS there). It
// opens on a click, on P while Hotdesk has the keyboard, and never by itself: a terminal that
// is being typed into keeps the keyboard unless the button is clicked, and gets it back when
// the list closes.
import { $, el, floatAt, icon, setText } from "./dom.js";

export const PLANE = "M21.5 3 2.5 10.5l7 2.5 2.5 7z M9.5 13 21.5 3"; // a paper plane
const CHECK = "M5 12.5l4.5 4.5L19 7.5";

const clocks = new Map(); // time zone -> a clock that tells the time there; null for a zone the browser does not know
/** The day and the time of day at `date` in a time zone (the computer's own when none is given), or null. */
function tell(date, zone) {
  const key = zone ?? "";
  let clock = clocks.get(key);
  if (clock === undefined) {
    try {
      clock = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch {
      clock = null;
    }
    clocks.set(key, clock);
  }
  if (!clock) return null;
  const p = Object.fromEntries(clock.formatToParts(date).map((part) => [part.type, part.value]));
  return { time: `${p.hour}:${p.minute}`, weekday: p.weekday, day: `${p.year}-${p.month}-${p.day}` };
}

/**
 * What time it is in a time zone at `now` (ms): `{ text, same }`. `text` is "03:10", with the
 * weekday in front when it is another day there than on this computer ("Fri 18:10"); `same`
 * says that the clocks there and here show the same. Null for a zone the browser does not know.
 */
export function timeThere(now, zone) {
  const date = new Date(now), here = tell(date), there = zone ? tell(date, zone) : null;
  if (!here || !there) return null;
  return { text: there.day === here.day ? there.time : `${there.weekday} ${there.time}`, same: there.day === here.day && there.time === here.time };
}

export class PlaceSwitch {
  /**
   * @param on {
   *   places() -> [{ id, title, where, zone }]   every place there is, as web/places/index.js lists them
   *   travel(id)                                  take the office there
   *   now() -> ms                                 the office's clock
   *   typing() -> bool                            whether a terminal has the keyboard right now
   *   back()                                      give the keyboard to the terminal in the card
   * }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.place = null; // where the office is
    this.bound = null; // where it is going while a journey is under way
    this.fromTerminal = false;
    this.shutAt = -Infinity; // when a press of the pointer last closed the list (see `shutByThisClick`)
    this.pressedWhileTyping = false;
    const button = $("place-open"), menu = $("places");
    // By the time the click arrives the press has taken the keyboard out of the terminal: whether it was there is noted on the press.
    button.addEventListener("pointerdown", () => { this.pressedWhileTyping = this.on.typing(); });
    button.onclick = () => this.toggle();
    menu.onkeydown = (ev) => this.#key(ev);
    // A press anywhere else closes it, like any menu.
    addEventListener("pointerdown", (ev) => {
      if (!this.open || ev.target.closest?.("#places, #place-open")) return;
      this.shutAt = ev.timeStamp;
      this.hide();
    }, true);
  }

  get open() {
    return !$("places").hidden;
  }

  /**
   * True once, for the click whose press has just closed the list: that click has done its
   * work, and must not go on to close the card as a click on the floor otherwise does.
   */
  shutByThisClick(now = performance.now()) {
    const just = now - this.shutAt < 1000;
    this.shutAt = -Infinity;
    return just;
  }

  /** The office is in this place now. */
  set(place) {
    this.place = place;
    this.#name();
    if (this.open) this.#fill();
  }

  /** A journey is under way to the place with these facts; null once it has arrived, or has not been made after all. */
  journey(to) {
    this.bound = to ?? null;
    if (this.bound) this.hide();
    this.#name();
  }

  /** What the button says: where the office is, or where it is flying to. */
  #name() {
    const button = $("place-open"), flying = Boolean(this.bound);
    setText($("place-title"), flying ? `Flying to ${this.bound.title}…` : this.place?.title ?? "Office");
    setText($("place-where"), flying ? "" : this.place?.where ?? "");
    button.disabled = flying;
    button.setAttribute("aria-busy", String(flying));
    button.title = flying ? `On the way to ${this.bound.title}` : "Where the office is. Click to take it somewhere else (P)";
  }

  show() {
    if (this.open || this.bound) return;
    this.fromTerminal = this.on.typing() || this.pressedWhileTyping;
    this.pressedWhileTyping = false;
    const menu = $("places"), button = $("place-open");
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    this.#fill();
    floatAt(menu, button.getBoundingClientRect(), this.size(), "below");
    (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector("button"))?.focus();
  }

  hide() {
    if (!this.open) return;
    const menu = $("places"), held = menu.contains(document.activeElement) || document.activeElement === $("place-open");
    menu.hidden = true;
    menu.replaceChildren();
    $("place-open").setAttribute("aria-expanded", "false");
    // The keyboard goes back to where it was taken from: the terminal, or Hotdesk.
    if (this.fromTerminal && !this.on.typing()) this.on.back();
    else if (held) document.activeElement.blur();
    this.fromTerminal = false;
  }

  toggle() {
    if (this.open) this.hide();
    else this.show();
  }

  /** Keeps the times in an open list true. Called every second. */
  refresh() {
    if (!this.open) return;
    const now = this.on.now();
    for (const row of $("places").querySelectorAll("button")) setText(row.querySelector(".time"), timeThere(now, row.dataset.zone)?.text ?? "");
  }

  #fill() {
    const now = this.on.now(), here = this.place?.id;
    const had = document.activeElement?.closest?.("#places button")?.dataset.id ?? null;
    const rows = this.on.places().map((p) => {
      const row = el("button"), current = p.id === here;
      row.type = "button";
      row.setAttribute("role", "menuitemradio");
      row.setAttribute("aria-checked", String(current));
      row.dataset.id = p.id;
      row.dataset.zone = p.zone ?? "";
      row.title = current ? `The office is in ${p.title}` : `Fly to ${p.title}: everybody comes along`;
      const mark = el("i", "mark"), go = el("i", "go");
      if (current) mark.append(icon(CHECK, 14));
      else go.append(icon(PLANE, 14));
      row.append(mark, el("b", "", p.title), el("span", "where", p.where ?? ""), el("span", "time", timeThere(now, p.zone)?.text ?? ""), go);
      row.onclick = () => this.#choose(p.id);
      return row;
    });
    const hint = el("p", "keys");
    hint.append(el("kbd", "", "↑"), " ", el("kbd", "", "↓"), " choose · ", el("kbd", "", "↵"), " fly there · ", el("kbd", "", "Esc"), " close");
    $("places").replaceChildren(...rows, hint);
    if (had) rows.find((row) => row.dataset.id === had)?.focus();
  }

  #choose(id) {
    const elsewhere = id !== this.place?.id;
    this.hide();
    if (elsewhere) this.on.travel(id);
  }

  #key(ev) {
    const rows = [...$("places").querySelectorAll("button")], at = rows.indexOf(document.activeElement);
    const to = (i) => rows[(i + rows.length) % rows.length]?.focus();
    if (ev.key === "Escape") this.hide();
    else if (ev.key === "ArrowDown" || (ev.key === "Tab" && !ev.shiftKey)) to(at + 1);
    else if (ev.key === "ArrowUp" || (ev.key === "Tab" && ev.shiftKey)) to(at < 0 ? -1 : at - 1);
    else if (ev.key === "Home") to(0);
    else if (ev.key === "End") to(-1);
    else return; // Enter and Space press the row that has the keyboard, as they press any button
    ev.preventDefault();
    ev.stopPropagation();
  }
}
