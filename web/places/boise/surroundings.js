// What is outside the windows in Boise: a tile of the river's south bank, as an architect's
// model has one round the building it shows. Past the tile's edge there is nothing but the
// sky: little stands round the building, and that little is detailed, alive and of one
// fidelity, rather than a town to the foothills with lawn between all of it.
//
// The office is invented; where it stands is not (notes/places.md, "Boise"): the south bank of
// the Boise River by the university, where the Greenbelt, a path of asphalt with a yellow line
// down its middle, runs under black cottonwoods, and a footbridge for people and bicycles
// crosses to the park on the other bank. On the tile, from north to south: the far bank with
// its path; the river, cut off at the tile's edges as a section; the bank and the Greenbelt;
// the building with a sand court west of it and a kitchen garden east of it; its car park;
// the street. The cars, the bicycles, the people who are out and whatever is paved are the
// ones every place has (web/office/outdoors/); the rest is this place's own.
//
// What moves comes onto the tile at its edge and leaves at its edge. Of a car, of what floats
// down the river and of the light on its current only what is over the tile is drawn
// (`painted({ within })`, `atEdge`): nothing hangs in the air and nothing is squeezed.
//
// This is the place's `surroundings`: web/office/build.js calls it once and keeps what it
// returns, { materials, setNight(0..1), tick(dt), setWeather({ kind, intensity, settled }),
// reach, inside() }. Everything it adds to `group` is disposed of with the office.
import * as THREE from "three";
import { Batch, paint, seeded, shapeOf } from "../../office/geo.js";
import * as tex from "../../office/textures.js";
import { buildPrecipitation } from "../../office/weather.js";
import { MEMBERS, PARTITIONS, ROOMS, wx, wz } from "./layout.js";
import { MAKES, PAINTWORK, anyCar, car, carSnow } from "../../office/outdoors/car.js";
import { driving } from "../../office/outdoors/drive.js";
import { ground } from "../../office/outdoors/ground.js";
import { passersby } from "../../office/outdoors/passerby.js";
import { bike, goose } from "./things.js";
import { lamplight, painted, surface } from "../../office/surface.js";

const PAVE = { path: "#bdb9ae", shoulder: "#cfc6ad", line: "#e6c64a", bay: "#eceae2", kerb: "#c9c6bd", walk: "#d6cfbd" };
const BARK = paint("#6b5a49", 0.95), TWIG = paint("#85735f", 0.95), TIMBER = paint("#b98b56", 0.7), TIMBER_DARK = paint("#8a6238", 0.7), STEEL = paint("#3f6a62", 0.45);
const WATER = "#3d86a2", RIFFLE = paint("#74b6cf", 0.45), FOAM = "#e6f1f4"; // the river where no light catches it, where the current does, and in the lee of a rock
const CURRENT = 1.3, DRIFT = 260; // how fast the river runs, in metres a second, and after how many metres what drifts on it comes round again
const ROCK = ["#9a9a94", "#86867f", "#a8a69c", "#7d7c76"];
/** What parks here, each make with its weight: a third of them pickups, as in Idaho, half of those with four doors; the rest whatever half the valley drives. */
const PARKED = { crew: 18, pickup: 15, suv: 20, saloon: 10, mpv: 7, offroad: 7, hatch: 6, estate: 5, van: 4, coupe: 4, city: 2, beetle: 1.5, kei: 0.5 };
const BIKE_PAINT = ["#e23b40", "#2f8fd0", "#f0b429", "#3fa35b", "#8a56c2", "#f08a3c"];
const JACKET = ["#d8a53f", "#c4473a", "#2f7f86", "#3d5a9a", "#8a4f7d", "#e07a3f", "#5f8f4f", "#e58fa8"];
const TUBE = ["#f08a3c", "#e23b40", "#f0b429", "#2f8fd0", "#3fa35b"];
const SKIN = ["#e2b594", "#c99270", "#8f6046", "#f0c8a8"];
const WARM = "#ffd9a0";
const FAIRY = ["#ffe2a6", "#ffd27a", "#fff0cf"];
const SNOW = "#f3f6f9";
// Iron and steel out of doors are painted dark and still metal; a lantern's glass is milky.
const IRON = paint("#2f3338", 0.5, 1), LANTERN = paint("#f3ead2", 0.35), TUBE_STEEL = paint("#a9b1b9", 0.35, 1);
const TROUSERS = paint("#2b3440", 0.9), HAIR = ["#3b2a20", "#5a3d28", "#c9a56a", "#26221f", "#9a958c"];
/** Window glass seen from outside by day: the colour of the sky it mirrors. */
const GLAZE = paint("#4f6880", 0.07, 0.45);
/** The building's footprint in metres, as [x0, z0, x1, z1] of each rect of each room but the deck: it rains on the deck. */
const footprint = (rooms) => rooms.filter((room) => room.id !== "deck").flatMap((room) => room.rects.map(([x0, y0, x1, y1]) => [wx(x0), wz(y0), wx(x1), wz(y1)]));
/** How far above the lawn whatever is paved lies, and so whoever walks on it goes: a path, a pavement, the footbridge's deck. */
const WALK = 0.04;
/** The tile, in metres: the river across its north, the street along its south edge. */
const PLATE = { x0: -46, x1: 40, z0: -63, z1: 46.6, thick: 1.6 };
/** The view's target stays on the tile. */
const REACH = { x: [PLATE.x0, PLATE.x1], z: [PLATE.z0, PLATE.z1], round: 6 };
/** What the tile is made of where it is cut: the land, the river's bed, and the water in section. */
const BASE = paint("#cfc9bb", 0.95), BED = paint("#a9a08c", 0.95), SECTION = paint("#5d9db5", 0.25);
/**
 * Has a material of this file's own (one that is not lit) draw nothing past the tile's east and
 * west edges, as `painted({ within })` does for what is lit.
 */
