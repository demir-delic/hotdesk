// A bicycle for out of doors: the kind that stands in a rack by an office door and is ridden
// along a path, a compact city bike with mudguards, a carrier, lamps and a stand. It is the
// size of the office's people (web/people/looks.js: they are 1.41 m tall and short in the
// leg), so that one of them can sit on it and reach the pedals: a wheel is 48 cm across and
// the saddle is low. It names no place.
//
//   bicycle(into, colour, { y = 0, basket = false, step = basket, part = null })
//
// draws one into the frame the batch `into` is in (`b.in(x, z, ry, (c) => bicycle(c, "#2f8fd0"))`),
// standing upright with its front wheel towards +z and its wheels on height `y`. `colour` is
// the frame's and the mudguards'. With `basket` it has a basket before the bars; `step` makes
// the frame one to step through (as a bicycle with a basket is unless told otherwise).
// 852 triangles, 872 with a basket. A rack for it wants a hoop about 0.6 m high: the bars are at 0.73.
//
// `BIKE` says where things are on it, in metres from the ground under its middle, for whoever
// rides one or builds a rack for it (web/office/outdoors/passerby.js rides it).
//
// `part`, for what rides it: a function that is called with a name before each run of parts
// that moves by itself is drawn, in this order: "frame" (everything that does not), "rear" and
// "front" (the spokes of each wheel, which turn about its hub), "cranks" (the chainwheel and
// both cranks, which turn about the bottom bracket; as drawn the right one points forward and
// the left one back), "pedalL" and "pedalR" (each stays level on the end of its crank; left
// is +x). With `part` the stand is folded up.
import * as THREE from "three";
import { paint, shapeOf } from "../geo.js";

const R = 0.24, TYRE = 0.022; // a wheel's radius, tyre and all, and how thick the tyre is
const REAR = -0.42, FRONT = 0.44; // where the hubs are, along the bicycle
const BRACKET = [0.215, -0.06], CRANK = 0.115, OUT = 0.105; // the bottom bracket [y, z], how long a crank is, how far out a pedal's middle is
const SADDLE = [0.545, -0.175], GRIP = [0.26, 0.73, 0.2];

/** Where things are on the bicycle `bicycle` draws: metres, y from the ground, z from its middle (the front is +z). */
export const BIKE = {
  wheel: R, // the radius of a wheel
  hubs: [REAR, FRONT], // where the rear and the front hub are along it; both are `wheel` above the ground
  crank: { y: BRACKET[0], z: BRACKET[1], length: CRANK, out: OUT }, // the bottom bracket, how long a crank is, how far to either side a pedal's middle is
  saddle: SADDLE, // [y, z] of the top of the saddle, in its middle
  grips: GRIP, // [x to either side, y, z] of the middle of a grip
  lamp: [0, 0.5, 0.42], // the front of its head lamp
  tall: 0.75, // the bars' height, and with a basket the basket's rim
  long: [-0.68, 0.68], // where it begins and ends: the back of the rear tyre and the front of the front one
};

const RUBBER = paint("#1c1d20", 0.95), STEEL = paint("#b9bfc6", 0.35, 1), DARK = paint("#25272b", 0.6), LEATHER = paint("#2a2420", 0.55);
const LENS = paint("#f4f2e8", 0.15), RED = paint("#b3241f", 0.25), AMBER = paint("#e8922a", 0.3), WICKER = paint("#b08a55", 0.9);

// --- shapes of its own, made once ------------------------------------------------------------
/** Several shapes as one. */
const joined = (shapes) => {
  const count = shapes.reduce((n, s) => n + s.position.length, 0), position = new Float32Array(count), normal = new Float32Array(count);
  let at = 0;
  for (const s of shapes) { position.set(s.position, at); normal.set(s.normal, at); at += s.position.length; }
  return { position, normal };
};
/** A tyre: one ring, standing across x once it is turned a quarter (`ry`). */
const TYRE_RING = shapeOf(new THREE.TorusGeometry(R - TYRE, TYRE, 4, 18));
/** A length of round tube one metre long and two across, standing on its middle: open where its ends are in a joint, thin for a stay, closed for a grip. */
const TUBE = shapeOf(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)), THIN = shapeOf(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true)), CLOSED = shapeOf(new THREE.CylinderGeometry(1, 1, 1, 6));
/** A tube `r` thick from one point to another, [x, y, z] each in the frame `into` is in. Round to the light, which a `rod` of so few sides is not. */
const tube = (into, look, [ax, ay, az], [bx, by, bz], r, form = TUBE) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
  return into.put(look, form, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { ry: Math.atan2(dx, dz), rx: Math.acos(dy / len), size: [r, len, r] });
};
/** The spokes of a wheel round its hub: six thin blades right across, flat in the wheel's own plane and seen from either side. */
const SPOKES = joined([1, -1].flatMap((side) => Array.from({ length: 6 }, (_, k) =>
  shapeOf(new THREE.PlaneGeometry(0.009, (R - TYRE * 1.5) * 2).rotateY((side * Math.PI) / 2).rotateX((k * Math.PI) / 6)))));
