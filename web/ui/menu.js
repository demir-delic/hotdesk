// The menu on a right click: what can be done with whoever or whatever was clicked. A person
// (in the office, on their name tag or bubble, on their row of the roster), a shell on a desk
// or a unit in the server closet, a desk, the floor. It opens where the pointer is, and it
// never selects anybody by itself: selecting takes a terminal's size, so that is an item of
// the menu like any other. "Peek" beside it only looks: their last lines, pinned (peek.js).
//
// `menuOf` says what a menu holds, from how things stand at that moment (as commands.js does
// for the palette, and by the same names: whatever main.js does by name is asked of it by
// that name). `Menu` draws it and is the menu: the arrows and the pointer move one mark, Enter
// or a click does what is marked, a letter goes to the next item that begins with it, Esc and
// a press anywhere else close it. What cannot be done right now is listed dimmed with the
// reason, as in the palette. Keys pressed in it are its own (index.html, data-keys="own").
import { STATUS_COLOR } from "../people/figure.js";
import { $, el, floatAt, helperOf, spaceTab, tilde } from "./dom.js";
import { keyLabel, keyLabels, typingAction } from "./keymap.js";
import { groupOf } from "./roster.js";

/** A status in a word, as the card says it. */
export const STATE_WORD = { working: "Working", blocked: "Needs you", done: "Finished", idle: "Idle", error: "Error" };
/** A tool by the name Claude Code has for it, as it is shown to a person: one from a server of its own ("mcp__herdr__read") by its own name and the server's. */
export const toolWord = (tool) => String(tool ?? "").replace(/^mcp__(.+?)__(.+)$/, "$2 · $1");
const MOST_ANSWERS = 5; // as many choices as a bubble offers; a longer list is for their terminal

/**
 * What the menu for `target` holds right now, or null when what it is about is gone.
 *
 * @param hud the Hud: its `on` is what main.js handed it (`run`, `state`, `subject`, `listing`, `occupant`, …)
 * @param target one of
 *   { id }            anything in the feed: a person, somebody on another machine, a shell
 *   { id, go: true }  where that person can be sent in this place
 *   { desk }          a desk of the office
 *   { floor, game }   the office itself: `floor` is the point of the floor that was clicked
 *                     (`{ x, z }`, or null when the menu was asked for by a key), `game` which
 *                     of the place's games stands there, or -1
 * @param at where the menu is: handed to an item that opens the same place's menu for somebody else
 * @returns { about, title, sub, dot, entries }: `about` is the terminal id it is about, if any;
 *   an entry is `{ rule: true }`, `{ label }` or an item
 *   `{ id, name, hint, keys, off, danger, answer, no, first, run(rect) }`. `off` is why it
 *   cannot be done right now; `run` is handed a point-sized rectangle where the menu was, for
 *   whatever it opens there.
 */
export function menuOf(hud, target, at) {
  if (target.id) {
    const s = hud.on.subject(target.id);
    if (!s || s.person?.leaving) return null;
    return s.kind === "equipment" ? ofEquipment(hud, s) : target.go ? ofGoing(hud, s) : ofPerson(hud, s, at);
  }
  return target.desk ? ofDesk(hud, target.desk, at) : ofOffice(hud, target);
}

/** The two items that name where a terminal is in Herdr: its tab and its space. `open`: their card is, so the keys for it name this one's. */
function naming(hud, s, open) {
  return ["tab", "space"].map((what) => ({
    id: `rename-${what}`, name: `Name the ${what}…`,
    hint: s.agent[what] ? `now: ${s.agent[what]}` : "",
    keys: open ? [keyLabel(what === "tab" ? "renameTab" : "renameSpace")] : [],
    off: s.agent[`${what}Id`] ? "" : `in no ${what} of the Herdr window`,
    run: (rect) => hud.rename(what, hud.menuFromTerminal, s.id, rect),
  }));
}

/** Why somebody cannot be told to do anything right now, or "". */
const BUSY = "only somebody with nothing to do";

