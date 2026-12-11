// What is said over a cup: those told to gossip (told.js) stand in twos and threes by the
// coffee machine and say what is true of the day's work, in the place's words
// (`phrases.gossip`). `rumours` is everything that could be said right now; nothing is told
// twice within twenty minutes.
import { usageLimit } from "../facts.js";
import { dist, pick, rand, standAt, turnTo } from "./common.js";
import { TOLD, wrap } from "./told.js";

const HEARD = new Map(); // "kind:about whom" -> when it was last told over a cup, so that it is not told again soon (it outlasts a People, as a journey makes a new one)

export function gossipCircles(sim, cast, scene) {
  const nav = sim.office.nav, machine = sim.office.spots.coffee ?? [];
  const at = machine.length ? machine.reduce((sum, s) => ({ x: sum.x + s.x / machine.length, z: sum.z + s.z / machine.length }), { x: 0, z: 0 }) : sim.myDesk.seat;
  // in twos and threes: as many threes as there can be without leaving somebody alone
  const sizes = [];
  for (let left = cast.length; left > 0;) {
    const n = left === 1 ? 1 : left === 2 || left === 4 ? 2 : 3;
    sizes.push(n);
    left -= n;
  }
  // Free floor by the machine, a place for each. A circle is a place and those nearest to it
  // that nobody has yet; each of them faces the middle of their own.
  const floor = nav.spotsAround(at.x, at.z, cast.length, 0.85, 1.0);
  const order = [...cast].sort((a, b) => dist(a.at, at) - dist(b.at, at)), out = [];
  sizes.forEach((n, k) => {
    const seed = floor[0] ?? at;
    const spots = floor.sort((a, b) => dist(a, seed) - dist(b, seed)).splice(0, n);
    while (spots.length < n) spots.push(seed); // (no floor left: they stand where the others do)
    const mid = spots.reduce((sum, f) => ({ x: sum.x + f.x / n, z: sum.z + f.z / n }), { x: 0, z: 0 });
    for (const spot of spots) {
      const p = order.shift();
      out.push({ p, circle: k, act: standAt({ x: spot.x, z: spot.z, rot: n === 1 ? turnTo(spot, at) : turnTo(spot, mid) }, "chat") });
    }
  });
  // What has not been told for longest comes first (what was told in the last twenty minutes
  // is not told again), and no two in a row are about the same one.
  const now = sim.clock, heard = (line) => HEARD.get(`${line.key}:${line.about ?? ""}`) ?? 0;
  const all = rumours(sim).map((line) => ({ line, at: heard(line), order: Math.random() }));
  const open = all.filter((x) => !x.at || now - x.at >= TOLD.again).sort((a, b) => a.at - b.at || a.order - b.order).map((x) => x.line);
  const kinds = new Map(); // of one kind of thing no more than three: seven people with nothing to do are one piece of news, not seven
  const few = open.filter((line) => (kinds.set(line.key, (kinds.get(line.key) ?? 0) + 1), kinds.get(line.key) <= 3));
  scene.lines = [];
  while (few.length) {
    const last = scene.lines[scene.lines.length - 1], i = few.findIndex((line) => !last || (line.about !== last.about && line.key !== last.key));
    scene.lines.push(...few.splice(Math.max(0, i), 1));
  }
  scene.small = TOLD.small;
  scene.said = [];
  return out;
}

/**
 * Those who gossip speak in turn, when the next thing is due to be said (`s` is the scene, `sim.show`).
 * A line, then what somebody says to it, then a sip, in every circle: whoever it is about
 * does not say it, and answers for themselves if they stand there and hear it. Nothing is
 * told twice: when all of it has been, a few words about the coffee, and back to work.
 */