/**
 * A mudguard: a band over a wheel from `from` to `to` radians round its hub (0 is level behind
 * it, a quarter turn is over the top), in `lengths`; curved to the light and seen from below as well.
 */
const guard = (from, to, lengths) => {
  const position = [], normal = [], r = R + 0.018, wide = 0.027;
  const at = (k, side) => { const u = from + ((to - from) * k) / lengths; return { p: [side * wide, r * Math.sin(u), -r * Math.cos(u)], n: [0, Math.sin(u), -Math.cos(u)] }; };
  for (let k = 0; k < lengths; k++) {
    const a = at(k, -1), b = at(k, 1), c = at(k + 1, 1), d = at(k + 1, -1);
    for (const [corners, out] of [[[a, b, c, a, c, d], 1], [[a, c, b, a, d, c], -1]]) for (const q of corners) { position.push(...q.p); normal.push(...q.n.map((v) => v * out)); }
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal) };
};
const GUARD = { rear: guard(-0.35, 3.1, 9), front: guard(0.05, 2.3, 6) };
/** A saddle: broad behind, narrow at the nose, a little lower there. */
const SEAT = (() => {
  const g = new THREE.SphereGeometry(1, 6, 4), at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const nose = (at.getZ(i) + 1) / 2;
    at.setXYZ(i, at.getX(i) * (1.3 - 0.9 * nose), at.getY(i) * (1 - 0.25 * nose) - 0.2 * nose, at.getZ(i));
  }
  g.computeVertexNormals();
  return shapeOf(g);
})();
/** A basket: four walls and a floor, open at the top and seen from inside as well; one metre each way round its middle. */
const BASKET = (() => {
  const walls = [];
  for (const way of [1, -1]) { // from outside, and from inside
    for (let k = 0; k < 4; k++) walls.push(new THREE.PlaneGeometry(1, 1).translate(0, 0, way * 0.5).rotateY((k * Math.PI) / 2 + (way < 0 ? Math.PI : 0)));
    walls.push(new THREE.PlaneGeometry(1, 1).rotateX((way * Math.PI) / 2).translate(0, -0.5, 0));
  }
  return joined(walls.map(shapeOf));
})();

