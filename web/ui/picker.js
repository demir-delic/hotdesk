// A picker over the roster, as Herdr has one on the same key: type a few letters of a name, a
// space, a folder or what someone is doing, and Enter opens their terminal. It lists what the
// roster lists, in the roster's order, shells and people on other machines included. Once
// something is typed it also offers the journeys there are: "fly", or a few letters of a place's
// name, list "Fly to …", and Enter takes the office there.
//
// The same field is the command palette, as in Herdr on ⇧⌘P: with ">" as the first thing typed
// it lists what Hotdesk can do instead (commands.js), each with the key it has, and Enter
// does it. ⇧⌘P opens it with the ">" already there; taking the ">" away is back among the people.
//
// Everything typed here is the picker's own (main.js leaves its keys alone, see OWN_KEYS there).
import { STATUS_COLOR } from "../people/figure.js";
import { fitCommand } from "./commands.js";
import { $, ago, el, helperOf, icon, setText, spaceTab, tilde } from "./dom.js";
import { PLANE, timeThere } from "./place.js";
import { groupOf, isAgent, rosterOrder } from "./roster.js";

const STATE_WORD = { blocked: "needs you", done: "finished", working: "working", idle: "idle", none: "terminal" };

/** What can be typed to find a subject, lower case: the name first, since a match there counts for more. */
function haystack(s) {
  const a = s.agent;
  return [s.name, a.id, a.space, a.tab, a.title, a.msg, tilde(a.cwd), a.machine, s.where, STATE_WORD[groupOf(s)], a.program]
    .map((part) => String(part ?? "").toLowerCase());
}

/**
 * How well a subject fits what was typed: every word has to be somewhere in it. Lower is
 * better: 0 a name that starts with the first word, 1 a name that holds it, 2 anything else;
 * null when a word is nowhere to be found.
 */
export function fit(s, words) {
  if (!words.length) return 2;
  const [name, ...rest] = haystack(s);
  const all = [name, ...rest].join("\n");
  if (!words.every((w) => all.includes(w))) return null;
  return name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2;
}

/** A journey as the picker lists it. Its id cannot be a terminal's: those have no colon in them. */
const journey = (p) => ({ id: `place:${p.id}`, place: p, name: `Fly to ${p.title}` });

/**
 * How well a journey fits what was typed, as `fit` says it for a subject. Nothing typed is
 * no fit at all: the picker opens as the roster, and a journey has to be asked for.
 */
export function fitPlace(p, words) {
  if (!words.length) return null;
  const name = `fly to ${p.title}`.toLowerCase(), title = String(p.title ?? "").toLowerCase();
  const all = [name, p.where, p.id, "journey travel place plane"].map((part) => String(part ?? "").toLowerCase()).join("\n");
  if (!words.every((w) => all.includes(w))) return null;
  return name.startsWith(words[0]) || title.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2;
}

export class Picker {
  /**
   * @param on {
   *   list() -> subjects       everything in the roster (see listing() in main.js)
   *   select(id), watch(id)    open their terminal, or only follow them
   *   places() -> places       where the office could fly to from here: `[{ id, title, where, zone }]`, none while a journey is under way
   *   travel(id)               take the office there
   *   closed(picked)           the picker went away; `picked` says whether something was chosen
   *   commands() -> commands   everything Hotdesk can do, as commands.js lists it
   *   refused(command)         a command that cannot be done right now was asked for
   *   now() -> ms
   * }
   */
  constructor(on) {
    this.on = on;
    this.shown = []; // what is listed right now, best fit first: subjects, and journeys (`place` set)
    this.rows = new Map(); // terminal id -> the parts of its row, kept from one second to the next so that a click lands
    this.at = null; // the id of the row the keys are on
    $("picker-text").oninput = () => { this.at = null; this.refresh(); };
    $("picker").onkeydown = (ev) => this.#key(ev);
    // A click anywhere else closes it, like any menu.
    addEventListener("pointerdown", (ev) => { if (this.open && !ev.target.closest?.("#picker")) this.hide(); }, true);
  }

  get open() {
    return !$("picker").hidden;
  }

  /** Whether it lists what Hotdesk can do, and not who is in the office: ">" is the first thing typed. */
  get commanding() {
    return this.open && $("picker-text").value.startsWith(">");
  }

  /** @param text what is in the field to begin with: ">" opens it as the command palette */
  show(text = "") {
    $("picker").hidden = false;
    const input = $("picker-text");
    input.value = text;
    this.at = null;
    this.refresh();
    input.focus();
    input.setSelectionRange(text.length, text.length);
  }

