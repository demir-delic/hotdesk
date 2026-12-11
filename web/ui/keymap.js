// Hotdesk's keys, in two tables: change a table to change the keys. main.js looks a key up
// here and runs what it names (`run` there); the palette shows the same keys (commands.js).
//
// TYPING_KEYS work wherever the keyboard is, also while a terminal has it. In a terminal every
// plain key belongs to its program (Esc and Tab included), so these carry a modifier or are a
// function key Herdr takes too. A key is written as in Herdr's keys.json: modifiers (ctrl, alt,
// shift, cmd) and a key, joined by "-", with the key as it is on a US keyboard: "cmd-]",
// "cmd-shift-k", "alt-tab", "cmd-escape", "cmd-down", "f2". Several keys may do one thing.
//
// HOTDESK_KEYS are the plain keys, which work while Hotdesk has the keyboard: a letter as it
// is typed, or "tab", "space", "enter", "escape", "left", "right", "up", "down", with "shift-"
// before it where Shift makes it another key. A letter works with Shift held too.
//
// What a browser lets a page have (macOS):
//   - Never reaches the page: Cmd+W, Cmd+T, Cmd+N, Cmd+Q, Cmd+Shift+T, Cmd+Shift+N, Cmd+Shift+W,
//     Cmd+Tab, Cmd+`, Cmd+H, Cmd+M, Cmd+Space, and in Chrome the tab switchers Ctrl+Tab,
//     Cmd+Option+Left/Right and Cmd+Shift+[ / ].
//   - Reaches the page first and can be taken: the rest, including Cmd+[ and Cmd+] (back and
//     forward), Cmd+J, Cmd+K, Cmd+L, Cmd+R, Cmd+F, Cmd+P, Cmd+. and Cmd+1..9.
//   - Ctrl+letter and Option+letter are the terminal's own (Ctrl+C, Option+P in Claude Code).
import { combo } from "../term/input.js";

export const TYPING_KEYS = {
  next: ["cmd-]"], // the next person, as agent.next in Herdr
  back: ["cmd-["], // back to whoever was selected before (Herdr's key for agent.prev, a browser's for "back")
  letGo: ["cmd-escape", "cmd-."], // give the keyboard back to Hotdesk; pressed again, back into the terminal
  deselect: ["cmd-e"], // put the card away: the terminal is left as it is, nobody is selected (Esc does it once Hotdesk has the keyboard)
  sendHome: ["cmd-shift-e"], // end the session of whoever is selected: it asks first, and the same key again in the question says yes (ui/hire.js)
  needsMe: ["cmd-j"], // jump to whoever has waited longest for you
  peekNext: ["cmd-shift-j"], // only look: their last lines pinned beside their row, nobody selected; again is the one after (ui/peek.js)
  pick: ["cmd-p"], // the picker over the roster, as Herdr's on the same key; again closes it
  palette: ["cmd-shift-p"], // the same field as the command palette, as app.palette in Herdr: everything Hotdesk can do, by name
  renameTab: ["f2"], // name the tab of whoever is selected, as tab.rename on the same key in Herdr
  renameSpace: ["shift-f2"], // and their space, as space.rename
  menu: ["cmd-k", "shift-f10"], // the menu a right click gives, of whoever is selected or followed, else the office's own; again closes it
  help: ["cmd-/"], // every key there is, on one sheet (ui/keysheet.js), as app.help in Herdr; again closes it
};

