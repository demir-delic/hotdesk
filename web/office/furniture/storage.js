// What things are kept in and on: cabinets, bookshelves, coat racks, the server closet's
// cabinets and the rest of its kit. Each kind is `kind(kit, item)`, as a place's own builders
// are (the top of build.js says what the kit holds).
import { paint } from "../geo.js";

/** Units one cabinet of the server closet holds, one above the other. */
const RACK_ROWS = 4;
const BOOKS = ["#b5483c", "#2f5f8f", "#e0b23f", "#3f7a5b", "#6b4a86", "#d9d4c7", "#2b2f3a", "#c9713a"];
// what hangs on the coat racks
const JACKETS = ["#d8a53f", "#c4473a", "#2f7f86", "#3d5a9a", "#8a4f7d", "#e07a3f", "#5f8f4f", "#e58fa8", "#27364f", "#b9b4a6"];
const CLOTH = 0.96; // how rough a jacket, a scarf and a bag are
// A cabinet: the plinth it stands on, the laminate on top, and what shows in the gap between two doors.
const PLINTH = paint("#d9d9d5", 0.6), TOP = paint("#e3e3df", 0.42), REVEAL = "#8f918d";
// The paper of a book's pages and of a label; lever arch files come in fewer colours than books.
const PAPER = "#efe9da", FILES = ["#2b2f3a", "#2f5f8f", "#d9d4c7", "#b5483c", "#3f7a5b"];
// The server closet: powder-coated cabinets, a galvanised cable ladder, and the kit beside them.
const RACK = { foot: paint("#17191c", 0.6), frame: paint("#2a2d32", 0.45), inside: "#101113", vent: paint("#17191c", 0.5), fan: paint("#3a3e45", 0.4) };
const LADDER = paint("#8a9199", 0.4, 1);
const CABLES = [[-0.19, 0.013, "#e0b23f"], [-0.155, 0.016, "#2f6fbf"], [-0.12, 0.016, "#2f6fbf"], [-0.07, 0.02, "#d9d4c7"], [-0.02, 0.016, "#2f6fbf"], [0.02, 0.013, "#e0b23f"]].map(([z, r, tone]) => [z, r, paint(tone, 0.6)]);
const COOLER = { body: paint("#e9ebed", 0.4), flap: paint("#c9ced3", 0.4), dark: "#5a6067" };
const EXTINGUISHER = { red: paint("#d8392e", 0.3), black: paint("#23252a", 0.5), label: paint("#e9ebed", 0.5) };

/**
 * The long sides of the plan rect `r` that can be got at: `1` is the side towards +z of the
 * frame `lengthwise` lays along it, `-1` the other. A side is shut when a wall, a pane or the
 * end of the floor is within arm's reach of most of it. Something with no open side is given both.
 */
function openSides({ layout }, [x0, y0, x1, y1]) {
  const { WALLS = [], PARTITIONS = [], ROOMS = [], PX_PER_M: m } = layout;
  const wide = x1 - x0 >= y1 - y0;
  const off = (x, y, [ax, ay, bx, by]) => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  const shut = (x, y) => WALLS.some(([wx, wy, ww, wh]) => x >= wx && x <= wx + ww && y >= wy && y <= wy + wh)
    || PARTITIONS.some(({ s }) => off(x, y, s) < 0.08 * m)
    || !ROOMS.some((room) => room.rects.some(([rx0, ry0, rx1, ry1]) => x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1));
  const open = [1, -1].filter((s) => {
    const blocked = [0.2, 0.5, 0.8].filter((t) => [0.1, 0.25, 0.4].some((d) => (wide
      ? shut(x0 + t * (x1 - x0), (s > 0 ? y1 : y0) + s * d * m)
      : shut((s > 0 ? x1 : x0) + s * d * m, y0 + t * (y1 - y0)))));
    return blocked.length < 2;
  });
  return open.length ? open : [1, -1];
}
/** Runs `fn(b, length, depth)` in a frame laid along the rect `R`: x runs down its length, z across it. */
const lengthwise = (b, R, fn) => b.in(R.cx, R.cz, R.w >= R.d ? 0 : Math.PI / 2, (b) => fn(b, Math.max(R.w, R.d), Math.min(R.w, R.d)));

