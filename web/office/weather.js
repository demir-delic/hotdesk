// Rain and snow. The office has no roof (its walls are cut so that it can be looked into), so
// nothing may fall where the building stands: every drop is placed outside its footprint, and
// the air only carries them from just above the cut walls down to the ground. From the overview
// camera that reads as weather outside the windows.
//
// The drops never move on the processor: each has a starting height and the graphics card works
// out where it has fallen to from the time.
import * as THREE from "three";
import { seeded } from "./geo.js";

const REACH = { x: 96, z: 72 }; // how far out it rains, in metres from the middle of the floor
const NEAR = { x: 52, z: 34 }; // most of it falls here, where the camera usually looks
const TOP = 2.6; // drops appear this high above the office floor
const RAIN = 16_000, SNOW = 14_000;

/**
 * How much of the daylight a kind of weather takes away (0 none, 1 would be night), and how far
 * one can see through it (1 clear, 0 thick fog).
 */
export function gloom({ kind, intensity }) {
  const i = Math.min(1, Math.max(0, intensity));
  if (kind === "cloudy") return { dim: 0.5 * i, sight: 1 - 0.15 * i };
  if (kind === "rain") return { dim: 0.4 + 0.4 * i, sight: 1 - 0.45 * i };
  if (kind === "snow") return { dim: 0.3 + 0.3 * i, sight: 1 - 0.55 * i };
  if (kind === "fog") return { dim: 0.25 + 0.25 * i, sight: 1 - 0.9 * i };
  return { dim: 0, sight: 1 };
}

const VERTEX = /* glsl */ `
  uniform float time, fall, span, base, sway, size, screen, streak; // screen: half the picture's height in pixels
  uniform vec2 wind;
  attribute vec4 seed; // where in its fall it starts, its own sway, how fast it is, and 1 for the top end of a streak
  varying float fade;
  void main() {
    float h = mod(seed.x * span - time * fall * seed.z, span) + seed.w * streak;
    vec3 p = vec3(position.x, base + h, position.z);
    p.xz += wind * h + sway * vec2(sin(time * 0.9 + seed.y), cos(time * 0.7 + seed.y * 1.7));
    fade = 1.0 - smoothstep(span - 1.4, span, h);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.5, size * projectionMatrix[1][1] * screen / -mv.z);
  }`;
const FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float opacity, light, flake;
  varying float fade;
  void main() {
    float a = opacity * fade;
    if (flake > 0.5) {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      a *= 1.0 - smoothstep(0.25, 0.5, d);
    }
    gl_FragColor = vec4(color * light, a);
    #include <colorspace_fragment>
  }`;

// What the drops are drawn with is the page's, not an office's: made once, used by every office
// in turn and never let go of. A shader material that is let go of loses its place among the
// graphics card's programs, and the next one of the very same text has its program made anew:
// one for every journey, in a frame of that journey, and one more for the card to hold.
const SHARED = { time: { value: 0 }, span: { value: 1 }, base: { value: 0 }, screen: { value: 500 }, light: { value: 1 } };
const KEPT = new Map();
function drops(name, uniforms) {
  let material = KEPT.get(name);
  if (!material) {
    material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { ...SHARED, ...Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }])) },
    });
    material.dispose = () => {}; // an office that moves on lets go of whatever is on its meshes: not of this
    KEPT.set(name, material);
  }
  return material;
}

/**
 * Builds the rain and the snowflakes into `group`; `groundY` is how far below the office floor the
 * ground is, `footprint` where the building stands, as [x0, z0, x1, z1] rects in metres.
 * Returns { set({ kind, intensity }), tick(dt), setNight(night) }.
 */
export function buildPrecipitation(group, groundY, footprint) {
  const rnd = seeded("weather");
  // the building, with a metre to spare for wind and for flakes that wander
  // (rows of plain numbers, and no list made per drop: there are thousands, and a place is built while a journey is in the air)
  const keepOut = new Float64Array(footprint.flatMap(([x0, z0, x1, z1]) => [x0 - 1.1, z0 - 1.1, x1 + 1.1, z1 + 1.1]));
  const spot = [0, 0];
  const somewhere = () => {
    for (;;) {
      const zone = rnd() < 0.6 ? NEAR : REACH;
      const x = rnd.range(-zone.x, zone.x), z = rnd.range(-zone.z, zone.z);
      let inside = false;
      for (let k = 0; k < keepOut.length && !inside; k += 4) inside = x > keepOut[k] && x < keepOut[k + 2] && z > keepOut[k + 1] && z < keepOut[k + 3];
      if (inside) continue;
      spot[0] = x;
      spot[1] = z;
      return spot;
    }
  };
  const span = TOP - groundY;
  const shared = SHARED; // the same for every office: only how far the drops fall is this one's own
  shared.span.value = span;
  shared.base.value = groundY;
  const make = (name, count, ends, uniforms) => {
    const pos = new Float32Array(count * ends * 3), seed = new Float32Array(count * ends * 4);
    for (let i = 0; i < count; i++) {
      const [x, z] = somewhere(), start = rnd(), own = rnd() * 6.283, speed = rnd.range(0.75, 1.25);
      for (let e = 0; e < ends; e++) {
        const at = (i * ends + e) * 3, to = (i * ends + e) * 4;
        pos[at] = x;
        pos[at + 2] = z;
        seed[to] = start;
        seed[to + 1] = own;
        seed[to + 2] = speed;
        seed[to + 3] = e;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    const material = drops(name, uniforms);
    const node = ends === 2 ? new THREE.LineSegments(g, material) : new THREE.Points(g, material);
    node.frustumCulled = false; // they are everywhere, and move in the shader
    node.renderOrder = 4; // after the glazing, so that it shows through the windows
    node.visible = false;
    node.onBeforeRender = (renderer) => { shared.screen.value = renderer.domElement.height / 2; };
    group.add(node);
    return { node, count, ends };
  };
  const rain = make("rain", RAIN, 2, {
    fall: 10, sway: 0, size: 0, streak: 0.75, wind: new THREE.Vector2(0.1, 0.04), color: new THREE.Color("#c9d6e2"), opacity: 0.42, flake: 0,
  });
  const snow = make("snow", SNOW, 1, {
    fall: 1.15, sway: 0.3, size: 0.085, streak: 0, wind: new THREE.Vector2(0.05, 0.02), color: new THREE.Color("#ffffff"), opacity: 0.95, flake: 1,
  });

  return {
    set({ kind, intensity }) {
      for (const [name, part] of [["rain", rain], ["snow", snow]]) {
        const drops = kind === name ? Math.round(part.count * (0.15 + 0.85 * intensity)) : 0;
        part.node.visible = drops > 0;
        part.node.geometry.setDrawRange(0, drops * part.ends);
      }
    },
    tick(dt) {
      // wrapped now and then, before the numbers get too big for the shader to subtract cleanly
      if (rain.node.visible || snow.node.visible) shared.time.value = (shared.time.value + dt) % 1800;
    },
    /** Drops are lit by the day: after dark they are only just there. */
    setNight(night) {
      shared.light.value = 1 - 0.62 * night;
    },
  };
}
