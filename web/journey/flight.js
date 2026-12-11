// The journey from one place to another: a few seconds in the air.
//
// A small airliner with its roof cut away, the way the office's walls are cut so that rooms can
// be seen into, and in it the same people who were in the office a moment ago: figures made
// from the same seed, name and look. It climbs out of cloud, cruises, and sinks back into
// cloud, flying to the left of the picture when the journey goes west and to the right when it
// goes east. The picture at the first and at the last moment is one flat colour (`veil`), so
// whatever is shown before and after can be cut to, or dissolved into, without a jump.
//
// A flight has a scene and a camera of its own and is drawn with the page's renderer in place
// of the office. It makes no element and no renderer, changes nothing about the renderer it is
// given (it has no shadows, so the office's shadow map is left alone), and the picture at a
// time `t` depends on `t` and on nothing else: no clock, no dice.
//
//   const flight = new Flight({ from, to, passengers, look, day });
//   each frame:  const going = flight.update(dt);  flight.render(renderer, { width, height, shift, rise });
//   at the end:  flight.dispose();
//
// web/journey.html is a page to look at one.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Batch, seeded } from "../office/geo.js";
import { Figure, STATUS_COLOR } from "../people/figure.js";
import { currentLook } from "../people/looks.js";
import { painted as batched, surface } from "../office/surface.js";

// --- the aircraft, in metres. Forward is +z, as for a figure; the cabin floor is at 0. --------
const R = 1.5; // the hull is a tube of this radius,
const CY = 0.5; // with its middle this far above the cabin floor,
const CUT = 1.0; // and everything above this height cut away
const SEAT_ROW = 0.92; // from one row to the next
const SEAT_X = [0.47, 1.0]; // aisle seat and window seat, from the middle
const SEAT_H = 0.44;
const ROWS = [3, 5]; // the fewest and the most rows of four
const COCKPIT = 1.5, NOSE = 2.7, TAIL = 4.2;
const SPEED = 12; // how fast the clouds go by, m/s: slow enough to work beside
const DECK = -7; // the cloud tops, below the aircraft once it is level
const CLIMB = 9; // how far below its cruising height the flight begins and ends

const C = {
  hull: "#f4f5f3", liner: "#dfe5ea", rim: "#4d566b", floor: "#7d8aa0", aisle: "#5d6b84", accent: "#2f7f86", accentDark: "#25666c",
  seat: "#44536f", seatBack: "#3a4862", seatBase: "#2a3140", wall: "#e8ecef", unit: "#d5dade", steel: "#a9b1b9",
  dark: "#2a2d32", glass: "#2b3f66", wing: "#c3cbd2", engine: "#dfe3e6", tray: "#c9ced3", duck: "#f5c518", beak: "#e8862a",
};
const SKY = {
  haze: ["#1c2740", "#dfeaf1", "#f7d9b4"], sun: ["#a9bdf0", "#fff6ea", "#ffd3a6"], // night, day, dusk
  hemi: ["#c3cdea", "#e8eff6"], bounce: ["#5e6272", "#c4c1b8"],
};
/** What someone does in their seat, by the state of their agent. */
const SEATED = { working: ["type"], blocked: ["read"], error: ["facepalm"], done: ["done"], idle: ["relax", "sip", "shut", "think", "phone", "relax"] };

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const rad = (deg) => (deg * Math.PI) / 180;

/** Kilometres between two places on the globe, along the great circle. */
export function distance(from, to) {
  const a = Math.sin(rad(to.latitude - from.latitude) / 2) ** 2 +
    Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(rad(to.longitude - from.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}
/** -1 when the shorter way from one place to the other goes west, 1 when it goes east. */
export function heading(from, to) {
  const turn = ((to.longitude - from.longitude + 540) % 360) - 180;
  return turn < 0 ? -1 : 1;
}

/**
 * A shape of three.js's own, made ready to be merged with what a Batch makes: one colour, no
 * index, no uv, and a finish as a part of a Batch has one (geo.js): painted metal, a little
 * glossy, unless `rough` says otherwise.
 */
function tinted(geometry, color, rough = 0.45) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute("uv");
  const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3), finish = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    colors.set([c.r, c.g, c.b], i * 3);
    finish.set([rough, 0], i * 2);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("finish", new THREE.BufferAttribute(finish, 2));
  return g;
}
/**
 * A round body that lies along z, as a nose, a tail or an engine is one: a skin drawn over
 * `stations`, each { z, y, r }, a circle of radius `r` round a middle at height `y`. Everything
 * above the height `cut` is left away, and the opening is decked over at that height, in the
 * colour `deck` if one is given. The
 * normals are worked out from the shape itself, so the skin is smooth and has no seam.
 */
