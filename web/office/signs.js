// Print that changes while Hotdesk runs: the team boards, the meeting-room screens, the call
// with whoever works on another machine, the employee of the month, the labels in the server
// closet. Each is a canvas that is drawn again when what it shows changes (textures.js holds the
// ones that never do). The words on them are the place's: each function is handed `words`,
// which is `office.phrases` (words.js).
import * as THREE from "three";
import { STATUS_COLOR, colours } from "../people/figure.js";
import { seeded } from "./geo.js";
import { FONT } from "./textures.js";

const HAND = `"Marker Felt", "Comic Sans MS", ${FONT}`;
const MONO = "Menlo, Monaco, Consolas, monospace";
const BLUE = "#003781";

/**
 * A canvas with its texture; `draw` paints it again and hands the result to the graphics card.
 * The card is handed the canvas' bytes, not the canvas: a canvas given to WebGL holds the page
 * up for 4 to 5 ms in WebKit each time (1120 x 770; the browser fetches the picture back from
 * the card it painted it on), which is a frame late when a board and a screen change in the
 * same breath. Painted in the page's own memory (`willReadFrequently`) and handed over as
 * bytes it is 1 to 2 ms.
 */
export class Sheet {
  constructor(w, h) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    this.texture = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
  }

  draw(paint) {
    const w = this.canvas.width, h = this.canvas.height;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    paint(ctx, w, h);
    // the canvas' rows run downwards, the texture's upwards
    const from = ctx.getImageData(0, 0, w, h).data, to = this.texture.image.data, row = w * 4;
    for (let y = 0; y < h; y++) to.set(from.subarray(y * row, y * row + row), (h - 1 - y) * row);
    this.texture.needsUpdate = true;
  }
}

// --- helpers --------------------------------------------------------------------------------
/** Breaks `text` into at most `max` lines no wider than `width`; what does not fit ends in "…". */
function wrap(ctx, text, width, max) {
  const words = String(text).replace(/\s+/g, " ").trim().split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(next).width <= width) { line = next; continue; }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  const out = lines.slice(0, max);
  out.cut = lines.length > max; // true when something had to be left out
  out.forEach((l, i) => {
    let s = out.cut && i === max - 1 ? `${l}…` : l;
    while (s.length > 2 && ctx.measureText(s).width > width) {
      s = `${s.slice(0, -2)}…`;
      out.cut = true;
    }
    out[i] = s;
  });
  return out;
}

/** The largest of `sizes` at which `text` wraps into `max` lines of `width` with nothing left out. */
function fit(ctx, text, width, max, sizes, font) {
  let lines = [];
  for (const size of sizes) {
    ctx.font = font(size);
    lines = wrap(ctx, text, width, max);
    if (!lines.cut) return { size, lines };
  }
  return { size: sizes.at(-1), lines };
}

const luminance = (css) => {
  const c = new THREE.Color(css);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // of the linear values: 0.18 is a mid grey
};
const css = (color, fallback) => {
  if (color == null) return fallback;
  try { return `#${new THREE.Color(color).getHexString()}`; } catch { return fallback; }
};

// --- faces ------------------------------------------------------------------------------------
const looks = new Map();
/**
 * How the person with this figure seed looks, as plain colours (people/figure.js decides). The
 * name goes with it, so that the face on a screen or in the frame fits it as the figure's does.
 */
function lookOf(seed, name = null) {
  const key = `${seed}\n${name ?? ""}`;
  if (!looks.has(key)) {
    let look = { skin: "#eabd97", hair: "#4a3423", top: "#27364f", style: "short", glasses: false, beard: false };
    try {
      const c = colours(String(seed), false, false, name == null ? null : String(name));
      const hex = (material) => `#${material.color.getHexString()}`;
      look = { skin: hex(c.skin), hair: hex(c.hair), top: hex(c.top), style: c.style, glasses: c.glasses, beard: c.beard };
      for (const value of Object.values(c)) value?.dispose?.();
    } catch { /* a stand-in face, should the people's colouring ever change shape */ }
    looks.set(key, look);
  }
  return looks.get(key);
}

