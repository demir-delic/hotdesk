// The little people: a handful of joints posed by code. How a person is drawn on those joints
// is a "look" (looks.js); the poses here are the same for all of them.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seeded } from "../office/geo.js";
import { DEFAULT_LOOK, LOOKS, currentLook } from "./looks.js";
import { whose } from "./names.js";
import { MOVING, surface } from "../office/surface.js";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CUP = new THREE.CylinderGeometry(0.035, 0.028, 0.085, 8);
const BLOB = new THREE.CircleGeometry(0.36, 20);
const RING = new THREE.RingGeometry(0.4, 0.5, 36);
const PICK = new THREE.CylinderGeometry(0.42, 0.42, 1.55, 8);
const LENS = new THREE.CylinderGeometry(0.058, 0.058, 0.02, 14);
const RIM = new THREE.CylinderGeometry(0.074, 0.074, 0.014, 14);
const WHEEL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateZ(Math.PI / 2); // on its axle, which runs across
/**
 * A laptop for whoever works where no desk is. Its lid leans back by `tilt` from the far edge;
 * base and lid are one shape, the same for everybody. The origin is the middle of its
 * underside, and it is open towards -z, where whoever types at it sits. `out` is how far in
 * front of a seat its middle stands on a table: the near keys are where the hands come down.
 */
const LAPTOP = { w: 0.3, d: 0.21, thick: 0.014, lid: 0.2, tilt: 0.3, out: 0.56 };
const LAPTOP_SHELL = mergeGeometries([
  new THREE.BoxGeometry(LAPTOP.w, LAPTOP.thick, LAPTOP.d).translate(0, LAPTOP.thick / 2, 0),
  new THREE.BoxGeometry(LAPTOP.w, LAPTOP.lid, 0.012).translate(0, LAPTOP.lid / 2, 0).rotateX(LAPTOP.tilt).translate(0, LAPTOP.thick, LAPTOP.d / 2),
]);
/** How far into the stamping act (0..1) the stamp comes down on the form. */
const STAMP_LANDS = 0.42;

const SKIN = ["#f3cfae", "#eabd97", "#dba878", "#c78d60", "#a9714c", "#8b5b3d", "#f6dabd"];
const HAIR = ["#2b2118", "#4a3423", "#6b4a2e", "#a9773f", "#d9b25f", "#8c8c8c", "#cfcfca", "#1c1c1e", "#7a3b24"];
const TOPS = ["#27364f", "#7a2b33", "#3f6c58", "#4b4f57", "#e9e7e1", "#c79a3a", "#7fa7c9", "#2a2b2f", "#b9694f", "#5b6b8c", "#d7d2c4", "#6a4c7d"];
const LEGS = ["#34465f", "#2a2d33", "#565a61", "#8a7a63", "#27364f"];
const STYLES = ["short", "short", "long", "bun", "bald", "side"];
// The hair a name asks for (names.js says whose each name is). Long hair on him comes with a
// beard, so that it is never taken for hers.
const HERS = ["long", "long", "long", "bun", "bun", "bun", "side"];
const HIS = ["short", "short", "short", "short", "side", "side", "bald", "bald", "long"];
// What a trolley case comes in. Whose is which is a draw of its own, like the fit of a face.
const CASES = ["#c4473a", "#2f5f8f", "#e0b23f", "#3f7a5b", "#6b4a86", "#30343b", "#d9743a", "#7fb2d6", "#e58fa8", "#9aa3ad"];
/** How far the arm that pulls a trolley case hangs back, walking and running. */
const PULL = { walk: 0.5, run: 0.72 };

/**
 * Whoever was called in to help (a sub-agent, a terminal somebody started) is told from a
 * Claude Code of its own across the whole floor: four fifths of everybody's size, in a vest of
 * one colour over their own top. The colour is none of the status colours and none a top comes in.
 */
const HELPER = { size: 0.8, vest: "#c8f020" };

export const STATUS_COLOR = { working: "#3b82f6", blocked: "#f59e0b", done: "#22c55e", idle: "#9aa3ad", error: "#ef4444" };

