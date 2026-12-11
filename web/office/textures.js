// Everything with a pattern on it that any office has is made here: the floors and the ground out
// of doors number by number, lawn, facades, screens and the team board drawn on a canvas. What is
// printed in one place only (its posters, its signs) is drawn in that place's folder with
// `canvasTexture`. No image files.
import * as THREE from "three";
import { seeded } from "./geo.js";

/** A canvas of w x h pixels that `draw(ctx, w, h)` paints once, as a texture. `tile`: it repeats. */
export function canvasTexture(w, h, draw, { tile = false } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const texture = canvasTexture;

// --- floors -------------------------------------------------------------------------------------
// A floor is not drawn on a canvas but worked out number by number, as the pool of light further
// down is: a floor is more than its colour, and what the light reads has to arrive exactly as it
// was written. Each kind is up to three pictures, laid over the same floor:
//
//   map            its colour
//   normalMap      which way each spot faces: a joint that lies lower, a weave, a board that tilts
//                  (with normalMapType: see `relief`)
//   roughnessMap   how much of the floor's roughness each spot has: glaze against grout
//
// With a roughnessMap comes `rough`, the roughness of the floor's roughest spot, which takes the
// place of the number build.js has for that kind. A texel is about 4 mm. A picture is as small as
// its pattern allows, because working them out is paid for when the page loads: one whose
// pattern comes round within a metre or half a metre covers just that, and the floor's square
// takes it several times over (`repeat`). From across the room the fine detail is averaged away,
// so it is faint in the colour and strong only in the relief.

/** Floor finishes: for each kind a picture, or everything `surface()` takes for it. A floor's UVs count in FLOOR_TILE metres; every picture repeats without a seam. */
export const FLOOR_TILE = 2;
let floors = null;
/** They are the same in every place, so they are worked out once for the page and no office throws them away: a journey's place is built that much sooner (10 to 28 ms). */
export function floorTextures() {
  return (floors ??= floorPictures());
}
function floorPictures() {
  const S = 256, rnd = seeded("floors");
  // what the floors are grained with, looked up at a different spot by each: squares of S texels that repeat
  const grain = { S, grit: grit(S, rnd), fine: lumps(S, S, S / 4, S / 4, rnd), mid: lumps(S, S, S / 16, S / 16, rnd) };
  return {
    carpet: carpetTiles(grain),
    corridor: linoleum(grain),
    oak: oakBoards(),
    tile: ceramicTiles(grain),
    stairs: terrazzo(grain),
    lift: treadPlate(grain),
    closed: hatchedScreed(grain),
  };
}

const unit = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (lo, hi, v) => { const t = unit((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

/** A number from 0 to 1 for every texel of a square, with nothing in common between neighbours. */
function grit(S, rnd) {
  const out = new Float32Array(S * S);
  for (let k = 0; k < out.length; k++) out[k] = rnd();
  return out;
}

/** Soft lumps, `nx` by `ny` of them across a picture of W by H texels and repeating: adds `gain` times 0 to 1 to `out`. */
function lumps(W, H, nx, ny, rnd, gain = 1, out = new Float32Array(W * H)) {
  const grid = new Float32Array(nx * ny);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd() * gain;
  const left = new Int32Array(W), right = new Int32Array(W), share = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const f = (x / W) * nx, i = Math.floor(f), t = f - i;
    left[x] = i % nx;
    right[x] = (i + 1) % nx;
    share[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0, k = 0; y < H; y++) {
    const f = (y / H) * ny, j = Math.floor(f), t = f - j, down = t * t * (3 - 2 * t);
    const r0 = (j % ny) * nx, r1 = ((j + 1) % ny) * nx;
    for (let x = 0; x < W; x++, k++) {
      const a = grid[r0 + left[x]], c = grid[r1 + left[x]], w = share[x];
      const top = a + (grid[r0 + right[x]] - a) * w, bottom = c + (grid[r1 + right[x]] - c) * w;
      out[k] += top + (bottom - top) * down;
    }
  }
  return out;
}

/** The bytes of a picture of W by H texels, four to a texel. */
const blank = (W, H = W) => new Uint8Array(W * H * 4);
/** A colour into a picture, at texel `k`. */
const ink = (bytes, k, r, g, b) => { const o = k * 4; bytes[o] = r; bytes[o + 1] = g; bytes[o + 2] = b; bytes[o + 3] = 255; };
/** A number from 0 to 1 into a picture the light reads, at texel `k` (roughness is read from the green). */
const mark = (bytes, k, v) => { const o = k * 4; bytes[o] = bytes[o + 1] = bytes[o + 2] = v < 0 ? 0 : v > 1 ? 255 : v * 255; bytes[o + 3] = 255; };

/**
 * A floor's picture from its bytes, W texels wide. It covers `span` metres each way and
 * repeats. `colour`: the bytes are colours, not numbers for the light to read. Those numbers are
 * looked up less finely where the floor is seen at a slant: as finely as the colour, three
 * pictures cost a frame 1 ms where boards fill the screen, and the relief of a joint far off is
 * not missed.
 */
function sheet(W, bytes, span, colour = false) {
  const t = new THREE.DataTexture(bytes, W, bytes.length / 4 / W);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(FLOOR_TILE / span);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = colour ? 8 : 2;
  t.needsUpdate = true;
  return t;
}

/**
 * A floor's relief, for its material: which way every spot faces, from how high it lies (`h` in
 * millimetres, a texel to each, W of them to a row, the whole `span` metres each way). `leanX`
 * and `leanY` tip a spot over without lifting it (the slope towards the east and towards the
 * south), for a board or a tile that does not lie quite flat.
 *
 * The picture holds directions in the floor's own space (east, up, south), not the usual ones
 * relative to the surface: a floor is flat and lies the way its pictures do, so nothing has to
 * be worked out per pixel to turn them. Read the usual way, the relief cost a frame 2 ms
 * wherever floor filled the screen; read this way it costs what one more picture costs.
 */
function relief(W, h, span, leanX, leanY) {
  const H = h.length / W, bytes = blank(W, H), MX = W - 1, MY = H - 1; // both are powers of two
  const perX = W / (span * 1000) / 2, perY = H / (span * 1000) / 2;
  for (let y = 0, k = 0; y < H; y++) {
    const row = y * W, north = ((y - 1) & MY) * W, south = ((y + 1) & MY) * W;
    for (let x = 0; x < W; x++, k++) {
      let east = (h[row + ((x - 1) & MX)] - h[row + ((x + 1) & MX)]) * perX, down = (h[north + x] - h[south + x]) * perY;
      if (leanX) { east += leanX[k]; down += leanY[k]; }
      const up = 127 / Math.sqrt(east * east + down * down + 1);
      ink(bytes, k, 128 + east * up, 128 + up, 128 + down * up);
    }
  }
  return { normalMap: sheet(W, bytes, span), normalMapType: THREE.ObjectSpaceNormalMap };
}

/**
 * Grey carpet tiles, half a metre each, laid quarter-turned: the ribs of one run east-west, its
 * neighbour's north-south, and the pile of each leans its own way, so that in the sun one is a
 * shade lighter than the next. A rib is a row of loops, each of its own length of yarn.
 */
function carpetTiles({ S, grit, mid }) {
  const colour = blank(S), h = new Float32Array(S * S), leanX = new Float32Array(S * S), leanY = new Float32Array(S * S);
  const M = S - 1, TILE = S / 2, LEAN = 0.045; // a rib is 4 texels across, a loop 8 long: the masks and shifts below say so
  const across = Float32Array.from({ length: 4 }, (_, i) => Math.sin(((i + 0.5) / 4) * Math.PI));
  const along = Float32Array.from({ length: 8 }, (_, i) => 0.75 + 0.25 * Math.cos(((i + 0.5) / 8) * 2 * Math.PI));
  const rim = Uint8Array.from({ length: S }, (_, v) => +(v % TILE === 0 || v % TILE === TILE - 1)); // where two tiles meet
  for (let y = 0, k = 0; y < S; y++) {
    const ty = y >= TILE ? 1 : 0;
    for (let x = 0; x < S; x++, k++) {
      const turned = (x >= TILE ? 1 : 0) ^ ty;
      const u = turned ? y : x, v = turned ? x : y; // along the rib, and across the ribs
      const rib = v >> 2, at = (u + (rib & 1) * 4) & M; // every other rib starts half a loop on
      const yarn = grit[(rib << 5) + (at >> 3) + (turned << 15)];
      const pile = across[v & 3] * along[at & 7];
      const edge = rim[x] | rim[y];
      h[k] = 1.6 * pile + 0.3 * (grit[k] - 0.5) - 0.5 * edge;
      if (turned) leanY[k] = LEAN;
      else leanX[k] = LEAN;
      const tone = (1.04 + 0.1 * (yarn - 0.5) + 0.05 * (grit[k] - 0.5) + 0.04 * (mid[k] - 0.5) + (turned ? 0.012 : -0.012))
        * (0.87 + 0.2 * pile) * (1 - 0.13 * edge); // it is darker down between the ribs
      ink(colour, k, 127 * tone, 134 * tone, 139 * tone);
    }
  }
  return { map: sheet(S, colour, 1, true), ...relief(S, h, 1, leanX, leanY) };
}

/** The corridor's smooth floor: marbled linoleum, polished where it is walked on and duller between. */
function linoleum({ S, grit, fine, mid }) {
  const colour = blank(S), R = 128, rough = blank(R), rnd = seeded("corridor");
  for (let k = 0; k < S * S; k++) {
    const tone = 1 + 0.06 * (mid[k] - 0.5) + 0.08 * (fine[k] - 0.5) + 0.04 * (grit[k] - 0.5);
    ink(colour, k, 154 * tone, 158 * tone, 161 * tone);
  }
  // how polished it is changes slowly, and nowhere twice within the floor's square
  const worn = lumps(R, R, 6, 6, rnd, 0.6, lumps(R, R, 24, 24, rnd, 0.4));
  for (let k = 0; k < R * R; k++) mark(rough, k, 0.45 + 0.7 * worn[k]);
  return { map: sheet(S, colour, 1, true), roughnessMap: sheet(R, rough, FLOOR_TILE), rough: 0.68 };
}

/**
 * Oak boards 20 cm wide, running east-west, two to a row. Every board is its own piece of wood:
 * its own tone, its rings as arches down the middle or nearly straight, fibres and pores along
 * it, a bevel round its edge, and it lies a little tilted and cupped, so each mirrors the window
 * its own way. The lacquer is dull in the joints and over the pores. A texel is twice as long
 * along a board as across it: nothing in wood is fine that way.
 */
function oakBoards() {
  const W = 256, H = 512, rnd = seeded("oak"), MX = W - 1, MY = H - 1, ROWS = 10, BOARD = H / ROWS;
  const colour = blank(W, H), rough = blank(W, H), h = new Float32Array(W * H), leanX = new Float32Array(W * H), leanY = new Float32Array(W * H);
  const fibre = lumps(W, H, 20, H / 2, rnd, 0.55, lumps(W, H, 5, H / 4, rnd, 0.45)); // streaks along the boards
  // thin dark lines of latewood with wide pale bands between
  const rings = Float32Array.from({ length: 256 }, (_, i) => (0.5 + 0.5 * Math.cos((i / 256) * 2 * Math.PI)) ** 3);
  /** A board that starts `from` texels along its row and is `len` long. */
  const board = (from, len) => {
    const arched = rnd() < 0.4; // sawn through the middle of the trunk, or off to its side
    const knots = Array.from({ length: 10 }, () => rnd() * rnd.range(0.7, 1.5)); // how the rings wander along the board
    return {
      from, len, tone: rnd(), sheen: rnd.range(-0.05, 0.05),
      cx: arched ? rnd.range(0, 0.5) * W : rnd.range(-1, 1) * W, cy: arched ? rnd.range(0.25, 0.75) * BOARD : BOARD / 2 + rnd.pick([-1, 1]) * rnd.range(2, 6) * BOARD,
      squash: 1 / rnd.range(4, 7), pitch: rnd.range(4.2, 6.2),
      sway: Float32Array.from({ length: W }, (_, i) => { const f = (i / W) * 9, j = f | 0, t = f - j; return knots[j] + (knots[j + 1] - knots[j]) * t * t * (3 - 2 * t); }),
      ox: (rnd() * W) | 0, oy: (rnd() * H) | 0, // where in the fibres this board was cut
      leanX: rnd.range(-0.01, 0.01), leanY: rnd.range(-0.016, 0.016), cup: rnd.range(0.012, 0.03),
    };
  };
  // From one row's joint to the next row's, in tiles: never in line, never a staircase, and a whole number of tiles in all.
  let start = 0;
  const rows = [0.3, 0.22, 0.7, 0.28, 0.3, 0.74, 0.22, 0.3, 0.7, 0.24].map((step) => {
    const from = Math.round(((start + rnd.range(-0.03, 0.03) + 1) % 1) * W), cut = Math.round(rnd.range(0.44, 0.56) * W);
    start += step;
    return [board(from, cut), board(from + cut, W - cut)];
  });
  for (let y = 0; y < H; y++) {
    const r = Math.min(ROWS - 1, ((y + 0.5) / BOARD) | 0), yb = y + 0.5 - r * BOARD, edge = Math.min(yb, BOARD - yb);
    const sideJoint = unit(1 - edge), sideBevel = unit(1 - edge / 1.6);
    for (const b of rows[r]) {
      const { from, len, cx, squash, pitch, sway, ox } = b;
      const fibres = ((y + b.oy) & MY) * W, pores = ((y + b.oy + 77) & MY) * W;
      const fy2 = (yb - b.cy) ** 2, lean = b.leanY + (yb / BOARD - 0.5) * b.cup, dull = 0.45 + b.sheen;
      const red = 188 + 23 * b.tone, green = 143 + 28 * b.tone, blue = 93 + 28 * b.tone;
      for (let i = 0; i < len; i++) {
        const k = y * W + ((from + i) & MX), along = (from + i + ox) & MX;
        const strand = fibre[fibres + along] - 0.5, pore = unit((fibre[pores + ((along + 67) & MX)] - 0.58) / 0.12);
        const fx = (i + 0.5 - cx) * squash;
        const late = rings[((Math.sqrt(fx * fx + fy2) / pitch + sway[i] + 0.5 * strand) * 256) & 255];
        let joint = sideJoint, bevel = sideBevel;
        if (i === 0 || i === len - 1) { // the board's end
          joint = Math.max(joint, 0.28);
          bevel = Math.max(bevel, 0.5);
        }
        h[k] = 0.5 * strand - 0.12 * late - 0.5 * bevel * bevel;
        leanX[k] = b.leanX;
        leanY[k] = lean;
        mark(rough, k, ((dull + 0.1 * late + 0.25 * strand + 0.1 * pore) * (1 - joint) + 0.85 * joint) / 0.85);
        const tone = (1.03 + 0.2 * strand - 0.085 * late - 0.06 * pore) * (1 - 0.4 * joint);
        ink(colour, k, red * tone, green * (tone - 0.012 * late), blue * (tone - 0.03 * late));
      }
    }
  }
  return { map: sheet(W, colour, FLOOR_TILE, true), ...relief(W, h, FLOOR_TILE, leanX, leanY), roughnessMap: sheet(W, rough, FLOOR_TILE), rough: 0.85 };
}

/**
 * Ceramic tiles of 40 cm: glazed, each a touch its own tone and not quite level, with a rounded
 * edge down into a joint of dull grout. The picture is three tiles by three.
 */
function ceramicTiles({ S, grit, mid }) {
  const rnd = seeded("tile"), N = 3, T = S / N, JOINT = 0.7, SHOULDER = 2.2;
  const colour = blank(S), rough = blank(S), h = new Float32Array(S * S), leanX = new Float32Array(S * S), leanY = new Float32Array(S * S);
  const each = Array.from({ length: N * N }, () => ({ tone: rnd.range(-0.013, 0.013), sheen: rnd.range(-0.03, 0.03), leanX: rnd.range(-0.008, 0.008), leanY: rnd.range(-0.008, 0.008) }));
  // for a column or a row of texels: which tile it is in, and how far from the middle of the nearest joint
  const which = Int32Array.from({ length: S }, (_, v) => Math.min(N - 1, ((v + 0.5) / T) | 0));
  const fromJoint = Float32Array.from({ length: S }, (_, v) => { const t = v + 0.5 - which[v] * T; return Math.min(t, T - t); });
  for (let y = 0, k = 0; y < S; y++) {
    for (let x = 0; x < S; x++, k++) {
      const tile = each[which[y] * N + which[x]], d = Math.min(fromJoint[x], fromJoint[y]);
      const joint = unit(JOINT + 0.5 - d), flat = unit((d - JOINT) / SHOULDER), dip = (1 - flat) * (1 - flat);
      h[k] = -0.9 * dip - 0.25 * joint * grit[k];
      leanX[k] = tile.leanX * (1 - joint);
      leanY[k] = tile.leanY * (1 - joint);
      mark(rough, k, ((0.35 + tile.sheen + 0.08 * (mid[k] - 0.5)) * (1 - joint) + 0.95 * joint) / 0.95);
      const glaze = (1 + tile.tone + 0.025 * (mid[k] - 0.5) - 0.05 * dip) * (1 - joint), grout = (1 + 0.1 * (grit[k] - 0.5)) * joint;
      ink(colour, k, 205 * glaze + 156 * grout, 211 * glaze + 163 * grout, 222 * glaze + 176 * grout);
    }
  }
  const span = N * 0.4;
  return { map: sheet(S, colour, span, true), ...relief(S, h, span, leanX, leanY), roughnessMap: sheet(S, rough, span), rough: 0.95 };
}

/**
 * The stairs' landing: terrazzo, pale and dark chips of stone strewn in grey cement and ground
 * flat, the chips shinier than what holds them. Half a metre of it: nothing in it is bigger than a chip.
 */
function terrazzo({ grit }) {
  const S = 128, colour = blank(S), rough = blank(S), M = S - 1, rnd = seeded("stairs");
  // for every texel: how much of it is chip, how much lighter than the cement that chip is, and whether it is the warmer stone
  const chip = new Float32Array(S * S), light = new Float32Array(S * S), warm = new Float32Array(S * S);
  for (let i = 0; i < 650; i++) {
    const cx = rnd() * S, cy = rnd() * S, a = rnd.range(1.1, 3.4), b = a * rnd.range(0.5, 1), turn = rnd() * Math.PI, cos = Math.cos(turn), sin = Math.sin(turn);
    const sort = rnd(), tone = sort < 0.6 ? rnd.range(0.07, 0.13) : sort < 0.88 ? -rnd.range(0.09, 0.15) : 0.05;
    for (let y = Math.floor(cy - a); y <= cy + a; y++) {
      for (let x = Math.floor(cx - a); x <= cx + a; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = Math.abs(dx * cos + dy * sin) / a, v = Math.abs(dy * cos - dx * sin) / b;
        const cover = unit((1 - 0.6 * (u + v) - 0.4 * Math.max(u, v)) * 3), k = (y & M) * S + (x & M); // a chip has corners
        if (cover <= chip[k]) continue;
        chip[k] = cover;
        light[k] = tone;
        warm[k] = sort < 0.88 ? 0 : 1;
      }
    }
  }
  for (let k = 0; k < S * S; k++) {
    const tone = 0.985 + 0.05 * (grit[k] - 0.5) + light[k] * chip[k], tint = warm[k] * chip[k];
    ink(colour, k, 179 * tone * (1 + 0.035 * tint), 183 * tone, 190 * tone * (1 - 0.06 * tint));
    mark(rough, k, (0.74 - 0.2 * chip[k] + 0.08 * (grit[k] - 0.5)) / 0.8);
  }
  return { map: sheet(S, colour, 0.5, true), roughnessMap: sheet(S, rough, 0.5), rough: 0.8 };
}

/**
 * The lifts' floor, and the server closet's: aluminium tread plate, brushed east-west, with
 * raised bars that turn a quarter from one to the next and are worn bright on top. Half a metre of it.
 */
function treadPlate({ grit }) {
  const S = 128, colour = blank(S), rough = blank(S), h = new Float32Array(S * S), rnd = seeded("lift");
  const brush = lumps(S, S, 2, S / 2, rnd, 0.5, lumps(S, S, 8, S / 2, rnd, 0.5));
  const P = S / 8, LONG = 0.44 * P, WIDE = 0.13 * P;
  for (let y = 0, k = 0; y < S; y++) {
    const j = (y / P) | 0, dy = y + 0.5 - (j + 0.5) * P;
    for (let x = 0; x < S; x++, k++) {
      const i = (x / P) | 0, dx = x + 0.5 - (i + 0.5) * P, turn = (i + j) & 1 ? 1 : -1;
      const u = ((dx + turn * dy) * Math.SQRT1_2) / LONG, v = ((dx - turn * dy) * Math.SQRT1_2) / WIDE, e = u * u + v * v;
      const bar = e < 1 ? 1 - e : 0, foot = e < 1 ? 0 : unit(1 - (e - 1) / 0.9); // the top of a bar, and the corner round its foot, where the dirt stays
      const brushed = brush[k] - 0.5;
      h[k] = 1.4 * bar + 0.15 * brushed;
      mark(rough, k, (0.55 - 0.25 * bar + 0.08 * foot + 0.2 * brushed) / 0.65);
      const tone = (1 + 0.12 * brushed + 0.04 * (grit[k] - 0.5)) * (1 + 0.1 * bar - 0.1 * foot);
      ink(colour, k, 138 * tone, 145 * tone, 153 * tone);
    }
  }
  return { map: sheet(S, colour, 0.5, true), ...relief(S, h, 0.5), roughnessMap: sheet(S, rough, 0.5), rough: 0.65 };
}

/**
 * The floor of a room nobody goes into: bare screed, hatched as a plan hatches it, in floor
 * paint that has worn a little and is smoother than the screed.
 */
function hatchedScreed({ S, grit, fine, mid }) {
  const colour = blank(S), rough = blank(S), M = S - 1;
  const PITCH = S / 5, HALF = 4.2; // a stripe every 20 cm, east to west
  // how much of a texel is stripe, by how far east of the diagonal it lies
  const stripe = Float32Array.from({ length: S }, (_, d) => unit((HALF - Math.abs((d % PITCH) - PITCH / 2)) * Math.SQRT1_2 + 0.5));
  for (let y = 0, k = 0; y < S; y++) {
    for (let x = 0; x < S; x++, k++) {
      const paint = stripe[(x - y) & M] * (1 - 0.45 * ease(0.55, 0.72, fine[k]));
      const screed = (1 + 0.06 * (mid[k] - 0.5) + 0.06 * (grit[k] - 0.5)) * (1 - 0.27 * paint), painted = 0.27 * paint;
      ink(colour, k, 169 * screed + 80 * painted, 173 * screed + 88 * painted, 181 * screed + 104 * painted);
      mark(rough, k, 1 - 0.42 * paint - 0.08 * (grit[k] - 0.5));
    }
  }
  return { map: sheet(S, colour, 1, true), roughnessMap: sheet(S, rough, 1), rough: 0.9 };
}

/**
 * Soft round glow, for the pools of light under lamps and in front of screens: full in the
 * middle, 45 % a third of the way out, nothing at the rim. It is laid over the scene by adding.
 *
 * The fading is in the colour, from white to black, and the picture is solid throughout. Were
 * it in the opacity, how fast a pool fades would depend on where the adding is done: on the
 * finished colours of the screen when the scene is drawn straight to it, on light itself in
 * the full light, where a pool that fades in a straight line is a disc with a rim. A colour is
 * turned into light before either, so the pool fades the same way in both.
 *
 * It is also why this is worked out number by number and not drawn on a canvas: Safari hands
 * a canvas that has see-through pixels to WebGL with stray colours among them, and the pools
 * came out strewn with confetti.
 */
export function glowTexture() {
  const S = 128, data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
      const v = Math.round(255 * (r < 0.35 ? 1 - (r / 0.35) * 0.55 : Math.max(0, 0.45 * (1 - (r - 0.35) / 0.65))));
      data.set([v, v, v, 255], (y * S + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** A monitor with an editor open: tabs along the top, the files down the side, code, and a terminal underneath. */
export function codeTexture() {
  return texture(256, 160, (ctx, w, h) => {
    const rnd = seeded("code");
    const bar = (colour, x, y, bw, bh) => { ctx.fillStyle = colour; ctx.fillRect(x, y, bw, bh); };
    bar("#1c2330", 0, 0, w, h);
    // the tabs: the file that is open, and two that wait
    bar("#141a25", 0, 0, w, 13);
    bar("#1c2330", 50, 2, 62, 11);
    bar("#7fb4ff", 50, 2, 62, 2);
    bar("#c8d3e6", 57, 7, 36, 3);
    bar("#56627a", 122, 7, 40, 3);
    bar("#56627a", 178, 7, 30, 3);
    // the files down the side, folders and what is in them, the open one marked
    bar("#222b3b", 0, 13, 46, h - 13);
    const deep = [0, 1, 1, 2, 2, 1, 0, 1, 1, 2, 1, 0, 1, 1, 0, 0, 1];
    for (let y = 20, i = 0; y < 148; y += 8, i++) {
      if (i === 4) bar("#2f3b52", 0, y - 2.5, 46, 8);
      bar(i === 4 ? "#c8d3e6" : deep[i] ? "#62708a" : "#8fa0bd", 5 + deep[i] * 5, y, rnd.range(12, 30 - deep[i] * 5), 3);
    }
    // the code: numbered lines, indented as blocks are, in an editor's colours
    const tones = ["#7fb4ff", "#c8d3e6", "#f0a66b", "#9ad18b", "#c8d3e6", "#d08adf"];
    let depth = 0;
    for (let y = 20, line = 0; y < 110; y += 7, line++) {
      const sort = rnd(), cursor = line === 6;
      if (cursor) bar("#252e40", 62, y - 2, w - 62, 7); // the line the cursor is on
      bar(cursor ? "#8fa0bd" : "#465168", 51, y, 7, 3); // its number
      if (sort < 0.12 && !cursor) { depth = Math.max(0, depth - 1); continue; } // an empty line, where a block ends
      if (sort < 0.24 && !cursor) { bar("#5c7a66", 64 + depth * 9, y, rnd.range(50, 120), 3); continue; } // a comment
      let x = 64 + depth * 9;
      for (let k = 0; k < 5 && x < w - 40; k++) {
        const len = rnd.range(9, 34);
        bar(k === 0 && sort > 0.6 ? "#d08adf" : rnd.pick(tones), x, y, len, 3);
        x += len + 5;
      }
      if (cursor) bar("#e8eefc", x, y - 1, 2, 5);
      if (sort > 0.8 && depth < 4) depth++; // a line that opens a block
    }
    // the terminal underneath: what was typed, and what came back
    bar("#11161f", 46, 114, w - 46, h - 114);
    bar("#2a3446", 46, 114, w - 46, 1.5);
    bar("#8fa0bd", 52, 119, 30, 3);
    for (let y = 127, i = 0; y < 150; y += 7, i++) {
      bar(i === 2 ? "#f0a66b" : "#9ad18b", 52, y, 4, 3);
      bar(i === 0 ? "#c8d3e6" : "#7d8aa3", 60, y, rnd.range(40, 150), 3);
    }
    // and the bar along the bottom
    bar("#2b62c4", 0, h - 7, w, 7);
    for (const [x, len] of [[5, 26], [w - 62, 18], [w - 36, 30]]) bar("#cfe0ff", x, h - 5, len, 3);
  });
}

/**
 * Lawn, mown in stripes three metres wide: every other pass of the mower lies the other way and
 * shows a shade lighter. Covers LAWN_TILE metres and repeats, without a seam.
 */
export const LAWN_TILE = 12;
export function lawnTexture() {
  const S = 512;
  return texture(S, S, (ctx) => {
    const rnd = seeded("lawn");
    ctx.fillStyle = "#83a862";
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) { // the passes, soft where two of them meet
      const lies = unit(0.5 + 4 * Math.sin(((y + 0.5) / S) * 4 * Math.PI));
      ctx.fillStyle = `rgba(255,255,215,${(0.05 * lies).toFixed(3)})`;
      ctx.fillRect(0, y, S, 1);
      ctx.fillStyle = `rgba(40,84,34,${(0.032 * (1 - lies)).toFixed(3)})`;
      ctx.fillRect(0, y, S, 1);
    }
    for (let i = 0; i < 46; i++) { // patches, drawn wrapped so the tile repeats without a seam
      const x = rnd() * S, y = rnd() * S, r = rnd.range(30, 90);
      const tone = rnd.pick(["rgba(92,140,70,", "rgba(150,186,104,", "rgba(110,150,78,"]);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `${tone}0.22)`);
        g.addColorStop(1, `${tone}0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    // tufts, lying the way the mower went: short strokes darker and lighter than the lawn
    const tufts = ["rgba(70,118,56,0.3)", "rgba(160,196,110,0.3)", "rgba(96,140,66,0.28)", "rgba(126,170,84,0.3)"];
    for (let i = 0; i < 12000; i++) {
      const x = rnd() * S, y = rnd() * S, len = rnd.range(2.5, 7);
      ctx.fillStyle = rnd.pick(tufts);
      ctx.fillRect(x, y, len, 1.3);
      if (x + len > S) ctx.fillRect(x - S, y, len, 1.3); // and round the edge
    }
  }, { tile: true });
}

// --- the ground out of doors --------------------------------------------------------------------
// Roads, paths, paving and water, for web/office/outdoors/ground.js to lay. Worked out number by
// number as the floors are, but colour only: out of doors the ground fills the screen, and one
// more picture for the light to read is paid for in every such frame. A texel is 1.5 to 3 cm
// (water: 6 cm).
//
// A picture is the page's, not an office's: worked out the first time a place asks for it and
// kept from then on, on the graphics card too (`dispose` does nothing, so an office that moves
// on does not take it along). It says of itself, in `userData`:
//
//   tile   [along, across] in metres: how much ground it covers before it comes round again
//   turn   [p, q]: it lies turned against the world by the angle whose tangent is p / q, so
//          that along a road that runs straight east it comes round only every
//          tile x √(p² + q²) metres, and until then never where it was before across the road.
//          [0, 1] for what has to lie square (slabs) or along a current (water)
//   mean   its colour on the whole, as light (r, g, b, each 0 to 1): what a tint is measured by

/** The kinds of ground there are a picture for. */
export const GROUND_KINDS = ["asphalt", "tarmac", "slabs", "gravel", "water"];
const groundMade = new Map(), groundKept = new Map();
/**
 * The picture of a kind of ground. `copy` above 0 is the same picture as a sheet of its own:
 * for water that runs while other water stands, since what slides is a sheet's `offset`.
 */
export function groundTexture(kind, copy = 0) {
  const key = `${kind}:${copy}`;
  if (groundKept.has(key)) return groundKept.get(key);
  const make = { asphalt, tarmac, slabs: pavingSlabs, gravel: boundGravel, water: ripples }[kind];
  if (!make) throw new Error(`There is no ground called "${kind}" (there are: ${GROUND_KINDS.join(", ")}).`);
  if (!groundMade.has(kind)) groundMade.set(kind, make(groundGrain()));
  const { W, bytes, tile, turn, whole, slant = 2 } = groundMade.get(kind);
  const t = new THREE.DataTexture(bytes, W, bytes.length / 4 / W);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  // How finely it is read where the ground is seen at a slant: grain and ripples lose nothing by
  // being read coarsely there, and where such ground fills the screen every finer reading is paid for.
  t.anisotropy = slant;
  t.needsUpdate = true;
  // its colour on the whole as the light has it: what the picture says it is, or else what one texel in sixty comes to
  const light = (byte) => ((byte / 255 + 0.055) / 1.055) ** 2.4, mean = [0, 0, 0];
  if (!whole) {
    const lit = Float32Array.from({ length: 256 }, (_, byte) => light(byte));
    let count = 0;
    for (let o = 0; o < bytes.length; o += 244, count++) for (let i = 0; i < 3; i++) mean[i] += lit[bytes[o + i]];
    for (let i = 0; i < 3; i++) mean[i] /= count;
  }
  t.userData = { tile, turn, mean: whole ? whole.map(light) : mean };
  t.dispose = () => {}; // the page's: see above
  groundKept.set(key, t);
  return t;
}

/**
 * What the ground is grained with, worked out once for every kind: squares of 256 texels that
 * repeat, each number from -0.5 to 0.5. `speck` has nothing in common from one texel to the
 * next (nor with itself read from somewhere else: `elsewhere`); `cloud` is soft lumps, three
 * parts of fine ones (four texels) to seven of slow ones (32 and 85 texels).
 */
const GRAIN = 256 * 256;
let grained = null;
function groundGrain() {
  if (!grained) {
    const S = 256, rnd = seeded("ground");
    const speck = grit(S, rnd), cloud = lumps(S, S, 64, 64, rnd), slow = lumps(S, S, 8, 8, rnd, 0.5, lumps(S, S, 3, 3, rnd, 0.5));
    for (let k = 0; k < GRAIN; k++) {
      speck[k] -= 0.5;
      cloud[k] = 0.3 * (cloud[k] - 0.5) + 0.7 * (slow[k] - 0.5);
    }
    grained = { speck, cloud };
  }
  return grained;
}
// A picture of 512 texels reads the grain, which is 256 square, from somewhere else in each of
// its quarters (`here`), and the lumps at half the size, where they come round once (`half`).
const here = (x, y) => (((y + (x >> 8) * 71) & 255) << 8) | ((x + (y >> 8) * 113) & 255);
const half = (x, y) => ((y >> 1) << 8) | (x >> 1);
/** A texel of the grain that has nothing to do with texel `k`. */
const elsewhere = (k) => (k + 21977) & 65535;

/**
 * A road, a car park: dark aggregate, every stone a texel, paler where it is worn and here and
 * there a chip of light stone; two patches where it was dug up and laid anew, a shade darker
 * and smoother, each sealed round its edge; a few cracks poured out with tar. 12.8 m of it. The
 * patches lie square to the world, which the picture itself does not (`turn`).
 */
function asphalt({ speck, cloud }) {
  const S = 512, M = S - 1, rnd = seeded("asphalt"), bytes = blank(S).fill(255);
  const turn = [3, 8], cos = turn[1] / Math.hypot(...turn), sin = turn[0] / Math.hypot(...turn);
  /** How light a texel is by its stone alone: a pale chip, a hole, or neither. */
  const stone = (g) => 0.11 * g + (g > 0.465 ? 0.17 : g < -0.465 ? -0.1 : 0);
  for (let y = 0, o = 0; y < S; y++) {
    for (let x = 0; x < S; x++, o += 4) {
      const tone = 1 + stone(speck[here(x, y)]) + 0.2 * cloud[half(x, y)]; // (nothing here comes near white: a byte need not be held back)
      bytes[o] = 98 * tone;
      bytes[o + 1] = 102 * tone;
      bytes[o + 2] = 110 * tone;
    }
  }
  // Then the few texels that are tar or a patch, over that.
  const tar = new Float32Array(S * S), patch = new Float32Array(S * S), marked = [];
  for (let i = 0; i < 3; i++) { // a crack wanders, and the tar poured into it is two fingers wide
    let x = rnd() * S, y = rnd() * S, heading = rnd() * 6.283;
    const wide = rnd.range(0.45, 0.75);
    for (let n = rnd.range(110, 300); n > 0; n--) {
      const mx = Math.floor(x), my = Math.floor(y);
      for (let ty = my - 1; ty <= my + 1; ty++) {
        for (let tx = mx - 1; tx <= mx + 1; tx++) {
          const ox = tx + 0.5 - x, oy = ty + 0.5 - y, cover = wide + 0.5 - Math.sqrt(ox * ox + oy * oy), k = (ty & M) * S + (tx & M);
          if (cover <= tar[k]) continue;
          if (!tar[k] && !patch[k]) marked.push(k);
          tar[k] = cover > 1 ? 1 : cover;
        }
      }
      heading += rnd.range(-0.3, 0.3);
      x += Math.cos(heading);
      y += Math.sin(heading);
    }
  }
  for (const [hx, hz] of [[rnd.range(34, 50), rnd.range(20, 30)], [rnd.range(16, 24), rnd.range(12, 18)]]) { // a patch: a rectangle with its corners rounded, 2 m by 1.2 and half that
    const cx = rnd() * S, cy = rnd() * S, r = 5, far = Math.ceil(hx * cos + hz * sin) + 2, deep = Math.ceil(hx * sin + hz * cos) + 2;
    for (let dy = -deep; dy <= deep; dy++) {
      for (let dx = -far; dx <= far; dx++) {
        const tx = Math.floor(cx) + dx, ty = Math.floor(cy) + dy, du = tx + 0.5 - cx, dv = ty + 0.5 - cy;
        const qx = Math.abs(du * cos - dv * sin) - (hx - r), qz = Math.abs(du * sin + dv * cos) - (hz - r);
        const d = (qx > 0 && qz > 0 ? Math.sqrt(qx * qx + qz * qz) : Math.max(qx, qz)) - r; // how far outside its edge
        if (d >= 1.1) continue;
        const k = (ty & M) * S + (tx & M);
        if (!tar[k] && !patch[k]) marked.push(k);
        patch[k] = Math.max(patch[k], unit(0.5 - d), 1e-6);
        if (d > -1.1) tar[k] = Math.max(tar[k], 0.45 * (1.1 - Math.abs(d)));
      }
    }
  }
  for (const k of marked) {
    const x = k & M, y = k >> 9, lies = stone(speck[here(x, y)]), old = 1 + lies + 0.2 * cloud[half(x, y)], laid = 0.93 + 0.64 * lies;
    const tone = (old + (laid - old) * patch[k]) * (1 - 0.26 * Math.min(1, tar[k])), o = k << 2;
    bytes[o] = 98 * tone;
    bytes[o + 1] = 102 * tone;
    bytes[o + 2] = 110 * tone;
  }
  return { W: S, bytes, tile: [12.8, 12.8], turn };
}

/** A path of asphalt as a cycle path has it: finer stone, bleached paler by the years, worn evenly. 6.4 m of it. */
function tarmac({ speck, cloud }) {
  const bytes = blank(256).fill(255);
  for (let k = 0, o = 0; k < GRAIN; k++, o += 4) {
    const g = speck[elsewhere(k)], tone = 1 + 0.07 * g + 0.12 * cloud[k] + (g > 0.47 ? 0.08 : g < -0.47 ? -0.07 : 0);
    bytes[o] = 169 * tone;
    bytes[o + 1] = 166 * tone;
    bytes[o + 2] = 157 * tone;
  }
  return { W: 256, bytes, tile: [6.4, 6.4], turn: [2, 5] };
}

/**
 * A terrace, a square: concrete slabs of half a metre laid in rows, each row half a slab on from
 * the last. Every slab is a shade its own and a touch warmer or cooler, darker along its edges
 * where the dirt stays, and the joints are darker still. Sixteen slabs by sixteen: 8 m.
 */
function pavingSlabs({ speck, cloud }) {
  const S = 512, M = S - 1, N = 16, rnd = seeded("slabs"), bytes = blank(S).fill(255); // a slab is 32 texels: the shifts and masks below say so
  const each = Array.from({ length: N * N }, () => {
    const tone = 1 + rnd.range(-0.04, 0.04), warm = rnd.range(-0.012, 0.012);
    return [208 * (1 + warm) * tone, 202 * tone, 187 * (1 - warm) * tone];
  });
  for (let y = 0, o = 0; y < S; y++) {
    const row = (y >> 5) * N, yy = y & 31, on = (y >> 5) & 1 ? 16 : 0, across = yy === 0, edge = yy === 1 || yy === 31;
    for (let x = 0; x < S; x++, o += 4) {
      const xs = (x + on) & M, xx = xs & 31, grain = speck[here(x, y)];
      if (across || xx === 0) { // a joint
        const tone = 1 + 0.14 * grain;
        bytes[o] = 136 * tone;
        bytes[o + 1] = 131 * tone;
        bytes[o + 2] = 116 * tone;
        continue;
      }
      const slab = each[row + (xs >> 5)], tone = (1 + 0.05 * grain + 0.08 * cloud[half(x, y)]) * (edge || xx === 1 || xx === 31 ? 0.95 : 1); // (at most 233 of 255)
      bytes[o] = slab[0] * tone;
      bytes[o + 1] = slab[1] * tone;
      bytes[o + 2] = slab[2] * tone;
    }
  }
  return { W: S, bytes, tile: [8, 8], turn: [0, 1], slant: 4 }; // (its joints are thin lines)
}

/** A park's walk: fine gravel bound with clay, buff, a stone to a texel, every fifth one grey; damper and darker in patches. 5 m of it. */
function boundGravel({ speck, cloud }) {
  const S = 256, bytes = blank(S).fill(255);
  for (let y = 0, k = 0, o = 0; y < S; y++) {
    for (let x = 0; x < S; x++, k++, o += 4) {
      const g = speck[k], grey = speck[elsewhere(k)] > 0.3;
      const tone = 1 + 0.11 * g + 0.15 * cloud[(x << 8) | y] + (g > 0.4 ? 0.07 : g < -0.42 ? -0.11 : 0); // (the lumps are read the other way round than the tarmac reads them)
      bytes[o] = Math.min(255, (grey ? 214 : 222) * tone);
      bytes[o + 1] = Math.min(255, 214 * tone);
      bytes[o + 2] = (grey ? 209 : 195) * tone;
    }
  }
  return { W: S, bytes, tile: [5.12, 5.12], turn: [2, 5] };
}

/**
 * Water, as how light each spot of it is: a slow swell, small ripples that are long along the
 * current, and streaks where the light catches it, 2 to 10 m long and a hand or two wide. What
 * colour the water is, is for whoever lays it to say (a tint: the picture runs from a pale blue
 * to white, and `whole` is the blue of where no streak is). 32 m along the current and 8 m
 * across it, four times as many texels along as across: a texel is as long as it is wide, as
 * every other picture's is (one that is not is read several times over for every pixel).
 */
function ripples({ cloud }) {
  const W = 512, H = 128, MX = W - 1, MY = H - 1, rnd = seeded("water"), bytes = blank(W, H).fill(255);
  const light = lumps(W, H, 24, 48, rnd, 0.08);
  for (let i = 0; i < 26; i++) {
    const cx = rnd() * W, cy = rnd() * H, reach = Math.round(rnd.range(20, 84)), wide = rnd.range(0.8, 1.9), bright = rnd.range(0.22, 0.55), bend = rnd.range(-1.5, 1.5);
    const out = Math.ceil(wide * 2.5);
    for (let dx = -reach; dx <= reach; dx++) {
      const t = dx / reach, along = (1 - t * t) ** 2, middle = cy + bend * Math.sin(t * 1.6), x = (Math.floor(cx) + dx) & MX;
      for (let dy = -out; dy <= out; dy++) {
        const y = Math.floor(middle) + dy, d = (y + 0.5 - middle) / wide;
        light[(y & MY) * W + x] += bright * along * Math.exp(-d * d);
      }
    }
  }
  for (let y = 0, k = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, k++, o += 4) {
      const v = unit(light[k] + 0.12 * (cloud[(y << 9) | (x >> 1)] + 0.5)); // (the swell is the grain's lumps, drawn out four times along the current)
      bytes[o] = 150 + 105 * v;
      bytes[o + 1] = 200 + 55 * v;
      bytes[o + 2] = 215 + 40 * v;
    }
  }
  return { W, bytes, tile: [32, 8], turn: [0, 1], whole: [160, 205, 219] };
}

/**
 * Which windows of a neighbouring block have the light on, to go with facadeTexture(): one tile
 * of this covers 4 x 2 tiles of the facade, so the pattern does not visibly repeat.
 */
export function windowLightTexture(seed) {
  return texture(1024, 512, (ctx, w, h) => {
    const rnd = seeded(`windows:${seed}`);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    for (let y = 26; y < h; y += 64) {
      for (let x = 0; x < w; x += 32) {
        if (rnd() > 0.3) continue;
        ctx.fillStyle = rnd.pick(["#ffd9a0", "#ffe7bf", "#fff1d6", "#cfe1ff"]);
        ctx.globalAlpha = rnd.range(0.55, 1);
        ctx.fillRect(x + 3, y, 29 * (rnd() < 0.25 ? 2 : 1), 30);
      }
    }
    ctx.globalAlpha = 1;
  }, { tile: true });
}

/**
 * Ribbon-window facade of the neighbouring office blocks: eight windows by four storeys, each
 * window where windowLightTexture() puts its light. The glass mirrors the sky at the top and the
 * ground further down, every pane a touch its own; the lintel shades it, a sill catches the
 * light, and under the sills the render has seen some rain.
 */
export function facadeTexture() {
  return texture(512, 512, (ctx, w, h) => {
    const rnd = seeded("facade");
    const bar = (colour, x, y, bw, bh) => { ctx.fillStyle = colour; ctx.fillRect(x, y, bw, bh); };
    bar("#f2f2ef", 0, 0, w, h);
    for (let x = 0; x < w; x += 256) bar("rgba(110,114,118,0.1)", x, 0, 2, h); // where two panels of render meet
    for (let y = 52; y < h; y += 128) {
      const glass = ctx.createLinearGradient(0, y, 0, y + 60);
      glass.addColorStop(0, "#7c8a9d");
      glass.addColorStop(0.35, "#5f6d7e");
      glass.addColorStop(1, "#56636f");
      bar(glass, 0, y, w, 60);
      for (let x = 0; x < w; x += 64) {
        bar(`rgba(${rnd() < 0.5 ? "255,255,255" : "10,20,34"},${rnd.range(0, 0.07).toFixed(3)})`, x + 6, y, 58, 60); // each pane mirrors a little differently
        bar("#f2f2ef", x, y, 6, 60); // the post between two windows
        bar("rgba(52,60,72,0.5)", x + 6, y, 2, 60); // the frame, either side
        bar("rgba(52,60,72,0.5)", x + 62, y, 2, 60);
      }
      bar("rgba(24,32,46,0.4)", 0, y, w, 5); // the lintel's shadow
      bar("#fcfcfa", 0, y + 60, w, 4); // the sill
      bar("rgba(70,76,84,0.22)", 0, y + 64, w, 2); // and the shade under it
      const rain = ctx.createLinearGradient(0, y + 66, 0, y + 96);
      rain.addColorStop(0, "rgba(120,124,128,0.1)");
      rain.addColorStop(1, "rgba(120,124,128,0)");
      bar(rain, 0, y + 66, w, 30);
    }
  }, { tile: true });
}

export const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

/** A poster: `draw(ctx, w, h)` paints a 300 x 400 sheet (a place's `posters` holds the designs). */
export function posterTexture(draw) {
  return texture(300, 400, draw);
}

/** A team board: far too much waiting for a yes, hardly anything done. `titles` heads its four columns. */
export function boardTexture(titles) {
  return texture(560, 400, (ctx, w, h) => {
    const rnd = seeded("board");
    ctx.fillStyle = "#fafbf9"; ctx.fillRect(0, 0, w, h);
    const hand = `600 25px "Marker Felt", "Comic Sans MS", ${FONT}`;
    ctx.strokeStyle = "#2b3440"; ctx.lineWidth = 3; ctx.fillStyle = "#2b3440"; ctx.font = hand; ctx.textAlign = "center";
    const columns = [5, 3, 9, 1].map((count, c) => [titles[c] ?? "", count]);
    columns.forEach(([title, count], c) => {
      const x0 = (c * w) / 4;
      if (c) { ctx.beginPath(); ctx.moveTo(x0, 14); ctx.lineTo(x0 + rnd.range(-3, 3), h - 14); ctx.stroke(); }
      ctx.fillStyle = "#2b3440"; ctx.fillText(title, x0 + w / 8, 42);
      for (let k = 0; k < count; k++) {
        const x = x0 + 14 + (k % 2) * 62 + rnd.range(-4, 4), y = 62 + Math.floor(k / 2) * 62 + rnd.range(-4, 4);
        ctx.save(); ctx.translate(x + 26, y + 26); ctx.rotate(rnd.range(-0.12, 0.12));
        ctx.fillStyle = rnd.pick(["#ffe066", "#ff9fb2", "#8fd3ff", "#b5e48c", "#ffb86b"]);
        ctx.fillRect(-26, -26, 52, 52);
        ctx.fillStyle = "rgba(40,50,60,0.55)";
        for (let l = 0; l < 3; l++) ctx.fillRect(-19, -15 + l * 11, rnd.range(18, 38), 3);
        ctx.restore();
      }
    });
    ctx.beginPath(); ctx.moveTo(10, 52); ctx.lineTo(w - 10, 54); ctx.stroke();
  });
}
