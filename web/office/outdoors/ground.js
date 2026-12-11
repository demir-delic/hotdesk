// The ground out of doors that is not lawn: roads and car parks, paths, paving, water. A place's
// surroundings lay it in pieces and get one flat mesh for each kind, with that kind's picture
// (textures.js, "the ground out of doors") on it:
//
//   const laid = ground(group, { y: groundY, tint: { water: "#3d86a2" } });
//   laid.rect("asphalt", x0, z0, x1, z1);                    // lift 0.03
//   laid.strip("gravel", [[x, z], [x, z], …], width);        // lift 0.04; round at every point and at both ends
//   laid.disc("slabs", x, z, r);                             // lift 0.04
//   laid.rect("water", x0, z0, x1, z1, -0.85, { flow: [-0.6, 0] });
//   materials.push(...laid.done());                          // the meshes are in `group` now
//   … and in the place's tick(dt):  laid.tick(dt);           // only running water needs it
//
// Kinds: "asphalt" (a road, a car park), "tarmac" (a path of it, paler and finer), "slabs" (a
// terrace, a square: concrete slabs of half a metre, which lie square to the world), "gravel" (a
// park's walk) and "water".
//
// - Everything is in metres of the world. A piece lies flat at `y + lift`: `lift` is how far
//   above the ground's own height (the lawn's), so a later argument can put paving on a kerb
//   (0.13) or water down in its bed (below 0). It has no sides: lift it no more than a few
//   centimetres above whatever it lies on, or put an edge of the place's own round it. What
//   a place paints on it (a line, a bay's marks, as thin boxes of its own) has to stand a
//   few millimetres above the lift to be seen.
// - Pieces of one kind may overlap and meet anywhere: a picture is laid by where in the world
//   a spot is, not by which piece it belongs to, so no seam shows. Of two kinds that overlap,
//   the one with the greater lift is seen.
// - `tint: { kind: colour }` is the colour a kind is to have on the whole in this place, when
//   the picture's own (below) is not the place's: the picture keeps its grain and is moved to
//   that colour. Water has no colour of its own: its tint is the colour it has where no
//   light catches it, "#4a8fb0" unless the place says.
//       asphalt "#61656d"   tarmac "#a8a59c"   slabs "#cbc5b6"   gravel "#dbd5c5"
//   One tint for a kind: a place that wants its car park paler than its road lays them with
//   two grounds, at the cost of one draw more.
// - Water stands still, its ripples lying east to west, unless a piece is laid with
//   `{ flow: [x, z] }`, metres a second and which way: then they lie along the current and
//   `tick(dt)` moves them down it, and it is less of a mirror than water that stands. Pieces
//   with the same flow are one mesh. A current has one direction: a river that bends is laid
//   in reaches, each with its own flow, and the ripples of two reaches do not meet. Water
//   that runs is laid by one ground of a place (two would both push the same picture along).
// - `done()` is called once, when everything is laid: it adds one mesh for each kind that was
//   used (running water counts as a kind of its own for each flow) and returns their
//   materials, which the place lists among its `materials` so that the night darkens them.
//   The meshes take shadows and cast none, and go with the office when it is disposed of;
//   the pictures stay, they are the page's.
//
// What it costs: a draw for each kind used, 2 triangles a rect, 2 a length of strip and 12 to
// 48 a disc or the round of a strip's corner (by how big it is), one look into one picture
// for every pixel of ground, and no program the graphics card has not made for a poster
// already. No relief and no picture of roughness: out of doors the ground fills the screen.
// A kind's picture is worked out the first time any place of the page lays that kind (1 to
// 8 ms each) and never again. It names no place.
import * as THREE from "three";
import { surface } from "../surface.js";
import { GROUND_KINDS, groundTexture } from "../textures.js";

/** How rough each kind is, 0 a mirror and 1 chalk. Water that runs is too restless to mirror the sun as a disc. */
const ROUGH = { asphalt: 0.93, tarmac: 0.9, slabs: 0.86, gravel: 0.97, water: 0.1 }, RUNNING = 0.4;
/** Water's picture is only how light each spot is: this is what colour it is where a place says nothing. */
const WATER = "#4a8fb0";

/**
 * @param group what the meshes are added to  @param y the height of the ground (the lawn's)
 * @param tint { kind: colour }: the colour a kind has on the whole here (see the top of the file)
 * @returns {{ rect, strip, disc, tick, done }}
 */
