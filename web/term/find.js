// The find bar of a terminal. Cmd+F with the keyboard in the terminal opens it over the
// terminal's top right corner; it lies on the terminal and takes no room from it, so the
// terminal keeps its size. It searches what the engine holds: the screen, and for a shell the
// scrollback kept in the page. A full-screen program (Claude Code) keeps its history to itself,
// so there only the screen can be searched, and the bar says so.
//
// Enter goes to the match before (older, upwards, as in Herdr), Shift+Enter to the one after;
// Cmd+G and Shift+Cmd+G do the same, also from the terminal while the bar is open. Esc closes
// the bar and hands the keyboard back to the terminal. The matches are drawn by the renderer.
//
// The bar stays with its terminal, as Herdr's stays with its pane. The page shows one terminal
// at a time and makes its view anew whenever it is opened, so what the bar was like when the
// view went away is kept here under the terminal's name: open or closed, what was looked for,
// the match it stood on, whether that match or the newest rows were in view, and whether the
// field or the program had the keyboard. The next view of that terminal gets it back. It is
// kept for as long as the page lives.

export const FIND_STYLE = `
.term-find {
  position: absolute; top: 6px; right: 12px; z-index: 2; box-sizing: border-box; max-width: calc(100% - 24px);
  padding: 3px 3px 3px 8px; border-radius: 7px; cursor: default;
  background: var(--term-bg); color: var(--term-fg); font: 12px/1.3 system-ui, -apple-system, sans-serif;
  border: 1px solid color-mix(in srgb, var(--term-fg) 26%, transparent);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
}
.term-find[hidden] { display: none; }
.term-find:focus-within { border-color: color-mix(in srgb, var(--term-fg) 55%, transparent); }
.term-find-row { display: flex; align-items: center; gap: 3px; }
.term-find input {
  flex: 1 1 150px; width: 150px; min-width: 50px; padding: 3px 2px; border: 0; outline: none; border-radius: 0;
  background: transparent; color: inherit; font: inherit;
}
.term-find input::placeholder { color: color-mix(in srgb, var(--term-fg) 50%, transparent); }
.term-find-count { flex: none; min-width: 5em; padding: 0 3px; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; opacity: 0.62; }
.term-find button {
  flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 4px;
  background: transparent; color: inherit; font: inherit; line-height: 1; cursor: pointer;
}
.term-find button:hover:not(:disabled) { background: color-mix(in srgb, var(--term-fg) 13%, transparent); }
.term-find button:disabled { opacity: 0.35; cursor: default; }
.term-find-hint { margin: 1px 4px 3px 2px; font-size: 11px; opacity: 0.62; }
.term-find-hint[hidden] { display: none; }
`;

const SCREEN_ONLY = "Only what is on screen: this program keeps its own history.";

const LEFT = new Map(); // a terminal's name -> { open, keys, query, selected, total, live }
const MOST = 200; // terminals remembered; the one left longest ago goes first
// A bar that comes back goes to its match once the screen is there again: when the terminal
// has been quiet for a moment after its first bytes, or after a second of them at most.
const QUIET = 120, AT_MOST = 1000; // ms
const FAR = 200; // matches: one that is further than this from the newest and from the oldest is not gone back to

/** Whether a terminal shows its newest rows, and not something scrolled back to. */
export function atFoot(engine) {
  const { total, offset, len } = engine.scrollbar;
  return offset + len >= total;
}

