// The desk popover, after the booking tool: who has the desk, and what can be done there.
// An empty desk can be booked for yourself or have someone hired to it; at an agent's desk
// a note can be left, which they get when their turn ends. The same popover, without the
// booking part, opens from the roster for someone who has no desk (a helper in a meeting).
import { $, el, floatAt, setText, spaceTab } from "./dom.js";
import { say } from "./words.js";

export class DeskPop {
  /**
   * @param on { book(desk), hire(desk, rect), select(id), note(id, text) -> Promise<{ sent }>, toast(text) }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.shown = null; // { desk, who: terminal id of the agent the notes are for, name }
    this.busy = false;
    const form = $("desk-note"), input = $("note-text");
    form.onsubmit = (ev) => {
      ev.preventDefault();
      this.#leave();
    };
    input.onkeydown = (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); this.#leave(); }
      else if (ev.key === "Escape") this.hide();
    };
    $("note-withdraw").onclick = () => this.#send("");
    $("deskpop").onkeydown = (ev) => { if (ev.key === "Escape") this.hide(); };
  }

  get open() {
    return !$("deskpop").hidden;
  }

  hide() {
    $("deskpop").hidden = true;
    this.shown = null;
  }

  /**
   * A desk. `about` is `{ occupant, who, gear }`: the sim's occupant (a person, you, or null),
   * the occupant as a subject when it is an agent, and the equipment on the desk as subjects.
   */
  desk(desk, about, at, now) {
    const { occupant, who, gear } = about;
    this.#open({ desk, who: who?.id ?? null, name: who?.name ?? "" });
    $("deskpop").classList.remove("memo");
    setText($("desk-id"), desk.id);
    setText($("desk-kind"), "Workplace");
    setText($("desk-date"), new Date(now).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" }));
    setText($("desk-slot"), new Date(now).getHours() < 12 ? "AM" : "PM");
    const book = $("desk-book"), hire = $("desk-hire"), open = $("desk-open");
    const free = desk.bookable && !occupant;
    book.hidden = hire.hidden = !free;
    open.hidden = !who;
    book.onclick = () => this.on.book(desk);
    hire.onclick = () => this.on.hire(desk, $("deskpop").getBoundingClientRect());
    open.onclick = () => this.on.select(who.id);
    this.#status(desk, occupant, who);
    $("desk-gear").replaceChildren(...(gear ?? []).map((g) => {
      const button = el("button", "", g.name);
      button.title = "Open this terminal";
      button.onclick = () => this.on.select(g.id);
      return button;
    }));
    this.#note(who);
    floatAt($("deskpop"), at, this.size());
  }

  /** Notes for one agent, opened from their row in the roster. */
  memo(who, rect) {
    this.#open({ desk: null, who: who.id, name: who.name });
    $("deskpop").classList.add("memo");
    setText($("desk-id"), who.name);
    setText($("desk-kind"), [who.kind === "remote" ? who.agent.machine : null, spaceTab(who.agent), who.where].filter(Boolean).join(" · "));
    $("desk-gear").replaceChildren();
    this.#note(who);
    floatAt($("deskpop"), rect, this.size());
    $("note-text").focus();
  }

  /** Keeps what is shown true while it is open. `lookup(id)` gives a subject, or null once it is gone. */
  refresh(lookup, occupantOf) {
    if (!this.shown) return;
    const { desk, who } = this.shown;
    const subject = who ? lookup(who) : null;
    if (who && !subject) return this.hide(); // they have left
    if (desk) this.#status(desk, occupantOf(desk), subject);
    this.#note(subject, true);
  }

  #open(shown) {
    const same = this.shown && this.shown.who === shown.who;
    this.shown = shown;
    $("deskpop").hidden = false;
    if (!same) $("note-text").value = "";
    this.#error("");
  }

  #status(desk, occupant, who) {
    setText($("desk-status"), !desk.bookable ? "Not bookable" : occupant?.you ? "Booked by you"
      : who ? `${who.name} · ${who.agent.space}` : occupant ? occupant.name : "Available");
  }

  // The note part: what is waiting, and a line to write. `keep` leaves what is being typed alone.
  #note(who, keep = false) {
    const form = $("desk-note");
    form.hidden = !who;
    if (!who) return;
    const a = who.agent;
    const waiting = typeof a.note === "string" && a.note ? a.note : "";
    $("note-waiting").hidden = !waiting;
    setText($("note-waiting-text"), waiting ? `“${waiting}”` : "");
    const free = a.state !== "working" && a.state !== "blocked" && a.state !== "error";
    const input = $("note-text");
    input.placeholder = waiting ? "Write another one instead" : free ? `Tell ${who.name} what to do` : `A note for ${who.name}`;
    setText($("note-hint"), waiting ? "Waiting on the desk until their turn ends."
      : a.state === "blocked" ? "They get it once you have answered and the turn ends."
      : free ? "They are free: it goes to them straight away." : "They get it when this turn ends.");
    setText($("note-leave"), waiting ? "Replace" : free ? "Send" : "Leave note");
    if (!keep) $("note-leave").disabled = $("note-withdraw").disabled = this.busy;
  }

  #error(text) {
    const node = $("note-error");
    node.hidden = !text;
    setText(node, text);
  }

  #leave() {
    const text = $("note-text").value.trim();
    if (text) this.#send(text);
  }

  async #send(text) {
    if (this.busy || !this.shown?.who) return;
    const { who, name } = this.shown;
    this.busy = true;
    $("note-leave").disabled = $("note-withdraw").disabled = true;
    // Someone free is typed to at once, and Herdr waits for their terminal to be quiet first:
    // seconds as a rule, up to a minute and a half while a person is typing there.
    const label = $("note-leave").textContent;
    if (text) setText($("note-leave"), "Sending…");
    this.#error("");
    try {
      const { sent } = await this.on.note(who, text);
      if (!text) this.on.toast("Note taken back.");
      else {
        this.on.toast(sent ? `${name} was free and has it already.` : say("noteLeft", name));
        if (this.shown?.who === who) this.hide();
      }
    } catch (err) {
      if (this.shown?.who === who) this.#error(err.message);
    }
    this.busy = false;
    if ($("note-leave").textContent === "Sending…") setText($("note-leave"), label);
    $("note-leave").disabled = $("note-withdraw").disabled = false;
  }
}