/** A passport photo in a square of side `s`: the same blocks the people are made of. */
function face(ctx, x, y, s, look) {
  const u = s / 100, r = (ax, ay, w, h) => ctx.fillRect(x + ax * u, y + ay * u, w * u, h * u);
  ctx.fillStyle = look.top; r(12, 78, 76, 22);
  ctx.fillStyle = "rgba(0,0,0,0.12)"; r(42, 78, 16, 5);
  ctx.fillStyle = look.skin; r(42, 68, 16, 12); r(27, 22, 46, 48);
  ctx.fillStyle = look.hair;
  if (look.style !== "bald") r(25, 13, 50, 15);
  if (look.style === "long") { r(20, 18, 9, 54); r(71, 18, 9, 54); }
  else if (look.style === "bun") r(41, 3, 18, 12);
  else if (look.style === "side") r(25, 26, 24, 8);
  else if (look.style === "short") { r(25, 26, 4, 9); r(71, 26, 4, 9); }
  if (look.beard) r(27, 57, 46, 13);
  ctx.fillStyle = "#23252a"; r(37, 41, 6, 7); r(57, 41, 6, 7);
  if (look.glasses) {
    ctx.strokeStyle = "#23252a"; ctx.lineWidth = Math.max(1, 2 * u);
    ctx.strokeRect(x + 32 * u, y + 37 * u, 16 * u, 14 * u); ctx.strokeRect(x + 52 * u, y + 37 * u, 16 * u, 14 * u);
    r(48, 42, 4, 2);
  }
  ctx.fillStyle = look.beard ? "#f3e2d6" : "#a5503f"; r(42, 60, 16, 3); r(40, 58, 3, 3); r(57, 58, 3, 3);
}

// --- the team boards -------------------------------------------------------------------------
const COLUMNS = ["idle", "working", "blocked", "done"];

/** One sticky note per agent, in the column of its state. `notes` is [{ name, column, color }]. */
export function board(ctx, w, h, notes, words, waits = null) {
  const rnd = seeded("board");
  const foot = waits ? 84 : 0; // room for the line about how long people waited today
  ctx.fillStyle = "#fafbf9"; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#2b3440"; ctx.lineWidth = 5; ctx.textAlign = "center";
  const head = 96, cw = w / 4;
  COLUMNS.forEach((column, c) => {
    const x0 = c * cw, title = words.board[column];
    if (c) { ctx.beginPath(); ctx.moveTo(x0, 24); ctx.lineTo(x0 + rnd.range(-6, 6), h - 24 - foot); ctx.stroke(); }
    ctx.fillStyle = "#2b3440"; ctx.font = `600 48px ${HAND}`;
    ctx.fillText(title, x0 + cw / 2, 76);
    const mine = notes.filter((n) => n.column === column);
    if (!mine.length) return;
    // two notes side by side; three once there are many, and smaller still if even that overflows
    const per = mine.length > 8 ? 3 : 2, gap = 14;
    const rows = Math.ceil(mine.length / per);
    const size = Math.min((cw - 36 - (per - 1) * gap) / per, (h - head - 30 - foot) / rows - gap, 132);
    mine.forEach((note, k) => {
      const tilt = seeded(`note:${note.name}`);
      const x = x0 + 18 + (k % per) * (size + gap) + size / 2 + tilt.range(-5, 5);
      const y = head + 16 + Math.floor(k / per) * (size + gap) + size / 2 + tilt.range(-5, 5);
      const paper = css(note.color, "#ffe066");
      ctx.save();
      ctx.translate(x, y); ctx.rotate(tilt.range(-0.1, 0.1));
      ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fillRect(-size / 2 + 4, -size / 2 + 6, size, size);
      ctx.fillStyle = paper; ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.fillStyle = "rgba(255,255,255,0.22)"; ctx.fillRect(-size / 2, -size / 2, size, size * 0.16); // the glued edge
      ctx.fillStyle = luminance(paper) > 0.3 ? "#1f2630" : "#ffffff";
      // a double-barrelled Claude goes on two lines
      const name = String(note.name ?? "?");
      const text = fit(ctx, name.replace(/-/g, "- "), size - 14, 3, [34, 30, 26, 22, 18, 15], (px) => `600 ${px}px ${HAND}`);
      const lines = text.lines.length === 1 ? [name] : text.lines;
      lines.forEach((line, i) => ctx.fillText(line, 0, size * 0.1 + (i - (lines.length - 1) / 2) * text.size * 1.05 + text.size * 0.3));
      ctx.restore();
    });
  });
  ctx.strokeStyle = "#2b3440";
  ctx.beginPath(); ctx.moveTo(20, head); ctx.lineTo(w - 20, head + 4); ctx.stroke();
  if (!waits) return;
  // Your own score, in another pen: how long people waited today for an answer.
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(20, h - foot - 6); ctx.lineTo(w - 20, h - foot - 10); ctx.stroke();
  const say = words.score;
  const line = waits.count > 0 && waits.median != null ? say.line(span(waits.median), waits.count, span(waits.longest ?? waits.median)) : say.none;
  ctx.fillStyle = "#b3261e";
  const text = fit(ctx, line, w - 70, 1, [42, 38, 34, 30, 26], (px) => `600 ${px}px ${HAND}`);
  ctx.fillText(text.lines[0], w / 2, h - foot / 2 + text.size * 0.3);
}

