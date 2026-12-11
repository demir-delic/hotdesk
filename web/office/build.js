// Turns a place into a three.js scene: floors, walls, glazing, furniture, the world outside,
// plus the things the simulation needs (seats, desks, a walking grid). Which place it is, is
// not known here: `buildOffice(place)` is handed one of web/places/ and builds what it says.
//
// What it reads of a place (web/places/starter/ is the one to copy from):
//
//   layout        PX_PER_M, ORIGIN, PLAN_SIZE    the plan's pixels, and which of them is the middle of the world
//                 WALLS [x, y, w, h]             thick walls;  PAINT [{ color, rects }]  which of them are painted
//                 ROOMS { id, title, floor, rects, code? }   ZONES { id, title, rect }
//                 PARTITIONS { kind: "window" | "glass" | "door", s: [x0, y0, x1, y1], glass? }   a door that is
//                                                `glass` is a glass leaf, with a fixed pane either side where the
//                                                opening is wider than a leaf. Where a wall stands, a partition
//                                                that runs into it ends at its face: nothing is drawn through a wall
//                 LIFTS { core, door, car, wait }, LIFT_SHAFTS { core: rect }   at least one lift
//                 DESK_DOTS [x, y], DESK_SIZE, DESK_CLUSTER_ORDER, BLOCKED_DESKS, DESKS, DEFAULT_MY_DESK
//                 FURNITURE { type, … }          SPOTS { coffee, window, printer, wc, badge, game, photo }
//                 GO { id, title, spots | room | game }   where somebody can be sent, in the place's words (sim.js, `goes`)
//                 VIEWS { team, floor }          STOREY   TEAM_ROOMS   MEETING_ROOMS   LOUNGES
//   calendar      (date) => what is on that day; handed on as `season`
//   posters       { name: (ctx, w, h) => … }     decals { name: (ctx, w, h, season) => … }
//   builders      { kind: (kit, item) => … }     onDesks(b, { season, top })
//   surroundings  (group, { solid, glow, groundY, season }) => { materials, setNight, tick, setWeather, watch, reach, inside }
//                     (`inside()`: where people of the place's own are indoors, [{ x, z }, …]: their rooms are lit after dark)
//                 `reach` is the edge of the world, { x: [from, to], z: [from, to], round } in metres: the part the
//                 grounds have dressed, with corners rounded by `round`. The view cannot be moved to look at
//                 anything past it (main.js); without one it is the floor and 25 m round it
//   phrases       the words on boards, screens and the certificate (signs.js)
//
// A place may leave out anything but the plan, a room to walk in and a lift: without a `badge`
// queue people who must log in wait at your desk, without a frame there is no employee of the
// month, without racks the shells that have no desk are only in the roster, without somewhere
// to play (SPOTS.game, two ends for each `kit.game`) nobody plays, and so on.
//
// Furniture. An item of FURNITURE is built by the kind its `type` names: one every office has
// (web/office/furniture/, a file per sort of thing), else one of the place's own
// (`place.builders[type]`). Either is `kind(kit, item)`. An item says where it is as `at` (a
// point), `rect` or `center` and `radius`, and which way it looks as `facing`: "n", "e", "s",
// "w", or a compass bearing in degrees for what stands free at any angle. The first two places
// write the same in short (`t`, `p`, `r`, `c`, `rad`, `f`, and `rot` in radians), which is what
// the kinds read: plan.js, `itemsOf`, gives every item both. The kit:
//
//   b                 the lit batch (geo.js): b.box, b.cyl, b.ball, b.in(x, z, ry, fn), b.world(x, z)
//   glow              the unlit one: screens, bulbs, flames.  lit(b, fn) adds to it in the frame `b` is in
//   glass, frost      the see-through ones.  outside, outsideGlow: below the floor and out of doors
//   wx, wz, wlen      plan pixels to metres.  rect(r), oriented(r, f): a plan rect in metres.  FACING
//   C                 the office's palette.  WALL_H, groundY
//   seat({ role, room, x, z, rot, h })    somewhere to sit: role "meeting", "lounge" or "booth"
//   block(R, grow), blockAt(x, z, r)      what people walk round. A kind of the place's own that
//                     stands on nothing and hangs flat on a wall says so instead, for the audit of
//                     the plan: builders.<kind>.hung = (item) => ({ wide, low, high }), in metres
//   pools             push { x, y, z, r, color, on } for a pool of lamp light on the floor
//   extras            push a mesh that carries its own texture: it is added, shadowed and disposed of with the office
//   marks             what the live scenery hangs on. A sign that can be shut sets
//                     marks.notice = { material, open: texture, closed: () => texture }
//                     The place's sign for the day's bill (what each of the people has cost, the
//                     sum, how much of the limits is used) sets marks.bill = { sheet, paint }:
//                     `sheet` is a Sheet (signs.js) on whatever meshes the kind has put up, made
//                     here and now, and `paint(ctx, w, h, bill)` draws the bill on it in the
//                     place's own words, again and again while Hotdesk runs (live.js, setBill,
//                     says what a bill is; null while nothing is known). Without one, no bill
//   season            what place.calendar said.  rnd: dice seeded from the item.  place
//   hang(art)         the drawing of a poster, noted as hung.  boardMaterial: the team boards' face
//   stairwell(r), flight     the opening in the floor of a staircase, and how far a flight goes down
//   prop(draw)        a thing that is picked up and moved about while Hotdesk runs: `draw(b)`
//                     draws it in a batch of its own, round its own origin, and what comes back is
//                     its mesh, for the kind to put where it lies. What a hand is to hold has its
//                     origin where it is gripped, stands up along +y and faces +z
//   game(rules)       something two play at who have nothing to do, at the next two of the layout's
//                     SPOTS.game, where they stand:
//                       held    [thing, thing]: what each has in the right hand meanwhile (props;
//                               the first is for whoever stands at the first of the two spots)
//                       tick    (dt, here, last) => [{ swing, side }, { swing, side }], once a
//                               frame while anybody is there to play; `here` is [bool, bool], who
//                               has got to their end. It moves what goes to and fro, and says of
//                               each how far they are into a stroke (-1 drawn back, 0 at the
//                               ready, 1 at the hit) and on which side of the body it is played
//                               (1 the right hand's own, -1 across). `last`: time is up; it may
//                               finish what is in the air, and answers nothing when it has
//                       rest    () => …, when it is over: whatever it moved is put back. What was
//                               held is back where the kind had put it before this is called
import * as THREE from "three";
import { KINDS } from "./furniture/index.js";
import { officeChair } from "./furniture/seating.js";
import { Batch, paint, seeded } from "./geo.js";
import { settled } from "./outdoors/passerby.js";
import { buildLive } from "./live.js";
import { Nav } from "./nav.js";
import { C } from "./palette.js";
import { FACING, itemsOf, minus, planScale } from "./plan.js";
import { today } from "./seasons.js";
import { MOVING, glazing, lamplight, painted, roomlight, surface } from "./surface.js";
import * as tex from "./textures.js";
import { wordsOf } from "./words.js";

/** Walls are cut off at this height so the rooms can be seen into from above. */
export const WALL_H = 1.3;
/** How far a skirting board stands out from its wall, in metres. */
const SKIRTING = 0.012;
/** How thick the lobby wall is that the lift doors slide into, in metres. */
const LIFT_WALL = 10 / 36;
/**
 * A lift shaft: how thick its lining is and how far a guide rail stands out of it, how much air
 * the car has round it, and how many bands the lining takes to go dark on the way down. Metres.
 */
const SHAFT = { lining: 0.012, rail: 0.016, gap: 0.02, bands: 6 };
/** How much of someone standing in a lift car has to be below what is seen of the shaft before they are out of sight, in metres. */
const HEADROOM = 1.8;

const WALKABLE = new Set(["carpet", "corridor", "oak", "tile"]);
const WEATHER = new Set(["clear", "cloudy", "rain", "snow", "fog"]);
/** How many times brighter than a white sheet in good light whatever gives light is drawn: a bulb, a screen, a lamp on a panel. */
const GLOW = 2.4;
/**
 * How rough a floor is whose finish does not say so itself. Most do: textures.js gives a floor
 * a picture of how rough each spot is, and with it the roughest it gets (`rough`), which
 * replaces the number here. Carpet has no such picture and is as dull as anything gets.
 */