function body(stations, color, { x = 0, cut = Infinity, seg = 20, rough = 0.45, deck = color } = {}) {
  const pos = [], nor = [], idx = [], n = stations.length, fwd = stations[n - 1].z > stations[0].z;
  const tri = (a, b, c) => (fwd ? idx.push(a, b, c) : idx.push(a, c, b));
  const rims = [];
  stations.forEach(({ z, y, r }, i) => {
    const p = stations[Math.max(0, i - 1)], q = stations[Math.min(n - 1, i + 1)];
    const dr = (q.r - p.r) / (q.z - p.z), dy = (q.y - p.y) / (q.z - p.z); // how the circle changes along the body
    const open = cut >= y + r ? Math.PI : cut <= y - r ? 0 : Math.acos((y - cut) / r); // the angle up from the keel at which it is cut
    for (let j = 0; j <= seg; j++) {
      const a = -open + (2 * open * j) / seg, sin = Math.sin(a), cos = Math.cos(a);
      pos.push(x + r * sin, y - r * cos, z);
      const nz = cos * dy - dr, len = Math.hypot(1, nz);
      nor.push(sin / len, -cos / len, nz / len);
    }
    rims.push(open < Math.PI - 1e-6 ? [x - r * Math.sin(open), x + r * Math.sin(open), y - r * Math.cos(open), z] : null);
    if (!i) return;
    for (let j = 0; j < seg; j++) {
      const k = (i - 1) * (seg + 1) + j;
      tri(k, k + 1, k + seg + 1);
      tri(k + 1, k + seg + 2, k + seg + 1);
    }
  });
  const skin = idx.length; // the corners of the skin's triangles; the deck's come after
  for (let i = 1; i < n; i++) { // the deck over what is cut open
    const a = rims[i - 1], b = rims[i];
    if (!a && !b) continue;
    const top = (s) => s.y + s.r, k = pos.length / 3;
    const [a0, a1, ay, az] = a ?? [x, x, top(stations[i - 1]), stations[i - 1].z], [b0, b1, by, bz] = b ?? [x, x, top(stations[i]), stations[i].z];
    pos.push(a0, ay, az, a1, ay, az, b0, by, bz, b1, by, bz);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    tri(k, k + 2, k + 1);
    tri(k + 1, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  const out = tinted(g, color, rough), tone = new THREE.Color(deck);
  for (let i = skin; i < idx.length; i++) out.attributes.color.setXYZ(i, tone.r, tone.g, tone.b);
  return out;
}
/** How thick half of a wing's section is at each share of its chord, from the trailing edge round the leading edge and back (the section of NACA's four-digit series, closed at the back). */
const SECTION = [1, 0.65, 0.4, 0.2, 0.08, 0.02, 0, 0.02, 0.08, 0.2, 0.4, 0.65, 1].map((u, k) => [u, (k < 6 ? 5 : -5) * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4)]);
/**
 * A wing, a fin or a tailplane: a skin drawn over `sections`, each { at, chord, thick, up }: the
 * point `at` of its leading edge, how far it reaches aft of that, how thick it is at its
 * thickest, and the direction `up` in which it is thick ([0, 1, 0] unless given). Round at the
 * front, sharp at the back, closed at its last section and open at its first, which belongs
 * inside whatever it is fixed to.
 */
function foil(sections, color, rough = 0.45) {
  const pos = [], idx = [], m = SECTION.length;
  const ring = ({ at, chord, thick, up = [0, 1, 0] }) => {
    for (const [u, half] of SECTION) pos.push(at[0] + up[0] * half * thick, at[1] + up[1] * half * thick, at[2] - u * chord + up[2] * half * thick);
  };
  sections.forEach((section, i) => {
    ring(section);
    if (!i) return;
    for (let j = 0; j < m - 1; j++) {
      const k = (i - 1) * m + j;
      idx.push(k, k + 1, k + m, k + 1, k + m + 1, k + m);
    }
  });
  const end = pos.length / 3;
  ring(sections[sections.length - 1]); // the end, with points of its own: it is flat
  for (let j = 0; j < 6; j++) idx.push(end + j, end + m - 1 - j, end + j + 1, end + j + 1, end + m - 1 - j, end + m - 2 - j);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return tinted(g, color, rough);
}
/** Part of a tube that lies along z: from `z0` to `z1`, round the bottom from height `y0` to height `y1` on the side `side` (1 left, -1 right, 0 both, joined underneath). */
function tube(radius, z0, z1, y0, y1, side, color) {
  const at = (y) => Math.acos(Math.max(-1, Math.min(1, (CY - y) / radius))); // the angle up from the keel at which the tube is that high
  const from = side ? at(y0) : -at(y1), sweep = side ? at(y1) - at(y0) : 2 * at(y1);
  const g = new THREE.CylinderGeometry(radius, radius, z1 - z0, Math.max(3, Math.round(sweep * 9)), 1, true, side < 0 ? -from - sweep : from, sweep);
  g.rotateX(Math.PI / 2).translate(0, CY, (z0 + z1) / 2);
  return tinted(g, color);
}
/** A strip of the hull's side with a picture on it: `len` metres along the hull from `z`, reading from left to right for whoever looks at that side. */
function label(side, z, len, y0, y1, radius) {
  const steps = 5, pos = [], uv = [], idx = [];
  const a0 = Math.acos((CY - y0) / radius), a1 = Math.acos((CY - y1) / radius);
  for (let j = 0; j <= steps; j++) {
    const a = a0 + ((a1 - a0) * j) / steps;
    for (const u of [0, 1]) {
      pos.push(side * radius * Math.sin(a), CY - radius * Math.cos(a), z - side * u * len); // the left side is read towards the tail, the right towards the nose
      uv.push(u, j / steps);
    }
    if (j) idx.push(j * 2 - 2, j * 2 - 1, j * 2, j * 2 - 1, j * 2 + 1, j * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Words as a picture with nothing behind them. */
function lettering(text, w, h, color, font) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + h * 0.04, w * 0.96);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class Flight {
  #scene = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(30, 1, 1, 900);
  #owned = []; // every geometry, material and texture made here
  #figures = [];
  #plane = new THREE.Group();
  #parts = {};
  #day;
  #cloud;
  #length = 0;
  #now = {};

  /**
   * @param from, to  the facts of two places: { title, latitude, longitude }
   * @param passengers  everybody who travels, as [{ name, seed, state, you?, visitor? }]: `seed` and `name` as the office's
   *   figure of them has them, `state` their agent's; whoever is `you` flies the plane, a `visitor` is somebody's helper and is drawn as one
   * @param look  the look people are drawn in (the one in use, unless given)
   * @param day  how light it is at each end, 0 (night) to 1 (day): { from, to }; day at both, unless given
   * @param seconds  how long the flight lasts
   * @param cloud  false for a flight that is in clear air from its first moment to its last: the office cuts to it and from it,
   *   with no blank screen before and after
   */
  constructor({ from, to, passengers = [], look = currentLook(), day = null, seconds = 5, cloud = true } = {}) {
    this.seconds = seconds;
    this.#cloud = cloud;
    this.t = 0;
    /** -1: it flies to the left of the picture (west), 1: to the right (east). */
    this.heading = heading(from, to);
    this.#day = { from: clamp(day?.from ?? 1), to: clamp(day?.to ?? 1) };

    const cabin = passengers.filter((p) => !p.you), pilot = passengers.find((p) => p.you) ?? null;
    const rows = Math.min(ROWS[1], Math.max(ROWS[0], Math.ceil(cabin.length / 4)));
    const seated = cabin.slice(0, rows * 4);
    const km = distance(from, to), more = cabin.length - seated.length;
    /** What to say about it: the route, and the distance (with how many found no seat in the picture). */
    this.caption = {
      title: `${from.title} → ${to.title}`,
      detail: `${(km >= 1000 ? Math.round(km / 10) * 10 : Math.round(km)).toLocaleString("en-US")} km${more > 0 ? ` · ${more} more in the back` : ""}`,
      km: Math.round(km), aboard: passengers.length, seated: seated.length + (pilot ? 1 : 0),
    };

    this.#build(rows, seated, pilot, look);
    this.#sky();
    this.#scene.add(this.#plane);
    this.seek(0);
  }

  /**
   * The colour of the cloud and the haze at this moment, as "#rrggbb". At the first and at the
   * last moment of the flight the whole picture is this colour and nothing else (the two differ
   * when it is day at one end and night at the other), so a cover of this colour can be laid
   * over the page before the flight and taken off after it.
   */
  get veil() {
    return `#${this.#scene.background.getHexString()}`;
  }
  /** True once the flight is over. */
  get over() {
    return this.t >= this.seconds;
  }
  /**
   * Where the flight is at this moment, in numbers, for whoever measures it: how much of the
   * picture is cloud (`veil`, 0 to 1), how far below its cruising height the aircraft is and
   * how its nose points (`height` in metres, `pitch` in radians, up is positive), where the
   * trolley is along the aisle (0 forward, 1 aft), how far the clouds have gone by (metres), how
   * light it is (0 night to 1 day), whether the seat-belt sign is on, and where the camera is.
   */
  get state() {
    return { ...this.#now, camera: this.#camera.position.toArray().map((n) => Math.round(n * 1000) / 1000) };
  }
  /** What a frame costs and holds: for whoever measures. */
  get stats() {
    let meshes = 0, triangles = 0;
    this.#scene.traverseVisible((node) => {
      if (!node.isMesh) return;
      meshes++;
      triangles += (node.geometry.index ?? node.geometry.attributes.position).count / 3;
    });
    return { meshes, triangles: Math.round(triangles), figures: this.#figures.length };
  }

  /** Moves the flight on by `dt` seconds. False once it is over. */
  update(dt) {
    this.t = Math.min(this.seconds, this.t + Math.max(0, dt));
    for (const fig of this.#figures) fig.update(dt, this.t);
    this.#pose();
    return !this.over;
  }
  /** Puts the flight at `t` seconds, everybody in it posed for that moment with nothing eased: for a still, or a test. */
  seek(t) {
    this.t = Math.min(this.seconds, Math.max(0, t));
    for (const fig of this.#figures) fig.settle(this.t);
    this.#pose();
  }
  /** Ends it: the next `update` says it is over. */
  skip() {
    this.t = this.seconds;
    this.#pose();
  }

  /**
   * Draws this moment. `width` and `height` are the picture's size in CSS px; `shift` is how
   * far it is moved to the left because something covers the right of the window (the card),
   * `rise` how far up because something covers the bottom of what is left (the roster).
   */
  render(renderer, { width = renderer.domElement.clientWidth, height = renderer.domElement.clientHeight, shift = 0, rise = 0 } = {}) {
    const camera = this.#camera, u = this.t / this.seconds;
    camera.aspect = width / height;
    if (shift || rise) camera.setViewOffset(width, height, Math.round(shift), Math.round(rise), width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // Far enough back for the whole aircraft to fit across what is left of the window, and the cabin from top to bottom.
    const tan = Math.tan(rad(camera.fov / 2)), clear = Math.max(0.25, (width - 2 * shift) / width);
    const back = Math.max((this.#length * 1.16) / 2 / (tan * camera.aspect * clear), 9.4 / 2 / tan);
    const round = -0.45 + 0.95 * ease(u), down = 0.9; // from behind the wing round to ahead of it, looking down into the cabin
    const target = this.#plane.position;
    camera.position.set(
      target.x + back * Math.sin(down) * Math.sin(round) * this.heading,
      target.y + 0.5 + back * Math.cos(down),
      target.z + back * Math.sin(down) * Math.cos(round),
    );
    camera.lookAt(target.x, target.y + 0.5, target.z);
    renderer.render(this.#scene, camera);
  }

  /** Frees everything the flight made. */
  dispose() {
    for (const fig of this.#figures) fig.dispose();
    for (const thing of this.#owned) thing.dispose();
    this.#figures = [];
    this.#owned = [];
    this.#scene.clear();
  }

  // --- the moment ------------------------------------------------------------------------------
  #pose() {
    const t = this.t, u = t / this.seconds, parts = this.#parts, plane = this.#plane;
    // In cloud at both ends: the nearer to an end, the more of the picture is that one colour.
    const veil = this.#cloud ? Math.max(1 - ease(u / 0.15), ease((u - 0.85) / 0.15)) : 0;
    const up = clamp(1 - u / 0.36), sink = clamp((u - 0.64) / 0.36); // climbing out, coming down
    plane.position.y = -CLIMB * (up * up + sink * sink) + 0.07 * Math.sin(t * 3.1);
    plane.rotation.set(0, (this.heading * Math.PI) / 2, 0);
    plane.rotateX(-(0.2 * up - 0.13 * sink)); // nose up, then nose down
    plane.rotateZ(0.02 * Math.sin(t * 1.9 + 1));

    // The clouds go by, tail-wards; two lengths of the same deck, one after the other.
    const run = (t * SPEED) % parts.period;
    parts.clouds[0].position.x = -this.heading * run;
    parts.clouds[1].position.x = -this.heading * (run - parts.period);
    // The trolley rolls aft while the nose is up and comes back when it goes down.
    parts.trolley.position.z = parts.aisle[0] + (parts.aisle[1] - parts.aisle[0]) * (ease((u - 0.04) / 0.3) - ease((u - 0.68) / 0.28));
    parts.belts.visible = u < 0.38 || u > 0.62; // the sign is on for the climb and the descent
    parts.strobe.visible = t % 1.1 < 0.09;

    // The light, from how light it is where the flight begins to how light it is where it ends.
    const { from, to } = this.#day;
    const day = from + (to - from) * ease((u - 0.15) / 0.7);
    const dusk = 4 * day * (1 - day) * Math.abs(to - from); // on the way from day into night, or back
    const mix = (out, [night, noon, gold], share) => out.set(night).lerp(TMP.set(noon), day).lerp(TMP.set(gold), dusk * share);
    const haze = mix(this.#scene.background, SKY.haze, 0.7);
    this.#scene.fog.color.copy(haze);
    this.#scene.fog.near = 0.05 + (60 - 0.05) * (1 - veil) ** 2;
    this.#scene.fog.far = 0.1 + (330 - 0.1) * (1 - veil) ** 1.5;
    parts.hemi.color.set(SKY.hemi[0]).lerp(TMP.set(SKY.hemi[1]), day);
    parts.hemi.groundColor.set(SKY.bounce[0]).lerp(TMP.set(SKY.bounce[1]), day);
    parts.hemi.intensity = 1.25 + 1.35 * day;
    mix(parts.sun.color, SKY.sun, 0.8);
    parts.sun.intensity = 0.5 + 2.1 * day; // the same lamp is the moon
    parts.lamp.intensity = 14 * (1 - day) ** 1.5; // the cabin's own light, after dark
    parts.windows.opacity = 0.9 * (1 - day);
    parts.windows.visible = day < 0.97;
    this.#now = {
      u, veil, height: plane.position.y, pitch: 0.2 * up - 0.13 * sink, clouds: t * SPEED, day, belts: parts.belts.visible,
      trolley: (parts.trolley.position.z - parts.aisle[0]) / (parts.aisle[1] - parts.aisle[0]),
    };
  }

  // --- the sky and the clouds ------------------------------------------------------------------------
  #sky() {
    const scene = this.#scene, parts = this.#parts, own = (thing) => { this.#owned.push(thing); return thing; };
    scene.background = new THREE.Color();
    scene.fog = new THREE.Fog("#ffffff", 60, 330);
    // The camera looks down into the cabin, so the sky itself is never in the picture: what says
    // the hour is the light, and the haze that things far away fade into.
    parts.hemi = new THREE.HemisphereLight();
    parts.sun = new THREE.DirectionalLight();
    parts.sun.position.set(0.35 * this.heading, 0.8, 0.5); // from ahead and above, on the side that is seen
    scene.add(parts.hemi, parts.sun);

    // A broken deck of cloud below, as wide as can be seen and one `period` long, drawn twice end to end.
    const deck = new Batch(), dice = seeded("cloud deck"), period = (parts.period = 150);
    for (let i = 0; i < 78; i++) { // each cloud a heap of a few puffs
      const cx = dice() * period, cz = dice.range(-78, 24), big = dice.range(0.7, 1.3);
      for (let k = 0, n = 3 + Math.floor(dice() * 3); k < n; k++) {
        const r = dice.range(2.2, 4.6) * big, x = cx + dice.range(-6, 6) * big, z = cz + dice.range(-4, 4) * big;
        const y = DECK - r * 0.55 - dice.range(0, 1.6);
        const tone = dice.pick(["#ffffff", "#f8fafb", "#f1f4f7"]);
        deck.ball(tone, x, y, z, r, 0.55);
        if (x < 8) deck.ball(tone, x + period, y, z, r, 0.55); // what hangs over one end of the deck is there at the other
        else if (x > period - 8) deck.ball(tone, x - period, y, z, r, 0.55);
      }
    }
    const material = own(batched());
    const first = deck.mesh(material, { cast: false, receive: false });
    own(first.geometry);
    const second = new THREE.Mesh(first.geometry, material);
    for (const mesh of (parts.clouds = [first, second])) {
      mesh.matrixAutoUpdate = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    // and far under the gaps in it, whatever the flight is over: blue by day, from up here
    const under = new THREE.Mesh(own(new THREE.PlaneGeometry(1400, 700).rotateX(-Math.PI / 2)), own(surface({ color: "#7ea6cb" })));
    under.position.set(0, DECK - 26, -120);
    scene.add(under);
  }

  // --- the aircraft and who is in it ----------------------------------------------------------------
  #build(rows, seated, pilot, look) {
    const plane = this.#plane, parts = this.#parts, own = (thing) => { this.#owned.push(thing); return thing; };
    const cabin = rows * SEAT_ROW + 1.65;
    this.#length = TAIL + cabin + COCKPIT + NOSE;
    // The aft wall, the cockpit's wall, and where the nose begins: the middle of the aircraft's length is 0, where the camera looks.
    const zA = TAIL - this.#length / 2, zF = zA + cabin, zC = zF + COCKPIT;
    const b = new Batch(), lights = new Batch(), belts = new Batch(), strobe = new Batch(), screen = new Batch(), panes = new Batch();
    const shapes = []; // what a Batch cannot make: the round parts of the hull

    // The hull, open at the top from the aft wall to the nose; a liner inside it; the floor.
    shapes.push(tube(R, zA, zC, -9, CUT, 0, C.hull), tube(R - 0.05, zA, zC, -9, CUT, 0, C.liner));
    for (const s of [-1, 1]) {
      shapes.push(tube(R + 0.012, zA, zC, -0.14, 0.08, s, C.accent)); // the stripe along each side
      b.box(C.rim, s * 1.39, CUT, (zA + zC) / 2, 0.09, 0.03, zC - zA); // the cut edge, slate like the tops of the office's walls
    }
    b.box(C.floor, 0, -0.04, (zA + zC) / 2, 2.72, 0.04, zC - zA);
    b.box(C.aisle, 0, -0.035, (zA + zF) / 2, 0.5, 0.04, zF - zA);
    // The nose: it narrows to a point that lies below the middle of the hull, as an airliner's
    // does, so its top falls away steeply and its belly rises gently. Where it stands above the
    // cut it is decked over; the tip is below the cut and whole.
    const nose = [];
    for (let k = 0; k <= 11; k++) {
      const s = Math.sin((k / 11) * (Math.PI / 2)); // closer together towards the tip, where it curves most
      nose.push({ z: zC + s * NOSE, y: CY - 0.5 * s ** 1.7, r: k === 11 ? 0 : R * (1 - s ** 1.9) ** 0.62 });
    }
    shapes.push(body(nose, C.hull, { cut: CUT, seg: 26, deck: C.liner }));
    const shieldY = CUT - 0.1;
    // The tail is whole. Its belly sweeps up to the tip while its top stays nearly level, and the
    // tip is the outlet of the small engine every airliner has there. The aft wall closes it towards the cabin.
    const tailAt = (s) => { const r = R * (1 - 0.86 * s ** 1.6); return { z: zA - s * TAIL, y: CY + 0.8 * (R - r), r }; };
    const tail = Array.from({ length: 10 }, (_, k) => tailAt(k / 9)), tip = tail[9];
    shapes.push(body(tail, C.hull, { seg: 26 }));
    shapes.push(tinted(new THREE.CircleGeometry(tip.r - 0.03, 14).translate(0, tip.y, tip.z - 0.004), C.dark, 0.8), tinted(new THREE.CircleGeometry(R - 0.02, 26).translate(0, CY, zA + 0.01), C.wall));
    b.box(C.unit, 0, 0, zA + 0.03, 0.56, 1.38, 0.03); // the door in it,
    lights.box("#ff5a4f", 0.2, 1.0, zA + 0.05, 0.035, 0.035, 0.01); // which is occupied
    b.box(C.dark, 0, 1.5, zA + 0.03, 0.56, 0.2, 0.02);
    belts.box("#ffb14a", 0, 1.52, zA + 0.045, 0.5, 0.16, 0.01);

    // Fin and tailplanes, wings, engines. Whatever is fixed to something else begins inside it:
    // a wing under the cabin floor, well inside the hull, the fin and the tailplanes in the tail.
    // Each is wide where it begins and narrow at its end, with its leading edge swept back.
    const fin = { y: 1.55, top: 3.95, z: zA - 0.75, chord: 2.8, back: 1.9, end: 1.1 }; // where it begins and ends, and how far aft its top is
    shapes.push(foil([
      { at: [0, fin.y, fin.z], chord: fin.chord, thick: 0.24, up: [1, 0, 0] },
      { at: [0, fin.top, fin.z - fin.back], chord: fin.end, thick: 0.11, up: [1, 0, 0] },
    ], C.accent));
    const wingZ = (zA + zF) / 2 + 0.2;
    // A wing, by its leading edge: where it begins, where its trailing edge stops running straight across, and its tip.
    const wing = { x: 0.4, y: -0.58, z: wingZ + 1.75, chord: 3.0, thick: 0.36, kink: { x: 2.7, y: 0.2, z: -0.98, chord: 2.02, thick: 0.22 }, tip: { x: 7.0, y: 0.57, z: -2.8, chord: 0.95, thick: 0.1 } };
    const engine = { x: 3.3, y: -1.2, z: wing.z - 1.23 + 1.3 }; // the middle of an engine's mouth
    for (const s of [-1, 1]) {
      shapes.push(foil([ // a tailplane, out of the tail's side
        { at: [s * 0.15, 1.3, zA - 2.3], chord: 1.6, thick: 0.16 },
        { at: [s * 3.3, 1.6, zA - 4.05], chord: 0.65, thick: 0.07 },
      ], C.wing));
      const { kink, tip: end } = wing, endAt = [s * end.x, wing.y + end.y, wing.z + end.z];
      shapes.push(foil([
        { at: [s * wing.x, wing.y, wing.z], chord: wing.chord, thick: wing.thick },
        { at: [s * kink.x, wing.y + kink.y, wing.z + kink.z], chord: kink.chord, thick: kink.thick },
        { at: endAt, chord: end.chord, thick: end.thick },
      ], C.wing));
      // The wing's end turns up into a winglet: three more sections, each leaning further.
      const winglet = [{ at: endAt, chord: end.chord, thick: end.thick }];
      for (const [lean, far, back, chord] of [[0.45, 0.22, 0.1, 0.84], [1.0, 0.3, 0.3, 0.66], [1.3, 0.75, 0.62, 0.34]]) {
        const from = winglet[winglet.length - 1].at;
        winglet.push({ at: [from[0] + s * far * Math.cos(lean), from[1] + far * Math.sin(lean), from[2] - back], chord, thick: 0.08, up: [-s * Math.sin(lean), Math.cos(lean), 0] });
      }
      shapes.push(foil(winglet, C.accent, 0.6));
      lights.box(s > 0 ? "#ff4a3f" : "#3fe07a", s * (end.x - 0.12), endAt[1] - 0.02, endAt[2] - 0.1, 0.16, 0.07, 0.12); // in each wing's tip: red to port, green to starboard
      // An engine under each wing, ahead of it, on a pylon that begins in the wing and ends in the engine.
      const ex = s * engine.x, at = (z, r, y = engine.y) => ({ z: engine.z + z, y, r });
      shapes.push(foil([ // from inside the engine, up and aft, into the wing
        { at: [ex, engine.y + 0.42, engine.z - 0.3], chord: 1.55, thick: 0.15, up: [1, 0, 0] },
        { at: [ex, wing.y + 0.2, engine.z - 1.5], chord: 1.1, thick: 0.13, up: [1, 0, 0] },
      ], C.wing));
      shapes.push(body([at(0, 0.39), at(-0.03, 0.43), at(-0.13, 0.465)], C.steel, { x: ex, seg: 16, rough: 0.3 })); // the lip of its mouth
      shapes.push(body([at(-0.13, 0.465), at(-0.6, 0.5), at(-1.2, 0.47), at(-1.7, 0.37)], C.engine, { x: ex, seg: 16 }));
      shapes.push(tinted(new THREE.CircleGeometry(0.4, 16).translate(ex, engine.y, engine.z - 0.1), C.dark, 0.8)); // the fan, and its spinner
      shapes.push(body([at(-0.1, 0.14), at(0, 0.09), at(0.08, 0)], C.steel, { x: ex, seg: 10 }));
      shapes.push(tinted(new THREE.CircleGeometry(0.37, 16).translate(ex, engine.y, engine.z - 1.69), C.dark, 0.8));
      shapes.push(body([at(-1.6, 0.27), at(-2.0, 0.2), at(-2.3, 0)], C.steel, { x: ex, seg: 12 })); // what the hot air leaves round
    }
    strobe.ball("#ffffff", 0, fin.top + 0.02, fin.z - fin.back - 0.75, 0.08); // on top of the fin

    // The cabin: a wall towards the cockpit with the way through, rows of four, a galley aft.
    for (const s of [-1, 1]) {
      b.box(C.wall, s * 0.82, 0, zF, 1.04, CUT, 0.06);
      b.box(C.rim, s * 0.82, CUT, zF, 1.04, 0.03, 0.08);
      b.box(C.unit, s * 0.86, 0, zA + 0.36, 0.94, 0.92, 0.6);
      b.box(C.dark, s * 0.86, 0.92, zA + 0.36, 0.96, 0.03, 0.62);
      for (let k = 0; k < 3; k++) b.cyl(k === 1 ? "#c98a4b" : "#fafaf7", s * (0.62 + k * 0.18), 0.95, zA + 0.36, 0.05, 0.13 + 0.03 * k, { seg: 8 });
    }
    b.box(C.dark, 0.82, 0.62, zF - 0.035, 0.36, 0.17, 0.012);
    belts.box("#ffb14a", 0.82, 0.635, zF - 0.045, 0.32, 0.14, 0.01);
    const seat = (x, z) => {
      b.box(C.seatBase, x, 0, z, 0.34, 0.3, 0.36);
      b.box(C.seat, x, 0.3, z + 0.02, 0.46, SEAT_H - 0.3, 0.46);
      b.box(C.seatBack, x, SEAT_H - 0.02, z - 0.27, 0.46, 0.7, 0.09, 0, -0.1);
    };
    const near = this.heading < 0 ? 1 : -1; // the side of the cabin that is turned to the picture
    const places = []; // the far side first, where nobody is hidden by the wall
    for (let r = 0; r < rows; r++) {
      const z = zF - 0.78 - r * SEAT_ROW;
      for (const x of [-near * SEAT_X[1], -near * SEAT_X[0], near * SEAT_X[0], near * SEAT_X[1]]) {
        seat(x, z);
        places.push({ x, z });
      }
      for (const s of [-1, 1]) { // a window beside every row, lit from inside after dark
        b.box(C.glass, s * 1.49, 0.62, z + 0.1, 0.03, 0.26, 0.34, 0, 0, s * 0.16);
        panes.box("#ffd9a0", s * 1.506, 0.63, z + 0.1, 0.012, 0.24, 0.32, 0, 0, s * 0.16);
      }
    }
    const dice = seeded(`flight:${seated.map((p) => p.seed).join(",")}`);
    const figure = (who, x, z, pose, opts) => {
      const fig = new Figure(who.seed, { look, name: who.name ?? null, ...opts });
      fig.root.position.set(x, 0, z);
      fig.seatHeight = SEAT_H;
      fig.setPose(pose);
      fig.ring.visible = false; // the floor here is the cabin's: their state is the light on their headrest
      fig.blob.visible = false;
      plane.add(fig.root);
      this.#figures.push(fig);
      return fig;
    };
    seated.forEach((who, k) => {
      const { x, z } = places[k], pose = dice.pick(SEATED[who.state] ?? SEATED.idle);
      figure(who, x, z, pose, { visitor: Boolean(who.visitor) });
      lights.box(STATUS_COLOR[who.state] ?? STATUS_COLOR.idle, x, SEAT_H + 0.685, z - 0.31, 0.34, 0.035, 0.11);
      if (pose !== "type") return;
      b.box(C.tray, x, 0.69, z + 0.42, 0.42, 0.02, 0.24); // whoever is working has the table down and the laptop open
      b.box(C.dark, x, 0.71, z + 0.41, 0.3, 0.014, 0.2);
      b.box(C.dark, x, 0.722, z + 0.535, 0.3, 0.2, 0.012, 0, 0.25);
      lights.box("#bfe4ff", x, 0.735, z + 0.527, 0.27, 0.17, 0.004, 0, 0.25);
    });

    // The cockpit: two seats, the panel, the windscreen standing above the cut, and the duck.
    for (const s of [-1, 1]) {
      seat(s * 0.5, zF + 0.5);
      b.box(C.dark, s * 0.5, 0.5, zC - 0.42, 0.24, 0.16, 0.05); // a yoke each
      b.box(C.dark, s * 0.5, 0.3, zC - 0.36, 0.04, 0.26, 0.04);
      screen.box("#bcd6e6", s * 1.07, shieldY, zC - 0.17, 0.95, 0.62, 0.03, s * 0.8, -0.45);
      b.box(C.rim, s * 0.98, shieldY + 0.585, zC - 0.265, 0.97, 0.04, 0.05, s * 0.8);
    }
    screen.box("#bcd6e6", 0, shieldY, zC + 0.16, 1.5, 0.62, 0.03, 0, -0.45);
    b.box(C.rim, 0, shieldY + 0.6, zC + 0.02, 1.52, 0.04, 0.05);
    b.box(C.dark, 0, 0.5, zC - 0.2, 2.5, 0.4, 0.22);
    for (const [x, tone] of [[-0.85, "#62e07a"], [-0.5, "#bfe4ff"], [-0.15, "#ffcf6b"], [0.2, "#bfe4ff"], [0.55, "#62e07a"], [0.9, "#bfe4ff"]]) {
      lights.box(tone, x, 0.66, zC - 0.315, 0.24, 0.17, 0.006);
    }
    if (pilot) figure(pilot, 0.5, zF + 0.5, "type", { you: true });
    b.in(-0.5, zC - 0.2, 0, (d) => { // on top of the panel in the co-pilot's place, looking where it is going
      d.ball(C.duck, 0, 0.985, 0, 0.115, 0.8);
      d.ball(C.duck, 0, 1.115, 0.05, 0.075);
      d.box(C.beak, 0, 1.09, 0.12, 0.05, 0.025, 0.05);
      d.box(C.duck, 0, 1.0, -0.11, 0.07, 0.05, 0.05, 0, 0.6);
    });

    // One mesh for everything lit, one for the lights; the glass and the lit windows apart.
    const lit = own(batched({ side: THREE.DoubleSide }));
    const basic = own(new THREE.MeshBasicMaterial({ vertexColors: true }));
    const boxes = b.mesh(lit, { cast: false, receive: false });
    const whole = own(mergeGeometries([boxes.geometry, ...shapes]));
    boxes.geometry.dispose();
    for (const g of shapes) g.dispose();
    plane.add(new THREE.Mesh(whole, lit));
    const add = (batch, material, order = 0) => {
      const mesh = batch.mesh(material, { cast: false, receive: false });
      own(mesh.geometry);
      mesh.renderOrder = order;
      plane.add(mesh);
      return mesh;
    };
    add(lights, basic);
    parts.belts = add(belts, basic);
    parts.strobe = add(strobe, own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    parts.windows = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false }));
    add(panes, parts.windows, 1); // the windows, lit from inside after dark
    add(screen, own(batched({ transparent: true, opacity: 0.32, depthWrite: false })), 2);

    // The trolley that nobody is holding on to.
    const cart = new Batch();
    cart.box(C.steel, 0, 0.06, 0, 0.3, 0.86, 0.62);
    cart.box(C.dark, 0, 0.92, 0, 0.32, 0.03, 0.64);
    for (const [x, z] of [[-0.11, -0.26], [0.11, -0.26], [-0.11, 0.26], [0.11, 0.26]]) cart.cyl(C.dark, x, 0, z, 0.035, 0.06, { seg: 6 });
    for (const [x, z, tone, h] of [[-0.07, -0.18, "#fafaf7", 0.13], [0.07, -0.16, "#c98a4b", 0.16], [-0.06, 0.02, "#3f8fd0", 0.19], [0.07, 0.05, "#fafaf7", 0.13], [0, 0.22, "#e2574c", 0.17]]) {
      cart.cyl(tone, x, 0.95, z, 0.04, h, { seg: 8 });
    }
    parts.trolley = add(cart, lit);
    parts.trolley.matrixAutoUpdate = true;
    parts.aisle = [zF - 0.55, zA + 0.5];

    // What it is called, on both sides and on the fin, and the cabin's own light.
    const name = own(lettering("CLAUDE NINE", 2048, 256, C.accentDark, "italic 800 208px 'Helvetica Neue', Helvetica, Arial, sans-serif"));
    const mark = own(lettering("D-BUGG", 512, 128, "#ffffff", "700 96px 'Helvetica Neue', Helvetica, Arial, sans-serif"));
    const painted = (map) => own(surface({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const nameMaterial = painted(name), markMaterial = painted(mark);
    for (const s of [-1, 1]) {
      const len = Math.min(3.3, cabin - 1.2);
      plane.add(new THREE.Mesh(own(label(s, s > 0 ? zF - 0.25 : zF - 0.25 - len, len, 0.15, 0.56, R + 0.014)), nameMaterial));
      const tag = new THREE.Mesh(own(new THREE.PlaneGeometry(1.25, 0.31)), markMaterial);
      tag.position.set(s * 0.105, fin.y + 1.15, fin.z - 1.95); // just clear of the fin where it is thickest
      tag.rotation.y = (s * Math.PI) / 2;
      plane.add(tag);
    }
    parts.lamp = new THREE.PointLight("#ffe7cc", 0, 11, 1.6);
    parts.lamp.position.set(0, 2.6, (zA + zF) / 2);
    plane.add(parts.lamp);
  }
}

const TMP = new THREE.Color();
