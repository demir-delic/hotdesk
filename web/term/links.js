// Links on a terminal's screen: what may be a file path, and where a link stands that runs
// over more than one row. This only says what looks like a path; whether it is one is for the
// Hotdesk server to say (POST /api/open with `look`), which knows the terminal's folder and
// what exists there.
//
// The pattern is Ghostty's for file paths, as Herdr uses it (herdr-app/src/links.rs): a path
// that starts at a root (/, ~/, ./, ../, $VAR/, .name/) and may run on over words with spaces,
// or a bare one with a folder in it (web/term/view.js). Wider than Herdr's in two ways, which
// cost nothing because the server has the last word: a bare path needs no dot (server/features),
// and a plain file name with an extension counts (NOTES.md, view.js:120), which the server
// finds when it lies in the terminal's own folder.

const W = "\\p{L}\\p{N}_"; // a word character, inside a class
const PC = `[${W}\\-.~:\\/?#@!$&*+;=%]`; // what a path may be written with
const AFTER_NO_WORD = `(?<![${W}])`;
const NO_COLON_LAST = "(?<!:)";
const DOTTED = `(?=${PC}*\\.)`, UNDOTTED = `(?!${PC}*\\.)`;
// Another word of the same path: after a space, and not the start of a path or an address of its own.
const WORD = `(?<!:) (?![${W}]+:\\/\\/)(?!\\.{0,2}\\/)(?!~\\/)`;
const ROOT = `(?:\\.\\.\\/|\\.\\/|${AFTER_NO_WORD}~\\/|(?:[${W}][${W}\\-.]*\\/)*${AFTER_NO_WORD}\\$[A-Za-z_][${W}]*\\/|\\.[${W}][${W}\\-.]*\\/|(?<![${W}~\\/])\\/(?!\\/))`;
const ROOTED = `${ROOT}(?:${DOTTED}${PC}+(?:${WORD}${PC}*[\\/.])*${NO_COLON_LAST}|${UNDOTTED}${PC}+(?:${WORD}${PC}+)*${NO_COLON_LAST})`;
const BARE = `(?<!\\$\\d*)${AFTER_NO_WORD}[${W}][${W}\\-.]*\\/${PC}+${NO_COLON_LAST}`;
const NAME = `(?<![${W}\\-.~\\/$@:])[${W}][${W}\\-]*(?:\\.[\\p{L}][${W}\\-]*)+(?::\\d+(?::\\d+)?)?(?![${W}\\/])`;
const PATH_AT = new RegExp(`${ROOTED}|${BARE}|${NAME}`, "gu");
const URL_AT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/giu;

/**
 * The runs of `text` that may be file paths, in order: `[{ index, text }]`. What is part of a
 * web address is left out.
 */
export function pathsIn(text) {
  const urls = [...text.matchAll(URL_AT)].map((m) => [m.index, m.index + m[0].length]);
  const out = [];
  for (const m of text.matchAll(PATH_AT)) {
    const from = m.index, to = from + m[0].length;
    if (urls.some(([a, b]) => from < b && to > a)) continue;
    out.push({ index: from, text: m[0] });
  }
  return out;
}

// --- a link that runs over more than one row --------------------------------------------------
// Herdr's way (herdr-app/src/vt.rs, link_at), rule for rule. Rows the terminal wrapped itself
// are read as one line, also where they have scrolled out of view. Then the rows around are
// tried joined, their indentation dropped, for what a full-screen program such as Claude Code
// broke onto new lines itself: only across rows that reach the right edge, only where the word
// under the pointer runs into one, and only for what `find` then says is there.
const REACH = 32; // rows: an address longer than this is not one worth finding
const BROKEN = 4; // rows up and rows down that a program may have broken a path over
const EDGE = 4; // cells a program may leave blank at the edge of its own width

const blankAt = (row, spot) => row.text[spot.at] === " ";

/** Whether a row runs on into the next: the terminal wrapped it, or it reaches the right edge, where a program breaks a line too long to fit. */
function runsOn(row, cols) {
  if (row.wraps) return true;
  const last = row.spots.findLast((s) => !blankAt(row, s));
  return Boolean(last) && last.x + last.width + EDGE >= cols;
}

/**
 * The text of some rows and where each character shows: `{ text, spots }`. Where a row does not
 * wrap, it loses its trailing blanks and the next row its leading ones, so that a path a
 * program broke across them reads whole.
 */
function joinRows(rows) {
  let text = "";
  const spots = [];
  rows.forEach((row, i) => {
    let start = 0, end = row.spots.length;
    if (i > 0 && !rows[i - 1].wraps) {
      start = row.spots.findIndex((s) => !blankAt(row, s));
      if (start < 0) start = end;
    }
    if (i + 1 < rows.length && !row.wraps) end = row.spots.findLastIndex((s) => !blankAt(row, s)) + 1;
    if (start >= end) return;
    const from = row.spots[start].at, to = end < row.spots.length ? row.spots[end].at : row.text.length;
    const shift = text.length - from;
    text += row.text.slice(from, to);
    for (let k = start; k < end; k++) spots.push({ ...row.spots[k], at: row.spots[k].at + shift });
  });
  return { text, spots };
}

