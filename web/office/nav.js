// Where people can walk: a grid over the floor, A* across it, and paths pulled straight.

const SQRT2 = Math.SQRT2;
const NEIGHBOURS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];
// the same eight as rows of numbers, for the search, which looks at them a hundred thousand times a route
const STEP_X = Int8Array.from(NEIGHBOURS, (n) => n[0]), STEP_Z = Int8Array.from(NEIGHBOURS, (n) => n[1]), STEP_LENGTH = Float64Array.from(NEIGHBOURS, (n) => n[2]);

export class Nav {
  /** Bounds in world metres; everything starts blocked until a room frees it. */
  constructor(minX, minZ, maxX, maxZ, cell = 0.2) {
    this.cell = cell;
    this.minX = minX;
    this.minZ = minZ;
    this.w = Math.ceil((maxX - minX) / cell);
    this.h = Math.ceil((maxZ - minZ) / cell);
    this.blocked = new Uint8Array(this.w * this.h).fill(1);
    this.clearance = new Uint8Array(this.w * this.h);
    this.soft = new Float32Array(this.w * this.h); // what it costs extra to cross a cell that is free but in the way (a chair)
  }

  // What a search writes down, kept from one route to the next: a route is asked for whenever
  // somebody sets off, and making these anew each time was a third of what it cost. A cell's
  // entry counts only if it carries the number of the search under way.
  #search = null;
  #searches = 0;

