// Told what to do: people can be made to dance, gossip, nap, stand for a picture or go
// somewhere. Where somebody is and how they stand is what the office says about a session, so
// a word is only ever said to those with nothing to do (`unoccupied`), and is make-believe on
// top of the truth: it is a step of their idle plan like a game or a coffee, so whoever gets
// work, is asked something or is called into a meeting is off in the same frame, and nobody
// who waits for you is ever hidden by it. Nothing is typed into a terminal and no turn is spent.
//
// A word to everybody (`tell`: "dance", "gossip", "nap", "photo") is the office's scene for
// as long as it lasts (`sim.show`); one to one person (`tell` with their id, `send`) is
// theirs alone. `calm` ends all of it. What the work sets off by itself is here too, and is
// rare: a cheer (`cheerFor`), everybody to the window at the first snow (`hearWeather`).
// What is said over a cup is in gossip.js.
import { dist, rand, sitOn, standAt, turnTo } from "./common.js";
import { atEase, invite } from "./games.js";
import { converse, gossipCircles } from "./gossip.js";
import { spotTaken, unoccupied } from "./idle.js";

const SEAT_CLEAR = 0.8; // whoever stands on open floor to move about stands this far from the middle of any seat, m

// What people can be told to do. A word said to everybody lasts `lasts` seconds, one said to
// one person `one`, and somebody sent somewhere stays `go`; where they gossip, somebody says
// something every `line` ms; whoever is further than `gather` metres from where the others
// dance, dances where they are; a picture is waited for at most `photo` seconds, and whoever
// stands for one stands in rows of `row`, `apart` metres from each other; `snow` is how
// long the first snow is looked at.
export const TOLD = { lasts: [75, 110], one: [60, 100], go: [70, 130], line: 4600, reply: 2800, pause: [1800, 4200], again: 20 * 60_000, small: 3, gather: 16, photo: 40, row: 6, apart: 0.72, snow: [25, 40] };
// A cheer: when somebody's turn ends that took at least `after` ms, or `helpers` of one group
// are done in the same breath, whoever sits about within `near` metres throws their arms up
// for `lasts` seconds. Not again within `gap` ms: rare, or it wears.
export const CHEER = { after: 10 * 60_000, helpers: 3, near: 14, lasts: 2.8, gap: 10 * 60_000 };

let SNOWED = null; // the day on which everybody last went to the window for the snow (it outlasts a People, as a journey makes a new one)

/** True when `p` can be told to do something: nothing to do, on this floor, in sight and not in a lift. */
export function extra(sim, p) {
  return Boolean(p) && !p.remote && !p.hidden && !p.below && p.car == null && sim.people.get(p.id) === p && unoccupied(sim, p);
}

/** Gives `p` something they were told as the step their idle plan is at; after it they go back to their desk, or on to whatever comes next. */
export function bid(sim, p, act, word, until, say = null) {
  const step = { act, secs: 0, stay: true, until, told: word, say };
  p.loud = false;
  p.idle = { steps: [step, ...(p.desk ? [{ act: sitOn(p.desk, "relax"), secs: rand(25, 80) }] : [])], i: 0 };
  return step;
}

/** The step of what `p` was told, while they are at it; else null. */
export function biddenStep(sim, p) {
  const step = p.idle?.steps[p.idle.i];
  return step?.told && !step.over && unoccupied(sim, p) ? step : null;
}

/**
 * Tells everybody with nothing to do, or one of them (`id`), to do something for a while:
 *   "dance"   they get up; three or more gather on the open floor nearest the middle of them
 *   "gossip"  to the coffee machine, where they stand in twos and threes over a cup and say
 *             what is true of the day's work (`rumours`); one alone stands there with a cup
 *   "nap"     the head on the desk, or sunk back on somewhere to sit for whoever has no desk
 *   "photo"   in rows where the place has its pictures taken (`office.spots.photo`, else by
 *             your desk), facing the same way: `staged.frame` says where to look from
 * @returns how many do it; 0 when nobody has nothing to do, or the word is not known
 */
export function tell(sim, word, id = null) {
  const now = sim.clock, one = id != null;
  const cast = one ? [sim.people.get(id)].filter((p) => extra(sim, p)) : [...sim.people.values()].filter((p) => extra(sim, p));
  const stage = { dance, gossip: gossipCircles, nap, photo, snow: windows }[word];
  if (!cast.length || !stage) return 0;
  const until = now + (word === "photo" ? TOLD.photo : rand(...(word === "snow" ? TOLD.snow : one ? TOLD.one : TOLD.lasts))) * 1000;
  const scene = { word, until, cast: new Map(), circles: [], lines: [], line: 0, lineAt: 0, frame: null };
  for (const { p, act, say = null, circle = null } of stage(sim, cast, scene)) {
    scene.cast.set(p, bid(sim, p, act, word, until, say));
    if (circle != null) (scene.circles[circle] ??= []).push(p);
  }
  if (!one && scene.cast.size) sim.show = scene;
  return scene.cast.size;
}

