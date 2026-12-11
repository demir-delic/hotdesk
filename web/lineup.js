// The line-up: every look from people/looks.js side by side, doing the things people do in the
// office, so one can be chosen. The choice is kept in the browser and Hotdesk picks it up.
//
// The address can hold it still, for a picture:
//   ?pose=read    whoever sits does only that      ?t=1.3    everybody as they are at that moment
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Figure, colours } from "./people/figure.js";
import { LOOKS, LOOK_NAMES, currentLook, rememberLook } from "./people/looks.js";

const params = new URLSearchParams(location.search);
const only = params.get("pose"), still = params.has("t") ? Number(params.get("t")) : null;
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;

// The same light as the office on a bright day, so colours look the way they will there.
const scene = new THREE.Scene();
scene.background = new THREE.Color("#e6eaee");
scene.add(new THREE.HemisphereLight("#e8eff6", "#c4c1b8", 2.6));
const sun = new THREE.DirectionalLight("#fff6ea", 2.0);
sun.position.set(-5, 12, 9);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: 1.45, minDistance: 4, maxDistance: 60 });

// Four people who between them have every hairstyle, glasses and a beard, each with a name the
// face fits: in the office the face follows the name (`colours` in people/figure.js).
const wanted = [
  ["Claudia", (c) => c.style === "long"],
  ["Klaus-Dieter", (c) => c.beard && c.style === "short"],
  ["Claudette", (c) => c.style === "bun" && c.glasses],
  ["Claudius", (c) => c.style === "bald" || c.style === "side"],
];
const tops = new Set(); // and no two in the same colour of top
const people = wanted.map(([name, test], k) => {
  for (let i = 0; i < 400; i++) {
    const c = colours(`cast:${k}:${i}`, false, false, name);
    const top = c.top.color.getHexString().replace(/^(e9e7e1|d7d2c4)$/, "light"); // the two off-whites count as one
    if (!test(c) || tops.has(top)) continue;
    tops.add(top);
    return { name, seed: `cast:${k}:${i}` };
  }
  return { name, seed: `cast:${k}` };
});

const box = (parent, color, sx, sy, sz, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshLambertMaterial({ color }));
  mesh.position.set(x, y + sy / 2, z);
  parent.add(mesh);
  return mesh;
};

const SPACING = { x: 5.0, z: 7.0 }; // rows far enough apart for a card under each stand and the name tags of the row below
const stands = LOOK_NAMES.map((name) => {
  const group = new THREE.Group();
  scene.add(group);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.08, 48), new THREE.MeshLambertMaterial({ color: "#868d93" }));
  floor.position.y = -0.04;
  group.add(floor);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.03, 2.03, 0.06, 48), new THREE.MeshLambertMaterial({ color: "#ffffff" }));
  rim.position.y = -0.06;
  group.add(rim);
  // a desk and a chair for the one who is working, seen from the side
  box(group, "#f6f5f1", 0.78, 0.03, 1.4, 0.55, 0.71, -0.75);
  for (const s of [-1, 1]) box(group, "#d2d4d6", 0.62, 0.71, 0.05, 0.55, 0, -0.75 + s * 0.62);
  box(group, "#202327", 0.03, 0.33, 0.54, 0.72, 0.82, -0.75);
  box(group, "#202327", 0.16, 0.012, 0.2, 0.7, 0.74, -0.75);
  box(group, "#2b2d31", 0.13, 0.014, 0.42, 0.36, 0.74, -0.75);
  box(group, "#33363b", 0.45, 0.07, 0.47, -0.16, 0.39, -0.75);
  box(group, "#33363b", 0.06, 0.48, 0.44, -0.4, 0.5, -0.75);
  box(group, "#a9b1b9", 0.06, 0.39, 0.06, -0.16, 0, -0.75);

  const cast = [
    { ...people[0], at: [-1.05, 0.75], turn: 0.25, poses: ["wave", "stand", "coffee"], state: "done" },
    { ...people[1], at: [0, 1.0], turn: -0.5, poses: ["walk", "walk", "run"], carry: [null, "suitcase", null], state: "idle" }, // the second time round, as if just flown in
    { ...people[2], at: [1.05, 0.75], turn: -0.25, poses: ["wait", "gaze", "print"], state: "blocked", visitor: true },
    { ...people[3], at: [-0.16, -0.75], turn: Math.PI / 2, poses: only ? [only] : ["type", "read", "phone", "think", "relax", "facepalm"], state: "working" },
  ].map((who) => {
    const fig = new Figure(who.seed, { look: name, visitor: who.visitor, name: who.name });
    fig.root.position.set(who.at[0], 0, who.at[1]);
    fig.root.rotation.y = who.turn;
    fig.setStatus(who.state, who.state === "done" || who.state === "blocked");
    fig.impatience = 0.6;
    fig.setPose(who.poses[0]);
    group.add(fig.root);
    const tag = document.createElement("i"); // their name, over their head as in the office
    tag.className = "who";
    tag.textContent = who.name;
    document.getElementById("cards").append(tag);
    return { ...who, fig, tag };
  });

  const card = document.createElement("div");
  card.className = "look";
  const head = document.createElement("div");
  const title = document.createElement("b");
  const button = document.createElement("button");
  button.onclick = () => choose(name);
  head.append(title, button);
  const blurb = document.createElement("span");
  blurb.textContent = LOOKS[name].blurb;
  card.append(head, blurb);
  document.getElementById("cards").append(card);
  return { name, group, cast, card, button, title };
});