export function converse(sim, s, now) {
  const words = sim.phrases.gossip ?? {};
  s.beat = s.beat === "line" && s.told?.size ? "answer" : s.beat === "answer" ? "sip" : "line";
  const answer = s.beat === "answer";
  s.lineAt = now + (answer ? TOLD.reply : s.beat === "sip" ? rand(...TOLD.pause) : TOLD.line);
  if (!answer) s.told = new Map();
  const next = () => {
    const line = s.lines.shift();
    if (line) {
      HEARD.set(`${line.key}:${line.about ?? ""}`, now);
      return { ...line, text: worded(sim, line.key, line.args) ?? line.text }; // said afresh, in one of its ways
    }
    const small = s.small > 0 && words.small?.length ? pick(words.small.filter((text) => !s.said.includes(text))) : null;
    if (!small) return null;
    s.small--;
    s.said.push(small);
    return { text: small, key: "small", about: null };
  };
  const fresh = (ways) => { // an answer nobody has just given
    const open = (ways ?? []).filter((text) => !s.said.includes(text)), text = open.length ? pick(open) : null;
    if (text) s.said.push(text);
    if (s.said.length > 8) s.said.shift();
    return text;
  };
  let spoken = 0;
  s.circles.forEach((circle, k) => {
    const there = (circle ?? []).filter((p) => s.cast.has(p) && p.arrived && !p.route && p.goalKey === s.cast.get(p).act.key);
    for (const p of there) {
      p.say = null;
      p.loud = true; // what is said here is said to be read: its bubble finds room among the names (hud.js)
    }
    if (there.length < 2) return; // nobody talks to themselves
    spoken++;
    if (s.beat === "sip") return;
    if (!answer) {
      const line = next(), from = s.line++ % there.length;
      if (!line) return;
      const speaker = there.find((p, i) => i >= from && p.id !== line.about) ?? there.find((p) => p.id !== line.about);
      speaker.say = line.text;
      s.told.set(k, { line, speaker });
      return;
    }
    const { line, speaker } = s.told.get(k) ?? {};
    if (!line || line.key === "small") return; // (the coffee is not answered)
    const about = there.find((p) => p.id === line.about), other = about ?? pick(there.filter((p) => p !== speaker));
    const text = fresh(about ? words.caught : Math.random() < 0.6 ? words.react?.[line.key] : null) ?? fresh(words.replies);
    if (other && text) other.say = text;
  });
  // all told, and nobody has anything left to say: they finish the cup and go
  if (s.beat === "line" && spoken && !s.told.size) wrap(sim, TOLD.pause[1]);
}

/** One way of saying something of that name in the place's words (a line is a way or a list of ways), or null where the place has none. */
export function worded(sim, key, args = []) {
  const ways = sim.phrases.gossip?.[key], way = Array.isArray(ways) ? pick(ways) : ways;
  return (typeof way === "function" ? way(...args) : typeof way === "string" ? way : null) || null;
}

/**
 * What is true of the day's work, said the way people say it over a cup, in the place's
 * words (`phrases.gossip`, each a function of a name and a number or two): who pushed with
 * force, who has asked you how often, who has run the same command again and again (those
 * three the server knows: tally.js), who has been waiting for you and for how long, who has
 * been at one turn for long, whose paper is up to the monitor, who has helpers in, who
 * stands at a limit or in an error, who has cost most today, who has finished most, who
 * has had nothing to do for longest. One line when none of it is so.
 */