/**
 * A row of books on a board at height `y`, from `x0` to `x1`, their spines in a line at `z` and
 * looking towards `s` (1 or -1 along z): runs of them upright, a few alike now and then, one
 * that has slumped against the rest, some lying in a pile, gaps. No book is taller than `tall`
 * or goes further back than `deep`. `paper` shows the pages between the covers, for a row that is looked down on;
 * `gap` is how often the row breaks off, and how far at least and at most.
 */
function books(b, rnd, { x0, x1, y, z, s, tall, deep, paper = false, gap = [0.13, 0.05, 0.2] }) {
  const flip = rnd() < 0.5; // which way the row has slumped
  const at = (x) => (flip ? x0 + x1 - x : x);
  /** One book, the middle of its foot at `x`; `lean` tips it back onto whatever stands before it. */
  const book = (tone, x, w, h, d, lean = 0) => {
    const a = flip ? -lean : lean, lift = (w / 2) * Math.sin(lean) + (h / 2) * Math.cos(lean) - h / 2, zc = z - s * (d / 2);
    b.slab(tone, at(x), y + lift, zc, w, h, d, 0, 0, a);
    if (!paper) return;
    const up = h / 2 - 0.001; // from its middle to where the pages show
    b.slab(PAPER, at(x) - Math.sin(a) * up, y + lift + h / 2 + Math.cos(a) * up - 0.003, zc - s * 0.003, w - 0.008, 0.006, d - 0.012, 0, 0, a);
  };
  let x = x0;
  while (x < x1 - 0.06) {
    const roll = rnd();
    if (roll < gap[0]) { x += rnd.range(gap[1], gap[2]); continue; }
    if (roll < gap[0] + 0.09 && x1 - x > 0.3 && tall > 0.12) { // a pile lying flat
      const long = rnd.range(0.2, 0.26);
      for (let k = 0, top = y, n = 2 + Math.floor(rnd() * 3); k < n && top - y < tall - 0.06; k++) {
        const t = rnd.range(0.024, 0.05), d = Math.min(deep, rnd.range(0.14, 0.19));
        b.slab(rnd.pick(BOOKS), at(x + long / 2) + rnd.range(-0.008, 0.008), top, z - s * (d / 2 + rnd.range(0, 0.015)), long - k * 0.012, t, d, rnd.range(-0.07, 0.07));
        top += t;
      }
      x += long + rnd.range(0.02, 0.06);
      continue;
    }
    let last = 0; // how tall the last one of the run is
    for (let n = 3 + Math.floor(rnd() * 8); n > 0 && x < x1 - 0.03; n--) {
      const alike = rnd() < 0.25 ? 2 + Math.floor(rnd() * 3) : 1; // volumes of one series
      const w = rnd.range(0.022, 0.06), h = Math.min(tall, rnd.range(0.17, 0.29)), d = Math.min(deep, rnd.range(0.13, 0.2)), tone = rnd.pick(BOOKS);
      for (let k = 0; k < alike && x + w < x1; k++) {
        book(tone, x + w / 2, w, h, d);
        x += w + 0.002;
        last = h;
      }
    }
    if (last && rnd() < 0.5 && x1 - x > 0.2) { // one more, slumped against the run
      const w = rnd.range(0.025, 0.05), h = Math.min(last, tall - 0.025, rnd.range(0.17, 0.26)), lean = rnd.range(0.2, 0.42);
      const reach = (w / 2) * Math.cos(lean) + (h / 2) * Math.sin(lean); // from its middle to where it touches, and to its foot
      book(rnd.pick(BOOKS), x + reach, w, h, Math.min(deep, rnd.range(0.13, 0.2)), lean);
      x += 2 * reach + rnd.range(0.03, 0.1);
    }
  }
}
/** A row of lever arch files in the same place of a shelf as `books` would stand: all of a height, each with its label. */
function files(b, rnd, { x0, x1, y, z, s, tall, deep }) {
  const w = 0.072, pitch = w + 0.004, h = Math.min(tall, 0.32), d = Math.min(deep, 0.27), tone = rnd.pick(FILES);
  const fit = Math.floor((x1 - x0) / pitch), n = Math.max(1, Math.round(fit * rnd.range(0.45, 1)));
  const from = rnd() < 0.5 ? x0 : x1 - n * pitch;
  for (let k = 0; k < n; k++) {
    const x = from + (k + 0.5) * pitch;
    b.slab(rnd() < 0.8 ? tone : rnd.pick(FILES), x, y, z - s * (d / 2), w, h, d);
    b.slab(PAPER, x, y + h * 0.48, z + s * 0.001, w * 0.6, h * 0.3, 0.002);
  }
}

