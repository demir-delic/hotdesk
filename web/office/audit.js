// What is wrong with a place's plan, in words. Nothing here runs unless it is called, and nothing
// here knows a place: it reads the layout a place brings and the office that was built of it.
//
//   const { audit } = await import("/office/audit.js");
//   audit(office.place, office.office)      // in the page; a list of sentences, empty when the plan is sound
//
// To run it by hand against a demo server and a headless Chrome (tools/check/page.mjs says how
// to start one), put this in a file and hand it to page.mjs:
//
//   export default async (page, [place = "boise"]) => {
//     await page.nav(`http://127.0.0.1:4478/?place=${place}`, 4000);
//     return page.eval(`import("/office/audit.js").then((m) => m.audit(office.place, office.office))`);
//   };
//
// Each fault is one sentence a person can act on: what, where, in which room. Places are given
// in the plan's own coordinates (the numbers in the place's layout.js; `lookAt` of page.mjs and
// look.mjs take the same), lengths in metres.
//
// What it looks for:
//
//   furniture   a piece, a desk or a chair that stands in a wall, through a pane, a window or a
//               door, in another piece, or on no floor at all. What a piece takes up is what its
//               kind says people walk round (`block`, `blockAt`) and where it seats them (`seat`):
//               every kind is asked by being built once more into a batch that keeps nothing.
//               They are asked for today and for every other day of the year, since what the
//               calendar brings in stands somewhere too; a fault of another day says which.
//   on walls    a poster, the gilt frame, a decal or whatever of the place's own says that it
//               hangs (`builders.<kind>.hung`) with no wall behind part of it (a corner, a door,
//               a window), with a pane, a wall or a piece of furniture across it, or with
//               another one over it
//   rooms       a room people walk in that nobody can walk into from a lift, or a patch of its
//               floor that is shut off; a room nobody walks in (its floor says so: the hatched
//               "closed", stairs, a server closet) that has not even a closed door; a room with
//               nothing in it. A corridor may be empty.
//   doors       a closed door nobody can get to from either side, or with no room behind it. A
//               door in the outer edge of the floor leads out of the plan, and that is no fault.
//   edges       floor that ends in nothing: no wall, pane or rail along it and no room beyond;
//               two rects of rooms that do not quite meet, with a strip of no floor between
//               them; a rect with no area
//   spots       a spot where people are sent to stand that is in a wall or a piece of furniture;
//               a lift that cannot be walked to from the first one
//   lifts       the five things a lift is drawn as, where they do not agree: a door that lies in
//               its wall or has no wall at an end, a car that is not behind its door or not in
//               its shaft, a place to wait that is not in front of the door on floor one can
//               stand on, a shaft with no room of floor "lift" over it
//
// What it does not judge: how anything looks, whether a floor finish ends in the right place,
// what hangs higher than the walls are cut, and anything out of doors. Every seat within reach
// of a lift is `npm run check`'s own question.
import { WALL_H } from "./build.js";
import { KINDS } from "./furniture/index.js";
import { seeded } from "./geo.js";
import { C } from "./palette.js";
import { FACING, itemsOf, planScale } from "./plan.js";
import { today } from "./seasons.js";

/** The floors people walk on. The same list as in build.js, which keeps its own to itself. */
const WALKED = new Set(["carpet", "corridor", "oak", "tile"]);
/** What hangs flat on a wall: how wide it is in metres, how high its foot and its top. These are judged as hung, not as standing. */
const HUNG = {
  poster: () => ({ wide: 0.6, low: 0.4, high: 1.2 }),
  frame: () => ({ wide: 0.552, low: 0.464, high: 1.166 }),
  decal: (it) => ({ wide: it.w, low: it.y - it.h / 2, high: it.y + it.h / 2 }),
};
/**
 * How an item of a place's layout hangs, `(item) => ({ wide, low, high })`, or null for one that
 * stands: a kind of Hotdesk's own above, or one of the place's that says so itself
 * (`builders.<kind>.hung`, the top of build.js).
 */
function hangs(place, it) {
  if (Object.hasOwn(HUNG, it.t)) return HUNG[it.t];
  const own = Object.hasOwn(KINDS, it.t) ? null : place.builders?.[it.t]?.hung;
  return typeof own === "function" ? own : null;
}
/**
 * How far one thing may stand in another before it is a fault, in metres: flush is not through.
 * A wall or a window's parapet swallows a little more than a pane does before anybody sees it,
 * and two desks pushed together are one white top wherever the booking map set their dots a
 * hand too close.
 */
const SLACK = 0.05, WALL_SLACK = 0.08, DESK_SLACK = 0.12;
/** Half of how thick a pane, a window's parapet and a door leaf are drawn. */
const THICK = { glass: 0.025, window: 0.08, door: 0.03 };
/** Half the width of a chair, for one that stands by itself. */
const CHAIR = 0.24;
/** The smallest patch of floor worth a sentence, in square metres. */
const PATCH = 1;
/** How far from the line of a closed door somebody stands who is in front of it, in metres. */
const DOORSTEP = 0.45;

// --- shapes on the floor: a rect { x0, z0, x1, z1 } or a disc { x, z, r }, in metres ----------------

const middle = (s) => (s.r === undefined ? { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 } : { x: s.x, z: s.z });
const inRect = (R, x, z, grow = 0) => x > R.x0 - grow && x < R.x1 + grow && z > R.z0 - grow && z < R.z1 + grow;
const inside = (s, x, z) => (s.r === undefined ? inRect(s, x, z) : Math.hypot(x - s.x, z - s.z) < s.r);
/** The rect round a shape. */
const bounds = (s) => (s.r === undefined ? s : { x0: s.x - s.r, z0: s.z - s.r, x1: s.x + s.r, z1: s.z + s.r });
const capital = (text) => text[0].toUpperCase() + text.slice(1);

