// Draws every frame of the office, in the style in use (index.js lists them). A style never
// touches the scene: the picture is drawn as always, into a buffer instead of onto the screen,
// and the painter then goes over that picture, knowing how far away every pixel of it is.
//
// Two things it does are light rather than drawing, and make the style Hotdesk opens in:
// shade where things stand close together (under a desk, in a corner, round the foot of a
// chair), and a glow round whatever gives light. The rest is drawing: ink lines, louder
// colours, dots in the shade. Whatever is in the scene is in every style, so a style cannot
// lose a desk, a person or what they are doing. It also cannot change a shape: that is the scene's.
//
//   const painter = new Painter(renderer);
//   painter.use(ART.lit);              // or a style without `paint`, to draw straight to the screen
//   await painter.warm(scene, camera); // before the first frame: the graphics card makes ready, the page does not wait
//   painter.render(scene, camera);     // in the place of renderer.render(scene, camera)
//   painter.render(scene, camera, { moving: true, wait });   // while the view moves: see MOTION
//   painter.tint("#dfeaf1")            // what the style makes of an empty sky of that colour
//
// What a frame is made of, and why it is cheap (tools/check/cost.mjs measures it):
//
//   the scene     once, into a buffer with 1.5 pixels to the point at most (REST_PIXELS; smaller
//                 while the view moves, by as much as it takes for no frame to be missed) that holds light in 32
//                 bits a pixel and is smoothed with 2 samples where the screen has 2 pixels to the
//                 point (4 where it has one). Smoothing is what a buffer costs: with 4 samples
//                 and 64 bits it was 4 ms, like this it is 1.
//   the shade     at half the size each way, from the depth the scene left behind: eight
//                 looks round every point, then smoothed along and across without crossing
//                 from one thing onto another.
//   the glow      whatever is brighter than the style says, shrunk four times over and
//                 spread on the way back up; the largest of those pictures has a sixteenth
//                 of the screen's pixels.
//   the plate     one pass over the canvas that lays shade and glow onto the picture, rolls
//                 off the brightest whites, and draws what the style draws.
//
// The buffer follows the size of the renderer's canvas by itself.
import * as THREE from "three";
import { Pace } from "./pace.js";

/**
 * Every number a style's `paint` can set, with the value that leaves the picture alone. Colours
 * are what is seen on the screen; lengths are CSS pixels unless they say metres.
 */
export const PAINT = {
  // --- light: what the picture gains before anything else is done to it
  /** Shade where things stand close together: under a desk, in a corner, round the foot of a chair. 0 to 1. */
  ao: 0,
  /** How far round a point that shade looks, in metres. */
  aoReach: 0.5,
  /** A glow round whatever is brighter than `bloomFrom`: a lamp, a screen, the sun on steel. 1 is a lot. */
  bloom: 0,
  /** 1 is a white sheet in good light; whatever is brighter than this glows. */
  bloomFrom: 1,
  /** How wide the glow is, 0 to 1. */
  bloomSpread: 0.4,

  // --- lines: wherever the surface turns a corner or something stands in front of something else
  line: 0, // how strong, 0 to 1
  lineColor: "#000000",
  lineWidth: 1,
  /** How strong a corner within one thing is against its outline, 0 to 1. */
  crease: 1,
  /** Metres up to which lines have their full strength; they thin out beyond. */
  lineReach: 70,

  // --- tones
  saturate: 1,
  contrast: 1,

  // --- print
  /** Dots in the shade, 0 to 1, and how far apart they are. */
  dots: 0,
  dotSize: 5,
  inkColor: "#000000",
};

/** How many looks round each point the shade takes. More is smoother and dearer; the smoothing afterwards does the rest. */
const SHADE_LOOKS = 8;
/**
 * The furthest a look goes on the screen, in pixels of the shade's own picture: close to, the
 * shade stays near the corner it is in. At twice this, eight looks lay so far apart that
 * what hangs on a wall left a cloud of grey on it a hand wide.
 */
const SHADE_FAR = 32;
/**
 * Two points of the shade's picture are on the same thing when their distances from the
 * camera differ by less than this share of the distance (and a centimetre): the smoothing
 * and the plate take the shade of nothing else. At three times this, the shade on a wall
 * ran onto whatever hung 10 cm in front of it and blurred its outline, and the dark between
 * two fins of a railing lay over the fins in ragged stripes: seen close, shade must not be
 * blurred and soft.
 */
