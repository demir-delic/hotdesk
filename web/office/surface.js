// What things are made of, as far as the light is concerned. Every lit material of the office
// comes from here, so that all of them answer to the same sun, the same sky and the same lamps:
// a surface has a colour, a roughness (0 a mirror, 1 chalk) and is metal or is not, and what it
// reflects is the sky over the place (sky.js makes that picture and hangs it on the scene).
//
//   painted()            for a Batch's mesh: colour and finish come with every part (geo.js, `paint`)
//   surface({ … })       for a mesh of one colour or one texture
//   glazing({ … })       for panes: clear, but the reflection on them is not
//   lamplight            what the lamps out of doors give, for every painted() and surface() alike
//   roomlight            the light of the rooms somebody is in, after dark
import * as THREE from "three";

/** How rough a surface is that nobody said anything about. The same number as in geo.js. */
const ROUGH = 0.85;

// --- shadows of what moves -------------------------------------------------------------------
// The sun's shadows are drawn once and kept until the sun has moved: the furniture stands
// still, and drawing 400,000 triangles as the sun sees them costs more than a frame. People do
// not stand still. They have a small shadow picture of their own (sky.js draws it, and only
// when somebody has moved), and every surface that takes the sun's shadow takes theirs with it,
// through the same eyes: the picture is drawn with the sun's own camera, so where a point lies
// in it is already known.

/** The layer of whatever moves and casts a shadow of its own. A mesh is put on it beside its own layer. */
export const MOVING = 2;
/**
 * What every surface reads those shadows from: `map` holds, as the sun sees it, how far away
 * the nearest thing that moves is, and `on` is 1 while there is a sun to cast shadows.
 */
export const moving = { map: { value: null }, on: { value: 0 } };
/**
 * Whatever is on that layer and is not one of the office's own people (whoever is out of doors)
 * counts here when it has moved in the picture: the page draws the shadows again when it has.
 * `swift` is set when one of them went fast (a car): the page then draws frames at the screen's
 * rate and the shadows in each, and clears it.
 */
export const stirred = { count: 0, swift: false };