export function ground(group, { y = 0, tint = {} } = {}) {
  const sheets = new Map(); // by kind, and for running water by its flow as well
  const running = [];
  let laid = false;

  /** The sheet a piece of `kind` goes into: its points, and how a spot of the world finds its place in the picture. */
  const sheet = (kind, flow) => {
    if (laid) throw new Error("ground: done() has been called, nothing more can be laid.");
    if (!GROUND_KINDS.includes(kind)) throw new Error(`There is no ground called "${kind}" (there are: ${GROUND_KINDS.join(", ")}).`);
    const speed = flow && kind === "water" ? Math.hypot(flow[0], flow[1]) : 0;
    const key = speed ? `${kind} > ${flow[0]}, ${flow[1]}` : kind;
    if (sheets.has(key)) return sheets.get(key);
    const map = groundTexture(kind, speed ? running.length + 1 : 0), { tile, turn } = map.userData;
    // along the picture and across it, as shares of the world's east and south: by the current, or by the picture's own turn
    const [ax, az] = speed ? [flow[0] / speed, flow[1] / speed] : [turn[1] / Math.hypot(...turn), turn[0] / Math.hypot(...turn)];
    const made = { kind, map, speed, position: [], uv: [], ux: ax / tile[0], uz: az / tile[0], vx: -az / tile[1], vz: ax / tile[1] };
    if (speed) running.push(made);
    sheets.set(key, made);
    return made;
  };
  const point = (s, x, z, h) => {
    s.position.push(x, h, z);
    s.uv.push(x * s.ux + z * s.uz, x * s.vx + z * s.vz);
  };
  /** A triangle, its three corners given anticlockwise as seen from above. */
  const tri = (s, h, ax, az, bx, bz, cx, cz) => { point(s, ax, az, h); point(s, bx, bz, h); point(s, cx, cz, h); };
  const round = (s, h, x, z, r) => {
    const n = Math.min(48, Math.max(12, Math.ceil((2 * Math.PI * r) / 0.45)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI, b = ((k + 1) / n) * 2 * Math.PI;
      tri(s, h, x, z, x + Math.sin(a) * r, z + Math.cos(a) * r, x + Math.sin(b) * r, z + Math.cos(b) * r);
    }
  };

  return {
    /** A rectangle from (x0, z0) to (x1, z1). */
    rect(kind, x0, z0, x1, z1, lift = 0.03, { flow = null } = {}) {
      const s = sheet(kind, flow), h = y + lift, [w, e] = x0 < x1 ? [x0, x1] : [x1, x0], [n, f] = z0 < z1 ? [z0, z1] : [z1, z0];
      tri(s, h, w, n, w, f, e, f);
      tri(s, h, w, n, e, f, e, n);
    },
    /** A strip `width` wide through the points [x, z], round at every one of them: a path, a road that bends. */
    strip(kind, points, width, lift = 0.04, { flow = null } = {}) {
      const s = sheet(kind, flow), h = y + lift, half = width / 2;
      points.forEach(([ax, az], i) => {
        round(s, h, ax, az, half);
        const next = points[i + 1];
        if (!next) return;
        const [bx, bz] = next, len = Math.hypot(bx - ax, bz - az);
        if (!len) return;
        const ox = ((bz - az) / len) * half, oz = (-(bx - ax) / len) * half; // to the left of the way it runs
        tri(s, h, ax - ox, az - oz, bx - ox, bz - oz, bx + ox, bz + oz);
        tri(s, h, ax - ox, az - oz, bx + ox, bz + oz, ax + ox, az + oz);
      });
    },
    /** A round patch about (x, z). */
    disc(kind, x, z, r, lift = 0.04, { flow = null } = {}) {
      round(sheet(kind, flow), y + lift, x, z, r);
    },
    /** Lets running water run. */
    tick(dt) {
      for (const { map, speed } of running) {
        const at = map.offset.x - (speed * dt) / map.userData.tile[0];
        map.offset.x = at - Math.floor(at);
      }
    },
    /** Makes the meshes, adds them to `group` and returns their materials. Once. */
    done() {
      if (laid) throw new Error("ground: done() is called once.");
      laid = true;
      const materials = [];
      for (const { kind, map, speed, position, uv } of sheets.values()) {
        const g = new THREE.BufferGeometry(), count = position.length / 3, normal = new Float32Array(count * 3);
        for (let k = 1; k < normal.length; k += 3) normal[k] = 1;
        g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        const material = surface({ map, rough: speed ? RUNNING : ROUGH[kind] });
        const wanted = tint[kind] ?? (kind === "water" ? WATER : null);
        if (wanted) { // the picture's colour on the whole becomes this one, and every spot keeps how much lighter or darker it is
          const [r, gr, b] = map.userData.mean;
          material.color.set(wanted);
          material.color.setRGB(material.color.r / r, material.color.g / gr, material.color.b / b);
        }
        const mesh = new THREE.Mesh(g, material);
        mesh.name = `ground: ${kind}${speed ? ", running" : ""}`;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        materials.push(material);
      }
      return materials;
    },
  };
}
