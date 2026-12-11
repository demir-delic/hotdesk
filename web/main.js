// Boots Hotdesk: the scene, the camera, selection, input, the live agent feed and the render
// loop, and the wiring between them and the parts that have files of their own:
//
//   office/build.js     builds the office of a place       people/sim.js      who is where, doing what
//   art/painter.js      draws every frame                  ui/hud.js          everything drawn over the view
//   journey/travel.js   a journey to another place         ui/timeofday.js    the two clocks, the time of day by hand
//   ui/photo.js         the group photo for a postcard     ui/sound.js        what is heard when somebody waits or finishes
//
// How the parts get at what the page holds: this file keeps the scene, the camera and whichever
// place, office and people there are right now in its own variables (the render loop reads
// them every frame), and hands a part that needs them one object with getters for what a
// journey replaces and plain functions for what it may ask of the page (`journeys({…})`,
// `photographer({…})`, `new Hud({…})`). A part never imports this file and holds none of it.
//
// Handy while working on it:
//   ?time=14:30   pretend it is that time of day (light, lunch, going home); T in Hotdesk goes through
//                 day, dusk, night and dawn and back to the real time, Shift+T straight back (`setTime`)
//   ?view=floor   start on the whole floor instead of the team area
//   ?nav          show where people can walk
//   ?weather=rain pretend that is the weather (rain, snow, fog, cloudy, clear; "rain:0.3" sets how hard)
//   ?colours=classic  that colour set for this page load, without remembering it (tokens/theme.js has the sets there are)
//   ?place=boise  be in that place for this page load, without remembering it (web/places/index.js has the places there are)
//   ?journey=0    travel without the flight: everybody is simply found in the new place
//   ?art=comic    draw the office in that style for this page load, without remembering it: lit, plain or comic (web/art/index.js)
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { ART, ART_NAMES, currentArt, rememberArt } from "./art/index.js";
import { Frames, besides, timed as clocked } from "./art/frames.js";
import { Pace } from "./art/pace.js";
import { Beat } from "./art/beat.js";
import { Painter } from "./art/painter.js";
import { buildOffice, officeSteps } from "./office/build.js";
import { Sky, hazeAt } from "./office/sky.js";
import { lamplight, lights, stirred } from "./office/surface.js";
import { DEFAULT_PLACE, PLACES, loadPlace, placeFacts } from "./places/index.js";
import { LOOKS, LOOK_NAMES, currentLook, rememberLook } from "./people/looks.js";
import { People } from "./people/sim.js";
import { PLACE_KEY, drawn, journeys } from "./journey/travel.js";
import { ask, post } from "./ui/ask.js";
import { foldersInUse, homeFolder } from "./ui/folders.js";
import { Hud } from "./ui/hud.js";
import { everywhere, officeAction, typingAction } from "./ui/keymap.js";
import { Meter, meterWanted } from "./ui/meter.js";
import { navOverlay } from "./ui/navdots.js";
import { photographer } from "./ui/photo.js";
import { groupOf, rosterOrder } from "./ui/roster.js";
import { Sound, announcer } from "./ui/sound.js";
import { MOMENTS, TimeOfDay } from "./ui/timeofday.js";
import { fingers } from "./ui/touch.js";
import { say } from "./ui/words.js";

const params = new URLSearchParams(location.search);
// The office has two clocks (ui/timeofday.js): `now` is the real one, by which anything is timed,
// `wall` the time of day, by which the sun stands and people go to lunch and home. They are the
// same unless another time of day is asked for, with ?time= or while Hotdesk runs (`setTime`).
const clock = new TimeOfDay(params.get("time"));
const { now, wall } = clock;

// --- scene ------------------------------------------------------------------------------
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // keeps colours true, only rolls off the brightest whites
renderer.shadowMap.autoUpdate = false; // the furniture does not move: redraw shadows only when the sun does
// Everything is drawn through the painter, which redraws the picture in the art style in use
// (web/art/): the scene, the people and the place know nothing of it.
const painter = new Painter(renderer);
let art = currentArt();
painter.use(ART[art]);

const scene = new THREE.Scene();

// --- opening -----------------------------------------------------------------------------------
// Nothing is drawn until the graphics card has made ready everything a frame needs
// (painter.warm). Drawn sooner, the first frame waits for every program in turn with the whole
// page standing still, and what shows meanwhile is the page's bare backdrop: in Safari most of
// a second on any visit, and twelve on the first after a change to how the office is drawn.
// So Hotdesk opens the way a journey ends: under a cloud of the hour's sky, with the bars,
// the roster and anybody's card at work from the start, and the cloud lifts off the finished
// picture (`unveil`, at the end of this file).
//
// The same holds whenever the next frame would need programs the card has not made: after a
// change of style, and in a place made of stuff the last one had none of. The picture stands
// as it is while they are made (`standStill`), and the page goes on.
let unready = 1; // how many such things are being made ready: no frame is drawn meanwhile. The opening is the first.
/** No frame is drawn until `made` (a promise) has settled. Resolves then. */
async function standStill(made) {
  unready++;
  try {
    await made;
  } finally {
    unready--;
    interactUntil = performance.now() + 100; // draw at once, not at the next tick
  }
}
/** Lays the cloud over the canvas at once, in `colour`, with name tags and bubbles out of the way: `hud.journey.reveal` takes it off. */
function veil(colour) {
  const cloud = document.getElementById("cloud");
  if (!cloud) return;
  cloud.style.transitionDuration = "0ms";
  cloud.style.background = colour;
  cloud.hidden = false;
  cloud.classList.add("on");
  document.body.classList.add("flying");
}

// The server is asked who is in before anything is built, so that its first word is on its
// way while the place is: it is kept until the office can take it in ("live agents", below).
const feed = new EventSource("/events");
let firstWord = null;
feed.onmessage = (ev) => { firstWord = ev; };

// --- the place ----------------------------------------------------------------------------
// Where the office is: the place asked for in the address, else the one the browser remembers,
// else the first of web/places/. A place is loaded, then built; one that cannot be loaded or
// that the build refuses (a poster hung twice) is said on the page, not only in the console.
const sayFatal = (text) => {
  const box = document.getElementById("fatal");
  box.hidden = false;
  box.textContent = text;
};
/** Loads a place and builds its office. Rejects in words when either cannot be done. */
async function openPlace(id, pieces = false) {
  if (!placeFacts(id)) throw new Error(`There is no place called "${id}" (there are: ${PLACES.map((p) => p.id).join(", ")}).`);
  const opened = await loadPlace(id).catch((err) => { throw new Error(`${placeFacts(id).title} cannot be opened (${err.message}).`, { cause: err }); });
  return { place: opened, office: pieces ? await inPieces(officeSteps(opened)) : buildOffice(opened) };
}
/**
 * Takes the steps of a piece of work a few ms to a refresh of the screen, so that frames are
 * drawn meanwhile. A place built in one go is 140 to 240 ms in which the picture stands
 * (WebKit); in pieces, its longest step is the grounds, 35 to 75 ms.
 */
async function inPieces(steps, budget = 6) {
  for (;;) {
    const until = performance.now() + budget;
    let step;
    do step = steps.next(); while (!step.done && performance.now() < until);
    if (step.done) return step.value;
    await new Promise((go) => { // (a window nobody looks at is asked for no frame)
      const late = setTimeout(go, 100);
      requestAnimationFrame(() => { clearTimeout(late); go(); });
    });
  }
}
let place, office;
{
  let remembered = null;
  try { remembered = localStorage.getItem(PLACE_KEY); } catch { /* private window */ }
  const wanted = params.get("place") || remembered || DEFAULT_PLACE;
  veil(hazeAt(new Date(wall()), placeFacts(wanted) ?? placeFacts(DEFAULT_PLACE))); // before anything is loaded: the hour's sky, not the bare page
  let found = null;
  try {
    found = await openPlace(wanted);
  } catch (err) {
    if (wanted === DEFAULT_PLACE) { sayFatal(`The office could not be built: ${err.message}`); throw err; }
    // Somewhere that cannot be opened is no reason to have no office: it is the first place instead.
    console.warn(err);
    sayFatal(`${err.message} This is the office in its first place instead.`);
    setTimeout(() => { document.getElementById("fatal").hidden = true; }, 8000);
    try {
      found = await openPlace(DEFAULT_PLACE);
    } catch (again) {
      sayFatal(`The office could not be built: ${again.message}`);
      throw again;
    }
  }
  ({ place, office } = found);
}
scene.add(office.group);
const sky = new Sky(scene, renderer, office);
sky.update(new Date(wall()));
veil(`#${scene.background.getHexString()}`); // the sky as it is, weather and all
let people = new People(office, scene, { ahead: () => clock.ahead });

