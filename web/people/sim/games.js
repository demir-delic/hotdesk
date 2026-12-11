// A game for two. What is played, and with what, is the place's (`office.games`, build.js):
// each has two places to stand at, something for each to hold, and says when each makes a
// stroke. Here two who have nothing to do are sent there together and brought back after a
// while. Each is at the game as a step of their idle plan, so whoever gets work, is asked
// something or is called into a meeting is off at once, as from any other outing; the game is
// then over, and the other goes on to the next step of their plan: back to their desk, or to
// another rest.
import { dist, rand, sitOn, standAt } from "./common.js";
import { unoccupied } from "./idle.js";

// Where the office has something two can play at (`office.games`), two who have nothing to do
// go there together now and then. Seldom enough that it is something to look up for: the
// first game is not before `first` seconds after the office has opened, the next not before
// `gap` seconds after the last one ended (`soon`, when that one never began); from then on
// every outing of somebody idle has this `chance` of being a game, and a game `lasts` this
// many seconds from when both are there, and has `over` seconds more to finish what is in the air.
export const GAME = { first: [40, 150], gap: [180, 420], soon: [30, 90], chance: 0.3, lasts: [45, 80], over: 6 };

const ANSWER_MS = 1500; // whoever is asked for a game answers this long after the question

/** True when `p` sits about with nothing to do, where somebody could ask them for a game. */
export function atEase(sim, p) {
  const step = p.idle?.steps[p.idle.i];
  return Boolean(step) && step.game == null && !p.remote && !p.hidden && !p.below && unoccupied(sim, p) && p.arrived && Boolean(p.seatedIn) && p.goalKey === step.act.key;
}

/**
 * A game, if this is the moment for one and there is somebody to play with: `p` asks whoever
 * of those sitting about is nearest. Both get it as the step their idle plan is at; `p`'s
 * steps are what comes back, the other's plan is theirs from this moment. Each takes the end
 * that makes the two ways shortest. `sure`: now, whatever the moment; `which`: at that one of the games and no other.
 */
export function invite(sim, p, now, sure = false, which = null) {
  const games = sim.office.games ?? [];
  if (!games.length || (!sure && (now < (sim.gameAt ?? Infinity) || Math.random() >= GAME.chance))) return null;
  const i = games.findIndex((game, k) => !sim.matches.has(k) && (which == null || k === which));
  if (i < 0) return null;
  let mate = null;
  for (const o of sim.people.values()) if (o !== p && atEase(sim, o) && (!mate || dist(o.at, p.at) < dist(mate.at, p.at))) mate = o;
  if (!mate) return null; // nobody goes to stand at it alone
  const game = games[i], [a, b] = game.ends;
  const players = dist(p.at, a) + dist(mate.at, b) <= dist(p.at, b) + dist(mate.at, a) ? [p, mate] : [mate, p];
  // What is said on the way, where the place has words for it: `p` asks, and a moment later the other answers.
  const words = sim.phrases.game ?? {};
  const steps = players.map((o, end) => ({ act: standAt(game.ends[end], "play"), secs: 0, stay: true, game: i, say: (o === p ? words.ask : null) ?? null }));
  const after = (o) => (o.desk ? [{ act: sitOn(o.desk, "relax"), secs: rand(25, 80) }] : []); // with no desk, whatever outing comes next
  sim.matches.set(i, { i, game, players, steps, here: [false, false], until: null, answer: words.yes ? { at: now + ANSWER_MS, say: words.yes, by: players.indexOf(mate) } : null });
  mate.idle = { steps: [steps[players.indexOf(mate)], ...after(mate)], i: 0 };
  return [steps[players.indexOf(p)], ...after(p)];
}

/**
 * Has two who have nothing to do set off for a game now, without waiting for the moment: to
 * show one, or to try one. True when two are on their way.
 */
export function playNow(sim) {
  for (const p of sim.people.values()) {
    const steps = atEase(sim, p) ? invite(sim, p, sim.clock, true) : null;
    if (!steps) continue;
    p.idle = { steps, i: 0 };
    return true;
  }
  return false;
}

/** The game `p` is at, with the thing in hand, or null. */
export function playing(sim, p) {
  for (const match of sim.matches.values()) if (match.here[match.players.indexOf(p)]) return match;
  return null;
}

/**
 * Once a frame, when everybody has decided what they want: sees to every game. One whose
 * player has something else to do, or has gone, is over at once. Whoever has got to their
 * end is handed what is held there; from when both are there its time runs; what is played
 * is told to go on, and says how far each is into a stroke. When its time is up it is told
 * so, and is over when it has finished what was in the air.
 */
export function referee(sim, dt, now) {
  for (const match of [...sim.matches.values()]) {
    const { game, players, steps, here } = match;
    const on = players.every((p, k) => sim.people.get(p.id) === p && unoccupied(sim, p) && p.idle?.steps[p.idle.i] === steps[k]);
    const last = match.until != null && now >= match.until; // time is up: what is in the air may be finished
    if (!on || (last && now >= match.until + GAME.over * 1000)) {
      callOff(sim, match, now);
      continue;
    }
    if (match.answer && now >= match.answer.at) { // asked, and a moment later answered: both say so for as long as they are on the way
      const { by, say } = match.answer;
      steps[by].say = say;
      if (!here[by]) players[by].say = say;
      match.answer = null;
    }
    players.forEach((p, k) => {
      const there = p.arrived && !p.route && p.goalKey === steps[k].act.key;
      if (there && !here[k]) {
        p.fig.hold(game.held[k]);
        p.say = null; // said on the way; now they play
      }
      here[k] = there;
    });
    if (!here[0] && !here[1]) continue;
    if (match.until == null && here[0] && here[1]) match.until = now + rand(...GAME.lasts) * 1000;
    let strokes = null;
    try {
      strokes = game.tick(dt, here, last);
    } catch (err) { // a game that fails must not stop the people
      console.error("office scenery: game", err);
    }
    if (last && !strokes) {
      callOff(sim, match, now);
      continue;
    }
    players.forEach((p, k) => {
      p.fig.swing = strokes?.[k]?.swing ?? 0;
      p.fig.side = strokes?.[k]?.side ?? 1;
    });
  }
}

/** A game is over: what was held is back where it lies, and whoever is still at it goes on to the next step of their plan. */
export function callOff(sim, match, now) {
  sim.matches.delete(match.i);
  match.players.forEach((p, k) => {
    p.fig.hold(null);
    p.fig.swing = 0;
    match.steps[k].over = true;
  });
  try {
    match.game.rest();
  } catch (err) {
    console.error("office scenery: game", err);
  }
  sim.gameAt = now + rand(...(match.until == null ? GAME.soon : GAME.gap)) * 1000;
}
