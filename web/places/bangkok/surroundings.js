// What is outside the windows in Bangkok: a tile of the city, as an architect's model has one
// round the building it shows. Past the tile's edge there is nothing but the sky: a small
// piece of the city that is true to the real location is better than a skyline of towers and
// paving to the horizon.
//
// What is on the tile is drawn after where Ploenchit Tower stands, as far as that is known
// from what is published of it (notes/places.md, "Bangkok", says what is known and what is made up):
//
//   - Ploenchit Road along the north side, three lanes each way, driven on the left: taxis in
//     the colours Bangkok's have, a red city bus, a pickup.
//   - The Skytrain over the middle of the road on single piers, and a train on it every minute
//     or so, slow, because Chit Lom station is just past the tile's west edge.
//   - A covered walkway under the viaduct, with a bridge and a stair down to the south pavement.
//   - The tower's forecourt: a canopy, a drive under it with a taxi waiting, a spirit house,
//     flags, food carts under parasols at the pavement's edge.
//   - A shopping podium to the west, a soi to the east with a row of shophouses, cables on
//     concrete poles, motorcycle taxis and a tuk-tuk, and a yard of food stalls behind.
//   - Behind the tower its car park, a guard at the barrier, scooters in a row.
//   - Rain trees, palms and frangipani, and bougainvillea wherever there is a trough for it.
//
// A place's surroundings are `(group, { solid, glow, groundY, season })`: `solid` is the lit
// batch for what is out of doors, `glow` the one that only shows after dark, `groundY` how far
// below the office floor the ground is. What comes back is whatever of { materials,
// setNight(0..1), tick(dt), setWeather({ kind, intensity }), watch(camera), reach } the place
// has; everything added to `group` is disposed of with the office. Everything out of doors is
// drawn whole in every frame, so it has a ceiling of triangles and meshes
// (tools/check/parts/outside.mjs).
//
// What moves comes onto the tile at its edge and leaves at its edge, and is cut off there as
// the ground is: of a car or a length of train only what is over the tile is drawn (`moved`,
// `atEdge`), so nothing hangs in the air and nothing is squeezed: a car or a train is never
// made as long as the part of it on the tile.
import * as THREE from "three";
import { Batch, paint, seeded, shapeOf } from "../../office/geo.js";
import { MAKES, PAINTWORK, car } from "../../office/outdoors/car.js";
import { driving } from "../../office/outdoors/drive.js";
import { ground } from "../../office/outdoors/ground.js";
import { passersby } from "../../office/outdoors/passerby.js";
import { scooter } from "../../office/outdoors/scooter.js";
import { lamplight, painted } from "../../office/surface.js";
import { buildPrecipitation } from "../../office/weather.js";
import { ROOMS, wx, wz } from "./layout.js";

/** The tile, in metres: the building is in its middle from east to west, the road along its north side. */
const PLATE = { x0: -36, x1: 36, z0: -46, z1: 24, thick: 1.4 };
/** The view's target stays on the tile. */
const REACH = { x: [PLATE.x0, PLATE.x1], z: [PLATE.z0, PLATE.z1], round: 6 };
/** The road runs east and west, from kerb to kerb; `rail` is the middle of it and of the viaduct, `median` half the strip the piers stand in. */
const ROAD = { z0: -42, z1: -22, rail: -32, median: 1.2 };
/** The lanes, from the median outwards: the south half heads west and the north half east (Thailand drives on the left). */
const LANES = [-29.33, -26.4, -23.47, -34.67, -37.6, -40.53].map((z, k) => ({ z, dir: k < 3 ? -1 : 1, speed: [7.6, 8.6, 6.4][k % 3] }));
/** The soi east of the tower, from its west kerb to the shophouses' fronts, and where everything raised ends to the south. */
const SOI = { x0: 17.5, x1: 23.4 }, BACK = 10.2;
/** The forecourt begins where the pavement ends; the podium next door reaches from the tile's west edge to here. */
const FORECOURT = -17.2, NEIGHBOUR = -21.5;
/** How high the pavements and the forecourt lie above the tile, and the asphalt. */
const KERB_UP = 0.15, ROAD_UP = 0.03;
/** The viaduct: its piers along the road, the walkway's deck, the soffit and the top of the girder, above the ground. */
const PIERS = [-24, 0, 24], WALK_UP = 5.3, SOFFIT = 9.3, TRACK = 10.5;
/** A length of train (half a car), how many a train has, and how fast it goes past the station's end. */
const SEGMENT = 10.9, SEGMENTS = 8, TRAIN_SPEED = 9.5;
/** A shophouse's width along the soi. */
const UNIT = 4.5;

// What things are made of. A colour that is always the same stuff gets its finish where it is named.
const BASE = paint("#d3cec2", 0.95); // the tile
const CURB = paint("#b4b0a6", 0.9), CONCRETE = paint("#c2beb4", 0.92), POLE = paint("#9d9a92", 0.95);
const LINE = paint("#ece8da", 0.9), YELLOW_LINE = paint("#e8c13a", 0.85);
const RED = paint("#c9372c", 0.75), WHITE = paint("#f1efe9", 0.7), BLACK = paint("#2a2b2e", 0.8);
const STEEL = paint("#b9c0c6", 0.38, 1), IRON = paint("#3a3d42", 0.55, 0.6), RUBBER = paint("#1c1d20", 0.95);
const PANE = paint("#9fc3d3", 0.08, 0.2), TINTED = paint("#3d5a70", 0.1, 0.4), DARK = paint("#3b3632", 0.9);
const WOOD = paint("#a97c50", 0.75), SOIL = paint("#5b4a3c", 1), GRASS = paint("#6c9a52", 1);
const BARK = paint("#6d5a48", 1), PALM_BARK = paint("#8b7a66", 1);
const CANOPY = [paint("#3f7a45", 1), paint("#4a8a4a", 1), paint("#357040", 1)];
const FROND = [paint("#3f8448", 0.9), paint("#4c9450", 0.9)];
const GLOSSY = paint("#2f6b3f", 0.7), BLOOM = paint("#f6f1e2", 0.8), MAGENTA = [paint("#c9358a", 0.9), paint("#dd4f9c", 0.9)];
const MARIGOLD = paint("#f0a321", 0.8), GOLD = paint("#d9ae45", 0.4, 0.8);
const MALL = paint("#d6d0c5", 0.85), MALL_ROOF = paint("#b7b1a6", 0.95), MALL_RED = paint("#b8322f", 0.6);
const TANK = paint("#6aa7cf", 0.5), GALVANISED = paint("#a7adb2", 0.5, 0.8);
const PARASOLS = ["#d8452f", "#2f7fc0", "#e9b93a", "#3f9a5f", "#e26f9c"].map((colour) => paint(colour, 0.85));
const STOOLS = [paint("#d23b34", 0.6), paint("#2f6fc0", 0.6), paint("#e8e6df", 0.6)];
const SCOOTERS = ["#c8352e", "#2f62b3", "#f1f1ee", "#24272c", "#e6b422", "#d9743a", "#7fb2d6", "#e58fb0", "#3f8f6a"];
/** What some of them have besides: a basket, a helmet left on the mirror, a saddle of another colour, a box for what is delivered. */
const SCOOTER_EXTRAS = [{ basket: true }, { helmet: "#f1f1ee" }, {}, { seat: "#7a4a2e" }, { box: true }, { basket: true, pillion: "#8a2f2a" }, { helmet: "#24272c" }, {}];
const WARM = "#ffd9a0", BULB = "#ffe2a6", NEON = "#ff6aa8";
/** A light's colour at a share of its strength: a lit window is a pane with a lamp far behind it, and a wall of them at full strength is a white hole in the night. */
const soft = (colour, share = 0.5) => `#${new THREE.Color(colour).multiplyScalar(share).getHexString()}`;
/** The Skytrain: pale grey with a blue and a red band under the windows. */
const TRAIN = { body: paint("#e9ebee", 0.4), roof: paint("#a5abb2", 0.6), blue: paint("#234f9e", 0.5), red: paint("#d13a34", 0.5), door: paint("#d3d8de", 0.4), under: paint("#3b3e44", 0.8) };
/** The city's bus: red below and cream above. */
const BUS = { red: paint("#c8372f", 0.5), cream: paint("#efe6cf", 0.5), half: 5.5, wide: 2.5, wheel: 0.5, axles: [5.5 - 3.2, -5.5 + 2.9] };
/** A shophouse of each kind: its wall, what it sells behind which front, its awning and its sign. */
const SHOPS = [
  { wall: "#e9e3d2", front: "glass", sign: "#1f8f86", light: "#bff4ea", lit: true }, // the minimart on the corner
  { wall: "#f0d9a8", front: "open", awning: "#c9372c", sign: "#f3ead2", light: WARM, lit: true }, // noodles
  { wall: "#cfe0d2", front: "shut", sign: "#7d8f86", light: null },
  { wall: "#f1cfc4", front: "glass", awning: "#3f7fb8", sign: "#f4f2ec", light: "#dff0ff", lit: true }, // a pharmacy
  { wall: "#e4e8c8", front: "open", awning: "#e9b93a", sign: "#3f8a4a", light: WARM }, // fruit
  { wall: "#d8cfe6", front: "glass", awning: "#8a56a8", sign: "#6a3f8a", light: NEON, lit: true }, // massage
];
/**
 * What drives past: [what, paint, lane (of LANES), a taxi?, what it has besides]. Bangkok's taxis are saloons in pink,
 * orange, yellow, green and blue; the rest is what the city drives: white, silver, pearl and bronze, pickups with four
 * doors or a canopy, small hatchbacks, a people carrier with dark glass, a little lorry that delivers.
 */
