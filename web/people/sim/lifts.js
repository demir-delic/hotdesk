// The lifts. Nobody walks into an empty space, and nobody appears in a car or vanishes from
// one that can be seen: someone leaving waits for the door, steps into the car, turns round,
// and goes down with it when the door has closed; someone arriving gets into the car while it
// is downstairs, comes up in it, and stands there until the door has opened, which closes
// behind them. The scenery works the doors and the cars (`office.setLiftDoor`,
// `liftDoorOpen`, `setLiftCar`, `liftCarAt`, `liftCarry`); a door stays open for as long as
// anyone needs it, and brings its car up first. An office whose cars do not travel has none
// of the last three: there a car counts as downstairs whenever its door is shut.
import { byAge } from "../facts.js";
import { BUSY, dist, rand, turnTo } from "./common.js";
import { outOfSight, teleport } from "./moving.js";
import { wanted } from "./wants.js";

const TURN_MS = 450; // turning round in a lift before its door closes
const DOOR_MS = 1200; // what a lift door is taken to need, each way, in an office that cannot say how far open it is
const HELD_MS = 6000; // someone in a car waits this long for a door that somebody else holds open, or for a car that does not go

// After a journey everybody comes up in the lifts with a trolley case. They stand in a car in
// single file, each a little to the left of the one in front so that the case at their right
// has floor to stand on, and step out one after the other.
const FILE = { along: 0.5, left: 0.3, rows: 4 }; // metres from one to the next, and how far every other one stands to the left
const FILE_MS = 400; // the next one steps out this long after the one in front
const NEXT_CAR_MS = 1200; // in an office whose cars do not travel: a car that has shut on an empty cabin is back with the next load after this
export const UNPACK = [25, 60]; // seconds a case stands by its owner's desk before it is put away

/** Says whether `p` needs the door of lift `i` open. */
export function door(sim, i, p, open) {
  let users = sim.doors.get(i);
  if (!users) sim.doors.set(i, (users = new Set()));
  const before = users.size > 0;
  if (open) users.add(p.id);
  else users.delete(p.id);
  if (users.size > 0 === before) return;
  sim.doorAt.set(i, { open: !before, at: sim.clock });
  try {
    sim.office.setLiftDoor?.(i, !before);
  } catch (err) { // a door that fails to draw must not stop the people
    console.error("office scenery: lift door", err);
  }
}

/** How far open the door of lift `i` is, from 0 to 1. */
export function doorOpen(sim, i) {
  const said = sim.office.liftDoorOpen?.(i);
  if (typeof said === "number") return said;
  const asked = sim.doorAt.get(i); // an office that cannot say: a door takes its time all the same
  if (!asked) return 0;
  const moved = Math.min(1, (sim.clock - asked.at) / DOOR_MS);
  return asked.open ? moved : 1 - moved;
}

/** True when the car of lift `i` is downstairs, where it can be got into and out of unseen. */
export function carBelow(sim, i) {
  return !sim.office.liftCarAt || sim.office.liftCarAt(i) >= 1;
}

/** Sends the car of lift `i` down; `atOnce` without the run, in an office nobody has seen yet. False when it will not go: somebody wants its door open. */
export function sendCar(sim, i, atOnce = false) {
  return !sim.office.setLiftCar || sim.office.setLiftCar(i, true, atOnce) !== false;
}

/** Whoever is in a car stands on its floor, wherever that is. */
export function carry(sim, p) {
  if (p.car != null) sim.office.liftCarry?.(p.car, p.fig.root);
}

/** True when somebody other than `p` is in lift `i`, waiting for it, or on the way to it. Whoever went home by it has left it long ago. */
export function liftBusy(sim, i, p = null) {
  if (sim.landing.has(i)) return true; // people are waiting downstairs for its car
  for (const o of sim.people.values()) if (o !== p && !o.remote && !o.hidden && (o.car === i || o.goal?.lift === i)) return true;
  return false;
}

/** The lifts of the core nearest to a place, as their places in `office.spots.lifts`, nearest first. */
export function coreNear(sim, at) {
  const lifts = sim.office.spots.lifts;
  const order = lifts.map((l, i) => i).sort((i, k) => dist(at, lifts[i].wait) - dist(at, lifts[k].wait));
  return order.filter((i) => lifts[i].core === lifts[order[0]].core);
}

/**
 * The lift someone leaving takes: the one they are in, if they are in one; else in the nearer
 * core the one with the fewest in it or on their way to it (several who leave together share
 * the cars out), a car that is here before one that has to come up, and the nearest of those.
 */