function make(tag, className, text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export class FindBar {
  /** Whether a bar is remembered under this name. */
  static left(name) {
    return name != null && LEFT.has(name);
  }

  /**
   * @param view the TerminalView: { container, engine, input, redraw(), focus(), keyboard(has) }
   * @param name what the bar is remembered under when its view goes away (the terminal's id); without one it is not
   */
  constructor(view, name = null) {
    this.view = view;
    this.name = name;
    this.shown = false;
    this.keys = false; // whether the field had the keyboard last, and not the program: where it goes when the terminal is given it again
    this.back = null; // the match to go back to, { selected, total, live }, while the screen is not there yet
    this.counts = { total: 0, selected: -1 };
    this.stood = null; // the last match the bar was seen standing on, { selected, total }: the engine forgets it when the terminal is resized

    const bar = (this.bar = make("div", "term-find"));
    bar.hidden = true;
    bar.setAttribute("role", "search");
    const input = (this.input = make("input"));
    for (const [name, value] of Object.entries({ type: "text", placeholder: "Find", "aria-label": "Find in this terminal", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false" })) {
      input.setAttribute(name, value);
    }
    this.count = make("span", "term-find-count");
    this.count.setAttribute("aria-live", "polite");
    this.older = make("button", "term-find-older", "↑");
    this.older.title = "The match before (Enter)";
    this.newer = make("button", "term-find-newer", "↓");
    this.newer.title = "The match after (Shift+Enter)";
    const close = make("button", "term-find-close", "×");
    close.title = "Close (Esc)";
    for (const button of [this.older, this.newer, close]) button.type = "button";
    this.hint = make("div", "term-find-hint", SCREEN_ONLY);
    this.hint.hidden = true;
    const row = make("div", "term-find-row");
    row.append(input, this.count, this.older, this.newer, close);
    bar.append(row, this.hint);
    view.container.append(bar);

    input.addEventListener("input", () => this.#search());
    input.addEventListener("keydown", (ev) => this.#keydown(ev));
    // The keyboard in the field is the keyboard in the terminal, as in Herdr: its program is not told that it lost it.
    input.addEventListener("focus", () => { this.keys = true; view.keyboard(true); });
    input.addEventListener("blur", (ev) => view.keyboard(Boolean(ev.relatedTarget) && ev.relatedTarget === view.input?.area));
    // What happens in the bar stays in it: the terminal under it neither gets the click nor selects.
    for (const name of ["pointerdown", "pointerup", "click", "dblclick", "wheel", "contextmenu"]) {
      bar.addEventListener(name, (ev) => ev.stopPropagation());
    }
    // The buttons do not take the keyboard from the field.
    for (const button of [this.older, this.newer, close]) button.addEventListener("pointerdown", (ev) => ev.preventDefault());
    this.older.addEventListener("click", () => this.step(false));
    this.newer.addEventListener("click", () => this.step(true));
    close.addEventListener("click", () => this.close());

    // As this terminal's bar was left by the view before this one.
    const left = name === null ? null : LEFT.get(name);
    if (left) {
      input.value = left.query;
      this.keys = left.keys;
      if (left.open) {
        this.shown = true;
        bar.hidden = false;
        this.#wait(left);
      }
    }
  }

  dispose() {
    if (this.name !== null) {
      LEFT.delete(this.name); // what is set again is the newest
      const where = this.back ?? this.#where(atFoot(this.view.engine));
      if (this.shown || this.input.value) LEFT.set(this.name, { open: this.shown, keys: this.shown && this.keys, query: this.input.value, selected: where.selected, total: where.total, live: where.live });
      if (LEFT.size > MOST) LEFT.delete(LEFT.keys().next().value);
    }
    clearTimeout(this.back?.timer);
    this.back = null;
    this.shown = false;
    this.bar.remove();
  }

  /** Opens the bar, or goes back into it, with what was last looked for selected. */
  open() {
    this.shown = true;
    this.bar.hidden = false;
    this.focus();
    this.input.select();
    if (!this.back) this.#search();
  }

  /** Closes the bar and takes the marks away; the keyboard goes back to the terminal. */
  close() {
    if (!this.shown) return;
    this.#waitNoMore();
    this.stood = null;
    this.shown = false;
    this.bar.hidden = true;
    this.view.engine.setSearch("");
    this.view.redraw();
    this.view.focus();
  }

  focus() { this.input.focus({ preventScroll: true }); }
  blur() { this.input.blur(); }
  /** Whether the keyboard is in the field. */
  get focused() { return document.activeElement === this.input; }
  /** Whether the terminal's keyboard belongs in the field: it was there last, and is not there now. */
  get wantsKeys() { return this.shown && this.keys && !this.focused; }

  /** To the match before (older) or, with `newer`, the one after; false while the bar is closed. */
  step(newer = false) {
    if (!this.shown) return false;
    if (this.back) this.#stand(); // from where it stood
    if (this.input.value) {
      this.#say(this.view.engine.searchStep(newer));
      this.view.redraw();
    }
    return true;
  }

  /** Looks for what the field holds now, and stands on the newest match. */
  #search() {
    this.#waitNoMore();
    this.stood = null;
    const engine = this.view.engine, needle = this.input.value;
    let counts = engine.setSearch(needle);
    if (needle && counts.total > 0 && counts.selected < 0) counts = engine.searchStep(false);
    this.#say(counts);
    this.view.redraw();
  }

  /**
   * After the view started over with a new engine (a reconnect): the search is made again, and
   * goes back to where it stood. `live` says whether the newest rows were in view before.
   */
  again(live = true) {
    if (this.shown) this.#wait(this.back ?? this.#where(live));
  }

  /**
   * The terminal was resized. The engine lays its rows out anew and with that forgets which
   * match it stood on: the bar goes to it again, and the view stays where it is.
   */
  relaid() {
    if (!this.shown || this.back || !this.stood) return;
    const engine = this.view.engine, now = engine.searchStep(false, 0); // no step: only what it stands on now
    if (now.selected >= 0 || now.total === 0) return;
    const row = engine.scrollbar.offset;
    const counts = this.#goTo(this.stood);
    engine.scrollToRow(row);
    this.#say(counts);
    this.view.redraw();
  }

  /** Where the bar stands, to go back to: `{ selected, total, live }`, `live` saying whether the newest rows are in view. */
  #where(live) {
    const { selected, total } = this.counts.selected < 0 && this.stood ? this.stood : this.counts;
    return { selected, total, live };
  }

  // --- back to where it stood ---------------------------------------------------------------------
  /** An open bar whose screen is yet to come (a new view of the terminal, or a new engine): it looks, and remembers the match to go back to. */
  #wait({ selected, total, live }) {
    this.#waitNoMore();
    this.#say(this.view.engine.setSearch(this.input.value));
    if (this.input.value) this.back = { selected, total, live, since: 0, timer: 0 };
  }

  #waitNoMore() {
    clearTimeout(this.back?.timer);
    this.back = null;
  }

  /** The program wrote something. Costs nothing unless the bar is waiting for its screen. */
  wrote() {
    const back = this.back;
    if (!back) return;
    clearTimeout(back.timer);
    const now = performance.now();
    back.since ||= now;
    if (now - back.since >= AT_MOST) this.#stand();
    else back.timer = setTimeout(() => this.#stand(), QUIET);
  }

  /**
   * The screen is there again: goes to the match the bar stood on. Going to a match brings it
   * into view: where the newest rows were in view before, they are again.
   */
  #stand() {
    const back = this.back;
    this.#waitNoMore();
    if (!back || !this.shown) return;
    const counts = this.#goTo(back);
    if (back.live) this.view.engine.scrollToBottom();
    this.#say(counts);
    this.view.redraw();
  }

  /**
   * From a search that stands on no match, to the one that was number `selected` of `total`.
   * That is the same match as long as the terminal has only written more since (it is counted
   * from the oldest when more is found now, since what is new is below) or has only lost old
   * rows (from the newest otherwise). Without one, or when it is too far to walk to, it is the
   * newest. Returns the engine's count.
   */
  #goTo({ selected, total }) {
    const engine = this.view.engine;
    const counts = engine.searchStep(false); // the newest, when there is any
    if (counts.total < 2 || counts.selected !== 0 || !(selected > 0)) return counts;
    const older = Math.min(counts.total - 1, selected + Math.max(0, counts.total - total)), newer = counts.total - older;
    if (Math.min(older, newer) > FAR) return counts;
    return older <= newer ? engine.searchStep(false, older) : engine.searchStep(true, newer);
  }

  /**
   * The matches in view, for the frame the view is about to draw: `[{ y, from, to, current }]`,
   * or null while nothing is looked for. Also keeps the count right as the program writes on.
   */
  marks() {
    if (!this.shown) return null;
    const found = this.view.engine.searchMarks();
    if (!found) return null;
    this.#say(found);
    return found.marks;
  }

  #say({ total, selected }) {
    this.counts = { total, selected };
    if (selected >= 0) this.stood = this.counts;
    const needle = this.input.value;
    const text = !needle ? "" : total === 0 ? "No matches" : selected >= 0 ? `${selected + 1} of ${total}` : total === 1 ? "1 match" : `${total} matches`;
    if (this.count.textContent !== text) this.count.textContent = text;
    this.older.disabled = this.newer.disabled = !needle || total === 0;
    // A full-screen program shows its own screen and nothing else: there is no history here to search.
    this.hint.hidden = !this.view.engine.altScreen;
  }

  #keydown(ev) {
    if (ev.isComposing || ev.keyCode === 229) return; // an input method has the key
    const plain = !ev.ctrlKey && !ev.altKey;
    if (ev.key === "Escape" && plain && !ev.metaKey && !ev.shiftKey) this.close();
    else if (ev.key === "Enter" && plain && !ev.metaKey) this.step(ev.shiftKey);
    else if (ev.metaKey && plain && ev.key.toLowerCase() === "g") this.step(ev.shiftKey);
    else if (ev.metaKey && plain && !ev.shiftKey && ev.key.toLowerCase() === "f") this.input.select();
    else return; // typing, and every other key, is the field's or the page's
    ev.preventDefault();
    ev.stopPropagation();
  }
}
