// Naming a tab or a space, as F2 and Shift+F2 do in Herdr: a small form with one field, hung
// on the card's line that says where its terminal is. The name is Herdr's to keep: the server
// asks the Herdr window (server/features/rename.js), and the new name comes back through the
// feed, to the Herdr window and Hotdesk alike. An empty name takes the name back.
//
// Keys pressed in the form are its own (main.js leaves them alone: data-keys="own").
import { $, floatAt, setText } from "./dom.js";

const LONGEST = 80; // as the server has it
// What each of the two is called, and what it goes by when nobody has named it.
const WORDS = {
  tab: {
    title: "Name this tab", done: (name) => `Tab named “${name}”.`, back: "The tab goes by its number again.",
    empty: "Empty: its number again.", go: "Name it", goBack: "Back to its number",
  },
  space: {
    title: "Name this space", done: (name) => `Space named “${name}”.`, back: "The space has Herdr's own name again.",
    empty: "Empty: Herdr's own name again, after its folder.", go: "Name it", goBack: "Back to Herdr's name",
  },
};
const numbered = (tab) => /^\d+$/.test(tab ?? ""); // a tab nobody has named goes by its number

export class Rename {
  /**
   * @param on {
   *   rename(id, what, name) -> Promise   ask the server; rejects with its words
   *   toast(text)
   *   closed()                            the form went away, named or not
   * }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.asked = null; // what the open form is about: { id, what }
    this.at = null; // the rectangle it hangs on
    const form = $("rename"), field = $("rename-name");
    field.maxLength = LONGEST;
    form.onsubmit = (ev) => {
      ev.preventDefault();
      this.#go();
    };
    form.onkeydown = (ev) => {
      // Esc closes it, and so does the key that opened it, as in Herdr.
      if (ev.key !== "Escape" && ev.key !== "F2") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.close();
    };
    field.oninput = () => {
      this.#error("");
      this.#label();
    };
    $("rename-close").onclick = () => this.close();
    // A click anywhere else closes it, like any menu.
    addEventListener("pointerdown", (ev) => { if (this.open && !ev.target.closest?.("#rename, [data-rename]")) this.close(); }, true);
  }

  get open() {
    return !$("rename").hidden;
  }

  /** Whether the open form is about this terminal's tab or space. */
  about(id, what) {
    return this.open && this.asked?.id === id && this.asked.what === what;
  }

  close() {
    if (!this.open) return;
    $("rename").hidden = true;
    this.asked = null;
    this.on.closed();
  }

  /**
   * Opens the form for the tab or the space of one terminal.
   * @param s      the subject whose terminal it is (see main.js)
   * @param what   "tab" or "space"
   * @param at     the rectangle it hangs on
   * @param mates  how many others in the roster are in that tab or space: they are renamed with it
   */
  ask(s, what, at, mates = 0) {
    const a = s.agent, words = WORDS[what];
    const form = $("rename"), field = $("rename-name");
    this.asked = { id: s.id, what };
    form.hidden = false;
    setText($("rename-title"), words.title);
    const current = what === "tab" ? (numbered(a.tab) ? "" : a.tab ?? "") : a.space ?? "";
    field.value = current;
    field.placeholder = what === "tab" ? (numbered(a.tab) ? `Tab ${a.tab}` : "its number") : "Herdr's own name";
    // A shell is called by its space and its program: "its tab" would say the old name twice.
    const whose = s.kind === "equipment" ? "This terminal's" : `${s.name}'s`;
    const more = !mates ? "" : what === "tab" ? ` (and ${mates} more in it)` : `, with ${mates} more in it`;
    setText($("rename-hint"), `${whose} ${what}${more}, in Herdr and here. ${words.empty}`);
    this.#error("");
    this.#label();
    this.#busy(false);
    this.at = at;
    floatAt(form, at, this.size(), "below");
    field.focus();
    field.select();
  }

  /** What the button says: with the field empty, the name is taken back. */
  #label() {
    const words = WORDS[this.asked?.what ?? "tab"];
    setText($("rename-go"), $("rename-name").value.trim() ? words.go : words.goBack);
  }

  #busy(busy) {
    $("rename-go").disabled = busy;
  }

  #error(text) {
    const node = $("rename-error");
    if (node.hidden === !text && node.textContent === text) return;
    node.hidden = !text;
    setText(node, text);
    if (this.open && this.at) floatAt($("rename"), this.at, this.size(), "below"); // a line more or less: it still hangs where it hung
  }

  async #go() {
    const asked = this.asked;
    if (!asked || $("rename-go").disabled) return;
    const name = $("rename-name").value.trim();
    this.#busy(true);
    this.#error("");
    try {
      await this.on.rename(asked.id, asked.what, name);
    } catch (err) {
      if (this.asked !== asked) return; // closed, or opened for something else, in the meantime
      this.#busy(false);
      this.#error(err.message);
      $("rename-name").focus();
      return;
    }
    const words = WORDS[asked.what];
    this.on.toast(name ? words.done(name) : words.back);
    if (this.asked === asked) this.close();
  }
}
