// What a person does to a terminal: keys, paste, the mouse, the wheel, selecting, dropping
// files. Each is turned into bytes by the engine's encoders for whatever modes the program
// has switched on, and handed to `send`. Herdr's src/terminal.rs is the reference.
import { MODS, keyFromCode, rowText } from "./engine.js";
import { fileUrlPath, linkAt, pathsIn } from "./links.js";

/**
 * The editing keys of the `terminal` part of the person's Herdr keys.json: what each sends.
 * "copy" and "paste" are actions of the view itself.
 */
export const EDITING_KEYS = {
  "cmd-left": "\x01", // line start
  "cmd-right": "\x05", // line end
  "cmd-backspace": "\x15", // clear the line
  "alt-left": "\x1bb", // back a word
  "alt-right": "\x1bf", // forward a word
  "alt-backspace": "\x17", // delete a word
  "cmd-c": "copy",
  "cmd-v": "paste",
};

// The character on each key of a US keyboard, for keys whose own character cannot be read
// from the event (Shift or Option changed it).
const US = {
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'",
  Comma: ",", Period: ".", Slash: "/", Space: " ",
};
const NAMES = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Backspace: "backspace", Enter: "enter", Escape: "escape", Tab: "tab", " ": "space" };

/** "cmd-shift-]" for a key event: modifiers in the order ctrl, alt, shift, cmd, then the key as it is named on a US keyboard. */
export function combo(ev) {
  const base = NAMES[ev.key] ?? (/^Key[A-Z]$/.test(ev.code) ? ev.code.slice(3).toLowerCase() : /^Digit\d$/.test(ev.code) ? ev.code.slice(5) : US[ev.code] ?? ev.key.toLowerCase());
  return `${ev.ctrlKey ? "ctrl-" : ""}${ev.altKey ? "alt-" : ""}${ev.shiftKey ? "shift-" : ""}${ev.metaKey ? "cmd-" : ""}${base}`;
}