/** Where somebody can be sent in this place: what "Go to…" in their menu opens. */
function ofGoing(hud, s) {
  const on = hud.on, why = on.spare(s.id) ? "" : BUSY;
  return {
    about: s.id, title: s.name, dot: STATUS_COLOR[s.agent.state] ?? STATUS_COLOR.idle, sub: "Go to…",
    entries: (on.state().goes ?? []).map((g) => ({ id: `go-${g.id}`, name: g.title, off: why, run: () => on.run("send", s.id, g.id) })),
  };
}

function ofPerson(hud, s, at) {
  const on = hud.on, state = on.state(), a = s.agent;
  const open = state.selected === s.id; // their card is open
  const own = Boolean(a.sub); // one of Claude Code's built-in sub-agents: no terminal of its own, its work shows in its caller's
  const helper = own || Boolean(s.person?.visitor);
  const caller = helper ? on.subject(a.parent)?.name ?? "" : "";
  const about = {
    about: s.id, title: s.name, dot: STATUS_COLOR[a.state] ?? STATUS_COLOR.idle,
    // (a helper's says the tool it is in: that is what it is doing right now)
    sub: [STATE_WORD[a.state] ?? "Idle", helper ? helperOf(caller) : spaceTab(a), helper && a.tool ? `in ${toolWord(a.tool)}` : "", s.kind === "remote" ? a.machine : s.where].filter(Boolean).join(" · "),
  };
  const entries = [];
  // Their last lines without their terminal (peek.js): for one of Claude Code's own helpers it is the first thing, being all there is of theirs to see.
  const peek = {
    id: "peek", name: "Peek", hint: own ? "the last of their transcript" : "their screen, without opening it",
    off: open ? "their terminal is open" : "", run: (rect) => hud.peek(s.id, { at: { x: rect.left, y: rect.top }, over: true }, hud.menuFromTerminal),
  };
  if (own) entries.push(peek);
  entries.push({
    id: "open",
    name: own ? `Open ${caller || "their caller"}'s terminal` : open ? "Type in their terminal" : "Open their terminal",
    hint: own ? "their work shows there" : "",
    off: own && !caller ? "whoever called them in is not here" : "",
    run: () => on.select(s.id),
  });
  if (!own) entries.push(peek);
  if (s.kind === "person") {
    const followed = state.following === s.id;
    entries.push({
      id: "follow", name: followed ? "Stop following" : "Follow them around",
      hint: followed || open ? "" : "without their terminal",
      run: () => (open ? on.run("follow") : on.watch(s.id)),
    });
  } else {
    entries.push({ id: "follow", name: "Follow them around", off: "a face on the call screen does not walk" });
  }
  // Nothing else can be done for one of Claude Code's own helpers, and one line says why.
  if (own) return { ...about, entries: [...entries, { rule: true }, { label: "One of Claude Code's own helpers: it has no terminal of its own, and goes when its work is done." }] };
  // The shells on their desk: with them sitting there, a click in the office finds them and not the shell.
  const desk = s.person?.desk?.desk;
  for (const g of desk ? on.occupant(desk).gear ?? [] : []) entries.push({ id: `gear-${g.id}`, name: `Open ${g.name}`, hint: "on their desk", run: () => on.select(g.id) });
  // What they ask, by the bubble's own rule: each sends exactly the choice it shows.
  const choices = hud.choices(s.id, a);
  if (choices.length) {
    entries.push({ rule: true }, { label: hud.question(a) });
    for (const choice of choices.slice(0, MOST_ANSWERS)) {
      entries.push({ id: `answer-${choice.key}`, answer: choice.key, name: choice.label, no: /^no\b/i.test(choice.label), first: Boolean(choice.selected), run: () => hud.answer(s.id, choice) });
    }
    if (choices.length > MOST_ANSWERS) entries.push({ label: `and ${choices.length - MOST_ANSWERS} more in their terminal` });
  }
  // What somebody with nothing to do can be told: make-believe, and over the moment their session does anything.
  if (s.kind === "person") {
    const doing = on.doing(s.id), why = on.spare(s.id) ? "" : BUSY;
    entries.push({ rule: true });
    if (doing) entries.push({ id: "calm", name: "As you were", hint: "back to their own plan", run: () => on.run("calm", s.id) });
    entries.push({ id: "dance", name: "Dance", off: why, run: () => on.run("tell", "dance", s.id) });
    entries.push({ id: "nap", name: "Take a nap", off: why, run: () => on.run("tell", "nap", s.id) });
    entries.push({ id: "goto", name: "Go to…", off: why || (state.goes?.length ? "" : "nowhere to go here"), run: () => hud.menuFor({ id: s.id, go: true }, at ?? hud.menuTarget?.at, hud.menuFromTerminal) });
  }
  entries.push({ rule: true });
  const note = typeof a.note === "string" && a.note !== "";
  entries.push({ id: "note", name: note ? "Change the note on their desk…" : "Leave a note…", run: (rect) => hud.memo(s.id, rect) });
  entries.push({ id: "herdr", name: "Show in Herdr", run: () => on.open(s.id) });
  entries.push(...naming(hud, s, open));
  entries.push({ rule: true });
  entries.push({ id: "sendHome", name: "Send home…", danger: true, keys: keyLabels("sendHome"), run: () => hud.sendHome(s.id) });
  return { ...about, entries };
}