export function liftFor(sim, p) {
  if (p.car != null) return p.car;
  const others = (i) => {
    let n = sim.landing.has(i) ? 2 : 0; // people are waiting downstairs for its car
    for (const o of sim.people.values()) if (o !== p && !o.remote && !o.hidden && (o.car === i || o.goal?.lift === i)) n++;
    return n;
  };
  const cost = (i) => others(i) + (carBelow(sim, i) ? 0.5 : 0);
  return coreNear(sim, p.at).reduce((best, i) => (cost(i) < cost(best) ? i : best));
}

/**
 * Where `p` stands in the car of lift `i` on stepping into it: as far back as nobody else
 * stands or is about to, so that several who leave together are not inside each other.
 */
export function placeIn(sim, i, p) {
  const taken = [];
  for (const o of sim.people.values()) if (o !== p && !o.remote && !o.hidden && o.car === i) taken.push(o.route?.at(-1) ?? o.at);
  const slot = carSlots(sim, i).findLast((s) => taken.every((at) => dist(at, s) > 0.3)) ?? sim.office.spots.lifts[i].car;
  return { x: slot.x, z: slot.z };
}

/** One frame of someone who is standing at a lift or in one. `hurry`: they have work to run to. */
export function ride(sim, p, now, hurry) {
  const l = p.lift, open = doorOpen(sim, l.i);
  if (l.step === "call") { // in front of the door: in, once it is open
    if (open < 0.9) return;
    l.step = "in";
    p.car = l.i;
    p.route = [placeIn(sim, l.i, p)];
  } else if (l.step === "turn") { // in the car and turning round: after that the door may close
    if (now - l.at < TURN_MS) return;
    l.step = "shut";
    l.at = now;
    door(sim, l.i, p, false);
  } else if (l.step === "shut") { // the door has closed: down goes the car. (Gone as they stand when somebody else has held it open for a while.)
    if (open <= 0.05 && sendCar(sim, l.i)) {
      l.step = "down";
      l.at = now;
    } else if (now - l.at > HELD_MS) outOfSight(sim, p, now);
  } else if (l.step === "down") { // going down with the car: gone when it is out of sight
    if (carBelow(sim, l.i) || now - l.at > HELD_MS) outOfSight(sim, p, now);
    else if (open > 0.05) { // somebody has called it back and the door opens again: they wait for it to shut once more
      l.step = "shut";
      l.at = now;
    }
  } else if (l.step === "open") { // in the car, wanting out: someone in a hurry squeezes through a door half open
    if (open < (hurry ? 0.5 : 0.9)) return;
    // Several in one car leave in single file: not before whoever stands in front has set off.
    // (Someone in front who is not getting out at all, or has gone, is nobody to wait for.)
    const ahead = p.file && sim.people.get(p.file.id) === p.file && p.file.car === l.i && !p.file.hidden ? p.file.lift : null;
    if (ahead && (ahead.step === "open" || (ahead.step === "out" && now - ahead.at < FILE_MS))) return;
    l.step = "out";
    l.at = now;
    p.route = l.route;
  }
}

// --- coming up ---------------------------------------------------------------------------------
// Whoever arrives gets into a car downstairs, out of sight, and comes up in it: a newcomer,
// someone back from home, and after a journey everybody at once. Then the office has moved,
// and so has everybody in it: nobody is found where they belong, they come up in the lifts of
// the core nearer to where they are going, as many to a car as can stand in it, with a
// trolley case each. What they do then is what their status says, as ever. Whoever does not
// fit, or finds the car in use or up here, waits downstairs (`p.below`) for its next run.

/**
 * Where people stand in the car of lift `i`, the one at the door first: in single file, every
 * other one a step to the left, so that each case has floor of its own at its owner's right.
 * How many fit is worked out from how far behind its door the middle of the car is.
 */
export function carSlots(sim, i) {
  const lift = sim.office.spots.lifts[i];
  const out = lift.out ?? turnTo(lift.car, lift.wait);
  const fx = Math.sin(out), fz = Math.cos(out), lx = fz, lz = -fx; // towards the door, and to the left of someone who faces it
  const depth = 2 * Math.max(0.3, dist(lift.door ?? lift.wait, lift.car) - 0.14);
  const rows = Math.max(1, Math.min(FILE.rows, 1 + Math.floor((depth - 0.6) / FILE.along)));
  return Array.from({ length: rows }, (unused, k) => {
    const along = ((rows - 1) / 2 - k) * FILE.along, left = rows > 1 && k % 2 === 0 ? FILE.left : 0;
    return { x: lift.car.x + fx * along + lx * left, z: lift.car.z + fz * along + lz * left, rot: out };
  });
}

/**
 * Puts those of `comers` who are on this floor into cars that are downstairs, or has them wait
 * there for one. `journey`: they have come from another place, with a case each, and so have
 * you; nobody has seen this office yet, so its cars are downstairs for them already.
 */
