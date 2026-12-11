// What each person should be doing, from their agent's real status: at work on a seat, in the
// line at your desk with a question, bringing a finished turn over as a folder, or, with
// nothing to do, whatever their own plan says (idle.js). `wanted` is asked of everybody in
// every frame and answers with an act (common.js); moving.js gets them there.
import { toolPose, usageLimit } from "../facts.js";
import { dist, sitOn, standAt, turnTo } from "./common.js";
import { idlePlan } from "./idle.js";
import { liftFor } from "./lifts.js";
import { children, meetingSeat } from "./meetings.js";

export const STAMP_MS = 1200; // the stamp on an answered form, from raising it to running off

const DROP_MS = 600; // putting a folder in the in-tray
const GREET_MS = 1600; // and the wave that goes with it

/** The answer has been given: the form gets its stamp before they run off with it. */
export function stamp(sim, p, now) {
  const g = p.goal;
  // only for someone who is standing at your desk with the form, or is about to
  if (p.leaving || p.hidden || g?.pose !== "wait" || !(p.arrived || dist(p.at, g) < 1.6)) return;
  const hold = standAt({ x: p.at.x, z: p.at.z }, "stamped", turnTo(p.at, sim.me.pos));
  p.stamp = { from: now, until: now + STAMP_MS, hold };
  sim.me.stamp = { from: now, until: now + STAMP_MS, at: hold };
  sim.me.fig.setPose("stamp");
}

/** Out of sight: `p` goes to the nearest WC, or (`how` "home" or "lift") takes a lift; `gone` is for good. */
export function vanish(sim, p, how, gone = false) {
  if (how === "wc") {
    const spot = (sim.office.spots.wc ?? []).reduce((best, s) => (!best || dist(s, p.at) < dist(best, p.at) ? s : best), null);
    if (spot) return { type: "hide", key: `hide:wc:${spot.x.toFixed(1)},${spot.z.toFixed(1)}`, x: spot.x, z: spot.z, how };
    // (an office without one is not asked for it: `outing`. If it were, it would be a lift away.)
  }
  const lift = liftFor(sim, p), wait = sim.office.spots.lifts[lift].wait;
  return { type: "hide", key: `hide:${how}:${lift}`, x: wait.x, z: wait.z, lift, how, gone };
}

export function wanted(sim, p, now) {
  if (p.leaving) return (p.exit ??= vanish(sim, p, "lift", true));
  if (p.stamp) { // a moment for the stamp; the ring and the label have long moved on
    if (now < p.stamp.until) return p.stamp.hold;
    p.stamp = null;
  }
  const a = p.agent;
  const kids = children(sim, p);
  // Called in as a helper, or having called helpers in: that is a meeting.
  if (a.parent && sim.people.has(a.parent)) return a.state === "working" ? work(sim, p, meetingSeat(sim, p), "meeting") : settle(sim, p, meetingSeat(sim, p), "relax");
  if (kids && a.state === "working") return work(sim, p, meetingSeat(sim, p), "meeting");
  const desk = p.desk;
  switch (a.state) {
    case "working":
      return desk ? sitOn(desk, toolPose(a.tool)) : work(sim, p, meetingSeat(sim, p));
    case "blocked": {
      // Out of usage: nothing you could answer, so nobody comes over. The notice is up instead.
      if (usageLimit(a)) return desk ? sitOn(desk, "shut") : standAt(nook(sim, p), "stand");
      // A login is not yours to give either: that queue is at the sign for it, where the place has one.
      const sign = a.kind === "auth" ? badge(sim) : null;
      const line = waiting(sim, Boolean(sign));
      if (sign) return standAt(sign[Math.min(line.indexOf(p), sign.length - 1)], "queue");
      const places = byMyDesk(sim);
      const spot = places[Math.min(line.indexOf(p), places.length - 1)] ?? nook(sim, p); // no floor by your desk: as near as there is some
      return standAt(spot, "wait", turnTo(spot, sim.me.pos));
    }
    case "done": {
      if (p.errand) return deliver(sim, p, now);
      const spot = sim.queue.at(-1) ?? sim.me.pos; // a helper whose parent has gone: waves, as ever
      return standAt(spot, "wave", turnTo(spot, sim.me.pos));
    }
    case "error":
      return desk ? sitOn(desk, usageLimit(a) ? "shut" : "facepalm") : standAt(nook(sim, p), "stand");
    default:
      return idlePlan(sim, p, now);
  }
}

/** Everyone waiting on an answer in one of the two queues, longest first: at the sign for logins, or at your desk. */
export function waiting(sim, atSign) {
  const sign = Boolean(badge(sim));
  return [...sim.people.values()]
    .filter((o) => o.agent.state === "blocked" && !o.leaving && !o.remote && !usageLimit(o.agent) && (sign && o.agent.kind === "auth") === atSign)
    .sort((x, y) => (x.agent.since ?? 0) - (y.agent.since ?? 0) || x.id.localeCompare(y.id));
}