function ofEquipment(hud, s) {
  const on = hud.on, open = on.state().selected === s.id;
  return {
    about: s.id, title: s.name, dot: null,
    sub: [s.where, tilde(s.agent.cwd)].filter(Boolean).join(" · "),
    entries: [
      { id: "open", name: open ? "Type in this terminal" : "Open this terminal", run: () => on.select(s.id) },
      { id: "peek", name: "Peek", hint: "its screen, without opening it", off: open ? "this terminal is open" : "", run: (rect) => hud.peek(s.id, { at: { x: rect.left, y: rect.top }, over: true }, hud.menuFromTerminal) },
      { id: "herdr", name: "Show in Herdr", run: () => on.open(s.id) },
      ...naming(hud, s, open),
      { rule: true },
      { id: "sendHome", name: "Close terminal…", danger: true, keys: keyLabels("sendHome"), run: () => hud.sendHome(s.id) },
    ],
  };
}

function ofDesk(hud, desk, at) {
  const on = hud.on, { occupant, who, gear } = on.occupant(desk);
  const taken = !desk.bookable ? "not a desk that can be booked" : occupant?.you ? "it is yours already" : occupant ? `${occupant.name} has it` : "";
  const entries = [];
  if (who) {
    entries.push({ id: "open", name: `Open ${who.name}'s terminal`, run: () => on.select(who.id) });
    entries.push({ id: "note", name: `Leave ${who.name} a note…`, run: (rect) => hud.memo(who.id, rect) });
    entries.push({ id: "theirs", name: `Everything for ${who.name}…`, run: () => hud.menuFor({ id: who.id }, at, hud.menuFromTerminal) });
  }
  for (const g of gear ?? []) entries.push({ id: `gear-${g.id}`, name: `Open ${g.name}`, hint: "a terminal on this desk", run: () => on.select(g.id) });
  if (entries.length) entries.push({ rule: true });
  entries.push({ id: "book", name: "Book this desk", hint: taken ? "" : "it becomes yours", off: taken, run: () => on.book(desk) });
  entries.push({ id: "hire", name: "Hire someone to this desk…", off: taken && (occupant?.you ? "it is your desk" : taken), run: (rect) => hud.hire(rect, desk) });
  return {
    about: who?.id ?? null, title: desk.id, dot: null,
    sub: !desk.bookable ? "Not bookable" : occupant?.you ? "Booked by you" : who ? [who.name, who.agent.space].filter(Boolean).join(" · ") : occupant ? occupant.name : "Available",
    entries,
  };
}

