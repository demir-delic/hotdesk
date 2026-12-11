// Furniture only Boise has: the deck over the river, the campfire, the trailhead where logins
// queue, the Eddy's sandwich board with the day's tab, table tennis in the Rapids (how it is
// played is in pingpong.js), what a restroom is fitted with, what the Tributary's members have
// on their screens, and what its calendar brings into the office. A `t` in layout.js that
// web/office/build.js does not know is looked up here and called as `builders[t](kit, item)`;
// the kit is described at the top of build.js.
import * as THREE from "three";
import { paint } from "../../office/geo.js";
import { Sheet } from "../../office/signs.js";
import { tableTennis } from "./pingpong.js";
import { TAB, bannerTexture, tabBoard, trailheadTexture } from "./signs.js";
import { bike, goose } from "./things.js";
import { surface } from "../../office/surface.js";

// Timber is sawn and oiled, bark is rough; iron is blackened and still metal; what is enamelled or glazed has a sheen.
const WOOD = paint("#b98b56", 0.65), WOOD_DARK = paint("#8a6238", 0.65), BARK = paint("#5a3d28", 0.95), LOG = paint("#6a4a30", 0.95), CUT = paint("#c9a474", 0.8);
const IRON = paint("#3b3e43", 0.55, 1), SOOT = paint("#1d1f22", 1), STONE = ["#9a9a94", "#86867f", "#a8a69c", "#7d7c76"], CHINA = paint("#f1f1ee", 0.25);
const FIR = [paint("#2f6048", 0.7), paint("#376b50", 0.7)];
const FAIRY = ["#ffe2a6", "#ffd27a", "#fff0cf"];
const BIKE_PAINT = ["#e23b40", "#2f8fd0", "#f0b429", "#3fa35b", "#8a56c2", "#f08a3c"];
// Table tennis: the top is the blue of the turf across town, its lines are painted on, the frame under it is black steel tube.
const PONG = { top: paint("#1f4f9e", 0.38), line: paint("#f4f4f0", 0.5), frame: paint("#26282c", 0.5), tape: paint("#f4f4f0", 0.7), net: "#101214" };
const BAT = { red: paint("#c8362e", 0.85), black: paint("#1b1b1a", 0.85), grip: paint("#b98b56", 0.6) }, BALL = paint("#f39a2b", 0.4);
const BLADE = 0.118, GRIP = 0.021, BALL_R = 0.02; // from where a bat is gripped to the middle of its blade, how thick its grip is, and the ball's radius
/**
 * A bat, as something a hand holds (build.js, `prop`): gripped at the origin, the blade standing
 * up out of the fist, red on the side it faces and black on the other.
 */
const bat = (b) => {
  b.slab(BAT.grip, 0, -0.05, 0, 0.028, 0.105, GRIP);
  b.cyl(BAT.red, 0, BLADE - 0.003, 0.003, 0.078, 0.006, { seg: 8, rx: Math.PI / 2 });
  b.cyl(BAT.black, 0, BLADE - 0.003, -0.003, 0.078, 0.006, { seg: 8, rx: Math.PI / 2 });
};
// The restroom: stall panels of pine-green laminate with paler doors, a mirror, the seat of a pan in oak.
const STALL = { panel: paint("#2f6048", 0.55), door: paint("#9db8a4", 0.55), vacant: "#4fb96a" };
const MIRROR = paint("#d3e2ea", 0.08, 0.85), SOAP = paint("#e8c04a", 0.3), BOWL_SHADE = paint("#cfdadf", 0.2);

/**
 * A bar from one point to another, [x, y, z] each in the frame `into` is in: `r` thick at the
 * first end and `top` times that at the second, with `seg` sides (eight or more make it round).
 */
const rod = (into, look, [ax, ay, az], [bx, by, bz], r, { seg = 6, top = 1 } = {}) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
  return into.cyl(look, (ax + bx) / 2, (ay + by) / 2 - len / 2, (az + bz) / 2, r, len, { seg, top, ry: Math.atan2(dx, dz), rx: Math.acos(dy / len) });
};

/** A segment of the plan in metres: its middle, its length, and the turn that lays a box along it. */
const along = ({ wx, wz }, [x0, y0, x1, y1]) => {
  const ax = wx(x0), az = wz(y0), bx = wx(x1), bz = wz(y1);
  return { ax, az, bx, bz, cx: (ax + bx) / 2, cz: (az + bz) / 2, len: Math.hypot(bx - ax, bz - az), ry: Math.atan2(-(bz - az), bx - ax) };
};