const TRAFFIC = [
  ["hatch", PAINTWORK.white, 0], ["crew", PAINTWORK.onyx, 0, false, { canopy: true, glass: "tint" }], ["saloon", "#ef4f9c", 1, true], ["city", PAINTWORK.silver, 1], ["bus", null, 2],
  ["saloon", "#f2c230", 2, true], ["saloon", "#2f9e5a", 3, true], ["mpv", PAINTWORK.pearl, 3, false, { glass: "tint" }], ["pickup", PAINTWORK.navy, 4, false, { rim: "steel" }], ["saloon", "#f08a2c", 4, true],
  ["kei", PAINTWORK.white, 5, false, { canopy: true }], ["saloon", "#3b74c9", 5, true],
];

/** The building's footprint in metres, as [x0, z0, x1, z1] of each rect of each room: no rain falls inside it. */
const footprint = (rooms) => rooms.flatMap((room) => room.rects.map(([x0, y0, x1, y1]) => [wx(x0), wz(y0), wx(x1), wz(y1)]));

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

// --- shapes of this file's own ------------------------------------------------------------------------

const lumps = new Map();
/**
 * A lumpy ball with flat faces into a batch: a crown of leaves, a bush, a flower. Eighty faces,
 * or twenty for what is no bigger than a bush in a trough (the Batch's own `clump` is 320: there are
 * three hundred of these out here). No two in a row are the same lump the same way round.
 */
let lumpCount = 0;
function lumpy(into, look, x, y, z, r, squash = 1) {
  const k = lumpCount++, detail = r < 0.46 ? 0 : 1, key = detail * 10 + (k % 4);
  if (!lumps.has(key)) {
    const g = new THREE.IcosahedronGeometry(1, detail), at = g.attributes.position, v = new THREE.Vector3(), n = key;
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      const d = 1 + 0.14 * Math.sin(v.x * 3.3 + n * 1.7) * Math.cos(v.y * 2.9 + n) + 0.1 * Math.sin(v.z * 4.1 + v.x * 2.3 + n * 2.3);
      at.setXYZ(i, v.x * d, v.y * d, v.z * d);
    }
    g.computeVertexNormals(); // not indexed, so every face gets its own
    lumps.set(key, shapeOf(g));
  }
  return into.put(look, lumps.get(key), x, y, z, { size: [r, r * squash, r], ry: k * 2.4 });
}

// --- what a batch is handed to draw: each in its own frame, forward towards +z ---------------------

/** A tuk-tuk: three wheels, a bench under a roof, blue and yellow. */
function tuktuk(c, y) {
  const blue = paint("#2456a8", 0.45), roof = paint("#f0c330", 0.6), seat = paint("#b3322d", 0.7);
  c.cyl(RUBBER, 0, y + 0.2 - 0.06, 1.2, 0.2, 0.12, { seg: 10, rz: Math.PI / 2 });
  for (const s of [-1, 1]) c.cyl(RUBBER, s * 0.6, y + 0.22 - 0.06, -0.85, 0.22, 0.12, { seg: 10, rz: Math.PI / 2 });
  c.slab(blue, 0, y + 0.24, -0.2, 1.3, 0.2, 2.5); // the floor
  c.slab(blue, 0, y + 0.3, 1.02, 0.62, 0.62, 0.34); // the nose
  c.slab(WHITE, 0, y + 0.7, 1.2, 0.2, 0.14, 0.04);
  c.slab(STEEL, 0, y + 0.44, -1.5, 1.36, 0.1, 0.08); // the bar across the back
  c.slab(blue, 0, y + 0.44, -1.38, 1.3, 0.6, 0.12);
  c.slab(seat, 0, y + 0.44, -1.02, 1.16, 0.26, 0.56); // the bench
  c.slab(seat, 0, y + 0.44, 0.28, 0.5, 0.26, 0.4); // the driver's seat
  c.slab(PANE, 0, y + 0.95, 0.86, 1.04, 0.72, 0.03, 0, -0.16);
  for (const s of [-1, 1]) for (const z of [0.86, -1.38]) c.cyl(STEEL, s * 0.6, y + 0.44, z, 0.025, 1.36, { seg: 6 });
  c.slab(roof, 0, y + 1.8, -0.24, 1.4, 0.07, 2.5);
  c.slab(roof, 0, y + 1.72, -1.46, 1.4, 0.12, 0.06);
}

/** A city bus, 11 m: red below the windows and cream above them. Its axles are `busAxle`s. */
function bus(c, lights) {
  const { half, wide } = BUS;
  c.slab(BLACK, 0, 0.22, 0, wide - 0.1, 0.2, half * 2 - 0.3);
  c.slab(BUS.red, 0, 0.36, 0, wide, 0.98, half * 2);
  c.slab(BUS.cream, 0, 1.34, 0, wide, 1.66, half * 2);
  c.slab(BUS.cream, 0, 3.0, 0, wide - 0.5, 0.1, half * 2 - 0.8); // the roof's crown, and the hatches in it
  for (const z of [-2.4, 2.2]) c.slab(WHITE, 0, 3.1, z, 0.8, 0.06, 0.8);
  for (const s of [-1, 1]) {
    c.slab(TINTED, s * (wide / 2 + 0.005), 1.5, -0.2, 0.01, 0.92, half * 2 - 1.6);
  }
  for (const z of [half - 1.5, -1.2]) c.slab(IRON, -(wide / 2 + 0.008), 0.42, z, 0.012, 2.2, 1.1); // the doors, on the kerb's side
  c.slab(TINTED, 0, 1.36, half + 0.005, wide - 0.3, 1.2, 0.01);
  c.slab(BLACK, 0, 2.62, half + 0.006, wide - 0.5, 0.3, 0.01); // where the line's number goes
  c.slab(TINTED, 0, 1.6, -half - 0.005, wide - 0.5, 0.9, 0.01);
  for (const s of [-1, 1]) {
    c.slab(WHITE, s * 0.9, 0.62, half + 0.006, 0.34, 0.18, 0.01);
    c.slab(RED, s * 0.95, 0.72, -half - 0.006, 0.26, 0.26, 0.01);
    lights.slab("#fff2c8", s * 0.9, 0.62, half + 0.03, 0.34, 0.18, 0.02);
    lights.slab("#ff2a1c", s * 0.95, 0.72, -half - 0.03, 0.26, 0.26, 0.02);
  }
  lights.slab("#ffb35a", 0, 2.64, half + 0.03, wide - 0.6, 0.24, 0.02);
}

/** One axle of the bus about the line it turns on: a wheel at either end, a hub in each and a cross on the hub, by which one sees it turn. */
function busAxle(c) {
  const r = BUS.wheel;
  for (const s of [-1, 1]) {
    const x = s * (BUS.wide / 2 - 0.16);
    c.cyl(RUBBER, x, -0.15, 0, r, 0.3, { seg: 14, rz: Math.PI / 2 });
    c.cyl(GALVANISED, x, -0.16, 0, r * 0.56, 0.32, { seg: 10, rz: Math.PI / 2 });
    c.slab(IRON, x + s * 0.158, -0.19, 0, 0.012, 0.38, 0.05);
    c.slab(IRON, x + s * 0.158, -0.025, 0, 0.012, 0.05, 0.38);
  }
}

/** A length of train: half a car, along x, the same from either end. Its windows are lit after dark. */
function trainLength(c, lights) {
  const long = SEGMENT - 0.3, wide = 3.1, side = wide / 2;
  c.slab(TRAIN.under, 0, 0.02, 0, 3.4, 0.5, 2.3); // the bogie
  c.slab(TRAIN.under, 0, 0.3, 0, long - 0.5, 0.28, 2.5);
  c.slab(TRAIN.body, 0, 0.55, 0, long, 3.05, wide);
  c.slab(TRAIN.roof, 0, 3.6, 0, long - 0.2, 0.16, wide - 0.5);
  c.slab(TRAIN.roof, 0, 3.76, 0, 3.4, 0.24, 1.8); // the cooling
  for (const s of [-1, 1]) {
    const z = s * (side + 0.006);
    c.slab(TRAIN.blue, 0, 0.62, z, long, 0.3, 0.012);
    c.slab(TRAIN.red, 0, 0.92, z, long, 0.14, 0.012);
    c.slab(TINTED, 0, 1.55, z, long - 0.7, 1.1, 0.012);
    for (const [x, across] of [[0, 3.5], [-4.3, 1.5], [4.3, 1.5], [-3.04, 0.42], [-2.36, 0.42], [2.36, 0.42], [3.04, 0.42]]) lights.slab(soft("#ffe2b0", 0.75), x, 1.62, s * (side + 0.03), across, 0.94, 0.012);
    for (const x of [-2.7, 2.7]) {
      c.slab(TRAIN.door, x, 0.6, s * (side + 0.014), 1.4, 2.2, 0.014);
      for (const leaf of [-0.34, 0.34]) c.slab(TINTED, x + leaf, 1.55, s * (side + 0.022), 0.5, 1.0, 0.014);
    }
    c.slab(TRAIN.under, s * (long / 2 + 0.006), 0.7, 0, 0.012, 2.7, 2.2); // an end: the way through to the next car
  }
}