function ofOffice(hud, { floor = null, game = -1 }) {
  const on = hud.on, state = on.state(), run = (name, ...args) => () => on.run(name, ...args);
  const list = on.listing(), groups = list.map(groupOf);
  const waiting = groups.filter((g) => g === "blocked").length, finished = groups.filter((g) => g === "done").length;
  const keys = (name) => keyLabels(name).slice(0, 1); // the one that works wherever the keyboard is, where there is one
  const entries = [];
  if (game >= 0) {
    // What two can play here who have nothing to do. The place has its own words for it, or none.
    const idle = list.filter((s) => s.kind === "person" && groupOf(s) === "idle").length;
    entries.push({
      id: "play", name: "Start a game", hint: hud.where?.phrases?.game?.ask ?? "",
      off: (state.playing ?? 0) >= (state.games ?? 0) ? "one is being played" : idle < 2 ? "it takes two with nothing to do" : "",
      run: () => { if (!on.run("play")) hud.toast("Nobody is sitting about who could play right now."); },
    }, { rule: true });
  }
  entries.push({ id: "hire", name: "Hire someone…", run: (rect) => hud.hire(rect) });
  entries.push({
    id: "needsMe", name: "Go to who needs you next", keys: keys("needsMe"),
    hint: [waiting && `${waiting} waiting`, finished && `${finished} finished`].filter(Boolean).join(", "),
    off: waiting || finished ? "" : "nobody right now", run: run("needsMe"),
  });
  entries.push({ id: "pick", name: "Go to someone by name…", keys: keys("pick"), run: () => hud.pick() });
  entries.push({ rule: true });
  if (floor) entries.push({ id: "lookAt", name: "Look here", run: run("lookAt", floor.x, floor.z) });
  entries.push({ id: "viewTeam", name: "View: the team area", keys: keys("viewTeam"), run: run("viewTeam") });
  entries.push({ id: "viewFloor", name: "View: the whole floor", keys: keys("viewFloor"), run: run("viewFloor") });
  entries.push({ id: "north", name: "View: north up", keys: keys("north"), run: run("north") });
  // What everybody with nothing to do can be told (people/sim.js): make-believe on top of what is true.
  const extras = state.extras ?? 0, none = extras ? "" : "nobody has nothing to do", free = extras ? `${extras} with nothing to do` : "";
  entries.push({ rule: true });
  entries.push({ id: "dance", name: "Everybody dance", hint: free, off: none, run: run("tell", "dance") });
  entries.push({ id: "gossip", name: "Gossip over a coffee", hint: "what is true of today", off: none, run: run("tell", "gossip") });
  entries.push({ id: "nap", name: "Everybody take a nap", off: none, run: run("tell", "nap") });
  entries.push({ id: "postcard", name: state.shot ? "Take the picture now" : "Group photo, saved as a postcard", run: run("postcard") });
  if (state.bidden) entries.push({ id: "calm", name: "As you were", hint: `${state.bidden} told something`, keys: keys("escape"), run: run("calm") });
  entries.push({ rule: true });
  entries.push({ id: "palette", name: "Everything Hotdesk can do…", keys: keys("palette"), run: () => hud.palette() });
  return { about: null, title: hud.where?.title ?? "The office", sub: hud.where?.where ?? "", dot: null, entries };
}

/** Whether two menus say the same: then an open one is left as it is. */
const sameAs = (spec) => JSON.stringify([spec.title, spec.sub, spec.dot, spec.entries.map((e) => [e.id, e.name, e.label, e.rule, e.hint, e.off, e.keys, e.first])]);

