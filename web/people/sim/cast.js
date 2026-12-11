// Agents in, agents out: who joins the office when the feed first lists them, and what becomes
// of whoever is no longer on it. Somebody who leaves walks to a lift (lifts.js); only then are
// they taken out.
import { identity } from "../facts.js";
import { Figure } from "../figure.js";
import { turnTo } from "./common.js";
import { assignDesk, vacate } from "./desks.js";
import { callOff } from "./games.js";
import { coreNear, door } from "./lifts.js";
import { rise } from "./meetings.js";
import { release } from "./moving.js";

export function join(sim, a, live) {
  const seed = identity(a); // decides the name, the first time, and the face that goes with it
  const visitor = Boolean(a.parent);
  const remote = Boolean(a.machine);
  const name = a.sub ? sim.names.helper(seed) : sim.names.take(seed, live);
  const fig = new Figure(seed, { visitor, name }); // the face fits the name
  const p = {
    id: a.id, agent: a, fig, seed, visitor, sub: Boolean(a.sub), remote, name,
    // `at` is where they are on their route; `pos` is where they are drawn, at most a sidestep away
    at: { x: 0, z: 0 }, pos: { x: 0, z: 0 }, off: { x: 0, z: 0 }, heading: 0, rot: 0,
    route: null, goal: null, goalKey: null, arrived: false, arrivedAt: 0,
    seatedIn: null, held: null, desk: null, idle: null, hidden: remote, leaving: false, say: null,
    stamp: null, errand: null,
    // `car` is the lift they are in, or in the doorway of; `lift` is how far they are with taking one
    car: null, lift: null,
    // `below` while they wait downstairs for a car to come up in, `file` whoever stands in front
    // of them in it. After a journey: `luggage` for as long as they have their case with them
    // (`{ until }`, once it has been put down), `inbound` until they have been to their desk.
    below: false, file: null, luggage: null, inbound: false,
    nook: null, // where they stand about when the office has no seat for them
  };
  if (a.state === "done" && delivers(p)) p.errand = { step: "back", spot: null }; // found finished: the folder is in already
  if (remote) fig.root.visible = false; // a face on a meeting-room screen, not somebody on this floor
  else {
    if (!visitor) p.desk = assignDesk(sim, p);
    // They come by a lift of the core nearer to where they are going: their desk, whoever
    // called them in, or you. Which car, and when, is settled in the same breath (`sync`),
    // once everybody who comes with them is known: they are found where they belong, or
    // come up in a car (`land`).
    const host = sim.people.get(a.parent);
    const lift = sim.office.spots.lifts[coreNear(sim, p.desk ?? host?.meetSeat ?? host?.at ?? sim.me.pos)[0]];
    Object.assign(p.at, lift.car);
    Object.assign(p.pos, lift.car);
    p.heading = p.rot = lift.out ?? turnTo(lift.car, lift.wait);
    sim.scene.add(fig.root);
  }
  sim.people.set(a.id, p);
  return p;
}

/** Someone on the way out who is on the list again turns round. */
export function stay(p) {
  p.leaving = false;
  p.exit = null;
  p.goalKey = null;
}

/** Whether a finished turn of theirs ends up in your in-tray: helpers report to whoever called them in. */
export function delivers(p) {
  return !p.visitor && !p.remote;
}

export function leave(sim, p) {
  if (p.remote) return remove(sim, p); // nobody to walk to the lift
  if (p.hidden && p.goal?.how === "home") return remove(sim, p); // went home earlier and is not coming back
  if (p.below) return remove(sim, p); // closed before their car had come up: they never get out of it
  p.leaving = true;
  p.goalKey = null;
  p.stamp = p.errand = null;
  // Their seat at the table is free from this moment, not from when they get up: a group
  // whose helpers go and whose next ones come in the same breath finds its own room full
  // of the ones who are leaving otherwise, and walks to another.
  if (p.meetSeat) rise(sim, p);
  vacate(sim, p);
}

export function remove(sim, p) {
  for (const match of [...sim.matches.values()]) if (match.players.includes(p)) callOff(sim, match, sim.clock);
  release(p);
  if (p.meetSeat) rise(sim, p);
  vacate(sim, p);
  for (const [i, users] of sim.doors) if (users.has(p.id)) door(sim, i, p, false);
  sim.scene.remove(p.fig.root);
  p.fig.dispose();
  sim.people.delete(p.id);
  sim.names.release(p.name);
  sim.stale = true;
  sim.onRemove?.(p);
}