  /** @param picked whether it closes because something was chosen (then the keyboard is already on its way there) */
  hide(picked = false) {
    if (!this.open) return;
    $("picker").hidden = true;
    this.shown = [];
    this.rows.clear();
    $("picker-list").replaceChildren();
    this.on.closed(picked);
  }

  toggle() {
    if (this.open) this.hide();
    else this.show();
  }

  /** Brings the list up to date with the feed and with what is typed. Called every second while open. */
  refresh() {
    if (!this.open) return;
    const text = $("picker-text").value, commanding = text.startsWith(">");
    const words = (commanding ? text.slice(1) : text).toLowerCase().split(/\s+/).filter(Boolean);
    this.#mode(commanding);
    const found = [];
    if (commanding) {
      for (const c of this.on.commands?.() ?? []) {
        const score = fitCommand(c, words);
        if (score !== null) found.push({ s: c, score });
      }
    } else {
      for (const s of this.on.list().sort(rosterOrder)) {
        const score = fit(s, words);
        if (score !== null) found.push({ s, score });
      }
      for (const p of this.on.places?.() ?? []) {
        const score = fitPlace(p, words);
        if (score !== null) found.push({ s: journey(p), score });
      }
    }
    found.sort((a, b) => a.score - b.score); // stable: the roster's order within a score, and people before journeys; commands in the order of their table
    this.shown = found.map((f) => f.s);
    if (!this.shown.some((s) => s.id === this.at)) this.at = this.shown[0]?.id ?? null;
    const now = this.on.now();
    const live = new Set(this.shown.map((s) => s.id));
    for (const id of this.rows.keys()) if (!live.has(id)) this.rows.delete(id);
    // Only what is out of place is moved, as in the roster: a row under the pointer stays the same element.
    const box = $("picker-list");
    let at = box.firstChild;
    for (const s of this.shown) {
      const node = this.#row(s, now);
      if (node === at) at = at.nextSibling;
      else box.insertBefore(node, at);
    }
    while (at) {
      const next = at.nextSibling;
      at.remove();
      at = next;
    }
    $("picker-none").hidden = this.shown.length > 0;
  }

