// Nothing to do: only somebody whose agent is idle has a life of their own. They keep a short
// plan (`p.idle`: steps, each an act and how long it lasts): a while at the desk, then one
// small outing (a coffee, the window, the printer, a seat somewhere, a game), and again; after
// hours they go home. A game (games.js) and anything they are told to do (told.js) are steps
// of this plan too, which is why work always ends them at once.
import { BUSY, dist, pick, rand, sitOn, standAt } from "./common.js";
import { invite } from "./games.js";
import { settle, spareSeat, vanish } from "./wants.js";

const WORKDAY = [7, 19]; // idle people go home outside these hours
const LUNCH = [11.25, 13.5]; // when the coffee machine is where everybody is
const LONG_IDLE = 10 * 60_000;

// With this much of their context used, somebody who sits about yawns: when it first got that
// high, and at each outing after that with the chance `again`.
export const TIRED = 0.9;
const YAWN = { lasts: 3.2, again: 0.25 };

/** True when `p` has nothing to do: no work, no question, nothing to hand in, no meeting. Only then do they have a life of their own (`idlePlan`). */
export function unoccupied(sim, p) {
  const a = p.agent;
  return !p.leaving && !p.stamp && !BUSY.has(a.state) && !(a.parent && sim.people.has(a.parent));
}

// Idle people keep a short plan: a while at the desk, then one small outing, and again.
export function idlePlan(sim, p, now) {
  const plan = (p.idle ??= { steps: [], i: -1 });
  const cur = plan.steps[plan.i];
  const due = !cur || cur.over || (cur.until != null && now >= cur.until) || (!cur.stay && p.goalKey === cur.act.key && p.arrived && now >= p.arrivedAt + cur.secs * 1000);
  if (!due) return cur.act;
  for (;;) {
    if (++plan.i >= plan.steps.length) {
      plan.steps = outing(sim, p, now, !cur);
      plan.i = 0;
    }
    const next = plan.steps[plan.i];
    const seat = next.act.seat;
    // skip a seat someone else sat down on in the meantime, or a place someone else is standing at by now
    const gone = seat ? seat.taken && seat.taken !== p.id : next.act.type === "spot" && spotTaken(sim, p, next.act);
    if (!gone || plan.steps.length === 1) return next.act;
  }
}

/** True when somebody else is standing at this place, or on the way to it. */
export function spotTaken(sim, p, spot) {
  for (const o of sim.people.values()) if (o !== p && o.goal?.type === "spot" && dist(o.goal, spot) < 0.5) return true;
  return false;
}

export function outing(sim, p, now, first) {
  const day = new Date(now + (sim.options.ahead?.() ?? 0)); // the time of day may be another than the clock's (main.js, `wall`)
  const hour = day.getHours() + day.getMinutes() / 60;
  // somewhere to sit down for a while: in the rooms the place names for it, or, where it names none, on any seat that is not at a table or a desk
  const lounge = (rooms) => {
    const free = sim.office.seats.filter((s) => s.role === "lounge" && (rooms?.length ? rooms.includes(s.room) : true) && !s.taken);
    return free.length ? pick(free) : null;
  };
  const atDesk = p.desk ? { act: sitOn(p.desk, "relax"), secs: rand(first ? 8 : 25, first ? 35 : 80) } : null;
  if ((hour < WORKDAY[0] || hour >= WORKDAY[1]) && now - (p.agent.since ?? now) > LONG_IDLE) {
    return [{ act: vanish(sim, p, "home"), secs: 0, stay: true }];
  }
  // Whose paper is up to the monitor yawns before anything else: when it first got that high, and now and then after.
  const tired = p.agent.context >= TIRED && (p.yawns || Math.random() < YAWN.again);
  const chair = tired ? p.desk ?? (p.seatedIn?.taken === p.id ? p.seatedIn : null) : null;
  if (chair) {
    p.yawns = false;
    return [{ act: sitOn(chair, "yawn"), secs: YAWN.lasts }, ...(atDesk ? [atDesk] : [])];
  }
  if (first && atDesk) return [atDesk];
  const match = first ? null : invite(sim, p, now); // a game, now and then, if somebody is there to play with
  if (match) return match;
  const steps = [];
  const lunch = hour >= LUNCH[0] && hour < LUNCH[1];
  const roll = Math.random();
  const spots = sim.office.spots;
  // a place to stand that nobody else has: two people at one spot would stand inside each other.
  // A kind of place the office does not have is one nobody goes to.
  const place = (list) => {
    const free = (list ?? []).filter((s) => !spotTaken(sim, p, s));
    return free.length ? pick(free) : null;
  };
  const coffee = roll < 0.36 || lunch ? place(spots.coffee) : null;
  const view = roll >= 0.52 && roll < 0.72 ? place(spots.window) : null;
  const printer = roll >= 0.72 && roll < 0.82 ? place(spots.printer) : null;
  if (coffee) {
    const greeting = lunch ? sim.phrases.lunch ?? null : null; // what one says at midday, in a place where one says anything
    steps.push({ act: standAt(coffee, "coffee"), secs: rand(7, 12), say: greeting ?? "☕" });
    const seat = lounge(sim.office.lounges?.coffee);
    if (seat) steps.push({ act: sitOn(seat, "sip"), secs: rand(lunch ? 40 : 18, lunch ? 90 : 40), say: greeting });
  } else if (roll >= 0.36 && roll < 0.52 && spots.wc?.length) {
    steps.push({ act: vanish(sim, p, "wc"), secs: rand(18, 35) });
  } else if (view) {
    steps.push({ act: standAt(view, "gaze"), secs: rand(12, 26) });
  } else if (printer) {
    steps.push({ act: standAt(printer, "print"), secs: rand(7, 12) });
  } else {
    const seat = lounge(sim.office.lounges?.rest);
    if (seat) steps.push({ act: sitOn(seat, "relax"), secs: rand(25, 50) });
  }
  if (atDesk) steps.push(atDesk);
  if (steps.length) return steps;
  // No desk and nowhere they wanted to go was free: a seat if the office has one left, else a bit of floor.
  return [{ act: settle(sim, p, spareSeat(sim, p), "relax"), secs: 20 }];
}