/** The run of text without whitespace at `at`, as `[from, to]`; empty on whitespace. */
function wordAt(text, at) {
  const space = (i) => /\s/.test(text[i]);
  if (at >= text.length || space(at)) return [at, at];
  let from = at, to = at;
  while (from > 0 && !space(from - 1)) from--;
  while (to < text.length && !space(to)) to++;
  return [from, to];
}

/**
 * The link at a cell of the visible screen: `{ …what find or marked said, text, spans }`, with
 * `spans` the cells it shows in, `[{ y, from, to }]`, one for each row of the visible screen
 * it stands on; or null.
 *
 * @param grid   the engine: `{ cols, rows, top, linkRow(y) }` (engine.js)
 * @param find   `(text, at, joined) -> { from, to, … } | null`: the link in `text` that covers
 *               position `at`. `joined` says that the text is rows a program broke, glued
 *               together: nothing there can say where a web address ends, so only what is
 *               known to exist should be found in it. Of several, the longest is taken.
 * @param marked `(uri) -> { … } | null | undefined`: what the address of a link the program
 *               marked itself (OSC 8) opens; null for nothing; undefined when it is not for
 *               this page to open, and the text under it is read instead.
 */
export function linkAt(grid, col, row, find, marked = () => undefined) {
  const top = grid.top;
  if (top === null || col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return null;
  const read = new Map();
  const rowAt = (y) => {
    if (!read.has(y)) read.set(y, y < 0 ? null : grid.linkRow(y));
    return read.get(y);
  };
  const hovered = top + row;
  let first = hovered, last = hovered;
  while (first > 0 && hovered - first < REACH && rowAt(first - 1)?.wraps) first--;
  while (last - hovered < REACH && rowAt(last)?.wraps && rowAt(last + 1)) last++;
  let rows = [];
  for (let y = first; y <= last; y++) {
    const r = rowAt(y);
    if (!r) break;
    rows.push(r);
  }
  const here = (spots) => spots.findIndex((s) => s.y === hovered && s.x <= col && col < s.x + s.width);
  const spansOf = (spots) => {
    const spans = [];
    for (const s of spots) {
      const y = s.y - top, to = s.x + s.width - 1;
      if (y < 0 || y >= grid.rows) continue; // scrolled out of view
      const before = spans.at(-1);
      if (before?.y === y) before.to = to;
      else spans.push({ y, from: s.x, to });
    }
    return spans;
  };
  const linkIn = ({ text, spots }, at, joined) => {
    const found = find(text, spots[at].at, joined);
    if (!found) return null;
    return { ...found, text: text.slice(found.from, found.to), spans: spansOf(spots.filter((s) => s.at >= found.from && s.at < found.to)) };
  };

  const line = joinRows(rows);
  const at = here(line.spots);
  if (at < 0) return null;
  const uri = line.spots[at].uri;
  const mark = uri ? marked(uri) : undefined;
  if (mark !== undefined) {
    if (!mark) return null;
    let a = at, b = at + 1;
    while (a > 0 && line.spots[a - 1].uri === uri) a--;
    while (b < line.spots.length && line.spots[b].uri === uri) b++;
    return { ...mark, text: uri, spans: spansOf(line.spots.slice(a, b)) };
  }
  const hit = linkIn(line, at, false);

  // Lines a program broke itself.
  const [wordFrom, wordTo] = wordAt(line.text, line.spots[at].at);
  const above = [], below = [];
  if (!line.text.slice(0, wordFrom).trim()) {
    for (let y = first - 1; y >= Math.max(0, first - BROKEN); y--) {
      const r = rowAt(y);
      if (!r || !runsOn(r, grid.cols)) break;
      above.unshift(r);
    }
  }
  if (!line.text.slice(wordTo).trim() && rows.length && runsOn(rows.at(-1), grid.cols)) {
    for (let y = last + 1; y <= last + BROKEN; y++) {
      const r = rowAt(y);
      if (!r) break;
      below.push(r);
      if (!runsOn(r, grid.cols)) break;
    }
  }
  const group = rows.length;
  rows = [...above, ...rows, ...below];
  // Fewest rows first; the longest link wins, so that a break next to a slash does not stop at
  // the folder before it. A join that leaves the word under the pointer as it was finds nothing new.
  const tried = new Set([line.text.slice(wordFrom, wordTo)]);
  let best = hit;
  for (let more = 1; more <= above.length + below.length; more++) {
    for (let up = Math.max(0, more - below.length); up <= Math.min(more, above.length); up++) {
      const start = above.length - up;
      const joined = joinRows(rows.slice(start, start + group + more));
      const spot = here(joined.spots);
      if (spot < 0) continue;
      const [from, to] = wordAt(joined.text, joined.spots[spot].at);
      const word = joined.text.slice(from, to);
      if (tried.has(word)) continue;
      tried.add(word);
      const found = linkIn(joined, spot, true);
      if (found && found.text.length > (best?.text.length ?? 0)) best = found;
    }
  }
  return best;
}

/** The path a `file://` address of this machine names (with `#L12` kept at its end), or null. */
export function fileUrlPath(url) {
  if (!/^file:\/\//i.test(url)) return null;
  try {
    const u = new URL(url);
    if (u.host && u.host.toLowerCase() !== "localhost") return null;
    const path = decodeURIComponent(u.pathname);
    return path.startsWith("/") ? path + (/^#L\d+/.test(u.hash) ? u.hash : "") : null;
  } catch {
    return null;
  }
}
