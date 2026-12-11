// Ways the little people can be drawn. Every look hangs its shapes on the same joints (body,
// head, arms, hips, knees), so the poses in figure.js work for all of them and a look can be
// swapped while Hotdesk is running.
//
// A look is { title, blurb, metrics, build(figure, colours, { visitor }) }. A helper's colours have
// a `vest` (figure.js): the body is drawn in that, and the sleeves stay the top's own. Metrics, in metres:
//   hip, neck, arm      heights of the hip, neck and shoulder joints when standing
//   shoulder, hipGap    how far out from the middle the arms and legs attach
//   thigh               hip to knee
//   elbow               shoulder to elbow: the upper arm hangs on `armL`/`armR`, the forearm and
//                       the hand on `foreL`/`foreR`, which bend there
//   hand                shoulder to the middle of the hand (where a cup or a form is held)
//   fist                elbow to the middle of the hand as it is drawn: where the handle of something is gripped
//   tall                top of the head
//   sitLift             how far above the seat the hip joint ends up when sitting
//   chest               [height, depth] of where the badge hangs
//   lap                 where a hand rests on a thigh when sitting: [from the middle, above the
//                       body's origin (as hip and neck are), in front]
//   mouth               [above the neck joint, in front of it]: where a cup is put, and what a
//                       hand at the chin or over the eyes is measured from
//   waddle, bounce, squash   for looks without legs: rock, hop and squash instead of striding
import * as THREE from "three";

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.SphereGeometry(1, 22, 14);
const BEAD = new THREE.SphereGeometry(1, 12, 8); // the same ball for what is never seen large: eyes, cheeks, hands, shoes
const CAP = new THREE.SphereGeometry(1, 22, 9, 0, Math.PI * 2, 0, 1.75); // the top of a ball: hair
const GEM = new THREE.IcosahedronGeometry(1, 0);
const cache = new Map();
const shape = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const capsule = (r, len) => shape(`cap:${r}:${len}`, () => new THREE.CapsuleGeometry(r, len, 5, 14));
const limb = (r, len) => shape(`limb:${r}:${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 10)); // arms and legs: thin enough for fewer sides
const prism = (top, bottom, h, sides) => shape(`pr:${top}:${bottom}:${h}:${sides}`, () => new THREE.CylinderGeometry(top, bottom, h, sides));
const lathe = (key, points) => shape(key, () => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 22));

/** What the body is drawn in: the top, or the vest that a helper wears over it. */
const torso = (c) => c.vest ?? c.top;

/** Adds one shape to a joint. `at` is [x, y, z], `size` scales the unit shape, `turn` is [rx, ry, rz]. */
function add(parent, geometry, material, at, size = [1, 1, 1], turn = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.scale.set(...size);
  if (turn) mesh.rotation.set(...turn);
  parent.add(mesh);
  return mesh;
}

/** A round head of radius `r` centred `cy` above the neck, with hair, and a face unless told otherwise. */
function roundHead(head, c, r, cy, { eye = 1, eyeDrop = 0, cheeks = false, face = true } = {}) {
  add(head, BALL, c.skin, [0, cy, 0], [r, r * 0.96, r * 0.97]);
  const ey = cy + r * (0.04 - eyeDrop);
  if (face) {
    for (const s of [-1, 1]) add(head, BEAD, c.dark, [s * r * 0.38, ey, r * 0.9], [r * 0.11 * eye, r * 0.14 * eye, r * 0.07]);
    if (cheeks) for (const s of [-1, 1]) add(head, BEAD, c.blush, [s * r * 0.6, ey - r * 0.24, r * 0.72], [r * 0.15, r * 0.1, r * 0.06]);
    if (c.glasses) {
      for (const s of [-1, 1]) add(head, BOX, c.lens, [s * r * 0.38, ey, r * 0.985], [r * 0.5, r * 0.36, 0.012]);
      add(head, BOX, c.dark, [0, ey + r * 0.05, r * 0.99], [r * 1.5, r * 0.08, 0.014]);
    }
    if (c.beard) add(head, BALL, c.hair, [0, cy - r * 0.5, r * 0.56], [r * 0.66, r * 0.44, r * 0.44]);
  }
  if (c.style === "bald") return;
  const lean = c.style === "side" ? 0.28 : 0;
  add(head, CAP, c.hair, [0, cy + r * 0.02, 0], [r * 1.07, r * 1.07, r * 1.07], [-0.38, 0, lean]);
  if (c.style === "long") add(head, BALL, c.hair, [0, cy - r * 0.55, -r * 0.5], [r * 0.98, r * 1.0, r * 0.62]);
  if (c.style === "bun") add(head, BALL, c.hair, [0, cy + r * 0.98, -r * 0.42], [r * 0.4, r * 0.4, r * 0.4]);
  if (c.style === "side") add(head, BALL, c.hair, [r * 0.42, cy + r * 0.6, r * 0.62], [r * 0.52, r * 0.26, r * 0.36]);
}

export const LOOKS = {
  // --- what the office started with ------------------------------------------------------
  blocky: {
    title: "Blocks",
    blurb: "What the office started with: everything a box.",
    metrics: { hip: 0.5, neck: 1.0, arm: 0.96, shoulder: 0.29, hipGap: 0.115, thigh: 0.26, elbow: 0.19, hand: 0.5, fist: 0.24, tall: 1.42, sitLift: 0.1, chest: [0.8, 0.133], lap: [0.115, 0.63, 0.2], mouth: [0.09, 0.18] },
    build(f, c) {
      const part = (parent, material, sx, sy, sz, x, y, z) => add(parent, BOX, material, [x, y, z], [sx, sy, sz]);
      part(f.body, torso(c), 0.46, 0.5, 0.26, 0, 0.75, 0);
      const head = f.head, style = c.style;
      part(head, c.skin, 0.38, 0.36, 0.36, 0, 0.19, 0);
      for (const s of [-1, 1]) part(head, c.dark, 0.05, 0.055, 0.02, s * 0.085, 0.2, 0.181);
      if (style !== "bald") part(head, c.hair, 0.4, 0.11, 0.38, 0, 0.375, 0);
      part(head, c.hair, 0.4, style === "long" ? 0.44 : 0.2, 0.07, 0, style === "long" ? 0.14 : 0.27, -0.165);
      if (style === "long") for (const s of [-1, 1]) part(head, c.hair, 0.05, 0.36, 0.3, s * 0.2, 0.2, -0.03);
      if (style === "bun") part(head, c.hair, 0.16, 0.14, 0.16, 0, 0.47, -0.1);
      if (style === "side") part(head, c.hair, 0.1, 0.1, 0.36, 0.17, 0.31, 0.01);
      if (c.glasses) {
        part(head, c.dark, 0.36, 0.022, 0.02, 0, 0.22, 0.187);
        for (const s of [-1, 1]) part(head, c.lens, 0.12, 0.09, 0.012, s * 0.085, 0.2, 0.184);
      }
      if (c.beard) part(head, c.hair, 0.3, 0.1, 0.03, 0, 0.055, 0.182);
      for (const [arm, fore] of [[f.armL, f.foreL], [f.armR, f.foreR]]) {
        part(arm, c.top, 0.12, 0.21, 0.14, 0, -0.085, 0);
        part(fore, c.top, 0.118, 0.19, 0.138, 0, -0.095, 0);
        part(fore, c.skin, 0.11, 0.1, 0.12, 0, -0.24, 0);
      }
      for (const [hip, knee] of [[f.hipL, f.kneeL], [f.hipR, f.kneeR]]) {
        part(hip, c.legs, 0.18, 0.28, 0.2, 0, -0.13, 0);
        part(knee, c.legs, 0.165, 0.24, 0.185, 0, -0.12, 0);
        part(knee, c.shoe, 0.175, 0.07, 0.25, 0, -0.215, 0.035);
      }
    },
  },

  // --- the same person with the corners taken off ---------------------------------------------
  soft: {
    title: "Rounded",
    blurb: "The one in use unless you pick another: the proportions of Blocks with the corners taken off.",
    metrics: { hip: 0.5, neck: 1.0, arm: 0.95, shoulder: 0.275, hipGap: 0.1, thigh: 0.25, elbow: 0.18, hand: 0.46, fist: 0.22, tall: 1.41, sitLift: 0.09, chest: [0.78, 0.152], lap: [0.1, 0.62, 0.19], mouth: [0.1, 0.175] },
    build(f, c) {
      add(f.body, capsule(0.2, 0.14), torso(c), [0, 0.77, 0], [1.08, 1, 0.74]);
      roundHead(f.head, c, 0.2, 0.19);
      for (const [arm, fore] of [[f.armL, f.foreL], [f.armR, f.foreR]]) {
        add(arm, limb(0.058, 0.14), c.top, [0, -0.11, 0]); // its lower end is round about the elbow
        add(fore, limb(0.058, 0.12), c.top, [0, -0.06, 0]);
        add(fore, BEAD, c.skin, [0, -0.22, 0], [0.062, 0.062, 0.062]);
      }
      for (const [hip, knee] of [[f.hipL, f.kneeL], [f.hipR, f.kneeR]]) {
        add(hip, limb(0.085, 0.11), c.legs, [0, -0.115, 0]);
        add(knee, limb(0.075, 0.1), c.legs, [0, -0.105, 0]);
        add(knee, BEAD, c.shoe, [0, -0.2, 0.04], [0.085, 0.052, 0.135]);
      }
    },
  },

  // --- small body, big head ---------------------------------------------------------------------
  chibi: {
    title: "Big heads",
    blurb: "Half of each person is head. Reads best from far above; faces and hair do the work.",
    metrics: { hip: 0.34, neck: 0.7, arm: 0.64, shoulder: 0.225, hipGap: 0.095, thigh: 0.16, elbow: 0.11, hand: 0.32, fist: 0.16, tall: 1.3, sitLift: 0.08, chest: [0.53, 0.158], lap: [0.095, 0.455, 0.14], mouth: [0.14, 0.26] },
    build(f, c) {
      add(f.body, capsule(0.19, 0.04), torso(c), [0, 0.53, 0], [1.05, 1, 0.82]);
      roundHead(f.head, c, 0.3, 0.28, { eye: 1.35, eyeDrop: 0.12, cheeks: true });
      for (const [arm, fore] of [[f.armL, f.foreL], [f.armR, f.foreR]]) {
        add(arm, limb(0.055, 0.07), c.top, [0, -0.075, 0]);
        add(fore, limb(0.055, 0.07), c.top, [0, -0.035, 0]);
        add(fore, BEAD, c.skin, [0, -0.16, 0], [0.064, 0.064, 0.064]);
      }
      for (const [hip, knee] of [[f.hipL, f.kneeL], [f.hipR, f.kneeR]]) {
        add(hip, limb(0.08, 0.02), c.legs, [0, -0.075, 0]);
        add(knee, limb(0.075, 0.02), c.legs, [0, -0.07, 0]);
        add(knee, BEAD, c.shoe, [0, -0.125, 0.04], [0.09, 0.055, 0.135]);
      }
    },
  },

  // --- game pieces --------------------------------------------------------------------------------
  peg: {
    title: "Peg dolls",
    blurb: "Wooden game pieces: no legs, floating hands. They rock along and hop onto their chairs.",
    metrics: { hip: 0, neck: 0.83, arm: 0.66, shoulder: 0.275, hipGap: 0.1, thigh: 0.2, elbow: 0.15, hand: 0.3, fist: 0.15, tall: 1.24, sitLift: 0, chest: [0.6, 0.158], lap: [0.15, 0.42, 0.17], mouth: [0.11, 0.175], waddle: 0.085, bounce: 2.4, squash: 0.2 },
    build(f, c) {
      const body = lathe("peg", [[0.001, 0], [0.2, 0], [0.216, 0.03], [0.212, 0.1], [0.172, 0.45], [0.128, 0.72], [0.112, 0.8], [0.06, 0.84], [0.001, 0.85]]);
      add(f.body, body, torso(c), [0, 0, 0]);
      add(f.body, prism(0.213, 0.225, 0.2, 22), c.legs, [0, 0.105, 0]);
      roundHead(f.head, c, 0.2, 0.2, { eyeDrop: 0.05 });
      for (const fore of [f.foreL, f.foreR]) add(fore, BEAD, c.skin, [0, -0.15, 0], [0.066, 0.066, 0.066]);
    },
  },

  // --- folded paper -------------------------------------------------------------------------------
  lowpoly: {
    title: "Paper cut",
    blurb: "Tall and angular, as if folded from card: broad shoulders, tapered limbs, a cut-gem head.",
    metrics: { hip: 0.54, neck: 1.07, arm: 1.01, shoulder: 0.275, hipGap: 0.1, thigh: 0.27, elbow: 0.2, hand: 0.47, fist: 0.25, tall: 1.5, sitLift: 0.09, chest: [0.84, 0.125], lap: [0.1, 0.66, 0.2], mouth: [0.11, 0.14] },
    build(f, c) {
      const sixth = Math.PI / 6;
      add(f.body, prism(0.225, 0.15, 0.48, 6), torso(c), [0, 0.83, 0], [1, 1, 0.62], [0, sixth, 0]);
      add(f.body, prism(0.15, 0.135, 0.1, 6), c.legs, [0, 0.54, 0], [1, 1, 0.62], [0, sixth, 0]);
      const head = f.head;
      add(head, GEM, c.skin, [0, 0.2, 0], [0.175, 0.205, 0.175], [0, 0.55, 0]);
      for (const s of [-1, 1]) add(head, BOX, c.dark, [s * 0.07, 0.215, 0.148], [0.04, 0.045, 0.02]);
      if (c.glasses) add(head, BOX, c.lens, [0, 0.215, 0.158], [0.26, 0.07, 0.012]);
      if (c.beard) add(head, GEM, c.hair, [0, 0.085, 0.07], [0.105, 0.09, 0.09]);
      if (c.style !== "bald") add(head, GEM, c.hair, [0, 0.265, -0.035], [0.19, 0.175, 0.185], [0.2, 0.2, 0]);
      if (c.style === "long") add(head, prism(0.16, 0.12, 0.3, 5), c.hair, [0, 0.07, -0.1], [1, 1, 0.5]);
      if (c.style === "bun") add(head, GEM, c.hair, [0, 0.46, -0.07], [0.085, 0.085, 0.085]);
      if (c.style === "side") add(head, GEM, c.hair, [0.1, 0.37, 0.07], [0.1, 0.06, 0.09]);
      for (const [arm, fore] of [[f.armL, f.foreL], [f.armR, f.foreR]]) {
        add(arm, prism(0.062, 0.051, 0.21, 4), c.top, [0, -0.095, 0], [1, 1, 1], [0, Math.PI / 4, 0]);
        add(fore, prism(0.051, 0.04, 0.21, 4), c.top, [0, -0.105, 0], [1, 1, 1], [0, Math.PI / 4, 0]);
        add(fore, GEM, c.skin, [0, -0.25, 0], [0.05, 0.055, 0.05]);
      }
      for (const [hip, knee] of [[f.hipL, f.kneeL], [f.hipR, f.kneeR]]) {
        add(hip, prism(0.09, 0.07, 0.27, 5), c.legs, [0, -0.135, 0]);
        add(knee, prism(0.07, 0.05, 0.22, 5), c.legs, [0, -0.11, 0]);
        add(knee, BOX, c.shoe, [0, -0.245, 0.04], [0.11, 0.05, 0.23]);
      }
    },
    flat: true,
  },

  // --- the figure off a sign ------------------------------------------------------------------------
  pictogram: {
    title: "Pictogram",
    blurb: "The figure from a door sign: no face, a head that floats, limbs with rounded ends.",
    metrics: { hip: 0.56, neck: 1.1, arm: 1.03, shoulder: 0.285, hipGap: 0.09, thigh: 0.28, elbow: 0.2, hand: 0.44, fist: 0.19, tall: 1.5, sitLift: 0.08, chest: [0.86, 0.108], lap: [0.13, 0.68, 0.12], mouth: [0.15, 0.15] },
    build(f, c) {
      add(f.body, capsule(0.17, 0.2), torso(c), [0, 0.81, 0], [1.25, 1, 0.6]);
      roundHead(f.head, c, 0.165, 0.22, { face: false });
      for (const [arm, fore] of [[f.armL, f.foreL], [f.armR, f.foreR]]) {
        add(arm, limb(0.05, 0.18), c.top, [0, -0.11, 0]);
        add(fore, limb(0.05, 0.18), c.top, [0, -0.09, 0]);
      }
      for (const [hip, knee] of [[f.hipL, f.kneeL], [f.hipR, f.kneeR]]) {
        add(hip, limb(0.075, 0.16), c.legs, [0, -0.13, 0]);
        add(knee, limb(0.066, 0.15), c.legs, [0, -0.135, 0]);
      }
    },
  },
};

export const LOOK_NAMES = Object.keys(LOOKS);
/** What people look like until someone picks another look. */
export const DEFAULT_LOOK = "soft";
const KEY = "hotdesk.look";

/** The look in use: ?look= in the address wins, then what was chosen before, then the default. */
export function currentLook() {
  const asked = new URLSearchParams(location.search).get("look");
  if (LOOKS[asked]) return asked;
  try {
    const saved = localStorage.getItem(KEY);
    if (LOOKS[saved]) return saved;
  } catch { /* private window */ }
  return DEFAULT_LOOK;
}
export function rememberLook(name) {
  try { localStorage.setItem(KEY, name); } catch { /* private window */ }
}
