// What people sit on: task chairs, the lounges' chairs and stools, sofas, benches, armchairs,
// poufs. Each kind is `kind(kit, item)`, as a place's own builders are (the top of build.js
// says what the kit holds); whatever can be sat on says so with `seat`.
//
// Upholstery is a `pad` (cloth, rough), what it stands on is oak or black steel tube. Cushions
// lie a few millimetres apart, so that the seam between two of them is a line of shade. The
// height a seat is given (`h`) is the top of its cushion.
import { paint } from "../geo.js";
import { C } from "../palette.js";

const POUFS = [C.sage, C.terracotta, C.greenLight, "#d8d1c2", C.green, "#c9a27a"];
/** The legs of the lounges' sofas and armchairs: oiled oak. */
const OAK = paint("#b48a5a", 0.5);
/** The frames of chairs and stools: steel tube, powder-coated black. */
const TUBE = paint("#1f2023", 0.36);
/** The armchairs' light grey wool: the cushion, and the shell it lies in. */
const WOOL = paint("#cfd3cf", 0.96), WOOL_SHELL = paint("#c2c7c2", 0.96);
/** The plinth and the back board of a bench: dark green laminate. */
const BOARD = paint("#2c4a3d", 0.6);
/**
 * How far in front of where somebody sits a seat ends: their knees are a little further out, so
 * their legs hang down in front of the cushion and not through it.
 */
const KNEE = 0.23;

/** A round bar from one point [x, y, z] of the frame `b` is in to another: `r` thick at the first, `top` times that at the second. */
function rod(b, look, [x0, y0, z0], [x1, y1, z1], r, top = 1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, length = Math.hypot(dx, dy, dz);
  b.cyl(look, (x0 + x1) / 2, (y0 + y1 - length) / 2, (z0 + z1) / 2, r, length, { seg: 8, top, rx: Math.atan2(dz, dy), rz: -Math.asin(dx / length) });
}

/** A task chair: a five-star base on castors, a gas spring, a seat and a back that are padded, and arms unless it is a meeting chair. */
export function officeChair(b, x, z, ry, color = C.chair, arms = true) {
  b.in(x, z, ry, (b) => {
    for (let k = 0; k < 5; k++) {
      const a = (k * Math.PI * 2) / 5 + 0.3, sin = Math.sin(a), cos = Math.cos(a);
      b.box(C.black, sin * 0.15, 0.055, cos * 0.15, 0.045, 0.028, 0.3, a, 0.1);
      b.cyl(C.black, sin * 0.285, 0.012, cos * 0.285, 0.027, 0.03, { seg: 8, rz: Math.PI / 2, ry: a });
    }
    b.cyl(C.black, 0, 0.05, 0, 0.045, 0.06, { seg: 10 });
    b.cyl(C.steel, 0, 0.11, 0, 0.022, 0.22, { seg: 8 });
    b.cyl(C.black, 0, 0.33, 0, 0.06, 0.04, { seg: 10, top: 1.6 });
    b.pad(color, 0, 0.37, 0.01, 0.48, 0.085, 0.46, 0.035);
    b.box(C.black, 0, 0.34, -0.25, 0.07, 0.3, 0.03, 0, -0.1); // what the back hangs on
    b.pad(color, 0, 0.53, -0.25, 0.44, 0.47, 0.055, 0.027, 0, -0.1);
    if (arms) {
      for (const s of [-1, 1]) {
        b.box(C.black, s * 0.265, 0.39, -0.03, 0.03, 0.21, 0.045);
        b.box(C.black, s * 0.265, 0.6, -0.01, 0.06, 0.028, 0.25);
      }
    }
  });
}
/** A lounge's chair: a padded seat and back on four legs of tube that lean outwards; the back two carry on up as the posts of the back. */
function cafeChair(b, x, z, ry, color) {
  b.in(x, z, ry, (b) => {
    for (const s of [-1, 1]) {
      rod(b, TUBE, [s * 0.2, 0, 0.19], [s * 0.175, 0.42, 0.16], 0.0125);
      rod(b, TUBE, [s * 0.2, 0, -0.21], [s * 0.175, 0.44, -0.165], 0.0125);
      rod(b, TUBE, [s * 0.175, 0.43, -0.166], [s * 0.175, 0.78, -0.225], 0.0125);
    }
    b.box(TUBE, 0, 0.39, -0.005, 0.37, 0.03, 0.35); // the frame under the seat
    b.pad(color, 0, 0.415, 0, 0.44, 0.055, 0.42, 0.026);
    b.pad(color, 0, 0.56, -0.193, 0.42, 0.27, 0.045, 0.021, 0, -0.167);
  });
}
/** A bar stool: four legs of tube that lean in towards the seat, a ring to put the feet on, a padded seat and a low back. */
function stool(b, x, z, ry, color) {
  b.in(x, z, ry, (b) => {
    const rest = 0.3 / 0.72; // how far up the legs the footrest is
    const leg = (sx, sz, k) => [sx * (0.215 - 0.06 * k), 0.72 * k, sz * (0.195 - 0.06 * k)];
    for (const s of [-1, 1]) {
      for (const sz of [-1, 1]) rod(b, TUBE, leg(s, sz, 0), leg(s, sz, 1), 0.0125);
      rod(b, TUBE, leg(s, -1, rest), leg(s, 1, rest), 0.011);
      rod(b, TUBE, leg(-1, s, rest), leg(1, s, rest), 0.011);
      rod(b, TUBE, [s * 0.13, 0.71, -0.15], [s * 0.13, 0.93, -0.202], 0.011); // the posts of the back
    }
    b.box(TUBE, 0, 0.695, 0, 0.34, 0.03, 0.3); // the frame under the seat
    b.pad(color, 0, 0.715, 0, 0.4, 0.055, 0.37, 0.026);
    b.pad(color, 0, 0.83, -0.179, 0.38, 0.14, 0.04, 0.019, 0, -0.234);
  });
}

