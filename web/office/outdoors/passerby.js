// Whoever is out of doors: people who walk, run or ride past an office on the routes a place
// gives them, and people who stand about or sit on its benches. They are drawn after the
// office's own people (web/people/looks.js, "Rounded": a big round head with eyes and hair, a
// body, limbs with hands and shoes, 1.41 m tall), dressed for out of doors, and they walk as
// those do (web/people/figure.js: the same stride, knees, arms and turn of the shoulders).
// It names no place.
//
//   const out = passersby(group, { y, winter });
//
// `group` is what they are added to, `y` the height of the ground they go on; with `winter`
// they wear a woollen hat and a scarf and nobody runs in shorts. What comes back:
//
//   out.material         the one lit material all of them are drawn with: a place lists it among
//                        its `materials`, so that it darkens with the night as the grounds do
//   out.add(spec)        puts one person out there and returns them (`mesh` is what stands in the
//                        scene; `mesh.userData.passerby` is their `kind`). Call it while the
//                        place is built: it makes a geometry. A spec:
//                          kind    "walk", "run" or "ride" (on a bicycle of web/office/outdoors/bicycle.js)
//                                  along a route; "stand" or "sit" in one spot; "work" on a chair
//                                  at a desk, typing, now and then looking up or leaning back
//                                  (dressed for indoors whatever the season, and brings nothing)
//                          seed    anything: what they look like and wear is drawn from it
//                          brings  on foot: "dog" (a dachshund on a lead; not for "sit"),
//                                  "coffee", "pack" (a rucksack; not for "sit") or null for
//                                  nothing; left out, the seed decides (most bring nothing,
//                                  and it never picks the dog)
//                        and for whoever goes along a route:
//                          route   [[x, z], …] in the group's metres, two points or more; its
//                                  corners are rounded off (`turn`: over how many metres, by
//                                  default about one on foot and two and a half on a bicycle)
//                          loop    true: the route is closed and gone round for ever. Otherwise
//                                  it is gone along to its end, after which they are away for
//                                  some seconds drawn from `pause` ([least, most], by default
//                                  8 to 40; four times as long after dark) and come again from
//                                  its start: begin and end it where nobody sees them appear
//                          speed   metres a second; by default 1.2 to 1.5 on foot, 2.9 running, 4.6 to 5.4 riding
//                          at      how many metres along the route they are when the office
//                                  opens; null (the default) for somebody who first turns up
//                                  after `wait` seconds
//                          colour, basket    a rider's bicycle; left out, the seed decides
//                          room    how far they may step aside from their route for somebody
//                                  else, in metres: one number, or [to their left, to their right]
//                                  (0.8 by default, 1.0 on a bicycle); 0 keeps them on the line
//                        for whoever stays in one spot:
//                          at      [x, z], where they stand, or where the middle of their hips is
//                          facing  which way they look, as a turn about the vertical (0: towards +z)
//                          seat    how high what they sit on is above `y` (0.45 by default);
//                                  their feet do not reach the ground, and swing. Whoever is
//                                  there to "work" keeps them still, and has the keys 0.49 m in
//                                  front of the hips on a top 0.28 m above the seat, as a desk
//                                  of the office has them before the middle of its chair
//   out.tick(dt)         moves them, and gives whoever was in the last picture their pose
//   out.setNight(night)  0 by day, 1 when it is dark: the riders' lamps
//   out.count, out.triangles    how many there are, and what all of them come to
//   out.rehearse(seconds, { heed })    for whoever checks them: goes through that much time at
//                        once and says how often somebody was in something or in somebody
//                        (`heed: false`: as if nobody looked where they were going)
//
// Each person is one mesh and one draw; all the riders' lamps together are one more (in the
// scene only after dark), and so is the soft shade on the ground under everybody. Somebody on
// foot is 750 to 898 triangles (the dachshund with its lead is 202 more), a rider with the
// bicycle 1,630 to 1,750. They take the sun's shadows, and cast one where the sun's picture
// of what moves reaches (surface.js, MOVING: the floor and some metres round it); the shade
// under them is there everywhere and in every weather. Twelve of them take 0.06 ms of a
// frame when all are in the picture and a hundredth of that when none is; building twelve
// takes 5 ms (9 the first time on a page).
//
// Where they go. A route is the line a place drew. Before anybody takes a step, what stands
// out of doors is looked at once (`survey`: everything built that does not move, between a
// shin's and a shoulder's height), and wherever a route leads through something (a lamp post,
// a bench, the corner of a planter) and there is a way round within two metres to one side,
// it is bent round it. A stretch with no way round (a doorway, a bridge's deck, a ramp), and
// the two ends of a route that is not a loop, are left as drawn: the place knows better
// there. While they go, everybody looks ahead for everybody else of their lot: whoever comes
// the other way is passed on the side they are on already (head on: each to their right),
// whoever is slower or stands in the way is gone round, and who cannot get by slows down and
// follows. Nobody steps aside into a thing, or further than their `room`. Somebody who has
// been held up for some seconds walks on regardless.
import * as THREE from "three";
import { Batch, paint, seeded, shapeOf } from "../geo.js";
import { MOVING, painted, stirred } from "../surface.js";
import { BIKE, bicycle } from "./bicycle.js";

// --- the measures of a person: those of the office's "Rounded" look ---------------------------
const HIP = 0.5, NECK = 1.0, ARM = 0.95, SHOULDER = 0.275, HIP_GAP = 0.1, THIGH = 0.25, ELBOW = 0.18, HAND = 0.22, SHIN = 0.2, HEAD = 0.2;
/** How far the stride moves on with every metre, walking and running (web/people/sim.js). */
const GAIT = { walk: 5.4, run: 3.6 };
const TURN = { walk: 0.9, run: 1.3, ride: 2.5 };
/**
 * How much room somebody takes up, as seen from above: `r` round their middle, `long` what a
 * bicycle reaches before and behind that; `room` how far they step aside for somebody, `ahead`
 * for how many seconds they look where they are going, and `ramp` over how many metres they
 * swing out to go round a thing.
 */
const SPACE = {
  walk: { r: 0.3, long: 0, room: 0.8, ahead: 2.5, ramp: 1.3 }, run: { r: 0.3, long: 0, room: 0.8, ahead: 2, ramp: 2 },
  ride: { r: 0.38, long: 0.55, room: 1.0, ahead: 2.2, ramp: 3.5 }, stand: { r: 0.3, long: 0 }, sit: { r: 0.32, long: 0 },
};
/** With a dachshund on the lead (it goes to their right, half a step ahead) they are wider for whoever meets them, and the middle of the two is here. (Among things it is their own width that counts: the dachshund finds its way.) */
const WITH_DOG = { r: 0.42, right: 0.14, front: 0.2 };
/** A route's bends round things are kept every so many metres of it; things are looked for between these heights above the ground. */
const BEND_STEP = 0.25, LOW = 0.22, HIGH = 1.2;
/** The shade on the ground under somebody: how dark at its middle, how far out it has faded to nothing, and how far above the ground it lies. */
const SHADE = { dark: 0.42, r: 0.6, up: 0.02, sides: 10 };

const SKIN = ["#f3cfae", "#eabd97", "#dba878", "#c78d60", "#a9714c", "#8b5b3d", "#f6dabd"];
const HAIR = ["#2b2118", "#4a3423", "#6b4a2e", "#a9773f", "#d9b25f", "#8c8c8c", "#cfcfca", "#1c1c1e", "#7a3b24"];
const STYLES = ["short", "short", "long", "long", "bun", "bald", "side"];
const COATS = ["#d8a53f", "#c4473a", "#2f7f86", "#3d5a9a", "#8a4f7d", "#e07a3f", "#5f8f4f", "#e58fa8", "#27364f", "#e9e7e1", "#4b4f57", "#7fa7c9", "#b9694f", "#6a4c7d"];
const SPORT = ["#f0b429", "#e23b40", "#2f8fd0", "#3fa35b", "#f08a3c", "#e86aa0"];
const LEGS = ["#34465f", "#2a2d33", "#565a61", "#8a7a63", "#27364f", "#6b4a3a"];
const WOOL = ["#c4473a", "#e9e7e1", "#2f7f86", "#e0b23f", "#3d5a9a", "#5f8f4f", "#8a4f7d"];
const HELMETS = ["#f1f1ee", "#e23b40", "#f0b429", "#23252a", "#2f8fd0", "#f1f1ee"];
const PACKS = ["#2f5f8f", "#c4473a", "#30343b", "#3f7a5b", "#e0b23f", "#6b4a86"];
const BIKES = ["#e23b40", "#2f8fd0", "#f0b429", "#3fa35b", "#8a56c2", "#f08a3c", "#23252a", "#e86aa0"];
const DOGS = [["#7a4a2a", "#7a4a2a"], ["#2a2320", "#a8703c"], ["#b06a34", "#b06a34"]]; // a dachshund's coat, and its muzzle and paws
const DARK = paint("#23252a", 0.5), SHOE = paint("#26282c", 0.6), CUP = paint("#f4f1e8", 0.6), LEAD = paint("#8a2f2a", 0.7);
const cloth = (color) => paint(color, 0.92);

// --- shapes, made once for the page --------------------------------------------------------------
/**
 * A rod with round ends: `len` long between the middles of its ends, `r` thick, `round` sides,
 * standing on its middle. `top` and `bottom` say how each end is closed, in steps of the
 * rounding: 2 or more is round, 1 a point, 0 open (an end that is inside something else).
 */