  /** What is said round the list goes by what is listed: people, or what Hotdesk can do. */
  #mode(commanding) {
    if (this.commands === commanding) return;
    this.commands = commanding;
    $("picker").setAttribute("aria-label", commanding ? "What Hotdesk can do" : "Go to someone");
    $("picker-keys-people").hidden = commanding;
    $("picker-keys-commands").hidden = !commanding;
    setText($("picker-none"), commanding ? "Hotdesk can do nothing by that name." : "Nobody, nothing and nowhere by that name.");
  }

  /** The row of a command: the same shape, with what it is called, how things stand, and the keys it has. */
  #command(c) {
    let row = this.rows.get(c.id);
    if (!row) {
      const root = el("div", "row command"), pick = el("button", "pick");
      const mark = el("i", "mark", "›"), main = el("span", "main"), name = el("b"), hint = el("span", "detail"), keys = el("span", "keys");
      pick.type = "button";
      pick.tabIndex = -1;
      main.append(name);
      pick.append(mark, main, hint, keys);
      root.append(pick);
      root.setAttribute("role", "option");
      root.dataset.id = c.id;
      root.dataset.state = "none";
      pick.onclick = () => this.#choose(c.id);
      root.onpointermove = () => { if (this.at !== c.id) this.#move(c.id); };
      row = { root, name, hint, keys, shown: null };
      this.rows.set(c.id, row);
    }
    row.root.classList.toggle("at", c.id === this.at);
    row.root.classList.toggle("off", Boolean(c.off));
    row.root.setAttribute("aria-selected", String(c.id === this.at));
    row.root.setAttribute("aria-disabled", String(Boolean(c.off)));
    setText(row.name, c.name);
    setText(row.hint, c.off || c.hint);
    const keys = c.keys.join(" ");
    if (keys !== row.shown) {
      row.shown = keys;
      row.keys.replaceChildren(...c.keys.map((key) => el("kbd", "", key)));
    }
    return row.root;
  }

  /** A row as the roster draws one (style.css, ".row"), with the state in words where the roster has headings. */
  #row(s, now) {
    if (s.run) return this.#command(s);
    if (s.place) return this.#flight(s, now);
    let row = this.rows.get(s.id);
    if (!row) {
      const root = el("div", "row"), pick = el("button", "pick");
      const dot = el("i", "dot"), main = el("span", "main"), name = el("b"), machine = el("span", "chip machine");
      const space = el("span", "space"), text = el("span", "detail"), since = el("span", "since");
      pick.type = "button";
      pick.tabIndex = -1; // the keyboard stays in the field above; the arrows move through the rows
      main.append(name, machine, space);
      pick.append(dot, main, text, since);
      root.append(pick);
      root.setAttribute("role", "option");
      root.dataset.id = s.id;
      pick.onclick = (ev) => this.#choose(s.id, ev.altKey);
      root.onpointermove = () => { if (this.at !== s.id) this.#move(s.id); };
      row = { root, dot, name, machine, space, text, since };
      this.rows.set(s.id, row);
    }
    const a = s.agent, agent = isAgent(s), group = groupOf(s);
    row.root.dataset.state = agent ? a.state ?? "idle" : "none";
    row.dot.style.background = agent ? STATUS_COLOR[a.state] ?? STATUS_COLOR.idle : "";
    row.root.classList.toggle("at", s.id === this.at);
    row.root.setAttribute("aria-selected", String(s.id === this.at));
    setText(row.name, s.name);
    setText(row.machine, a.machine ?? "");
    const helper = agent && Boolean(s.person?.visitor);
    row.root.classList.toggle("helper", helper);
    setText(row.space, agent ? (helper ? helperOf(this.shown.find((o) => o.id === a.parent)?.name ?? this.on.list().find((o) => o.id === a.parent)?.name) : spaceTab(a)) : a.machine ? "" : s.where || tilde(a.cwd));
    const what = agent ? (group === "blocked" ? a.msg || "needs you" : a.msg || a.title || "") : a.title && a.title !== s.name ? a.title : tilde(a.cwd);
    setText(row.text, what);
    setText(row.since, [STATE_WORD[group], a.since ? ago(now - a.since) : ""].filter(Boolean).join(" · "));
    return row.root;
  }

  /** The row of a journey: the same shape, with a paper plane where a person has their dot and the time of day there at the end. */
  #flight(s, now) {
    let row = this.rows.get(s.id);
    if (!row) {
      const root = el("div", "row"), pick = el("button", "pick");
      const plane = el("i", "plane"), main = el("span", "main"), name = el("b"), space = el("span", "space");
      const text = el("span", "detail", "Everybody comes along"), since = el("span", "since");
      plane.append(icon(PLANE, 12));
      pick.type = "button";
      pick.tabIndex = -1;
      main.append(name, space);
      pick.append(plane, main, text, since);
      root.append(pick);
      root.setAttribute("role", "option");
      root.dataset.id = s.id;
      root.dataset.state = "none";
      pick.onclick = () => this.#choose(s.id);
      root.onpointermove = () => { if (this.at !== s.id) this.#move(s.id); };
      row = { root, name, space, since };
      this.rows.set(s.id, row);
    }
    row.root.classList.toggle("at", s.id === this.at);
    row.root.setAttribute("aria-selected", String(s.id === this.at));
    setText(row.name, s.name);
    setText(row.space, s.place.where ?? "");
    const there = timeThere(this.on.wall?.() ?? now, s.place.zone);
    setText(row.since, there && !there.same ? `${there.text} there` : "");
    return row.root;
  }

  #move(id) {
    this.at = id;
    for (const [rowId, row] of this.rows) {
      row.root.classList.toggle("at", rowId === id);
      row.root.setAttribute("aria-selected", String(rowId === id));
    }
  }

  #step(by) {
    if (!this.shown.length) return;
    const i = this.shown.findIndex((s) => s.id === this.at);
    this.#move(this.shown[(i + by + this.shown.length) % this.shown.length].id);
    this.rows.get(this.at)?.root.scrollIntoView({ block: "nearest" });
  }

  #choose(id, follow = false) {
    if (!id) return;
    const command = this.shown.find((s) => s.id === id && s.run);
    if (command) {
      if (command.off) return this.on.refused?.(command); // it stays open: something else may be meant
      this.hide(); // first: the keyboard goes back to where it came from, and what is done starts from there
      return command.run();
    }
    const flight = this.shown.find((s) => s.id === id)?.place;
    if (flight) {
      this.hide(); // nobody is opened: the keyboard goes back to where it came from, and stays there through the journey
      return this.on.travel?.(flight.id);
    }
    this.hide(true);
    (follow ? this.on.watch : this.on.select)(id);
  }

  #key(ev) {
    if (ev.key === "Escape") this.hide();
    else if (ev.key === "ArrowDown" || (ev.ctrlKey && ev.key === "n") || (ev.key === "Tab" && !ev.shiftKey)) this.#step(1);
    else if (ev.key === "ArrowUp" || (ev.ctrlKey && ev.key === "p") || (ev.key === "Tab" && ev.shiftKey)) this.#step(-1);
    else if (ev.key === "Enter" && !ev.isComposing) this.#choose(this.at, ev.altKey);
    else return; // everything else is typed
    ev.preventDefault();
    ev.stopPropagation();
  }
}