// The names are main.js's (`ACTS` there) or the page's own (`act` in hud.js).
export const HOTDESK_KEYS = {
  next: ["tab"], // the next row of the roster; pressed again straight away it walks on (main.js, walkOn)
  previous: ["shift-tab"],
  needsMe: ["space"], // who needs you next: those waiting, then those finished
  needsMeBack: ["shift-space"],
  open: ["enter"], // show whoever is selected in the Herdr window
  escape: ["escape"], // close what floats, then a flight, then the selection, then let go of whoever is followed
  turnLeft: ["q", "left"], // these four act for as long as the key is down
  turnRight: ["e", "right"],
  tiltUp: ["up"],
  tiltDown: ["down"],
  north: ["n"],
  viewTeam: ["1"],
  viewFloor: ["2"],
  look: ["l"], // the next way of drawing people
  art: ["g"], // the next art style
  time: ["t"], // the next time of day by hand (day, dusk, night, dawn, the real one): for looking at the office in another light
  timeReal: ["shift-t"], // the real time again
  follow: ["f"],
  meter: ["shift-f"], // how the frames are coming, on a plate in the corner (ui/meter.js); again takes it away
  sound: ["m"],
  places: ["p"], // the list of places
  help: ["?"], // every key there is, on one sheet; in a terminal "?" is the program's, there it is the key above
};

// What works even with the keyboard in a form, a popover or a list of the page's own: the keys
// that open the picker, the palette and the sheet of keys, which there close it again.
const EVERYWHERE = new Set(["pick", "palette", "help"]);
/** Whether an action's key is taken even from a field of the page's own (see OWN_KEYS in main.js). */
export const everywhere = (action) => EVERYWHERE.has(action);

const MODIFIERS = ["ctrl", "alt", "shift", "cmd"];
/** "shift-cmd-]" and "cmd-shift-]" are the same key: modifiers go in one fixed order. */
function canonical(key) {
  const parts = key.toLowerCase().split("-");
  const mods = new Set();
  while (parts.length > 1 && MODIFIERS.includes(parts[0])) mods.add(parts.shift());
  return [...MODIFIERS.filter((m) => mods.has(m)), parts.join("-") || "-"].join("-");
}

const byKey = new Map();
for (const [action, keys] of Object.entries(TYPING_KEYS)) for (const key of keys) byKey.set(canonical(key), action);

/** The action a key event stands for (a name from TYPING_KEYS), or null. */
export function typingAction(ev) {
  return byKey.get(combo(ev)) ?? null;
}

const byPlainKey = new Map();
for (const [action, keys] of Object.entries(HOTDESK_KEYS)) for (const key of keys) byPlainKey.set(canonical(key), action);
const PLAIN = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Enter: "enter", Escape: "escape", Tab: "tab", " ": "space" };

/**
 * The action a plain key stands for (a name from HOTDESK_KEYS), or null. By the character the key
 * types, not by where it is on the keyboard; Ctrl, Option and Cmd are not looked at (main.js
 * leaves those keys alone before it asks).
 */
export function officeAction(ev) {
  const key = PLAIN[ev.key] ?? ev.key.toLowerCase();
  return (ev.shiftKey ? byPlainKey.get(`shift-${key}`) : null) ?? byPlainKey.get(key) ?? null;
}

const SYMBOL = { cmd: "⌘", ctrl: "⌃", alt: "⌥", shift: "⇧", escape: "Esc", up: "↑", down: "↓", left: "←", right: "→", enter: "↵", tab: "Tab", space: "Space" };
const label = (key) => {
  const parts = canonical(key).split("-");
  const last = parts.pop() || "-";
  return parts.map((m) => SYMBOL[m]).join("") + (SYMBOL[last] ?? last.toUpperCase());
};
/** The key of an action that works while typing, as it is shown to a person: "cmd-]" is "⌘]". */
export function keyLabel(action) {
  const key = TYPING_KEYS[action]?.[0];
  return key ? label(key) : "";
}
/** The keys an action has that work while typing, as shown to a person. */
export const typingLabels = (action) => (TYPING_KEYS[action] ?? []).map(label);
/** The plain keys an action has, as shown to a person. */
export const plainLabels = (action) => (HOTDESK_KEYS[action] ?? []).map(label);
/** Every key an action has, as shown to a person: the one that works while typing first, then the plain ones. */
export function keyLabels(action) {
  return [...(TYPING_KEYS[action] ?? []), ...(HOTDESK_KEYS[action] ?? [])].map(label);
}
