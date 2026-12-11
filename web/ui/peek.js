// A peek: somebody's last lines without selecting them. The pointer resting on a person (in the
// office, on their name tag, on their row of the roster) brings up a small panel beside it with
// who they are, how they are and what is on their screen right now; "Peek" in their menu pins
// it, and so does a click on one of Claude Code's own helpers, whose peek is the last of its
// transcript (it has no screen).
//
// Nothing is selected and nothing attached, so their terminal keeps the size it has: the
// server reads the screen as text (`POST /api/peek`). It is asked once a second while a peek
// is up and never otherwise, and nothing here runs in a frame.
//
// Under the pointer the panel takes no clicks and is gone when the pointer leaves. Pinned, it
// stays: it can be scrolled and selected in (what is selected is left alone: nothing is read
// meanwhile), offers their terminal, and closes as the menu does (Esc, a press anywhere else,
// the wheel elsewhere, a window that changes size, a journey). Keys pressed in it are its own
// (index.html, data-keys="own"). Whoever it is about leaving takes a peek under the pointer
// along; a pinned one keeps what it read last, and says so.
//
// It comes up whole, with what the server said in it, and stays where it came up: beside the
// pointer and never under it, clear of an open card and of the top bar where there is room.
//
// A screen is made readable for a panel far narrower than it (`readable`, below): a terminal
// nobody views is 200 columns wide.
import { STATUS_COLOR } from "../people/figure.js";
import { $, ago, el, helperOf, setText, spaceTab } from "./dom.js";
import { typingAction } from "./keymap.js";
import { STATE_WORD, toolWord } from "./menu.js";

const REST = 500; // ms the pointer has to rest on somebody before their peek comes up
const WARM = 160; // and on the next one, when a peek was up a moment ago: going down the roster, each has theirs at once
const EVERY = 1000; // ms from one asking of the server to the next, while a peek is up
const LATE = 250; // ms a panel waits for the server's first word before it shows without it
const CLEAR = 14; // px round the pointer that a panel under it keeps clear of
const ROOM = 280; // px of height above or below worth putting a panel into, rather than over an open card
const MOST_ROWS = 240; // rows of a screen that are drawn at most: the last ones

// --- a screen, made readable ---------------------------------------------------------------------
// What a program draws a frame with (Claude Code: the box round a question, the rules above and
// below where it is typed to).
const TOP = /^\s*[╭┌┏╔][─━═╌┄ ].*[╮┐┓╗]$/u, BOTTOM = /^\s*[╰└┗╚][─━═╌┄ ].*[╯┘┛╝]$/u;
const ACROSS = /^\s*[├┝┠╟╞][─━═╌┄ ]*[┤┥┨╢╡]$/u, RULE = /^\s*(?:[─━═╌╍┄┅┈┉]{4,}|-{8,}|={8,}|_{8,})$/u;
const SIDES = /^(\s*)[│┃║](.*)[│┃║]$/u;
const DRAWN = /[╭╮╰╯┌┐└┘┏┓┗┛╔╗╚╝─━═╌┄]+/gu;
// What a row of its own begins with: a turn, a result, an item of a list. Such a row is never
// the rest of the paragraph above it.
const MARK = /^(?:[⏺●❯>•*✻✽✢✳✶·⎿-]|\d{1,3}[.)])\s+/u;

/**
 * A terminal's screen as what a narrow panel can show: a list of
 *
 *   { gap }                      one or more empty rows
 *   { rule }                     a rule right across
 *   { edge: "top" | "bottom", title }   where a frame begins and ends, with what is written into its top
 *   { text, indent, hang, parts, dim }  a row, or a paragraph put together again: `indent` is how
 *                                far in it begins and `hang` how much further what is folded goes
 *                                on, in columns; `parts` is the row cut where it has wide gaps
 *                                (the first at the left edge, the last at the right); `dim` a result
 *
 * each with `framed` when it stands inside a frame. Rows are trimmed at the right, and what
 * follows the last row with anything on it is dropped. Rows the program broke at its right edge
 * are joined back into paragraphs: where the first word of the next row would not have fitted
 * on this one, and the next row goes on at the same indent without a mark of its own. `cols`
 * is how wide the terminal is; without it nothing is joined.
 */
