// The list of everything Herdr reaches, bottom left, and the counts in the top bar. Grouped by
// state the way Herdr's sidebar is ("Idle 1", "No agent 2"), with what Hotdesk knows on
// top: what each one is doing, where they have gone, a note waiting on their desk, their
// machine if it is not this one.
//
// A row is a "subject" as main.js builds it: { id, agent, kind, name, where, person }.
//
// Beside the counts stands what the day has cost (`Bill`, at the end): the sum of what Claude
// Code says each session has cost today, with how much of the two limits is used, and under
// it who cost what.
import { STATUS_COLOR } from "../people/figure.js";
import { $, ago, el, floatAt, helperOf, icon, recall, remember, setText, spaceTab, tilde } from "./dom.js";

// In the order they are listed. The first four are states of an agent and have a count in the top bar.
const GROUPS = [["blocked", "Need you"], ["done", "Finished"], ["working", "Working"], ["idle", "Idle"], ["none", "No agent"]];
const ORDER = GROUPS.map(([key]) => key);
const COUNTED = ORDER.slice(0, 4);
const FOLDED = "hotdesk.roster.folded";
export const EYE = "M1.5 12s3.8-6.5 10.5-6.5S22.5 12 22.5 12s-3.8 6.5-10.5 6.5S1.5 12 1.5 12z M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z";
const CLOSED = "hotdesk.roster.closed";

/** An agent, as opposed to a shell or a dev server: a person here, or Claude Code on another machine. */
export const isAgent = (s) => s.kind !== "equipment";

/** The group a subject is listed in. Someone in error needs you as much as someone asking. */
export function groupOf(s) {
  if (!isAgent(s)) return "none";
  const state = s.agent.state;
  return state === "error" ? "blocked" : COUNTED.includes(state) ? state : "idle";
}

/** Longest in their state first; terminals without a time in the order Herdr numbers them. */
export const longestFirst = (a, b) =>
  (a.agent.since ?? 0) - (b.agent.since ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true });

/** The order of the rows from top to bottom, which is also the order Tab walks in. */
export const rosterOrder = (a, b) => ORDER.indexOf(groupOf(a)) - ORDER.indexOf(groupOf(b)) || longestFirst(a, b);

/** How many built-in sub-agents someone has at work, if the server says. */
const subCount = (a) => (Array.isArray(a.subs) ? a.subs.length : Number.isFinite(a.subs) ? a.subs : 0);

/** What a subject is doing, in a line: what they ask, what they work on, where they have gone. */
export function detail(s, sim) {
  const a = s.agent;
  if (!isAgent(s)) return a.title && a.title !== s.name ? a.title : tilde(a.cwd);
  if (a.state === "blocked") return a.msg || "needs you";
  if (a.state === "working" || a.state === "error") return a.msg || a.title || "";
  // Where they have gone, if they are out of sight. Someone on another machine is always that: their row says which machine.
  return (s.kind === "person" ? sim.whereabouts(s.person) : null) ?? a.title ?? "";
}

export class Roster {
  /**
   * @param on { select(id), watch(id), memo(id, rect), menu(id, at), walk(group), refresh(),
   *   rest(id, ev, row)   the pointer is on an agent's row: their peek comes up when it rests there (peek.js)
   *   leave()             and has left it }
   */
  constructor(on) {
    this.on = on;
    this.watched = null; // who is followed with no card open: their eye stays lit
    this.rows = new Map(); // terminal id -> the parts of its row
    this.heads = new Map(); // group -> the parts of its heading
    this.folded = new Set();
    try {
      for (const key of JSON.parse(recall(FOLDED) ?? "[]")) this.folded.add(key);
    } catch { /* nothing sensible stored: everything open */ }
    for (const key of COUNTED) $(`count-${key}`).onclick = () => on.walk(key);
    // In a narrow window the whole list folds down to one line (the button only shows there).
    const box = $("rosterbox"), fold = $("roster-fold");
    const close = (closed) => {
      box.classList.toggle("closed", closed);
      fold.setAttribute("aria-expanded", String(!closed));
    };
    close(recall(CLOSED) === "yes");
    fold.onclick = () => {
      const closed = !box.classList.contains("closed");
      close(closed);
      remember(CLOSED, closed ? "yes" : "no");
    };
  }