/** A length of time as it is said on a board: "40 s", "12 min", "1 h 05". */
export function span(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

// --- meeting-room screens ---------------------------------------------------------------------
/** A row of the list is no lower and no higher than this, in 360ths of the slide's height. */
const ROW = [23, 38];
/**
 * What a helper is in, as a screen says it: the tool by the name Claude Code has for it (of a
 * tool that some other server brings, the last part of that name), or the place's word for
 * being between two.
 */
const toolWord = (tool, words) => (tool ? String(tool).replace(/^mcp__(?:.*__)?/, "") || String(tool) : words.slide.thinking);

/**
 * The slide on the wall. `what` is { title, rows }: what the group was called together for, as
 * the first item of the agenda, and who sits in the room, [{ name, task, tool }] (`tool` null
 * for somebody between two tools). With nobody to list, the title has the slide to itself; with
 * more than there are rows for, the last row says how many are left out.
 */
function slide(ctx, x, y, w, h, what, words) {
  const u = h / 360, { title = "", rows = [] } = what ?? {};
  ctx.fillStyle = "#fdfdfb"; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = BLUE; ctx.fillRect(x, y, w, 58 * u);
  ctx.fillStyle = "#ffffff"; ctx.textAlign = "left"; ctx.font = `700 ${30 * u}px ${FONT}`;
  ctx.fillText(words.slide.item, x + 24 * u, y + 40 * u);
  ctx.textAlign = "right"; ctx.font = `400 ${20 * u}px ${FONT}`;
  ctx.fillText(words.slide.kind, x + w - 24 * u, y + 38 * u);
  ctx.fillStyle = "#1c2440"; ctx.textAlign = "left";
  if (!rows.length) {
    const body = fit(ctx, title, w - 56 * u, 4, [58, 50, 42, 36, 30].map((s) => s * u), (px) => `700 ${px}px ${FONT}`);
    const top = y + 58 * u + (h - 58 * u - 36 * u - body.lines.length * body.size * 1.16) / 2;
    body.lines.forEach((line, i) => ctx.fillText(line, x + 28 * u, top + (i + 0.82) * body.size * 1.16));
  } else {
    const left = x + 24 * u, right = x + w - 24 * u, strong = (px) => `700 ${px}px ${FONT}`;
    // The heading, in two lines at most; under it as many rows as fit at the least height a row
    // may have. With more to list than that, the heading makes do with one line.
    const heading = (lines) => (title ? fit(ctx, title, right - left, lines, (lines > 1 ? [30, 26, 22] : [22]).map((s) => s * u), strong) : null);
    const under = (head) => {
      const top = y + 66 * u + (head ? head.lines.length * head.size * 1.14 + 10 * u : 0);
      return { top, fits: Math.max(1, Math.floor((y + h - 32 * u - top) / (ROW[0] * u))) };
    };
    let head = heading(2), { top, fits } = under(head);
    if (head?.lines.length > 1 && rows.length > fits) ({ top, fits } = under((head = heading(1))));
    if (head) { // and a rule under it
      ctx.font = strong(head.size);
      head.lines.forEach((line, i) => ctx.fillText(line, left, y + 66 * u + (i + 0.82) * head.size * 1.14));
      ctx.fillStyle = "#c9d0dc"; ctx.fillRect(left, top - 4 * u, right - left, 1.5 * u);
    }
    // the last of the rows is for whoever is left out
    const room = y + h - 32 * u - top;
    const shown = rows.length > fits ? rows.slice(0, fits - 1) : rows, more = rows.length - shown.length;
    const high = Math.min(ROW[1] * u, room / (shown.length + (more ? 1 : 0))), size = high * 0.56;
    const bold = `700 ${size}px ${FONT}`, plain = `400 ${size}px ${FONT}`, mono = `600 ${size * 0.8}px ${MONO}`, aside = `italic 400 ${size * 0.9}px ${FONT}`;
    // a column as wide as the longest name, one as wide as the longest tool, and the task has what is left
    ctx.font = bold;
    const names = Math.min((right - left) * 0.26, Math.max(0, ...shown.map((row) => ctx.measureText(row.name).width)));
    const tools = shown.map((row) => toolWord(row.tool, words)), pad = size * 0.45;
    const chips = shown.map((row, i) => { ctx.font = row.tool ? mono : aside; return Math.min((right - left) * 0.3, ctx.measureText(tools[i]).width + 2 * pad); });
    const column = Math.max(0, ...chips), task = left + names + 14 * u;
    shown.forEach((row, i) => {
      const y0 = top + i * high, base = y0 + high / 2 + size * 0.35;
      if (i % 2 === 0) { ctx.fillStyle = "#eef2f8"; ctx.fillRect(left - 8 * u, y0, right - left + 16 * u, high); }
      ctx.textAlign = "left";
      ctx.fillStyle = "#1c2440"; ctx.font = bold;
      ctx.fillText(wrap(ctx, row.name, names, 1)[0] ?? "", left, base);
      ctx.fillStyle = "#3d4658"; ctx.font = plain;
      ctx.fillText(wrap(ctx, row.task, right - column - 12 * u - task, 1)[0] ?? "", task, base);
      // the tool on a tab of its own, at the right; whoever is between two has the word alone
      ctx.textAlign = "center";
      if (row.tool) {
        ctx.fillStyle = "#d6e2f5"; ctx.fillRect(right - chips[i], y0 + high * 0.16, chips[i], high * 0.68);
        ctx.fillStyle = BLUE; ctx.font = mono;
      } else {
        ctx.fillStyle = "#8b93a1"; ctx.font = aside;
      }
      ctx.fillText(wrap(ctx, tools[i], chips[i] - pad, 1)[0] ?? "", right - chips[i] / 2, base - (row.tool ? size * 0.04 : 0));
    });
    if (more) {
      ctx.textAlign = "left"; ctx.fillStyle = "#8b93a1"; ctx.font = aside;
      ctx.fillText(words.slide.more(more), left, top + shown.length * high + high / 2 + size * 0.35);
    }
  }
  ctx.textAlign = "left"; ctx.fillStyle = "#8b93a1"; ctx.font = `400 ${15 * u}px ${FONT}`;
  ctx.fillText(words.slide.minutes, x + 28 * u, y + h - 14 * u);
  ctx.textAlign = "right";
  ctx.fillText(words.slide.page, x + w - 24 * u, y + h - 14 * u);
}

const TILES = 12; // faces a call shows at most
/**
 * Where the faces of a call sit on the screen, as [x, y, w, h] in 0..1 of it. With a slide being
 * shared they move into a strip on the right.
 */
export function callTiles(count, shared, aspect = 16 / 9) {
  const n = Math.min(count, TILES);
  const area = shared ? [0.67, 0.12, 0.32, 0.86] : [0.015, 0.12, 0.97, 0.86];
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const tw = area[2] / cols, th = area[3] / rows;
    const side = Math.min(tw * aspect, th * 1.2); // how big a face gets: tiles are a little wider than tall
    if (!best || side > best.side) best = { cols, rows, tw, th, side };
  }
  if (!best) return [];
  return Array.from({ length: n }, (_, k) => {
    const row = Math.floor(k / best.cols), inRow = Math.min(best.cols, n - row * best.cols);
    const x = area[0] + (area[2] - inRow * best.tw) / 2 + (k % best.cols) * best.tw;
    return [x, area[1] + row * best.th, best.tw, best.th];
  });
}