const FLOOR_ROUGH = { carpet: 1 };
const FLOOR_LEVEL = { carpet: 0, closed: 0.002, stairs: 0.003, corridor: 0.004, tile: 0.005, oak: 0.006, lift: 0.007 };

/** How far out the view may look when the grounds do not say: this many metres round the floor. */
const REACH = 25;
/** A place's `reach` with its ends the right way round, or the floor (`x` and `z`, from and to in metres) and REACH round it. */
function reachOf(given, x, z) {
  const span = ([a, b], more) => [Math.min(a, b) - more, Math.max(a, b) + more];
  if (!given) return { x: span(x, REACH), z: span(z, REACH), round: REACH };
  return { x: span(given.x, 0), z: span(given.z, 0), round: Math.max(0, given.round ?? 0) };
}
/**
 * @param place one of web/places/, loaded (`loadPlace` in web/places/index.js)
 * @returns the office: its scene `group`, what the people need (`nav`, `seats`, `desks`, `spots`, `zones`,
 *   `teamRooms`, `meetingRooms`, `lounges`, `myDeskDefault`), the camera homes (`views`), the place itself,
 *   everything that follows the agents (live.js), and `dispose()` for when the office moves somewhere else
 */
export function buildOffice(place) {
  const steps = officeSteps(place);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
/**
 * The same, a step at a time: a generator that stops (`yield`) between one wall, desk or piece
 * of furniture and the next and between the parts of the work, and returns the office at
 * the end. A journey builds the place it goes to while the flight is drawn, a few ms of
 * this to a frame (main.js, `travel`): in one go it is a third of a second in which the
 * picture stands. Nothing of the page's is changed before the last step but the lamps'
 * light out of doors (`lamplight`), which no flight is drawn in.
 */
export function* officeSteps(place) {
  const layout = place.layout;
  const {
    LIFTS = [], LIFT_SHAFTS = {}, PAINT = [], PARTITIONS = [], PLAN_SIZE, PX_PER_M, ROOMS = [], SPOTS = {}, VIEWS = {},
    WALLS = [], ZONES = [],
  } = layout;
  const FURNITURE = itemsOf(layout.FURNITURE); // each with the names the kinds read (plan.js)
  if (!LIFTS.length) throw new Error(`${place.title} has no lift, and people come and go by one (LIFTS in its layout.js).`);
  const { wx, wz, wlen } = planScale(layout);
  /** How far below the office floor the ground is. */
  const GROUND_Y = -(layout.STOREY ?? 3.6);
  /** A flight of stairs takes you half a storey, to the landing where it turns. */
  const FLIGHT = -GROUND_Y / 2;
  /**
   * A lift car goes down a storey, to just above the ground. Its shaft is seen as far down as
   * leaves whoever stands in the car out of sight when it is there: below that it is dark.
   */
  const SINK = Math.max(HEADROOM + 0.6, -GROUND_Y - 0.05), PIT = SINK - HEADROOM;
  /** A plan rect [x0, y0, x1, y1] in world metres. */
  const rect = ([x0, y0, x1, y1]) => {
    const a = wx(x0), b = wx(x1), c = wz(y0), d = wz(y1);
    return { x0: a, x1: b, z0: c, z1: d, cx: (a + b) / 2, cz: (c + d) / 2, w: b - a, d: d - c };
  };
  /**
   * The opening in the floor of a staircase `r` (a plan rect): its south half, where the flight
   * that goes down is. The flights lie side by side with a hand's width between them.
   */
  const stairwell = ([x0, y0, x1, y1]) => [x0, (y0 + y1) / 2 + 0.1 * PX_PER_M, x1, y1];
  /** A plan rect for something that faces `f`: centre, heading, width across and depth along it. */
  const oriented = (r, f) => {
    const R = rect(r);
    const sideways = f === "e" || f === "w";
    return { cx: R.cx, cz: R.cz, ry: FACING[f], w: sideways ? R.d : R.w, d: sideways ? R.w : R.d, R };
  };

  const group = new THREE.Group();
  const solid = new Batch(); // lit, coloured per vertex
  const glow = new Batch({ edge: 0 }); // unlit: screens, bulbs, indicator lights
  const glass = new Batch({ edge: 0 });
  const frost = new Batch({ edge: 0 });
  const outside = new Batch({ edge: 0 }); // the building below the floor and the grounds: dimmed at night
  const outsideGlow = new Batch({ edge: 0 }); // lights out there that only show after dark
  const seats = [];
  const obstacles = [];
  const pools = []; // { x, y, z, r, color } pools of lamp light
  const extras = []; // meshes that carry their own texture
  const lightproof = { walls: [], sheets: [] }; // what stops a room's light, in metres: [x0, z0, x1, z1], and [ax, az, bx, bz] for a door's leaf (surface.js, `roomlight`)
  const now = place.calendar?.(today()) ?? { month: today().getMonth() }; // what the place's calendar says is on today
  // Places noted while the furniture goes in, for what follows the agents (live.js) to hang on.
  const marks = { screens: [], racks: [], decals: [], lifts: [], boards: null, frame: null, notice: null, closet: null, season: now };

  const nav = new Nav(wx(0), wz(0), wx(PLAN_SIZE[0]), wz(PLAN_SIZE[1]));
  const block = (R, grow = 0) => obstacles.push([R.x0 - grow, R.z0 - grow, R.x1 + grow, R.z1 + grow]);
  const blockAt = (x, z, r) => obstacles.push([x - r, z - r, x + r, z + r]);
  const seat = (s) => seats.push({ id: `s${seats.length}`, h: 0.46, ...s });
  /** Adds to the glow batch in the frame `b` is currently in. */
  const lit = (b, fn) => {
    const w = b.world(0, 0);
    glow.in(w.x, w.z, w.ry, fn);
  };

  yield "floors, and the building below them";
  // --- floors, and the building below them -----------------------------------------
  // Where a staircase goes down, and where a lift car runs, there is no floor and nothing of
  // the storey below in the way.
  const floorTex = tex.floorTextures();
  const floorGeo = {};
  const lined = SHAFT.lining * PX_PER_M; // a shaft is cut wider than its car's rectangle by the lining that goes into it
  const shafts = LIFTS.map(({ car: [x0, y0, x1, y1] }) => [Math.min(x0, x1) - lined, Math.min(y0, y1) - lined, Math.max(x0, x1) + lined, Math.max(y0, y1) + lined]);
  const wells = [...FURNITURE.filter((it) => it.t === "stairs").map((it) => stairwell(it.r)), ...shafts];
  const eave = 0.15 * PX_PER_M; // the storey below stands this much proud of each room
  for (const room of ROOMS) {
    yield;
    const f = (floorGeo[room.floor] ??= { pos: [], uv: [], idx: [] });
    for (const whole of room.rects) {
      for (const r of minus(whole, wells)) {
        const R = rect(r), y = FLOOR_LEVEL[room.floor], base = f.pos.length / 3;
        f.pos.push(R.x0, y, R.z0, R.x1, y, R.z0, R.x1, y, R.z1, R.x0, y, R.z1);
        for (const [x, z] of [[R.x0, R.z0], [R.x1, R.z0], [R.x1, R.z1], [R.x0, R.z1]]) f.uv.push(x / tex.FLOOR_TILE, z / tex.FLOOR_TILE);
        f.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        if (WALKABLE.has(room.floor)) nav.free(R.x0, R.z0, R.x1, R.z1);
      }
      for (const r of minus([whole[0] - eave, whole[1] - eave, whole[2] + eave, whole[3] + eave], wells)) {
        const R = rect(r);
        outside.box(C.facade, R.cx, GROUND_Y, R.cz, R.w, -GROUND_Y - 0.02, R.d);
      }
    }
  }
  for (const [kind, f] of Object.entries(floorGeo)) {
    yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(f.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(f.uv, 2));
    g.setIndex(f.idx);
    g.computeVertexNormals();
    // a floor finish is a picture, or everything `surface` takes for it: { map, bumpMap, bumpScale, roughnessMap, … }
    const finish = floorTex[kind]?.isTexture ? { map: floorTex[kind] } : floorTex[kind];
    const mesh = new THREE.Mesh(g, surface({ rough: FLOOR_ROUGH[kind] ?? 0.9, ...finish }));
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  yield "walls traced from the plan";
  // --- walls traced from the plan ------------------------------------------------------
  // Painted where the place says so (PAINT), white elsewhere; the cut tops are the slate of a
  // booking map, so from above the floor still reads like a plan.
  /** Whether a room's floor lies at this point of the world. */
  const roomAt = (x, z) => ROOMS.some((room) => room.rects.some(([x0, y0, x1, y1]) => x > wx(x0) && x < wx(x1) && z > wz(y0) && z < wz(y1)));
  const wallPaint = ([x, y, w, h]) => {
    const cx = x + w / 2, cy = y + h / 2;
    return PAINT.find((p) => p.rects.some(([x0, y0, x1, y1]) => cx > x0 && cx < x1 && cy > y0 && cy < y1))?.color ?? C.wall;
  };
  for (const w of WALLS) {
    yield;
    const R = rect([w[0], w[1], w[0] + w[2], w[1] + w[3]]);
    solid.slab(wallPaint(w), R.cx, 0, R.cz, R.w, WALL_H, R.d);
    lightproof.walls.push([R.x0, R.z0, R.x1, R.z1]);
    solid.slab(C.wallTop, R.cx, WALL_H, R.cz, R.w, 0.015, R.d);
    // A skirting board, along each face as far as a room's floor lies before it: none on the
    // outside of the building, or on a face that is against another wall.
    for (const [along, face, out] of [[0, R.z0, -1], [0, R.z1, 1], [1, R.x0, -1], [1, R.x1, 1]]) {
      const [from, to] = along ? [R.z0, R.z1] : [R.x0, R.x1], steps = Math.max(1, Math.round((to - from) / 0.1));
      let start = null;
      for (let k = 0; k <= steps; k++) {
        const t = from + ((k + 0.5) * (to - from)) / steps, probe = face + out * 0.2;
        const floor = k < steps && (along ? roomAt(probe, t) : roomAt(t, probe));
        if (floor && start === null) start = k;
        if (!floor && start !== null) {
          const a = from + (start * (to - from)) / steps, b = from + (k * (to - from)) / steps, mid = (a + b) / 2, at = face + (out * SKIRTING) / 2;
          if (along) solid.slab(C.skirting, at, 0, mid, SKIRTING, 0.09, b - a);
          else solid.slab(C.skirting, mid, 0, at, b - a, 0.09, SKIRTING);
          start = null;
        }
      }
    }
    nav.block(R.x0, R.z0, R.x1, R.z1);
    // The storey below stands under every wall too: an outer wall is
    // thicker than a room's floor stands proud, and would hang over the drop.
    const held = ([px, py]) => ROOMS.some((room) => room.rects.some(([x0, y0, x1, y1]) => px >= x0 - eave && px <= x1 + eave && py >= y0 - eave && py <= y1 + eave));
    const [x0, y0, x1, y1] = [w[0], w[1], w[0] + w[2], w[1] + w[3]];
    if (![[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]].every(held)) {
      for (const r of minus([x0, y0, x1, y1], wells)) {
        const B = rect(r);
        outside.box(C.facade, B.cx, GROUND_Y, B.cz, B.w, -GROUND_Y - 0.02, B.d);
      }
    }
  }

  yield "glazing and closed doors";
  // --- glazing and closed doors -----------------------------------------------------------
  const below = seeded("the floor below");
  /**
   * The stretches of a partition that stand clear of the walls, as segments in plan pixels: one
   * that runs along the plan's x or y ends at the face of every wall it meets, and a stretch
   * shorter than a hand is left out. Any other is taken whole.
   */
  const clear = ([x0, y0, x1, y1]) => {
    const along = y0 === y1 ? 0 : x0 === x1 ? 1 : -1;
    if (along < 0) return [[x0, y0, x1, y1]];
    const at = along ? x0 : y0, [from, to] = along ? [Math.min(y0, y1), Math.max(y0, y1)] : [Math.min(x0, x1), Math.max(x0, x1)];
    let runs = [[from, to]];
    for (const [x, y, w, h] of WALLS) {
      const [a0, a1, c0, c1] = along ? [y, y + h, x, x + w] : [x, x + w, y, y + h];
      if (at < c0 || at > c1) continue;
      runs = runs.flatMap(([p, q]) => (a0 >= q || a1 <= p ? [[p, q]] : [[p, Math.min(q, a0)], [Math.max(p, a1), q]]));
    }
    return runs.filter(([p, q]) => q - p >= 0.12 * PX_PER_M).map(([p, q]) => (along ? [x0, p, x0, q] : [p, y0, q, y0]));
  };
  for (const part of PARTITIONS) {
    yield;
    const [nx0, ny0, nx1, ny1] = part.s.map((v, i) => (i % 2 ? wz(v) : wx(v)));
    nav.block(Math.min(nx0, nx1) - 0.07, Math.min(ny0, ny1) - 0.07, Math.max(nx0, nx1) + 0.07, Math.max(ny0, ny1) + 0.07);
  }
  for (const { kind, glass: glazed, s: [x0, y0, x1, y1] } of PARTITIONS.flatMap((part) => clear(part.s).map((s) => ({ ...part, s })))) {
    yield;
    const ax = wx(x0), az = wz(y0), bx = wx(x1), bz = wz(y1);
    const len = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const ry = Math.atan2(-(bz - az), bx - ax);
    solid.in(cx, cz, ry, (b) => {
      const g = (batch, fn) => { const w = b.world(0, 0); batch.in(w.x, w.z, w.ry, fn); };
      if (kind === "window") {
        g(outside, (ob) => ob.box("#566475", 0, GROUND_Y + 0.9, 0, len - 0.3, 1.6, 0.38)); // the floor below
        g(outsideGlow, (ob) => { // where somebody downstairs is working late
          const bays = Math.max(1, Math.round(len / 2.7)), w = (len - 0.3) / bays;
          for (let k = 0; k < bays; k++) {
            if (below() < 0.34) ob.box(below.pick(["#a8894f", "#b39766", "#8492a8"]), -(len - 0.3) / 2 + (k + 0.5) * w, GROUND_Y + 1.0, 0, w - 0.14, 1.4, 0.44);
          }
        });
        b.box(C.parapet, 0, 0, 0, len, 0.42, 0.16);
        b.box(C.frame, 0, 0.42, 0, len, 0.03, 0.2);
        b.box(C.frame, 0, WALL_H, 0, len, 0.04, 0.08);
        const posts = Math.max(1, Math.round(len / 1.35));
        for (let k = 0; k <= posts; k++) b.box(C.frame, -len / 2 + (k * len) / posts, 0.45, 0, 0.05, WALL_H - 0.45, 0.07);
        g(glass, (gb) => gb.box("#bcd6e6", 0, 0.45, 0, len, WALL_H - 0.45, 0.03));
        // White vertical blinds, as the real windows have: in every window the slats are pushed
        // to one side, a comb of them above the sill on the room's side of the glass.
        const inside = [1, -1].find((side) => { const w = b.world(0, side * 0.6); return roomAt(w.x, w.z); });
        const hang = seeded(`blinds:${x0},${y0}`);
        for (let k = 0; inside && k < posts; k++) {
          // A few slats, each as thick as a finger and a hand apart: drawn as thin and as close as
          // the real ones, they ran together into a grey shimmer from across the room.
          const from = -len / 2 + (k * len) / posts + 0.075, slats = 3 + Math.floor(hang() * 2);
          for (let j = 0; j < slats; j++) {
            b.slab(j % 2 ? "#e4e4df" : "#f7f7f3", from + j * 0.045, 0.46, inside * 0.062, 0.013, WALL_H - 0.46, 0.089, hang.range(-0.3, 0.3));
          }
        }
      } else if (kind === "glass") {
        b.box(C.rail, 0, 0, 0, len, 0.04, 0.05);
        b.box(C.rail, 0, WALL_H, 0, len, 0.035, 0.05);
        g(glass, (gb) => gb.box("#cfe0e8", 0, 0.04, 0, len, WALL_H - 0.04, 0.025));
        g(frost, (gb) => gb.box("#ffffff", 0, 0.62, 0, len, 0.36, 0.03)); // the dotted privacy band
      } else if (kind === "door" && glazed) {
        // A glass door that swings: the leaf in a slim steel frame with a bar to pull it by, hung
        // between two posts, and where the opening is wider than a leaf a fixed pane either side.
        const leaf = Math.min(0.95, len - 0.1), side = (len - leaf) / 2 - 0.05;
        for (const s of [-1, 1]) b.box(C.rail, s * (leaf / 2 + 0.025), 0, 0, 0.05, WALL_H, 0.07);
        b.box(C.rail, 0, 0, 0, leaf, 0.012, 0.07); // the threshold
        for (const s of [-1, 1]) b.box(C.steel, s * (leaf / 2 - 0.02), 0.012, 0, 0.035, WALL_H - 0.012, 0.035); // the leaf's stiles
        b.box(C.steel, 0, 0.012, 0, leaf - 0.075, 0.07, 0.035); // and its foot
        g(glass, (gb) => gb.box("#cfe0e8", 0, 0.082, 0, leaf - 0.075, WALL_H - 0.082, 0.014));
        for (const s of [-1, 1]) { // a bar on either face, on the side away from the hinges
          b.box(C.steel, leaf / 2 - 0.1, 0.78, s * 0.05, 0.022, 0.42, 0.022);
          for (const y of [0.82, 1.14]) b.box(C.steel, leaf / 2 - 0.1, y, s * 0.028, 0.016, 0.016, 0.045);
        }
        if (side > 0.1) {
          for (const s of [-1, 1]) {
            const at = s * (leaf / 2 + 0.05 + side / 2);
            b.box(C.rail, at, 0, 0, side, 0.04, 0.05);
            b.box(C.rail, at, WALL_H, 0, side, 0.035, 0.05);
            g(glass, (gb) => gb.box("#cfe0e8", at, 0.04, 0, side, WALL_H - 0.04, 0.025));
            g(frost, (gb) => gb.box("#ffffff", at, 0.62, 0, side, 0.36, 0.03));
          }
        }
      } else if (kind === "door") {
        // a closed door: the leaf in its frame, and a lever on either side
        lightproof.sheets.push([ax, az, bx, bz]);
        for (const s of [-1, 1]) b.box(C.frame, s * (len / 2 - 0.03), 0, 0, 0.06, WALL_H, 0.11);
        b.box(C.door, 0, 0.008, 0, len - 0.13, WALL_H - 0.008, 0.045);
        const at = len / 2 - 0.16;
        b.box(C.steel, at, 0.99, 0, 0.022, 0.022, 0.13);
        for (const s of [-1, 1]) b.box(C.steel, at - 0.05, 0.99, s * 0.058, 0.13, 0.02, 0.02);
      }
    });
  }

  yield "lifts";
  // --- lifts -------------------------------------------------------------------------------
  // Each core's lift block is solid but for its shafts. A shaft goes down through the floor: its
  // lining gets darker band by band, to where nothing more is seen, and a guide rail runs down
  // either side. In it stands the car, a steel cabin with a floor and a light of its own, open
  // at the top like every room here. A car goes down with whoever is in it and comes up with
  // whoever arrives, so each is a mesh of its own (`cars`, put together further down); the
  // doors slide. live.js works both, where `marks.lifts` says.
  for (const [core, shaft] of Object.entries(LIFT_SHAFTS)) {
    yield;
    const [sx0, sy0, sx1, sy1] = shaft;
    const cars = LIFTS.filter((l) => l.core === core).map((l) => l.car).sort((p, q) => p[1] - q[1]);
    const back = Math.max(...cars.map((c) => c[2]));
    const fill = [[back, sy0, sx1, sy1]]; // behind the cars, then above, between and below them
    let y = sy0;
    for (const c of cars) { fill.push([sx0, y, back, c[1]]); y = c[3]; }
    fill.push([sx0, y, back, sy1]);
    for (const r of fill) {
      const R = rect(r);
      if (R.w < 0.01 || R.d < 0.01) continue;
      solid.slab(C.wall, R.cx, 0, R.cz, R.w, WALL_H, R.d);
      lightproof.walls.push([R.x0, R.z0, R.x1, R.z1]);
      solid.slab(C.wallTop, R.cx, WALL_H, R.cz, R.w, 0.015, R.d);
    }
  }
  const cars = []; // per lift: { batch, lights, pool }, and once it is a mesh, `ride(y)`
  const DARK = "#08090b", deep = new THREE.Color(), dark = new THREE.Color(DARK);
  /** A colour on its way into the dark of a shaft: itself at 0, gone at 1. */
  const sunk = (colour, t) => `#${deep.set(colour).lerp(dark, t ** 0.85).getHexString()}`;
  for (const lift of LIFTS) {
    yield;
    const [x0, y0, x1, y1] = lift.door;
    const ax = wx(x0), az = wz(y0), bx = wx(x1), bz = wz(y1);
    const len = Math.hypot(bx - ax, bz - az), cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const ry = Math.atan2(-(bz - az), bx - ax);
    nav.block(Math.min(ax, bx) - 0.07, Math.min(az, bz) - 0.07, Math.max(ax, bx) + 0.07, Math.max(az, bz) + 0.07);
    // The car's rectangle in the door's own frame: x runs along the doorway, +z is out into the lobby.
    const cos = Math.cos(ry), sin = Math.sin(ry), R = rect(lift.car);
    const local = (x, z) => [(x - cx) * cos - (z - cz) * sin, (x - cx) * sin + (z - cz) * cos];
    const [lx0, lz0] = local(R.x0, R.z0), [lx1, lz1] = local(R.x1, R.z1);
    const u0 = Math.min(lx0, lx1), u1 = Math.max(lx0, lx1), v0 = Math.min(lz0, lz1), v1 = Math.max(lz0, lz1);
    const w = u1 - u0, d = v1 - v0, uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    const face = LIFT_WALL / 2; // the lobby side of the wall the door is in
    solid.in(cx, cz, ry, (b) => {
      b.box(C.steel, 0, 0.004, (v1 + face) / 2, len + 0.06, 0.01, face - v1 + 0.02); // the sill
      // The shaft below the floor: four walls of concrete and the two rails, in bands that go
      // dark, and where the last band ends a lid as dark as that. The lining stands in the cut
      // round the car's rectangle, so that it is flush with the block above the floor.
      const { lining, rail, bands } = SHAFT, h = PIT / bands;
      for (let k = 0; k < bands; k++) {
        const y = -(k + 1) * h, concrete = sunk("#d6d5d0", (k + 1) / bands), steel = sunk("#8a9199", (k + 1) / bands);
        for (const z of [v0 - lining / 2, v1 + lining / 2]) b.slab(concrete, uc, y, z, w + 2 * lining, h, lining);
        for (const s of [-1, 1]) {
          b.slab(concrete, uc + s * (w + lining) / 2, y, vc, lining, h, d);
          b.slab(steel, uc + s * (w - rail) / 2, y, vc, rail, h, 0.07);
        }
      }
      for (const s of [-1, 1]) b.slab(paint("#8a9199", 0.5), uc + s * (w - rail) / 2, 0, vc, rail, WALL_H, 0.07); // the rails above the floor
      b.slab(DARK, uc, -PIT - 0.02, vc, w + 2 * lining, 0.02, d + 2 * lining);
      lit(b, (g) => g.box("#ffb14a", len / 2 + 0.2, 1.0, face + 0.014, 0.03, 0.03, 0.004)); // the call button
      // on the lobby side: the frame round the doorway, and the plate with the call button
      for (const s of [-1, 1]) b.box(C.rail, s * (len / 2 + 0.035), 0, face + 0.008, 0.07, WALL_H, 0.016);
      b.box(C.steel, len / 2 + 0.2, 0.92, face + 0.006, 0.09, 0.3, 0.012);
    });
    // The car: clear of the shaft at the back and the sides, close to the sill in front.
    const batch = new Batch(), lights = [], t = 0.04;
    const a0 = u0 + SHAFT.gap, a1 = u1 - SHAFT.gap, c0 = v0 + SHAFT.gap, c1 = v1 - 0.012, cw = a1 - a0, cd = c1 - c0, cv = (c0 + c1) / 2;
    let pool = null;
    batch.in(cx, cz, ry, (b) => {
      b.box("#3f4349", uc, 0.008, cv, cw, 0.005, cd); // rubber floor
      b.box("#565b62", uc, 0.013, cv, cw - 0.5, 0.002, cd - 0.5);
      for (const [x, z, sx, sz] of [[uc, c0 + t / 2, cw, t], [a0 + t / 2, cv, t, cd], [a1 - t / 2, cv, t, cd]]) {
        b.box(C.panel, x, 0, z, sx, WALL_H, sz); // cabin walls: back, then the sides
        b.box("#e3e7eb", x, WALL_H, z, sx, 0.012, sz);
      }
      b.box("#cfe0e8", uc, 0.9, c0 + t + 0.004, cw - 0.3, 0.36, 0.008); // mirror
      b.cyl(C.steel, uc, 0.86 - (cw - 0.16) / 2, c0 + t + 0.06, 0.018, cw - 0.16, { seg: 8, rz: Math.PI / 2 }); // handrail
      for (const s of [-1, 1]) b.box(C.steel, uc + s * (cw / 2 - 0.2), 0.848, c0 + t + 0.03, 0.024, 0.024, 0.06); // and what holds it
      b.box("#2b2d31", a1 - t - 0.006, 0.8, c1 - 0.34, 0.012, 0.4, 0.18); // the buttons, by the door
      // What gives light in it goes with it: each a box of its own, { color, x, y, z, ry, sx, sy, sz } about its middle.
      const light = (color, x, y, z, sx, sy, sz) => { const at = b.world(x, z); lights.push({ color, x: at.x, y: y + sy / 2, z: at.z, ry: at.ry, sx, sy, sz }); };
      for (let k = 0; k < 4; k++) light(k === 1 ? "#ffcf6b" : "#dfe9f2", a1 - t - 0.013, 0.86 + k * 0.075, c1 - 0.34, 0.004, 0.034, 0.034);
      for (const x of [a0 + t + 0.012, a1 - t - 0.012]) light("#fff1d2", x, WALL_H - 0.05, cv, 0.02, 0.03, cd - 0.36); // light strips
      const mid = b.world(uc, cv);
      pool = { x: mid.x, y: 0.03, z: mid.z, r: 1.25, color: "#ffe2b0", on: true };
      pools.push(pool);
    });
    cars.push({ batch, lights, pool });
    marks.lifts.push({ core: lift.core, x: cx, z: cz, ry, len, face, sink: SINK });
  }

  yield "desks from the booking map";
  // --- desks from the booking map ------------------------------------------------------------
  // All the monitors are one instanced mesh: a screen that is off is the same picture, drawn black.
  const desks = layoutDesks(layout, { wx, wz });
  if (!desks.length) throw new Error(`${place.title} has no desk, and you sit at one (DESK_DOTS or DESKS in its layout.js).`);
  const monitors = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.29), new THREE.MeshBasicMaterial({ map: tex.codeTexture() }), desks.length * 2);
  const SCREEN_ON = new THREE.Color("#ffffff"), SCREEN_OFF = new THREE.Color("#000000");
  const dummy = new THREE.Object3D(); // for working out the matrix of one instance
  monitors.frustumCulled = false;
  group.add(monitors);
  for (const desk of desks) {
    yield;
    solid.in(desk.x, desk.z, desk.rot, (b) => {
      b.box(C.deskTop, 0, 0.71, 0, 1.56, 0.03, 0.78);
      for (const s of [-1, 1]) b.box(C.deskLeg, s * 0.68, 0, 0, 0.05, 0.71, 0.62);
      b.box(C.deskLeg, 0, 0.5, 0.36, 1.3, 0.2, 0.02); // modesty panel
      b.box("#2b2d31", 0, 0.74, -0.2, 0.42, 0.014, 0.13); // keyboard
      b.box("#2b2d31", 0.33, 0.74, -0.2, 0.06, 0.02, 0.1); // mouse
      desk.screens = [];
      for (const s of [-1, 1]) {
        // each screen is turned to face whoever sits in the chair (0.9 m in front of them, in the middle)
        b.in(s * 0.28, 0.2, s * 0.3, (b) => {
          b.cyl(C.monitor, 0, 0.74, 0.04, 0.1, 0.01, { seg: 16 }); // a round foot
          b.box(C.steel, 0, 0.745, 0.05, 0.035, 0.2, 0.02, 0, -0.12); // the neck, leaning back
          b.box(C.monitor, 0, 0.84, 0.03, 0.2, 0.13, 0.04); // what the panel hangs on
          b.box(C.monitor, 0, 0.82, 0, 0.54, 0.33, 0.022);
          const w = b.world(0, -0.0125);
          const k = desks.indexOf(desk) * 2 + desk.screens.length;
          dummy.position.set(w.x, 0.985, w.z);
          dummy.rotation.y = w.ry + Math.PI;
          dummy.updateMatrix();
          monitors.setMatrixAt(k, dummy.matrix);
          monitors.setColorAt(k, SCREEN_OFF);
          desk.screens.push(k);
        });
      }
      // Nothing else is on it and the chair is bare: a desk nobody has is a clean desk. A jacket
      // and one or two things of their own come with whoever is given it (live.js, setDeskOwner).
      officeChair(b, 0, -0.71, 0, C.chair, true);
      const s = b.world(0, -0.71);
      const glowAt = b.world(0, -0.35);
      desk.pool = { x: glowAt.x, y: 0.02, z: glowAt.z, r: 1.5, color: "#9fc4ff", on: false };
      pools.push(desk.pool);
      desk.seat = { id: `desk:${desk.id}`, role: "desk", room: desk.room, desk, x: s.x, z: s.z, rot: desk.rot, h: 0.46 };
      seats.push(desk.seat);
    });
    const half = desk.rot === FACING.e || desk.rot === FACING.w ? [0.39, 0.78] : [0.78, 0.39];
    obstacles.push([desk.x - half[0], desk.z - half[1], desk.x + half[0], desk.z + half[1]]);
  }
  /** Lights a desk's screens up, or turns them off. */
  let night = 0;
  let poolMesh = null; // every pool of light, as one instanced mesh (made once all the lamps are known)
  const tone = new THREE.Color();
  /** Additive light: a pool's colour times its strength is all there is to it. */
  const lightPool = (pool) => {
    poolMesh.setColorAt(pool.at, tone.set(pool.color).multiplyScalar(pool.on ? 0.1 + 0.5 * night : 0));
    poolMesh.instanceColor.needsUpdate = true;
  };
  const setDeskActive = (desk, on) => {
    if (desk.active === on) return;
    desk.active = on;
    for (const k of desk.screens) monitors.setColorAt(k, on ? SCREEN_ON : SCREEN_OFF);
    monitors.instanceColor.needsUpdate = true;
    desk.pool.on = on;
    if (poolMesh) lightPool(desk.pool);
  };
  // After dark the lights are on in the rooms somebody is in, and nowhere else. A room's light
  // is all over it and is no lamp of the scene: `roomlight` (surface.js) is told where each
  // room's floor lies and what stops light, and then how far on each room's light is (setLamps).
  const ROOM_SECONDS = 0.7; // a room's light comes on, and goes out, over this long
  const lightRooms = ROOMS.map((room) => room.rects.map((r) => { const R = rect(r); return [R.x0, R.z0, R.x1, R.z1]; }));
  roomlight.lay({ rooms: lightRooms, ...lightproof });
  const roomOn = lightRooms.map(() => 0); // how far on each is, 0 to 1
  let roomsSet = -Infinity;
  /** Which room a point of the floor is in: the one whose floor it is on, or else the nearest within a metre (a doorway has no floor of its own). */
  const roomOf = ({ x, z }) => {
    let best = -1, near = 1;
    for (let k = 0; k < lightRooms.length; k++) {
      for (const [x0, z0, x1, z1] of lightRooms[k]) {
        const d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
        if (d === 0) return k;
        if (d < near) { near = d; best = k; }
      }
    }
    return best;
  };

  yield "furniture";
  // --- furniture ------------------------------------------------------------------------------
  const b = solid;
  const hung = new Set(); // the posters on the walls so far: no design hangs twice
  /** The drawing of the place's poster `art`, noted as hung: a design hangs once, and has to exist. */
  const hang = (art) => {
    if (hung.has(art)) throw new Error(`The poster "${art}" hangs twice: every design is used once (layout.js).`);
    if (!Object.hasOwn(place.posters ?? {}, art)) throw new Error(`There is no poster called "${art}" (${place.title} has: ${Object.keys(place.posters ?? {}).join(", ")}).`);
    hung.add(art);
    return place.posters[art];
  };
  const phrases = wordsOf(place); // the place's words, with plain ones for whatever it leaves out
  const boardAtFirst = tex.boardTexture(phrases.boardAtFirst); // what the team boards show until somebody is heard of
  const boardMaterial = surface({ map: boardAtFirst, rough: 0.6 });
  marks.boards = boardMaterial;
  // What is picked up and moved about while Hotdesk runs (kit.prop): each a mesh of its own of
  // the stuff everything lit is made of, made once, here, and let go of with the office. It is
  // not in the sun's kept shadows, where its shadow would stay behind when it has gone; from the
  // size of a hand up it casts one with whatever moves (surface.js), as people do.
  const stuff = painted();
  const props = [], span = new THREE.Vector3();
  const prop = (draw) => {
    const batch = new Batch();
    draw(batch);
    const mesh = batch.mesh(stuff, { cast: false });
    mesh.matrixAutoUpdate = true;
    mesh.geometry.computeBoundingBox();
    if (Math.max(...mesh.geometry.boundingBox.getSize(span).toArray()) >= 0.09) mesh.layers.enable(MOVING);
    props.push(mesh);
    return mesh;
  };
  const games = []; // what two can play here, as the kinds say it (kit.game)
  // What a place's own builders are handed (the top of this file says what each is for).
  const kit = {
    b: solid, glow, glass, frost, outside, outsideGlow, lit, wx, wz, wlen, rect, oriented, FACING, C, WALL_H, groundY: GROUND_Y,
    seat, block, blockAt, pools, extras, marks, season: now, place,
    hang, boardMaterial, stairwell, flight: FLIGHT,
    prop, game: (rules) => { games.push(rules); },
  };
  for (const it of FURNITURE) {
    yield;
    // a kind every office has (furniture/), or one of the place's own
    const build = KINDS[it.t] ?? place.builders?.[it.t];
    if (!build) throw new Error(`Nothing builds a "${it.t}": it is neither a kind of Hotdesk's (web/office/furniture/) nor one of ${place.title}'s own (its builders).`);
    build({ ...kit, rnd: seeded(JSON.stringify(it)) }, it);
  }

  yield "outside";
  // --- outside -------------------------------------------------------------------------------
  const nothing = { materials: [], setNight() {}, tick() {}, setWeather() {}, watch() {}, inside: () => [] }; // a place with nothing round it
  const indoors = group.children.length;
  lamplight.lay(); // no lamps out of doors, until the grounds say where theirs are
  const grounds = { ...nothing, ...place.surroundings?.(group, { solid: outside, glow: outsideGlow, groundY: GROUND_Y, season: now }) };
  const outsideMaterials = grounds.materials;
  // What is out of doors says so (`userData.outdoors`), so that what it costs can be counted by itself: it is drawn in every frame.
  const outdoors = (node) => node.traverse((part) => { part.userData.outdoors = true; });
  for (const node of group.children.slice(indoors)) outdoors(node);

  yield "assemble";
  // --- assemble -------------------------------------------------------------------------------
  const materials = {
    solid: stuff,
    outside: painted(),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(GLOW) }),
    glass: glazing({ opacity: 0.2 }),
    frost: glazing({ opacity: 0.3, rough: 0.6 }),
    outsideGlow: new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }),
  };
  group.add(solid.mesh(materials.solid));
  const outsideMesh = outside.mesh(materials.outside);
  group.add(outsideMesh);
  outsideMaterials.push(materials.outside);
  const outsideGlowMesh = outsideGlow.mesh(materials.outsideGlow, { cast: false, receive: false });
  outsideGlowMesh.renderOrder = 1;
  group.add(outsideGlowMesh);
  outdoors(outsideMesh);
  outdoors(outsideGlowMesh);
  settled(group); // whoever is out of doors looks at what stands there, now that it does (outdoors/passerby.js)
  // By day nothing of the glow out of doors shows, and it is thousands of triangles: none of them is drawn then.
  // (The mesh stays in the scene with nothing to draw, so that its program is ready when dusk comes.)
  const showGlow = () => outsideGlowMesh.geometry.setDrawRange(0, night > 0 ? Infinity : 0);
  showGlow();
  group.add(glow.mesh(materials.glow, { cast: false, receive: false }));
  const glassMesh = glass.mesh(materials.glass, { cast: false, receive: false });
  const frostMesh = frost.mesh(materials.frost, { cast: false, receive: false });
  glassMesh.renderOrder = 2;
  frostMesh.renderOrder = 3;
  group.add(glassMesh, frostMesh);
  for (const mesh of extras) {
    yield;
    mesh.castShadow = true;
    group.add(mesh);
  }
  // What is moved about lies where its kind put it, and `lie` puts it back there.
  for (const mesh of props) mesh.userData.lies = { position: mesh.position.clone(), quaternion: mesh.quaternion.clone() };
  const lie = (mesh) => {
    group.add(mesh); // out of whatever hand it was in
    mesh.position.copy(mesh.userData.lies.position);
    mesh.quaternion.copy(mesh.userData.lies.quaternion);
  };
  props.forEach(lie);

  // Pools of light: one flat glow per lamp and per desk, brighter as it gets dark. They are one
  // instanced mesh, and a pool that is off is simply drawn with no colour.
  poolMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: tex.glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }), pools.length);
  poolMesh.renderOrder = 1;
  poolMesh.frustumCulled = false;
  dummy.rotation.set(0, 0, 0);
  pools.forEach((pool, i) => {
    pool.at = i;
    dummy.position.set(pool.x, pool.y, pool.z);
    dummy.scale.set(pool.r, 1, pool.r);
    dummy.updateMatrix();
    poolMesh.setMatrixAt(i, dummy.matrix);
    lightPool(pool);
  });
  group.add(poolMesh);

  // The lift cars. Each is a mesh of its own of the stuff everything else is made of, since it
  // moves. It casts no shadow: not into the sun's kept picture, where a shadow would stay
  // behind when the car has gone, and not into the picture of what moves (surface.js) either.
  // A car stands between blocks as high as its own walls, and their shadow, which is kept, is
  // the one that falls into it wherever it is; in the other picture, a point of which is 5 cm,
  // it would only shade itself again, coarsely, and be drawn once more for it. Whoever rides
  // in it casts their shadow as ever. What glows in all the cars is one mesh of boxes.
  // `ride(y)` puts a car, its lights and the pool of light on its floor at height `y`: 0 at
  // this floor, below it on the way down.
  const carLights = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), Math.max(1, cars.reduce((n, car) => n + car.lights.length, 0)));
  carLights.count = 0;
  carLights.frustumCulled = false;
  group.add(carLights);
  cars.forEach((car, i) => {
    const mesh = car.batch.mesh(materials.solid, { cast: false });
    group.add(mesh);
    const first = carLights.count;
    carLights.count += car.lights.length;
    car.lights.forEach((l, k) => carLights.setColorAt(first + k, tone.set(l.color).multiplyScalar(GLOW)));
    let at = null;
    marks.lifts[i].ride = (y) => {
      if (y === at) return;
      at = y;
      mesh.position.y = y;
      mesh.updateMatrix();
      car.lights.forEach((l, k) => {
        dummy.position.set(l.x, l.y + y, l.z);
        dummy.rotation.set(0, l.ry, 0);
        dummy.scale.set(l.sx, l.sy, l.sz);
        dummy.updateMatrix();
        carLights.setMatrixAt(first + k, dummy.matrix);
      });
      carLights.instanceMatrix.needsUpdate = true;
      const pool = car.pool;
      dummy.position.set(pool.x, pool.y + y, pool.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(pool.r, 1, pool.r);
      dummy.updateMatrix();
      poolMesh.setMatrixAt(pool.at, dummy.matrix);
      poolMesh.instanceMatrix.needsUpdate = true;
    };
    marks.lifts[i].ride(0);
  });

  yield "what follows the agents";
  // --- what follows the agents ------------------------------------------------------------------
  const { update: updateLive, dispose: disposeLive, ...follows } = buildLive(group, desks, marks, place);

  yield "walking";
  // --- walking -------------------------------------------------------------------------------
  for (const [x0, z0, x1, z1] of obstacles) nav.block(x0, z0, x1, z1);
  nav.finish();
  for (const s of seats) s.access = nav.access(s.x, s.z, s.rot) ?? nav.nearest(s.x, s.z, 2, 2.5) ?? { x: s.x, z: s.z };
  const spot = ([px, py, f]) => ({ x: wx(px), z: wz(py), rot: FACING[f] });
  const standing = (list) => (list ?? []).map(spot);
  const spots = {
    coffee: standing(SPOTS.coffee),
    window: standing(SPOTS.window),
    printer: standing(SPOTS.printer),
    wc: standing(SPOTS.wc),
    // Every lift of both cores, the west core's first: where to wait, the doorway, the middle of
    // the car, and the heading that looks out of the car. setLiftDoor(i, open) works its door,
    // setLiftCar(i, below) sends its car down or has it come back.
    lifts: LIFTS.map((lift) => {
      const [x0, y0, x1, y1] = lift.door, R = rect(lift.car);
      const wait = { x: wx(lift.wait[0]), z: wz(lift.wait[1]) };
      return {
        core: lift.core, wait, door: { x: wx((x0 + x1) / 2), z: wz((y0 + y1) / 2) }, car: { x: R.cx, z: R.cz },
        out: Math.atan2(wait.x - R.cx, wait.z - R.cz),
      };
    }),
    // the queue of those who have to log in, first in line first; each place is moved onto free floor.
    // Null in an office that has none: then they wait at your desk like everybody else.
    badge: SPOTS.badge?.length ? standing(SPOTS.badge).map((s) => ({ ...s, ...(nav.nearest(s.x, s.z, 2, 1) ?? {}) })) : null,
    // where two stand to play, two for each of `games`: none in an office that has nothing to play at
    game: standing(SPOTS.game),
    // where the place has its pictures taken: the middle of the front row, and the way everybody faces. Without one the people find open floor (sim.js)
    photo: standing(SPOTS.photo),
  };
  if (spots.game.length !== games.length * 2) {
    throw new Error(`${place.title} has ${games.length} to play at (kit.game, in its builders) and ${spots.game.length} places to stand for it (SPOTS.game in its layout.js): two play, so each needs two.`);
  }
  // What two can play who have nothing to do, each with the two places to stand at it. The
  // people take it from here (sim.js): whoever has got to their end is handed what is held
  // there, `tick` is called once a frame while anybody is at it and answers with their strokes
  // (with nothing, once it has been told that time is up and has finished), and `rest` when it
  // is over, by which everything is back where it lay.
  const played = games.map((rules, k) => {
    const held = [0, 1].map((end) => (rules.held?.[end]?.userData?.lies ? rules.held[end] : null)); // props, or nothing
    return {
      ends: [spots.game[2 * k], spots.game[2 * k + 1]],
      held,
      tick: (dt, here, last) => rules.tick?.(dt, here, last) ?? null,
      rest() {
        for (const thing of held) if (thing) lie(thing);
        rules.rest?.();
      },
    };
  });
  const zones = ZONES.map((zone) => ({ ...zone, ...rect(zone.rect) }));
  // Camera homes in metres: what to look at, and how much floor to fit across. `team` is where the page opens.
  const whole = { x: (wx(0) + wx(PLAN_SIZE[0])) / 2, z: (wz(0) + wz(PLAN_SIZE[1])) / 2, span: wlen(PLAN_SIZE[0]) * 1.07 };
  const home = ({ at, span }) => ({ x: wx(at[0]), z: wz(at[1]), span });
  const views = { floor: VIEWS.floor ? home(VIEWS.floor) : whole, team: home(VIEWS.team ?? VIEWS.floor ?? { at: [PLAN_SIZE[0] / 2, PLAN_SIZE[1] / 2], span: whole.span }) };
  for (const [name, v] of Object.entries(VIEWS)) views[name] ??= home(v);
  // The desk "you" have until you book another: the one the place names, else the first that can be booked.
  const nearest = ([px, py]) => desks.reduce((best, d) => (Math.hypot(d.px - px, d.py - py) < Math.hypot(best.px - px, best.py - py) ? d : best));
  const myDeskDefault = desks.length ? (layout.DEFAULT_MY_DESK ? nearest(layout.DEFAULT_MY_DESK) : desks.find((d) => d.bookable) ?? desks[0]) : null;

  let clock = 0;
  let weather = { kind: "clear", intensity: 0, settled: null };
  return {
    group, nav, seats, desks, spots, zones, materials, setDeskActive,
    /** The place this office is in, as it was handed to buildOffice. */
    place,
    /** Every word the office says here: the place's phrases over the plain ones (words.js), so no key is ever missing. */
    phrases,
    views, myDeskDefault,
    /** The rooms whose desks are handed out; where groups meet, in the order the rooms fill; where idle people sit. */
    teamRooms: [...(layout.TEAM_ROOMS ?? [])],
    meetingRooms: [...(layout.MEETING_ROOMS ?? [])],
    lounges: { coffee: [...(layout.LOUNGES?.coffee ?? [])], rest: [...(layout.LOUNGES?.rest ?? [])] },
    /** What two can play here when they have nothing to do: `{ ends, held, tick(dt, here, last), rest() }` each (above). Empty in most places. */
    games: played,
    /**
     * Lets go of everything the office made, for when it moves to another place: every geometry,
     * material and texture of the building, the grounds and the live scenery. Take `group` out
     * of the scene first; the office is not used again.
     */
    dispose() {
      const gone = new Set();
      const drop = (thing) => {
        if (!thing || gone.has(thing)) return;
        gone.add(thing);
        thing.dispose?.();
      };
      const dropMaterial = (material) => {
        for (const value of Object.values(material)) if (value?.isTexture) drop(value);
        for (const uniform of Object.values(material.uniforms ?? {})) if (uniform?.value?.isTexture) drop(uniform.value);
        drop(material);
      };
      group.traverse((node) => {
        drop(node.geometry);
        for (const material of [].concat(node.material ?? [])) dropMaterial(material);
        if (node.isInstancedMesh || node.isLight) node.dispose();
      });
      for (const mesh of props) { // also one that is in somebody's hand at this moment, and so not in `group`
        mesh.removeFromParent();
        drop(mesh.geometry);
      }
      // what hangs on no mesh: floors the place has none of, the boards' first face, whatever the live scenery keeps in hand
      // (the floors' pictures are the page's, not this office's: textures.js)
      drop(boardAtFirst);
      dropMaterial(boardMaterial);
      for (const material of Object.values(materials)) dropMaterial(material);
      disposeLive(drop);
      grounds.dispose?.();
      this.onWeather = null;
    },
    /** A point of the place's plan (in its pixels) in the world's metres. */
    at: (px, py) => ({ x: wx(px), z: wz(py) }),
    /** How far the floor reaches from the middle of the world, in metres. */
    extent: { x: Math.max(Math.abs(wx(0)), Math.abs(wx(PLAN_SIZE[0]))), z: Math.max(Math.abs(wz(0)), Math.abs(wz(PLAN_SIZE[1]))) },
    /** The edge of the world, in metres: what the view may be moved to look at (the top of this file, `reach`). */
    reach: reachOf(grounds.reach, [wx(0), wx(PLAN_SIZE[0])], [wz(0), wz(PLAN_SIZE[1])]),
    /** The designs of the posters on the walls, in the order they were hung: each is there once. */
    posters: [...hung],
    // setJacket, setDeskOwner, setPaper, setNote, setInTray, setBoards, setMeetingScreen, setEmployeeOfMonth,
    // setNotice, setEquipment, equipmentAt, pickEquipment, setRemote, remoteAt, setLiftDoor, liftDoorOpen, setLiftCar,
    // liftCarAt, liftCarry: see live.js
    ...follows,
    /** Materials of everything outdoors, each with its daylight colour, for the sky to dim. */
    outsideMaterials: outsideMaterials.map((material) => ({ material, base: material.color.clone() })),
    /** `night` runs from 0 (day) to 1 (dark outside): lamps and screens start to glow. */
    setNight(value) {
      if (value === night) return;
      night = value;
      for (const pool of pools) lightPool(pool);
      materials.outsideGlow.opacity = value;
      showGlow();
      grounds.setNight(value);
    },
    /** Whatever moves by itself: the traffic, the weather, lamps that blink. */
    tick(dt) {
      clock += dt;
      grounds.tick(dt);
      updateLive(clock);
    },
    /**
     * The weather outside: kind "clear", "cloudy", "rain", "snow" or "fog", intensity 0..1. Rain
     * and snow fall around the building; snow settles while it falls and melts afterwards
     * (`settled` 0..1, if given, says how much lies already). The sky dims to match (sky.js).
     */
    setWeather(given) {
      const { kind: asked = "clear", intensity = 1, settled = null } = given ?? {}; // null: nothing is known, so it is clear
      const kind = WEATHER.has(asked) ? asked : "clear";
      const next = {
        kind,
        intensity: kind === "clear" ? 0 : Math.min(1, Math.max(0, Number(intensity) || 0)),
        settled: settled == null ? null : Math.min(1, Math.max(0, Number(settled) || 0)),
      };
      if (next.kind === weather.kind && next.intensity === weather.intensity && next.settled === weather.settled) return;
      weather = next;
      grounds.setWeather(next);
      this.onWeather?.(next);
    },
    get weather() {
      return weather;
    },
    /** Told where the camera is before each frame (sky.js sees to it), so the grounds can keep out of the view. */
    watch: grounds.watch,
    /**
     * Has the lights on in the rooms these { x, z } places are in (and those the place's own
     * people are in: its surroundings' `inside`), and off in the others,
     * as bright as it is dark (`darkness` 0 by day, 1 at night). Called in every frame: a
     * light comes on and goes out over a moment.
     */
    setLamps(places, darkness) {
      const wanted = new Set(places.map(roomOf));
      for (const place of grounds.inside()) wanted.add(roomOf(place)); // and the rooms people of the place's own are in
      // Told again within half a second, the lights are on their way; after longer (the office
      // opens, the page was hidden) they are simply as they should be.
      const now = performance.now(), step = now - roomsSet > 500 ? 1 : (now - roomsSet) / 1000 / ROOM_SECONDS;
      roomsSet = now;
      for (let k = 0; k < roomOn.length; k++) roomOn[k] = Math.min(1, Math.max(0, roomOn[k] + (wanted.has(k) ? step : -step)));
      roomlight.set(roomOn.map((on) => on * on * (3 - 2 * on)));
      roomlight.shine(darkness);
    },
  };
}