  /** Brings the counts and the list up to date. Cheap enough to call every second. */
  refresh(list, sim, now, selected) {
    const groups = new Map(GROUPS.map(([key]) => [key, []]));
    for (const s of list) groups.get(groupOf(s)).push(s);
    for (const key of COUNTED) {
      const chip = $(`count-${key}`), n = groups.get(key).length;
      setText(chip.querySelector("b"), String(n));
      chip.classList.toggle("zero", n === 0);
    }
    const needs = groups.get("blocked").length + groups.get("done").length;
    document.title = needs ? `(${needs}) Hotdesk` : "Hotdesk";
    const staff = list.length - groups.get("none").length;
    setText($("roster-sum"), `${staff === 0 ? "Nobody" : staff} in the office${needs ? ` · ${needs} waiting for you` : ""}`);

    const nodes = [];
    const live = new Set();
    for (const [key, title] of GROUPS) {
      const members = groups.get(key).sort(longestFirst);
      if (!members.length) continue;
      nodes.push(this.#head(key, title, members.length));
      if (this.folded.has(key)) continue;
      for (const s of members) {
        live.add(s.id);
        nodes.push(this.#row(s, sim, now, selected));
      }
    }
    for (const id of this.rows.keys()) if (!live.has(id)) this.rows.delete(id);

    // Only what is out of place is moved: a row that is being clicked, or has the keyboard,
    // stays the same element from one second to the next.
    const box = $("roster");
    let at = box.firstChild;
    for (const node of nodes) {
      if (node === at) at = at.nextSibling;
      else box.insertBefore(node, at);
    }
    while (at) {
      const next = at.nextSibling;
      at.remove();
      at = next;
    }
    $("empty").hidden = list.length > 0;
  }

  /** Who is being followed with no card open, or null: the eye on their row stays lit. */
  watching(id) {
    this.watched = id;
    for (const [rowId, row] of this.rows) this.#eye(row, rowId);
  }

  #eye(row, id) {
    const on = id === this.watched;
    row.eye.classList.toggle("on", on);
    row.eye.title = on ? `Stop following ${row.name.textContent}` : `Follow ${row.name.textContent} around, without opening their terminal`;
    row.eye.setAttribute("aria-label", row.eye.title);
    row.eye.setAttribute("aria-pressed", String(on));
  }

  #head(key, title, n) {
    let head = this.heads.get(key);
    if (!head) {
      const root = el("button", "group");
      const count = el("b");
      root.append(el("span", "", title), count, el("i", "fold"));
      root.onclick = () => {
        if (!this.folded.delete(key)) this.folded.add(key);
        remember(FOLDED, JSON.stringify([...this.folded]));
        this.on.refresh();
      };
      head = { root, count };
      this.heads.set(key, head);
    }
    const folded = this.folded.has(key);
    setText(head.count, String(n));
    head.root.classList.toggle("folded", folded);
    head.root.title = folded ? "Show them" : "Fold away";
    head.root.setAttribute("aria-expanded", String(!folded));
    return head.root;
  }

