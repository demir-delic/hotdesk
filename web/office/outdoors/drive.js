// Cars that drive: along a street and away, or in off it, into a bay, and out again after a
// while. A place gives each the line to keep; this draws them with the cars every place has
// (car.js) and moves them. It names no place.
//
//   const cars = driving(group, { y, plate, ground, within, edge });
//
// `group` is what they are added to, `y` the height their wheels stand on (`ground(x, z)`,
// if given, says how much higher that is at a spot: a way across a pavement), `plate` as
// car.js has it. `within: [x0, z0, x1, z1]` is for a place whose ground ends at an edge:
// of a car only what is inside is drawn (`painted({ within })`, surface.js), so one comes in
// over the edge and leaves over it; `edge(material)` is then the place's way of having a
// material that is not lit do the same (the light of the lamps, the shade under a car).
// What comes back:
//
//   cars.material        the one lit material all of them are drawn with: a place lists it
//                        among its `materials`, so that it darkens with the night as the grounds do
//   cars.add(spec)       puts one out there and returns it (`node` is what stands in the scene,
//                        `node.userData.drives` its make; `moving`: is it out and under way?).
//                        Call it while the place is built. A spec:
//                          make, colour, has    as `car(into, make, colour, has)` takes them
//                          own     instead of `make`, something a place draws itself (a bus):
//                                  { name, is: { half, wide, wheel, axles: [front, rear] } as
//                                  car.js's MAKES have them, draw(body, lamps) into two batches
//                                  (what is lit, and the light of its lamps), axle(wheels) }
//                          route   [[x, z], …] in the group's metres: the line its rear axle
//                                  keeps, with its front axle on it too. Corners are rounded
//                                  off, and it slows for them by itself. A point may have a
//                                  third part: { turn: the radius of that corner in metres (5),
//                                  v: metres a second from here on, yield: [x0, z0, x1, z1] },
//                                  the last a stretch of somebody else's road: its nose does
//                                  not pass this point while somebody is under way in there.
//                          legs    instead of `route`, for one that stops: a list of
//                                  { route } (forwards), { route, back: true } (the same line
//                                  as it would be driven forwards, gone along tail first from
//                                  its end to its start) and { stay: [least, most], yield }
//                                  (seconds it stands where it is, its lamps off; it does not
//                                  move off while somebody is under way in `yield`). Each route
//                                  begins where its rear axle then is.
//                          speed   metres a second where the route says nothing else (10)
//                          at      how many metres along its first route it is when the office
//                                  opens; null (the default) for one that turns up after `wait` seconds
//                          pause   [least, most] seconds it is away between the end of its last
//                                  leg and the start of its first: begin and end where nobody
//                                  sees it appear. Twice as long after dark.
//                          gap     metres of its first line that must be free of cars before it
//                                  sets off (45): it arrives at speed
//                          weave   metres it strays to either side of its line as it goes (0):
//                                  nobody steers dead straight
//                          sway    how much it nods on its springs (1; a bus half of that)
//                          hold    () => true while it must not set off (a bus is due in its lane)
//   cars.mind(others)    () => [{ x, z }, …]: whoever else is out there, on foot, on a bicycle
//                        or as something a place moves itself (a bus: some points along it).
//                        A car stops for whoever is in its way and gives way to them where
//                        it gives way to cars; they do not look out for it.
//   cars.busy(x0, z0, x1, z1)    is a car that is out in that stretch?
//   cars.tick(dt)        moves them
//   cars.setNight(night) 0 by day, 1 when it is dark: their lamps
//   cars.count
//
// Each is five meshes, and a draw each only while the car is in the picture: its body, the
// light of its lamps (in the scene only after dark and while it runs), two axles that turn by
// the distance covered, and the shade under it. The body nods a little on its springs. It
// takes the sun's shadows, and casts one where the sun's picture of what moves reaches
// (surface.js, MOVING). Nothing is made while they drive.
//
// How they drive. Everybody keeps to their line and looks along it as far as it takes to stop:
// for another car (so whoever comes up behind one that slows to turn off slows too, and
// follows) and for whoever is on foot. It sees where the others are, not where they are
// going: where two lines cross or share a stretch, a place has one of them give way (`yield`).
// Two that wait for each other all the same: after five seconds the one added first goes.
import * as THREE from "three";
import { Batch } from "../geo.js";
import { MOVING, painted, stirred } from "../surface.js";
import { MAKES, axle, car } from "./car.js";

