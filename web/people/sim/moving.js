// Moving: how somebody gets to where they want to be. `headFor` finds the route to a new act
// and `arrive` ends it in the act's pose; the steps in between are taken in `People.update`
// (sim.js). `p.at` is where they are on their route, `p.pos` where they are drawn: at most a
// sidestep away, round whoever is in the way.
import { remove } from "./cast.js";
import { dist, rand, turnTo } from "./common.js";
import { UNPACK, door, placeIn, summon } from "./lifts.js";
import { rise } from "./meetings.js";

const REACH = 1.4; // a walker starts to step aside for anyone ahead who is closer than this (metres),
const LANE = 0.7; // and no further than this to the left or right of the way they are going;
const SIDESTEP = 0.45; // it takes them this far off their route at most

export function release(p) {
  const held = p.held;
  if (held && held !== p.desk && held.taken === p.id) held.taken = null;
  p.held = null;
}

/** Where other people are standing, or are about to be: a route is laid round those places. */
export function standingPlaces(sim, p) {
  const places = [];
  for (const o of sim.people.values()) {
    if (o === p || o.hidden) continue;
    if (o.goal?.type === "spot") places.push(o.goal);
    else if (!o.route && !o.seatedIn) places.push(o.at);
  }
  return places;
}

/** Starts someone towards a new goal. */
export function headFor(sim, p, want, now) {
  if (p.hidden && p.arrived && p.goal?.key === want.key) { // out of sight already, which is where they want to be
    p.goalKey = want.key;
    return;
  }
  if (p.hidden && p.car != null && sim.office.liftCarAt) return summon(sim, p); // downstairs, having left by a lift: back up in its car
  const same = p.goal && p.arrived &&
    ((want.type === "seat" && p.seatedIn === want.seat) || (want.type === "spot" && dist(p.at, want) < 0.05 && !p.seatedIn));
  const sameCar = p.car != null && want.lift === p.car; // into the lift they are still in the doorway of
  if (!same && !sameCar) { // a route has to be found: next frame, if this one has found its share (ROUTES_A_FRAME)
    if (sim.routes <= 0) return;
    sim.routes--;
  }
  p.goal = want;
  p.goalKey = want.key;
  if (want.type !== "seat" || want.seat !== p.held) release(p);
  if (want.type === "seat") {
    want.seat.taken = p.id;
    p.held = want.seat;
  }
  if (p.meetSeat && p.meetSeat !== p.held) rise(sim, p);
  if (same) { // already there: only the pose changes
    p.fig.setPose(want.pose);
    if (want.type === "spot") p.heading = want.rot;
    p.arrivedAt = now;
    return;
  }
  p.arrived = false;
  if (p.hidden) {
    p.hidden = false;
    p.fig.root.visible = true;
    sim.stale = true; // back in: the jacket is over the chair again
  }
  const lifts = sim.office.spots.lifts;
  if (p.lift && p.car == null) door(sim, p.lift.i, p, false); // was waiting for a lift, and no longer is
  p.lift = null;
  if (sameCar) {
    door(sim, p.car, p, true);
    p.lift = { i: p.car, step: "in" };
    p.route = [placeIn(sim, p.car, p)];
    return;
  }
  const car = p.car != null ? lifts[p.car] : null; // in a lift: the way out is through its door
  const dest = want.type === "seat" ? want.seat.access : want;
  const from = p.seatedIn ? p.seatedIn.access : car ? car.wait : p.at;
  const route = sim.office.nav.path(from, dest, standingPlaces(sim, p)) ?? [{ x: dest.x, z: dest.z }];
  if (p.seatedIn) route.unshift({ ...p.seatedIn.access });
  if (want.type === "seat") route.push({ x: want.seat.x, z: want.seat.z });
  else if (want.type === "spot" || want.lift != null) route.push({ x: want.x, z: want.z });
  p.seatedIn = null;
  if (car) { // the door first: they step out when it is open, and it closes behind them
    route.unshift({ ...car.wait });
    p.lift = { i: p.car, step: "open", route, first: route[0] };
    door(sim, p.car, p, true);
    p.route = null;
  } else p.route = route;
  const plan = p.idle?.steps[p.idle.i];
  p.say = plan && plan.act === want ? plan.say ?? null : null;
}