const URL_AT = /\bhttps?:\/\/[^\s<>"'`]+/g;
const PATH_FRESH = 4000; // ms the server's word on a path is taken for; after that it is asked again
const PATH_SAYS = { edit: "Open", text: "Open in the text editor", view: "Open", folder: "Show this folder in the Finder", reveal: "Show in the Finder" };
const encoder = new TextEncoder();
const shellQuote = (path) => (/^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replace(/'/g, "'\\''")}'`);

export class Input {
  /**
   * @param view { engine, renderer, canvas, box (the element that holds the canvas), cursor, redraw() }
   * @param on {
   *   send(bytes)            input from the person
   *   focus(on, to)          the program gained or lost the keyboard; `to` is what has it instead, when the page says
   *   shortcut(ev) -> bool   the page's own keys that work while typing; true when it took the key
   *   upload(file) -> path   puts a dropped or pasted file beside the terminal
   *   notice(text)           something the person should know (a failed upload)
   *   path(text, look) -> { ok, how, length, status, error }
   *                          asks whether a piece of the screen is a file path (look), or opens it
   *   find()                 Cmd+F
   *   findStep(newer) -> bool  Cmd+G and Shift+Cmd+G; false when there is no find bar to step in
   * }
   * @param options { keys: the editing-keys table, optionAsAlt }
   *   optionAsAlt is what the Mac's Option key does, as Herdr's setting of that name: "on" (it is
   *   Alt: Option+P is Claude Code's model picker), "off" (it types the layout's characters: ö, @, €),
   *   "left" or "right" (only that Option key is Alt), or "auto" while nobody has said: then it
   *   types what is plain ASCII and is Alt otherwise. session.js sets it to what the Hotdesk
   *   server found out about this Mac.
   */
  constructor(view, on, options = {}) {
    this.view = view;
    this.on = on;
    this.keys = options.keys ?? EDITING_KEYS;
    this.optionAsAlt = options.optionAsAlt ?? "auto";
    this.optionSide = null; // which Option key is held: "left", "right" or "both"
    this.buttons = new Set(); // mouse buttons the program saw go down
    this.selecting = false;
    this.scrolled = 0; // wheel distance not yet turned into a whole line
    this.hover = null; // the link under the pointer while Cmd is held: { url | path, how, spans, cells }
    this.pointer = null;
    this.cmd = false; // whether Cmd is held, as far as the last key or pointer event said
    this.paths = new Map(); // a piece of screen text -> what the server said about it as a path
    this.composing = false;

    // The keyboard lives in a textarea nobody sees: that is what makes dead keys, input
    // methods, the emoji picker and paste work, none of which reach a canvas.
    const area = (this.area = document.createElement("textarea"));
    area.className = "term-keys";
    for (const [name, value] of Object.entries({ autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Terminal input", tabindex: "0" })) {
      area.setAttribute(name, value);
    }
    view.box.append(area);

    const listen = (target, name, fn, options_) => target.addEventListener(name, fn.bind(this), options_);
    listen(area, "keydown", this.keydown);
    listen(area, "compositionstart", () => { this.composing = true; this.#placeArea(true); });
    listen(area, "compositionend", () => {
      this.composing = false;
      // Browsers differ on whether the last `input` comes before or after this: take what is there once both are through.
      setTimeout(() => this.#takeText(), 0);
    });
    listen(area, "input", (ev) => { if (!this.composing && !ev.isComposing) this.#takeText(); });
    listen(area, "paste", this.paste);
    listen(area, "copy", this.copyEvent);
    listen(area, "focus", () => this.on.focus?.(true));
    listen(area, "blur", (ev) => { this.cmd = false; this.#setHover(null); this.on.focus?.(false, ev.relatedTarget); });
    const box = view.box;
    listen(box, "pointerdown", this.pointerdown);
    listen(box, "pointermove", this.pointermove);
    listen(box, "pointerup", this.pointerup);
    listen(box, "pointercancel", this.pointerup);
    listen(box, "pointerleave", () => { this.pointer = null; this.#setHover(null); });
    listen(box, "wheel", this.wheel, { passive: false });
    listen(box, "contextmenu", (ev) => { if (this.#programHasMouse(ev)) ev.preventDefault(); });
    listen(box, "dragover", (ev) => { if (ev.dataTransfer?.types.includes("Files")) { ev.preventDefault(); ev.dataTransfer.dropEffect = "copy"; } });
    listen(box, "drop", this.drop);
    // Cmd pressed or let go while the pointer rests on a link; and which of the two Option keys is held.
    this.modifierWatch = (ev) => {
      if (ev.code === "AltLeft" || ev.code === "AltRight") {
        const side = ev.code === "AltLeft" ? "left" : "right", other = side === "left" ? "right" : "left";
        if (ev.type === "keydown") this.optionSide = this.optionSide && this.optionSide !== side ? "both" : side;
        else this.optionSide = this.optionSide === "both" ? other : null;
      } else if (!ev.altKey) this.optionSide = null;
      this.cmd = ev.metaKey;
      if (this.pointer) this.#linkHover(this.pointer, ev.metaKey);
    };
    addEventListener("keydown", this.modifierWatch, true);
    addEventListener("keyup", this.modifierWatch, true);
  }

  dispose() {
    removeEventListener("keydown", this.modifierWatch, true);
    removeEventListener("keyup", this.modifierWatch, true);
    this.area.remove();
  }

  focus() { this.area.focus({ preventScroll: true }); }
  blur() { this.area.blur(); }
  get focused() { return document.activeElement === this.area; }

  /** Input from the person. Typing jumps back to the live screen and drops the selection, as in Herdr. */
  #send(bytes, { keepSelection = false } = {}) {
    if (!bytes.length) return;
    const { engine } = this.view;
    if (!keepSelection && engine.hasSelection) engine.clearSelection();
    engine.scrollToBottom();
    this.on.send(bytes);
    this.view.redraw();
  }
  #type(text) { this.#send(encoder.encode(text)); }

  // --- keyboard --------------------------------------------------------------------------------------
  keydown(ev) {
    if (ev.isComposing || ev.keyCode === 229) return; // an input method has the key
    if (this.on.shortcut?.(ev)) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    const { engine } = this.view;
    const bound = this.keys[combo(ev)];
    if (bound === "copy") {
      // Left to the browser's own copy (the `copy` event below) unless there is nothing selected.
      if (engine.hasSelection) { this.copy(); ev.preventDefault(); }
      return;
    }
    if (bound === "paste") return; // the browser's paste brings a `paste` event, the only way to read the clipboard everywhere
    if (bound !== undefined) {
      ev.preventDefault();
      this.#type(bound);
      return;
    }
    if (ev.metaKey) {
      const letter = ev.altKey || ev.ctrlKey ? "" : ev.key.toLowerCase();
      if (letter === "f" && !ev.shiftKey && this.on.find) { ev.preventDefault(); this.on.find(); }
      else if (letter === "g" && this.on.findStep?.(ev.shiftKey)) ev.preventDefault();
      return; // every other Cmd combination is the browser's or the system's
    }
    if (ev.key === "Process" || ev.key === "Unidentified") return; // the character arrives as text
    // A dead key waits for the next one (" then u is ü). With an Option that is Alt it is Alt plus that key, as in Herdr.
    if (ev.key === "Dead" && !(ev.altKey && this.#optionIsAlt(""))) return;
    const bytes = this.encode(ev);
    if (bytes === null) return;
    ev.preventDefault();
    ev.stopPropagation();
    this.#send(bytes);
  }

  /** A key event as bytes for the program, or null for keys that send nothing (a modifier on its own). */
  encode(ev) {
    const { engine } = this.view;
    const key = keyFromCode(engine.l, ev.code);
    if (/^(Shift|Control|Alt|Meta|CapsLock|NumLock|Fn)/.test(ev.key)) return null;
    let mods = (ev.shiftKey ? MODS.shift : 0) | (ev.ctrlKey ? MODS.ctrl : 0) | (ev.altKey ? MODS.alt : 0);
    const typed = [...ev.key].length === 1 ? ev.key : "";
    // The character on the key itself: what Ctrl and Option combinations are named after.
    const letter = /^Key[A-Z]$/.test(ev.code) ? ev.code.slice(3).toLowerCase() : /^Digit\d$/.test(ev.code) ? ev.code.slice(5) : US[ev.code] ?? "";
    const plain = typed && !ev.altKey ? (ev.shiftKey ? (typed.toLowerCase() !== typed.toUpperCase() ? typed.toLowerCase() : letter) : typed) : letter;
    let text = typed, consumed = typed && ev.shiftKey ? MODS.shift : 0;
    if (ev.altKey && (typed || ev.key === "Dead")) {
      // Option either is Alt (Claude Code's Option+P) or types a character (ö, or @ on a German keyboard).
      const composes = typed && !this.#optionIsAlt(typed, letter);
      if (composes) consumed |= MODS.alt;
      else text = ev.shiftKey ? letter.toUpperCase() : letter;
    }
    if (!key && !text) return null;
    return engine.encodeKey({ key, mods, consumed, text, unshifted: plain ? plain.codePointAt(0) : 0, repeat: ev.repeat });
  }

  /**
   * Whether the Option that is held counts as Alt for a key that typed `typed` (empty for a
   * dead key) and carries `letter` on a US keyboard. See `optionAsAlt` in the constructor.
   */
  #optionIsAlt(typed, letter = "") {
    const mode = this.optionAsAlt;
    if (mode === "on") return true;
    if (mode === "off") return false;
    if (mode === "left" || mode === "right") return this.optionSide === mode || this.optionSide === "both";
    // Nobody said: what is plain ASCII and not the key's own letter was meant as a character.
    return !(/^[\x21-\x7e]$/.test(typed) && typed.toLowerCase() !== letter);
  }

  /** Text that came through the textarea rather than a key: a dead key's result, an input method, the emoji picker, dictation. */
  #takeText() {
    const text = this.area.value;
    this.area.value = "";
    this.#placeArea(false);
    if (text) this.#type(text);
  }

  /** While an input method composes, its text shows where the cursor is. */
  #placeArea(show) {
    const { renderer, engine } = this.view;
    const cursor = this.view.cursor ?? { x: 0, y: engine.rows - 1 };
    const cell = renderer.cell;
    this.area.classList.toggle("composing", show);
    this.area.style.left = `${cursor.x * cell.width}px`;
    this.area.style.top = `${cursor.y * cell.height}px`;
    this.area.style.height = `${cell.height}px`;
  }

  // --- copy and paste -----------------------------------------------------------------------------------
  /** Copies the selection, as Cmd+C and letting go of a drag both do in Herdr. */
  copy() {
    const text = this.view.engine.selectionText();
    if (!text) return false;
    // The browser's own copy first (it raises the `copy` event below and needs no permission), then the clipboard API.
    let done = false;
    try { done = this.focused && document.execCommand("copy"); } catch { /* not available */ }
    if (!done) navigator.clipboard?.writeText(text).catch(() => {});
    return true;
  }

  /** Puts text on the clipboard that is not the selection: what a program copied (OSC 52). */
  copyText(text) {
    let done = false;
    this.copying = text;
    try { done = this.focused && document.execCommand("copy"); } catch { /* not available */ }
    this.copying = null;
    // Browsers only let a page write the clipboard close to something the person did; a write they refuse is lost.
    if (!done) navigator.clipboard?.writeText(text).catch(() => {});
  }

  copyEvent(ev) {
    const text = this.copying ?? this.view.engine.selectionText();
    if (!text) return;
    ev.clipboardData.setData("text/plain", text);
    ev.preventDefault();
  }

  paste(ev) {
    ev.preventDefault();
    const data = ev.clipboardData;
    if (!data) return;
    const files = [...data.files];
    if (files.length) this.#files(files);
    else this.pasteText(data.getData("text/plain"));
  }

  pasteText(text) {
    if (text) this.#send(this.view.engine.encodePaste(text));
  }

  drop(ev) {
    const files = [...(ev.dataTransfer?.files ?? [])];
    if (!files.length) return;
    ev.preventDefault();
    this.focus();
    this.#files(files);
  }

  /** A browser never reveals where a file came from: it is copied beside the terminal and that path is typed. */
  async #files(files) {
    if (!this.on.upload) return this.on.notice?.("Files cannot be handed to this terminal.");
    const paths = [];
    for (const file of files) {
      try {
        paths.push(await this.on.upload(file));
      } catch (err) {
        this.on.notice?.(`${file.name || "The file"} could not be handed over: ${err.message}`);
      }
    }
    if (paths.length) this.pasteText(paths.map(shellQuote).join(" ") + " ");
  }

  // --- mouse -----------------------------------------------------------------------------------------------
  #at(ev) {
    const { renderer, canvas, engine } = this.view;
    const rect = canvas.getBoundingClientRect(), cell = renderer.cell;
    const x = Math.min(rect.width - 0.01, Math.max(0, ev.clientX - rect.left)), y = Math.min(rect.height - 0.01, Math.max(0, ev.clientY - rect.top));
    return { x, y, col: Math.min(engine.cols - 1, Math.floor(x / cell.width)), row: Math.min(engine.rows - 1, Math.floor(y / cell.height)), cell, height: rect.height };
  }

  /** Shift keeps the mouse for selecting even when the program asked for it, as in Herdr. */
  #programHasMouse(ev) {
    return this.view.engine.mouseTracking && !ev.shiftKey;
  }

  #mouseMods(ev) {
    return (ev.shiftKey ? MODS.shift : 0) | (ev.ctrlKey ? MODS.ctrl : 0) | (ev.altKey ? MODS.alt : 0);
  }

  #report(action, button, ev, at = this.#at(ev)) {
    const { engine, renderer } = this.view;
    // In device pixels, as Herdr reports them (the SGR-pixels format carries pixels).
    const bytes = engine.encodeMouse(
      { action, button, mods: this.#mouseMods(ev), x: at.x * renderer.dpr, y: at.y * renderer.dpr, anyPressed: this.buttons.size > 0 },
      { cellWidth: renderer.cw, cellHeight: renderer.ch },
    );
    if (bytes.length) this.on.send(bytes);
  }

  pointerdown(ev) {
    // The click must not take the keyboard away from the textarea.
    if (ev.target !== this.area) ev.preventDefault();
    this.focus();
    const at = this.#at(ev);
    if (ev.metaKey && ev.button === 0) {
      // Also while the server has yet to say whether a path is one: it decides by the time the button is let go.
      const { link, waiting } = this.#link(at);
      if (link || waiting) {
        this.linkPress = { x: ev.clientX, y: ev.clientY };
        return;
      }
    }
    this.view.box.setPointerCapture?.(ev.pointerId);
    if (this.#programHasMouse(ev)) {
      const button = [1, 3, 2][ev.button];
      if (!button) return;
      this.buttons.add(button);
      // A click the program takes ends a selection, as in Herdr.
      if (this.view.engine.hasSelection) { this.view.engine.clearSelection(); this.view.redraw(); }
      this.#report("press", button, ev, at);
      return;
    }
    if (ev.button !== 0) return;
    this.selecting = true;
    this.view.engine.select("press", at.col, at.row, at.x, at.y, at.cell.width, at.height);
    this.view.redraw();
  }

  pointermove(ev) {
    const at = this.#at(ev);
    this.pointer = at;
    this.cmd = ev.metaKey;
    this.#linkHover(at, ev.metaKey);
    if (this.selecting) {
      this.view.engine.select("drag", at.col, at.row, at.x, at.y, at.cell.width, at.height);
      this.view.redraw();
      return;
    }
    if (this.linkPress) return;
    if (this.#programHasMouse(ev) || this.buttons.size) {
      const held = this.buttons.size ? [...this.buttons][0] : null;
      this.#report("motion", held, ev, at);
    }
  }

  pointerup(ev) {
    const at = this.#at(ev);
    if (this.linkPress) {
      const press = this.linkPress;
      this.linkPress = null;
      if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 5) this.#follow(at);
      return;
    }
    if (this.selecting) {
      this.selecting = false;
      this.view.engine.select("release", at.col, at.row, at.x, at.y, at.cell.width, at.height);
      this.copy(); // copied on release, as Herdr does
      this.view.redraw();
      return;
    }
    const button = [1, 3, 2][ev.button];
    if (button && this.buttons.delete(button)) this.#report("release", button, ev, at);
  }

  wheel(ev) {
    ev.preventDefault();
    const { engine, renderer } = this.view;
    // Line mode is a mouse wheel notch (three lines, as Ghostty and Herdr); pixels are a trackpad, one to one.
    const lines = ev.deltaMode === 1 ? ev.deltaY * 3 : ev.deltaMode === 2 ? ev.deltaY * engine.rows : ev.deltaY / renderer.cell.height;
    if ((lines > 0) !== (this.scrolled > 0)) this.scrolled = 0;
    this.scrolled += lines;
    let steps = Math.trunc(this.scrolled);
    this.scrolled -= steps;
    steps = Math.max(-engine.rows, Math.min(engine.rows, steps)); // under a screen, so turning back is quick
    if (!steps) return;
    const up = steps < 0, n = Math.abs(steps);
    if (this.#programHasMouse(ev)) {
      // This is what scrolls a full-screen Claude Code's transcript: it only listens for mouse reports.
      const at = this.#at(ev);
      for (let i = 0; i < n; i++) this.#report("press", up ? 4 : 5, ev, at);
    } else if (engine.altScreen) {
      // A full-screen program without mouse reporting gets arrow keys, as terminals do.
      const key = keyFromCode(engine.l, up ? "ArrowUp" : "ArrowDown");
      for (let i = 0; i < n; i++) this.on.send(engine.encodeKey({ key }));
    } else {
      engine.scroll(steps);
      this.view.redraw();
    }
  }

  // --- links --------------------------------------------------------------------------------------------------
  /**
   * The link at a cell, as `{ link, waiting }`. `link` is an OSC 8 hyperlink, a web address
   * written on the screen, or a file path that the Hotdesk server says exists:
   * `{ url | path, how, spans }`, with `spans` the cells it shows in, `[{ y, from, to }]`. It may
   * run over several rows, where the terminal wrapped it or a program broke it (links.js,
   * linkAt, which is Herdr's way). Null when there is none. `waiting` says that the server has
   * yet to answer for something there that looks like a path: a link may still appear, or grow.
   */
  #link(at) {
    let waiting = false;
    /** What the server said about a piece of text as a path, when it said that it is one. */
    const there = (text) => {
      const known = this.#lookUp(text);
      if (!known) waiting = true;
      return known?.ok ? known : null;
    };
    const find = (text, index, joined) => {
      // Rows a program broke, glued together: nothing says where a web address ends there (the
      // word below would be taken into it), so only a path that exists is found, as in Herdr.
      if (!joined) {
        for (const m of text.matchAll(URL_AT)) {
          const url = m[0].replace(/[.,;:!?)\]}]+$/, "");
          if (index >= m.index && index < m.index + url.length) return { from: m.index, to: m.index + url.length, url };
        }
      }
      if (!this.on.path) return null;
      for (const m of pathsIn(text)) {
        if (index < m.index) break;
        if (index >= m.index + m.text.length) continue;
        const known = there(m.text);
        if (!known) return null;
        // The server says how much of the text is the path: words after it are not.
        const length = Math.max(1, Math.min(known.length || m.text.length, m.text.length));
        return index < m.index + length ? { from: m.index, to: m.index + length, path: m.text, how: known.how } : null;
      }
      return null;
    };
    // A link the program marked itself: a web address, or a file of this machine. Any other is not the page's to open.
    const marked = (uri) => {
      if (/^(https?|mailto):/i.test(uri)) return { url: uri };
      const file = fileUrlPath(uri);
      if (!file) return undefined;
      const known = there(file);
      return known ? { path: file, how: known.how } : null;
    };
    return { link: linkAt(this.view.engine, at.col, at.row, find, marked), waiting };
  }

  /**
   * What the server said about a piece of screen text as a path: `{ ok, how, length }`, or null
   * while it has not answered. Asks when it has not been asked, or not for a while (a file may
   * have come or gone); meanwhile the last answer stands.
   */
  #lookUp(text) {
    if (!this.on.path) return { ok: false };
    const now = performance.now();
    let entry = this.paths.get(text);
    if (!entry) {
      this.paths.set(text, (entry = { ok: false, how: null, length: 0, at: 0, answered: false, asking: null }));
      if (this.paths.size > 300) this.paths.delete(this.paths.keys().next().value);
    }
    if (!entry.asking && now - entry.at > PATH_FRESH) {
      const done = (r) => {
        Object.assign(entry, { ok: r?.ok === true, how: r?.how ?? null, length: r?.length ?? 0, at: performance.now(), answered: true, asking: null });
        if (this.pointer && this.cmd) this.#linkHover(this.pointer, true);
      };
      entry.asking = Promise.resolve().then(() => this.on.path(text, true)).then(done, () => done(null));
    }
    return entry.answered ? entry : null;
  }

  /**
   * Cmd+click: a web address opens in a tab of its own; a path is handed to the server, which
   * opens it or shows it in the Finder and never runs it (server/features/open.js).
   */
  async #follow(at) {
    let { link, waiting } = this.#link(at);
    // A web address is known at once. On a path the server has the last word, and it may not have spoken yet.
    for (let i = 0; waiting && !link?.url && i < 3; i++) {
      await Promise.all([...this.paths.values()].map((entry) => entry.asking));
      ({ link, waiting } = this.#link(at));
    }
    if (link?.url) window.open(link.url, "_blank", "noopener");
    else if (link) this.#openPath(link.path);
  }

  async #openPath(text) {
    let r;
    try {
      r = await this.on.path(text, false);
    } catch (err) {
      r = { ok: false, error: err.message };
    }
    if (r?.demo) this.on.notice?.("The demo opens no files.");
    else if (!r?.ok && r?.status !== 404) this.on.notice?.(r?.error ?? "That could not be opened."); // what is not there was no path after all
  }

  #linkHover(at, cmd) {
    this.#setHover(cmd ? this.#link(at).link : null);
  }

  #setHover(link) {
    const cells = link ? link.spans.map((s) => `${s.y}:${s.from}:${s.to}`).join(" ") : "";
    if (cells === (this.hover?.cells ?? "")) return;
    this.hover = link && { ...link, cells };
    this.view.box.style.cursor = link ? "pointer" : "";
    this.view.box.title = link?.path ? PATH_SAYS[link.how] ?? "" : ""; // what the click will do, as it differs by file
    this.view.redraw();
  }
}

export { rowText };