/** How dark the shade under a car is by day (after dark the road is dark already). */
const SHADE = 0.55;
/** Metres a second, each second: pulling away, braking, and what a corner may ask of the tyres. */
const PULL = 1.7, BRAKE = 3.2, GRIP = 1.9;
/** Metres a second from which a car in the picture is drawn at the screen's rate, with its shadow in every frame: at thirty frames a second it would go more than a hand's width from one to the next. */
const SWIFT = 1.5;
/** Where along another car a car looks for it: its middle and towards both ends. */
const FAR = [-1, 0, 1];
/** How far apart the points of a line are kept, in metres. */
const STEP = 0.25;

/**
 * The shade under a car, `wide` by `long` (along z): a sheet that is dark under the middle of it
 * and nothing two feet past its sides. It lies on the road whatever the sky does.
 */
function shadeUnder(wide, long) {
  const at = [], dark = [];
  const ring = (grow, alpha) => { for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(sx * (wide / 2 + grow), 0, sz * (long / 2 + grow)); dark.push(0, 0, 0, alpha); } };
  ring(-0.05, 1);
  ring(0.65, 0);
  const index = [0, 2, 1, 0, 3, 2];
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; index.push(k, n, n + 4, k, n + 4, k + 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(dark, 4));
  g.setIndex(index);
  return g;
}

/**
 * A route as a line to drive: points every STEP metres with its corners rounded off, and how
 * fast each may be passed (`limit`: the route's own word, the corners, and braking in time for
 * what comes; `last` is the speed at its end). `stops` are where it gives way: { s, box }.
 */
function lineOf(route, speed, last, back = false) {
  const pts = route.map(([x, z, o = {}]) => ({ x, z, ...o }));
  const dense = [], marks = []; // marks: [metres along, the point], for what a point says from there on
  let run = 0;
  const push = (x, z) => {
    const p = dense[dense.length - 1];
    if (p) { const d = Math.hypot(x - p[0], z - p[1]); if (d < 1e-6) return; run += d; }
    dense.push([x, z]);
  };
  push(pts[0].x, pts[0].z);
  marks.push([0, pts[0]]);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    if (!c) { push(b.x, b.z); break; }
    const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z, ul = Math.hypot(ux, uz), vl = Math.hypot(vx, vz);
    const bend = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz); // how far it turns here
    if (Math.abs(bend) < 0.01) { push(b.x, b.z); marks.push([run, b]); continue; }
    const want = b.turn ?? 5, cut = Math.min(want * Math.tan(Math.abs(bend) / 2), ul * 0.5, vl * 0.5), r = cut / Math.tan(Math.abs(bend) / 2);
    const sx = b.x - (ux / ul) * cut, sz = b.z - (uz / ul) * cut, side = Math.sign(bend);
    const cx = sx - side * (uz / ul) * r, cz = sz + side * (ux / ul) * r; // the middle of the round
    push(sx, sz);
    marks.push([run, b]);
    const from = Math.atan2(sz - cz, sx - cx), n = Math.max(2, Math.ceil((Math.abs(bend) * r) / STEP));
    for (let k = 1; k <= n; k++) push(cx + Math.cos(from + (bend * k) / n) * r, cz + Math.sin(from + (bend * k) / n) * r);
  }
  // the same line again in even steps
  const count = Math.max(2, Math.round(run / STEP) + 1), ds = run / (count - 1), x = new Float32Array(count), z = new Float32Array(count);
  for (let i = 0, k = 0, done = 0; i < count; i++) {
    const s = i * ds;
    while (k < dense.length - 2 && done + Math.hypot(dense[k + 1][0] - dense[k][0], dense[k + 1][1] - dense[k][1]) < s) { done += Math.hypot(dense[k + 1][0] - dense[k][0], dense[k + 1][1] - dense[k][1]); k++; }
    const len = Math.hypot(dense[k + 1][0] - dense[k][0], dense[k + 1][1] - dense[k][1]), t = len ? Math.min(1, (s - done) / len) : 0;
    x[i] = dense[k][0] + (dense[k + 1][0] - dense[k][0]) * t;
    z[i] = dense[k][1] + (dense[k + 1][1] - dense[k][1]) * t;
  }
  const limit = new Float32Array(count), stops = [];
  let word = speed, m = 0;
  for (let i = 0; i < count; i++) {
    while (m < marks.length && marks[m][0] <= i * ds + 1e-6) {
      const p = marks[m++][1];
      if (p.v != null) word = p.v;
      if (p.yield) stops.push({ s: i * ds, box: p.yield });
    }
    limit[i] = word;
    if (i > 0 && i < count - 1) { // how sharply it turns here: the slower the sharper
      const turn = Math.abs(Math.atan2((x[i] - x[i - 1]) * (z[i + 1] - z[i]) - (z[i] - z[i - 1]) * (x[i + 1] - x[i]), (x[i] - x[i - 1]) * (x[i + 1] - x[i]) + (z[i] - z[i - 1]) * (z[i + 1] - z[i])));
      if (turn > 1e-4) limit[i] = Math.min(limit[i], Math.sqrt((GRIP * ds) / turn));
    }
  }
  // it brakes in time for what comes, and more gently for what it knows of than for a surprise; tail first, what comes is the line's start
  if (back) {
    limit[0] = 0;
    for (let i = 1; i < count; i++) limit[i] = Math.min(limit[i], Math.sqrt(limit[i - 1] ** 2 + 2 * BRAKE * 0.6 * ds));
  } else {
    if (last != null) limit[count - 1] = Math.min(limit[count - 1], last);
    for (let i = count - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * BRAKE * 0.6 * ds));
  }
  return { x, z, ds, length: run, limit, stops };
}

