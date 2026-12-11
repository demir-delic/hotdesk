// The card of whoever is selected: their live terminal (term/session.js) with the facts around
// it (who, in what state, where, what it cost), a line under it for what is going on, and the
// choices of a question as buttons in its footer.
//
// It is one part of the HUD (hud.js), which decides when a card opens and closes (`select`).
import { STATUS_COLOR } from "../people/figure.js";
import { openTerminal } from "../term/session.js";
import { $, ago, el, setText, tilde } from "./dom.js";
import { keyLabel } from "./keymap.js";
import { STATE_WORD } from "./menu.js";
import { costOf, money } from "./roster.js";
import { offered } from "./tags.js";

export class Card {
  /** @param hud the HUD this is a part of */
  constructor(hud) {
    this.hud = hud;
    this.term = null; // the live terminal in the card (term/session.js)
    this.opening = null;
  }

  /** Shows a terminal in the card, live, and gives it the keyboard. */
  async open(id) {
    const box = el("div", "screen");
    $("card-term").replaceChildren(box);
    const opening = (this.opening = {}); // a later selection makes this one stale
    let term;
    try {
      term = await openTerminal(box, id, { notice: (text) => this.note(text) });
    } catch (err) {
      if (this.opening === opening) this.note(`Their terminal cannot be shown: ${err.message}`);
      return;
    }
    if (this.opening !== opening || this.hud.selected !== id) return term.close();
    this.term = term;
    // With a dark terminal theme the card's trim goes dark too (style.css, "#card.dark").
    const theme = term.view.look.theme;
    $("card").classList.toggle("dark", Boolean(theme.dark));
    $("card").style.setProperty("--term-bg", theme.background);
    $("card-term").terminal = term; // for the browser console and for tests
    term.onState = (state) => this.#terminalState(id, state);
    this.#terminalState(id, term.state);
    term.focus();
  }

  /** Detaches from the terminal in the card: it gets back the size of whoever else looks at it. */
  close() {
    this.opening = null;
    this.term?.close();
    this.term = null;
    $("card-term").terminal = null;
    $("card-term").replaceChildren();
    $("card").classList.remove("typing");
  }

