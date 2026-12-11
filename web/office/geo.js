// Building blocks. A Batch collects coloured boxes, cylinders and blobs and merges them into one
// mesh, so the whole static office costs a handful of draw calls.
//
// A part's first argument is its paint: a colour ("#a9b1b9"), or a colour with a finish
// (`paint("#a9b1b9", 0.3, 1)`: how rough, and whether it is metal). Boxes come with their edges
// rounded off, as the edges of real things are; `slab` is the box with sharp ones, for what is
// built against its neighbour (walls) or far too large for an edge to show.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** How rough a surface is that nobody said anything about: wall paint, card, cloth. */
const ROUGH = 0.85;
/** How far the edges of a box are rounded off, in metres, where the box is big enough to show it. */
const EDGE = 0.014;

/**
 * A colour with a finish, for the first argument of a part: `rough` from 0 (a mirror) to 1
 * (chalk), `metal` 1 for bare metal and 0 for everything else.
 */
export const paint = (color, rough = ROUGH, metal = 0) => ({ color, rough, metal });

const flat = (g) => (g.index ? g.toNonIndexed() : g);
/**
 * A shape as two rows of numbers, three to a point: where its points are and which way each
 * faces. A batch copies them out, turned and put in place, straight into the rows of its mesh:
 * no geometry is made for a part, and nothing is merged afterwards. That is what building a
 * place costs, and a place is built while a journey is in the air.
 */
const shape = (g) => {
  const f = flat(g);
  return { position: f.attributes.position.array, normal: f.attributes.normal.array };
};
/**
 * A shape of one's own for `Batch.put`, from a three.js geometry: the body of a car, the tyre of
 * a bicycle, whatever the parts below cannot be put together into. Its normals are kept as they
 * are (smooth or faceted, as the geometry has them). Make it once and put it as often as it
 * stands: `{ position, normal }`, three numbers a point, three points a triangle, is all a shape is,
 * and one written out by hand does as well.
 */
export const shapeOf = (geometry) => shape(geometry);
const BALL_SHAPE = flat(new THREE.IcosahedronGeometry(1, 2));
const BOX = shape(new THREE.BoxGeometry(1, 1, 1));
const BALL = shape(BALL_SHAPE);
const cylinders = new Map();
/** Fewer than eight sides is meant as a prism and keeps its faces; from eight on it is meant round. */
function cylinder(seg, top) {
  const round = seg >= 8, sides = round ? Math.max(20, seg * 2) : seg;
  const key = `${sides}:${top}`;
  if (!cylinders.has(key)) {
    const g = flat(new THREE.CylinderGeometry(top, 1, 1, sides));
    if (!round) g.computeVertexNormals(); // not indexed, so every face gets its own
    cylinders.set(key, shape(g));
  }
  return cylinders.get(key);
}

const clumps = [];
/**
 * One of a few lumpy versions of the ball, for a crown of leaves, a bush, a rock. Its faces stay
 * flat: leaves and stone catch the light in patches.
 */
function clump(k) {
  if (!clumps[k]) {
    const g = BALL_SHAPE.clone(), at = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      const d = 1 + 0.13 * Math.sin(v.x * 3.3 + k * 1.7) * Math.cos(v.y * 2.9 + k) + 0.1 * Math.sin(v.z * 4.1 + v.x * 2.3 + k * 2.3) + 0.07 * Math.sin(v.y * 6.1 + v.z * 5.3 + k * 0.7);
      at.setXYZ(i, v.x * d, v.y * d, v.z * d);
    }
    g.computeVertexNormals(); // not indexed, so every face gets its own
    clumps[k] = shape(g);
  }
  return clumps[k];
}

/**
 * A leaf lying along +z from the origin: `length` long, `width` at its widest, rising at `lift`
 * radians and bending down by `droop` on the way out, folded a little along its rib. Both sides.
 */
