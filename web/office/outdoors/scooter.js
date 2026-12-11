// A motor scooter for out of doors: the step-through kind a warm city is full of, parked. A
// leg shield that leans out over the front wheel, a flat board for the feet, a body that
// swells under a long saddle for two and runs out in a tail with its lamp, small fat wheels,
// bars in a cowl with the head lamp in it, two mirrors. No maker's and no model's. It is the
// size of the office's people (web/people/looks.js: 1.41 m tall and short in the leg), as the
// bicycle is: wheels of 41 cm, the saddle at 0.6 m, the bars at 0.85. It names no place.
//
//   scooter(into, colour, { y = 0, seat, pillion = seat, box = false, basket = false, helmet = null })
//
// draws one into the frame the batch `into` is in (`b.in(x, z, ry, (c) => scooter(c, "#c8352e"))`),
// its nose towards +z and its wheels on height `y`. It stands on its side stand: it leans to
// its left (+x) and its front wheel is turned that way, so a row of them wants 0.75 m each.
// `colour` is its paint. `seat` and `pillion` are the saddle's colours (the rider's part and
// the part behind it: two of them make a two-tone saddle); `box` puts a top box on a carrier
// behind the saddle, as a motorcycle taxi or a delivery has; `basket` hangs a basket before
// the leg shield; `helmet` is the colour of a helmet hung over the left mirror.
//
// 800 triangles; a box is 78 more, a basket 20, a helmet 56 (`batch.triangles` before and
// after says exactly). Its shapes are worked out once for the page, the first time one is
// drawn, already leaning and with the wheel turned, one shape for each stuff it is made of:
// drawing a scooter writes those into the batch and makes nothing.
//
// `SCOOTER` says where things are on it, for whoever parks them in a row or stands beside one.
import * as THREE from "three";
import { paint } from "../geo.js";

const R = 0.205; // a wheel's radius, tyre and all
const REAR = -0.5, FRONT = 0.52; // where the hubs are, along the scooter
const LEAN = (9 * Math.PI) / 180, STEER = 0.42; // how far it leans on its stand, and how far the front wheel is turned, both to the left
const RAKE = (24 * Math.PI) / 180, HEAD = [0, 0.5, 0.4]; // the steering turns about a line through HEAD that leans back by RAKE

/** Where things are on the scooter `scooter` draws: metres, y from the ground, z from its middle (the front is +z), before it leans. */
export const SCOOTER = {
  wheel: R, // the radius of a wheel
  hubs: [REAR, FRONT], // where the rear and the front hub are along it
  saddle: [0.59, -0.3], // [y, z] of the top of the saddle where the rider sits; the pillion's is 4 cm higher, behind
  tall: 1.04, // the top of its mirrors
  long: [-0.83, 0.73], // where it begins and ends: the foot of the plate's holder and the front of the front tyre
  wide: 0.58, // from the end of one grip to the end of the other
  lean: LEAN, // how far it leans to its left (+x) on its stand: its top is 0.15 m to that side
};

// What it is made of besides its paint: a saddle's vinyl, rubber, black plastic, the alloy of a
// rim, bare steel, an engine's cast case, an exhaust gone dull, the lenses of its lamps, a plate.
const lacquer = (colour) => paint(colour, 0.4);
const VINYL = "#26221f", vinyl = (colour) => paint(colour, 0.6);
const RUBBER = paint("#1a1b1e", 0.95), TRIM = paint("#25272b", 0.6), ALLOY = paint("#aab0b6", 0.4, 1), STEEL = paint("#b9bfc6", 0.35, 1);
const CASE = paint("#80858b", 0.55, 0.7), PIPE = paint("#4a4c50", 0.42, 0.9);
const LENS = paint("#e4e9ec", 0.12, 0.5), RED = paint("#b3241f", 0.25), AMBER = paint("#e8922a", 0.28), PLATE = paint("#f2f2ee", 0.5);

// --- how its shapes are made --------------------------------------------------------------------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const middle = (points) => points.reduce((m, p) => [m[0] + p[0] / points.length, m[1] + p[1] / points.length, m[2] + p[2] / points.length], [0, 0, 0]);

/**
 * A skin over a row of rings, each the same number of [x, y, z] going the same way round: a
 * body, a saddle, a tyre. Its normals turn from one face to the next, so it is round to the
 * light however few its faces. `open` leaves the rings unjoined (a band, seen from outside
 * only); `caps` closes the "start", the "end" or both with a flat face; `about` is a point
 * the skin faces away from, for one whose rings do not go round a middle of their own.
 */
