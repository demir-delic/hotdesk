// Tables, and what a kitchen is made of: the counter with its machine and sink, the tall
// fridge, the printer. Each kind is `kind(kit, item)`, as a place's own builders are (the top
// of build.js says what the kit holds).
import { paint } from "../geo.js";

// What the kitchen's things are made of: glazed tiles and china, the black plastic of the
// coffee machine, beans behind smoked plastic, brushed steel jugs.
const TILE = paint("#f5f5f2", 0.2), GROUT = "#d9d9d3", CHINA = paint("#fafafa", 0.25), COFFEE = paint("#3b2415", 0.3);
const MACHINE = paint("#1b1c1f", 0.3), BEANS = paint("#4a3324", 0.3), JUG = paint("#c9d0d6", 0.35, 1), DISPENSER = paint("#ecece8", 0.5);
/** How high a worktop is, and how thick. */
const WORKTOP = 0.895, SLAB = 0.04;
// And the printer: its light and its darker casing, the dark lid, the glass of its panel.
const CASE = paint("#e3e4e1", 0.5), TRIM = paint("#c9cbc8", 0.5), LID = paint("#2b2d31", 0.4), GLASS = paint("#1b1c1f", 0.1), PAPER = "#fafafa";

/**
 * A meeting table, or a desk in a booth: tops of two metres at most laid end to end, on loops
 * of steel tube that stand across it, one near each end and one under every joint. A table
 * wide enough to be sat at from both sides has a flap in each top for the cables.
 */
function meetingTable(b, C, R) {
  const along = R.w >= R.d, long = along ? R.w : R.d, wide = along ? R.d : R.w;
  b.in(R.cx, R.cz, along ? 0 : Math.PI / 2, (b) => {
    const tops = Math.ceil(long / 2.05), each = long / tops, tube = 0.05;
    const inset = Math.min(0.24, long * 0.12), half = wide / 2 - Math.min(0.14, wide * 0.14);
    for (let k = 0; k < tops; k++) {
      const x = -long / 2 + (k + 0.5) * each;
      b.box(C.deskTop, x, 0.71, 0, each, 0.03, wide);
      if (wide >= 0.9 && long >= 2) b.slab(C.steel, x, 0.74, 0, 0.3, 0.004, 0.12);
    }
    const loops = [-(long / 2 - inset), long / 2 - inset];
    for (let k = 1; k < tops; k++) loops.push(-long / 2 + k * each);
    for (const x of loops) {
      for (const s of [-1, 1]) b.box(C.deskLeg, x, 0, s * half, tube, 0.71, tube);
      b.box(C.deskLeg, x, 0, 0, tube, 0.035, 2 * half - tube); // the runner on the floor
      b.slab(C.deskLeg, x, 0.66, 0, tube - 0.01, 0.05, 2 * half - tube);
    }
    for (const s of [-1, 1]) b.slab(C.deskLeg, 0, 0.67, s * half * 0.6, long - 2 * inset, 0.04, 0.03); // what the tops are screwed to, from loop to loop
  });
}

/**
 * The cupboards under a worktop `w` wide and `d` deep, in the counter's own frame (the wall
 * behind, the fronts at +z): a plinth set back, a panel at each end, and between them units
 * of about 60 cm, each with a front that has a gap all round and a handle. The unit under
 * the machine is drawers, the one beside the sink a dishwasher with its steel strip; the
 * carcass stops short under the sink, where the bowl hangs.
 */
function cupboards(b, C, w, d, sink, machine) {
  const face = d / 2, span = w - 0.04, units = Math.max(3, Math.round(span / 0.6)), unit = span / units;
  const top = WORKTOP - SLAB, depth = d - 0.022, gap = 0.01, tall = top - 0.1 - 2 * gap;
  const under = (x) => Math.min(units - 1, Math.max(0, Math.floor((x + span / 2) / unit)));
  const front = (x, y, h) => b.box(C.anthracite, x, y, face - 0.011, unit - 0.008, h, 0.022);
  const handle = (x, y) => b.box(C.steel, x, y, face + 0.012, 0.18, 0.02, 0.024);
  b.slab(C.black, 0, 0, -0.035, span, 0.1, d - 0.07);
  for (const s of [-1, 1]) b.box(C.anthracite, s * (w / 2 - 0.01), 0, 0, 0.02, top, d);
  for (const [x0, x1, h] of [[-span / 2, sink - 0.21, top], [sink - 0.21, sink + 0.21, 0.7], [sink + 0.21, span / 2, top]]) {
    b.slab(C.black, (x0 + x1) / 2, 0.1, -0.011, x1 - x0, h - 0.1, depth);
  }
  for (let k = 0; k < units; k++) {
    const x = -span / 2 + (k + 0.5) * unit, y = 0.1 + gap;
    if (k === under(machine)) { // a shallow drawer over two deep ones
      const deep = (tall - 0.14 - 2 * gap) / 2;
      [[y, deep], [y + deep + gap, deep], [y + 2 * (deep + gap), 0.14]].forEach(([at, h]) => {
        front(x, at, h);
        handle(x, at + h - 0.065);
      });
    } else if (k === under(sink) + 1) { // the dishwasher
      front(x, y, tall - 0.11 - gap);
      b.box(C.steel, x, y + tall - 0.11, face - 0.011, unit - 0.008, 0.11, 0.022);
      handle(x, y + tall - 0.19);
    } else {
      front(x, y, tall);
      handle(x, y + tall - 0.065);
    }
  }
}

