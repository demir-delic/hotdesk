// The name tags and speech bubbles that follow people over the 3D view: one tag per person, with
// their name, what they say, and the choices of a question as buttons. Once a frame every tag
// is moved to its person (`place`), and names and bubbles are kept from covering each other.
//
// It is one part of the HUD (hud.js) and reads what it needs of it: who is selected and who is
// followed, the window's size, what covers the view, and what the page can do (`hud.on`).
import * as THREE from "three";
import { STATUS_COLOR } from "../people/figure.js";
import { $, el, helperOf, setText, tilde } from "./dom.js";
import { toolWord } from "./menu.js";
import { asks, say } from "./words.js";

// What someone waiting asks. Claude Code's trust dialog reports only "trust this folder": which
// folder it is, is the whole question.
export const question = (a) => (a.msg === "trust this folder" && a.cwd ? `trust ${tilde(a.cwd)}?` : a.msg || a.title || "I need you");
const RANK = { blocked: 5, error: 4, done: 3, working: 2, idle: 1 }; // whose bubble wins when they overlap
// Claude Code's question whether a folder is trusted. Whoever's card is open has that dialog
// itself in front of them, with the keyboard in it: there it gets no buttons, neither on the
// bubble nor under the terminal. They are for those whose card is not open.
const trust = (a) => a.msg === "trust this folder";
/** The choices of someone waiting that are offered as buttons; `open` says that their card is. */
export const offered = (a, open) => (a.state === "blocked" && Array.isArray(a.choices) && !(trust(a) && open) ? a.choices : []);
const MOST_ANSWERS = 5; // a bubble offers this many choices at most; a longer list is for their terminal
// An answer that is only the start: what comes next has to be typed, so their terminal is opened.
export const TYPED_AFTER = /\btell\b|\btype\b|something else|\bother\b/i;
const TOP_BAR = 58; // px from the top of the window that the top bar covers
const FOLDED = 27; // px: how high a bubble with buttons is when there is only room for its first line (style.css, .bubble.folded)
const NARROW = 760; // px: up to this width the window is laid out as on a phone (style.css, the last section)
const SVG = "http://www.w3.org/2000/svg";

/** What a person is saying right now, or null. The words that differ from place to place are the place's (words.js). */
function speech(p) {
  const a = p.agent;
  if (p.leaving) return { text: say("leaving"), kind: "idle" };
  switch (a.state) {
    case "working": return { text: a.msg || "…", kind: "working" };
    case "blocked": return { text: asks(a.kind) + question(a), kind: "blocked" };
    case "done": return { text: say("done"), kind: "done" };
    case "error": return { text: a.msg || say("error"), kind: "error" };
    default: return p.say ? { text: p.say, kind: "idle", loud: Boolean(p.loud) } : null; // (`loud`: said to those who stand round, and meant to be read)
  }
}

const v = new THREE.Vector3();

export class Tags {
  /** @param hud the HUD this is a part of */
  constructor(hud) {
    this.hud = hud;
    /** The tag of each person, by terminal id. */
    this.tags = new Map();
  }