function pill(r, len, round, top, bottom) {
  const profile = []; // from the top down: how far out, how high, and which way it faces (out, up)
  for (let i = 0; i <= top && top; i++) { const f = (i / top) * Math.PI / 2; profile.push([r * Math.sin(f), len / 2 + r * Math.cos(f), Math.sin(f), Math.cos(f)]); }
  if (!top) profile.push([r, len / 2, 1, 0]);
  if (!bottom) profile.push([r, -len / 2, 1, 0]);
  for (let i = bottom; i >= 0 && bottom; i--) { const f = (i / bottom) * Math.PI / 2; profile.push([r * Math.sin(f), -len / 2 - r * Math.cos(f), Math.sin(f), -Math.cos(f)]); }
  const position = [], normal = [];
  const at = ([out, up, nx, ny], k) => { const a = (k / round) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return { p: [out * c, up, out * s], n: [nx * c, ny, nx * s] }; };
  const tri = (a, b, c) => { // wound so that it faces the way its points do
    const u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], v = [c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]];
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const facing = out[0] * (a.n[0] + b.n[0] + c.n[0]) + out[1] * (a.n[1] + b.n[1] + c.n[1]) + out[2] * (a.n[2] + b.n[2] + c.n[2]);
    for (const q of facing < 0 ? [a, c, b] : [a, b, c]) { position.push(...q.p); normal.push(...q.n); }
  };
  for (let i = 0; i + 1 < profile.length; i++) {
    const high = profile[i], low = profile[i + 1];
    for (let k = 0; k < round; k++) {
      if (high[0] < 1e-6) tri(at(high, k), at(low, k), at(low, k + 1));
      else if (low[0] < 1e-6) tri(at(high, k), at(high, k + 1), at(low, k));
      else { tri(at(high, k), at(low, k), at(low, k + 1)); tri(at(high, k), at(low, k + 1), at(high, k + 1)); }
    }
  }
  return { position: new Float32Array(position), normal: new Float32Array(normal) };
}
const BALL = shapeOf(new THREE.SphereGeometry(1, 14, 7)); // a bald head
// A head that has something on it: the band of the ball from under the hair down to where the neck is in the collar.
const FACE = shapeOf(new THREE.SphereGeometry(1, 14, 4, 0, Math.PI * 2, 1.0, 1.8));
const LUMP = shapeOf(new THREE.SphereGeometry(1, 8, 4)); // a shoe
const FIST = shapeOf(new THREE.SphereGeometry(1, 7, 4)); // a hand
const BEAD = shapeOf(new THREE.SphereGeometry(1, 6, 4)); // hair that hangs down, a bun, a beard, a rucksack, a dog's head
const GEM = shapeOf(new THREE.IcosahedronGeometry(1, 0)); // an eye, the bobble on a hat, a dog's ear
const CAP = shapeOf(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, 1.75)); // the top of a ball: hair, a hat, a helmet
const BODY = pill(0.2, 0.14, 12, 3, 2), UPPER = pill(0.058, 0.14, 6, 2, 2), FORE = pill(0.058, 0.17, 6, 0, 0);
const UPPER_LEG = pill(0.085, 0.11, 6, 1, 2), LOWER_LEG = pill(0.075, 0.145, 5, 2, 0), BAND = pill(1, 1, 8, 0, 0);
const DOG_BODY = pill(0.068, 0.25, 6, 2, 2), PEG = pill(1, 1, 4, 0, 0);
/** A thread one metre long from the origin up: a lead, drawn out between a hand and a collar. */
const THREAD = (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1, true).translate(0, 0.5, 0); return shapeOf(g); })();
const LAMP = new THREE.SphereGeometry(0.085, 8, 5).toNonIndexed().attributes.position.array; // a rider's light, as points round its middle

// --- joints --------------------------------------------------------------------------------------
/**
 * The joints of one person: for each, the joint it hangs on (-1: the person's own frame), where
 * it is when they stand at rest, how it is turned now (`rot`, three angles about x, y and z as
 * three.js turns an object) and moved from its place (`shift`), and where that puts it
 * (`world`: three rows of a turning and a place, twelve numbers a joint).
 */
class Rig {
  names = {};
  parent = [];
  rest = [];

  joint(name, parent, x, y, z) {
    this.names[name] = this.parent.length;
    this.parent.push(parent);
    this.rest.push(x, y, z);
    return this.names[name];
  }

  done() {
    const n = this.parent.length;
    this.count = n;
    this.parent = Int8Array.from(this.parent);
    this.rest = Float32Array.from(this.rest);
    this.rot = new Float32Array(n * 3);
    this.shift = new Float32Array(n * 3);
    this.world = new Float32Array(n * 12);
    return this;
  }

  turn(j, x, y = 0, z = 0) {
    const k = j * 3;
    this.rot[k] = x; this.rot[k + 1] = y; this.rot[k + 2] = z;
  }

  /** Where every joint is now. A joint whose parent is -2 is left as somebody set it by hand (a lead). */
  solve() {
    const { parent, rest, rot, shift, world: w, count } = this;
    for (let j = 0, k = 0, j3 = 0; j < count; j++, k += 12, j3 += 3) {
      const p = parent[j];
      if (p === -2) continue;
      const a = Math.cos(rot[j3]), b = Math.sin(rot[j3]), c = Math.cos(rot[j3 + 1]), d = Math.sin(rot[j3 + 1]), e = Math.cos(rot[j3 + 2]), f = Math.sin(rot[j3 + 2]);
      const r0 = c * e, r1 = -c * f, r2 = d, r3 = a * f + b * e * d, r4 = a * e - b * f * d, r5 = -b * c, r6 = b * f - a * e * d, r7 = b * e + a * f * d, r8 = a * c;
      let x = rest[j3] + shift[j3], y = rest[j3 + 1] + shift[j3 + 1], z = rest[j3 + 2] + shift[j3 + 2];
      if (p < 0) {
        w[k] = r0; w[k + 1] = r1; w[k + 2] = r2; w[k + 3] = r3; w[k + 4] = r4; w[k + 5] = r5; w[k + 6] = r6; w[k + 7] = r7; w[k + 8] = r8;
        w[k + 9] = x; w[k + 10] = y; w[k + 11] = z;
        continue;
      }
      const q = p * 12, p3 = p * 3;
      x -= rest[p3]; y -= rest[p3 + 1]; z -= rest[p3 + 2];
      const m0 = w[q], m1 = w[q + 1], m2 = w[q + 2], m3 = w[q + 3], m4 = w[q + 4], m5 = w[q + 5], m6 = w[q + 6], m7 = w[q + 7], m8 = w[q + 8];
      w[k] = m0 * r0 + m1 * r3 + m2 * r6; w[k + 1] = m0 * r1 + m1 * r4 + m2 * r7; w[k + 2] = m0 * r2 + m1 * r5 + m2 * r8;
      w[k + 3] = m3 * r0 + m4 * r3 + m5 * r6; w[k + 4] = m3 * r1 + m4 * r4 + m5 * r7; w[k + 5] = m3 * r2 + m4 * r5 + m5 * r8;
      w[k + 6] = m6 * r0 + m7 * r3 + m8 * r6; w[k + 7] = m6 * r1 + m7 * r4 + m8 * r7; w[k + 8] = m6 * r2 + m7 * r5 + m8 * r8;
      w[k + 9] = m0 * x + m1 * y + m2 * z + w[q + 9]; w[k + 10] = m3 * x + m4 * y + m5 * z + w[q + 10]; w[k + 11] = m6 * x + m7 * y + m8 * z + w[q + 11];
    }
  }

  /** Where the point (x, y, z) of joint `j`, measured from the joint, is now: into `out`. */
  point(j, x, y, z, out) {
    const w = this.world, k = j * 12;
    out[0] = w[k] * x + w[k + 1] * y + w[k + 2] * z + w[k + 9];
    out[1] = w[k + 3] * x + w[k + 4] * y + w[k + 5] * z + w[k + 10];
    out[2] = w[k + 6] * x + w[k + 7] * y + w[k + 8] * z + w[k + 11];
    return out;
  }
}

/**
 * Makes one mesh's worth of geometry of what `draw(batch, hang)` draws: `hang(joint)` says which
 * joint the parts that follow hang on (-1: nothing moves them). Points that parts of one joint
 * share become one point. Gives the geometry, the runs of points with their joints, where every
 * point is from its joint at rest, and how many triangles it came to.
 */
