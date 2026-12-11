// Daylight from the real clock: where the sun is right now over the place the office is in
// decides the light, the shadows, how dark it is outside and how much the lamps glow. The
// weather the office has been told about takes its share of that light away.
import * as THREE from "three";
import { MOVING, lamplight, moving } from "./surface.js";
import { gloom } from "./weather.js";

/**
 * Sun elevation and azimuth (radians; azimuth clockwise from north) for a moment in time at a
 * place on Earth, given as { latitude, longitude } in degrees (north and east are positive).
 */
export function sunPosition(date, { latitude, longitude }) {
  const LAT = (latitude * Math.PI) / 180, LON = longitude;
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86_400_000;
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const g = ((2 * Math.PI) / 365) * (day - 1 + (hours - 12) / 24);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const equation = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const hourAngle = (((hours * 60 + equation + 4 * LON) / 4 - 180) * Math.PI) / 180;
  const elevation = Math.asin(Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(hourAngle));
  const azimuth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(LAT) - Math.tan(decl) * Math.cos(LAT)) + Math.PI;
  return { elevation, azimuth };
}

const smooth = (lo, hi, x) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t, out) => out.copy(a).lerp(b, t);

const NIGHT_SKY = new THREE.Color("#0a1020"), DAY_SKY = new THREE.Color("#8fc0ea"), GOLD_SKY = new THREE.Color("#f2c9a2");
const NIGHT_HAZE = new THREE.Color("#1c2740"), DAY_HAZE = new THREE.Color("#dfeaf1"), GOLD_HAZE = new THREE.Color("#f7d9b4");
const LOW_SUN = new THREE.Color("#ffd3a6"), HIGH_SUN = new THREE.Color("#fff6ea");
const DIM_LIGHT = new THREE.Color("#c3cdea"), DAY_LIGHT = new THREE.Color("#e8eff6");
const DIM_BOUNCE = new THREE.Color("#5e6272"), DAY_BOUNCE = new THREE.Color("#c4c1b8");
const NIGHT_TINT = new THREE.Color("#323e62"), WHITE = new THREE.Color("#ffffff");
const MOON = new THREE.Color("#a9bdf0");
const OVERCAST = new THREE.Color("#8f989f"), OVERCAST_HAZE = new THREE.Color("#c3c9ce");
const grey = new THREE.Color();
const FOG = { near: 170, far: 760 }; // on a clear day
/** How soft the edge of a shadow is, in steps of the shadow map (about 2.5 cm each over an office floor). */
const SHADOW_EDGE = 2.6;
/** How much of the sky's own picture lights the office, beside the even light from above and below. */
const SKY_SHARE = 0.5;
/** The shadow picture of what moves, pixels a side, as many as the sun's own, which it spans: a pixel is some 2.5 cm of floor (at half as many a shadow had steps close up; drawing it costs the same, 0.25 ms). */
const MOVING_SIZE = 4096;

/**
 * The colour of the haze along the horizon at `date` over a place ({ latitude, longitude }),
 * under a clear sky, as "#rrggbb": what the sky will be, for whoever has to show something
 * before there is one.
 */
export function hazeAt(date, where) {
  const { elevation } = sunPosition(date, where);
  const gold = smooth(-0.12, 0.02, elevation) * (1 - smooth(0.08, 0.3, elevation));
  return `#${mix(NIGHT_HAZE, DAY_HAZE, smooth(-0.1, 0.1, elevation), new THREE.Color()).lerp(GOLD_HAZE, gold * 0.7).getHexString()}`;
}