export function readable(lines, cols = 0) {
  const rows = lines.map((line) => String(line ?? "").replace(/\s+$/u, ""));
  while (rows.length && !rows.at(-1)) rows.pop();
  while (rows.length && !rows[0]) rows.shift();
  const out = [];
  let framed = false;
  for (const row of rows.slice(-MOST_ROWS)) {
    const last = out.at(-1);
    if (TOP.test(row)) { framed = true; out.push({ edge: "top", title: row.replace(DRAWN, " ").trim(), framed }); continue; }
    if (BOTTOM.test(row)) { out.push({ edge: "bottom", framed: true }); framed = false; continue; }
    if (ACROSS.test(row) || RULE.test(row)) { out.push({ rule: true, framed }); continue; }
    const sides = SIDES.exec(row);
    if (sides) framed = true; // a frame whose top has scrolled away is one all the same
    else if (framed && row) framed = false; // and one that was never closed ends where its sides do
    // The row's own text, where it begins and ends on the screen, and how far the program could have written.
    const inner = sides ? sides[2].replace(/\s+$/u, "") : row;
    if (sides && RULE.test(inner)) { out.push({ rule: true, framed: true }); continue; } // a rule drawn inside a frame, short of its sides
    const from = (sides ? sides[1].length + 1 : 0), text = inner.trimStart();
    if (!text) { if (last && !last.gap) out.push({ gap: true, framed: Boolean(sides) }); continue; }
    const indent = inner.length - text.length;
    const item = {
      text, indent, hang: MARK.exec(text)?.[0].length ?? 0, framed: Boolean(sides), dim: text.startsWith("⎿"),
      end: from + inner.length, room: sides ? row.length - 2 : cols, wide: / {5,}/u.test(text),
    };
    // The rest of the paragraph above: that row was full (this one's first word would not have fitted on it).
    const word = /^\S+/u.exec(text)[0].length;
    if (cols && last?.text && last.framed === item.framed && !last.wide && !item.wide && !MARK.test(text) && indent === last.indent + last.hang
      && last.end > last.room / 2 && last.end + 1 + word > last.room - 2) {
      last.text += ` ${text}`;
      last.end = item.end;
      continue;
    }
    out.push(item);
  }
  for (const item of out) {
    if (item.wide) item.parts = item.text.split(/ {5,}/u);
    delete item.end; delete item.room; delete item.wide;
  }
  while (out.at(-1)?.gap) out.pop();
  return out;
}

/** The nodes of a screen (see `readable`). */
function screenNodes(items) {
  return items.map((item) => {
    const framed = item.framed ? " framed" : "";
    if (item.gap) return el("div", `gap${framed}`);
    if (item.rule) return el("div", `rule${framed}`);
    if (item.edge) {
      const node = el("div", `edge ${item.edge}`);
      if (item.title) node.append(el("span", "", item.title));
      return node;
    }
    const node = el("div", `line${framed}${item.dim ? " dim" : ""}${item.parts ? " parted" : ""}`);
    // Folded where the panel ends, and going on under where the row's own words begin.
    node.style.setProperty("--in", Math.min(item.indent + item.hang, 24));
    if (item.hang) node.style.setProperty("--hang", Math.min(item.hang, 24));
    if (item.parts) node.append(...item.parts.map((part) => el("span", "", part)));
    // (a mark stays with the word after it: followed by a path too long for the row, it would otherwise be left on a row of its own)
    else node.textContent = item.hang ? `${item.text.slice(0, item.hang).replace(/ /gu, " ")}${item.text.slice(item.hang)}` : item.text;
    return node;
  });
}

const clock = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/**
 * The nodes of the last of a helper's transcript: `[{ kind, text, at }]`, oldest first. `kind`
 * is "task" (what it was asked to do), "says" (its own words), "tool" (the tool it took up, and
 * the one thing that says what for: a command, a path, a pattern) or "result" (what came back).
 */
function transcriptNodes(lines) {
  let told = "";
  return lines.map((line) => {
    const kind = ["task", "says", "tool", "result"].includes(line.kind) ? line.kind : "says";
    const node = el("div", `said ${kind}${kind === "result" && line.error ? " failed" : ""}`), text = String(line.text ?? ""); // (a result says when the tool failed)
    if (kind === "task") node.append(el("i", "", "Task"));
    if (kind === "tool") {
      // The tool's name is set apart from what it is at: the server says it by itself (`name`), and it is how the text begins.
      const tool = typeof line.name === "string" && line.name ? line.name : /^[\w.-]+/u.exec(text)?.[0] ?? "";
      const rest = tool && text.startsWith(tool) ? text.slice(tool.length).replace(/^[\s:]+/u, "") : text;
      if (tool) node.append(el("b", "", toolWord(tool)));
      node.append(el("span", "", rest));
    } else node.append(el("span", "", text));
    // When, to the minute, and only where it is another minute than the row above: a time that counts up would redraw the lot every second.
    const when = Number.isFinite(line.at) && kind !== "result" ? clock(line.at) : "";
    if (when && when !== told) node.append(el("time", "", (told = when)));
    return node;
  });
}