let navDots = params.has("nav") ? navOverlay(office.nav) : null;
if (navDots) scene.add(navDots);

// --- camera -------------------------------------------------------------------------------
let hud = null;
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 1, 2400);
const controls = new MapControls(camera, canvas);
Object.assign(controls, {
  enableDamping: true, dampingFactor: 0.14, screenSpacePanning: false, zoomToCursor: true,
  minDistance: 6, maxDistance: 175, maxPolarAngle: 1.32,
});
/**
 * The edge of the world. What the view looks at (the point it turns round and zooms in on)
 * stays inside the part of the place that is dressed, `office.reach`: a rectangle with round
 * corners. A drag, a zoom towards the pointer or a glide that would take it further stops at
 * the edge, and the camera with it, so that the picture stands still there and does not jump.
 */
function keepInReach() {
  const { x: [x0, x1], z: [z0, z1], round } = office.reach, at = controls.target;
  const r = Math.min(round, (x1 - x0) / 2, (z1 - z0) / 2);
  // the nearest point of the rectangle drawn in by the rounding, and no further from it than the rounding
  const cx = Math.min(x1 - r, Math.max(x0 + r, at.x)), cz = Math.min(z1 - r, Math.max(z0 + r, at.z));
  const dx = at.x - cx, dz = at.z - cz, far = Math.hypot(dx, dz);
  if (far <= r + 1e-9) return false;
  const back = { x: cx + (dx * r) / far - at.x, z: cz + (dz * r) / far - at.z };
  at.x += back.x;
  at.z += back.z;
  camera.position.x += back.x;
  camera.position.z += back.z;
  return true;
}
let glide = null; // the camera on its way to somewhere else in the office (a journey's flight is journey/travel.js's)
let interactUntil = 0;
controls.addEventListener("start", () => { glide = null; });
controls.addEventListener("change", () => { interactUntil = performance.now() + 400; });

// Following: the camera stays with one person as they walk, until you pan away or let go.
let following = null;
let followHeld = false; // true once the camera has settled on them, so a pan can be told apart
const followAt = new THREE.Vector3();
function follow(id) {
  following = id && people.people.has(id) ? id : null; // only people walk: a shell or a rack stays where it is
  followHeld = false;
  controls.zoomToCursor = !following; // while following, zooming closes in on the person
  // The HUD is told who, and whether a card is open: without one, a chip says who is being followed.
  hud?.setFollowing(following ? { id: following, name: people.people.get(following).name, card: Boolean(selectedId) } : null);
}

// Turning: the view can be swung right round the point it looks at, and tilted.
const HOME = { polar: 0.74, azimuth: -0.32 };
const spherical = new THREE.Spherical();
const offset = new THREE.Vector3();
let swing = null; // an eased turn in progress: { azimuth, polar } still to go
function orbit(azimuth, polar = 0) {
  spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
  spherical.theta += azimuth;
  spherical.phi = Math.min(controls.maxPolarAngle, Math.max(0.12, spherical.phi + polar));
  camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
  camera.lookAt(controls.target);
  interactUntil = performance.now() + 400;
}
/** Turns by an angle, eased; or with `to`, round to a compass direction and the home tilt. */
function turn(azimuth, to = null) {
  if (to !== null) {
    spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
    const d = to - spherical.theta;
    swing = { azimuth: Math.atan2(Math.sin(d), Math.cos(d)), polar: HOME.polar - spherical.phi };
  } else {
    swing = { azimuth: (swing?.azimuth ?? 0) + azimuth, polar: 0 };
  }
}
/** Tilts by an angle, eased: less is nearer to looking straight down. */
function tilt(polar) {
  swing = { azimuth: swing?.azimuth ?? 0, polar: (swing?.polar ?? 0) + polar };
}
function zoom(factor) {
  offset.copy(camera.position).sub(controls.target);
  const d = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.length() * factor));
  camera.position.copy(controls.target).add(offset.setLength(d));
  interactUntil = performance.now() + 400;
}

/** Glides the camera to look at `target` from `distance` away, keeping the viewing direction. */
function glideTo(target, distance, instant = false) {
  const dir = camera.position.clone().sub(controls.target).normalize();
  const toPos = target.clone().addScaledVector(dir, distance ?? camera.position.distanceTo(controls.target));
  if (instant) {
    controls.target.copy(target);
    camera.position.copy(toPos);
    controls.update();
  } else {
    glide = { t: 0, fromTarget: controls.target.clone(), toTarget: target, fromPos: camera.position.clone(), toPos };
  }
}
function view(name, instant = false) {
  follow(null);
  const { x, z, span } = office.views[name] ?? office.views.team; // the camera homes are the place's
  const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
  glideTo(new THREE.Vector3(x, 0, z), Math.min(controls.maxDistance, span / 2 / Math.tan(hfov / 2)), instant);
}
// Start by looking north across the floor, from above and a little to the west.
{
  const { polar, azimuth } = HOME;
  camera.position.set(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth));
  view(params.get("view") ?? "team", true);
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  hud.size = { w: innerWidth, h: innerHeight };
}

// --- HUD and selection ------------------------------------------------------------------------
let selectedId = null;
const records = new Map(); // every terminal in the feed by id, whether or not it is a person
hud = new Hud({
  select, watch, open, book, view, turn, answer, subject, note, engage, dismiss, refresh, listing, now, wall,
  post, ask, run,
  acts: () => Object.keys(ACTS), // the names `run` knows by itself; any other is the page's own
  // How things stand, for whatever lists what can be done (the palette): what a command would change, and whether it can.
  // `games` is how many things two can play at in this place, `playing` how many of them are being played.
  state: () => ({ selected: selectedId, following, look, art, time: clock.moment, meter: meter.on, sound: sound.on, place: place.id, flying: journey.underWay, views: Object.keys(office.views), games: office.games?.length ?? 0, playing: people.matches?.size ?? 0,
    // what the people can be told (people/sim/told.js): how many have nothing to do, how many are at something they were told, what everybody was told, and where somebody can be sent here
    extras: people.extras ?? 0, bidden: people.bidden ?? 0, staged: people.staged?.word ?? null, goes: (people.goes?.() ?? []).map(({ id, title }) => ({ id, title })), shot: photo.waiting,
  }),
  spare: (id) => people.spare?.(id) ?? false, // whether somebody has nothing to do and can be told something
  doing: (id) => people.doing?.(id) ?? null, // what they were told and are doing
  places: () => PLACES,
  travel: (id) => journey.go(id),
  skipFlight: () => journey.skip(),
  follow: () => follow(following ? null : selectedId),
  unfollow: () => follow(null),
  walk: (group) => walk([group]),
  occupant: aboutDesk,
  under: (x, y) => (journey.air ? null : pick({ clientX: x, clientY: y }).person?.id ?? null), // who stands at a point of the window
  remoteAt: (id) => office.remoteAt?.(id) ?? null,
  hiring: () => ({ folders: foldersInUse(records, selectedId), home: homeFolder(records), seated: typeof people.seat === "function" }),
  helpers: (id) => [...people.people.values()].filter((p) => p.agent.parent === id && !p.agent.sub && !p.leaving).length,
});
/** Whoever leaves for good takes their name tag along, and their card if it was open. */
function staff(sim) {
  sim.onRemove = (p) => {
    hud.drop(p.id);
    if (selectedId === p.id) select(null);
  };
  return sim;
}
staff(people);
hud.setPlace?.(place);

/**
 * What a terminal id stands for in the office, or null if the feed no longer has it. Anything in
 * the feed can be selected, and the HUD is handed one of these rather than a person:
 *
 *   id      the terminal
 *   agent   its record from the feed
 *   kind    "person"     Claude Code on this computer: somebody on the floor
 *           "remote"     Claude Code on another machine: a face on the call screen
 *           "equipment"  anything else, a shell or a dev server: on a desk or in the server closet
 *   name    what the office calls it
 *   where   a few words on where it is: "Desk D4", "In a meeting", "Server closet", "Remote · studio" (the last two in the place's own words)
 *   person  the sim's person for "person" and "remote", null for "equipment"
 */