export default function surroundings(group, { solid: b, glow, groundY: Y }) {
  const materials = []; // tinted darker by the sky at night
  const rnd = seeded("ploenchit");
  const wide = PLATE.x1 - PLATE.x0, deep = PLATE.z1 - PLATE.z0, midX = (PLATE.x0 + PLATE.x1) / 2, midZ = (PLATE.z0 + PLATE.z1) / 2;
  const P = Y + KERB_UP, G = Y + ROAD_UP; // on the pavement, and on the asphalt
  const pools = []; // [x, z, radius] of lamp light on the ground
  /** Runs `fn(c, g)` with the lit batch and the one that glows after dark both in a frame at (x, z), turned by `ry`. */
  const at = (x, z, ry, fn) => b.in(x, z, ry, (c) => glow.in(x, z, ry, (g) => fn(c, g)));
  /** One paint for everything that is a mesh of this file's own: the viaduct, what drives, the train. */
  const paintwork = painted();
  materials.push(paintwork);
  /** What shines after dark on a mesh of this file's own: lamps and lit windows, each in the colour it is written in. */
  const shine = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  atEdge(shine);
  const lit = []; // the meshes drawn with it: by day a lamp's light is a draw of nothing
  /** The same paint for what comes and goes at the tile's edge: only what of it is over the tile is drawn. */
  const moved = painted({ within: [PLATE.x0, PLATE.z0, PLATE.x1, PLATE.z1] });
  materials.push(moved);

  // --- the ground ---------------------------------------------------------------------------------
  // The tile; on it the pavements and the forecourt as one raised slab each, and what is laid:
  // asphalt for the road, the soi and the car park, slabs for where people walk, tarmac for the
  // drive under the canopy, gravel for the stalls' yard (web/office/outdoors/ground.js).
  b.box(BASE, midX, Y - PLATE.thick, midZ, wide, PLATE.thick, deep);
  const raised = [
    [PLATE.x0, ROAD.z1, SOI.x0, BACK], // the south pavement, the forecourt and what the tower and its neighbour stand on
    [SOI.x1, ROAD.z1, PLATE.x1, FORECOURT], // the pavement before the shophouses' corner
    [PLATE.x0, PLATE.z0, PLATE.x1, ROAD.z0], // the north pavement
  ];
  const laid = ground(group, { y: Y, tint: { slabs: "#c9bba8", tarmac: "#8f9197", gravel: "#cfc6b2" } });
  for (const [x0, z0, x1, z1] of raised) {
    b.slab(CURB, (x0 + x1) / 2, Y, (z0 + z1) / 2, x1 - x0, KERB_UP - 0.02, z1 - z0);
    laid.rect("slabs", x0, z0, x1, z1, KERB_UP);
  }
  laid.rect("asphalt", PLATE.x0, ROAD.z0, PLATE.x1, ROAD.z1, ROAD_UP);
  laid.rect("asphalt", SOI.x0, ROAD.z1, SOI.x1, PLATE.z1, ROAD_UP);
  laid.rect("asphalt", NEIGHBOUR, BACK, SOI.x0, 20.5, ROAD_UP);
  laid.rect("gravel", SOI.x1, FORECOURT + 6 * UNIT, PLATE.x1, PLATE.z1, 0.05);
  // the drive: in from the road at the east end, under the canopy, out at the west end
  const DRIVE = { z: -13.8, x0: -9, x1: 11 };
  // (It ends square at the pavement's edge, over a kerb let down for it. A strip is round at its
  // ends, and laid to the kerb its two ends lay over the kerb, the yellow line and a lane's width of road.)
  const DRIVE_HALF = 1.8;
  laid.strip("tarmac", [[DRIVE.x1, ROAD.z1 + DRIVE_HALF], [DRIVE.x1, DRIVE.z], [DRIVE.x0, DRIVE.z], [DRIVE.x0, ROAD.z1 + DRIVE_HALF]], DRIVE_HALF * 2, KERB_UP + 0.025);
  for (const x of [DRIVE.x0, DRIVE.x1]) {
    laid.rect("tarmac", x - DRIVE_HALF, ROAD.z1, x + DRIVE_HALF, ROAD.z1 + DRIVE_HALF, KERB_UP + 0.025);
    b.slab(CURB, x, Y, ROAD.z1 - 0.13, DRIVE_HALF * 2, ROAD_UP + 0.04, 0.26);
  }

  // kerbs: painted red and white along the road, as where nobody may stop, black and white round the median
  const striped = (x0, x1, z, looks, tall = KERB_UP + 0.04) => {
    for (let x = x0, k = 0; x < x1 - 0.01; x += 1.5, k++) {
      const to = Math.min(x1, x + 1.5);
      b.slab(looks[k % looks.length], (x + to) / 2, Y, z, to - x, tall, 0.26);
    }
  };
  for (const [x0, x1] of [[PLATE.x0, DRIVE.x0 - DRIVE_HALF], [DRIVE.x0 + DRIVE_HALF, DRIVE.x1 - DRIVE_HALF], [DRIVE.x1 + DRIVE_HALF, SOI.x0], [SOI.x1, PLATE.x1]]) striped(x0, x1, ROAD.z1 - 0.13, [RED, WHITE]);
  striped(PLATE.x0, PLATE.x1, ROAD.z0 + 0.13, [RED, WHITE]);
  for (const side of [-1, 1]) striped(PLATE.x0, PLATE.x1, ROAD.rail + side * ROAD.median, [BLACK, WHITE], 0.3);
  b.slab(SOIL, midX, Y, ROAD.rail, wide, 0.26, ROAD.median * 2 - 0.26);
  b.slab(CURB, SOI.x0 - 0.13, Y, (ROAD.z1 + BACK) / 2, 0.26, KERB_UP + 0.04, BACK - ROAD.z1); // along the soi
  b.slab(CURB, (NEIGHBOUR + SOI.x0) / 2, Y, BACK + 0.13, SOI.x0 - NEIGHBOUR, KERB_UP + 0.04, 0.26);
  // the road's paint: a line along either kerb, dashes between the lanes, a bar where the soi comes out
  for (const z of [ROAD.z0 + 0.5, ROAD.z1 - 0.5]) b.slab(YELLOW_LINE, midX, G + 0.004, z, wide, 0.004, 0.12);
  for (const z of [-27.87, -24.93, -36.13, -39.07]) {
    for (let x = PLATE.x0 + 2.5; x < PLATE.x1 - 2; x += 9) b.slab(LINE, x, G + 0.004, z, 3, 0.004, 0.13);
  }
  b.slab(LINE, SOI.x0 + 1.5, G + 0.004, ROAD.z1 + 1.2, 2.6, 0.004, 0.3);
  // the car park behind the tower: nine bays along its wall
  const BAYS = { x0: -12, pitch: 2.6, count: 9, z0: BACK + 0.3, z1: BACK + 5.1 };
  for (let k = 0; k <= BAYS.count; k++) b.slab(LINE, BAYS.x0 + k * BAYS.pitch, G + 0.004, (BAYS.z0 + BAYS.z1) / 2, 0.1, 0.004, BAYS.z1 - BAYS.z0);

  // --- what grows -------------------------------------------------------------------------------
  /** A rain tree: a short trunk, three boughs, and a crown far wider than it is high. */
  const rainTree = (x, z, y, tall, spread) => {
    const fork = tall * 0.42, turn = rnd.range(0, 6.28);
    b.cyl(BARK, x, y, z, 0.24 + tall * 0.012, fork, { seg: 7, top: 0.7 });
    for (let k = 0; k < 3; k++) {
      const a = turn + k * 2.1, out = spread * 0.52;
      b.rod(BARK, [x, y + fork - 0.1, z], [x + Math.sin(a) * out, y + tall * 0.82, z + Math.cos(a) * out], 0.13, { top: 0.5 });
    }
    lumpy(b, CANOPY[0], x, y + tall * 0.94, z, spread * 0.62, 0.5);
    for (let k = 0; k < 5; k++) {
      const a = turn + k * 1.257 + 0.4, out = spread * rnd.range(0.5, 0.64);
      lumpy(b, CANOPY[(k + 1) % CANOPY.length], x + Math.sin(a) * out, y + tall * rnd.range(0.8, 0.9), z + Math.cos(a) * out, spread * rnd.range(0.4, 0.5), 0.5);
    }
  };
  /** A coconut palm: a thin trunk that leans a little, and fronds that hang. */
  const palm = (x, z, y, tall) => {
    const lean = rnd.range(-0.5, 0.5), tx = x + lean, tz = z + rnd.range(-0.3, 0.3), top = y + tall, turn = rnd.range(0, 6.28);
    b.rod(PALM_BARK, [x, y, z], [tx, top, tz], 0.17, { seg: 7, top: 0.62 });
    for (let k = 0; k < 9; k++) b.leaf(FROND[k % 2], tx, top - 0.1, tz, 2.7, 0.75, turn + k * 0.698, 0.5, 1.15);
    for (let k = 0; k < 5; k++) b.leaf(FROND[(k + 1) % 2], tx, top, tz, 2.1, 0.6, turn + 0.3 + k * 1.257, 1.05, 0.95);
    for (let k = 0; k < 3; k++) lumpy(b, PALM_BARK, tx + Math.sin(k * 2.1) * 0.2, top - 0.25, tz + Math.cos(k * 2.1) * 0.2, 0.15);
  };
  /** A frangipani: bare forked limbs with a tuft of leaves and white flowers at every end. */
  const frangipani = (x, z, y) => {
    const fork = [x + rnd.range(-0.15, 0.15), y + 1.1, z + rnd.range(-0.15, 0.15)], turn = rnd.range(0, 6.28);
    b.rod(BARK, [x, y, z], fork, 0.11, { top: 0.8 });
    for (let k = 0; k < 4; k++) {
      const a = turn + k * 1.571, out = rnd.range(0.75, 1.1), tip = [fork[0] + Math.sin(a) * out, y + rnd.range(2.2, 2.7), fork[2] + Math.cos(a) * out];
      b.rod(BARK, fork, tip, 0.07, { top: 0.7 });
      lumpy(b, GLOSSY, tip[0], tip[1] + 0.25, tip[2], 0.62, 0.65);
      lumpy(b, BLOOM, tip[0] + Math.sin(a) * 0.3, tip[1] + 0.58, tip[2] + Math.cos(a) * 0.3, 0.14);
    }
  };
  /** Bougainvillea out of a trough from (x0, z0) to (x1, z1) whose rim is at height `y`. */
  const bougainvillea = (into, x0, z0, x1, z1, y, size = 0.36) => {
    const count = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / (size * 1.5)));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      lumpy(into, k % 3 === 1 ? GLOSSY : MAGENTA[k % 2], x0 + (x1 - x0) * t, y + size * rnd.range(0.25, 0.5), z0 + (z1 - z0) * t, size * rnd.range(0.85, 1.15), 0.7);
    }
  };
  /** A trough of concrete with a clipped hedge or bougainvillea in it, along x or along z. */
  const trough = (x0, z0, x1, z1, y, { flowers = false, tall = 0.5 } = {}) => {
    b.box(CONCRETE, (x0 + x1) / 2, y, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.5, tall, Math.abs(z1 - z0) + 0.5);
    if (flowers) bougainvillea(b, x0, z0, x1, z1, y + tall);
    else b.box(CANOPY[2], (x0 + x1) / 2, y + tall - 0.05, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.34, 0.5, Math.abs(z1 - z0) + 0.34);
  };
  /** A tree's pit in the pavement: a square of soil with an iron grating's rim. */
  const pit = (x, z) => { b.slab(IRON, x, P, z, 1.3, 0.025, 1.3); b.slab(SOIL, x, P, z, 1.0, 0.035, 1.0); };

  // rain trees along both pavements (none where the stair comes down or a car crosses)
  for (const x of [-32.5, -2, 5.5, 14.6, 27.5, 33.6]) { pit(x, -20.9); rainTree(x, -20.9, P, rnd.range(6.2, 7.2), rnd.range(3.2, 3.8)); }
  for (const x of [-27, -9, 9.5, 28]) { pit(x, -44.3); rainTree(x, -44.3, P, rnd.range(6, 7), rnd.range(3, 3.6)); }
  trough(PLATE.x0 + 0.6, PLATE.z0 + 0.5, PLATE.x1 - 0.6, PLATE.z0 + 0.5, P, { tall: 0.4 });
  // the median: hibiscus hedges between the piers
  for (const [x0, x1] of [[-35, -26], [-22, -2], [2, 22], [26, 35]]) b.box(CANOPY[1], (x0 + x1) / 2, Y + 0.24, ROAD.rail, x1 - x0, 0.5, 1.3);

  // the garden between the tower and its neighbour: lawn, palms, a frangipani, and the spirit house
  const GARDEN = { x0: NEIGHBOUR + 0.5, x1: wx(36) - 0.6, z0: -12.5, z1: BACK - 0.6 };
  b.box(CONCRETE, (GARDEN.x0 + GARDEN.x1) / 2, P, (GARDEN.z0 + GARDEN.z1) / 2, GARDEN.x1 - GARDEN.x0 + 0.3, 0.2, GARDEN.z1 - GARDEN.z0 + 0.3);
  b.slab(GRASS, (GARDEN.x0 + GARDEN.x1) / 2, P + 0.2, (GARDEN.z0 + GARDEN.z1) / 2, GARDEN.x1 - GARDEN.x0, 0.03, GARDEN.z1 - GARDEN.z0);
  for (const [x, z, tall] of [[-17.2, -9.4, 8.2], [-19.2, -3, 7.2], [-16, 2.6, 8.8], [-18.8, 7.4, 7.6]]) palm(x, z, P + 0.2, tall);
  frangipani(-16.2, -5.6, P + 0.2);
  bougainvillea(b, GARDEN.x0 + 0.4, GARDEN.z0 + 1, GARDEN.x0 + 0.4, GARDEN.z1 - 1, P + 0.2, 0.5);

  // The spirit house, at the corner of the forecourt where everybody passes it: a little
  // temple on a pillar, with marigolds, a red drink and a candle for whoever lives in it.
  at(-18.4, -15, 0.35, (c, g) => {
    c.box(WHITE, 0, P, 0, 1.5, 0.16, 1.5);
    c.box(WHITE, 0, P + 0.16, 0, 1.0, 0.14, 1.0);
    c.cyl(WHITE, 0, P + 0.3, 0, 0.13, 1.05, { seg: 8, top: 0.8 });
    c.box(WHITE, 0, P + 1.35, 0, 1.0, 0.08, 1.0);
    c.box(paint("#f3ecd8", 0.6), 0, P + 1.43, -0.08, 0.5, 0.42, 0.44);
    c.slab(DARK, 0, P + 1.45, 0.145, 0.18, 0.3, 0.01); // its door
    c.cyl(RED, 0, P + 1.85, -0.08, 0.5, 0.22, { seg: 4, top: 0.3, ry: Math.PI / 4 });
    c.cyl(GOLD, 0, P + 2.07, -0.08, 0.3, 0.26, { seg: 4, top: 0.12, ry: Math.PI / 4 });
    c.cyl(GOLD, 0, P + 2.33, -0.08, 0.04, 0.5, { seg: 6, top: 0.1 });
    for (const x of [-0.3, 0, 0.3]) lumpy(c, MARIGOLD, x, P + 1.5, 0.36, 0.075);
    c.cyl(RED, 0.2, P + 1.43, 0.24, 0.028, 0.14, { seg: 6 });
    c.box(WHITE, 0, P, 1.05, 0.7, 0.62, 0.36); // the table for what is brought
    lumpy(c, MARIGOLD, -0.18, P + 0.68, 1.05, 0.09);
    c.cyl(paint("#e8e6df", 0.4), 0.16, P + 0.62, 1.05, 0.05, 0.1, { seg: 6 });
    g.cyl("#ffb35a", 0.16, P + 0.72, 1.05, 0.02, 0.05, { seg: 5 });
    g.cyl(BULB, -0.2, P + 1.45, 0.3, 0.02, 0.04, { seg: 5 });
  });

  // behind the tower: a hedge and frangipani along the tile's edge, a rain tree in the corner
  b.slab(WHITE, (NEIGHBOUR + SOI.x0) / 2 - 1, Y, PLATE.z1 - 0.2, SOI.x0 - NEIGHBOUR - 2, 1.9, 0.2); // the wall to whatever is next
  b.slab(GRASS, (NEIGHBOUR + SOI.x0) / 2 - 1, Y, 22.2, SOI.x0 - NEIGHBOUR - 2, 0.12, 3.2);
  b.box(CANOPY[2], (NEIGHBOUR + SOI.x0) / 2 - 1, Y + 0.1, 21.1, SOI.x0 - NEIGHBOUR - 4, 0.8, 0.8);
  for (const x of [-17, -9.5, -2, 5.5]) frangipani(x, 22.6, Y + 0.12);
  b.slab(GRASS, (PLATE.x0 + NEIGHBOUR) / 2, Y, 16, NEIGHBOUR - PLATE.x0, 0.12, 16);
  rainTree(-29.5, 17, Y + 0.12, 5.6, 3.6);
  frangipani(-23.6, 12, Y + 0.12);
  frangipani(-33.4, 21.6, Y + 0.12);
  for (const [x, z, tall] of [[-34, 10.4, 6.4], [-26.6, 21.4, 5.6], [-23.2, 18.6, 7]]) palm(x, z, Y + 0.12, tall);
  bougainvillea(b, PLATE.x0 + 1, 8.7, NEIGHBOUR - 1, 8.7, Y + 0.12, 0.5);
  laid.strip("gravel", [[NEIGHBOUR + 0.2, 14], [-25.5, 14.6], [-30, 12.4], [PLATE.x0, 13.4]], 1.3, 0.14);

  // --- street furniture ---------------------------------------------------------------------------
  /** A street lamp: a tall mast with an arm over the road, towards `side` (-1 north, 1 south). */
  const lamp = (x, z, side) => {
    b.cyl(GALVANISED, x, P, z, 0.11, 7.6, { seg: 8, top: 0.55 });
    b.rod(GALVANISED, [x, P + 7.5, z], [x, P + 8, z + side * 1.9], 0.05);
    b.box(GALVANISED, x, P + 7.92, z + side * 2.1, 0.3, 0.12, 0.8);
    glow.slab(WARM, x, P + 7.9, z + side * 2.1, 0.22, 0.03, 0.64);
    pools.push([x, z + side * 2.4, 9]);
  };
  for (const x of [-30.5, -5.5, 16, 31]) lamp(x, ROAD.z1 + 0.6, -1);
  for (const x of [-18, 2, 20]) lamp(x, ROAD.z0 - 0.6, 1);

  /** A food cart of steel with a glass case, a parasol over it, and stools for whoever eats there. */
  const cart = (x, z, ry, y, shade) => at(x, z, ry, (c, g) => {
    c.box(STEEL, 0, y + 0.3, 0, 1.4, 0.6, 0.7);
    for (const s of [-1, 1]) c.cyl(RUBBER, s * 0.62, y + 0.2 - 0.03, 0, 0.2, 0.06, { seg: 10, rz: Math.PI / 2 });
    c.slab(PANE, 0.15, y + 0.9, 0, 1.0, 0.5, 0.6);
    c.slab(STEEL, 0, y + 1.4, 0, 1.36, 0.04, 0.68);
    for (const s of [-1, 1]) c.cyl(STEEL, s * 0.66, y + 0.9, 0, 0.02, 0.5, { seg: 5 });
    c.cyl(paint("#c9c2b3", 0.4, 0.6), -0.48, y + 0.9, 0.02, 0.2, 0.26, { seg: 10 }); // the pot
    c.cyl(STEEL, 0.95, y, 0.3, 0.03, 2.3, { seg: 6 });
    c.cyl(shade, 0.95, y + 2.12, 0.3, 1.4, 0.42, { seg: 8, top: 0.04 });
    g.cyl(BULB, 0.2, y + 1.3, 0, 0.05, 0.08, { seg: 6 });
    [[-0.5, 1.0], [0.4, 1.15], [1.3, 0.95]].forEach(([sx, sz], k) => c.cyl(STOOLS[k % STOOLS.length], sx, y, sz, 0.17, 0.3, { seg: 7, top: 0.82 }));
    pools.push([c.world(0, 0).x, c.world(0, 0).z, 2.6]);
  });
  cart(14.6, -16.2, Math.PI, P, PARASOLS[0]);
  cart(-13.6, -16.3, Math.PI, P, PARASOLS[2]);

  // the bus stop east of the soi: a roof on four posts, a bench, the sign
  {
    const x0 = 26, x1 = 31, back = -17.55; // at the back of the pavement: whoever walks past goes by in front of it
    for (const x of [x0, x1]) for (const z of [back, back - 1.5]) b.cyl(IRON, x, P, z, 0.04, 2.5, { seg: 6 });
    b.box(paint("#2f5f9a", 0.5), (x0 + x1) / 2, P + 2.5, back - 0.75, x1 - x0 + 0.5, 0.1, 2.0);
    b.slab(PANE, (x0 + x1) / 2, P + 0.5, back, x1 - x0, 1.7, 0.03);
    b.box(WOOD, (x0 + x1) / 2, P + 0.42, back - 0.4, x1 - x0 - 1.4, 0.06, 0.4);
    for (const x of [x0 + 1, x1 - 1]) b.slab(IRON, x, P, back - 0.4, 0.06, 0.42, 0.36);
    b.cyl(IRON, x0 - 1, P, ROAD.z1 + 0.5, 0.035, 2.7, { seg: 6 });
    b.box(paint("#2456a8", 0.5), x0 - 1, P + 2.1, ROAD.z1 + 0.5, 0.6, 0.6, 0.05);
    glow.slab("#dff0ff", (x0 + x1) / 2, P + 2.46, back - 0.75, x1 - x0 - 0.6, 0.02, 0.12);
    pools.push([(x0 + x1) / 2, back - 0.8, 3.4]);
  }

  // --- the tower's own ground floor and forecourt ---------------------------------------------------
  {
    const face = wz(36), east = wx(304), west = wx(36), door = 0;
    // a hall of glass that stands out from the wall, and shop windows either side of it
    b.slab(PANE, door, P, face - 0.6, 6.4, 3.0, 1.8);
    b.slab(STEEL, door, P + 3.0, face - 0.6, 6.6, 0.14, 2.0);
    for (const x of [-3.2, -1.1, 1.1, 3.2]) b.slab(STEEL, door + x, P, face - 1.52, 0.07, 3.0, 0.07);
    glow.slab(soft(WARM, 0.6), door, P + 0.2, face - 1.53, 6.0, 2.6, 0.02);
    for (const [x0, x1] of [[west + 1.2, -4.6], [4.6, east - 1.2]]) {
      b.slab(TINTED, (x0 + x1) / 2, P + 0.5, face - 0.1, x1 - x0, 2.3, 0.5);
      b.slab(paint("#2a4f9b", 0.6), (x0 + x1) / 2, P + 2.8, face - 0.12, x1 - x0, 0.34, 0.54); // the blue band over them
      glow.slab(soft("#ffe7bf", 0.4), (x0 + x1) / 2, P + 0.6, face - 0.37, x1 - x0 - 0.4, 2.0, 0.02);
    }
    // the canopy over the drive, on two posts
    b.box(WHITE, door, P + 3.5, face - 3.6, 10.5, 0.22, 6.4);
    b.slab(STEEL, door, P + 3.44, face - 3.6, 10.7, 0.06, 6.6);
    for (const s of [-1, 1]) b.cyl(STEEL, door + s * 4.8, P, face - 6.5, 0.12, 3.5, { seg: 10 });
    for (const x of [-3, 0, 3]) glow.slab(WARM, door + x, P + 3.42, face - 3.6, 0.9, 0.02, 0.9);
    pools.push([door, face - 3.6, 6]);
    for (const s of [-1, 1]) trough(door + s * 6.3, face - 1.2, door + s * 9.4, face - 1.2, P, { flowers: true });
    for (const s of [-1, 1]) trough(door + s * 6.3, FORECOURT + 0.9, door + s * 7.4, FORECOURT + 0.9, P);
    // two flags by the door: the country's, and the house's
    const flag = (x, z, bands) => {
      b.cyl(STEEL, x, P, z, 0.045, 7.2, { seg: 7, top: 0.6 });
      let y = P + 7.1;
      for (const [look, tall] of bands) { y -= tall; b.slab(look, x + 0.72, y, z, 1.35, tall, 0.02); }
    };
    const navy = paint("#2d3f7c", 0.8);
    flag(east - 2.2, face - 1.9, [[RED, 0.15], [WHITE, 0.15], [navy, 0.3], [WHITE, 0.15], [RED, 0.15]]);
    flag(east - 0.6, face - 1.9, [[paint("#2a4f9b", 0.8), 0.9]]);
    // a taxi waits under the canopy, heading for the way out
    b.in(door + 0.8, DRIVE.z, -Math.PI / 2, (c) => car(c, "saloon", "#ef4f9c", { y: P + 0.025, plate: "us", taxi: true }));
  }

  // the car park: who has come by car, and a row of scooters by the soi
  [["crew", PAINTWORK.silver, { canopy: true, glass: "tint" }], ["hatch", PAINTWORK.white], null, ["pickup", PAINTWORK.bronze, { cover: true, rim: "dark" }], ["city", PAINTWORK.red, { roof: PAINTWORK.black }],
    ["mpv", PAINTWORK.pearl, { glass: "tint" }], null, ["saloon", PAINTWORK.onyx], null].forEach((parked, k) => {
    if (parked) b.in(BAYS.x0 + (k + 0.5) * BAYS.pitch, (BAYS.z0 + BAYS.z1) / 2 - 0.1, Math.PI, (c) => car(c, parked[0], parked[1], { ...parked[2], y: G, plate: "us" }));
  });
  for (let k = 0; k < 6; k++) b.in(12.4 + k * 0.78, BACK + 1.3, Math.PI + rnd.range(-0.1, 0.1), (c) => scooter(c, SCOOTERS[k % SCOOTERS.length], { y: G, ...SCOOTER_EXTRAS[k % SCOOTER_EXTRAS.length] }));
  // the barrier where the soi comes in, and the guard's hut beside it
  {
    const x = 16.4;
    b.box(WHITE, 15.6, G, 21.6, 1.5, 2.3, 1.5);
    b.slab(TINTED, 15.6, G + 1.0, 20.84, 1.1, 0.9, 0.02);
    b.box(paint("#2a4f9b", 0.6), 15.6, G + 2.3, 21.6, 1.9, 0.1, 1.9);
    b.box(paint("#e8a320", 0.6), x, G, 20.3, 0.3, 1.0, 0.3);
    for (let k = 0; k < 6; k++) b.slab(k % 2 ? WHITE : RED, x, G + 0.92, 19.9 - k * 0.75, 0.07, 0.1, 0.75);
    glow.slab(WARM, 15.6, G + 2.26, 21.6, 0.8, 0.02, 0.8);
    pools.push([15.8, 20.2, 3.6]);
  }

  // --- the podium next door: four storeys of shops in life, cut off here two up as a model's is ---
  {
    const x0 = PLATE.x0, x1 = NEIGHBOUR, z0 = FORECOURT, z1 = 8, tall = 7.2, top = P + tall, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    b.slab(MALL, mx, P, mz, x1 - x0, tall, z1 - z0);
    b.slab(MALL_ROOF, mx, top, mz, x1 - x0 + 0.2, 0.3, z1 - z0 + 0.2);
    // the front on the road: glass from the ground to the roof behind red fins, and a canopy over the door
    b.slab(PANE, mx, P + 0.3, z0 - 0.03, x1 - x0 - 0.8, tall - 1.1, 0.06);
    for (let x = x0 + 0.9; x < x1 - 0.2; x += 1.45) b.slab(MALL_RED, x, P + 3.2, z0 - 0.32, 0.2, tall - 3.6, 0.5);
    b.box(MALL_RED, mx, P + 3.0, z0 - 1.3, 6.4, 0.2, 2.6);
    glow.slab(soft("#ffe7bf", 0.45), mx, P + 0.4, z0 - 0.07, x1 - x0 - 1.4, 2.5, 0.02);
    glow.slab("#ff8a7a", mx, top - 0.7, z0 - 0.1, 7, 0.4, 0.02); // where its name is
    // the side on the garden: windows to look into
    for (const z of [-12.5, -5.5, 1.5]) {
      b.slab(PANE, x1 + 0.03, P + 0.5, z, 0.06, 2.4, 4.4);
      glow.slab(soft("#ffe7bf", 0.4), x1 + 0.07, P + 0.6, z, 0.02, 2.2, 4.0);
    }
    b.slab(MALL_RED, x1 + 0.04, P + 3.3, mz, 0.08, 0.5, z1 - z0 - 1);
    // the roof: a deck with parasols towards the road, the cooling behind
    b.slab(WOOD, mx, top + 0.3, z0 + 4.5, x1 - x0 - 1.6, 0.05, 7.6);
    [[-32.5, -14.6], [-28.6, -12.2], [-24.6, -14.4]].forEach(([x, z], k) => {
      b.cyl(WHITE, x, top + 1.03, z, 0.48, 0.04, { seg: 12 });
      for (const [sx, sz] of [[0.75, 0], [-0.75, 0], [0, 0.75]]) b.cyl(STOOLS[2], x + sx, top + 0.35, z + sz, 0.2, 0.45, { seg: 7, top: 0.85 });
      b.cyl(STEEL, x, top + 0.35, z, 0.03, 2.3, { seg: 6 });
      b.cyl(PARASOLS[(k + 1) % PARASOLS.length], x, top + 2.45, z, 1.5, 0.4, { seg: 8, top: 0.04 });
    });
    for (const [x, z] of [[-31.5, 0], [-26.5, 0], [-31.5, 4.6]]) {
      b.box(GALVANISED, x, top + 0.3, z, 3.2, 1.3, 2.4);
      b.cyl(IRON, x, top + 1.6, z, 0.8, 0.08, { seg: 12 });
    }
    b.slab(PANE, -26, top + 0.3, 5, 3.4, 0.5, 2.6); // a light over the stairs
  }

  // --- the soi: shophouses along its east side -------------------------------------------------------
  // A unit is built in a frame of its own: its front at z = 0 looks towards +z (the soi), it is
  // as deep as the tile lets it be, and x runs along the row.
  const DEPTH = PLATE.x1 - SOI.x1;
  const shophouse = (c, g, k) => {
    const shop = SHOPS[k], wall = paint(shop.wall, 0.9), tall = 6.5 + [0, 0.5, 0.2, 0.6, 0.1, 0.4][k], W = UNIT - 0.04, top = Y + tall;
    c.slab(wall, 0, Y, -DEPTH / 2, W, tall, DEPTH);
    c.slab(CONCRETE, 0, top - 0.02, -DEPTH / 2, W, 0.04, DEPTH - 0.4); // the roof, and the wall round it
    c.slab(wall, 0, top, -0.1, W, 0.5, 0.2);
    for (const s of [-1, 1]) c.slab(wall, s * (W / 2 - 0.1), top, -DEPTH / 2, 0.2, 0.5, DEPTH);
    for (const s of [-1, 1]) c.slab(WHITE, s * (UNIT / 2 - 0.14), Y, 0.04, 0.28, tall + 0.5, 0.1); // the piers between two houses
    c.slab(WHITE, 0, Y + 3.9, 0.06, W, 0.14, 0.16); // the ledge under the windows
    // the shop
    if (shop.front === "shut") {
      c.slab(GALVANISED, 0, Y + 0.04, 0.02, W - 0.6, 2.8, 0.05);
      for (let y = 0.4; y < 2.8; y += 0.4) c.slab(STEEL, 0, Y + y, 0.05, W - 0.6, 0.03, 0.02);
    } else if (shop.front === "glass") {
      c.slab(PANE, 0, Y + 0.3, 0.02, W - 0.7, 2.5, 0.05);
      c.slab(IRON, 0, Y + 0.3, 0.05, 0.06, 2.5, 0.03);
      if (shop.light) g.slab(soft(shop.light), 0, Y + 0.4, 0.07, W - 1, 2.2, 0.02);
    } else {
      c.slab(DARK, 0, Y + 0.04, 0.02, W - 0.7, 2.8, 0.05);
      // what is for sale stands out in the soi
      [[-1.2, 0.5], [-0.4, 0.62], [0.5, 0.5], [1.25, 0.66]].forEach(([x, z], n) => {
        c.box(n % 2 ? WOOD : STOOLS[(n + k) % STOOLS.length], x, G, z, 0.62, 0.42, 0.5);
        lumpy(c, n % 2 ? MARIGOLD : paint(["#c9372c", "#7fb24a", "#e9b93a"][(n + k) % 3], 0.8), x, G + 0.5, z, 0.26, 0.5);
      });
      if (shop.light) g.slab(soft(shop.light, 0.45), 0, Y + 0.5, 0.07, W - 1.2, 1.9, 0.02);
    }
    if (shop.awning) {
      const cloth = paint(shop.awning, 0.9);
      c.slab(cloth, 0, Y + 2.72, 0.78, W - 0.3, 0.05, 1.5, 0, 0.2);
      c.slab(cloth, 0, Y + 2.38, 1.5, W - 0.3, 0.22, 0.03);
    }
    c.box(paint(shop.sign, 0.6), 0, Y + 3.05, 0.14, W - 0.5, 0.74, 0.14);
    if (shop.lit) g.slab(soft(shop.light, 0.8), 0, Y + 3.1, 0.23, W - 0.7, 0.62, 0.02);
    // upstairs: two windows with shutters, the cooler under one of them, somebody at home in every other house
    for (const s of [-1, 1]) {
      c.slab(TINTED, s * 1.05, Y + 4.25, 0.02, 1.0, 1.45, 0.05);
      for (const e of [-1, 1]) c.slab(paint(shop.awning ?? "#7d8f86", 0.9), s * 1.05 + e * 0.62, Y + 4.25, 0.05, 0.22, 1.45, 0.04);
      if ((k + (s > 0)) % 2) g.slab(soft(WARM, 0.55), s * 1.05, Y + 4.3, 0.06, 0.9, 1.35, 0.02);
    }
    c.box(WHITE, k % 2 ? 1.05 : -1.05, Y + 3.3 + 0.75, 0.24, 0.8, 0.3, 0.3);
    // on the roof: the water tank, pots, washing on a line
    c.cyl(GALVANISED, -1.1, top, -2.4, 0.5, 0.5, { seg: 4, ry: Math.PI / 4 });
    c.cyl(k % 2 ? GALVANISED : TANK, -1.1, top + 0.5, -2.4, 0.55, 1.2, { seg: 10 });
    lumpy(c, GLOSSY, 1.3, top + 0.4, -0.9, 0.42);
    c.cyl(paint("#b4623f", 0.9), 1.3, top, -0.9, 0.26, 0.3, { seg: 8, top: 1.2 });
    if (k % 2 === 0) {
      for (const x of [-1.6, 1.6]) c.cyl(IRON, x, top, -5.2, 0.03, 1.7, { seg: 5 });
      c.rod(IRON, [-1.6, top + 1.65, -5.2], [1.6, top + 1.65, -5.2], 0.012, { seg: 4 });
      [[-1.1, "#e8e6df"], [-0.45, "#d8452f"], [0.2, "#2f7fc0"], [0.9, "#e9b93a"]].forEach(([x, colour]) => c.slab(paint(colour, 0.95), x, top + 0.95, -5.2, 0.5, 0.68, 0.02));
    }
  };
  for (let k = 0; k < SHOPS.length; k++) at(SOI.x1, FORECOURT + (k + 0.5) * UNIT, -Math.PI / 2, (c, g) => shophouse(c, g, k));
  // the corner shop's other front, on the main road
  {
    const z = FORECOURT - 0.03, x0 = SOI.x1 + 0.5, x1 = PLATE.x1 - 0.4, mx = (x0 + x1) / 2;
    b.slab(PANE, mx, P + 0.15, z, x1 - x0, 2.5, 0.06);
    b.box(paint(SHOPS[0].sign, 0.6), mx, Y + 3.05, z - 0.08, x1 - x0, 0.74, 0.14);
    glow.slab(soft(SHOPS[0].light), mx, P + 0.25, z - 0.05, x1 - x0 - 0.4, 2.2, 0.02);
    glow.slab(soft(SHOPS[0].light, 0.8), mx, Y + 3.1, z - 0.17, x1 - x0 - 0.2, 0.62, 0.02);
    pools.push([mx, z - 1.6, 4.2], [SOI.x1 - 1.4, FORECOURT + UNIT / 2, 4]);
  }
  // Cables: concrete poles down the soi's west side with a bundle slung from each to the next,
  // a transformer on one, and a line across to every other house.
  {
    const x = SOI.x0 + 0.35, poles = [-15.5, -3, 9.5, 22];
    poles.forEach((z, k) => {
      b.slab(POLE, x, Y, z, 0.24, 8.4, 0.24);
      b.slab(IRON, x, Y + 7.4, z, 1.5, 0.08, 0.08);
      b.slab(IRON, x, Y + 6.5, z, 1.1, 0.08, 0.08);
      if (k === 1) b.box(GALVANISED, x + 0.5, Y + 5.2, z, 0.6, 0.9, 0.5);
      glow.slab(WARM, x + 1.3, Y + 6.1, z, 0.5, 0.04, 0.2); // a lamp on an arm
      b.rod(IRON, [x, Y + 6.2, z], [x + 1.3, Y + 6.2, z], 0.03, { seg: 4 });
      pools.push([x + 1.6, z, 6]);
      if (k === poles.length - 1) return;
      const next = poles[k + 1], mid = (z + next) / 2;
      [[-0.7, 7.44, 0.5, 0.012], [0.7, 7.44, 0.46, 0.012], [-0.5, 6.54, 0.62, 0.02], [0, 6.5, 0.8, 0.035], [0.12, 6.36, 0.95, 0.05], [0.5, 6.54, 0.7, 0.02], [0.3, 6.1, 1.15, 0.028]].forEach(([dx, up, sag, r]) => {
        b.rod(BLACK, [x + dx, Y + up, z], [x + dx, Y + up - sag, mid], r, { seg: 4 });
        b.rod(BLACK, [x + dx, Y + up - sag, mid], [x + dx, Y + up, next], r, { seg: 4 });
      });
      lumpy(b, BLACK, x + 0.1, Y + 6.3, z + 0.5, 0.2, 0.7); // the coil of spare cable every pole has
    });
    for (let k = 0; k < SHOPS.length; k += 2) {
      const z = FORECOURT + (k + 0.5) * UNIT, from = poles.reduce((a, c) => (Math.abs(c - z) < Math.abs(a - z) ? c : a));
      b.rod(BLACK, [x, Y + 6.4, from], [SOI.x1, Y + 5.9, z], 0.015, { seg: 4 });
    }
  }
  // motorcycle taxis wait at the soi's mouth, under a parasol of their own; a tuk-tuk stands further in
  for (let k = 0; k < 4; k++) b.in(SOI.x0 + 1.0, -15.6 + k * 0.85, Math.PI / 2 + rnd.range(-0.12, 0.12), (c) => scooter(c, SCOOTERS[(k + 3) % SCOOTERS.length], { y: G, ...SCOOTER_EXTRAS[(k + 5) % SCOOTER_EXTRAS.length] }));
  b.cyl(STEEL, SOI.x0 + 0.5, G, -17, 0.03, 2.3, { seg: 6 });
  b.cyl(paint("#f08a2c", 0.85), SOI.x0 + 0.5, G + 2.1, -17, 1.2, 0.36, { seg: 8, top: 0.04 });
  b.in(SOI.x1 - 1.2, 3.5, Math.PI, (c) => tuktuk(c, G));
  // the yard behind the shophouses: stalls under parasols, folding tables, lights on a line, a rain tree
  {
    const y = Y + 0.05;
    cart(27.2, 13.4, 0, y, PARASOLS[4]);
    cart(32.4, 13.2, 0, y, PARASOLS[1]);
    for (const [x, z, n] of [[26.4, 18.2, 0], [30.2, 19, 1], [33.6, 17.4, 2]]) {
      b.box(STEEL, x, y + 0.68, z, 1.3, 0.04, 0.75);
      for (const sx of [-0.55, 0.55]) for (const sz of [-0.3, 0.3]) b.cyl(IRON, x + sx, y, z + sz, 0.018, 0.68, { seg: 4 });
      for (const [sx, sz] of [[-0.4, -0.65], [0.4, -0.65], [-0.4, 0.65], [0.4, 0.65]]) b.cyl(STOOLS[n], x + sx, y, z + sz, 0.17, 0.42, { seg: 7, top: 0.82 });
    }
    rainTree(33, 21.6, y, 5.4, 3.2);
    const posts = [[24.4, 11.6], [35.2, 11.6], [35.2, 16.4], [24.4, 20.8]];
    posts.forEach(([x, z], k) => {
      b.cyl(IRON, x, y, z, 0.035, 3.1, { seg: 5 });
      const [nx, nz] = posts[(k + 1) % posts.length];
      b.rod(BLACK, [x, y + 3.05, z], [nx, y + 3.05, nz], 0.012, { seg: 4 });
      const count = Math.round(Math.hypot(nx - x, nz - z) / 1.2);
      for (let n = 1; n < count; n++) glow.cyl(BULB, x + ((nx - x) * n) / count, y + 2.92, z + ((nz - z) * n) / count, 0.06, 0.1, { seg: 5 });
    });
    pools.push([29.8, 15.6, 7.5]);
  }

  // --- overhead: the Skytrain, and the walkway under it ---------------------------------------------
  // All of it is one group of meshes of its own, so that it can be taken away while the view
  // looks from behind it (`watch` below): it stands higher than the office and would be all one saw.
  const overhead = new THREE.Group();
  group.add(overhead);
  const rail = new Batch({ edge: 0 }), lights = new Batch({ edge: 0 });
  for (const x of PIERS) {
    rail.box(CONCRETE, x, Y, ROAD.rail, 1.7, SOFFIT - 1.1, 1.9);
    rail.box(CONCRETE, x, Y + SOFFIT - 1.1, ROAD.rail, 2.2, 0.5, 4.6); // the pier's head, wider towards the top
    rail.box(CONCRETE, x, Y + SOFFIT - 0.6, ROAD.rail, 2.6, 0.6, 8.2);
  }
  rail.box(CONCRETE, midX, Y + SOFFIT, ROAD.rail, wide, TRACK - SOFFIT, 6.2); // the girder, and the deck that reaches out either side
  rail.box(CONCRETE, midX, Y + TRACK - 0.36, ROAD.rail, wide, 0.36, 9);
  for (const side of [-1, 1]) {
    rail.box(CONCRETE, midX, Y + TRACK, ROAD.rail + side * 4.4, wide, 0.95, 0.2);
    for (const gauge of [-0.72, 0.72]) rail.slab(STEEL, midX, Y + TRACK, ROAD.rail + side * 2.1 + gauge, wide, 0.12, 0.07);
    rail.slab(paint("#d9c23a", 0.7), midX, Y + TRACK + 0.1, ROAD.rail + side * 3.45, wide, 0.1, 0.12); // the rail the current comes from, under its cover
  }
  rail.box(CONCRETE, midX, Y + TRACK, ROAD.rail, wide, 0.3, 0.5);
  // The walkway: a deck on posts of its own, rails of steel and glass, a roof on thin posts, and
  // troughs of bougainvillea along both edges. It goes round the piers.
  {
    const deck = Y + WALK_UP, half = 2.4;
    rail.box(paint("#d9d5cb", 0.8), midX, deck - 0.3, ROAD.rail, wide, 0.3, half * 2);
    for (const x of [-34.5, -12, 12, 34.5]) rail.box(CONCRETE, x, Y, ROAD.rail, 0.7, WALK_UP - 0.3, 0.9);
    for (const side of [-1, 1]) {
      const z = ROAD.rail + side * (half - 0.06);
      // (the south rail is open where the bridge leaves: x from -27 to -24.5, as BRIDGE below has it)
      for (const [from, to] of side > 0 ? [[PLATE.x0, -27], [-24.5, PLATE.x1]] : [[PLATE.x0, PLATE.x1]]) {
        rail.slab(PANE, (from + to) / 2, deck + 0.1, z, to - from, 0.9, 0.03);
        rail.slab(STEEL, (from + to) / 2, deck + 1.05, z, to - from, 0.06, 0.08);
      }
      for (let x = PLATE.x0 + 3; x < PLATE.x1; x += 6) rail.cyl(STEEL, x, deck, z, 0.045, 2.7, { seg: 6 });
      rail.slab(CONCRETE, midX, deck - 0.2, ROAD.rail + side * (half + 0.2), wide, 0.34, 0.4); // the trough
      for (let x = PLATE.x0 + 1.5; x < PLATE.x1 - 4; x += 9) {
        const from = x + (side > 0 ? 0 : 4.5);
        bougainvillea(rail, from, ROAD.rail + side * (half + 0.24), from + 3.2, ROAD.rail + side * (half + 0.24), deck + 0.06, 0.34);
      }
    }
    rail.box(WHITE, midX, deck + 2.7, ROAD.rail, wide, 0.1, half * 2 + 0.3);
    for (let x = PLATE.x0 + 3; x < PLATE.x1; x += 6) lights.slab("#fff0cf", x, deck + 2.66, ROAD.rail, 1.6, 0.02, 0.2);
    for (const side of [-1, 1]) lights.slab("#ffd9a0", midX, deck + 2.6, ROAD.rail + side * (half + 0.16), wide, 0.05, 0.02); // a line of light along the roof's edge
    // the bridge across the lanes that head west, and the stair down to the pavement
    const BRIDGE = { x0: -27, x1: -24.5, z0: ROAD.rail + half, z1: ROAD.z1 + 1.8 }, bx = (BRIDGE.x0 + BRIDGE.x1) / 2, bz = (BRIDGE.z0 + BRIDGE.z1) / 2, long = BRIDGE.z1 - BRIDGE.z0;
    rail.box(paint("#d9d5cb", 0.8), bx, deck - 0.3, bz, BRIDGE.x1 - BRIDGE.x0, 0.3, long);
    rail.box(WHITE, bx, deck + 2.7, bz, BRIDGE.x1 - BRIDGE.x0 + 0.3, 0.1, long);
    lights.slab("#fff0cf", bx, deck + 2.66, bz, 0.2, 0.02, long - 2);
    for (const x of [BRIDGE.x0, BRIDGE.x1]) {
      const open = x === BRIDGE.x1 ? 1.7 : 0; // the east rail stops where the stair leaves
      rail.slab(PANE, x, deck + 0.1, bz - open / 2, 0.03, 0.9, long - open);
      rail.slab(STEEL, x, deck + 1.05, bz - open / 2, 0.08, 0.06, long - open);
      for (const z of [BRIDGE.z0 + 0.2, bz, BRIDGE.z1 - 0.1]) rail.cyl(STEEL, x, deck, z, 0.045, 2.7, { seg: 6 });
      rail.box(CONCRETE, x + (x === BRIDGE.x0 ? 0.35 : -0.35), Y, ROAD.z1 + 0.75, 0.5, WALK_UP - 0.3, 0.5);
    }
    rail.slab(STEEL, bx, deck + 1.05, BRIDGE.z1, BRIDGE.x1 - BRIDGE.x0, 0.06, 0.08);
    rail.slab(PANE, bx, deck + 0.1, BRIDGE.z1, BRIDGE.x1 - BRIDGE.x0, 0.9, 0.03);
    const STEPS = 30, going = 0.3, rise = (WALK_UP - KERB_UP) / STEPS, sz = BRIDGE.z1 - 0.85, foot = BRIDGE.x1 + STEPS * going;
    for (let k = 0; k < STEPS; k++) rail.slab(CONCRETE, BRIDGE.x1 + (k + 0.5) * going, deck - (k + 1) * rise - 0.22, sz, going + 0.02, 0.22 + rise, 1.6);
    for (const side of [-1, 1]) {
      rail.rod(STEEL, [BRIDGE.x1, deck + 1.05, sz + side * 0.8], [foot, P + 1.05, sz + side * 0.8], 0.035);
      for (const t of [0.02, 0.34, 0.67, 1]) {
        const x = BRIDGE.x1 + (foot - BRIDGE.x1) * t, y = deck + (P - deck) * t;
        rail.cyl(STEEL, x, y, sz + side * 0.8, 0.03, 1.05, { seg: 5 });
      }
    }
    rail.box(CONCRETE, BRIDGE.x1 + 4.4, Y, sz, 0.4, WALK_UP - 4.4 / going * rise - 0.5, 0.9);
    pools.push([foot + 0.6, sz, 3.2]);
  }
  overhead.add(rail.mesh(paintwork));
  const overheadLights = lights.mesh(shine, { cast: false, receive: false });
  overhead.add(overheadLights);
  lit.push(overheadLights);

  // The train: eight lengths, each a little node of its own that is drawn while any of it is
  // over the tile, and cut off at the tile's edge (`moved`). One train; it goes east on the north track and comes back
  // west on the south one (the Skytrain keeps to the left as the road does).
  const train = { lengths: [], x: 0, dir: -1, wait: 5, half: (SEGMENTS * SEGMENT) / 2 };
  {
    const body = new Batch({ edge: 0 }), windows = new Batch({ edge: 0 });
    trainLength(body, windows);
    const shape = body.mesh(moved, { cast: false }), panes = windows.mesh(shine, { cast: false, receive: false });
    for (let k = 0; k < SEGMENTS; k++) {
      const node = new THREE.Group(), glass = k ? new THREE.Mesh(panes.geometry, shine) : panes;
      node.add(k ? new THREE.Mesh(shape.geometry, moved) : shape, glass);
      for (const mesh of node.children) { mesh.matrixAutoUpdate = false; mesh.receiveShadow = mesh !== glass; } // (as the cars take the sun's shadow: one program for both)
      node.visible = false;
      overhead.add(node);
      lit.push(glass);
      train.lengths.push({ node, off: (k - (SEGMENTS - 1) / 2) * SEGMENT });
    }
  }
  const runTrain = (dt) => {
    if (train.wait > 0) {
      train.wait -= dt;
      if (train.wait > 0) return;
      train.dir = -train.dir;
      train.x = -train.dir * (PLATE.x1 + train.half);
    }
    train.x += train.dir * TRAIN_SPEED * dt;
    const z = ROAD.rail - train.dir * 2.1;
    for (const { node, off } of train.lengths) {
      const x = train.x + off;
      node.visible = x + SEGMENT / 2 > PLATE.x0 && x - SEGMENT / 2 < PLATE.x1;
      if (node.visible) node.position.set(x, Y + TRACK + 0.12, z);
    }
    if (train.x * train.dir > PLATE.x1 + train.half) train.wait = 35 + Math.random() * 55;
  };

  // --- what drives ---------------------------------------------------------------------------------
  // The cars every place has, and a bus of this one's own, moved as everywhere
  // (web/office/outdoors/drive.js), each along its lane from one edge of the tile to the
  // other. Everybody in a lane keeps that lane's speed, so nobody catches anybody up, and
  // nobody sets off on the heels of the one before. A car takes the sun's shadow, which is
  // kept: under a rain tree or the viaduct it is in the shade as the road is.
  const cars = driving(group, { y: G, plate: "us", within: [PLATE.x0, PLATE.z0, PLATE.x1, PLATE.z1], edge: atEdge });
  materials.push(cars.material);
  TRAFFIC.forEach(([what, colour, lane, taxi = false, has = {}], k) => {
    const { z, dir, speed } = LANES[lane], half = (what === "bus" ? BUS : MAKES[what]).half, far = PLATE.x1 + 2 * half; // its rear axle begins and ends where all of it is past the edge
    cars.add({
      ...(what === "bus" ? { own: { name: "bus", is: BUS, draw: bus, axle: busAxle }, sway: 0.5 } : { make: what, colour, has: { ...has, taxi } }),
      speed, route: [[-dir * far, z], [dir * far, z]], weave: 0.11, pause: [2, 12], gap: speed * 3.4,
      // every other one is on the tile when Hotdesk opens; the rest come along
      ...(k % 2 === 0 ? { at: 2 * half + 8 + ((k * 23) % 50) } : { wait: 1.5 + k * 1.3 }),
    });
  });

  // --- who is out ---------------------------------------------------------------------------------
  // People on both pavements and down the soi, from one edge of the tile to another; whoever
  // sells, waits or eats; and people on the walkway, who belong to what is overhead
  // (web/office/outdoors/passerby.js).
  const afoot = passersby(group, { y: P, winter: false }), above = passersby(overhead, { y: Y + WALK_UP, winter: false });
  materials.push(afoot.material, above.material);
  const W = PLATE.x0 + 0.4, E = PLATE.x1 - 0.4;
  // Each direction has a side of its own. On the tower's pavement whoever goes west passes under the bus
  // shelter's roof and whoever goes east in front of its posts; on the far one the two lines fit between
  // the lamps and the trees.
  const walkers = [
    { seed: "ploenchit: 1", route: [[W, -19.8], [E, -19.8]], at: 20, pause: [3, 12] },
    { seed: "ploenchit: 2", brings: "coffee", route: [[E, -18.5], [W, -18.5]], at: 46, pause: [4, 14] },
    { seed: "ploenchit: 3", route: [[E, -18.6], [W, -18.6]], at: 8, pause: [5, 18] },
    { seed: "ploenchit: 4", brings: "pack", route: [[W, -19.7], [E, -19.7]], at: 52, pause: [6, 20] },
    { seed: "ploenchit: 5", brings: "dog", route: [[W, -20.15], [E, -20.15]], at: null, pause: [10, 30] },
    { seed: "ploenchit: 6", route: [[W, -43.6], [E, -43.6]], at: 30, pause: [6, 20] },
    { seed: "ploenchit: 7", route: [[E, -43.05], [W, -43.05]], at: 12, pause: [6, 24] },
    // down the soi, and from the car park out to the main road
    { seed: "soi: 1", route: [[20.2, PLATE.z1 - 0.4], [20.2, -18.55], [W, -18.55]], at: 14, pause: [8, 24] },
    { seed: "soi: 2", brings: "coffee", route: [[E, -18.55], [22.3, -18.55], [22.3, -6], [21.4, -2], [21.4, PLATE.z1 - 0.4]], at: 40, pause: [8, 30] },
  ].map((spec) => afoot.add({ kind: "walk", ...spec }).mesh);
  /** How high the ground is that somebody on foot is on: the soi and everything behind the tower are not raised. */
  const underfoot = (x, z) => (z > ROAD.z0 && ((x > SOI.x0 && x < SOI.x1) || z > BACK) ? ROAD_UP : KERB_UP);
  const stay = (kind, seed, x, z, facing, y = P, more = {}) => { afoot.add({ kind, seed, at: [x, z], facing, ...more }).mesh.position.y = y; };
  stay("stand", "cart: 1", 14.6, -15.5, Math.PI); // who sells, behind each cart
  stay("stand", "cart: 2", -13.6, -15.6, Math.PI);
  stay("stand", "cart: 3", 13.4, -17.5, 0.4, P, { brings: null }); // and who buys
  stay("stand", "win: 1", SOI.x0 + 0.5, -16.6, 1.3, G, { brings: null }); // two riders wait for a fare
  stay("stand", "win: 2", SOI.x0 + 1.9, -17.4, -2.4, G, { brings: "coffee" });
  stay("sit", "bus: 1", 27.6, -17.95, Math.PI, P, { seat: 0.48 });
  stay("stand", "bus: 2", 30.2, -20.95, -2.6, P); // by the kerb, out of the way of whoever walks through under the roof
  stay("stand", "guard", 16.9, 21.1, -Math.PI / 2, G, { brings: null });
  stay("stand", "yard: 1", 27.2, 12.7, 0, Y + 0.05, { brings: null });
  stay("stand", "yard: 2", 32.4, 12.5, 0, Y + 0.05, { brings: null });
  stay("sit", "yard: 3", 26.0, 18.85, Math.PI, Y + 0.05, { seat: 0.42 });
  stay("sit", "yard: 4", 30.6, 18.35, 0, Y + 0.05, { seat: 0.42 });
  stay("sit", "tuk-tuk", SOI.x1 - 1.2, 3.22, Math.PI, G, { seat: 0.7, brings: null }); // its driver, waiting
  above.add({ kind: "walk", seed: "walkway: 1", route: [[W, ROAD.rail + 1.5], [E, ROAD.rail + 1.5]], at: 30, pause: [4, 16] });
  above.add({ kind: "walk", seed: "walkway: 2", brings: "coffee", route: [[E, ROAD.rail - 1.5], [W, ROAD.rail - 1.5]], at: 10, pause: [4, 20] });
  above.add({ kind: "walk", seed: "walkway: 3", route: [[E, ROAD.rail - 1.6], [-25.7, ROAD.rail - 1.4], [-25.7, ROAD.z1 + 0.6]], at: null, pause: [10, 30] });

  // the rain: none of it falls where a building stands (web/office/weather.js)
  const falling = buildPrecipitation(group, Y, [
    ...footprint(ROOMS), [PLATE.x0, FORECOURT, NEIGHBOUR, 8], [SOI.x1, FORECOURT, PLATE.x1, FORECOURT + SHOPS.length * UNIT],
  ]);

  materials.push(...laid.done());
  lamplight.lay(pools, { y: Y, colour: WARM }); // every surface out here reads the lamps' light from it (surface.js)
  for (const mesh of lit) mesh.visible = false;

  return {
    materials, reach: REACH,
    /** Once a frame: what is overhead is there while the view looks from the building's side of it. */
    watch(camera) { overhead.visible = camera.position.z > ROAD.rail + 6; },
    /** 0 by day, 1 when it is dark: headlamps, the train's windows and the walkway's lights come on. */
    setNight(night) {
      shine.opacity = night;
      cars.setNight(night);
      for (const mesh of lit) mesh.visible = night > 0.02;
      afoot.setNight(night);
      above.setNight(night);
      falling.setNight(night);
    },
    setWeather(next) { falling.set(next); },
    tick(dt) {
      cars.tick(dt);
      runTrain(dt);
      afoot.tick(dt);
      above.tick(dt);
      for (const mesh of walkers) if (mesh.visible) mesh.position.y = Y + underfoot(mesh.position.x, mesh.position.z);
      falling.tick(dt);
    },
  };
}