// --- the panel -----------------------------------------------------------------------------------
export class Peek {
  /**
   * @param on {
   *   subject(id)        what a terminal id stands for (main.js), or null
   *   read(id)           asks the server for their screen, or a helper's transcript: resolves to the answer of `POST /api/peek`
   *   select(id)         opens somebody's terminal
   *   detail(s)          what a subject is doing, in a line (the roster's)
   *   quiet()            true while no peek comes up under the pointer: a menu, a popover or a form is open, a journey is under way
   *   selected()         whose card is open (a terminal id), or null: theirs is in front of you already
   *   under(x, y)        who stands at that point of the window, in the office (a terminal id), or null
   *   card()             the rectangle of the open card, or null: a panel that can keep clear of it does
   *   closed(pinned)     the panel went away
   *   next()             the key for "peek at who needs you next" was pressed in a pinned panel
   *   now()              the office's clock, in ms
   * }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.shown = null; // what is up: { id, pinned, at, pointer, clear, source, over, side, key, gone, whole, placed, late } (see #show)
    this.resting = null; // the pointer is on somebody, not long enough yet: { id, timer }
    this.timer = null; // when the server is asked next
    this.wentAt = -Infinity; // when a peek under the pointer last went away
    this.shutAt = -Infinity; // when a press of the pointer last closed a pinned one (see `shutByThisClick`)
    this.asked = 0; // how often the server has been asked: tests count
    const panel = $("peek");
    panel.onkeydown = (ev) => this.#key(ev);
    panel.oncontextmenu = (ev) => { if (!ev.target.closest?.("#peek-body")) ev.preventDefault(); }; // in the text the browser's own menu copies
    panel.onmousedown = (ev) => { if (!ev.target.closest?.("#peek-body, button")) ev.preventDefault(); }; // a press on its trim leaves the keyboard where it is, in what was read
    $("peek-close").onclick = () => this.hide();
    $("peek-open").onclick = () => this.#open();
    // A press is not a rest, and it closes a peek like any menu: under the pointer wherever it
    // lands, pinned when it lands anywhere else. So does the wheel (what is under the pointer
    // moves), and the window changing size.
    addEventListener("pointerdown", (ev) => {
      this.#forget();
      if (!this.shown) return;
      if (this.shown.pinned) {
        if (ev.target.closest?.("#peek")) return;
        this.shutAt = ev.timeStamp;
      }
      this.hide();
    }, true);
    addEventListener("wheel", (ev) => {
      this.#forget();
      if (this.shown && !(this.shown.pinned && ev.target.closest?.("#peek"))) this.hide();
    }, { capture: true, passive: true });
    addEventListener("resize", () => this.hide());
  }

  get open() {
    return this.shown !== null;
  }

  /** Whether a peek is up that stays: one that was asked for, not one under the pointer. */
  get pinned() {
    return Boolean(this.shown?.pinned);
  }

  /** Who the peek that is up is about (a terminal id), or null. */
  get about() {
    return this.shown?.id ?? null;
  }

  /**
   * True once, for the click whose press has just closed a pinned peek: that click has done its
   * work, and must not go on to close the card as a click on the floor otherwise does.
   */
  shutByThisClick(now = performance.now()) {
    const just = now - this.shutAt < 1000;
    this.shutAt = -Infinity;
    return just;
  }