/** How far two shapes stand in each other: the least one of them would have to move to be clear, 0 when they are apart. */
function into(a, b) {
  if (a.r !== undefined && b.r !== undefined) return Math.max(0, a.r + b.r - Math.hypot(a.x - b.x, a.z - b.z));
  if (a.r !== undefined) return into(b, a);
  if (b.r !== undefined) { // a rect and a disc
    const nx = Math.min(a.x1, Math.max(a.x0, b.x)), nz = Math.min(a.z1, Math.max(a.z0, b.z));
    const away = Math.hypot(b.x - nx, b.z - nz);
    if (away > 0) return Math.max(0, b.r - away);
    return b.r + Math.min(b.x - a.x0, a.x1 - b.x, b.z - a.z0, a.z1 - b.z);
  }
  if (a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0) return 0;
  return Math.min(a.x1 - b.x0, b.x1 - a.x0, a.z1 - b.z0, b.z1 - a.z0);
}

/** How far the point (x, z) is from the segment a-b. */
function off(x, z, [ax, az, bx, bz]) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

/** How much of the segment a-b lies inside the rect R, in metres. */
function within(R, [ax, az, bx, bz]) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - R.x0], [dx, R.x1 - ax], [-dz, az - R.z0], [dz, R.z1 - az]]) {
    if (p === 0) { if (q < 0) return 0; continue; }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return Math.max(0, t1 - t0) * Math.hypot(dx, dz);
}

/** The rect of something `half` thick on either side of a segment that runs along one of the plan's axes. */
const strip = ([ax, az, bx, bz], half) => ({
  x0: Math.min(ax, bx) - (ax === bx ? half : 0), x1: Math.max(ax, bx) + (ax === bx ? half : 0),
  z0: Math.min(az, bz) - (az === bz ? half : 0), z1: Math.max(az, bz) + (az === bz ? half : 0),
});

/**
 * How far a shape stands in something `half` thick on either side of the segment `s`: a pane, a
 * parapet, a door leaf. One that runs along the plan's axes is a thin rect; any other is taken
 * as a line the shape has to keep off.
 */
function through(shape, s, half) {
  if (s[0] === s[2] || s[1] === s[3]) return into(shape, strip(s, half));
  if (shape.r !== undefined) return Math.max(0, shape.r - off(shape.x, shape.z, s));
  const inner = { x0: shape.x0 + SLACK, z0: shape.z0 + SLACK, x1: shape.x1 - SLACK, z1: shape.z1 - SLACK };
  return inner.x1 > inner.x0 && inner.z1 > inner.z0 && within(inner, s) > 0.02 ? 2 * SLACK : 0;
}

// --- asking the kinds what they put on the floor -------------------------------------------------------

/**
 * A batch that keeps nothing: it has a batch's frames (`in`, `world`, as geo.js has them), and
 * whatever else is asked of it is done by doing nothing.
 */
function hollow() {
  const frames = [{ x: 0, z: 0, ry: 0 }];
  const world = (x, z, ry = 0) => {
    const f = frames.at(-1), cos = Math.cos(f.ry), sin = Math.sin(f.ry);
    return { x: f.x + x * cos + z * sin, z: f.z - x * sin + z * cos, ry: f.ry + ry };
  };
  const own = {
    world,
    in(x, z, ry, fn) {
      frames.push(world(x, z, ry));
      try { fn(batch); } finally { frames.pop(); }
      return batch;
    },
  };
  const batch = new Proxy(own, { get: (target, name) => (name in target ? target[name] : typeof name === "symbol" ? undefined : () => batch) });
  return batch;
}

/**
 * `(day) => pieces`: every item of the place's FURNITURE with what its kind puts on the floor
 * that day, `blocks` (what people walk round) and `seats`. The kinds are handed the kit build.js
 * hands them, with batches that keep nothing; a kind that cannot be asked that way is taken at
 * its plan rect or circle. What hangs on a wall (HUNG) is not asked: it stands on nothing.
 *
 * A kind is built once for every answer of the calendar it reads, not once a day: what it asks
 * of the calendar is noted, and a day on which all of that is as it was gets the same piece
 * (the very same object, so two days can be told apart by their pieces).
 */
