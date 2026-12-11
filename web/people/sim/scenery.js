// What the scenery shows about the agents: jackets, paper, notes, the in-tray, whose desk is
// whose, the boards, the meeting rooms' screens, the day's bill, notices, and the terminals
// that are equipment. The office is told only what has changed (`pass`), and a prop that
// fails to draw never stops the people.
import { boardColumn, byAge, gearLabel, isRunning, usageLimit } from "../facts.js";
import { children } from "./meetings.js";

/**
 * Shells and whatever else runs in a terminal. One in the same Herdr space as an agent stands
 * at that agent's desk (the agent of the same tab, if there are several); the rest are in the
 * server closet.
 */
export function equip(sim, list) {
  const staff = [...sim.people.values()].filter((p) => p.desk && !p.leaving).sort((x, y) => byAge(x.agent, y.agent));
  const gone = new Set(sim.equipment.keys());
  for (const a of list) {
    gone.delete(a.id);
    const mate = (p) => (a.spaceId ? p.agent.spaceId === a.spaceId : Boolean(a.space) && p.agent.space === a.space);
    const owner = a.machine ? null : staff.find((p) => mate(p) && a.tabId && p.agent.tabId === a.tabId) ?? staff.find(mate);
    const entry = sim.equipment.get(a.id) ?? { id: a.id };
    sim.equipment.set(a.id, Object.assign(entry, { agent: a, desk: owner?.desk.desk ?? null, label: gearLabel(a), running: isRunning(a) }));
  }
  for (const id of gone) sim.equipment.delete(id);
}

/** Passes something on to the scenery, but only when it is not what the scenery was told last (or starts out with). */
export function pass(sim, key, value, say, unsaid) {
  if ((sim.told.has(key) ? sim.told.get(key) : unsaid) === value) return;
  sim.told.set(key, value);
  try {
    say();
  } catch (err) { // a prop that fails to draw must not stop the people
    console.error(`office scenery: ${key}`, err);
  }
}