/**
 * The worktop, with the hole the sink hangs in, and the sink: a steel bowl with its rim on
 * the worktop, a drain, and a tap behind it with the spout over the bowl. `x`, `z` is the
 * middle of the bowl.
 */
function worktop(b, C, w, d, x, z) {
  const y = WORKTOP - SLAB, back = -d / 2, nose = d / 2 + 0.03, bx = 0.2, bz = 0.17, deep = 0.15;
  const piece = (look, x0, x1, z0, z1, y, h) => b.slab(look, (x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, h, z1 - z0);
  // the front edge is one eased length; the rest is laid behind it in pieces round the hole
  b.box(C.worktop, 0, y, nose - 0.03, w + 0.02, SLAB, 0.06);
  const edge = nose - 0.06 + SLAB * 0.3;
  piece(C.worktop, -w / 2 - 0.01, x - bx, back, edge, y, SLAB);
  piece(C.worktop, x + bx, w / 2 + 0.01, back, edge, y, SLAB);
  piece(C.worktop, x - bx, x + bx, back, z - bz, y, SLAB);
  piece(C.worktop, x - bx, x + bx, z + bz, edge, y, SLAB);
  // the rim, wide enough behind for the tap to stand on
  const rim = WORKTOP + 0.004, behind = z - bz - 0.075, before = z + bz + 0.025;
  piece(C.steel, x - bx - 0.05, x - bx, behind, before, WORKTOP, 0.004);
  piece(C.steel, x + bx, x + bx + 0.05, behind, before, WORKTOP, 0.004);
  piece(C.steel, x - bx, x + bx, behind, z - bz, WORKTOP, 0.004);
  piece(C.steel, x - bx, x + bx, z + bz, before, WORKTOP, 0.004);
  // the bowl
  const floor = rim - deep, wall = 0.012;
  piece(C.steel, x - bx, x + bx, z - bz, z + bz, floor - 0.01, 0.01);
  for (const s of [-1, 1]) {
    b.slab(C.steel, x + s * (bx - wall / 2), floor, z, wall, deep, 2 * bz);
    b.slab(C.steel, x, floor, z + s * (bz - wall / 2), 2 * (bx - wall), deep, wall);
  }
  b.cyl(C.black, x, floor, z, 0.024, 0.004, { seg: 8 });
  // the tap: a foot, a body with a lever, a spout that reaches over the bowl and turns down
  const tz = z - bz - 0.04, reach = 0.19, high = 1.15;
  b.cyl(C.steel, x, rim, tz, 0.026, 0.012, { seg: 10 });
  b.cyl(C.steel, x, rim, tz, 0.016, high - rim, { seg: 8 });
  b.ball(C.steel, x, high, tz, 0.019);
  b.cyl(C.steel, x, high - reach / 2, tz + reach / 2, 0.013, reach, { seg: 8, rx: Math.PI / 2 });
  b.cyl(C.steel, x, high - 0.04, tz + reach - 0.01, 0.015, 0.045, { seg: 8 });
  b.slab(C.steel, x + 0.045, 0.975, tz, 0.07, 0.016, 0.016);
}

/**
 * Tiles behind the worktop, up to `top`: a board the colour of the grout and four rows of tiles
 * on it, every other row half a tile along. `top` is a finger below where the walls are cut, or
 * the board would show above the wall behind it as a white line.
 */
function splashback(b, w, d, top) {
  const high = top - WORKTOP, rows = 4, joint = 0.01, tall = (high - (rows - 1) * joint) / rows;
  const cols = Math.round(w / 0.21), wide = (w - (cols - 1) * joint) / cols, half = (wide - joint) / 2, z = -d / 2 + 0.026;
  b.slab(GROUT, 0, WORKTOP, -d / 2 + 0.011, w, high, 0.022);
  for (let row = 0; row < rows; row++) {
    const y = WORKTOP + row * (tall + joint);
    if (row % 2) {
      for (const s of [-1, 1]) b.slab(TILE, s * (w / 2 - half / 2), y, z, half, tall, 0.008);
      for (let k = 0; k < cols - 1; k++) b.slab(TILE, -w / 2 + half + joint + wide / 2 + k * (wide + joint), y, z, wide, tall, 0.008);
    } else {
      for (let k = 0; k < cols; k++) b.slab(TILE, -w / 2 + wide / 2 + k * (wide + joint), y, z, wide, tall, 0.008);
    }
  }
}

/**
 * The bean-to-cup machine standing at `x` on the worktop: a body, a head that juts out over
 * the cup with the spout under it, the drip tray with its steel grille and a cup on it, and
 * two hoppers of beans on top. Its screen is the counter's to light.
 */
function coffeeMachine(b, C, x) {
  b.pad(MACHINE, x, WORKTOP, -0.0925, 0.32, 0.24, 0.285, 0.02);
  b.pad(MACHINE, x, WORKTOP + 0.22, -0.04, 0.34, 0.24, 0.4, 0.025);
  b.box(MACHINE, x, WORKTOP, 0.13, 0.3, 0.035, 0.22);
  b.slab(C.steel, x, WORKTOP + 0.035, 0.14, 0.26, 0.006, 0.17);
  b.box(MACHINE, x, WORKTOP + 0.15, 0.1, 0.1, 0.075, 0.07);
  for (const s of [-1, 1]) b.cyl(C.steel, x + s * 0.02, WORKTOP + 0.125, 0.1, 0.009, 0.03, { seg: 6 });
  b.cyl(CHINA, x, WORKTOP + 0.041, 0.1, 0.03, 0.065, { seg: 8, top: 1.3 });
  b.cyl(COFFEE, x, WORKTOP + 0.106, 0.1, 0.031, 0.002, { seg: 8 });
  for (const s of [-1, 1]) {
    const top = WORKTOP + 0.46;
    b.cyl(BEANS, x + s * 0.08, top, -0.06, 0.06, 0.12, { seg: 10, top: 1.1 });
    b.cyl(MACHINE, x + s * 0.08, top + 0.12, -0.06, 0.069, 0.014, { seg: 10 });
    b.cyl(BEANS, x + s * 0.08, top + 0.134, -0.06, 0.054, 0.004, { seg: 10 });
  }
}

/**
 * The printer itself, `w` wide and `d` deep with its front left corner at (x, z) and its front
 * to the north: three paper drawers, the hollow the prints come out into with a few lying in
 * it, the scanner on a pillar and a back, the feeder on top with its tray, and the panel at the
 * front corner, where the printer's light stands.
 */
function copier(b, x, z, w, d) {
  const cx = x + w / 2, front = z + 0.05, deep = d - 0.05, cz = front + deep / 2;
  b.slab(LID, cx, 0, cz, w - 0.04, 0.05, deep - 0.04);
  b.box(CASE, cx, 0.05, cz, w, 0.57, deep);
  b.slab(LID, cx, 0.07, front - 0.002, w - 0.05, 0.54, 0.004); // what shows between the drawers
  for (let k = 0; k < 3; k++) {
    b.box(CASE, cx, 0.08 + k * 0.1775, front - 0.014, w - 0.06, 0.165, 0.02);
    b.box(LID, cx, 0.18 + k * 0.1775, front - 0.029, 0.16, 0.03, 0.02);
  }
  b.box(TRIM, cx, 0.62, z + 0.3 + (d - 0.3) / 2, w - 0.02, 0.18, d - 0.3);
  b.box(TRIM, x + 0.09, 0.62, z + 0.19, 0.16, 0.18, 0.26);
  b.slab(PAPER, cx + 0.07, 0.62, z + 0.185, 0.297, 0.008, 0.21);
  b.box(CASE, cx, 0.8, cz, w, 0.1, deep);
  b.pad(LID, cx, 0.9, cz + 0.01, w - 0.04, 0.075, deep - 0.06, 0.02);
  b.box(CASE, cx + 0.04, 0.998, cz, w * 0.52, 0.02, 0.26, 0, 0, 0.16); // the feeder's tray, hinged at its low end
  b.box(LID, x + 0.19, 0.8, z + 0.0275, 0.32, 0.04, 0.145);
  b.box(GLASS, x + 0.25, 0.863, z + 0.008, 0.16, 0.02, 0.1, 0, -0.5);
}

/**
 * What staples and stacks the prints, standing beside the printer and joined to it: a cabinet
 * with a door, and two trays out of its far side that reach as far as `end`, paper on them.
 */
function finisher(b, x, z, w, d, end) {
  const cx = x + w / 2, front = z + 0.08, deep = d - 0.1, cz = front + deep / 2, tilt = 0.14;
  b.slab(LID, cx, 0, cz, w - 0.04, 0.05, deep - 0.04);
  b.box(CASE, cx, 0.05, cz, w, 0.83, deep);
  b.slab(LID, cx, 0.08, front - 0.002, w - 0.02, 0.74, 0.004);
  b.box(CASE, cx, 0.09, front - 0.014, w - 0.04, 0.72, 0.02);
  b.box(LID, x + 0.07, 0.62, front - 0.029, 0.03, 0.12, 0.02);
  b.slab(TRIM, cx, 0.88, cz + 0.02, w - 0.08, 0.008, deep - 0.12);
  b.box(TRIM, x - 0.01, 0.63, cz, 0.08, 0.15, 0.3); // where the prints cross over
  const reach = end - (x + w) + 0.04, tx = x + w - 0.04 + reach / 2;
  for (const [y, stack] of [[0.7, 0.03], [0.4, 0.012]]) {
    const lift = 0.01 + stack / 2;
    b.box(TRIM, tx, y, cz, reach, 0.02, 0.34, 0, 0, tilt);
    b.box(PAPER, tx - 0.03 - Math.sin(tilt) * lift, y + 0.01 + Math.cos(tilt) * lift - stack / 2 - 0.004, cz, 0.21, stack, 0.297, 0, 0, tilt);
  }
}

/** A steel jug that keeps coffee warm, its handle towards `turn`. */
function jug(b, C, x, z, turn) {
  b.in(x, z, turn, (b) => {
    b.cyl(JUG, 0, WORKTOP, 0, 0.07, 0.19, { seg: 12, top: 0.93 });
    b.cyl(JUG, 0, WORKTOP + 0.19, 0, 0.065, 0.035, { seg: 12, top: 0.68 });
    b.cyl(C.black, 0, WORKTOP + 0.225, 0, 0.036, 0.02, { seg: 10 });
    b.box(C.black, 0, WORKTOP + 0.2, 0.052, 0.03, 0.022, 0.04);
    b.box(C.black, 0, WORKTOP + 0.04, -0.083, 0.024, 0.17, 0.05);
  });
}

export default {
  /** A table in the plan rect `r`: `kind` cafe (one leg), high (to stand at), or a meeting table. */
  table({ b, C, rect, block }, it) {
    const R = rect(it.r);
    if (it.kind === "cafe") { // a square top on a column, and a round foot heavy enough to hold it
      b.box(C.black, R.cx, 0.715, R.cz, R.w, 0.03, R.d);
      b.cyl(C.black, R.cx, 0.05, R.cz, 0.034, 0.665, { seg: 10 });
      b.cyl(C.black, R.cx, 0.018, R.cz, 0.095, 0.04, { seg: 10, top: 0.42 });
      b.cyl(C.black, R.cx, 0, R.cz, 0.22, 0.018, { seg: 14, top: 0.95 });
    } else if (it.kind === "high") { // plywood with a black sheet on it, on a frame of steel tube with a rail for the feet
      const tube = 0.04, hx = R.w / 2 - 0.07, hz = R.d / 2 - 0.07;
      b.box(C.ply, R.cx, 1.012, R.cz, R.w, 0.03, R.d);
      b.box(C.black, R.cx, 1.042, R.cz, R.w - 0.012, 0.01, R.d - 0.012);
      for (const s of [-1, 1]) {
        for (const sz of [-1, 1]) b.box(C.black, R.cx + s * hx, 0, R.cz + sz * hz, tube, 1.012, tube);
        b.slab(C.black, R.cx, 0.967, R.cz + s * hz, 2 * hx - tube, 0.045, tube - 0.01);
        b.slab(C.black, R.cx + s * hx, 0.967, R.cz, tube - 0.01, 0.045, 2 * hz - tube);
        b.box(C.black, R.cx, 0.26, R.cz + s * hz, 2 * hx - tube, 0.03, 0.03);
        b.box(C.black, R.cx + s * hx, 0.26, R.cz, 0.03, 0.03, 2 * hz - tube);
      }
    } else {
      meetingTable(b, C, R);
    }
    block(R);
  },
  /** A round table of radius `rad` at `c`, `h` high: low ones are coffee tables. */
  round({ b, C, wx, wz, wlen, blockAt }, it) {
    const x = wx(it.c[0]), z = wz(it.c[1]), r = wlen(it.rad), h = it.h ?? 0.45;
    const high = h > 0.6, stem = high ? 0.038 : 0.026, foot = r * 0.62;
    b.cyl(high ? C.deskTop : C.black, x, h, z, r - 0.014, 0.03, { seg: high ? 24 : 16, top: r / (r - 0.014) }); // the rim is cut back underneath
    b.cyl(C.black, x, 0.05, z, stem, h - 0.05, { seg: 10 });
    b.cyl(C.black, x, 0.016, z, foot * 0.45, 0.045, { seg: 10, top: stem / (foot * 0.45) });
    b.cyl(C.black, x, 0, z, foot, 0.016, { seg: 14, top: 0.96 });
    blockAt(x, z, r);
  },
  /** The kitchen counter: cupboards, worktop, the bean-to-cup machine, sink and tap. */
  counter({ b, C, oriented, lit, block, WALL_H }, it) {
    const O = oriented(it.r, it.f);
    b.in(O.cx, O.cz, O.ry, (b) => {
      const w = O.w, d = O.d, sink = -w * 0.27, mx = w * 0.17;
      cupboards(b, C, w, d, sink, mx);
      worktop(b, C, w, d, sink, 0.02);
      splashback(b, w, d, WALL_H - 0.01);
      // the bean-to-cup machine, and cups stacked beside it
      coffeeMachine(b, C, mx);
      lit(b, (g) => g.box("#bfe4ff", mx, 1.14, 0.162, 0.14, 0.09, 0.004));
      [[0.36, 3], [0.47, 2]].forEach(([dx, cups]) => {
        for (let k = 0; k < cups; k++) b.cyl(CHINA, mx + dx, WORKTOP + k * 0.04, -0.04, 0.032, 0.07, { seg: 8, top: 1.35 });
      });
      // the steel jugs, and the paper towels on the wall: a sheet hangs out underneath
      jug(b, C, -w * 0.05, 0.02, 2.2);
      jug(b, C, -w * 0.05 + 0.2, 0.02, 2.9);
      b.pad(DISPENSER, -w * 0.42, 1.02, -d / 2 + 0.066, 0.26, 0.2, 0.08, 0.02);
      b.slab(PAPER, -w * 0.42, 0.955, -d / 2 + 0.07, 0.2, 0.075, 0.012);
    });
    block(O.R);
  },
  /** The tall kitchen units in the plan rect `r`: one for every 60 cm or so of its width, side by side. */
  fridge({ b, C, oriented, block }, it) {
    // `f` is the side its doors are on: south, unless the layout says otherwise
    const O = oriented(it.r, it.f ?? "s"), w = O.w, d = O.d, high = 1.95, inner = w - 0.04, face = d / 2, split = WORKTOP - SLAB;
    const units = Math.max(1, Math.round(inner / 0.6)), unit = inner / units;
    b.in(O.cx, O.cz, O.ry, (b) => {
      // a side at each end and a top between them, the plinth set back, and for every unit two doors with a gap round each
      for (const s of [-1, 1]) b.box(C.anthracite, s * (w / 2 - 0.01), 0, 0, 0.02, high, d);
      b.box(C.anthracite, 0, high - 0.02, 0, inner, 0.02, d);
      b.slab(C.black, 0, 0, -0.035, inner, 0.1, d - 0.07);
      b.slab(C.black, 0, 0.1, -0.011, inner, high - 0.12, d - 0.022);
      for (let k = 0; k < units; k++) {
        const x = -inner / 2 + (k + 0.5) * unit;
        for (const [y, top, grip] of [[0.11, split - 0.01, 0.48], [split, high - 0.03, split + 0.05]]) {
          b.box(C.anthracite, x, y, face - 0.011, unit - 0.008, top - y, 0.022);
          b.box(C.steel, x - unit / 2 + 0.04, grip, face + 0.012, 0.02, 0.3, 0.024);
        }
      }
      b.box("#3a2c7c", -inner / 2 + (Math.floor(units / 2) + 0.5) * unit, 1.25, face + 0.006, 0.26, 0.38, 0.01); // the poster on the tall units
    });
    block(O.R);
  },
  /** The floor-standing printer, with its green light. */
  printer({ b, glow, rect, block }, it) {
    const R = rect(it.r);
    copier(b, R.x0, R.z0, R.w * 0.44, R.d);
    finisher(b, R.x0 + R.w * 0.44 + 0.02, R.z0, R.w * 0.36, R.d, R.x1);
    glow.box("#62e07a", R.x0 + 0.12, 0.84, R.z0 + 0.03, 0.05, 0.035, 0.03);
    block(R);
  },
};