  /**
   * The pointer is on somebody. Once it has rested there for half a second their peek comes up
   * beside it, and stays until the pointer leaves them.
   * @param ev the pointer's event: a finger, or a button held down, brings up nothing
   * @param how `source`: the element the pointer is on (their row, their name tag), or nothing when
   *   they stand under it in the office; `clear()`: a rectangle the panel keeps clear of besides the pointer
   */
  rest(id, ev, how = {}) {
    if (this.shown?.pinned) return;
    if (ev.pointerType === "touch" || ev.buttons) return this.leave();
    const pointer = { x: ev.clientX, y: ev.clientY };
    if (this.shown?.id === id) { // theirs is up: it stays where it came up
      this.#forget();
      this.shown.pointer = pointer;
      return;
    }
    if (this.shown) this.hide(); // somebody else's
    this.#forget();
    const warm = performance.now() - this.wentAt < 600;
    this.resting = { id, timer: setTimeout(() => { this.resting = null; this.#show(id, { ...how, at: pointer, pinned: false }); }, warm ? WARM : REST) };
  }

  /** The pointer has left whoever it was on: nothing comes up, and what was up under it is gone. */
  leave() {
    this.#forget();
    if (this.shown && !this.shown.pinned) this.hide();
  }

  /**
   * Shows somebody's peek and keeps it up, with the keyboard in it.
   * @param how `at`: `{ x, y }`, where it was asked for; `over`: put its corner there (it takes a
   *   menu's place) rather than beside it; `clear()`: a rectangle it keeps clear of
   * @returns whether it is up
   */
  pin(id, how = {}) {
    this.hide();
    return this.#show(id, { at: { x: Math.round(this.size().w / 2) - 260, y: Math.round(this.size().h * 0.3) }, ...how, pinned: true });
  }

  hide() {
    this.#forget();
    const was = this.shown;
    if (!was) return;
    const panel = $("peek"), held = panel.contains(document.activeElement);
    this.shown = null;
    clearTimeout(this.timer);
    clearTimeout(was.late);
    panel.style.opacity = "";
    panel.hidden = true;
    $("peek-body").replaceChildren();
    if (held) document.activeElement.blur();
    if (!was.pinned) this.wentAt = performance.now();
    this.on.closed?.(was.pinned);
  }

  /**
   * Keeps what is up true: who they are and how they are, as the feed says now. A peek under the
   * pointer goes when the pointer is no longer on them (they walked on, their row moved), when
   * their card has been opened or something else of the page's has; a pinned one says so when
   * whoever it is about has left. Called once a second, and cheap.
   */
  refresh() {
    const shown = this.shown;
    if (!shown || shown.gone) return;
    const s = this.on.subject(shown.id);
    if (!s || s.person?.leaving) {
      if (!shown.pinned) return this.hide();
      // A pinned one stays to be read. What they wrote as they went is asked for once more (a helper's
      // transcript can be read for as long as its caller is there), and after that nothing is.
      const left = `${$("peek-name").textContent} has left: this is the last that was read.`;
      shown.gone = true;
      clearTimeout(this.timer);
      $("peek-open").hidden = true;
      this.#caption(left);
      this.#ask(true).then(() => { if (this.shown === shown) this.#caption(left); });
      return;
    }
    if (!shown.pinned) {
      const { x, y } = shown.pointer;
      const there = shown.source ? shown.source.contains(document.elementFromPoint(x, y)) : this.on.under(x, y) === shown.id;
      if (!there || this.on.quiet() || this.on.selected() === shown.id) return this.hide();
    }
    this.#head(s);
  }

  #forget() {
    clearTimeout(this.resting?.timer);
    this.resting = null;
  }

  #show(id, how) {
    const s = this.on.subject(id);
    if (!s || s.person?.leaving) return false;
    if (!how.pinned && (this.on.quiet() || this.on.selected() === id)) return false;
    const panel = $("peek");
    const shown = this.shown = {
      id, pinned: how.pinned, at: how.at, pointer: how.at, clear: how.clear ?? null, source: how.source ?? null, over: Boolean(how.over),
      side: null, key: null, gone: false, whole: false, placed: null, late: null,
    };
    panel.hidden = false;
    panel.classList.toggle("pinned", how.pinned);
    panel.style.maxHeight = "";
    // It comes up whole, with what the server said, and where it will stay: until that has come
    // (a moment as a rule) it has its place and nothing shows of it.
    panel.style.opacity = "0";
    shown.late = setTimeout(() => this.#appear(shown), LATE);
    this.#head(s);
    this.#body([el("p", "none", "…")], "");
    this.#caption("");
    this.#put();
    if (how.pinned) $("peek-body").focus({ preventScroll: true });
    this.#ask();
    return true;
  }

  /** The panel shows: what was read is in it, or the server is taking its time. */
  #appear(shown) {
    if (this.shown !== shown || shown.whole) return;
    shown.whole = true;
    clearTimeout(shown.late);
    $("peek").style.opacity = "";
  }

  /** Who, and how they are. A helper's says whose it is, what it was asked to do and the tool it is in. */
  #head(s) {
    const a = s.agent, own = Boolean(a.sub), helper = own || Boolean(s.person?.visitor), shown = this.shown;
    const caller = helper ? this.on.subject(a.parent) : null;
    const dot = $("peek-dot");
    dot.hidden = s.kind === "equipment";
    dot.style.background = STATUS_COLOR[a.state] ?? STATUS_COLOR.idle;
    setText($("peek-name"), s.name);
    const state = $("peek-state");
    setText(state, [STATE_WORD[a.state] ?? (s.kind === "equipment" ? "" : "Idle"), a.since ? ago(this.on.now() - a.since) : ""].filter(Boolean).join(" · "));
    state.dataset.state = a.state ?? "idle";
    setText($("peek-where"), [helper ? helperOf(caller?.name ?? "") : spaceTab(a), s.kind === "remote" ? a.machine : s.where,
      helper && a.tool ? `in ${toolWord(a.tool)}` : own ? "between tools" : ""].filter(Boolean).join(" · "));
    setText($("peek-what"), this.on.detail(s) ?? "");
    // Their terminal is one click away; a helper of Claude Code's own has none, so it is whoever called it in.
    const open = $("peek-open"), whose = own ? caller : s;
    open.hidden = !shown.pinned || !whose || shown.gone;
    setText(open, own ? `Open ${caller?.name ?? "their caller"}'s terminal` : s.kind === "equipment" ? "Open this terminal" : "Open their terminal");
    setText($("peek-hint"), shown.pinned ? "" : own ? "click: it stays" : "right click, Peek: it stays");
  }