const SHADE_SAME = 0.01;
/** How dark a corner gets, before the style's own `ao` has its say. */
const SHADE_DEPTH = 8;
/** How many times the glow is shrunk by half, after the first quarter: the more, the further it spreads. */
const GLOW_STEPS = 3;
/**
 * While the view moves the scene is drawn smaller each way, by one of these, and enlarged
 * onto the canvas. A view that moves is drawn sixty times a second, and at full size a frame
 * of the full light takes about all the time there is for one, or more: how much more is the
 * window's size, the browser's way with the graphics card and whatever else draws on it. A
 * picture in motion hides the difference; the moment it stands still it is drawn at full size.
 *
 * Which of them it is, the painter finds out. It starts with the largest that leaves no more
 * pixels to draw than held sixty frames a second when that was measured (MOTION_PIXELS), goes
 * one smaller when frames come late, and tries one larger when none has for a good while.
 */
const MOTION = [1, 0.87, 0.75, 0.65, 0.56, 0.48];
/**
 * Three quarters each way of 3456 x 2234, a window that fills a laptop's screen: an M1 Pro drew that sixty
 * times a second with one or two frames of 480 late, by day, in WebKit and with little else
 * drawing on the card. A guess to start from: after dark, in a larger window or on a busy
 * card it is too many, and the painter finds that out within a few frames.
 */
const MOTION_PIXELS = 4.4e6;
/** A size that proved too much is left alone for this long, ms, and for twice as long each time it proves so again (ten minutes at most). */
const MOTION_REST = 20_000;

/**
 * The scene is drawn with no more pixels to the point than this, moving or not, and enlarged
 * onto the canvas: on a screen with two pixels to the point that is three quarters of the
 * canvas each way, 56 % of the pixels, and a frame is paid for by its pixels (in WebKit at
 * 3456 x 2234 a frame of the full light was 10.6 ms at full size and 7.8 like this). At rest
 * the picture is a shade softer than the screen could show. Chosen for
 * frames that have time to spare (notes/drawing.md, "What a frame costs"): 2 is as it was.
 */
const REST_PIXELS = 1.5;

const COLORS = new Set(["lineColor", "inkColor"]);

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tShade;   // how open every point is to the light round it, 1 for wide open
uniform sampler2D tGlow;    // the light that spills from whatever is very bright
uniform vec2 shadeSize;     // of tShade, in its own pixels: it is smaller than the picture
uniform float ao, bloom;
uniform vec2 mist;          // where the scene's fog begins and where it has taken everything, in metres from the camera
uniform vec2 size;         // of the picture, in its own pixels
uniform float near;
uniform float far;
uniform float pixelAngle;  // the tangent of the angle one pixel of the picture covers
uniform float unit;        // pixels of the picture to a CSS pixel

uniform float line, lineWidth, crease, lineReach;
uniform vec3 lineColor;
uniform float saturate, contrast;
uniform float dots, dotSize;
uniform vec3 inkColor;
varying vec2 vUv;

// One over the distance of what is drawn at uv. Across a flat surface this changes evenly
// from pixel to pixel, which is what makes corners and outlines easy to find in it.
float nearness(vec2 uv) {
  return 1.0 / near - texture2D(tDepth, uv).x * (1.0 / near - 1.0 / far);
}
float brightness(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// How much of an edge there is at uv, looking w pixels to each side: about 1 where two faces
// meet at a right angle, far more where one thing ends and another begins behind it.
float edge(vec2 uv, float q0, float w) {
  vec2 o = w / size;
  float ql = nearness(uv - vec2(o.x, 0.0)), qr = nearness(uv + vec2(o.x, 0.0));
  float qd = nearness(uv - vec2(0.0, o.y)), qu = nearness(uv + vec2(0.0, o.y));
  float bend = abs(ql + qr - 2.0 * q0) + abs(qd + qu - 2.0 * q0);
  // far away the depth buffer runs out of steps and flat ground begins to look bent: take that off
  return max(0.0, bend / q0 / (pixelAngle * w) - 0.0015 / (q0 * w));
}

// The shade at uv, from the four points of the smaller picture round it. That picture holds,
// beside the shade, how far away each of its points is: a point counts by how near it is on
// the screen, and not at all when it lies on something else than what is drawn here, so
// that the shade under a desk does not smear onto the chair in front of it. Where none of the
// four is on what is drawn here (something a pixel or two thin), there is no shade: a guess
// from what lies behind it is a ragged line.
float shadeAt(vec2 uv, float z0) {
  vec2 p = uv * shadeSize - 0.5, f = fract(p);
  ivec2 corner = ivec2(floor(p)), last = ivec2(shadeSize) - 1;
  float sum = 0.0, weight = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    vec2 s = texelFetch(tShade, clamp(corner + o, ivec2(0), last), 0).rg;
    float w = (o.x > 0 ? f.x : 1.0 - f.x) * (o.y > 0 ? f.y : 1.0 - f.y);
    w *= max(0.0, 1.0 - abs(s.g - z0) / (${SHADE_SAME} * z0 + 0.01));
    sum += s.r * w;
    weight += w;
  }
  return mix(1.0, sum / max(weight, 0.0001), smoothstep(0.0, 0.25, weight));
}