  #terminalState(id, state) {
    if (this.hud.selected !== id) return;
    $("card").classList.toggle("typing", state.focused);
    if (state.error) this.note(`Their terminal cannot be shown: ${state.error}`);
    else if (state.closedReason) this.note(`This terminal has ended (${state.closedReason}).`);
    else if (!state.connected) this.note("Connecting…", true);
    else if (state.foreign) this.note(`Shown at ${state.cols}×${state.rows}, the size another window gave it. Type or click here to take it back.`, true);
    else this.note("");
  }

  /** True while a terminal has the keyboard: then plain keys are its program's, not Hotdesk's. */
  get typing() {
    return Boolean(this.term?.state.focused);
  }

  /** Gives the keyboard back to Hotdesk; with Hotdesk holding it, back to the open terminal. */
  letGo() {
    if (!this.term) return;
    if (this.typing) this.term.blur();
    else this.term.focus();
  }

  /** How wide the card is on screen, 0 without one: the view of the office moves over by half of it. */
  width() {
    const card = $("card");
    return card.hidden ? 0 : card.offsetWidth;
  }

  /** A line under the terminal: what went wrong, or what is going on. */
  note(text, calm = false) {
    const node = $("card-note");
    node.hidden = !text;
    setText(node, text);
    node.classList.toggle("calm", calm);
  }

  /**
   * The choices on a waiting agent's screen, as buttons in the card's footer. Each sends exactly
   * the choice it shows, and the server presses the key only if the screen still offers it.
   * `choices` is what the feed says: `[{ key, label, selected }]`.
   */
  #answers(p, choices) {
    const box = $("card-answers");
    const key = `${p.id}|${choices.map((c) => `${c.key}.${c.label}.${c.selected ? 1 : 0}`).join("|")}`;
    if (box.dataset.key === key) return; // unchanged: leave the buttons alone
    box.dataset.key = key;
    box.hidden = choices.length === 0;
    box.replaceChildren(...choices.map((choice) => {
      const button = el("button", /^no\b/i.test(choice.label) ? "no" : "");
      if (choice.selected) button.classList.add("first");
      if (choice.label.length <= 14) button.classList.add("short"); // "Yes" and "No" keep their width; the long ones give way
      button.append(el("kbd", "", choice.key), el("span", "", choice.label));
      button.title = choice.label;
      button.onclick = async () => {
        for (const b of box.children) b.disabled = true;
        try {
          await this.hud.on.answer(p.id, choice);
        } catch (err) {
          if (this.hud.selected === p.id) this.note(err.message);
        }
        // The feed takes the buttons away once they are no longer waiting; should the same question still stand, it can be answered again.
        setTimeout(() => { for (const b of box.children) b.disabled = false; }, 1500);
        if (this.hud.selected === p.id) this.term?.focus();
      };
      return button;
    }));
  }

  /** Refreshes the facts around the terminal: who, in what state, where. */
  facts(p, sim, now) {
    const a = p.agent;
    $("card-dot").style.background = STATUS_COLOR[a.state] ?? STATUS_COLOR.idle;
    setText($("card-name"), p.name);
    setText($("card-id"), a.id);
    const away = p.person ? sim.whereabouts(p.person) : null;
    // A shell has no state of its own: nothing is said rather than "Idle".
    const word = STATE_WORD[a.state] ?? (p.kind === "equipment" ? "" : "Idle");
    setText($("card-state"), [word, a.since ? ago(now - a.since) : "", away].filter(Boolean).join(" · "));
    $("card-state").dataset.state = a.state ?? "idle";
    setText($("card-title"), a.title ?? "");
    $("card-title").title = a.title ?? "";
    // Where their terminal is in Herdr. The tab is said even when it only has its number: it is the way to name it.
    setText($("card-space"), a.space ?? "");
    setText($("card-tab"), a.tab ?? "");
    $("card-slash").hidden = !a.space || !a.tab;
    // A helper is said to be one, and whose: the name of whoever called them in.
    const caller = p.person?.visitor ? sim.people.get(a.parent)?.name ?? "" : "";
    setText($("card-helper"), p.person?.visitor ? (caller ? ` · ${caller}'s helper` : " · helper") : "");
    $("card").classList.toggle("helper", Boolean(p.person?.visitor));
    for (const what of ["space", "tab"]) {
      const button = $(`card-${what}`), can = Boolean(a[`${what}Id`]);
      const title = can ? `Name this ${what} (${keyLabel(what === "tab" ? "renameTab" : "renameSpace")}): the name shows in Herdr too` : "";
      if (button.disabled === can) button.disabled = !can;
      if (button.title !== title) button.title = title;
    }
    setText($("card-desk"), p.where ?? "");
    setText($("card-cwd"), tilde(a.cwd));
    $("card-cwd").title = a.cwd ?? "";
    this.#cost(costOf(a));
    this.#answers(p, offered(a, true)); // the card is theirs: no buttons for the trust dialog
  }

  /**
   * What the session in the card has cost, in its footer: so far (Claude Code's own estimate, at
   * list price), how much of that today, how long the model took and the lines changed. `cost`
   * is the feed's `{ usd, today, apiMs, added, removed }`, or null for a session that has not
   * said: then nothing is shown. A click is the day's bill.
   */
  #cost(cost) {
    const button = $("card-cost");
    if (button.hidden !== !cost) button.hidden = !cost;
    if (!cost) return;
    const today = Number.isFinite(cost.today), time = Number.isFinite(cost.apiMs) && cost.apiMs >= 1000;
    const lines = Number.isFinite(cost.added) || Number.isFinite(cost.removed);
    const all = today && money(cost.today) === money(cost.usd); // a session of today: one sum says both
    const count = (n) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US"); // 3,474
    setText($("card-cost-sum"), `≈ ${money(cost.usd)}${all ? " today" : ""}`);
    setText($("card-cost-list"), "at list price"); // (in words where the card has the room: style.css)
    setText($("card-cost-more"), ["", today && !all ? `${money(cost.today)} today` : "", time ? `model ${ago(cost.apiMs)}` : "", lines ? `+${count(cost.added)} −${count(cost.removed)}` : ""].filter((part, i) => part || i === 0).join(" · ").trim());
    const title = [
      `About ${money(cost.usd)} so far at list price: Claude Code's own estimate, not a bill.`,
      today ? (all ? "All of it today." : `${money(cost.today)} of it today.`) : "",
      time ? `Waiting for the model: ${ago(cost.apiMs)}.` : "",
      lines ? `Lines: ${count(cost.added)} added, ${count(cost.removed)} removed.` : "",
      "Click for the day's bill.",
    ].filter(Boolean).join(" ");
    if (button.title !== title) button.title = title;
  }
}
