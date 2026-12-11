// A terminal in the page: the engine, the canvas it is drawn on and the person's input, tied
// together. It knows nothing about where the bytes come from; session.js adds the WebSocket.
import { besides } from "../art/frames.js"; // what the terminal costs the page's one thread is told to the log of frames
import { Engine, colorToHex } from "./engine.js";
import { FindBar, FIND_STYLE, atFoot } from "./find.js";
import { Input } from "./input.js";
import { Renderer } from "./renderer.js";

/** The built-in look: the same as Herdr's paper-contrast theme with Monaco 12 at zoom 1.1. */
export const DEFAULT_LOOK = {
  font: { family: "Monaco", size: 12, zoom: 1.1 },
  theme: {
    name: "paper-contrast", dark: false, background: "#ffffff", foreground: "#25272c", cursor: "#25272c", selection: "#cfdcf5",
    palette: [
      "#25272c", "#c62a2a", "#1a7f37", "#8f5d00", "#1f62d0", "#7a45c8", "#0f6f74", "#5f6068",
      "#7b7e87", "#d1242f", "#1f883d", "#9a6700", "#0969da", "#8250df", "#1b7c83", "#111214",
    ],
  },
};
// What is tried after the person's font: other fixed-width fonts, then ones that have the symbols Claude Code draws with.
// STIX Two Math is the one installed font with a plain (not emoji) ⏺ and ⏵; Menlo has ✻ and ❯.
const FALLBACK_FONTS = 'Menlo, "SF Mono", "STIX Two Math", "Apple Symbols", "Apple Color Emoji", monospace';
const hexOk = (s) => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);

let lookPromise = null;
/** The person's font and colours from their Herdr setup (GET /api/theme), or the built-in look when that is missing. */
export function loadLook(dark = matchMedia("(prefers-color-scheme: dark)").matches) {
  lookPromise ??= new Map();
  if (!lookPromise.has(dark)) {
    lookPromise.set(dark, (async () => {
      try {
        const res = await fetch(`/api/theme?scheme=${dark ? "dark" : "light"}`);
        if (!res.ok) throw new Error(res.statusText);
        return cleanLook(await res.json());
      } catch {
        lookPromise.delete(dark); // try again with the next terminal
        return DEFAULT_LOOK;
      }
    })());
  }
  return lookPromise.get(dark);
}

/** Takes what is usable from a look and fills the rest from the built-in one. */
export function cleanLook(look) {
  const font = look?.font ?? {}, theme = look?.theme ?? {}, d = DEFAULT_LOOK;
  const palette = Array.isArray(theme.palette) && theme.palette.length >= 16 && theme.palette.every(hexOk) ? theme.palette.slice(0, 16) : d.theme.palette;
  return {
    font: {
      family: typeof font.family === "string" && font.family.trim() ? font.family.trim() : d.font.family,
      size: font.size > 4 && font.size < 80 ? font.size : d.font.size,
      zoom: font.zoom > 0.3 && font.zoom < 4 ? font.zoom : d.font.zoom,
    },
    theme: {
      name: theme.name ?? d.theme.name, dark: Boolean(theme.dark),
      background: hexOk(theme.background) ? theme.background : d.theme.background,
      foreground: hexOk(theme.foreground) ? theme.foreground : d.theme.foreground,
      cursor: hexOk(theme.cursor) ? theme.cursor : hexOk(theme.foreground) ? theme.foreground : d.theme.cursor,
      selection: hexOk(theme.selection) ? theme.selection : d.theme.selection,
      palette,
    },
  };
}

const STYLE = `
.term { position: relative; overflow: hidden; box-sizing: border-box; padding: 6px 8px; min-width: 0; min-height: 0; cursor: text; }
.term-box { position: relative; transform-origin: 0 0; width: max-content; }
.term-box canvas { display: block; }
.term-keys {
  position: absolute; left: 0; top: 0; width: 1px; height: 1em; padding: 0; margin: 0; border: 0; outline: none; resize: none; overflow: hidden;
  opacity: 0; background: transparent; color: inherit; caret-color: transparent; white-space: pre; pointer-events: none; z-index: 1;
}
.term-keys.composing { opacity: 1; width: 16em; background: var(--term-bg); color: var(--term-fg); text-decoration: underline; }
.term-bar { position: absolute; right: 2px; top: 2px; bottom: 2px; width: 5px; border-radius: 3px; pointer-events: none; }
.term-bar i { position: absolute; left: 0; right: 0; border-radius: 3px; background: var(--term-fg); opacity: 0.28; }
`;