function gather(rig, draw) {
  const b = new Batch({ edge: 0 }), cuts = [];
  draw(b, (joint) => cuts.push([joint, b.triangles * 3]));
  const triangles = b.triangles, raw = b.mesh(null).geometry;
  const P = raw.attributes.position.array, N = raw.attributes.normal.array, C = raw.attributes.color.array, F = raw.attributes.finish.array;
  const points = P.length / 3, index = new Uint16Array(points), runs = [];
  // the points that are left, in rows as long as there could be at most; `next` strings together those that share a place
  const position = new Float32Array(points * 3), normal = new Float32Array(points * 3), color = new Float32Array(points * 3), finish = new Float32Array(points * 2), next = new Int32Array(points);
  let count = 0;
  cuts.forEach(([joint, from], c) => {
    const to = c + 1 < cuts.length ? cuts[c + 1][1] : points, first = count, seen = new Map();
    for (let i = from; i < to; i++) {
      const a = i * 3, f = i * 2, key = (Math.round((P[a] + 4) * 2048) * 16384 + Math.round((P[a + 1] + 4) * 2048)) * 16384 + Math.round((P[a + 2] + 4) * 2048);
      const head = seen.get(key) ?? -1;
      let same = -1;
      for (let v = head; v >= 0; v = next[v]) {
        const n = v * 3;
        if (Math.abs(normal[n] - N[a]) + Math.abs(normal[n + 1] - N[a + 1]) + Math.abs(normal[n + 2] - N[a + 2]) < 0.03
          && Math.abs(color[n] - C[a]) + Math.abs(color[n + 1] - C[a + 1]) + Math.abs(color[n + 2] - C[a + 2]) < 0.004
          && Math.abs(finish[v * 2] - F[f]) + Math.abs(finish[v * 2 + 1] - F[f + 1]) < 0.004) { same = v; break; }
      }
      if (same < 0) {
        same = count++;
        const n = same * 3;
        position[n] = P[a]; position[n + 1] = P[a + 1]; position[n + 2] = P[a + 2];
        normal[n] = N[a]; normal[n + 1] = N[a + 1]; normal[n + 2] = N[a + 2];
        color[n] = C[a]; color[n + 1] = C[a + 1]; color[n + 2] = C[a + 2];
        finish[same * 2] = F[f]; finish[same * 2 + 1] = F[f + 1];
        next[same] = head;
        seen.set(key, same);
      }
      index[i] = same;
    }
    if (count > first) runs.push(joint, first, count);
  });
  const g = new THREE.BufferGeometry(), rest = position.slice(0, count * 3), facing = normal.slice(0, count * 3);
  for (let r = 0; r < runs.length; r += 3) { // from here on a point is known by where it is from its joint
    const j = runs[r] * 3;
    if (runs[r] < 0) continue;
    for (let v = runs[r + 1] * 3; v < runs[r + 2] * 3; v += 3) { rest[v] -= rig.rest[j]; rest[v + 1] -= rig.rest[j + 1]; rest[v + 2] -= rig.rest[j + 2]; }
  }
  const live = new THREE.BufferAttribute(position.slice(0, count * 3), 3), lit = new THREE.BufferAttribute(normal.slice(0, count * 3), 3);
  live.setUsage(THREE.DynamicDrawUsage);
  lit.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", live);
  g.setAttribute("normal", lit);
  g.setAttribute("color", new THREE.BufferAttribute(color.slice(0, count * 3), 3));
  g.setAttribute("finish", new THREE.BufferAttribute(finish.slice(0, count * 2), 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  // what never moves is drawn first and never written again
  const still = runs[0] < 0 ? runs[2] : 0;
  return { geometry: g, runs: Int32Array.from(runs), rest, facing, still, triangles };
}

/** Writes every point where its joint has taken it. */
function skin({ geometry, runs, rest, facing, still, rig }) {
  const at = geometry.attributes.position, lit = geometry.attributes.normal, P = at.array, N = lit.array, w = rig.world;
  for (let r = 0; r < runs.length; r += 3) {
    if (runs[r] < 0) continue;
    const k = runs[r] * 12, m0 = w[k], m1 = w[k + 1], m2 = w[k + 2], m3 = w[k + 3], m4 = w[k + 4], m5 = w[k + 5], m6 = w[k + 6], m7 = w[k + 7], m8 = w[k + 8], tx = w[k + 9], ty = w[k + 10], tz = w[k + 11];
    for (let v = runs[r + 1] * 3, end = runs[r + 2] * 3; v < end; v += 3) {
      const x = rest[v], y = rest[v + 1], z = rest[v + 2], nx = facing[v], ny = facing[v + 1], nz = facing[v + 2];
      P[v] = m0 * x + m1 * y + m2 * z + tx; P[v + 1] = m3 * x + m4 * y + m5 * z + ty; P[v + 2] = m6 * x + m7 * y + m8 * z + tz;
      N[v] = m0 * nx + m1 * ny + m2 * nz; N[v + 1] = m3 * nx + m4 * ny + m5 * nz; N[v + 2] = m6 * nx + m7 * ny + m8 * nz;
    }
  }
  if (still) { at.addUpdateRange(still * 3, P.length - still * 3); lit.addUpdateRange(still * 3, N.length - still * 3); }
  at.needsUpdate = true;
  lit.needsUpdate = true;
}

// --- what somebody looks like ----------------------------------------------------------------------
/** Skin, hair, clothes and what they have on their head, drawn from `rnd`. */
function dress(rnd, kind, winter) {
  const style = rnd.pick(STYLES), sport = kind === "run";
  return {
    skin: paint(rnd.pick(SKIN), 0.62), hair: paint(rnd.pick(HAIR), 0.5), style,
    top: cloth(rnd.pick(sport ? SPORT : COATS)), legs: cloth(sport ? rnd.pick(["#23252a", "#27364f", "#34465f"]) : rnd.pick(LEGS)),
    shorts: sport && !winter, beard: rnd() < 0.2 && style !== "long" && style !== "bun",
    hat: winter && kind !== "ride" ? cloth(rnd.pick(WOOL)) : null, scarf: winter && !sport ? cloth(rnd.pick(WOOL)) : null,
    helmet: kind === "ride" ? paint(rnd.pick(HELMETS), 0.35) : null, pack: paint(rnd.pick(PACKS), 0.8),
  };
}

/** The joints of a body: `seat` is how high the joint is about which the body leans (the floor for whoever walks, the hips for whoever sits). */
function bones(rig, seat) {
  const body = rig.joint("body", -1, 0, seat, 0);
  rig.joint("head", body, 0, NECK, 0);
  const pelvis = rig.joint("pelvis", body, 0, seat, 0);
  for (const [side, s] of [["L", 1], ["R", -1]]) {
    const arm = rig.joint(`arm${side}`, body, s * SHOULDER, ARM, 0);
    rig.joint(`fore${side}`, arm, s * SHOULDER, ARM - ELBOW, 0);
    const hip = rig.joint(`hip${side}`, pelvis, s * HIP_GAP, HIP, 0);
    const knee = rig.joint(`knee${side}`, hip, s * HIP_GAP, HIP - THIGH, 0);
    rig.joint(`foot${side}`, knee, s * HIP_GAP, HIP - THIGH - SHIN, 0);
  }
}

/** Draws somebody standing at rest on y = 0, facing +z, and says which joint each part hangs on. `held` is what the left arm is bent up to hold: the sum of its two angles. */
function person(b, hang, j, look, { brings = null, held = 0 } = {}) {
  const { skin, hair, style, top, legs } = look, r = HEAD, cy = NECK + 0.19;
  hang(j.body);
  b.put(top, BODY, 0, 0.77, 0, { size: [1.08, 1, 0.74] });
  if (brings === "pack") b.put(look.pack, BEAD, 0, 0.8, -0.165, { size: [0.155, 0.175, 0.095] });
  if (look.scarf) { // wound round the neck, one end hanging down in front
    b.put(look.scarf, BAND, 0, 1.0, 0.005, { size: [0.145, 0.085, 0.125] });
    b.slab(look.scarf, 0.07, 0.8, 0.135, 0.075, 0.2, 0.025, 0, -0.12);
  }
  hang(j.head);
  const covered = look.hat ?? look.helmet;
  b.put(skin, covered || style !== "bald" ? FACE : BALL, 0, cy, 0, { size: [r, r * 0.96, r * 0.97] });
  for (const s of [-1, 1]) b.put(DARK, GEM, s * r * 0.38, cy + r * 0.04, r * 0.9, { size: [r * 0.11, r * 0.14, r * 0.07] });
  if (look.beard) b.put(hair, BEAD, 0, cy - r * 0.5, r * 0.56, { size: [r * 0.66, r * 0.44, r * 0.44] });
  if (look.helmet) b.put(look.helmet, CAP, 0, cy + r * 0.06, r * 0.03, { rx: -0.16, size: [r * 1.14, r * 1.04, r * 1.24] });
  else if (look.hat) {
    b.put(look.hat, CAP, 0, cy + r * 0.03, 0, { rx: -0.3, size: r * 1.1 });
    b.put(look.hat, GEM, 0, cy + r * 1.22, -r * 0.38, { size: 0.055 }); // its bobble
  } else if (style !== "bald") b.put(hair, CAP, 0, cy + r * 0.02, 0, { rx: -0.38, rz: style === "side" ? 0.28 : 0, size: r * 1.07 });
  if (style === "long") b.put(hair, BEAD, 0, cy - r * 0.55, -r * 0.5, { size: [r * 0.98, r, r * 0.62] });
  if (style === "bun" && !covered) b.put(hair, BEAD, 0, cy + r * 0.98, -r * 0.42, { size: r * 0.4 });
  if (style === "side" && !covered) b.put(hair, BEAD, r * 0.42, cy + r * 0.6, r * 0.62, { size: [r * 0.52, r * 0.26, r * 0.36] });
  for (const [side, s] of [["L", 1], ["R", -1]]) {
    hang(j[`arm${side}`]);
    b.put(top, UPPER, s * SHOULDER, ARM - 0.11, 0);
    hang(j[`fore${side}`]);
    b.put(top, FORE, s * SHOULDER, ARM - ELBOW - 0.085, 0);
    b.put(skin, FIST, s * SHOULDER, ARM - ELBOW - HAND, 0, { size: 0.062 });
    if (brings === "coffee" && s > 0) { // a cup that stands upright once the arm is bent up by `held`
      const up = 0.035;
      b.cyl(CUP, s * SHOULDER, ARM - ELBOW - HAND + up * Math.cos(held) - 0.055, -up * Math.sin(held), 0.034, 0.11, { seg: 6, top: 1.25, rx: -held });
    }
    hang(j[`hip${side}`]);
    b.put(legs, UPPER_LEG, s * HIP_GAP, HIP - 0.115, 0);
    hang(j[`knee${side}`]);
    b.put(look.shorts ? skin : legs, LOWER_LEG, s * HIP_GAP, HIP - THIGH - 0.1275, 0);
    hang(j[`foot${side}`]);
    b.put(SHOE, LUMP, s * HIP_GAP, HIP - THIGH - SHIN, 0.04, { size: [0.085, 0.052, 0.135] });
  }
}

/** Where the dachshund goes beside whoever has it on the lead, and where on it the lead is fastened. */
const DOG = { x: -0.4, z: 0.55, collar: [0, 0.205, 0.15] };
/** A dachshund standing at (x, z), nose towards +z: long, low, ears that hang, a tail that is up. */
function dachshund(b, hang, j, [coat, tan]) {
  const fur = paint(coat, 0.8), paws = paint(tan, 0.8), { x, z } = DOG;
  hang(j.dog);
  b.put(fur, DOG_BODY, x, 0.145, z, { rx: Math.PI / 2 });
  b.put(fur, BEAD, x, 0.23, z + 0.215, { size: [0.066, 0.062, 0.078] });
  b.cyl(paws, x, 0.17, z + 0.3, 0.034, 0.1, { seg: 5, top: 0.55, rx: Math.PI / 2 });
  b.slab(DARK, x, 0.204, z + 0.345, 0.03, 0.026, 0.02);
  for (const s of [-1, 1]) b.put(fur, GEM, x + s * 0.066, 0.205, z + 0.2, { rz: s * 0.25, size: [0.02, 0.058, 0.04] });
  for (const [name, s, front] of [["FL", 1, 1], ["FR", -1, 1], ["BL", 1, -1], ["BR", -1, -1]]) {
    hang(j[`leg${name}`]);
    b.put(paws, PEG, x + s * 0.042, 0.045, z + front * 0.135, { size: [0.027, 0.09, 0.027] });
  }
  hang(j.tail);
  b.put(fur, PEG, x, 0.225, z - 0.215, { rx: -0.7, size: [0.014, 0.15, 0.014] });
}

// --- the three ways of going --------------------------------------------------------------------
/** How far a knee is bent, 0..1, at `a` of its leg's stride: as the office's people bend theirs. */
const fold = (a) => Math.max(0, Math.cos(a + 0.5));
/**
 * The angles of two bones, `u` and `v` long, that hang from (hy, hz) and end at (ty, tz), in
 * the plane they swing in: [how far the first is swung, how far the second is bent against
 * it], as turns about x (negative is forwards). `way` 1 bends as a knee does, -1 as an elbow.
 */
function reach(hy, hz, ty, tz, u, v, way) {
  const dy = ty - hy, dz = tz - hz, d = Math.min((u + v) * 0.995, Math.max(Math.abs(u - v) + 0.005, Math.hypot(dy, dz)));
  const toward = Math.atan2(dz, -dy), open = Math.acos((u * u + d * d - v * v) / (2 * u * d)), bend = Math.PI - Math.acos((u * u + v * v - d * d) / (2 * u * v));
  return way > 0 ? [-(toward + open), bend] : [-(toward - open), -bend];
}
const HAND_AT = [0, 0, 0], COLLAR_AT = [0, 0, 0];
/** A coffee is held with the arm bent up like this: the upper arm's swing and the elbow's bend. */
const HOLD = { a: -0.5, e: -1.3 };

/** On foot: a walk or a run, as the office's own people walk and run. */
function striding(it, t) {
  const { rig, j } = it, a = it.stride, s = Math.sin(a), c = Math.cos(a), run = it.kind === "run";
  const swing = run ? 1.05 : 0.74, twist = (run ? 0.3 : 0.2) * s, lift = run ? -0.12 : 0;
  const hipL = -swing * s + lift, hipR = swing * s + lift, kneeL = run ? 0.22 + 1.5 * fold(a) : 1.05 * fold(a), kneeR = run ? 0.22 + 1.5 * fold(a + Math.PI) : 1.05 * fold(a + Math.PI);
  rig.turn(j.body, run ? 0.26 : 0, twist, (run ? 0.035 : 0.05) * c);
  // the body comes down as the legs part, by as much as keeps the front heel on the ground; a runner is off it between two steps
  rig.shift[j.body * 3 + 1] = run ? 0.08 * Math.abs(s) - 0.01 : -HIP * (1 - Math.cos(0.74 * s));
  rig.turn(j.head, run ? -0.14 : 0.02 + 0.05 * Math.abs(s), -0.8 * twist + it.gaze * Math.sin(t * 0.31 + it.phase)); // looking about a little
  rig.turn(j.pelvis, 0, -1.4 * twist);
  rig.turn(j.hipL, hipL);
  rig.turn(j.hipR, hipR);
  rig.turn(j.kneeL, kneeL);
  rig.turn(j.kneeR, kneeR);
  rig.turn(j.footL, -0.45 * (hipL + kneeL)); // an ankle gives: the toes are not as far up in front, nor as far down behind, as the shin
  rig.turn(j.footR, -0.45 * (hipR + kneeR));
  rig.turn(j.armL, run ? 0.95 * s + 0.1 : 0.72 * s);
  rig.turn(j.armR, run ? -0.95 * s + 0.1 : -0.72 * s);
  rig.turn(j.foreL, run ? -1.4 - 0.25 * Math.max(0, -s) : -0.22 - 0.4 * Math.max(0, -s));
  rig.turn(j.foreR, run ? -1.4 - 0.25 * Math.max(0, s) : -0.22 - 0.4 * Math.max(0, s));
  if (it.brings === "coffee") { rig.turn(j.armL, HOLD.a + 0.03 * c); rig.turn(j.foreL, HOLD.e); } // a hand that holds something is kept still
  if (it.brings !== "dog") return rig.solve();
  rig.turn(j.armR, -0.32 + 0.05 * s);
  rig.turn(j.foreR, -0.25);
  // the dachshund: many small steps to one of theirs, a body that bobs, a tail that never stops
  const p = it.dist * 15, trot = 0.5 * Math.sin(p);
  rig.shift[j.dog * 3] = 0.05 * Math.sin(t * 0.7 + it.phase);
  rig.shift[j.dog * 3 + 1] = 0.012 * Math.abs(Math.cos(p));
  rig.turn(j.dog, 0.03 * Math.sin(p * 2), 0.1 * Math.sin(t * 0.7 + it.phase + 1.2));
  rig.turn(j.legFL, trot); rig.turn(j.legBR, trot); rig.turn(j.legFR, -trot); rig.turn(j.legBL, -trot);
  rig.turn(j.tail, 0, 0, 0.5 * Math.sin(t * 14));
  rig.solve();
  leash(rig, j);
}

/** The lead, from the hand that holds it to the collar: a thread drawn out between the two, once both are where they are. */
function leash(rig, j) {
  const h = rig.point(j.foreR, 0, -HAND - 0.03, 0, HAND_AT), d = rig.point(j.dog, ...DOG.collar, COLLAR_AT), w = rig.world, k = j.lead * 12;
  const yx = d[0] - h[0], yy = d[1] - h[1], yz = d[2] - h[2], flat = Math.hypot(yx, yz) || 1;
  // across it, level; and the third way, square to both
  const ux = yz / flat, uz = -yx / flat, len = Math.hypot(yx, yy, yz) || 1, vx = (-uz * yy) / len, vy = (uz * yx - ux * yz) / len, vz = (ux * yy) / len;
  w[k] = ux; w[k + 1] = yx; w[k + 2] = vx; w[k + 3] = 0; w[k + 4] = yy; w[k + 5] = vy; w[k + 6] = uz; w[k + 7] = yz; w[k + 8] = vz;
  w[k + 9] = h[0]; w[k + 10] = h[1]; w[k + 11] = h[2];
}

/** How far above a seat the hips of somebody who sits on it are (as the office's people sit), and where their hands lie on their thighs. */
const SIT = { lift: 0.09, hip: -1.5, knee: 1.45, arm: 0.05, fore: -1.0, turn: 0.9 };
/** Not going anywhere: standing about, or sitting on something with feet that do not reach the ground. */
function resting(it, t) {
  const { rig, j } = it, p = it.phase, look = it.gaze * 2.2 * Math.sin(t * 0.31 + p) + 0.25 * Math.sin(t * 0.13 + p * 2);
  if (it.kind === "sit") {
    rig.turn(j.body, -0.05 + 0.012 * Math.sin(t * 0.8 + p), 0.25 * look);
    rig.turn(j.head, 0.04 + 0.03 * Math.sin(t * 0.5 + p), 0.75 * look);
    rig.turn(j.pelvis, 0, -0.25 * look); // the legs stay where they are
    rig.turn(j.hipL, SIT.hip + 0.05); rig.turn(j.hipR, SIT.hip + 0.05);
    rig.turn(j.kneeL, SIT.knee + 0.2 * Math.sin(t * 2.1 + p)); rig.turn(j.kneeR, SIT.knee + 0.2 * Math.sin(t * 2.1 + p + 2.3)); // and swing
    rig.turn(j.armL, SIT.arm, -SIT.turn); rig.turn(j.armR, SIT.arm, SIT.turn);
    rig.turn(j.foreL, SIT.fore); rig.turn(j.foreR, SIT.fore);
  } else { // the weight on one leg, the other knee a little bent, the arms hanging
    rig.turn(j.body, 0, 0.3 * look, 0.02 * Math.sin(t * 0.45 + p));
    rig.turn(j.head, 0.02, 0.7 * look);
    rig.turn(j.pelvis, 0, -0.3 * look);
    rig.turn(j.hipL, -0.1); rig.turn(j.kneeL, 0.2);
    rig.turn(j.armL, 0.04 * Math.sin(t * 0.45 + p)); rig.turn(j.armR, -0.04 * Math.sin(t * 0.45 + p));
    rig.turn(j.foreL, -0.12); rig.turn(j.foreR, -0.12);
  }
  if (it.brings === "coffee") { rig.turn(j.armL, HOLD.a + 0.02 * Math.sin(t * 0.8 + p)); rig.turn(j.foreL, HOLD.e); }
  if (it.brings !== "dog") return rig.solve();
  rig.turn(j.armR, -0.3); // the dachshund stands and waits, which does not stop its tail
  rig.turn(j.foreR, -0.25);
  rig.turn(j.dog, 0, 0.5 * Math.sin(t * 0.37 + p));
  rig.turn(j.tail, 0, 0, 0.5 * Math.sin(t * 14));
  rig.solve();
  leash(rig, j);
}

/** Where a rider's hips are on the saddle, how far they lean to the bars, and how many times the wheels go round for once of the cranks. */
const RIDE = { y: BIKE.saddle[0] + 0.02, z: BIKE.saddle[1], lean: 0.3, gear: 2.6 };
/** On a bicycle: the wheels turn by the way gone, the cranks with them, and each foot is where its pedal is. */
function riding(it, t) {
  const { rig, j } = it, { y: by, z: bz, length } = BIKE.crank, c = it.dist / BIKE.wheel / RIDE.gear + it.phase, lean = RIDE.lean + 0.015 * Math.sin(c * 2);
  rig.turn(j.rear, it.dist / BIKE.wheel);
  rig.turn(j.front, it.dist / BIKE.wheel + 0.6);
  rig.turn(j.cranks, c);
  rig.turn(j.pedalL, -c);
  rig.turn(j.pedalR, -c);
  rig.turn(j.body, lean, 0, 0.02 * Math.sin(c));
  rig.turn(j.head, -lean * 0.85, it.gaze * Math.sin(t * 0.31 + it.phase));
  const sy = RIDE.y + (ARM - HIP) * Math.cos(lean), sz = RIDE.z + (ARM - HIP) * Math.sin(lean); // a shoulder
  const [a, e] = reach(sy, sz, BIKE.grips[1] + 0.035, BIKE.grips[2], ELBOW, HAND, -1);
  rig.turn(j.armL, a - lean); rig.turn(j.armR, a - lean);
  rig.turn(j.foreL, e); rig.turn(j.foreR, e);
  for (const [side, s] of [["L", 1], ["R", -1]]) { // the left pedal is half a turn behind the right one
    const py = by + s * length * Math.sin(c), pz = bz - s * length * Math.cos(c);
    const [swing, bend] = reach(RIDE.y, RIDE.z, py + 0.064, pz - 0.03, THIGH, SHIN, 1);
    rig.turn(j[`hip${side}`], swing - lean);
    rig.turn(j[`knee${side}`], bend);
    rig.turn(j[`foot${side}`], 0.12 * Math.sin(c + (s > 0 ? Math.PI : 0)) - swing - bend); // the sole stays on the pedal
  }
  rig.solve();
}

/**
 * The angles of an arm whose hand is `x` in from its shoulder towards the middle of the body,
 * `y` above the shoulder and `z` in front of it, in the body's own frame, as the office's people
 * work theirs out (web/people/figure.js, `reach`): [the upper arm's swing, its turn about its own
 * length (towards the middle), the elbow's bend]. What is out of reach is pointed at.
 */
function grasp(x, y, z) {
  const most = (ELBOW + HAND) * 0.985, far = Math.hypot(x, y, z), k = far > most ? most / far : 1, d = Math.max(far * k, Math.abs(ELBOW - HAND) + 0.01);
  const bend = Math.PI - Math.acos((ELBOW * ELBOW + HAND * HAND - d * d) / (2 * ELBOW * HAND)), off = HAND * Math.sin(bend);
  const turn = Math.asin(Math.max(-1, Math.min(1, (x * k) / off)));
  return [Math.atan2(z * k, y * k) - Math.atan2(off * Math.cos(turn), -ELBOW - HAND * Math.cos(bend)), turn, -bend];
}
/**
 * At a desk: how far whoever types leans towards the keys, and where a hand is on them (from the
 * middle of the body, above the seat, in front of the hips). `spell` is how many seconds it is
 * from one look up to the next, at least and at most; `up` and `back` are the parts of that time
 * in which they look up from the screen and lean back with their hands in their lap.
 */
const WORK = { lean: 0.2, keys: [0.13, 0.315, 0.49], spell: [17, 31], up: [0.6, 0.72], back: [0.78, 0.94] };
const KEYS = (() => { // the arm of somebody who leans by WORK.lean: the same for everybody
  const [x, up, out] = WORK.keys, high = up - SIT.lift, cos = Math.cos(WORK.lean), sin = Math.sin(WORK.lean);
  return grasp(SHOULDER - x, high * cos + out * sin - (ARM - HIP), out * cos - high * sin);
})();
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
/** Sitting at a desk and typing; now and then they look up from the screen, or lean back and think. */
function working(it, t) {
  const { rig, j } = it, p = it.phase, spell = WORK.spell[0] + (WORK.spell[1] - WORK.spell[0]) * ((p * 7.3) % 1), u = (t / spell + p) % 1, edge = 0.7 / spell;
  const part = ([from, to]) => ease((u - from) / edge) * ease((to - u) / edge);
  const up = part(WORK.up), back = part(WORK.back), keys = 1 - back, typing = keys * (1 - up), way = (p * 3.1) % 1 < 0.5 ? 1 : -1;
  const lean = WORK.lean * keys - 0.06 * up - 0.22 * back + 0.008 * Math.sin(t * 0.8 + p);
  rig.turn(j.body, lean, 0.04 * Math.sin(t * 0.23 + p) + 0.1 * way * back);
  // the eyes on the screen, not on the keys; up from it and to one side; at the ceiling
  rig.turn(j.head, 0.06 - 0.5 * lean - 0.2 * up - 0.12 * back + 0.02 * typing * Math.sin(t * 1.3 + p), 0.06 * Math.sin(t * 0.4 + p) + way * (0.7 * up + 0.25 * back * Math.sin(t * 0.5 + p)));
  rig.turn(j.pelvis, 0, 0);
  for (const [side, s, beat] of [["L", 1, 17], ["R", -1, 21]]) {
    rig.turn(j[`hip${side}`], SIT.hip - lean); // the thighs stay on the seat however the body leans, the shins hang, the feet are still
    rig.turn(j[`knee${side}`], -SIT.hip + 0.12 * s * Math.sin(p * 5));
    // the hands on the keys, where they stay while the body sits up; or on the thighs, lifted over the edge of the desk on the way
    rig.turn(j[`arm${side}`], (KEYS[0] + WORK.lean - lean) * keys + SIT.arm * back, -s * (KEYS[1] * keys + SIT.turn * back));
    rig.turn(j[`fore${side}`], KEYS[2] * keys + SIT.fore * back - 0.45 * Math.sin(back * Math.PI) + 0.07 * typing * Math.sin(t * beat + p * s));
  }
  rig.solve();
}

/** What gives each kind its pose. */
const POSES = { walk: striding, run: striding, ride: riding, stand: resting, sit: resting, work: working };

/** A route with its corners rounded off over about `radius` metres: its points, how far along each is, and how long it is. */
function rounded(route, loop, radius) {
  const out = [], n = route.length;
  const corner = (A, B, C) => {
    const l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]);
    if (l1 < 1e-6 || l2 < 1e-6) return void out.push(B);
    const d1 = [(B[0] - A[0]) / l1, (B[1] - A[1]) / l1], d2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2];
    const turn = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    if (turn < 0.05) return void out.push(B);
    const t = Math.min(radius * Math.tan(Math.min(turn, 2.6) / 2), 0.45 * l1, 0.45 * l2), steps = Math.max(2, Math.ceil(turn / 0.17));
    const P = [B[0] - d1[0] * t, B[1] - d1[1] * t], Q = [B[0] + d2[0] * t, B[1] + d2[1] * t];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      out.push([a * P[0] + b * B[0] + c * Q[0], a * P[1] + b * B[1] + c * Q[1]]);
    }
  };
  if (loop) {
    for (let i = 0; i < n; i++) corner(route[(i + n - 1) % n], route[i], route[(i + 1) % n]);
    out.push(out[0]);
  } else {
    out.push(route[0]);
    for (let i = 1; i < n - 1; i++) corner(route[i - 1], route[i], route[i + 1]);
    out.push(route[n - 1]);
  }
  const points = new Float32Array(out.length * 2), far = new Float32Array(out.length);
  out.forEach(([x, z], i) => {
    points[i * 2] = x; points[i * 2 + 1] = z;
    far[i] = i ? far[i - 1] + Math.hypot(x - out[i - 1][0], z - out[i - 1][1]) : 0;
  });
  return { points, far, length: far[far.length - 1] };
}