function loft(rings, { open = false, caps = "", about = null } = {}) {
  const m = rings.length, n = rings[0].length, cols = open ? n - 1 : n, mids = rings.map(middle);
  const faces = [];
  let vote = 0;
  for (let j = 0; j < m - 1; j++) {
    const from = about ?? middle([mids[j], mids[j + 1]]);
    for (let i = 0; i < cols; i++) {
      const k = (i + 1) % n;
      for (const corners of [[[j, i], [j, k], [j + 1, k]], [[j, i], [j + 1, k], [j + 1, i]]]) {
        const [a, b, c] = corners.map(([r, q]) => rings[r][q]), facing = cross(sub(b, a), sub(c, a));
        if (dot(facing, facing) < 1e-16) continue; // no area: two of its points are one
        vote += dot(facing, sub(middle([a, b, c]), from));
        faces.push({ corners, facing });
      }
    }
  }
  const out = vote >= 0 ? 1 : -1, position = [], normal = [];
  const turned = rings.map((ring) => ring.map(() => [0, 0, 0]));
  for (const { corners, facing } of faces) for (const [r, q] of corners) for (let k = 0; k < 3; k++) turned[r][q][k] += out * facing[k];
  for (const { corners } of faces) {
    for (const [r, q] of out > 0 ? corners : [corners[0], corners[2], corners[1]]) {
      const t = turned[r][q], l = Math.hypot(...t) || 1;
      position.push(...rings[r][q]);
      normal.push(t[0] / l, t[1] / l, t[2] / l);
    }
  }
  for (const [name, j, next] of [["start", 0, 1], ["end", m - 1, m - 2]]) {
    if (!caps.includes(name)) continue;
    const away = about ? sub(mids[j], about) : sub(mids[j], mids[next]);
    for (let i = 0; i < n; i++) {
      const a = mids[j], b = rings[j][i], c = rings[j][(i + 1) % n], facing = cross(sub(b, a), sub(c, a)), l = Math.hypot(...facing);
      if (l < 1e-8) continue;
      const way = dot(facing, away) >= 0 ? 1 : -1;
      position.push(...a, ...(way > 0 ? [...b, ...c] : [...c, ...b]));
      for (let k = 0; k < 3; k++) normal.push((way * facing[0]) / l, (way * facing[1]) / l, (way * facing[2]) / l);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** `n` points round a middle [u, v], `wide` to either side and `up` and `down` from it: a box with its corners taken off, rounder the nearer `power` is to 1. */
const round = (n, u, v, wide, up, down = up, power = 0.55) => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), soft = (t) => Math.sign(t) * Math.abs(t) ** power;
  return [u + wide * soft(c), v + (s >= 0 ? up : down) * soft(s)];
});
/** A ring across the scooter at `z` (its points [x, y]), and one that lies level at height `y` (its points [x, z]). */
const across = (z, points) => points.map(([x, y]) => [x, y, z]);
const level = (y, points) => points.map(([x, z]) => [x, y, z]);
/** A circle of `n` points about the line a wheel turns on, `r` out from it and `x` along it. */
const circle = (x, r, n) => Array.from({ length: n }, (_, k) => [x, r * Math.cos((k / n) * Math.PI * 2), r * Math.sin((k / n) * Math.PI * 2)]);
/** A round bar from one point to another, `sides` round; closed at its ends where they show. */
const bar = (a, b, r, sides = 4, closed = false) => {
  const d = new THREE.Vector3(...sub(b, a)), g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, !closed);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
/** A lump round its middle, [sx, sy, sz] to either side, of `round` faces about and `high` rows: a cowl, a lens, the head of a mirror. */
const lump = (at, size, about = 4, high = 2) => new THREE.SphereGeometry(1, about, high).scale(...size).translate(...at);
/** A lens, or the head of a mirror: round as seen along the scooter, `about` sides to it, and bulging to the front and the back. */
const disc = (at, size, about = 6) => new THREE.SphereGeometry(1, about, 2).rotateX(Math.PI / 2).scale(...size).translate(...at);

/** Turns what is steered (the front wheel and all that turns with it), and leans the whole scooter onto its stand. */
const TURNED = (() => {
  const axis = new THREE.Vector3(0, Math.cos(RAKE), -Math.sin(RAKE)), head = new THREE.Matrix4().makeTranslation(...HEAD);
  return head.clone().multiply(new THREE.Matrix4().makeRotationAxis(axis, STEER)).multiply(head.clone().invert());
})();
const LEANT = new THREE.Matrix4().makeRotationZ(-LEAN);