function atEdge(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAlong;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAlong = ( modelMatrix * vec4( transformed, 1.0 ) ).x;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAlong;")
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\nif ( vAlong < ${PLATE.x0.toFixed(2)} || vAlong > ${PLATE.x1.toFixed(2)} ) discard;`);
  };
  material.customProgramCacheKey = () => "cut at the tile's edge";
  return material;
}
// Shapes of this file's own, each made once for the page. Nothing out here has flat faces: a
// crown of leaves, a bush and a stone are round to the light, as the people are.
/** A geometry whose every point faces as the faces that meet in it do on the whole: round to the light. */
const rounded = (g) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  const at = f.attributes.position, n = f.attributes.normal, sums = new Map(), key = (i) => `${at.getX(i).toFixed(4)},${at.getY(i).toFixed(4)},${at.getZ(i).toFixed(4)}`;
  for (let i = 0; i < at.count; i++) {
    const k = key(i), sum = sums.get(k) ?? sums.set(k, new THREE.Vector3()).get(k);
    sum.x += n.getX(i); sum.y += n.getY(i); sum.z += n.getZ(i);
  }
  for (let i = 0; i < at.count; i++) {
    const sum = sums.get(key(i)), len = sum.length() || 1;
    n.setXYZ(i, sum.x / len, sum.y / len, sum.z / len);
  }
  return shapeOf(f);
};
/** A ball of eighty triangles. */
const BEAD = rounded(new THREE.IcosahedronGeometry(1, 1));
/** A ball pushed in and out by `much`, in waves `fine` to its girth: `k` says which of its kind it is. */
const lumpy = (g, k, much = 1, fine = 1) => {
  const at = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const d = 1 + much * (0.16 * Math.sin(v.x * 3.3 * fine + k * 1.7) * Math.cos(v.y * 2.9 * fine + k) + 0.12 * Math.sin(v.z * 4.1 * fine + v.x * 2.3 * fine + k * 2.3) + 0.06 * Math.sin(v.y * 7.1 * fine + v.z * 5.3 + k));
    at.setXYZ(i, v.x * d, v.y * d, v.z * d);
  }
  return rounded(g);
};
// A mass of leaves (224 triangles), a small one (120), a bush no higher than a knee (60), a boulder (120) and a stone (48).
const LUMPS = [0, 1, 2, 3].map((k) => lumpy(new THREE.SphereGeometry(1, 14, 9), k, 0.75)), SMALL_LUMPS = [0, 1, 2].map((k) => lumpy(new THREE.SphereGeometry(1, 10, 7), k, 0.7)), LOW_LUMPS = [0, 1, 2].map((k) => lumpy(new THREE.SphereGeometry(1, 7, 5), k, 0.6));
const BOULDERS = [0, 1, 2].map((k) => lumpy(new THREE.SphereGeometry(1, 10, 7), k + 5, 1.5, 0.7)), STONES = [0, 1, 2].map((k) => lumpy(new THREE.SphereGeometry(1, 6, 5), k + 9, 1.3, 0.7));
/**
 * A whorl of a conifer's boughs, as one skirt of needles: one high and one out at its rim, its
 * boughs so many lobes that reach further and hang lower than what is between them. It is
 * open underneath, where the whorl below and the tree's dark middle are. 96 triangles; the
 * snow that lies on one is the same with fewer (CAPS, 48).
 */
const skirt = (lobes, k, sides, rows) => {
  const g = new THREE.CylinderGeometry(1, 1, 1, sides, rows, true), at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const down = 0.5 - at.getY(i), a = Math.atan2(at.getX(i), at.getZ(i)), lobe = (Math.cos(a * lobes + k * 1.3) + 1) / 2;
    const r = 0.14 + (0.8 + 0.2 * lobe) * down ** 1.4 * 0.86, y = 1 - down - down * down * (0.05 + 0.16 * lobe) + 0.04 * Math.sin(a * 2 + k);
    at.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r);
  }
  return rounded(g);
};
const SKIRTS = [5, 6, 5].map((lobes, k) => skirt(lobes, k, 24, 2)), CAPS = [5, 6, 5].map((lobes, k) => skirt(lobes, k, 12, 2));
const tubes = new Map();
/**
 * A length of round tube one high and two across, standing on its middle and open at both ends,
 * `top` times as thick at its upper end: a trunk, a limb, a post, a rail. Its sides are few and
 * the light takes it for round all the same, at half the triangles of a prism with ends, which
 * a tube whose ends are in the ground, in a joint or too thin to look into does not need.
 */
const tubeOf = (sides, top = 1) => {
  const key = `${sides}:${top}`;
  if (!tubes.has(key)) tubes.set(key, shapeOf(new THREE.CylinderGeometry(top, 1, 1, sides, 1, true)));
  return tubes.get(key);
};
const faces = (points) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3));
  g.computeVertexNormals();
  return shapeOf(g);
};
/** A roof of two slopes, one long, one high and one wide, standing on its eaves with the ridge along x: six triangles. */
const GABLE = (() => {
  const a = [-0.5, 0, 0.5], c = [0.5, 0, 0.5], d = [0.5, 0, -0.5], e = [-0.5, 0, -0.5], r0 = [-0.5, 1, 0], r1 = [0.5, 1, 0];
  return faces([a, c, r1, a, r1, r0, d, e, r0, d, r0, r1, e, a, r0, c, d, r1]);
})();
// A sheet with one face, two triangles where a box has twelve: FLAT lies on the ground (a line of
// paint, a riffle on the water), SHEET stands and faces +z (a pane in its frame, a door).
const FLAT = faces([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [-0.5, 0, -0.5], [0.5, 0, 0.5], [0.5, 0, -0.5]]);
const SHEET = faces([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]]);
/** A board of a wall whose boards lap over each other, facing +z: its foot stands out, its head lies nearly back against the wall, and the lip under it shows. Four triangles. */
const CLAPBOARD = faces([
  [-0.5, 0, 1], [0.5, 0, 1], [0.5, 1, 0.2], [-0.5, 0, 1], [0.5, 1, 0.2], [-0.5, 1, 0.2],
  [-0.5, 0, 0], [0.5, 0, 0], [0.5, 0, 1], [-0.5, 0, 0], [0.5, 0, 1], [-0.5, 0, 1],
]);

/**
 * Builds the grounds into `group`.
 * @param solid Batch for everything lit by the sun  @param glow Batch for lights that only show after dark
 * @param groundY height of the ground (the office floor is at 0)  @param season what calendar.js says is on today
 */
export default function surroundings(group, { solid: b, glow, groundY: Y, season: now }) {
  const materials = []; // tinted darker by the sky at night
  const rnd = seeded("greenbelt");
  const deco = seeded("idaho"); // its own dice, so that a season's extras do not reshuffle the trees
  const month = now.month;
  const winter = month === 11 || month <= 1;
  // Whatever snow settles on, as a second skin that is only shown while snow lies (see `setWeather`).
  const snow = new Batch();
  // What the cottonwoods wear: nothing in winter, a pale green in spring, gold when the calendar says so.
  const crowns = winter || (month === 10 && !now.leaves) || month === 2 ? null
    : now.leaves ? ["#e0b23f", "#d9a235", "#e8c24f", "#cf9a30", "#c9b04a"]
    : month <= 4 ? ["#9cc46a", "#8fbd62", "#aacd78"]
    : ["#5d9a4f", "#548f49", "#6ea65e", "#4f8846"];
  const pools = []; // [x, z, radius] of lamp light on the ground
  // Everything on the ground is built into `b`, the office's one batch for what is out of doors. (For a day it was
  // built in tiles of 42 and 126 m, a mesh each, so that a tile out of view was not drawn: up to 55,000
  // triangles fewer in a frame and no faster, notes/drawing.md, "Boise's grounds in tiles".)
  /** A mark on the ground `w` across and `d` along, its top at height `y`: paint on a road, light on the water. */
  const mark = (look, x, y, z, w, d, ry = 0) => b.put(look, FLAT, x, y, z, { ry, size: [w, 1, d] });
  let lumps = 0;
  /** A round lump into `into`: a mass of leaves, a bush. `small` ones have fewer triangles, and fewer still when they are no bigger than a bush. */
  const lump = (into, look, x, y, z, r, squash = 1, small = false) => {
    const k = lumps++, forms = !small ? LUMPS : r > 0.7 ? SMALL_LUMPS : LOW_LUMPS;
    into.put(look, forms[k % forms.length], x, y, z, { ry: k * 2.4, size: [r, r * squash, r] });
  };
  /** A stone the river has rounded, lying as it likes; `small` ones are what lies along a shore. */
  const stone = (into, look, x, y, z, r, squash = 0.6, small = false) => {
    const k = lumps++, forms = small ? STONES : BOULDERS;
    into.put(look, forms[k % forms.length], x, y, z, { ry: k * 1.9, rx: ((k % 5) - 2) * 0.12, size: [r, r * squash, r * (0.75 + (k % 4) * 0.12)] });
  };

  // the building, in metres: its long sides, and the deck that stands out towards the river
  const north = wz(50), south = wz(260), west = wx(40), east = wx(500), deckN = wz(24), deckW = wx(300);
  // what lies to the north of it, from the building outwards
  const PATH = { z: north - 10.4, w: 3.6 }; // the Greenbelt
  const BANK = north - 15.4, SHORE = BANK - 2.6, FAR_SHORE = SHORE - 22, FAR_BANK = FAR_SHORE - 2.6; // the river between its banks
  const WATER_Y = Y - 0.85;
  const BRIDGE = wx(150); // where the footbridge crosses
  const FAR_PATH = FAR_BANK - 5.2; // the middle of the path along the far bank

  // --- ground: the tile, lawn on both sides of the river, and the river's bed between them --------------
  const X0 = PLATE.x0, X1 = PLATE.x1, WIDE = X1 - X0, MID = (X0 + X1) / 2;
  const within = [PLATE.x0, PLATE.z0, PLATE.x1, PLATE.z1];
  // The tile is cut where the river is: its two banks are land down to the tile's underside, the bed
  // lies between them under the water, and at both edges the water shows as a section.
  b.slab(BASE, MID, Y - PLATE.thick, (BANK + PLATE.z1) / 2, WIDE, PLATE.thick - 0.02, PLATE.z1 - BANK);
  b.slab(BASE, MID, Y - PLATE.thick, (PLATE.z0 + FAR_BANK) / 2, WIDE, PLATE.thick - 0.02, FAR_BANK - PLATE.z0);
  b.slab(BED, MID, Y - PLATE.thick, (FAR_BANK + BANK) / 2, WIDE, PLATE.thick - (Y - WATER_Y) - 0.5, BANK - FAR_BANK);
  for (const x of [X0 + 0.02, X1 - 0.02]) b.slab(SECTION, x, WATER_Y - 0.5, (FAR_SHORE + SHORE) / 2, 0.04, 0.49, SHORE - FAR_SHORE);
  const lawn = tex.lawnTexture();
  // irrigated and green from spring to autumn, a tired olive once the frost has been at it
  const turf = surface({ map: lawn, color: winter ? "#d6cfa4" : month === 10 || month === 2 ? "#e6dfb8" : "#ffffff" });
  const turfTone = turf.color.clone();
  {
    const pos = [], uv = [], idx = [];
    const quad = (x0, z0, x1, z1) => {
      const base = pos.length / 3;
      pos.push(x0, Y, z0, x1, Y, z0, x1, Y, z1, x0, Y, z1);
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) uv.push(x / tex.LAWN_TILE, z / tex.LAWN_TILE);
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    };
    quad(X0, BANK, X1, PLATE.z1);
    quad(X0, PLATE.z0, X1, FAR_BANK);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, turf);
    ground.receiveShadow = true;
    group.add(ground);
  }
  materials.push(turf);
  // Snow on the lawn is the lawn itself turning white, by as much as lies (the path stays clear: it is ploughed).
  const lying = { value: 0 };
  turf.onBeforeCompile = (shader) => {
    shader.uniforms.lying = lying;
    shader.uniforms.turfTone = { value: turfTone }; // snow is white whatever the season has done to the grass under it
    shader.fragmentShader = `uniform float lying;\nuniform vec3 turfTone;\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse / turfTone * vec3(0.93, 0.95, 0.98), lying);");
  };

  // Whatever is paved, and the river: laid in pieces as the ground every place has out of doors
  // (web/office/outdoors/ground.js), one flat mesh for each kind with that kind's picture on it.
  const sand = ground(group, { y: Y, tint: { gravel: "#e3d0a0" } }); // the court's sand: the grain of gravel, in sand's colour
  const laid = ground(group, { y: Y, tint: { tarmac: PAVE.path, gravel: PAVE.shoulder, slabs: PAVE.walk, water: WATER } });
  // Whatever is laid is remembered, and whatever else takes up ground says so (`claim`): a tree, a
  // shrub or a house is asked for a spot and stands on the nearest that is free (`off`).
  const taken = []; // [x0, z0, x1, z1] each
  const claim = (x0, z0, x1, z1) => taken.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
  const lay = {
    rect(kind, x0, z0, x1, z1, ...rest) { claim(x0, z0, x1, z1); return laid.rect(kind, x0, z0, x1, z1, ...rest); },
    strip(kind, points, width, ...rest) { // (a length that runs askew is claimed in steps of a metre)
      for (let k = 1; k < points.length; k++) {
        const [ax, az] = points[k - 1], [bx, bz] = points[k], steps = ax === bx || az === bz ? 1 : Math.ceil(Math.hypot(bx - ax, bz - az));
        for (let n = 0; n < steps; n++) {
          const p = [ax + ((bx - ax) * n) / steps, az + ((bz - az) * n) / steps], q = [ax + ((bx - ax) * (n + 1)) / steps, az + ((bz - az) * (n + 1)) / steps];
          claim(Math.min(p[0], q[0]) - width / 2, Math.min(p[1], q[1]) - width / 2, Math.max(p[0], q[0]) + width / 2, Math.max(p[1], q[1]) + width / 2);
        }
      }
      return laid.strip(kind, points, width, ...rest);
    },
  };
  /** Is anything laid or claimed within `m` metres of [x, z]? */
  const busy = (x, z, m) => taken.some(([x0, z0, x1, z1]) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m);
  /** The spot nearest [x, z] that is `m` metres clear of everything laid or claimed, tried a metre at a time; null when there is none within reach. */
  const off = (x, z, m = 0.7) => {
    if (!busy(x, z, m)) return [x, z];
    for (let d = 1; d <= 8; d++) for (const [dx, dz] of [[d, 0], [-d, 0], [0, d], [0, -d]]) if (!busy(x + dx, z + dz, m)) return [x + dx, z + dz];
    return null;
  };

  /**
   * A bar from one point to another, [x, y, z] each, into batch `into`: `r` thick at the first
   * end and `top` times that at the second, with `seg` sides. It is a tube (`tubeOf`): round to
   * the light and open at both ends, so each end has to be in something (a joint, the ground,
   * the next length) or too thin to look into. What is looked at end on is the batch's own `rod`.
   */
  const rod = (into, look, [ax, ay, az], [bx, by, bz], r, { seg = 6, top = 1 } = {}) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
    return into.put(look, tubeOf(seg, top), (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { ry: Math.atan2(dx, dz), rx: Math.acos(dy / len), size: [r, len, r] });
  };
  /** The same standing up from (x, y, z), `h` high: a trunk, a post. Its top is open: something has to stand in it or on it, since the view looks down. */
  const post = (into, look, x, y, z, r, h, seg = 6, top = 1) => into.put(look, tubeOf(seg, top), x, y + h / 2, z, { size: [r, h, r] });

  // --- things that stand on it ---------------------------------------------------------------
  /** Fairy lights are small boxes, not balls: there are hundreds of them. */
  const fairy = (x, y, z) => glow.box(rnd.pick(FAIRY), x, y, z, 0.11, 0.11, 0.11, rnd() * 3, 0.6);
  /** A bough from `from` ([x, y, z]), `len` long, heading `turn` round the compass and leaning `lean` from upright, tapering; returns where it ends. */
  const bough = (look, from, turn, lean, len, r, seg, top = 0.6) => {
    const to = [from[0] + Math.sin(lean) * Math.sin(turn) * len, from[1] + Math.cos(lean) * len, from[2] + Math.sin(lean) * Math.cos(turn) * len];
    rod(b, look, from, to, r, { seg, top });
    return to;
  };
  /**
   * A black cottonwood: a tall furrowed trunk that forks into a few great limbs, each of which
   * forks again. In leaf every limb carries masses of leaves, pale green in spring and gold in
   * October, and the crown is closed over the fork; bare, the limbs go on forking down to twigs
   * (with lights along them in December where asked).
   */
  const cottonwood = (x0, z0, h, { lights = false } = {}) => {
    const spot = off(x0, z0, 0.9);
    if (!spot) return;
    const [x, z] = spot;
    const girth = 0.26 + h * 0.016, fork = Y + h * 0.4, lit = lights && now.festive && !crowns;
    const strung = (a, c, n) => { for (let i = 1; i <= n; i++) fairy(a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n, a[2] + ((c[2] - a[2]) * i) / n); };
    b.cyl(BARK, x, Y - 0.05, z, girth * 1.5, 0.5, { seg: 9, top: 0.72 }); // where it spreads into its roots
    post(b, BARK, x, Y + 0.4, z, girth * 1.05, fork - Y - 0.25, 9, 0.64);
    b.put(BARK, BEAD, x, fork + 0.1, z, { size: [girth * 0.72, girth * 0.5, girth * 0.72] }); // where the limbs part: the trunk is a tube, and this closes it
    const limbs = 4, first = rnd() * 6.283;
    for (let k = 0; k < limbs; k++) {
      const turn = first + (k / limbs) * 6.283 + rnd.range(-0.35, 0.35), lean = rnd.range(0.3, 0.62), root = [x, fork - 0.1, z];
      const end = bough(BARK, root, turn, lean, h * rnd.range(0.27, 0.34), girth * 0.5, 7, 0.5);
      if (lit) strung(root, end, 4);
      // one bough goes on up, one reaches out, and a third leaves the limb half way
      const forks = [[end, rnd.range(-0.4, 0.4), lean * 0.5], [end, rnd.pick([-1, 1]) * rnd.range(0.7, 1.2), lean + 0.35], [root.map((v, n) => (v + end[n]) / 2), rnd.pick([-1, 1]) * rnd.range(0.9, 1.4), lean + 0.3]];
      for (const [from, swing, tilt] of forks) {
        const tip = bough(BARK, from, turn + swing, tilt, h * rnd.range(0.17, 0.24), girth * 0.25, 5, 0.5);
        if (crowns) { // a mass of leaves over the two boughs a limb ends in, and a smaller one on the bough that leaves it half way
          if (from !== end) lump(b, rnd.pick(crowns), tip[0], tip[1], tip[2], h * rnd.range(0.13, 0.16), 0.85, true);
          else if (swing === forks[0][1]) lump(b, rnd.pick(crowns), end[0] + (tip[0] - end[0]) * 0.4, end[1] + h * 0.1, end[2] + (tip[2] - end[2]) * 0.4, h * rnd.range(0.22, 0.26), 0.84);
          continue;
        }
        if (lit) strung(from, tip, 3);
        for (const s of [-1, 1]) { // bare: each bough parts into two, and each of those into twigs
          const sprig = bough(TWIG, tip, turn + swing + s * rnd.range(0.4, 0.9), tilt + s * 0.25 + 0.1, h * rnd.range(0.1, 0.16), girth * 0.125, 4, 0.5);
          for (const e of [-1, 1]) bough(TWIG, sprig, turn + swing + s * 0.6 + e * rnd.range(0.5, 1.0), tilt + 0.2 + e * 0.2, h * rnd.range(0.05, 0.09), girth * 0.06, 3, 0.4);
        }
        bough(TWIG, from.map((v, n) => (v + tip[n]) / 2), turn + swing + rnd.pick([-1, 1]) * 1.1, tilt + 0.4, h * rnd.range(0.07, 0.11), girth * 0.07, 3, 0.4);
      }
    }
    if (crowns) [0.38, 0.6].forEach((lift, n) => lump(b, rnd.pick(crowns), x + rnd.range(-0.06, 0.06) * h, fork + h * lift * 0.9, z + rnd.range(-0.06, 0.06) * h, h * rnd.range(0.2, 0.24), 0.88, n > 0)); // and the middle of the crown, over the fork
  };
  /**
   * A spruce: a straight trunk and whorl over whorl of boughs, each a skirt of needles that
   * hangs over the one below, turned against it and never quite level, with a leader above
   * the last. Snow lies on every whorl. Returns how far out it reaches at a height above the ground.
   */
  const NEEDLES = ["#2f6048", "#376b50", "#2a5642", "#3d7355"].map((tone) => paint(tone, 0.95)), DEEP = paint("#22463a", 1);
  const conifer = (x0, z0, h, anywhere = false) => {
    const [x, z] = (anywhere ? null : off(x0, z0, h * 0.2)) ?? [x0, z0];
    const tone = Math.floor(rnd() * NEEDLES.length), whorls = 8, spread = h * 0.27, start = h * 0.1, step = (h - start) / (whorls + 0.6);
    const out = (up) => Math.max(0.05, spread * (1 - Math.max(0, (up - start) / (h - start)) ** 1.15));
    b.cyl(paint("#5e4a3a", 0.95), x, Y, z, 0.09 + h * 0.012, h * 0.3, { seg: 8, top: 0.7 });
    b.cyl(DEEP, x, Y + start + step * 0.2, z, spread * 0.5, h - start - step, { seg: 9, top: 0.04 }); // what is seen under the boughs: more needles, in the shade
    for (let k = 0; k < whorls; k++) {
      const up = start + step * k, r = out(up) * rnd.range(0.94, 1.06), tall = step * 1.75, askew = { ry: k * 0.9 + Math.floor(rnd() * 5) * 1.2566, rx: rnd.range(-0.04, 0.04), rz: rnd.range(-0.04, 0.04) };
      b.put(NEEDLES[(tone + k) % NEEDLES.length], SKIRTS[k % 3], x, Y + up, z, { ...askew, size: [r, tall, r] });
      snow.put(SNOW, CAPS[k % 3], x, Y + up + tall * 0.42, z, { ...askew, size: [r * 0.6, tall * 0.6, r * 0.6] });
    }
    b.cyl(NEEDLES[tone], x, Y + h - step * 1.5, z, h * 0.04, step * 1.5, { seg: 8, top: 0.05 }); // the leader
    return (y) => (y < start ? 0.1 : out(y));
  };
  /** What grows along the bank: red-stemmed dogwood, dry grass, sagebrush further from the water. */
  const shrub = (x, z, kind, y = Y) => {
    if (kind === "dogwood") { // a sheaf of red stems from one root
      for (let k = 0; k < 9; k++) {
        const a = rnd() * 6.283, out = rnd.range(0.1, 0.5), foot = [x + Math.sin(a) * 0.08, y, z + Math.cos(a) * 0.08];
        rod(b, rnd.pick(["#c23b30", "#a8322b", "#d24a36"]), foot, [x + Math.sin(a) * out, y + rnd.range(0.8, 1.4), z + Math.cos(a) * out], 0.022, { seg: 4, top: 0.5 });
      }
    } else if (kind === "grass") { // a tussock: blades that stand and then bend over
      for (let k = 0; k < 9; k++) b.leaf(rnd.pick(["#d2bb82", "#c4ab70", "#dcc893"]), x + rnd.range(-0.1, 0.1), y, z + rnd.range(-0.1, 0.1), rnd.range(0.7, 1.15), 0.09, (k / 9) * 6.283 + rnd(), rnd.range(1.0, 1.35), rnd.range(0.5, 1.1));
    } else { // sagebrush: grey-green and round, on a hand of bare wood
      const r = rnd.range(0.45, 0.65), a = rnd() * 6.283, tone = paint(rnd.pick(["#9aa88a", "#8c9c7e", "#a3b093"]), 0.95);
      b.cyl(paint("#7a6a58", 0.95), x, y, z, 0.07, 0.22, { seg: 5, top: 0.7 });
      lump(b, tone, x, y + 0.34, z, r, 0.66, true);
      lump(b, tone, x + Math.sin(a) * r * 0.7, y + 0.3 + r * 0.2, z + Math.cos(a) * r * 0.7, r * 0.62, 0.74, true);
      lump(b, tone, x + Math.sin(a + 2.4) * r * 0.6, y + 0.26, z + Math.cos(a + 2.4) * r * 0.6, r * 0.5, 0.7, true);
    }
  };
  /** A park bench facing +z: slats of timber on two iron ends, each with an arm. */
  const bench = (x, z, ry) => {
    b.in(x, z, ry, (b) => {
      for (const s of [-1, 1]) {
        b.slab(IRON, s * 0.74, Y, 0.17, 0.05, 0.6, 0.05);
        b.slab(IRON, s * 0.74, Y, -0.21, 0.05, 0.9, 0.05, 0, -0.16);
        b.slab(IRON, s * 0.74, Y + 0.37, -0.02, 0.05, 0.05, 0.42);
        b.slab(IRON, s * 0.74, Y + 0.6, -0.03, 0.07, 0.035, 0.5);
      }
      for (let k = 0; k < 4; k++) b.box(TIMBER, 0, Y + 0.42, -0.19 + k * 0.118, 1.6, 0.035, 0.1);
      for (let k = 0; k < 3; k++) b.box(TIMBER, 0, Y + 0.54 + k * 0.116, -0.19 - k * 0.019, 1.6, 0.1, 0.035, 0, -0.16);
    });
    snow.in(x, z, ry, (s) => s.box(SNOW, 0, Y + 0.455, -0.01, 1.58, 0.05, 0.44));
  };
  /**
   * A lamp post `h` high. Without `arms` it is the kind that stands along a path, with a lantern
   * on top of it; each arm (a direction, [x, z]) reaches out over a street or a car park and
   * carries a flat head that shines down.
   */
  const lamp = (x, z, h = 3.6, y = Y, arms = []) => {
    // (a post is too thin for anybody to count its sides: seven do, and only the lantern is round)
    post(b, IRON, x, y, z, 0.12, 0.45, 7, arms.length ? 0.62 : 0.49); // (it ends no wider than the post that stands in it)
    if (!arms.length) {
      post(b, IRON, x, y + 0.45, z, 0.06, h - 0.75, 7, 0.75);
      b.cyl(IRON, x, y + h - 0.32, z, 0.1, 0.06, { seg: 7 });
      b.cyl(LANTERN, x, y + h - 0.26, z, 0.11, 0.26, { seg: 8, top: 1.5 });
      b.cyl(IRON, x, y + h, z, 0.25, 0.09, { seg: 8, top: 0.3 });
      b.cyl(IRON, x, y + h + 0.09, z, 0.03, 0.08, { seg: 5 });
      glow.cyl("#ffdca0", x, y + h - 0.265, z, 0.118, 0.262, { seg: 7, top: 1.5 });
      snow.cyl(SNOW, x, y + h + 0.03, z, 0.24, 0.07, { seg: 7, top: 0.4 });
    } else {
      post(b, IRON, x, y + 0.45, z, 0.075, h - 0.45, 7, 0.7);
      b.cyl(IRON, x, y + h - 0.03, z, 0.065, 0.06, { seg: 7, top: 0.6 }); // a cap on it
      for (const [dx, dz] of arms) {
        const turn = Math.atan2(dx, dz), hx = x + dx * 1.35, hz = z + dz * 1.35;
        rod(b, IRON, [x, y + h - 0.2, z], [x + dx * 1.1, y + h + 0.06, z + dz * 1.1], 0.035);
        b.box(IRON, hx, y + h + 0.02, hz, 0.3, 0.06, 0.66, turn);
        b.box(LANTERN, hx, y + h - 0.04, hz, 0.26, 0.06, 0.6, turn);
        glow.box("#ffdca0", hx, y + h - 0.045, hz, 0.27, 0.06, 0.61, turn);
        snow.box(SNOW, hx, y + h + 0.08, hz, 0.28, 0.05, 0.64, turn);
      }
    }
    if (now.festive) { // a wreath on every lamp post
      for (let k = 0; k < 10; k++) b.box(k % 2 ? "#2f6048" : "#376b50", x + Math.sin(k * 0.628) * 0.21, y + 2.22 + Math.cos(k * 0.628) * 0.21, z + 0.11, 0.15, 0.15, 0.09 + (k % 2) * 0.02, 0, 0, -k * 0.628 + 0.4);
      for (const s of [-1, 1]) b.box("#c4473a", x + s * 0.045, y + 1.98, z + 0.16, 0.09, 0.07, 0.04, 0, 0, s * 0.5);
    }
    if (now.fourth) for (const s of [-1, 1]) { // and a little flag either side for the Fourth
      b.box("#f6f6f2", x + s * 0.3, y + 2.5, z, 0.42, 0.26, 0.02);
      b.box("#c4473a", x + s * 0.3, y + 2.5, z, 0.42, 0.06, 0.03);
      b.box("#2f5f8f", x + s * 0.2, y + 2.66, z, 0.2, 0.1, 0.03);
    }
    // the light falls under the head of a lamp that has one arm, and round the post of any other
    const reach = arms.length === 1 ? 1.35 : 0;
    pools.push([x + (arms[0]?.[0] ?? 0) * reach, z + (arms[0]?.[1] ?? 0) * reach, 5.6]);
  };
  // --- the building below the office -----------------------------------------------------------------------
  // The office builds the storey under it as plain boxes with a dark band under every window of
  // its own (build.js). What makes that a building is added here, face by face: a plinth of
  // concrete, painted boards that lap over each other, a band of cedar under the floor, the
  // windows as glass in frames with mullions, and posts of laminated timber on steel shoes
  // that carry a beam all the way round. Then the way in, under a canopy.
  {
    const EAVE = 0.15, door = wx(235); // how far the storey below stands proud of the rooms above (build.js), and where the way in is
    const SILL = 0.9, HEAD = 2.5, BEAM = -Y - 0.34; // heights above the ground: the windows' sill and head, the beam's underside
    const BOARD = "#e2ded2", CEDAR = ["#b98b56", "#b08350", "#c1935c"], PLINTH = paint("#a3a097", 0.9), FRAME = paint("#3a3f45", 0.45, 0.5), SHOE = paint("#3b4046", 0.5, 0.8);
    /** What is left of [x0, x1] when the holes are taken out of it. */
    const cut = (x0, x1, holes) => {
      const left = [];
      let at = x0;
      for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) {
        if (h0 > at) left.push([at, Math.min(h0, x1)]);
        at = Math.max(at, h1);
      }
      if (at < x1) left.push([at, x1]);
      return left.filter(([p, q]) => q - p > 0.08);
    };
    // Each face as [x, z of its middle, which way it is turned, how long it is], going round the
    // building so that every corner is where exactly one of them begins: in its own frame a
    // face looks towards +z and runs along x.
    const faces = [
      [(west + east) / 2, south + EAVE, 0, east - west + 2 * EAVE], // south, over the car park
      [east + EAVE, (deckN + south) / 2, Math.PI / 2, south - deckN + 2 * EAVE], // east
      [(deckW + east) / 2, deckN - EAVE, Math.PI, east - deckW + 2 * EAVE], // under the deck, towards the river
      [deckW - EAVE, (deckN + north) / 2 - EAVE, -Math.PI / 2, north - deckN], // the step back from the deck
      [(west + deckW) / 2 - EAVE, north - EAVE, Math.PI, deckW - west], // north, under the team area
      [west - EAVE, 0, -Math.PI / 2, south - north + 2 * EAVE], // the west end
    ];
    const panes = PARTITIONS.filter((p) => p.kind === "window").map(({ s: [x0, y0, x1, y1] }) => ({ x: (wx(x0) + wx(x1)) / 2, z: (wz(y0) + wz(y1)) / 2, half: Math.hypot(wx(x1) - wx(x0), wz(y1) - wz(y0)) / 2 - 0.15 }));
    faces.forEach(([cx, cz, ry, length], n) => b.in(cx, cz, ry, (f) => {
      const x0 = -length / 2, x1 = length / 2, way = n === 0 ? [door - 1.78, door + 1.78] : null; // the south face has the way in
      // the windows of this face: the dark bands the office put under its own, which lie a hand's width inside the face
      const windows = panes.map((w) => {
        const dx = w.x - cx, dz = w.z - cz, along = dx * Math.cos(ry) - dz * Math.sin(ry), outward = dx * Math.sin(ry) + dz * Math.cos(ry);
        return Math.abs(outward + EAVE) < 0.03 && Math.abs(along) < x1 ? [along - w.half, along + w.half] : null;
      }).filter((w) => w && !(way && w[0] < way[1] && w[1] > way[0]));
      const holes = windows.map(([w0, w1]) => [w0 - 0.07, w1 + 0.07]);
      for (const [p, q] of cut(x0 - 0.04, x1 + 0.04, way ? [way] : [])) f.box(PLINTH, (p + q) / 2, Y, -0.11, q - p, 0.45, 0.3);
      // boards: two courses under the windows, six between them, and three of cedar above
      const course = (look, y, h, spans) => { for (const [p, q] of spans) f.put(look, CLAPBOARD, (p + q) / 2, Y + y, 0, { size: [q - p, h, 0.034] }); };
      for (let k = 0; k < 2; k++) course(BOARD, 0.45 + (k * (SILL - 0.45)) / 2, (SILL - 0.45) / 2, cut(x0, x1, way ? [way] : []));
      for (let k = 0; k < 6; k++) course(BOARD, SILL + (k * (HEAD - SILL)) / 6, (HEAD - SILL) / 6, cut(x0, x1, way ? [...holes, way] : holes));
      for (let k = 0; k < 3; k++) course(paint(CEDAR[(k + n) % 3], 0.7), HEAD + (k * (BEAM - HEAD)) / 3, (BEAM - HEAD) / 3, [[x0, x1]]);
      for (const [w0, w1] of windows) {
        const mid = (w0 + w1) / 2, wide = w1 - w0, bays = Math.max(1, Math.round(wide / 1.5));
        f.put(GLAZE, SHEET, mid, Y + SILL, 0.046, { size: [wide, HEAD - SILL, 1] });
        f.box(FRAME, mid, Y + HEAD - 0.03, 0.08, wide + 0.14, 0.07, 0.1); // head, sill, and the bar a third of the way down
        f.box(FRAME, mid, Y + SILL - 0.04, 0.1, wide + 0.2, 0.05, 0.16);
        f.box(FRAME, mid, Y + SILL + (HEAD - SILL) * 0.68, 0.07, wide, 0.045, 0.06);
        for (let k = 0; k <= bays; k++) f.box(FRAME, w0 + (wide * k) / bays, Y + SILL, 0.075, k % bays ? 0.05 : 0.07, HEAD - SILL, k % bays ? 0.07 : 0.09);
      }
      // posts on steel shoes, at most 4.6 m apart, and the beam they carry
      const steps = Math.ceil(length / 4.6);
      for (let k = n === 4 ? 1 : 0; k < steps; k++) { // (none in the corner where the deck steps back)
        const x = x0 + 0.13 + (k * (length - 0.26)) / steps;
        if (way && x > way[0] - 0.4 && x < way[1] + 0.4) continue;
        f.box("#8d8a80", x, Y, 0.19, 0.42, 0.08, 0.42);
        f.box(SHOE, x, Y + 0.08, 0.19, 0.3, 0.14, 0.3);
        f.box(TIMBER, x, Y + 0.2, 0.19, 0.24, BEAM - 0.2, 0.24);
      }
      f.box(TIMBER_DARK, 0, Y + BEAM, 0.19, length + 0.4, 0.3, 0.26);
    }));
    // the way in, under the lobby: glass doors that slide, a canopy of timber under a metal roof on two posts
    b.box(FRAME, door, Y, south + 0.2, 3.56, 2.56, 0.1);
    b.put(GLAZE, SHEET, door, Y + 0.08, south + 0.256, { size: [3.36, 2.36, 1] });
    for (const dx of [-0.84, 0, 0.84]) b.box(FRAME, door + dx, Y + 0.08, south + 0.27, 0.06, 2.36, 0.04); // two leaves, and a pane either side
    b.box(FRAME, door, Y + 2.05, south + 0.27, 3.36, 0.05, 0.04);
    for (const s of [-1, 1]) b.box(TUBE_STEEL, door + s * 0.1, Y + 0.85, south + 0.3, 0.03, 0.5, 0.03);
    b.box(PLINTH, door, Y, south + 0.75, 3.9, 0.09, 1.0); // the threshold, a step up from the paving, and a mat on it
    b.box(paint("#4a4d4a", 0.95), door, Y + 0.09, south + 0.78, 2.4, 0.02, 0.8);
    for (const s of [-1, 1]) {
      b.box("#8d8a80", door + s * 2.2, Y, south + 2.8, 0.42, 0.08, 0.42);
      b.box(SHOE, door + s * 2.2, Y + 0.08, south + 2.8, 0.3, 0.14, 0.3);
      b.box(TIMBER, door + s * 2.2, Y + 0.2, south + 2.8, 0.24, 2.52, 0.24);
      b.box(TIMBER_DARK, door + s * 2.2, Y + 2.72, south + 1.72, 0.16, 0.2, 2.9); // the beams the canopy lies on, from the wall to the posts
      rod(b, TIMBER_DARK, [door + s * 2.2, Y + 2.0, south + 2.72], [door + s * 2.2, Y + 2.72, south + 2.0], 0.06, { seg: 4 }); // a brace under each
    }
    for (let k = 0; k < 6; k++) b.box(TIMBER, door - 2.25 + k * 0.9, Y + 2.92, south + 1.72, 0.1, 0.14, 3.2); // rafters, and the boards on them
    b.box(paint("#c59a63", 0.7), door, Y + 3.06, south + 1.72, 5.3, 0.04, 3.3);
    b.box(paint("#4f565c", 0.45, 0.7), door, Y + 3.1, south + 1.74, 5.5, 0.035, 3.5); // a roof of folded metal, its seams standing
    for (let k = 0; k <= 8; k++) b.box(paint("#4f565c", 0.45, 0.7), door - 2.72 + k * 0.68, Y + 3.135, south + 1.74, 0.03, 0.035, 3.5);
    snow.box(SNOW, door, Y + 3.17, south + 1.74, 5.5, 0.09, 3.5);
    glow.box("#ffe7bf", door, Y + 2.9, south + 1.5, 3.4, 0.03, 0.16);
    pools.push([door, south + 2.2, 3.6]);
  }

  // --- between the building and the river: lawn, the path, the bank --------------------------------------
  const lane = { east: PATH.z + 0.85, west: PATH.z - 0.85 }; // keep right
  lay.rect("gravel", X0, PATH.z - PATH.w / 2 - 0.45, X1, PATH.z + PATH.w / 2 + 0.45, 0.02); // a shoulder of gravel either side of the tarmac
  lay.rect("tarmac", X0, PATH.z - PATH.w / 2, X1, PATH.z + PATH.w / 2, WALK);
  claim(X0, FAR_BANK + 1, X1, BANK - 1); // the river between its banks: nothing is moved into it
  for (let x = X0 + 1.2; x < X1 - 1; x += 4) mark(PAVE.line, x, Y + WALK + 0.007, PATH.z, 1.6, 0.1);
  // Before the door: a forecourt as wide as the canopy, whose posts stand on it, and the stands for
  // bicycles beside it; both open onto a walk that runs the length of the car park, along its kerb.
  // Round either end of the building a gravel walk goes from that walk to the Greenbelt.
  const ENTRY = wx(235), WALKWAY = { z0: south + 4.2, z1: south + 5.9 }; // (the car park begins at south + 6, behind a kerb)
  lay.rect("slabs", ENTRY - 3.2, south + 0.3, ENTRY + 8.6, WALKWAY.z0 + 0.05, WALK);
  lay.rect("slabs", west - 5, WALKWAY.z0, east + 3, WALKWAY.z1, WALK);
  lay.strip("gravel", [[east + 3.6, WALKWAY.z1 - 0.9], [east + 4.5, south + 1], [east + 4.5, north - 2], [east + 4.5, PATH.z + 1.6]], 2.0, 0.02);
  lay.strip("gravel", [[west - 5.6, WALKWAY.z1 - 0.9], [west - 6.5, south + 1], [west - 6.5, north - 2], [west - 6.5, PATH.z + 1.6]], 2.0, 0.02);
  for (const x of [-30, -16, 9, 30]) bench(x, PATH.z - PATH.w / 2 - 0.9, Math.PI); // looking at the river
  for (const x of [-40, -18, 4, 26]) lamp(x, PATH.z + PATH.w / 2 + 0.7);
  // where the path passes the building: the trailhead's board, a map of the river under a little roof, facing the path
  {
    const kx = 18.5, kz = PATH.z + PATH.w / 2 + 1.1, roof = paint("#4f565c", 0.5, 0.6), ink = paint("#2f5f3f", 0.7);
    b.in(kx, kz, Math.PI, (k) => {
      for (const s of [-1, 1]) {
        k.box(TIMBER_DARK, s * 0.8, Y, 0, 0.13, 2.25, 0.13);
        k.box("#8d8a80", s * 0.8, Y, 0, 0.26, 0.06, 0.26);
      }
      k.box(TIMBER_DARK, 0, Y + 2.13, 0, 1.9, 0.08, 0.1);
      k.put(roof, GABLE, 0, Y + 2.2, 0, { size: [2.1, 0.32, 0.86] });
      k.box(paint("#efe9d8", 0.8), 0, Y + 0.95, 0, 1.47, 1.08, 0.05);
      // the map: the valley, the river through it in three reaches, the path beside it, the bridge, and where you are
      const on = (look, x, y, w, h, rz = 0, proud = 0.028) => k.put(look, SHEET, x, Y + y, proud, { rz, size: [w, h, 1] });
      on(ink, 0, 1.84, 1.36, 0.13);
      on("#b7cf8f", 0, 1.03, 1.36, 0.78);
      for (const [x, y, rz] of [[-0.44, 1.33, 0.22], [0.02, 1.4, 0], [0.47, 1.34, -0.3]]) {
        on("#4a8fb0", x, y, 0.52, 0.12, rz, 0.03);
        on("#8d8a80", x, y - 0.13, 0.5, 0.025, rz, 0.03);
      }
      on("#8d8a80", 0.1, 1.38, 0.03, 0.17, 0, 0.032); // the footbridge
      on("#d83a3a", 0.2, 1.2, 0.07, 0.07, Math.PI / 4, 0.032); // you are here
      [["#4a8fb0", 0], ["#8d8a80", 1], ["#d83a3a", 2]].forEach(([tone, n]) => on(tone, -0.56, 1.2 - n * 0.07, 0.05, 0.04, 0, 0.03)); // the key
      k.box("#3f7a48", 0.8, Y + 0.52, 0.08, 0.2, 0.2, 0.02, 0, 0, Math.PI / 4); // the trail's blaze, on its post
    });
    snow.in(kx, kz, Math.PI, (k) => k.put(SNOW, GABLE, 0, Y + 2.24, 0, { size: [2.12, 0.33, 0.88] }));
  }
  // a picnic table under the cottonwoods at the east end; when nobody is using it, somebody else is
  {
    const tx = 34.5, tz = north - 2.6, turn = 0.35, wood = paint("#a58a66", 0.85), dark = paint("#8a7152", 0.85);
    b.in(tx, tz, turn, (t) => {
      for (let k = 0; k < 5; k++) t.box(wood, 0, Y + 0.71, -0.3 + k * 0.15, 1.8, 0.04, 0.135);
      for (const s of [-1, 1]) {
        for (const d of [0.62, 0.775]) t.box(wood, 0, Y + 0.42, s * d, 1.8, 0.04, 0.135);
        for (const e of [-1, 1]) rod(t, dark, [e * 0.7, Y, s * 0.62], [e * 0.7, Y + 0.71, s * 0.2], 0.04, { seg: 4 });
      }
      for (const e of [-1, 1]) {
        t.box(dark, e * 0.7, Y + 0.34, 0, 0.05, 0.08, 1.72);
        t.box(dark, e * 0.7, Y + 0.64, 0, 0.05, 0.07, 0.74);
      }
      if (now.deck) { // somebody's lunch: a cooler and what was in it
        t.box(paint("#c4473a", 0.5), 0.45, Y + 0.75, 0.05, 0.5, 0.3, 0.32);
        t.box("#f6f6f2", 0.45, Y + 1.05, 0.05, 0.52, 0.045, 0.34);
        for (const [x, z, tone] of [[-0.1, 0.1, "#e9b93a"], [-0.3, -0.12, "#3a7fd8"]]) t.cyl(paint(tone, 0.3, 0.4), x, Y + 0.75, z, 0.033, 0.12, { seg: 6 });
      }
    });
    snow.in(tx, tz, turn, (t) => {
      t.box(SNOW, 0, Y + 0.75, 0, 1.78, 0.05, 0.72);
      for (const s of [-1, 1]) t.box(SNOW, 0, Y + 0.46, s * 0.7, 1.78, 0.04, 0.28);
    });
    // a goose, on the table when there is nothing on it and beside it when there is
    if (now.deck) goose(b, tx - 1.5, tz + 0.9, turn + 1.1, Y);
    else goose(b, tx - 0.25, tz - 0.05, turn + 1.9, Y + 0.75);
  }

  // the banks: grass down to a line of gravel, rock where the current bites
  const bankTone = winter ? "#8f9a6e" : "#6f9a52";
  for (const [top, shore, tilt] of [[BANK, SHORE, -1], [FAR_BANK, FAR_SHORE, 1]]) {
    const mid = (top + shore) / 2, drop = Y - WATER_Y, run = Math.abs(top - shore), len = Math.hypot(drop, run);
    b.slab(bankTone, MID, Y - drop / 2 - 0.06, mid, WIDE, 0.12, len, 0, tilt * Math.atan2(drop, run));
    snow.slab(SNOW, MID, Y - drop / 2 + 0.02, mid, WIDE, 0.06, len * 0.8, 0, tilt * Math.atan2(drop, run));
    b.slab("#b9ad8f", MID, WATER_Y - 0.02, shore - tilt * 0.3, WIDE, 0.1, 1.1);
  }
  laid.rect("water", X0, FAR_SHORE, X1, SHORE, WATER_Y - Y, { flow: [-CURRENT, 0] }); // the river runs west
  // What shows that it runs: streaks where the light catches the current, and flecks of foam, which go
  // down the river with it (`tick`). They are one mesh, laid out twice end to end, DRIFT metres
  // each time: it is moved west by up to that and then put back, and only what of it is over the tile is drawn.
  const adrift = new Batch({ edge: 0 }), flecks = seeded("current");
  for (let k = 0; k < 26; k++) {
    const x = rnd.range(-DRIFT / 2, DRIFT / 2), z = rnd.range(FAR_SHORE + 1.5, SHORE - 1.5), w = rnd.range(4, 13), d = rnd.range(0.12, 0.3);
    for (const lap of [0, DRIFT]) adrift.put(RIFFLE, FLAT, x + lap, 0.015, z, { size: [w, 1, d] });
  }
  for (let k = 0; k < 44; k++) {
    const x = flecks.range(-DRIFT / 2, DRIFT / 2), z = flecks.range(FAR_SHORE + 1, SHORE - 1), w = flecks.range(0.5, 2.4), d = flecks.range(0.08, 0.22), foam = flecks() < 0.3;
    for (const lap of [0, DRIFT]) adrift.put(foam ? FOAM : RIFFLE, FLAT, x + lap, 0.02, z, { size: [foam ? w * 0.4 : w, 1, foam ? d * 1.6 : d] });
  }
  const boulders = [];
  for (let k = 0; k < 16; k++) {
    const near = k < 11, x = rnd.range(X0 + 2, X1 - 2), z = near ? SHORE - rnd.range(0.2, 3.5) : rnd.range(FAR_SHORE + 2, SHORE - 5), r = rnd.range(0.35, near ? 0.8 : 1.1);
    if (Math.abs(x - BRIDGE) < 3) continue;
    const grey = paint(rnd.pick(ROCK), 0.9), side = x * 1.7 + z; // (not from the dice: everything after this would be reshuffled)
    stone(b, grey, x, WATER_Y + r * 0.15, z, r, 0.62);
    stone(b, grey, x + Math.sin(side) * r * 0.75, WATER_Y + r * 0.05, z + Math.cos(side) * r * 0.75, r * 0.55, 0.7, true); // a smaller one against it
    snow.put(SNOW, BEAD, x, WATER_Y + r * 0.52, z, { size: [r * 0.7, r * 0.21, r * 0.7] });
    mark(FOAM, x - r - 0.5, WATER_Y + 0.035, z, 1.3, r * 0.9); // the river runs west: white water in the lee
    boulders.push([x, z]);
  }

  // stones along both shores where the view comes close: what the river has left at its edge
  const shore = seeded("shore");
  for (const [edge, way, apart] of [[SHORE, 1, 1], [FAR_SHORE, -1, 2.4]]) {
    for (let x = X0 + 0.6; x < X1 - 0.6; x += shore.range(0.9, 2.6) * apart) {
      if (Math.abs(x - BRIDGE) < 2.2) continue;
      const r = shore.range(0.14, 0.4);
      stone(b, paint(shore.pick(ROCK), 0.9), x, WATER_Y + r * 0.1, edge + way * shore.range(-0.5, 0.7), r, shore.range(0.45, 0.7), true);
    }
  }

  // geese: a flock on the lawn by the path, one that will not leave the path, two on the water
  for (const [x, z, turn] of [[11.5, -4.6, 0.6], [12.6, -5.4, 2.3], [13.6, -4.2, 4.0], [10.4, -5.6, 5.2], [14.6, -5.2, 1.2], [6.8, -3.8, 3.3]]) goose(b, x, north + z - 1.4, turn, Y);
  goose(b, -4.2, PATH.z + 0.6, 1.9, Y); // the one that will not leave the path
  goose(b, 6, SHORE - 4.2, 4.4, WATER_Y, true); goose(b, 7.3, SHORE - 5, 4.6, WATER_Y, true);

  // --- the footbridge ------------------------------------------------------------------------------
  {
    const x = BRIDGE, from = PATH.z - PATH.w / 2, to = FAR_BANK - 1.5, len = from - to, mid = (from + to) / 2, level = Y + WALK, w = 3.2; // (level with the banks: whoever is out walks straight onto it)
    // (Where two kinds of ground lie on each other they are 2 cm apart or more, everywhere: gravel at 2, asphalt at 2,
    // slabs and tarmac at 4, what is driven across a pavement at 6.)
    // (No two kinds of paving lie on each other at one height anywhere: where they did, at both
    // ends of this bridge, the two took turns pixel by pixel and flashed as the view moved.)
    b.box("#c9c4b6", x, level - 0.3, mid, w, 0.28, len); // the deck, on two piers, and the paving on it: it meets the Greenbelt's tarmac edge to edge
    lay.rect("slabs", x - w / 2 + 0.16, to, x + w / 2 - 0.16, from, WALK);
    for (const z of [from - 0.5, to + 0.5]) b.box("#8d8a80", x, level - 0.36, z, w + 0.3, 0.3, 1.4); // an abutment at either end, its top under the turf
    snow.box(SNOW, x, level, mid, w - 0.5, 0.05, len - 1);
    for (const z of [SHORE - 6.5, FAR_SHORE + 6.5]) { // each pier with a round nose into the current and one out of it
      b.box("#a9a69c", x, WATER_Y - 0.5, z, w - 0.8, level - WATER_Y + 0.2, 1.3);
      for (const s of [-1, 1]) b.cyl("#a9a69c", x + s * (w / 2 - 0.4), WATER_Y - 0.5, z, 0.65, level - WATER_Y + 0.19, { seg: 8 });
      b.box("#8d8a80", x, level - 0.36, z, w + 0.1, 0.06, 1.5); // and a cap the deck rests on
    }
    for (const s of [-1, 1]) {
      const sx = x + s * (w / 2 - 0.06), n = 14;
      b.box("#b3aea0", sx, level, mid, 0.2, 0.1, len); // a kerb the posts stand on
      rod(b, STEEL, [sx, level + 1.1, from], [sx, level + 1.1, to], 0.05);
      for (const z of [from, to]) { // at either end a block the bow stands on, and a newel the rails end in
        b.box(STEEL, sx, level + 0.06, z, 0.26, 0.3, 0.3);
        b.box(STEEL, sx, level + 0.3, z, 0.12, 0.87, 0.12);
      }
      b.box(STEEL, sx, level + 0.58, mid, 0.04, 0.04, len);
      // a bow of steel tube over each side, and the hangers that carry the deck from it
      let prev = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, z = from - t * len, y = level + 0.2 + Math.sin(t * Math.PI) * 4.2;
        if (prev) {
          const dz = z - prev[0], dy = y - prev[1], more = 0.04 / Math.hypot(dz, dy); // each length runs a little into the next
          rod(b, STEEL, [sx, prev[1] - dy * more, prev[0] - dz * more], [sx, y + dy * more, z + dz * more], 0.1);
        }
        if (k > 0 && k < n) b.box(STEEL, sx, level, z, 0.05, y - level, 0.05);
        prev = [z, y];
      }
      // seven lights under each handrail, wider than their hoods so that they show from above, and
      // under each its own light on the deck: no light lies where nothing shines (three pools once
      // lay at the ends and the middle, and the lights hung at the quarters over the dark)
      for (let k = 0; k < 7; k++) {
        const z = from - ((k + 0.5) / 7) * len;
        b.box(STEEL, sx, level + 1.13, z, 0.12, 0.05, 0.56);
        glow.box("#ffe7bf", sx, level + 1.03, z, 0.2, 0.1, 0.5);
        pools.push([x + s * (w / 2 - 0.9), z, 2.8]); // it shines down and inward: on the deck, hardly on the water
      }
    }
    // and on to the path along the far bank, which runs the width of the tile; its tarmac meets the deck's paving edge to edge
    lay.rect("tarmac", x - 1.3, FAR_PATH, x + 1.3, to, WALK);
    lay.rect("gravel", X0, FAR_PATH - 1.7, X1, FAR_PATH + 1.7, 0.02);
    lay.rect("tarmac", X0, FAR_PATH - 1.3, X1, FAR_PATH + 1.3, WALK);
    for (let px = X0 + 1.2; px < X1 - 1; px += 4) if (Math.abs(px - x) > 1.6) mark(PAVE.line, px, Y + WALK + 0.007, FAR_PATH, 1.6, 0.1);
    for (const bx of [x - 9, x + 12]) bench(bx, FAR_PATH - 2.3, 0); // looking back over the river
    lamp(x - 22, FAR_PATH - 2.0); lamp(x + 24, FAR_PATH - 2.0);
  }

  // --- the car park, south of the building: the way people who do not ride come to work -----------------
  const lot = { x0: west - 5, x1: east + 3, z0: south + 6, z1: south + 24 };
  lay.rect("asphalt", lot.x0, lot.z0, lot.x1, lot.z1, 0.02);
  const makes = seeded("makes"); // dice of their own, so that what a car is does not move what stands round it
  // From spring to autumn a food truck stands across the last bays by the walk, its hatch towards the building.
  const truck = now.bikes ? { x: lot.x1 - 5.4, z: lot.z0 + 2.7 } : null;
  if (truck) {
    const teal = "#2fa39a", cream = paint("#f4ecd8", 0.8), steel = paint("#b9bfc6", 0.4, 1);
    b.in(truck.x, truck.z, Math.PI / 2, (c) => { // its nose to the east: the side that is +x here looks north
      car(c, "van", teal, { y: Y + 0.03, plate: "us" });
      const side = MAKES.van.wide / 2, top = Y + MAKES.van.tall;
      c.put(paint("#1d2329", 0.3), SHEET, side + 0.012, Y + 1.08, -0.55, { ry: Math.PI / 2, size: [1.9, 0.66, 1] }); // the hatch, and the counter under it
      c.box(steel, side + 0.13, Y + 1.04, -0.55, 0.26, 0.03, 2.0);
      for (let k = 0; k < 5; k++) c.box(k % 2 ? cream : paint("#d8392e", 0.8), side + 0.62, top - 0.12, -1.47 + k * 0.46, 1.3, 0.035, 0.46, 0, 0, -0.2); // the awning, in stripes
      for (const z of [-1.68, 0.58]) rod(c, steel, [side + 1.22, top - 0.26, z], [side + 0.02, top - 0.62, z], 0.012, { seg: 4 });
      c.box(steel, 0.2, top + 0.03, -1.2, 0.5, 0.16, 0.5); // a vent on the roof, and its cowl
      c.cyl(steel, 0.2, top + 0.19, -1.2, 0.16, 0.1, { seg: 7 });
      // the day's card on a board that stands by itself, and two tables to stand at
      for (const lean of [-1, 1]) c.box(paint("#2b3138", 0.8), side + 1.9, Y + 0.03, 1.5 + lean * 0.13, 0.55, 0.85, 0.03, 0, -lean * 0.3);
      [["#f4ecd8", 0.62], ["#e9b93a", 0.5], ["#f4ecd8", 0.38]].forEach(([tone, up]) => c.put(tone, SHEET, side + 1.9, Y + up, 1.5 + 0.13 + (0.85 - up) * 0.3 - 0.105, { rx: -0.3, size: [0.36, 0.05, 1] }));
      for (const [x, z] of [[side + 2.1, -1.5], [side + 2.6, 0.1]]) {
        c.cyl(steel, x, Y + 0.03, z, 0.22, 0.03, { seg: 7 });
        post(c, steel, x, Y + 0.05, z, 0.03, 1.0, 5);
        c.cyl(paint("#b98b56", 0.6), x, Y + 1.05, z, 0.34, 0.035, { seg: 9 });
      }
      for (let k = 0; k < 7; k++) { // a string of bulbs along the awning's edge
        const w = c.world(side + 1.26, -1.6 + k * 0.36);
        glow.box(FAIRY[k % 3], w.x, top - 0.33, w.z, 0.08, 0.08, 0.08);
      }
    });
    pools.push([truck.x, truck.z - 2.4, 3.4]);
  }
  // Two rows of bays either side of one aisle. The way in from the street comes through a gap
  // the row by the street leaves, and where the walk from the door meets the car park a
  // crossing is kept clear.
  const BAY = 2.9, bayX = (k) => lot.x0 + 2.2 + k * BAY, bays = Math.floor((lot.x1 - 1.4 - lot.x0 - 2.2) / BAY) + 1;
  const rows = { front: lot.z0 + 3.2, back: lot.z0 + 14.9 }, aisle = lot.z0 + 9.05; // the middle of each row, and of the aisle
  const CROSSING = [7, 8], WAY = [10, 11]; // the bays that are none: before the door, and where the way in runs
  const KEPT = [13, 15]; // and two of the row by the building that nobody stands in: somebody drives in and out of each ("on the street", below)
  const DRIVE = [bayX(WAY[0]) - BAY / 2, bayX(WAY[1]) + BAY / 2];
  const park = (zr, nose, none, front = false) => {
    for (let k = 0; k < bays; k++) {
      const x = bayX(k), out = none.includes(k);
      if (!out || (k > 0 && !none.includes(k - 1))) mark(PAVE.bay, x - BAY / 2, Y + 0.036, zr, 0.1, 5.2); // the line on its left, unless that lies inside a gap
      if (k === bays - 1 && !out) mark(PAVE.bay, x + BAY / 2, Y + 0.036, zr, 0.1, 5.2);
      if (out || rnd() < 0.45) continue;
      void (rnd() < 0.34 || rnd() < 0.14 || rnd() < 0.5); // (the throws that chose a car once, and one more below: everything after them was laid out with them)
      const { make: kind, colour, options } = anyCar(makes, { makes: PARKED, plate: "us", vivid: 1.6 });
      const at = [x + rnd.range(-0.12, 0.12), zr + rnd.range(-0.2, 0.2), nose + rnd.range(-0.03, 0.03)];
      rnd();
      if (front && (KEPT.includes(k) || (truck && Math.abs(x - truck.x) < 4.4))) continue; // (after the dice, so that everybody else parks where they do in winter)
      b.in(...at, (c) => car(c, kind, colour, { ...options, y: Y + 0.03 }));
      snow.in(...at, (s) => carSnow(s, kind, { ...options, y: Y + 0.03 })); // on the roof and the bonnet of whatever is parked
    }
  };
  park(rows.front, Math.PI, CROSSING, true);
  park(rows.back, 0, WAY);
  for (let k = 0; k < bays; k++) for (const [zr, s, none] of [[rows.front, -1, CROSSING], [rows.back, 1, WAY]]) if (!none.includes(k)) b.slab(PAVE.kerb, bayX(k), Y + 0.03, zr + s * 2.75, 1.8, 0.11, 0.16); // a stop of concrete at the head of every bay
  // the crossing: the walk comes through the kerb, and bars of paint lead over to the first aisle
  for (const [x0, x1] of [[lot.x0, ENTRY - 1.5], [ENTRY + 1.5, lot.x1]]) b.box(PAVE.kerb, (x0 + x1) / 2, Y, lot.z0 - 0.03, x1 - x0, 0.1, 0.16);
  lay.rect("slabs", ENTRY - 1.5, WALKWAY.z1, ENTRY + 1.5, lot.z0 + 0.12, WALK);
  for (let z = lot.z0 + 0.75; z < rows.front + 2.7; z += 0.95) mark(PAVE.bay, ENTRY, Y + 0.036, z, 2.6, 0.45);
  // the way in: a line down its middle, and a bar to stop at before the pavement
  for (let z = rows.back - 1.6; z < lot.z1 - 1; z += 3) mark(PAVE.line, (DRIVE[0] + DRIVE[1]) / 2, Y + 0.036, z, 0.1, 1.5);
  for (const k of [2, 7, 14, bays - 1]) lamp(bayX(k) - BAY / 2, lot.z1 + 0.45, 5.2, Y, [[0, -1]]); // along the hedge, reaching over the row by the street
  // the islands at either end, with what does well on little water
  for (const x of [lot.x0 - 1.6, lot.x1 + 1.6]) {
    b.box(PAVE.kerb, x, Y, (lot.z0 + lot.z1) / 2, 2.4, 0.14, lot.z1 - lot.z0);
    claim(x - 1.2, lot.z0, x + 1.2, lot.z1);
    for (let z = lot.z0 + 3.4; z < lot.z1 - 1; z += 8.2) { conifer(x, z, rnd.range(4.2, 5.8), true); shrub(x + rnd.range(-0.4, 0.4), z + 2.2, "sage"); shrub(x + rnd.range(-0.4, 0.4), z + 3.6, "grass"); }
  }
  // bikes at the stands by the door, on the forecourt: fewer in winter
  for (let k = 0; k < 7; k++) { // each stand a hoop of steel tube to lean one against, no higher than its bars
    const x = ENTRY + 3.9 + k * 0.7, z = south + 2.9, y = Y + WALK;
    for (const dz of [-0.3, 0.3]) rod(b, TUBE_STEEL, [x - 0.3, y, z + dz], [x - 0.3, y + 0.62, z + dz], 0.022);
    b.rod(TUBE_STEEL, [x - 0.3, y + 0.62, z - 0.32], [x - 0.3, y + 0.62, z + 0.32], 0.022); // (the batch's own rod, which has ends: these are looked at)
    if (rnd() < (now.bikes ? 0.8 : 0.3)) bike(b, x, z + rnd.range(-0.08, 0.08), rnd.range(-0.08, 0.08), rnd.pick(BIKE_PAINT), y);
  }
  if (now.halloween) for (const dx of [-2.9, 2.9]) { // pumpkins either side of the door: ribbed, with a stalk, and a grin that is lit after dark
    const px = ENTRY + dx, pz = south + 2.8, r = 0.36, y = Y + WALK;
    for (let k = 0; k < 4; k++) b.ball(paint("#e07a2a", 0.6), px + Math.sin(k * 1.571) * r * 0.42, y + r * 0.62, pz + Math.cos(k * 1.571) * r * 0.42, r * 0.66, 0.9);
    rod(b, paint("#4f7a3a", 0.9), [px, y + r * 1.1, pz], [px + 0.04, y + r * 1.42, pz - 0.02], 0.035, { top: 0.6 });
    for (const s of [-1, 1]) glow.cyl("#ffd27a", px + s * r * 0.24, y + r * 0.78 - 0.02, pz + r * 1.03, r * 0.13, 0.04, { seg: 3, rx: -Math.PI / 2 });
    glow.box("#ffd27a", px, y + r * 0.34, pz + r * 0.99, r * 0.6, r * 0.13, 0.04);
  }

  // --- the street along the tile's south edge ---------------------------------
  const street = lot.z1 + 3; // the near edge of the pavement
  const ROAD = [street + 2, street + 8.4]; // the road's two edges
  const lanes = [street + 2 + 1.6, street + 2 + 4.8];
  lay.rect("slabs", X0, street, X1, street + 1.86, WALK); // a pavement either side, each with a kerb at the road's edge
  lay.rect("asphalt", X0, ROAD[0], X1, ROAD[1], 0.02);
  for (let x = X0 + 3; x < X1 - 1.5; x += 9) mark(PAVE.line, x, Y + 0.037, street + 2 + 3.2, 3, 0.14);
  lay.rect("asphalt", DRIVE[0], lot.z1 - 0.1, DRIVE[1], ROAD[0] + 0.1, 0.06); // the way out of the car park, across the pavement
  mark(PAVE.bay, DRIVE[0] + 1.6, Y + 0.066, street - 0.5, 2.6, 0.3);
  // the kerbs, dropped wherever something drives across the pavement
  const kerb = (z, holes) => {
    let at = X0;
    for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0]).concat([[X1, X1]])) {
      if (h0 > at) b.box(PAVE.kerb, (at + h0) / 2, Y, z, h0 - at, 0.09, 0.15);
      at = h1;
    }
  };
  kerb(ROAD[0] - 0.075, [DRIVE]);
  b.slab(PAVE.kerb, MID, Y, ROAD[1] + 0.35, WIDE, 0.09, 0.7); // the far kerb, where the tile ends
  for (const x of [-34, -6, 30]) lamp(x, street + 0.22, 5.2, Y, [[0, 1]]); // reaching over the road

  // --- what the lawns round the building are used for ----------------------------------------------
  // Each is laid or claimed, so that nothing is planted in it.
  { // beds along the foot of the building's south face, either side of the forecourt: bark, and what needs little water
    const bark = paint("#5b4636", 0.97), box = paint("#4f7a4a", 0.95);
    for (const [x0, x1] of [[west + 0.6, ENTRY - 3.5], [ENTRY + 8.9, east - 0.6]]) {
      b.box(bark, (x0 + x1) / 2, Y, south + 1.1, x1 - x0, 0.05, 1.3);
      claim(x0, south + 0.4, x1, south + 1.8);
      for (let x = x0 + 0.9, k = 0; x < x1 - 0.6; x += 1.9, k++) {
        if (k % 3 === 1) b.ball(box, x, Y + 0.34, south + 1.1, 0.5, 0.8); // a ball of box between the grasses
        else shrub(x, south + 1.1 + (k % 2 ? 0.15 : -0.15), k % 3 ? "grass" : "dogwood", Y + 0.05);
        snow.put(SNOW, BEAD, x, Y + 0.5, south + 1.1, { size: [0.42, 0.14, 0.42] });
      }
    }
    // a clipped hedge between the car park and the street's pavement, open where the way in is
    for (const [x0, x1] of [[lot.x0, DRIVE[0] - 1.2], [DRIVE[1] + 1.2, lot.x1]]) {
      b.pad(paint("#3f6a45", 0.95), (x0 + x1) / 2, Y - 0.1, lot.z1 + 1.5, x1 - x0, 0.98, 0.95, 0.3, 0, 0, 0, 3);
      snow.box(SNOW, (x0 + x1) / 2, Y + 0.85, lot.z1 + 1.5, x1 - x0 - 0.1, 0.07, 0.8);
      claim(x0, lot.z1 + 0.9, x1, lot.z1 + 2.1);
    }
  }
  { // west of the building: a court of sand in a frame of sleepers, with a net across it
    const cx = west - 14.5, cz = 2, tape = paint("#2f62b3", 0.8), band = paint("#f3f1ea", 0.8), cord = paint("#2e3236", 0.9), pad = paint("#2f62b3", 0.75);
    const hw = 5.2, hl = 9.1, top = Y + 0.07; // the sand lies a little proud of the lawn, as deep as its frame
    sand.rect("gravel", cx - hw, cz - hl, cx + hw, cz + hl, 0.07);
    claim(cx - 5.4, cz - 9.4, cx + 5.4, cz + 9.4);
    for (const s of [-1, 1]) { // sleepers all round, to keep it in
      b.slab(TIMBER_DARK, cx + s * (hw + 0.07), Y, cz, 0.16, 0.12, hl * 2 + 0.3);
      b.slab(TIMBER_DARK, cx, Y, cz + s * (hl + 0.07), hw * 2, 0.12, 0.16);
    }
    for (const s of [-1, 1]) { // the court is a band of webbing laid on the sand
      mark(tape, cx + s * 4, top + 0.012, cz, 0.06, 16);
      mark(tape, cx, top + 0.012, cz + s * 8, 8.06, 0.06);
    }
    // The net: a mesh of dark cord, a metre deep, between a white band above and one below, tied out to
    // two posts that stand a pace off the court, each padded as high as a player and guyed to a peg.
    const px = 4.9, hi = top + 2.43, lo = hi - 1.0, wide = 8.5;
    for (const s of [-1, 1]) {
      post(b, TUBE_STEEL, cx + s * px, Y, cz, 0.05, 2.62, 6);
      b.cyl(TUBE_STEEL, cx + s * px, Y + 2.62, cz, 0.055, 0.03, { seg: 6 });
      b.cyl(pad, cx + s * px, top, cz, 0.11, 1.75, { seg: 8 });
      b.slab(IRON, cx + s * (px + 0.07), top + 1.1, cz, 0.06, 0.12, 0.1); // the winch that tightens the top band
      rod(b, cord, [cx + s * px, hi + 0.1, cz], [cx + s * (px + 0.35), top, cz + 1.5], 0.008, { seg: 3 });
      rod(b, cord, [cx + s * px, hi + 0.1, cz], [cx + s * (px + 0.35), top, cz - 1.5], 0.008, { seg: 3 });
      for (const y of [hi - 0.03, lo + 0.03]) rod(b, band, [cx + s * px, y, cz], [cx + s * wide / 2, y, cz], 0.008, { seg: 3 }); // what ties it to the post
      b.slab(band, cx + s * (wide / 2 - 0.025), lo, cz, 0.05, 1.0, 0.012); // the band down its end
      b.slab(band, cx + s * 4, lo, cz, 0.05, 1.0, 0.016); // the band that hangs over the side line, and the rod above it
      for (let k = 0; k < 2; k++) b.cyl(k % 2 ? band : paint("#d8362e", 0.7), cx + s * 4, hi + k * 0.4, cz + 0.02, 0.012, 0.4, { seg: 4 });
    }
    b.slab(band, cx, hi - 0.07, cz, wide, 0.07, 0.018);
    b.slab(band, cx, lo, cz, wide, 0.05, 0.018);
    for (let k = 1; k < 6; k++) b.slab(cord, cx, lo + 0.05 + k * 0.147, cz, wide - 0.1, 0.012, 0.006);
    for (let k = 1; k < 28; k++) b.slab(cord, cx - wide / 2 + k * (wide / 28), lo + 0.05, cz, 0.012, 0.88, 0.006);
    b.put(paint("#f0d24a", 0.6), BEAD, cx + 1.8, top + 0.1, cz + 3.1, { size: 0.11 });
    snow.box(SNOW, cx, top, cz, hw * 2 - 0.1, 0.04, hl * 2 - 0.1);
    bench(cx + 6.3, cz - 3, -Math.PI / 2);
  }
  { // east of the building: a kitchen garden that the people upstairs look after, behind a low fence
    const soil = paint("#3f3026", 0.97), straw = paint("#cdb98a", 0.95), greens = ["#5d9a4f", "#6ea65e", "#7fb04a", "#4f8846"], kale = ["#3f6a4a", "#4a5f6a", "#5a4a6a", "#35603f"];
    const gx0 = east + 5.6, gx1 = east + 12.6, gz0 = -5, gz1 = 6.6;
    lay.rect("gravel", gx0, gz0, gx1, gz1, 0.02);
    lay.rect("gravel", east + 4.5, 3, gx0, 5, 0.02); // from the walk round the building to its gate
    // a fence of posts and two rails all round, open where the gate would be
    const rail = (x0, z0, x1, z1) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2));
      for (let k = 0; k <= n; k++) post(b, TIMBER, x0 + ((x1 - x0) * k) / n, Y, z0 + ((z1 - z0) * k) / n, 0.045, 0.95, 4);
      for (const y of [0.4, 0.8]) rod(b, TIMBER, [x0, Y + y, z0], [x1, Y + y, z1], 0.03, { seg: 4 });
    };
    rail(gx0, gz0, gx1, gz0); rail(gx1, gz0, gx1, gz1); rail(gx1, gz1, gx0, gz1); rail(gx0, gz1, gx0, 5.2); rail(gx0, 2.8, gx0, gz0);
    // four raised beds, clear of the shed, the butt and the compost at the north end: something green in most of them whatever the month, straw on the rest in winter, poles for the beans
    let n = 0;
    for (const x of [gx0 + 2.2, gx0 + 5]) for (const z of [-0.2, 4.0]) {
      const k = n++, resting = winter && k === 2;
      b.box(TIMBER_DARK, x, Y, z, 1.5, 0.34, 3.2);
      b.box(resting ? straw : soil, x, Y + 0.3, z, 1.34, 0.06, 3.04);
      snow.box(SNOW, x, Y + 0.36, z, 1.4, 0.05, 3.1);
      if (resting) continue;
      if (k === 1) { // a wigwam of poles at either end, with the beans up them in summer
        for (const dz of [-0.85, 0.85]) for (let p = 0; p < 4; p++) {
          const a = p * 1.571 + 0.4, foot = [x + Math.sin(a) * 0.42, Y + 0.36, z + dz + Math.cos(a) * 0.42];
          rod(b, TIMBER, foot, [x, Y + 2.0, z + dz], 0.018, { seg: 3 });
          if (!winter) b.put(paint(greens[p], 0.95), BEAD, (foot[0] + x) / 2, Y + 1.15, (foot[2] + z + dz) / 2, { size: [0.3, 0.46, 0.3] });
        }
        continue;
      }
      for (let r = 0; r < 5; r++) for (const s of [-1, 1]) { // two rows: cabbages and kale in the cold months, leaves in the warm ones
        const px = x + s * 0.33, pz = z - 1.24 + r * 0.62;
        if (winter || k % 2) { const r = deco.range(0.17, 0.24); b.put(paint(deco.pick(winter ? kale : greens), 0.95), BEAD, px, Y + 0.44, pz, { size: [r, r * 0.78, r] }); }
        else for (let l = 0; l < 3; l++) b.leaf(deco.pick(greens), px, Y + 0.36, pz, deco.range(0.3, 0.55), 0.12, l * 2.1 + deco(), deco.range(0.5, 1.0), 0.8);
      }
    }
    // a shed for the tools in the far corner, a butt for the rain off its roof, and a heap of compost between boards
    { // the shed: boards with battens over the joints, a door of planks on two strap hinges, a small window, a roof of folded metal that stands out all round
      const sx = gx1 - 1.7, sz = gz0 + 1.5, wall = paint("#8a6a4a", 0.85), batten = paint("#7a5c3f", 0.85), tin = paint("#4f565c", 0.5, 0.6), trim = paint("#efe9d8", 0.8);
      b.slab(paint("#8d8a80", 0.9), sx, Y, sz, 2.5, 0.1, 2.1); // on a pad of concrete
      b.slab(wall, sx, Y + 0.1, sz, 2.4, 1.9, 2.0);
      for (let k = 0; k <= 6; k++) for (const s of [-1, 1]) b.slab(batten, sx - 1.2 + k * 0.4, Y + 0.1, sz + s * 1.01, 0.05, 1.9, 0.025);
      for (let k = 0; k <= 5; k++) for (const s of [-1, 1]) b.slab(batten, sx + s * 1.21, Y + 0.1, sz - 1 + k * 0.4, 0.025, 1.9, 0.05);
      b.put(tin, GABLE, sx, Y + 2.0, sz, { size: [2.9, 0.7, 2.5] });
      b.put(wall, GABLE, sx, Y + 2.0, sz, { size: [2.4, 0.58, 2.0] }); // the gables under it
      for (let k = 0; k <= 6; k++) for (const s of [-1, 1]) b.slab(tin, sx - 1.44 + k * 0.48, Y + 2.34, sz + s * 0.63, 0.03, 0.03, 1.44, 0, s * 0.51); // its seams
      b.slab(tin, sx, Y + 2.69, sz, 2.94, 0.04, 0.1); // and the ridge
      b.slab(paint("#5b4636", 0.8), sx - 0.3, Y + 0.12, sz + 1.03, 0.86, 1.72, 0.04); // the door, towards the beds
      for (const y of [0.45, 1.5]) b.slab(IRON, sx - 0.42, Y + y, sz + 1.055, 0.6, 0.05, 0.012);
      b.slab(IRON, sx + 0.05, Y + 0.95, sz + 1.06, 0.03, 0.14, 0.03);
      b.slab(trim, sx + 0.72, Y + 1.05, sz + 1.03, 0.52, 0.52, 0.04);
      b.put(GLAZE, SHEET, sx + 0.72, Y + 1.1, sz + 1.052, { size: [0.42, 0.42, 1] });
      b.slab(trim, sx + 0.72, Y + 1.29, sz + 1.056, 0.42, 0.03, 0.012);
      b.slab(trim, sx + 0.72, Y + 1.1, sz + 1.056, 0.03, 0.42, 0.012);
    }
    snow.put(SNOW, GABLE, gx1 - 1.7, Y + 2.04, gz0 + 1.5, { size: [2.82, 0.71, 2.42] });
    b.cyl(paint("#3f6a8a", 0.6), gx1 - 3.4, Y, gz0 + 0.9, 0.36, 0.95, { seg: 9 });
    b.cyl(paint("#35596f", 0.6), gx1 - 3.4, Y + 0.95, gz0 + 0.9, 0.38, 0.04, { seg: 9 });
    for (const s of [-1, 1]) b.box(TIMBER, gx0 + 1.5 + s * 0.75, Y, gz0 + 1.2, 0.06, 0.8, 1.4);
    b.box(TIMBER, gx0 + 1.5, Y, gz0 + 0.5, 1.5, 0.8, 0.06);
    lump(b, paint("#4a3a2c", 0.97), gx0 + 1.5, Y + 0.3, gz0 + 1.25, 0.62, 0.7);
  }
  // (A small pitch lay further east, with ten metres of grass round it: the tile has no room for that, and it went.)
  // West and east of the car park, where the lawn would otherwise be nobody's: ground that needs no water. Gravel
  // mulch, boulders, sagebrush, rabbitbrush that is yellow in autumn, bunchgrass, and spruces standing in it.
  {
    const dry = seeded("xeriscape"), rabbit = paint(now.leaves ? "#d8b83a" : "#93a27c", 0.95);
    for (const [x0, x1, z0, z1] of [[X0 + 1, lot.x0 - 3.4, south + 9, street - 1.2], [lot.x1 + 3.4, X1 - 1, south + 9, street - 1.2]]) {
      sand.rect("gravel", x0, z0, x1, z1, 0.03);
      for (const s of [-1, 1]) {
        b.slab(IRON, (x0 + x1) / 2, Y, s < 0 ? z0 : z1, x1 - x0 + 0.06, 0.06, 0.06); // an edging of steel all round
        b.slab(IRON, s < 0 ? x0 : x1, Y, (z0 + z1) / 2, 0.06, 0.06, z1 - z0);
      }
      snow.slab(SNOW, (x0 + x1) / 2, Y + 0.03, (z0 + z1) / 2, x1 - x0 - 0.1, 0.03, z1 - z0 - 0.1);
      claim(x0, z0, x1, z1);
      const stands = []; // where a spruce stands: nothing else grows under it
      for (let z = z0 + 3.2; z < z1 - 2.5; z += dry.range(6.2, 7.6)) {
        const x = dry.range(x0 + 2.6, x1 - 2.6), h = dry.range(5.5, 8);
        conifer(x, z, h, true);
        stands.push([x, z, h * 0.3]);
      }
      for (let k = 0; k < (x1 - x0) * (z1 - z0) / 11; k++) {
        const x = dry.range(x0 + 0.8, x1 - 0.8), z = dry.range(z0 + 0.8, z1 - 0.8), what = dry();
        if (stands.some(([sx, sz, r]) => Math.hypot(x - sx, z - sz) < r)) continue;
        if (what < 0.16) { const r = dry.range(0.35, 0.75); stone(b, paint(dry.pick(ROCK), 0.9), x, Y + r * 0.2, z, r, 0.6); snow.put(SNOW, BEAD, x, Y + r * 0.62, z, { size: [r * 0.7, r * 0.2, r * 0.7] }); }
        else if (what < 0.42) shrub(x, z, "sage", Y + 0.03);
        else if (what < 0.62) { const r = dry.range(0.4, 0.6); lump(b, rabbit, x, Y + r * 0.55, z, r, 0.7, true); lump(b, rabbit, x + r * 0.6, Y + r * 0.45, z + r * 0.3, r * 0.7, 0.7, true); }
        else shrub(x, z, "grass", Y + 0.03);
      }
    }
  }
  // --- what grows: planted last, when everything paved is laid, so that nothing stands in a path ------
  // cottonwoods: a few between the building and the path, a line of them on the bank, and on the far bank a row either side of its path
  for (const x of [-40, -29, -18, -2, 30]) cottonwood(x + rnd.range(-1.2, 1.2), north - rnd.range(4.2, 6.2), rnd.range(9, 11.5), { lights: true });
  for (const x of [-42, -29, -3, 8, 22, 35]) cottonwood(x + rnd.range(-1.5, 1.5), BANK + rnd.range(0.3, 1.0), rnd.range(11, 14.5));
  for (const x of [-32, 3, 25]) cottonwood(x + rnd.range(-1.5, 1.5), FAR_BANK - rnd.range(1.2, 1.7), rnd.range(11, 15));
  for (const x of [-40, -22, -5, 12, 33]) cottonwood(x + rnd.range(-1, 1), FAR_PATH - rnd.range(3.4, 4.3), rnd.range(10, 14));
  for (let k = 0; k < 26; k++) {
    const x = rnd.range(X0 + 2, X1 - 2), far = k % 3 === 2;
    if (Math.abs(x - BRIDGE) < 3.5) continue;
    const down = rnd.range(0.2, 0.9); // how far down the bank it grows
    shrub(x, far ? FAR_BANK + (FAR_SHORE - FAR_BANK) * down : BANK + (SHORE - BANK) * down, rnd.pick(["dogwood", "grass", "grass", "dogwood", "sage"]), Y - (Y - WATER_Y) * down);
  }
  for (let k = 0; k < 9; k++) shrub(rnd.range(-40, 38), north - rnd.range(1.4, 3.2), rnd.pick(["sage", "grass", "sage"]));


  materials.push(...sand.done());
  materials.push(...laid.done()); // everything paved is laid: one mesh for each kind

  // --- what the season adds --------------------------------------------------------------------------
  if (now.leaves) { // nobody rakes a river bank
    for (let k = 0; k < 150; k++) {
      const tone = deco.pick(crowns ?? ["#e0b23f"]), x = deco.range(X0 + 1, X1 - 1), z = deco.range(BANK - 0.5, north - 1.5);
      b.box(tone, x, Y + 0.045, z, 0.2, 0.012, 0.16, deco() * 3);
    }
  }
  if (now.green) { // arrowleaf balsamroot: the yellow that the hills are known for in spring, and a few clumps by the path
    for (let k = 0; k < 26; k++) {
      const x = deco.range(X0 + 2, X1 - 2), z = deco.range(BANK + 0.6, PATH.z - PATH.w / 2 - 0.5);
      for (let n = 0; n < 5; n++) b.leaf("#7d9a4f", x, Y, z, deco.range(0.28, 0.4), 0.13, n * 1.257 + deco(), 0.9, 0.9);
      for (let n = 0; n < 4; n++) {
        const fx = x + deco.range(-0.2, 0.2), fz = z + deco.range(-0.2, 0.2), fy = Y + deco.range(0.26, 0.38);
        rod(b, "#7d9a4f", [x, Y + 0.05, z], [fx, fy, fz], 0.012, { seg: 3 });
        b.cyl("#f0c832", fx, fy, fz, 0.075, 0.025, { seg: 7 });
        b.cyl("#b9822a", fx, fy + 0.02, fz, 0.028, 0.02, { seg: 6 });
      }
    }
  }
  if (now.festive) { // a lit tree where the path passes the building
    const cx = 22.5, cz = PATH.z + PATH.w / 2 + 2.6, h = 5.2, girth = conifer(cx, cz, h, true);
    for (let k = 0; k < 44; k++) {
      const t = k / 44, up = h * (0.16 + t * 0.78), r = girth(up) + 0.02, a = k * 2.4;
      if (k % 3 === 0) b.put(paint(deco.pick(["#d83a3a", "#e9b93a", "#3a7fd8", "#f1f1ee"]), 0.2, 0.4), BEAD, cx + Math.sin(a) * r, Y + up, cz + Math.cos(a) * r, { size: 0.09 });
      else fairy(cx + Math.sin(a) * (r + 0.03), Y + up, cz + Math.cos(a) * (r + 0.03));
    }
    glow.ball("#fff0b8", cx, Y + h + 0.1, cz, 0.28);
    pools.push([cx, cz, 5.2]);
  }

  // --- who is out there: people on the path, cars on the street, and in high summer the river itself ------
  // What floats is a little mesh of its own that `tick` moves. `span` is how far from the tile's middle it comes and
  // goes: past its edge, where nothing of it is drawn.
  const movers = [];
  const coat = painted({ within });
  materials.push(coat);
  /** `from`, if given, is where they are when Hotdesk opens; otherwise they turn up after `wait` seconds. */
  const mover = (body, { z, y = Y, dir, speed, span, wait = 0, from = null, pause = [6, 40], bob = 0 }) => {
    const node = new THREE.Group();
    node.add(body.mesh(coat, { cast: false, receive: false }));
    node.position.set(MID + (from ?? 0), y, z);
    node.rotation.y = (dir * Math.PI) / 2;
    node.visible = from !== null;
    group.add(node);
    const it = { node, dir, speed, span, wait: from === null ? Math.max(wait, 0.01) : 0, pause, bob, y, x: from ?? 0, t: movers.length * 1.7 };
    movers.push(it);
    return node;
  };
  // On foot and on bicycles: the people every place has out of doors (web/office/outdoors/passerby.js),
  // each one mesh that walks, runs, pedals, stands or sits. They go at the height of the paving.
  const afoot = passersby(group, { y: Y + WALK, winter });
  materials.push(afoot.material);
  // on the Greenbelt: riders, walkers, somebody running; fewer of them when it is cold. They keep right,
  // and come and go at the tile's edge.
  // [what, which way, metres a second, where they are when Hotdesk opens (or null), seconds until they first turn up]
  const greenbelt = [
    ["ride", 1, 5.2, -30, 0], ["walk", -1, 1.35, 14, 0], ["run", 1, 2.9, null, 21], ["ride", -1, 4.6, null, 9],
    ...(now.bikes ? [["ride", 1, 6.0, null, 31], ["walk", 1, 1.25, -10, 0], ["ride", -1, 5.4, 30, 0], ["walk", -1, 1.4, null, 27]] : []),
  ];
  greenbelt.forEach(([kind, dir, speed, from, wait], i) => {
    const m = kind === "ride" ? 1 : 0.4, z = dir > 0 ? lane.east : lane.west, ends = dir > 0 ? [X0 + m, X1 - m] : [X1 - m, X0 + m];
    afoot.add({
      kind, speed, wait, seed: `greenbelt ${i}`, route: [[ends[0], z], [ends[1], z]], at: from === null ? null : Math.abs(from - ends[0]),
      pause: now.bikes ? [5, 30] : [14, 70], colour: BIKE_PAINT[i % BIKE_PAINT.length],
    });
  });
  // somebody with a dachshund, up the Greenbelt, over the footbridge and away along the far bank
  afoot.add({
    kind: "walk", brings: "dog", speed: 1.2, seed: "the dachshund", at: 20, pause: [25, 90],
    route: [[X0 + 0.4, lane.east], [BRIDGE + 0.6, lane.east], [BRIDGE + 0.6, FAR_PATH + 0.5], [X1 - 0.4, FAR_PATH + 0.5]],
  });
  // on the far bank's path: somebody out for a walk, and a rider the other way
  afoot.add({ kind: "walk", seed: "the far bank", at: 50, pause: [20, 80], route: [[X1 - 0.4, FAR_PATH - 0.6], [X0 + 0.4, FAR_PATH - 0.6]] });
  afoot.add({ kind: "ride", seed: "the far bank, riding", wait: 16, pause: now.bikes ? [15, 60] : [40, 140], colour: BIKE_PAINT[3], route: [[X0 + 1, FAR_PATH + 0.6], [X1 - 1, FAR_PATH + 0.6]] });
  // somebody who comes to work on foot: along the pavement, in by the car park's way in, along the aisle and over the crossing to the door
  const toWork = afoot.add({
    kind: "walk", brings: "coffee", speed: 1.4, seed: "on foot to work", at: 20, pause: [40, 150],
    route: [[X1 - 0.4, street + 1.1], [DRIVE[0] + 0.7, street + 1.1], [DRIVE[0] + 0.7, aisle], [ENTRY, aisle], [ENTRY, south + 1.4]],
  });
  // somebody on the bench by the river, with a coffee, who is in no hurry
  afoot.add({ kind: "sit", brings: "coffee", seed: "the bench", at: [8.62, PATH.z - PATH.w / 2 - 0.9], facing: Math.PI, seat: 0.455 - WALK });
  if (now.bikes) { // and in the months the truck is there: somebody at its hatch, and somebody reading the map
    afoot.add({ kind: "stand", seed: "lunch", at: [truck.x - 0.55, truck.z - 1.95], facing: 0 });
    afoot.add({ kind: "stand", brings: "pack", seed: "the map", at: [18.3, PATH.z + PATH.w / 2 + 0.15], facing: 0 });
  }
  const walkers = []; // whoever is on foot where cars drive just now: [{ x, z }]
  const drifting = adrift.mesh(coat, { cast: false, receive: false });
  drifting.name = "river: adrift";
  drifting.position.y = WATER_Y;
  group.add(drifting);
  // Indoors, in the coworking room (layout.js, MEMBERS): its members at their desks. They are not
  // the office's people: figures of the same kind as whoever is out of doors, with no name, no
  // ring and nothing to click, who stay where they sit. They are put here because this is where
  // the place has a tick; they are a lot of their own, which the night out of doors does not darken.
  const members = passersby(group, { y: 0 });
  // They keep office hours: as it gets dark they go home, one after another (each at a darkness
  // of their own), and in the morning they are back. Whoever is still there has the room's
  // light on (`inside`, which the office asks for its lights).
  const hours = seeded("office hours");
  const seated = MEMBERS.map((m) => ({
    x: wx(m.at[0]), z: wz(m.at[1]), until: hours.range(0.12, 0.6),
    mesh: members.add({ kind: "work", seed: m.seed, at: [wx(m.at[0]), wz(m.at[1])], facing: { e: Math.PI / 2, w: -Math.PI / 2, s: 0, n: Math.PI }[m.f], seat: m.seat }).mesh,
  }));
  let staying = seated;
  // On the street, and in and out of the car park (web/office/outdoors/drive.js). The street's
  // cars come onto the tile at one edge and leave it at the other, cut off there, each at a speed
  // of its own: whoever comes up behind a slower one follows it. Idaho drives on the right: the near lane heads west.
  const cars = driving(group, { y: Y + 0.03, plate: "us", within, edge: atEdge, ground: (x, z) => (z > lot.z1 - 0.1 && z < ROAD[0] + 0.1 && x > DRIVE[0] && x < DRIVE[1] ? 0.04 : 0) });
  materials.push(cars.material);
  const past = (make, dir) => (dir > 0 ? X1 : X0) + dir * 2 * MAKES[make].half; // where its rear axle is when all of it is past the edge it leaves by (or, with the other sign, comes in by)
  [
    [PAINTWORK.navy, 0, "saloon", {}, 7.6], [PAINTWORK.white, 1, "crew", { cover: true, rim: "dark", glass: "tint" }, 8.4], [PAINTWORK.red, 1, "offroad", { roof: PAINTWORK.black }, 7.2],
    [PAINTWORK.silver, 0, "mpv", {}, 8.4], [PAINTWORK.pearl, 1, "suv", { box: true }, 9], [PAINTWORK.anthracite, 0, "pickup", { rim: "steel" }, 6.8],
  ].forEach(([colour, lane, make, has, speed], i) => {
    const dir = lane === 0 ? -1 : 1;
    cars.add({
      make, colour, has, speed, pause: [5, 32], gap: speed * 3.4, weave: 0.1, route: [[past(make, -dir), lanes[lane]], [past(make, dir), lanes[lane]]],
      ...(i % 3 === 0 ? { at: 2 * MAKES[make].half + 14 + i * 9 } : { wait: 3 + i * 6 }), // two are on the tile when Hotdesk opens; the rest come along
    });
  });
  // Two who work here, or call: each comes along the street from the east, turns in, drives up
  // the way to the first aisle and into a bay of the row by the building that is kept for it,
  // stands there a while, backs out into the aisle and leaves for the west. They stop for
  // whoever is on foot in their way, and for the street before they pull out into it.
  // Only one of them at a time is under way among the bays east of the way: the other waits where the way meets the aisle, or in its bay.
  const inX = DRIVE[1] - 1.15, outX = DRIVE[0] + 2.15, nearLane = (x) => [x - 14, ROAD[0], x + 55, lanes[0] + 1.6], bays13 = [DRIVE[1] + 0.4, lot.z0, lot.x1, aisle + 3.3];
  [["hatch", PAINTWORK.petrol, {}, KEPT[0], 14, [50, 170]], ["estate", PAINTWORK.sand, { box: true }, KEPT[1], 95, [70, 240]]].forEach(([make, colour, has, k, wait, stay]) => {
    const x = bayX(k), stand = rows.front - MAKES[make].axles[1]; // where its rear axle is when it stands in the bay, nose to the building
    cars.add({
      make, colour, has, wait, pause: [40, 200], speed: 8, gap: 28,
      legs: [
        { route: [[past(make, 1), lanes[0]], [inX + 24, lanes[0], { v: 6 }], [inX, lanes[0], { v: 3.6, turn: 5.5 }], [inX, aisle + 1.3, { v: 3, turn: 4, yield: bays13 }], [x, aisle + 1.3, { turn: 4 }], [x, stand]] },
        { stay, yield: bays13 },
        { back: true, route: [[x + 7.5, aisle + 0.7], [x, aisle + 0.7, { turn: 4 }], [x, stand]] },
        { route: [[x + 7.5, aisle + 0.7, { v: 3 }], [x + 4, aisle + 0.7, { turn: 7 }], [x - 2.5, aisle - 1.2, { turn: 7 }], [outX, aisle - 1.2, { turn: 4 }], [outX, ROAD[0] - 0.4, { yield: nearLane(outX) }], [outX, lanes[0], { turn: 5, v: 8 }], [past(make, -1), lanes[0]]] },
      ],
    });
  });
  cars.mind(() => walkers);
  // on the river, from late June to the end of August: people floating down it on whatever floats
  if (now.float) {
    for (let i = 0; i < 5; i++) {
      const body = new Batch(), tone = TUBE[i % TUBE.length], raft = i === 3;
      if (raft) { // a raft for four, two aboard with a cooler between them, and a paddle
        const rubber = paint("#f0b429", 0.5);
        for (const s of [-1, 1]) body.pad(rubber, s * 0.6, 0, 0, 0.42, 0.38, 2.9, 0.19);
        for (const s of [-1, 1]) body.pad(rubber, 0, 0.02, s * 1.24, 1.0, 0.36, 0.42, 0.18);
        body.box("#3b3e43", 0, 0.1, 0, 0.84, 0.05, 2.1);
        for (const zz of [-0.62, 0.52]) {
          const cloth = paint(JACKET[zz > 0 ? 2 : 5], 0.9), skin = SKIN[zz > 0 ? 1 : 3];
          body.pad(cloth, 0.22, 0.3, zz, 0.38, 0.5, 0.24, 0.1);
          body.put(skin, BEAD, 0.22, 1.0, zz, { size: 0.17 }); // a head the size everybody's is here, and hair
          body.put(paint(HAIR[zz > 0 ? 1 : 3], 0.95), BEAD, 0.22, 1.045, zz - 0.035, { size: [0.176, 0.15, 0.17] });
          for (const s of [-1, 1]) {
            rod(body, TROUSERS, [0.22 + s * 0.09, 0.34, zz + 0.05], [0.22 + s * 0.1, 0.2, zz + 0.5], 0.07, { top: 0.75 });
            rod(body, cloth, [0.22 + s * 0.21, 0.76, zz], zz > 0 && s > 0 ? [0.5, 0.5, zz + 0.3] : [0.22 + s * 0.17, 0.44, zz + 0.2], 0.05, { top: 0.8 }); // one of them has the paddle
          }
        }
        body.pad(paint("#2f6fbf", 0.5), -0.28, 0.15, -0.1, 0.36, 0.3, 0.5, 0.04);
        body.box("#f6f6f2", -0.28, 0.45, -0.1, 0.38, 0.04, 0.52);
        rod(body, "#d9be8c", [0.4, 0.58, 0.74], [1.2, 0.1, 1.16], 0.02);
        body.box("#c4473a", 1.27, 0.02, 1.2, 0.16, 0.03, 0.3, 1.07);
      } else { // a tube: somebody lying back in it, feet over the side
        const cloth = paint(JACKET[(i * 2 + 3) % JACKET.length], 0.9), skin = SKIN[i % SKIN.length];
        for (let k = 0; k < 10; k++) { // the tube is a ring of ten lengths, each run a little into the next
          const a = (k / 10) * 6.283 - 0.15, c = ((k + 1) / 10) * 6.283 + 0.15;
          rod(body, paint(tone, 0.45), [Math.sin(a) * 0.45, 0.1, Math.cos(a) * 0.45], [Math.sin(c) * 0.45, 0.1, Math.cos(c) * 0.45], 0.2, { seg: 7 });
        }
        body.pad(cloth, 0, 0.2, -0.22, 0.38, 0.22, 0.52, 0.09, 0, 0.42);
        body.put(skin, BEAD, 0, 0.6, -0.52, { size: 0.165 });
        for (const s of [-1, 1]) {
          rod(body, skin, [s * 0.09, 0.3, 0.02], [s * 0.11, 0.36, 0.72], 0.055, { top: 0.7 });
          rod(body, skin, [s * 0.2, 0.42, -0.36], [s * 0.52, 0.3, -0.12], 0.04, { top: 0.8 });
        }
        body.cyl("#f6f1df", 0, 0.7, -0.54, 0.27, 0.025, { seg: 7 }); // a hat against the sun
        body.cyl("#f6f1df", 0, 0.72, -0.54, 0.15, 0.08, { seg: 7, top: 0.85 });
      }
      mover(body, { z: SHORE - 5 - i * 3.1, y: WATER_Y, dir: -1, speed: 1.1 + (i % 3) * 0.12, span: WIDE / 2 + 2.5, from: 36 - i * 17, pause: [4, 26], bob: 0.03 });
    }
  }

  // what snow lies on is a second skin, shown while snow lies
  const snowPaint = painted({ transparent: true, opacity: 0 });
  materials.push(snowPaint);

  // --- the light of every lamp, on whatever stands in it ------------------------------------------
  lamplight.lay(pools, { y: Y, colour: WARM }); // every surface out here reads the lamps' light from it (surface.js)

  // --- weather ---------------------------------------------------------------------------------
  const snowMesh = snow.mesh(snowPaint, { cast: false, receive: true });
  snowMesh.visible = false;
  group.add(snowMesh);
  const falling = buildPrecipitation(group, Y, footprint(ROOMS));
  let weather = { kind: "clear", intensity: 0 };
  let cover = 0, coverShown = -1, firstWeather = true; // how much snow lies, 0..1
  const showCover = () => {
    if (Math.abs(cover - coverShown) < 0.004 && (cover > 0) === (coverShown > 0)) return;
    coverShown = cover;
    lying.value = cover;
    snowPaint.opacity = cover;
    snowMesh.visible = cover > 0;
  };

  let clock = 0;
  return {
    materials, reach: REACH,
    /** 0 by day, 1 when it is dark: lamps, windows and headlights come on. */
    setNight(night) {
      cars.setNight(night);
      afoot.setNight(night);
      falling.setNight(night);
      for (const member of seated) member.mesh.visible = night < member.until;
      if (staying.some((member) => !member.mesh.visible) || seated.some((member) => member.mesh.visible && !staying.includes(member))) staying = seated.filter((member) => member.mesh.visible);
    },
    /** Where people of the place's own are indoors, as { x, z }: the office has the light on in their room. */
    inside: () => staying,
    /**
     * Rain or snow starts or stops falling, and the hills go with the visibility. Snow does not
     * lie at once: `tick` lets it settle and melt. The first report after Hotdesk opens is
     * taken to have been going on for a while; `settled` says so outright.
     */
    setWeather(next) {
      weather = next;
      falling.set(next);
      if (next.settled != null) cover = next.settled;
      else if (firstWeather && next.kind === "snow") cover = Math.min(1, 0.35 + next.intensity * 0.65);
      firstWeather = false;
      showCover();
    },
    /** Moves whoever is out there, the river and the weather. */
    tick(dt) {
      clock += dt;
      falling.tick(dt);
      // four minutes of heavy snow cover everything; it is gone again in ten, or in three if it rains
      const rate = weather.kind === "snow" ? weather.intensity / 240 : weather.kind === "rain" ? -1 / 180 : -1 / 600;
      if (weather.settled == null && (rate > 0 ? cover < 1 : cover > 0)) {
        cover = Math.min(1, Math.max(0, cover + rate * dt));
        showCover();
      }
      afoot.tick(dt);
      walkers.length = 0;
      if (toWork.mesh.visible) walkers.push(toWork.mesh.position);
      cars.tick(dt);
      members.tick(dt);
      laid.tick(dt);
      drifting.position.x = -((clock * CURRENT) % DRIFT);
      drifting.updateMatrix(); // (a batch's mesh does not work its place out anew by itself)
      for (const it of movers) {
        if (it.wait > 0) {
          it.wait -= dt;
          if (it.wait > 0) continue;
          it.x = -it.dir * it.span;
          it.node.visible = true;
        }
        it.x += it.dir * it.speed * dt;
        it.node.position.x = MID + it.x;
        if (it.bob) it.node.position.y = it.y + Math.abs(Math.sin((clock + it.t) * (2 + it.speed * 1.6))) * it.bob;
        if (it.x * it.dir > it.span) {
          it.node.visible = false;
          it.wait = it.pause[0] + Math.random() * (it.pause[1] - it.pause[0]);
        }
      }
    },
  };
}