/** Whatever everybody was told is over in `ms` from now, if it would have gone on for longer: the picture has been taken. */
export function wrap(sim, ms) {
  const s = sim.show, until = sim.clock + ms;
  if (!s || s.until <= until) return;
  s.until = until;
  for (const step of s.cast.values()) step.until = until;
}

/** As you were: whoever was told something (one of them, by `id`, or everybody) goes on with their own plan. @returns how many that were */
export function calm(sim, id = null) {
  let n = 0;
  for (const p of sim.people.values()) {
    const step = p.idle?.steps[p.idle.i];
    if (!step?.told || step.over || (id != null && p.id !== id)) continue;
    step.over = true;
    p.say = null;
    n++;
  }
  if (id == null) sim.show = null;
  return n;
}

/** Once a frame while Hotdesk has a scene: lets go of whoever is no longer at it, ends it when nobody is, and has those who gossip speak in turn (`converse`). */
export function direct(sim, now) {
  const s = sim.show;
  for (const [p, step] of s.cast) if (sim.people.get(p.id) !== p || biddenStep(sim, p) !== step) s.cast.delete(p);
  if (!s.cast.size || now >= s.until) {
    sim.show = null;
    return;
  }
  if (s.word === "gossip" && now >= s.lineAt) converse(sim, s, now);
}

// --- the scenes: who stands where, and how ---------------------------------------------------

/**
 * Up to `count` spots of free floor round `at`, the nearest first, that no seat stands on:
 * a chair is floor to the way-finding (one has to get to it), and where somebody gets up
 * from one the nearest free floor is the chair's own.
 */
export function floorClear(sim, at, count, spacing) {
  const seats = sim.office.seats;
  return sim.office.nav.spotsAround(at.x, at.z, count * 3 + 16, spacing, 0).filter((s) => seats.every((seat) => dist(seat, s) >= SEAT_CLEAR)).slice(0, count);
}

/** Free floor near `from` that is not among `taken` (each at least `apart` from the next), or `from` itself. */
export function floorBy(sim, from, taken, apart = 0.9) {
  return floorClear(sim, from, taken.length + 6, 0.6).find((s) => taken.every((o) => dist(o, s) >= apart)) ?? { x: from.x, z: from.z };
}

export function dance(sim, cast) {
  const nav = sim.office.nav, taken = [], from = (p) => p.seatedIn?.access ?? p.at;
  let floor = [], mid = null;
  if (cast.length >= 3) { // a floor to dance on together: the open floor nearest the middle of them
    const at = cast.reduce((sum, p) => ({ x: sum.x + from(p).x / cast.length, z: sum.z + from(p).z / cast.length }), { x: 0, z: 0 });
    floor = floorClear(sim, at, cast.length, 1.2);
    if (floor.length) mid = floor.reduce((sum, f) => ({ x: sum.x + f.x / floor.length, z: sum.z + f.z / floor.length }), { x: 0, z: 0 });
  }
  return cast.map((p) => {
    const here = from(p);
    let spot = floor.filter((f) => !taken.includes(f) && dist(f, here) <= TOLD.gather).sort((a, b) => dist(a, here) - dist(b, here))[0], rot = p.heading;
    if (spot) rot = dist(spot, mid) > 0.4 ? turnTo(spot, mid) : 0;
    else spot = floorBy(sim, here, taken);
    taken.push(spot);
    return { p, act: standAt({ x: spot.x, z: spot.z, rot }, "dance"), say: "♪" };
  });
}

export function nap(sim, cast) {
  const sofas = sim.office.seats.filter((s) => s.role === "lounge" && !s.taken), out = [];
  for (const p of cast) {
    const seat = p.desk ?? (p.seatedIn?.role === "lounge" ? p.seatedIn : sofas.shift()); // (a seat they are on is theirs already)
    if (seat) out.push({ p, act: sitOn(seat, "nap"), say: "💤" });
  }
  return out;
}

/**
 * In rows for a picture, behind where the place says (`spots.photo`: the middle of the
 * front row, and the way everybody faces), else where rows of them have floor and nothing
 * stands in front (`openFloor`), facing south. `scene.frame` is what to look at and from
 * where: `{ x, z, rot, wide }`.
 */