void main() {
  float q0 = nearness(vUv), z0 = 1.0 / q0;
  float open = step(0.5 * far, z0); // nothing there: the sky
  vec3 light = texture2D(tColor, vUv).rgb;
  // (what the fog has taken has no shade either: laid over it, the shade drew a faint outline of whatever was in the fog)
  if (ao > 0.0) light *= mix(1.0, shadeAt(vUv, z0), ao * (1.0 - open) * (1.0 - smoothstep(mist.x, mist.y, z0)));
  if (bloom > 0.0) light += texture2D(tGlow, vUv).rgb * bloom;
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = clamp(gl_FragColor.rgb, 0.0, 1.0); // from here on, colours as the screen shows them
  vec3 seen = c;

  c = mix(vec3(brightness(c)), c, saturate);
  c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);

  // print: dots where it is dark, laid over the picture like a second plate
  if (dots > 0.0) {
    float dark = (1.0 - open) * (1.0 - smoothstep(0.12, 0.5, brightness(seen)));
    vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * floor(vUv * size) / (dotSize * unit);
    float r = length(fract(g) - 0.5);
    c = mix(c, inkColor, dots * (1.0 - smoothstep(0.42 * sqrt(dark) - 0.08, 0.42 * sqrt(dark) + 0.08, r)) * step(0.02, dark));
  }

  if (line > 0.0) {
    float w = max(1.0, floor(lineWidth * unit * 0.5 + 0.5));
    float e = edge(vUv, q0, w);
    float thin = clamp(lineReach * q0, 0.0, 1.0); // full strength up to lineReach metres, then by how far
    c = mix(c, lineColor, line * smoothstep(0.3, 0.8, e) * mix(crease, 1.0, smoothstep(2.5, 6.0, e)) * thin);
  }
  gl_FragColor = vec4(c, 1.0);
}`;


// --- the shade ------------------------------------------------------------------------------------
// How open every point is to the light round it: 1 in the open, less under a desk and in a
// corner. Every point looks at a handful of others round it, a different handful from its
// neighbour's; one that stands above the surface here takes light away, the more the steeper
// it stands and the nearer it is, and none beyond `reach`. The answer goes out with the
// point's distance beside it, for the smoothing and for the plate.
const SHADE = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 full;        // of tDepth, in pixels
uniform vec2 view;        // the tangent of half the angle the camera sees, across and up
uniform float near, far, reach, depth;
varying vec2 vUv;

float distanceAt(ivec2 at) { return 1.0 / (1.0 / near - texelFetch(tDepth, at, 0).x * (1.0 / near - 1.0 / far)); }
// where the pixel "at" is, as the camera sees it: x to the right, y up, z away
vec3 placeAt(ivec2 at, float z) { return vec3(((vec2(at) + 0.5) / full * 2.0 - 1.0) * view * z, z); }

void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 2, last = ivec2(full) - 1;
  float z = distanceAt(at);
  if (z > 0.5 * far) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; } // the sky
  vec3 p = placeAt(at, z);
  // which way the surface faces, from its neighbours: each way the one that is nearer in depth, so that an edge does not tilt it
  ivec2 l = max(at - ivec2(2, 0), ivec2(0)), r = min(at + ivec2(2, 0), last), d = max(at - ivec2(0, 2), ivec2(0)), u = min(at + ivec2(0, 2), last);
  float zl = distanceAt(l), zr = distanceAt(r), zd = distanceAt(d), zu = distanceAt(u);
  vec3 dx = abs(zl - z) < abs(zr - z) ? p - placeAt(l, zl) : placeAt(r, zr) - p;
  vec3 dy = abs(zd - z) < abs(zu - z) ? p - placeAt(d, zd) : placeAt(u, zu) - p;
  vec3 n = normalize(cross(dy, dx));
  if (dot(n, p) > 0.0) n = -n;

  // that many metres, in pixels of the full picture at this distance
  float span = min(reach / (z * view.y * 2.0) * full.y, ${(SHADE_FAR * 2).toFixed(1)});
  // Each point starts its round of looks at another angle, in a pattern that repeats every four
  // points each way: the smoothing afterwards is two runs of four, which takes such a pattern out whole.
  const float order[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  float turn = (order[cell.x + cell.y * 4] + 0.5) / 16.0 * 6.2831853;
  float sum = 0.0, r2 = reach * reach;
  for (int i = 0; i < ${SHADE_LOOKS}; i++) {
    // most of the looks stay near: a gap of a few centimetres is found close to, where the far ones all miss it
    float k = (float(i) + 0.5) / ${SHADE_LOOKS.toFixed(1)}, a = turn + float(i) * 2.3999632;
    ivec2 s = clamp(at + ivec2(vec2(cos(a), sin(a)) * max(span * k * k, 2.0)), ivec2(0), last);
    vec3 v = placeAt(s, distanceAt(s)) - p;
    // how far above the surface the other point stands, as a share of how far away it is (0 level with it, 1 straight above),
    // and much less the further it is: what touches leaves shade, what merely stands near a wall leaves no dark halo on it
    float vv = dot(v, v), f = max(1.0 - vv / r2, 0.0);
    sum += f * f * f * max(dot(v, n) - 0.006 - 0.0006 * z, 0.0) * inversesqrt(vv + 0.0001);
  }
  float shade = max(0.0, 1.0 - depth * sum / ${SHADE_LOOKS.toFixed(1)});
  // where that is less than a pixel or two there is nothing to look at
  gl_FragColor = vec4(mix(1.0, shade, smoothstep(1.0, 3.0, span)), z, 0.0, 1.0);
}`;