  #open() {
    const s = this.shown ? this.on.subject(this.shown.id) : null;
    const id = s?.agent.sub ? s.agent.parent : s?.id;
    this.hide();
    if (id) this.on.select(id);
  }

  /** A line under what was read: how large their screen is, or why there is nothing. */
  #caption(text) {
    setText($("peek-caption"), text);
  }

  /** Puts `nodes` into the panel, unless that is what it shows already (`key` says what they were made of). */
  #body(nodes, key) {
    const shown = this.shown, body = $("peek-body");
    if (shown.key === key) return;
    // Whoever has scrolled up to read stays where they are; otherwise the last rows are the ones in sight.
    const stuck = shown.key === null || body.scrollTop + body.clientHeight >= body.scrollHeight - 4;
    shown.key = key;
    body.replaceChildren(...nodes);
    if (stuck) body.scrollTop = body.scrollHeight;
  }

  /** Whether something in a pinned panel is selected: then it is left as it is, or the selection would be lost with every reading. */
  #selecting() {
    const picked = getSelection?.();
    return Boolean(this.shown?.pinned && picked && !picked.isCollapsed && $("peek-body").contains(picked.anchorNode));
  }

  /** Asks the server once, shows what it says, and asks again a second later for as long as this peek is up. `last`: once more for somebody who has left, and then no more. */
  async #ask(last = false) {
    const shown = this.shown;
    if (!shown || (shown.gone && !last)) return;
    clearTimeout(this.timer);
    const again = () => { if (this.shown === shown && !shown.gone) this.timer = setTimeout(() => this.#ask(), EVERY); };
    if (document.hidden || this.#selecting()) return again(); // nobody is looking, or somebody is copying
    let answer;
    this.asked++;
    try {
      answer = await this.on.read(shown.id);
    } catch (err) {
      answer = { kind: "none", why: err.message };
    }
    if (this.shown !== shown || (shown.gone && !last)) return;
    if (!this.#selecting()) this.#fill(answer ?? {});
    again();
  }

  #fill(answer) {
    const lines = Array.isArray(answer.lines) ? answer.lines : [], read = this.shown.key && !this.shown.key.startsWith("none ");
    if (answer.kind !== "screen" && answer.kind !== "transcript" && read) {
      // Nothing to read this time (they have gone, the server did not answer): what was read before stays, and the reason stands under it.
      this.#caption(answer.why ?? answer.error ?? "There is nothing to read.");
      return;
    }
    if (answer.kind === "screen") {
      const items = readable(lines, answer.cols);
      this.#body(items.length ? screenNodes(items) : [el("p", "none", "Nothing on their screen.")], `screen ${answer.cols} ${JSON.stringify(lines)}`);
      this.#caption(answer.cols && answer.rows ? `Their screen, ${answer.cols}×${answer.rows}` : "Their screen");
    } else if (answer.kind === "transcript") {
      this.#body(lines.length ? transcriptNodes(lines) : [el("p", "none", "Nothing in their transcript yet.")], `transcript ${JSON.stringify(lines)}`);
      this.#caption("The last of their transcript");
    } else {
      const why = answer.why ?? answer.error ?? "There is nothing to read.";
      this.#body([el("p", "none", why)], `none ${why}`);
      this.#caption("");
    }
    this.#put();
    this.#appear(this.shown);
  }

  /**
   * Puts the panel where it belongs, inside the window. Under the pointer it stands beside it
   * and never under it: to the right of the pointer and of what it keeps clear of, else to the
   * left, else above or below; and it stays on the side it came up on. Pinned in a menu's
   * place, its corner is where the menu's was.
   */
  #put() {
    const shown = this.shown, panel = $("peek"), { w, h } = this.size(), edge = 8;
    const pw = panel.offsetWidth, ph = panel.offsetHeight, { x, y } = shown.at;
    const within = (value, low, high) => Math.max(low, Math.min(high, value));
    if (shown.placed) { // it stays where it came up: only one that has grown out of the window is moved back into it
      panel.style.top = `${Math.round(within(shown.placed.top, edge, Math.max(edge, h - edge - ph)))}px`;
      return;
    }
    let left, top;
    if (shown.over) [left, top] = [x, y];
    else {
      const c = shown.clear?.() ?? null, card = this.on.card?.() ?? null;
      const box = { left: Math.min(x - CLEAR, c?.left ?? Infinity), right: Math.max(x + CLEAR, c?.right ?? -Infinity), top: Math.min(y - CLEAR, c?.top ?? Infinity), bottom: Math.max(y + CLEAR, c?.bottom ?? -Infinity) };
      // (above, it keeps clear of the top bar where that leaves it room: the bar is what a glance at the office begins with)
      const bar = ($("top")?.getBoundingClientRect().bottom ?? 0) + 6, head = box.top - 10 - bar >= ROOM ? bar : edge;
      const beside = { right: box.right + 10, left: box.left - 10 - pw }, room = { above: box.top - 10 - head, below: h - edge - box.bottom - 10 };
      const inWindow = (name) => beside[name] >= edge && beside[name] + pw <= w - edge;
      const offCard = (from) => !card || from + pw <= card.left - 4 || from >= card.right + 4;
      // To the right or the left where that keeps clear of an open card too, else above or below
      // where there is room worth having, else beside it and over the card; and where no side
      // has room at all (a window as narrow as a phone), above or below, whichever has more.
      const side = shown.side ??= [
        ...["right", "left"].filter((name) => inWindow(name) && offCard(beside[name])),
        ...["above", "below"].filter((name) => room[name] >= ROOM),
        ...["right", "left"].filter(inWindow),
      ][0] ?? (room.above >= room.below ? "above" : "below");
      if (side === "right" || side === "left") {
        left = beside[side];
        top = y - Math.min(ph * 0.4, 120);
      } else {
        if (ph > room[side]) panel.style.maxHeight = `${Math.max(120, Math.round(room[side]))}px`;
        left = x - pw / 2;
        if (card && !offCard(within(left, edge, w - edge - pw)) && card.left - 8 - pw >= edge) left = card.left - 8 - pw; // beside the card, where it can be
        top = side === "above" ? box.top - 10 - Math.min(ph, Math.max(120, room.above)) : box.bottom + 10;
      }
    }
    top = within(top, edge, Math.max(edge, h - edge - panel.offsetHeight));
    panel.style.left = `${Math.round(within(left, edge, Math.max(edge, w - edge - pw)))}px`;
    panel.style.top = `${Math.round(top)}px`;
    if (shown.key) shown.placed = { top }; // with what the server said in it, this is its place
  }

  #key(ev) {
    if (!this.shown?.pinned) return;
    if (ev.key === "Escape") this.hide();
    else if (typingAction(ev) === "peekNext") this.on.next?.(); // the key that brought it up: on to the next one
    else if (ev.key === "Enter" && !ev.target.closest?.("button") && !$("peek-open").hidden) this.#open();
    else return; // the arrows, Page Up and Down, Home and End scroll what was read, and ⌘C copies, as anywhere
    ev.preventDefault();
    ev.stopPropagation();
  }
}
