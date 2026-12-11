// Who is where, doing what. Every person stands for one Claude Code agent, and what they do
// follows the agent's real status: working people are at a desk, blocked ones queue at your
// desk, finished ones bring you a folder. Only idle agents get a life of their own (coffee, the
// window, a game for two where the place has one, going home). Terminals that are not Claude
// Code (shells, dev servers) are equipment.
//
// The simulation never holds anything back: status rings and labels switch the moment the
// agent's state does, and a person who is away when work starts runs back to catch up.
//
// This file is the part that holds the people together: `People` is made for an office, hears
// the feed (`sync`), moves everybody once a frame (`update`) and is what the page talks to.
// Each subject is a file under sim/:
//
//   sim/common.js    what every part uses: the dice, distances, the two acts (sit, stand)
//   sim/cast.js      agents in, agents out
//   sim/desks.js     your desk, a desk somebody was hired to, a desk for a newcomer
//   sim/wants.js     what each person should be doing, from their agent's status
//   sim/meetings.js  a group at a table: which room, which seat
//   sim/idle.js      nothing to do: a short plan of small outings
//   sim/games.js     a game for two
//   sim/told.js      told what to do: dance, nap, a picture, sent somewhere; a cheer, the first snow
//   sim/gossip.js    what is said over a cup
//   sim/moving.js    routes, arriving, stepping round each other
//   sim/lifts.js     the lifts: leaving by one, coming up in one
//   sim/scenery.js   what the scenery shows about the agents
//
// Everything in those files is a plain function whose first argument is the people (`sim`, a
// `People`), and all of what the simulation knows is a field of that object: there is one
// place where the state is, and a function can be read without knowing what it closes over.
// A class's private methods cannot be spread over files, and a frame costs the same either
// way: a function called by name, nothing made anew. What the page may call is a method of
// `People`; the functions under sim/ are the simulation's own.
import { byAge, identity, isPerson, subRecord } from "./facts.js";
import { Figure } from "./figure.js";
import { Names } from "./names.js";
import { Places, placeKey } from "./places.js";
import { delivers, join, leave, remove, stay } from "./sim/cast.js";
import { BUSY, rand, turnTo } from "./sim/common.js";
import { assignDesk, giveDesk, moveMyDesk } from "./sim/desks.js";
import { GAME, callOff, playNow, playing, referee } from "./sim/games.js";
import { rumours } from "./sim/gossip.js";
import { TIRED } from "./sim/idle.js";
import { carry, door, land, ride, surface } from "./sim/lifts.js";
import { wayToRoom } from "./sim/meetings.js";
import { arrive, headFor, sidestep, teleport } from "./sim/moving.js";
import { equip, reflect } from "./sim/scenery.js";
import { CHEER, biddenStep, calm, cheerFor, cheerNow, direct, extra, goes, hearWeather, send, tell, wrap } from "./sim/told.js";
import { STAMP_MS, stamp, wanted } from "./sim/wants.js";

const WALK = 1.35; // m/s
const HURRY = 3.4;

// A route takes about a millisecond to find, and a frame has few to spare. When many set off at
// once (a meeting breaks up, seven helpers go home), one does so in each frame and the rest in
// the frames that follow: the last of seven a quarter of a second after the first.
const ROUTES_A_FRAME = 1;

// What outlasts a People. When the office moves to another place, the page makes a new People in
// a new office, and the people have to be the same ones there. A terminal is the same by its
// address and its age, which the feed says; a built-in sub-agent is the same by when it was
// first seen, which only the page knows: kept here, for as long as its parent lists it.
const SUBS = new Map(); // a sub-agent's id -> { since, created }
// How much of the limits is used, and what the day has cost, are said of everybody together and
// not of anybody: the page hears both with the feed (`setUsage`), and a People made after a
// journey knows them from its first moment.
let USAGE = null; // { fiveHour, sevenDay, spend } | null, each { used, resets } | null
let SPENT = null; // { today, gone } | null
let GOSSIP = null; // what the server knows of the day that can be said over a cup: { forcePush: { id, at } | null, asks: [{ id, count }], again: [{ id, what, times, minutes }] } | null
let TALLY = null; // { forcePush: { days, record }, waits: { count, median, longest } } | null: what Hotdesk counts about the work

