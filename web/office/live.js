// Everything in the office that follows the agents rather than the floor plan: a jacket over the
// chair of a desk that is taken and its owner's own things on it, paper piling up, notes, the
// in-tray, the team boards, the meeting-room screens, the call with whoever works on another
// machine, the day's bill on the place's sign for it, the shells and dev servers that are
// equipment, and the lifts: their doors and cars.
//
// Every setter is told the whole current state and may be told it again and again: each one
// remembers what it was last given and does nothing when that has not changed. All the small
// boxes share two instanced meshes (one lit, one glowing), so none of this costs a draw call
// per item. A sheet that is drawn on while Hotdesk runs is made with the office.
import * as THREE from "three";
import { Parts, Pool, paint, seeded } from "./geo.js";
import { today } from "./seasons.js";
import * as signs from "./signs.js";
import { wordsOf } from "./words.js";
import { painted, surface } from "./surface.js";

const PAPER = ["#fbfbf8", "#f3f2ec", "#eceae2", "#fbfbf8", "#f7f5ee", "#fbfbf8", "#f4e9b8", "#cfe3f2"];
const FOLDERS = ["#3fa35b", "#4fb56b", "#368f4f"];
const TERMINAL = { on: "#0b2417", text: "#58ff9b", off: "#101214", idle: "#39443f", lamp: "#5dff9a", lampOff: "#184a2d", standby: "#8a6a24" };
const DESK_SLOTS = 2; // devices that fit on one desk; any more go to the server closet

