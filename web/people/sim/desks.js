// Desks: which one is yours, which one somebody was hired to, and which one a newcomer gets.
// A desk is somebody's by its seat (`seat.taken` is their id, `p.desk` the seat).

/** Makes `desk` yours: you sit there from now on, whoever had it gets another, and the line of those who need you forms round it. `remember`: the browser keeps it for this place. */
export function moveMyDesk(sim, desk, remember = true) {
  if (sim.myDesk) {
    sim.myDesk.seat.taken = null;
    sim.office.setDeskActive(sim.myDesk, false);
  }
  const sitter = [...sim.people.values()].find((p) => p.desk === desk.seat);
  sim.myDesk = desk;
  desk.seat.taken = "me";
  const { fig, pos } = sim.me;
  pos.x = desk.seat.x;
  pos.z = desk.seat.z;
  fig.root.position.set(pos.x, 0, pos.z);
  fig.root.rotation.y = sim.me.rot = desk.seat.rot;
  fig.seatHeight = desk.seat.h;
  fig.table = true;
  fig.setPose("type");
  sim.me.stamp = null;
  sim.office.setDeskActive(desk, true);
  // Where people line up when they need you: the free floor nearest your chair.
  sim.queue = sim.office.nav.spotsAround(desk.seat.x, desk.seat.z, 12, 0.8, 1.0);
  if (sitter) sitter.desk = assignDesk(sim, sitter);
  for (const p of sim.people.values()) p.goalKey = p.nook = null; // everyone re-plans around the move
  sim.stale = true; // the in-tray moves with you, and a jacket with whoever had to move
  if (remember) try { localStorage.setItem(sim.myDeskKey, desk.id); } catch { /* private window */ }
}

/**
 * Gives someone the desk they were hired to: a desk of `office.desks` that is bookable and that
 * nobody else has. They go there from wherever they are, and are found there again after a
 * page load. False when the desk is not theirs to have.
 */
export function giveDesk(sim, id, desk) {
  if (!desk?.bookable || desk === sim.myDesk) return false;
  const p = sim.people.get(id);
  if (!p) { // still the shell Claude Code is about to start in: the desk is kept for when they walk in
    const seed = sim.known.get(id);
    if (!seed || desk.seat.taken) return false;
    sim.places.give(seed, desk.id);
    return true;
  }
  if (p.visitor || p.remote || p.leaving) return false;
  if (desk.seat.taken && desk.seat.taken !== p.id) return false;
  if (p.desk !== desk.seat) {
    vacate(sim, p);
    desk.seat.taken = p.id;
    p.desk = desk.seat;
    p.goalKey = null; // whatever they were doing at the old desk, they do at this one
    p.idle = null;
    sim.stale = true; // the jacket moves with them
  }
  sim.places.give(p.seed, desk.id);
  return true;
}

/** A desk for someone new: the one they were hired to, else next to their own team (space) if there is room, else near you. */
export function assignDesk(sim, p) {
  const given = sim.places.of(p.seed);
  const own = given && sim.office.desks.find((d) => d.id === given && d.bookable && !d.seat.taken);
  if (own) {
    own.seat.taken = p.id;
    return own.seat;
  }
  const free = sim.office.desks.filter((d) => d.bookable && (sim.teamRooms?.includes(d.room) ?? true) && !d.seat.taken);
  if (!free.length) return null; // more people than desks: they work wherever there is a seat (`settle`)
  const mine = sim.myDesk;
  const mates = [...sim.people.values()].filter((o) => o !== p && o.desk && o.agent.space === p.agent.space);
  const taken = new Set([...sim.people.values()].filter((o) => o.desk).map((o) => o.desk.desk.cluster));
  const score = (d) => {
    let s = Math.hypot(d.x - mine.x, d.z - mine.z);
    if (mates.some((o) => o.desk.desk.cluster === d.cluster)) s -= 100; // sit with your team
    else if (taken.has(d.cluster) || d.cluster === mine.cluster) s += 30; // otherwise start a new cluster
    return s;
  };
  const desk = free.reduce((best, d) => (score(d) < score(best) ? d : best));
  desk.seat.taken = p.id;
  return desk.seat;
}

export function vacate(sim, p) {
  if (!p.desk) return;
  sim.office.setDeskActive(p.desk.desk, false);
  p.desk.taken = null;
  p.desk = null;
}