function furnisher(place, { wx, wz, wlen }) {
  const L = place.layout, { PX_PER_M } = L, FURNITURE = itemsOf(L.FURNITURE);
  const rect = ([x0, y0, x1, y1]) => {
    const a = wx(x0), b = wx(x1), c = wz(y0), d = wz(y1);
    return { x0: a, x1: b, z0: c, z1: d, cx: (a + b) / 2, cz: (c + d) / 2, w: b - a, d: d - c };
  };
  const oriented = (r, f) => {
    const R = rect(r), sideways = f === "e" || f === "w";
    return { cx: R.cx, cz: R.cz, ry: FACING[f], w: sideways ? R.d : R.w, d: sideways ? R.w : R.d, R };
  };
  const stairwell = ([x0, y0, x1, y1]) => [x0, (y0 + y1) / 2 + 0.1 * PX_PER_M, x1, y1];
  const groundY = -(L.STOREY ?? 3.6);
  const marks = { screens: [], racks: [], decals: [], lifts: [], boards: null, frame: null, notice: null, closet: null, season: null };
  const b = hollow(), glow = hollow();
  const lit = (from, fn) => { const w = from.world(0, 0); glow.in(w.x, w.z, w.ry, fn); };
  const said = (value) => JSON.stringify(value) ?? String(value);
  /** One item built on a day whose calendar says `flags`: the piece, and what was asked of the calendar for it. */
  const build = (it, flags) => {
    const piece = { it, blocks: [], seats: [], hung: Boolean(hangs(place, it)) }, asked = new Map();
    if (piece.hung) return { piece, asked };
    const season = new Proxy(flags, {
      get(target, key) { if (typeof key === "string") asked.set(key, said(target[key])); return target[key]; },
      ownKeys(target) { for (const key of Object.keys(target)) asked.set(key, said(target[key])); return Reflect.ownKeys(target); },
    });
    const kit = {
      b, glow, glass: hollow(), frost: hollow(), outside: hollow(), outsideGlow: hollow(), lit, wx, wz, wlen, rect, oriented, FACING, C, WALL_H, groundY,
      seat: (s) => piece.seats.push({ x: s.x, z: s.z, rot: s.rot ?? 0 }),
      block: (R, grow = 0) => piece.blocks.push({ x0: Math.min(R.x0, R.x1) - grow, z0: Math.min(R.z0, R.z1) - grow, x1: Math.max(R.x0, R.x1) + grow, z1: Math.max(R.z0, R.z1) + grow }),
      blockAt: (x, z, r) => piece.blocks.push({ x, z, r }),
      pools: [], extras: [], marks: { ...marks, season }, season, place, rnd: seeded(JSON.stringify(it)),
      hang: () => () => {}, boardMaterial: null, stairwell, flight: -groundY / 2,
    };
    try {
      (KINDS[it.t] ?? place.builders?.[it.t])(kit, it);
    } catch {
      piece.blocks = it.r ? [rect(it.r)] : it.c && it.rad ? [{ x: wx(it.c[0]), z: wz(it.c[1]), r: wlen(it.rad) }] : [];
      piece.seats = [];
    }
    return { piece, asked };
  };
  const built = FURNITURE.map(() => []); // for every item, what it has been built as so far
  return (day) => {
    const flags = place.calendar?.(day) ?? { month: day.getMonth() };
    return FURNITURE.map((it, i) => {
      let known = built[i].find(({ asked }) => [...asked].every(([key, value]) => said(flags[key]) === value));
      if (!known) built[i].push(known = build(it, flags));
      return known.piece;
    });
  };
}

// --- the audit -------------------------------------------------------------------------------------

/**
 * @param place one of web/places/, loaded: `office.place` in the page
 * @param office the office built of it (build.js): `office.office` in the page
 * @returns what is wrong with the plan, a sentence each; empty when it is sound
 */