/** The places to stand by your desk, nearest first, less any where a form is being stamped: the line moves up once that is done. */
export function byMyDesk(sim) {
  const busy = [...sim.people.values()].filter((o) => o.stamp).map((o) => o.stamp.hold);
  return busy.length ? sim.queue.filter((s) => busy.every((h) => dist(h, s) > 0.5)) : sim.queue;
}

/** The places to queue at the sign for logins, or null in an office that has none (then it is your desk). */
export function badge(sim) {
  const given = sim.office.spots.badge;
  if (!given?.length) return null;
  if (sim.sign?.given !== given) {
    // more people than places: the line carries on behind the last one
    const last = given.at(-1);
    const more = sim.office.nav.spotsAround(last.x, last.z, 8, 0.75, 0.6)
      .filter((s) => given.every((g) => dist(g, s) >= 0.6))
      .map((s) => ({ ...s, rot: turnTo(s, last) }));
    sim.sign = { given, spots: [...given, ...more] };
  }
  return sim.sign.spots;
}

/**
 * A finished turn is a folder for your in-tray: they bring it over, put it in, wave, and go
 * back to their desk. The folder stays in the tray until the turn has been looked at (they
 * are no longer "done"), which is when `errand` goes.
 */
export function deliver(sim, p, now) {
  const errand = p.errand;
  if (errand.step !== "back") {
    const spot = traySpot(sim, p);
    const face = turnTo(spot, sim.me.pos);
    const stood = (act) => (p.arrived && p.goalKey === act.key ? now - p.arrivedAt : -1);
    if (errand.step === "carry") {
      const drop = standAt(spot, "drop", face);
      if (stood(drop) < DROP_MS) return drop;
      errand.step = "greet"; // it is in the tray now
      sim.stale = true;
    }
    const greet = standAt(spot, "greet", face);
    if (stood(greet) < GREET_MS || !p.desk) return greet; // with no desk to go back to, they stay
    errand.step = "back";
    errand.spot = null;
  }
  if (p.desk) return sitOn(p.desk, "done");
  const spot = traySpot(sim, p);
  return standAt(spot, "greet", turnTo(spot, sim.me.pos));
}

/** Where to stand to put a folder in the tray: the first place by your desk that the queue is not using. */
export function traySpot(sim, p) {
  const errand = p.errand;
  const places = byMyDesk(sim);
  const queued = waiting(sim, false).length;
  if (places.indexOf(errand.spot) < queued) {
    const used = new Set([...sim.people.values()].map((o) => o.errand?.spot));
    errand.spot = places.slice(queued).find((s) => !used.has(s)) ?? places.at(-1) ?? sim.me.pos;
  }
  return errand.spot;
}

/**
 * A seat for somebody the office has no desk for: the one they are on if they have one, else
 * where people rest, before a desk that is nobody's. A desk that cannot be booked is not the
 * office's to hand out, to them or to anybody: somebody the office does not know may be
 * sitting there. Null when every seat is taken.
 */
export function spareSeat(sim, p) {
  if (p.held?.taken === p.id) return p.held;
  const free = sim.office.seats.filter((s) => !s.taken && (s.role !== "desk" || s.desk.bookable));
  return free.find((s) => s.role !== "desk") ?? free[0] ?? null;
}

/**
 * At work on `seat`, which is not theirs to choose: by themselves with no desk of their own
 * (`laptop`), or with the others of a group (`meeting`). Either way they have a laptop, on
 * the table where the seat has one and on the knees where it has none (figure.js). Only at
 * a desk, which has its own keys and screens, they work as at their own, with what the
 * tool in use takes: a group no room had a seat for sends whoever called it back to theirs.
 */
export function work(sim, p, seat, pose = "laptop") {
  return settle(sim, p, seat, seat?.role === "desk" ? toolPose(p.agent.tool) : pose);
}

/** Seated on `seat` in `pose`; with no seat to be had, standing about where there is floor. */
export function settle(sim, p, seat, pose) {
  return seat ? sitOn(seat, pose) : standAt(nook(sim, p), "stand");
}

/**
 * Where someone stands about for whom the office has neither desk nor seat: a bit of free
 * floor near your desk that is theirs from then on. Never the place they happen to be at:
 * that may be the inside of a lift.
 */
export function nook(sim, p) {
  if (p.nook) return p.nook;
  const others = [...sim.people.values()].map((o) => o.nook).filter(Boolean);
  const { x, z } = sim.myDesk.seat;
  const around = sim.office.nav.spotsAround(x, z, sim.queue.length + others.length + 8, 0.9, 1.0);
  const clear = (s) => [...sim.queue, ...others].every((o) => dist(o, s) > 0.6);
  const spot = around.find(clear) ?? around.at(-1) ?? sim.me.pos;
  return (p.nook = { x: spot.x, z: spot.z, rot: turnTo(spot, sim.me.pos) });
}