  #row(s, sim, now, selected) {
    let row = this.rows.get(s.id);
    if (!row) {
      const root = el("div", "row");
      const pick = el("button", "pick"), eye = el("button", "eye"), memo = el("button", "memo");
      const dot = el("i", "dot"), main = el("span", "main"), name = el("b"), machine = el("span", "chip machine"), subs = el("span", "chip");
      const space = el("span", "space"), text = el("span", "detail"), since = el("span", "since");
      main.append(name, machine, space, subs);
      pick.append(dot, main, text, since);
      memo.append(el("i"));
      eye.append(icon(EYE));
      root.append(pick, eye, memo);
      pick.onclick = (ev) => (ev.altKey ? this.on.watch : this.on.select)(s.id); // Option+click only follows them
      eye.onclick = () => this.on.watch(s.id);
      memo.onclick = () => this.on.memo(s.id, root.getBoundingClientRect());
      // A right click on the row is their menu (menu.js), where the pointer is; it selects nobody.
      root.oncontextmenu = (ev) => {
        ev.preventDefault();
        this.on.menu?.(s.id, { x: ev.clientX, y: ev.clientY });
      };
      // The pointer resting on an agent's row brings up their peek (peek.js), which selects nobody either.
      root.onpointermove = (ev) => { if (root.dataset.state !== "none") this.on.rest?.(s.id, ev, root); };
      root.onpointerleave = () => this.on.leave?.();
      row = { root, pick, eye, memo, dot, name, machine, subs, space, text, since };
      this.rows.set(s.id, row);
    }
    const a = s.agent, agent = isAgent(s);
    const state = agent ? a.state ?? "idle" : "none";
    if (row.root.dataset.state !== state) {
      row.root.dataset.state = state;
      row.dot.style.background = agent ? STATUS_COLOR[a.state] ?? STATUS_COLOR.idle : "";
    }
    row.root.classList.toggle("selected", s.id === selected);
    setText(row.name, s.name);
    setText(row.machine, a.machine ?? "");
    row.machine.title = a.machine ? `On ${a.machine}, not this computer` : "";
    // A helper's row says whose helper it is where the others say their space, and its name is set lighter (style.css, ".row.helper").
    const helper = agent && Boolean(s.person?.visitor);
    const caller = helper ? sim.people.get(a.parent)?.name ?? "" : "";
    row.root.classList.toggle("helper", helper);
    setText(row.space, !agent ? (a.machine ? "" : s.where) : helper ? helperOf(caller) : spaceTab(a));
    row.space.title = helper && caller ? `Called in by ${caller}` : "";
    const helpers = agent ? subCount(a) : 0;
    setText(row.subs, helpers ? `+${helpers}` : "");
    row.subs.title = helpers ? `${helpers} sub-agent${helpers === 1 ? "" : "s"} at work for them` : "";
    const what = detail(s, sim);
    setText(row.text, what);
    const title = agent ? "" : what; // an agent's peek says it in full; a shell has none under the pointer
    if (row.pick.title !== title) row.pick.title = title;
    setText(row.since, a.since ? ago(now - a.since) : "");
    // Only someone on the floor can be followed around: not a shell, not a face on the call screen.
    row.eye.hidden = s.kind !== "person";
    this.#eye(row, s.id);
    // A note can be left for an agent, and one that waits on their desk shows here.
    row.memo.hidden = !agent;
    const note = agent && typeof a.note === "string" && a.note ? a.note : "";
    row.memo.classList.toggle("waiting", Boolean(note));
    row.memo.title = note ? `A note is waiting on ${s.name}'s desk: “${note}”. Click to change it or take it back.` : `Leave ${s.name} a note`;
    row.memo.setAttribute("aria-label", row.memo.title);
    return row.root;
  }
}

// --- what the day has cost ---------------------------------------------------------------------------
// Claude Code tells its status line what a session has cost so far: its own estimate, at list
// price. The feed hands that on for each session (`agent.cost`: `usd` so far, `today` since the
// day began or null where Hotdesk cannot know, `apiMs` waiting for the model, `added` and
// `removed` lines), and at its top level how much of the five-hour and the seven-day limit is
// used (`usage`), where Claude Code says so.

/** A sum of money, as it is shown: "$0.42", "$12.40", "$1,234". */
export const money = (usd) => (usd >= 1000 ? `$${Math.round(usd).toLocaleString("en-US")}` : `$${Math.max(0, usd).toFixed(2)}`);

/** What a session's record says it has cost, or null when it says nothing. */
export const costOf = (a) => (a?.cost && Number.isFinite(a.cost.usd) ? a.cost : null);

/**
 * What the sessions in a list of subjects have cost: `rows` (`{ id, name, state, usd, today }`,
 * the dearest of today first), `usd` all of them so far, `today` the sum of today's shares
 * (null when no session's is known) and `unknown`, how many say what they cost but not how
 * much of it today.
 */
export function reckon(list) {
  const rows = [];
  for (const s of list) {
    const cost = costOf(s.agent);
    if (cost) rows.push({ id: s.id, name: s.name, state: s.agent.state, usd: cost.usd, today: Number.isFinite(cost.today) ? cost.today : null });
  }
  rows.sort((a, b) => (b.today ?? -1) - (a.today ?? -1) || b.usd - a.usd || a.name.localeCompare(b.name));
  const known = rows.filter((row) => row.today !== null);
  const sum = (some, key) => some.reduce((total, row) => total + row[key], 0);
  return { rows, usd: sum(rows, "usd"), today: known.length ? sum(known, "today") : null, unknown: rows.length - known.length };
}