function subject(id) {
  const person = people.people.get(id);
  if (person) {
    const a = person.agent;
    if (person.remote ?? a.machine) return { id, agent: a, kind: "remote", name: person.name, where: `${say("remote")} · ${a.machine}`, person };
    const where = person.desk ? `Desk ${person.desk.desk.id}` : person.seatedIn?.room ? "In a meeting" : "";
    return { id, agent: a, kind: "person", name: person.name, where, person };
  }
  const gear = people.equipment?.get(id);
  const agent = gear?.agent ?? records.get(id);
  if (!agent) return null;
  const name = gear?.label || agent.name || agent.title || agent.program || id;
  // A shell without a desk is in the server closet, where the place has one: elsewhere it is nowhere to be seen, only listed.
  const where = agent.machine ? `On ${agent.machine}` : gear?.desk?.id ? `Desk ${gear.desk.id}` : gear && office.equipmentAt?.(id) ? say("closet") : "";
  return { id, agent, kind: "equipment", name, where, person: null };
}

/** Where in the office a subject is, or null when there is nothing to look at. */
function whereIs(s) {
  if (s.kind === "remote") return office.remoteAt?.(s.id) ?? null;
  if (s.person) return s.person.hidden ? null : s.person.pos;
  return office.equipmentAt?.(s.id) ?? null;
}

/**
 * Everything in the feed, as the roster lists it. Claude Code's built-in sub-agents are left
 * out: they sit in the meeting, but they are not terminals and there is nothing of theirs to open.
 */
function listing() {
  const list = [];
  const seen = new Set();
  const add = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const s = subject(id);
    if (s && !s.agent.sub && !s.person?.leaving) list.push(s);
  };
  for (const p of people.roster()) add(p.id);
  for (const id of records.keys()) add(id);
  for (const id of people.equipment?.keys() ?? []) add(id);
  return list;
}

/** Who and what is at a desk: the sim's occupant, that occupant as a subject if it is an agent, and the equipment standing there. */
function aboutDesk(desk) {
  const occupant = people.occupant(desk);
  const gear = [];
  for (const [id, g] of people.equipment ?? []) if (g.desk === desk) gear.push(subject(id));
  return { occupant, who: occupant && !occupant.you ? subject(occupant.id) : null, gear: gear.filter(Boolean) };
}

// Who was selected before, oldest first: ⌘[ goes back through them, as "back" does in a browser.
const trail = [];
/** @param retrace true when this is a step back: then where it came from is not added to the trail */
function select(id, retrace = false) {
  let s = id ? subject(id) : null;
  if (s?.agent.sub) s = subject(s.agent.parent) ?? s; // a built-in sub-agent has no terminal: its work shows in the one that called it
  const before = selectedId;
  selectedId = s?.id ?? null;
  if (retrace !== true && before && before !== selectedId && trail.at(-1) !== before) {
    trail.push(before);
    if (trail.length > 50) trail.shift();
  }
  hud.desk(null);
  hud.select(s, people, now());
  refresh();
  follow(s?.kind === "person" ? s.id : null);
  if (s) goTo(s);
}
/** Brings the camera to where a subject is, and closer if it was looking from far away. */
function goTo(s) {
  const at = whereIs(s);
  if (!at) return;
  const far = camera.position.distanceTo(controls.target) > 48;
  glideTo(new THREE.Vector3(at.x, 0, at.z), far ? 34 : undefined);
}
/**
 * Follows someone without opening their terminal: just watching them go about their day. A card
 * that is open is closed, so that it is one or the other. The same again lets go. Only people
 * walk: anything else is selected as usual.
 */
function watch(id) {
  const s = id ? subject(id) : null;
  if (!s) return;
  if (s.kind !== "person") return select(s.id);
  const letGo = following === s.id && !selectedId;
  if (selectedId) select(null);
  hud.closeFloating();
  follow(letGo ? null : s.id);
  if (!letGo) goTo(s);
}

// The card with the terminal covers the right of the window. The picture of the office moves
// over by half the card's width, so whoever is selected stands in the middle of what is left.
let shifted = 0; // how far the picture is moved to the left right now, in px
let shiftedFor = "";
function makeRoom(dt) {
  const want = Math.min(hud.cardWidth(), innerWidth * 0.6) / 2;
  const size = `${innerWidth}x${innerHeight}`;
  if (shifted === want && size === shiftedFor) return;
  shifted = Math.abs(want - shifted) < 0.5 ? want : shifted + (want - shifted) * (1 - Math.exp(-dt * 12));
  shiftedFor = size;
  if (shifted === 0) camera.clearViewOffset();
  else camera.setViewOffset(innerWidth, innerHeight, Math.round(shifted), 0, innerWidth, innerHeight);
  interactUntil = performance.now() + 100; // slide, do not jump
}

function answer(id, choice) {
  return post("/api/answer", { id, key: choice.key, expect: choice.label });
}
/** Leaves a note for an agent: sent at once if they are free, else kept until their turn ends. Empty text takes it back. */
function note(id, text) {
  return ask("/api/note", { id, text }, "take notes");
}

// --- hiring and sending home -----------------------------------------------------------------------
let newcomer = null; // someone just hired, until they show up in the feed
async function engage({ folder, prompt: first, desk }) {
  const was = selectedId;
  const res = await ask("/api/hire", first ? { folder, prompt: first } : { folder }, "hire");
  if (res.id) {
    newcomer = { id: res.id, desk, was, until: performance.now() + 30_000 };
    welcome(); // the feed may have listed them before this answer came, and the next word from it can be seconds away
  }
  return res;
}
// A newcomer is given the desk they were hired to, if Hotdesk can do that, and their
// terminal is opened, unless you have turned to someone else in the meantime.
function welcome() {
  if (!newcomer) return;
  if (performance.now() > newcomer.until) newcomer = null;
  else if (subject(newcomer.id)) {
    const { id, desk, was } = newcomer;
    newcomer = null;
    if (desk) people.seat?.(id, desk);
    if (selectedId === was) select(id);
  }
}
// --- travelling ---------------------------------------------------------------------------------------
// The office can move to another place of web/places/ without the page being loaded again:
// journey/travel.js has a journey's order and its flight. What it needs of the page is handed
// to it here, read at the moment of use, since a journey replaces the place, the office and
// the people. Swapping the one office for the other (`moveIn`) is the page's own.
let lastAgents = null; // the agents of the last word from the server
let lastWeather = null; // and what it said about the weather: { weather, weathers }
let lastTally = null; // what Hotdesk counts about the work ({ forcePush, waits }), or null: the people tell the office
let lastUsage = null, lastSpent = null; // and about the limits Claude Code tells of ({ fiveHour, sevenDay, spend }) and what the day has cost ({ today, gone }), or null
const journey = journeys({
  params, canvas, painter, controls, unveil, openPlace, moveIn, makeRoom,
  aheadIn: (where) => clock.aheadIn(where),
  get place() { return place; },
  get people() { return people; },
  get hud() { return hud; },
  get look() { return look; },
  get shifted() { return shifted; },
  /** The graphics card makes ready what the office's first frame needs, lamps as that frame will have them; no frame is drawn meanwhile. */
  makeReady() {
    office.setLamps(people.lit(), 1 - sky.day);
    return standStill(painter.warm(scene, camera).catch(() => {}));
  },
});
/** Swaps the office on screen for another one that has been built, and puts everybody into it. */
function moveIn(next, { arriving = false } = {}) {
  hud.closeFloating(); // a desk's popover and the hire form are about desks of the old place
  if (newcomer) newcomer.desk = null;
  const was = { office, people, following };
  scene.remove(office.group);
  ({ place, office } = next);
  lights.settle(); // what its building laid of lamps' and rooms' light, if it was built under another office
  scene.add(office.group);
  if (navDots) {
    scene.remove(navDots);
    navDots.geometry.dispose();
    navDots.material.dispose();
    navDots.dispose();
    scene.add(navDots = navOverlay(office.nav));
  }
  sky.setOffice(office);
  people = staff(new People(office, scene, { arriving, ahead: () => clock.ahead }));
  people.setUsage?.(lastUsage, lastSpent);
  people.setTally?.(lastTally);
  if (lastAgents) people.sync(lastAgents, now()); // in the same breath: nobody the page knows is ever missing
  was.people.dispose();
  was.office.dispose();
  weatherKey = null; // the new place has weather of its own, and its grounds have not been told any
  if (weatherTest) setWeather(weatherTest);
  else if (lastWeather) setWeather(weatherOf(lastWeather));
  clock.ahead = clock.aheadIn(place); // dusk by hand is dusk here too
  sky.update(new Date(wall()));
  view("team", true); // lets go of whoever was followed: they are somewhere else now
  if (was.following) follow(was.following);
  hud.setPlace?.(place);
  refresh();
}