  #tag(p) {
    let tag = this.tags.get(p.id);
    if (!tag) {
      const root = el("div", "tag");
      const bubble = el("div", "bubble");
      const words = el("span");
      bubble.append(words);
      bubble.hidden = true;
      const name = el("button", "name");
      const dot = el("i", "dot");
      const who = el("span", "who");
      const tool = el("span", "tool"); // the tool a helper is in right now
      const sub = el("span", "sub");
      const memo = el("i", "memo"); // a note waiting on their desk
      memo.hidden = true;
      name.append(dot, who, tool, sub, memo);
      root.append(bubble, name);
      name.onclick = (ev) => {
        if (ev.altKey) return this.hud.on.watch(p.id); // Option+click only follows them
        // One of Claude Code's own helpers has no terminal: a click pins their peek, the last of their transcript (peek.js).
        if (!p.agent.sub) return this.hud.on.select(p.id);
        const r = name.getBoundingClientRect();
        this.hud.peek(p.id, { at: ev.detail ? { x: ev.clientX, y: ev.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 }, clear: () => name.getBoundingClientRect() }, Boolean(this.hud.pressedWhileTyping));
      };
      bubble.onclick = () => this.hud.on.select(p.id); // a question or a "done" can be clicked straight away
      // The pointer resting on their name or their bubble brings up their peek, beside the two and over neither:
      // a question's buttons stay in sight while what it is about is read.
      const both = () => {
        const n = name.getBoundingClientRect();
        if (bubble.hidden || bubble.classList.contains("quiet") || !bubble.getClientRects().length) return n;
        const b = bubble.getBoundingClientRect();
        return { left: Math.min(n.left, b.left), right: Math.max(n.right, b.right), top: Math.min(n.top, b.top), bottom: Math.max(n.bottom, b.bottom) };
      };
      root.onpointermove = (ev) => this.hud.peeker.rest(p.id, ev, { source: root, clear: both });
      root.onpointerleave = () => this.hud.peeker.leave();
      // A right click on the name or the bubble is their menu (menu.js), and selects nobody.
      root.oncontextmenu = (ev) => {
        ev.preventDefault();
        this.hud.menuFor({ id: p.id }, { x: ev.clientX, y: ev.clientY });
      };
      // A helper (somebody called in by an agent, or one of Claude Code's own sub-agents) has a label of its own make:
      // smaller and paler, with squarer corners (style.css, ".tag.helper"), and its second part says whose helper it is.
      root.classList.toggle("helper", Boolean(p.visitor));
      $("labels").append(root);
      tag = {
        parent: p.visitor ? p.agent.parent ?? null : null, // who called them in, by id
        caller: p.visitor ? this.hud.on.subject(p.agent.parent)?.name ?? "" : "", // and by name; kept true once a second (refresh), not asked every frame
        root, bubble, words, name, dot, who, tool, sub, memo, text: "", kind: "", label: "", state: "", stale: true, bw: 0, bh: 0, nw: 0, nh: 0, nws: 0, short: false,
        answers: null, oops: null, choices: "", place: null, moved: "", leader: null, leaderAt: "", led: false, note: false,
      };
      this.tags.set(p.id, tag);
    }
    return tag;
  }

  /**
   * The choices on a waiting person's screen as buttons in their bubble, so that a permission
   * is one click from the overview. `choices` is what the feed says: `[{ key, label, selected }]`.
   * Each button sends exactly the choice it shows; the server reads the screen again and
   * presses the key only if that choice is still there.
   */
  #offer(p, tag, choices) {
    const key = choices.map((c) => `${c.key}.${c.label}.${c.selected ? 1 : 0}`).join("|");
    if (key === tag.choices) return;
    tag.choices = key;
    tag.stale = true;
    tag.answers?.remove();
    tag.answers = null;
    this.#oops(tag, "");
    if (!choices.length) return;
    const box = tag.answers = el("div", "answers");
    for (const choice of choices.slice(0, MOST_ANSWERS)) {
      const button = el("button", /^no\b/i.test(choice.label) ? "no" : "");
      if (choice.selected) button.classList.add("first");
      button.append(el("kbd", "", choice.key), el("span", "", choice.label));
      button.title = choice.label;
      button.onclick = async (ev) => {
        ev.stopPropagation(); // the bubble itself opens their terminal: this only answers
        for (const b of box.children) b.disabled = true;
        this.#oops(tag, "");
        try {
          await this.hud.on.answer(p.id, choice);
          if (TYPED_AFTER.test(choice.label)) this.hud.on.select(p.id);
        } catch (err) {
          this.#oops(tag, err.message); // said where the person was looking
        }
        // The buttons go when the feed says they are no longer waiting. Should the same question
        // still stand after a moment, it can be answered again.
        setTimeout(() => { for (const b of box.children) b.disabled = false; }, 1500);
      };
      box.append(button);
    }
    if (choices.length > MOST_ANSWERS) box.append(el("span", "more", `and ${choices.length - MOST_ANSWERS} more in their terminal`));
    tag.bubble.append(box);
  }

  /** A line in the bubble saying why an answer did not go through. Goes away by itself. */
  #oops(tag, text) {
    clearTimeout(tag.oopsTimer);
    if (!text) {
      if (tag.oops) { tag.oops.remove(); tag.oops = null; tag.stale = true; }
      return;
    }
    tag.oops ??= tag.bubble.appendChild(el("p", "oops"));
    tag.oops.textContent = text;
    tag.stale = true;
    tag.oopsTimer = setTimeout(() => this.#oops(tag, ""), 7000);
  }

  /**
   * Moves every tag to its person. Called once per rendered frame.
   * @param spot the selected thing when it is not a person: `{ x, y, z, name }`, or null
   */
  place(camera, people, me, spot = null) {
    const { w, h } = this.hud.size;
    const far = camera.position.y > 62; // from high up only the names and what needs you are shown (style.css)
    if (far !== this.far) {
      this.far = far;
      $("labels").classList.toggle("far", far);
      for (const tag of this.tags.values()) tag.stale = true; // every name has changed width
    }
    const move = (node, x, y) => { node.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`; };
    // Where in the window the point over somebody's head is, or null when it is out of sight.
    // The node is moved there, unless `settle` is false: then the caller does that (see the names below).
    const put = (p, node, height, settle = true) => {
      v.set(p.pos.x, height, p.pos.z).project(camera);
      const visible = !p.hidden && v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.2;
      node.style.display = visible ? "" : "none";
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      if (visible && settle) move(node, x, y);
      return visible ? { x, y } : null;
    };
    const shown = [];
    for (const p of people) {
      const tag = this.#tag(p);
      const a = p.agent;
      const say = speech(p);
      const text = say?.text ?? "", kind = say?.kind ?? "";
      if (text !== tag.text || kind !== tag.kind) {
        tag.text = text;
        tag.kind = kind;
        tag.loud = Boolean(text && say.loud);
        tag.words.textContent = text;
        tag.bubble.className = `bubble ${kind}${tag.loud ? " loud" : ""}`;
        tag.bubble.hidden = !text;
        tag.stale = true;
      }
      this.#offer(p, tag, kind === "blocked" ? offered(a, p.id === this.hud.selected) : []);
      const note = typeof a.note === "string" && a.note !== "";
      if (note !== tag.note) {
        tag.note = note;
        tag.memo.hidden = !note;
        tag.memo.title = note ? "A note is waiting on their desk" : "";
        tag.stale = true;
      }
      // (a helper's label says the tool it is in besides: that is what it is doing right now)
      const label = `${p.name}|${p.visitor ? tag.caller : a.space}|${p.visitor ? a.tool ?? "" : ""}`;
      if (label !== tag.label) {
        tag.label = label;
        tag.who.textContent = p.name;
        tag.tool.textContent = p.visitor && a.tool ? toolWord(a.tool) : "";
        tag.sub.textContent = p.visitor ? helperOf(tag.caller) : a.space;
        tag.stale = true; // (what a helper was called in for is in their peek: the name has no title of the browser's to cover it)
      }
      if (a.state !== tag.state) {
        tag.state = a.state;
        tag.dot.style.background = STATUS_COLOR[a.state] ?? STATUS_COLOR.idle;
        tag.root.dataset.state = a.state ?? "idle";
      }
      tag.root.classList.toggle("selected", p.id === this.hud.selected);
      tag.root.classList.toggle("watched", p.id === this.hud.watched);
      // Someone on another machine is a face on the call screen, which already says who
      // they are: a tag goes there only while they wait for you, so that it can be answered.
      const face = p.remote && (RANK[a.state] ?? 1) >= RANK.done && p.id !== this.hud.selected ? this.hud.on.remoteAt(p.id) : null;
      // (somebody in a lift car is as far below the floor as the car is: their name goes down and comes up with them)
      const at = face ? put({ pos: face }, tag.root, face.y + 0.3, false) : put(p, tag.root, p.fig.labelHeight + p.fig.root.position.y, false);
      // ranks: the selected one first, then by state, and within a state those with answer buttons first and a helper after whoever is nobody's helper
      if (at) shown.push({ tag, at, rank: (p.id === this.hud.selected ? 10 : 0) + (RANK[a.state] ?? 1) + (tag.answers ? 0.5 : 0) - (tag.parent ? 0.25 : 0) });
    }
    const meAt = put(me, $("me-tag"), me.fig.labelHeight + me.fig.root.position.y);
    const spotTag = $("spot-tag");
    if (spot) {
      setText(spotTag.querySelector(".who"), spot.name);
      put({ pos: spot }, spotTag, (spot.y ?? 0) + 0.35);
    } else if (spotTag.style.display !== "none") spotTag.style.display = "none";

    for (const { tag } of shown) {
      if (!tag.stale) continue;
      tag.stale = false;
      tag.bubble.classList.remove("folded"); // measured at full size; folded again below if need be
      tag.root.classList.remove("short"); // and the name with both its parts; shortened again below
      tag.bw = tag.bubble.offsetWidth;
      tag.bh = tag.bubble.offsetHeight;
      tag.nw = tag.name.offsetWidth;
      tag.nh = tag.name.offsetHeight;
      tag.nws = tag.nw - (tag.sub.offsetWidth ? tag.sub.offsetWidth + 5 : 0); // without its second part (and the 5 px between the two)
    }
    const overlap = (r, t) => r[0] < t[0] + t[2] && t[0] < r[0] + r[2] && r[1] < t[1] + t[3] && t[1] < r[1] + r[3];

    // Names must stay readable where people stand close together (a meeting room, a queue at your
    // desk). Whoever matters most keeps their place, and of two alike the one nearer the front.
    // A name that would cover another first drops its second part (the space, or a helper's
    // task); if that is not enough it moves up until it is clear, so that a full room reads as
    // a list. Nowhere free within a few rows: it stays where it belongs, on top of the others.
    const taken = [];
    if (meAt) { // "You" stays readable in the queue at your desk
      this.meSize ??= [$("me-tag").firstElementChild.offsetWidth, $("me-tag").firstElementChild.offsetHeight];
      taken.push([meAt.x - this.meSize[0] / 2, meAt.y - this.meSize[1] - 6, ...this.meSize]);
    }
    for (const item of [...shown].sort((a, b) => b.rank - a.rank || b.at.y - a.at.y)) {
      const { tag, at } = item;
      const home = at.y - tag.nh - 6; // the top of the name where it belongs, just over their head
      const hit = (r) => taken.find((t) => overlap(r, t));
      // Once shortened it stays so until there is room to spare: no flicker while somebody walks past.
      const clear = !hit(tag.short ? [at.x - tag.nw / 2 - 8, home, tag.nw + 16, tag.nh] : [at.x - tag.nw / 2, home, tag.nw, tag.nh]);
      const short = !clear && tag.nws < tag.nw;
      if (short !== tag.short) tag.root.classList.toggle("short", (tag.short = short));
      const wide = short ? tag.nws : tag.nw;
      const r = [at.x - wide / 2, home, wide, tag.nh];
      for (let tries = 0, other; tries < 8 && (other = hit(r)); tries++) r[1] = other[1] - 3 - tag.nh;
      if (hit(r) || home - r[1] > 4.5 * tag.nh || r[1] < TOP_BAR) r[1] = home;
      item.name = r;
      item.at = { x: at.x, y: at.y - (home - r[1]) };
      taken.push(r);
      move(tag.root, item.at.x, item.at.y);
    }

    // Bubbles must not pile up (a full meeting room would be unreadable): the ones that matter
    // most are placed first, and a bubble that would cover another bubble or a name stays quiet.
    // A bubble with answer buttons is never dropped. If it cannot sit above its owner's name it
    // goes beside it or slides along until it is clear (a queue at your desk), with a line
    // leading back to whose it is; and where there is no room at all (a phone) it folds down
    // to its first line, which still opens their terminal.
    // Among bubbles with buttons the one highest in the window goes first: in a queue at your
    // desk that one can sit above its owner without covering the names of those behind.
    shown.sort((a, b) => b.rank - a.rank || (a.tag.answers ? a.at.y - b.at.y : b.at.y - a.at.y));
    const bubbles = [];
    // What a bubble at `r` would cover: a bubble already placed, its owner's own name, or
    // somebody else's. Whose names count is `names`: "all", only those "waiting" for you, or "none".
    // "You" counts as someone waiting: the queue is at your desk, and its bubbles should not hide where that is.
    const mine = meAt ? taken[0] : null;
    const inTheWay = (r, item, names = "all") => bubbles.find((b) => overlap(r, b)) ?? (overlap(r, item.name) ? item.name : null) ??
      (names === "none" ? null : (mine && overlap(r, mine) ? mine : null) ??
        shown.find((o) => o !== item && (names === "all" || o.rank >= RANK.done) && overlap(r, o.name))?.name);
    const inView = (r) => r[0] >= 4 && r[1] >= TOP_BAR && r[0] + r[2] <= w - 4 && r[1] + r[3] <= h - 4 && !this.hud.panels.some((p) => overlap(r, p));
    // Room for a bubble with buttons, `bh` high, round its owner's name. Three columns are tried:
    // above the name, and to either side of it. In each the bubble slides up or down until
    // nothing is in its way; the place that asks for the least sliding wins, with a little in
    // favour of where it was a moment ago so that it does not hop about. Rather than go far from
    // its owner it covers the name of someone who is only working (as bad as sliding 110 px);
    // the name of someone who is waiting too, or yours, only when there is no other place at all.
    const COVERING = { all: 0, waiting: 110, none: 5000 };
    const seat = (item, bh) => {
      const { tag, name } = item;
      const within = (x) => Math.min(w - 4 - tag.bw, Math.max(4, x)); // in a narrow window "beside" may be half over
      const beside = Math.min(h - 4 - bh, Math.max(TOP_BAR, name[1] + name[3] / 2 - bh / 2));
      const columns = { above: [within(item.at.x - tag.bw / 2), name[1] - 4 - bh], right: [within(name[0] + name[2] + 8), beside], left: [within(name[0] - 8 - tag.bw), beside] };
      let best = null;
      for (const names of ["all", "waiting", "none"]) {
        if (best && best.cost <= COVERING[names]) break; // nothing that covers more can be better than this
        for (const [column, [x, y]] of Object.entries(columns)) {
          const place = `${column} ${names}`;
          for (const up of [true, false]) {
            const r = [x, y, tag.bw, bh];
            for (let tries = 0, hit; tries < 6 && (hit = inTheWay(r, item, names)); tries++) r[1] = up ? hit[1] - 5 - bh : hit[1] + hit[3] + 5;
            if (!inView(r) || inTheWay(r, item, names)) continue;
            const cost = COVERING[names] + Math.abs(y - r[1]) + (column === "above" ? 0 : 30) - (place === tag.place ? 40 : 0);
            if (!best || cost < best.cost) best = { r, cost, place };
          }
        }
      }
      return best;
    };
    for (const tag of this.tags.values()) tag.led = false;
    for (const item of shown) {
      const { tag, name } = item;
      let quiet = false, folded = false, dx = 0, dy = 0;
      if (tag.text && tag.bw) {
        const home = [item.at.x - tag.bw / 2, name[1] - 4 - tag.bh, tag.bw, tag.bh];
        if (!tag.answers && !tag.loud) {
          quiet = Boolean(inTheWay(home, item));
          if (!quiet) bubbles.push(home);
        } else if (!tag.answers) {
          // Said in a circle of people who stand close: above its owner it would cover the
          // names of those it is said to, and stay quiet. It finds room as a bubble with
          // buttons does, with a line back to whose it is, and is quiet only where there is none.
          const found = seat(item, tag.bh);
          quiet = !found;
          tag.place = found?.place ?? null;
          if (found) {
            dx = found.r[0] - home[0];
            dy = found.r[1] - home[1];
            bubbles.push(found.r);
            if (dx || dy) this.#lead(tag, name, found.r);
          }
        } else {
          // In a window as narrow as a phone a few bubbles with buttons would cover the whole
          // office, and a finger that lands on one cannot pan: there they are always one line.
          let found = w <= NARROW ? null : seat(item, tag.bh);
          folded = !found;
          if (folded) {
            found = seat(item, FOLDED);
            home[1] = name[1] - 4 - FOLDED;
            home[3] = FOLDED;
          }
          tag.place = found?.place ?? null;
          const rect = found?.r ?? home; // nowhere at all, not even folded: it stays where it belongs, on top of the others
          dx = rect[0] - home[0];
          dy = rect[1] - home[1];
          bubbles.push(rect);
          if (dx || dy) this.#lead(tag, name, rect);
        }
      }
      tag.bubble.classList.toggle("quiet", quiet);
      tag.bubble.classList.toggle("folded", folded);
      const moved = `${Math.round(dx)}px, ${Math.round(dy)}px`;
      if (moved !== tag.moved) {
        tag.moved = moved;
        tag.bubble.style.transform = dx || dy ? `translate(${moved})` : "";
      }
    }
    for (const tag of this.tags.values()) {
      if (tag.leader && !tag.led) {
        tag.leader.remove();
        tag.leader = null;
        tag.leaderAt = "";
      }
    }
  }

  /** A line from someone's name to their bubble, for a bubble that had to move away from them. */
  #lead(tag, name, rect) {
    if (!tag.leader) {
      this.leaders ??= $("labels").insertBefore(document.createElementNS(SVG, "svg"), $("labels").firstChild);
      this.leaders.id = "leaders";
      tag.leader = this.leaders.appendChild(document.createElementNS(SVG, "line"));
    }
    tag.led = true;
    const x = name[0] + name[2] / 2, y = name[1] + name[3] / 2;
    const to = [Math.min(rect[0] + rect[2], Math.max(rect[0], x)), Math.min(rect[1] + rect[3], Math.max(rect[1], y))]; // the nearest point of the bubble
    const d = `${Math.round(x)},${Math.round(y)},${Math.round(to[0])},${Math.round(to[1])}`;
    if (d === tag.leaderAt) return;
    tag.leaderAt = d;
    for (const [k, value] of [["x1", x], ["y1", y], ["x2", to[0]], ["y2", to[1]]]) tag.leader.setAttribute(k, Math.round(value));
  }

  /** Whoever leaves for good takes their tag along. */
  drop(id) {
    const tag = this.tags.get(id);
    tag?.root.remove();
    tag?.leader?.remove();
    this.tags.delete(id);
  }

  /** The letters have changed (another colour set, a font that has just loaded): every tag is measured again. */
  remeasure() {
    for (const tag of this.tags.values()) tag.stale = true;
    this.meSize = null;
  }
}
