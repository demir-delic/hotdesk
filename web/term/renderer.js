// Draws a terminal's screen on a canvas from the engine's frames. Cells are a whole number of
// device pixels, so lines of box-drawing characters meet without gaps and text stays crisp on
// a Retina display. Only rows that changed are drawn again.
import { CELL } from "./engine.js";

const UL = (flags) => (flags >> CELL.UL_SHIFT) & 7;
const FAINT = 0.6; // as Herdr dims faint text
// What the find bar found: every match, the one it stands on, and the text on both (the same
// in a light and in a dark theme, where the theme's own text colour would not read on yellow).
const MARK = "#ffe58a", MARK_CURRENT = "#ffb347", MARK_INK = 0x1d1d1f;

const css = new Map();
function color(rgb) {
  let s = css.get(rgb);
  if (!s) css.set(rgb, (s = `#${rgb.toString(16).padStart(6, "0")}`));
  return s;
}

// Box drawing U+2500..U+254F and U+2574..U+257F: how far each arm reaches, as "up right down
// left" with 0 none, 1 light, 2 heavy. Double lines (U+2550..U+256C) are left to the font.
const ARMS = (
  "0101 0202 1010 2020 0101 0202 1010 2020 0101 0202 1010 2020 0110 0210 0120 0220 " + // 2500
  "0011 0012 0021 0022 1100 1200 2100 2200 1001 1002 2001 2002 1110 1210 2110 1120 " + // 2510
  "2120 2210 1220 2220 1011 1012 2011 1021 2021 2012 1022 2022 0111 0112 0211 0212 " + // 2520
  "0121 0122 0221 0222 1101 1102 1201 1202 2101 2102 2201 2202 1111 1112 1211 1212 " + // 2530
  "2111 1121 2121 2112 2211 1122 1221 2212 1222 2122 2221 2222 0101 0202 1010 2020"    // 2540
).split(" ");
const HALF_ARMS = "0001 1000 0100 0010 0002 2000 0200 0020 0201 1020 0102 2010".split(" "); // 2574
const DASHES = { 0x2504: 3, 0x2505: 3, 0x2506: 3, 0x2507: 3, 0x2508: 4, 0x2509: 4, 0x250a: 4, 0x250b: 4, 0x254c: 2, 0x254d: 2, 0x254e: 2, 0x254f: 2 };
// Quadrant blocks U+2596..U+259F: which quarters are filled (1 upper left, 2 upper right, 4 lower left, 8 lower right).
const QUADRANTS = [4, 8, 1, 13, 9, 7, 11, 2, 6, 14];

export class Renderer {
  /**
   * @param canvas the element to draw on
   * @param look { family, size } in CSS pixels, and the theme's `selection` colour as "#rrggbb"
   */
  constructor(canvas, { family, size, selection }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.family = family;
    this.size = size;
    this.selection = selection;
    this.cols = 0;
    this.rows = 0;
    this.drawn = []; // the row objects on the canvas now
    this.drawnCursor = null;
    this.drawnKey = "";
    this.widths = new Map();
    this.measure();
  }