export function audit(place, office) {
  const L = place.layout;
  const { LIFTS = [], LIFT_SHAFTS = {}, PARTITIONS = [], PX_PER_M, ORIGIN, ROOMS = [], SPOTS = {}, WALLS = [] } = L;
  const FURNITURE = itemsOf(L.FURNITURE);
  const scale = planScale(L), { wx, wz } = scale;
  const faults = [];

  // --- words ---
  const num = (v) => String(Math.round(v * 10) / 10);
  const at = (x, z) => `plan [${num(ORIGIN[0] + x * PX_PER_M)}, ${num(ORIGIN[1] + z * PX_PER_M)}]`;
  const span = (R) => `${at(R.x0, R.z0)} to ${at(R.x1, R.z1).slice(5)}`;
  const m = (v) => `${v.toFixed(2)} m`;
  const list = (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
  /** An item of the layout by its kind and the numbers it has there. */
  const label = (it) => {
    const what = `the ${it.t}${it.kind ? ` (${it.kind})` : ""}${it.art ? ` "${it.art}"` : ""}`;
    const spot = it.r ?? it.s ? `[${(it.r ?? it.s).slice(0, 2).join(", ")}] to [${(it.r ?? it.s).slice(2, 4).join(", ")}]` : `[${(it.p ?? it.c ?? []).slice(0, 2).join(", ")}]`;
    return `${what} at plan ${spot}`;
  };

  // --- what the plan is made of, in metres ---
  const metres = ([x0, y0, x1, y1]) => ({ x0: wx(Math.min(x0, x1)), z0: wz(Math.min(y0, y1)), x1: wx(Math.max(x0, x1)), z1: wz(Math.max(y0, y1)) });
  const segment = ([x0, y0, x1, y1]) => [wx(x0), wz(y0), wx(x1), wz(y1)];
  const rooms = ROOMS.map((room) => ({ room, rects: room.rects.map(metres), walked: WALKED.has(room.floor), name: `"${room.title ?? room.id}" (${room.id})` }));
  const roomAt = (x, z, grow = 0) => rooms.find((room) => room.rects.some((R) => inRect(R, x, z, grow))) ?? null;
  const where = (x, z) => { const room = roomAt(x, z, 0.11); return room ? `in ${room.name}` : "on no room's floor"; };
  const walls = [
    ...WALLS.map(([x, y, w, h]) => ({ ...metres([x, y, x + w, y + h]), name: "the wall" })),
    ...Object.values(LIFT_SHAFTS).map((r) => ({ ...metres(r), name: "the lift shaft", shaft: true })),
  ];
  for (const wall of walls) wall.name += ` at ${span(wall)}`;
  const WORD = { glass: "the pane of glass", window: "the window", door: "the door" };
  const panes = PARTITIONS.map(({ kind, s }) => ({ kind, s: segment(s), half: THICK[kind] ?? 0.03, name: `${WORD[kind] ?? `the ${kind}`} at plan [${s[0]}, ${s[1]}] to [${s[2]}, ${s[3]}]` }));
  const closedDoors = panes.filter((pane) => pane.kind === "door");
  const liftDoors = LIFTS.map((lift) => segment(lift.door));
  const cars = LIFTS.map((lift) => metres(lift.car));
  /** What solid thing a shape stands in furthest, and how far: a wall, a pane, a window, a door. */
  const struck = (shape) => {
    let worst = null;
    for (const wall of walls) {
      const depth = into(shape, wall);
      if (depth > (worst?.depth ?? WALL_SLACK)) worst = { depth, name: wall.name };
    }
    for (const pane of panes) {
      const depth = through(shape, pane.s, pane.half);
      if (depth > (worst?.depth ?? (pane.kind === "window" ? WALL_SLACK : SLACK))) worst = { depth, name: pane.name }; // a parapet is as good as a wall
    }
    return worst;
  };

  // --- the desks and their chairs: they stand where they stand whatever the day ---
  const desks = [];
  const [deskAcross, deskAlong] = (L.DESK_SIZE ?? [0.8 * PX_PER_M, 1.6 * PX_PER_M]).map((v) => v / PX_PER_M / 2 - 0.01);
  for (const desk of office.desks ?? []) {
    const sideways = Math.abs(Math.sin(desk.rot)) > 0.5; // whoever sits there looks east or west
    const hx = sideways ? deskAcross : deskAlong, hz = sideways ? deskAlong : deskAcross;
    desks.push({ name: `desk ${desk.id} at ${at(desk.x, desk.z)}`, shape: { x0: desk.x - hx, z0: desk.z - hz, x1: desk.x + hx, z1: desk.z + hz }, owner: desk, desk });
    if (desk.seat) desks.push({ name: `the chair of desk ${desk.id} at ${at(desk.seat.x, desk.seat.z)}`, shape: { x: desk.seat.x, z: desk.seat.z, r: CHAIR }, owner: desk, chair: true, desk });
  }
  /** Everything that stands on the floor when the furniture is `all`: { name, shape, owner, chair?, desk? }. */
  const standing = (all) => {
    const things = [];
    for (const piece of all) {
      const name = label(piece.it);
      for (const shape of piece.blocks) things.push({ name, shape, owner: piece });
      // a chair that stands by itself; where one sits on a sofa or a bench is part of that piece
      for (const seat of piece.seats) if (!piece.blocks.some((shape) => inside(shape, seat.x, seat.z))) things.push({ name, shape: { x: seat.x, z: seat.z, r: CHAIR }, owner: piece, chair: true });
    }
    return [...things, ...desks];
  };

  /** What is wrong with what stands on the floor and hangs on the walls when the furniture is `all`. */
  const furnished = (all) => {
    const found = [], things = standing(all), said = new Set(); // one sentence for a piece that is in a wall with several of its parts
    for (const thing of things) {
      const { x, z } = middle(thing.shape), hit = struck(thing.shape);
      if (hit && !said.has(`${thing.name}|${hit.name}`)) {
        said.add(`${thing.name}|${hit.name}`);
        found.push(`${capital(thing.name)} stands ${m(hit.depth)} into ${hit.name}, ${where(x, z)}.`);
      } else if (!hit && !roomAt(x, z, 0.11) && !said.has(`${thing.name}|floor`)) {
        said.add(`${thing.name}|floor`);
        found.push(`${capital(thing.name)} stands on no room's floor.`);
      }
    }
    for (const { desk } of desks.filter((thing) => thing.chair)) { // a chair beyond a wall is not at its desk
      const line = [desk.x, desk.z, desk.seat.x, desk.seat.z];
      const between = walls.find((R) => within(R, line) > SLACK) ?? panes.find((pane) => within(strip(pane.s, 0.01), line) > 0);
      if (between) found.push(`Desk ${desk.id} at ${at(desk.x, desk.z)} has ${between.name} between it and its chair, ${where(desk.x, desk.z)}.`);
    }
    for (let i = 0; i < things.length; i++) {
      for (let j = i + 1; j < things.length; j++) {
        const a = things[i], b = things[j];
        if (a.owner === b.owner || (a.chair && b.chair)) continue; // two chairs may touch
        // a chair is pushed in as far as the table's edge: it is in the table when whoever sits on it would be
        const [chair, other] = a.chair ? [a, b] : [b, a];
        if (chair.chair && !inside(other.shape, chair.shape.x, chair.shape.z)) continue;
        const depth = into(a.shape, b.shape), key = `${a.name}|${b.name}`;
        if (depth <= (a.desk && b.desk ? DESK_SLACK : SLACK) || said.has(key)) continue;
        said.add(key);
        const { x, z } = middle(chair.shape);
        if (chair.chair) found.push(`${capital(chair.name)} stands in ${other.name}, ${where(x, z)}: whoever sits there sits in it.`);
        else found.push(`${capital(a.name)} and ${b.name} stand ${m(depth)} into each other, ${where(x, z)}.`);
      }
    }

    // what hangs on the walls
    const hung = all.filter((piece) => piece.hung && piece.it.p && Object.hasOwn(FACING, piece.it.f)).map(({ it }) => {
      const ry = FACING[it.f], size = hangs(place, it)(it);
      return { it, name: label(it), x: wx(it.p[0]), z: wz(it.p[1]), nx: Math.sin(ry), nz: Math.cos(ry), tx: Math.cos(ry), tz: -Math.sin(ry), half: size.wide / 2, low: size.low, high: size.high, out: it.off ?? 0 };
    });
    hung.forEach((h, k) => {
      const Name = capital(h.name), room = where(h.x + h.nx * 0.3, h.z + h.nz * 0.3);
      /** A point of the plan from one of this thing's own: `u` along the wall from its middle, `v` out from the wall. */
      const point = (u, v) => [h.x + h.tx * u + h.nx * v, h.z + h.tz * u + h.nz * v];
      /** A point of the plan in this thing's own frame: [along the wall, out from it]. */
      const own = (x, z) => [(x - h.x) * h.tx + (z - h.z) * h.tz, (x - h.x) * h.nx + (z - h.z) * h.nz];
      /** A shape of the plan in this thing's own frame, as the rect round it. */
      const local = (shape) => {
        const R = bounds(shape), corners = [[R.x0, R.z0], [R.x1, R.z0], [R.x0, R.z1], [R.x1, R.z1]].map(([x, z]) => own(x, z));
        return { x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), z0: Math.min(...corners.map((c) => c[1])), z1: Math.max(...corners.map((c) => c[1])) };
      };
      // what is behind it, at five places across its width: a wall, else whatever pane or door it lies against
      const behind = [-1, -0.5, 0, 0.5, 1].map((step) => {
        const u = step * (h.half - 0.03);
        if ([0.03, 0.08, 0.14].some((d) => walls.some((R) => inRect(R, ...point(u, -d))))) return "the wall";
        const [x, z] = point(u, 0);
        return panes.find((pane) => off(x, z, pane.s) <= h.out + 0.2)?.name ?? (liftDoors.some((s) => off(x, z, s) <= 0.2) ? "a lift's door" : "nothing");
      });
      const backs = [...new Set(behind)];
      if (backs.length === 1 && backs[0] === "nothing") found.push(`${Name} hangs on nothing, ${room}: there is no wall behind it.`);
      else if (backs.length > 1 && backs.includes("nothing")) found.push(`${Name} hangs past the end of ${backs.find((back) => back !== "nothing")}, ${room}: part of its ${m(2 * h.half)} has nothing behind it (a corner, or a way through).`);
      else if (backs.length > 1) found.push(`${Name} hangs across ${list(backs.filter((back) => back !== "the wall"))} and ${backs.includes("the wall") ? "the wall beside it" : "what is beside it"}, ${room}.`);
      else if (h.it.t !== "decal" && backs[0] !== "the wall") found.push(`${Name} hangs on ${backs[0]}, ${room}, and not on a wall.`); // a notice is stuck on whatever is there, a picture needs a wall
      // what stands across it: a wall or a pane that meets its wall there, a piece of furniture in front of it
      const face = { x0: -h.half + 0.02, x1: h.half - 0.02, z0: h.out + 0.04, z1: h.out + 0.3 };
      const across = walls.find((R) => into(local(R), face) > 0.01) ?? panes.find((pane) => within(face, [...own(pane.s[0], pane.s[1]), ...own(pane.s[2], pane.s[3])]) > 0.01);
      if (across) found.push(`${Name} has ${across.name} standing across it, ${room}.`);
      const before = h.low < WALL_H && things.find((thing) => into(local(thing.shape), { x0: -h.half + 0.05, x1: h.half - 0.05, z0: h.out, z1: h.out + 0.25 }) > 0.03);
      if (before) found.push(`${Name} has ${before.name} standing in front of it, ${room}.`);
      for (const other of hung.slice(k + 1)) { // and one over another on the same wall
        if (other.nx * h.nx + other.nz * h.nz < 0.9) continue;
        const [du, dv] = own(other.x, other.z).map(Math.abs);
        if (dv < 0.15 && du < h.half + other.half - 0.01 && Math.min(h.high, other.high) - Math.max(h.low, other.low) > 0.01) found.push(`${Name} and ${other.name} hang over each other, ${room}.`);
      }
    });
    return found;
  };

  // --- the furniture today, and on every other day of the year ---
  const now = today(), pieces = furnisher(place, scale), furniture = pieces(now);
  const days = [now];
  for (let day = new Date(now.getFullYear(), 0, 1, 12); day.getFullYear() === now.getFullYear(); day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12)) days.push(day);
  const ids = new Map(), looked = new Set(), first = new Map(); // a number for each piece; the sets of pieces looked at so far; each fault and the first day it was found on
  for (const day of days) {
    const all = pieces(day), stood = all.map((piece) => ids.get(piece) ?? ids.set(piece, ids.size).get(piece)).join();
    if (looked.has(stood)) continue;
    looked.add(stood);
    for (const fault of furnished(all)) if (!first.has(fault)) first.set(fault, day);
  }
  for (const [fault, day] of first) faults.push(day === now ? fault : `${fault} (So on ${day.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.)`);

  // --- where one can walk: the office's own grid, and what of it a lift reaches ---
  const nav = office.nav, { w, h, cell, blocked, clearance } = nav, count = w * h;
  const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  /** Every cell that can be walked to from the cells `from` over cells `may` allows: `seen` a row of 0 and 1, `cells` their list. */
  const flood = (from, may) => {
    const seen = new Uint8Array(count), cells = [];
    for (const i of from) if (i >= 0 && !seen[i] && may(i)) { seen[i] = 1; cells.push(i); }
    for (let k = 0; k < cells.length; k++) {
      const i = cells[k], x = i % w, z = (i / w) | 0;
      for (const [dx, dz] of STEPS) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const j = nz * w + nx;
        if (seen[j] || !may(j)) continue;
        if (dx && dz && (!may(z * w + nx) || !may(nz * w + x))) continue; // no squeezing past corners, as people do not
        seen[j] = 1;
        cells.push(j);
      }
    }
    return { seen, cells };
  };
  const lifts = office.spots?.lifts ?? [];
  const waits = lifts.map((lift) => { const near = nav.nearest(lift.wait.x, lift.wait.z, 1, 1.5); return near ? nav.index(near.x, near.z) : -1; });
  const reach = flood(waits.slice(0, 1), (i) => !blocked[i]).seen;
  if (!(waits[0] >= 0)) faults.push("There is no floor to stand on in front of the first lift: nothing can be said about where one can walk.");
  waits.forEach((i, k) => {
    if (k && waits[0] >= 0 && !(i >= 0 && reach[i])) faults.push(`The lift whose door is at ${at(lifts[k].door.x, lifts[k].door.z)} cannot be walked to from the first lift, at ${at(lifts[0].door.x, lifts[0].door.z)}.`);
  });
  /** True when floor a lift reaches lies within `far` metres of (x, z). */
  const reached = (x, z, far = 0.3) => {
    const n = Math.ceil(far / cell), cx = Math.floor((x - nav.minX) / cell), cz = Math.floor((z - nav.minZ) / cell);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const nx = cx + dx, nz = cz + dz;
      if (nx >= 0 && nz >= 0 && nx < w && nz < h && reach[nz * w + nx]) return true;
    }
    return false;
  };
  const cellRoom = new Array(count); // which room each cell's middle is in
  for (let i = 0; i < count; i++) { const p = nav.point(i); cellRoom[i] = roomAt(p.x, p.z) ?? roomAt(p.x, p.z, cell / 2 + 0.01); }
  const entered = new Set(); // the rooms with floor a lift reaches
  for (let i = 0; i < count; i++) if (reach[i]) entered.add(cellRoom[i]);

  /**
   * Why nobody gets from the floor a lift reaches to the cells `patch`, where that can be said: a
   * strip no room covers lies between the two. Looked for by walking straight out of the patch,
   * up to `FAR` metres, over cells that are no room's and have neither a wall nor a pane on them.
   */
  const FAR = 1.6;
  const edged = (p) => walls.some((R) => inRect(R, p.x, p.z, cell / 2)) || panes.some((pane) => off(p.x, p.z, pane.s) <= cell / 2 + 0.13);
  const floorless = (patch) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, wide = Infinity;
    for (const i of patch) {
      const x = i % w, z = (i / w) | 0;
      for (const [dx, dz] of STEPS.slice(0, 4)) {
        const crossed = [];
        for (let n = 1; n * cell <= FAR; n++) {
          const nx = x + dx * n, nz = z + dz * n;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) break;
          const j = nz * w + nx;
          if (reach[j]) {
            if (!crossed.length) break;
            for (const c of crossed) { x0 = Math.min(x0, c.x); z0 = Math.min(z0, c.z); x1 = Math.max(x1, c.x); z1 = Math.max(z1, c.z); }
            wide = Math.min(wide, crossed.length * cell);
            break;
          }
          if (!blocked[j]) break; // floor one can walk on that no lift reaches: more of the same
          const p = nav.point(j);
          if (edged(p)) break;
          if (!roomAt(p.x, p.z)) crossed.push(p);
        }
      }
    }
    return wide < Infinity ? `a strip that no room's floor covers, about ${m(wide)} wide, lies between it and the rest along ${span({ x0: x0 - cell / 2, z0: z0 - cell / 2, x1: x1 + cell / 2, z1: z1 + cell / 2 })}: make the rects of the rooms on either side meet` : null;
  };

  // floor nobody can get to: a whole room, or a patch of one that somebody could stand in
  if (waits[0] >= 0) {
    const lost = new Uint8Array(count), stranded = new Set(); // cells looked at; rooms said to be out of reach as a whole
    for (let i = 0; i < count; i++) {
      if (blocked[i] || reach[i] || lost[i]) continue;
      const patch = flood([i], (j) => !blocked[j] && !reach[j]).cells;
      for (const j of patch) lost[j] = 1;
      if (patch.length * cell * cell < PATCH || !patch.some((j) => clearance[j] >= 2)) continue;
      const tally = new Map();
      let sx = 0, sz = 0;
      for (const j of patch) { const p = nav.point(j); sx += p.x; sz += p.z; tally.set(cellRoom[j], (tally.get(cellRoom[j]) ?? 0) + 1); }
      const room = [...tally].sort((a, b) => b[1] - a[1])[0][0];
      const doors = closedDoors.filter((door) => patch.some((j) => { const p = nav.point(j); return off(p.x, p.z, door.s) < DOORSTEP; }));
      const why = doors.length && room ? `it lies behind ${list(doors.map((door) => door.name))}, shut, and its floor ("${room?.room.floor}") is one people walk on`
        : floorless(patch) ?? "nothing leads there (a way in is a gap in the walls and panes round it, at least half a metre wide)";
      if (room && !entered.has(room)) {
        if (!stranded.has(room)) faults.push(`Nobody can walk into ${room.name} from a lift: ${why}.`);
        stranded.add(room);
      } else faults.push(`${(patch.length * cell * cell).toFixed(1)} m² of floor ${room ? `in ${room.name}` : "of no room"} round ${at(sx / patch.length, sz / patch.length)} cannot be walked to from a lift: ${why}.`);
    }
    // and a room so small or so full that no patch of it was worth a sentence
    for (const room of rooms) if (room.walked && !stranded.has(room) && !entered.has(room)) faults.push(`Nobody can walk into ${room.name} from a lift: nothing leads there.`);
  }

  // closed doors: somebody must be able to stand in front of one, and there must be a room behind it
  const building = new Uint8Array(count); // a room's floor, a wall or a shaft
  for (let i = 0; i < count; i++) { const p = nav.point(i); building[i] = cellRoom[i] || walls.some((R) => inRect(R, p.x, p.z, cell / 2)) ? 1 : 0; }
  const rim = [];
  for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x);
  for (let z = 0; z < h; z++) rim.push(z * w, z * w + w - 1);
  const outdoors = flood(rim, (i) => !building[i]).seen;
  /** The two sides of a closed door: where one would stand, whether a lift's floor comes up to it, the room or the wall there, whether it is out of doors. */
  const sides = (door) => {
    const [ax, az, bx, bz] = door.s, len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len, nz = (bx - ax) / len;
    return [1, -1].map((side) => {
      const along = [0.25, 0.5, 0.75].map((t) => [ax + (bx - ax) * t + side * nx * DOORSTEP, az + (bz - az) * t + side * nz * DOORSTEP]);
      const [x, z] = along[1], i = nav.index(x, z);
      return { x, z, front: along.some(([px, pz]) => reached(px, pz)), room: roomAt(x, z, 0.05), wall: walls.find((R) => inRect(R, x, z)), out: i < 0 || Boolean(outdoors[i]) };
    });
  };
  for (const door of closedDoors) {
    const [a, b] = sides(door);
    if (!a.front && !b.front) { faults.push(`${capital(door.name)} cannot be got to from either side: there is no floor to walk on in front of it.`); continue; }
    for (const [near, far] of [[a, b], [b, a]]) {
      if (!near.front || far.front || far.room || far.out) continue;
      faults.push(`${capital(door.name)} leads from ${near.room?.name ?? "the floor"} into nothing: behind it is ${far.wall ? far.wall.name : "neither a room nor the outside of the building"}.`);
    }
  }

  // a room nobody walks in has a door all the same, unless a lift runs in it
  for (const room of rooms) {
    const holds = (x, z, grow = 0) => room.rects.some((R) => inRect(R, x, z, grow));
    if (room.walked || cars.some((car) => holds(middle(car).x, middle(car).z))) continue;
    const door = closedDoors.some((d) => { const [a, b] = sides(d); return (a.front && holds(b.x, b.z, 0.3)) || (b.front && holds(a.x, a.z, 0.3)); });
    if (!door) faults.push(`${capital(room.name)}, ${list(room.rects.map(span))}, has no way in: nobody walks on its floor ("${room.room.floor}"), and there is not even a closed door on it that somebody could get to.`);
  }

  // a room with nothing in it (a corridor is a way through, and may be empty)
  const somewhere = (it) => (it.r ? middle(metres(it.r)) : it.s ? middle(metres(it.s)) : it.p ?? it.c ? { x: wx((it.p ?? it.c)[0]), z: wz((it.p ?? it.c)[1]) } : null);
  const anchors = [
    ...furniture.filter((piece) => !piece.hung).map(({ it, blocks, seats }) => (blocks[0] ? middle(blocks[0]) : seats[0] ?? somewhere(it))).filter(Boolean),
    ...(office.desks ?? []),
    ...Object.values(SPOTS).flatMap((spots) => (spots ?? []).map(([sx, sy]) => ({ x: wx(sx), z: wz(sy) }))),
  ];
  for (const room of rooms) {
    if (!room.walked || room.room.floor === "corridor" || anchors.some((a) => room.rects.some((R) => inRect(R, a.x, a.z)))) continue;
    faults.push(`${capital(room.name)}, ${list(room.rects.map(span))}, has nothing in it: no furniture, no desk, and nowhere anybody goes to stand.`);
  }

  // floor that ends in nothing: beyond its edge neither a room nor anything that stands on the edge
  const wells = FURNITURE.filter((it) => it.t === "stairs" && it.r).map((it) => metres(it.r));
  const rails = [...panes.map((pane) => pane.s), ...liftDoors, ...FURNITURE.filter((it) => it.s).map((it) => segment(it.s))];
  const bare = new Uint8Array(count), edge = new Map(); // cells beyond the floor with nothing on them; each with the room whose floor ends there
  for (let i = 0; i < count; i++) {
    if (!reach[i]) continue;
    const x = i % w, z = (i / w) | 0;
    for (const [dx, dz] of STEPS.slice(0, 4)) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const j = nz * w + nx, p = nav.point(j);
      if (!blocked[j] || bare[j] || roomAt(p.x, p.z)) continue; // (its middle on a room's floor: an edge that lies along the grid's own lines is an edge all the same)
      if (walls.some((R) => inRect(R, p.x, p.z, cell / 2 + 0.08)) || wells.some((R) => inRect(R, p.x, p.z, cell)) || rails.some((s) => off(p.x, p.z, s) <= cell / 2 + 0.13)) continue;
      bare[j] = 1;
      edge.set(j, cellRoom[i]);
    }
  }
  const told = new Uint8Array(count);
  for (const [i, room] of edge) {
    if (told[i]) continue;
    const run = flood([i], (j) => bare[j] === 1).cells;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const j of run) { told[j] = 1; const p = nav.point(j); x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    const long = Math.max(x1 - x0, z1 - z0) + cell;
    if (long >= 0.6) faults.push(`The floor${room ? ` of ${room.name}` : ""} ends in nothing along ${span({ x0, z0, x1, z1 })}, ${m(long)}: no wall, pane or rail stands on that edge, and no room lies beyond it. (Where furniture stands against the edge it is not looked at.)`);
  }

  // rooms drawn so that they do not quite meet: a strip between two rects, up to STRIP wide, that neither a room nor a wall covers
  const STRIP = 0.6;
  const rects = rooms.flatMap((room) => room.rects.map((R, k) => ({ R, room, plan: room.room.rects[k] })));
  for (const { R, room, plan } of rects) if (R.x1 - R.x0 < 0.005 || R.z1 - R.z0 < 0.005) faults.push(`${capital(room.name)} has a rect with no area, [${plan.join(", ")}]: [x0, y0, x1, y1] with x1 past x0 and y1 past y0.`);
  const doorways = [...closedDoors.map((door) => door.s), ...liftDoors]; // a door has a sill of its own, and stands where two rects stop short for it
  const covered = (x, z, gap) => walls.some((wall) => inRect(wall, x, z, 0.01)) || Boolean(roomAt(x, z)) || doorways.some((d) => off(x, z, d) <= gap);
  for (const a of rects) for (const b of rects) {
    if (a === b) continue;
    for (const [lo, hi, from, to, point] of [
      [a.R.x1, b.R.x0, Math.max(a.R.z0, b.R.z0), Math.min(a.R.z1, b.R.z1), (u, v) => [u, v]], // b east of a
      [a.R.z1, b.R.z0, Math.max(a.R.x0, b.R.x0), Math.min(a.R.x1, b.R.x1), (u, v) => [v, u]], // b south of a
    ]) {
      const gap = hi - lo;
      if (gap < 0.005 || gap > STRIP || to - from < 0.3) continue;
      const open = [];
      for (let v = from + 0.05; v < to; v += 0.1) if (!covered(...point(lo + gap / 2, v), gap)) open.push(v);
      if (open.length < 3) continue;
      const [x0, z0] = point(lo, open[0] - 0.05), [x1, z1] = point(hi, open.at(-1) + 0.05);
      faults.push(`A strip ${m(gap)} wide has no floor, ${span({ x0, z0, x1, z1 })}, between ${a.room.name} and ${b.room === a.room ? "another rect of the same room" : b.room.name}: neither a room's rect nor a wall covers it. Make the two rects meet.`);
    }
  }

  // the lifts: a door in a gap of a wall, the car behind it in its shaft, somewhere to wait in front of it
  const solid = walls.filter((wall) => !wall.shaft);
  LIFTS.forEach((lift) => {
    const [ax, az, bx, bz] = segment(lift.door), len = Math.hypot(bx - ax, bz - az) || 1;
    const ux = (bx - ax) / len, uz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const name = `The lift whose door is at plan [${lift.door.slice(0, 2).join(", ")}] to [${lift.door.slice(2, 4).join(", ")}]`;
    const inWall = solid.find((R) => [0.2, 0.5, 0.8].some((t) => inRect(R, ax + (bx - ax) * t, az + (bz - az) * t)));
    if (inWall) faults.push(`${name} has its door in ${inWall.name}: a doorway is a gap in the wall (WALLS), as long as the door.`);
    else {
      for (const [ex, ez, sign] of [[ax, az, -1], [bx, bz, 1]]) {
        if (solid.some((R) => inRect(R, ex + sign * ux * 0.1, ez + sign * uz * 0.1, 0.06))) continue;
        faults.push(`${name} has no wall at the end of its door at ${at(ex, ez)}: the gap in the wall is longer than the door, or the door is not in line with it.`);
      }
    }
    const car = metres(lift.car), carAt = middle(car), shaft = LIFT_SHAFTS[lift.core] && metres(LIFT_SHAFTS[lift.core]);
    const away = Math.hypot(Math.max(car.x0 - mx, 0, mx - car.x1), Math.max(car.z0 - mz, 0, mz - car.z1));
    const along = (carAt.x - mx) * ux + (carAt.z - mz) * uz;
    if (away > 0.4 || Math.abs(along) > 0.3) faults.push(`${name} has its car, ${span(car)}, not behind the door: the car starts where the wall ends, with its middle opposite the door's (it is ${m(Math.max(away, Math.abs(along)))} off).`);
    if (!shaft) faults.push(`${name} runs in the shaft "${lift.core}", and LIFT_SHAFTS has none of that name.`);
    else if (car.x0 < shaft.x0 - 0.02 || car.z0 < shaft.z0 - 0.02 || car.x1 > shaft.x1 + 0.02 || car.z1 > shaft.z1 + 0.02) faults.push(`${name} has its car, ${span(car)}, partly outside its shaft, ${span(shaft)}.`);
    if (roomAt(carAt.x, carAt.z)?.room.floor !== "lift") faults.push(`${name} has no room with floor "lift" under its car (ROOMS): the shaft's rect is that room's as well.`);
    const wait = { x: wx(lift.wait[0]), z: wz(lift.wait[1]) }, spot = `plan [${lift.wait.join(", ")}]`;
    const out = (wait.x - mx) * -uz + (wait.z - mz) * ux, back = (carAt.x - mx) * -uz + (carAt.z - mz) * ux; // how far each is from the door's line, to one side or the other
    const beside = Math.abs((wait.x - mx) * ux + (wait.z - mz) * uz);
    const between = solid.find((R) => within(R, [wait.x, wait.z, mx, mz]) > 0.05);
    if (out * back > 0) faults.push(`${name} has its place to wait, ${spot}, on the car's side of the door: people wait in front of it.`);
    else if (beside > len / 2 + 0.3 || Math.abs(out) > 3 || Math.abs(out) < 0.3) faults.push(`${name} has its place to wait, ${spot}, not in front of the door: it is ${m(beside)} to the side of the door's middle and ${m(Math.abs(out))} out from it (straight in front, a metre or so out).`);
    else if (between) faults.push(`${name} has ${between.name} between its place to wait, ${spot}, and the door.`);
    else if (!nav.isFree(wait.x, wait.z)) faults.push(`${name} has its place to wait, ${spot}, where nobody can stand: ${roomAt(wait.x, wait.z) ? "in a wall or a piece of furniture, or right against one" : "on no room's floor"}.`);
  });

  // where people are sent to stand
  const things = standing(furniture);
  for (const [kind, spots] of Object.entries(SPOTS)) {
    if (kind === "badge") continue; // the queue is moved onto free floor when the office is built
    for (const [sx, sy] of spots ?? []) {
      const x = wx(sx), z = wz(sy);
      if (nav.isFree(x, z)) continue;
      const hit = things.find((thing) => inside(thing.shape, x, z));
      faults.push(`The "${kind}" spot at plan [${sx}, ${sy}] is not on floor one can stand on: it is ${hit ? `in ${hit.name}` : roomAt(x, z) ? "in a wall or right against one" : "on no room's floor"}.`);
    }
  }
  return faults;
}