/** Draws a bicycle into the frame `into` is in; see the top of this file. */
export function bicycle(into, colour, { y = 0, basket = false, step = basket, part = null } = {}) {
  const frame = paint(colour, 0.4), at = (h, z, x = 0) => [x, y + h, z], across = { rz: Math.PI / 2 };
  const [by, bz] = BRACKET, cluster = [0.47, -0.15], head = [0.62, 0.305], crown = [0.48, 0.35], bars = [0.72, 0.273];
  part?.("frame");
  for (const hub of [REAR, FRONT]) {
    into.put(RUBBER, TYRE_RING, 0, y + R, hub, { ry: Math.PI / 2 });
    into.put(STEEL, THIN, 0, y + R, hub, { ...across, size: [0.017, 0.08, 0.017] });
  }
  into.put(frame, GUARD.rear, 0, y + R, REAR);
  into.put(frame, GUARD.front, 0, y + R, FRONT);
  // the frame: seat tube, down tube, head tube, and a top tube that is high or, to step through, low
  tube(into, frame, at(by, bz), at(...cluster), 0.017);
  tube(into, frame, at(by, bz), at(0.5, 0.343), 0.02);
  tube(into, frame, at(crown[0] - 0.01, crown[1] + 0.003), at(head[0] + 0.01, head[1] - 0.003), 0.022, CLOSED);
  if (step) tube(into, frame, at(0.3, -0.09), at(0.535, 0.332), 0.018);
  else tube(into, frame, at(0.455, -0.145), at(0.595, 0.313), 0.017);
  for (const s of [-1, 1]) { // the rear wheel between two pairs of stays, the front one in a fork
    tube(into, frame, at(by, bz, s * 0.02), at(R, REAR, s * 0.034), 0.011, THIN);
    tube(into, frame, at(0.46, -0.146, s * 0.018), at(R, REAR, s * 0.034), 0.01, THIN);
    tube(into, frame, at(...crown, s * 0.024), at(R, FRONT, s * 0.034), 0.013, THIN);
  }
  // what one sits on and holds: the post and the saddle, the stem, bars swept back to the grips
  tube(into, STEEL, at(...cluster), at(SADDLE[0] - 0.03, SADDLE[1] + 0.006), 0.011);
  into.put(LEATHER, SEAT, 0, y + SADDLE[0] - 0.02, SADDLE[1] - 0.012, { size: [0.068, 0.024, 0.13] });
  tube(into, STEEL, at(...head), at(...bars), 0.011);
  tube(into, STEEL, at(...bars, -0.125), at(...bars, 0.125), 0.011);
  for (const s of [-1, 1]) {
    tube(into, STEEL, at(...bars, s * 0.12), at(GRIP[1], GRIP[2] + 0.05, s * (GRIP[0] - 0.03)), 0.011);
    tube(into, RUBBER, at(GRIP[1], GRIP[2] + 0.055, s * (GRIP[0] - 0.035)), at(GRIP[1], GRIP[2] - 0.05, s * (GRIP[0] + 0.012)), 0.017, CLOSED);
  }
  // the chain behind its guard, the carrier on two stays, lamps, the stand
  into.slab(DARK, -0.047, y + by - 0.022, (bz + REAR) / 2 + 0.03, 0.012, 0.075, 0.34, 0, 0.07);
  into.slab(DARK, 0, y + 0.522, -0.5, 0.105, 0.012, 0.3);
  for (const s of [-1, 1]) tube(into, DARK, at(0.524, -0.62, s * 0.045), at(R, REAR, s * 0.04), 0.007, THIN);
  into.put(DARK, CLOSED, 0, y + BIKE.lamp[1], BIKE.lamp[2] - 0.028, { rx: Math.PI / 2, size: [0.027, 0.05, 0.027] });
  into.slab(LENS, 0, y + BIKE.lamp[1] - 0.019, BIKE.lamp[2], 0.038, 0.038, 0.008);
  into.slab(RED, 0, y + 0.487, -0.662, 0.06, 0.032, 0.014);
  if (part) tube(into, STEEL, at(by + 0.005, bz - 0.1, 0.03), at(R - 0.01, REAR + 0.06, 0.045), 0.007, THIN); // the stand, folded up along the stay
  else tube(into, STEEL, at(by + 0.005, bz - 0.12, 0.03), at(0.005, bz - 0.2, 0.15), 0.008, THIN);
  if (basket) into.put(WICKER, BASKET, 0, y + 0.66, 0.43, { size: [0.3, 0.17, 0.2] });

  // what turns: the spokes of each wheel with a reflector among them, the chainwheel and the cranks, a pedal on each
  for (const [name, hub] of [["rear", REAR], ["front", FRONT]]) {
    part?.(name);
    into.put(STEEL, SPOKES, 0, y + R, hub);
    into.slab(AMBER, 0, y + R + 0.11, hub, 0.012, 0.06, 0.022);
  }
  part?.("cranks");
  into.cyl(STEEL, -0.038, y + by - 0.005, bz, 0.07, 0.01, { seg: 7, ...across });
  tube(into, STEEL, at(by, bz, -0.05), at(by, bz + CRANK, -0.062), 0.011, THIN);
  tube(into, STEEL, at(by, bz, 0.05), at(by, bz - CRANK, 0.062), 0.011, THIN);
  for (const [name, s] of [["pedalL", 1], ["pedalR", -1]]) {
    part?.(name);
    into.slab(DARK, s * OUT, y + by - 0.01, bz - s * CRANK, 0.085, 0.02, 0.065);
  }
}
