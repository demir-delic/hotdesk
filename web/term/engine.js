// The terminal engine: Herdr's own libghostty-vt, built for WebAssembly (ghostty-vt.wasm,
// rebuilt by tools/build_vt.sh). It holds the screen, the modes the program asked for and the
// encoders that turn a key, a wheel tick or a paste into the bytes the program expects.
//
// Ghostty marks this API unstable. Everything that touches a wasm export or a struct layout is
// in this file, and the layouts and enum values are read from the module itself
// (ghostty_type_json), so a rebuild against a newer Ghostty means touching one place.
//
// The rest of the page sees three things: bytes in (write), input out (the encode* calls and
// onReply), and resize. Herdr's src/vt.rs is the reference for how each call is used.

const SYNC_OUTPUT = 2026, GRAPHEME_CLUSTER = 2027, BRACKETED_PASTE = 2004, FOCUS_EVENTS = 1004;
const MAX_HOLD_MS = 1000; // a program that never ends its synchronized update must not freeze the screen
const SCROLLBACK_MAX_LINES = 10_000, SCROLLBACK_MAX_BYTES = 10_000_000; // as Herdr
const SUBPIXEL = 64; // selection gestures take whole numbers: positions go in 1/64 px, as in Herdr
const MAX_CLIPBOARD_BYTES = 1 << 20; // the most a program may put on the clipboard at once, as in Herdr

export const MODS = { shift: 1, ctrl: 2, alt: 4, super: 8 };
/** Bits in a row's `flags`. The underline style (0 none, 1 single, 2 double, 3 curly, 4 dotted, 5 dashed) sits above UL_SHIFT. */
export const CELL = { BOLD: 1, ITALIC: 2, FAINT: 4, INVERSE: 8, INVISIBLE: 16, STRIKE: 32, OVERLINE: 64, WIDE: 128, SPACER: 256, LINK: 512, UL_SHIFT: 12 };
export const CURSOR_SHAPES = ["bar", "block", "underline", "hollow"];

const utf8 = new TextEncoder(), text = new TextDecoder();

/** The loaded module: one instance serves every terminal on the page. */
class Lib {
  constructor(instance) {
    this.x = instance.exports;
    const at = this.x.ghostty_type_json();
    const bytes = new Uint8Array(this.x.memory.buffer, at);
    this.meta = JSON.parse(text.decode(bytes.subarray(0, bytes.indexOf(0))));
    this.types = this.meta.types;
    if (this.meta.abi.pointer_size !== 4) throw new Error("ghostty-vt.wasm is not a 32-bit build");
    this.engines = new Map(); // userdata -> Engine, for the callbacks
    this.nextId = 1;

    this.OK = this.E("GhosttyResult", "SUCCESS");
    this.KEY = this.types.GhosttyKey.values;
    this.TO = this.types.GhosttyTerminalOption.values;
    this.TD = this.types.GhosttyTerminalData.values;
    this.RD = this.types.GhosttyRenderStateData.values;
    this.RR = this.types.GhosttyRenderStateRowData.values;
    this.RC = this.types.GhosttyRenderStateRowCellsData.values;

    // Scratch memory, shared by all terminals: nothing here survives a call.
    this.slot = this.x.ghostty_wasm_alloc_opaque();
    this.out = this.alloc(64); // out-parameters
    this.st = this.alloc(256); // one struct at a time
    this.st2 = this.alloc(64); // a second one, for calls that take two
    this.buf = this.alloc(4096); // encoder output, small strings
    this.colors = this.alloc(this.size("GhosttyRenderStateColors"));
    this.inPtr = 0;
    this.inCap = 0;

    // How a cell is packed into its 64 bits.
    const cell = this.types.GhosttyCell.bits;
    const bits = ({ lsb, width }) => {
      const mask = width >= 32 ? 0xffffffff : (1 << width) - 1;
      if (lsb + width <= 32) return (lo) => (lo >>> lsb) & mask;
      if (lsb >= 32) return (lo, hi) => (hi >>> (lsb - 32)) & mask;
      return (lo, hi) => ((lo >>> lsb) | (hi << (32 - lsb))) & mask;
    };
    this.cell = {
      tag: bits(cell.content_tag), content: bits(cell.content), style: bits(cell.style_id), wide: bits(cell.wide), link: bits(cell.hyperlink),
      TAG: this.types.GhosttyCellContentTag.values, WIDE: this.types.GhosttyCellWide.values,
      codepointMask: (1 << cell.content.arms.CODEPOINT.bits.codepoint.width) - 1,
    };

    // Callbacks from the engine. A JavaScript function has to be wrapped in a tiny wasm module
    // before it can go into the engine's function table.
    this.fn = {
      writePty: this.callback(4, false, (_t, id, data, len) => {
        if (data && len) this.engines.get(id)?.replies.push(new Uint8Array(this.x.memory.buffer, data, len).slice());
      }),
      renderHold: this.callback(3, false, (_t, id, held) => this.engines.get(id)?.hold(Boolean(held))),
      size: this.callback(3, true, (_t, id, out) => (this.engines.get(id)?.reportSize(out) ? 1 : 0)),
      clipboardWrite: this.callback(3, false, (_t, id, request) => this.engines.get(id)?.clipboardWrite(request)),
    };
  }