// --- desks ---------------------------------------------------------------------------------------
/**
 * The place's desks. DESK_DOTS are the dots of a booking map, [x, y] each: two side by side are
 * a pair that face each other. BLOCKED_DESKS ({ room?, dots, single? }) are desks nobody can
 * book. DESKS ({ at: [x, y], facing, room?, bookable? }) are desks given one by one, with the
 * direction whoever sits there looks in. A desk belongs to the room it stands in. Desks that
 * touch are a cluster; they are numbered cluster by cluster under their room's `code`.
 */
function layoutDesks({ BLOCKED_DESKS = [], DESKS = [], DESK_CLUSTER_ORDER = [], DESK_DOTS = [], DESK_SIZE, PX_PER_M, ROOMS = [] }, { wx, wz }) {
  const desks = [];
  const k = PX_PER_M / 36; // the tolerances below were measured on a plan of 36 px to the metre
  const [dw, dh] = DESK_SIZE ?? [0.8 * PX_PER_M, 1.6 * PX_PER_M];
  const roomOf = (x, y) => {
    const room = ROOMS.find((r) => r.rects.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1));
    if (!room) throw new Error(`The desk at [${x}, ${y}] stands in no room (ROOMS in layout.js).`);
    return room.id;
  };
  const add = (px, py, face, room, bookable) => {
    desks.push({ px, py, face, x: wx(px), z: wz(py), rot: FACING[face], room, bookable, cluster: null, id: "" });
  };
  const rest = DESK_DOTS.map(([x, y]) => ({ x, y }));
  while (rest.length) {
    const a = rest.shift();
    const i = rest.findIndex((d) => Math.abs(d.y - a.y) <= 8 * k && Math.abs(d.x - a.x) >= 20 * k && Math.abs(d.x - a.x) <= 38 * k);
    const room = roomOf(a.x, a.y);
    if (i < 0) { add(a.x, a.y, "e", room, true); continue; }
    const [bDot] = rest.splice(i, 1);
    const [l, r] = a.x < bDot.x ? [a, bDot] : [bDot, a];
    add(l.x, l.y, "e", room, true); // chairs sit on the outside of each pair, so the two face each other
    add(r.x, r.y, "w", room, true);
  }
  for (const group of BLOCKED_DESKS) {
    const sorted = [...group.dots].sort((p, q) => p[1] - q[1] || p[0] - q[0]);
    sorted.forEach(([x, y], i) => add(x, y, group.single ?? (i % 2 === 0 ? "e" : "w"), group.room ?? roomOf(x, y), false));
  }
  for (const d of itemsOf(DESKS)) add(d.p[0], d.p[1], d.f, d.room ?? roomOf(d.p[0], d.p[1]), d.bookable ?? true);
  // clusters: desks whose dots sit within one desk of each other. Someone who looks east or west
  // sits at a desk that is narrow across the plan and long down it; north or south, the other way.
  const size = (d) => (d.face === "e" || d.face === "w" ? [dw, dh] : [dh, dw]);
  const touch = (a, b) => {
    const [aw, ah] = size(a), [bw, bh] = size(b);
    return Math.abs(a.px - b.px) <= (aw + bw) / 2 + 6 * k && Math.abs(a.py - b.py) <= (ah + bh) / 2 + 6 * k;
  };
  let n = 0;
  for (const d of desks) {
    if (d.cluster !== null) continue;
    d.cluster = n;
    const queue = [d];
    while (queue.length) {
      const cur = queue.pop();
      for (const o of desks) {
        if (o.cluster === null && touch(o, cur)) {
          o.cluster = n;
          queue.push(o);
        }
      }
    }
    n++;
  }
  // numbering: clusters in the order the layout names, bottom row first inside each
  const codeOf = Object.fromEntries(ROOMS.map((room) => [room.id, room.code ?? ""]));
  const clusterOrder = [];
  for (const [px, py] of DESK_CLUSTER_ORDER) {
    const nearest = desks.reduce((best, d) => (Math.hypot(d.px - px, d.py - py) < Math.hypot(best.px - px, best.py - py) ? d : best));
    if (!clusterOrder.includes(nearest.cluster)) clusterOrder.push(nearest.cluster);
  }
  for (let c = 0; c < n; c++) if (!clusterOrder.includes(c)) clusterOrder.push(c);
  const counters = {};
  for (const c of clusterOrder) {
    const members = desks.filter((d) => d.cluster === c).sort((p, q) => q.py - p.py || p.px - q.px);
    for (const d of members) {
      const code = codeOf[d.room] ?? "";
      counters[code] = (counters[code] ?? 0) + 1;
      d.id = code ? `${code} D${counters[code]}` : `D${counters[code]}`;
    }
  }
  return desks;
}
