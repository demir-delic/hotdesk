// Hiring and sending home: the form that starts a new agent, and the question asked before
// one is ended. Neither does anything by itself; main.js carries the request to the server.
import { $, el, floatAt, setText, spaceTab, tilde } from "./dom.js";
import { FolderField } from "./folders.js";
import { keyLabel, typingAction } from "./keymap.js";
import { say } from "./words.js";

export class Staff {
  /**
   * @param on { hire({ folder, prompt, desk }) -> Promise, dismiss(id) -> Promise, toast(text),
   *   folders(path) -> Promise   the folders that begin as typed (server/features/folders.js) }
   * @param size () => { w, h } of the window
   */
  constructor(on, size) {
    this.on = on;
    this.size = size;
    this.desk = null;
    this.home = null;
    const form = $("hire"), folder = $("hire-folder"), prompt = $("hire-prompt");
    form.onsubmit = (ev) => {
      ev.preventDefault();
      this.#hire();
    };
    form.onkeydown = (ev) => {
      if (ev.key === "Escape") this.close();
      else if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); this.#hire(); }
    };
    folder.oninput = () => this.#error("");
    // The field finds folders while a path is typed (folders.js). Its keys come first: Esc closes its list before it closes the form.
    this.field = new FolderField(folder, $("hire-found"), { find: on.folders, changed: () => this.#error("") });
    prompt.oninput = () => this.#error("");
    $("hire-close").onclick = () => this.close();

    const dialog = $("confirm");
    dialog.onclick = (ev) => { if (ev.target === dialog) dialog.close(); }; // a click beside it is a no
    $("confirm-no").onclick = () => dialog.close();
  }

  get open() {
    return !$("hire").hidden;
  }

  close() {
    $("hire").hidden = true;
    this.field.close();
  }

  /**
   * Opens the form.
   * @param at      what it belongs to: a rectangle (the button, the desk popover) or a point
   * @param how     where to put it relative to that (see floatAt in dom.js)
   * @param desk    the empty desk it was opened from, or null
   * @param folders folders to offer, most likely first, as full paths
   * @param home    the home folder, if it could be worked out, so that "~" can be written
   * @param seated  whether the office can seat the newcomer at `desk`
   */
  hire({ at, how = "below", desk = null, folders = [], home = null, seated = false }) {
    this.desk = desk;
    this.home = home;
    const form = $("hire"), folder = $("hire-folder");
    form.hidden = false;
    setText($("hire-about"), desk && seated ? `A new Claude Code for desk ${desk.id}. They take the lift up.`
      : "A new Claude Code in a folder of yours. They take the lift up.");
    this.field.set(folders, home);
    $("hire-recent").replaceChildren(...folders.slice(0, 5).map((path) => {
      const chip = el("button", "", path.split("/").filter(Boolean).pop() ?? path);
      chip.type = "button";
      chip.title = tilde(path);
      chip.onclick = () => {
        folder.value = tilde(path);
        this.#error("");
        $("hire-prompt").focus();
      };
      return chip;
    }));
    if (!folder.value && folders.length) folder.value = tilde(folders[0]);
    this.#error("");
    floatAt(form, at, this.size(), how);
    folder.focus();
    folder.select();
  }

  #error(text) {
    const node = $("hire-error");
    node.hidden = !text;
    setText(node, text);
  }