export default {
  /** The lobby's roll-up banner. */
  banner({ b, wx, wz, FACING, C, blockAt, extras }, it) {
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      b.pad(C.steel, 0, 0.012, 0, 0.92, 0.06, 0.16, 0.025); // the case the banner rolls into, on two feet turned out
      for (const s of [-1, 1]) b.box(C.steel, s * 0.36, 0, 0, 0.05, 0.02, 0.36);
      rod(b, C.steel, [0, 0.06, -0.03], [0, 2.05, -0.03], 0.011);
      b.box(C.steel, 0, 2.045, -0.01, 0.87, 0.03, 0.045); // the rail its top edge is clipped into
      b.slab("#e6e6e1", 0, 0.07, -0.004, 0.85, 2.0, 0.004); // its back is blank: the print shows from the front only
      const w = b.world(0, 0);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 2.0), surface({ map: bannerTexture() }));
      panel.position.set(w.x, 1.07, w.z);
      panel.rotation.y = w.ry;
      extras.push(panel);
      blockAt(w.x, w.z, 0.45);
    });
  },

  /**
   * The trailhead board, where whoever has to log in queues to sign the register (SPOTS.badge):
   * two posts, a board, a little shingle roof. It is the office's notice board too:
   * `marks.notice` lets the live scenery pin the "closed" sheet on it when somebody has run into
   * a usage limit. In December it wears a wreath.
   */
  trailhead({ b, glow, lit, FACING, wx, wz, blockAt, extras, marks, season }, it) {
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      for (const s of [-1, 1]) {
        b.box(WOOD_DARK, s * 0.45, 0, 0, 0.09, 1.72, 0.09);
        b.box(IRON, s * 0.45, 0, 0, 0.13, 0.05, 0.13); // a shoe under each post
      }
      b.box(paint("#d9c7a0", 0.7), 0, 0.5, 0, 0.82, 1.12, 0.04);
      b.box(WOOD_DARK, 0, 0.44, 0.02, 0.9, 0.06, 0.1); // the ledge the register lies on
      b.box("#fbfaf5", -0.1, 0.5, 0.045, 0.3, 0.012, 0.05);
      rod(b, "#2f5f8f", [0.1, 0.512, 0.03], [0.21, 0.512, 0.06], 0.006); // and the pen
      b.box(BARK, 0, 1.7, 0.14, 1.14, 0.04, 0.36, 0, 0.5);
      b.box(BARK, 0, 1.7, -0.14, 1.14, 0.04, 0.36, 0, -0.5);
      for (const s of [-1, 1]) b.box(WOOD_DARK, 0, 1.612, s * 0.265, 1.16, 0.03, 0.05, 0, s * 0.5); // a board along each eave
      b.box(WOOD_DARK, 0, 1.6, 0, 1.0, 0.1, 0.06);
      rod(b, WOOD_DARK, [-0.59, 1.835, 0], [0.59, 1.835, 0], 0.03, { seg: 4 }); // the ridge
      const w = b.world(0, 0.024);
      const material = surface({ map: trailheadTexture() });
      marks.notice = { material, open: material.map, closed: () => trailheadTexture(true) };
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.057), material);
      face.position.set(w.x, 1.06, w.z);
      face.rotation.y = w.ry;
      extras.push(face);
      if (season.festive) { // a wreath on the gable, with a bow
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * 6.283;
          b.clump(FIR[k % 2], Math.sin(a) * 0.13, 1.86 + Math.cos(a) * 0.13, 0.2, 0.062);
        }
        for (const s of [-1, 1]) b.box("#c4473a", s * 0.04, 1.69, 0.235, 0.08, 0.055, 0.03, 0, 0, s * 0.5);
        lit(b, (g) => { for (const a of [0.8, 2.4, 4.0, 5.6]) g.box("#ffe2a6", Math.sin(a) * 0.13, 1.845 + Math.cos(a) * 0.13, 0.262, 0.03, 0.03, 0.03, 0.6); });
      }
      const at = b.world(0, 0);
      blockAt(at.x, at.z, 0.5);
    });
  },

  /**
   * The Eddy's sandwich board, by the end of the kitchen counter where everybody on the way to
   * coffee walks past it: two chalkboards in timber frames, hinged at the top and held by a
   * chain on either side, with a ledge for the chalk. Both faces show the day's tab:
   * `marks.bill` hands the live scenery the sheet and how the bill is drawn on it (signs.js,
   * `tabBoard`), again and again while Hotdesk runs.
   */
  tab({ b, wx, wz, FACING, blockAt, extras, marks }, it) {
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      const sheet = new Sheet(...TAB), material = surface({ map: sheet.texture, rough: 0.95 }); // each face shows its chalk outwards only
      marks.bill = { sheet, paint: tabBoard };
      const lean = 0.2, mid = 0.5, out = 0.1, [wide, tall] = [TAB[0] / 1000, TAB[1] / 1000]; // how far each board leans back, and where its middle is
      for (const s of [1, -1]) {
        const w = b.world(0, s * out);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material);
        face.rotation.order = "YXZ";
        face.rotation.set(-lean, w.ry + (s > 0 ? 0 : Math.PI), 0);
        face.position.set(w.x, mid, w.z);
        extras.push(face);
        b.slab(SOOT, 0, mid - 0.0014 - tall / 2, s * (out - 0.007), wide, tall, 0.008, s > 0 ? 0 : Math.PI, -lean); // the board the chalk is on
        // its frame: a leg down either side, a rail under it
        for (const side of [-1, 1]) rod(b, WOOD, [side * (wide / 2 + 0.02), 0, s * (out + 0.1)], [side * (wide / 2 + 0.02), 0.975, s * 0.008], 0.021, { seg: 4 });
        rod(b, WOOD, [-wide / 2 - 0.02, 0.045, s * (out + 0.092)], [wide / 2 + 0.02, 0.045, s * (out + 0.092)], 0.017, { seg: 4 });
      }
      rod(b, WOOD_DARK, [-wide / 2 - 0.045, 0.985, 0], [wide / 2 + 0.045, 0.985, 0], 0.026, { seg: 4 }); // the ridge it is hinged on
      for (const side of [-1, 1]) rod(b, IRON, [side * (wide / 2 + 0.02), 0.36, -out - 0.03], [side * (wide / 2 + 0.02), 0.36, out + 0.03], 0.006, { seg: 4 }); // the chains that keep it from splaying
      b.slab(WOOD_DARK, 0, 0.07, out + 0.115, 0.3, 0.012, 0.04); // the ledge, and two ends of chalk
      rod(b, "#f2efe4", [-0.09, 0.09, out + 0.115], [-0.03, 0.09, out + 0.12], 0.007, { seg: 5 });
      rod(b, "#f2c230", [0.02, 0.09, out + 0.118], [0.07, 0.09, out + 0.112], 0.007, { seg: 5 });
      const at = b.world(0, 0);
      blockAt(at.x, at.z, 0.42);
    });
  },

  /**
   * A table tennis table at `p`, its length along `f`: two halves in the blue of the turf with
   * their lines, on trestles of steel tube, a net between two posts that clamp to the top, a
   * bat on either half and a ball. 2.74 m by 1.525 m and 76 cm high, as the rules have it.
   * Two who have nothing to do play at it (pingpong.js): they stand where the layout's
   * SPOTS.game says, the first of the two at the end that `f` has at its back.
   */
  pingpong({ b, frost, C, wx, wz, FACING, block, prop, game }, it) {
    const LONG = 2.74, WIDE = 1.525, HIGH = 0.76, SHEET = 0.022, NET = 0.1525;
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      for (const s of [-1, 1]) {
        const half = LONG / 2 - 0.008, mid = s * (LONG / 4 + 0.004); // the halves stand a finger apart under the net
        b.box(PONG.top, 0, HIGH - SHEET, mid, WIDE, SHEET, half);
        b.slab(PONG.line, 0, HIGH, s * (LONG / 2 - 0.01), WIDE, 0.0015, 0.02); // the end line
        for (const e of [-1, 1]) b.slab(PONG.line, e * (WIDE / 2 - 0.01), HIGH, mid, 0.02, 0.0015, half);
        b.slab(PONG.line, 0, HIGH, mid, 0.004, 0.0015, half); // and the one down the middle, for doubles
        // under it: a rail along each side and across the end, and a trestle near either end of the half
        for (const e of [-1, 1]) b.slab(PONG.frame, e * (WIDE / 2 - 0.08), HIGH - SHEET - 0.045, mid, 0.025, 0.045, half - 0.1);
        b.slab(PONG.frame, 0, HIGH - SHEET - 0.045, s * (LONG / 2 - 0.07), WIDE - 0.16, 0.045, 0.025);
        for (const z of [s * 0.22, s * (LONG / 2 - 0.3)]) {
          for (const e of [-1, 1]) b.slab(PONG.frame, e * (WIDE / 2 - 0.2), 0, z, 0.03, HIGH - SHEET - 0.045, 0.03);
          b.slab(PONG.frame, 0, 0.12, z, WIDE - 0.4, 0.03, 0.03);
        }
      }
      // the net: a post at either side, clamped to the edge, the mesh between them and a white tape along its top
      for (const e of [-1, 1]) {
        b.slab(PONG.frame, e * (WIDE / 2 + NET - 0.01), HIGH - 0.03, 0, 0.02, NET + 0.03, 0.02);
        b.slab(PONG.frame, e * (WIDE / 2 + NET / 2 - 0.02), HIGH - 0.03, 0, NET + 0.02, 0.028, 0.045);
      }
      const at = b.world(0, 0);
      frost.in(at.x, at.z, at.ry, (g) => g.box(PONG.net, 0, HIGH, 0, WIDE + 2 * NET - 0.04, NET - 0.012, 0.004));
      b.slab(PONG.tape, 0, HIGH + NET - 0.014, 0, WIDE + 2 * NET - 0.04, 0.014, 0.006);
      const a = b.world(-WIDE / 2 - NET, -LONG / 2), c = b.world(WIDE / 2 + NET, LONG / 2);
      block({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) });
      // What is picked up: a bat lying on either half, one with its black side up and one with
      // its red, and the ball by the second. Each is a thing of its own (`prop`), since two who
      // have nothing to do come and play with them (pingpong.js); the bats lie on their grips.
      if (!prop) return; // whoever asks only what stands on the floor (the audit) has it by now
      const bats = [[-0.3, -0.92, 3.5, false], [0.34, 0.86, 0.5, true]].map(([x, z, turn, red]) => {
        const mesh = prop(bat), w = b.world(x - Math.sin(turn) * BLADE, z - Math.cos(turn) * BLADE, turn); // the grip, with the blade's middle at [x, z]
        mesh.position.set(w.x, HIGH + GRIP / 2, w.z);
        mesh.rotation.set(red ? -Math.PI / 2 : Math.PI / 2, red ? w.ry + Math.PI : w.ry, 0, "YXZ"); // flat, the blade pointing on from the grip
        return mesh;
      });
      const ball = prop((b) => b.ball(BALL, 0, 0, 0, BALL_R)), lies = b.world(0.5, 0.7);
      ball.position.set(lies.x, HIGH + BALL_R, lies.z);
      game?.(tableTennis({ at, top: HIGH, net: NET, wide: WIDE, radius: BALL_R, blade: BLADE, bats, ball }));
    });
  },

  /**
   * The restroom's washstand in the plan rect `r`, along the wall behind it; one stands on its
   * `f` side. A stone top on a cupboard that hangs on the wall, a bowl standing on it for every
   * 1.2 m with a tap behind each and soap between them, a mirror up the wall as far as the walls
   * are cut, and at one end the paper towels over their bin.
   */
  vanity({ b, C, oriented, block, WALL_H }, it) {
    const O = oriented(it.r, it.f);
    b.in(O.cx, O.cz, O.ry, (b) => {
      const d = O.d, back = -d / 2, towels = 0.5, len = O.w - towels, mid = towels / 2, top = 0.865; // the towels have the last half metre, at -x
      const bowls = Math.max(1, Math.round(len / 1.2));
      b.box(STALL.panel, mid, 0.42, back + (d - 0.07) / 2, len - 0.04, 0.41, d - 0.07);
      b.box(C.worktop, mid, top - 0.035, 0, len, 0.035, d);
      b.slab(C.worktop, mid, top, back + 0.01, len, 0.07, 0.02); // what keeps the water off the wall
      for (let k = 0; k < bowls; k++) {
        const x = mid - len / 2 + ((k + 0.5) * len) / bowls;
        b.cyl(CHINA, x, top, 0.04, 0.17, 0.115, { seg: 12, top: 1.2 });
        b.cyl(BOWL_SHADE, x, top + 0.115, 0.04, 0.178, 0.002, { seg: 12 }); // the hollow of it, seen from above
        b.cyl(C.steel, x, top + 0.117, 0.04, 0.02, 0.002, { seg: 6 });
        b.cyl(C.steel, x, top, back + 0.075, 0.016, 0.25, { seg: 8 }); // the tap, and its spout over the bowl
        b.slab(C.steel, x, top + 0.235, back + 0.14, 0.024, 0.018, 0.15);
        b.slab(C.steel, x + 0.045, top + 0.11, back + 0.075, 0.07, 0.014, 0.014);
        if (k) b.cyl(SOAP, x - len / bowls / 2, top, back + 0.11, 0.03, 0.13, { seg: 6 }); // soap, between two bowls
      }
      b.slab(WOOD_DARK, mid, top + 0.09, back + 0.006, len - 0.12, WALL_H - top - 0.1, 0.012);
      b.slab(MIRROR, mid, top + 0.11, back + 0.014, len - 0.16, WALL_H - top - 0.14, 0.006);
      const x = -O.w / 2 + towels / 2;
      b.pad(C.white, x, 0.92, back + 0.066, 0.28, 0.3, 0.12, 0.02);
      b.slab("#fafafa", x, 0.86, back + 0.07, 0.2, 0.07, 0.012); // a sheet hangs out underneath
      b.cyl(C.steel, x, 0, back + 0.2, 0.15, 0.56, { seg: 10 });
      b.cyl(C.black, x, 0.56, back + 0.2, 0.125, 0.004, { seg: 10 });
    });
    block(O.R);
  },

  /**
   * `n` toilet stalls in a row in the plan rect `r`, against the wall behind them, their doors on
   * the `f` side: panels on steel feet, cut off where the walls are; in each a pan with an oak
   * seat and its cistern, a roll of paper, and a door that is shut with its latch on green.
   * Nobody walks in: the row is walked round.
   */
  stalls({ b, C, oriented, block, WALL_H }, it) {
    const O = oriented(it.r, it.f), n = it.n ?? 2;
    b.in(O.cx, O.cz, O.ry, (b) => {
      const w = O.w, d = O.d, each = w / n, back = -d / 2, front = d / 2, foot = 0.14, high = WALL_H - 0.12, thick = 0.03, door = 0.64;
      for (let k = 0; k <= n; k++) { // the panels between the stalls and at either end of the row
        const x = -w / 2 + k * each + (k === 0 ? thick / 2 : k === n ? -thick / 2 : 0);
        b.slab(STALL.panel, x, foot, (back + front) / 2, thick, high - foot, d);
        b.box(C.steel, x, 0, front - 0.06, 0.04, foot, 0.04);
      }
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + (k + 0.5) * each, post = (each - door - thick) / 2;
        for (const s of [-1, 1]) b.slab(STALL.panel, x + s * (door + post) / 2, foot, front - thick / 2, post, high - foot, thick);
        b.slab(STALL.door, x, foot + 0.02, front - thick / 2, door - 0.016, high - foot - 0.04, thick - 0.008);
        b.box(C.steel, x + door / 2 - 0.08, 0.88, front + 0.008, 0.06, 0.06, 0.02); // the latch, showing green
        b.slab(STALL.vacant, x + door / 2 - 0.08, 0.895, front + 0.0185, 0.03, 0.03, 0.002);
        // the pan: a cistern against the wall with its button, the bowl in front of it, the seat down
        b.box(CHINA, x, 0.36, back + 0.1, 0.4, 0.4, 0.18);
        b.cyl(C.steel, x, 0.76, back + 0.1, 0.024, 0.006, { seg: 6 });
        b.pad(CHINA, x, 0, back + 0.45, 0.36, 0.39, 0.52, 0.11);
        b.pad(WOOD, x, 0.39, back + 0.45, 0.375, 0.035, 0.5, 0.016);
        b.cyl("#fafafa", x + each / 2 - thick - 0.07, 0.62, back + 0.62, 0.055, 0.1, { seg: 10, rz: Math.PI / 2 }); // paper, on the panel
      }
    });
    block(O.R);
  },

  /**
   * What is on the two screens of a desk in the Tributary that a member works at (`p`: the
   * desk's dot, `f`: the way whoever sits there looks). A desk's screens show the office's code
   * when one of its people has it, and these are nobody's of the office: so each member's show
   * work of their own, which is none of ours, a table of figures, a letter, slides or a chart,
   * drawn as sheets of light a few millimetres before the glass. A cup stands by the keyboard.
   */
  worksheets({ b, glow, wx, wz, FACING, rnd }, it) {
    const W = 0.5, H = 0.29, low = 0.84, out = -0.017; // a screen's picture: its size, its lower edge, and how far before the monitor's middle
    const lit = (tone) => `#${new THREE.Color(tone).multiplyScalar(0.42).getHexString()}`; // what glows is drawn several times brighter than it is said: a screen is no lamp
    const sheets = {
      figures(g, ink) { // a table: a head, rows, one column picked out
        g.slab(lit("#cfd6d2"), 0, low, out, W, H, 0.001);
        g.slab(lit(ink), 0, low + H - 0.04, out - 0.001, W, 0.04, 0.001);
        for (let k = 1; k < 7; k++) g.slab(lit("#8f9a96"), 0, low + k * 0.036, out - 0.001, W - 0.03, 0.004, 0.001);
        for (const x of [-0.13, 0.0, 0.13]) g.slab(lit("#8f9a96"), x, low + 0.012, out - 0.001, 0.004, H - 0.06, 0.001);
        g.slab(lit("#f2c230"), 0.19, low + 0.084, out - 0.0015, 0.09, 0.03, 0.001);
      },
      letter(g, ink) { // a page on a grey ground, lines of writing on it
        g.slab(lit("#59626b"), 0, low, out, W, H, 0.001);
        g.slab(lit("#d9dcd6"), 0, low, out - 0.001, 0.26, H - 0.02, 0.001);
        for (let k = 0; k < 7; k++) g.slab(lit(k ? "#6f7780" : ink), k % 3 === 2 ? -0.03 : 0, low + 0.225 - k * 0.032, out - 0.0015, k % 3 === 2 ? 0.15 : 0.21, k ? 0.008 : 0.018, 0.001);
      },
      chart(g, ink) { // bars that mostly go up
        g.slab(lit("#27323a"), 0, low, out, W, H, 0.001);
        [0.07, 0.1, 0.085, 0.14, 0.17, 0.21].forEach((high, k) => g.slab(lit(k === 5 ? "#f2c230" : ink), -0.18 + k * 0.072, low + 0.03, out - 0.001, 0.046, high, 0.001));
        g.slab(lit("#9aa4ab"), 0, low + 0.026, out - 0.001, W - 0.06, 0.004, 0.001);
      },
      slide(g, ink) { // a heading, three points, a picture
        g.slab(lit("#d6d3c8"), 0, low, out, W, H, 0.001);
        g.slab(lit(ink), -0.06, low + 0.215, out - 0.001, 0.32, 0.034, 0.001);
        for (let k = 0; k < 3; k++) g.slab(lit("#6f7780"), -0.1, low + 0.15 - k * 0.045, out - 0.001, 0.22, 0.012, 0.001);
        g.slab(lit(ink), 0.15, low + 0.04, out - 0.001, 0.14, 0.13, 0.001);
      },
    };
    const kinds = Object.keys(sheets), first = Math.floor(rnd() * kinds.length), ink = rnd.pick(["#2f8f6a", "#c2552d", "#3f6fb5", "#8a4f9d"]);
    glow.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (g) => {
      [-1, 1].forEach((s, k) => g.in(s * 0.28, 0.2, s * 0.3, (g) => sheets[kinds[(first + k * (1 + Math.floor(rnd() * (kinds.length - 1)))) % kinds.length]](g, ink)));
    });
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => { // the cup: theirs, in the colour of what they are working on
      const x = rnd.pick([-0.5, 0.52, -0.42]), z = rnd.range(-0.26, -0.12);
      b.cyl(paint(ink, 0.35), x, 0.74, z, 0.038, 0.09, { seg: 8 });
      b.cyl("#3b2a20", x, 0.823, z, 0.031, 0.008, { seg: 8 });
    });
  },

  /** Bikes at a rack against the lobby wall: people ride to work along the river. More of them from April to October. */
  bikes({ b, wx, wz, FACING, C, block, season }, it) {
    const count = season.bikes ? 4 : 2;
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      for (let k = 0; k < 4; k++) { // the hoops, one per place
        const x = (k - 1.5) * 0.55;
        for (const dz of [0.25, 0.75]) rod(b, C.steel, [x - 0.14, 0, dz], [x - 0.14, 0.8, dz], 0.019);
        rod(b, C.steel, [x - 0.14, 0.8, 0.232], [x - 0.14, 0.8, 0.768], 0.019);
      }
      for (let k = 0; k < count; k++) bike(b, (k - 1.5) * 0.55 + (k % 2 ? 0.02 : -0.02), 0.72, k % 2 ? Math.PI : 0, BIKE_PAINT[(k * 2 + 1) % BIKE_PAINT.length]);
      const a = b.world(-1.25, 0), c = b.world(1.25, 1.6);
      block({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) });
    });
  },

  /**
   * The goose that walked in. The notice on the deck door says they do; this one did, and stands
   * in the Eddy looking at the kitchen. People walk round it.
   */
  goose({ b, wx, wz, blockAt }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    goose(b, x, z, it.rot ?? 0);
    blockAt(x, z, 0.3);
  },

  /** The campfire in the team area: stones round a steel bowl, logs leant together, and a fire that is all LEDs. */
  firepit({ b, glow, wx, wz, blockAt, pools, rnd }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    // the bowl: a foot, sides that open towards the rim, a bed of ash a finger below it
    b.cyl(IRON, x, 0, z, 0.3, 0.05, { seg: 12 });
    b.cyl(IRON, x, 0.05, z, 0.29, 0.2, { seg: 12, top: 1.66 });
    b.cyl(IRON, x, 0.25, z, 0.5, 0.03, { seg: 12 });
    b.cyl(SOOT, x, 0.262, z, 0.44, 0.024, { seg: 12 });
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * 6.283;
      b.clump(rnd.pick(STONE), x + Math.sin(a) * 0.62, 0.08, z + Math.cos(a) * 0.62, rnd.range(0.1, 0.14), 0.75);
    }
    // four logs leant together over the middle, and what is left of an older one
    for (let k = 0; k < 4; k++) {
      const a = k * 1.571 + 0.5, foot = [x + Math.sin(a) * 0.27, 0.3, z + Math.cos(a) * 0.27], head = [x - Math.sin(a) * 0.05, 0.6, z - Math.cos(a) * 0.05];
      rod(b, LOG, foot, head, 0.05, { seg: 8, top: 0.85 });
      rod(b, CUT, head, [head[0] - Math.sin(a) * 0.006, 0.606, head[2] - Math.cos(a) * 0.006], 0.036, { seg: 8 });
    }
    rod(b, SOOT, [x - 0.3, 0.31, z + 0.12], [x + 0.02, 0.31, z - 0.3], 0.04, { seg: 7 });
    for (const [dx, dz, r, h, tone] of [[0, 0, 0.1, 0.36, "#ff8a2a"], [0.11, 0.05, 0.07, 0.25, "#ffab3d"], [-0.09, 0.08, 0.07, 0.27, "#ff9a33"], [0.02, -0.11, 0.065, 0.22, "#ffab3d"], [-0.06, -0.06, 0.05, 0.2, "#ff9a33"], [0, 0.01, 0.05, 0.24, "#ffe08a"]]) {
      glow.cyl(tone, x + dx, 0.29, z + dz, r, h, { seg: 6, top: 0.08 });
    }
    for (let k = 0; k < 7; k++) glow.box(k % 2 ? "#ff6a1f" : "#ffab3d", x + Math.sin(k * 2.4) * (0.16 + (k % 3) * 0.07), 0.284, z + Math.cos(k * 2.4) * (0.16 + (k % 3) * 0.07), 0.05, 0.016, 0.04, k); // embers in the ash
    pools.push({ x, y: 0.03, z, r: 1.9, color: "#ffb36b", on: true });
    blockAt(x, z, 0.72);
  },

  /** December to March the hill above town is open: two pairs of skis and their poles lean by the coat rack. */
  skis({ b, wx, wz, FACING, season }, it) {
    if (!season.skis) return;
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      const lean = (y) => 0.16 - (y - 0.83) * 0.141; // how far from the wall a ski is at height y
      [["#e8643c", -0.2], ["#e8643c", -0.1], ["#2f8fd0", 0.1], ["#2f8fd0", 0.2]].forEach(([tone, x]) => {
        const top = paint(tone, 0.35);
        b.box(top, x, 0, 0.16, 0.085, 1.66, 0.014, 0, -0.14);
        b.box(top, x, 1.642, 0.064, 0.085, 0.15, 0.014, 0, 0.36); // the tip turns up, away from the wall
        b.box("#f6f6f2", x, 1.2, lean(1.26) + 0.002, 0.087, 0.12, 0.014, 0, -0.14); // a band across it
        b.box("#23252a", x, 0.74, lean(0.785) + 0.03, 0.06, 0.09, 0.05, 0, -0.14); // the binding: toe and heel
        b.box("#23252a", x, 0.48, lean(0.54) + 0.035, 0.066, 0.12, 0.06, 0, -0.14);
        b.box(top, x, 0.44, lean(0.47) + 0.05, 0.04, 0.06, 0.05, 0, -0.5);
      });
      for (const x of [-0.3, 0.3]) { // the poles: a grip, a shaft, a basket near the point
        rod(b, IRON, [x, 0, 0.18], [x, 1.08, 0.072], 0.009);
        rod(b, "#23252a", [x, 1.06, 0.074], [x, 1.2, 0.06], 0.017, { seg: 8 });
        b.cyl("#23252a", x, 0.09, 0.171, 0.045, 0.012, { seg: 8, rx: -0.1 });
      }
    });
  },

  /** What stands on the high table: whatever the calendar brings in. */
  treats({ b, wx, wz, season }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]), y = it.h;
    const pie = (px, pz, filling) => { // in its tin, the crust standing out round the filling
      b.cyl(paint("#c8ccd0", 0.35, 1), px, y, pz, 0.125, 0.03, { seg: 14, top: 1.2 });
      b.cyl(paint("#d9be8c", 0.8), px, y + 0.03, pz, 0.158, 0.014, { seg: 14 });
      b.cyl(paint(filling, 0.45), px, y + 0.034, pz, 0.132, 0.014, { seg: 14 });
    };
    if (season.thanksgiving) { // pumpkin pie, a dollop on it, and the plates
      pie(x - 0.16, z, "#c9762f");
      b.ball("#fbf8ee", x - 0.16, y + 0.055, z, 0.04, 0.6);
      b.cyl(CHINA, x + 0.2, y, z, 0.085, 0.05, { seg: 12 }); // a stack of them, the top one's rim showing
      b.cyl(CHINA, x + 0.2, y + 0.05, z, 0.07, 0.012, { seg: 12, top: 1.3 });
    } else if (season.fourth) { // a berry pie and three little flags
      pie(x - 0.12, z, "#6a3a6a");
      [["#c4473a", 0.16], ["#f6f6f2", 0.24], ["#2f5f8f", 0.32]].forEach(([tone, dx]) => {
        b.cyl("#d9be8c", x + dx, y, z, 0.006, 0.2, { seg: 5 });
        b.box(tone, x + dx + 0.045, y + 0.14, z, 0.09, 0.06, 0.008);
      });
    } else if (season.halloween) { // the candy bowl
      b.cyl(paint("#e07a2a", 0.4), x, y, z, 0.1, 0.09, { seg: 12, top: 1.5 });
      b.cyl("#3b2a20", x, y + 0.078, z, 0.14, 0.014, { seg: 12 });
      for (let k = 0; k < 14; k++) {
        const r = 0.035 + (k % 3) * 0.04;
        b.box(["#8a56c2", "#f0b429", "#e86aa0", "#49a77a"][k % 4], x + Math.sin(k * 1.7) * r, y + 0.088, z + Math.cos(k * 1.7) * r, 0.05, 0.022, 0.028, k * 1.1, 0.3);
      }
    } else if (season.tree) { // cookies on a plate, a flask of cocoa and two mugs
      b.cyl(CHINA, x - 0.12, y, z, 0.15, 0.012, { seg: 14 });
      for (let k = 0; k < 7; k++) b.cyl(paint(k % 3 ? "#c98a4b" : "#7a4f2a", 0.9), x - 0.12 + Math.sin(k * 0.9) * 0.085, y + 0.012, z + Math.cos(k * 0.9) * 0.085, 0.034, 0.012, { seg: 8 });
      b.cyl(paint("#c4473a", 0.35), x + 0.2, y, z, 0.05, 0.22, { seg: 10 });
      b.cyl(paint("#d9dde0", 0.3, 1), x + 0.2, y + 0.22, z, 0.05, 0.03, { seg: 10, top: 0.8 });
      b.cyl(paint("#d9dde0", 0.3, 1), x + 0.2, y + 0.25, z, 0.036, 0.045, { seg: 10 });
      for (const [dx, dz] of [[0.34, 0.07], [0.3, -0.09]]) {
        b.cyl(CHINA, x + dx, y, z + dz, 0.04, 0.09, { seg: 8 });
        b.cyl("#5a3d28", x + dx, y + 0.082, z + dz, 0.033, 0.01, { seg: 8 });
        b.box(CHINA, x + dx + 0.05, y + 0.025, z + dz, 0.03, 0.045, 0.014);
      }
    }
  },

  /** The Fourth of July: red, white and blue pennants on a line across the Eddy, which sags between its ends. */
  pennants(kit, it) {
    if (!kit.season.fourth) return;
    const { b } = kit, { ax, az, bx, bz, len, ry } = along(kit, it.s), n = Math.round(len / 0.3), lengths = Math.max(6, Math.round(len / 0.9));
    const at = (t) => [ax + (bx - ax) * t, it.h - Math.sin(t * Math.PI) * 0.14, az + (bz - az) * t];
    for (let k = 0; k < lengths; k++) rod(b, "#f1f1ee", at(k / lengths), at((k + 1) / lengths), 0.007, { seg: 4 });
    for (let k = 0; k < n; k++) { // each a three-cornered flag, its point down
      const [px, py, pz] = at((k + 0.5) / n);
      b.cyl(["#c4473a", "#f6f6f2", "#2f5f8f"][k % 3], px, py - 0.066, pz, 0.115, 0.012, { seg: 3, rx: Math.PI / 2, ry });
    }
  },

  /** July and August: a cooler of something cold by the kitchen counter, its lid pushed back. */
  cooler({ b, wx, wz, C, blockAt, season }, it) {
    if (!season.heat) return;
    const x = wx(it.p[0]), z = wz(it.p[1]), shell = paint("#2f6fbf", 0.5);
    b.pad(shell, x, 0, z, 0.62, 0.36, 0.36, 0.035);
    b.pad(paint("#f6f6f2", 0.5), x, 0.323, z - 0.207, 0.64, 0.05, 0.37, 0.02, 0, -1.0); // the lid, leant on the back edge
    b.box("#dfeef6", x, 0.34, z, 0.54, 0.03, 0.28); // ice to the brim
    for (const s of [-1, 1]) b.box(paint("#f6f6f2", 0.5), x + s * 0.32, 0.24, z, 0.03, 0.04, 0.16); // a grip at each end
    for (let k = 0; k < 5; k++) {
      const cx = x - 0.2 + k * 0.1, cz = z + (k % 2 ? 0.05 : -0.05);
      b.cyl(paint(["#c4473a", "#3fa35b", "#e9b93a"][k % 3], 0.3, 0.6), cx, 0.3, cz, 0.032, 0.11, { seg: 8 });
      b.cyl(C.steel, cx, 0.41, cz, 0.027, 0.006, { seg: 8 });
    }
    blockAt(x, z, 0.36);
  },

  /** From the day after Thanksgiving: the tree in the Eddy, with the gift exchange under it until the 25th. */
  tree({ b, glow, wx, wz, blockAt, season, rnd }, it) {
    if (!season.tree) return;
    const x = wx(it.p[0]), z = wz(it.p[1]);
    b.cyl(paint("#7a2e2a", 0.45), x, 0, z, 0.24, 0.12, { seg: 10, top: 0.7 }); // the stand, and a hand of trunk
    b.cyl(BARK, x, 0.1, z, 0.05, 0.3, { seg: 6 });
    // six tiers of boughs, each a skirt with the tips of its branches standing out from under the next
    const tiers = [0, 1, 2, 3, 4, 5].map((k) => [0.24 + k * 0.31, 0.6 - k * 0.09]); // where each begins, and how wide
    const girth = (y) => Math.max(0.03, ...tiers.map(([base, r]) => (y >= base && y <= base + 0.5 ? r * (1 - (0.86 * (y - base)) / 0.5) : 0))); // how far out the tree reaches at a height
    tiers.forEach(([base, r], k) => {
      b.cyl(FIR[k % 2], x, base, z, r, 0.5, { seg: 9, top: 0.14 });
      for (let n = 0; n < 9 - k; n++) {
        const a = (n / (9 - k)) * 6.283 + k * 0.6;
        b.leaf(FIR[k % 2], x + Math.sin(a) * r * 0.8, base + 0.035, z + Math.cos(a) * r * 0.8, r * 0.42 + 0.05, r * 0.36 + 0.06, a, -0.05, 0.5);
      }
    });
    for (let k = 0; k < 26; k++) {
      const t = k / 26, py = 0.34 + t * 1.72, r = girth(py) + 0.01, a = k * 2.4;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (k % 2) b.ball(paint(rnd.pick(["#d83a3a", "#e9b93a", "#3a7fd8", "#f1f1ee"]), 0.2, 0.4), px, py, pz, 0.05);
      else glow.box(rnd.pick(FAIRY), px, py - 0.025, pz, 0.05, 0.05, 0.05, a, 0.6);
    }
    glow.ball("#ffe08a", x, 2.33, z, 0.075);
    if (season.presents) { // each tied with a ribbon both ways, and a bow
      for (const [dx, dz, s, wrap, bow] of [[0.66, 0.22, 0.22, "#c4473a", "#f1f1ee"], [0.54, -0.32, 0.17, "#2f5f8f", "#e9b93a"], [-0.64, 0.26, 0.26, "#3f7a5b", "#c4473a"], [-0.54, -0.34, 0.15, "#e9b93a", "#2f5f8f"], [0.1, 0.68, 0.18, "#8a56c2", "#f1f1ee"]]) {
        b.in(x + dx, z + dz, rnd() * 3, (b) => {
          const ribbon = paint(bow, 0.4);
          b.box(paint(wrap, 0.5), 0, 0, 0, s * 1.3, s, s);
          b.box(ribbon, 0, 0, 0, 0.04, s + 0.004, s + 0.008);
          b.box(ribbon, 0, 0, 0, s * 1.3 + 0.008, s + 0.004, 0.04);
          for (const side of [-1, 1]) b.box(ribbon, side * 0.03, s, 0, 0.06, 0.03, 0.035, 0, 0, side * 0.5);
        });
      }
    }
    blockAt(x, z, 0.42);
  },

  /** The last two weeks of October: jack-o'-lanterns in the corner where the tree will stand, lit from inside. */
  jackolantern({ b, glow, wx, wz, blockAt, season, rnd }, it) {
    if (!season.halloween) return;
    const x = wx(it.p[0]), z = wz(it.p[1]);
    for (const [dx, dz, r, ribs] of [[0, 0, 0.24, 5], [0.44, 0.14, 0.17, 4], [-0.38, 0.2, 0.14, 4]]) {
      const tone = paint(rnd.pick(["#e07a2a", "#d9682a", "#e88a34"]), 0.6), cx = x + dx, cz = z + dz, cy = r * 0.66;
      // a pumpkin has ribs: as many balls round its middle, the first of them looking south, at whoever looks at the office
      for (let k = 0; k < ribs; k++) b.ball(tone, cx + Math.sin((k / ribs) * 6.283) * r * 0.45, cy, cz + Math.cos((k / ribs) * 6.283) * r * 0.45, r * 0.66);
      rod(b, paint("#4f7a3a", 0.9), [cx, cy + r * 0.4, cz], [cx + r * 0.1, cy + r * 0.62 + 0.03, cz - r * 0.06], 0.028, { top: 0.6 });
      const face = cz + r * 1.05;
      for (const s of [-1, 1]) glow.cyl("#ffd27a", cx + s * r * 0.22, cy + r * 0.14 - 0.015, face, r * 0.13, 0.03, { seg: 3, rx: -Math.PI / 2 }); // eyes with their points up
      glow.cyl("#ffd27a", cx, cy - r * 0.03 - 0.015, face, r * 0.07, 0.03, { seg: 3, rx: -Math.PI / 2 });
      glow.box("#ffd27a", cx, cy - r * 0.3, cz + r * 1.0, r * 0.56, r * 0.12, 0.04);
      for (const s of [-1, 1]) glow.box("#ffd27a", cx + s * r * 0.33, cy - r * 0.24, cz + r * 0.97, r * 0.14, r * 0.12, 0.04, 0, 0, s * 0.5); // the corners of the grin
    }
    blockAt(x, z, 0.4);
  },

  /** The deck's railing along a segment `s`: wooden posts and a top rail, three steel cables between. */
  railing(kit, it) {
    const { b, C } = kit, { cx, cz, len, ry } = along(kit, it.s), posts = Math.max(1, Math.round(len / 1.6));
    b.in(cx, cz, ry, (b) => {
      for (let k = 0; k <= posts; k++) b.box(WOOD_DARK, -len / 2 + (k * len) / posts, 0, 0, 0.09, 1.02, 0.09);
      b.box(WOOD, 0, 1.02, 0, len + 0.12, 0.05, 0.16);
      for (const y of [0.28, 0.52, 0.76]) b.box(C.steel, 0, y, 0, len, 0.014, 0.014);
    });
  },

  /** A line of bulbs over the deck on tall posts, sagging between them. They are always on. */
  stringlights(kit, it) {
    const { b, glow } = kit, { cx, cz, len, ry } = along(kit, it.s), spans = Math.max(1, Math.round(len / 5)), span = len / spans;
    b.in(cx, cz, ry, (b) => {
      for (let k = 0; k <= spans; k++) {
        rod(b, WOOD_DARK, [-len / 2 + k * span, 1.0, 0.1], [-len / 2 + k * span, it.h + 0.06, 0.1], 0.032, { seg: 8, top: 0.8 });
        b.box(IRON, -len / 2 + k * span, it.h + 0.02, 0.1, 0.03, 0.03, 0.09); // the hook the line hangs from
      }
      kit.lit(b, (g) => {
        for (let k = 0; k < spans; k++) {
          const n = Math.round(span / 0.42);
          for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n, x = -len / 2 + (k + t) * span, y = it.h - Math.sin(t * Math.PI) * 0.3;
            // a bulb is a little cone, wide at the bottom, under its socket: there are too many of them for balls
            g.cyl(FAIRY[(i + k) % FAIRY.length], x, y - 0.05, 0.1, 0.048, 0.075, { seg: 7, top: 0.45 });
            b.cyl("#3b3e43", x, y + 0.022, 0.1, 0.017, 0.03, { seg: 4 });
            b.box("#3b3e43", x, y + 0.04, 0.1, span / n + 0.02, 0.012, 0.012, 0, 0, -Math.cos(t * Math.PI) * 0.22); // the wire, a bit at a time
          }
        }
      });
    });
  },

  /**
   * A wooden chair on the deck, tipped well back, with a view of the river. They are out from
   * April to October; for the rest of the year they are stacked away and there is nowhere to sit.
   */
  deckchair({ b, wx, wz, FACING, seat, blockAt, season, rnd }, it) {
    if (!season.deck) return;
    const x = wx(it.p[0]), z = wz(it.p[1]), rot = FACING[it.f];
    const tone = paint(rnd.pick(["#c2552d", "#2f7f86", "#d8a53f", "#5f8f4f"]), 0.6);
    b.in(x, z, rot, (b) => {
      // five slats for the seat, falling towards the back, and five for the back, fanned, the middle one tallest
      for (let k = 0; k < 5; k++) b.box(tone, 0, 0.385 - k * 0.019, 0.27 - k * 0.118, 0.56, 0.019, 0.105, 0, -0.16);
      for (let k = -2; k <= 2; k++) {
        const high = 0.86 - Math.abs(k) * 0.06;
        b.box(tone, k * 0.116 - Math.sin(k * 0.05) * high / 2, 0.26, -0.3 - 0.168 * high + 0.145, 0.105, high, 0.019, 0, -0.34, -k * 0.05);
      }
      b.box(tone, 0, 0.56, -0.415, 0.6, 0.07, 0.03, 0, -0.34); // the rail the back's slats are screwed to
      for (const s of [-1, 1]) {
        b.box(tone, s * 0.33, 0.52, 0.06, 0.13, 0.03, 0.72);
        b.box(tone, s * 0.3, 0, 0.3, 0.05, 0.52, 0.08);
        b.box(tone, s * 0.3, 0.02, -0.02, 0.035, 0.09, 0.78, 0, -0.16); // the rail the seat lies on, down to the deck behind
        b.box(tone, s * 0.3, 0.3, -0.33, 0.05, 0.24, 0.07, 0, -0.34);
      }
    });
    seat({ role: "lounge", room: it.room, x, z, rot, h: 0.36 });
    blockAt(x, z, 0.38);
  },

  /** In the cold months a patio heater stands on the deck, and glows; from April to October it is a parasol. */
  heater({ b, glow, wx, wz, C, blockAt, pools, season }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    if (season.deck) {
      // a weight for a foot, a wooden pole, six panels of canvas and a knob on top
      b.cyl(IRON, x, 0, z, 0.28, 0.06, { seg: 10, top: 0.85 });
      b.cyl(WOOD_DARK, x, 0.06, z, 0.03, 2.42, { seg: 8 });
      b.cyl(paint("#f1e6c8", 0.9), x, 2.05, z, 1.35, 0.42, { seg: 6, top: 0.04 });
      for (let k = 0; k < 6; k++) rod(b, WOOD_DARK, [x, 2.44, z], [x + Math.sin(k * 1.0472) * 1.36, 2.04, z + Math.cos(k * 1.0472) * 1.36], 0.014, { seg: 4 }); // a rib under each seam
      b.cyl(WOOD_DARK, x, 2.47, z, 0.05, 0.06, { seg: 8, top: 0.5 });
    } else {
      // the gas bottle's housing on a foot, a post, the burner in its guard and a wide hood over it
      b.cyl(IRON, x, 0, z, 0.26, 0.04, { seg: 12 });
      b.cyl(C.steel, x, 0.04, z, 0.2, 0.72, { seg: 12, top: 0.9 });
      b.cyl(IRON, x, 0.76, z, 0.18, 0.05, { seg: 12, top: 0.3 });
      b.cyl(C.steel, x, 0.8, z, 0.035, 0.94, { seg: 8 });
      b.cyl(IRON, x, 1.72, z, 0.075, 0.09, { seg: 8 });
      glow.cyl("#ff8a3c", x, 1.81, z, 0.1, 0.22, { seg: 8 });
      b.cyl(IRON, x, 2.03, z, 0.11, 0.02, { seg: 8 });
      b.cyl(C.steel, x, 2.04, z, 0.44, 0.1, { seg: 12, top: 0.22 });
      b.cyl(C.steel, x, 2.14, z, 0.035, 0.035, { seg: 8 });
      pools.push({ x, y: 0.03, z, r: 1.7, color: "#ffab6b", on: true });
    }
    blockAt(x, z, 0.3);
  },

  /**
   * The last week of the year: a potato the size of an armchair hangs in the lobby, lights round
   * it, waiting to be lowered at midnight on the 31st.
   */
  spud({ b, glow, wx, wz, season }, it) {
    if (!season.spud) return;
    const x = wx(it.p[0]), z = wz(it.p[1]), y = it.h, skin = paint("#b8894f", 0.9);
    b.cyl("#8a9199", x, y + 0.3, z, 0.012, 1.4, { seg: 5 });
    b.ball(skin, x, y, z, 0.5, 0.62);
    b.ball(paint("#c79a60", 0.9), x - 0.12, y + 0.08, z + 0.1, 0.36, 0.6);
    b.ball(skin, x + 0.2, y - 0.02, z - 0.04, 0.36, 0.66); // longer one way than the other, as a potato is
    for (const [dx, dy, dz] of [[0.2, 0.05, 0.4], [-0.25, -0.08, 0.36], [0.05, -0.16, 0.42], [0.34, -0.02, 0.2]]) b.clump(paint("#8a6238", 1), x + dx, y + dy, z + dz, 0.035, 0.6);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.283;
      glow.box(FAIRY[k % FAIRY.length], x + Math.sin(a) * 0.6, y + Math.sin(a * 2) * 0.05 - 0.025, z + Math.cos(a) * 0.6, 0.05, 0.05, 0.05, a, 0.6);
    }
    for (let k = 0; k < 14; k++) { // on a hoop of wire round it
      const a = (k / 14) * 6.283, c = ((k + 1) / 14) * 6.283;
      rod(b, "#3b3e43", [x + Math.sin(a) * 0.6, y + Math.sin(a * 2) * 0.05, z + Math.cos(a) * 0.6], [x + Math.sin(c) * 0.6, y + Math.sin(c * 2) * 0.05, z + Math.cos(c) * 0.6], 0.007, { seg: 4 });
    }
  },
};

/**
 * What the calendar puts on every desk somebody has: a candy cane from the first of December to
 * the 25th, a little candy pumpkin for Halloween. `b` draws in the desk's own frame (x along the
 * top, the chair at z = -0.71), `top` is the height of the desk top; it draws boxes only.
 */
export function onDesks(b, { season, top }) {
  if (season.candy) {
    for (let k = 0; k < 6; k++) b.box(k % 2 ? "#fbfaf5" : "#d8392e", -0.06 + k * 0.022, top, 0.03, 0.022, 0.014, 0.014);
    b.box("#d8392e", 0.075, top, 0.02, 0.014, 0.014, 0.034);
    b.box("#fbfaf5", 0.06, top, 0.005, 0.022, 0.014, 0.014);
  } else if (season.halloween) {
    b.box("#e07a2a", 0, top, 0.03, 0.06, 0.05, 0.06);
    b.box("#4f7a3a", 0, top + 0.05, 0.03, 0.012, 0.016, 0.012);
  }
}