// The limits Claude Code may tell of (`usage` at the feed's top level): a subscriber's two, and the spend limit a gateway sets.
const LIMITS = [["fiveHour", "Five-hour limit"], ["sevenDay", "Seven-day limit"], ["spend", "Spend limit"]];
/** How much of a limit is used, or null when the feed does not say: 0 to 1, and past 1 for a spend limit that is overdrawn. */
const used = (limit) => (limit && Number.isFinite(limit.used) ? Math.max(0, limit.used) : null);
const percent = (share) => `${Math.round(share * 100)} %`;
const GIVES_WAY = ["word", "meters", "all"]; // what of the sum in the top bar goes, in this order, where the bar has too little room (see #fit)
/** How long a limit's bar is: all of it at most. */
const bar = (share) => `${Math.round(Math.min(1, share) * 100)}%`;
const level = (share) => (share >= 0.95 ? "full" : share >= 0.8 ? "high" : "");
/** When a limit starts anew, as a time of day, with the weekday when that is not today; "" once it has passed. */
function resets(at) {
  if (!Number.isFinite(at) || at <= Date.now()) return "";
  const when = new Date(at), time = when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return when.toDateString() === new Date().toDateString() ? time : `${when.toLocaleDateString("en-GB", { weekday: "short" })} ${time}`;
}

export class Bill {
  /**
   * @param on { typing() -> bool   whether a terminal has the keyboard right now
   *             back()             give the keyboard to the terminal in the card }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.usage = null; // what the feed's top level says of the two limits
    this.spent = null; // and of what the day has cost: { today, gone }, those who have left among it (`gone` is their share)
    this.sum = { rows: [], usd: 0, today: null, unknown: 0 };
    this.total = { usd: null, today: true }; // what the top bar says: the day's sum, or (`today` false) what the sessions here have cost so far
    this.fromTerminal = false;
    this.pressedWhileTyping = false;
    this.shutAt = -Infinity; // when a press of the pointer last closed the list (see `shutByThisClick`)
    this.key = ""; // what the open list was made of
    this.gone = 0; // how many of GIVES_WAY have given way in the top bar
    this.widths = { word: 44, meters: 36, all: 98 }; // how wide each is, px, as last measured (with what it stands apart by)
    const button = $("bill-open"), box = $("bill");
    // By the time the click arrives the press has taken the keyboard out of the terminal: whether it was there is noted on the press.
    button.addEventListener("pointerdown", () => { this.pressedWhileTyping = this.on.typing(); });
    button.onclick = () => this.toggle();
    box.onkeydown = (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.hide();
    };
    // A press anywhere else closes it, like any menu; so does the window changing size.
    addEventListener("pointerdown", (ev) => {
      if (!this.open || ev.target.closest?.("#bill, #bill-open, #card-cost")) return; // (the sum on a card opens and closes it too)
      this.shutAt = ev.timeStamp;
      this.hide();
    }, true);
    addEventListener("resize", () => {
      this.hide();
      this.#fit();
    });
  }

  get open() {
    return !$("bill").hidden;
  }

  /** Whether there is anything to say: a session that says what it cost, a day that has cost something, or a limit. */
  get any() {
    return this.sum.rows.length > 0 || this.spent?.today > 0 || LIMITS.some(([key]) => used(this.usage?.[key]) !== null);
  }

  /** True once, for the click whose press has just closed the list (as the menu's: see menu.js). */
  shutByThisClick(now = performance.now()) {
    const just = now - this.shutAt < 1000;
    this.shutAt = -Infinity;
    return just;
  }

  /**
   * What the feed's top level says: of the limits, `{ fiveHour: { used, resets } | null, sevenDay: … } | null`,
   * and of what the day has cost by everybody Hotdesk heard, `{ today, gone } | null`. Without
   * the second (an older server) the day's sum is added up here, of those who are in.
   */
  setUsage(usage, spent = null) {
    this.usage = usage ?? null;
    this.spent = spent && Number.isFinite(spent.today) ? { today: spent.today, gone: Number.isFinite(spent.gone) ? spent.gone : 0 } : null;
  }

