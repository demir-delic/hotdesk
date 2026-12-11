// A made-up terminal for `npm run demo`: enough of a Claude Code screen to type at, answer a
// dialog and see the card work, without herdr-core. It has the same surface as a Viewer in
// core.js, so the WebSocket relay does not know the difference.
//
// What is typed and sent stays on the screen, the last three messages of it, also when the
// terminal is looked at again later: a screen belongs to its terminal, not to who looks. A
// person's terminal lays a long message out as Claude Code does: broken at spaces where it
// can, a word too long for a row broken at the edge, and the rows after the first indented. A
// shell's writes it in one piece and leaves the wrapping to the terminal. So both kinds of a
// path or an address that runs over two rows can be tried here (web/term/links.js).
//
// Under what was typed stands what the session has done since: each tool call and what came
// back (the demo's `conversation`), so that a card shows work going on.
import { EventEmitter } from "node:events";

const ESC = "\x1b";
// What is typed, key by key: an arrow arrives as an escape sequence and is one key, not Esc and two letters.
const KEYS = /\x1b\[[0-9;:]*[A-Za-z~]|\x1bO[A-Za-z]|[\s\S]/gu;
const UP = /^\x1b(?:\[|O)A$/, DOWN = /^\x1b(?:\[|O)B$/;
const dim = (s) => `${ESC}[2m${s}${ESC}[22m`;
const bold = (s) => `${ESC}[1m${s}${ESC}[22m`;
const tint = (n, s) => `${ESC}[38;5;${n}m${s}${ESC}[39m`;

const SHOWN = 3; // messages
const SAID = new WeakMap(); // a demo core -> terminal id -> what was typed there, newest last

/** What was typed into a terminal of this demo and is still on its screen, newest last: for whoever reads the screen as text. */
export const typed = (demo, id) => SAID.get(demo)?.get(id) ?? [];

/** How many cells a line of the screen takes up: its characters without the colours. */
const cells = (line) => [...line.replace(/\x1b\[[0-9;]*m/g, "")].length;

/** A message in rows of at most `width` characters, as a full-screen program lays it out itself. */
export function broken(text, width) {
  const rows = [];
  let row = [];
  for (const word of text.split(/ +/)) {
    let rest = [...word];
    if (row.length && row.length + 1 + rest.length <= width) {
      row.push(" ", ...rest);
      continue;
    }
    if (row.length && rest.length <= width) {
      rows.push(row.join(""));
      row = rest;
      continue;
    }
    // A word too long for any row starts where the row stands and is broken at the edge.
    if (row.length) row.push(" ");
    while (row.length + rest.length > width) {
      const room = Math.max(0, width - row.length);
      rows.push([...row, ...rest.slice(0, room)].join("").trimEnd());
      rest = rest.slice(room);
      row = [];
    }
    row = rest;
  }
  if (row.length) rows.push(row.join(""));
  return rows;
}

export class DemoViewer extends EventEmitter {
  open = true;
  #demo;
  #id;
  #observe;
  #draft = "";
  #said; // what was typed into this terminal, newest last: the same list for whoever looks at it
  #shown = "";
  #onAgents = () => this.#paint();

  /** @param demo the DemoCore, for the agent's record and for acting on what is typed */
  constructor(demo, id, { cols, rows, observe }) {
    super();
    this.#demo = demo;
    this.#id = id;
    this.#observe = observe;
    if (!SAID.has(demo)) SAID.set(demo, new Map());
    const all = SAID.get(demo);
    if (!all.has(id)) all.set(id, []);
    this.#said = all.get(id);
    this.cols = cols;
    this.rows = rows;
  }

  start() {
    this.#demo.on("agents", this.#onAgents);
    this.#paint(true);
  }

  write(bytes) {
    if (!this.open || this.#observe) return;
    const a = this.#agent();
    if (!a) return;
    for (const ch of bytes.toString("utf8").match(KEYS) ?? []) {
      const code = ch.codePointAt(0);
      if (a.state === "blocked" && this.#demo.trustCursor(this.#id)) {
        // the trust dialog has no numbers: the arrows move the cursor, Enter confirms the choice it
        // is on, and Esc cancels, which is "No, exit"
        if (UP.test(ch) || DOWN.test(ch)) this.#demo.moveTrustCursor(this.#id, DOWN.test(ch));
        else if (ch === "\r") this.#try(() => this.#demo.answer(this.#id, "↵"));
        else if (ch === ESC) this.#try(() => this.#demo.answer(this.#id, this.#demo.trustCursor(this.#id) === "yes" ? "↑" : "↵"));
      } else if (a.state === "blocked") {
        // a dialog is open: only its keys do anything, as in the real thing
        if (ch >= "1" && ch <= "3") this.#try(() => this.#demo.answer(this.#id, ch));
        else if (ch === ESC) this.#try(() => this.#demo.answer(this.#id, "3"));
      } else if (ch === "\r") {
        const text = this.#draft.trim();
        this.#draft = "";
        if (text) {
          this.#said.push(text);
          if (this.#said.length > SHOWN) this.#said.shift();
          this.#try(() => this.#demo.send(this.#id, text));
        }
      } else if (code === 0x7f) this.#draft = [...this.#draft].slice(0, -1).join("");
      else if (code === 0x15) this.#draft = ""; // Ctrl+U, which is also what Cmd+Backspace sends
      else if (code >= 0x20) this.#draft += ch;
    }
    this.#paint(true);
  }

  auto() {}
  focus() {}
  facts() {}
  credit() {}

  resize(cols, rows) {
    if (this.#observe) return;
    this.cols = cols;
    this.rows = rows;
    this.#paint(true);
  }

  detach() {
    this.end("detached");
  }

  end(reason) {
    if (!this.open) return;
    this.open = false;
    this.#demo.off("agents", this.#onAgents);
    this.emit("close", reason);
  }

  #agent() {
    return this.#demo.agents.find((a) => a.id === this.#id);
  }

  #try(act) {
    try {
      act();
    } catch { /* the agent moved on between the paint and the key */ }
  }

  #paint(force = false) {
    if (!this.open) return;
    const a = this.#agent();
    if (!a) return this.end("the terminal has ended");
    const trust = this.#demo.trustCursor(this.#id); // at the trust dialog: where its cursor is
    const key = JSON.stringify([a.state, a.msg, a.title, a.kind, trust, this.#draft, this.#said, this.cols, this.rows, this.#demo.conversation(this.#id)]);
    if (!force && key === this.#shown) return;
    this.#shown = key;

    const w = Math.max(20, this.cols);
    const clip = (s) => [...s].slice(0, w - 2).join("");
    const lines = [
      tint(208, " ✻ ") + bold("Claude Code") + dim(`   demo terminal ${a.id}`),
      dim(`   ${clip(a.cwd)}`),
      "",
      // (what somebody was told last is their title too, and stands below: not twice)
      ...(a.person && this.#said.at(-1) === a.title ? [] : [`${dim(">")} ${clip(a.title)}`, ""]),
    ];
    for (const text of this.#said) {
      if (a.person) lines.push(...broken(text, w - 4).map((row, i) => `${i ? " " : dim(">")} ${row}`), "");
      else lines.push(`${dim("$")} ${text}`, ""); // longer than a row: the terminal wraps it
    }
    // what the session has done since it was last told something: each tool call and what came back, as Claude Code draws them
    for (const row of this.#demo.conversation(this.#id)) {
      const text = clip(row);
      lines.push(text.startsWith("⏺") ? `${tint(34, "⏺")}${text.slice(1)}` : /^\s+\d+ -/.test(text) ? tint(160, text) : /^\s+\d+ \+/.test(text) ? tint(34, text) : dim(text));
    }
    if (a.state === "working") lines.push(`${tint(208, "✻")} ${clip(a.msg || "Working…")} ${dim("(esc to interrupt)")}`);
    else if (a.state === "done") lines.push(`${tint(34, "⏺")} Done.`);
    else if (a.state === "error") lines.push(`${tint(160, "⏺")} ${clip(a.msg || "Something went wrong")}`);
    else if (a.state === "blocked" && trust) {
      // as Claude Code asks about a folder it has not seen: two choices without numbers
      const choice = (on, text) => (on ? ` ${tint(33, "❯")} ${text}` : `   ${text}`);
      lines.push(" Accessing workspace:", "", ` ${bold(clip(a.cwd))}`, "", " Quick safety check: Is this a project you created or one you trust?", "",
        choice(trust === "no", "No, exit"), choice(trust === "yes", "Yes, I trust this folder"), "", dim(" Enter to confirm · Esc to cancel"));
    } else if (a.state === "blocked") {
      lines.push(` ${bold(clip(a.msg))}`, "");
      if (a.kind === "auth") lines.push(" Run /login to sign in again.");
      else if (a.kind === "question") lines.push(` ${tint(33, "❯")} 1. Keep it behind a flag`, "   2. Remove it", "   3. Something else");
      else lines.push(` ${tint(33, "❯")} 1. Yes`, "   2. Yes, and don't ask again", "   3. No, and tell Claude what to do differently (esc)");
    }
    // the prompt box sits at the bottom of the screen, as in a full-screen Claude Code
    const rule = dim("─".repeat(w));
    const box = [rule, `${tint(33, "❯")} ${clip(this.#draft)}`, rule, dim(clip("  ⏵⏵ demo · nothing typed here leaves the office"))];
    const room = Math.max(0, this.rows - box.length);
    // A line longer than the screen is wide takes more rows than one: the oldest lines go until the rest fits.
    const tall = (line) => Math.max(1, Math.ceil(cells(line) / w));
    const body = lines.slice();
    let used = body.reduce((n, line) => n + tall(line), 0);
    while (body.length && used > room) used -= tall(body.shift());
    while (used++ < room) body.push("");
    const col = Math.min(w, 3 + [...clip(this.#draft)].length);
    // Each row is erased before it is written (which also ends a wrap it had), and what is left of it after:
    // but not after a line that ends at the right edge, where that would take the last character.
    const row = (line) => `${ESC}[K${line}${cells(line) && cells(line) % w === 0 ? "" : `${ESC}[K`}`;
    const out = `${ESC}[?25l${ESC}[H${[...body, ...box].map(row).join("\r\n")}${ESC}[${room + 2};${col}H${ESC}[?25h`;
    this.emit("data", Buffer.from(out));
  }
}