/** A jacket on a peg that points along +z: hung by its collar, the two fronts falling open, a sleeve beside each. */
function jacket(b, rnd, tone) {
  const long = rnd.range(0.66, 0.82), top = 1.675, out = 0.118, wide = rnd.range(0.16, 0.19);
  for (const s of [-1, 1]) {
    b.pad(tone, s * wide * 0.42, top - long, out + (s > 0 ? 0.008 : 0), wide, long, 0.095, 0.04, 0, 0, s * 0.085);
    const arm = long * 0.76, a = s * rnd.range(0.05, 0.13); // an empty sleeve lies flat
    b.box(tone, s * wide * 0.98 + (arm / 2) * Math.sin(a), top - 0.08 - (arm / 2) * Math.cos(a) - arm / 2, out - 0.022, 0.09, arm, 0.05, 0, 0, a);
  }
  b.pad(tone, 0, top - 0.09, out - 0.002, wide * 1.75, 0.1, 0.115, 0.045); // the shoulders, bunched under the collar
}

export default {
  /** A cabinet `h` high in the plan rect `r`: doors in pairs on every side it can be got at. */
  cabinet({ b, C, rect, block, place }, it) {
    const R = rect(it.r), h = it.h, sides = openSides(place, it.r);
    lengthwise(b, R, (b, len, dep) => {
      // doors and their handles stand in front of the carcass and still inside the plan rect
      const skin = 0.036, z1 = dep / 2 - (sides.includes(1) ? skin : 0), z0 = -dep / 2 + (sides.includes(-1) ? skin : 0);
      b.box(PLINTH, 0, 0, (z0 + z1) / 2, len - 0.05, 0.08, z1 - z0 - 0.05);
      b.box(C.cabinet, 0, 0.08, (z0 + z1) / 2, len, h - 0.09, z1 - z0);
      b.box(TOP, 0, h - 0.01, 0, len + 0.01, 0.025, dep + 0.01);
      const doors = Math.max(1, Math.round(len / 0.45)), w = (len - 0.012) / doors, low = 0.092, high = h - 0.018;
      for (const s of sides) {
        const face = s * (dep / 2 - skin);
        b.slab(REVEAL, 0, 0.082, face + s * 0.001, len - 0.012, h - 0.092, 0.002);
        for (let k = 0; k < doors; k++) {
          const x = -len / 2 + 0.006 + (k + 0.5) * w, pair = k % 2 ? -1 : 1; // the handles of a pair are side by side
          b.box(C.cabinet, x, low, face + s * 0.012, w - 0.007, high - low, 0.02);
          b.slab(C.steel, x + pair * (w / 2 - 0.045), high - 0.24, face + s * 0.028, 0.012, 0.14, 0.014);
        }
      }
    });
    block(R);
  },
  /** A low bookshelf, open wherever it can be got at: two boards of books and files, and a row of books on top. */
  shelf({ b, C, rect, block, rnd, place }, it) {
    const R = rect(it.r), sides = openSides(place, it.r);
    lengthwise(b, R, (b, len, dep) => {
      const top = 1.0, board = 0.025, foot = 0.07, mid = 0.53, wall = 0.022, inside = top - foot - 2 * board;
      b.box(PLINTH, 0, 0, 0, len - 0.06, foot, dep - 0.06);
      for (const y of [foot, top - board]) b.box(C.cabinet, 0, y, 0, len, board, dep);
      const bays = Math.max(1, Math.round(len / 0.85)), bay = (len - wall) / bays;
      for (let k = 0; k <= bays; k++) b.box(C.cabinet, -len / 2 + wall / 2 + k * bay, foot + board, 0, wall, inside, dep - 0.004);
      b.slab(C.cabinet, 0, mid, 0, len - wall, wall, dep - 0.012); // the board between
      // its back: against the wall, or down the middle when it is open on both sides
      const two = sides.length === 2, deep = (two ? dep / 2 : dep) - 0.04;
      b.slab(C.cabinet, 0, foot + board, two ? 0 : -sides[0] * (dep / 2 - 0.008), len - wall, inside, 0.012);
      for (const s of sides) {
        for (let k = 0; k < bays; k++) {
          for (const [y, clear] of [[foot + board, mid - foot - board], [mid + wall, top - board - mid - wall]]) {
            const x0 = -len / 2 + wall + k * bay + 0.005, row = { x0, x1: x0 + bay - wall - 0.01, y, z: s * (dep / 2 - 0.025), s, tall: clear - 0.03, deep };
            const roll = rnd();
            if (roll < 0.3) files(b, rnd, row);
            else if (roll < 0.88) books(b, rnd, row);
          }
        }
      }
      books(b, rnd, { x0: -len / 2 + 0.03, x1: len / 2 - 0.03, y: top, z: sides[0] * Math.min(0.1, dep * 0.28), s: sides[0], tall: 0.3, deep: 0.2, paper: true, gap: [0.3, 0.15, 0.5] });
    });
    block(R);
  },
  /** A coat stand: a weighted foot, pegs in two rings, two or three jackets and whatever else was left on it. */
  coatrack({ b, C, wx, wz, blockAt, rnd }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]), third = (Math.PI * 2) / 3;
    b.in(x, z, rnd() * Math.PI * 2, (b) => {
      b.cyl(C.black, 0, 0, 0, 0.2, 0.025, { seg: 12, top: 0.93 });
      b.cyl(C.steel, 0, 0.02, 0, 0.019, 1.73, { seg: 8 });
      b.cyl(C.black, 0, 1.75, 0, 0.026, 0.03, { seg: 6 });
      const tones = [...JACKETS], worn = rnd() < 0.5 ? 3 : 2;
      for (let k = 0; k < 6; k++) { // three pegs high up and three between them a hand lower, each rising to a knob
        const a = k * (third / 2), from = k % 2 ? 1.46 : 1.62, tilt = 1.05, len = 0.17, out = Math.sin(tilt), up = Math.cos(tilt);
        const mid = 0.012 + (len / 2) * out, tip = 0.012 + len * out;
        if (k % 2 || k / 2 >= worn) b.cyl(C.steel, Math.sin(a) * mid, from + (len / 2) * up - len / 2, Math.cos(a) * mid, 0.011, len, { seg: 6, rx: tilt, ry: a }); // under a jacket only the knob shows
        b.cyl(C.black, Math.sin(a) * tip, from + len * up - 0.011, Math.cos(a) * tip, 0.017, 0.022, { seg: 6, rx: tilt, ry: a });
      }
      for (let k = 0; k < worn; k++) {
        const [tone] = tones.splice(Math.floor(rnd() * tones.length), 1); // no two alike on one stand
        b.in(0, 0, k * third, (b) => jacket(b, rnd, paint(tone, CLOTH)));
      }
      // a scarf over one of the lower pegs, its two ends of different lengths
      b.in(0, 0, (worn === 3 ? rnd.pick([1, 3, 5]) : rnd.pick([3, 5])) * (third / 2), (b) => {
        const scarf = paint(rnd.pick(["#e23b40", "#f0b429", "#2f8fd0"]), CLOTH), ends = [rnd.range(0.42, 0.58), rnd.range(0.28, 0.4)];
        b.box(scarf, 0, 1.515, 0.125, 0.15, 0.035, 0.075);
        ends.forEach((l, k) => b.box(scarf, (k ? 1 : -1) * 0.036, 1.53 - l, 0.125 + (k ? 0.012 : -0.012), 0.075, l, 0.03, 0, 0, (k ? 1 : -1) * 0.03));
      });
      if (worn === 2 && rnd() < 0.7) { // and a bag on the peg no jacket took
        b.in(0, 0, 2 * third, (b) => {
          const bag = paint(rnd.pick(["#d9d4c7", "#27364f", "#3b3e43"]), 0.9);
          b.pad(bag, 0, 0.98, 0.15, 0.3, 0.34, 0.09, 0.03);
          for (const s of [-1, 1]) b.box(bag, s * 0.045, 1.5 - 0.2, 0.15, 0.02, 0.4, 0.012, 0, 0, s * 0.22); // its straps, up to the peg
        });
      }
    });
    blockAt(x, z, 0.3);
  },
  /** A cabinet of the server closet. */
  rack({ b, wx, wz, FACING, marks }, it) {
    // A cabinet of the server closet. What is in it is equipment (live.js): this is the empty
    // frame, open front and back, with fans in its top and the cable ladder above.
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      const col = marks.racks.length / RACK_ROWS, d = 0.7;
      b.box(RACK.foot, 0, 0, 0, 0.56, 0.06, d - 0.06);
      b.box(RACK.frame, 0, 0.06, 0, 0.6, 0.04, d);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) b.box(RACK.frame, sx * 0.2875, 0.1, sz * (d / 2 - 0.0175), 0.025, 1.64, 0.035); // a post at each corner
        b.slab(RACK.frame, sx * 0.292, 0.1, 0, 0.012, 1.64, d - 0.07); // and a sheet between them
      }
      b.slab(RACK.inside, 0, 0.1, 0, 0.56, 1.64, d - 0.1);
      b.box(RACK.frame, 0, 1.74, 0, 0.6, 0.08, d);
      // the top: a plate with two fans in it, forward of the ladder
      b.slab(RACK.vent, 0, 1.82, 0.19, 0.5, 0.005, 0.26);
      for (const s of [-1, 1]) {
        b.cyl(RACK.inside, s * 0.12, 1.825, 0.19, 0.095, 0.004, { seg: 10 });
        b.cyl(RACK.fan, s * 0.12, 1.829, 0.19, 0.034, 0.006, { seg: 6 });
        for (const turn of [0, Math.PI / 2]) b.slab(RACK.fan, s * 0.12, 1.829, 0.19, 0.19, 0.004, 0.012, turn + 0.4); // the guard over it
      }
      // the cable ladder: two rails, a rung on two legs at each third, and what runs along it
      for (const s of [-1, 1]) {
        b.slab(LADDER, 0, 1.965, -0.08 + s * 0.15, 0.6, 0.045, 0.012);
        b.slab(LADDER, s * 0.15, 1.972, -0.08, 0.025, 0.016, 0.29);
        for (const t of [-1, 1]) b.slab(LADDER, s * 0.15, 1.82, -0.08 + t * 0.12, 0.02, 0.152, 0.02);
      }
      for (const [z, r, tone] of CABLES) b.cyl(tone, 0, 1.988 + r - 0.3, z, r, 0.6, { seg: 6, rz: Math.PI / 2 });
      const w = b.world(0, 0);
      for (let row = 0; row < RACK_ROWS; row++) marks.racks.push({ col, row, x: w.x, z: w.z, ry: w.ry, y: 1.34 - row * 0.4, h: 0.38, d });
    });
  },
  /** The rest of the server closet. */
  closetkit({ b, glow, rect, marks }, it) {
    // the rest of the server closet: cooling on the wall, a UPS, the extinguisher by the door
    // `r` is the room: all three stand at its east end, where the racks stop
    const R = rect(it.r);
    // The cooling unit: a rounded case, slats where it draws the air in on top, and the flap it blows from, standing open.
    const cool = R.z1 - 0.62;
    b.pad(COOLER.body, R.x1 - 0.12, 0.86, cool, 0.24, 0.34, 0.8, 0.045);
    b.slab(COOLER.dark, R.x1 - 0.241, 0.9, cool, 0.004, 0.045, 0.7);
    b.slab(COOLER.flap, R.x1 - 0.262, 0.873, cool, 0.012, 0.06, 0.7, 0, 0, -0.75);
    for (const dx of [0.07, 0.12, 0.17]) b.slab(COOLER.dark, R.x1 - dx, 1.2, cool, 0.028, 0.004, 0.66);
    glow.box("#62e07a", R.x1 - 0.245, 1.12, R.z1 - 0.3, 0.012, 0.03, 0.05);
    // The UPS: a tower on a plinth, a grille in its front under the panel with the lamp.
    const ux = R.x1 - 0.33, uz = R.z0 + 0.3;
    b.box(RACK.foot, ux, 0, uz, 0.42, 0.05, 0.5);
    b.box(RACK.frame, ux, 0.05, uz, 0.46, 0.75, 0.56);
    b.slab(RACK.vent, ux, 0.11, uz + 0.281, 0.38, 0.42, 0.004);
    for (let k = 0; k < 6; k++) b.slab(RACK.fan, ux, 0.14 + k * 0.066, uz + 0.2845, 0.34, 0.022, 0.005);
    b.slab(RACK.inside, ux, 0.61, uz + 0.281, 0.38, 0.1, 0.004);
    b.slab(RACK.vent, ux, 0.8, uz - 0.04, 0.36, 0.004, 0.3);
    glow.box("#62e07a", R.x1 - 0.33, 0.64, R.z0 + 0.583, 0.3, 0.035, 0.006);
    // The extinguisher: a red bottle in a rubber boot, its label, the valve with its two levers, and the hose down its side to the horn.
    const ex = R.x1 - 0.42, ez = R.z1 - 0.16, { red, black, label } = EXTINGUISHER;
    b.cyl(black, ex, 0, ez, 0.074, 0.03, { seg: 10 });
    b.cyl(red, ex, 0.03, ez, 0.068, 0.37, { seg: 10 });
    b.cyl(red, ex, 0.4, ez, 0.068, 0.07, { seg: 10, top: 0.4 });
    b.cyl(label, ex, 0.17, ez, 0.071, 0.13, { seg: 10 });
    b.cyl(black, ex, 0.47, ez, 0.026, 0.05, { seg: 8 });
    b.box(black, ex - 0.035, 0.515, ez, 0.12, 0.014, 0.03);
    b.box(black, ex - 0.04, 0.545, ez, 0.11, 0.012, 0.028, 0, 0, -0.22);
    b.cyl(black, ex, 0.46 - 0.05, ez + 0.058, 0.012, 0.1, { seg: 6, rx: -0.6 });
    b.cyl(black, ex, 0.16, ez + 0.084, 0.012, 0.27, { seg: 6 });
    b.cyl(black, ex, 0.05, ez + 0.09, 0.028, 0.12, { seg: 8, top: 0.5 });
    marks.closet = { x: R.cx, y: 1.0, z: R.cz };
  },
};
