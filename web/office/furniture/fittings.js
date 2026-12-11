// What an office is fitted out with besides seats, tables and storage: plants, stairs, what
// hangs on the walls, rugs, lamps, curtains, screens. Each kind is `kind(kit, item)`, as a
// place's own builders are (the top of build.js says what the kit holds).
import * as THREE from "three";
import { paint } from "../geo.js";
import { Sheet } from "../signs.js";
import { surface } from "../surface.js";
import * as tex from "../textures.js";

const RUGS = {
  teal: ["#2f7f86", "#3f9a9a"], mustard: ["#c9952f", "#dcae4a"], terracotta: ["#b5553a", "#c96d4f"],
  blue: ["#35618f", "#4577a8"], plum: ["#7d4873", "#96608a"], moss: ["#5f7f3a", "#76964d"],
};
// A pendant lamp: the lacquered shade of the dome, its cord, and the holder of a bare bulb.
const LAMP = { shade: paint("#bb6a50", 0.4), cord: paint("#8d4a38", 0.7), holder: paint("#e23b40", 0.4) };
// The gilt of the frame for the employee of the month: bright where it stands proud, deeper in the hollows.
const GILT = { gold: paint("#c9a24a", 0.35, 0.5), deep: paint("#a8842f", 0.5, 0.5) };
const posterGeo = new THREE.PlaneGeometry(0.54, 0.74);
/** A colour between two, as a hex string. */
const blend = (a, b, t) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