function blade(length, width, lift, droop) {
  const rib = [[0, 0]], half = [0.2, 0.5, 0.4, 0].map((k) => k * width), position = [];
  for (let i = 0; i < 3; i++) {
    const a = lift - (droop * i) / 2;
    rib.push([rib[i][0] + (Math.cos(a) * length) / 3, rib[i][1] + (Math.sin(a) * length) / 3]);
  }
  const at = (i, side) => [side * half[i], rib[i][1] + Math.abs(side) * half[i] * 0.35, rib[i][0]];
  const tri = (a, b, c) => position.push(...a, ...b, ...c, ...a, ...c, ...b);
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      tri(at(i, 0), at(i, side), at(i + 1, side));
      if (half[i + 1]) tri(at(i, 0), at(i + 1, side), at(i + 1, 0));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return shape(g);
}

/**
 * A box w x h x d with its twelve edges cut off `r` wide, and normals that turn across each cut
 * from one face to the next: lit, the edge looks rounded and catches the light, for 44 triangles.
 */
function eased(w, h, d, r) {
  const half = [w / 2, h / 2, d / 2], position = [], normal = [];
  // every corner has three points, one on each of the faces that meet in it
  const at = (sx, sy, sz, face) => {
    const sign = [sx, sy, sz];
    return { p: sign.map((s, k) => s * (half[k] - (k === face ? 0 : r))), n: sign.map((s, k) => (k === face ? s : 0)) };
  };
  const tri = (a, b, c) => {
    const u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], v = [c.p[0] - a.p[0], c.p[1] - a.p[1], c.p[2] - a.p[2]];
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const facing = out[0] * (a.n[0] + b.n[0] + c.n[0]) + out[1] * (a.n[1] + b.n[1] + c.n[1]) + out[2] * (a.n[2] + b.n[2] + c.n[2]);
    for (const q of facing < 0 ? [a, c, b] : [a, b, c]) { position.push(...q.p); normal.push(...q.n); }
  };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (const s of [-1, 1]) { // the six faces
    quad(at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0), at(s, -1, 1, 0));
    quad(at(-1, s, -1, 1), at(1, s, -1, 1), at(1, s, 1, 1), at(-1, s, 1, 1));
    quad(at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2));
  }
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) { // the twelve edges
      quad(at(-1, i, j, 1), at(1, i, j, 1), at(1, i, j, 2), at(-1, i, j, 2));
      quad(at(i, -1, j, 0), at(i, 1, j, 0), at(i, 1, j, 2), at(i, -1, j, 2));
      quad(at(i, j, -1, 0), at(i, j, 1, 0), at(i, j, 1, 1), at(i, j, -1, 1));
      for (const k of [-1, 1]) tri(at(i, j, k, 0), at(i, j, k, 1), at(i, j, k, 2)); // and the eight corners
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/**
 * A box with soft edges of any size, from one that is made once. Every point of such a box is
 * one of its eight corners (three signs), moved in by the rounding, plus the rounding along the
 * way the point faces: so one set of corners and directions serves every size and every rounding.
 */
const soft = (g) => {
  const made = shape(g);
  return { corner: made.position.map(Math.sign), normal: made.normal };
};
const EASED = soft(eased(4, 4, 4, 1));
const pads = new Map(); // by how many steps the rounding takes
function padded(seg) {
  if (!pads.has(seg)) pads.set(seg, soft(new RoundedBoxGeometry(4, 4, 4, seg, 1)));
  return pads.get(seg);
}

/** A row of numbers that grows: what a batch writes its parts into. */
class Row {
  #array = new Float32Array(0);
  #length = 0;

  /** Makes room for `count` more numbers and says where they start; `array` is the row to write into (ask after this, it may be a new one). */
  room(count) {
    const at = this.#length, need = at + count;
    if (need > this.#array.length) {
      const grown = new Float32Array(Math.max(need, this.#array.length * 2, 16384));
      grown.set(this.#array.subarray(0, at));
      this.#array = grown;
    }
    this.#length = need;
    return at;
  }

  get array() {
    return this.#array;
  }

  get length() {
    return this.#length;
  }

  /** The numbers written so far, as a row of their own, and the row is empty again. */
  take() {
    // cut to length where it stands, where the browser can do that; copied out where it cannot
    const buffer = this.#array.buffer, out = buffer.transfer ? new Float32Array(buffer.transfer(this.#length * 4)) : this.#array.slice(0, this.#length);
    this.#array = new Float32Array(0);
    this.#length = 0;
    return out;
  }
}

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const c = new THREE.Color();

/** Local frames, so that a Batch and a Parts list are written the same way. */
class Frames {
  #frames = [{ x: 0, z: 0, ry: 0 }];

  /**
   * Runs `fn` in a local frame: origin at (x, z), turned by `ry` about the vertical. Inside it
   * +z is "forward" for whatever is being built (the way a chair or a person faces).
   */
  in(x, z, ry, fn) {
    const f = this.#frames.at(-1);
    const cos = Math.cos(f.ry), sin = Math.sin(f.ry);
    this.#frames.push({ x: f.x + x * cos + z * sin, z: f.z - x * sin + z * cos, ry: f.ry + ry });
    fn(this);
    this.#frames.pop();
    return this;
  }

  /** Where a local point lands in the world, for things that are not batched (seats, lights). */
  world(x, z, ry = 0) {
    const f = this.#frames.at(-1);
    const cos = Math.cos(f.ry), sin = Math.sin(f.ry);
    return { x: f.x + x * cos + z * sin, z: f.z - x * sin + z * cos, ry: f.ry + ry };
  }
}

export class Batch extends Frames {
  #position = new Row();
  #normal = new Row();
  #color = new Row();
  #finish = new Row();
  #edge;
  #clumps = 0;

  /** @param edge how far the edges of this batch's boxes are rounded off, in metres: 0 for a batch nobody sees lit or from close by */
  constructor({ edge = EDGE } = {}) {
    super();
    this.#edge = edge;
  }

  /**
   * Writes one part into the rows: `form` is a shape, stretched to (sx, sy, sz), or a soft box
   * of that size with its edges rounded by `r`; turned, and put with its middle at (x, y, z).
   */
  #add(form, look, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, r = 0) {
    const w = this.world(x, z, ry);
    // turned and put in place; the size is worked in point by point below
    const a = m.compose(p.set(w.x, y, w.z), q.setFromEuler(e.set(rx, w.ry, rz, "YXZ")), s.set(1, 1, 1)).elements;
    const facing = form.normal, from = form.position, corner = form.corner, n = facing.length;
    const at = this.#position.room(n);
    this.#normal.room(n);
    const position = this.#position.array, normal = this.#normal.array;
    const hx = sx / 2 - r, hy = sy / 2 - r, hz = sz / 2 - r; // a soft box: its corners, moved in by the rounding
    const even = sx === sy && sy === sz, ix = 1 / (sx || 1), iy = 1 / (sy || 1), iz = 1 / (sz || 1);
    for (let i = 0, k = at; i < n; i += 3, k += 3) {
      let ux = facing[i], uy = facing[i + 1], uz = facing[i + 2], px, py, pz;
      if (corner) {
        px = corner[i] * hx + ux * r;
        py = corner[i + 1] * hy + uy * r;
        pz = corner[i + 2] * hz + uz * r;
      } else {
        px = from[i] * sx;
        py = from[i + 1] * sy;
        pz = from[i + 2] * sz;
        if (!even) { // stretched one way more than another, a face leans the other way
          ux *= ix; uy *= iy; uz *= iz;
          const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
          ux /= l; uy /= l; uz /= l;
        }
      }
      position[k] = a[0] * px + a[4] * py + a[8] * pz + a[12];
      position[k + 1] = a[1] * px + a[5] * py + a[9] * pz + a[13];
      position[k + 2] = a[2] * px + a[6] * py + a[10] * pz + a[14];
      normal[k] = a[0] * ux + a[4] * uy + a[8] * uz;
      normal[k + 1] = a[1] * ux + a[5] * uy + a[9] * uz;
      normal[k + 2] = a[2] * ux + a[6] * uy + a[10] * uz;
    }
    const { color, rough = ROUGH, metal = 0 } = typeof look === "string" ? { color: look } : look;
    c.set(color);
    const tone = this.#color.room(n), sheen = this.#finish.room((n / 3) * 2);
    const colors = this.#color.array, finish = this.#finish.array;
    for (let i = 0, k = tone, f = sheen; i < n; i += 3, k += 3, f += 2) {
      colors[k] = c.r; colors[k + 1] = c.g; colors[k + 2] = c.b;
      finish[f] = rough; finish[f + 1] = metal;
    }
    return this;
  }

  /**
   * A box standing on height `y`, centred on (x, z), its edges rounded off a little. A box
   * thinner than 2 cm is a sheet and keeps them sharp.
   */
  box(look, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    const least = Math.min(sx, sy, sz);
    if (!this.#edge || least < 0.02) return this.slab(look, x, y, z, sx, sy, sz, ry, rx, rz);
    return this.#add(EASED, look, x, y + sy / 2, z, sx, sy, sz, ry, rx, rz, Math.min(this.#edge, least * 0.3));
  }

  /** The same box with sharp edges: a wall, a floor, whatever butts against its neighbour. */
  slab(look, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
    return this.#add(BOX, look, x, y + sy / 2, z, sx, sy, sz, ry, rx, rz);
  }

  /**
   * The same box, properly round at every edge by `r` metres: a cushion, a seat, a bar of soap.
   * `seg` is how many steps the rounding takes, 1 for most things and more for what is seen close.
   */
  pad(look, x, y, z, sx, sy, sz, r = 0.05, ry = 0, rx = 0, rz = 0, seg = 1) {
    if (seg < 1) return this.slab(look, x, y, z, sx, sy, sz, ry, rx, rz);
    return this.#add(padded(seg), look, x, y + sy / 2, z, sx, sy, sz, ry, rx, rz, Math.min(r, Math.min(sx, sy, sz) * 0.49));
  }

  /**
   * A cylinder (or cone frustum when `top` != 1) standing on height `y`. Upright unless tipped
   * over with `rx`/`rz`, which turn it about its middle (wheels, logs). With eight sides or more
   * it is drawn round; with fewer it is the prism it says.
   */
  cyl(look, x, y, z, r, h, { seg = 12, top = 1, ry = 0, rx = 0, rz = 0 } = {}) {
    return this.#add(cylinder(seg, top), look, x, y + h / 2, z, r, h, r, ry, rx, rz);
  }

  /**
   * A round bar from one point to another, each [x, y, z] in the frame the batch is in: a tube
   * of a frame, a limb, a neck. `top` tapers it towards the second point; `seg` as for `cyl`
   * (under 8 a prism, which is all a thin bar needs).
   */
  rod(look, [ax, ay, az], [bx, by, bz], r, { seg = 6, top = 1 } = {}) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    return this.cyl(look, (ax + bx) / 2, (ay + by) / 2 - len / 2, (az + bz) / 2, r, len, { seg, top, ry: Math.atan2(dx, dz), rx: Math.acos(dy / len) });
  }

  /** A ball centred on (x, y, z), `squash` times as high as it is wide. */
  ball(look, x, y, z, r, squash = 1) {
    return this.#add(BALL, look, x, y, z, r, r * squash, r);
  }

  /** A lumpy ball with flat faces: a crown of leaves, a bush, a rock. No two in a row are the same lump the same way round. */
  clump(look, x, y, z, r, squash = 1) {
    const k = this.#clumps++;
    return this.#add(clump(k % 5), look, x, y, z, r, r * squash, r, k * 2.4);
  }

  /**
   * A leaf growing out of (x, y, z) towards `heading`: `length` long, `width` at its widest,
   * rising at `lift` radians above level and bending down by `droop` on the way out.
   */
  leaf(look, x, y, z, length, width, heading = 0, lift = 0.9, droop = 0.8) {
    return this.#add(blade(length, width, lift, droop), look, x, y, z, 1, 1, 1, heading);
  }

  /**
   * A shape of one's own (`shapeOf`, or `{ position, normal }`) with its origin at (x, y, z),
   * turned as a `cyl` is and `size` times as big ([sx, sy, sz] stretches it one way more than another).
   */
  put(look, form, x, y, z, { ry = 0, rx = 0, rz = 0, size = 1 } = {}) {
    const [sx, sy, sz] = typeof size === "number" ? [size, size, size] : size;
    return this.#add(form, look, x, y, z, sx, sy, sz, ry, rx, rz);
  }

  get empty() {
    return this.#position.length === 0;
  }

  /** How many triangles have been written so far: what a kind costs is this after it less this before it. */
  get triangles() {
    return this.#position.length / 9;
  }

  /** Everything written so far as one mesh; the batch is empty afterwards. */
  mesh(material, { cast = true, receive = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.#position.take(), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(this.#normal.take(), 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.#color.take(), 3));
    g.setAttribute("finish", new THREE.BufferAttribute(this.#finish.take(), 2));
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/**
 * Boxes for things that come and go while Hotdesk runs (a jacket, a pile of paper, a laptop).
 * Written like a Batch, but every box stays a row of numbers that a Pool draws as one instance.
 */
export class Parts extends Frames {
  list = [];

  /**
   * A box standing on height `y`, centred on (x, z), in a colour or a `paint`. `blink` ({ off, rate, phase, duty }) makes
   * the Pool flash it between its colour and `off`.
   */
  box(look, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, blink = null) {
    const w = this.world(x, z, ry);
    const matrix = new THREE.Matrix4().compose(p.set(w.x, y + sy / 2, w.z), q.setFromEuler(e.set(rx, w.ry, rz, "YXZ")), s.set(sx, sy, sz));
    const { color, rough = ROUGH, metal = 0 } = typeof look === "string" ? { color: look } : look; // a colour, or a `paint`
    this.list.push({ matrix, color, rough, metal, blink });
    return this;
  }
}

/**
 * One InstancedMesh of unit boxes, filled from named groups of Parts. Changing a group marks the
 * pool as stale; `update` re-packs it once, however many groups changed since the last frame.
 */
export class Pool {
  #groups = new Map();
  #stale = false;
  #blinkers = [];

  constructor(material, capacity = 1536) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, capacity);
    // how rough each box is and whether it is metal, for a material that asks (surface.js, `painted`)
    this.finish = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2).fill(ROUGH), 2);
    this.mesh.geometry.setAttribute("finish", this.finish);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // the boxes are all over the floor
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
  }

  /** Replaces what is drawn under `key`; nothing (null, false), or an empty Parts, removes it. */
  put(key, parts) {
    const list = parts ? parts.list : null; // callers write `on && sketch(…)`, so `false` arrives here too
    if (list?.length) this.#groups.set(key, list);
    else if (!this.#groups.delete(key)) return;
    this.#stale = true;
  }

  /** Call once a frame with the time in seconds: packs after a change, and flashes what blinks. */
  update(t) {
    const mesh = this.mesh;
    if (this.#stale) {
      this.#stale = false;
      this.#blinkers = [];
      let n = 0;
      for (const list of this.#groups.values()) {
        for (const part of list) {
          if (n === this.capacity) break;
          mesh.setMatrixAt(n, part.matrix);
          mesh.setColorAt(n, c.set(part.color));
          this.finish.setXY(n, part.rough, part.metal);
          if (part.blink) this.#blinkers.push({ at: n, on: null, color: part.color, ...part.blink });
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      this.finish.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const k of this.#blinkers) {
      const on = Math.sin(t * k.rate + k.phase) > (k.duty ?? 0);
      if (on === k.on) continue;
      k.on = on;
      mesh.setColorAt(k.at, c.set(on ? k.color : k.off));
      mesh.instanceColor.needsUpdate = true;
    }
  }
}

/** Deterministic random numbers from a string, so looks and clutter survive a reload. */
export function seeded(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.range = (lo, hi) => lo + next() * (hi - lo);
  return next;
}