export class Sky {
  /** @param office what buildOffice returned: the sun is the one over `office.place` */
  constructor(scene, renderer, office) {
    this.scene = scene;
    this.renderer = renderer;
    scene.background = new THREE.Color();
    // Distance fades into haze, so the grounds have no edge and far things look far.
    scene.fog = new THREE.Fog("#ffffff", FOG.near, FOG.far);
    // The sky itself: haze at the horizon deepening to blue overhead, and stars after dark.
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, haze: { value: new THREE.Color() } },
      vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 haze; varying float h; void main() { gl_FragColor = vec4(mix(haze, top, smoothstep(0.0, 0.5, h)), 1.0);\n#include <colorspace_fragment>\n}",
    }));
    this.dome.renderOrder = -2;
    const stars = [];
    for (let i = 0; i < 700; i++) {
      const a = Math.random() * Math.PI * 2, up = 0.03 + Math.random() ** 1.6 * 0.95, flat = Math.sqrt(1 - up * up);
      stars.push(Math.sin(a) * flat * 1700, up * 1700, Math.cos(a) * flat * 1700);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
      color: "#ffffff", size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));
    this.stars.renderOrder = -1;
    scene.add(this.dome, this.stars);
    this.hemi = new THREE.HemisphereLight();
    this.sun = new THREE.DirectionalLight();
    const shadow = this.sun.shadow;
    shadow.mapSize.set(4096, 4096);
    Object.assign(shadow.camera, { near: 1, far: 320 });
    shadow.bias = -0.0004;
    shadow.normalBias = 0.03;
    shadow.radius = SHADOW_EDGE;
    scene.add(this.hemi, this.sun, this.sun.target);
    // People move and the sun's shadow picture is not drawn again for them: they get one of
    // their own (surface.js says how every surface reads it), drawn with the sun's own camera.
    this.cast = new THREE.WebGLRenderTarget(MOVING_SIZE, MOVING_SIZE, { depthTexture: new THREE.DepthTexture(MOVING_SIZE, MOVING_SIZE) });
    // (read as the sun's own picture is: the card compares and blends, which is what gives the shadow a soft edge)
    this.cast.depthTexture.compareFunction = THREE.LessEqualCompare;
    this.cast.depthTexture.minFilter = this.cast.depthTexture.magFilter = THREE.LinearFilter;
    this.castCamera = new THREE.OrthographicCamera();
    this.castCamera.layers.set(MOVING);
    this.castCamera.matrixAutoUpdate = this.castCamera.matrixWorldAutoUpdate = false; // it is the sun's camera, matrix for matrix
    this.castWith = new THREE.MeshBasicMaterial({ colorWrite: false }); // only how far away things are is kept
    this.casting = false;
    moving.map.value = this.cast.depthTexture;
    this.tint = new THREE.Color();
    // What shiny things mirror, and a share of the light from all round: the sky as it is now,
    // over ground the colour of what the daylight bounces off. Drawn again whenever the light is set.
    this.mirrored = new THREE.Scene();
    this.mirrored.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: this.dome.material.uniforms.top, haze: this.dome.material.uniforms.haze, ground: { value: new THREE.Color() } },
      vertexShader: "varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      // Most of its blue is taken out: indoors a desk mirrors a ceiling as bright as the sky, which this office has only in the mind.
      fragmentShader: "uniform vec3 top; uniform vec3 haze; uniform vec3 ground; varying float h; void main() { vec3 c = h > 0.0 ? mix(haze, top, smoothstep(0.0, 0.5, h)) : mix(haze, ground, smoothstep(0.0, -0.12, h)); gl_FragColor = vec4(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.3), 1.0); }",
    })));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    scene.environmentIntensity = SKY_SHARE;
    // The office is told where the camera is before every frame (build.js `watch`).
    const before = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      before.apply(scene, args);
      if (this.casting) return; // that is the sun looking, not the camera
      this.office.watch?.(args[2]);
    };
    this.setOffice(office);
  }

  /** The office this sky is over, at the start and after every journey. Call `update` afterwards. */
  setOffice(office) {
    if (this.office) this.office.onWeather = null;
    this.office = office;
    // The office says when the weather turns, so the light follows at once and not at the next tick of the clock.
    office.onWeather = () => { if (this.date) this.update(this.date); };
    // Shadows are worked out for the floor and a little of the grounds round it, however big the place is.
    const reach = office.extent ?? { x: 38, z: 16 };
    const camera = this.sun.shadow.camera, x = Math.max(50, reach.x + 12), z = Math.max(34, reach.z + 18);
    Object.assign(camera, { left: -x, right: x, top: z, bottom: -z });
    camera.updateProjectionMatrix();
  }

  /**
   * Draws the shadows of whatever moves (everything on the MOVING layer) as the sun casts them
   * now. Call it when somebody has moved; between calls the shadows stay where they were.
   */
  castMoving() {
    moving.on.value = this.sun.castShadow && this.sun.intensity > 0 ? 1 : 0;
    if (!moving.on.value) return;
    const { renderer, scene } = this, shadow = this.sun.shadow, from = shadow.camera, to = this.castCamera;
    shadow.updateMatrices(this.sun);
    to.projectionMatrix.copy(from.projectionMatrix);
    to.projectionMatrixInverse.copy(from.projectionMatrixInverse);
    to.matrixWorld.copy(from.matrixWorld);
    to.matrixWorldInverse.copy(from.matrixWorldInverse);
    const target = renderer.getRenderTarget(), due = renderer.shadowMap.needsUpdate, override = scene.overrideMaterial, background = scene.background;
    renderer.shadowMap.needsUpdate = false; // the sun's own shadows wait for the frame itself: drawn from here they would hold nothing but people
    scene.overrideMaterial = this.castWith;
    scene.background = null;
    this.casting = true;
    renderer.setRenderTarget(this.cast);
    renderer.render(scene, to);
    renderer.setRenderTarget(target);
    this.casting = false;
    scene.background = background;
    scene.overrideMaterial = override;
    renderer.shadowMap.needsUpdate = due;
  }

  /**
   * Runs `during` with the sun casting shadows or not, and leaves it as it was. Whether it
   * does is one of the things the graphics card's programs differ by: this is for having the
   * other ones made ready ahead of dusk and dawn.
   */
  withShadows(casts, during) {
    const was = this.sun.castShadow;
    this.sun.castShadow = casts;
    try { during(); } finally { this.sun.castShadow = was; }
  }

  /** Sets the light for `date`. Plan-up is taken to be north. */
  update(date) {
    this.date = date;
    const { elevation, azimuth } = sunPosition(date, this.office.place);
    const day = smooth(-0.1, 0.1, elevation);
    // `dim` is the share of daylight the weather takes, `sight` how far one can see through it
    const { dim, sight } = gloom(this.office.weather ?? { kind: "clear", intensity: 0 });
    const gold = smooth(-0.12, 0.02, elevation) * (1 - smooth(0.08, 0.3, elevation)) * (1 - dim);
    // What the lamps go by, indoors and out: the sun alone. Cloud and rain dim the daylight
    // (below) but turn no lamp on: six lamps in the scene cost a frame a third again, and
    // by day that bought a light nobody could tell from the day's.
    this.day = day;

    const { top, haze } = this.dome.material.uniforms;
    mix(NIGHT_SKY, DAY_SKY, day, top.value).lerp(GOLD_SKY, gold * 0.3);
    mix(NIGHT_HAZE, DAY_HAZE, day, haze.value).lerp(GOLD_HAZE, gold * 0.7);
    if (dim > 0) { // overcast: one flat grey from the horizon up, as bright as the hour allows
      const cover = Math.min(1, dim * 1.6), hour = 0.1 + 0.9 * day;
      top.value.lerp(grey.copy(OVERCAST).multiplyScalar(hour), cover);
      haze.value.lerp(grey.copy(OVERCAST_HAZE).multiplyScalar(hour * (1 - 0.25 * dim)), cover);
    }
    this.scene.background.copy(haze.value);
    this.scene.fog.color.copy(haze.value);
    this.scene.fog.near = 12 + (FOG.near - 12) * sight ** 1.5;
    this.scene.fog.far = 90 + (FOG.far - 90) * sight;
    this.stars.material.opacity = (1 - day) ** 2 * 0.9 * Math.max(0, 1 - dim * 1.6);
    this.stars.visible = day < 0.98 && dim < 0.6;
    const up = Math.max(0.12, Math.sin(Math.max(elevation, 0)));
    const flat = Math.cos(Math.max(elevation, 0.12));
    this.sun.position.set(Math.sin(azimuth) * flat * 150, up * 150, -Math.cos(azimuth) * flat * 150);
    mix(LOW_SUN, HIGH_SUN, smooth(0.0, 0.3, elevation), this.sun.color).lerp(WHITE, dim * 0.6);
    this.sun.intensity = day * (1.2 + 2.2 * Math.sin(Math.max(elevation, 0))) * (1 - 0.85 * dim);
    this.sun.castShadow = day > 0.05;
    // Under cloud the light comes from the whole sky: shadows are faint and their edges wide.
    const veil = Math.min(1, dim * 1.6);
    this.sun.shadow.intensity = 1 - 0.7 * veil;
    this.sun.shadow.radius = SHADOW_EDGE * (1 + 1.5 * veil);
    if (day < 0.02) { // the same lamp does duty as the moon, so the grounds keep some shape at night
      this.sun.position.set(-70, 120, 60);
      this.sun.color.copy(MOON);
      this.sun.intensity = 0.45 * (1 - 0.6 * dim);
    }

    // After dark the room falls back to a dim, cool wash; the lamps over people do the rest.
    mix(DIM_LIGHT, DAY_LIGHT, day, this.hemi.color);
    mix(DIM_BOUNCE, DAY_BOUNCE, day, this.hemi.groundColor);
    // By day the sky gives part of the light that comes from all round (the mirror below), and
    // this lamp gives that much less. After dark the sky has none to give, and the lamp keeps its own.
    this.hemi.intensity = (1.25 + 1.35 * day) * (1 - 0.22 * dim * day) * (1 - SKY_SHARE * 0.5 * day);
    this.mirrored.children[0].material.uniforms.ground.value.copy(this.hemi.groundColor).multiplyScalar(0.3 + 0.5 * day);
    const mirror = this.pmrem.fromScene(this.mirrored, 0, 0.1, 20, { size: 128 });
    this.scene.environment = mirror.texture;
    this.mirror?.dispose();
    this.mirror = mirror;

    // Everything outside the windows goes dark with the sky, and dull under cloud.
    mix(NIGHT_TINT, WHITE, day, this.tint).multiplyScalar(1 - 0.2 * dim);
    for (const { material, base } of this.office.outsideMaterials) material.color.copy(base).multiply(this.tint);
    lamplight.shine(1 - this.day, this.tint); // the lamps out of doors light what the tint has darkened
    this.office.setNight(1 - this.day);
    this.renderer.shadowMap.needsUpdate = true;
  }
}