export function arrive(sim, p, now) {
  const g = p.goal;
  p.route = null;
  if (g.lift != null) { // at a lift: there is more to it than getting there
    const lift = sim.office.spots.lifts[g.lift];
    p.fig.setPose("stand");
    if (p.lift?.step === "in") { // in the car: turn round to face the door
      p.heading = lift.out ?? turnTo(lift.car, lift.wait);
      p.lift = { i: g.lift, step: "turn", at: now };
    } else { // in front of it: ask for the door
      p.heading = turnTo(lift.wait, lift.car);
      p.lift = { i: g.lift, step: "call" };
      door(sim, g.lift, p, true);
    }
    return;
  }
  p.arrived = true;
  p.arrivedAt = now;
  // In from a journey and at their own desk, or, with no desk to go to, wherever they first
  // come to rest: the case is put down and stands there a while, the jacket goes over the chair.
  if (p.inbound && (!p.desk || (g.type === "seat" && g.seat === p.desk))) {
    p.inbound = false;
    if (p.luggage) p.luggage.until = now + rand(...UNPACK) * 1000;
    sim.stale = true;
  }
  if (g.type === "seat") {
    p.seatedIn = g.seat;
    p.heading = g.seat.rot;
    p.fig.seatHeight = g.seat.h;
    p.fig.table = sim.tabled.has(g.seat);
    p.fig.setPose(g.pose);
  } else if (g.type === "spot") {
    p.heading = g.rot;
    p.fig.setPose(g.pose);
  } else outOfSight(sim, p, now);
}

/** Out of sight, where their goal says: in the WC, or in a lift whose door has closed. */
export function outOfSight(sim, p, now) {
  p.route = p.lift = null;
  p.arrived = true;
  p.arrivedAt = now;
  p.hidden = true;
  p.fig.root.visible = false;
  sim.stale = true; // gone home: the jacket goes too
  if (p.goal.gone) remove(sim, p);
}

/** Puts someone straight where they want to be (used when the office first opens). */
export function teleport(sim, p, want, now) {
  p.car = null; // not at the lift they would have come by
  headFor(sim, p, want, now);
  const lift = want.lift != null ? sim.office.spots.lifts[want.lift] : null;
  const last = lift ? lift.car : p.route?.at(-1); // gone home already: that lift is where they come back by
  if (last) {
    p.at.x = p.pos.x = last.x;
    p.at.z = p.pos.z = last.z;
  }
  if (lift) {
    p.car = want.lift;
    p.heading = lift.out ?? turnTo(lift.car, lift.wait);
    outOfSight(sim, p, now);
  } else arrive(sim, p, now);
  p.rot = p.heading;
  if (p.idle) p.arrivedAt = now - rand(0, 20_000); // so idle people do not all get up at once
}

/**
 * Walkers step round whoever is in their way. This only ever draws them a little to one side
 * of their route and never slows them down, so nobody can get stuck or be late for work;
 * where there is no floor to step onto (a doorway, the gap between two tables) they still
 * pass through each other.
 */
export function sidestep(sim, p, dt) {
  let side = 0;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading); // the way they are going
  const rx = -fz, rz = fx; // and their right-hand side
  if (p.route && p.route.length > 1) { // not on the last step, which has to end exactly on the seat
    for (const o of sim.people.values()) {
      if (o === p || o.hidden) continue;
      const dx = o.at.x - p.at.x, dz = o.at.z - p.at.z, d = Math.hypot(dx, dz);
      if (d > REACH || dx * fx + dz * fz < -0.15) continue; // too far to matter, or behind: theirs to step round
      const across = dx * rx + dz * rz;
      if (Math.abs(across) > LANE) continue; // off to one side: not in the way
      // Away from them. Dead ahead, everyone keeps right; two going the same way side by side split up.
      const abreast = o.route && Math.cos(o.heading - p.heading) > 0;
      side += (Math.abs(across) > 0.06 ? -Math.sign(across) : abreast && p.id > o.id ? -1 : 1) * (1 - d / REACH);
    }
    side = Math.max(-1, Math.min(1, side * 2.2)) * SIDESTEP;
    const nav = sim.office.nav;
    while (Math.abs(side) > 0.05 && nav.room(p.at.x + rx * side, p.at.z + rz * side) < 2) side /= 2; // not into the furniture
    if (Math.abs(side) <= 0.05) side = 0;
  }
  const k = 1 - Math.exp(-dt * 9);
  p.off.x += (rx * side - p.off.x) * k;
  p.off.z += (rz * side - p.off.z) * k;
  p.pos.x = p.at.x + p.off.x;
  p.pos.z = p.at.z + p.off.z;
}