export function rumours(sim, now = sim.clock) {
  const lines = [];
  const say = (key, about, ...args) => {
    const text = worded(sim, key, args);
    if (text) lines.push({ text, key, about, args });
  };
  const mins = (ms) => Math.max(1, Math.round(ms / 60_000)), name = (id) => sim.people.get(id)?.name ?? null;
  const staff = [...sim.people.values()].filter((p) => !p.sub && !p.leaving), g = sim.gossip;
  if (g?.forcePush && name(g.forcePush.id)) say("forcePush", g.forcePush.id, name(g.forcePush.id), Math.max(0, Math.round((now - g.forcePush.at) / 86_400_000)));
  for (const x of g?.asks ?? []) if (name(x.id) && x.count >= 3) say("asks", x.id, name(x.id), x.count);
  for (const x of g?.again ?? []) if (name(x.id)) say("again", x.id, name(x.id), x.what, x.times, x.minutes);
  for (const p of staff) {
    const a = p.agent, since = now - (a.since ?? now);
    if (usageLimit(a)) say("limit", p.id, p.name);
    else if (a.state === "blocked" && since >= 3 * 60_000) say("waiting", p.id, p.name, mins(since));
    else if (a.state === "working" && since >= 20 * 60_000) say("long", p.id, p.name, mins(since));
    else if (a.state === "error") say("error", p.id, p.name);
    else if (a.state === "idle" && since >= 45 * 60_000) say("idle", p.id, p.name, mins(since));
    if (a.context >= 0.8) say("paper", p.id, p.name, Math.round(a.context * 100));
    let helpers = 0;
    for (const o of sim.people.values()) if (o.agent.parent === p.id && !o.leaving) helpers++;
    if (helpers >= 3) say("helpers", p.id, p.name, helpers);
  }
  const dear = staff.reduce((top, p) => ((p.agent.cost?.today ?? 0) > (top?.agent.cost?.today ?? 1) ? p : top), null);
  if (dear) say("cost", dear.id, dear.name, `$${dear.agent.cost.today.toFixed(dear.agent.cost.today < 10 ? 2 : 0)}`);
  const busy = staff.reduce((top, p) => (p.agent.turn > (top?.agent.turn ?? 2) ? p : top), null);
  if (busy) say("turns", busy.id, busy.name, busy.agent.turn);
  // Who sits on what with whom, what they call it, where they are, how long they have been here.
  const money = (sum) => `$${sum.toFixed(sum < 10 ? 2 : 0)}`, teams = new Map();
  for (const p of staff) if (p.agent.space) teams.set(p.agent.space, [...(teams.get(p.agent.space) ?? []), p]);
  for (const [project, team] of teams) if (team.length >= 2) say("same", team[0].id, team[0].name, team[1].name, project);
  for (const p of staff) {
    const a = p.agent, since = now - (a.since ?? now), age = a.created ? now - a.created : null;
    if (a.state === "working" && a.title && since >= 2 * 60_000) say("task", p.id, p.name, a.title, mins(since));
    if (a.state === "working" && a.tool) say("tool", p.id, p.name, a.tool);
    if (a.state === "working" && !a.machine) say("absent", p.id, p.name);
    if (a.machine) say("remote", p.id, p.name, a.machine);
    if (a.note) say("note", p.id, p.name);
    if (age != null && age < 20 * 60_000) say("fresh", p.id, p.name, mins(age));
    else if (age >= 3 * 3_600_000) say("veteran", p.id, p.name, Math.round(age / 3_600_000));
  }
  const paid = staff.filter((p) => p.agent.cost?.today > 0), total = paid.reduce((sum, p) => sum + p.agent.cost.today, 0);
  const cheap = paid.length >= 3 ? paid.reduce((low, p) => (p.agent.cost.today < low.agent.cost.today ? p : low)) : null;
  if (cheap && cheap !== dear) say("cheap", cheap.id, cheap.name, money(cheap.agent.cost.today));
  if (total >= 1) say("total", null, money(total));
  // The office as a whole, the boss, the weather and the hour.
  const idle = staff.filter((p) => p.agent.state === "idle").length, working = staff.filter((p) => p.agent.state === "working").length;
  if (idle >= 2 && working >= 1) say("crowd", null, idle, working);
  if (sim.tally?.waits?.longest >= 2 * 60_000) say("boss", null, mins(sim.tally.waits.longest));
  if (sim.tally?.forcePush?.days >= 1) say("streak", null, sim.tally.forcePush.days);
  if (sim.sky === "rain" || sim.sky === "snow" || sim.sky === "fog") say(sim.sky, null);
  const day = new Date(now + (sim.options.ahead?.() ?? 0)), hour = day.getHours() + day.getMinutes() / 60;
  if (hour >= 19 || hour < 5) say("late", null);
  else if (hour >= 11.25 && hour < 13) say("lunch", null);
  if (!lines.length) say("nothing", null);
  return lines;
}
