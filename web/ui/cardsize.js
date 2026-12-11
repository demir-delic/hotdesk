// The card can be made wider and narrower: its left edge is dragged, and a double click on the
// edge gives the usual width back. The browser remembers the width. How wide it may be is the
// stylesheet's ("#card.sized"): the terminal stays usable and some office stays in sight,
// whatever the window; in a window as narrow as a phone there is no edge to drag.
//
// The terminal follows its box by itself (web/term/view.js watches it), and every change of its
// size in cells makes the program in it lay its screen out again. So while the edge is dragged
// the card follows the pointer and the terminal's box keeps the width it had: the terminal is
// given its new size when the pointer rests for a moment, and when the drag ends. Nothing here
// runs unless the edge is being dragged.
import { recall, remember } from "./dom.js";

const KEY = "hotdesk.card.width";
const REST = 140; // ms the pointer has to rest before the terminal is given the size
const STEP = 48; // px, for "wider" and "narrower" by name
const NARROW = 760; // px: up to this width the card fills the window (style.css, the last section)

export class CardEdge {
  /**
   * @param card the card
   * @param edge the strip along its left edge
   * @param term the box the terminal is in: it fills the card's body, and the terminal's view watches its size
   */
  constructor(card, edge, term) {
    this.card = card;
    this.term = term;
    this.drag = null; // { id, grab }: the pointer that has the edge, and where on the edge it took hold
    this.held = false; // the terminal's box is kept at the width it had
    this.rest = null;
    const kept = Number(recall(KEY));
    if (Number.isFinite(kept) && kept > 0) this.#set(kept);
    edge.onmousedown = (ev) => ev.preventDefault(); // the keyboard stays where it is, in the terminal
    edge.onpointerdown = (ev) => {
      if (ev.button !== 0) return;
      edge.setPointerCapture(ev.pointerId);
      this.drag = { id: ev.pointerId, grab: ev.clientX - card.getBoundingClientRect().left };
      document.body.classList.add("sizing");
    };
    edge.onpointermove = (ev) => {
      if (ev.pointerId !== this.drag?.id) return;
      this.#hold();
      this.#set(card.getBoundingClientRect().right - (ev.clientX - this.drag.grab));
      clearTimeout(this.rest);
      this.rest = setTimeout(() => this.#release(), REST);
    };
    const end = (ev) => {
      if (ev.pointerId !== this.drag?.id) return;
      this.drag = null;
      document.body.classList.remove("sizing");
      this.#release();
      if (card.classList.contains("sized")) this.#keep();
    };
    edge.onpointerup = end;
    edge.onpointercancel = end;
    edge.ondblclick = () => this.reset();
  }

  /** The card is given a width of its own; the stylesheet keeps it within what the window allows. */
  #set(px) {
    this.card.style.setProperty("--card-width", `${Math.round(px)}px`);
    this.card.classList.add("sized");
  }

  /** Remembers the width the card has come out at, which is what was asked for only within the limits. */
  #keep() {
    const width = this.card.offsetWidth;
    if (width) {
      this.#set(width);
      remember(KEY, String(width));
    }
  }

  /** The terminal's box keeps the width it has, at the card's left edge, while the card changes round it. */
  #hold() {
    if (this.held) return;
    this.held = true;
    this.term.style.width = `${this.term.clientWidth}px`;
    this.term.style.right = "auto";
  }

  /** The terminal's box fills the card again: its view sees the new size and tells the program, once. */
  #release() {
    clearTimeout(this.rest);
    this.rest = null;
    if (!this.held) return;
    this.held = false;
    this.term.style.width = "";
    this.term.style.right = "";
  }

  /** The usual width again, and nothing remembered. */
  reset() {
    this.#release();
    this.card.classList.remove("sized");
    this.card.style.removeProperty("--card-width");
    remember(KEY, "");
  }

  /** Wider (1) or narrower (-1) by a step, for the palette. @returns false where the card has no width of its own (no card, or a narrow window) */
  step(by) {
    if (this.card.hidden || innerWidth <= NARROW) return false;
    this.#set(this.card.offsetWidth + by * STEP);
    this.#keep();
    return true;
  }
}