// --- whoever is selected: sending home, having seen their work, their window in Herdr -----------------
async function dismiss(id) {
  const res = await ask("/api/dismiss", { id }, "send anyone home");
  if (selectedId === id) select(null); // they are on their way out: nothing left to type into
  return res;
}

// Having someone's card open, with this window in front, is looking at their work: after a
// moment that is recorded the way Herdr does it, and a finished agent stops waving.
const looked = new Map(); // id -> the turn already recorded
let looking = { key: null, since: 0 };
function markSeen() {
  const a = selectedId ? subject(selectedId)?.agent : null;
  if (!a || a.state !== "done" || document.visibilityState !== "visible" || !document.hasFocus()) { looking.key = null; return; }
  const key = `${a.id}:${a.turn}`;
  if (looking.key !== key) { looking = { key, since: performance.now() }; return; }
  if (performance.now() - looking.since < 1500 || looked.get(a.id) === a.turn) return;
  looked.set(a.id, a.turn);
  post("/api/seen", { id: a.id, turn: a.turn }).catch(() => looked.delete(a.id));
}
setInterval(markSeen, 500);

async function open(id) {
  try {
    await post("/api/focus", { id });
  } catch (err) {
    hud.fatal(`Could not open ${id} in Herdr: ${err.message}`);
    setTimeout(() => { document.getElementById("fatal").hidden = true; }, 5000);
  }
}

function book(desk) {
  people.setMyDesk(desk);
  hud.desk(null);
}

// --- how it looks: the people's look, the art style, the time of day -----------------------------------
/** Switches everybody to another way of drawing people: the next one, or the one named (the line-up page shows them side by side). */
let look = currentLook();
function setLook(name = LOOK_NAMES[(LOOK_NAMES.indexOf(look) + 1) % LOOK_NAMES.length]) {
  if (!LOOKS[name]) return look;
  look = name;
  people.setLook(look);
  rememberLook(look);
  hud.toast(`People: ${LOOKS[look].title} (${LOOK_NAMES.indexOf(look) + 1} of ${LOOK_NAMES.length})`);
  return look;
}
/** Draws the office in another art style (web/art/): the next one, or the one named. Nothing in the office changes. */
function setArt(name = ART_NAMES[(ART_NAMES.indexOf(art) + 1) % ART_NAMES.length]) {
  if (!ART[name]) return art;
  art = name;
  painter.use(ART[art]);
  rememberArt(art);
  hud.toast(`Style: ${ART[art].title} (${ART_NAMES.indexOf(art) + 1} of ${ART_NAMES.length})`);
  // A style draws with programs of its own (onto the canvas, or into a buffer), and the first
  // frame that needs them would hold the page until the graphics card has made them all. So
  // the picture stands as it is while they are made, and the page goes on.
  standStill(painter.warm(scene, camera).catch(() => {}));
  return art;
}

/**
 * The time of day by hand (ui/timeofday.js): a moment ("day", "dusk", "night", "dawn"), "HH:MM"
 * by the computer's clock, null (or "real") for the real time, and with nothing the next of
 * the moments and after the last the real time.
 * @returns what is pretended now, null for the real time
 */