function choose(name) {
  rememberLook(name);
  mark(name);
}
function mark(chosen) {
  stands.forEach((stand, i) => {
    const on = stand.name === chosen;
    stand.card.classList.toggle("chosen", on);
    stand.button.textContent = on ? "In use ✓" : "Use this one";
    stand.button.disabled = on;
    stand.title.innerHTML = "";
    stand.title.append(LOOKS[stand.name].title);
    const key = document.createElement("small");
    key.textContent = `press ${i + 1}`;
    stand.title.append(key);
  });
}
mark(currentLook());
addEventListener("keydown", (ev) => {
  const stand = stands[Number(ev.key) - 1];
  if (stand) choose(stand.name);
});

let cols = 3;
function layout() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  cols = camera.aspect > 1.2 ? 3 : camera.aspect > 0.7 ? 2 : 1;
  const rows = Math.ceil(stands.length / cols);
  stands.forEach((stand, i) => {
    stand.group.position.set((i % cols - (cols - 1) / 2) * SPACING.x, 0, (Math.floor(i / cols) - (rows - 1) / 2) * SPACING.z);
  });
  // far enough back to see all the stands: across, and from front to back
  const polar = 0.95, azimuth = 0;
  const half = Math.tan((camera.fov * Math.PI) / 360);
  const across = (cols * SPACING.x + 0.4) / 2 / (half * camera.aspect);
  const deep = (rows * SPACING.z * Math.cos(polar) + 3.4) / 2 / half;
  const distance = Math.max(across, deep) * 1.03;
  controls.target.set(0, 0.2, 0.45);
  camera.position.set(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance).add(controls.target);
  controls.update();
}
addEventListener("resize", layout);
layout();

const v = new THREE.Vector3();
let last = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ts - last) / 1000);
  last = ts;
  const t = still ?? ts / 1000;
  const beat = Math.floor(t / 4.5);
  for (const stand of stands) {
    for (const who of stand.cast) {
      const pose = who.poses[beat % who.poses.length];
      if (who.fig.pose !== pose) who.fig.setPose(pose);
      who.fig.setCarry(who.carry?.[beat % who.poses.length] ?? null);
      const pace = pose === "walk" ? 1.35 * 5.4 : pose === "run" ? 3.4 * 3.6 : 0; // how fast the stride goes round
      if (still === null) {
        who.fig.stride += pace * dt;
        who.fig.update(dt, t);
      } else {
        who.fig.stride = pace * t;
        who.fig.settle(t);
      }
      who.fig.root.getWorldPosition(v);
      v.y += who.fig.seated ? who.fig.labelHeight : who.fig.m.tall + 0.12; // close over the head: nothing else needs the room here
      v.project(camera);
      who.tag.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)`;
    }
    // the card sits under the front edge of its stand
    v.copy(stand.group.position);
    v.z += 1.6;
    v.project(camera);
    const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight;
    stand.card.style.transform = `translate(-50%, 0) translate(${x}px, ${y}px)`;
  }
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

window.lineup = { stands, scene, camera, controls, renderer };