export function photo(sim, cast, scene) {
  const nav = sim.office.nav, given = sim.office.spots.photo?.[0];
  const mid = given ? { ...given, row: TOLD.row } : openFloor(sim, cast.length);
  const fx = Math.sin(mid.rot), fz = Math.cos(mid.rot), slots = [];
  for (let row = 0; row < 12 && slots.length < cast.length; row++) {
    const n = Math.min(mid.row, cast.length - slots.length);
    for (let i = 0; i < n; i++) {
      const across = (i - (n - 1) / 2) * TOLD.apart, back = row * TOLD.apart * 0.9;
      const s = { x: mid.x + fz * across - fx * back, z: mid.z - fx * across - fz * back };
      if (nav.room(s.x, s.z) >= 1) slots.push(s);
    }
  }
  const order = [...cast].sort((a, b) => Number(b.visitor) - Number(a.visitor)); // the small ones in front
  const out = slots.map((s, k) => ({ p: order[k], act: standAt({ x: s.x, z: s.z, rot: mid.rot }, "cheese") }));
  if (out.length) {
    const across = slots.map((s) => (s.x - mid.x) * fz - (s.z - mid.z) * fx), back = Math.max(...slots.map((s) => -(s.x - mid.x) * fx - (s.z - mid.z) * fz));
    scene.frame = { x: mid.x - (fx * back) / 2, z: mid.z - (fz * back) / 2, rot: mid.rot, wide: Math.max(...across) - Math.min(...across) + 2 };
  }
  return out;
}

/**
 * Where `n` people can stand in rows for a picture: `{ x, z, rot, row }`, the middle of a
 * front row that faces south and how many stand in a row. Of the free floor round the
 * middle of the place's own view of the team, the nearest where every one of them has
 * room and nothing stands in the first metres in front of the row, where it would be
 * between them and the picture; in rows of six where that can be had, else in shorter
 * ones, which fit between desks. Failing all that, where the least stands in front.
 */
export function openFloor(sim, n) {
  const nav = sim.office.nav, v = sim.office.views?.team ?? sim.myDesk.seat;
  const key = `stage:${n}`;
  if (sim.ways.has(key)) return sim.ways.get(key);
  const floor = nav.spotsAround(v.x, v.z, 500, 0.8, 0);
  let best = null;
  for (let row = Math.min(TOLD.row, n); row >= Math.min(3, n) && !(best?.cover < 0.3); row--) {
    const rows = Math.ceil(n / row);
    for (const s of floor) {
      let cover = 0, fits = true;
      for (let i = 0; i < row && fits; i++) {
        const x = s.x + (i - (row - 1) / 2) * TOLD.apart;
        for (let r = 0; r < rows && fits; r++) fits = nav.room(x, s.z - r * TOLD.apart * 0.9) >= 2;
        cover += nav.covered({ x, z: s.z + 0.3 }, { x, z: s.z + 4.5 });
      }
      if (fits && cover < (best?.cover ?? Infinity) - 0.05) best = { x: s.x, z: s.z, rot: 0, row, cover };
      if (best?.cover < 0.3) break;
    }
  }
  best ??= { x: sim.me.pos.x, z: sim.me.pos.z, rot: 0, row: TOLD.row, cover: Infinity };
  sim.ways.set(key, best);
  return best;
}

/** To the windows, as many as there are windows to stand at: something is to be seen out there. */
export function windows(sim, cast) {
  const free = (sim.office.spots.window ?? []).filter((s) => !spotTaken(sim, null, s)), out = [];
  for (const p of [...cast].sort(() => Math.random() - 0.5)) {
    if (!free.length) break;
    const here = p.seatedIn?.access ?? p.at;
    const spot = free.splice(free.reduce((best, s, k) => (dist(s, here) < dist(free[best], here) ? k : best), 0), 1)[0];
    out.push({ p, act: standAt(spot, "gaze"), say: "❄" });
  }
  return out;
}

// --- what the work sets off by itself --------------------------------------------------------

/**
 * The weather, by its kind, as the page hears it. The first snow of a day that begins to
 * fall while Hotdesk is open has everybody with nothing to do at the windows for a
 * moment; snow that was falling when Hotdesk opened is no news.
 */
export function hearWeather(sim, kind) {
  const before = sim.sky;
  sim.sky = kind ?? "clear";
  const day = new Date(sim.clock || Date.now()).toDateString();
  if (before === undefined || before === "snow" || sim.sky !== "snow" || SNOWED === day || sim.show) return 0;
  SNOWED = day;
  return tell(sim, "snow");
}

