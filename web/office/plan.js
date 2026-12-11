// A place draws its plan in the pixels of whatever picture it was measured on; the office is
// built in metres. This is the step between the two, the same for every place.

/** Rotation about Y that makes a figure (which looks along +z) face a plan direction: n = up, s = down, e = right, w = left. */
export const FACING = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

/**
 * Plan pixels to world metres for a layout that says how many of its pixels are a metre
 * (`PX_PER_M`) and which pixel is the middle of the world (`ORIGIN`). World +x is east, +z is south.
 */
export function planScale({ PX_PER_M, ORIGIN }) {
  return {
    wx: (px) => (px - ORIGIN[0]) / PX_PER_M,
    wz: (py) => (py - ORIGIN[1]) / PX_PER_M,
    wlen: (px) => px / PX_PER_M,
  };
}

/** What is left of the plan rect `r` ([x0, y0, x1, y1]) once each of `holes` is cut out of it: a list of plan rects. */
export function minus(r, holes) {
  return holes.reduce((rects, [hx0, hy0, hx1, hy1]) => rects.flatMap(([x0, y0, x1, y1]) => {
    if (hx0 >= x1 || hx1 <= x0 || hy0 >= y1 || hy1 <= y0) return [[x0, y0, x1, y1]];
    const top = Math.max(y0, hy0), bottom = Math.min(y1, hy1), out = [];
    if (hy0 > y0) out.push([x0, y0, x1, hy0]);
    if (hy1 < y1) out.push([x0, hy1, x1, y1]);
    if (hx0 > x0) out.push([x0, top, hx0, bottom]);
    if (hx1 < x1) out.push([hx1, top, x1, bottom]);
    return out;
  }), [r]);
}

/** What an item of a layout may call its parts, long name first: the layouts of the first two places write the short ones. */
const NAMES = [["type", "t"], ["at", "p"], ["rect", "r"], ["center", "c"], ["radius", "rad"]];
const known = new WeakMap(); // a list of items, and the same list as the kinds read it

/**
 * The items of a layout's FURNITURE (or its DESKS) as the kinds read them. An item says what it
 * is and where in words: `type`, `at` (a point), `rect`, `center` and `radius` (a circle), and
 * `facing`, the way it looks: "n", "e", "s" or "w", or a compass bearing in degrees for what
 * stands free at any angle (0 north, 90 east, 180 south, 270 west). The short names the first
 * places were written in mean the same (`t`, `p`, `r`, `c`, `rad`; `f` for a direction and `rot`
 * for an angle in radians, 0 south and turning to the east) and are what the kinds read, so
 * every item comes out with both. The same list in gives the same items out.
 */
export function itemsOf(list = []) {
  if (known.has(list)) return known.get(list);
  const items = list.map((item) => {
    const it = { ...item };
    for (const [long, short] of NAMES) {
      if (it[long] !== undefined && it[short] === undefined) it[short] = it[long];
      else if (it[short] !== undefined && it[long] === undefined) it[long] = it[short];
    }
    if (typeof it.facing === "string") {
      it.f ??= it.facing;
      it.rot ??= FACING[it.facing];
    } else if (typeof it.facing === "number") it.rot ??= Math.PI - (it.facing * Math.PI) / 180;
    else if (it.f !== undefined) it.facing = it.f;
    else if (typeof it.rot === "number") it.facing = ((((Math.PI - it.rot) * 180) / Math.PI) % 360 + 360) % 360;
    return it;
  });
  known.set(list, items);
  return items;
}