// Smooths the shade along `way`, seven points wide, weighted 4 3 2 1 from the middle out: that
// is a run of four smoothed by a run of four. A point that lies at another distance belongs to
// something else and is left out.
const SMOOTH = /* glsl */ `
uniform sampler2D tShade;
uniform ivec2 way;
varying vec2 vUv;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(tShade, 0) - 1;
  vec2 c = texelFetch(tShade, at, 0).rg;
  float sum = c.r * 4.0, weight = 4.0, slack = ${SHADE_SAME} * c.g + 0.01;
  for (int i = 1; i <= 3; i++) {
    float k = float(4 - i);
    for (int side = -1; side <= 1; side += 2) {
      vec2 s = texelFetch(tShade, clamp(at + way * i * side, ivec2(0), last), 0).rg;
      float w = k * max(0.0, 1.0 - abs(s.g - c.g) / slack);
      sum += s.r * w;
      weight += w;
    }
  }
  gl_FragColor = vec4(sum / weight, c.g, 0.0, 1.0);
}`;

// --- the glow -------------------------------------------------------------------------------------
// What is brighter than `from`, at a quarter of the picture's size each way.
const BRIGHT = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 texel;   // one pixel of tColor
uniform float from;
varying vec2 vUv;
void main() {
  vec3 c = (texture2D(tColor, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, -1.0)).rgb
          + texture2D(tColor, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, 1.0)).rgb) * 0.25;
  c = min(c, vec3(16.0));
  float most = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(from, from + 0.6, most), 1.0);
}`;
// Half the size: the middle and the four corners round it.
const SHRINK = /* glsl */ `
uniform sampler2D tColor;
uniform vec2 texel;   // one pixel of tColor
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb * 4.0;
  c += texture2D(tColor, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tColor, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
// Twice the size, spread out as it grows, and laid over the picture of that size: `wide` says
// how much of the result is the wider glow from below.
const SPREAD = /* glsl */ `
uniform sampler2D tColor; // the smaller picture
uniform sampler2D tOver;  // the one of this size
uniform vec2 texel;       // one pixel of tColor
uniform float wide;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tColor, vUv + texel * vec2(-1.0, 0.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, 0.0)).rgb
         + texture2D(tColor, vUv + texel * vec2(0.0, -1.0)).rgb + texture2D(tColor, vUv + texel * vec2(0.0, 1.0)).rgb;
  c += (texture2D(tColor, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(tColor, vUv + texel * vec2(0.5, -0.5)).rgb
      + texture2D(tColor, vUv + texel * vec2(-0.5, 0.5)).rgb + texture2D(tColor, vUv + texel * vec2(0.5, 0.5)).rgb) * 2.0;
  gl_FragColor = vec4(mix(texture2D(tOver, vUv).rgb, c / 12.0, wide), 1.0);
}`;

export class Painter {
  #renderer;
  #paint = null; // the numbers of the style in use, or null for the picture as it is
  #sets = new Map(); // the buffer and the passes' pictures, by how large the scene is drawn: 1, and one of MOTION while the view moves
  #size = new THREE.Vector2(-1, -1); // of the canvas they were made for
  #motion = -1; // which of MOTION a moving view is drawn at: found for the canvas' size, then by how the frames come
  #pace = new Pace(); // how the frames of a moving view have come of late
  #barred = { step: -1, until: 0, rest: MOTION_REST, tried: 0 }; // the size that last proved too much, until when it is left alone, and when it was last tried again
  #kept = new WeakSet(); // the programs that are held on to (see #keep)
  #keptOf = 0; // how many programs the renderer had when that was last seen to
  #material;
  #plate;
  #camera = new THREE.Camera();
  #drawing = new THREE.Vector2();
  #packed; // whether the graphics card takes the small format for light: asked once
  #passes;

  constructor(renderer) {
    this.#renderer = renderer;
    const uniforms = {
      tColor: { value: null }, tDepth: { value: null }, tShade: { value: null }, tGlow: { value: null }, mist: { value: new THREE.Vector2(1e9, 2e9) }, shadeSize: { value: new THREE.Vector2(1, 1) }, size: { value: new THREE.Vector2(1, 1) },
      near: { value: 1 }, far: { value: 1000 }, pixelAngle: { value: 0.001 }, unit: { value: 1 },
    };
    for (const [key, value] of Object.entries(PAINT)) uniforms[key] = { value: COLORS.has(key) ? new THREE.Color(value) : value };
    const pass = (fragmentShader, given) => new THREE.ShaderMaterial({ uniforms: given, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false });
    this.#material = pass(FRAGMENT, uniforms);
    this.#passes = {
      shade: pass(SHADE, { tDepth: { value: null }, full: { value: new THREE.Vector2(1, 1) }, view: { value: new THREE.Vector2(1, 1) }, near: { value: 1 }, far: { value: 1000 }, reach: { value: 0.5 }, depth: { value: SHADE_DEPTH } }),
      smooth: pass(SMOOTH, { tShade: { value: null }, way: { value: new THREE.Vector2(1, 0) } }),
      bright: pass(BRIGHT, { tColor: { value: null }, texel: { value: new THREE.Vector2() }, from: { value: 1 } }),
      shrink: pass(SHRINK, { tColor: { value: null }, texel: { value: new THREE.Vector2() } }),
      spread: pass(SPREAD, { tColor: { value: null }, tOver: { value: null }, texel: { value: new THREE.Vector2() }, wide: { value: 0.5 } }),
    };
    this.#plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.#material);
    this.#plate.frustumCulled = false;
  }

  /** The canvas, so that a painter can stand in wherever a renderer is only asked to draw. */
  get domElement() {
    return this.#renderer.domElement;
  }

  /** Draws in `style` (one of ART in index.js) from the next frame on. A style without `paint` is the picture as it is. */
  use(style) {
    this.#paint = style?.paint ? { ...PAINT, ...style.paint } : null;
    this.#let();
    if (!this.#paint) return;
    const u = this.#material.uniforms;
    for (const [key, value] of Object.entries(this.#paint)) {
      // colours are written as the screen shows them, and used there: keep the numbers of the hex code
      if (COLORS.has(key)) u[key].value.set(value).convertLinearToSRGB();
      else u[key].value = value;
    }
  }

  /**
   * Draws `scene` as `camera` sees it onto the canvas, in the style in use. `moving`: the view
   * is on the move and this frame has a sixtieth of a second, so the scene is drawn smaller
   * (MOTION). `wait`: the ms since the frame before, when that was a moving one too and this
   * one was due a sixtieth of a second after it: by these the painter knows whether the size
   * holds. A style without `paint` draws straight to the canvas either way.
   */
  render(scene, camera, { moving = false, wait = null } = {}) {
    const renderer = this.#renderer, paint = this.#paint;
    if (renderer.info.programs.length !== this.#keptOf) this.#keep();
    if (!paint) {
      renderer.render(scene, camera);
      this.#count();
      return;
    }
    if (moving && wait !== null) this.#paced(wait);
    const set = this.#buffer(this.scale(moving)), target = set.target, u = this.#material.uniforms;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    this.#count();
    u.mist.value.set(scene.fog?.isFog ? scene.fog.near : 1e9, scene.fog?.isFog ? scene.fog.far : 2e9);
    if (paint.ao > 0) u.tShade.value = this.#shade(set, camera, paint);
    if (paint.bloom > 0) u.tGlow.value = this.#glow(set, paint);
    this.#plate.material = this.#material;
    renderer.setRenderTarget(null);
    u.tColor.value = target.texture;
    u.tDepth.value = target.depthTexture;
    u.size.value.set(target.width, target.height);
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.pixelAngle.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (target.height * (camera.zoom || 1));
    u.unit.value = target.width / Math.max(1, renderer.domElement.clientWidth || this.#drawing.x);
    renderer.render(this.#plate, this.#camera);
  }

  /**
   * What the scene took in the frame last drawn, the sun's shadows among them where they were
   * drawn anew: the draws and the triangles (ui/meter.js shows them). The passes a style adds
   * are a triangle each and not in it; three.js's own count is of the last of those.
   */
  drawn = { draws: 0, triangles: 0 };
  #count() {
    const { calls, triangles } = this.#renderer.info.render;
    this.drawn.draws = calls;
    this.drawn.triangles = triangles;
  }

  /**
   * Holds on to every program the graphics card has made. three.js throws a program away
   * when the last surface that used it is let go of, and a journey lets go of a whole office
   * before the next one's surfaces have been drawn once: every program was made anew for the
   * first frame of the new place, with the page waiting. There are only so many kinds of
   * surface, so there are only so many programs to keep. (Each is counted as used once more
   * than it is: that count is three.js's own, and what it throws away by.)
   */
  #keep() {
    const programs = this.#renderer.info.programs;
    for (const program of programs) {
      if (this.#kept.has(program) || !(program.usedTimes > 0)) continue;
      this.#kept.add(program);
      program.usedTimes++;
    }
    this.#keptOf = programs.length;
  }

  /** How large the scene is drawn when the view stands still, each way, as a share of the canvas (REST_PIXELS). 1 in a style that draws straight to the canvas. */
  get rest() {
    return this.#paint ? Math.min(1, REST_PIXELS / this.#renderer.getPixelRatio()) : 1;
  }

  /** How large the scene is drawn just now, each way, as a share of the canvas: as at rest, and smaller where a moving view has to be. */
  scale(moving = false) {
    return moving ? Math.min(this.motion, this.rest) : this.rest;
  }

  /**
   * How large a moving view may be drawn just now, each way, as a share of the canvas: one of
   * MOTION (it is never drawn larger than a view at rest: `scale`). 1 in a style that draws
   * straight to the canvas.
   */
  get motion() {
    if (!this.#paint) return 1;
    if (this.#motion < 0) { // the largest that leaves no more pixels than are known to hold
      const { x, y } = this.#renderer.getDrawingBufferSize(this.#drawing);
      const fits = MOTION.findIndex((k) => x * y * k * k <= MOTION_PIXELS);
      this.#motion = fits < 0 ? MOTION.length - 1 : fits;
    }
    return MOTION[this.#motion];
  }

  /**
   * A frame of a moving view came `wait` ms after the one before. Too many late ones, and the
   * next are drawn a size smaller; none for a good while, and a size larger is tried, unless
   * that one proved too much a moment ago. The buffer of the size that is left is let go of.
   */
  #paced(wait) {
    const verdict = this.#pace.frame(wait), now = performance.now(), barred = this.#barred, was = this.scale(true), at = this.#motion;
    if (verdict < 0 && at < MOTION.length - 1) {
      // the size that was tried again a moment ago, and too much again: it is left alone for twice as long
      barred.rest = barred.step === at && now - barred.tried < 60_000 ? Math.min(barred.rest * 2, 600_000) : MOTION_REST;
      barred.step = at;
      barred.until = now + barred.rest;
      this.#motion = at + 1;
    } else if (verdict > 0 && at > 0 && MOTION[at] < this.rest && !(barred.step === at - 1 && now < barred.until)) {
      this.#motion = at - 1;
      if (barred.step === at - 1) barred.tried = now;
    } else return;
    if (was < this.rest && was !== this.scale(true)) this.#drop(was); // (the buffer of a view at rest is kept)
  }

  /**
   * Has the graphics card make ready, in its own time, what a frame of `scene` needs as it
   * stands at this moment, drawn in the style in use: the programs of everything in it and the
   * painter's own, and with `pictures` the pictures on its surfaces too. Resolves when a frame
   * can be drawn without the page waiting for any of that. For the first frame of all, and for
   * a change that is known to come (the lamps at dusk): a program that is first used in a
   * frame holds that frame, and the whole page, until the card has made it, which in Safari
   * is up to a second for each on a first visit and a hundredth on any later one.
   *
   * Where the browser cannot say whether a program is ready, this resolves at once and the
   * first frame waits as it always did.
   */
  async warm(scene, camera, { pictures = false } = {}) {
    const renderer = this.#renderer, paint = this.#paint, plate = this.#plate;
    try {
      // the scene's programs differ by where it is drawn: into the buffer, or onto the canvas
      renderer.setRenderTarget(paint ? this.#buffer().target : null);
      renderer.compile(scene, camera);
      if (paint) { // and the painter's own: the passes draw into buffers, the plate onto the canvas
        const { shade, smooth, bright, shrink, spread } = this.#passes;
        for (const material of [...(paint.ao > 0 ? [shade, smooth] : []), ...(paint.bloom > 0 ? [bright, shrink, spread] : [])]) {
          plate.material = material;
          renderer.compile(plate, this.#camera);
        }
        renderer.setRenderTarget(null);
        plate.material = this.#material;
        renderer.compile(plate, this.#camera);
      }
    } catch (err) {
      console.warn("The painter could not make the programs ready ahead of the first frame:", err);
    }
    renderer.setRenderTarget(null);
    const pause = () => new Promise((done) => setTimeout(done, 0));
    if (pictures) { // handed to the card a few at a time, so that the page can breathe in between
      const found = new Set(), take = (value) => { if (value?.isTexture && !value.isRenderTargetTexture && !value.isDepthTexture && value.image) found.add(value); };
      scene.traverse((node) => {
        for (const material of [].concat(node.material ?? [])) {
          for (const value of Object.values(material)) take(value);
          for (const uniform of Object.values(material.uniforms ?? {})) take(uniform?.value);
        }
      });
      let since = performance.now();
      for (const picture of found) {
        try { renderer.initTexture(picture); } catch { /* it is handed over with the first frame instead */ }
        if (performance.now() - since > 6) { await pause(); since = performance.now(); }
      }
    }
    this.#keep();
    // made ready: every program the renderer has says so (asked without waiting for the answer to be yes)
    const ready = () => renderer.info.programs.every((program) => typeof program.isReady !== "function" || program.isReady());
    while (!ready()) await new Promise((done) => setTimeout(done, 8));
  }

  /**
   * What the style in use makes of a picture that is nothing but `color` (a hex code), as a hex
   * code: for whatever on the page has to match the picture, such as the cloud a journey fades
   * into. Asked of the shader itself, with one pixel of that colour and nothing in front of it.
   */
  tint(color) {
    if (!this.#paint) return color;
    const renderer = this.#renderer, u = this.#material.uniforms;
    const from = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1) }), to = new THREE.WebGLRenderTarget(1, 1);
    const before = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), pixel = new Uint8Array(4);
    // Drawn into a buffer nothing is converted, so the numbers go in and come out as the screen's own.
    renderer.setRenderTarget(from); // first: a colour to clear the screen with would be converted for the screen
    renderer.setClearColor(new THREE.Color(color).convertLinearToSRGB(), 1);
    renderer.clear();
    u.tColor.value = from.texture;
    u.tDepth.value = from.depthTexture;
    u.size.value.set(1, 1);
    u.unit.value = 1;
    u.ao.value = u.bloom.value = 0; // an empty sky has no corners and nothing in it that glows
    this.#plate.material = this.#material;
    renderer.setRenderTarget(to);
    renderer.render(this.#plate, this.#camera);
    renderer.readRenderTargetPixels(to, 0, 0, 1, 1, pixel);
    u.ao.value = this.#paint.ao;
    u.bloom.value = this.#paint.bloom;
    renderer.setRenderTarget(null);
    renderer.setClearColor(before, alpha);
    from.depthTexture.dispose();
    from.dispose();
    to.dispose();
    return `#${[pixel[0], pixel[1], pixel[2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  /**
   * The buffer the scene is drawn into, `scale` times the size of the canvas each way, with the
   * pictures the passes keep for it: light rather than colours (the brightest whites are rolled
   * off afterwards, as on the screen), with how far away every pixel is beside it. Light is
   * kept in 32 bits a pixel where the graphics card can draw into that, in 64 where it cannot.
   * A buffer is made once for each size asked for and kept until the canvas changes its own, or
   * until a moving view is drawn at another size (`#drop`).
   */
  #buffer(scale = 1) {
    const renderer = this.#renderer, { x, y } = renderer.getDrawingBufferSize(this.#drawing);
    if (this.#size.x !== x || this.#size.y !== y) {
      this.#let();
      this.#size.set(x, y);
    }
    let set = this.#sets.get(scale);
    if (set) return set;
    const w = Math.max(1, Math.round(x * scale)), h = Math.max(1, Math.round(y * scale));
    const make = (packed) => new THREE.WebGLRenderTarget(w, h, {
      ...(packed ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : { type: THREE.HalfFloatType }),
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      // a screen with two pixels to the point hides what two samples leave rough; one with a single pixel does not
      samples: renderer.getPixelRatio() >= 2 ? 2 : 4,
      depthTexture: new THREE.DepthTexture(w, h),
    });
    let target = make(this.#packed !== false);
    if (this.#packed === undefined) {
      const gl = renderer.getContext();
      renderer.setRenderTarget(target);
      this.#packed = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      renderer.setRenderTarget(null);
      if (!this.#packed) {
        target.depthTexture.dispose();
        target.dispose();
        target = make(false);
      }
    }
    set = { target, shades: null, glows: null };
    this.#sets.set(scale, set);
    return set;
  }

  /** Lets go of the buffer of one size, with the pictures the passes kept for it. */
  #drop(scale) {
    const set = this.#sets.get(scale);
    if (!set) return;
    set.target.depthTexture.dispose();
    set.target.dispose();
    for (const picture of [...(set.shades ?? []), ...(set.glows?.down ?? []), ...(set.glows?.up ?? [])]) picture.dispose();
    this.#sets.delete(scale);
    const u = this.#material.uniforms; // the plate may have been left looking at them: the next frame says where to look
    u.tColor.value = u.tDepth.value = u.tShade.value = u.tGlow.value = null;
  }

  /** Lets go of every buffer: the canvas has another size, or the style is another. How large a moving view is drawn is found anew. */
  #let() {
    for (const scale of [...this.#sets.keys()]) this.#drop(scale);
    this.#size.set(-1, -1);
    this.#motion = -1;
    this.#pace = new Pace();
    this.#barred = { step: -1, until: 0, rest: MOTION_REST, tried: 0 };
  }

  /** One pass: `material` over the whole of `into`. */
  #run(material, into) {
    this.#plate.material = material;
    this.#renderer.setRenderTarget(into);
    this.#renderer.render(this.#plate, this.#camera);
  }

  /**
   * How open every point of the picture in `set` is to the light round it, as a texture at
   * half its size: 1 in the open, less under a desk and in a corner, with the point's distance
   * beside it. Worked out from how far away every pixel is: the scene is not drawn a second
   * time for it, and glass is not in the way.
   */
  #shade(set, camera, paint) {
    const target = set.target, w = Math.ceil(target.width / 2), h = Math.ceil(target.height / 2);
    set.shades ??= [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }));
    const [a, b] = set.shades, { shade, smooth } = this.#passes, u = shade.uniforms, tan = Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1);
    u.tDepth.value = target.depthTexture;
    u.full.value.set(target.width, target.height);
    u.view.value.set(tan * camera.aspect, tan);
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.reach.value = paint.aoReach;
    this.#run(shade, a);
    smooth.uniforms.tShade.value = a.texture;
    smooth.uniforms.way.value.set(1, 0);
    this.#run(smooth, b);
    smooth.uniforms.tShade.value = b.texture;
    smooth.uniforms.way.value.set(0, 1);
    this.#run(smooth, a);
    this.#material.uniforms.shadeSize.value.set(w, h);
    return a.texture;
  }

  /**
   * The light that spills from whatever in `set`'s picture is brighter than the style's `bloomFrom`,
   * as a texture to add to the picture: taken at a quarter of the size, shrunk by half a few
   * times, and spread out on the way back up.
   */
  #glow(set, paint) {
    const target = set.target;
    if (!set.glows) {
      const picture = (k) => new THREE.WebGLRenderTarget(Math.max(1, Math.ceil(target.width / k)), Math.max(1, Math.ceil(target.height / k)), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      const sizes = Array.from({ length: GLOW_STEPS + 1 }, (_, i) => 4 * 2 ** i);
      set.glows = { down: sizes.map(picture), up: sizes.slice(0, -1).map(picture) };
    }
    const { down, up } = set.glows, { bright, shrink, spread } = this.#passes;
    bright.uniforms.tColor.value = target.texture;
    bright.uniforms.texel.value.set(1 / target.width, 1 / target.height);
    bright.uniforms.from.value = paint.bloomFrom;
    this.#run(bright, down[0]);
    for (let i = 1; i < down.length; i++) {
      shrink.uniforms.tColor.value = down[i - 1].texture;
      shrink.uniforms.texel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
      this.#run(shrink, down[i]);
    }
    spread.uniforms.wide.value = 0.35 + 0.5 * paint.bloomSpread;
    let below = down.at(-1);
    for (let i = up.length - 1; i >= 0; i--) {
      spread.uniforms.tColor.value = below.texture;
      spread.uniforms.tOver.value = down[i].texture;
      spread.uniforms.texel.value.set(1 / below.width, 1 / below.height);
      this.#run(spread, up[i]);
      below = up[i];
    }
    return up[0].texture;
  }

  /** Lets go of everything the painter made. */
  dispose() {
    this.#let();
    for (const material of Object.values(this.#passes)) material.dispose();
    this.#material.dispose();
    this.#plate.geometry.dispose();
  }
}