/**
 * What stands in the way out of doors, looked at once: everything under `root` that is built
 * where it stands (a mesh that nothing moves or turns, of the stuff the office is made of)
 * and has a part between a shin's and a shoulder's height above `y`, near one of `paths`.
 * Gives `free(x, z, r)`: whether a round of `r` metres about a spot touches none of it.
 */
function survey(root, paths, y) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { points } of paths) {
    for (let k = 0; k < points.length; k += 2) { x0 = Math.min(x0, points[k]); x1 = Math.max(x1, points[k]); z0 = Math.min(z0, points[k + 1]); z1 = Math.max(z1, points[k + 1]); }
  }
  if (!(x1 >= x0)) return { free: () => true, cells: 0 };
  x0 -= 3; x1 += 3; z0 -= 3; z1 += 3;
  const cell = Math.max(0.2, Math.sqrt(((x1 - x0) * (z1 - z0)) / 4e6)), w = Math.ceil((x1 - x0) / cell), h = Math.ceil((z1 - z0) / cell), grid = new Uint8Array(w * h);
  // only what is within a few metres of a route is worth looking at: a coarse picture of where the routes are
  const COARSE = 4, cw = Math.ceil((x1 - x0) / COARSE), ch = Math.ceil((z1 - z0) / COARSE), near = new Uint8Array(cw * ch);
  for (const { points } of paths) {
    for (let k = 0; k + 3 < points.length; k += 2) {
      const ax = points[k], az = points[k + 1], bx = points[k + 2], bz = points[k + 3], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let i = 0; i <= n; i++) {
        const ci = Math.floor((ax + ((bx - ax) * i) / n - x0) / COARSE), cj = Math.floor((az + ((bz - az) * i) / n - z0) / COARSE);
        for (let j = Math.max(0, cj - 1); j <= Math.min(ch - 1, cj + 1); j++) for (let c = Math.max(0, ci - 1); c <= Math.min(cw - 1, ci + 1); c++) near[j * cw + c] = 1;
      }
    }
  }
  const lo = y + LOW, hi = y + HIGH;
  let cells = 0;
  const mark = (x, z) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell);
    if (i >= 0 && j >= 0 && i < w && j < h && !grid[j * w + i]) { grid[j * w + i] = 1; cells++; }
  };
  /** What of a ring of points [x, y, z, …] lies on the side of height `at` that `keep` says (1: above, -1: below). */
  const cut = (ring, at, keep) => {
    const out = [];
    for (let k = 0; k < ring.length; k += 3) {
      const n = (k + 3) % ring.length, a = (ring[k + 1] - at) * keep, b = (ring[n + 1] - at) * keep;
      if (a >= 0) out.push(ring[k], ring[k + 1], ring[k + 2]);
      if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); out.push(ring[k] + (ring[n] - ring[k]) * t, at, ring[k + 2] + (ring[n + 2] - ring[k + 2]) * t); }
    }
    return out;
  };
  const visit = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (Math.max(ay, by, cy) < lo || Math.min(ay, by, cy) > hi) return;
    const minx = Math.min(ax, bx, cx), maxx = Math.max(ax, bx, cx), minz = Math.min(az, bz, cz), maxz = Math.max(az, bz, cz);
    if (maxx < x0 || minx > x1 || maxz < z0 || minz > z1) return;
    let wanted = false;
    for (let j = Math.max(0, Math.floor((minz - z0) / COARSE)), j1 = Math.min(ch - 1, Math.floor((maxz - z0) / COARSE)); j <= j1 && !wanted; j++) {
      for (let i = Math.max(0, Math.floor((minx - x0) / COARSE)), i1 = Math.min(cw - 1, Math.floor((maxx - x0) / COARSE)); i <= i1; i++) if (near[j * cw + i]) { wanted = true; break; }
    }
    if (!wanted) return;
    const ring = cut(cut([ax, ay, az, bx, by, bz, cx, cy, cz], lo, 1), hi, -1), n = ring.length / 3;
    if (n < 2) return;
    for (let k = 0; k < n; k++) { // its edges
      const a = k * 3, b = ((k + 1) % n) * 3, steps = Math.max(1, Math.ceil(Math.hypot(ring[b] - ring[a], ring[b + 2] - ring[a + 2]) / (cell * 0.5)));
      for (let i = 0; i <= steps; i++) mark(ring[a] + ((ring[b] - ring[a]) * i) / steps, ring[a + 2] + ((ring[b + 2] - ring[a + 2]) * i) / steps);
    }
    for (let k = 1; k + 1 < n; k++) { // and what lies between them, where it is not on edge as seen from above
      const a = k * 3, b = a + 3, ux = ring[a] - ring[0], uz = ring[a + 2] - ring[2], vx = ring[b] - ring[0], vz = ring[b + 2] - ring[2];
      if (Math.abs(ux * vz - uz * vx) < cell * cell) continue;
      const m = Math.ceil(Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(ux - vx, uz - vz)) / (cell * 0.7));
      for (let i = 1; i < m; i++) for (let j = 1; i + j < m; j++) mark(ring[0] + (ux * i + vx * j) / m, ring[2] + (uz * i + vz * j) / m);
    }
  };
  /** Built where it stands: neither it nor anything it hangs on is moved, turned or sized. */
  const fixed = (node) => {
    for (let n = node; n; n = n.parent) {
      if (n.position.x || n.position.y || n.position.z || n.rotation.x || n.rotation.y || n.rotation.z || n.scale.x !== 1 || n.scale.y !== 1 || n.scale.z !== 1) return false;
      if (n === root) break;
    }
    return true;
  };
  root.traverse((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.userData.passerby || !node.material?.isMeshStandardMaterial || !fixed(node)) return;
    const at = node.geometry.attributes.position, index = node.geometry.index?.array;
    if (!at || at.isInterleavedBufferAttribute) return;
    const P = at.array;
    // (nearly every triangle of a place is all above or all below those heights, or far from every route: those are passed over here)
    if (index) for (let k = 0; k + 2 < index.length; k += 3) { const a = index[k] * 3, b = index[k + 1] * 3, c = index[k + 2] * 3; visit(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]); }
    else for (let k = 0, end = P.length - 8; k < end; k += 9) {
      const ay = P[k + 1], by = P[k + 4], cy = P[k + 7], ax = P[k];
      if ((ay < lo && by < lo && cy < lo) || (ay > hi && by > hi && cy > hi) || (ax < x0 && P[k + 3] < x0 && P[k + 6] < x0) || (ax > x1 && P[k + 3] > x1 && P[k + 6] > x1)) continue;
      visit(ax, ay, P[k + 2], P[k + 3], by, P[k + 5], P[k + 6], cy, P[k + 8]);
    }
  });
  return {
    cells,
    free(x, z, r) {
      const i0 = Math.max(0, Math.floor((x - r - x0) / cell)), i1 = Math.min(w - 1, Math.floor((x + r - x0) / cell)), j0 = Math.max(0, Math.floor((z - r - z0) / cell)), j1 = Math.min(h - 1, Math.floor((z + r - z0) / cell));
      const reach = (r + cell * 0.3) ** 2;
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (grid[j * w + i] && (x0 + (i + 0.5) * cell - x) ** 2 + (z0 + (j + 0.5) * cell - z) ** 2 < reach) return false;
        }
      }
      return true;
    },
  };
}