const MOVING_SHADE = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform sampler2DShadow movingMap;
uniform float movingOn;
// 1 where the sun reaches past everything that moves, 0 in its shadow. Four looks half a step of
// the picture apart, each the graphics card's own blend of the four steps round it: together an
// edge two steps wide that fades evenly, so that the steps themselves do not show close up.
float movingShade() {
  if ( movingOn < 0.5 ) return 1.0;
  vec3 at = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
  if ( at.x <= 0.0 || at.x >= 1.0 || at.y <= 0.0 || at.y >= 1.0 || at.z >= 1.0 ) return 1.0;
  vec2 step = 0.5 / vec2( textureSize( movingMap, 0 ) );
  float z = at.z - 0.0005;
  return 0.25 * ( texture( movingMap, vec3( at.xy + step * vec2( -1.0, -1.0 ), z ) ) + texture( movingMap, vec3( at.xy + step * vec2( 1.0, -1.0 ), z ) )
    + texture( movingMap, vec3( at.xy + step * vec2( -1.0, 1.0 ), z ) ) + texture( movingMap, vec3( at.xy + step * vec2( 1.0, 1.0 ), z ) ) );
}
#endif
`;
// three.js's own line that dims the sun where its shadow falls, and the same line with the moving shadows after it
const SUN_SHADOW = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;";
const SHADED = THREE.ShaderChunk.lights_fragment_begin.replace(SUN_SHADOW, `${SUN_SHADOW}\n\t\tdirectLight.color *= mix( 1.0, movingShade(), directionalLightShadow.shadowIntensity );`);
if (SHADED === THREE.ShaderChunk.lights_fragment_begin) console.error("surface.js: three.js applies the sun's shadow in other words than it did (0.187): what moves casts no shadow until the line is found again.");
// A ceiling lamp reaches ten metres and the floor is seventy long, but three.js works every
// lamp's light out for every point, reached or not, and a lamp that is off as well. The first
// light it adds up is a lamp's (point lights come first): that one is skipped where it gives none.
const ADD_LIGHT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const LIGHTS = SHADED.replace(ADD_LIGHT, `if ( directLight.visible ) ${ADD_LIGHT}`);
if (LIGHTS === SHADED || SHADED.indexOf(ADD_LIGHT) > SHADED.indexOf("#if ( NUM_SPOT_LIGHTS > 0 )")) console.error("surface.js: three.js adds up a lamp's light in other words than it did (0.187): every lamp is worked out for every point again, which costs time after dark and nothing else.");

// --- lamps out of doors ------------------------------------------------------------------------
// A street lamp is not a light: every surface adds up every light there is for every point,
// and a place has dozens of lamps. What they give is kept as one picture of the grounds seen
// from above, how much lamp light falls on each spot, and every surface reads its own spot
// from it: the ground, a car, a tree's trunk, whoever walks past, all by the same rule. The
// light is there from the ground up to the lamps' heads and fades out above them, so the
// office floor a storey up gets none. It casts no shadow, and under a roof it is as bright as
// beside it.
//
//   lamplight.lay(pools, { y, tall, colour, strength })   when a place is built: `pools` is
//       [[x, z, radius], …] in metres, a lamp's light on the ground; `y` the ground's height,
//       `tall` how far up the light reaches. Called with nothing, there are no lamps.
//   lamplight.shine(night, tint)   0 by day, 1 when it is dark; `tint` is the colour the sky
//       has darkened everything out of doors by (sky.js), which the lamps' light undoes.
//   lamplight.away(true)   while something else than the office is drawn with these materials
//       (the flight of a journey): no lamp of the place shines on it. `away(false)` ends that.
//
// The picture is one texture for the page, written anew for each place: nothing is made on a journey.
const LAMP_MAP = 512;
const lampMap = new THREE.DataTexture(new Uint8Array(LAMP_MAP * LAMP_MAP), LAMP_MAP, LAMP_MAP, THREE.RedFormat);
lampMap.magFilter = lampMap.minFilter = THREE.LinearFilter;
lampMap.needsUpdate = true;
const lamps = {
  map: { value: lampMap },
  box: { value: new THREE.Vector4() }, // where the picture lies: x and z of its corner, and one over its width and depth
  top: { value: new THREE.Vector2(0, 1) }, // the height at which the light is gone, and one over the height it fades out in
  light: { value: new THREE.Color(0, 0, 0) }, // its colour and strength now: black by day
};
const lampColour = new THREE.Color(0, 0, 0), lampNow = new THREE.Color(0, 0, 0); // the lamps' own colour, and what they give at this hour
let lampsAway = false;
/**
 * The lamps' light and the rooms' are one picture each for the whole page, read by the office
 * that is drawn. A place that is built while another is still the picture (a journey: main.js,
 * `inPieces`) must not lay its light over that one: between `park()` and `settle()` what is
 * laid is kept, and laid when the new office takes the old one's place; `drop()` forgets it.
 */
let parked = null;
export const lights = {
  park() { parked = []; },
  settle() {
    const laid = parked ?? [];
    parked = null;
    for (const lay of laid) lay();
  },
  drop() { parked = null; },
};
export const lamplight = {
  lay(pools = [], given = {}) {
    if (parked) { parked.push(() => lamplight.lay(pools, given)); return; }
    const { y = 0, tall = 3.4, colour = "#ffd9a0", strength = 0.65 } = given;
    const data = lampMap.image.data.fill(0), S = LAMP_MAP;
    lampColour.set(colour).multiplyScalar(pools.length ? strength : 0);
    lamps.top.value.set(y + tall, 1 / 0.8);
    lamps.box.value.set(0, 0, 0, 0);
    if (pools.length) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z, r] of pools) { x0 = Math.min(x0, x - r); z0 = Math.min(z0, z - r); x1 = Math.max(x1, x + r); z1 = Math.max(z1, z + r); }
      const pad = Math.max(x1 - x0, z1 - z0) * (3 / S); // dark at the picture's edge, which is what lies beyond it too
      x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
      const w = x1 - x0, d = z1 - z0, sum = new Float32Array(S * S);
      for (const [x, z, r] of pools) {
        const i0 = Math.max(0, Math.floor(((x - r - x0) / w) * S)), i1 = Math.min(S - 1, Math.ceil(((x + r - x0) / w) * S));
        const j0 = Math.max(0, Math.floor(((z - r - z0) / d) * S)), j1 = Math.min(S - 1, Math.ceil(((z + r - z0) / d) * S));
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) {
            const t = Math.hypot(x0 + ((i + 0.5) / S) * w - x, z0 + ((j + 0.5) / S) * d - z) / r;
            // bright under the lamp and a long skirt round it, which dies away in a curve: the light is
            // level with the dark where it ends, so that no edge shows (falling off straight, it ended in a line)
            if (t < 1) sum[j * S + i] += (t < 0.35 ? 1 - (t / 0.35) * 0.55 : 0.45 * (1 - (t - 0.35) / 0.65)) ** 2.2;
          }
        }
      }
      for (let k = 0; k < sum.length; k++) data[k] = Math.round(255 * Math.sqrt(Math.min(1, sum[k]))); // the root is kept: finer steps where it is dim
      lamps.box.value.set(x0, z0, 1 / w, 1 / d);
    }
    lampMap.needsUpdate = true;
    lampNow.setRGB(0, 0, 0);
    lamps.light.value.setRGB(0, 0, 0);
  },
  shine(night, tint) {
    const k = Math.max(0, night);
    lampNow.setRGB((lampColour.r * k) / Math.max(tint?.r ?? 1, 0.02), (lampColour.g * k) / Math.max(tint?.g ?? 1, 0.02), (lampColour.b * k) / Math.max(tint?.b ?? 1, 0.02));
    lamps.light.value.copy(lampNow).multiplyScalar(lampsAway ? 0 : 1);
  },
  away(gone) {
    if (gone === lampsAway) return;
    lampsAway = gone;
    lamps.light.value.copy(lampNow).multiplyScalar(gone ? 0 : 1);
    roomly.light.value.copy(roomNow).multiplyScalar(gone ? 0 : 1); // nor do its rooms' lights
  },
};
// --- the light of a room -------------------------------------------------------------------------
// After dark a room that somebody is in is lit, all of it, and one that nobody is in is not.
// That is not a lamp of the scene either: a room can be twenty metres long and a dozen can be
// lit at once, and every lamp is added up for every point. It is a second picture from above,
// of the floor this time: how much of the rooms' light falls on each spot. A room's picture
// is made once, when the place is built: all of its floor, and a metre of whatever lies
// beyond that no wall and no closed door keeps the light from, fading out (so it spills
// through a doorway and through glass, and where two rooms are open to each other no line is
// drawn on the floor). What every surface reads is the brightest of the rooms that are lit
// now, each at its own level. A face that stands upright reads the spot a hand's width in
// front of it: the two faces of a wall thinner than a spot of the picture lie in two rooms.
// The light comes from above, has no shadow and no glint, and is the same all over a room.
//
//   roomlight.lay({ rooms, walls, sheets })   when a place is built: `rooms` are lists of
//       [x0, z0, x1, z1] in metres, one list for each room; `walls` the same for what stops
//       light, `sheets` [ax, az, bx, bz] for what is too thin to have two faces (a door's leaf).
//       Called with nothing, no room has a light.
//   roomlight.set(levels)   how far on each room's light is, 0 to 1, in the order of `rooms`.
//   roomlight.shine(night)  0 by day, 1 when it is dark.
//
// While something else than the office is drawn (`lamplight.away`), no room's light shines on it.
const ROOM_MAP = 1024, ROOM_SPILL = 1.0, ROOM_FLOOR = -0.3; // spots along the picture's side; metres a room's light gets beyond its floor; nothing below this height is in a room
const roomData = new Uint8Array(ROOM_MAP * ROOM_MAP);
const roomMap = new THREE.DataTexture(roomData, ROOM_MAP, ROOM_MAP, THREE.RedFormat);
roomMap.magFilter = roomMap.minFilter = THREE.LinearFilter;
roomMap.needsUpdate = true;
const roomly = {
  map: { value: roomMap },
  box: { value: new THREE.Vector4() }, // where the picture lies: x and z of its corner, and one over its width and depth
  light: { value: new THREE.Color(0, 0, 0) }, // its colour and strength now: black by day
};
const roomColour = new THREE.Color(), roomNow = new THREE.Color(0, 0, 0);
let roomMasks = [], roomLevels = [], roomRows = 0;
export const roomlight = {
  lay(given = {}) {
    if (parked) { parked.push(() => roomlight.lay(given)); return; }
    const { rooms = [], walls = [], sheets = [], colour = "#ffe2bd", strength = 0.5 } = given;
    roomColour.set(colour).multiplyScalar(strength);
    roomData.fill(0);
    roomMasks = [];
    roomLevels = rooms.map(() => 0);
    roomRows = 0;
    roomly.box.value.set(0, 0, 0, 0);
    roomMap.needsUpdate = true;
    if (!rooms.length) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [a, b, c, d] of rooms.flat()) { x0 = Math.min(x0, a); z0 = Math.min(z0, b); x1 = Math.max(x1, c); z1 = Math.max(z1, d); }
    const side = (Math.max(x1 - x0, z1 - z0) + 2 * ROOM_SPILL) * (ROOM_MAP / (ROOM_MAP - 8)), t = side / ROOM_MAP; // dark at the picture's edge, which is what lies beyond it too
    x0 -= ROOM_SPILL + 4 * t; z0 -= ROOM_SPILL + 4 * t;
    roomly.box.value.set(x0, z0, 1 / side, 1 / side);
    const S = ROOM_MAP, col = (x) => Math.max(0, Math.min(S - 1, Math.floor((x - x0) / t))), row = (z) => Math.max(0, Math.min(S - 1, Math.floor((z - z0) / t)));
    roomRows = row(z1 + ROOM_SPILL) + 3;
    // every spot that something lightproof stands on, however little of it
    const stopped = new Uint8Array(S * S);
    for (const [a, b, c, d] of walls) for (let j = row(b); j <= row(d - 1e-6); j++) stopped.fill(1, j * S + col(a), j * S + col(c - 1e-6) + 1);
    for (const [ax, az, bx, bz] of sheets) {
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / (t / 2));
      for (let k = 0; k <= steps; k++) stopped[row(az + ((bz - az) * k) / steps) * S + col(ax + ((bx - ax) * k) / steps)] = 1;
    }
    const reach = Math.round(ROOM_SPILL / t), far = new Int16Array(S * S);
    for (const rects of rooms) {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const [p, q, r, u] of rects) { a = Math.min(a, p); b = Math.min(b, q); c = Math.max(c, r); d = Math.max(d, u); }
      const i0 = Math.max(0, col(a) - reach - 1), j0 = Math.max(0, row(b) - reach - 1), i1 = Math.min(S - 1, col(c) + reach + 1), j1 = Math.min(S - 1, row(d) + reach + 1);
      const w = i1 - i0 + 1, h = j1 - j0 + 1, data = new Uint8Array(w * h);
      for (let j = j0; j <= j1; j++) far.fill(-1, j * S + i0, j * S + i1 + 1);
      // the room's own floor: every spot whose middle lies on it
      const spots = (rects, each) => {
        for (const [p, q, r, u] of rects) {
          for (let j = Math.max(j0, Math.ceil((q - z0) / t - 0.5)), jn = Math.min(j1, Math.floor((u - z0) / t - 0.5)); j <= jn; j++) {
            for (let i = Math.max(i0, Math.ceil((p - x0) / t - 0.5)), n = Math.min(i1, Math.floor((r - x0) / t - 0.5)); i <= n; i++) each(i, j);
          }
        }
      };
      spots(rects, (i, j) => {
        far[j * S + i] = 0;
        data[(j - j0) * w + i - i0] = 255;
      });
      // And from its rim, spot by spot, as far as the light spills where nothing stops it.
      // (From the rim only: the spots inside have nowhere to spill to, and in a small place,
      // where a spot is 3 cm, a room is half a million of them: 290 ms of a journey's long frame.)
      let edge = [];
      spots(rects, (i, j) => {
        const at = j * S + i;
        if ((i < i1 && far[at + 1] < 0) || (i > i0 && far[at - 1] < 0) || (j < j1 && far[at + S] < 0) || (j > j0 && far[at - S] < 0)) edge.push(at);
      });
      const DI = [1, -1, 0, 0], DJ = [0, 0, 1, -1];
      for (let step = 1; step <= reach && edge.length; step++) {
        const next = [], lit = Math.round(255 * (1 - step / (reach + 1)) ** 2);
        for (const at of edge) {
          const i = at % S, j = (at - i) / S;
          for (let k = 0; k < 4; k++) {
            const ni = i + DI[k], nj = j + DJ[k], n = nj * S + ni;
            if (ni < i0 || ni > i1 || nj < j0 || nj > j1 || far[n] >= 0 || stopped[n]) continue;
            far[n] = step;
            data[(nj - j0) * w + ni - i0] = lit;
            next.push(n);
          }
        }
        edge = next;
      }
      roomMasks.push({ i0, j0, w, h, data });
    }
  },
  set(levels) {
    let changed = false;
    for (let k = 0; k < roomMasks.length; k++) {
      const level = Math.round(Math.max(0, Math.min(1, levels[k] ?? 0)) * 64) / 64;
      if (level !== roomLevels[k]) { roomLevels[k] = level; changed = true; }
    }
    if (!changed) return;
    roomData.fill(0, 0, roomRows * ROOM_MAP);
    roomMasks.forEach(({ i0, j0, w, h, data }, k) => {
      const level = roomLevels[k];
      if (!level) return;
      for (let j = 0; j < h; j++) {
        for (let i = 0, at = (j0 + j) * ROOM_MAP + i0, from = j * w; i < w; i++, at++) {
          const v = data[from + i] * level;
          if (v > roomData[at]) roomData[at] = v;
        }
      }
    });
    roomMap.needsUpdate = true;
  },
  shine(night) {
    roomNow.copy(roomColour).multiplyScalar(Math.max(0, night));
    roomly.light.value.copy(roomNow).multiplyScalar(lampsAway ? 0 : 1);
  },
};
const LAMP_PARS = /* glsl */ `
uniform sampler2D lampMap;
uniform vec4 lampBox;
uniform vec2 lampTop;
uniform vec3 lampLight;
uniform sampler2D roomMap;
uniform vec4 roomBox;
uniform vec3 roomLight;
varying vec3 vLampAt;`;
// Added to what leaves a surface: its own colour (which the sky has darkened, and \`lampLight\` undoes that) in the lamps' light.
const LAMP_LIT = /* glsl */ `
if ( lampLight.r > 0.0 ) {
  float lampLow = ( lampTop.x - vLampAt.y ) * lampTop.y;
  if ( lampLow > 0.0 ) {
    float lamp = texture2D( lampMap, ( vLampAt.xz - lampBox.xy ) * lampBox.zw ).r;
    lamp *= lamp * min( lampLow, 1.0 ) * ( 0.6 + 0.4 * inverseTransformDirection( normal, viewMatrix ).y );
    outgoingLight += diffuseColor.rgb * lampLight * lamp;
  }
}
if ( roomLight.r > 0.0 && vLampAt.y > float( ${ROOM_FLOOR} ) ) {
  vec3 faces = inverseTransformDirection( normal, viewMatrix );
  float room = texture2D( roomMap, ( vLampAt.xz + faces.xz * 0.25 - roomBox.xy ) * roomBox.zw ).r;
  outgoingLight += diffuseColor.rgb * roomLight * room * ( 0.62 + 0.38 * faces.y );
}`;
const LAMP_AT = /* glsl */ `
vec4 lampAt = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
lampAt = instanceMatrix * lampAt;
#endif
vLampAt = ( modelMatrix * lampAt ).xyz;`;

/**
 * Gives `material` this file's own changes to its shader (`own`), under `name`, and leaves it
 * open to more: whoever sets `onBeforeCompile` on it afterwards, as three.js has it, adds to
 * ours instead of replacing them, and the material is then told apart from its plain siblings
 * by what was added. (Under one fixed name the graphics card's program for a plain surface
 * was handed to the lawn, which adds lying snow to its shader, and the lawn stayed green.)
 */
function fitted(material, name, own) {
  let theirs = null;
  const both = (shader, renderer) => {
    if (shader.fitted) return; // called again from inside their own hook, which kept ours and goes on with theirs
    shader.fitted = true;
    own(shader);
    theirs?.(shader, renderer);
  };
  Object.defineProperty(material, "onBeforeCompile", { configurable: true, get: () => both, set: (hook) => { if (hook !== both) theirs = hook; } });
  material.customProgramCacheKey = () => (theirs ? `${name} and ${theirs}` : name);
  return material;
}

/** Has a material's surfaces take the shadows of what moves, and the light of the lamps out of doors. */
function shadowed(shader) {
  shader.uniforms.movingMap = moving.map;
  shader.uniforms.movingOn = moving.on;
  shader.uniforms.lampMap = lamps.map;
  shader.uniforms.lampBox = lamps.box;
  shader.uniforms.lampTop = lamps.top;
  shader.uniforms.lampLight = lamps.light;
  shader.uniforms.roomMap = roomly.map;
  shader.uniforms.roomBox = roomly.box;
  shader.uniforms.roomLight = roomly.light;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vLampAt;")
    .replace("#include <project_vertex>", `#include <project_vertex>${LAMP_AT}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <shadowmap_pars_fragment>", `#include <shadowmap_pars_fragment>\n${MOVING_SHADE}${LAMP_PARS}`)
    .replace("#include <lights_fragment_begin>", LIGHTS)
    .replace("#include <opaque_fragment>", `${LAMP_LIT}\n#include <opaque_fragment>`);
}