  // --- memory ---------------------------------------------------------------------------------
  // Any call may grow the wasm memory, which replaces its ArrayBuffer: views are re-made then.
  #views() {
    const buffer = this.x.memory.buffer;
    if (buffer !== this.buffer) {
      this.buffer = buffer;
      this.dataView = new DataView(buffer);
      this.bytes = new Uint8Array(buffer);
      this.words = new Uint32Array(buffer);
    }
  }
  get dv() { this.#views(); return this.dataView; }
  get u8() { this.#views(); return this.bytes; }
  get u32() { this.#views(); return this.words; }

  alloc(n) {
    const ptr = this.x.ghostty_wasm_alloc(n);
    if (!ptr) throw new Error("terminal engine: out of memory");
    this.u8.fill(0, ptr, ptr + n);
    return ptr;
  }

  /** Copies bytes into the engine's input buffer and returns where they are. */
  input(bytes) {
    if (bytes.length > this.inCap) {
      if (this.inPtr) this.x.ghostty_wasm_free(this.inPtr, this.inCap);
      this.inCap = Math.max(65536, bytes.length * 2);
      this.inPtr = this.alloc(this.inCap);
    }
    this.u8.set(bytes, this.inPtr);
    return this.inPtr;
  }

  // --- layouts ----------------------------------------------------------------------------------
  E(type, name) {
    const value = this.types[type]?.values?.[name];
    if (value === undefined) throw new Error(`terminal engine: ${type}.${name} is not in this build`);
    return value;
  }
  size(type) { return this.types[type].size; }
  off(type, field) {
    const f = this.types[type]?.fields?.[field];
    if (!f) throw new Error(`terminal engine: ${type}.${field} is not in this build`);
    return f.offset;
  }
  /** Zeroes `ptr` for a struct of this type and fills in its `size` field if it has one. */
  struct(ptr, type) {
    const size = this.size(type);
    this.u8.fill(0, ptr, ptr + size);
    if (this.types[type].fields.size) this.dv.setUint32(ptr + this.off(type, "size"), size, true);
    return ptr;
  }

  /** A new opaque handle from one of the `*_new(allocator, out, ...)` constructors. */
  make(name, ...args) {
    const result = this.x[name](0, this.slot, ...args);
    if (result !== this.OK) throw new Error(`terminal engine: ${name} failed (${result})`);
    return this.x.ghostty_wasm_take_opaque(this.slot);
  }

  /** Puts a JavaScript function into the engine's function table; returns its index (a C function pointer). */
  callback(params, returns, fn) {
    const type = [0x60, params, ...new Array(params).fill(0x7f), ...(returns ? [0x01, 0x7f] : [0x00])];
    const module = new WebAssembly.Module(new Uint8Array([
      0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      0x01, type.length + 1, 0x01, ...type, // one function type
      0x02, 0x07, 0x01, 0x01, 0x65, 0x01, 0x66, 0x00, 0x00, // import "e" "f" with that type
      0x07, 0x05, 0x01, 0x01, 0x66, 0x00, 0x00, // and export it again
    ]));
    const wrapped = new WebAssembly.Instance(module, { e: { f: fn } }).exports.f;
    const table = this.x.__indirect_function_table;
    const index = table.grow(1);
    table.set(index, wrapped);
    return index;
  }

  rgb(ptr) {
    const b = this.u8;
    return (b[ptr] << 16) | (b[ptr + 1] << 8) | b[ptr + 2];
  }
  putRgb(ptr, color) {
    const b = this.u8;
    b[ptr] = color >> 16; b[ptr + 1] = (color >> 8) & 255; b[ptr + 2] = color & 255;
  }
}

let lib = null;
/** Loads ghostty-vt.wasm once. `source` may be the bytes themselves (tests in Node). */
export async function loadEngine(source = new URL("./ghostty-vt.wasm", import.meta.url)) {
  if (!lib) {
    lib = (async () => {
      const bytes = source instanceof ArrayBuffer || ArrayBuffer.isView(source) ? source : await (await fetch(source)).arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      return new Lib(instance);
    })();
    lib.catch(() => { lib = null; });
  }
  return lib;
}

/** "KeyA", "Digit1", "ArrowLeft", "NumpadEnter" (KeyboardEvent.code) to the engine's key; 0 when it has none. */
export function keyFromCode(l, code) {
  if (!code) return 0;
  const name = /^Key[A-Z]$/.test(code) ? code.slice(3)
    : /^F\d+$/.test(code) ? code
    : code.replace(/([a-z])([A-Z0-9])/g, "$1_$2").toUpperCase();
  return l.KEY[name] ?? 0;
}

const hex = (color) => `#${color.toString(16).padStart(6, "0")}`;
const parseHex = (s) => parseInt(s.slice(1), 16);

/** One terminal: screen state, render state and encoders. */
export class Engine {
  /** @param options { cols, rows, cellWidth, cellHeight } in device pixels; `onReply(bytes)` gets the engine's own answers to the program. */
  static async create(options) {
    return new Engine(await loadEngine(options.wasm), options);
  }

  constructor(l, { cols, rows, cellWidth = 0, cellHeight = 0, onReply = null }) {
    this.l = l;
    const x = l.x;
    this.id = l.nextId++;
    this.cols = Math.max(1, cols);
    this.rows = Math.max(1, rows);
    this.cell = [cellWidth, cellHeight];
    this.onReply = onReply;
    this.replies = [];
    this.heldSince = null;
    this.seen = new Map(); // row id -> the row as last read
    this.frameRows = [];
    this.colorBytes = null;
    this.palette = new Int32Array(256);
    this.colorsNow = null;
    this.lastMouseReport = "";
    this.optionAsAlt = true;
    this.clipboard = null; // text a program put on the clipboard and nobody has taken yet

    this.term = l.make("ghostty_terminal_new", this.cols, this.rows);
    l.engines.set(this.id, this);
    // On from the start, as in Ghostty and Herdr: a variation selector makes ✍️ two cells wide.
    this.#setMode(GRAPHEME_CLUSTER, true, l.TO.MODE_DEFAULT);
    this.state = l.make("ghostty_render_state_new");
    this.rowIt = l.make("ghostty_render_state_row_iterator_new");
    this.rowCells = l.make("ghostty_render_state_row_cells_new");
    this.keys = l.make("ghostty_key_encoder_new");
    this.keyEvent = l.make("ghostty_key_event_new");
    this.mouse = l.make("ghostty_mouse_encoder_new");
    this.mouseEvent = l.make("ghostty_mouse_event_new");
    this.gesture = l.make("ghostty_selection_gesture_new");
    const GE = l.types.GhosttySelectionGestureEventType.values;
    this.gestureEvents = {
      press: l.make("ghostty_selection_gesture_event_new", GE.PRESS),
      drag: l.make("ghostty_selection_gesture_event_new", GE.DRAG),
      release: l.make("ghostty_selection_gesture_event_new", GE.RELEASE),
    };
    // The iterator and the cells are filled in through a pointer to their handle.
    this.handles = l.alloc(8);
    l.dv.setUint32(this.handles, this.rowIt, true);
    l.dv.setUint32(this.handles + 4, this.rowCells, true);

    x.ghostty_terminal_set(this.term, l.TO.USERDATA, this.id);
    x.ghostty_terminal_set(this.term, l.TO.RENDER_HOLD, l.fn.renderHold);
    x.ghostty_terminal_set(this.term, l.TO.SIZE, l.fn.size);
    x.ghostty_terminal_set(this.term, l.TO.WRITE_PTY, l.fn.writePty);
    // Programs may write the clipboard (OSC 52: how Claude Code copies what is selected in it) and never read it, as in Herdr.
    x.ghostty_terminal_set(this.term, l.TO.CLIPBOARD_WRITE, l.fn.clipboardWrite);
    l.dv.setUint32(l.out, MAX_CLIPBOARD_BYTES, true);
    x.ghostty_terminal_set(this.term, l.TO.CLIPBOARD_WRITE_MAX_BYTES, l.out);
    l.dv.setUint32(l.out, SCROLLBACK_MAX_BYTES, true);
    x.ghostty_terminal_set(this.term, l.TO.SCROLLBACK_MAX_BYTES, l.out);
    l.dv.setUint32(l.out, SCROLLBACK_MAX_LINES, true);
    x.ghostty_terminal_set(this.term, l.TO.SCROLLBACK_MAX_LINES, l.out);
    if (cellWidth && cellHeight) x.ghostty_terminal_resize(this.term, this.cols, this.rows, cellWidth, cellHeight);

    this.#capture();
    this.#readColors();
    this.basePalette = this.palette.slice();
  }

  free() {
    const { x } = this.l;
    if (!this.term) return;
    this.l.engines.delete(this.id);
    if (this.search) x.ghostty_search_free(this.search);
    for (const event of Object.values(this.gestureEvents)) x.ghostty_selection_gesture_event_free(event);
    x.ghostty_selection_gesture_free(this.gesture, this.term);
    x.ghostty_mouse_event_free(this.mouseEvent);
    x.ghostty_mouse_encoder_free(this.mouse);
    x.ghostty_key_event_free(this.keyEvent);
    x.ghostty_key_encoder_free(this.keys);
    x.ghostty_render_state_row_cells_free(this.rowCells);
    x.ghostty_render_state_row_iterator_free(this.rowIt);
    x.ghostty_render_state_free(this.state);
    x.ghostty_terminal_free(this.term);
    x.ghostty_wasm_free(this.handles, 8);
    this.term = 0;
  }

  // --- bytes in -----------------------------------------------------------------------------------
  /** Feeds the program's output to the engine. Its answers to queries come out of `onReply`. */
  write(bytes) {
    if (!this.term || !bytes.length) return;
    this.l.x.ghostty_terminal_vt_write(this.term, this.l.input(bytes), bytes.length);
    this.#flushReplies();
  }

  #flushReplies() {
    if (!this.replies.length) return;
    const replies = this.replies;
    this.replies = [];
    if (this.onReply) for (const reply of replies) this.onReply(reply);
  }

  /**
   * Called by the engine when the program writes the clipboard. Only plain text for the
   * standard clipboard is taken, and only the last write of a batch counts, as in Herdr (src/vt.rs).
   */
  clipboardWrite(request) {
    const l = this.l, T = "GhosttyClipboardWrite", C = "GhosttyClipboardContent";
    let dv = l.dv;
    if (dv.getUint32(request + l.off(T, "size"), true) < l.size(T)) return;
    if (dv.getInt32(request + l.off(T, "location"), true) !== l.E("GhosttyClipboardLocation", "STANDARD")) return;
    const count = dv.getUint32(request + l.off(T, "contents_len"), true), contents = dv.getUint32(request + l.off(T, "contents"), true);
    let value = "";
    if (count !== 0) {
      if (count !== 1 || !contents) return;
      const mime = contents + l.off(C, "mime"), data = contents + l.off(C, "data");
      const mimeAt = dv.getUint32(mime, true), mimeLen = dv.getUint32(mime + 4, true), dataAt = dv.getUint32(data, true), dataLen = dv.getUint32(data + 4, true);
      if (!mimeAt || dataLen > MAX_CLIPBOARD_BYTES || (dataLen && !dataAt)) return;
      if (text.decode(l.u8.subarray(mimeAt, mimeAt + mimeLen)) !== "text/plain") return;
      try {
        value = new TextDecoder("utf-8", { fatal: true }).decode(l.u8.slice(dataAt, dataAt + dataLen));
      } catch {
        return; // not text
      }
    }
    this.clipboard = value;
    const reply = dv.getUint32(request + l.off(T, "reply"), true);
    if (reply) {
      const R = "GhosttyClipboardWriteReply", at = l.alloc(l.size(R));
      l.struct(at, R);
      l.dv.setInt32(at + l.off(R, "result"), l.E("GhosttyClipboardWriteResult", "SUCCESS"), true);
      l.x.__indirect_function_table.get(reply)(request, at);
      l.x.ghostty_wasm_free(at, l.size(R));
    }
  }

  /** What a program put on the clipboard since the last call, or null. */
  takeClipboard() {
    const value = this.clipboard;
    this.clipboard = null;
    return value;
  }

  // --- size and colours -----------------------------------------------------------------------------
  /** Cells are in device pixels: programs that ask get the real size. */
  resize(cols, rows, cellWidth = this.cell[0], cellHeight = this.cell[1]) {
    if (!this.term || cols < 1 || rows < 1) return;
    this.cols = cols;
    this.rows = rows;
    this.cell = [cellWidth, cellHeight];
    this.l.x.ghostty_terminal_resize(this.term, cols, rows, Math.max(1, cellWidth), Math.max(1, cellHeight));
    this.seen.clear();
    this.#flushReplies();
  }

  reportSize(out) {
    if (!this.cell[0] || !this.cell[1]) return false;
    const l = this.l, T = "GhosttySizeReportSize", dv = l.dv;
    dv.setUint16(out + l.off(T, "rows"), this.rows, true);
    dv.setUint16(out + l.off(T, "columns"), this.cols, true);
    dv.setUint32(out + l.off(T, "cell_width"), this.cell[0], true);
    dv.setUint32(out + l.off(T, "cell_height"), this.cell[1], true);
    return true;
  }

  /** The person's theme: default colours and the first 16 of the palette, as "#rrggbb". */
  setTheme({ foreground, background, cursor, palette = [] }) {
    const l = this.l, x = l.x;
    const set = (option, color) => {
      l.putRgb(l.out, parseHex(color));
      x.ghostty_terminal_set(this.term, option, l.out);
    };
    set(l.TO.COLOR_FOREGROUND, foreground);
    set(l.TO.COLOR_BACKGROUND, background);
    set(l.TO.COLOR_CURSOR, cursor ?? foreground);
    const all = this.basePalette.slice();
    palette.slice(0, 16).forEach((color, i) => { all[i] = parseHex(color); });
    const at = l.alloc(768);
    for (let i = 0; i < 256; i++) l.putRgb(at + i * 3, all[i]);
    x.ghostty_terminal_set(this.term, l.TO.COLOR_PALETTE, at);
    x.ghostty_wasm_free(at, 768);
  }

  // --- what the program asked for --------------------------------------------------------------------
  #setMode(mode, value, option = this.l.TO.MODE) {
    const l = this.l, T = "GhosttyTerminalModeConfig";
    l.struct(l.st, T);
    l.dv.setUint16(l.st + l.off(T, "mode"), mode, true);
    l.u8[l.st + l.off(T, "value")] = value ? 1 : 0;
    l.x.ghostty_terminal_set(this.term, option, l.st);
  }
  mode(mode) {
    const l = this.l, T = "GhosttyTerminalModeConfig";
    l.struct(l.st, T);
    l.dv.setUint16(l.st + l.off(T, "mode"), mode, true);
    l.x.ghostty_terminal_get(this.term, l.TD.MODE, l.st);
    return l.u8[l.st + l.off(T, "value")] !== 0;
  }
  #bool(data) {
    const l = this.l;
    l.u8[l.out] = 0;
    l.x.ghostty_terminal_get(this.term, data, l.out);
    return l.u8[l.out] !== 0;
  }
  /** True while the program wants mouse reports (a full-screen Claude Code does). */
  get mouseTracking() { return this.#bool(this.l.TD.MOUSE_TRACKING); }
  get altScreen() {
    const l = this.l;
    l.dv.setInt32(l.out, 0, true);
    l.x.ghostty_terminal_get(this.term, l.TD.ACTIVE_SCREEN, l.out);
    return l.dv.getInt32(l.out, true) === l.E("GhosttyTerminalScreen", "ALTERNATE");
  }
  get bracketedPaste() { return this.mode(BRACKETED_PASTE); }
  get focusEvents() { return this.mode(FOCUS_EVENTS); }
  get kittyKeyboardFlags() {
    const l = this.l;
    l.u8[l.out] = 0;
    l.x.ghostty_terminal_get(this.term, l.TD.KITTY_KEYBOARD_FLAGS, l.out);
    return l.u8[l.out];
  }
  get title() {
    const l = this.l;
    l.dv.setUint32(l.out, 0, true);
    l.dv.setUint32(l.out + 4, 0, true);
    l.x.ghostty_terminal_get(this.term, l.TD.TITLE, l.out);
    const ptr = l.dv.getUint32(l.out, true), len = l.dv.getUint32(l.out + 4, true);
    return ptr && len ? text.decode(l.u8.subarray(ptr, ptr + len)) : "";
  }

  // --- scrollback -----------------------------------------------------------------------------------
  #scroll(tag, delta = 0) {
    const l = this.l, T = "GhosttyTerminalScrollViewport";
    l.struct(l.st, T);
    l.dv.setInt32(l.st + l.off(T, "tag"), l.E("GhosttyTerminalScrollViewportTag", tag), true);
    l.dv.setInt32(l.st + l.off(T, "value"), delta, true);
    l.x.ghostty_terminal_scroll_viewport(this.term, l.st);
  }
  /** Moves the view through the engine's own scrollback; negative is up (older). */
  scroll(rows) { this.#scroll("DELTA", rows); }
  scrollToBottom() { this.#scroll("BOTTOM"); }
  scrollToRow(row) { this.#scroll("ROW", row); }
  /** { total, offset, len } in rows: what a scrollbar needs. */
  get scrollbar() {
    const l = this.l, T = "GhosttyTerminalScrollbar";
    l.struct(l.st, T);
    l.x.ghostty_terminal_get(this.term, l.TD.SCROLLBAR, l.st);
    const n = (field) => Number(l.dv.getBigUint64(l.st + l.off(T, field), true));
    return { total: n("total"), offset: n("offset"), len: n("len") };
  }

  // --- the screen, for drawing -----------------------------------------------------------------------
  hold(held) {
    // Synchronized output: keep the last finished frame on screen while the program draws.
    if (held) {
      this.#capture();
      this.heldSince = performance.now();
    } else {
      this.heldSince = null;
    }
  }

  #capture() {
    this.l.x.ghostty_render_state_update(this.state, this.term);
  }

  #readColors() {
    const l = this.l, T = "GhosttyRenderStateColors";
    const size = l.size(T);
    l.struct(l.colors, T);
    l.x.ghostty_render_state_get(this.state, l.RD.COLORS, l.colors);
    const now = l.u8.subarray(l.colors, l.colors + size);
    if (this.colorBytes && now.every((b, i) => b === this.colorBytes[i])) return false;
    this.colorBytes = now.slice();
    const palette = l.colors + l.off(T, "palette");
    for (let i = 0; i < 256; i++) this.palette[i] = l.rgb(palette + i * 3);
    const foreground = l.rgb(l.colors + l.off(T, "foreground"));
    this.colorsNow = {
      foreground,
      background: l.rgb(l.colors + l.off(T, "background")),
      cursor: l.u8[l.colors + l.off(T, "cursor_has_value")] ? l.rgb(l.colors + l.off(T, "cursor")) : foreground,
    };
    return true;
  }

  /**
   * The screen as it should be drawn now: `rows[y]` holds a row's cells, and a row that did not
   * change is the same object as last time, so a renderer redraws only rows whose object is new.
   * Colours are 0xRRGGBB, or -1 for "the default".
   */
  frame() {
    const l = this.l, x = l.x;
    if (this.heldSince !== null && performance.now() - this.heldSince >= MAX_HOLD_MS) {
      this.#setMode(SYNC_OUTPUT, false);
      this.heldSince = null;
    }
    if (this.heldSince === null) this.#capture();

    // New colours do not mark rows as changed, and neither does a new width.
    let all = this.#readColors();
    l.dv.setInt32(l.out, 0, true);
    x.ghostty_render_state_get(this.state, l.RD.DIRTY, l.out);
    if (l.dv.getInt32(l.out, true) === l.E("GhosttyRenderStateDirty", "FULL")) all = true;
    l.dv.setUint16(l.out, 0, true);
    x.ghostty_render_state_get(this.state, l.RD.COLS, l.out);
    const cols = l.dv.getUint16(l.out, true);
    if (cols !== this.frameCols) all = true;
    this.frameCols = cols;

    const seen = new Map(), rows = [];
    const S = "GhosttyRenderStateRowSelection", sx = l.off(S, "start_x"), ex = l.off(S, "end_x");
    x.ghostty_render_state_get(this.state, l.RD.ROW_ITERATOR, this.handles);
    while (x.ghostty_render_state_row_iterator_next(this.rowIt)) {
      l.struct(l.st, S);
      const selected = x.ghostty_render_state_row_get(this.rowIt, l.RR.SELECTION, l.st) === l.OK;
      const sel = selected ? [l.dv.getUint16(l.st + sx, true), l.dv.getUint16(l.st + ex, true)] : null;
      const known = x.ghostty_render_state_row_get(this.rowIt, l.RR.ID, l.out) === l.OK;
      const w = l.u32, at = l.out >>> 2;
      const id = known ? `${w[at]}.${w[at + 1]}.${w[at + 2]}.${w[at + 3]}` : null;
      let dirty = true;
      if (!all) {
        l.u8[l.out] = 1;
        x.ghostty_render_state_row_get(this.rowIt, l.RR.DIRTY, l.out);
        dirty = l.u8[l.out] !== 0;
      }
      const old = !dirty && id ? this.seen.get(id) : null;
      const row = old && old.sel?.[0] === sel?.[0] && old.sel?.[1] === sel?.[1] ? old : this.#readRow(cols, sel);
      if (id) seen.set(id, row);
      rows.push(row);
    }
    this.seen = seen;
    this.frameRows = rows;

    const C = "GhosttyRenderStateCursor";
    l.struct(l.st, C);
    x.ghostty_render_state_get(this.state, l.RD.CURSOR, l.st);
    const flag = (field) => l.u8[l.st + l.off(C, field)] !== 0;
    let cursor = null;
    if (flag("visible") && flag("viewport_has_value")) {
      const cx = l.dv.getUint16(l.st + l.off(C, "viewport_x"), true);
      cursor = {
        x: flag("wide_tail") ? Math.max(0, cx - 1) : cx,
        y: l.dv.getUint16(l.st + l.off(C, "viewport_y"), true),
        shape: CURSOR_SHAPES[l.dv.getInt32(l.st + l.off(C, "visual_style"), true)] ?? "block",
        blinking: flag("blinking"),
        color: this.colorsNow.cursor,
      };
    }
    x.ghostty_render_state_clean(this.state);
    return { cols, rows, cursor, colors: this.colorsNow };
  }

  #readRow(cols, sel) {
    const l = this.l, x = l.x, c = l.cell;
    const row = {
      text: new Array(cols).fill(""), fg: new Int32Array(cols).fill(-1), bg: new Int32Array(cols).fill(-1),
      flags: new Uint16Array(cols), ul: new Int32Array(cols).fill(-1), sel,
    };
    x.ghostty_render_state_row_get(this.rowIt, l.RR.CELLS_RAW, l.out);
    const ptr = l.dv.getUint32(l.out, true), len = Math.min(cols, l.dv.getUint32(l.out + 4, true));
    if (!ptr) return row;
    const base = ptr >>> 2;
    let styles = null; // style id -> what it means; ids are only stable within one row
    let cellsReady = false;
    const selectCell = (i) => {
      if (!cellsReady) {
        x.ghostty_render_state_row_get(this.rowIt, l.RR.CELLS, this.handles + 4);
        cellsReady = true;
      }
      x.ghostty_render_state_row_cells_select(this.rowCells, i);
    };
    for (let i = 0; i < len; i++) {
      const lo = l.u32[base + 2 * i], hi = l.u32[base + 2 * i + 1];
      if (lo === 0 && hi === 0) continue; // an empty cell in the default style
      const tag = c.tag(lo, hi), content = c.content(lo, hi), wide = c.wide(lo, hi);
      let flags = 0;
      if (wide === c.WIDE.WIDE) flags |= CELL.WIDE;
      else if (wide !== c.WIDE.NARROW) flags |= CELL.SPACER;
      if (c.link(lo, hi)) flags |= CELL.LINK;

      const styleId = c.style(lo, hi);
      if (styleId !== 0) {
        let style = styles?.get(styleId);
        if (!style) {
          selectCell(i);
          style = this.#readStyle();
          (styles ??= new Map()).set(styleId, style);
        }
        flags |= style.flags;
        row.fg[i] = style.fg;
        row.bg[i] = style.bg;
        row.ul[i] = style.ul;
      }

      if (tag === c.TAG.CODEPOINT) {
        const cp = content & c.codepointMask;
        if (cp) row.text[i] = String.fromCodePoint(cp);
      } else if (tag === c.TAG.CODEPOINT_GRAPHEME) {
        selectCell(i);
        l.dv.setUint32(l.out, 0, true);
        x.ghostty_render_state_row_cells_get(this.rowCells, l.RC.GRAPHEMES_LEN, l.out);
        const n = Math.min(64, l.dv.getUint32(l.out, true));
        if (n) {
          x.ghostty_render_state_row_cells_get(this.rowCells, l.RC.GRAPHEMES_BUF, l.buf);
          row.text[i] = String.fromCodePoint(...l.u32.subarray(l.buf >>> 2, (l.buf >>> 2) + n));
        }
      } else if (tag === c.TAG.BG_COLOR_PALETTE) {
        row.bg[i] = this.palette[content & 255];
      } else if (tag === c.TAG.BG_COLOR_RGB) {
        row.bg[i] = ((content & 255) << 16) | (content & 0xff00) | ((content >> 16) & 255);
      }
      if (flags & (CELL.SPACER | CELL.INVISIBLE)) row.text[i] = "";
      // A kitty image placeholder: nothing to draw here (images are not drawn in Hotdesk).
      else if (row.text[i].codePointAt(0) === 0x10eeee) { row.text[i] = ""; flags &= ~(CELL.STRIKE | (7 << CELL.UL_SHIFT)); }
      row.flags[i] = flags;
    }
    return row;
  }

  #readStyle() {
    const l = this.l, T = "GhosttyStyle", ST = l.types.GhosttyStyleColorTag.values;
    l.struct(l.st, T);
    l.x.ghostty_render_state_row_cells_get(this.rowCells, l.RC.STYLE, l.st);
    const tagAt = l.off("GhosttyStyleColor", "tag"), valueAt = l.off("GhosttyStyleColor", "value");
    const color = (field) => {
      const at = l.st + l.off(T, field), tag = l.dv.getInt32(at + tagAt, true);
      return tag === ST.PALETTE ? this.palette[l.u8[at + valueAt]] : tag === ST.RGB ? l.rgb(at + valueAt) : -1;
    };
    const on = (field) => l.u8[l.st + l.off(T, field)] !== 0;
    let flags = Math.min(5, Math.max(0, l.dv.getInt32(l.st + l.off(T, "underline"), true))) << CELL.UL_SHIFT;
    if (on("bold")) flags |= CELL.BOLD;
    if (on("italic")) flags |= CELL.ITALIC;
    if (on("faint")) flags |= CELL.FAINT;
    if (on("inverse")) flags |= CELL.INVERSE;
    if (on("invisible")) flags |= CELL.INVISIBLE;
    if (on("strikethrough")) flags |= CELL.STRIKE;
    if (on("overline")) flags |= CELL.OVERLINE;
    return { flags, fg: color("fg_color"), bg: color("bg_color"), ul: color("underline_color") };
  }

  /** The visible screen as text, one line per row, trailing blanks removed. */
  screenText() {
    return this.frame().rows.map((row) => rowText(row).replace(/\s+$/, "")).join("\n");
  }

  // --- input out: keys --------------------------------------------------------------------------------
  /**
   * One key press as the bytes the program expects in its current keyboard mode.
   * `key` is an engine key (keyFromCode), `text` what the key types, `consumed` the modifiers
   * that went into making that text, `unshifted` the character on the key without Shift.
   */
  encodeKey({ key, mods = 0, consumed = 0, text: typed = "", unshifted = 0, repeat = false }) {
    const l = this.l, x = l.x, e = this.keyEvent;
    x.ghostty_key_encoder_setopt_from_terminal(this.keys, this.term);
    l.dv.setInt32(l.out, l.E("GhosttyOptionAsAlt", this.optionAsAlt ? "TRUE" : "FALSE"), true);
    x.ghostty_key_encoder_setopt(this.keys, l.E("GhosttyKeyEncoderOption", "MACOS_OPTION_AS_ALT"), l.out);
    x.ghostty_key_event_set_action(e, l.E("GhosttyKeyAction", repeat ? "REPEAT" : "PRESS"));
    x.ghostty_key_event_set_key(e, key);
    x.ghostty_key_event_set_mods(e, mods);
    // eslint-disable-next-line no-control-regex
    const printable = typed !== "" && !/[\x00-\x1f\x7f]/.test(typed);
    x.ghostty_key_event_set_consumed_mods(e, printable ? consumed : 0);
    if (printable) {
      const bytes = utf8.encode(typed);
      l.u8.set(bytes, l.buf + 2048);
      x.ghostty_key_event_set_utf8(e, l.buf + 2048, bytes.length);
    } else {
      x.ghostty_key_event_set_utf8(e, 0, 0);
    }
    x.ghostty_key_event_set_unshifted_codepoint(e, unshifted);
    const result = x.ghostty_key_encoder_encode(this.keys, e, l.buf, 1024, l.out);
    // The event only borrows the text: do not leave it pointing at scratch memory.
    x.ghostty_key_event_set_utf8(e, 0, 0);
    if (result !== l.OK) return new Uint8Array(0);
    return l.u8.slice(l.buf, l.buf + l.dv.getUint32(l.out, true));
  }

  // --- input out: mouse ----------------------------------------------------------------------------------
  /**
   * A mouse event as a report for a program that tracks the mouse; empty when it wants none.
   * `x`, `y` and the cell size are in the same unit (device pixels). Buttons: 1 left, 2 right,
   * 3 middle, 4/5 wheel up/down, 6/7 wheel left/right; null for plain motion.
   */
  encodeMouse({ action, button = null, mods = 0, x: px, y: py, anyPressed = false }, { cellWidth, cellHeight }) {
    const l = this.l, x = l.x, e = this.mouseEvent, A = l.types.GhosttyMouseAction.values;
    // The engine takes whole-pixel cells. Rounding the cell alone lets the reported column run
    // ahead of the pointer, so the position is moved into a grid of whole cells (as Herdr does).
    const cw = Math.max(1, Math.round(cellWidth)), ch = Math.max(1, Math.round(cellHeight));
    const mx = (px / Math.max(1, cellWidth)) * cw, my = (py / Math.max(1, cellHeight)) * ch;
    x.ghostty_mouse_encoder_setopt_from_terminal(this.mouse, this.term);
    const T = "GhosttyMouseEncoderSize";
    l.struct(l.st, T);
    l.dv.setUint32(l.st + l.off(T, "screen_width"), this.cols * cw, true);
    l.dv.setUint32(l.st + l.off(T, "screen_height"), this.rows * ch, true);
    l.dv.setUint32(l.st + l.off(T, "cell_width"), cw, true);
    l.dv.setUint32(l.st + l.off(T, "cell_height"), ch, true);
    const O = l.types.GhosttyMouseEncoderOption.values;
    x.ghostty_mouse_encoder_setopt(this.mouse, O.SIZE, l.st);
    l.u8[l.out] = anyPressed ? 1 : 0;
    x.ghostty_mouse_encoder_setopt(this.mouse, O.ANY_BUTTON_PRESSED, l.out);
    const act = action === "press" ? A.PRESS : action === "release" ? A.RELEASE : A.MOTION;
    x.ghostty_mouse_event_set_action(e, act);
    if (button === null) x.ghostty_mouse_event_clear_button(e);
    else x.ghostty_mouse_event_set_button(e, button);
    x.ghostty_mouse_event_set_mods(e, mods & (MODS.shift | MODS.ctrl | MODS.alt));
    l.dv.setFloat32(l.st2, mx, true);
    l.dv.setFloat32(l.st2 + 4, my, true);
    x.ghostty_mouse_event_set_position(e, l.st2);
    const encode = () => {
      l.dv.setUint32(l.out, 0, true);
      if (x.ghostty_mouse_encoder_encode(this.mouse, e, l.buf, 256, l.out) !== l.OK) return "";
      return String.fromCharCode(...l.u8.subarray(l.buf, l.buf + l.dv.getUint32(l.out, true)));
    };
    const report = encode();
    if (!report) return new Uint8Array(0);
    // Setting the options again resets the encoder's own memory of the last cell: repeated
    // motion inside one cell is dropped here instead.
    if (act === A.MOTION && report === this.lastMouseReport) return new Uint8Array(0);
    if (act === A.MOTION) {
      this.lastMouseReport = report;
    } else {
      // Remember what motion at this spot would look like, so a click is not followed by a drag in the same cell.
      x.ghostty_mouse_event_set_action(e, A.MOTION);
      if (act === A.RELEASE) x.ghostty_mouse_event_clear_button(e);
      this.lastMouseReport = encode();
    }
    return Uint8Array.from(report, (ch1) => ch1.charCodeAt(0));
  }

  // --- input out: paste and focus -----------------------------------------------------------------------
  /** Pasted text as the program should receive it: bracketed when it asked for that, unsafe control bytes removed. */
  encodePaste(pasted) {
    const l = this.l, x = l.x;
    const bytes = utf8.encode(pasted);
    if (!bytes.length) return bytes;
    const cap = bytes.length + 16;
    const data = l.alloc(bytes.length), out = l.alloc(cap);
    l.u8.set(bytes, data);
    const result = x.ghostty_paste_encode(data, bytes.length, this.bracketedPaste ? 1 : 0, out, cap, l.out);
    const encoded = result === l.OK ? l.u8.slice(out, out + l.dv.getUint32(l.out, true)) : new Uint8Array(0);
    x.ghostty_wasm_free(data, bytes.length);
    x.ghostty_wasm_free(out, cap);
    return encoded;
  }

  /**
   * A focus-in or focus-out report, when the program asked for them. Not used with herdr-core:
   * the core writes these itself when a viewer says it gained or lost the keyboard.
   */
  encodeFocus(gained) {
    const l = this.l;
    if (!this.focusEvents) return new Uint8Array(0);
    const event = l.E("GhosttyFocusEvent", gained ? "GAINED" : "LOST");
    if (l.x.ghostty_focus_encode(event, l.buf, 64, l.out) !== l.OK) return new Uint8Array(0);
    return l.u8.slice(l.buf, l.buf + l.dv.getUint32(l.out, true));
  }

  // --- selection -------------------------------------------------------------------------------------------
  /**
   * A grid reference for a cell, written to `at`; false when there is none. The cell is one of
   * the visible screen, or with `tag` "SCREEN" one of everything the engine holds, where row 0
   * is the oldest row of the scrollback.
   */
  #ref(col, row, at, tag = "VIEWPORT") {
    const l = this.l, P = "GhosttyPoint", C = "GhosttyPointCoordinate";
    l.struct(l.st2, P);
    l.dv.setInt32(l.st2 + l.off(P, "tag"), l.E("GhosttyPointTag", tag), true);
    const value = l.st2 + l.off(P, "value");
    l.dv.setUint16(value + l.off(C, "x"), Math.min(this.cols - 1, Math.max(0, col)), true);
    l.dv.setUint32(value + l.off(C, "y"), tag === "VIEWPORT" ? Math.min(this.rows - 1, Math.max(0, row)) : row, true);
    l.struct(at, "GhosttyGridRef");
    return l.x.ghostty_terminal_grid_ref(this.term, l.st2, at) === l.OK;
  }

  /**
   * One step of selecting with the mouse: "press", "drag" or "release" at a cell, with the
   * pointer's position in CSS pixels inside the grid. The engine works out single, double
   * (word) and triple (line) clicks from the times of the presses.
   */
  select(step, col, row, px, py, cellWidth, height) {
    const l = this.l, x = l.x, e = this.gestureEvents[step];
    const O = l.types.GhosttySelectionGestureEventOption.values;
    const ref = l.st + 64;
    if (!this.#ref(col, row, ref)) return;
    x.ghostty_selection_gesture_event_set(e, O.REF, ref);
    l.dv.setFloat64(l.out, px * SUBPIXEL, true);
    l.dv.setFloat64(l.out + 8, py * SUBPIXEL, true);
    x.ghostty_selection_gesture_event_set(e, O.POSITION, l.out);
    if (step === "press") {
      l.dv.setBigUint64(l.out, BigInt(Math.round(performance.now() * 1e6)), true);
      x.ghostty_selection_gesture_event_set(e, O.TIME_NS, l.out);
      l.dv.setBigUint64(l.out, 500_000_000n, true); // the double-click interval
      x.ghostty_selection_gesture_event_set(e, O.REPEAT_INTERVAL_NS, l.out);
      l.dv.setFloat64(l.out, 4 * SUBPIXEL, true);
      x.ghostty_selection_gesture_event_set(e, O.REPEAT_DISTANCE, l.out);
    } else if (step === "drag") {
      const G = "GhosttySelectionGestureGeometry";
      l.struct(l.st2, G);
      l.dv.setUint32(l.st2 + l.off(G, "columns"), this.cols, true);
      l.dv.setUint32(l.st2 + l.off(G, "cell_width"), Math.round(Math.max(1, cellWidth) * SUBPIXEL), true);
      l.dv.setUint32(l.st2 + l.off(G, "screen_height"), Math.round(Math.max(1, height) * SUBPIXEL), true);
      x.ghostty_selection_gesture_event_set(e, O.GEOMETRY, l.st2);
    }
    l.struct(l.st, "GhosttySelection");
    const result = x.ghostty_selection_gesture_event(this.gesture, this.term, e, l.st);
    if (result === l.OK) x.ghostty_terminal_set(this.term, l.TO.SELECTION, l.st);
    else if (step === "press") x.ghostty_terminal_set(this.term, l.TO.SELECTION, 0);
  }

  clearSelection() {
    if (!this.term) return;
    this.l.x.ghostty_terminal_set(this.term, this.l.TO.SELECTION, 0);
    this.l.x.ghostty_selection_gesture_reset(this.gesture, this.term);
  }

  get hasSelection() {
    const l = this.l;
    l.struct(l.st, "GhosttySelection");
    return l.x.ghostty_terminal_get(this.term, l.TD.SELECTION, l.st) === l.OK;
  }

  /** The selected text, soft-wrapped lines joined and trailing blanks removed; "" when nothing is selected. */
  selectionText() {
    const l = this.l, x = l.x, T = "GhosttyTerminalSelectionFormatOptions";
    l.struct(l.st, T);
    l.dv.setInt32(l.st + l.off(T, "emit"), l.E("GhosttyFormatterFormat", "PLAIN"), true);
    l.u8[l.st + l.off(T, "unwrap")] = 1;
    l.u8[l.st + l.off(T, "trim")] = 1;
    l.dv.setUint32(l.out, 0, true);
    l.dv.setUint32(l.out + 4, 0, true);
    if (x.ghostty_terminal_selection_format_alloc(this.term, 0, l.st, l.out, l.out + 4) !== l.OK) return "";
    const ptr = l.dv.getUint32(l.out, true), len = l.dv.getUint32(l.out + 4, true);
    if (!ptr) return "";
    const selected = text.decode(l.u8.subarray(ptr, ptr + len));
    x.ghostty_free(0, ptr, len);
    return selected;
  }

  // --- links ---------------------------------------------------------------------------------------------------
  /** The address of an OSC 8 hyperlink under a cell of the visible screen, or null. */
  hyperlinkAt(col, row) {
    const l = this.l, ref = l.st + 64;
    if (!this.#ref(col, row, ref)) return null;
    l.dv.setUint32(l.out, 0, true);
    if (l.x.ghostty_grid_ref_hyperlink_uri(ref, l.buf, 4096, l.out) !== l.OK) return null;
    const len = l.dv.getUint32(l.out, true);
    return len ? text.decode(l.u8.subarray(l.buf, l.buf + len)) : null;
  }

  /** Which row of everything the engine holds (the scrollback first) the top row of the visible screen is; null when it cannot be told. */
  get top() {
    const l = this.l, ref = l.st + 64;
    if (!this.term || !this.#ref(0, 0, ref)) return null;
    if (l.x.ghostty_terminal_point_from_grid_ref(this.term, ref, l.E("GhosttyPointTag", "SCREEN"), l.st2) !== l.OK) return null;
    return l.dv.getUint32(l.st2 + l.off("GhosttyPointCoordinate", "y"), true);
  }

  /**
   * Row `y` of everything the engine holds (the scrollback first), as it is at this moment, for
   * finding links in it: `{ y, text, spots, wraps }`. `spots` has an entry for every character,
   * `{ y, x, width, at, uri }`: the cell it shows in, how many cells wide, where it stands in
   * `text`, and the address of an OSC 8 link on it. `wraps` says that the terminal itself ran
   * the row on into the next one. Null where there is no such row. As Herdr's link_row (src/vt.rs).
   */
  linkRow(y) {
    const l = this.l, x = l.x, c = l.cell, ref = l.st + 64;
    if (!this.term || y < 0 || !this.#ref(0, y, ref, "SCREEN")) return null;
    let wraps = false;
    if (x.ghostty_grid_ref_row(ref, l.out) === l.OK) {
      const row = l.dv.getBigUint64(l.out, true);
      l.u8[l.out + 8] = 0;
      wraps = x.ghostty_row_get(row, l.E("GhosttyRowData", "WRAP"), l.out + 8) === l.OK && l.u8[l.out + 8] !== 0;
    }
    const column = ref + l.off("GhosttyGridRef", "x"), word = l.out >>> 2;
    const spots = [];
    let line = "";
    for (let col = 0; col < this.cols; col++) {
      l.dv.setUint16(column, col, true);
      if (x.ghostty_grid_ref_cell(ref, l.out) !== l.OK) break;
      const lo = l.u32[word], hi = l.u32[word + 1];
      const wide = c.wide(lo, hi);
      if (wide !== c.WIDE.NARROW && wide !== c.WIDE.WIDE) continue; // the second cell of a wide character
      const tag = c.tag(lo, hi), linked = c.link(lo, hi) !== 0;
      let ch = "";
      if (tag === c.TAG.CODEPOINT) {
        const cp = c.content(lo, hi) & c.codepointMask;
        if (cp && cp <= 0x10ffff) ch = String.fromCodePoint(cp);
      } else if (tag === c.TAG.CODEPOINT_GRAPHEME) {
        l.dv.setUint32(l.out, 0, true);
        const n = x.ghostty_grid_ref_graphemes(ref, l.buf, 64, l.out) === l.OK ? Math.min(64, l.dv.getUint32(l.out, true)) : 0;
        for (let i = 0; i < n; i++) {
          const cp = l.u32[(l.buf >>> 2) + i];
          if (cp && cp <= 0x10ffff) ch += String.fromCodePoint(cp);
        }
      }
      let uri = null;
      if (linked) {
        l.dv.setUint32(l.out, 0, true);
        if (x.ghostty_grid_ref_hyperlink_uri(ref, l.buf, 4096, l.out) === l.OK) {
          const len = l.dv.getUint32(l.out, true);
          if (len) uri = text.decode(l.u8.subarray(l.buf, l.buf + len));
        }
      }
      spots.push({ y, x: col, width: wide === c.WIDE.WIDE ? 2 : 1, at: line.length, uri });
      line += ch || " ";
    }
    return { y, text: line, spots, wraps };
  }

  // --- search over screen and scrollback ------------------------------------------------------------------------
  /** Starts (or changes) a search; "" ends it. Returns { total, selected } once the matches are counted. */
  setSearch(needle) {
    const l = this.l, x = l.x;
    if (!needle) {
      if (this.search) x.ghostty_search_free(this.search);
      this.search = 0;
      return { total: 0, selected: -1 };
    }
    if (!this.search) {
      if (x.ghostty_search_new(0, l.slot, this.term) !== l.OK) return { total: 0, selected: -1 };
      this.search = x.ghostty_wasm_take_opaque(l.slot);
    }
    const bytes = utf8.encode(needle).subarray(0, 1024);
    l.u8.set(bytes, l.buf);
    l.dv.setUint32(l.out, l.buf, true);
    l.dv.setUint32(l.out + 4, bytes.length, true);
    x.ghostty_search_set(this.search, l.E("GhosttySearchOption", "NEEDLE"), l.out);
    return this.#searchRun();
  }

  /** Moves to the next (or previous) match, or `times` matches on, and scrolls it into view. From the last it goes round to the first. */
  searchStep(previous = false, times = 1) {
    if (!this.search) return { total: 0, selected: -1 };
    this.#searchRun();
    const option = this.l.E("GhosttySearchOption", previous ? "SELECT_PREV" : "SELECT_NEXT");
    for (let i = 0; i < times; i++) this.l.x.ghostty_search_set(this.search, option, 0);
    return this.#searchRun();
  }

  #searchRun() {
    const l = this.l, x = l.x, S = l.types.GhosttySearchStatus.values, D = l.types.GhosttySearchData.values;
    // What the program wrote since is handed to the search first (the engine reads the live screen
    // again, which is cheap): or the count would stand still until the next step. As Herdr after every write.
    x.ghostty_search_feed(this.search);
    // The search works in slices; a screen and 10,000 lines of scrollback are done in a few.
    for (let i = 0; i < 10_000; i++) {
      l.dv.setInt32(l.out, S.COMPLETE, true);
      if (x.ghostty_search_tick(this.search, l.out) !== l.OK) break;
      const status = l.dv.getInt32(l.out, true);
      if (status === S.COMPLETE) break;
      if (status === S.FEED_REQUIRED && x.ghostty_search_feed(this.search) !== l.OK) break;
    }
    l.dv.setUint32(l.out, 0, true);
    l.dv.setUint32(l.out + 4, 0, true);
    x.ghostty_search_get(this.search, D.TOTAL_MATCHES, l.out);
    const total = l.dv.getUint32(l.out, true);
    l.dv.setUint32(l.out, 0, true);
    l.dv.setUint32(l.out + 4, 0, true);
    const has = x.ghostty_search_get(this.search, D.SELECTED_INDEX, l.out) === l.OK;
    return { total, selected: has ? l.dv.getUint32(l.out, true) : -1 };
  }

  /**
   * Catches the search up with the screen as it is now and returns `{ total, selected, marks }`:
   * the matches that are in view as runs of cells `{ y, from, to, current }` (one per row; a
   * match that wraps gives several), for the renderer to mark. Call it after `frame()`. Null
   * when nothing is being searched for. As Herdr's read_search_data (src/vt.rs).
   */
  searchMarks() {
    if (!this.search) return null;
    const l = this.l, x = l.x, D = l.types.GhosttySearchData.values;
    const counts = this.#searchRun();
    const S = "GhosttySelection", B = "GhosttySelectionBuffer", size = l.size(S);
    const NO_SPACE = l.E("GhosttyResult", "OUT_OF_SPACE");
    // Asked with no room first: the answer is how many there are.
    l.struct(l.st, B);
    let result = x.ghostty_search_get(this.search, D.VIEWPORT_MATCHES, l.st);
    const count = l.dv.getUint32(l.st + l.off(B, "len"), true);
    if (result !== NO_SPACE || !count) return { ...counts, marks: [] };
    const list = l.alloc(count * size);
    const marks = [];
    try {
      for (let i = 0; i < count; i++) l.struct(list + i * size, S);
      l.struct(l.st, B);
      l.dv.setUint32(l.st + l.off(B, "ptr"), list, true);
      l.dv.setUint32(l.st + l.off(B, "cap"), count, true);
      result = x.ghostty_search_get(this.search, D.VIEWPORT_MATCHES, l.st);
      if (result !== l.OK) return { ...counts, marks };
      const found = Math.min(count, l.dv.getUint32(l.st + l.off(B, "len"), true));
      const current = l.struct(l.st + 64, S);
      const hasCurrent = x.ghostty_search_get(this.search, D.SELECTED_MATCH, current) === l.OK;
      const VIEWPORT = l.E("GhosttyPointTag", "VIEWPORT"), C = "GhosttyPointCoordinate";
      const point = (ref) => {
        if (x.ghostty_terminal_point_from_grid_ref(this.term, ref, VIEWPORT, l.st2) !== l.OK) return null;
        return { x: l.dv.getUint16(l.st2 + l.off(C, "x"), true), y: l.dv.getUint32(l.st2 + l.off(C, "y"), true) };
      };
      for (let i = 0; i < found; i++) {
        const match = list + i * size;
        let isCurrent = false;
        if (hasCurrent) {
          l.u8[l.out] = 0;
          x.ghostty_terminal_selection_equal(this.term, match, current, l.out);
          isCurrent = l.u8[l.out] !== 0;
        }
        let start = point(match + l.off(S, "start")), end = point(match + l.off(S, "end"));
        if (!start || !end) continue; // on the same page as the screen, but not in view
        if (start.y > end.y || (start.y === end.y && start.x > end.x)) [start, end] = [end, start];
        // A match ends on a wide character's first cell: its second cell belongs to it too.
        if (this.frameRows[end.y]?.flags[end.x] & CELL.WIDE) end.x++;
        const last = Math.min(end.y, this.rows - 1);
        for (let y = start.y; y <= last; y++) {
          const from = y === start.y ? start.x : 0, to = Math.min(this.cols - 1, y === end.y ? end.x : this.cols - 1);
          if (from <= to) marks.push({ y, from, to, current: isCurrent });
        }
      }
    } finally {
      x.ghostty_wasm_free(list, count * size);
    }
    return { ...counts, marks };
  }
}

/** A row's characters with one string position per column (a wide character's second cell is a space). */
export function rowText(row) {
  let out = "";
  for (let i = 0; i < row.text.length; i++) out += row.text[i] || " ";
  return out;
}

export { hex as colorToHex };
