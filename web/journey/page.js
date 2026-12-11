// A page to look at the flight (flight.js) without moving the office: any route between the
// places there are, each look, by day and by night, with made-up passengers, and a slider to
// stop it at any moment.
//
// The address can set it up, for a still:
//   ?from=boise&to=bangkok         the route, by place ids       ?look=peg   the look
//   ?light=1,0                     how light it is at each end (0 night, 1 day)
//   ?n=14                          how many are aboard, besides you      ?you=0   nobody flies
//   ?card=1                        as if a card covered the right of the window
//   ?at=0.5                        stopped that far into the flight (0 to 1)
import * as THREE from "three";
import { LOOKS, LOOK_NAMES, currentLook } from "../people/looks.js";
import { EVERY_NAME } from "../people/names.js";
import { PLACES } from "../places/index.js";
import { Flight } from "./flight.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping; // as in the office, so colours look the way they will there

// Everybody the office could deal a name to, in every state an agent can be in; every fifth is somebody's helper.
const STATES = ["working", "idle", "blocked", "working", "done", "idle", "working", "error", "idle", "done"];
const cast = (n) => Array.from({ length: n }, (_, k) => ({
  name: k < EVERY_NAME.length ? EVERY_NAME[k] : `${EVERY_NAME[k % EVERY_NAME.length]} ${Math.floor(k / EVERY_NAME.length) + 1}`,
  seed: `journey:${k}`, state: STATES[k % STATES.length], visitor: k % 5 === 3,
}));

// --- the controls -------------------------------------------------------------------------------
for (const from of PLACES) {
  for (const to of PLACES) {
    if (from !== to) $("j-route").append(new Option(`${from.title} → ${to.title}`, `${from.id},${to.id}`));
  }
}
for (const name of LOOK_NAMES) $("j-look").append(new Option(LOOKS[name].title, name));
$("j-look").value = currentLook();
if (params.get("from") && params.get("to")) $("j-route").value = `${params.get("from")},${params.get("to")}`;
if (params.get("light")) $("j-light").value = params.get("light");
if (params.get("n")) $("j-aboard").value = params.get("n");
if (params.get("you") === "0") $("j-you").checked = false;
if (params.get("card") === "1") $("j-card").checked = true;

let flight = null;
let playing = !params.has("at");
let rest = 0; // seconds the picture has stood still at the end
function make() {
  const at = flight ? flight.t / flight.seconds : Number(params.get("at")) || 0;
  flight?.dispose();
  const [from, to] = $("j-route").value.split(",").map((id) => PLACES.find((p) => p.id === id));
  const [light0, light1] = $("j-light").value.split(",").map(Number);
  const passengers = cast(Math.max(0, Math.min(40, Number($("j-aboard").value) || 0)));
  if ($("j-you").checked) passengers.push({ name: "You", seed: "you", state: "idle", you: true });
  flight = new Flight({ from, to, passengers, look: $("j-look").value, day: { from: light0, to: light1 } });
  flight.seek(at * flight.seconds);
  $("j-at").value = String(Math.round(at * 1000));
  $("j-caption").querySelector("b").textContent = flight.caption.title;
  $("j-caption").querySelector("span").textContent = flight.caption.detail;
  window.journey.flight = flight;
}
function seek(share) {
  playing = false;
  flight.seek(Math.min(1, Math.max(0, share)) * flight.seconds);
  $("j-at").value = String(Math.round((flight.t / flight.seconds) * 1000));
}
window.journey = { flight: null, renderer, make, seek, play: () => { playing = true; } };
for (const id of ["route", "look", "light", "aboard", "you"]) $(`j-${id}`).addEventListener("change", make);
$("j-at").addEventListener("input", () => seek(Number($("j-at").value) / 1000));
$("j-play").addEventListener("click", () => {
  playing = !playing;
  if (playing && flight.over) flight.seek(0);
});
make();

// --- the picture ----------------------------------------------------------------------------------
// The card with a terminal is half the window wide, between 480 and 960 px, and the office moves
// its picture left by half of that (`makeRoom` in main.js): the flight is given the same.
function cardWidth() {
  return $("j-card").checked ? Math.min(960, Math.max(480, innerWidth / 2), innerWidth * 0.6) : 0;
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener("resize", resize);
resize();

let last = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ts - last) / 1000);
  last = ts;
  if (playing) {
    if (flight.update(dt)) rest = 0;
    else if ((rest += dt) > 1.2) flight.seek(0); // and round again
    $("j-at").value = String(Math.round((flight.t / flight.seconds) * 1000));
  }
  $("j-play").textContent = playing ? "Pause" : "Play";
  const card = cardWidth();
  $("j-card-stand-in").hidden = !card;
  $("j-card-stand-in").style.width = `${card}px`;
  flight.render(renderer, { width: innerWidth, height: innerHeight, shift: card / 2 });
}
requestAnimationFrame(frame);