function part(parent, material, sx, sy, sz, x, y, z) {
  const mesh = new THREE.Mesh(BOX, material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
/**
 * Has what is solid under `root` cast a shadow as it moves (surface.js, MOVING): not the ring,
 * the soft blob or a screen that glows, and nothing smaller than a hand, since every part is
 * drawn once more for its shadow and a pencil's is not seen.
 */
function casts(root) {
  root.updateWorldMatrix(true, true);
  root.traverse((node) => {
    if (!node.isMesh || !node.material.isMeshStandardMaterial) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    node.geometry.boundingBox.getSize(SIZE).multiply(SCALE.setFromMatrixScale(node.matrixWorld));
    if (Math.max(SIZE.x, SIZE.y, SIZE.z) >= 0.09) node.layers.enable(MOVING);
  });
}
const SIZE = new THREE.Vector3(), SCALE = new THREE.Vector3();
function joint(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/**
 * Poses return the angles a figure should ease towards. Legs and arms swing about X: negative
 * is forwards, and so is a bent elbow (`eL`, `eR`). `tL` and `tR` turn an upper arm about its
 * own length, so that a bent forearm points in across the body. `twist` turns the shoulders
 * against the hips (positive: the right shoulder leads), `roll` leans the body to one side.
 * `t` is seconds, `f.phase` keeps two figures from moving in step.
 */
const SIT = { hL: -1.5, hR: -1.5, kL: 1.5, kR: 1.5 };

// --- sitting: where the hands are ----------------------------------------------------------
// Whoever sits has their hands somewhere: on the keys, in the lap, at the mouth. A seated pose
// names those places and `reach` works out the three angles of an arm whose hand is there, for
// the arms of the look. Every place is given from the seat or from the body, never from the
// floor, so the angles are the same on every seat and are worked out once for each look
// (`holds`), not in a frame: a frame eases towards them and adds what moves.

/**
 * A table's top is this far above the seat that goes with it, whichever they are: a desk and
 * its chair, the high table and its stools, the tray in front of an aircraft's seat.
 */
const TABLE = 0.28;
/** How far somebody leans forwards who types, and who is bent over the desk with a pencil or a magnifying glass. */
const LEAN = { keys: 0.18, desk: 0.24 };
/** How far somebody is bent over a desk who sleeps on it. */
const NAP = 0.62;

/** An arm's angles, and the same as what a pose says of the left arm, of the right, and of both. */
const hold = (a, t, e) => ({ a, t, e, L: { aL: a, tL: t, eL: e }, R: { aR: a, tR: t, eR: e }, both: { aL: a, tL: t, eL: e, aR: a, tR: t, eR: e } });
/**
 * The angles of an arm whose hand is `x` in from its shoulder towards the middle of the body,
 * `y` above the shoulder and `z` in front of it, in the body's own frame. The elbow stays
 * beside the body: the upper arm swings forwards or back, turns about its own length until the
 * forearm points far enough in, and the elbow bends. What is out of reach is pointed at with
 * the arm nearly straight, which cannot point in; with `across`, the hand is as far in as was
 * asked and nearer to the body instead (two hands on one sheet, a hand at the chin).
 */
function reach(m, x, y, z, across = false) {
  const upper = m.elbow, fore = m.hand - m.elbow;
  let most = (upper + fore) * 0.985;
  if (across) { // no straighter than still lets the forearm point that far in
    x = Math.sign(x) * Math.min(Math.abs(x), fore * 0.95);
    most = Math.min(most, Math.sqrt(upper * upper + fore * fore + 2 * upper * Math.sqrt(fore * fore - x * x)));
    const side = Math.hypot(y, z), room = Math.sqrt(most * most - x * x);
    if (side > room) { y *= room / side; z *= room / side; }
  }
  let far = Math.hypot(x, y, z);
  if (far > most) {
    x *= most / far; y *= most / far; z *= most / far;
    far = most;
  }
  far = Math.max(far, Math.abs(upper - fore) + 0.01);
  const bend = Math.PI - Math.acos((upper * upper + fore * fore - far * far) / (2 * upper * fore));
  const off = fore * Math.sin(bend); // how far the hand is from the line of the upper arm
  const t = Math.asin(Math.max(-1, Math.min(1, x / off)));
  const a = Math.atan2(z, y) - Math.atan2(off * Math.cos(t), -upper - fore * Math.cos(bend));
  return hold(a < -Math.PI ? a + 2 * Math.PI : a, t, -bend);
}
/** For a hand at a place in the body's frame, given as a look's metrics are: `x` from the middle, `y` above the body's origin, `z` in front. */
const near = (m, x, y, z, across = false) => reach(m, m.shoulder - x, y - m.arm, z, across);
/**
 * For a hand `x` from the middle, `up` above the top of the table and `out` in front of the seat,
 * when the body leans by `lean`. These are metres of the office: somebody of another `size` (1:
 * as the look is drawn) has that much further to reach, measured in their own arms.
 */
function over(m, size, lean, x, up, out) {
  const high = (TABLE + up) / size + m.hip - m.sitLift, far = out / size, cos = Math.cos(lean), sin = Math.sin(lean); // `high` is above the body's origin, which is what leans
  return reach(m, m.shoulder - x / size, (high * cos + far * sin) / (1 - (m.squash ?? 0)) - m.arm, far * cos - high * sin);
}
/**
 * The same for a body that bends at the hips (`hinge`: the nap) and not, as it leans, about
 * its own origin under the seat: bent that far about the origin it would slide off the chair.
 */
function overHips(m, size, lean, x, up, out) {
  const seat = m.hip - m.sitLift, high = (TABLE + up) / size, far = out / size, cos = Math.cos(lean), sin = Math.sin(lean);
  return reach(m, m.shoulder - x / size, (seat + high * cos + far * sin) / (1 - (m.squash ?? 0)) - m.arm, far * cos - high * sin);
}
/** For a hand at the face: `up` above the mouth and `out` in front of it, when the head nods by `pitch`. */
function atFace(m, pitch, x, up, out, across = false) {
  const y = m.mouth[0] + up, z = m.mouth[1] + out, cos = Math.cos(pitch), sin = Math.sin(pitch);
  return near(m, x, m.neck + y * cos - z * sin, y * sin + z * cos, across);
}
/**
 * How something flat lies in the right hand of an arm with the angles `k`, so that it faces
 * whoever holds it whichever way the forearm points: its middle `x` towards the middle of the
 * body from the hand, `up` above it and `out` in front, leaning back by `tilt` from lying flat.
 * In the forearm's own frame, as { position, quaternion }.
 */
function facing(m, k, x, up, out, tilt) {
  const turn = (rx, ry) => new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0));
  const back = turn(k.a, k.t).multiply(turn(k.e, 0)).invert(); // from the body's frame into the forearm's
  return { position: new THREE.Vector3(x, up, out).applyQuaternion(back).add(new THREE.Vector3(0, m.elbow - m.hand, 0)), quaternion: back.multiply(turn(tilt, 0)) };
}
const HOLDS = new Map();
/** Where the hands are in the seated poses, as the angles of an arm, for a look with the metrics `m` drawn at `size`. */
function holds(m, size = 1) {
  const known = HOLDS.get(m) ?? HOLDS.set(m, new Map()).get(m);
  if (known.has(size)) return known.get(size);
  const [lapX, lapY, lapZ] = m.lap;
  const h = {
    lap: near(m, lapX, lapY, lapZ), // resting on a thigh
    keys: over(m, size, LEAN.keys, 0.1, 0.035, 0.49), // on the near keys of a keyboard
    flat: over(m, size, LEAN.desk, 0.15, 0.035, 0.41), // flat on the desk, in front of the keyboard
    write: over(m, size, LEAN.desk, 0.3, 0.05, 0.47), // on the desk beside the keyboard, with a pencil
    glass: over(m, size, LEAN.desk, 0.12, 0.13, 0.55), // over the desk with a magnifying glass
    table: over(m, size, 0.03, 0.15, 0.035, 0.36), // on the table of a meeting
    talk: near(m, 0.21, m.arm - 0.09, 0.27), // up beside what is being said
    sheet: near(m, 0.1, m.arm - 0.13, 0.26, true), // one side of a sheet that is being read
    phone: near(m, 0.05, m.arm - 0.2, 0.24), // a phone in front of the chest
    chin: atFace(m, -0.3, 0.06, -0.1, 0.045, true), // under the chin of somebody who looks up
    cup: near(m, lapX + 0.03, lapY + 0.06, lapZ + 0.03), // a cup, held over the knee
    lips: atFace(m, 0, 0.05, -0.05, 0.08), // and at the mouth
    face: atFace(m, 0.55, 0.07, 0.09, 0.03, true), // over the eyes of a head that hangs
    knees: near(m, lapX * 0.75, lapY - 0.005, lapZ + 0.04), // on the keys of a laptop that lies on the knees
    stampUp: over(m, size, LEAN.keys, 0.2, 0.4, 0.34), stampDown: over(m, size, LEAN.keys, 0.2, 0.11, 0.44), // the stamp, raised and on the form
    pillow: overHips(m, size, NAP, 0.07, 0.045, 0.38), // folded on the desk under a head that sleeps
  };
  h.page = facing(m, h.sheet, 0.1, 0.08, 0.04, -1.13); // the sheet between the two hands,
  h.screen = facing(m, h.phone, 0, 0.055, 0.045, -0.9); // and the phone in the one
  // Standing at a game (`play`): the right hand at the ready, then drawn back and at the hit, for
  // a stroke on its own side of the body and for one across it; the left hand out in front. In
  // metres of the office from the feet, since what is played stands on the office's floor, but
  // no higher than a little over the shoulder: a look with short arms plays from down there.
  // Where that is beside the head and not below it (a large head, or somebody small), the hand
  // is as much further out as something a hand and a half long would stand up into the head,
  // and no stroke is played across the body.
  const high = (up, over) => Math.min(up / size, m.arm + over), wide = (up, over) => Math.max(0, high(up, over) + 0.2 - m.neck);
  const at = (x, up, out, over = 0.06) => near(m, x / size + wide(up, over), high(up, over), out / size);
  h.ready = at(0.2, 0.8, 0.3);
  h.own = { back: at(0.46, 0.78, 0.04, -0.05), hit: at(0.3, 0.85, 0.42) }; // drawn back, the hand stays below the shoulder
  h.cross = wide(0.85, 0.06) > 0.05 ? null : { back: at(0, 0.78, 0.2, -0.05), hit: at(0.1, 0.85, 0.42) };
  h.guard = near(m, 0.26 / size, high(0.8, 0.06), 0.2 / size);
  known.set(size, h);
  return h;
}
/** From `a` to `b` by `k` (0..1). */
const mix = (a, b, k) => a + (b - a) * k;
/** Gives the pose `o` a left arm that is `k` of the way from one hold to another; `right` does the same for the other arm. */
function left(o, from, to, k) {
  o.aL = mix(from.a, to.a, k); o.tL = mix(from.t, to.t, k); o.eL = mix(from.e, to.e, k);
  return o;
}
function right(o, from, to, k) {
  o.aR = mix(from.a, to.a, k); o.tR = mix(from.t, to.t, k); o.eR = mix(from.e, to.e, k);
  return o;
}
/**
 * How far a knee is bent, 0..1, at `a` of its leg's stride (0: the leg passes under the body on
 * its way forward). It folds as the foot leaves the floor behind, is tightest just before the
 * leg passes, and is straight again when the heel comes down in front.
 */
const fold = (a) => Math.max(0, Math.cos(a + 0.5));
const POSES = {
  stand: () => ({}),
  // A stroll: long steps from the hip, arms swinging against the legs with the elbow giving on
  // the way forward, shoulders turning against the hips, the weight going from foot to foot,
  // and a nod of the head with every step.
  walk: (t, f) => {
    const a = f.stride / f.size, s = Math.sin(a), c = Math.cos(a); // shorter legs take more steps for the same way
    const pulls = f.carry === "suitcase"; // the right hand stays back on the handle, and that shoulder with it
    return {
      hL: -0.74 * s, hR: 0.74 * s, kL: 1.05 * fold(a), kR: 1.05 * fold(a + Math.PI),
      aL: 0.72 * s, aR: pulls ? PULL.walk + 0.04 * s : -0.72 * s,
      eL: -0.22 - 0.4 * Math.max(0, -s), eR: pulls ? -0.08 : -0.22 - 0.4 * Math.max(0, s),
      twist: pulls ? -0.1 + 0.1 * s : 0.2 * s, roll: 0.05 * c, pitch: 0.02 + 0.05 * Math.abs(s),
      // the body comes down as the legs part, by as much as keeps the front heel on the floor;
      // a look without legs hops instead
      y: f.m.waddle ? 0.035 * Math.abs(c) : -f.m.hip * (1 - Math.cos(0.74 * s)),
    };
  },
  // Hurrying: leaning into it, knees up in front and heels up behind, elbows bent and pumping,
  // the head held up to see where they are going. A folder is kept tucked under the left arm; a
  // trolley case rattles along behind at the end of the right one.
  run: (t, f) => {
    const a = f.stride / f.size, s = Math.sin(a), c = Math.cos(a);
    const tucked = f.carry === "folder", pulls = f.carry === "suitcase";
    return {
      hL: -1.05 * s - 0.12, hR: 1.05 * s - 0.12, kL: 0.22 + 1.5 * fold(a), kR: 0.22 + 1.5 * fold(a + Math.PI),
      aL: tucked ? -0.2 + 0.08 * s : 0.95 * s + 0.1, aR: pulls ? PULL.run + 0.05 * s : -0.95 * s + 0.1,
      eL: tucked ? -1.3 : -1.4 - 0.25 * Math.max(0, -s), eR: pulls ? -0.12 : -1.4 - 0.25 * Math.max(0, s),
      lean: 0.26, twist: pulls ? -0.14 + 0.14 * s : 0.3 * s, roll: 0.035 * c, pitch: -0.14, y: 0.08 * Math.abs(s) - 0.01, // off the floor between two steps
    };
  },
  // Working where no desk is, at a laptop (`f.table`: it stands on a table in front of the
  // seat; else it lies on the knees): typing, with a look up from it now and then.
  laptop: (t, f) => (f.table ? POSES.type(t, f) : onKnees(t, f, 0.8 * pulse(t * 0.8 + f.phase, 7), 0, 0)),
  // typing: bent towards the keys, the hands going up and down on them
  type: (t, f) => {
    const k = f.holds.keys;
    return {
      ...SIT, sit: 1, lean: LEAN.keys, pitch: 0.05, yaw: 0.1 * Math.sin(t * 0.7 + f.phase),
      aL: k.a, tL: k.t, eL: k.e + 0.07 * Math.sin(t * 17 + f.phase),
      aR: k.a, tR: k.t, eR: k.e + 0.07 * Math.sin(t * 21 + f.phase * 2),
    };
  },
  relax: (t, f) => ({ ...SIT, ...f.holds.lap.both, sit: 1, lean: -0.2, yaw: 0.55 * Math.sin(t * 0.3 + f.phase), pitch: -0.04 }),
  // a cup held over the knee, and put to the mouth now and then
  sip: (t, f) => {
    const h = f.holds, up = pulse(t + f.phase, 5.5);
    return right({ ...SIT, ...h.lap.L, sit: 1, lean: -0.18, yaw: 0.4 * Math.sin(t * 0.3 + f.phase) * (1 - up), pitch: -0.1 * up }, h.cup, h.lips, up);
  },
  // With the others, a laptop open in front of each. At a table both hands lie on it, and one or
  // the other is up when there is something to say. Where no table is within reach (round a
  // fire, on a sofa) the laptop is on the knees and is typed on, and whoever has something to
  // say looks up from it.
  meeting: (t, f) => {
    const h = f.holds, saysL = pulse(t + f.phase * 3, 6), saysR = pulse(t + f.phase, 4.3);
    if (!f.table) return onKnees(t, f, Math.max(saysL, saysR), saysL, saysR);
    const o = { ...SIT, sit: 1, lean: 0.03, yaw: 0.45 * Math.sin(t * 0.45 + f.phase) };
    return right(left(o, h.table, h.talk, saysL), h.table, h.talk, saysR);
  },
  facepalm: (t, f) => ({ ...SIT, ...f.holds.face.both, sit: 1, lean: 0.36, pitch: 0.55 }), // the face in both hands
  // holding a form out, tapping a foot; `f.impatience` (0..1) speeds the tapping up
  wait: (t, f) => ({
    aR: -1.25, aL: 0.1, yaw: 0.18 * Math.sin(t * 0.8 + f.phase),
    hL: -0.16 * Math.max(0, Math.sin(t * (4 + 7 * f.impatience) + f.phase)),
    y: 0.012 * f.impatience * Math.abs(Math.sin(t * 5)),
  }),
  wave: (t, f) => ({ zR: -2.55 + 0.38 * Math.sin(t * 7 + f.phase), aL: 0.05, y: 0.025 * Math.abs(Math.sin(t * 3.5 + f.phase)) }),
  coffee: (t, f) => ({ aR: -1.05 - 0.85 * pulse(t + f.phase, 4.5), aL: 0.1, yaw: 0.3 * Math.sin(t * 0.4 + f.phase) }),
  gaze: (t, f) => ({ aL: 0.28, aR: 0.28, pitch: -0.05, yaw: 0.25 * Math.sin(t * 0.25 + f.phase) }),
  print: (t, f) => ({ aL: -0.95, aR: -0.95 + 0.15 * Math.sin(t * 3 + f.phase), pitch: 0.25 }),
  // At a game for two, at their end of it: on their toes with one foot in front, the left hand
  // out, the right up with what it has been lent (`hold`). `f.swing` is how far into a stroke
  // they are (-1 drawn back, 0 at the ready, 1 at the hit) and `f.side` on which side of the
  // body it is played (1 the right hand's own, -1 across); the shoulders turn with the stroke,
  // and the eyes stay on the game.
  play: (t, f) => {
    const h = f.holds, s = Math.max(-1, Math.min(1, f.swing)), back = Math.max(0, -s), fore = Math.max(0, s), own = f.side >= 0 || !h.cross;
    const stroke = own ? h.own : h.cross, turn = own ? 1 : -0.7;
    const o = {
      hL: -0.36, hR: -0.1, kL: 0.52, kR: 0.4, lean: 0.14 + 0.07 * fore, pitch: 0.1,
      twist: turn * (0.4 * fore - 0.45 * back), roll: (own ? 0.05 : -0.05) * (back + fore),
      y: -0.03 * f.m.hip + 0.012 * Math.abs(Math.sin(t * 4.2 + f.phase)),
      aL: h.guard.a + 0.25 * s, tL: h.guard.t, eL: h.guard.e,
    };
    return right(o, h.ready, s < 0 ? stroke.back : stroke.hit, Math.abs(s));
  },

  // --- at the desk, by the tool in use ---------------------------------------------------
  // a command is running: a burst of typing, then hands off the keys to watch it scroll
  shell: (t, f) => {
    const h = f.holds, watch = pulse(t * 0.9 + f.phase, 4.2), o = { ...SIT, sit: 1, lean: LEAN.keys - 0.3 * watch, pitch: 0.06 };
    right(left(o, h.keys, h.lap, watch), h.keys, h.lap, watch); // off the keys and into the lap
    o.eL += 0.09 * (1 - watch) * Math.sin(t * 27 + f.phase);
    o.eR += 0.09 * (1 - watch) * Math.sin(t * 31 + f.phase * 2);
    return o;
  },
  // writing by hand: head down over the desk, one hand flat on it, the pencil going along the line
  edit: (t, f) => {
    const h = f.holds;
    return {
      ...SIT, ...h.flat.L, sit: 1, lean: LEAN.desk, pitch: 0.36, yaw: -0.12,
      aR: h.write.a, tR: h.write.t + 0.12 * Math.sin(t * 3.1 + f.phase), eR: h.write.e + 0.035 * Math.sin(t * 15 + f.phase),
    };
  },
  // reading: a sheet held in both hands, the eyes going along a line and jumping back
  read: (t, f) => ({
    ...SIT, ...f.holds.sheet.both, sit: 1, lean: -0.06,
    pitch: 0.3 + 0.04 * Math.sin(t * 0.9 + f.phase), yaw: 0.14 - 0.28 * ((t * 0.55 + f.phase) % 1),
  }),
  // looking for something: one hand flat on the desk, the magnifying glass going over it, the head after it
  search: (t, f) => {
    const h = f.holds, sweep = Math.sin(t * 1.1 + f.phase);
    return { ...SIT, ...h.flat.L, sit: 1, lean: LEAN.desk, pitch: 0.3, yaw: 0.3 * sweep, aR: h.glass.a, tR: h.glass.t + 0.5 * sweep, eR: h.glass.e };
  },
  // asking somewhere else (the web, a helper): eyes on the phone, a thumb going
  phone: (t, f) => {
    const h = f.holds;
    return { ...SIT, ...h.lap.L, ...h.phone.R, sit: 1, lean: -0.12, pitch: 0.34, yaw: 0.06 * Math.sin(t * 0.6 + f.phase), eR: h.phone.e + 0.03 * Math.sin(t * 9 + f.phase) };
  },
  // thinking it over: leaning back, looking at the ceiling, a hand at the chin
  think: (t, f) => {
    const h = f.holds;
    return {
      ...SIT, ...h.lap.L, ...h.chin.R, sit: 1, lean: -0.24, pitch: -0.3 + 0.04 * Math.sin(t * 0.7 + f.phase), yaw: 0.1 * Math.sin(t * 0.33 + f.phase),
      eR: h.chin.e + 0.05 * Math.sin(t * 2.2 + f.phase),
    };
  },

  // --- waiting, one way or another -----------------------------------------------------------
  // out of usage, nothing to be done about it: slumped back, staring at the ceiling
  shut: (t, f) => ({ ...SIT, sit: 1, lean: -0.3, pitch: -0.42, yaw: 0.12 * Math.sin(t * 0.25 + f.phase), aL: 0.3, aR: 0.3, eL: -0.2, eR: -0.2 }), // the arms hang
  // finished, folder handed in, back at the desk: leaning back, hands in the lap, a wave across the room now and then
  done: (t, f) => {
    const h = f.holds, hi = pulse(t + f.phase, 5);
    return {
      ...SIT, ...h.lap.L, sit: 1, lean: -0.2, pitch: -0.05, yaw: 0.4 * Math.sin(t * 0.3 + f.phase),
      aR: h.lap.a * (1 - hi), tR: h.lap.t * (1 - hi), eR: mix(h.lap.e, -0.3, hi), zR: -(2.3 + 0.3 * Math.sin(t * 8)) * hi,
    };
  },
  // in line at the Ausweis sign: from one foot to the other, a look at the watch
  queue: (t, f) => {
    const watch = pulse(t + f.phase, 7);
    return {
      aL: -1.15 * watch, pitch: 0.34 * watch, yaw: 0.3 * Math.sin(t * 0.5 + f.phase) * (1 - watch),
      hL: -0.16 * Math.max(0, Math.sin(t * (3 + 7 * f.impatience) + f.phase)), y: 0.012 * f.impatience * Math.abs(Math.sin(t * 5)),
    };
  },
  // putting a folder down in the in-tray, and the wave that goes with it
  drop: () => ({ aL: -1.15, lean: 0.2, pitch: 0.25 }),
  greet: (t, f) => ({ zR: -2.55 + 0.38 * Math.sin(t * 7 + f.phase), aL: 0.05, y: 0.025 * Math.abs(Math.sin(t * 3.5 + f.phase)) }),
  // The stamp on an answered form. `f.beat` runs from 0 to 1 over the whole act: you raise the
  // stamp and bring it down; the one whose form it is holds it out, then up in the air.
  stamp: (t, f) => ({ ...SIT, ...f.holds.keys.L, ...(f.beat < STAMP_LANDS ? f.holds.stampUp : f.holds.stampDown).R, sit: 1, lean: LEAN.keys, pitch: 0.2 }),
  stamped: (t, f) => (f.beat < STAMP_LANDS
    ? { aR: -1.25, aL: 0.1 }
    : { aR: -2.75, aL: 0.1, y: 0.07 * Math.abs(Math.sin((f.beat - STAMP_LANDS) * 14)) }),

  // --- told what to do, or set off by the work (sim/told.js) --------------------
  // Dancing, each in one of three ways that their own `phase` picks: both arms up and pumping,
  // the twist with the elbows in, or one arm pointing up and then the other. All on one beat.
  dance: (t, f) => {
    const b = t * 7.2, s = Math.sin(b), half = Math.sin(b / 2), way = Math.floor(f.phase / 2.1);
    const o = {
      y: 0.05 * Math.abs(s), twist: 0.32 * half, roll: 0.07 * half, yaw: 0.25 * Math.sin(b / 4 + f.phase), pitch: -0.05,
      hL: -0.3 * Math.max(0, half), kL: 0.55 * Math.max(0, half), hR: -0.3 * Math.max(0, -half), kR: 0.55 * Math.max(0, -half),
    };
    if (way === 0) return { ...o, aL: -2.55 + 0.3 * s, aR: -2.55 - 0.3 * s, eL: -0.5 + 0.25 * s, eR: -0.5 - 0.25 * s };
    if (way === 1) return { ...o, twist: 0.55 * half, y: -0.04 + 0.03 * Math.abs(s), aL: -0.45 + 0.35 * half, aR: -0.45 - 0.35 * half, eL: -1.45, eR: -1.45, kL: 0.35 + o.kL, kR: 0.35 + o.kR, hL: -0.25 + o.hL, hR: -0.25 + o.hR };
    const up = 0.5 + 0.5 * Math.sin(b / 4);
    return { ...o, aL: mix(-0.35, -2.75, 1 - up), eL: mix(-1.2, -0.1, 1 - up), aR: mix(-0.35, -2.75, up), eR: mix(-1.2, -0.1, up) };
  },
  // Standing with the others over a cup: a sip now and then, and the free hand up when there is something to say.
  chat: (t, f) => {
    const sip = pulse(t + f.phase, 9), says = pulse(t * 1.2 + f.phase * 2, 3.9);
    return { aR: -1.05 - 0.85 * sip, aL: 0.1 - 1.0 * says, eL: -1.15 * says, yaw: 0.4 * Math.sin(t * 0.55 + f.phase), pitch: -0.06 * sip, roll: 0.03 * Math.sin(t * 0.5 + f.phase) };
  },
  // Asleep: over the desk with the head on both arms, or, where no table is, sunk back with the chin on the chest. Breathing.
  nap: (t, f) => {
    const breath = 0.012 * Math.sin(t * 1.1 + f.phase);
    return f.table
      ? { ...SIT, ...f.holds.pillow.both, sit: 1, hinge: 1, lean: NAP + breath, hL: SIT.hL - NAP, hR: SIT.hR - NAP, pitch: 0.5, yaw: 0.5 } // (the thighs stay on the seat)
      : { ...SIT, ...f.holds.lap.both, sit: 1, lean: -0.3 + breath, pitch: 0.52, roll: 0.07 };
  },
  // A yawn: stretched back with one arm up and the other hand at the mouth.
  yawn: (t, f) => ({ ...SIT, ...f.holds.lips.R, sit: 1, lean: -0.3, pitch: -0.38, aL: -2.85, eL: -0.5 }),
  // A cheer from the seat: both arms up and shaking.
  hurrah: (t, f) => {
    const s = Math.sin(t * 11 + f.phase);
    return { ...SIT, sit: 1, lean: -0.12, pitch: -0.22, aL: -2.75 + 0.2 * s, aR: -2.75 - 0.2 * s, eL: -0.3, eR: -0.3, y: 0.025 * Math.abs(Math.sin(t * 6 + f.phase)) };
  },
  // For a picture: a wave, both arms up, or simply standing straight, as their `phase` has it.
  cheese: (t, f) => {
    const way = Math.floor(f.phase / 2.1), s = Math.sin(t * 6 + f.phase);
    if (way === 0) return { zR: -2.5 + 0.3 * s, aL: 0.05, pitch: -0.12 };
    if (way === 1) return { aL: -2.7 + 0.12 * s, aR: -2.7 - 0.12 * s, eL: -0.3, eR: -0.3, pitch: -0.14, y: 0.02 * Math.abs(s) };
    return { aL: 0.08, aR: 0.08, pitch: -0.12, yaw: 0.05 * s };
  },
};
/**
 * Seated with a laptop on the knees, typing: the head down over it. `up` (0..1) is how far they
 * have looked up from it, and round at the others; `saysL` and `saysR` how far each hand is
 * off the keys and up beside what is being said.
 */
function onKnees(t, f, up, saysL, saysR) {
  const h = f.holds, o = { ...SIT, sit: 1, lean: 0.07 - 0.1 * up, pitch: 0.4 - 0.42 * up, yaw: (0.08 + 0.42 * up) * Math.sin(t * 0.45 + f.phase) };
  right(left(o, h.knees, h.talk, saysL), h.knees, h.talk, saysR);
  o.eL += 0.06 * (1 - saysL) * Math.sin(t * 17 + f.phase);
  o.eR += 0.06 * (1 - saysR) * Math.sin(t * 21 + f.phase * 2);
  return o;
}
const STRIDING = new Set(["walk", "run"]);
/** Poses that move too fast to be eased into as a change of pose is: the joints follow them closely. */
const BRISK = new Set(["walk", "run", "play"]);
/** Seated poses in which the arms go up over the head: the shadow has to keep up as it does with whoever stands (`stir`). */
const LIVELY = new Set(["hurrah", "yawn"]);
const SEATED = new Set(["type", "relax", "sip", "meeting", "facepalm", "shell", "edit", "read", "search", "phone", "think", "shut", "done", "stamp", "laptop", "nap", "yawn", "hurrah"]);
/** 0 most of the time, rising to 1 and back once every `period` seconds. */
function pulse(t, period) {
  const x = (t % period) / period;
  return x < 0.3 ? Math.sin((x / 0.3) * Math.PI) : 0;
}

/**
 * A person's colouring, the same for a given seed whichever look draws them. With a `name`, the
 * face fits it: her name never comes with a beard or a bald head, a beard only ever with a name
 * that is his. Skin, colours and glasses are the seed's alone, so a face that is told its name
 * keeps those. Without a name (and for "You") the seed decides everything, as it always did.
 */
export function colours(seed, you = false, flat = false, name = null) {
  // cloth unless it says otherwise; `rough` as in the office's paints (geo.js)
  const stuff = (color, rough = 0.92) => surface({ color, flatShading: flat, rough });
  const rnd = seeded(`look:${seed}`);
  const c = {
    skin: stuff(rnd.pick(SKIN), 0.62), hair: stuff(rnd.pick(HAIR), 0.5), top: stuff(you ? "#3a3d42" : rnd.pick(TOPS)),
    legs: stuff(rnd.pick(LEGS)), style: rnd.pick(STYLES), phase: rnd() * 6.28,
    dark: stuff("#23252a", 0.5), shoe: stuff("#26282c", 0.4), lens: stuff("#3a3f47", 0.15), blush: stuff("#f0a59b", 0.62), stuff,
  };
  c.glasses = rnd() < 0.35;
  c.beard = rnd() < 0.22 && c.style !== "long" && c.style !== "bun";
  const kind = name ? whose(name) : null;
  if (kind) {
    const fit = seeded(`fit:${seed}`); // a draw of its own, so that nothing above moves
    if (kind === "hers") c.style = fit.pick(HERS);
    else if (kind === "his") c.style = fit.pick(HIS);
    c.beard = kind === "his" && (c.style === "long" || fit() < 0.25);
  }
  return c;
}

const HAND = new THREE.Vector3();
const TILT = new THREE.Quaternion(), TIPPED = new THREE.Euler();
/**
 * Moves every joint but `sit` towards what a pose asks, `k` of the way; what a pose does not
 * say is 0. Written out joint by joint: this runs for everybody in every frame, and with a loop
 * over the names a figure's whole update took twice as long.
 */
function ease(j, to, k) {
  j.y += ((to.y ?? 0) - j.y) * k;
  j.lean += ((to.lean ?? 0) - j.lean) * k;
  j.hinge += ((to.hinge ?? 0) - j.hinge) * k;
  j.twist += ((to.twist ?? 0) - j.twist) * k;
  j.roll += ((to.roll ?? 0) - j.roll) * k;
  j.yaw += ((to.yaw ?? 0) - j.yaw) * k;
  j.pitch += ((to.pitch ?? 0) - j.pitch) * k;
  j.aL += ((to.aL ?? 0) - j.aL) * k;
  j.aR += ((to.aR ?? 0) - j.aR) * k;
  j.zR += ((to.zR ?? 0) - j.zR) * k;
  j.tL += ((to.tL ?? 0) - j.tL) * k;
  j.tR += ((to.tR ?? 0) - j.tR) * k;
  j.eL += ((to.eL ?? 0) - j.eL) * k;
  j.eR += ((to.eR ?? 0) - j.eR) * k;
  j.hL += ((to.hL ?? 0) - j.hL) * k;
  j.hR += ((to.hR ?? 0) - j.hR) * k;
  j.kL += ((to.kL ?? 0) - j.kL) * k;
  j.kR += ((to.kR ?? 0) - j.kR) * k;
}
/** Lays something in a hand the way `how` says (`facing`, above), or as it is made: `out` in front of the grip, square to the forearm. */
function lay(thing, how, grip, out) {
  if (how) {
    thing.position.copy(how.position);
    thing.quaternion.copy(how.quaternion);
  } else {
    thing.position.set(0, grip, out);
    thing.quaternion.identity();
  }
}

export class Figure {
  #stuff;
  #reach = 0; // how far the case's grip is from its axle just now

  /**
   * `seed` decides the colouring, so the same agent gets the same face every time, and `name`
   * what the face has to fit (see `colours`); `look` is the name of a look in looks.js (the one
   * in use, unless given).
   */
  constructor(seed, { visitor = false, you = false, look = currentLook(), name = null } = {}) {
    const style = LOOKS[look] ?? LOOKS[DEFAULT_LOOK];
    const m = (this.m = style.metrics);
    const c = colours(seed, you, Boolean(style.flat), name);
    /** How large they are drawn: 1, or a helper's four fifths. The metrics of the look are those of 1. */
    this.size = visitor ? HELPER.size : 1;
    if (visitor) c.vest = c.stuff(HELPER.vest, 0.7); // a look draws the body in it and leaves the sleeves their own
    this.seed = seed;
    this.name = name;
    this.look = LOOKS[look] ? look : DEFAULT_LOOK;
    this.phase = c.phase;
    /** The colour of their top, as "#rrggbb": the jacket over their chair and their note on the board match it. */
    this.top = `#${c.top.color.getHexString()}`;
    this.stride = 0;
    this.impatience = 0;
    this.beat = 0; // how far through a one-off act (the stamp), 0..1
    this.swing = 0; // at a game (`play`): how far into a stroke, -1 drawn back, 0 at the ready, 1 at the hit
    this.side = 1; // and on which side of the body it is played: 1 the right hand's own, -1 across
    this.held = null; // what the right hand has been lent (`hold`): the office's, not theirs
    this.carry = null; // "folder" while one is being taken somewhere, "suitcase" on the way in from a journey
    this.case = null; // the trolley case, made the first time it is carried
    this.pull = 0; // 0: the case stands beside them, 1: it is being pulled along behind
    this.#stuff = c.stuff;
    this.seatHeight = 0.46;
    /** Whether a table stands within reach in front of the seat they are on: whoever seats them says so. */
    this.table = true;
    this.pose = "stand";
    this.settled = 0; // seconds since they last set off or came to a halt
    this.j = { y: 0, sit: 0, lean: 0, hinge: 0, twist: 0, roll: 0, yaw: 0, pitch: 0, aL: 0, aR: 0, zR: 0, tL: 0, tR: 0, eL: 0, eR: 0, hL: 0, hR: 0, kL: 0, kR: 0 };
    /** Where this look's hands are in the seated poses (`holds`, above). */
    this.holds = holds(m, this.size);

    // The joints every look shares. The legs hang from the pelvis, so that the body above it
    // can turn against them; a hand, and whatever it holds, is on the forearm.
    this.root = new THREE.Group();
    this.frame = joint(this.root, 0, 0, 0); // everything of theirs that has their size
    this.frame.scale.setScalar(this.size);
    const body = (this.body = joint(this.frame, 0, 0, 0));
    this.head = joint(body, 0, m.neck, 0);
    this.armL = joint(body, m.shoulder, m.arm, 0);
    this.armR = joint(body, -m.shoulder, m.arm, 0);
    this.foreL = joint(this.armL, 0, -m.elbow, 0);
    this.foreR = joint(this.armR, 0, -m.elbow, 0);
    this.pelvis = joint(body, 0, 0, 0);
    this.hipL = joint(this.pelvis, m.hipGap, m.hip, 0);
    this.hipR = joint(this.pelvis, -m.hipGap, m.hip, 0);
    this.kneeL = joint(this.hipL, 0, -m.thigh, 0);
    this.kneeR = joint(this.hipR, 0, -m.thigh, 0);
    style.build(this, c, { visitor });

    // the badge everyone wears: blue lanyard, red for visitors
    const [chestY, chestZ] = m.chest;
    part(body, c.stuff(visitor ? "#d8343a" : "#2b62b8"), 0.028, 0.2, 0.012, 0.03, chestY, chestZ);
    part(body, c.stuff("#f7f7f4"), 0.085, 0.11, 0.012, 0.03, chestY - 0.1, chestZ + 0.003);

    // the things the hands sometimes hold
    const grip = m.elbow - m.hand; // the middle of the hand, seen from the elbow
    this.paper = part(this.foreR, c.stuff("#fbfbf8"), 0.19, 0.012, 0.26, 0, grip, 0.09);
    this.mark = part(this.paper, c.stuff("#d8343a"), 0.56, 1.8, 0.3, 0.1, 0, 0.16); // the stamp on it, through to both sides
    this.folder = part(this.foreL, c.stuff("#3fa35b"), 0.03, 0.26, 0.2, 0.07, grip + 0.08, 0.02);
    this.cup = new THREE.Mesh(CUP, c.stuff("#fafaf7"));
    this.cup.position.set(0, grip, 0.05);
    this.cup.rotation.x = 1.2;
    this.foreR.add(this.cup);
    this.pencil = part(this.foreR, c.stuff("#e8b33a"), 0.022, 0.022, 0.18, 0, grip + 0.04, 0.03);
    this.pencil.rotation.x = -0.46; // its point on the desk in front of the hand, its end up towards the shoulder
    this.glass = joint(this.foreR, 0, grip, 0.02); // a magnifying glass
    part(this.glass, c.dark, 0.024, 0.024, 0.1, 0, 0, 0.04);
    for (const [shape, material, y] of [[RIM, c.dark, 0], [LENS, c.stuff("#a9d9f2"), 0]]) {
      const disc = new THREE.Mesh(shape, material);
      disc.position.set(0, y, 0.16);
      this.glass.add(disc);
    }
    this.phone = joint(this.foreR, 0, grip, 0.07);
    part(this.phone, c.dark, 0.085, 0.016, 0.16, 0, 0, 0);
    const lit = part(this.phone, new THREE.MeshBasicMaterial({ color: "#bfe4ff" }), 0.07, 0.006, 0.135, 0, 0.011, 0).material; // its screen, towards the face
    // A laptop, for working where no desk is (`meeting`, `laptop`): on the table in front of the
    // seat, or on the knees (`#props` puts it there). Of the stuff the phone is made of.
    this.laptop = joint(this.root, 0, 0, 0);
    this.laptop.add(new THREE.Mesh(LAPTOP_SHELL, c.dark));
    const cos = Math.cos(LAPTOP.tilt), sin = Math.sin(LAPTOP.tilt), mid = LAPTOP.lid / 2;
    part(this.laptop, lit, LAPTOP.w - 0.03, LAPTOP.lid - 0.03, 0.003, 0, LAPTOP.thick + mid * cos + 0.0075 * sin, LAPTOP.d / 2 + mid * sin - 0.0075 * cos).rotation.x = LAPTOP.tilt;
    if (you) { // only you answer questions, so only you have the stamp
      this.stamper = joint(this.foreR, 0, grip, 0.03);
      part(this.stamper, c.stuff("#5b3a22"), 0.04, 0.1, 0.04, 0, -0.02, 0);
      part(this.stamper, c.stuff("#b3262b"), 0.085, 0.035, 0.06, 0, -0.085, 0);
    }

    // on the floor: a soft shadow, and the status ring that is always true
    const blob = (this.blob = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.2, depthWrite: false })));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.013;
    blob.scale.setScalar(this.size);
    this.root.add(blob);
    this.ringMaterial = new THREE.MeshBasicMaterial({ color: you ? "#ffffff" : STATUS_COLOR.idle, transparent: true, opacity: 0.9, depthWrite: false });
    this.ring = new THREE.Mesh(RING, this.ringMaterial);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.02;
    this.root.add(this.ring);

    // an easy target for the pointer
    this.pick = new THREE.Mesh(PICK, new THREE.MeshBasicMaterial({ visible: false }));
    this.pick.position.y = 0.78;
    this.root.add(this.pick);

    casts(this.root);
    this.laptop.children[0].layers.disable(MOVING); // it lies on their knees, or on a table: its shadow is not seen
    this.setPose("stand");
  }

  setPose(name) {
    const pose = POSES[name] ? name : "stand";
    if (STRIDING.has(pose) !== STRIDING.has(this.pose)) this.settled = 0; // setting off, or coming to a halt
    this.pose = pose;
    this.#props();
  }

  /**
   * What they have with them whatever they are doing, or `null` for nothing: `"folder"`, in the
   * left hand; `"suitcase"`, a trolley case that is pulled along behind by the right hand in a
   * walk or a run and stands beside them the rest of the time.
   */
  setCarry(what) {
    if (this.carry === what) return;
    this.carry = what;
    this.#props();
  }

  /**
   * Puts something of the office's into the right hand, or (`null`) takes it out again: a thing
   * whose origin is where it is gripped, that stands up along +y and faces +z. It is held
   * upright in the fist (`#grip`). It is lent: whoever lent it puts it back where it belongs,
   * and it is not let go of with the figure.
   */
  hold(thing) {
    if (this.held === (thing ?? null)) return;
    if (this.held?.parent === this.foreR) this.foreR.remove(this.held);
    this.held = thing ?? null;
    if (!thing) return;
    this.foreR.add(thing);
    thing.position.set(0, -this.m.fist, 0);
    this.#grip();
  }

  /**
   * Turns what the right hand was lent so that it stands up and faces the way the body does,
   * however the arm is held (a short one points anywhere): leaning back and outwards before a
   * stroke, and into it at the hit.
   */
  #grip() {
    const s = this.pose === "play" ? Math.max(-1, Math.min(1, this.swing)) : 0, back = Math.max(0, -s), fore = Math.max(0, s);
    TILT.setFromEuler(TIPPED.set(0.2 * fore - 0.3 * back, 0, (this.side < 0 && this.holds.cross ? -0.45 : 0.45) * back));
    this.held.quaternion.copy(this.armR.quaternion).multiply(this.foreR.quaternion).invert().multiply(TILT); // out of the forearm's frame into the body's
  }

  /** Shows what goes with the pose and hides the rest. */
  #props() {
    const pose = this.pose, grip = this.m.elbow - this.m.hand;
    // A sheet that is read and a phone face whoever holds them; held out or up they lie in the hand as it comes.
    lay(this.paper, pose === "read" ? this.holds.page : null, grip, 0.09);
    lay(this.phone, pose === "phone" ? this.holds.screen : null, grip, 0.07);
    this.paper.visible = pose === "wait" || pose === "stamped" || pose === "read";
    this.folder.visible = pose === "wave" || this.carry === "folder";
    this.cup.visible = pose === "coffee" || pose === "sip" || pose === "chat";
    this.pencil.visible = pose === "edit";
    this.glass.visible = pose === "search";
    this.phone.visible = pose === "phone";
    if (this.stamper) this.stamper.visible = pose === "stamp";
    this.laptop.visible = pose === "meeting" || pose === "laptop";
    if (this.laptop.visible) this.#desk();
    if (this.carry === "suitcase") this.#luggage();
    if (this.case) this.case.visible = this.carry === "suitcase";
  }

  /**
   * Puts the laptop where it is worked at: on the table in front of the seat, which is as high
   * and as far off as it is whoever sits there, or on the knees, as big as suits the look's
   * build, lying along the thighs.
   */
  #desk() {
    const laptop = this.laptop, m = this.m;
    if (this.table) {
      this.root.add(laptop);
      laptop.position.set(0, this.seatHeight + TABLE, LAPTOP.out);
      laptop.rotation.x = 0;
      laptop.scale.setScalar(1);
    } else {
      const k = Math.min(1, m.arm / 0.95), [, lapY, lapZ] = m.lap;
      this.body.add(laptop);
      laptop.position.set(0, lapY - 0.05, lapZ + 0.07 * k);
      laptop.rotation.x = Math.PI / 2 + SIT.hL;
      laptop.scale.setScalar(k);
    }
  }

  /**
   * The trolley case, as big as suits the look's build and in a colour of its owner's. It hangs
   * on the figure, not on a hand: `#trolley` stands it on its wheels and aims its handle. In
   * its own frame the axle is the origin, up is along the handle, and the body lies behind it.
   */
  #luggage() {
    if (this.case) return;
    const m = this.m, k = m.arm / 0.95, stuff = this.#stuff;
    const rnd = seeded(`case:${this.seed}`);
    const shell = stuff(rnd.pick(CASES)), dark = stuff("#23252a"), steel = stuff("#b4bbc3");
    const r = 0.032 * k, w = 0.3 * k, h = 0.42 * k, d = 0.19 * k;
    const group = (this.case = joint(this.frame, 0, r, 0));
    part(group, shell, w, h, d, 0, r * 0.4 + h / 2, -d / 2);
    for (const y of [0.3, 0.72]) part(group, dark, w + 0.006, 0.022 * k, d + 0.006, 0, r * 0.4 + h * y, -d / 2); // the two straps
    part(group, dark, 0.11 * k, 0.02 * k, 0.03 * k, 0, r * 0.4 + h + 0.01 * k, -d / 2); // the handle on top
    for (const s of [-1, 1]) {
      const wheel = new THREE.Mesh(WHEEL, dark);
      wheel.scale.set(0.035 * k, 2 * r, 2 * r);
      wheel.position.set(s * (w / 2 - 0.04 * k), 0, 0);
      group.add(wheel);
    }
    const top = r * 0.4 + h; // where the handle comes out
    const rails = [-1, 1].map((s) => part(group, steel, 0.014, 1, 0.014, s * 0.065 * k, top, -0.02 * k));
    const grip = part(group, dark, 0.17 * k, 0.026, 0.03, 0, top, -0.02 * k);
    group.userData = { r, k, top, rails, grip, stub: 0.05 * k };
    casts(group);
  }

  /**
   * Where the case is this frame: at their side on its wheels, or behind them with its grip in
   * the right hand. `dt` is the time since the last frame, or null to have it settled at once.
   */
  #trolley(dt) {
    const kase = this.case;
    if (!kase?.visible) return;
    const m = this.m, p = this.pull, { r, k, top, rails, grip, stub } = kase.userData;
    // the hand that pulls, in the figure's own space
    this.body.updateMatrix();
    this.armR.updateMatrix();
    this.foreR.updateMatrix();
    HAND.set(0, m.elbow - m.hand, 0).applyMatrix4(this.foreR.matrix).applyMatrix4(this.armR.matrix).applyMatrix4(this.body.matrix);
    // Pulled, it leans about 46 degrees whoever pulls it, walking or running: the handle is
    // telescopic and comes out as far as that takes for where their hand is. It finds that length
    // slowly, so that it does not pump in and out with every step; the lean gives instead.
    const want = Math.max(top + stub, (HAND.y - r) / Math.cos(0.8));
    this.#reach = dt === null || !this.#reach ? want : this.#reach + (want - this.#reach) * (1 - Math.exp(-dt * 2.5));
    const reach = this.#reach, tilt = Math.acos(Math.min(1, Math.max(0.4, (HAND.y - r) / reach)));
    const sideX = -(m.shoulder + 0.21 * k), sideZ = -0.03; // standing: upright at their right, the handle pushed in
    kase.position.set(sideX + (HAND.x - sideX) * p, r, sideZ + (HAND.z - reach * Math.sin(tilt) - sideZ) * p);
    kase.rotation.x = tilt * p;
    const out = stub + (reach - top - stub) * p;
    for (const rail of rails) {
      rail.scale.y = out;
      rail.position.y = top + out / 2;
    }
    grip.position.y = top + out;
  }

  get seated() {
    return SEATED.has(this.pose);
  }

  /** Frees what this figure alone owns (its materials; the shapes are shared, and what a hand was lent is the office's). */
  dispose() {
    this.hold(null);
    this.root.traverse((node) => node.material?.dispose());
  }

  /** How high a name tag should float: well clear of someone standing, just over someone seated. */
  get labelHeight() {
    const m = this.m;
    return this.seated ? this.seatHeight + (m.sitLift + (m.tall - m.hip) * (1 - (m.squash ?? 0))) * this.size + 0.07 : m.tall * this.size + 0.43;
  }

  /** Status colour of the floor ring; `urgent` makes it pulse. */
  setStatus(state, urgent) {
    this.ringMaterial.color.set(STATUS_COLOR[state] ?? STATUS_COLOR.idle);
    this.urgent = urgent;
  }

  update(dt, t) {
    const target = POSES[this.pose](t, this);
    const j = this.j;
    // Joints ease towards the pose. Once someone is under way they follow the stride closely:
    // eased as slowly as a change of pose, a running leg would lose a third of its swing.
    this.settled += dt;
    const k = 1 - Math.exp(-dt * 11);
    const quick = BRISK.has(this.pose) ? 1 - Math.exp(-dt * (11 + 15 * Math.min(1, this.settled / 0.4))) : k;
    ease(j, target, quick);
    j.sit += ((target.sit ?? 0) - j.sit) * k;
    this.pull += ((STRIDING.has(this.pose) ? 1 : 0) - this.pull) * (1 - Math.exp(-dt * 7)); // the case swings in behind as they set off
    this.#apply(t, dt);
  }

  /**
   * Puts every joint where the pose has it at time `t`, with nothing eased: for a still, or for
   * someone who is first seen in the middle of something.
   */
  settle(t = 0) {
    const target = POSES[this.pose](t, this);
    for (const key in this.j) this.j[key] = target[key] ?? 0;
    this.pull = STRIDING.has(this.pose) ? 1 : 0;
    this.#apply(t, null);
  }

  /**
   * A number that is another whenever this one's shadow is: of whoever is on their feet, how
   * every joint is bent (an arm that comes up with a cup throws a shadow across the floor,
   * and one drawn twice a second goes in jerks); of whoever sits, nothing, since their
   * shadow is the chair's and the desk's as much as their own. main.js has the shadows
   * drawn again when it changes.
   */
  get stir() {
    if (SEATED.has(this.pose) && !LIVELY.has(this.pose)) return 0;
    let sum = 0, k = 1;
    for (const key in this.j) sum += this.j[key] * (k += 2);
    return sum;
  }

  /** The joints as they are now, onto the shapes. */
  #apply(t, dt) {
    const j = this.j;
    // seated: hips come down to the seat, and the body moves back onto it
    const m = this.m;
    this.body.position.y = j.y * (m.bounce ?? 1) + j.sit * (this.seatHeight / this.size + m.sitLift - m.hip); // the seat is as high as it is, whatever their size
    // no legs: rock from side to side instead
    this.body.rotation.set(j.lean, j.twist, j.roll + (m.waddle ? (j.hR - j.hL) * m.waddle : 0));
    this.pelvis.rotation.y = -1.4 * j.twist; // the hips turn the other way, a little
    if (m.squash) this.body.scale.y = 1 - m.squash * j.sit;
    // bent at the hips (`hinge`), the seat stays where it is: the body turns about its origin, which is under the seat, and is put back by as much
    const seat = j.hinge ? j.hinge * (m.hip - m.sitLift) * this.body.scale.y : 0;
    this.body.position.z = seat ? -seat * Math.sin(j.lean) : 0;
    if (seat) this.body.position.y += seat * (1 - Math.cos(j.lean));
    this.head.rotation.set(j.pitch, j.yaw - 0.8 * j.twist, 0); // the eyes stay on where they are going
    this.armL.rotation.set(j.aL, -j.tL, 0); // turned about its length the other way round, so that both arms turn in
    this.armR.rotation.set(j.aR, j.tR, j.zR);
    this.foreL.rotation.x = j.eL;
    this.foreR.rotation.x = j.eR;
    this.hipL.rotation.x = j.hL;
    this.hipR.rotation.x = j.hR;
    this.kneeL.rotation.x = j.kL;
    this.kneeR.rotation.x = j.kR;
    this.mark.visible = this.pose === "stamped" && this.beat >= STAMP_LANDS;
    const beat = this.urgent ? 0.5 + 0.5 * Math.sin(t * 5 + this.phase) : 0;
    this.ring.scale.setScalar(1 + beat * 0.28);
    this.ringMaterial.opacity = this.urgent ? 0.55 + 0.45 * beat : 0.85;
    if (this.held) this.#grip();
    this.#trolley(dt);
  }
}