export default {
  /** A planter box with a row of plants, one kind to a planter. */
  planter({ b, C, rect, block, rnd }, it) {
    const R = rect(it.r);
    b.box(C.white, R.cx, 0, R.cz, R.w, 0.5, R.d);
    b.box(C.soil, R.cx, 0.5, R.cz, R.w - 0.06, 0.01, R.d - 0.06);
    const along = R.w >= R.d, len = along ? R.w : R.d;
    // A row of plants, one kind to a planter: upright blades (a snake plant) or a spray of arching leaves.
    const n = Math.max(2, Math.round(len / 0.3)), upright = rnd() < 0.4, tones = [C.plant, C.plantDark, C.plantLight];
    for (let k = 0; k < n; k++) {
      const o = -len / 2 + ((k + 0.5) * len) / n;
      const x = R.cx + (along ? o : rnd.range(-0.04, 0.04)), z = R.cz + (along ? rnd.range(-0.04, 0.04) : o);
      const leaves = upright ? 6 : 9, turn = rnd() * 6.28;
      for (let l = 0; l < leaves; l++) {
        const heading = turn + (l * 6.28) / leaves + rnd.range(-0.3, 0.3);
        if (upright) b.leaf(rnd.pick(tones), x, 0.5, z, rnd.range(0.5, 0.85), rnd.range(0.07, 0.1), heading, rnd.range(1.25, 1.5), rnd.range(0, 0.25));
        else b.leaf(rnd.pick(tones), x, 0.5, z, rnd.range(0.4, 0.62), rnd.range(0.11, 0.16), heading, rnd.range(0.6, 1.35), rnd.range(0.6, 1.3));
      }
    }
    block(R);
  },
  /** A tree in a tub. */
  plantpot({ b, C, wx, wz, blockAt, rnd }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    // A tree in a tub: a thin stem and big leaves, the lower ones arching out, the top ones reaching up.
    b.cyl(C.white, x, 0, z, 0.22, 0.42, { seg: 16, top: 1.2 });
    b.cyl(C.soil, x, 0.4, z, 0.25, 0.015, { seg: 16 });
    b.cyl("#6b5a45", x, 0.4, z, 0.022, 0.85, { seg: 8, top: 0.7 });
    for (let l = 0; l < 16; l++) {
      const up = l / 15, heading = l * 2.4 + rnd.range(-0.3, 0.3);
      b.leaf(rnd.pick([C.plant, C.plantDark, C.plantLight]), x, 0.75 + up * 0.5, z, rnd.range(0.5, 0.72) * (1 - up * 0.25), rnd.range(0.2, 0.27), heading, 0.25 + up * 1.0 + rnd.range(-0.1, 0.1), 0.9 - up * 0.5);
    }
    blockAt(x, z, 0.28);
  },
  /** A staircase in the plan rect `r`: one flight up to where the walls are cut, one down through the floor. */
  stairs({ b, glass, C, rect, WALL_H, stairwell, flight }, it) {
    // Two flights side by side, both starting at the landing on the west. The north one goes
    // up and stops where the walls are cut. The south one goes down: its steps descend through
    // the opening in the floor (`stairwell`), darker the deeper they are, to where the flight
    // turns half a storey below. Every step has a metal nosing. The opening is guarded
    // between the flights and along the far side, by a pane between posts under a round
    // rail; inside the well a handrail follows the steps down.
    const R = rect(it.r), n = 11, sw = R.w / n, dh = R.d / 2 - 0.1;
    for (let i = 0; i < n; i++) {
      const h = ((i + 1) * WALL_H) / n, from = R.x0 + i * sw;
      b.slab(i % 2 ? "#c4c7cc" : "#cdd0d5", from + sw / 2, 0, R.z0 + dh / 2, sw, h, dh);
      b.slab(C.rail, from + 0.014, h - 0.009, R.z0 + dh / 2, 0.05, 0.012, dh - 0.01);
    }
    const W = rect(stairwell(it.r)), rise = flight / n, pit = flight + 0.5;
    for (let i = 0; i < n; i++) {
      const top = -(i + 1) * rise, deep = i / (n - 1), from = W.x0 + i * sw;
      b.slab(blend(i % 2 ? "#bfc2c8" : "#c8cbd0", "#2b2e34", deep), from + sw / 2, -pit, W.cz, sw, pit + top, W.d);
      b.slab(blend("#868e96", "#1f2126", deep), from + sw - 0.014, top - 0.009, W.cz, 0.05, 0.012, W.d - 0.05);
      // the sides of the well, a band for every step down
      const side = blend("#a3a7ae", "#1f2126", deep), len = W.x1 - from;
      for (const z of [W.z0 + 0.01, W.z1 - 0.01]) b.slab(side, from + len / 2, top, z, len, rise, 0.02);
      b.slab(side, W.x1 - 0.01, top, W.cz, 0.02, rise, W.d);
    }
    b.slab(C.steel, W.x0 - 0.02, 0, W.cz, 0.04, 0.008, W.d); // the edge of the first step
    const posts = Math.max(2, Math.round(W.w / 1.3));
    for (const guard of [W.z0 - 0.03, W.z1 - 0.012]) {
      for (let k = 0; k <= posts; k++) b.cyl(C.rail, W.x0 + (k * W.w) / posts, 0, guard, 0.018, 0.94, { seg: 8 });
      b.cyl(C.rail, W.cx, 0.95 - (W.w + 0.05) / 2, guard, 0.022, W.w + 0.05, { seg: 8, rz: Math.PI / 2 });
      for (const y of [0.08, 0.8]) b.slab(C.rail, W.cx, y, guard, W.w, 0.02, 0.024); // what holds the pane
      glass.box("#cfe0e8", W.cx, 0.1, guard, W.w - 0.03, 0.7, 0.012);
    }
    const slope = Math.atan2(flight, W.w), len = Math.hypot(W.w, flight) - 0.3, hand = W.z0 + 0.085;
    b.cyl(C.rail, W.cx, 0.9 - flight / 2 - len / 2, hand, 0.02, len, { seg: 8, rz: Math.PI / 2 - slope });
    for (const t of [0.1, 0.5, 0.9]) b.slab(C.rail, W.x0 + t * W.w, 0.9 - t * flight - 0.05, hand - 0.035, 0.02, 0.04, 0.07); // its brackets, on the side of the well
  },
  /**
   * A framed poster on a wall: `art` names one of the place's posters, and each hangs once. A
   * design that counts (`counts` on its drawing) is told what Hotdesk counts as a fourth
   * argument, null until something is known: live.js draws it again when that changes.
   */
  poster({ b, C, wx, wz, FACING, extras, hang, rnd, marks }, it) {
    const drawing = hang(it.art); // refuses a design that hangs already, and one the place does not have
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      // a frame of four mouldings that stand proud of the sheet, on a back
      const tone = rnd.pick(["#23252a", "#f3f3f0", C.ply]);
      b.slab(tone, 0, 0.4, 0.011, 0.6, 0.8, 0.02);
      for (const s of [-1, 1]) {
        b.box(tone, 0, 0.785 + s * 0.385, 0.018, 0.6, 0.03, 0.036);
        b.box(tone, s * 0.285, 0.43, 0.018, 0.03, 0.74, 0.036);
      }
      const w = b.world(0, 0.024);
      let map;
      if (drawing.counts) { // made with the office, as every sheet that is drawn on while it runs
        const live = new Sheet(300, 400);
        live.draw((ctx, w, h) => drawing(ctx, w, h, null));
        (marks.counting ??= []).push({ art: it.art, sheet: live, draw: drawing });
        map = live.texture;
      } else map = tex.posterTexture(drawing);
      const sheet = new THREE.Mesh(posterGeo, surface({ map, rough: 0.7 }));
      sheet.position.set(w.x, 0.8, w.z);
      sheet.rotation.y = w.ry;
      extras.push(sheet);
    });
  },
  /** A team board on wheels; live.js writes on it. */
  board({ b, C, wx, wz, FACING, extras, block, boardMaterial }, it) {
    // a team board on wheels
    const x = wx(it.p[0]), z = wz(it.p[1]);
    b.in(x, z, FACING[it.f], (b) => {
      for (const s of [-1, 1]) { // a tube up each side, on a foot with two castors
        b.cyl(C.steel, s * 0.782, 0.09, 0, 0.017, 1.79, { seg: 8 });
        b.cyl(C.steel, s * 0.782, 0.086 - 0.26, 0, 0.02, 0.52, { seg: 8, rx: Math.PI / 2 });
        for (const t of [-1, 1]) b.cyl(C.black, s * 0.782, 0.033 - 0.013, t * 0.225, 0.033, 0.026, { seg: 8, rz: Math.PI / 2 });
        b.box(C.steel, s * 0.755, 0.788, 0, 0.02, 1.034, 0.04); // the board's edge, down this side
      }
      b.cyl(C.steel, 0, 0.32 - 0.782, 0, 0.013, 1.564, { seg: 8, rz: Math.PI / 2 }); // the stretcher between the feet
      b.box("#eceeed", 0, 0.78, 0, 1.5, 1.05, 0.03);
      for (const y of [0.768, 1.822]) b.box(C.steel, 0, y, 0, 1.53, 0.02, 0.04);
      b.box(C.steel, 0, 0.752, 0.05, 1.3, 0.016, 0.07); // the tray, with three pens and the sponge
      for (const [dx, tone, turn] of [[-0.36, "#d8392e", 0.08], [-0.2, "#2a6fbf", -0.12], [-0.05, "#1b1b1a", 0.04]]) {
        b.cyl(paint(tone, 0.45), dx, 0.778 - 0.06, 0.05, 0.01, 0.12, { seg: 6, rz: Math.PI / 2, ry: turn });
      }
      b.box(C.anthracite, 0.3, 0.768, 0.05, 0.11, 0.028, 0.045);
      const w = b.world(0, 0.017);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.99), boardMaterial);
      face.position.set(w.x, 1.305, w.z);
      face.rotation.y = w.ry;
      extras.push(face);
    });
    const across = it.f === "n" || it.f === "s";
    block(across ? { x0: x - 0.8, z0: z - 0.28, x1: x + 0.8, z1: z + 0.28 } : { x0: x - 0.28, z0: z - 0.8, x1: x + 0.28, z1: z + 0.8 });
  },
  /** A rug, round (`c`, `rad`) or in the plan rect `r`, in one of the tones. */
  rug({ b, wx, wz, wlen, rect }, it) {
    // lies just above the floor finishes and below the shadows under people's feet. The border is a
    // sheet under the field, and the field stands 2.5 mm over it: with less between them the two
    // showed through each other in streaks from far away, where the picture cannot tell depths so close apart.
    const [edge, field] = RUGS[it.tone];
    if (it.c) {
      const x = wx(it.c[0]), z = wz(it.c[1]), r = wlen(it.rad);
      b.cyl(edge, x, 0.0075, z, r, 0.001, { seg: 28 });
      b.cyl(field, x, 0.0075, z, r - 0.18, 0.0035, { seg: 28 });
    } else {
      const R = rect(it.r);
      b.box(edge, R.cx, 0.0075, R.cz, R.w, 0.001, R.d);
      b.box(field, R.cx, 0.0075, R.cz, R.w - 0.36, 0.0035, R.d - 0.36);
    }
  },
  /** A pendant lamp over a table: `kind` dome, or else a cluster of bare bulbs. */
  lamp({ b, glow, C, wx, wz, pools }, it) {
    const x = wx(it.p[0]), z = wz(it.p[1]);
    if (it.kind === "dome") {
      // the shade is spun from one sheet: steep at the rim, flatter towards the top, where the holder sits
      b.cyl(LAMP.shade, x, 1.62, z, 0.27, 0.075, { seg: 16, top: 0.9 });
      b.cyl(LAMP.shade, x, 1.695, z, 0.243, 0.07, { seg: 16, top: 0.74 });
      b.cyl(LAMP.shade, x, 1.765, z, 0.18, 0.055, { seg: 10, top: 0.45 });
      b.cyl(LAMP.cord, x, 1.82, z, 0.04, 0.07, { seg: 8, top: 0.8 });
      b.cyl(LAMP.cord, x, 1.89, z, 0.008, 1.2, { seg: 6 });
      b.cyl(LAMP.cord, x, 3.08, z, 0.05, 0.03, { seg: 8, top: 1.4 }); // where the cord goes into the ceiling
      glow.cyl("#ffe3b0", x, 1.612, z, 0.235, 0.012, { seg: 16 });
      pools.push({ x, y: 0.75, z, r: 1.15, color: "#ffd49a", on: true });
    } else {
      const bulbs = [[-0.36, 0.08, 1.72], [-0.13, -0.13, 1.96], [0.1, 0.13, 1.62], [0.31, -0.07, 1.86], [0.02, 0.0, 2.1]];
      for (const [dx, dz, h] of bulbs) {
        glow.ball("#ffe9bd", x + dx, h, z + dz, 0.078);
        glow.cyl("#ffe9bd", x + dx, h + 0.045, z + dz, 0.062, 0.04, { seg: 8, top: 0.5 }); // the neck of the bulb
        b.cyl(LAMP.holder, x + dx, h + 0.075, z + dz, 0.033, 0.06, { seg: 8 });
        b.cyl(LAMP.holder, x + dx, h + 0.135, z + dz, 0.033, 0.03, { seg: 8, top: 0.35 });
        b.cyl(C.redDark, x + dx, h + 0.16, z + dz, 0.006, 3.09 - h - 0.16, { seg: 6 });
        b.cyl(C.redDark, x + dx, 3.08, z + dz, 0.028, 0.03, { seg: 6 }); // and each cord into the ceiling
      }
      pools.push({ x, y: 1.06, z, r: 1.3, color: "#ffdca6", on: true });
    }
  },
  /** The lounges' red curtain, drawn back beside a window. */
  curtain({ b, C, wx, wz, FACING, WALL_H, rnd }, it) {
    // The lounges' red curtain, drawn back beside the window: cloth in round folds of every
    // width, gathered a little towards the rail, that hangs to just below the sill and is cut
    // off at the top where the walls are.
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      const width = 0.46, low = 0.34;
      b.box(C.redDark, 0, low + 0.025, 0.1, width - 0.05, WALL_H - low - 0.027, 0.05); // the cloth between two folds, in their shade
      for (let x = -width / 2, last = 0; x < width / 2 - 0.05;) {
        // no two folds are as wide or hang quite alike, and most of them touch
        const r = rnd.range(0.032, 0.05), from = low + rnd.range(0, 0.03);
        x += last ? (last + r) * rnd.range(0.82, 1.12) : r;
        b.cyl(C.red, x, from, 0.125 - r * 0.25, r, WALL_H - from, { seg: 8, top: rnd.range(0.8, 0.95), rz: rnd.range(-0.025, 0.025) });
        last = r;
      }
    });
  },
  /** A meeting room's screen; live.js shows things on it. */
  screen({ b, C, wx, wz, FACING, lit, marks }, it) {
    // A meeting room's screen on its stand, a column on a plate that stands against the wall;
    // "small" hangs on a booth's glass; "video" is the big one for calls, on a trolley, with a
    // camera on top and a speaker below. Dark until live.js has something to show on it.
    const [sw, sh, y0] = it.kind === "small" ? [0.62, 0.36, 0.9] : it.kind === "video" ? [1.7, 0.96, 0.5] : [1.2, 0.7, 0.5];
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      if (it.kind === "video") {
        for (const s of [-1, 1]) {
          b.box(C.steel, s * 0.42, 0.06, 0.09, 0.05, 0.035, 0.42); // a foot, on two castors
          for (const dz of [-0.09, 0.27]) b.cyl(C.black, s * 0.42, 0.031 - 0.013, dz, 0.031, 0.026, { seg: 8, rz: Math.PI / 2 });
          b.box(C.steel, s * 0.3, 0.095, 0.0175, 0.07, y0 + 0.3, 0.025);
        }
        b.box(C.steel, 0, 0.06, 0.0175, 0.8, 0.035, 0.03);
        b.box(C.black, 0, y0 - 0.085, 0.03, 0.9, 0.065, 0.05); // the speaker
        b.box(C.black, 0, y0 + sh, 0.032, 0.2, 0.045, 0.045); // the camera, and its lens
        b.cyl(C.monitor, 0, y0 + sh + 0.0225 - 0.006, 0.058, 0.014, 0.012, { seg: 8, rx: Math.PI / 2 });
      } else if (it.kind !== "small") {
        b.box(C.steel, 0, 0, 0.15, 0.6, 0.02, 0.3);
        b.box(C.steel, 0, 0.02, 0.0175, 0.16, y0 + 0.3, 0.025);
      }
      b.box(C.black, 0, y0 + sh * 0.18, 0.018, sw * 0.7, sh * 0.64, 0.026); // the housing on its back
      b.box(C.black, 0, y0, 0.042, sw, sh, 0.026);
      lit(b, (g) => g.box("#2b3f66", 0, y0 + 0.035, 0.058, sw - 0.08, sh - 0.07, 0.004));
      const w = b.world(0, 0.063);
      marks.screens.push({ room: it.room, remote: Boolean(it.remote), x: w.x, y: y0 + sh / 2, z: w.z, ry: w.ry, w: sw - 0.08, h: sh - 0.07 });
    });
  },
  /** The gilt frame for the employee of the month; live.js fills it. */
  frame({ b, wx, wz, FACING, marks }, it) {
    // the gilt frame for the employee of the month; live.js fills it
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      // A ground that shows as a slip round the picture and as the hollow of the moulding; on
      // it a lip next to the picture, a round bead along the outside, and a boss on every corner.
      const y = 0.815, lip = [0.235, 0.31], bead = [0.263, 0.338];
      b.slab(GILT.deep, 0, y - bead[1] - 0.013, 0.013, 2 * bead[0] + 0.026, 2 * bead[1] + 0.026, 0.026);
      for (const s of [-1, 1]) {
        b.slab(GILT.gold, 0, y + s * lip[1] - 0.006, 0.032, 2 * lip[0] + 0.012, 0.012, 0.024);
        b.slab(GILT.gold, s * lip[0], y - lip[1] + 0.006, 0.032, 0.012, 2 * lip[1] - 0.012, 0.024);
        b.cyl(GILT.gold, 0, y + s * bead[1] - bead[0], 0.037, 0.013, 2 * bead[0], { seg: 8, rz: Math.PI / 2 });
        b.cyl(GILT.gold, s * bead[0], y - bead[1], 0.037, 0.013, 2 * bead[1], { seg: 8 });
        for (const t of [-1, 1]) b.cyl(GILT.gold, s * bead[0], y + t * bead[1] - 0.011, 0.046, 0.022, 0.022, { seg: 8, rx: Math.PI / 2, top: 0.6 });
      }
      const w = b.world(0, 0.028);
      marks.frame = { x: w.x, y: 0.815, z: w.z, ry: w.ry, w: 0.45, h: 0.6 };
    });
  },
  /** A small notice stuck flat on a wall or a door: `art` names one of the place's decals. */
  decal({ b, wx, wz, FACING, marks, place }, it) {
    // a small notice stuck flat on a wall or a door: `art` names one of the place's decals
    if (!Object.hasOwn(place.decals ?? {}, it.art)) throw new Error(`There is no decal called "${it.art}" (${place.title} has: ${Object.keys(place.decals ?? {}).join(", ")}).`);
    b.in(wx(it.p[0]), wz(it.p[1]), FACING[it.f], (b) => {
      const w = b.world(0, it.off ?? 0.004);
      marks.decals.push({ art: it.art, x: w.x, y: it.y, z: w.z, ry: w.ry, w: it.w, h: it.h });
    });
  },
};