function setTime(to) {
  const did = clock.set(to, place);
  if (did.missing) hud.toast(`No ${did.missing} here today`);
  if (!did.set) return clock.moment;
  const moment = clock.moment;
  skyAt = performance.now(); // the light at once, and from here every half minute again
  sky.update(new Date(wall()));
  interactUntil = performance.now() + 100;
  refresh(); // the clock in the top bar
  const time = new Date(wall()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  hud.toast(moment === null ? `Time of day: the real one, ${time}` : `Time of day: ${MOMENTS.includes(moment) ? `${moment}, ` : ""}${time}, by hand (T the next, ⇧T the real one)`);
  return moment;
}

// --- going from one to the next ------------------------------------------------------------------------
/** Selects the next (or with -1 the previous) row of the roster, shells and remote agents included, and round again. */
function cycle(step, retrace = false) {
  const roster = listing().sort(rosterOrder);
  if (!roster.length) return;
  const i = roster.findIndex((s) => s.id === selectedId);
  select(roster[i < 0 && step < 0 ? roster.length - 1 : (i + step + roster.length) % roster.length].id, retrace);
}
/**
 * Goes back to whoever was selected before, and from there to the one before that. The roster's
 * order changes as states change, so "the row above" is not where you came from; the trail is.
 * Whoever has left in the meantime is passed over. With nobody left to go back to it is the row
 * above after all, so that the key is never dead.
 */
function back() {
  while (trail.length) {
    const s = subject(trail.pop());
    if (s && s.id !== selectedId && !s.person?.leaving) return select(s.id, true);
  }
  cycle(-1, true);
}

const NOBODY = { blocked: "Nobody needs you right now.", done: "Nobody has finished anything new.", working: "Nobody is working.", idle: "Nobody is idle." };
/** Selects the next one in some groups of the roster, in the roster's order (group by group, longest waiting first), and round again. */
function walk(groups, step = 1) {
  const among = listing().filter((s) => groups.includes(groupOf(s))).sort(rosterOrder);
  if (!among.length) {
    hud.toast(NOBODY[groups[0]] ?? "Nobody there.");
    return null;
  }
  const i = among.findIndex((s) => s.id === selectedId);
  const next = among[i < 0 ? (step < 0 ? among.length - 1 : 0) : (i + step + among.length) % among.length];
  select(next.id);
  return next.id;
}
/**
 * Who needs me next: first those who are blocked or in error (they are standing still until you
 * answer), then those who have finished, each longest waiting first. Called again it goes to the
 * next, and round again. The same order as the top of the roster.
 * @returns the id it went to, or null when nobody is waiting
 */
function needsMe(step = 1) {
  return walk(["blocked", "done"], step);
}

let spot = null; // where the selected thing is when it is not a person, for the tag over it
function refresh() {
  const t = now();
  hud.refresh(listing(), people, t);
  const s = selectedId && subject(selectedId);
  const at = s && s.kind !== "person" ? whereIs(s) : null;
  spot = at ? { x: at.x, y: at.y ?? 0, z: at.z, name: s.name } : null;
  if (s) hud.card(s, people, t);
  else if (selectedId) select(null); // the terminal is gone
}
setInterval(clocked("roster", refresh), 1000);

// --- pointer ----------------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const faceAt = new THREE.Vector3();
function pick(ev) {
  ndc.set((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const shown = [...people.people.values()].filter((p) => !p.hidden);
  const hit = raycaster.intersectObjects(shown.map((p) => p.fig.pick), false)[0];
  if (hit) return { person: shown.find((p) => p.fig.pick === hit.object) };
  const gear = office.pickEquipment?.(raycaster); // a shell on a desk, the rack in the server closet
  if (gear) return { gear };
  // A face on the call screen is someone on another machine: within a hand's width of it counts.
  for (const p of people.people.values()) {
    const face = p.remote ? office.remoteAt?.(p.id) : null;
    if (face && raycaster.ray.distanceSqToPoint(faceAt.set(face.x, face.y, face.z)) < 0.09) return { person: p };
  }
  const point = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
  const desk = point && people.deskNear(point.x, point.z);
  return desk ? { desk, point } : { point };
}
/** Which of the place's games stands at a point of the floor: between the two places to stand at it. -1 for none. */
function gameAt(point) {
  return (office.games ?? []).findIndex(({ ends: [a, b] }) => Math.hypot(point.x - (a.x + b.x) / 2, point.z - (a.z + b.z) / 2) <= Math.hypot(a.x - b.x, a.z - b.z) / 2);
}
/**
 * The menu of whatever is under the pointer (ui/menu.js): a person, a shell or a unit, a desk,
 * else the office's own. It selects nobody: on the real core a selection takes a terminal's
 * size, so opening somebody's terminal is an item of their menu.
 */
function menuAt(ev) {
  const { person, gear, desk, point } = pick(ev), at = { x: ev.clientX, y: ev.clientY };
  if (person) hud.menuFor({ id: person.id }, at);
  else if (gear) hud.menuFor({ id: gear }, at);
  else if (desk) hud.menuFor({ desk }, at);
  else hud.menuFor({ floor: point ? { x: point.x, z: point.z } : null, game: point ? gameAt(point) : -1 }, at);
}
// Fingers: the map controls pan with one and zoom, turn and tilt with two; touch.js adds the twist.
const touch = fingers(canvas, (angle) => { swing = null; orbit(angle); });
let down = null;
canvas.addEventListener("pointerdown", (ev) => {
  // A finger is less steady than a mouse, and a second finger makes it a gesture, not a tap.
  const tap = ev.pointerType !== "touch" || touch.count === 1;
  down = tap ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY, button: ev.button, slop: ev.pointerType === "mouse" ? 5 : 12 } : null;
});
// A press that ends where it began is a click. With the right button it asks for the menu, and
// so does whatever else the system takes for a right click (two fingers on a trackpad, Ctrl
// and a click): the browser says so with `contextmenu`, on a Mac the moment the button goes
// down. That is too early to open anything: held and dragged, the right button turns the view.
function release(ev) {
  const still = down && down.id === ev.pointerId && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < down.slop;
  const asks = still && (down.button === 2 || down.menu), click = still && !asks && down.button === 0;
  down = null;
  if (asks && !journey.air) return menuAt(ev); // (in the air there is nobody to ask about)
  if (!click) return;
  if (journey.air) return journey.skip(); // the picture is the flight: a click on it cuts it short
  const { person, gear, desk } = pick(ev);
  if (person?.agent.sub && !ev.altKey) run("peek", person.id, { x: ev.clientX, y: ev.clientY }); // one of Claude Code's own helpers has no terminal: the last of its transcript, pinned (ui/peek.js)
  else if (person) (ev.altKey ? watch : select)(person.id); // Option+click only follows them, with no terminal
  else if (gear) select(gear);
  else if (desk) hud.desk(desk, { x: ev.clientX, y: ev.clientY }, wall());
  else if (!hud.closeFloating() && selectedId) select(null); // a click on the floor first closes a popover, a menu or the hire form
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", () => { down = null; });
canvas.addEventListener("pointermove", (ev) => {
  // A button that was let go of without the page being told (a browser may keep the end of a
  // right click to itself): the pointer moving with no button down says so.
  if (down && ev.pointerType === "mouse" && ev.buttons === 0) release(ev);
  if (down || ev.pointerType === "touch" || journey.air) hud.hover?.(null); // a peek is for a pointer at rest on somebody: no button down, no finger, nobody in the air
  if (down || ev.pointerType === "touch") return;
  if (journey.air) { canvas.style.cursor = ""; return; } // nobody in the picture can be picked
  const { person, gear, desk } = pick(ev);
  canvas.style.cursor = person || gear || desk ? "pointer" : "";
  const name = gear ? subject(gear)?.name ?? "" : "";
  if (canvas.title !== name) canvas.title = name;
  hud.hover?.(person?.id ?? null, ev); // rested on somebody, the pointer brings up their peek (ui/peek.js)
});
canvas.addEventListener("pointerleave", () => hud.hover?.(null));
canvas.addEventListener("contextmenu", (ev) => {
  ev.preventDefault(); // the menu is Hotdesk's own
  if (down) down.menu = true;
});

// Sideways scrolling (two fingers on a trackpad, or Shift + wheel) turns the view; up and down
// stays zoom. Caught on the way down, before the map controls see it.
addEventListener("wheel", (ev) => {
  if (ev.target !== canvas || journey.air || ev.ctrlKey || Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
  ev.preventDefault();
  ev.stopPropagation();
  swing = null;
  orbit(ev.deltaX * 0.004);
}, { capture: true, passive: false });
// Safari reports trackpad pinch and two-finger rotation as gestures of its own. On a touch
// screen it reports fingers that way as well; those are already handled as touches.
let gesture = null;
addEventListener("gesturestart", (ev) => { ev.preventDefault(); gesture = { rotation: 0, scale: 1 }; });
addEventListener("gesturechange", (ev) => {
  ev.preventDefault();
  if (!gesture || touch.count || journey.air) return;
  orbit(((ev.rotation - gesture.rotation) * Math.PI) / 180);
  zoom(gesture.scale / ev.scale);
  gesture = { rotation: ev.rotation, scale: ev.scale };
});
addEventListener("gestureend", (ev) => { ev.preventDefault(); gesture = null; });

// --- what Hotdesk can do, by name ------------------------------------------------------------
// Everything a key, a button or the palette can ask for is done here by its name: `run(name)`.
// Which key means which name is ui/keymap.js's, what each is called for a person is the
// palette's (ui/), and a name that is not in this table is the page's own (`act` in ui/hud.js:
// the picker, the list of places, hiring, sending home, the colours, and whatever is added there).
const ACTS = {
  // whom to go to
  next: () => cycle(1),
  previous: () => cycle(-1),
  back,
  needsMe: () => needsMe(),
  needsMeBack: () => needsMe(-1),
  walk: (group) => walk([group]), // the next one who is "blocked", "done", "working" or "idle"
  select, // (id)
  watch, // (id): follow them without their terminal
  deselect: () => select(null),
  open: (id = selectedId) => { if (id) open(id); }, // in the Herdr window
  follow: () => { if (following || selectedId) follow(following ? null : selectedId); },
  unfollow: () => follow(null),
  escape: () => { // first a popover or the hire form, then a flight, then the selection, or whoever is followed
    if (hud.closeFloating()) return;
    if (journey.air) journey.skip();
    else if (selectedId) select(null);
    else if (following) follow(null);
    else calm(); // last of all: whoever was told to dance, gossip or sleep is let off
  },
  // the view
  view, // (name): one of the place's camera homes
  viewTeam: () => view("team"),
  viewFloor: () => view("floor"),
  north: () => turn(0, 0),
  turn, // (angle)
  turnLeft: () => turn(-Math.PI / 4),
  turnRight: () => turn(Math.PI / 4),
  tiltUp: () => tilt(-0.2),
  tiltDown: () => tilt(0.2),
  lookAt: (x, z) => { follow(null); glideTo(new THREE.Vector3(x, 0, z)); }, // a point of the floor, in metres
  zoomIn: () => zoom(0.7),
  zoomOut: () => zoom(1 / 0.7),
  // how it looks and sounds
  look: setLook, // (name), or the next one
  art: setArt, // (name), or the next one
  time: setTime, // (a moment, "HH:MM" or null for the real time), or the next moment: the time of day by hand
  timeReal: () => setTime(null),
  meter: (on) => meter.toggle(on), // (on), or the other way round: how the frames are coming, on a plate in the corner (ui/meter.js)
  sound: (on = !sound.on) => { // (on), or the other way round
    sound.set(Boolean(on));
    hud.toast(sound.on ? "Sound on" : "Sound off");
    return sound.on;
  },
  // where the office is
  travel: journey.go, // (place id)
  skipFlight: journey.skip,
  // what two can play who have nothing to do, where the place has something: true when two have set off for it
  play: () => people.play?.() ?? false,
  // What people with nothing to do can be told (people/sim/told.js): make-believe on top of what is true.
  tell, // (word, id): "dance", "gossip" or "nap", to everybody with nothing to do or to one of them; how many do it
  send, // (id, where): somebody with nothing to do to one of the place's `goes`; whether they went
  calm, // (id): as you were, one of them or everybody; how many that were
  postcard: () => photo.take(), // everybody with nothing to do comes together, and the picture is saved; asked again while they come: now
  cheer: (id) => people.cheer?.(id) ?? false, // whoever sits about near somebody cheers now: to show it
};
const DOING = { dance: ["is dancing", "are dancing"], gossip: ["is off for a coffee", "are off to gossip"], nap: ["is taking a nap", "are taking a nap"] };
/** Tells everybody with nothing to do, or one of them, to dance, gossip or sleep for a while. @returns how many do */
function tell(word, id = null) {
  const n = people.tell?.(word, id) ?? 0, who = id == null ? null : people.people.get(id)?.name;
  if (!n) hud.toast(who ? `${who} has something to do.` : "Nobody has nothing to do right now.");
  else if (DOING[word]) hud.toast(`${who ?? (n === 1 ? "One" : `${n}`)} ${DOING[word][who || n === 1 ? 0 : 1]}${who ? "." : ". Esc lets them off."}`);
  return n;
}
/** Sends somebody with nothing to do somewhere in the place. @returns whether they went */
function send(id, where) {
  const went = people.send?.(id, where) ?? false;
  if (!went) hud.toast(people.spare?.(id) ? "Nothing is free there right now." : `${people.people.get(id)?.name ?? "They"} has something to do.`);
  return went;
}
/** As you were. @returns how many had been told something */
function calm(id = null) {
  photo.cancel();
  const n = people.calm?.(id) ?? 0;
  if (n) hud.toast("As you were.");
  return n;
}
// A postcard (ui/photo.js): whoever has nothing to do comes together for a group photo, the view
// goes round to face them, and the picture is saved.
const photo = photographer({
  hud, camera, controls, painter, scene, renderer, wall,
  get people() { return people; },
  get office() { return office; },
  get place() { return place; },
  busy: () => Boolean(journey.air) || unready > 0,
  gliding: () => Boolean(glide),
  faceThem(target, from) {
    follow(null);
    swing = null;
    glide = { t: 0, fromTarget: controls.target.clone(), toTarget: target, fromPos: camera.position.clone(), toPos: from };
  },
});
/** Does what `name` says: one of ACTS, else one of the page's own. @returns what it returned; false for a name nobody knows */
function run(name, ...args) {
  const act = ACTS[name];
  return act ? act(...args) : hud.act(name, ...args);
}

// Keys that act for as long as they are down, by the key: [turn, tilt]. Q and the left arrow
// swing the office anticlockwise on screen, E and right clockwise.
const HOLD = { turnLeft: [-1, 0], turnRight: [1, 0], tiltUp: [0, -1], tiltDown: [0, 1] };
const held = new Map();
// A form, a popover, the picker, the list of places, a confirmation: keys pressed in them are
// theirs. Anything else of the page's that wants its keys to itself says so with data-keys="own".
const OWN_KEYS = '#hire, #deskpop, #picker, #places, #menu, dialog, [data-keys="own"]';
// Tab and Space walk through people, and each step opens a terminal that then has the keyboard.
// Pressed again straight away, the key is still meant for Hotdesk: for a moment after a step
// it walks on, instead of being typed into the terminal of whoever has just been opened. After
// that moment, or after any other key, it is the terminal's like every plain key.
const WALKS = new Set(["next", "previous", "needsMe", "needsMeBack"]);
const WALK_ON = 1500; // ms
let walking = null; // { key, until }
function walkOn(ev, action) {
  if (!WALKS.has(action)) return;
  run(action);
  walking = { key: ev.key, until: performance.now() + WALK_ON };
}
// The few keys that also work while a terminal has the keyboard (TYPING_KEYS in ui/keymap.js).
// Caught on the way down, before the terminal sees them.
addEventListener("keydown", (ev) => {
  const action = typingAction(ev);
  if (ev.target.closest?.(OWN_KEYS) && !everywhere(action)) return; // the picker's key works from anywhere, in the picker too: there it closes it
  const still = walking && ev.key === walking.key && performance.now() < walking.until && !ev.metaKey && !ev.ctrlKey && !ev.altKey;
  if (ev.key !== "Shift") walking = null; // Shift alone is on its way to Shift+Tab
  if (!action && !(still && hud.typing)) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (ev.repeat) return;
  if (action) run(action);
  else walkOn(ev, officeAction(ev));
}, true);
// The plain keys, while Hotdesk has the keyboard (HOTDESK_KEYS in ui/keymap.js).
addEventListener("keydown", (ev) => {
  // With the keyboard in a terminal every plain key is its program's, Esc and Tab included.
  if (hud.typing) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input, textarea, [contenteditable]")) return;
  if (ev.target.closest?.(OWN_KEYS)) return;
  const action = officeAction(ev);
  if (!action) return;
  if (HOLD[action]) { ev.preventDefault(); held.set(ev.key.toLowerCase(), HOLD[action]); swing = null; }
  else if (WALKS.has(action)) { ev.preventDefault(); if (!ev.repeat) walkOn(ev, action); } // a held key does not race through everyone
  else if (ev.repeat) return;
  else if (action === "open" && ev.target.closest?.("button, a")) return; // on a button, Enter presses it
  else run(action);
});
addEventListener("keyup", (ev) => {
  held.delete(ev.key.toLowerCase());
  // Space is "who needs me next" wherever the keyboard is, so it must not also press a button that was clicked last.
  if (ev.key === " " && !ev.target.closest?.(`input, textarea, [contenteditable], ${OWN_KEYS}`)) ev.preventDefault();
});
addEventListener("blur", () => held.clear());
addEventListener("resize", resize);
resize();

// --- live agents --------------------------------------------------------------------------------
// A sound when someone becomes blocked and when someone finishes, and who it was (ui/sound.js).
const sound = new Sound(document.getElementById("sound"));
const announce = announcer(sound, (list) => hud.news(list));

// The weather outside follows the feed; ?weather= overrides it.
const WEATHERS = ["rain", "snow", "fog", "cloudy", "clear"];
const weatherTest = (() => {
  const [kind, level] = (params.get("weather") ?? "").split(":");
  if (!WEATHERS.includes(kind)) return null;
  return { kind, intensity: level && Number.isFinite(Number(level)) ? Number(level) : 0.7, temp: null };
})();
/** The weather of the place the office is in, from what the server said: each place has its own. */
const weatherOf = (data) => data.weathers?.[place.id] ?? data.weather;
let weatherKey = "null";
function setWeather(weather) {
  const key = JSON.stringify(weather ?? null);
  if (key === weatherKey) return;
  weatherKey = key;
  office.setWeather?.(weather ?? { kind: "clear", intensity: 0 }); // nothing known any more: stop the rain
  people.weather?.(weather?.kind ?? "clear"); // the first snow is something to go to the window for
  hud.weather(weather, Boolean(weatherTest));
}
if (weatherTest) setWeather(weatherTest);

feed.onmessage = clocked("feed", (ev) => {
  const data = JSON.parse(ev.data);
  hud.setCore(data.core, data.demo);
  records.clear();
  for (const a of data.agents) records.set(a.id, a);
  lastAgents = data.agents;
  lastWeather = { weather: data.weather, weathers: data.weathers };
  lastUsage = data.usage ?? null; // how much of each limit is used, and what the day has cost: the people tell the office, the page its top bar
  lastSpent = data.spent ?? null;
  lastTally = data.tally ?? null;
  people.setUsage?.(lastUsage, lastSpent);
  people.setTally?.(lastTally);
  hud.setUsage?.(lastUsage, lastSpent);
  people.sync(data.agents, now());
  announce(data.agents);
  welcome();
  refresh();
  if (!weatherTest) setWeather(weatherOf(data));
  unveil(); // everybody is in the office: the first picture can be made ready with them in it
});
feed.onerror = () => hud.setCore("down: Hotdesk's server is not answering", false);

// --- loop ---------------------------------------------------------------------------------------
// How often a frame is drawn, and how large:
//
//   the view moves             at the screen's own rate (sixty a second at most), the scene
//                              smaller by as much as the graphics card needs to keep that up
//                              (painter.js, MOTION): a picture in motion hides it
//   somebody walks or runs,    at full size and at the screen's rate too, if the card keeps
//   or a car drives, in sight, that up; where it cannot, at thirty a second, evenly, since a
//   the view still             rate that is missed every few frames looks worse than half of it
//   otherwise                  thirty a second: plenty for people at their desks
//
// Whether a rate is kept up is known from how the frames come (art/pace.js).
//
// When a frame is drawn goes by the screen's refreshes, counted (art/beat.js), never by how
// long ago the browser last asked: it asks late after every frame the card was long at, and
// a loop that went by those times drew one refresh after a frame and then two, by turns.
// What moves is moved by the refreshes that went by, so that equal steps are shown at equal
// steps.
const rhythm = new Beat(); // which refresh of the screen it is, and how long one is
let drawnOn = 0; // the refresh a frame was last drawn on
let beat = performance.now(); // when the browser last asked for a frame, drawn or not
let openedAt = 0; // when the office was last shown again: after its page was hidden, or a place made ready
let brisk = false, turning = false; // whether that frame was one at the screen's rate, and one of a moving view
let skyAt = 0;
let castFor = NaN, castAt = 0; // where everybody was when their shadows were last drawn, and when that was
let astirUntil = 0; // somebody was walking in sight a moment ago: until then frames are due at the screen's rate
const strides = new Pace(); // how those frames have come
const eased = { until: 0, rest: 20_000 }; // they came late: until then it is thirty a second, and for twice as long the next time
// How the frames come is written down as Hotdesk is used (art/frames.js; the server keeps it,
// `npm run frames` reads it): told apart by what the view is doing and by these facts about the
// scene. ?frames=0 turns it off.
const sceneNow = () => ({
  place: place.id, art, dark: sky.day < 0.5, weather: (weatherKey && JSON.parse(weatherKey)?.kind) || "clear",
  people: Math.round(people.people.size / 5) * 5, card: Boolean(selectedId), px: `${renderer.domElement.width}x${renderer.domElement.height}`,
});
const frames = params.get("frames") === "0" ? null : new Frames({
  about: sceneNow,
  send: (report) => {
    const engine = /Firefox\//.test(navigator.userAgent) ? "gecko" : /Chrom(e|ium)\//.test(navigator.userAgent) ? "blink" : /AppleWebKit\//.test(navigator.userAgent) ? "webkit" : "?";
    const auto = navigator.webdriver === true || /Headless/.test(navigator.userAgent); // a browser nobody sits at
    fetch("/api/frames", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ engine, auto, ...report }) }).catch(() => {}); // (a server that does not keep them is no matter)
  },
});
// How they are coming right now, on a plate in the corner for whoever wants to see (ui/meter.js: ⇧F, ?meter=1, office.meter.read()).
const meter = new Meter({ box: document.getElementById("meter"), about: sceneNow, memory: () => renderer.info });
if (meterWanted()) meter.toggle(true);
const drew = { draws: 0, triangles: 0, shadowDraws: 0, shadowTriangles: 0 }; // what the frame being drawn has the graphics card draw
addEventListener("pagehide", () => frames?.flush());
document.addEventListener("visibilitychange", () => { if (document.hidden) frames?.flush(); });
const seen = new THREE.Vector3();
/** True when a point of the floor, at the height of somebody's chest, is in the picture. */
function inSight(pos) {
  seen.set(pos.x, 0.9, pos.z).project(camera);
  return seen.z < 1 && Math.abs(seen.x) < 1.05 && Math.abs(seen.y) < 1.1;
}
function frame(ts) {
  requestAnimationFrame(frame);
  rhythm.tick(ts);
  step(ts, rhythm.soon, rhythm.behind, false);
}
// A frame nobody asked for. Asked at every refresh of a fast screen, WebKit leaves an asking out
// about once in a hundred and brings as many 6 ms late (an empty page, 120 a second: 42 of
// 7,200 left out, 26 late; at sixty a second none), and half of those are askings a frame was
// due on. The page is idle when that happens: a timer set for a little after the refresh fired
// within 5 ms of it 426 times of 443. So with every frame drawn a timer is set for a third of a
// refresh after the one the next is due on, and draws that frame if the asking has not come:
// the card is at it from then, and the browser shows it with whatever it does next. (Set from
// the frame before and not from the asking before the due one: askings are left out in runs.)
let standIn = 0, slipped = 0; // the timer, and how long after its time it last fired, ms
function standBy(every) {
  clearTimeout(standIn);
  standIn = 0;
  const due = drawnOn + every;
  if (!rhythm.locked) return; // (where the lines between refreshes are is not known)
  const set = rhythm.at(due) + rhythm.period * 0.3;
  standIn = setTimeout(() => {
    standIn = 0;
    if (drawnOn >= due) return;
    // The refresh it is now, which after a wait is not the due one: the frame is that refresh's, as an
    // asking's would be. (Taken for the due one's, the next was due at once, and the one after: a wait of
    // a third of a second was followed by ten frames on end, each counted late.)
    const now = performance.now(), on = Math.max(due, Math.floor((now - rhythm.at(0)) / rhythm.period));
    slipped = now - set;
    step(now, on, Math.max(0, now - rhythm.at(on)), true);
  }, Math.max(0, set - performance.now()));
}
/**
 * The page's turn: a frame is drawn if one is due.
 * @param ts       now, as the browser's askings are timed
 * @param on       the refresh of the screen this is, counted
 * @param behind   how long after that refresh it is, ms
 * @param unasked  the browser did not ask: the timer above did
 */
function step(ts, on, behind, unasked) {
  if (document.hidden || unready) { drawnOn = on; beat = openedAt = ts; rhythm.drew(); return; } // (an office is being made ready: the page is at work, and how it is asked meanwhile says nothing of the screen)
  if (!unasked) {
    journey.waited(ts - beat); // a journey measures itself: the longest wait from one frame to the next
    beat = ts;
  }
  const air = journey.air; // a journey's flight, while it is what is drawn
  const moving = ts < interactUntil || Boolean(glide); // the view is on the move
  const astir = ts < astirUntil && ts >= eased.until; // somebody walks in sight, and the card keeps up with them
  const fast = moving || astir || Boolean(air);
  // A frame every so many refreshes: every one while something moves, but on a screen that
  // refreshes more than ninety times a second about sixty frames a second are the most that
  // are drawn; and the first refresh after a thirtieth of a second otherwise.
  const span = rhythm.period, every = fast ? (span < 11 ? Math.max(1, Math.round(1000 / 60 / span)) : 1) : Math.ceil(30.5 / span);
  const gone = on - drawnOn;
  if (gone < every) { standBy(every); return; }
  drawnOn = on;
  rhythm.drew();
  standBy(every);
  const dt = Math.min(0.1, (gone * span) / 1000);
  // when this frame was due, and how long it was in coming: the refreshes that went by, and how long after its own the browser asked
  const dueIn = every * span, wait = gone * span + behind;
  const mode = air ? "journey" : moving ? "view" : astir ? "walk" : "still", scale = air ? 1 : painter.scale(moving);
  const aside = besides.ms; // what the page did since the frame before that was no frame's; the log begins that count anew
  const after = frames ? frames.frame(ts, wait, dueIn, span, mode, scale) : (besides.clear(), null);
  meter.frame(ts, wait, dueIn, span, mode, scale, aside, after);
  if (unasked) { frames?.unasked(); meter.unasked(); }
  // how a late frame came: drawn by the timer, which was late itself; asked for only after a refresh
  // had gone by with neither an asking nor the timer; or asked for on its refresh, but late in it
  if (wait - dueIn > span / 2) frames?.came(unasked ? "timerLate" : gone > every ? "passedOver" : "askedLate", unasked ? slipped : 0);
  if (ts - openedAt < 3000) frames?.note("opening"); // the graphics card is still making ready what it has not drawn before
  const began = performance.now();
  if (astir && !moving && brisk) { // one of a run of frames at full size and the screen's rate: does the card keep it up?
    const verdict = strides.frame(wait);
    if (verdict < 0) { // no: half the rate for a while, and for longer each time
      eased.until = ts + eased.rest;
      eased.rest = Math.min(eased.rest * 2, 600_000);
    } else if (verdict > 0) eased.rest = 20_000;
  }
  const paced = moving && turning ? wait : null; // one of a run of frames of a moving view: the painter sizes them by how they come
  brisk = fast;
  turning = moving;

  lamplight.away(!!air); // the lamps round the office do not shine on an aircraft
  if (air) { // a journey is in the air: the flight is drawn in the place of the office (journey/travel.js)
    journey.fly(dt);
    frames?.done(performance.now() - began);
    meter.done(performance.now() - began);
    return;
  }

  if (glide) {
    glide.t = Math.min(1, glide.t + dt / 0.7);
    const k = 1 - (1 - glide.t) ** 3;
    controls.target.lerpVectors(glide.fromTarget, glide.toTarget, k);
    camera.position.lerpVectors(glide.fromPos, glide.toPos, k);
    if (glide.t === 1) glide = null;
  }
  for (const [around, up] of held.values()) orbit(around * 1.5 * dt, up * 0.8 * dt);
  if (swing) { // ease out: cover a fixed share of what is left each frame
    const k = Math.abs(swing.azimuth) + Math.abs(swing.polar) < 0.004 ? 1 : 1 - Math.exp(-dt * 9);
    orbit(swing.azimuth * k, swing.polar * k);
    swing.azimuth *= 1 - k;
    swing.polar *= 1 - k;
    if (k === 1) swing = null;
  }
  controls.update();
  keepInReach();
  if (following) {
    const p = people.people.get(following);
    if (!p) follow(null);
    else if (glide) followHeld = false;
    else if (followHeld && controls.target.distanceToSquared(followAt) > 1e-6) follow(null); // you panned away
    else {
      if (!p.hidden) {
        const k = 1 - Math.exp(-dt * 6);
        const dx = (p.pos.x - controls.target.x) * k, dz = (p.pos.z - controls.target.z) * k;
        controls.target.x += dx;
        controls.target.z += dz;
        camera.position.x += dx;
        camera.position.z += dz;
        if (Math.abs(dx) + Math.abs(dz) > 1e-4) interactUntil = ts + 100; // keep it smooth while they walk
      }
      followAt.copy(controls.target);
      followHeld = true;
    }
  }
  // How finely the picture tells depths apart goes by how near the camera's nearest plane is
  // (at a metre and from 175 m, steps of 2 mm: a rug and the floor under it showed through
  // each other). From far away nothing is near the camera, so the plane goes out with it.
  const near = Math.max(1, camera.position.distanceTo(controls.target) / 25);
  if (Math.abs(near - camera.near) > camera.near * 0.02) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  // The camera is where this frame shows it from here on: whatever asks where a point is in the
  // picture (who is in sight, where a name goes) is answered for this frame and not for the last.
  // (A name over somebody who is followed stood some 4 points off their head, and never by the same.)
  camera.updateMatrixWorld();
  hud.compass(Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z));
  // The light is set anew every half minute, which redraws the sun's shadows and the sky's
  // reflection: a frame's work of its own, 40 to 50 ms of the card's time. While the camera
  // moves or somebody walks in sight it waits (two minutes at most), so that it never falls
  // on a frame that has a sixtieth of a second to be done in.
  const due = ts - skyAt;
  if (due > 30_000 && (due > 120_000 || !(ts < interactUntil || ts < astirUntil || glide || held.size || swing))) {
    skyAt = ts;
    sky.update(new Date(wall()));
    frames?.note("sky");
  }
  people.update(dt, now(), ts / 1000);
  office.tick(dt); // before the shadows are drawn: whatever moves out of doors casts one from where this frame shows it
  // People's shadows are drawn again when somebody has moved (across the floor, or up or down
  // in a lift car), thirty times a second at most (at the screen's rate there are sixty
  // frames, and a shadow a frame late is not seen), and twice a second besides. Whoever is on
  // their feet in sight counts by how their joints are bent as well (`stir`): an arm moves too.
  // A car is another matter: it goes a hand's width in a sixtieth of a second, so while one drives
  // in sight its shadow is drawn in every frame, and frames come at the screen's rate as for a walker.
  const swift = stirred.swift;
  stirred.swift = false;
  let where = 0, walker = false;
  for (const p of people.people.values()) {
    if (p.hidden) continue;
    where += p.pos.x * 3 + p.pos.z + p.fig.root.position.y * 5;
    // (whoever plays counts as well: at thirty frames a second a ball moves a hand's width from one to the next)
    walker ||= (p.fig.pose === "walk" || p.fig.pose === "run" || p.fig.pose === "play") && inSight(p.pos);
    if (inSight(p.pos)) where += p.fig.stir;
  }
  if (walker || swift) astirUntil = ts + 120;
  where += stirred.count; // whoever is out of doors casts a shadow too, and counts here when they have moved in the picture
  if ((where !== castFor && (swift || ts - castAt > 30)) || ts - castAt > 500) {
    castFor = where;
    castAt = ts;
    sky.castMoving();
    drew.shadowDraws = renderer.info.render.calls;
    drew.shadowTriangles = renderer.info.render.triangles;
  } else drew.shadowDraws = drew.shadowTriangles = 0;
  office.setLamps(people.lit(), 1 - sky.day);
  makeRoom(dt);
  hud.place(camera, people.people.values(), people.me, spot);
  painter.render(scene, camera, { moving, wait: paced });
  journey.after(); // a journey may keep this picture, or put it by and draw its flight from here on
  if (photo.waiting) photo.develop(ts);
  frames?.done(performance.now() - began);
  drew.draws = painter.drawn.draws;
  drew.triangles = painter.drawn.triangles;
  meter.done(performance.now() - began, drew);
}
requestAnimationFrame(frame);

