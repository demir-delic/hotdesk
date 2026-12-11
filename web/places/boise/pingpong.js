// Table tennis as it is played in the Rapids: where the ball is at every moment, and when each of
// the two makes a stroke. web/office/build.js says what the office asks of something two can
// play at (`kit.game`); the people's code sends two who have nothing to do, puts a bat into
// each one's hand and has them make the strokes this says. Nothing is made here while the
// office runs: the ball and the bats are the three meshes the table was built with.
//
// A point: whoever has the ball on their half takes it, throws it up and serves; it goes over
// the net, bounces once and is met by the other's bat, wherever that bat is at that moment, and
// so on, until after a few strokes somebody puts it into the net. Whoever stands there alone,
// because the other is still on the way, tries a stroke in the air now and then.
import * as THREE from "three";

const G = 9.81; // m/s²: the ball falls as balls do
const LEG = [0.58, 0.74]; // seconds from one stroke to the next: an easy rally
const RALLY = [4, 11]; // how many strokes cross the net before one does not
const BACK = 0.44, FORE = 0.16, AFTER = 0.3; // a stroke: the bat goes back from this long before the hit, comes forward from this long before it, and is at the ready this long after
const LEAD = 0.045; // a hand follows what it is told a frame or two late, so it is told that much early
const PAUSE = 0.5, PICK = 0.55, TOSS = 0.5, LOB = 0.22; // before a point: a breath, taking the ball, throwing it up (seconds), and how high (metres)
const CLEAR = 0.05; // a good ball clears the net by this much at least, metres
const FOREHAND = 0.62; // of all balls come to the side of the hand that holds the bat
const AIR = [1.5, 2.8]; // seconds between two strokes in the air of somebody who waits for the other
const FAULT = { fly: 0.24, drop: 0.28, hop: 0.16, roll: 0.5, lie: 0.7 }; // into the net: seconds to the tape, down onto the table, a small bounce, rolling out, lying there

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a, b, t) => a + (b - a) * t;
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
/** How far into a stroke somebody is at `x` seconds after their hit (before it, `x` is negative): -1 drawn back, 0 at the ready, 1 at the hit. */
const swing = (x) => (x < -BACK ? 0 : x < -FORE ? -smooth((x + BACK) / (BACK - FORE)) : x < 0 ? 2 * smooth((x + FORE) / FORE) - 1 : x < AFTER ? 1 - smooth(x / AFTER) : 0);

/**
 * The game at one table, as `kit.game` takes it.
 * @param at the middle of the table and the turn of its frame, `{ x, z, ry }`: it is long along that frame's z
 * @param top how high its top is  @param net how high the net stands over that  @param wide how wide it is
 * @param radius the ball's  @param blade how far the middle of a bat's blade is from where it is gripped
 * @param bats the two bats (props), the first for whoever stands at the end where z is negative
 * @param ball the ball (a prop), lying where it lies when nobody plays
 */