export class TerminalView {
  /**
   * @param container the element the terminal fills
   * @param on {
   *   input(bytes)        the person typed, pasted or moved the mouse
   *   reply(bytes)        the engine answered a query from the program by itself
   *   resize(cols, rows)  the container changed and the terminal should follow
   *   focus(on)           the terminal gained or lost the keyboard (its program, or its find bar)
   *   shortcut(ev) -> bool, upload(file) -> path, notice(text), path(text, look): see input.js
   * }
   * @param options { look, cols, rows (start at this size instead of the container's), keys, optionAsAlt, clipboardWrite,
   *   find: a name for the terminal shown (its id). The find bar is remembered under it when the view
   *         goes away, and a later view with the same name gets it back as it was left (find.js). }
   */
  static async create(container, on = {}, options = {}) {
    const look = cleanLook(options.look ?? (await loadLook()));
    if (!document.getElementById("term-style")) {
      const style = document.createElement("style");
      style.id = "term-style";
      style.textContent = STYLE + FIND_STYLE;
      document.head.append(style);
    }
    const view = new TerminalView(container, on, options, look);
    view.engine = await Engine.create({ cols: view.cols, rows: view.rows, cellWidth: view.renderer.cw, cellHeight: view.renderer.ch, onReply: (bytes) => on.reply?.(bytes) });
    view.engine.setTheme(look.theme);
    view.input = new Input(view, {
      send: (bytes) => on.input?.(bytes),
      // The keyboard went to the program, or left it. In the find bar it is still this terminal's.
      focus: (focused, to) => {
        if (focused && view.finder) view.finder.keys = false;
        view.keyboard(focused || (Boolean(to) && to === view.finder?.input));
      },
      shortcut: on.shortcut, upload: on.upload, notice: on.notice, path: on.path,
      find: () => view.openFind(), findStep: (newer) => view.finder?.step(newer) ?? false,
    }, options);
    if (FindBar.left(view.findName)) view.finder = new FindBar(view, view.findName); // as this terminal's bar was left
    view.redraw();
    return view;
  }

  constructor(container, on, options, look) {
    this.on = on;
    this.look = look;
    this.container = container;
    this.focused = false;
    this.foreign = null; // the size another viewer gave the terminal, while it is not ours
    this.clipboardWrite = options.clipboardWrite !== false; // whether programs may put text on the clipboard, as Herdr's setting of that name
    this.frame = null;
    this.pending = false;
    this.finder = null; // the find bar, once Cmd+F has asked for it, or as it was left the last time this terminal was shown (find.js)
    this.findName = options.find ?? null;

    container.classList.add("term");
    container.style.setProperty("--term-bg", look.theme.background);
    container.style.setProperty("--term-fg", look.theme.foreground);
    container.style.background = look.theme.background;
    this.box = document.createElement("div");
    this.box.className = "term-box";
    this.canvas = document.createElement("canvas");
    this.bar = document.createElement("div");
    this.bar.className = "term-bar";
    this.thumb = document.createElement("i");
    this.bar.append(this.thumb);
    this.box.append(this.canvas);
    container.append(this.box, this.bar);

    const size = look.font.size * look.font.zoom;
    this.renderer = new Renderer(this.canvas, {
      family: `${JSON.stringify(look.font.family)}, ${FALLBACK_FONTS}`, size, selection: parseInt(look.theme.selection.slice(1), 16),
    });
    this.box.style.font = `${size}px ${this.renderer.family}`;
    const fitted = this.#room();
    this.cols = options.cols ?? fitted.cols;
    this.rows = options.rows ?? fitted.rows;
    this.renderer.resize(this.cols, this.rows);

    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(container);
    // Moving the window to a display with another pixel density changes the cell.
    this.density = () => { if (this.renderer.dpr !== Math.max(1, devicePixelRatio || 1)) this.fit(true); };
    addEventListener("resize", this.density);
  }

  dispose() {
    this.observer.disconnect();
    removeEventListener("resize", this.density);
    this.input?.dispose();
    this.finder?.dispose();
    this.engine?.free();
    this.box.remove();
    this.bar.remove();
    this.container.classList.remove("term");
    this.disposed = true;
  }

