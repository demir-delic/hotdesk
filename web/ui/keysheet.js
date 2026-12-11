// Every key there is, on one sheet: "?" while Hotdesk has the keyboard, and the key of `help`
// that works while typing (keymap.js). Asked for again, it closes.
//
// The keys are read from keymap.js's two tables, so the sheet names no key Hotdesk does not
// listen to and leaves none out: an action without words here is listed under its own name
// (`unnamed()` says which, for the smoke check). What is not in those tables (the terminal's
// own keys, the mouse) is written out below.
import { $, el } from "./dom.js";
import { HOTDESK_KEYS, TYPING_KEYS, plainLabels, typingLabels } from "./keymap.js";

/** What each key of TYPING_KEYS does, in the order the sheet lists them. */
const TYPING = {
  needsMe: "Go to whoever has waited longest for you",
  peekNext: "Peek at who needs you next, without going there",
  next: "Go to the next person",
  back: "Go back to whoever was selected before",
  pick: "Go to somebody by name",
  palette: "Everything Hotdesk can do, by name",
  menu: "The menu of whoever is selected",
  letGo: "Give the keyboard to Hotdesk, and back to the terminal",
  deselect: "Put the card away",
  sendHome: "End their session: it asks first, and the same key again says yes",
  renameTab: "Name their tab",
  renameSpace: "Name their space",
  help: "This sheet",
};

/** What each key of HOTDESK_KEYS does. Two actions in one entry share a line. */
const PLAIN = [
  [["needsMe", "needsMeBack"], "Who needs you next, and the one before"],
  [["next", "previous"], "The next person, and the one before"],
  [["open"], "Show whoever is selected in the Herdr window"],
  [["escape"], "Close what is open, then the card, then stop following"],
  [["follow"], "Follow whoever is selected, or stop"],
  [["turnLeft", "turnRight"], "Turn the view (hold)"],
  [["tiltUp", "tiltDown"], "Look from higher up or lower down (hold)"],
  [["north"], "North up"],
  [["viewTeam", "viewFloor"], "The team area, the whole floor"],
  [["places"], "Another place"],
  [["art"], "The next art style"],
  [["look"], "The next way of drawing people"],
  [["time", "timeReal"], "The next time of day, and the real one again"],
  [["sound"], "Sound on or off"],
  [["meter"], "How the frames are coming"],
  [["help"], "This sheet"],
];

/** The terminal's own keys (web/term/input.js) and the mouse: in neither table. */
const TERMINAL = [
  [["⌘F"], "Find on their screen"],
  [["⌘G", "⇧⌘G"], "The next match, the one before"],
  [["⌘C", "⌘V"], "Copy what is selected, paste"],
  [["⌘ click"], "Open a link or a file path"],
  [["⇧ drag"], "Select, where the program has the mouse"],
];
const MOUSE = [
  [["click"], "Open somebody's terminal"],
  [["⌥ click"], "Follow somebody without opening their terminal"],
  [["right click"], "Their menu, or the office's"],
  [["drag"], "Move the view"],
  [["⇧ wheel", "right drag"], "Turn the view"],
  [["wheel"], "Closer, further away"],
];

/** The actions of either table that have no words here: none, if the sheet is whole. */
export function unnamed() {
  const plain = new Set(PLAIN.flatMap(([actions]) => actions));
  return [...Object.keys(TYPING_KEYS).filter((a) => !TYPING[a]), ...Object.keys(HOTDESK_KEYS).filter((a) => !plain.has(a))];
}

function section(title, rows) {
  const box = el("section");
  box.append(el("h3", "", title));
  const list = el("dl");
  for (const [keys, what] of rows) {
    const dt = el("dt");
    keys.forEach((key, i) => dt.append(i ? " " : "", el("kbd", "", key)));
    list.append(dt, el("dd", "", what));
  }
  box.append(list);
  return box;
}

export class KeySheet {
  /** @param on { closed() } after the sheet has gone, however it went */
  constructor(on = {}) {
    this.on = on;
    this.dialog = $("keysheet");
    const plain = new Set(PLAIN.flatMap(([actions]) => actions));
    const typing = [...Object.keys(TYPING).filter((a) => TYPING_KEYS[a]), ...Object.keys(TYPING_KEYS).filter((a) => !TYPING[a])];
    $("keysheet-keys").replaceChildren(
      section("Anywhere, also while you type in a terminal", typing.map((a) => [typingLabels(a), TYPING[a] ?? a])),
      section("While Hotdesk has the keyboard", [
        ...PLAIN.map(([actions, what]) => [actions.flatMap(plainLabels), what]).filter(([keys]) => keys.length),
        ...Object.keys(HOTDESK_KEYS).filter((a) => !plain.has(a)).map((a) => [plainLabels(a), a]),
      ]),
      section("In a terminal", TERMINAL),
      section("With the mouse", MOUSE),
    );
    $("keysheet-close").onclick = () => this.hide();
    this.dialog.addEventListener("keydown", (ev) => { if (ev.key === "?" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) { ev.preventDefault(); this.hide(); } });
    this.dialog.addEventListener("click", (ev) => { if (ev.target === this.dialog) this.hide(); }); // a click beside the sheet
    this.dialog.addEventListener("close", () => this.on.closed?.());
  }

  get open() {
    return this.dialog.open;
  }

  show() {
    if (!this.dialog.open) this.dialog.showModal();
  }

  hide() {
    if (this.dialog.open) this.dialog.close();
  }
}