/**
 * How many cushions a bench `w` long has: each 0.8 to 1.4 m wide, and the seams between them as
 * far as can be from where people sit (`sat`: how far along the bench from its middle).
 */
function cushions(w, sat) {
  let best = Math.max(1, Math.round(w / 1.1)), clear = -1;
  for (let n = Math.max(1, Math.ceil(w / 1.4)); n <= Math.floor(w / 0.8); n++) {
    let least = 1;
    for (let k = 1; k < n; k++) for (const x of sat) least = Math.min(least, Math.abs(x + w / 2 - (k * w) / n));
    if (least > clear + 0.02) { best = n; clear = least; }
  }
  return best;
}

export default {
  /** A chair by itself: `kind` office, meeting, cafe, or else a stool. */
  chair({ b, wx, wz, FACING, seat, rnd }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]), ry = FACING[it.f];
    let h = 0.46;
    if (it.kind === "office") officeChair(b, x, z, ry);
    else if (it.kind === "meeting") officeChair(b, x, z, ry, C.chairLight, false);
    else if (it.kind === "cafe") { cafeChair(b, x, z, ry, rnd() < 0.5 ? C.greenLight : C.green); h = 0.47; }
    else { stool(b, x, z, ry, rnd() < 0.5 ? C.green : C.greenLight); h = 0.77; }
    seat({ role: it.role, room: it.room, x, z, rot: ry, h });
  },
  /**
   * A sofa in the plan rect `r`, facing `f`: as many seats as it is wide. Oak legs, a frame with
   * a back and two arms, and for every seat a cushion to sit on and one to lean against.
   */
  sofa({ b, oriented, seat, block }, it) {
    const O = oriented(it.r, it.f);
    b.in(O.cx, O.cz, O.ry, (b) => {
      const n = Math.max(1, Math.floor((O.w - 0.3) / 0.65));
      const arm = 0.16, rear = 0.13, wide = (O.w - 2 * arm) / n;
      const back = -O.d / 2, front = Math.min(O.d / 2, 0.08 + KNEE), deep = front - back, mid = (back + front) / 2; // people sit 0.08 in front of its middle
      const pairs = O.w > 2.6 ? 3 : 2;
      for (let k = 0; k < pairs; k++) {
        const x = (k / (pairs - 1) - 0.5) * (O.w - 0.18), out = Math.sign(x) * 0.02;
        for (const s of [-1, 1]) rod(b, OAK, [x + out, 0, mid + s * (deep / 2 - 0.07)], [x, 0.13, mid + s * (deep / 2 - 0.09)], 0.016, 1.8);
      }
      b.box(C.greenDark, 0, 0.12, mid - 0.005, O.w - 2 * arm + 0.02, 0.15, deep - 0.03); // what the seat cushions lie on
      b.pad(C.greenDark, 0, 0.12, back + rear / 2, O.w - 2 * arm + 0.02, 0.58, rear - 0.02, 0.05);
      for (const s of [-1, 1]) b.pad(C.greenDark, s * (O.w - arm) / 2, 0.12, mid, arm, 0.48, deep, 0.055);
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * wide;
        b.pad(C.green, x, 0.265, (back + rear + front) / 2 - 0.005, wide - 0.008, 0.14, front - back - rear + 0.02, 0.045);
        b.pad(C.green, x, 0.395, back + rear + 0.06, wide - 0.008, 0.4, 0.13, 0.06, 0, -0.12); // leans against the frame's back
      }
      for (let k = 0; k < n; k++) {
        const w = b.world((k - (n - 1) / 2) * 0.65, 0.08);
        seat({ role: "lounge", room: it.room, x: w.x, z: w.z, rot: w.ry, h: 0.4 });
      }
    });
    block(O.R);
  },
  /**
   * An upholstered bench along a wall; `seats` are where people sit on it. A plinth set back at
   * the front, a box, a board up the wall, and cushions to sit on and to lean against.
   */
  bench({ b, oriented, wx, wz, FACING, seat, block }, it) {
    const O = oriented(it.r, it.f);
    b.in(O.cx, O.cz, O.ry, (b) => {
      // where people sit on it: [along it from its middle, how far in front of its middle]
      const cos = Math.cos(O.ry), sin = Math.sin(O.ry);
      const sat = it.seats.map(([px, py]) => [(wx(px) - O.cx) * cos - (wz(py) - O.cz) * sin, (wx(px) - O.cx) * sin + (wz(py) - O.cz) * cos]);
      const n = cushions(O.w, sat.map((at) => at[0])), wide = O.w / n;
      const back = -O.d / 2, front = Math.min(O.d / 2, Math.max(0, ...sat.map((at) => at[1])) + KNEE), deep = front - back;
      b.slab(BOARD, 0, 0, back + (deep - 0.07) / 2, O.w - 0.06, 0.1, deep - 0.07);
      b.box(C.green, 0, 0.09, back + 0.03 + (deep - 0.045) / 2, O.w - 0.02, 0.22, deep - 0.045);
      b.box(BOARD, 0, 0.1, back + 0.025, O.w, 0.9, 0.05);
      for (let k = 0; k < n; k++) {
        const x = (k + 0.5 - n / 2) * wide;
        b.pad(C.green, x, 0.3, back + 0.04 + (deep - 0.035) / 2, wide - 0.008, 0.15, deep - 0.035, 0.045);
        b.pad(C.greenDark, x, 0.445, back + 0.1, wide - 0.008, 0.51, 0.1, 0.045, 0, -0.07); // stands on the one to sit on
      }
    });
    for (const [px, py] of it.seats) seat({ role: "lounge", room: it.room, x: wx(px), z: wz(py), rot: FACING[it.f], h: 0.45 });
    block(O.R);
  },
  /** A lounge armchair, turned by `rot`: oak legs, two arms with the back between them, a loose cushion in the seat. */
  armchair({ b, wx, wz, seat, blockAt }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    b.in(x, z, it.rot, (b) => {
      const back = -0.345, deep = KNEE - back, mid = (back + KNEE) / 2;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(b, OAK, [sx * 0.33, 0, mid + sz * (deep / 2 - 0.045)], [sx * 0.31, 0.16, mid + sz * (deep / 2 - 0.07)], 0.016, 1.7);
      b.box(WOOL_SHELL, 0, 0.15, mid, 0.52, 0.12, deep - 0.03); // what the cushion lies on
      for (const s of [-1, 1]) b.pad(WOOL_SHELL, s * 0.31, 0.15, mid, 0.12, 0.39, deep, 0.055);
      b.pad(WOOL_SHELL, 0, 0.15, back + 0.055, 0.54, 0.61, 0.14, 0.06, 0, -0.14);
      b.pad(WOOL, 0, 0.255, (back + 0.12 + KNEE + 0.01) / 2, 0.49, 0.13, KNEE + 0.01 - back - 0.12, 0.045);
    });
    seat({ role: "lounge", room: it.room, x, z, rot: it.rot, h: 0.38 });
    blockAt(x, z, 0.4);
  },
  /** A round pouf: a drum of cloth, widest at the seam round its middle, with a top that is stuffed full. */
  pouf({ b, wx, wz, blockAt, rnd }, it) {
    const x = wx(it.c[0]), z = wz(it.c[1]), cloth = rnd.pick(POUFS);
    b.cyl(cloth, x, 0, z, 0.25, 0.19, { seg: 14, top: 1.08 });
    b.cyl(cloth, x, 0.19, z, 0.27, 0.15, { seg: 14, top: 0.955 });
    b.ball(cloth, x, 0.335, z, 0.261, 0.25);
    blockAt(x, z, 0.27);
  },
};