  /** Works out the cell from the font, the way Herdr does: a whole number of device pixels each way. */
  measure() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const px = this.size * dpr;
    const ctx = this.ctx;
    ctx.font = this.#font(false, false, px);
    const m = ctx.measureText("M");
    const advance = m.width;
    const ascent = m.fontBoundingBoxAscent ?? px * 0.8, descent = m.fontBoundingBoxDescent ?? px * 0.2;
    // Herdr's row is ascent + descent + the font's line gap. A canvas does not tell the gap; a line of text does.
    const probe = document.createElement("span");
    probe.textContent = "M";
    probe.style.cssText = `position: absolute; visibility: hidden; white-space: pre; line-height: normal; font: ${px}px ${this.family}`;
    document.body.append(probe);
    const line = probe.getBoundingClientRect().height;
    probe.remove();
    const face = Math.max(ascent + descent, line || 0), gap = face - (ascent + descent);
    const height = Math.max(1, Math.round(face));
    this.dpr = dpr;
    this.px = px;
    this.cw = Math.max(1, Math.round(advance)); // device pixels
    this.ch = height;
    this.advance = advance;
    this.baseline = height - Math.round(gap / 2 + descent - (height - face) / 2);
    this.thin = Math.max(1, Math.round(px / 13)); // a light line: 2 device px at the usual size on Retina
    this.widths.clear();
    this.drawn = [];
    return this.cell;
  }

  /** The cell in CSS pixels. */
  get cell() {
    return { width: this.cw / this.dpr, height: this.ch / this.dpr };
  }

  /** How many columns and rows fit into a box of CSS pixels. */
  fit(width, height) {
    return { cols: Math.max(2, Math.floor((width * this.dpr) / this.cw)), rows: Math.max(1, Math.floor((height * this.dpr) / this.ch)) };
  }

  resize(cols, rows) {
    if (cols === this.cols && rows === this.rows && this.canvas.width === cols * this.cw) return;
    this.cols = cols;
    this.rows = rows;
    this.canvas.width = cols * this.cw;
    this.canvas.height = rows * this.ch;
    this.canvas.style.width = `${(cols * this.cw) / this.dpr}px`;
    this.canvas.style.height = `${(rows * this.ch) / this.dpr}px`;
    this.drawn = [];
  }

  #font(bold, italic, px = this.px) {
    return `${italic ? "italic " : ""}${bold ? "700 " : ""}${px}px ${this.family}`;
  }

  /**
   * Draws a frame. `state.focused` picks a filled or a hollow cursor; `state.link` is the link
   * under the pointer, to underline: `{ spans, cells }` with a run of cells { y, from, to } for
   * each row it stands on and `cells` a word that is the same for the same runs; `state.marks`
   * are search matches as { y, from, to, current }.
   */
  draw(frame, state = {}) {
    const { ctx } = this;
    const key = `${frame.colors.background}.${frame.colors.foreground}.${state.link?.cells ?? ""}.${state.marksKey ?? ""}`;
    if (key !== this.drawnKey) this.drawn = [];
    const cursor = frame.cursor ? { ...frame.cursor, focused: Boolean(state.focused) } : null;
    const was = this.drawnCursor;
    const cursorMoved = !sameCursor(was, cursor);
    let painted = 0;
    for (let y = 0; y < frame.rows.length && y < this.rows; y++) {
      const row = frame.rows[y];
      const stale = row !== this.drawn[y] || (cursorMoved && (was?.y === y || cursor?.y === y));
      if (!stale) continue;
      this.#row(frame, row, y, state);
      if (cursor?.y === y) this.#cursor(frame, row, cursor);
      this.drawn[y] = row;
      painted++;
    }
    this.drawnCursor = cursor;
    this.drawnKey = key;
    ctx.globalAlpha = 1;
    return painted;
  }

  #row(frame, row, y, state) {
    const { ctx, cw, ch } = this;
    const top = y * ch, n = Math.min(this.cols, row.text.length);
    const defBg = frame.colors.background, defFg = frame.colors.foreground;
    const sel = row.sel;
    ctx.globalAlpha = 1;
    ctx.fillStyle = color(defBg);
    ctx.fillRect(0, top, this.canvas.width, ch);

    // Backgrounds first, in runs, so text may reach into the next cell without being cut off.
    const fgOf = new Int32Array(n);
    let run = -1, runBg = -1;
    const flush = (to) => {
      if (run >= 0 && runBg !== defBg) {
        ctx.fillStyle = color(runBg);
        ctx.fillRect(run * cw, top, (to - run) * cw, ch);
      }
    };
    for (let x = 0; x < n; x++) {
      const flags = row.flags[x];
      let fg = row.fg[x] === -1 ? defFg : row.fg[x], bg = row.bg[x] === -1 ? defBg : row.bg[x];
      if (flags & CELL.INVERSE) [fg, bg] = [bg, fg];
      if (sel && x >= sel[0] && x <= sel[1]) bg = this.selection;
      fgOf[x] = fg;
      if (bg !== runBg) {
        flush(x);
        run = x;
        runBg = bg;
      }
    }
    flush(n);
    for (const mark of state.marks ?? []) {
      if (mark.y !== y) continue;
      ctx.fillStyle = mark.current ? MARK_CURRENT : MARK;
      ctx.fillRect(mark.from * cw, top, (mark.to - mark.from + 1) * cw, ch);
      fgOf.fill(MARK_INK, mark.from, Math.min(n, mark.to + 1));
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, this.canvas.width, ch);
    ctx.clip();
    ctx.textBaseline = "alphabetic";
    const link = state.link?.spans.find((span) => span.y === y); // the part of a link under the pointer that stands on this row
    let font = "";
    for (let x = 0; x < n; x++) {
      const flags = row.flags[x], text = row.text[x];
      const span = flags & CELL.WIDE ? 2 : 1;
      ctx.globalAlpha = flags & CELL.FAINT ? FAINT : 1;
      if (text && text !== " ") {
        ctx.fillStyle = color(fgOf[x]);
        const cp = text.codePointAt(0);
        if (!(cp >= 0x2500 && cp <= 0x259f && text.length === 1 && this.#sprite(cp, x * cw, top))) {
          const want = this.#font(flags & CELL.BOLD, flags & CELL.ITALIC);
          if (want !== font) ctx.font = font = want;
          this.#glyph(text, cp, x * cw, top, span, font);
        }
      }
      const ul = UL(flags);
      const linked = link && x >= link.from && x <= link.to;
      if (ul || linked || flags & (CELL.STRIKE | CELL.OVERLINE)) {
        const t = this.thin, w = span * cw, left = x * cw;
        if (ul || linked) {
          ctx.fillStyle = color(row.ul[x] === -1 ? fgOf[x] : row.ul[x]);
          this.#underline(ul || 1, left, top + Math.min(ch - t, this.baseline + t), w, t);
        }
        ctx.fillStyle = color(fgOf[x]);
        if (flags & CELL.STRIKE) ctx.fillRect(left, top + Math.round(this.baseline - this.px * 0.28), w, t);
        if (flags & CELL.OVERLINE) ctx.fillRect(left, top, w, t);
      }
    }
    ctx.restore();
  }

  /** One character at a cell. Text that is not in the terminal's font comes from a fallback font, squeezed if it is too wide. */
  #glyph(text, cp, left, top, span, font) {
    const { ctx, cw } = this;
    const room = span * cw;
    if (cp < 0x7f) {
      ctx.fillText(text, left + (cw - this.advance) / 2, top + this.baseline);
      return;
    }
    const k = font + text;
    let width = this.widths.get(k);
    if (width === undefined) this.widths.set(k, (width = ctx.measureText(text).width));
    if (width > room * 1.02) {
      ctx.save();
      ctx.translate(left, top + this.baseline);
      ctx.scale(room / width, 1);
      ctx.fillText(text, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(text, left + (room - width) / 2, top + this.baseline);
    }
  }

  #underline(style, left, y, w, t) {
    const { ctx } = this;
    if (style === 2) { // double
      ctx.fillRect(left, y - t, w, t);
      ctx.fillRect(left, y + t, w, t);
    } else if (style === 3) { // curly
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = t;
      ctx.beginPath();
      const step = Math.max(2, Math.round(this.cw / 4)), mid = y + t / 2;
      for (let x = left, i = 0; x <= left + w; x += step, i++) {
        const yy = mid + (i % 2 ? t : -t);
        if (i === 0) ctx.moveTo(x, mid);
        else ctx.quadraticCurveTo(x - step / 2, yy, x, mid);
      }
      ctx.stroke();
      ctx.restore();
    } else if (style === 4 || style === 5) { // dotted, dashed
      const on = style === 4 ? t : t * 3, off = style === 4 ? t : t * 2;
      for (let x = left; x < left + w; x += on + off) ctx.fillRect(x, y, Math.min(on, left + w - x), t);
    } else {
      ctx.fillRect(left, y, w, t);
    }
  }

  /** Box drawing and block characters drawn as rectangles and arcs that fill the cell exactly. Returns false for ones left to the font. */
  #sprite(cp, left, top) {
    const { ctx, cw, ch } = this;
    const fill = (x0, y0, x1, y1) => ctx.fillRect(left + x0, top + y0, x1 - x0, y1 - y0);
    if (cp >= 0x2580) {
      const eighth = (n, of) => Math.round((n * of) / 8);
      if (cp === 0x2580) fill(0, 0, cw, eighth(4, ch));
      else if (cp <= 0x2588) fill(0, ch - eighth(cp - 0x2580, ch), cw, ch);
      else if (cp <= 0x258f) fill(0, 0, eighth(0x2590 - cp, cw), ch);
      else if (cp === 0x2590) fill(eighth(4, cw), 0, cw, ch);
      else if (cp <= 0x2593) {
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha * (cp - 0x2590) * 0.25;
        fill(0, 0, cw, ch);
        ctx.globalAlpha = alpha;
      } else if (cp === 0x2594) fill(0, 0, cw, eighth(1, ch));
      else if (cp === 0x2595) fill(cw - eighth(1, cw), 0, cw, ch);
      else {
        const q = QUADRANTS[cp - 0x2596], mx = eighth(4, cw), my = eighth(4, ch);
        if (q & 1) fill(0, 0, mx, my);
        if (q & 2) fill(mx, 0, cw, my);
        if (q & 4) fill(0, my, mx, ch);
        if (q & 8) fill(mx, my, cw, ch);
      }
      return true;
    }
    const t = this.thin, heavy = t * 2;
    const arms = cp <= 0x254f ? ARMS[cp - 0x2500] : cp >= 0x2574 ? HALF_ARMS[cp - 0x2574] : null;
    if (arms) {
      const [up, right, down, leftArm] = [...arms].map(Number);
      const thick = (weight) => (weight === 2 ? heavy : t);
      // The middle of the cell, where the arms meet: as wide as the widest upright arm, as tall as the thickest level one.
      const vw = Math.max(up ? thick(up) : 0, down ? thick(down) : 0), hw = Math.max(leftArm ? thick(leftArm) : 0, right ? thick(right) : 0);
      const cx = (w) => Math.floor((cw - w) / 2), cy = (w) => Math.floor((ch - w) / 2);
      const dashes = DASHES[cp];
      if (dashes) {
        const level = Boolean(right), w = thick(level ? right : up), length = level ? cw : ch, piece = length / dashes, gap = Math.max(1, Math.round(piece / 4));
        for (let i = 0; i < dashes; i++) {
          const from = Math.round(i * piece + gap / 2), to = Math.round((i + 1) * piece - gap / 2);
          if (level) fill(from, cy(w), to, cy(w) + w);
          else fill(cx(w), from, cx(w) + w, to);
        }
        return true;
      }
      const midX0 = cx(vw || hw), midX1 = midX0 + (vw || hw), midY0 = cy(hw || vw), midY1 = midY0 + (hw || vw);
      if (up) fill(cx(thick(up)), 0, cx(thick(up)) + thick(up), midY1);
      if (down) fill(cx(thick(down)), midY0, cx(thick(down)) + thick(down), ch);
      if (leftArm) fill(0, cy(thick(leftArm)), midX1, cy(thick(leftArm)) + thick(leftArm));
      if (right) fill(midX0, cy(thick(right)), cw, cy(thick(right)) + thick(right));
      return true;
    }
    if (cp >= 0x256d && cp <= 0x2570) {
      // Rounded corners: a quarter circle between the middles of two edges.
      const x = left + Math.floor((cw - t) / 2) + t / 2, y = top + Math.floor((ch - t) / 2) + t / 2;
      const r = Math.min(cw, ch) / 2;
      const toRight = cp === 0x256d || cp === 0x2570, toBottom = cp === 0x256d || cp === 0x256e;
      const ex = toRight ? left + cw : left, ey = toBottom ? top + ch : top;
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = t;
      ctx.beginPath();
      ctx.moveTo(x, ey);
      ctx.arcTo(x, y, ex, y, r);
      ctx.lineTo(ex, y);
      ctx.stroke();
      ctx.restore();
      return true;
    }
    if (cp >= 0x2571 && cp <= 0x2573) {
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = t;
      ctx.beginPath();
      if (cp !== 0x2572) { ctx.moveTo(left + cw, top); ctx.lineTo(left, top + ch); }
      if (cp !== 0x2571) { ctx.moveTo(left, top); ctx.lineTo(left + cw, top + ch); }
      ctx.stroke();
      ctx.restore();
      return true;
    }
    return false;
  }

  #cursor(frame, row, cursor) {
    const { ctx, cw, ch } = this;
    const wide = row.flags[cursor.x] & CELL.WIDE;
    const left = cursor.x * cw, top = cursor.y * ch, w = cw * (wide ? 2 : 1), t = this.thin;
    ctx.globalAlpha = 1;
    ctx.fillStyle = color(cursor.color);
    if (!cursor.focused) {
      // Someone else has the keyboard: an outline, as in Herdr.
      ctx.fillRect(left, top, w, t);
      ctx.fillRect(left, top + ch - t, w, t);
      ctx.fillRect(left, top, t, ch);
      ctx.fillRect(left + w - t, top, t, ch);
    } else if (cursor.shape === "bar") {
      ctx.fillRect(left, top, Math.max(t, Math.round(2 * this.dpr)), ch);
    } else if (cursor.shape === "underline") {
      const h = Math.max(t, Math.round(2 * this.dpr));
      ctx.fillRect(left, top + ch - h, w, h);
    } else {
      ctx.fillRect(left, top, w, ch);
      const text = row.text[cursor.x];
      if (text && text !== " ") {
        ctx.fillStyle = color(frame.colors.background);
        const cp = text.codePointAt(0);
        if (!(cp >= 0x2500 && cp <= 0x259f && text.length === 1 && this.#sprite(cp, left, top))) {
          const font = this.#font(row.flags[cursor.x] & CELL.BOLD, row.flags[cursor.x] & CELL.ITALIC);
          ctx.font = font;
          ctx.textBaseline = "alphabetic";
          this.#glyph(text, cp, left, top, wide ? 2 : 1, font);
        }
      }
    }
  }
}

function sameCursor(a, b) {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.shape === b.shape && a.color === b.color && a.focused === b.focused;
}