export class Menu {
  /**
   * @param on {
   *   refused(item)     an item that cannot be done right now was asked for: say why
   *   closed(chosen)    the menu went away; `chosen` is the item that is about to be done, or null
   *   done(item)        that item has been done
   * }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.spec = null; // what is shown
    this.items = []; // its items, in order: { item, node }
    this.at = -1; // which of them is marked
    this.shutAt = -Infinity; // when a press of the pointer last closed it (see `shutByThisClick`)
    const menu = $("menu");
    menu.onkeydown = (ev) => this.#key(ev);
    menu.oncontextmenu = (ev) => ev.preventDefault(); // a right click on an item is a click on it, not the browser's menu
    // A press anywhere else closes it, like any menu; so does the wheel (the view under it moves), and the window changing size.
    addEventListener("pointerdown", (ev) => {
      if (!this.open || ev.target.closest?.("#menu")) return;
      this.shutAt = ev.timeStamp;
      this.hide();
    }, true);
    addEventListener("wheel", (ev) => { if (this.open && !ev.target.closest?.("#menu")) this.hide(); }, { capture: true, passive: true });
    addEventListener("resize", () => this.hide());
  }

  get open() {
    return !$("menu").hidden;
  }

  /** Who the open menu is about (a terminal id), or null. */
  get about() {
    return this.open ? this.spec?.about ?? null : null;
  }

  /**
   * True once, for the click whose press has just closed the menu: that click has done its
   * work, and must not go on to close the card as a click on the floor otherwise does.
   */
  shutByThisClick(now = performance.now()) {
    const just = now - this.shutAt < 1000;
    this.shutAt = -Infinity;
    return just;
  }

  /**
   * Opens the menu `spec` (see `menuOf`).
   * @param at `{ x, y }`: the pointer, where its corner goes; or a rectangle it hangs under
   * @param marked whether its first item is marked from the start (asked for by a key: the arrows are next)
   */
  show(spec, at, marked = false) {
    const menu = $("menu");
    menu.hidden = false;
    this.where = at;
    this.#fill(spec);
    this.#mark(marked ? this.#step(-1, 1) : -1);
    this.#put();
    menu.focus({ preventScroll: true });
  }

  /** Keeps an open menu true: `spec` is what it would hold now. The mark stays on the item it was on. */
  update(spec) {
    if (!this.open) return;
    if (sameAs(spec) === sameAs(this.spec)) {
      // The same menu a second later: its nodes stay, and what each item does is as things stand now.
      const fresh = spec.entries.filter((e) => e.id);
      this.items.forEach((row, i) => { row.item = fresh[i]; });
      this.spec = spec;
      return;
    }
    const had = this.items[this.at]?.item.id ?? null;
    this.#fill(spec);
    this.#mark(this.items.findIndex(({ item }) => item.id === had && !item.off));
    this.#put();
  }

  hide(chosen = null) {
    if (!this.open) return;
    const menu = $("menu"), held = menu.contains(document.activeElement);
    menu.hidden = true;
    menu.replaceChildren();
    menu.removeAttribute("aria-activedescendant");
    this.spec = null;
    this.items = [];
    this.at = -1;
    if (held) document.activeElement.blur();
    this.on.closed(chosen);
  }

  #fill(spec) {
    const menu = $("menu");
    this.spec = spec;
    this.items = [];
    const nodes = [];
    if (spec.title) {
      const head = el("header");
      if (spec.dot) { // their status, in the colour it has on their name tag
        const dot = el("i", "dot");
        dot.style.background = spec.dot;
        head.append(dot);
      }
      head.append(el("b", "", spec.title));
      if (spec.sub) head.append(el("span", "", spec.sub));
      nodes.push(head);
    }
    for (const entry of spec.entries) {
      if (entry.rule) { if (nodes.length && nodes.at(-1).tagName !== "HR") nodes.push(el("hr")); continue; }
      if (entry.label) { nodes.push(el("p", "label", entry.label)); continue; }
      const node = el("button", ["item", entry.off && "off", entry.danger && "danger", entry.answer && "answer", entry.no && "no", entry.first && "first"].filter(Boolean).join(" "));
      const i = this.items.length;
      node.type = "button";
      node.id = `menu-${entry.id}`;
      node.tabIndex = -1;
      node.setAttribute("role", "menuitem");
      node.setAttribute("aria-disabled", String(Boolean(entry.off)));
      node.title = entry.off ? `${entry.name}: ${entry.off}` : entry.name;
      if (entry.answer) node.append(el("kbd", "", entry.answer));
      node.append(el("span", "name", entry.name));
      const hint = entry.off || entry.hint;
      if (hint) node.append(el("span", "hint", hint));
      if (entry.keys?.length && !entry.off) {
        const keys = el("span", "keys");
        keys.append(...entry.keys.map((k) => el("kbd", "", k)));
        node.append(keys);
      }
      node.onpointermove = () => { if (this.at !== i) this.#mark(i); }; // the pointer moves the same mark as the arrows do
      node.onclick = () => this.#run(i);
      this.items.push({ item: entry, node });
      nodes.push(node);
    }
    while (nodes.length && nodes.at(-1).tagName === "HR") nodes.pop();
    menu.replaceChildren(...nodes);
    menu.setAttribute("aria-label", spec.title ?? "Menu");
  }