  /** The cells whose middle is within `r` of (x, z). */
  #around(x, z, r) {
    const [cx0, cx1] = this.#span(x - r, x + r, this.minX, this.w);
    const [cz0, cz1] = this.#span(z - r, z + r, this.minZ, this.h);
    const out = [];
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      if (Math.hypot(this.minX + (cx + 0.5) * this.cell - x, this.minZ + (cz + 0.5) * this.cell - z) <= r) out.push(cz * this.w + cx);
    }
    return out;
  }

  /**
   * Marks the floor within `r` of (x, z) as somewhere to walk only if there is no way round. For
   * chairs: blocking them would wall off the seats behind a full meeting table, leaving them
   * free had people walking through every chair that stands in an aisle.
   */
  soften(x, z, r = 0.3, cost = 4) {
    for (const i of this.#around(x, z, r)) this.soft[i] = Math.max(this.soft[i], cost);
  }

  #span(a, b, min, size) {
    const lo = Math.max(0, Math.floor((Math.min(a, b) - min) / this.cell));
    const hi = Math.min(size - 1, Math.ceil((Math.max(a, b) - min) / this.cell) - 1);
    return [lo, hi];
  }

  #fill(x0, z0, x1, z1, value) {
    const [cx0, cx1] = this.#span(x0, x1, this.minX, this.w);
    const [cz0, cz1] = this.#span(z0, z1, this.minZ, this.h);
    for (let cz = cz0; cz <= cz1; cz++) this.blocked.fill(value, cz * this.w + cx0, cz * this.w + cx1 + 1);
  }

  free(x0, z0, x1, z1) { this.#fill(x0, z0, x1, z1, 0); }
  block(x0, z0, x1, z1) { this.#fill(x0, z0, x1, z1, 1); }

  /** Call once after all rooms and obstacles are in: measures how far each cell is from one. */
  finish() {
    const { w, h, blocked, clearance } = this;
    const MAX = 6;
    clearance.fill(MAX);
    let frontier = [];
    for (let i = 0; i < w * h; i++) if (blocked[i]) { clearance[i] = 0; frontier.push(i); }
    for (let d = 1; d < MAX && frontier.length; d++) {
      const next = [];
      for (const i of frontier) {
        const x = i % w, z = (i / w) | 0;
        for (const [dx, dz] of NEIGHBOURS) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const j = nz * w + nx;
          if (clearance[j] > d) { clearance[j] = d; next.push(j); }
        }
      }
      frontier = next;
    }
  }

  index(x, z) {
    const cx = Math.floor((x - this.minX) / this.cell), cz = Math.floor((z - this.minZ) / this.cell);
    return cx < 0 || cz < 0 || cx >= this.w || cz >= this.h ? -1 : cz * this.w + cx;
  }

  point(i) {
    return { x: this.minX + ((i % this.w) + 0.5) * this.cell, z: this.minZ + (((i / this.w) | 0) + 0.5) * this.cell };
  }

  isFree(x, z) {
    const i = this.index(x, z);
    return i >= 0 && !this.blocked[i];
  }

  /** How many cells (x, z) is from the nearest wall or piece of furniture: 0 on one, 2 or more with elbow room. */
  room(x, z) {
    const i = this.index(x, z);
    return i < 0 ? 0 : this.clearance[i];
  }

  /** The closest walkable point to (x, z), preferring cells with a little room around them. */
  nearest(x, z, minClearance = 2, maxRadius = 3) {
    const cx = Math.floor((x - this.minX) / this.cell), cz = Math.floor((z - this.minZ) / this.cell);
    const reach = Math.ceil(maxRadius / this.cell);
    for (const want of [minClearance, 1]) {
      let best = -1, bestD = Infinity;
      for (let r = 0; r <= reach && best < 0; r++) {
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue;
          const i = nz * this.w + nx;
          if (this.clearance[i] < want) continue;
          const d = dx * dx + dz * dz;
          if (d < bestD) { bestD = d; best = i; }
        }
      }
      if (best >= 0) return this.point(best);
    }
    return null;
  }

  /** How much of the straight line from a to b lies over furniture or walls, in metres. */
  covered(a, b) {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / (this.cell * 0.25)));
    let over = 0;
    for (let k = 0; k <= steps; k++) if (!this.isFree(a.x + ((b.x - a.x) * k) / steps, a.z + ((b.z - a.z) * k) / steps)) over++;
    return (over / (steps + 1)) * dist;
  }

  /**
   * Where someone stands just before sitting down on a seat at (x, z) that faces `rot`: the
   * walkable point from which the last step crosses the least furniture. The nearest point is
   * not good enough: for a bench behind a row of café tables it lies beyond the table, and
   * people walked through the table top to sit down. A seat that is part of something solid
   * (bench, sofa, armchair) is entered from the front or the side, never through its back.
   */
  access(x, z, rot = 0, maxRadius = 2.5) {
    const cx = Math.floor((x - this.minX) / this.cell), cz = Math.floor((z - this.minZ) / this.cell);
    const reach = Math.ceil(maxRadius / this.cell);
    const builtIn = !this.isFree(x, z);
    const fx = Math.sin(rot), fz = Math.cos(rot);
    const seat = { x, z };
    let best = null, bestCost = Infinity;
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h) continue;
      const i = nz * this.w + nx;
      if (this.blocked[i]) continue;
      const pt = this.point(i);
      const ox = pt.x - x, oz = pt.z - z, d = Math.hypot(ox, oz);
      let cost = d + (this.clearance[i] < 2 ? 0.35 : 0); // a little room to stand in is worth a short step more
      if (cost >= bestCost || d > maxRadius) continue;
      if (builtIn && ox * fx + oz * fz < -0.1 * d) continue; // behind the backrest
      cost += 4 * this.covered(seat, pt);
      if (cost < bestCost) { bestCost = cost; best = pt; }
    }
    return best;
  }

  /** Free points near (x, z) reachable on foot, nearest first, at least `spacing` apart. */
  spotsAround(x, z, count, spacing, keepOut = 0.9) {
    const start = this.nearest(x, z);
    if (!start) return [];
    const { w, h } = this;
    const seen = new Uint8Array(w * h);
    let frontier = [this.index(start.x, start.z)];
    seen[frontier[0]] = 1;
    const out = [];
    while (frontier.length && out.length < count) {
      const next = [];
      for (const i of frontier) {
        const pt = this.point(i);
        if (this.clearance[i] >= 2 && Math.hypot(pt.x - x, pt.z - z) >= keepOut &&
          out.every((o) => Math.hypot(o.x - pt.x, o.z - pt.z) >= spacing)) {
          out.push(pt);
          if (out.length === count) break;
        }
        const cx = i % w, cz = (i / w) | 0;
        for (const [dx, dz] of NEIGHBOURS.slice(0, 4)) {
          const nx = cx + dx, nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
          const j = nz * w + nx;
          if (!seen[j] && !this.blocked[j]) { seen[j] = 1; next.push(j); }
        }
      }
      frontier = next;
    }
    return out;
  }

  /**
   * True when a person can walk the straight line between two points without clipping a corner,
   * a chair, or anyone in `crowd` (cells to keep off, as path() builds them).
   */
  clear(a, b, crowd = null) {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / (this.cell * 0.5)));
    for (let k = 0; k <= steps; k++) {
      const i = this.index(a.x + ((b.x - a.x) * k) / steps, a.z + ((b.z - a.z) * k) / steps);
      if (i < 0 || this.clearance[i] < 2 || this.soft[i] > 0 || crowd?.has(i)) return false;
    }
    return true;
  }

  /**
   * Waypoints from `from` to `to` (both snapped to the nearest walkable point), or null.
   * `avoid` lists where people are standing: the route goes round them if it can, as it does
   * round chairs, and through them if it cannot.
   */
  path(from, to, avoid = null) {
    const a = this.nearest(from.x, from.z, 1), b = this.nearest(to.x, to.z, 1);
    if (!a || !b) return null;
    const { w, h, blocked, clearance, soft } = this;
    let crowd = null;
    if (avoid?.length) {
      crowd = new Map();
      for (const pt of avoid) for (const i of this.#around(pt.x, pt.z, 0.45)) crowd.set(i, 6);
    }
    const start = this.index(a.x, a.z), goal = this.index(b.x, b.z);
    if (start === goal) return [b];
    const gx = goal % w, gz = (goal / w) | 0;
    const kept = (this.#search ??= { g: new Float32Array(w * h), came: new Int32Array(w * h), seen: new Uint32Array(w * h), closed: new Uint32Array(w * h), heap: new Heap() });
    const { g, came, seen, closed, heap } = kept, now = ++this.#searches;
    heap.clear();
    g[start] = 0;
    came[start] = -1;
    seen[start] = now;
    heap.push(start, 0);
    while (heap.size) {
      const i = heap.pop();
      if (i === goal) break;
      if (closed[i] === now) continue;
      closed[i] = now;
      const x = i % w, z = (i / w) | 0;
      for (let k = 0; k < 8; k++) {
        const dx = STEP_X[k], dz = STEP_Z[k], nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const j = nz * w + nx;
        if (blocked[j] || closed[j] === now) continue;
        if (dx && dz && (blocked[z * w + nx] || blocked[nz * w + x])) continue; // no squeezing past corners
        // Hugging furniture and walls costs extra, so paths run down the middle of aisles;
        // chairs and people cost more still.
        const cost = g[i] + STEP_LENGTH[k] * (1 + (clearance[j] < 3 ? (3 - clearance[j]) * 1.5 : 0) + soft[j] + (crowd?.get(j) ?? 0));
        if (seen[j] !== now || cost < g[j]) {
          seen[j] = now;
          g[j] = cost;
          came[j] = i;
          const ddx = Math.abs(nx - gx), ddz = Math.abs(nz - gz);
          heap.push(j, cost + Math.max(ddx, ddz) + (SQRT2 - 1) * Math.min(ddx, ddz));
        }
      }
    }
    if (seen[goal] !== now) return null;
    const cells = [];
    for (let i = goal; i !== -1; i = came[i]) cells.push(this.point(i));
    cells.reverse();
    // String-pull: drop every waypoint that can be skipped in a straight, clear line.
    const out = [];
    let anchor = cells[0];
    for (let k = 1; k < cells.length; k++) {
      if (k === cells.length - 1 || !this.clear(anchor, cells[k + 1], crowd)) {
        out.push(cells[k]);
        anchor = cells[k];
      }
    }
    return out;
  }
}

class Heap {
  #items = [];
  #keys = [];
  get size() { return this.#items.length; }
  clear() {
    this.#items.length = 0;
    this.#keys.length = 0;
  }
  push(item, key) {
    const items = this.#items, keys = this.#keys;
    let i = items.length;
    items.push(item);
    keys.push(key);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent] <= key) break;
      items[i] = items[parent];
      keys[i] = keys[parent];
      i = parent;
    }
    items[i] = item;
    keys[i] = key;
  }
  pop() {
    const items = this.#items, keys = this.#keys;
    const top = items[0];
    const item = items.pop(), key = keys.pop();
    const n = items.length;
    if (n) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && keys[child + 1] < keys[child]) child++;
        if (keys[child] >= key) break;
        items[i] = items[child];
        keys[i] = keys[child];
        i = child;
      }
      items[i] = item;
      keys[i] = key;
    }
    return top;
  }
}