export class People {
  /**
   * @param office what buildOffice(place) returned: which rooms are whose, where your desk is and
   *   what people say all come from it, so the same people can be put into any place
   * @param scene where figures are added
   * @param options `{ arriving }`. True after a journey: at the first `sync` nobody is found
   *   where they belong. Everybody on this computer comes up in the lifts with a trolley case
   *   and goes where their status sends them, and yours stands by your desk for a while. Left
   *   out or false: whoever is there at the first `sync` is found where they belong, as when
   *   the page opens. Whoever joins later comes up in a lift car either way, with nothing to pull.
   */
  constructor(office, scene, options = {}) {
    this.office = office;
    this.scene = scene;
    this.options = options;
    this.phrases = office.phrases ?? office.place?.phrases ?? {}; // the place's words, over the plain ones
    this.people = new Map();
    this.matches = new Map(); // the games being played, or about to be: which of `office.games` -> { i, game, players, steps, here, until }
    this.show = null; // what everybody with nothing to do was last told, while it lasts: { word, until, cast: Map(person -> step), … } (sim/told.js)
    this.cheerAt = 0; // no cheer before this
    this.sky = undefined; // the weather as last heard, by its kind
    this.go = null; // where somebody can be sent here (`goes`)
    this.gameAt = null; // no game starts before this (the office's clock); set when the clock is first heard
    /** Terminals that are not Claude Code: id -> { id, agent, desk, label, running }. `desk` is null for the server closet. */
    this.equipment = new Map();
    this.names = new Names();
    this.places = new Places(placeKey("hotdesk.places", office.place)); // who was hired to which desk, in this place
    // Where a group meets: the rooms the place names (each phone booth is a room of its own), each
    // with its seats that are not desks. A room the place names but has no seats in is passed over.
    this.tables = new Map();
    for (const room of office.meetingRooms ?? []) {
      const seats = office.seats.filter((s) => s.room === room && s.role !== "desk");
      if (seats.length) this.tables.set(room, seats);
    }
    this.rooms = [...this.tables.keys()];
    this.ways = new Map(); // how far it is from a desk to a room, in metres (wayToRoom)
    // Whose desks are handed out: the rooms the place names, or every room when it names none.
    this.teamRooms = office.teamRooms?.length ? office.teamRooms : null;
    this.known = new Map(); // every terminal on this computer that the feed lists, person or not: id -> identity
    this.doors = new Map(); // lift (its place in office.spots.lifts) -> who needs its door open right now
    this.doorAt = new Map(); // lift -> { open, at }: what was last asked of its door, and when
    this.landing = new Map(); // lift -> the loads that wait below for its car, each a list of people who come up together
    this.clock = 0; // the office's time, as last heard
    this.routes = Infinity; // how many more may set off before the next frame is drawn: `update` counts, nothing else does
    this.started = false;
    this.queue = [];
    this.told = new Map(); // what the scenery was last told, so it only hears about changes
    this.stale = false; // something the scenery shows has changed since
    this.usage = USAGE; // how much of the limits is used, as last heard (setUsage),
    this.spent = SPENT; // and what the day has cost, those who have left among it
    this.tally = TALLY; // and what Hotdesk counts about the work (setTally)
    this.gossip = GOSSIP; // and what the server knows of the day that can be said over a cup
    for (const seat of office.seats) office.nav.soften(seat.x, seat.z); // routes go round chairs, not through them
    // Which seats have a table within reach: whoever works on one has a laptop on it, and on
    // any other a laptop on the knees (figure.js, `table`). A seat does not say, so the floor
    // does: something that is walked round stands half a metre in front of it. A seat that is
    // itself walked round (a sofa, an armchair, a bench) may be what stands there: it has a
    // table only when the floor is taken from the seat to where the far side of a laptop would be.
    this.tabled = new Set();
    for (const seat of office.seats) {
      const fx = Math.sin(seat.rot), fz = Math.cos(seat.rot), taken = (far) => !office.nav.isFree(seat.x + fx * far, seat.z + fz * far);
      if (seat.role === "desk" || (taken(0.5) && (!taken(0) || (taken(0.3) && taken(0.7))))) this.tabled.add(seat);
    }

    const fig = new Figure("you", { you: true });
    this.me = { id: "me", you: true, fig, pos: { x: 0, z: 0 }, name: "You", rot: 0, stamp: null, unpack: null };
    scene.add(fig.root);
    if (options.arriving) fig.setCarry("suitcase"); // you have only just got here yourself
    // Your desk is remembered for each place by itself.
    this.myDeskKey = placeKey("hotdesk.myDesk", office.place);
    let saved = null;
    try { saved = localStorage.getItem(this.myDeskKey); } catch { /* private window */ }
    this.setMyDesk(office.desks.find((d) => d.id === saved && d.bookable) ?? office.myDeskDefault, false);
  }