  /** Puts the menu where it belongs, inside the window: its corner at the pointer (to the left of it, or above, where there is no room), or under a rectangle. */
  #put() {
    const menu = $("menu"), at = this.where, { w, h } = this.size();
    if (at.width !== undefined) return floatAt(menu, at, { w, h }, "below");
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    let left = at.x + 1, top = at.y + 1;
    if (left + mw > w - 8) left = at.x - mw - 1;
    if (top + mh > h - 8) top = at.y - mh - 1;
    menu.style.left = `${Math.round(Math.max(8, Math.min(w - 8 - mw, left)))}px`;
    menu.style.top = `${Math.round(Math.max(8, Math.min(h - 8 - mh, top)))}px`;
  }

  /** A point-sized rectangle where the menu is: what an item opens in its place (a form, a note) is put there. */
  #rect() {
    const r = $("menu").getBoundingClientRect();
    return { left: r.left, right: r.left, top: r.top, bottom: r.top, width: 0, height: 0 };
  }

  #mark(i) {
    this.at = i;
    this.items.forEach(({ node }, k) => node.classList.toggle("at", k === i));
    const menu = $("menu");
    if (i >= 0) menu.setAttribute("aria-activedescendant", this.items[i].node.id);
    else menu.removeAttribute("aria-activedescendant");
    this.items[i]?.node.scrollIntoView?.({ block: "nearest" });
  }

  /** The next item from `from` that can be done, going `by` (1 down, -1 up), round again; -1 when there is none. */
  #step(from, by) {
    const n = this.items.length;
    for (let k = 1; k <= n; k++) {
      const i = (((from + by * k) % n) + n) % n;
      if (!this.items[i].item.off) return i;
    }
    return -1;
  }

  #run(i) {
    const row = this.items[i];
    if (!row) return;
    if (row.item.off) return this.on.refused(row.item); // it stays open: something else may be meant
    const rect = this.#rect(), item = row.item;
    this.hide(item);
    item.run?.(rect);
    this.on.done?.(item);
  }

  #key(ev) {
    const n = this.items.length;
    if (ev.key === "Escape" || (typingAction(ev) === "menu")) this.hide(); // Esc, and the key that opened it
    else if (ev.key === "ArrowDown" || (ev.key === "Tab" && !ev.shiftKey)) this.#mark(this.#step(this.at, 1));
    else if (ev.key === "ArrowUp" || (ev.key === "Tab" && ev.shiftKey)) this.#mark(this.#step(this.at < 0 ? n : this.at, -1));
    else if (ev.key === "Home") this.#mark(this.#step(-1, 1));
    else if (ev.key === "End") this.#mark(this.#step(n, -1));
    else if (ev.key === "Enter" || ev.key === " ") { if (this.at >= 0) this.#run(this.at); }
    else if (ev.key.length === 1 && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      // a letter: the next item that begins with it
      const letter = ev.key.toLowerCase();
      for (let k = 1; k <= n; k++) {
        const i = (this.at + k + n) % n;
        if (!this.items[i].item.off && this.items[i].item.name.toLowerCase().startsWith(letter)) { this.#mark(i); break; }
      }
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
  }
}