/** Every shape of the scooter by the stuff it is of, as `Batch.put` takes them; worked out the first time one is drawn. */
let shapes = null;
function made() {
  if (shapes) return shapes;
  const stuff = new Map();
  /** Adds a geometry to the shape of one stuff; `steered` for what turns with the bars. */
  const add = (name, geometry, steered = false) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (steered) g.applyMatrix4(TURNED);
    g.applyMatrix4(LEANT);
    if (!stuff.has(name)) stuff.set(name, { position: [], normal: [] });
    const to = stuff.get(name), position = g.attributes.position.array, normal = g.attributes.normal.array;
    for (let i = 0; i < position.length; i++) { to.position.push(position[i]); to.normal.push(normal[i]); }
  };
  const move = (g, x, y, z) => g.translate(x, y, z);

  // the wheels: a tyre with its shoulders round to the light, a dished rim let into either side
  for (const [hub, steered] of [[REAR, false], [FRONT, true]]) {
    add("rubber", move(loft([circle(-0.046, 0.148, 12), circle(-0.03, R, 12), circle(0.03, R, 12), circle(0.046, 0.148, 12)]), 0, R, hub), steered);
    for (const s of [-1, 1]) add("alloy", move(loft([circle(s * 0.044, 0.15, 12), circle(s * 0.02, 0, 12)], { about: [-s * 9, 0, 0] }), 0, R, hub), steered);
  }

  // the leg shield, from the board up to the bars: flat behind, where the knees are, and round
  // before, leaning out over the front wheel. [y, its back, its front, half its width]
  add("paint", loft([[0.15, 0.13, 0.265, 0.15], [0.3, 0.16, 0.295, 0.166], [0.45, 0.2, 0.4, 0.166], [0.6, 0.235, 0.425, 0.14], [0.72, 0.255, 0.4, 0.092], [0.785, 0.265, 0.36, 0.062]]
    .map(([y, back, front, wide]) => level(y, round(8, 0, back + 0.035, wide, front - back - 0.035, 0.035))), { caps: "end" }));
  // the board and the body behind it, which swells under the saddle, rises over the rear wheel
  // and runs out in the tail. [z, its underside, its top, half its width]
  add("paint", loft([[0.24, 0.135, 0.215, 0.15], [-0.1, 0.135, 0.215, 0.15], [-0.17, 0.15, 0.47, 0.146], [-0.3, 0.17, 0.515, 0.156], [-0.5, 0.36, 0.53, 0.15], [-0.68, 0.46, 0.555, 0.1], [-0.775, 0.5, 0.565, 0.056]]
    .map(([z, low, high, wide]) => across(z, round(8, 0, (low + high) / 2, wide, (high - low) / 2))), { caps: "end" }));
  add("rubber", new THREE.PlaneGeometry(0.21, 0.24).rotateX(-Math.PI / 2).translate(0, 0.224, 0.025)); // the mat the feet stand on
  // the saddle: low where the rider sits, a step up for whoever sits behind. [z, its foot, its top, half its width]
  const saddle = [[-0.125, 0.5, 0.525, 0.05], [-0.2, 0.515, 0.585, 0.105], [-0.36, 0.52, 0.59, 0.126], [-0.47, 0.525, 0.6, 0.126], [-0.54, 0.53, 0.635, 0.126], [-0.7, 0.545, 0.635, 0.1], [-0.765, 0.555, 0.61, 0.05]]
    .map(([z, foot, top, wide]) => across(z, round(6, 0, foot, wide, top - foot, 0.03, 0.7))); // six round: a ridge would show along the top with eight
  add("seat", loft(saddle.slice(0, 4), { caps: "start" }));
  add("pillion", loft(saddle.slice(3), { caps: "end" }));

  // what turns with the bars: the mudguard over the front wheel, the fork, the cowl with the
  // head lamp in it, the grips, a mirror on a stem to either side
  {
    const r = R + 0.022, lengths = 6, from = 0.4, to = 2.55;
    add("paint", loft(Array.from({ length: lengths + 1 }, (_, k) => {
      const u = from + ((to - from) * k) / lengths;
      return [[-0.064, r - 0.04], [-0.04, r], [0.04, r], [0.064, r - 0.04]].map(([x, out]) => [x, R + out * Math.sin(u), FRONT - out * Math.cos(u)]);
    }), { open: true, about: [0, R, FRONT] }), true);
  }
  for (const s of [-1, 1]) {
    add("steel", bar([s * 0.066, R, FRONT], [s * 0.058, 0.52, 0.385], 0.017), true);
    add("rubber", bar([s * 0.115, 0.845, 0.262], [s * 0.285, 0.852, 0.234], 0.019, 5, true), true);
    add("steel", bar([s * 0.085, 0.86, 0.262], [s * 0.2, 0.995, 0.245], 0.007), true);
    add("trim", disc([s * 0.208, 1.0, 0.243], [0.052, 0.038, 0.016], 7), true);
    add("amber", disc([s * 0.107, 0.555, 0.385], [0.024, 0.028, 0.034], 5)); // the indicators, either side of the shield
  }
  add("paint", lump([0, 0.83, 0.27], [0.125, 0.058, 0.085], 8, 3), true);
  add("lens", loft([circle(0, 0.058, 8), circle(0.034, 0.044, 8)].map((ring) => ring.map(([x, y, z]) => [y, z + 0.822, x + 0.342])), { caps: "end" }), true);

  // behind: the tail lamp with an indicator either side, the plate on its holder
  add("red", disc([0, 0.535, -0.77], [0.052, 0.03, 0.032]));
  for (const s of [-1, 1]) add("amber", disc([s * 0.074, 0.527, -0.735], [0.02, 0.02, 0.034], 5));
  add("trim", new THREE.BoxGeometry(0.125, 0.19, 0.018).rotateX(0.3).translate(0, 0.42, -0.79));
  add("plate", new THREE.PlaneGeometry(0.108, 0.085).rotateY(Math.PI).translate(0, -0.042, -0.0135).rotateX(0.3).translate(0, 0.42, -0.79));

  // underneath: the engine's case along the left of the rear wheel with the spring over it,
  // the exhaust along the right, the stand out to the left
  add("case", new THREE.CylinderGeometry(1, 1, 0.42, 6).rotateX(Math.PI / 2).scale(0.04, 0.072, 1).translate(0.088, 0.212, -0.34));
  add("steel", bar([0.1, 0.215, -0.52], [0.112, 0.46, -0.575], 0.015));
  add("pipe", bar([-0.108, 0.2, -0.28], [-0.118, 0.3, -0.7], 0.046, 8, true));
  add("steel", bar([0.07, 0.16, -0.07], [0.176, 0.028, -0.01], 0.009));

  // what only some have. The box on its carrier, with a reflector across its back
  add("box", loft([[0.625, 0.125, 0.115], [0.66, 0.145, 0.135], [0.8, 0.15, 0.14], [0.855, 0.125, 0.115]].map(([y, wide, deep]) => level(y, round(8, 0, -0.82, wide, deep))), { caps: "startend" }));
  add("boxRed", new THREE.PlaneGeometry(0.2, 0.035).rotateY(Math.PI).translate(0, 0.72, -0.966));
  add("box", new THREE.BoxGeometry(0.16, 0.014, 0.22).translate(0, 0.62, -0.76));
  // the basket: four walls and a floor, open at the top and seen from inside as well
  {
    const walls = [];
    for (const way of [1, -1]) {
      for (let k = 0; k < 4; k++) walls.push(new THREE.PlaneGeometry(1, 1).translate(0, 0, way * 0.5).rotateY((k * Math.PI) / 2 + (way < 0 ? Math.PI : 0)));
      walls.push(new THREE.PlaneGeometry(1, 1).rotateX((way * Math.PI) / 2).translate(0, -0.5, 0));
    }
    for (const wall of walls) add("basket", wall.scale(0.27, 0.15, 0.17).translate(0, 0.61, 0.515));
  }
  // the helmet over the left mirror, hung a little askew
  add("helmet", new THREE.SphereGeometry(0.118, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.62).rotateZ(-0.35).rotateX(0.2).translate(0.2, 0.975, 0.245), true);

  shapes = Object.fromEntries([...stuff].map(([name, s]) => [name, { position: new Float32Array(s.position), normal: new Float32Array(s.normal) }]));
  return shapes;
}

/** Draws a scooter into the frame `into` is in; see the top of this file. */
export function scooter(into, colour, { y = 0, seat = VINYL, pillion = seat, box = false, basket = false, helmet = null } = {}) {
  const s = made(), put = (look, form) => into.put(look, form, 0, y, 0);
  put(lacquer(colour), s.paint);
  put(vinyl(seat), s.seat);
  put(vinyl(pillion), s.pillion);
  put(RUBBER, s.rubber);
  put(ALLOY, s.alloy);
  put(STEEL, s.steel);
  put(TRIM, s.trim);
  put(CASE, s.case);
  put(PIPE, s.pipe);
  put(LENS, s.lens);
  put(RED, s.red);
  put(AMBER, s.amber);
  put(PLATE, s.plate);
  if (box) { put(TRIM, s.box); put(RED, s.boxRed); }
  if (basket) put(TRIM, s.basket);
  if (helmet) put(lacquer(helmet), s.helmet);
}