/** Everything the scenery shows about the agents: jackets, paper, notes, the in-tray, whose desk is whose, boards, screens, the day's bill, notices. */
export function reflect(sim) {
  const o = sim.office;
  const here = [...sim.people.values()].filter((p) => !p.leaving).sort((x, y) => byAge(x.agent, y.agent));
  const staff = here.filter((p) => !p.sub); // everyone who is a terminal of their own

  const owner = new Map();
  for (const p of here) if (p.desk) owner.set(p.desk.desk, p);
  const folders = staff.filter((p) => p.errand && p.errand.step !== "carry").length;
  for (const desk of o.desks) {
    const p = owner.get(desk);
    const a = p?.agent;
    // the jacket says "in today": it goes home with its owner, and after a journey it comes in on their back
    const jacket = p && !(p.hidden && p.goal?.how === "home") && !p.inbound ? p.fig.top : null;
    pass(sim, `jacket:${desk.id}`, jacket, () => o.setJacket?.(desk, jacket), null);
    const paper = Math.round(Math.min(1, Math.max(0, Number(a?.context) || 0)) * 20) / 20; // in steps: no rebuild for every token
    pass(sim, `paper:${desk.id}`, paper, () => o.setPaper?.(desk, paper), 0);
    const note = Boolean(a?.note);
    pass(sim, `note:${desk.id}`, note, () => o.setNote?.(desk, note), false);
    const tray = desk === sim.myDesk ? folders : 0;
    pass(sim, `tray:${desk.id}`, tray, () => o.setInTray?.(desk, tray), 0);
    // Whose desk it is, by the seed their face comes from: the scenery puts their one or two
    // personal things on it. They stay when the owner has gone home for the day; yours counts too.
    const whose = desk === sim.myDesk ? sim.me.fig.seed : p?.seed ?? null;
    pass(sim, `owner:${desk.id}`, whose, () => o.setDeskOwner?.(desk, whose), null);
  }

  const notes = staff.map((p) => ({ name: p.name, column: boardColumn(p.agent.state), color: p.fig.top }));
  pass(sim, "boards", JSON.stringify(notes), () => o.setBoards?.(notes));

  // A meeting room's screen shows what the group in it was called together for, and under
  // that who has a seat in the room: every helper with their task and the tool they are in.
  const slides = new Map();
  for (const p of here) {
    const room = p.meetSeat?.room, a = p.agent;
    if (!room || !(a.parent || children(sim, p))) continue;
    let slide = slides.get(room);
    if (!slide) {
      const lead = sim.people.get(a.parent)?.agent ?? a;
      slides.set(room, (slide = { title: lead.title || lead.msg || "", rows: [] }));
    }
    if (a.parent) slide.rows.push({ name: p.name, task: a.title || a.msg || "", tool: a.tool ?? null });
  }
  for (const room of sim.rooms) {
    const slide = slides.get(room), shown = slide && (slide.title || slide.rows.length) ? slide : null;
    pass(sim, `screen:${room}`, JSON.stringify(shown), () => o.setMeetingScreen?.(room, shown), "null");
  }

  // The day's bill, on the place's sign for it: a row for everybody who is a terminal of their
  // own and whose session has said what it cost, whoever has cost most today first; what the
  // sessions have cost since they began; what the day has cost, as the feed says it (those
  // who have left among it, and their share by itself), else as the rows add up; and how
  // much of the limits is used (`setUsage`).
  const today = (p) => p.agent.cost?.today ?? -1;
  const rows = staff.filter((p) => Number.isFinite(p.agent.cost?.usd))
    .sort((x, y) => today(y) - today(x) || y.agent.cost.usd - x.agent.cost.usd)
    .map((p) => ({ name: p.name, usd: p.agent.cost.usd, today: Number.isFinite(p.agent.cost.today) ? p.agent.cost.today : null }));
  const known = rows.filter((row) => row.today !== null), spent = sim.spent;
  const bill = rows.length || spent || sim.usage ? {
    rows, usd: rows.reduce((sum, row) => sum + row.usd, 0),
    today: spent ? spent.today : known.length ? known.reduce((sum, row) => sum + row.today, 0) : null,
    gone: spent ? spent.gone : null, usage: sim.usage,
  } : null;
  pass(sim, "bill", JSON.stringify(bill), () => o.setBill?.(bill), "null");

  // Employee of the month: whoever has completed the most turns. On a tie the one who has
  // been here longest keeps the frame; with nobody in, or no turn finished yet, it stays empty.
  const best = staff.reduce((top, p) => (p.agent.turn > (top?.agent.turn ?? 0) ? p : top), null);
  const star = best ? { name: best.name, turns: best.agent.turn, seed: best.seed } : null;
  pass(sim, "star", JSON.stringify(star), () => o.setEmployeeOfMonth?.(star));

  // What Hotdesk counts: on the place's posters that count, and under the team boards.
  pass(sim, "tally", JSON.stringify(sim.tally), () => o.setTally?.(sim.tally), "null");

  const shut = staff.some((p) => usageLimit(p.agent));
  pass(sim, "notice:closed", shut, () => o.setNotice?.("closed", shut));

  const away = staff.filter((p) => p.remote);
  const remote = away.map((p) => ({ id: p.id, name: p.name, state: p.agent.state, machine: p.agent.machine, seed: p.seed }));
  pass(sim, "remote", JSON.stringify(remote), () => o.setRemote?.(remote));
  for (const p of away) { // so that a tag or the camera can find their face on the screen
    const at = o.remoteAt?.(p.id);
    if (at) Object.assign(p.pos, { x: at.x, z: at.z });
  }

  const gear = [...sim.equipment.values()];
  pass(sim, "gear", gear.map((g) => `${g.id}|${g.label}|${g.running}|${g.desk?.id ?? ""}`).join("\n"), () => o.setEquipment?.(gear));
}