  /** Brings the sum in the top bar up to date, and the list under it when it is open. `list` is every subject in the feed. Cheap enough to call every second. */
  refresh(list) {
    const sum = this.sum = reckon(list), button = $("bill-open");
    // The day's sum as the server says it (whoever has left is in it); without that, of the shares of today that
    // are known here; and where none is, what the sessions here have cost so far, said so.
    const total = this.total = this.spent ? { usd: this.spent.today, today: true }
      : sum.today !== null ? { usd: sum.today, today: true } : { usd: sum.rows.length ? sum.usd : null, today: false };
    if (total.usd === 0 && !sum.rows.length) total.usd = null; // a day that has cost nothing, with nobody in who says what they cost
    button.hidden = !this.any;
    if (button.hidden) return this.hide();
    setText($("bill-sum"), total.usd !== null ? `≈ ${money(total.usd)}` : "");
    setText($("bill-word"), total.usd !== null ? (total.today ? "today" : "so far") : "");
    const said = [total.usd !== null ? `${total.today ? "Today" : "So far"}: about ${money(total.usd)} at list price, by Claude Code's own estimate.` : ""];
    for (const [key, name] of LIMITS) {
      const share = used(this.usage?.[key]), meter = $(`bill-${key}`);
      meter.hidden = share === null;
      if (share === null) continue;
      meter.dataset.level = level(share);
      meter.firstElementChild.style.width = bar(share);
      said.push(`${name}: ${percent(share)} used.`);
    }
    $("bill-meters").hidden = LIMITS.every(([key]) => used(this.usage?.[key]) === null);
    const title = `${said.filter(Boolean).join(" ")} Click for who cost what.`;
    if (button.title !== title) button.title = title;
    this.#fit();
    if (this.open) this.#fill();
  }