/**
 * The material for what a Batch merged. Roughness and metal are read per vertex from the
 * `finish` attribute every part of a Batch carries, so one material does steel, cloth and paint.
 * `within: [x0, z0, x1, z1]` (the world's metres) is for what comes and goes at the edge of a
 * model's tile: nothing of it is drawn outside that rectangle, so a car is cut off where the
 * ground ends. It is a program of its own, and its inside is drawn too, all of one dark: what
 * is cut is open, and one looks into it as into the section of a model.
 */
export function painted({ within = null, ...options } = {}) {
  const box = within && { value: new THREE.Vector4(...within) };
  return fitted(new THREE.MeshStandardMaterial({ vertexColors: true, ...(within ? { side: THREE.DoubleSide } : {}), ...options }), within ? "painted within" : "painted", (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 finish;\nvarying vec2 vFinish;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = finish;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFinish;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;");
    shadowed(shader);
    if (!within) return;
    shader.uniforms.withinBox = box;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec4 withinBox;")
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${WITHIN}`)
      .replace("#include <opaque_fragment>", "if ( ! gl_FrontFacing ) outgoingLight = vec3( 0.045, 0.05, 0.06 );\n#include <opaque_fragment>");
  });
}
/** What leaves out every point outside `withinBox`, for a shader that knows where in the world it is as `vLampAt`. */
const WITHIN = "if ( vLampAt.x < withinBox.x || vLampAt.z < withinBox.y || vLampAt.x > withinBox.z || vLampAt.z > withinBox.w ) discard;";

/** A lit material of one colour or one texture: `rough` and `metal` as in `paint`, the rest as three.js has it. */
export function surface({ rough = ROUGH, metal = 0, ...options } = {}) {
  return fitted(new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal, ...options }), "surface", shadowed);
}

/**
 * Glass. `opacity` is how much of its own colour a pane puts over what is behind it; what it
 * reflects (the sky, a lamp, the sun) is added in full, as on a real pane, where the reflection
 * is no fainter for the glass being clear. Fog is left out: a pane this clear has none to show.
 */
export function glazing({ opacity = 0.2, rough = 0.06, ...options } = {}) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: rough, metalness: 0, opacity, transparent: true, depthWrite: false, fog: false,
    // the shader hands over colour already multiplied by how much of the background it covers
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    ...options,
  });
  return fitted(material, "glazing", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
      #include <opaque_fragment>
      float covers = clamp(max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)), 0.0, 1.0);
      gl_FragColor = vec4((outgoingLight - totalSpecular) * diffuseColor.a + totalSpecular, diffuseColor.a + covers * (1.0 - diffuseColor.a));`);
  });
}