/**
 * A wall screen. `what` is the slide of the meeting in that room, { title, rows } (or null);
 * `faces` is who has dialled in from another machine, [{ id, name, state, machine, seed }].
 * Either or both.
 */
export function screen(ctx, w, h, what, faces, words) {
  if (!faces.length) { slide(ctx, 0, 0, w, h, what, words); return; }
  const u = h / 360;
  ctx.fillStyle = "#14171c"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#e9edf2"; ctx.textAlign = "left"; ctx.font = `700 ${22 * u}px ${FONT}`;
  ctx.fillText(words.remote, 16 * u, 30 * u);
  const heading = ctx.measureText(words.remote).width;
  ctx.fillStyle = "#8b93a1"; ctx.font = `400 ${16 * u}px ${FONT}`;
  ctx.fillText(words.joined(faces.length), 16 * u + heading + 12 * u, 30 * u);
  ctx.fillStyle = "#e5484d"; ctx.beginPath(); ctx.arc(w - 22 * u, 23 * u, 7 * u, 0, Math.PI * 2); ctx.fill();
  if (what != null) slide(ctx, 0.015 * w, 0.12 * h, 0.64 * w, 0.64 * w * (9 / 16), what, words);
  const tiles = callTiles(faces.length, what != null, w / h);
  tiles.forEach(([tx, ty, tw, th], k) => {
    const who = faces[k], tone = STATUS_COLOR[who.state] ?? STATUS_COLOR.idle;
    const x = tx * w + 4 * u, y = ty * h + 4 * u, bw = tw * w - 8 * u, bh = th * h - 8 * u;
    ctx.fillStyle = "#262b33"; ctx.fillRect(x, y, bw, bh);
    const s = Math.min(bw * 0.8, bh * 0.74);
    face(ctx, x + (bw - s) / 2, y + bh * 0.04, s, lookOf(who.seed ?? who.id, who.name));
    ctx.strokeStyle = tone; ctx.lineWidth = 5 * u; ctx.strokeRect(x, y, bw, bh);
    ctx.fillStyle = "rgba(10,12,16,0.78)"; ctx.fillRect(x, y + bh * 0.78, bw, bh * 0.22);
    ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(x + bh * 0.11, y + bh * 0.89, bh * 0.05, 0, Math.PI * 2); ctx.fill();
    const more = k === TILES - 1 && faces.length > TILES ? ` +${faces.length - TILES}` : "";
    const px = Math.max(9, Math.min(bh * 0.11, 22 * u));
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "left"; ctx.font = `600 ${px}px ${FONT}`;
    const label = wrap(ctx, `${who.name ?? who.id}${more}`, bw - bh * 0.24, 1)[0];
    ctx.fillText(label, x + bh * 0.2, y + bh * 0.9);
    if (who.machine) {
      ctx.fillStyle = "#9aa3ad"; ctx.font = `400 ${px * 0.72}px ${FONT}`;
      ctx.fillText(wrap(ctx, String(who.machine), bw - bh * 0.24, 1)[0], x + bh * 0.2, y + bh * 0.98);
    }
  });
}