// What people keep on their desks, drawn in the desk's own frame (x along the top, the chair at
// z = -0.71, the top 0.74 up). Two things with the same `place` never share a desk.
const TOP = 0.74;
const TONES = ["#d8a53f", "#c4473a", "#2f7f86", "#3d5a9a", "#8a4f7d", "#e07a3f", "#5f8f4f", "#e58fa8", "#27364f", "#f4f4f1"];
const THINGS = {
  mug: { place: "left", draw(b, rnd) {
    const tone = rnd.pick(["#f4f4f1", "#2f5f8f", "#bb6a50", "#3f7a5b", "#e0b23f", "#27364f"]), z = 0.02 + rnd() * 0.05;
    const glazed = paint(tone, 0.25);
    b.box(glazed, -0.47, TOP, z, 0.07, 0.085, 0.07);
    b.box(glazed, -0.42, TOP + 0.022, z, 0.03, 0.04, 0.016);
    b.box("#3a2a1f", -0.47, TOP + 0.085, z, 0.052, 0.002, 0.052);
  } },
  headphones: { place: "left", draw(b, rnd) {
    const tone = rnd.pick(["#23252a", "#f4f4f1", "#c4473a", "#3d5a9a"]), turn = rnd.range(-0.5, 0.5);
    b.in(-0.31, -0.03, turn, (b) => {
      for (const s of [-1, 1]) b.box(paint(tone, 0.45), s * 0.075, TOP, 0, 0.04, 0.075, 0.085);
      b.box("#23252a", 0, TOP, 0.05, 0.19, 0.02, 0.025);
    });
  } },
  plant: { place: "corner", draw(b, rnd) {
    b.box("#4b5057", 0.62, TOP, 0.24, 0.1, 0.085, 0.1);
    b.box("#4f8c4b", 0.62, TOP + 0.085, 0.24, 0.17, 0.09, 0.17, rnd() * 1.5);
    b.box(rnd.pick(["#6ea65e", "#4f8c4b"]), 0.6, TOP + 0.16, 0.25, 0.12, 0.08, 0.12, rnd() * 1.5);
    b.box("#3a6f3d", 0.645, TOP + 0.13, 0.22, 0.09, 0.13, 0.09, rnd() * 1.5);
  } },
  cactus: { place: "corner", draw(b, rnd) {
    b.box("#bb6a50", 0.63, TOP, 0.24, 0.085, 0.06, 0.085);
    b.box("#4f8c4b", 0.63, TOP + 0.06, 0.24, 0.05, 0.14, 0.05);
    b.box("#4f8c4b", 0.665, TOP + 0.11, 0.24, 0.03, 0.055, 0.03);
    b.box(rnd.pick(["#e86aa0", "#f0b429", "#f4f4f1"]), 0.63, TOP + 0.2, 0.24, 0.028, 0.018, 0.028);
  } },
  picture: { place: "right", draw(b, rnd) { // a frame turned to the chair: a holiday, not a face
    const [sky, land] = rnd.pick([["#8fc1e8", "#5f8f4f"], ["#f6a15c", "#2f5f8f"], ["#bcd6ea", "#f4f4f1"], ["#7fb4ff", "#e0b23f"]]);
    b.in(0.68, 0.08, 0.7, (b) => {
      b.box("#2b2d31", 0, TOP, 0, 0.15, 0.115, 0.014, 0, 0.16);
      b.box(sky, 0, TOP + 0.05, -0.013, 0.125, 0.05, 0.004, 0, 0.16);
      b.box(land, 0, TOP + 0.012, -0.013, 0.125, 0.04, 0.004, 0, 0.16);
    });
  } },
  bottle: { place: "right", draw(b, rnd) {
    b.box(paint(rnd.pick(["#3f8fd0", "#e2574c", "#49a77a", "#e58fa8", "#f0b429"]), 0.25, 0.6), 0.71, TOP, 0.03, 0.058, 0.19, 0.058); // anodised
    b.box("#f4f4f1", 0.71, TOP + 0.19, 0.03, 0.034, 0.03, 0.034);
  } },
  duck: { place: "middle", draw(b) { // the one you explain your bugs to; it looks at you
    const rubber = paint("#f6cf3a", 0.35);
    b.box(rubber, 0.44, TOP, 0.03, 0.07, 0.05, 0.095);
    b.box(rubber, 0.44, TOP + 0.045, 0.0, 0.05, 0.045, 0.05);
    b.box("#ef8a2e", 0.44, TOP + 0.055, -0.035, 0.026, 0.012, 0.024);
  } },
  notebook: { place: "flat", draw(b, rnd) {
    const turn = rnd.range(-0.3, 0.3);
    b.box(rnd.pick(TONES), 0.6, TOP, -0.12, 0.16, 0.02, 0.22, turn);
    b.box("#23252a", 0.6, TOP + 0.02, -0.12, 0.018, 0.002, 0.22, turn);
  } },
  bag: { place: "floor", draw(b, rnd) { // by the chair
    const side = rnd() < 0.5 ? -1 : 1;
    b.box(rnd.pick(TONES), side * 0.53, 0, -0.5, 0.17, 0.36, 0.3);
    b.box("#23252a", side * 0.53, 0.36, -0.5, 0.05, 0.05, 0.2);
  } },
};
/** A mesh of upright rectangles, each { x, y, z, ry, w, h, uv: [u0, v0, u1, v1] } and facing +z turned by `ry`. */
function quads(list, material) {
  const pos = [], uv = [], normal = [], index = [];
  for (const q of list) {
    const cos = Math.cos(q.ry), sin = Math.sin(q.ry), base = pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(q.x + ((sx * q.w) / 2) * cos, q.y + (sy * q.h) / 2, q.z - ((sx * q.w) / 2) * sin);
      normal.push(sin, 0, cos);
    }
    const [u0, v0, u1, v1] = q.uv;
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
/** A rectangle of a sheet given as [x, y, w, h] from its top left, as texture coordinates. */
const cell = ([x, y, w, h]) => [x, 1 - y - h, x + w, 1 - y];

/** How many pixels a notice on a wall gets for each metre of its size. */
const DECAL_PX = 800;

/**
 * @param group where the meshes go  @param desks the office's desks
 * @param marks what build.js noted while placing furniture: { screens, racks, boards, frame, notice, bill, decals, lifts, closet, season }
 * @param place the place the office is in: its `decals`, `onDesks` and `phrases` are used here
 */
export function buildLive(group, desks, marks, place) {
  const words = wordsOf(place); // what the boards, the screens and the certificate say here
  const lit = new Pool(painted({ vertexColors: false }), 2304); // room for every desk taken, with all that can lie on one
  const glow = new Pool(new THREE.MeshBasicMaterial(), 768);
  glow.mesh.receiveShadow = false;
  group.add(lit.mesh, glow.mesh);

  const last = new Map(); // what each setter was last given
  const changed = (key, value) => {
    if (last.get(key) === value) return false;
    last.set(key, value);
    return true;
  };
  /** Callers hold desks, their seats or just an id: all three name the same desk. */
  const deskOf = (d) => (typeof d === "string" ? desks.find((x) => x.id === d) : d?.desk ?? d) ?? null;
  const sketch = (desk, fn) => {
    const parts = new Parts();
    parts.in(desk.x, desk.z, desk.rot, fn);
    return parts;
  };
  const hex = (colour) => `#${new THREE.Color(colour).getHexString()}`;

  // --- on and at a desk ---------------------------------------------------------------------
  // The desk's own frame: x runs along the desk top, the chair is at z = -0.71, the top is 0.74 up.
  function setJacket(d, colour) {
    const desk = deskOf(d);
    if (!desk) return;
    const tone = colour == null ? null : hex(colour);
    if (!changed(`jacket:${desk.id}`, tone)) return;
    // hung over the back of the chair: shoulders on top, the rest down behind
    lit.put(`jacket:${desk.id}`, tone && sketch(desk, (b) => b.in(0, -0.71, 0, (b) => {
      const cloth = paint(tone, 0.96);
      b.box(cloth, 0, 0.94, -0.262, 0.52, 0.07, 0.15, 0, -0.08);
      b.box(cloth, 0, 0.52, -0.285, 0.5, 0.44, 0.04, 0, -0.08);
      for (const s of [-1, 1]) b.box(cloth, s * 0.275, 0.5, -0.27, 0.05, 0.4, 0.1, 0, -0.08);
    })));
  }

  function setPaper(d, level) {
    const desk = deskOf(d);
    if (!desk) return;
    const full = Math.round(Math.min(1, Math.max(0, Number(level) || 0)) * 40) / 40; // a centimetre of pile at a time
    if (!changed(`paper:${desk.id}`, full)) return;
    // A pile at the back left corner, as high as the monitors once the context is full. It leans
    // more the higher it gets, and the last tenth has a red sheet on top.
    lit.put(`paper:${desk.id}`, full > 0 && sketch(desk, (b) => {
      const rnd = seeded(`paper:${desk.id}`);
      const top = 0.74 + 0.02 + full * 0.42;
      for (let y = 0.74, k = 0; y < top - 0.001; k++) {
        const h = Math.min(0.045, top - y), lean = k * 0.004;
        const tone = full >= 0.9 && y + h >= top - 0.001 ? "#e2574c" : rnd.pick(PAPER);
        b.box(tone, -0.65 + rnd.range(-0.008, 0.008) - lean, y, 0.21 + rnd.range(-0.01, 0.01), 0.21, h, 0.297, rnd.range(-0.12, 0.12));
        y += h;
      }
    }));
  }

  function setNote(d, on) {
    const desk = deskOf(d);
    if (!desk || !changed(`note:${desk.id}`, Boolean(on))) return;
    // a sticky note on the right-hand monitor, tall enough to show from behind, and an envelope by the keyboard
    lit.put(`note:${desk.id}`, on && sketch(desk, (b) => {
      b.in(0.28, 0.2, -0.16, (b) => {
        b.box("#ffe45c", 0.15, 1.05, -0.02, 0.13, 0.15, 0.008, 0, 0, 0.07);
        b.box("#e9c93a", 0.15, 1.176, -0.02, 0.13, 0.024, 0.009, 0, 0, 0.07);
      });
      b.box("#fdfdfb", 0.02, 0.741, -0.32, 0.23, 0.005, 0.115, 0.18);
      b.box("#d8392e", 0.02, 0.746, -0.32, 0.034, 0.003, 0.034, 0.18);
    }));
  }

  // --- whose desk it is ---------------------------------------------------------------------------
  // A desk nobody has is bare: screens, keyboard, mouse. Whoever has one brings one or two things
  // of their own, and the same ones to whichever desk they are given: the seed their face comes
  // from picks them. Each kind has its own place on the desk, clear of what means something (the
  // paper pile at the back left, the tray at the front left, a laptop on either wing, the note).
  const owned = new Map(); // desk -> the names of what its owner has put there
  function personalThings(b, seed) {
    const rnd = seeded(`things:${seed}`);
    const kinds = Object.keys(THINGS);
    const first = rnd.pick(kinds);
    const picked = [first];
    if (rnd() < 0.45) { // every other desk or so has a second thing, somewhere else on it
      const rest = kinds.filter((k) => THINGS[k].place !== THINGS[first].place);
      picked.push(rnd.pick(rest));
    }
    for (const kind of picked) THINGS[kind].draw(b, rnd);
    return picked;
  }
  function setDeskOwner(d, seed) {
    const desk = deskOf(d);
    if (!desk) return;
    const who = seed == null ? null : String(seed);
    if (!changed(`owner:${desk.id}`, who)) return;
    let names = [];
    lit.put(`things:${desk.id}`, who != null && sketch(desk, (b) => {
      names = personalThings(b, who);
      place.onDesks?.(b, { season: marks.season, top: TOP }); // what the place's calendar leaves where somebody sits
    }));
    owned.set(desk, { seed: who, things: names });
  }
  /** What the owner of that desk has on it, by name (["mug", "plant"]); nothing when nobody has it. */
  const deskThings = (d) => [...(owned.get(deskOf(d))?.things ?? [])];
  /** The seed of whoever has that desk, or null. */
  const deskOwner = (d) => owned.get(deskOf(d))?.seed ?? null;

  // The in-tray: a desk that is told a number of folders has one, and so has the user's own desk
  // even when it is empty, so that whoever brings a folder has somewhere to put it. Nobody tells
  // the scenery whose desk that is; the people mark its seat as taken by "me".
  const trays = new Map(); // desk -> folders in it
  let home = null, homeChecked = -1;
  const drawTray = (desk) => {
    const n = trays.get(desk) ?? 0;
    lit.put(`tray:${desk.id}`, (n > 0 || desk === home) && sketch(desk, (b) => b.in(-0.62, -0.2, 0.1, (b) => {
      const dark = paint("#3b3e43", 0.45), floor = 0.78; // on feet, clear of whatever lies on the desk
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(dark, sx * 0.115, 0.74, sz * 0.155, 0.014, floor - 0.74, 0.014);
      b.box(dark, 0, floor, 0, 0.25, 0.008, 0.33);
      for (const sx of [-1, 1]) b.box(dark, sx * 0.121, floor + 0.008, 0, 0.008, 0.05, 0.33);
      b.box(dark, 0, floor + 0.008, 0.161, 0.25, 0.05, 0.008);
      b.box(dark, 0, floor + 0.008, -0.161, 0.25, 0.018, 0.008);
      const rnd = seeded("in-tray");
      for (let k = 0; k < Math.min(n, 12); k++) { // one folder per finished agent
        b.box(FOLDERS[k % FOLDERS.length], rnd.range(-0.006, 0.006), floor + 0.008 + k * 0.013, rnd.range(-0.008, 0.008), 0.22, 0.012, 0.3, rnd.range(-0.07, 0.07));
      }
    })));
  };
  function setInTray(d, count) {
    const desk = deskOf(d);
    const n = Math.max(0, Math.round(Number(count) || 0));
    if (!desk || (trays.get(desk) ?? 0) === n) return;
    trays.set(desk, n);
    drawTray(desk);
  }
  const findHome = () => {
    const now = desks.find((d) => d.seat?.taken === "me") ?? null;
    if (now === home) return;
    const was = home;
    home = now;
    if (was) drawTray(was);
    if (now) drawTray(now);
  };

  // --- equipment: shells and dev servers -------------------------------------------------------
  // At a desk it is a laptop on a stand beside the monitors, a terminal open on it. Without a desk
  // it is a unit in the server closet. Either way it keeps its place for as long as it exists.
  const gear = new Map(); // id -> { id, label, running, desk, place: "desk" | "rack" | null, slot, at, box }
  const slots = [...marks.racks].sort((a, b) => a.row - b.row || a.col - b.col); // the top row fills first
  const rackSheet = new signs.Sheet(1024, 1020);
  const [gridCols, gridRows] = signs.RACK_GRID;
  const FACE = { w: 0.54, h: 0.38 };
  if (slots.length) {
    const list = [];
    slots.forEach((s, i) => {
      const uv = cell([(i % gridCols) / gridCols, Math.floor(i / gridCols) / gridRows, 1 / gridCols, 1 / gridRows]);
      const out = s.d / 2 + 0.001, y = s.y + s.h / 2;
      list.push({ x: s.x + Math.sin(s.ry) * out, y, z: s.z + Math.cos(s.ry) * out, ry: s.ry, ...FACE, uv });
      list.push({ x: s.x - Math.sin(s.ry) * out, y, z: s.z - Math.cos(s.ry) * out, ry: s.ry + Math.PI, ...FACE, uv }); // the same again on the back
    });
    // a little light of their own: nobody is in the closet after dark, so no lamp comes on there, and the labels still have to be read
    group.add(quads(list, surface({ map: rackSheet.texture, emissive: "#ffffff", emissiveMap: rackSheet.texture, emissiveIntensity: 0.2 })));
  }

  const laptop = (b, s) => b.in(s * 0.6, -0.19, s * 0.42, (b) => {
    const deck = 0.85, tilt = 0.3, lid = 0.2;
    const frame = paint("#c3c7cc", 0.35, 0.8), shell = paint("#3a3d42", 0.38, 0.8); // aluminium, bare and dark
    for (const t of [-1, 1]) b.box(frame, t * 0.13, 0.74, 0, 0.012, deck - 0.752, 0.17); // the stand: whatever lies on the desk fits under it
    b.box(frame, 0, deck - 0.012, 0, 0.272, 0.012, 0.2);
    b.box(shell, 0, deck, 0, 0.3, 0.014, 0.21);
    b.box("#17181b", 0, deck + 0.014, -0.015, 0.25, 0.002, 0.1);
    // the lid, hinged at the back edge and leaning away from the chair
    b.box(shell, 0, deck + 0.014 + (lid / 2) * Math.cos(tilt) - lid / 2, 0.105 + (lid / 2) * Math.sin(tilt), 0.3, lid, 0.012, 0, tilt);
  });
  /** What glows on a laptop: the terminal on its screen and a lamp on the back of the lid. */
  const laptopGlow = (b, s, running, seed) => b.in(s * 0.6, -0.19, s * 0.42, (b) => {
    const deck = 0.85, tilt = 0.3, lid = 0.2, rnd = seeded(`terminal:${seed}`);
    const up = [Math.cos(tilt), Math.sin(tilt)], out = [Math.sin(tilt), -Math.cos(tilt)]; // [y, z] along the lid, and out of its screen
    const cy = deck + 0.014 + (lid / 2) * up[0], cz = 0.105 + (lid / 2) * up[1];
    const on = (color, x, along, depth, w, h, blink = null) => { // a patch on the lid: `along` up it, `depth` out of the screen
      b.box(color, x, cy + along * up[0] + depth * out[0] - h / 2, cz + along * up[1] + depth * out[1], w, h, 0.002, 0, tilt, 0, blink);
    };
    on(running ? TERMINAL.on : TERMINAL.off, 0, 0, 0.007, 0.274, 0.174);
    const rows = running ? 5 : 1;
    for (let k = 0; k < rows; k++) { // lines of output, ragged on the right as seen from the chair
      const w = k === rows - 1 ? 0.05 : rnd.range(0.09, 0.23);
      on(running ? TERMINAL.text : TERMINAL.idle, 0.122 - w / 2, 0.062 - k * 0.029, 0.009, w, 0.011);
      if (k === rows - 1) on(running ? TERMINAL.text : TERMINAL.idle, 0.122 - w - 0.014, 0.062 - k * 0.029, 0.009, 0.012, 0.016, running ? { off: TERMINAL.on, rate: 6, phase: rnd() * 6 } : null);
    }
    on(running ? TERMINAL.lamp : TERMINAL.standby, 0, 0.03, -0.008, 0.05, 0.03, running ? { off: TERMINAL.lampOff, rate: 4.2, phase: rnd() * 6 } : null);
  });

  function setEquipment(list) {
    const ids = new Set(); // an id given twice counts once: each piece has one place
    const wanted = (list ?? [])
      .map((it) => ({ id: String(it.id), label: String(it.label ?? ""), running: Boolean(it.running), desk: deskOf(it.desk) }))
      .filter((it) => !ids.has(it.id) && ids.add(it.id));
    if (!changed("equipment", JSON.stringify(wanted.map((it) => [it.id, it.label, it.running, it.desk?.id ?? null])))) return;
    // whoever was here before keeps their place
    const atDesk = new Map(), inRack = new Array(slots.length).fill(null);
    const seat = (desk) => atDesk.get(desk) ?? atDesk.set(desk, new Array(DESK_SLOTS).fill(null)).get(desk);
    const next = new Map();
    for (const it of wanted) {
      const was = gear.get(it.id);
      if (was?.desk === it.desk && was.place === "desk" && !seat(it.desk)[was.slot]) seat(it.desk)[was.slot] = it;
      else if (was?.desk === it.desk && was?.place === "rack" && !inRack[was.slot]) inRack[was.slot] = it;
      else continue;
      next.set(it.id, { ...it, place: was.place, slot: was.slot });
    }
    for (const it of wanted) {
      if (next.has(it.id)) continue;
      let place = null, slot = it.desk ? seat(it.desk).indexOf(null) : -1;
      if (slot >= 0) { place = "desk"; seat(it.desk)[slot] = it; }
      else if ((slot = inRack.indexOf(null)) >= 0) { place = "rack"; inRack[slot] = it; }
      next.set(it.id, { ...it, place, slot });
    }
    // draw: the laptops, then the closet
    for (const id of gear.keys()) { lit.put(`gear:${id}`, null); glow.put(`gear:${id}`, null); }
    gear.clear();
    for (const it of next.values()) {
      gear.set(it.id, it);
      if (it.place === "desk") {
        const s = it.slot === 0 ? 1 : -1, key = `gear:${it.id}`; // the first to the right of the monitors, the second to the left
        lit.put(key, sketch(it.desk, (b) => laptop(b, s)));
        glow.put(key, sketch(it.desk, (b) => laptopGlow(b, s, it.running, it.id)));
        let w = null;
        sketch(it.desk, (b) => { w = b.world(s * 0.6, -0.17); });
        it.at = { x: w.x, y: 1.0, z: w.z };
        it.box = new THREE.Box3(new THREE.Vector3(w.x - 0.21, 0.74, w.z - 0.21), new THREE.Vector3(w.x + 0.21, 1.1, w.z + 0.21));
      } else if (it.place === "rack") {
        const s = slots[it.slot], out = s.d / 2 + 0.004, sin = Math.sin(s.ry), cos = Math.cos(s.ry);
        it.at = { x: s.x + sin * (out + 0.05), y: s.y + s.h / 2, z: s.z + cos * (out + 0.05) };
        const along = Math.abs(sin) > 0.7; // racks that face east or west lie the other way round
        const hx = along ? s.d / 2 : 0.3, hz = along ? 0.3 : s.d / 2;
        it.box = new THREE.Box3(new THREE.Vector3(s.x - hx, s.y, s.z - hz), new THREE.Vector3(s.x + hx, s.y + s.h + (s.row === 0 ? 0.12 : 0.02), s.z + hz));
        const rnd = seeded(`unit:${it.id}`), key = `gear:${it.id}`, lamps = new Parts();
        lamps.in(s.x, s.z, s.ry, (b) => {
          signs.RACK_LAMPS.forEach(([u, v], k) => {
            if (!it.running && k > 0) return; // idle: one steady amber lamp
            const x = (u - 0.5) * FACE.w, y = s.y + s.h / 2 + (0.5 - v) * FACE.h - 0.013;
            const tone = it.running ? (k === 2 && rnd() < 0.5 ? "#ffd166" : TERMINAL.lamp) : TERMINAL.standby;
            const blink = () => (it.running ? { off: "#123a24", rate: rnd.range(3, 13), phase: rnd() * 6, duty: rnd.range(-0.5, 0.4) } : null);
            b.box(tone, x, y, out, 0.026, 0.026, 0.006, 0, 0, 0, blink());
            b.box(tone, -x, y, -out, 0.026, 0.026, 0.006, 0, 0, 0, blink());
          });
        });
        glow.put(key, lamps);
      } else { // no room left: still findable, at the closet door
        it.at = marks.closet ? { ...marks.closet } : null;
        it.box = null;
      }
    }
    rackSheet.draw((ctx, w, h) => signs.rackLabels(ctx, w, h, inRack));
  }
  if (slots.length) rackSheet.draw((ctx, w, h) => signs.rackLabels(ctx, w, h, []));

  const hit = new THREE.Vector3();
  /** The id of the equipment a three.js Raycaster points at (the nearest, if several), or null. */
  function pickEquipment(raycaster) {
    let best = null, bestD = Infinity;
    for (const it of gear.values()) {
      if (!it.box || !raycaster.ray.intersectBox(it.box, hit)) continue;
      const d = hit.distanceToSquared(raycaster.ray.origin);
      if (d < bestD) { bestD = d; best = it.id; }
    }
    return best;
  }

  // --- print that is drawn again while Hotdesk runs -----------------------------------------------
  // A sheet that follows what the agents do from one moment to the next (which tool each helper
  // is in, what each has cost) is drawn again at most every so many seconds: the first change
  // shows with the next frame, whatever comes within that time shows together when it is over.
  // `update` draws what is due. Drawing is the lesser part of it (a tenth of a millisecond or a
  // few): the sheet's picture is then handed to the graphics card anew in the next frame that
  // has it in view, which is under a millisecond in Chrome and several in Safari's engine.
  const AGAIN = { screen: 2, bill: 5 }; // seconds from one drawing of a sheet to its next
  const due = new Set(); // { every, drawn, paint() }: sheets with something new to show
  const redraw = (now) => {
    for (const item of due) {
      if (now - item.drawn < item.every) continue;
      due.delete(item);
      item.drawn = now;
      try {
        item.paint();
      } catch (err) { // a sheet that fails to draw must not stop the frame it was due in
        console.error("office scenery: a sheet could not be drawn on", err);
      }
    }
  };

  // --- screens: the slide of a meeting, and who has dialled in ------------------------------------
  // Each screen has its sheet from the start and keeps its face out of sight until there is
  // something to show. (Made when the first meeting began, it was a texture, a geometry and,
  // in an office nobody had dialled into, a program of the graphics card made while Hotdesk ran.)
  const walls = marks.screens.map((def) => {
    const sheet = def.w > 1.4 ? new signs.Sheet(1024, 576) : new signs.Sheet(640, 360);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.h), new THREE.MeshBasicMaterial({ map: sheet.texture, color: "#e9e9e9" }));
    mesh.position.set(def.x, def.y, def.z);
    mesh.rotation.y = def.ry;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    group.add(mesh);
    const s = { ...def, slide: null, faces: [], sheet, mesh, every: AGAIN.screen, drawn: -Infinity };
    s.paint = () => {
      sheet.draw((ctx, w, h) => signs.screen(ctx, w, h, s.slide, s.faces, words));
      mesh.visible = true;
    };
    return s;
  });
  const call = walls.find((s) => s.remote) ?? null;
  const show = (s) => {
    if (s.slide == null && !s.faces.length) { // off: the dark panel underneath is all there is
      s.mesh.visible = false;
      due.delete(s);
    } else due.add(s);
  };
  /**
   * What the screens of that room show of the meeting in it: `{ title, rows: [{ name, task, tool }] }`
   * (what the group was called together for, and who sits there with their task and the tool
   * they are in, null between two), or just the title as a text. Null or "" turns the slide off.
   */
  function setMeetingScreen(room, what) {
    const given = what != null && typeof what === "object" ? what : { title: what };
    const slide = {
      title: given.title == null ? "" : String(given.title),
      rows: (Array.isArray(given.rows) ? given.rows : []).map((row) => ({ name: String(row?.name ?? ""), task: String(row?.task ?? ""), tool: row?.tool ? String(row.tool) : null })),
    };
    const shown = slide.title || slide.rows.length ? slide : null;
    if (!changed(`screen:${room}`, JSON.stringify(shown))) return;
    for (const s of walls) {
      if (s.room !== room) continue;
      s.slide = shown;
      show(s);
    }
  }
  /** The slide of that room as it was last told, `{ title, rows }`, or null while its screens are off. */
  const meetingScreen = (room) => {
    const slide = walls.find((s) => s.room === room)?.slide;
    return slide ? { title: slide.title, rows: slide.rows.map((row) => ({ ...row })) } : null;
  };
  function setRemote(list) {
    if (!call) return;
    const faces = (list ?? []).map((a) => ({ id: String(a.id), name: a.name ?? String(a.id), state: a.state, machine: a.machine ?? "", seed: a.seed ?? String(a.id) }));
    if (!changed("remote", JSON.stringify(faces))) return;
    call.faces = faces;
    show(call);
  }
  /** Where on the screen of the call that agent's face is. */
  function remoteAt(id) {
    const k = call ? call.faces.findIndex((a) => a.id === String(id)) : -1;
    if (k < 0) return null;
    const tiles = signs.callTiles(call.faces.length, call.slide != null, 16 / 9);
    const [tx, ty, tw, th] = tiles[Math.min(k, tiles.length - 1)];
    const across = (tx + tw / 2 - 0.5) * call.w;
    return { x: call.x + across * Math.cos(call.ry), y: call.y + (0.5 - ty - th / 2) * call.h, z: call.z - across * Math.sin(call.ry) };
  }

  // --- the team boards --------------------------------------------------------------------------
  let boardSheet = null, boardNotes = [];
  let tally = null; // what Hotdesk counts, as last told (setTally): the boards have a line of it
  const paintBoards = () => boardSheet?.draw((ctx, w, h) => signs.board(ctx, w, h, boardNotes, words, tally?.waits ?? null));
  function setBoards(notes) {
    const list = (notes ?? []).map((n) => ({ name: String(n.name ?? "?"), column: n.column, color: n.color == null ? null : hex(n.color) }));
    if (!changed("boards", JSON.stringify(list))) return;
    if (!boardSheet) { // until the first call the boards keep their made-up notes
      boardSheet = new signs.Sheet(1120, 770);
      marks.boards.map = boardSheet.texture;
      marks.boards.needsUpdate = true;
    }
    boardNotes = list;
    paintBoards();
  }

  // --- what Hotdesk counts -----------------------------------------------------------------------
  // The days since anybody pushed with force, on whichever of the place's posters count
  // (`marks.counting`, set by the poster kind), and how long people waited today for an answer,
  // along the foot of the team boards. Both change a few times a day at most.
  const counting = marks.counting ?? [];
  let tallyDrawings = 0;
  last.set("tally", "null");
  /**
   * What Hotdesk counts: `{ forcePush: { days, record } | null, waits: { count, median,
   * longest } | null }` (the waits in ms), or null while nothing is known.
   */
  function setTally(given) {
    const next = given == null ? null : JSON.parse(JSON.stringify({ forcePush: given.forcePush ?? null, waits: given.waits ?? null }));
    if (!changed("tally", JSON.stringify(next))) return;
    tally = next;
    tallyDrawings++;
    for (const poster of counting) {
      try {
        poster.sheet.draw((ctx, w, h) => poster.draw(ctx, w, h, tally));
      } catch (err) { // a poster that fails to draw must not stop the people
        console.error(`office scenery: the poster "${poster.art}" could not be drawn`, err);
      }
    }
    paintBoards();
  }
  /** What was last told of it, which posters count, and how often they and the boards were drawn again for it. */
  const tallyShown = () => ({ tally: tally && JSON.parse(JSON.stringify(tally)), posters: counting.map((poster) => poster.art), drawings: tallyDrawings });

  // --- things on walls ------------------------------------------------------------------------------
  let frameSheet = null;
  function setEmployeeOfMonth(who) {
    if (!marks.frame) return;
    const first = !frameSheet;
    const key = who ? JSON.stringify([who.name, who.turns, who.seed]) : "";
    if (!changed("employee", key) && !first) return;
    if (first) {
      const f = marks.frame;
      frameSheet = new signs.Sheet(420, 560);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.h), surface({ map: frameSheet.texture }));
      sheet.position.set(f.x, f.y, f.z);
      sheet.rotation.y = f.ry;
      group.add(sheet);
    }
    frameSheet.draw((ctx, w, h) => signs.employee(ctx, w, h, who ?? null, today(), words));
  }
  setEmployeeOfMonth(null); // the frame hangs there from the start, vacant

  // The place's sign that can be shut (`marks.notice`, set by whatever builds it): its closed face
  // is drawn the first time it is needed.
  let shut = null;
  function setNotice(kind, on) {
    const sign = marks.notice;
    if (kind !== "closed" || !sign || !changed(`notice:${kind}`, Boolean(on))) return;
    if (on) shut ??= sign.closed();
    sign.material.map = on ? shut : sign.open;
  }

  // The day's bill: what each of the people has cost today, the sum, and how much of the
  // limits is used. Where it hangs, what it is and every word on it are the place's own: a kind
  // of its furniture puts up a sheet and says how it is drawn (`marks.bill`, the top of
  // build.js). The sheet is made with the office and drawn on again; a place without one has no bill.
  const till = marks.bill ?? null;
  const amount = (value) => (Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : null); // to the cent: a sheet is not drawn again for less
  const limit = (given) => { // to the hundredth and the minute; one in money says what was spent of how much, where it knows
    const used = Number(given?.used);
    if (!given || !Number.isFinite(used)) return null;
    const resets = Number(given.resets), money = given.usd != null && given.limit != null ? { usd: amount(Number(given.usd)), limit: amount(Number(given.limit)) } : null;
    return { used: Math.round(Math.max(0, used) * 100) / 100, resets: Number.isFinite(resets) && resets > 0 ? Math.round(resets / 60_000) * 60_000 : null, ...money };
  };
  const bill = { every: AGAIN.bill, drawn: -Infinity, shown: null, drawings: 0, paint: null };
  if (till) {
    bill.paint = () => {
      bill.drawings++;
      till.sheet.draw((ctx, w, h) => till.paint(ctx, w, h, bill.shown));
    };
    bill.paint(); // its empty face, until somebody is heard of
    last.set("bill", "null");
  }
  /**
   * The bill of the day: `{ rows: [{ name, usd, today }], usd, today, gone, usage }`, or null
   * while nothing is known. In a row and in the sums, `usd` is what the sessions have cost
   * since they began and `today` what the day has cost (null where that is not known);
   * `gone` is what of the day's sum is theirs who have left and have no row any more (null
   * when nobody says); `usage` is `{ fiveHour, sevenDay, spend }`, each `{ used, resets }`
   * (how much of that limit is used, from 0 to 1, and when it starts anew, in ms) or null.
   * `spend` is a limit in money: it can be passed, and has `usd` and `limit` where both are known.
   */
  function setBill(given) {
    if (!till) return;
    const rows = (Array.isArray(given?.rows) ? given.rows : []).map((row) => ({ name: String(row?.name ?? "?"), usd: amount(row?.usd) ?? 0, today: amount(row?.today) }));
    const five = limit(given?.usage?.fiveHour), seven = limit(given?.usage?.sevenDay), spend = limit(given?.usage?.spend);
    const next = given == null ? null : {
      rows, usd: amount(given.usd) ?? 0, today: amount(given.today), gone: amount(given.gone), usage: five || seven || spend ? { fiveHour: five, sevenDay: seven, spend } : null,
    };
    if (!changed("bill", JSON.stringify(next))) return;
    bill.shown = next;
    due.add(bill);
  }
  /**
   * The place's sign for the bill: `{ bill, drawings }`, what it was last told (as it is drawn:
   * money to the cent, the limits to the hundredth) and how often its sheet has been drawn on.
   * Null in a place that brings none.
   */
  const billSign = () => (till ? { bill: bill.shown && JSON.parse(JSON.stringify(bill.shown)), drawings: bill.drawings } : null);

  // --- the lifts: doors and cars -----------------------------------------------------------------
  // Two leaves per doorway that part in the middle and slide into the wall on either side. The
  // people ask for a door and watch how far it has got before they step through it. All the
  // leaves are one instanced mesh; the lamp beside a door is green while its car is here for
  // somebody.
  //
  // Behind each door a car (build.js made it, `ride(y)` moves it). It is here, or a storey down
  // and out of sight, or on a run between the two, which it finishes before it starts another.
  // A door opens only on a car that is here, so whoever asks for a door gets the car first; a
  // car leaves only behind a door that is shut. It stays where its last run took it.
  const DOOR_SECONDS = 1.0; // each way
  const DOOR_TRAVEL = 0.88; // of half the doorway: an open leaf still shows its edge in the frame
  const CAR_SECONDS = 1.2; // a run, down or up
  const LEVELLING = 0.2; // of a run up: with this much left the car is less than a step below the floor, and its door starts to open
  const doors = (marks.lifts ?? []).map((d) => ({
    ...d, want: 0, at: 0, lamp: null,
    // `at` 0 is here and 1 below, `want` where it is asked to be, `to` where the run under way ends; `riders` stand in it this frame
    car: { want: 0, to: null, at: 0, y: 0, riders: [] },
  }));
  // per door: two leaves, and the darker edge of each where they meet
  const leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surface({ rough: 0.4, metal: 0.55 }), Math.max(1, doors.length * 4)); // brushed steel, as the cabins are
  leaves.count = doors.length * 4;
  leaves.frustumCulled = false;
  leaves.receiveShadow = true;
  group.add(leaves);
  const steel = new THREE.Color("#c5cbd1"), edge = new THREE.Color("#7b838c");
  doors.forEach((d, i) => { for (let k = 0; k < 4; k++) leaves.setColorAt(i * 4 + k, k < 2 ? steel : edge); });
  const ease = (t) => t * t * (3 - 2 * t);
  const spot = new THREE.Object3D();
  /** True while the car of that lift stands at this floor, or is about to: its door may open. */
  const here = (d) => (d.car.to == null ? d.car.at === 0 : d.car.to === 0 && d.car.at <= LEVELLING);
  const drawDoor = (d, i) => {
    const open = ease(d.at), leaf = d.len / 2, cos = Math.cos(d.ry), sin = Math.sin(d.ry);
    const slid = (open * DOOR_TRAVEL * d.len) / 2;
    const put = (k, along, width, thick) => {
      spot.position.set(d.x + along * cos, 0.64, d.z - along * sin);
      spot.rotation.y = d.ry;
      spot.scale.set(width, 1.28, thick);
      spot.updateMatrix();
      leaves.setMatrixAt(i * 4 + k, spot.matrix);
    };
    [-1, 1].forEach((s, k) => {
      put(k, s * (leaf / 2 + slid), leaf, 0.045);
      put(k + 2, s * (0.008 + slid), 0.016, 0.055);
    });
    leaves.instanceMatrix.needsUpdate = true;
    const lit = d.at > 0 || (d.want === 1 && here(d));
    if (lit === d.lamp) return;
    d.lamp = lit;
    const lamp = new Parts();
    lamp.in(d.x, d.z, d.ry, (b) => b.box(lit ? "#7dffb0" : "#5b4a2c", d.len / 2 + 0.2, 1.1, d.face + 0.014, 0.07, 0.045, 0.004));
    glow.put(`liftlamp:${i}`, lamp);
  };
  /** Puts the car of a lift where its run has got to: it sets off slowly and arrives slowly, and is fast where nobody sees it. */
  const drawCar = (d) => {
    const car = d.car;
    car.y = -(d.sink ?? 0) * car.at * car.at;
    d.ride?.(car.y);
  };
  // When Hotdesk opens, the first car of each core is away and the others are here.
  doors.forEach((d, i) => {
    if (d.ride && doors.findIndex((o) => o.core === d.core) === i && doors.some((o, k) => k !== i && o.core === d.core)) d.car.at = d.car.want = 1;
    drawCar(d);
    drawDoor(d, i);
  });
  /**
   * Opens or shuts the door of lift `i` (as in `spots.lifts`); it takes about a second. A door
   * that is asked to open while its car is away opens when the car has come.
   */
  function setLiftDoor(i, open) {
    const d = doors[i];
    if (!d) return;
    d.want = open ? 1 : 0;
    if (open) d.car.want = 0;
    drawDoor(d, i); // the lamp answers at once
  }
  /** How far open the door of lift `i` is, from 0 (shut) to 1. */
  const liftDoorOpen = (i) => (doors[i] ? ease(doors[i].at) : 0);
  /**
   * Sends the car of lift `i` down (`below` true) or has it come back. It goes once its door has
   * shut. False, and nothing happens, when it is to go down while somebody wants its door open.
   * `atOnce` puts a car that stands still behind a shut door there without the run, for an office
   * nobody has seen yet.
   */
  function setLiftCar(i, below, atOnce = false) {
    const d = doors[i];
    if (!d?.ride || (below && d.want === 1)) return false;
    const car = d.car;
    car.want = below ? 1 : 0;
    if (atOnce && car.to == null && d.at === 0 && car.at !== car.want) {
      car.at = car.want;
      drawCar(d);
    }
    return true;
  }
  /** Where the car of lift `i` is: 0 at this floor, 1 a storey down and out of sight, between the two on a run. */
  const liftCarAt = (i) => doors[i]?.car.at ?? 0;
  /**
   * Stands `object` (whoever is in the car of lift `i`) on the car's floor for this frame: its
   * height is the car's now, and again once the car has moved. Asked anew every frame.
   */
  function liftCarry(i, object) {
    const car = doors[i]?.car;
    if (!car) return;
    object.position.y = car.y;
    if (car.riders.length < 64) car.riders.push(object);
  }
  let doorsAt = null;
  const moveLifts = (t) => {
    const dt = doorsAt == null ? 0 : Math.min(0.1, Math.max(0, t - doorsAt));
    doorsAt = t;
    doors.forEach((d, i) => {
      const car = d.car;
      if (car.to == null && car.at !== car.want && d.at === 0) car.to = car.want; // a run starts behind a shut door
      if (car.to != null) {
        const step = dt / CAR_SECONDS;
        car.at = car.to > car.at ? Math.min(1, car.at + step) : Math.max(0, car.at - step);
        if (car.at === car.to) car.to = null;
        drawCar(d);
      }
      for (const rider of car.riders) rider.position.y = car.y;
      car.riders.length = 0;
      const want = d.want === 1 && !here(d) ? 0 : d.want; // no door opens on an empty shaft
      if (d.at === want) return;
      const step = dt / DOOR_SECONDS;
      d.at = want > d.at ? Math.min(1, d.at + step) : Math.max(0, d.at - step);
      drawDoor(d, i);
    });
  };

  // The small notices on walls and doors: each is drawn by the place (`place.decals[art]`), all of
  // them on one sheet, one under the other.
  if (marks.decals.length) {
    const cells = marks.decals.map((d) => ({ d, w: Math.max(8, Math.round(d.w * DECAL_PX)), h: Math.max(8, Math.round(d.h * DECAL_PX)), uv: null }));
    const sw = Math.max(...cells.map((c) => c.w)), sh = cells.reduce((sum, c) => sum + c.h, 0);
    const sheet = new signs.Sheet(sw, sh);
    sheet.draw((ctx) => {
      ctx.clearRect(0, 0, sw, sh);
      let y = 0;
      for (const c of cells) {
        ctx.save();
        ctx.translate(0, y);
        ctx.beginPath(); ctx.rect(0, 0, c.w, c.h); ctx.clip();
        ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
        place.decals[c.d.art](ctx, c.w, c.h, marks.season);
        ctx.restore();
        c.uv = cell([0, y / sh, c.w / sw, c.h / sh]);
        y += c.h;
      }
    });
    group.add(quads(cells.map((c) => ({ ...c.d, uv: c.uv })), surface({ map: sheet.texture })));
  }

  return {
    setJacket, setPaper, setNote, setInTray, setBoards, setMeetingScreen, meetingScreen, setEmployeeOfMonth, setNotice, setBill, billSign, setTally, tallyShown,
    setEquipment, pickEquipment, setRemote, remoteAt, setLiftDoor, liftDoorOpen, setLiftCar, liftCarAt, liftCarry, setDeskOwner, deskOwner, deskThings,
    /** Where that piece of equipment is, for the camera and a label. */
    equipmentAt(id) {
      const at = gear.get(String(id))?.at;
      return at ? { ...at } : null;
    },
    /** What is not on a mesh at the moment: `drop(thing)` frees it (build.js, dispose). */
    dispose(drop) {
      drop(rackSheet.texture);
      drop(shut);
      drop(marks.notice?.open);
      drop(marks.notice?.material);
    },
    /** Once a frame, with the time in seconds. */
    update(t) {
      if (t - homeChecked > 0.5) { // the user may have booked another desk
        homeChecked = t;
        findHome();
      }
      moveLifts(t);
      if (due.size) redraw(t);
      lit.update(t);
      glow.update(t);
    },
  };
}