/** `p` has done something worth it: whoever sits about near them throws their arms up for a moment. */
export function cheerFor(sim, p, now) {
  if (now < sim.cheerAt || p.remote) return;
  const at = p.desk ?? p.at, word = sim.phrases.cheer ?? null;
  let any = false;
  for (const o of sim.people.values()) {
    if (o === p || !atEase(sim, o) || dist(o.at, at) > CHEER.near || o.idle.steps[o.idle.i].told) continue;
    // before the step they are at, which is taken up again after it
    o.idle.steps.splice(o.idle.i, 0, { act: sitOn(o.seatedIn, "hurrah"), secs: CHEER.lasts, say: word });
    any = true;
  }
  if (any) sim.cheerAt = now + CHEER.gap;
}

/** Has whoever sits about near somebody (by id; without one, near you) cheer now, whatever the moment: to show it, or to try it. True when anybody does. */
export function cheerNow(sim, id = null) {
  sim.cheerAt = 0;
  cheerFor(sim, sim.people.get(id) ?? { desk: sim.myDesk.seat, at: sim.me.pos }, sim.clock);
  return sim.cheerAt > 0;
}

// --- sent somewhere ----------------------------------------------------------------------------

/**
 * Where somebody can be sent in this place ("Go to…"): `[{ id, title }]`. What the place
 * names (`GO` in its layout.js: `{ id, title }` with `spots` one of the kinds of SPOTS,
 * `room` a room with somewhere to sit, or `game` one of its games), else whatever it has of
 * the things every office may have, in plain words (`phrases.go`). Only what is there.
 */
export function goes(sim) {
  if (sim.go) return sim.go;
  const o = sim.office, spots = o.spots, words = sim.phrases.go ?? {}, list = [];
  const seatsIn = (rooms) => o.seats.filter((s) => s.role !== "desk" && s.role !== "meeting" && s.role !== "booth" && rooms.includes(s.room));
  const add = (id, title, where) => {
    const there = where.game != null ? Boolean(o.games?.[where.game]) : Boolean((where.spots ?? where.seats)?.length);
    if (title && there && !list.some((g) => g.id === id)) list.push({ id, title, ...where });
  };
  const POSE = { coffee: "coffee", window: "gaze", printer: "print" };
  const own = o.place?.layout?.GO;
  if (Array.isArray(own)) {
    for (const g of own) {
      if (g.game != null) add(g.id, g.title, { game: g.game });
      else if (g.room) add(g.id, g.title, { seats: seatsIn([].concat(g.room)) });
      else add(g.id, g.title, { spots: spots[g.spots], pose: g.pose ?? POSE[g.spots] ?? "gaze" });
    }
  } else {
    for (const kind of ["coffee", "window", "printer"]) add(kind, words[kind], { spots: spots[kind], pose: POSE[kind] });
    add("rest", words.rest, { seats: o.lounges?.rest?.length ? seatsIn(o.lounges.rest) : o.seats.filter((s) => s.role === "lounge") });
    (o.games ?? []).forEach((game, k) => add(`game${k}`, words.game, { game: k }));
  }
  return (sim.go = list);
}

/**
 * Sends somebody with nothing to do to one of `goes()` (by its id), where they stay a while.
 * To a game they ask whoever sits about nearest to come along. False when they have
 * something to do, or nothing is free there, or nobody is there to play with.
 */
export function send(sim, id, where) {
  const p = sim.people.get(id), to = goes(sim).find((g) => g.id === where), now = sim.clock;
  if (!to || !extra(sim, p)) return false;
  const until = now + rand(...TOLD.go) * 1000, here = p.seatedIn?.access ?? p.at;
  const nearest = (list) => list.reduce((best, s) => (!best || dist(s, here) < dist(best, here) ? s : best), null);
  if (to.game != null) {
    const steps = invite(sim, p, now, true, to.game);
    if (steps) p.idle = { steps, i: 0 };
    return Boolean(steps);
  }
  const spot = to.spots ? nearest(to.spots.filter((s) => !spotTaken(sim, p, s))) : null;
  const seat = to.seats ? nearest(to.seats.filter((s) => !s.taken || s.taken === p.id)) : null;
  if (!spot && !seat) return false;
  bid(sim, p, seat ? sitOn(seat, "relax") : standAt(spot, to.pose), "go", until, to.pose === "coffee" ? "☕" : null);
  return true;
}