  async #hire() {
    const go = $("hire-go");
    if (go.disabled) return;
    const typed = $("hire-folder").value.trim();
    if (!typed) {
      this.#error("Which folder should they work in?");
      $("hire-folder").focus();
      return;
    }
    // A folder taken from the list ends in "/": that is the list's way of going deeper, not part of its name.
    const named = typed.length > 1 ? typed.replace(/\/+$/, "") || "/" : typed;
    const folder = this.home ? named.replace(/^~(?=\/|$)/, this.home) : named;
    const prompt = $("hire-prompt").value.trim();
    go.disabled = true;
    setText(go, "Hiring…");
    this.#error("");
    try {
      await this.on.hire({ folder, prompt, desk: this.desk });
      $("hire-prompt").value = "";
      this.close();
      this.on.toast("Hired. They are on their way up.");
    } catch (err) {
      this.#error(err.message);
    }
    go.disabled = false;
    setText(go, "Hire");
  }

  /**
   * Asks before a terminal is ended, naming who it is and what goes with them.
   * @param s       the subject (see main.js)
   * @param helpers how many helpers they have called in
   */
  dismiss(s, helpers = 0) {
    const a = s.agent, gear = s.kind === "equipment";
    const dialog = $("confirm"), yes = $("confirm-yes");
    const where = [s.kind === "remote" ? `on ${a.machine}` : null, spaceTab(a) ? `in ${spaceTab(a)}` : null].filter(Boolean).join(", ");
    setText($("confirm-title"), gear ? `Close ${s.name}?` : `Send ${s.name} home?`);
    setText($("confirm-what"), gear
      ? `This closes the terminal ${s.id}${where ? ` ${where}` : ""} (${tilde(a.cwd) || "no folder"}), here and in Herdr.`
      : `This ends the Claude Code session ${where || "they are in"} (${tilde(a.cwd) || "no folder"}) and closes its terminal, ${s.id}, here and in Herdr.`);
    $("confirm-lost").replaceChildren(...losses(s, helpers).map((line) => el("li", "", line)));
    // What is not lost, so that nobody keeps someone on only for fear of it.
    $("confirm-kept").hidden = gear;
    setText($("confirm-no"), gear ? "Leave it open" : `Keep ${s.name}`);
    // The key that asked says yes when pressed again: two presses of a chord are as deliberate as a click.
    yes.replaceChildren(gear ? "Close it" : "Send home", el("kbd", "", keyLabel("sendHome")));
    dialog.onkeydown = (ev) => { if (typingAction(ev) === "sendHome") { ev.preventDefault(); if (!ev.repeat && !yes.disabled) yes.click(); } };
    yes.disabled = false;
    const error = $("confirm-error");
    error.hidden = true;
    yes.onclick = async () => {
      yes.disabled = true;
      error.hidden = true;
      try {
        await this.on.dismiss(s.id);
        dialog.close();
        this.on.toast(gear ? `${s.name} is closed.` : say("sentHome", s.name));
      } catch (err) {
        error.hidden = false;
        setText(error, err.message);
        yes.disabled = false;
      }
    };
    if (dialog.open) dialog.close();
    dialog.showModal();
    $("confirm-no").focus(); // Enter keeps them: sending home takes a deliberate click, or its key again
  }
}

const clip = (text, n = 90) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

/** What ending this terminal throws away, one line each. */
function losses(s, helpers) {
  const a = s.agent, lost = [];
  if (s.kind === "equipment") {
    lost.push("Whatever is running in it stops, and what is on its screen is gone.");
    return lost;
  }
  if (a.state === "working") lost.push(`The turn they are in the middle of stops where it is${a.msg ? `: “${clip(a.msg)}”` : "."}`);
  else if (a.state === "blocked") lost.push(`Their question to you is never answered${a.msg ? `: “${clip(a.msg)}”` : "."}`);
  else if (a.state === "done") lost.push("They have finished a turn that you have not looked at yet.");
  if (typeof a.note === "string" && a.note) lost.push(`The note waiting on their desk is never delivered: “${clip(a.note)}”`);
  const subs = Array.isArray(a.subs) ? a.subs.length : Number.isFinite(a.subs) ? a.subs : 0;
  if (subs) lost.push(`${subs} sub-agent${subs === 1 ? "" : "s"} working for them stop${subs === 1 ? "s" : ""} too.`);
  if (helpers) lost.push(`${helpers} helper${helpers === 1 ? "" : "s"} they called in ${helpers === 1 ? "has" : "have"} nobody to report to.`);
  if (!lost.length) lost.push("Nothing is in progress: they are idle.");
  return lost;
}