  /**
   * The sum is the first thing in the top bar to give way, before the place loses a letter. While
   * the place's name or its building is cut short, one more of GIVES_WAY goes (the word beside
   * the sum, the bars, the sum itself); what went last is back once the bar has room for it and
   * a little over, so that it does not come and go. Looked at once a second and when the window
   * changes size; a window too narrow for the sum altogether is the stylesheet's to say.
   */
  #fit() {
    const button = $("bill-open"), before = document.querySelector("#top .counts"), after = document.querySelector("#top .views");
    if (button.hidden || !before || !after || matchMedia("(max-width: 920px)").matches) return;
    const cut = (id) => Math.max(0, $(id).scrollWidth - $(id).clientWidth);
    for (let tries = 0; tries <= GIVES_WAY.length; tries++) {
      // How wide each piece is, noted while it is there to be measured: what is gone has no width to ask for.
      if ($("bill-word").offsetWidth) this.widths.word = $("bill-word").offsetWidth + 6;
      if ($("bill-meters").offsetWidth) this.widths.meters = $("bill-meters").offsetWidth + 6;
      if (button.offsetWidth && this.gone === 2) this.widths.all = button.offsetWidth + 12;
      const lack = cut("place-open") + cut("place-title") + cut("place-where"), was = this.gone; // (a short name is not cut: the button it is in is)
      if (lack > 0 && this.gone < GIVES_WAY.length) this.gone++;
      else if (lack === 0 && this.gone > 0) {
        const spare = after.getBoundingClientRect().left - (this.gone === GIVES_WAY.length ? before : button).getBoundingClientRect().right - 12;
        if (spare >= this.widths[GIVES_WAY[this.gone - 1]] + 16) this.gone--;
      }
      if (this.gone === was) break;
      button.dataset.gone = GIVES_WAY.slice(0, this.gone).join(" ");
    }
  }

  show() {
    if (this.open || !this.any) return;
    this.fromTerminal = this.on.typing() || this.pressedWhileTyping;
    this.pressedWhileTyping = false;
    const box = $("bill"), button = $("bill-open");
    box.hidden = false;
    button.setAttribute("aria-expanded", "true");
    this.key = "";
    this.#fill();
    // Under the sum; in a window too narrow for the sum to be in the bar (style.css), under the bar's left end.
    const under = $("top").getBoundingClientRect();
    floatAt(box, button.getClientRects().length ? button.getBoundingClientRect() : { left: under.left, right: under.left, top: under.bottom - 4, bottom: under.bottom - 4, width: 0 }, this.size(), "below");
    box.focus({ preventScroll: true });
  }

  hide() {
    if (!this.open) return;
    const box = $("bill"), held = box.contains(document.activeElement) || document.activeElement === $("bill-open");
    box.hidden = true;
    $("bill-open").setAttribute("aria-expanded", "false");
    // The keyboard goes back to where it was taken from: the terminal, or Hotdesk.
    if (this.fromTerminal && !this.on.typing()) this.on.back();
    else if (held) document.activeElement.blur();
    this.fromTerminal = false;
  }

  toggle() {
    if (this.open) this.hide();
    else this.show();
  }

  #fill() {
    const sum = this.sum, total = this.total, today = total.today, gone = this.spent?.gone ?? 0;
    // Each limit that is known: how much of it is used, and under it what else is said of it (a spend limit's sums and
    // what it is counted over, where the gateway says them) and when it starts anew.
    const limits = LIMITS.map(([key, name]) => {
      const limit = this.usage?.[key], until = resets(limit?.resets);
      const sums = Number.isFinite(limit?.usd) && Number.isFinite(limit?.limit) ? `${money(limit.usd)} of ${money(limit.limit)}` : Number.isFinite(limit?.limit) ? `of ${money(limit.limit)}` : "";
      return { name, share: used(limit), more: [sums, typeof limit?.period === "string" ? limit.period : "", until ? `starts anew at ${until}` : ""].filter(Boolean).join(" · ") };
    }).filter((limit) => limit.share !== null);
    const key = JSON.stringify([sum.rows.map((row) => [row.id, row.name, row.state, money(row.usd), row.today === null ? null : money(row.today)]), limits, total, money(gone)]);
    if (key === this.key) return; // as it stands: a list that is being read is not rewritten every second
    this.key = key;
    setText($("bill-title"), today ? "Today" : "So far");
    setText($("bill-total"), total.usd !== null ? `≈ ${money(total.usd)}` : "");
    const rows = sum.rows.map((row) => {
      const node = el("div", "who"), dot = el("i", "dot");
      dot.style.background = STATUS_COLOR[row.state] ?? STATUS_COLOR.idle;
      // Today's share, and beside it what the session has cost since it began where that is more.
      const whole = row.today !== null && money(row.today) !== money(row.usd) ? `of ${money(row.usd)}` : row.today === null && today ? "so far" : "";
      node.append(dot, el("b", "", row.name), el("span", "whole", whole), el("span", "sum", money(row.today ?? row.usd)));
      return node;
    });
    if (money(gone) !== money(0)) { // whoever has left since the day began: their share is in the day's sum
      const node = el("div", "who left");
      node.append(el("i"), el("b", "", "Those who have left"), el("span", "whole", ""), el("span", "sum", money(gone)));
      rows.push(node);
    }
    $("bill-rows").replaceChildren(...rows);
    $("bill-rows").hidden = rows.length === 0;
    $("bill-limits").replaceChildren(...limits.map((limit) => {
      const node = el("div", "limit"), meter = el("i", "meter");
      meter.dataset.level = level(limit.share);
      meter.append(el("b"));
      meter.firstChild.style.width = bar(limit.share);
      node.append(el("span", "name", limit.name), meter, el("span", "sum", percent(limit.share)), el("span", "until", limit.more));
      return node;
    }));
    $("bill-limits").hidden = limits.length === 0;
    setText($("bill-note"), [
      total.usd !== null ? "What Claude Code reckons each session would cost at list price: an estimate, not a bill." : "No session here says what it has cost.",
      sum.unknown && today ? `${sum.unknown === 1 ? "One session's" : `${sum.unknown} sessions'`} share of today is not known: ${sum.unknown === 1 ? "it is" : "they are"} left out of the sum.` : "",
      total.usd !== null && !today ? "How much of it was today is not known." : "",
    ].filter(Boolean).join(" "));
  }
}