export function tableTennis({ at, top, net, wide, radius, blade, bats, ball }) {
  const cos = Math.cos(at.ry), sin = Math.sin(at.ry);
  const lies = ball.position.clone();
  const spot = new THREE.Vector3();
  // Everything below is in the table's frame: `u` across it, `y` up, `v` along it.
  const local = (p, out) => {
    const dx = p.x - at.x, dz = p.z - at.z;
    out.u = dx * cos - dz * sin; out.y = p.y; out.v = dx * sin + dz * cos;
    return out;
  };
  const put = (u, y, v) => ball.position.set(at.x + u * cos + v * sin, y, at.z - u * sin + v * cos);
  /** Where the middle of somebody's blade is at this moment, written into `out`. */
  const bladeOf = (k, out) => {
    bats[k].updateWorldMatrix(true, false);
    return local(spot.set(0, blade, 0).applyMatrix4(bats[k].matrixWorld), out);
  };
  const live = { u: 0, y: 0, v: 0 };
  const strokes = [{ swing: 0, side: 1 }, { swing: 0, side: 1 }];
  const hit = [NaN, NaN]; // when each makes their stroke, by `clock`
  const met = [[null, null], [null, null]]; // where each has met a ball before: on their left, on their right
  let clock = 0; // seconds since somebody got here
  let act = null; // what the ball is doing: { kind: "pick" | "toss" | "leg" | "net", k: whose doing it is, t0: since when, … }
  let left = 0; // how many more strokes of this rally cross the net

  /** The ball is taken, at `t0`, by whoever has it on their half. */
  const pick = (t0) => {
    const from = local(ball.position, { u: 0, y: 0, v: 0 });
    act = { kind: "pick", k: from.v < 0 ? 0 : 1, t0, from };
  };
  /** And thrown up, to be served when it comes down. */
  const toss = (k, t0) => {
    act = { kind: "toss", k, t0, from: bladeOf(k, { u: 0, y: 0, v: 0 }) };
    hit[k] = t0 + TOSS;
    strokes[k].side = 1;
    left = Math.round(rand(...RALLY));
  };
  /**
   * A stroke by `k` at `t0`, from where their blade is: over the net, onto the other half at `q`
   * and up to the other's bat; or, when the rally has gone on for long enough, into the net.
   */
  const leg = (k, t0) => {
    const from = bladeOf(k, { u: 0, y: 0, v: 0 }), away = k === 0 ? 1 : -1; // which way along the table the ball goes
    if (left-- <= 0) {
      act = { kind: "net", k, t0, from, u: from.u * 0.6 + rand(-0.12, 0.12), back: -away };
      return;
    }
    const r = 1 - k, side = Math.random() < FOREHAND ? 1 : -1;
    const aim = { ...(met[r][side > 0 ? 1 : 0] ?? bladeOf(r, live)) }; // where they met the last one on that side: the bat will be about there again
    const q = { u: 0, y: top + radius, v: away * rand(0.5, 1.0) };
    const reach = wide / 2 - 0.16;
    q.u = Math.max(-reach, Math.min(reach, mix(from.u, aim.u, (q.v - from.v) / (aim.v - from.v)) + rand(-0.18, 0.18)));
    const d1 = Math.hypot(q.u - from.u, q.v - from.v), d2 = Math.hypot(aim.u - q.u, aim.v - q.v);
    const T = rand(...LEG), t1 = (T * d1) / (d1 + d2);
    // It falls as fast as a ball does, or as fast as it takes to be over the net by a hand's width when it gets there.
    const over = -from.v / (q.v - from.v), tn = over * t1;
    const g = tn > 0 && tn < t1 ? Math.max(G, (2 * (top + net + radius + CLEAR - mix(from.y, q.y, over))) / (tn * (t1 - tn))) : G;
    act = { kind: "leg", k, r, side, t0, T, t1, from, q, aim, g };
    hit[r] = t0 + T;
    strokes[r].side = side;
  };

  /** Goes on to whatever comes next, as often as the time since the last frame has room for. False when it was the `last` point and that is over. */
  const advance = (last) => {
    for (let turn = 0; turn < 6; turn++) {
      const a = act, tau = clock - a.t0;
      if (a.kind === "pick") {
        if (last) return false; // nobody starts another point
        if (tau < PICK) return true;
        toss(a.k, a.t0 + PICK);
      } else if (a.kind === "toss") {
        if (tau < TOSS) return true;
        leg(a.k, a.t0 + TOSS);
      } else if (a.kind === "leg") {
        if (tau < a.T) return true;
        met[a.r][a.side > 0 ? 1 : 0] = bladeOf(a.r, { u: 0, y: 0, v: 0 });
        if (last) left = 0; // this one goes into the net
        leg(a.r, a.t0 + a.T);
      } else {
        if (tau < FAULT.fly + FAULT.drop + FAULT.hop + FAULT.roll + (last ? 0 : FAULT.lie)) return true;
        if (last) return false;
        pick(a.t0 + FAULT.fly + FAULT.drop + FAULT.hop + FAULT.roll + FAULT.lie);
      }
    }
    return true;
  };

  /** Puts the ball where it is now. */
  const place = () => {
    const a = act, tau = clock - a.t0;
    if (a.kind === "pick") { // off the table and into the hand, in a small arc
      const s = smooth(tau / PICK);
      bladeOf(a.k, live);
      put(mix(a.from.u, live.u, s), mix(a.from.y, live.y, s) + 0.1 * Math.sin(Math.PI * s), mix(a.from.v, live.v, s));
    } else if (a.kind === "toss") { // up from where the bat was, and down onto where it is
      const s = Math.max(0, tau / TOSS), w = smooth((s - 0.55) / 0.45);
      bladeOf(a.k, live);
      put(mix(a.from.u, live.u, w), mix(a.from.y, live.y, w) + 4 * LOB * s * (1 - s), mix(a.from.v, live.v, w));
    } else if (a.kind === "leg") {
      if (tau < a.t1) { // from the bat onto the other half
        const s = tau / a.t1;
        put(mix(a.from.u, a.q.u, s), mix(a.from.y, a.q.y, s) + 0.5 * a.g * tau * (a.t1 - tau), mix(a.from.v, a.q.v, s));
      } else { // and up off it to the bat that waits: towards where that was the last time, and at the end to where it is
        const t2 = a.T - a.t1, t = tau - a.t1, s = t / t2, w = smooth((s - 0.7) / 0.3);
        bladeOf(a.r, live);
        put(mix(a.q.u, mix(a.aim.u, live.u, w), s), mix(a.q.y, mix(a.aim.y, live.y, w), s) + 0.5 * G * t * (t2 - t), mix(a.q.v, mix(a.aim.v, live.v, w), s));
      }
    } else { // into the net: against the tape, down onto the table, a bounce, and it rolls out
      const rest = top + radius, tape = top + net * 0.8, near = a.back * (radius + 0.004);
      let t = tau;
      if (t < FAULT.fly) {
        const s = t / FAULT.fly;
        return put(mix(a.from.u, a.u, s), mix(a.from.y, tape, s) + 0.5 * G * t * (FAULT.fly - t), mix(a.from.v, near, s));
      }
      t -= FAULT.fly;
      if (t < FAULT.drop) {
        const s = t / FAULT.drop;
        return put(a.u, mix(tape, rest, s * s), mix(near, a.back * 0.14, s));
      }
      t -= FAULT.drop;
      if (t < FAULT.hop) {
        const s = t / FAULT.hop;
        return put(a.u, rest + 0.12 * s * (1 - s), mix(a.back * 0.14, a.back * 0.24, s));
      }
      const s = Math.min(1, (t - FAULT.hop) / FAULT.roll);
      put(a.u, rest, mix(a.back * 0.24, a.back * 0.42, 1 - (1 - s) * (1 - s)));
    }
  };

  return {
    held: bats,
    /**
     * Once a frame while somebody is here to play; `there` says which of the two have got to
     * their end. With `last`, time is up: the point that is being played is played out, with
     * the next stroke into the net, and then nothing comes back.
     */
    tick(dt, there, last = false) {
      clock += dt;
      if (there[0] && there[1]) {
        if (!act) { // the second one has come: a breath, and the ball is taken
          if (last) return null;
          hit.fill(NaN);
          pick(clock + PAUSE);
        }
        if (!advance(last)) return null;
        place();
      } else {
        if (last) return null;
        if (act) { // (one of them has gone and the game was not called off: the ball is not left in the air)
          act = null;
          ball.position.copy(lies);
          hit.fill(NaN);
        }
        for (const k of [0, 1]) { // alone at the table: a stroke in the air now and then, on one side and then the other
          if (!there[k] || clock < hit[k] + AFTER) continue;
          hit[k] = clock + rand(...AIR);
          strokes[k].side = -strokes[k].side;
        }
      }
      for (const k of [0, 1]) strokes[k].swing = there[k] ? swing(clock - hit[k] + LEAD) : 0;
      return strokes;
    },
    /** Nobody plays any more: the ball lies where it lay, and the next two start from nothing. */
    rest() {
      act = null;
      clock = 0;
      hit.fill(NaN);
      for (const sides of met) sides.fill(null);
      for (const stroke of strokes) { stroke.swing = 0; stroke.side = 1; }
      ball.position.copy(lies);
    },
  };
}