/**
 * Has every lot of people under `root` look at what stands out of doors, now that all of it is
 * built: some milliseconds a lot, which are better spent while the office is made than on its
 * first frame.
 */
export function settled(root) {
  root.traverse((node) => { for (const lot of node.userData.afoot ?? []) lot.settle(); });
}

/** Whoever is out of doors round a place; see the top of this file. */
export function passersby(group, { y = 0, winter = false } = {}) {
  const material = painted();
  const beam = new THREE.MeshBasicMaterial({ color: "#fff2c8", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const dusk = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: SHADE.dark, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const all = [], riders = [], shaded = [];
  let lamps = null, shades = null, night = 0, clock = 0, triangles = 0, land = null;

  /** One mesh for every rider's lamp: a ball of light before each bicycle, put where it is in every frame after dark. */
  const light = () => {
    if (lamps) { group.remove(lamps); lamps.geometry.dispose(); }
    const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(riders.length * LAMP.length), 3);
    at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", at);
    lamps = new THREE.Mesh(g, beam);
    lamps.frustumCulled = false; // it is wherever the riders are
    lamps.visible = night > 0.02;
    lamps.renderOrder = 1;
    group.add(lamps);
  };
  const shine = () => {
    const P = lamps.geometry.attributes.position.array, [, ly, lz] = BIKE.lamp;
    riders.forEach((it, r) => {
      const { position: at, rotation } = it.mesh, sin = Math.sin(rotation.y), cos = Math.cos(rotation.y), on = it.mesh.visible ? 1 : 0;
      const x = at.x + sin * (lz + 0.05), h = at.y + ly, z = at.z + cos * (lz + 0.05);
      for (let i = 0, k = r * LAMP.length; i < LAMP.length; i += 3, k += 3) { P[k] = x + LAMP[i] * on; P[k + 1] = h + LAMP[i + 1] * on; P[k + 2] = z + LAMP[i + 2] * on; }
    });
    lamps.geometry.attributes.position.needsUpdate = true;
  };

  /**
   * One mesh for the shade under everybody who stands on the ground: a soft dark round for each
   * (long under a bicycle), dark at its middle and nothing at its rim, put under them in every frame.
   */
  const shade = () => {
    if (shades) { group.remove(shades); shades.geometry.dispose(); }
    const n = SHADE.sides, each = 1 + 2 * n, g = new THREE.BufferGeometry(), dark = new Float32Array(shaded.length * each * 4), index = [];
    shaded.forEach((_, p) => {
      const o = p * each;
      for (let v = 0; v <= n; v++) dark[(o + v) * 4 + 3] = 1; // the middle and the ring round it; the outer ring is nothing
      for (let k = 0; k < n; k++) {
        const a = o + 1 + k, b = o + 1 + ((k + 1) % n);
        index.push(o, b, a, a, b, b + n, a, b + n, a + n);
      }
    });
    const at = new THREE.BufferAttribute(new Float32Array(shaded.length * each * 3), 3);
    at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", at);
    g.setAttribute("color", new THREE.BufferAttribute(dark, 4));
    g.setIndex(index);
    shades = new THREE.Mesh(g, dusk);
    shades.frustumCulled = false; // it is wherever they are
    group.add(shades);
    lie();
  };
  const lie = () => {
    const P = shades.geometry.attributes.position.array, n = SHADE.sides, each = 1 + 2 * n;
    shaded.forEach((it, p) => {
      const { position: at, rotation } = it.mesh, sin = Math.sin(rotation.y), cos = Math.cos(rotation.y), on = it.mesh.visible ? 1 : 0;
      const wide = (it.kind === "ride" ? 0.45 : SHADE.r) * on, long = (it.kind === "ride" ? 1.1 : SHADE.r) * on, h = (it.still ? at.y : y + it.lift) + SHADE.up;
      let k = p * each * 3;
      P[k++] = at.x; P[k++] = h; P[k++] = at.z;
      for (const share of [0.45, 1]) {
        for (let v = 0; v < n; v++) {
          const a = (v / n) * 2 * Math.PI, across = Math.cos(a) * wide * share, along = Math.sin(a) * long * share;
          P[k++] = at.x + across * cos + along * sin; P[k++] = h; P[k++] = at.z - across * sin + along * cos;
        }
      }
    });
    shades.geometry.attributes.position.needsUpdate = true;
  };

  /** Where a route is `s` metres along it, and which way it goes there: into `out` as [x, z, the way's x, the way's z]. */
  const along = (path, loop, s, out) => {
    const { points, far, length } = path;
    s = loop ? ((s % length) + length) % length : Math.max(0, Math.min(length, s));
    let lo = 0, hi = far.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (far[mid] <= s) lo = mid; else hi = mid - 1; }
    const x0 = points[lo * 2], z0 = points[lo * 2 + 1], dx = points[lo * 2 + 2] - x0, dz = points[lo * 2 + 3] - z0, l = far[lo + 1] - far[lo] || 1, u = (s - far[lo]) / l;
    out[0] = x0 + dx * u; out[1] = z0 + dz * u; out[2] = dx / l; out[3] = dz / l;
    return out;
  };
  const SPOT = [0, 0, 0, 0];
  /** How far to the right of their route its bends round things put somebody who is `s` along it. */
  const bendAt = (it, s) => {
    if (!it.bend) return 0;
    const n = it.bend.length, f = (it.loop ? ((s % it.path.length) + it.path.length) % it.path.length : Math.max(0, Math.min(it.path.length, s))) / BEND_STEP, i = Math.min(n - 1, Math.floor(f)), j = it.loop ? (i + 1) % n : Math.min(n - 1, i + 1);
    return it.bend[i] + (it.bend[j] - it.bend[i]) * (f - Math.floor(f));
  };
  /** Whether they would be clear of every thing `s` along their route and `aside` to the right of where its bends put them. */
  const clear = (it, s, aside) => {
    const [x, z, tx, tz] = along(it.path, it.loop, s, SPOT), o = bendAt(it, s) + aside;
    return land.free(x - tz * o, z + tx * o, it.girth);
  };

  /**
   * Looks at what stands out of doors, once, and bends every route round what it leads through
   * (the top of this file says when it is left as drawn). `it.excused` marks the stretches left.
   */
  const settle = () => {
    const movers = all.filter((it) => !it.still);
    let root = group;
    while (root.parent && !root.parent.isScene) root = root.parent;
    land = movers.length ? survey(root, movers.map((it) => it.path), y) : { free: () => true, cells: 0 };
    api.unsettled = [];
    api.bent = [];
    api.free = land.free;
    if (!land.cells) return;
    for (const it of movers) {
      const { path, loop } = it, n = Math.floor(path.length / BEND_STEP) + 1, blocked = new Uint8Array(n), room = SPACE[it.kind];
      const at = (i, o) => { const [x, z, tx, tz] = along(path, loop, i * BEND_STEP, SPOT); return land.free(x - tz * o, z + tx * o, it.girth + 0.04); };
      let any = false;
      for (let i = 0; i < n; i++) if (!at(i, 0)) { blocked[i] = 1; any = true; }
      if (!any) continue;
      const bend = new Float32Array(n), excused = new Uint8Array(n), pad = Math.ceil((it.girth + 0.3) / BEND_STEP), ramp = Math.ceil(room.ramp / BEND_STEP);
      for (let i = 0; i < n; i++) {
        if (!blocked[i]) continue;
        let end = i; // a run of it: stretches in something with less than a step between them are one
        for (let k = i + 1; k < n && k <= end + pad; k++) if (blocked[k]) end = k;
        const from = i - pad, to = end + pad, long = (end - i) * BEND_STEP;
        // (a route that is not a loop begins and ends where nobody sees: in a doorway, behind a wall, past the edge)
        const tried = loop || (from > 2 && to < n - 3), q = (k) => ((k % n) + n) % n;
        let best = null;
        // To either side: how far aside each spot of the stretch has to be, at the least, to be clear; the side that asks for less wins.
        if (tried) for (const way of [1, -1]) {
          const steps = [];
          let most = 0;
          for (let k = from; k <= to && most < 99; k++) {
            let m = 0;
            while (m <= 12 && !at(q(k), way * m * 0.15)) m++;
            steps.push(m);
            most = m > 12 ? 99 : Math.max(most, m);
          }
          if (most < 99 && (!best || most < best.most)) best = { way, steps, most };
        }
        if (!best) {
          for (let k = i; k <= end; k++) excused[k] = 1;
          if (tried && long <= 3) api.unsettled.push({ seed: it.seed, kind: it.kind, at: [...along(path, loop, i * BEND_STEP, SPOT)].slice(0, 2).map((v) => Math.round(v * 10) / 10), metres: long });
        } else {
          const { way, steps, most } = best, wide = steps.map((m, k) => { // no sooner back than half a metre past a thing, where that is clear too
            const more = Math.max(...steps.slice(Math.max(0, k - 2), k + 3));
            return at(q(from + k), way * more * 0.15) ? more : m;
          });
          api.bent.push({ seed: it.seed, at: [...along(path, loop, ((i + end) / 2) * BEND_STEP, SPOT)].slice(0, 2).map((v) => Math.round(v * 10) / 10), metres: long, aside: way * most * 0.15 });
          for (let k = from - ramp; k <= to + ramp; k++) {
            if (!loop && (k < 0 || k >= n)) continue;
            const u = k < from ? (k - (from - ramp)) / ramp : k > to ? (to + ramp - k) / ramp : 1, m = wide[Math.max(0, Math.min(wide.length - 1, k - from))];
            const share = way * m * 0.15 * u * u * (3 - 2 * u);
            if (Math.abs(share) > Math.abs(bend[q(k)])) bend[q(k)] = share;
          }
        }
        i = end;
      }
      it.bend = bend;
      it.excused = excused;
    }
  };

  /** Puts them where they are: on their route, as far aside as its bends and whoever they step aside for put them, facing the way they go. `step` is how far along it they have just come (null: put there afresh). */
  const place = (it, step) => {
    const [x, z, tx, tz] = along(it.path, it.loop, it.s, SPOT), o = bendAt(it, it.s) + it.side, at = it.mesh.position;
    const nx = x - tz * o, nz = z + tx * o, dx = nx - at.x, dz = nz - at.z, gone = step === null ? 0 : Math.hypot(dx, dz);
    at.set(nx, y, nz); // (a place whose ground is not all one height lifts them after every step: `lift` remembers by how much)
    if (step === null) it.heading = Math.atan2(tx, tz);
    else if (gone > 1e-5) { // round to the way they are going over half a metre or so of it, whichever way round is shorter
      const want = Math.atan2(dx, dz), off = Math.atan2(Math.sin(want - it.heading), Math.cos(want - it.heading));
      it.heading += off * (1 - Math.exp(-gone * 5));
    }
    it.mesh.rotation.y = it.heading;
    return gone;
  };

  /** Where the middle of what they take up is, and how they are moving: kept for everybody to look at before anybody moves. */
  const mark = (it) => {
    const at = it.mesh.position, sin = Math.sin(it.mesh.rotation.y), cos = Math.cos(it.mesh.rotation.y), v = it.still ? 0 : it.speed * it.pace;
    it.cx = at.x - cos * it.right + sin * it.front; it.cz = at.z + sin * it.right + cos * it.front;
    it.fx = sin; it.fz = cos; it.vx = sin * v; it.vz = cos * v;
    it.here = it.mesh.visible && it.kind !== "work";
  };
  /** Whether nothing stands the next few steps of somebody's way, that far aside of their line. */
  const free = (it, aside) => clear(it, it.s + 0.3, aside) && clear(it, it.s + 0.6, aside) && clear(it, it.s + 0.9, aside) && clear(it, it.s + 1.2, aside);
  /** Has somebody look ahead for everybody else: how far aside they want to be (`it.aim`) and how fast they may go (`it.hold`, a share of their speed). */
  const heed = (it, dt) => {
    it.aim = 0; it.hold = 1;
    it.hurry = Math.abs(it.side) > 0.05 && !(clear(it, it.s + 0.4, it.side) && clear(it, it.s + 0.8, it.side) && clear(it, it.s + 1.2, it.side)); // something stands where they have stepped aside to: back to the line, now
    if (it.through > 0) { it.through -= dt; return; } // (on regardless of whoever is in the way, not of what stands there)
    const { fx, fz } = it, rx = -fz, rz = fx, space = SPACE[it.kind];
    let push = 0, squeezed = false;
    for (const other of all) {
      if (other === it || !other.here) continue;
      const dx = other.cx - it.cx, dz = other.cz - it.cz, ahead = dx * fx + dz * fz, reach = it.long + other.long;
      if (ahead > it.speed * space.ahead + 3 + reach || ahead < -3) continue;
      const side = dx * rx + dz * rz, need = it.r + other.r + 0.1; // (to my right when it is more than nothing)
      if (Math.abs(side) > need + 3) continue;
      const theirs = other.vx * fx + other.vz * fz, closing = it.speed - theirs, behind = -(need + 0.3 + reach);
      const beside = ahead > behind && ahead < need + reach; // level with me already, whichever of us is the faster
      if (ahead > behind && (closing > 0.05 || beside)) {
        const t = beside ? 0 : Math.max(0, ahead - reach - need * 0.3) / closing;
        if (t <= space.ahead || ahead < need + 1.2 + reach) {
          const pass = side + (other.vx * rx + other.vz * rz) * Math.min(t, space.ahead); // where they will be when I am beside them
          if (Math.abs(pass) < need) {
            // away from them; nose to nose each to their right, and of two who go the same way in one spot the first to the right
            const want = (Math.abs(pass) > 0.08 ? -Math.sign(pass) : theirs > 0 && other.n < it.n ? -1 : 1) * (need - Math.abs(pass));
            if (push && Math.sign(push) !== Math.sign(want)) squeezed = true;
            if (Math.abs(want) > Math.abs(push)) push = want;
          }
        }
      }
      if (ahead > 0 && Math.abs(side) < need - 0.05 && closing > 0) { // in my way and near: no faster than they go, and not into them
        const gap = ahead - need - reach, brake = Math.max(0.6, it.speed * 0.9);
        if (gap < brake) it.hold = Math.min(it.hold, Math.max(theirs > 0 ? theirs / it.speed : 0, gap / brake));
      }
    }
    if (push) { // as far aside as they need to be, their room allows, and nothing stands
      // from where they are towards there, a hand's breadth at a time, and no further than the first thing: a post
      // is not stepped across to the room behind it. (On the line itself nothing stands: `settle` saw to that.)
      const want = Math.max(-it.room[0], Math.min(it.room[1], it.side + push)), way = Math.sign(want - it.side) * 0.1;
      let aim = it.hurry ? 0 : it.side;
      if (!it.hurry) while (way && (want - aim) * way > 0 && free(it, Math.abs(want - aim) > 0.1 ? aim + way : want)) aim = Math.abs(want - aim) > 0.1 ? aim + way : want;
      it.aim = aim;
    } else if (squeezed && !it.hurry) it.aim = it.side;
    // held up for seconds on end (nose to nose on a narrow way, behind somebody who stands in it): on, regardless
    it.stuck = it.hold < 0.3 ? it.stuck + dt : Math.max(0, it.stuck - dt);
    if (it.stuck > 2.5) { it.stuck = 0; it.through = 4; it.aim = 0; it.hold = 1; }
  };

  const add = ({ kind = "walk", route, loop = false, speed = null, at = null, wait = 0, pause = [8, 40], seed = all.length, brings, colour, basket, turn = TURN[kind], facing = 0, seat = 0.45, room } = {}) => {
    const still = kind === "sit" || kind === "stand" || kind === "work", seated = kind === "sit" || kind === "work";
    if (!POSES[kind]) throw new Error(`Nobody out of doors is there to "${kind}": it is "walk", "run", "ride", "stand", "sit" or "work".`);
    if (still ? !(at?.length === 2) : !(route?.length >= 2)) throw new Error(still ? `Whoever is to ${kind} out of doors needs somewhere to: at: [x, z].` : "Whoever is out of doors needs a route of two points or more.");
    const rnd = seeded(`out of doors:${seed}`), look = dress(rnd, kind, winter && kind !== "work"), rig = new Rig();
    const draw = rnd(); // (always drawn, so that asking for something does not change what they look like)
    if (kind === "run" || kind === "ride") brings = kind === "ride" && draw < 0.3 ? "pack" : null;
    else if (brings === undefined) brings = draw < 0.2 ? "pack" : draw < 0.35 ? "coffee" : null;
    if (kind === "sit" && (brings === "dog" || brings === "pack")) brings = null; // nothing sits down with a rucksack on, and the dachshund would be in the bench
    if (kind === "work") brings = null; // both hands are on the keys
    let made;
    if (kind === "ride") {
      const turning = { frame: -1 };
      for (const [name, hub] of [["rear", 0], ["front", 1]]) turning[name] = rig.joint(name, -1, 0, BIKE.wheel, BIKE.hubs[hub]);
      turning.cranks = rig.joint("cranks", -1, 0, BIKE.crank.y, BIKE.crank.z);
      turning.pedalL = rig.joint("pedalL", turning.cranks, BIKE.crank.out, BIKE.crank.y, BIKE.crank.z - BIKE.crank.length);
      turning.pedalR = rig.joint("pedalR", turning.cranks, -BIKE.crank.out, BIKE.crank.y, BIKE.crank.z + BIKE.crank.length);
      bones(rig, HIP);
      rig.done();
      rig.shift[rig.names.body * 3 + 1] = RIDE.y - HIP; // onto the saddle
      rig.shift[rig.names.body * 3 + 2] = RIDE.z;
      made = gather(rig, (b, hang) => {
        bicycle(b, colour ?? rnd.pick(BIKES), { basket: basket ?? rnd() < 0.3, part: (name) => hang(turning[name]) });
        person(b, hang, rig.names, look, { brings });
      });
    } else {
      bones(rig, seated ? HIP : 0);
      if (brings === "dog") {
        const dog = rig.joint("dog", -1, DOG.x, 0, DOG.z);
        for (const [name, s, front] of [["FL", 1, 1], ["FR", -1, 1], ["BL", 1, -1], ["BR", -1, -1]]) rig.joint(`leg${name}`, dog, DOG.x + s * 0.042, 0.09, DOG.z + front * 0.135);
        rig.joint("tail", dog, DOG.x, 0.18, DOG.z - 0.19);
        rig.joint("lead", -2, 0, 0, 0);
      }
      rig.done();
      if (seated) rig.shift[rig.names.body * 3 + 1] = seat + SIT.lift - HIP; // onto the seat
      made = gather(rig, (b, hang) => {
        person(b, hang, rig.names, look, { brings, held: HOLD.a + HOLD.e });
        if (brings !== "dog") return;
        dachshund(b, hang, rig.names, rnd.pick(DOGS));
        hang(rig.names.lead);
        b.put(LEAD, THREAD, 0, 0, 0, { size: [0.007, 1, 0.007] });
      });
    }
    const mesh = new THREE.Mesh(made.geometry, material);
    mesh.receiveShadow = true;
    if (kind !== "work") mesh.layers.enable(MOVING); // the sun casts their shadow with the shadows of whatever moves (surface.js)
    mesh.userData.passerby = kind;
    // every pose fits inside this, so that whoever is out of the picture is left out of it
    made.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(brings === "dog" ? -0.2 : 0, 0.7, brings === "dog" ? 0.3 : 0), brings === "dog" ? 1.5 : 1.25);
    const space = SPACE[kind] ?? SPACE.sit, wide = brings === "dog" ? WITH_DOG : { r: space.r, right: 0, front: 0 }, give = room ?? space.room ?? 0;
    const it = {
      kind, seed, n: all.length, mesh, rig, j: rig.names, ...made, brings, still, path: still ? null : rounded(route, loop, turn), loop, pause,
      speed: speed ?? (kind === "ride" ? rnd.range(4.6, 5.4) : kind === "run" ? 2.9 : rnd.range(1.2, 1.5)),
      s: 0, heading: 0, away: 0, dist: rnd() * 40, stride: rnd() * 6.28, phase: rnd() * 6.28, gaze: kind === "run" ? 0.05 : rnd.range(0.1, 0.3), seen: true,
      // what they take up, and how they get by: see `heed`
      r: wide.r, girth: space.r, right: wide.right, front: wide.front, long: space.long, room: Array.isArray(give) ? give : [give, give],
      side: 0, aim: 0, pace: 1, hold: 1, hurry: false, stuck: 0, through: 0, lift: 0, bend: null, excused: null,
    };
    mesh.onBeforeRender = (renderer, scene, camera) => { if (camera.isPerspectiveCamera) it.seen = true; }; // in the picture (not only in the sun's, for a shadow): worth posing for the next one
    if (still) {
      mesh.position.set(at[0], y, at[1]);
      mesh.rotation.y = facing;
    } else {
      if (at === null) { it.away = Math.max(wait, 0.001); mesh.visible = false; } else it.s = Math.max(0, Math.min(it.path.length - 0.01, at));
      place(it, null);
    }
    POSES[kind](it, 0);
    skin(it);
    group.add(mesh);
    all.push(it);
    land = null; // (somebody new: the routes are looked over again before the next step)
    triangles += made.triangles;
    if (kind === "ride") { riders.push(it); light(); }
    if (kind !== "work" && kind !== "sit") { shaded.push(it); shade(); }
    return it;
  };

  /** Moves everybody on by `dt` seconds; with `pose`, whoever was in the last picture is given theirs. Says whether anybody in the picture moved. */
  const move = (dt, pose, heeding = true) => {
    if (!land) settle();
    clock += dt;
    let stir = false;
    for (const it of all) mark(it);
    for (const it of all) {
      if (it.still) {
        if (pose && it.seen) { it.seen = false; POSES[it.kind](it, clock); skin(it); }
        continue;
      }
      if (it.away > 0) {
        it.away -= dt;
        if (it.away > 0) continue;
        it.s = 0; it.side = 0; it.pace = 1; it.stuck = 0; it.through = 0;
        it.mesh.visible = true;
        it.seen = true;
        place(it, null);
      }
      it.lift = it.mesh.position.y - y;
      if (heeding) heed(it, dt); else { it.aim = 0; it.hold = 1; it.hurry = false; }
      it.pace += (it.hold - it.pace) * (1 - Math.exp(-dt * (it.hold < it.pace ? 7 : 2.5)));
      const step = it.speed * it.pace * dt, drift = (it.aim - it.side) * (1 - Math.exp(-dt * (it.aim || it.hurry ? 5 : 1.5))), most = 0.6 * step;
      it.side += Math.max(-most, Math.min(most, drift)); // aside no faster than a step to the side for two ahead
      it.s += step;
      if (it.s >= it.path.length) {
        if (!it.loop) {
          it.mesh.visible = false;
          it.away = (it.pause[0] + Math.random() * (it.pause[1] - it.pause[0])) * (1 + 3 * night);
          continue;
        }
        it.s %= it.path.length;
      }
      const gone = place(it, step); // the stride goes by the way really gone, so that no foot slides
      it.dist += gone;
      if (it.kind !== "ride") it.stride += gone * GAIT[it.kind];
      if (!it.seen) continue;
      stir = true;
      if (!pose) continue;
      it.seen = false;
      POSES[it.kind](it, clock);
      skin(it);
    }
    return stir;
  };

  const api = {
    material, add,
    /** After the routes were last looked over: the stretches that lead through something small that no way was found round, as [{ seed, kind, at, metres }]. */
    unsettled: [],
    /** And the bends that were made: [{ seed, at, metres, aside }], `aside` to the right of the route as drawn. */
    bent: [],
    /** Looks at what stands out of doors and bends the routes round it, if that is still to do: `tick` does it before the first step, and whoever builds the office does it sooner (`settled`), while nobody is looking yet. */
    settle() { if (!land) settle(); },
    /** The same again, whatever was found before (for whoever measures what it takes). */
    resettle: () => settle(),
    get count() { return all.length; },
    get triangles() { return triangles; },
    /** 0 by day, 1 when it is dark: the riders' lamps are lit. Whoever reaches the end of a route after dark stays away longer: fewer are out. */
    setNight(value) {
      night = value;
      beam.opacity = night;
      dusk.opacity = SHADE.dark * (1 - 0.5 * night); // after dark the ground is dark already
      if (lamps) lamps.visible = night > 0.02;
    },
    /** Moves everybody on by `dt` seconds, and poses whoever was in the last picture. */
    tick(dt) {
      if (move(dt, true)) stirred.count++; // somebody in the picture has moved: their shadow is due again (main.js)
      if (shades) lie();
      if (lamps?.visible) shine();
    },
    /**
     * For whoever checks them: goes through `seconds` at once, thirty steps to the second, and
     * counts the steps in which somebody was in a thing (`things`: where their route was not
     * left as drawn) or in somebody else (`people`: nearer than three quarters of the room the
     * two take up), with the worst of each. `heed: false` has nobody look where they are going.
     */
    rehearse(seconds, { heed: heeding = true } = {}) {
      const told = { seconds, people: 0, things: 0, held: 0, worst: null, where: [], pairs: {}, slow: {} }, dt = 1 / 30;
      for (let n = Math.round(seconds / dt); n > 0; n--) {
        move(dt, false, heeding);
        for (const it of all) mark(it);
        for (const it of all) {
          if (it.still || !it.here) continue;
          if (it.pace < 0.3) { told.held++; told.slow[it.seed] = (told.slow[it.seed] ?? 0) + 1; }
          const k = Math.round(it.s / BEND_STEP);
          if (!it.excused?.[Math.min(it.excused.length - 1, k)] && !land.free(it.mesh.position.x, it.mesh.position.z, it.girth - 0.1)) {
            told.things++;
            if (told.where.length < 12 && !told.where.some((w) => w.seed === it.seed && Math.abs(w.s - it.s) < 3)) told.where.push({ seed: it.seed, s: Math.round(it.s), at: [Math.round(it.mesh.position.x * 10) / 10, Math.round(it.mesh.position.z * 10) / 10] });
          }
          for (const other of all) {
            if (other === it || !other.here || (!other.still && all.indexOf(other) < all.indexOf(it))) continue; // (two who both go are one pair)
            const gap = Math.hypot(other.cx - it.cx, other.cz - it.cz) / (it.r + other.r);
            if (gap >= 0.75) continue;
            told.people++;
            told.pairs[`${it.seed} / ${other.seed}`] = (told.pairs[`${it.seed} / ${other.seed}`] ?? 0) + 1;
            if (!told.worst || gap < told.worst.gap) told.worst = { gap: Math.round(gap * 100) / 100, who: [it.seed, other.seed], at: [Math.round(it.cx * 10) / 10, Math.round(it.cz * 10) / 10] };
          }
        }
      }
      for (const it of all) it.seen = true;
      return told;
    },
  };
  (group.userData.afoot ??= []).push(api); // for whoever checks them
  return api;
}