  /** Takes everybody out of the scene, for when the office moves to another place: this object is not used again. */
  dispose() {
    for (const match of [...this.matches.values()]) callOff(this, match, this.clock); // what was lent goes back to the office first
    for (const p of [this.me, ...this.people.values()]) {
      this.scene.remove(p.fig.root);
      p.fig.dispose();
    }
    for (const seat of this.office.seats) seat.taken = null; // whoever sat anywhere here was one of these, or you
    this.people.clear();
    this.equipment.clear();
    this.landing.clear();
    this.onRemove = null;
  }

  // --- your desk ----------------------------------------------------------------------------

  /** Makes `desk` yours: you sit there from now on, and whoever had it gets another (desks.js). */
  setMyDesk(desk, remember = true) {
    return moveMyDesk(this, desk, remember);
  }

  /** Gives someone the desk they were hired to; false when it is not theirs to have (desks.js, `giveDesk`). */
  seat(id, desk) {
    return giveDesk(this, id, desk);
  }

  deskNear(x, z, reach = 0.95) {
    let best = null, bestD = reach;
    for (const d of this.office.desks) {
      const dd = Math.min(Math.hypot(d.x - x, d.z - z), Math.hypot(d.seat.x - x, d.seat.z - z));
      if (dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  }

  occupant(desk) {
    if (desk === this.myDesk) return this.me;
    for (const p of this.people.values()) if (p.desk === desk.seat) return p;
    return null;
  }

  /** Redraws everybody in another look (see looks.js) without interrupting what they are doing. */
  setLook(look) {
    const swap = (p, opts) => {
      const old = p.fig;
      const fig = new Figure(old.seed, { ...opts, look, name: old.name });
      Object.assign(fig, {
        seatHeight: old.seatHeight, table: old.table, stride: old.stride, impatience: old.impatience, urgent: old.urgent, beat: old.beat, carry: old.carry,
        swing: old.swing, side: old.side,
      });
      Object.assign(fig.j, old.j);
      fig.hold(old.held); // what they had been lent goes from the one hand into the other
      fig.setPose(old.pose);
      fig.settled = old.settled;
      fig.ringMaterial.color.copy(old.ringMaterial.color);
      fig.root.position.copy(old.root.position);
      fig.root.rotation.y = old.root.rotation.y;
      fig.root.visible = old.root.visible;
      this.scene.remove(old.root);
      old.dispose();
      if (!p.remote) this.scene.add(fig.root); // someone on another machine is not on this floor
      p.fig = fig;
    };
    swap(this.me, { you: true });
    for (const p of this.people.values()) swap(p, { visitor: p.visitor });
  }

  // --- agents in, agents out -------------------------------------------------------------------

  /**
   * What the feed says at its top level, of everybody together. `usage` is how much of the
   * limits they work under is used: `{ fiveHour, sevenDay, spend }`, each `{ used, resets }`
   * or null (`used` from 0 to 1, `resets` when it starts anew, in ms; `spend` is a limit in
   * money, which can be passed, and says `usd` and `limit` where it knows them). `spent` is
   * what the day has cost by everybody Hotdesk has heard of, `{ today, gone }`: `gone` is
   * the share of those who have left since. Either is null when nothing is known. Told before
   * `sync`, which passes both on to the scenery with the day's bill.
   */
  setUsage(usage, spent = null) {
    const limits = usage?.fiveHour || usage?.sevenDay || usage?.spend ? { fiveHour: usage.fiveHour ?? null, sevenDay: usage.sevenDay ?? null, spend: usage.spend ?? null } : null;
    const day = Number.isFinite(spent?.today) ? { today: spent.today, gone: Number.isFinite(spent.gone) ? spent.gone : 0 } : null;
    if (JSON.stringify([limits, day]) === JSON.stringify([this.usage, this.spent])) return;
    this.usage = USAGE = limits;
    this.spent = SPENT = day;
    this.stale = true; // the bill has both on it
  }

  /**
   * What Hotdesk counts about the work, as the feed's top level says it: `{ forcePush:
   * { days, record }, waits: { count, median, longest } }`, the days since anybody pushed with
   * force and the most there have been, and how often and how long (ms) people waited today
   * for an answer. Null when nothing is known. Told before `sync`, which passes it on to the
   * scenery: a poster that counts, and the team boards.
   */
  setTally(tally) {
    const days = tally?.forcePush, waits = tally?.waits, whole = (n) => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : null);
    const next = days || waits ? {
      forcePush: Number.isFinite(days?.days) ? { days: whole(days.days), record: Math.max(whole(days.record) ?? 0, whole(days.days)) } : null,
      waits: Number.isFinite(waits?.count) ? { count: whole(waits.count), median: whole(waits.median), longest: whole(waits.longest) } : null,
    } : null;
    // What can be said over a cup comes with it, and is nothing the scenery shows (`rumours`).
    const said = tally?.gossip;
    this.gossip = GOSSIP = said && typeof said === "object" ? {
      forcePush: said.forcePush?.id ? { id: String(said.forcePush.id), at: Number(said.forcePush.at) || 0 } : null,
      asks: (Array.isArray(said.asks) ? said.asks : []).filter((x) => x?.id && x.count > 0),
      again: (Array.isArray(said.again) ? said.again : []).filter((x) => x?.id && x.times > 0 && typeof x.what === "string"),
    } : null;
    if (JSON.stringify(next) === JSON.stringify(this.tally)) return;
    this.tally = TALLY = next;
    this.stale = true;
  }

  /** `list` is every terminal the server knows of, agent or not; `now` is the office's clock. */
  sync(list, now) {
    this.clock = now;
    const agents = list.filter(isPerson);
    // Claude Code's built-in sub-agents are not terminals. Each one gets a helper record made
    // up here, for as long as its parent lists it.
    const subs = new Set();
    for (const a of [...agents]) {
      if (a.machine || !Array.isArray(a.subs)) continue;
      a.subs.forEach((sub, k) => {
        const id = `${a.id}#${sub.id ?? k}`;
        const record = subRecord(a, sub, k, this.people.get(id)?.agent ?? SUBS.get(id), now);
        SUBS.set(id, { since: record.since, created: record.created });
        subs.add(id);
        agents.push(record);
      });
    }
    for (const id of SUBS.keys()) if (!subs.has(id)) SUBS.delete(id);
    agents.sort(byAge); // oldest first, so that names go out in the same order on every page
    const live = new Set(list.map(identity));
    this.known = new Map(list.filter((a) => !a.machine).map((a) => [a.id, identity(a)]));
    const present = new Set(agents.map((a) => a.id));
    const fresh = []; // whoever walks in with this sync
    const cheered = []; // whose long turn has ended with this sync
    for (const a of agents) {
      let p = this.people.get(a.id);
      if (p && p.seed !== identity(a)) { // the address has gone to a new terminal: someone else
        remove(this, p);
        p = null;
      }
      if (!p) fresh.push((p = join(this, a, live)));
      else if (p.leaving) stay(p);
      const before = p.agent;
      p.agent = a;
      if (before.state !== a.state) {
        p.idle = null;
        p.say = null;
        if (before.state === "blocked") stamp(this, p, now);
        if (before.state === "working" && a.state === "done" && this.started && now - (before.since ?? now) >= CHEER.after) cheered.push(p);
        p.errand = a.state === "done" && delivers(p) ? { step: "carry", spot: null } : null;
      }
      if (before !== a && !(before.context >= TIRED) && a.context >= TIRED) p.yawns = true; // their paper is up to the monitor: a yawn when they next sit about
      if (!p.desk && !p.visitor && !p.remote) p.desk = assignDesk(this, p); // one may have come free since
      p.fig.setStatus(a.state, a.state === "blocked" || a.state === "done");
    }
    // A group of helpers that is done in the same breath is something to cheer whoever called them in for.
    const done = new Map();
    for (const [id, p] of this.people) {
      if (present.has(id) || p.leaving) continue;
      const caller = p.agent.parent ? this.people.get(p.agent.parent) : null;
      if (caller && present.has(caller.id)) done.set(caller, (done.get(caller) ?? 0) + 1);
      leave(this, p);
    }
    for (const [caller, n] of done) if (n >= CHEER.helpers && this.started) cheered.push(caller);
    if (cheered.length) cheerFor(this, cheered[0], now);
    this.names.refresh(live);
    this.places.refresh(live);
    equip(this, list.filter((a) => !isPerson(a)));
    if (!this.started) {
      // Whoever is already here when Hotdesk opens is found where they belong, not at the lift.
      // After a journey it is the other way round: everybody comes up in the lifts.
      if (this.options.arriving) land(this, [...this.people.values()], now, true);
      else for (const p of this.people.values()) if (!p.remote) teleport(this, p, wanted(this, p, now), now);
      this.started = true;
    } else if (fresh.some((p) => !p.remote)) {
      // Whoever joins later comes up in a car, and several at once share the cars the same way.
      land(this, fresh, now, false);
    }
    reflect(this);
  }

  // --- meetings, games, and what people are told to do ---------------------------------------

  /** How far a group has to walk to a room where groups meet, in metres (meetings.js). */
  wayToRoom(room, group) {
    return wayToRoom(this, room, group);
  }

  /** Has two who have nothing to do set off for a game now; true when two are on their way (games.js, `playNow`). */
  play() {
    return playNow(this);
  }

  /** Whether somebody (by id) has nothing to do and could be told something right now. */
  spare(id) {
    return extra(this, this.people.get(id));
  }

  /** How many could be told something right now. */
  get extras() {
    let n = 0;
    for (const p of this.people.values()) if (extra(this, p)) n++;
    return n;
  }

  /** Tells everybody with nothing to do, or one of them, to "dance", "gossip", "nap" or stand for a "photo"; how many do it (told.js). */
  tell(word, id = null) {
    return tell(this, word, id);
  }

  /** What everybody was last told, while anybody is at it: `{ word, count, until, frame }`, else null. */
  get staged() {
    const s = this.show;
    return s ? { word: s.word, count: s.cast.size, until: s.until, frame: s.frame } : null;
  }

  /** How many are doing something they were told, the office's scene or their own. */
  get bidden() {
    let n = 0;
    for (const p of this.people.values()) if (biddenStep(this, p)) n++;
    return n;
  }

  /** What somebody (by id) was told and is doing: "dance", "gossip", "nap", "photo", "snow", "go"; else null. */
  doing(id) {
    const p = this.people.get(id);
    return (p && biddenStep(this, p)?.told) || null;
  }

  /** For a picture: true when everybody who was told to stand for it does, false while somebody is on the way, null when no picture is being stood for. */
  get posed() {
    const s = this.show;
    if (s?.word !== "photo") return null;
    for (const [p, step] of s.cast) if (!(p.arrived && !p.route && p.goalKey === step.act.key)) return false;
    return true;
  }

  /** Whatever everybody was told is over in `ms` from now, if it would have gone on for longer (told.js). */
  wrap(ms) {
    return wrap(this, ms);
  }

  /** As you were: whoever was told something (one of them, by `id`, or everybody) goes on with their own plan; how many that were (told.js). */
  calm(id = null) {
    return calm(this, id);
  }

  /** The weather, by its kind, as the page hears it: the first snow of a day has everybody at the windows (told.js, `hearWeather`). */
  weather(kind) {
    return hearWeather(this, kind);
  }

  /** Has whoever sits about near somebody (by id; without one, near you) cheer now; true when anybody does (told.js, `cheerNow`). */
  cheer(id = null) {
    return cheerNow(this, id);
  }

  /** Where somebody can be sent in this place ("Go to…"): `[{ id, title }]` (told.js). */
  goes() {
    return goes(this);
  }

  /** Sends somebody with nothing to do to one of `goes()`, by its id; false when that cannot be (told.js). */
  send(id, where) {
    return send(this, id, where);
  }

  /** What is true of the day's work, said the way people say it over a cup: `[{ text, key, about, args }]` (gossip.js). */
  rumours(now = this.clock) {
    return rumours(this, now);
  }

  // --- every frame -------------------------------------------------------------------------------

  update(dt, now, t) {
    this.clock = now;
    this.gameAt ??= now + rand(...GAME.first) * 1000;
    this.routes = ROUTES_A_FRAME;
    if (this.landing.size) surface(this);
    for (const p of this.people.values()) {
      if (p.remote || p.below) continue; // not on this floor, or still downstairs
      const want = wanted(this, p, now);
      if (want.key !== p.goalKey) headFor(this, p, want, now);
      // a finished agent hurries over with the folder, and strolls back
      const hurry = !p.leaving && BUSY.has(p.agent.state) && !(p.errand && p.errand.step !== "carry");
      if (p.lift && !p.route) ride(this, p, now, hurry);
      if (!this.people.has(p.id)) continue; // the lift door has closed on someone leaving for good
      if (p.route) {
        const speed = hurry ? HURRY : WALK;
        let step = speed * dt;
        while (step > 0 && p.route.length) {
          const next = p.route[0];
          const dx = next.x - p.at.x, dz = next.z - p.at.z, d = Math.hypot(dx, dz);
          if (d > 1e-4) p.heading = Math.atan2(dx, dz);
          if (d <= step) {
            p.at.x = next.x;
            p.at.z = next.z;
            p.route.shift();
            step -= d;
          } else {
            p.at.x += (dx / d) * step;
            p.at.z += (dz / d) * step;
            step = 0;
          }
        }
        p.fig.stride += speed * dt * (hurry ? 3.6 : 5.4);
        p.fig.setPose(hurry ? "run" : "walk");
        if (p.lift?.step === "out" && p.route[0] !== p.lift.first) { // out of the lift: its door may close behind them
          door(this, p.lift.i, p, false);
          p.car = p.lift = p.file = null;
        }
        if (!p.route.length) arrive(this, p, now);
      }
      if (!this.people.has(p.id)) continue; // (nobody today: whoever goes for good goes by lift, and that was dealt with above)
      sidestep(this, p, dt);
      // turn the short way round
      let turn = p.heading - p.rot;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      p.rot += turn * (1 - Math.exp(-dt * 12));
      p.fig.root.position.set(p.pos.x, 0, p.pos.z);
      p.fig.root.rotation.y = p.rot;
      carry(this, p);
      p.fig.impatience = p.agent.state === "blocked" ? Math.min(1, (now - (p.agent.since ?? now)) / 300_000) : 0;
      p.fig.beat = p.stamp ? Math.min(1, (now - p.stamp.from) / STAMP_MS) : 0;
      // The case from the journey is with them until it has stood by their desk for a while. It
      // goes sooner when they get up from there before that, or have a folder to run over with.
      const folder = p.errand?.step === "carry";
      if (p.luggage && (folder || (p.luggage.until && (now >= p.luggage.until || p.route)))) p.luggage = null;
      p.fig.setCarry(folder ? "folder" : p.luggage ? "suitcase" : null);
      if (!p.hidden) p.fig.update(dt, t);
      if (p.desk) this.office.setDeskActive(p.desk.desk, p.seatedIn === p.desk && p.agent.state === "working");
    }
    if (this.matches.size) referee(this, dt, now);
    if (this.show) direct(this, now);

    // You: at your desk, turning to whoever has just been given an answer to bring the stamp down.
    const me = this.me;
    if (me.stamp && now >= me.stamp.until) {
      me.stamp = null;
      me.fig.setPose("type");
    }
    me.fig.beat = me.stamp ? Math.min(1, (now - me.stamp.from) / STAMP_MS) : 0;
    if (me.unpack && now >= me.unpack) { // your own case has stood by the desk long enough
      me.unpack = null;
      me.fig.setCarry(null);
    }
    let turn = (me.stamp ? turnTo(me.pos, me.stamp.at) : this.myDesk.seat.rot) - me.rot;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    me.rot += turn * (1 - Math.exp(-dt * 10));
    me.fig.root.rotation.y = me.rot;
    me.fig.update(dt, t);

    if (this.stale) {
      this.stale = false;
      reflect(this);
    }
    this.routes = Infinity;
  }

  /** Places that should be lit after dark: you, then whoever is around (in the WC too, though nobody sees them there), one per desk cluster. */
  lit() {
    const places = [this.me.pos];
    const seen = new Set([`c${this.myDesk.cluster}`]);
    const busyFirst = [...this.people.values()].filter((p) => !p.hidden || (!p.remote && p.arrived && p.goal?.how === "wc"))
      .sort((a, b) => Number(BUSY.has(b.agent.state)) - Number(BUSY.has(a.agent.state)));
    for (const p of busyFirst) {
      const desk = p.seatedIn?.desk;
      const key = desk ? `c${desk.cluster}` : `${Math.round(p.pos.x / 3)},${Math.round(p.pos.z / 3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(p.pos);
    }
    return places;
  }

  // --- for the HUD ---------------------------------------------------------------------------------

  /**
   * Everyone an agent stands for, most in need of you first: the people on the floor and the
   * ones on other machines (`p.remote`). Built-in sub-agents (`p.sub`) are left out: they are
   * no terminal, so there is nothing to open, answer or count.
   */
  roster() {
    const order = { blocked: 0, done: 1, error: 2, working: 3, idle: 4 };
    return [...this.people.values()].filter((p) => !p.leaving && !p.sub).sort((a, b) =>
      (order[a.agent.state] ?? 5) - (order[b.agent.state] ?? 5) || (a.agent.since ?? 0) - (b.agent.since ?? 0) || a.id.localeCompare(b.id));
  }

  /**
   * Where someone is when they are out of sight, or at a game, in the place's own words where
   * it has any (`phrases.away`: `{ wc, home, lift, game }`).
   */
  whereabouts(p) {
    if (p.remote) return `${this.phrases.remote ?? "Remote"} · ${p.agent.machine}`;
    const away = this.phrases.away ?? {};
    if (!p.hidden) return this.matches.size && playing(this, p) ? away.game ?? "playing" : null;
    if (p.below) return away.lift ?? "in the lift";
    return p.goal?.how === "wc" ? away.wc ?? "WC" : away.home ?? "gone home";
  }
}