/** Where a line is `s` metres along, into `out` ([x, z]): past either end it runs on straight. */
function along(line, s, out) {
  const n = line.x.length, f = s / line.ds;
  const i = Math.max(0, Math.min(n - 2, Math.floor(f))), t = f - i;
  out[0] = line.x[i] + (line.x[i + 1] - line.x[i]) * t;
  out[1] = line.z[i] + (line.z[i + 1] - line.z[i]) * t;
  return out;
}

export function driving(group, { y = 0, plate = "eu", ground = null, within = null, edge = null } = {}) {
  const material = within ? painted({ within }) : painted();
  const shine = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const shade = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: SHADE, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (edge) for (const m of [shine, shade]) edge(m);
  const all = [];
  let night = 0, clock = 0, others = null;
  const rear = [0, 0], front = [0, 0], spot = [0, 0];

  /** Puts a car where it is `it.s` metres along its line. */
  const place = (it) => {
    const line = it.legs[it.leg].line;
    along(line, it.s, rear);
    along(line, it.s + it.base, front);
    const dx = front[0] - rear[0], dz = front[1] - rear[1], len = Math.hypot(dx, dz) || 1;
    it.fx = dx / len;
    it.fz = dz / len;
    const aside = it.weave ? it.weave * Math.sin(it.s * 0.06 + it.phase) : 0;
    it.x = rear[0] - it.fx * it.is.axles[1] + it.fz * aside;
    it.z = rear[1] - it.fz * it.is.axles[1] - it.fx * aside;
    it.node.position.set(it.x, y + (ground ? ground(it.x, it.z) : 0), it.z);
    it.node.rotation.y = Math.atan2(it.fx, it.fz);
    if (within) it.node.visible = it.x + it.is.half > within[0] && it.x - it.is.half < within[2] && it.z + it.is.half > within[1] && it.z - it.is.half < within[3]; // past the edge nothing of it is drawn: no draw either
  };

  /** Is the car `o` over the point (x, z) of `it`'s line, as wide as `it` is? */
  const beside = (it, o, x, z) => {
    const near = it.is.wide / 2 + 0.3 + o.is.wide / 2, far = o.is.half * 0.62;
    for (const k of FAR) if (Math.hypot(o.x + o.fx * k * far - x, o.z + o.fz * k * far - z) < near) return true;
    return false;
  };

  /** Is a car other than `it` under way (out, and not standing in a bay) in that stretch, or somebody the cars mind? */
  const under = (it, x0, z0, x1, z1) => all.some((o) => o !== it && o.moving && o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1)
    || Boolean(others?.().some((p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1));

  /** Is a car on the first `it.gap` metres of the line `it` is about to set off on? */
  const heels = (it, line) => {
    for (let d = 0; d < it.gap; d += 1.5) {
      along(line, d, spot);
      for (const o of all) if (o !== it && o.out && beside(it, o, spot[0], spot[1])) return true;
    }
    return false;
  };

  /** Sets a car off on leg `k` of its round. */
  const begin = (it, k) => {
    it.leg = k;
    const leg = it.legs[k];
    it.held = 0;
    if (leg.stay) {
      it.left = leg.stay[0] + Math.random() * (leg.stay[1] - leg.stay[0]);
      it.v = 0;
      it.lamps.visible = false;
      return;
    }
    it.s = leg.back ? leg.line.length : 0;
    it.lamps.visible = night > 0.02;
    it.node.visible = true;
    place(it);
  };

  /** How far a car may still go along its line before something is in its way: another car, somebody on foot, a road it gives way to. */
  const clear = (it, line, back, reach) => {
    const lead = back ? it.tail : it.nose, girth = it.is.wide / 2 + 0.3;
    let free = reach;
    if (!back) {
      for (const stop of line.stops) {
        const d = stop.s - (it.s + lead);
        if (d < -0.6 || d >= free) continue; // (once its nose is over the line it goes)
        const [x0, z0, x1, z1] = stop.box;
        if (under(it, x0, z0, x1, z1)) free = Math.max(0, d);
      }
    }
    const people = others ? others() : null;
    /** Is something where its leading end would be `d` metres on? */
    const taken = (d) => {
      along(line, back ? it.s - lead - d : it.s + lead + d, spot);
      for (const o of all) {
        if (o === it || !o.out || (it.push > 0 && o.held > 0 && o.index > it.index)) continue;
        if (beside(it, o, spot[0], spot[1])) return true;
      }
      if (people) for (const p of people) if (Math.hypot(p.x - spot[0], p.z - spot[1]) < girth + 0.08) return true; // (it passes somebody on a bicycle with an arm's length to spare)
      return false;
    };
    for (let d = 0; d < free; d += 0.9) {
      if (!taken(d)) continue;
      // where between the last look and this one it begins, to a hand's width: told only to the
      // step, a car that closes on another braked in jolts, one for each step it came nearer
      let lo = Math.max(0, d - 0.9), hi = d;
      for (let n = 0; n < 5 && hi > 0; n++) { const mid = (lo + hi) / 2; if (taken(mid)) hi = mid; else lo = mid; }
      free = Math.max(0, hi - 1.2);
      break;
    }
    return free;
  };

  return {
    material,
    add({ make = null, own = null, colour, has = {}, route = null, legs = null, speed = 10, at = null, wait = 0, pause = [6, 40], hold = null, gap = 45, weave = 0, sway = 1 }) {
      const is = own ? own.is : MAKES[make];
      const body = new Batch({ edge: 0 }), glow = new Batch({ edge: 0 }), wheels = new Batch({ edge: 0 });
      if (own) {
        own.draw(body, glow);
        own.axle(wheels);
      } else {
        car(body, make, colour, { plate, ...has, wheels: false });
        axle(wheels, make, { rim: has.rim });
        for (const s of [-1, 1]) { // the light of its lamps, which shows after dark
          glow.cyl("#fff2c8", s * is.eyes[0], is.eyes[1] - 0.03, is.eyes[2], 0.12, 0.06, { seg: 8, rx: Math.PI / 2 });
          glow.cyl("#ff2a1c", s * is.tails[0], is.tails[1] - 0.02, is.tails[2], 0.09, 0.04, { seg: 8, rx: Math.PI / 2 });
        }
      }
      const node = new THREE.Group(), ride = new THREE.Group();
      const shell = body.mesh(material, { cast: false }), lamps = glow.mesh(shine, { cast: false, receive: false });
      shell.layers.enable(MOVING); // the sun casts its shadow with the shadows of whatever moves (surface.js)
      ride.add(shell, lamps);
      const fore = wheels.mesh(material, { cast: false }), aft = new THREE.Mesh(fore.geometry, material), axles = [fore, aft];
      axles.forEach((mesh, n) => {
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = true;
        mesh.position.set(0, is.wheel, is.axles[n]);
      });
      const under = new THREE.Mesh(shadeUnder(is.wide, is.half * 2), shade);
      under.position.y = 0.012;
      node.add(ride, fore, aft, under);
      node.userData.drives = own ? own.name : make;
      node.visible = false;
      group.add(node);
      const round = (legs ?? [{ route }]).map((leg, k, list) => {
        if (leg.stay) return leg;
        const next = list[k + 1]; // it comes to a stop where it stays, where it turns round, and at the far end of a line gone along tail first
        return { back: Boolean(leg.back), line: lineOf(leg.route, leg.back ? Math.min(speed, 1.6) : speed, next && !next.stay && !next.back ? null : 0, Boolean(leg.back)) };
      });
      const it = {
        node, ride, axles, lamps, is, make: node.userData.drives, index: all.length, legs: round, leg: 0, s: 0, v: 0, held: 0, push: 0, left: 0, x: 0, z: 0, fx: 0, fz: 1, seen: false,
        base: is.axles[0] - is.axles[1], nose: is.half - is.axles[1], tail: is.half + is.axles[1], phase: all.length * 1.9, pause, hold, gap, weave, sway,
        away: at === null ? Math.max(wait, 0.01) : 0,
        get out() { return this.away <= 0; },
        get moving() { return this.away <= 0 && !this.legs[this.leg].stay; },
      };
      shell.onBeforeRender = (renderer, scene, camera) => { if (camera.isPerspectiveCamera) it.seen = true; };
      all.push(it);
      if (at !== null) {
        begin(it, 0);
        it.s = at;
        it.v = round[0].line.limit[Math.min(round[0].line.limit.length - 1, Math.round(at / round[0].line.ds))];
        place(it);
      }
      return it;
    },
    mind(fn) { others = fn; },
    busy: (x0, z0, x1, z1) => all.some((o) => o.out && o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1),
    get count() { return all.length; },
    setNight(value) {
      night = value;
      shine.opacity = night;
      shade.opacity = SHADE * (1 - 0.45 * night);
      for (const it of all) it.lamps.visible = night > 0.02 && it.out && !it.legs[it.leg].stay;
    },
    tick(dt) {
      clock += dt;
      let stir = false, swift = false;
      for (const it of all) {
        if (it.away > 0) {
          it.away -= dt;
          if (it.away > 0) continue;
          const first = it.legs[0].line; // not onto the heels of the one before, and not while it is told to wait
          if (it.hold?.() || heels(it, first)) { it.away = 1 + Math.random() * 3; continue; }
          begin(it, 0);
          it.v = first.limit[0]; // it comes along at speed: a place may have it begin at an edge, in sight
        }
        const leg = it.legs[it.leg];
        if (leg.stay) {
          it.left -= dt;
          if (it.left <= 0 && leg.yield && under(it, ...leg.yield)) it.left = 1 + Math.random() * 2;
          if (it.left <= 0) begin(it, it.leg + 1);
          continue;
        }
        const { line, back } = leg, i = Math.max(0, Math.min(line.limit.length - 1, Math.round(it.s / line.ds)));
        const free = clear(it, line, back, (it.v * it.v) / (2 * BRAKE) + 4);
        const may = Math.min(line.limit[i], Math.sqrt(2 * BRAKE * Math.max(0, free - 0.4)));
        it.v = may > it.v ? Math.min(may, it.v + PULL * dt) : Math.max(may, it.v - BRAKE * 1.6 * dt);
        it.push -= dt;
        if (it.v < 0.05 && free < 1) { it.held += dt; if (it.held > 5 && it.push <= 0) it.push = 4; } else if (it.push <= 0) it.held = 0;
        const step = Math.max(it.v, free > 0.5 ? 0.25 : 0) * dt; // (it creeps the last of the way to a stop it has planned)
        it.s += back ? -step : step;
        const done = back ? it.s <= 0 : it.s >= line.length;
        if (done) {
          it.s = back ? 0 : line.length;
          if (it.leg + 1 < it.legs.length) { place(it); begin(it, it.leg + 1); }
          else { // away, and back after a while: fewer are out after dark
            it.node.visible = false;
            it.away = (it.pause[0] + Math.random() * (it.pause[1] - it.pause[0])) * (1 + night);
          }
          continue;
        }
        place(it);
        if (it.seen && step > 0) { it.seen = false; stir = true; swift ||= it.v > SWIFT; }
        const spin = ((back ? -step : step) / it.is.wheel);
        for (const mesh of it.axles) mesh.rotation.x = (mesh.rotation.x + spin) % (2 * Math.PI);
        // on its springs: it nods as it goes, the less the slower
        const t = clock + it.phase, sway = it.sway * Math.min(1, it.v / 6);
        it.ride.position.y = 0.011 * sway * Math.sin(t * 5.3) * Math.sin(t * 1.7);
        it.ride.rotation.x = 0.005 * sway * Math.sin(t * 3.1);
        it.ride.rotation.z = 0.006 * sway * Math.sin(t * 2.3 + 1);
      }
      if (stir) stirred.count++; // one in the picture has moved: its shadow is due again (main.js)
      if (swift) stirred.swift = true; // and fast: in every frame, and frames at the screen's rate
    },
  };
}