export function land(sim, comers, now, journey) {
  const lifts = sim.office.spots.lifts;
  const loads = lifts.map(() => []);
  const below = (k) => (sim.landing.get(k) ?? []).reduce((n, load) => n + load.length, 0);
  // The car with the fewest to bring up. Among equals, when Hotdesk is running: one that
  // nobody is using, then one that is downstairs already; and the nearest of those.
  const cost = (k) => loads[k].length + below(k) + (journey ? 0 : (liftBusy(sim, k) ? 0.5 : 0) + (carBelow(sim, k) ? 0 : 0.25));
  const hurries = (p) => BUSY.has(p.agent.state) && !(p.errand && p.errand.step !== "carry"); // as `update` has it
  // those with work to run to stand at the door; among equals, the one who has been here longest
  const order = comers.filter((p) => !p.remote).sort((x, y) => Number(hurries(y)) - Number(hurries(x)) || byAge(x.agent, y.agent));
  for (const p of order) {
    p.car = null; // not in the lift they were first thought to come by
    const want = wanted(sim, p, now);
    if (want.type === "hide" && want.how === "home") { // went home before the office moved: not made to walk in
      teleport(sim, p, want, now);
      continue;
    }
    const core = coreNear(sim, want.type === "seat" ? want.seat : want);
    loads[core.reduce((least, k) => (cost(k) < cost(least) ? k : least))].push(p);
    if (journey) {
      p.luggage = { until: 0 };
      p.inbound = true;
    }
  }
  loads.forEach((load, i) => {
    if (!load.length) return;
    const room = carSlots(sim, i).length;
    // A car that somebody is in, that is still fetching others, or that is up here brings
    // these up with a later run; so does one that holds fewer than want to come by it.
    const taken = sim.landing.has(i) || [...sim.people.values()].some((o) => !o.remote && !o.hidden && (o.car === i || o.lift?.i === i));
    const down = !taken && (!journey || sendCar(sim, i, true)) && carBelow(sim, i);
    const first = down ? load.slice(0, room) : [], later = [];
    for (let from = first.length; from < load.length; from += room) later.push(load.slice(from, from + room));
    for (const p of later.flat()) waitBelow(p, i);
    if (later.length) sim.landing.set(i, [...(sim.landing.get(i) ?? []), ...later]);
    board(sim, first, i);
  });
  if (journey) sim.me.unpack = now + rand(...UNPACK) * 1000;
  sim.stale = true;
}

/** Somebody who went down by a lift is wanted up here again: they come with its car's next run. */
export function summon(sim, p) {
  const i = p.car;
  waitBelow(p, i);
  sim.landing.set(i, [...(sim.landing.get(i) ?? []), [p]]);
}

/** Not up yet: `p` is out of sight until the car of lift `i` comes back for them. */
export function waitBelow(p, i) {
  p.below = true;
  p.car = i;
  p.hidden = true;
  p.fig.root.visible = false;
  p.route = p.lift = p.goal = p.goalKey = null;
}

/** Stands these people in the car of lift `i`, which is downstairs, facing its door. They take it from there themselves. */
export function board(sim, load, i) {
  const slots = carSlots(sim, i);
  load.forEach((p, k) => {
    const at = slots[k];
    p.below = p.hidden = false;
    p.car = i;
    p.file = load[k - 1] ?? null;
    p.at.x = p.pos.x = at.x;
    p.at.z = p.pos.z = at.z;
    p.off.x = p.off.z = 0;
    p.heading = p.rot = at.rot;
    p.route = p.lift = p.goal = p.goalKey = null;
    p.arrived = false;
    p.seatedIn = null;
    p.fig.setPose("stand");
    p.fig.setCarry(p.luggage ? "suitcase" : null);
    p.fig.root.visible = true;
    p.fig.root.position.set(at.x, 0, at.z);
    p.fig.root.rotation.y = at.rot;
    carry(sim, p);
  });
}

/**
 * Has the next load get into every car that people wait for downstairs, once nobody up here is
 * in it or at its door: the car is sent down for them if it is not there, and they get in when it is.
 */
export function surface(sim) {
  for (const [i, loads] of sim.landing) {
    const inUse = [...sim.people.values()].some((o) => !o.remote && !o.hidden && (o.car === i || o.lift?.i === i));
    if (inUse || sim.doors.get(i)?.size || doorOpen(sim, i) > 0.05) continue;
    if (!sim.office.liftCarAt) { // cars that do not travel: the next load is there a moment after the door has shut
      const asked = sim.doorAt.get(i);
      if (asked && sim.clock - asked.at < DOOR_MS + NEXT_CAR_MS) continue;
    } else if (!carBelow(sim, i)) {
      sendCar(sim, i);
      continue;
    }
    const load = loads.shift().filter((p) => sim.people.get(p.id) === p && p.below);
    if (!loads.length) sim.landing.delete(i);
    board(sim, load, i);
  }
}
