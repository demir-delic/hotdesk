// Meetings: whoever has called helpers in sits with them at a table, in the nearest room that
// seats the whole group. Which seat each of them has is kept on the seat (`seat.taken`) and on
// the person (`p.meetSeat`).
import { dist } from "./common.js";
import { spareSeat } from "./wants.js";

export function children(sim, p) {
  for (const o of sim.people.values()) if (o.agent.parent === p.id && !o.leaving) return true;
  return false;
}

/** Everybody of a group who is on this floor: whoever called the helpers in (`group` is their id), and the helpers. */
export function partyOf(sim, group) {
  const party = [];
  for (const o of sim.people.values()) if (!o.remote && !o.leaving && (o.id === group || o.agent.parent === group)) party.push(o);
  return party;
}

/**
 * A seat at a table for `p`, who is in a meeting. A group (whoever called helpers in, and the
 * helpers) sits together: in the nearest room that seats all of it (`wayToRoom`), counting
 * the seats that are not desks and that nobody else has or needs; a room no other group
 * sits in before one that is shared, and of two as near the smaller. It stays there for as
 * long as it fits, also when it has shrunk. When it has outgrown the room, because another
 * helper has come, the whole group moves to the nearest that fits. Only a group that no room seats
 * is split, over as few rooms as possible, the one with the most room first, and never into
 * a room for one or two: a phone booth is for whoever fits into it, not for what is left
 * over of a meeting. The caller counts while they are on this floor, at the table or not:
 * the seat they will come back to is not given to another group.
 */
export function meetingSeat(sim, p) {
  if (p.meetSeat && (p.meetSeat.taken === p.id || !p.meetSeat.taken)) return p.meetSeat;
  const group = p.agent.parent ?? p.id, party = partyOf(sim, group);
  if (!party.includes(p)) party.push(p);
  const seated = party.filter((m) => m !== p && m.meetSeat);
  // A room as this group finds it: how many seats it has, how many of them the group could
  // have (free ones and its own, less what another group at that table still needs for its
  // own people), and whether another group sits there.
  const found = new Map();
  const look = (room) => {
    if (found.has(room)) return found.get(room);
    const seats = sim.tables.get(room), others = new Set();
    let open = 0;
    for (const seat of seats) {
      const o = seat.taken ? sim.people.get(seat.taken) : null;
      if (!seat.taken || party.includes(o)) open++;
      else if (o?.meetSeat === seat) others.add(o.agent.parent ?? o.id);
    }
    for (const other of others) for (const o of partyOf(sim, other)) if (!o.meetSeat) open--;
    found.set(room, { size: seats.length, open, shared: others.size > 0 });
    return found.get(room);
  };
  /** Gives `m` the first free seat of the first of `rooms` that has one. It is kept for them from this moment. */
  const sit = (m, rooms) => {
    for (const room of rooms) {
      const seat = sim.tables.get(room).find((s) => !s.taken);
      if (!seat) continue;
      seat.taken = m.id;
      m.meetSeat = seat;
      sim.stale = true; // the room's screen may have something new to show
      return seat;
    }
    return null;
  };
  const at = new Set(seated.map((m) => m.meetSeat.room));
  if (at.size === 1 && look(...at).open >= party.length) { // where the others are, while there is room for all
    const seat = sit(p, [...at]);
    if (seat) return seat;
  }
  const fits = sim.rooms.filter((room) => look(room).open >= party.length)
    .sort((x, y) => Number(look(x).shared) - Number(look(y).shared) || wayToRoom(sim, x, group) - wayToRoom(sim, y, group) || look(x).size - look(y).size)[0];
  if (fits) { // the nearest room for all of them: whoever sits elsewhere comes along
    for (const m of seated) {
      if (m.meetSeat.room === fits) continue;
      rise(sim, m);
      sit(m, [fits]);
    }
    return sit(p, [fits]) ?? p.desk ?? spareSeat(sim, p);
  }
  const large = sim.rooms.filter((room) => look(room).size > 2).sort((x, y) => look(y).open - look(x).open);
  return sit(p, large) ?? p.desk ?? spareSeat(sim, p);
}

/**
 * How far a group has to walk to a room where groups meet, in metres: from the desk of
 * whoever called the helpers in (`group` is their id; your desk when they have none on this
 * floor) to the room's first seat, on foot round walls and furniture. A room's place does
 * not change, so each way is worked out once.
 */
export function wayToRoom(sim, room, group) {
  const from = sim.people.get(group)?.desk ?? sim.myDesk.seat, to = sim.tables.get(room)?.[0];
  if (!to) return Infinity;
  const key = `${from.x},${from.z}|${room}`;
  let metres = sim.ways.get(key);
  if (metres === undefined) {
    const a = from.access ?? from, b = to.access ?? to;
    const route = sim.office.nav.path(a, b);
    metres = 0;
    let at = a;
    for (const next of route ?? [b]) { metres += dist(at, next); at = next; } // no way on foot: as the crow flies
    sim.ways.set(key, metres);
  }
  return metres;
}

/** `p` gives up their seat at the table: it is free for whoever comes, from now on. */
export function rise(sim, p) {
  if (p.meetSeat?.taken === p.id) p.meetSeat.taken = null;
  p.meetSeat = null;
  sim.stale = true; // the meeting is over for them, or goes on elsewhere: a room's screen may go dark
}