// --- employee of the month ----------------------------------------------------------------------
/** The framed certificate. `who` is { name, turns, seed }, or null while the post is vacant. */
export function employee(ctx, w, h, who, date, words) {
  const say = words.employee;
  ctx.fillStyle = "#fbfaf5"; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#c9a24a"; ctx.lineWidth = 10; ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.lineWidth = 2; ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.fillStyle = "#1f3a6e"; ctx.textAlign = "center";
  ctx.font = "700 44px Georgia, serif"; ctx.fillText(say.title[0], w / 2, 86);
  ctx.font = "italic 400 38px Georgia, serif"; ctx.fillText(say.title[1], w / 2, 130);
  ctx.fillStyle = "#6b7280"; ctx.font = `400 22px ${FONT}`;
  ctx.fillText(`${say.months[date.getMonth()]} ${date.getFullYear()}`, w / 2, 164);
  const s = 240, px = (w - s) / 2, py = 184;
  const sky = ctx.createLinearGradient(0, py, 0, py + s);
  sky.addColorStop(0, "#bcd6ea"); sky.addColorStop(1, "#e8eef2");
  ctx.fillStyle = sky; ctx.fillRect(px, py, s, s);
  if (who) {
    face(ctx, px, py, s, lookOf(who.seed ?? who.name, who.name));
  } else { // nobody has finished a turn yet
    ctx.fillStyle = "#9aa3ad"; ctx.fillRect(px + s * 0.27, py + s * 0.22, s * 0.46, s * 0.48); ctx.fillRect(px + s * 0.12, py + s * 0.78, s * 0.76, s * 0.22);
    ctx.fillStyle = "#e8eef2"; ctx.font = `700 ${s * 0.36}px ${FONT}`; ctx.fillText("?", w / 2, py + s * 0.6);
  }
  ctx.strokeStyle = "#1f3a6e"; ctx.lineWidth = 3; ctx.strokeRect(px, py, s, s);
  ctx.fillStyle = "#1c2440";
  const name = fit(ctx, who ? String(who.name) : say.nobody, w - 90, 1, [46, 40, 34, 28, 24], (size) => `700 ${size}px ${FONT}`);
  ctx.fillText(name.lines[0], w / 2, 478);
  ctx.fillStyle = "#3d4658"; ctx.font = `400 24px ${FONT}`;
  const turns = Math.max(0, Math.round(Number(who?.turns) || 0));
  ctx.fillText(who ? say.turns(turns) : say.vacant, w / 2, 514);
  ctx.fillStyle = "#8b93a1"; ctx.font = `italic 400 17px Georgia, serif`;
  ctx.fillText(who ? say.prize : say.apply, w / 2, 544);
  if (who) { // the rosette
    ctx.fillStyle = "#c4473a"; ctx.beginPath(); ctx.moveTo(332, 400); ctx.lineTo(322, 446); ctx.lineTo(344, 432); ctx.lineTo(366, 446); ctx.lineTo(356, 400); ctx.fill();
    ctx.fillStyle = "#d8a53f"; ctx.beginPath(); ctx.arc(344, 394, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fbfaf5"; ctx.font = `700 30px ${FONT}`; ctx.fillText("1", 344, 405);
  }
}

// --- the server closet ----------------------------------------------------------------------------
/** The rack labels are one sheet: RACK_GRID cells, one per place in the racks. */
export const RACK_GRID = [4, 6];
/** Where the three lamps sit on a unit's front, as [x, y] in 0..1 of it (y down). */
export const RACK_LAMPS = [[0.09, 0.17], [0.175, 0.17], [0.26, 0.17]];

/** Every place in the racks: `units[i]` is { label, running }, or nothing for a blanking plate. */
export function rackLabels(ctx, w, h, units) {
  const [cols, rows] = RACK_GRID, cw = w / cols, ch = h / rows;
  for (let i = 0; i < cols * rows; i++) {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, unit = units[i];
    if (!unit) { // a blanking plate with its vents
      ctx.fillStyle = "#3a3e45"; ctx.fillRect(x, y, cw, ch);
      ctx.fillStyle = "#2b2e34";
      for (let k = 0; k < 6; k++) ctx.fillRect(x + 28, y + 26 + k * 20, cw - 56, 7);
      ctx.fillStyle = "#565b63";
      for (const [sx, sy] of [[10, 10], [cw - 16, 10], [10, ch - 16], [cw - 16, ch - 16]]) ctx.fillRect(x + sx, y + sy, 6, 6);
      continue;
    }
    ctx.fillStyle = "#1d2024"; ctx.fillRect(x, y, cw, ch);
    ctx.fillStyle = "#2c3036"; ctx.fillRect(x, y, cw, 4); ctx.fillRect(x, y + ch - 4, cw, 4); ctx.fillRect(x, y, 5, ch); ctx.fillRect(x + cw - 5, y, 5, ch);
    ctx.fillStyle = "#0c0d0f";
    for (const [lx, ly] of RACK_LAMPS) { ctx.beginPath(); ctx.arc(x + lx * cw, y + ly * ch, 9, 0, Math.PI * 2); ctx.fill(); }
    for (let k = 0; k < 9; k++) ctx.fillRect(x + cw * 0.42 + k * 15, y + 16, 8, 26); // vents
    // the label: printed tape, stuck on a little crooked
    const tilt = seeded(`unit:${unit.label}`).range(-0.025, 0.025);
    ctx.save();
    ctx.translate(x + cw / 2, y + ch * 0.6); ctx.rotate(tilt);
    ctx.fillStyle = "#f6f4ec"; ctx.fillRect(-cw / 2 + 14, -ch * 0.24, cw - 28, ch * 0.48);
    ctx.fillStyle = "#17191c"; ctx.textAlign = "center";
    const text = fit(ctx, unit.label || "shell", cw - 44, 2, [40, 34, 28, 24, 20, 17], (px) => `700 ${px}px ${MONO}`);
    text.lines.forEach((line, k) => ctx.fillText(line, 0, (k - (text.lines.length - 1) / 2) * text.size * 1.08 + text.size * 0.34));
    ctx.restore();
    ctx.fillStyle = unit.running ? "#7d8792" : "#59606a"; ctx.textAlign = "right"; ctx.font = `400 15px ${MONO}`;
    ctx.fillText(unit.running ? "RUN" : "IDLE", x + cw - 14, y + ch - 12);
  }
}
