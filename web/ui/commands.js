// Everything Hotdesk can do, by name: what the palette lists (⇧⌘P, or ">" in the picker;
// picker.js draws it). A command is
//
//   { id, name, more, keys, hint, off, run }
//
//   name   what it does, as a person would say it
//   more   further words it is found by
//   keys   the keys it has, as they are shown ("⌘J", "Space"), from keymap.js: the palette
//          never says a key Hotdesk does not listen to
//   hint   how things stand ("now: Lit"), or nothing
//   off    why it cannot be done right now ("nobody is selected"), or ""
//   run    does it
//
// Whatever main.js does by name is asked of it by that name (`run`, its `ACTS`); the rest is the
// page's own and asked of the Hud (`act`). The list is made afresh whenever it is shown, from
// how things stand then (`state()` of main.js), so a command says what it would do now.
import { ART, ART_NAMES } from "../art/index.js";
import { LOOKS, LOOK_NAMES } from "../people/looks.js";
import { COLOURS, currentColours } from "../tokens/theme.js";
import { keyLabels } from "./keymap.js";
import { groupOf, money } from "./roster.js";

const NOBODY = "nobody is selected";

/**
 * @param hud the Hud: its `on` is what main.js handed it (`run`, `state`, `subject`, `listing`, `places`)
 * @returns the commands, in the order the palette lists them while nothing is typed
 */