  /** How many cells fit into the container right now. */
  #room() {
    const style = getComputedStyle(this.container);
    const w = this.container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const h = this.container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return this.renderer.fit(Math.max(0, w), Math.max(0, h));
  }

  /** The size this view asks for when it attaches, and the cell in device pixels. */
  get wanted() {
    const room = this.#room();
    this.asked = { cols: room.cols, rows: room.rows };
    return { ...room, cell: [this.renderer.cw, this.renderer.ch] };
  }

  /** Follows the container: called when it changes size. Tells `on.resize` when the cell count changed. */
  fit(remeasure = false) {
    if (this.disposed || !this.engine) return;
    if (!this.container.clientWidth || !this.container.clientHeight) return; // hidden: keep the size
    if (remeasure) this.renderer.measure();
    // While another viewer leads, the terminal keeps their size: asking for ours would take it from them.
    if (this.foreign) return this.#scaleToFit();
    const { cols, rows } = this.#room();
    if (cols === this.cols && rows === this.rows && !remeasure) return;
    this.#apply(cols, rows);
    this.asked = { cols, rows };
    this.on.resize?.(cols, rows);
  }

  #apply(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.engine.resize(cols, rows, this.renderer.cw, this.renderer.ch);
    this.renderer.resize(cols, rows);
    this.finder?.relaid();
    this.redraw();
  }

  /**
   * The terminal has this size now, whoever set it. When it is not the size this view last
   * asked for, another viewer leads (Herdr's own pane, say): the screen is drawn at their size
   * and scaled down to fit, until this view has the lead again.
   */
  setSize(cols, rows) {
    if (this.disposed) return;
    const asked = this.asked ?? this.#room();
    this.foreign = cols === asked.cols && rows === asked.rows ? null : { cols, rows };
    if (cols !== this.cols || rows !== this.rows) this.#apply(cols, rows);
    this.#scaleToFit();
    if (!this.foreign) this.fit(); // the container may have changed while someone else led
  }

  #scaleToFit() {
    const style = getComputedStyle(this.container);
    const w = this.container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const h = this.container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const cell = this.renderer.cell;
    const k = this.foreign ? Math.min(1, w / (this.cols * cell.width), h / (this.rows * cell.height)) : 1;
    this.box.style.transform = k < 1 ? `scale(${k})` : "";
  }

  // --- bytes in, picture out ---------------------------------------------------------------------------
  write(bytes) {
    if (this.disposed) return;
    const began = performance.now();
    this.engine.write(bytes);
    besides.took("card", performance.now() - began);
    // The program copied something (OSC 52), as Claude Code does with what is selected in it.
    const copied = this.engine.takeClipboard();
    if (copied !== null && this.clipboardWrite) this.input.copyText(copied);
    this.finder?.wrote();
    this.redraw();
    // A program that began a synchronized update and went quiet: draw anyway once the engine gives up waiting.
    if (this.engine.heldSince !== null && !this.holdTimer) {
      this.holdTimer = setTimeout(() => { this.holdTimer = null; this.redraw(); }, 1050);
    }
  }

  /** Draws on the next animation frame; many calls make one drawing. */
  redraw() {
    if (this.pending || this.disposed) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      if (this.disposed) return;
      const began = performance.now();
      this.drawNow();
      besides.took("card", performance.now() - began);
    });
  }

  drawNow() {
    const frame = (this.frame = this.engine.frame());
    const marks = this.finder?.marks() ?? null;
    this.renderer.draw(frame, {
      focused: this.focused, link: this.input?.hover ?? null,
      marks, marksKey: marks ? marks.map((m) => `${m.y}:${m.from}:${m.to}:${m.current ? 1 : 0}`).join(" ") : "",
    });
    const bar = this.engine.scrollbar;
    const scrolled = bar.total > bar.len && bar.offset + bar.len < bar.total;
    this.bar.hidden = !scrolled;
    if (scrolled) {
      this.thumb.style.top = `${(bar.offset / bar.total) * 100}%`;
      this.thumb.style.height = `${Math.max(4, (bar.len / bar.total) * 100)}%`;
    }
  }

  /** The cursor of the last drawn frame (for placing an input method's text). */
  get cursor() { return this.frame?.cursor ?? null; }

  /** Starts over with an empty screen: the server paints the current one again after a reconnect. */
  async reset() {
    const old = this.engine, live = atFoot(old);
    this.engine = await Engine.create({ cols: this.cols, rows: this.rows, cellWidth: this.renderer.cw, cellHeight: this.renderer.ch, onReply: old.onReply });
    this.engine.setTheme(this.look.theme);
    old.free();
    this.renderer.drawn = [];
    this.finder?.again(live);
    this.redraw();
  }

  /** Cmd+F: opens the find bar over the terminal, or goes back into it. */
  openFind() {
    (this.finder ??= new FindBar(this, this.findName)).open();
  }

  /** The terminal has the keyboard, in its program or in its find bar, or has it no more. */
  keyboard(has) {
    if (has === this.focused || this.disposed) return;
    this.focused = has;
    this.redraw();
    this.on.focus?.(has);
  }

  /**
   * Gives the terminal the keyboard: to its find bar when that had it last, as in Herdr, and
   * to its program otherwise. With the keyboard in the bar already, it goes to the program.
   */
  focus() {
    if (this.finder?.wantsKeys) this.finder.focus();
    else this.input.focus();
  }

  blur() {
    this.input.blur();
    this.finder?.blur();
  }
  screenText() { return this.engine.screenText(); }

  /** What the core should know about how this viewer draws: default colours and the cell in device pixels. */
  get display() {
    const c = this.engine.frame().colors;
    return { bg: colorToHex(c.background), fg: colorToHex(c.foreground), cursor: colorToHex(c.cursor), cell: [this.renderer.cw, this.renderer.ch] };
  }
}