// The first picture (see "opening", at the top). Everything a frame needs is made ready on the
// graphics card while the page goes on; then frames are drawn, and the cloud lifts. It begins
// with the first word from the server, so that the people are in the scene and what they are
// made of is made ready with the rest, or a little later without one.
let unveiled = null;
/** Resolves once every program the office is drawn with has been made ready: the first picture's and, later, the other lights'. */
let allWarm;
const warmed = new Promise((done) => { allWarm = done; });
function unveil() {
  return (unveiled ??= (async () => {
    office.setLamps(people.lit(), 1 - sky.day); // as the first frame will have them: a scene with lamps needs other programs
    // On the first visit after a change to how the office is drawn the card takes seconds: say what the page is waiting for.
    let said = false;
    const word = setTimeout(() => { said = true; hud.toast("Getting the picture ready: the first time, this takes a moment.", 120_000); }, 1500);
    await painter.warm(scene, camera, { pictures: true }).catch((err) => console.warn(err)); // without it the first frame waits, as it used to
    clearTimeout(word);
    if (said) hud.toast("", 0);
    unready--;
    await drawn(400);
    hud.journey.reveal(300);
    // Once the office has settled, the programs of the other two lights are made ready in the
    // card's own time (warmLights), and one frame is drawn as a moving view is, so that the
    // first turn of the camera finds its buffers made.
    setTimeout(() => warmLights().then(() => { if (!journey.air && !unready) painter.render(scene, camera, { moving: true }); allWarm(); }), 5000);
  })());
}
/**
 * As far as the graphics card's programs go, the scene is one of three: by day (no lamps, and
 * the sun casts shadows), at dusk, at dawn and under heavy cloud (lamps and shadows), and at
 * night (lamps and no shadows). The lamps are in the scene only while they give light
 * (build.js, setLamps), the sun casts shadows only while it is up (sky.js), and each needs
 * other programs. Has the card make ready the two the scene is not in, and then the one it is
 * in, in its own time: so that dusk, dawn, a heavy cloud and the first lamp of the evening do
 * not hold a frame up. Resolves when all of them are ready.
 */