export function commands(hud) {
  const on = hud.on, state = on.state();
  const run = (name, ...args) => () => on.run(name, ...args);
  const s = state.selected ? on.subject(state.selected) : null;
  const who = s?.name ?? "";
  const gear = s?.kind === "equipment";
  const groups = on.listing().map(groupOf);
  const count = (group) => groups.filter((g) => g === group).length;
  const waiting = count("blocked"), finished = count("done");
  const list = [];
  /** @param key the name its keys go by in keymap.js, or an array of labels to show as they are */
  const add = (id, name, act, { key = id, hint = "", off = "", more = "" } = {}) => {
    list.push({ id: `do:${id}`, name, more, hint, off: off || "", keys: Array.isArray(key) ? key : keyLabels(key).slice(0, 2), run: act });
  };

  // whom to go to
  add("needsMe", "Go to who needs you next", run("needsMe"), {
    hint: waiting || finished ? [waiting && `${waiting} waiting`, finished && `${finished} finished`].filter(Boolean).join(", ") : "nobody right now",
    more: "waiting blocked finished next",
  });
  // Their last lines without going there (peek.js): whoever's card is open is not among them, their terminal is in front of you.
  const others = on.listing().filter((o) => ["blocked", "done"].includes(groupOf(o)) && o.id !== state.selected).length;
  add("peekNext", "Peek at who needs you next", () => hud.act("peekNext"), {
    hint: others ? "their screen, without going there" : "", off: others ? "" : s ? "nobody else right now" : "nobody right now", more: "look screen last lines waiting finished glance",
  });
  add("next", "Go to the next person", run("next"), { more: "roster row walk" });
  add("previous", "Go to the previous person", run("previous"), { more: "roster row walk" });
  add("back", "Go back to who was selected before", run("back"), { more: "previous trail" });
  add("pick", "Go to someone by name…", () => hud.pick(), { more: "picker find space folder people" });
  for (const [group, name, n] of [["blocked", "Go to who is waiting for you", waiting], ["done", "Go to who has finished", finished], ["working", "Go to who is working", count("working")], ["idle", "Go to who is idle", count("idle")]]) {
    add(`walk-${group}`, name, run("walk", group), { key: [], hint: String(n), off: n ? "" : "nobody" });
  }

  // whoever is selected
  add("open", who ? `Show ${who} in Herdr` : "Show them in Herdr", run("open"), { off: s ? "" : NOBODY, more: "open window terminal" });
  add("follow", state.following ? "Stop following" : who ? `Follow ${who}` : "Follow them", run("follow"), {
    off: state.following || s?.kind === "person" ? "" : s ? "only people walk" : NOBODY, more: "camera watch",
  });
  // Asked from the palette, the keyboard is in the palette: where it was before is what counts.
  const typing = hud.picker.open ? Boolean(hud.pickedFromTerminal) : hud.typing;
  add("letGo", typing ? "Give the keyboard to Hotdesk" : "Give the keyboard to their terminal", () => hud.letGo(), { off: hud.term ? "" : "no terminal is open", more: "type typing let go" });
  add("find", "Find in their terminal…", () => hud.term?.view?.openFind?.(), { key: ["⌘F"], off: hud.term?.view?.openFind ? "" : "no terminal is open", more: "search screen" });
  const sizable = s && innerWidth > 760 ? "" : s ? "the window is too narrow" : "no terminal is open";
  add("cardWider", "Terminal: wider", () => hud.act("cardWider"), { key: [], off: sizable, more: "card width resize larger bigger" });
  add("cardNarrower", "Terminal: narrower", () => hud.act("cardNarrower"), { key: [], off: sizable, more: "card width resize smaller" });
  add("cardWidth", "Terminal: the usual width", () => hud.act("cardWidth"), { key: [], off: sizable, more: "card width resize reset default" });
  // The menu a right click gives, by a key: asked from the palette it is about whoever is selected, or the office.
  const about = who || (state.following ? on.subject(state.following)?.name ?? "" : "");
  add("menu", about ? `Menu for ${about}…` : "Menu for the office…", () => hud.act("menu"), { more: "right click context actions what can be done" });
  add("renameTab", "Name this tab…", () => hud.rename("tab"), { hint: s?.agent.tab ? `now: ${s.agent.tab}` : "", off: s ? "" : NOBODY, more: "rename title" });
  add("renameSpace", "Name this space…", () => hud.rename("space"), { hint: s?.agent.space ? `now: ${s.agent.space}` : "", off: s ? "" : NOBODY, more: "rename title" });
  add("note", who ? `Leave ${who} a note…` : "Leave them a note…", () => hud.act("note"), { key: [], off: s ? "" : NOBODY, more: "memo desk message" });
  add("sendHome", gear ? "Close this terminal…" : who ? `Send ${who} home…` : "Send them home…", () => hud.act("sendHome"), { off: s ? "" : NOBODY, more: "dismiss end kill close" });
  add("deselect", "Close their terminal", run("deselect"), { key: [...keyLabels("deselect"), ...keyLabels("escape")], off: s ? "" : NOBODY, more: "deselect card nobody" });
  add("hire", "Hire someone…", () => hud.act("hire"), { key: [], more: "new agent start claude folder" });
  // The day's bill (roster.js, Bill): who cost what, by Claude Code's own estimate, and the two limits.
  const bill = hud.bill, total = bill.total;
  add("bill", "What today has cost…", () => hud.act("bill"), {
    key: [], hint: total.usd !== null ? `about ${money(total.usd)}${total.today ? "" : " so far"}` : "", off: bill.any ? "" : "no session has said what it cost",
    more: "bill cost money price dollars usage limit five-hour seven-day spend",
  });

  // what the people can be told (people/sim.js): only those with nothing to do, and over the moment their session does anything
  const extras = state.extras ?? 0, none = extras ? "" : "nobody has nothing to do", free = extras ? `${extras} with nothing to do` : "";
  add("dance", "People: everybody dance", run("tell", "dance"), { key: [], hint: free, off: none, more: "party scene sims control idle" });
  add("gossip", "People: gossip over a coffee", run("tell", "gossip"), { key: [], hint: "what is true of today", off: none, more: "kitchen talk chat rumours scene sims control idle" });
  add("nap", "People: everybody take a nap", run("tell", "nap"), { key: [], hint: free, off: none, more: "sleep asleep scene sims control idle" });
  add("calm", "People: as you were", run("calm"), { key: [], hint: state.bidden ? `${state.bidden} told something` : "", off: state.bidden ? "" : "nobody was told anything", more: "stop end scene dance gossip nap" });
  add("postcard", state.shot ? "Postcard: take the picture now" : "Postcard: a group photo, saved as a picture", run("postcard"), { key: [], hint: free || "the office as it is", more: "photo picture png save screenshot share colleagues" });

  // the view
  add("viewTeam", "View: the team area", run("viewTeam"), { more: "camera home" });
  add("viewFloor", "View: the whole floor", run("viewFloor"), { more: "camera overview" });
  for (const name of state.views ?? []) if (name !== "team" && name !== "floor") add(`view-${name}`, `View: ${name}`, run("view", name), { key: [], more: "camera" });
  add("north", "View: north up", run("north"), { more: "compass camera" });
  add("turnLeft", "View: turn left", run("turnLeft"), { more: "rotate camera" });
  add("turnRight", "View: turn right", run("turnRight"), { more: "rotate camera" });
  add("tiltUp", "View: from higher up", run("tiltUp"), { more: "tilt camera above" });
  add("tiltDown", "View: from lower down", run("tiltDown"), { more: "tilt camera" });
  add("zoomIn", "View: closer", run("zoomIn"), { key: [], more: "zoom in camera" });
  add("zoomOut", "View: further away", run("zoomOut"), { key: [], more: "zoom out camera" });

  // how it looks and sounds
  add("art", "Style: the next one", run("art"), { hint: `now: ${ART[state.art]?.title ?? state.art}`, more: "art graphics drawing" });
  for (const name of ART_NAMES) add(`art-${name}`, `Style: ${ART[name].title}`, run("art", name), { key: [], hint: name === state.art ? "now" : "", more: "art graphics drawing" });
  // The time of day by hand (main.js, setTime): the light, the clock and who is at lunch follow, nothing else.
  const moment = (name) => name === state.time;
  add("time", "Time of day: the next one", run("time"), { hint: state.time ? `now: ${state.time}, by hand` : "now: the real one", more: "light sun debug pretend hour clock" });
  for (const name of ["day", "dusk", "night", "dawn"]) add(`time-${name}`, `Time of day: ${name}`, run("time", name), { key: [], hint: moment(name) ? "now" : "", more: "light sun dark debug pretend hour clock sunset sunrise noon" });
  add("timeReal", "Time of day: the real one", run("timeReal"), { hint: state.time ? "" : "now", more: "light sun debug reset tracked actual clock back" });
  add("meter", state.meter ? "Frames: hide how they are coming" : "Frames: show how they are coming", run("meter"), { hint: state.meter ? "now: shown" : "", more: "fps counter performance debug stutter meter stats late ms draws triangles" });
  add("look", "People: the next look", run("look"), { hint: `now: ${LOOKS[state.look]?.title ?? state.look}`, more: "figures appearance" });
  for (const name of LOOK_NAMES) add(`look-${name}`, `People: ${LOOKS[name].title}`, run("look", name), { key: [], hint: name === state.look ? "now" : "", more: "look figures appearance" });
  add("lineup", "People: the looks side by side", () => { location.href = "/lineup.html"; }, { key: [], more: "line-up page" });
  const colours = currentColours();
  if (Object.keys(COLOURS).length > 1) add("colours", `Colours: ${Object.entries(COLOURS).find(([key]) => key !== colours)?.[1] ?? "the other set"}`, () => hud.act("colours"), { key: [], hint: `now: ${COLOURS[colours] ?? colours}`, more: `theme ${Object.keys(COLOURS).join(" ")}` });
  add("sound", state.sound ? "Sound: off" : "Sound: on", run("sound"), { hint: state.sound ? "now: on" : "now: off", more: "bell mute chime" });
  const notices = hud.notices;
  add("notices", notices.active ? "Notices: off" : "Notices: on", () => hud.act("notices"), {
    key: [], hint: notices.active ? "now: on" : "now: off", off: notices.supported ? "" : "this browser has none", more: "notification toast when not in front",
  });

  add("noticesTry", "Notices: try one", () => hud.act("noticesTry"), {
    key: [], hint: notices.leave === "granted" ? "" : "not allowed yet", off: notices.supported ? "" : "this browser has none", more: "notification test post now",
  });

  // where the office is
  add("places", "Places…", () => hud.act("places"), { more: "travel where switch" });
  for (const p of on.places()) {
    if (p.id === state.place) continue;
    add(`fly-${p.id}`, `Fly to ${p.title}`, run("travel", p.id), { key: [], hint: p.where ?? "", off: state.flying ? "a journey is under way" : "", more: "journey travel place plane" });
  }
  if (state.flying) add("skipFlight", "Skip the flight", run("skipFlight"), { key: "escape", more: "journey" });

  add("help", "Keys: show every one", () => hud.act("help"), { more: "shortcuts keyboard help cheat sheet list ?" });
  add("reload", "Load Hotdesk again", () => location.reload(), { key: [], more: "reload refresh page" });
  return list;
}

/**
 * How well a command fits what was typed, as the picker reckons it for people: every word has
 * to be in its name, among its further words or in how things stand. Lower is better: 0 the
 * name begins with the first word typed, 1 a later word of the name does, 2 the name holds it,
 * 3 it is only found elsewhere; null for no fit.
 */
export function fitCommand(c, words) {
  if (!words.length) return 3;
  const name = c.name.toLowerCase(), all = `${name}\n${c.more.toLowerCase()}\n${c.hint.toLowerCase()}`;
  if (!words.every((w) => all.includes(w))) return null;
  const first = words[0];
  if (name.startsWith(first)) return 0;
  return name.split(/[^\p{L}\p{N}]+/u).some((part) => part.startsWith(first)) ? 1 : name.includes(first) ? 2 : 3;
}