async function warmLights() {
  for (const [lit, shadows] of [[false, true], [true, true], [true, false]]) {
    const dark = 1 - sky.day;
    if (journey.air || unready || (lit === dark > 0.01 && shadows === sky.sun.castShadow)) continue; // (not in the middle of a flight: its picture is another)
    office.setLamps(people.lit(), lit ? 1 : 0);
    sky.withShadows(shadows, () => painter.warm(scene, camera).catch(() => {}));
    office.setLamps(people.lit(), dark);
    await new Promise((done) => setTimeout(done, 120)); // handing a set over takes the page some 40 ms: not three of them in one go
  }
  await painter.warm(scene, camera).catch(() => {});
}

// For poking at things from the browser console. `run(name, ...args)` does anything a key or the palette can (ACTS, above).
window.hotdesk = {
  camera, controls, renderer, sky, feed, hud, sound, select, watch, view, turn, orbit, follow, subject, listing, needsMe, cycle, back, run,
  /** The names `run` knows by itself. */
  get acts() { return Object.keys(ACTS); },
  travel: journey.travel, places: PLACES, skipFlight: journey.skip, painter, setArt, frames,
  /** A promise: the graphics card has every program the office opened with needs (`unveil`, `warmLights`). A script that counts programs waits for it. */
  warmed,
  /** How the frames are coming right now (ui/meter.js): `meter.read()` is the numbers, `meter.toggle()` the plate in the corner. */
  meter,
  /** Which refresh of the screen it is (art/beat.js): `period`, `index`, `behind`, `locked`. */
  beat: rhythm,
  /** The art style the office is drawn in (web/art/index.js). */
  get art() { return art; },
  /** The flight on screen while a journey is in the air (web/journey/flight.js), else null. */
  get flight() { return journey.air?.flight ?? null; },
  /** What the last journey took, in ms: the flight's build, the place's, the time aloft, moving in, the longest frame. */
  get journey() { return journey.last; },
  // the office, its people and the place are whichever they are now: a journey replaces all three
  get office() { return office; },
  get people() { return people; },
  get place() { return place; },
  hire: (at = document.getElementById("hire-open").getBoundingClientRect()) => hud.hire(at),
  sendHome: (id = selectedId) => hud.sendHome(id),
  get following() { return following; },
  get selected() { return selectedId; },
  get trail() { return [...trail]; },
};

// The office is built: now the first picture. The server's first word may have come while the
// place was being built; if it has said nothing by now, Hotdesk opens without anybody in it.
if (firstWord) feed.onmessage(firstWord);
setTimeout(unveil, 700);
