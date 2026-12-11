// Cars, for whatever street or car park a place has outside. No place is named here.
//
//   car(into, make, colour, { y = 0, plate = "eu", taxi = false, …what it has besides })
//       draws one into the frame the batch `into` is in, so a place writes
//       `b.in(x, z, ry, (c) => car(c, "estate", "#2f62b3", { y: Y }))`. Its nose points
//       towards +z and its wheels stand on height `y`. `colour` is its paint: a colour (a plain
//       lacquer) or a `paint` with a finish of its own (PAINTWORK has the ones cars come in);
//       `plate` is "eu" (a long white plate with a blue band, front and back) or "us" (a small
//       one, front and back); `taxi` puts a sign on its roof.
//       `wheels: false` leaves the wheels out, for one that drives: its axles are then meshes
//       of the place's own, each drawn with `axle` and turned as it goes.
//       What it has besides, each left out unless asked for:
//         roof      the roof in another paint (a colour or a `paint`): two tones, or a soft top
//         rim       "alloy" (five spokes), "dark" (the same in anthracite), "steel" (black, with
//                   a cap on the hub) or "disc" (a cover right across); a make has one it comes with
//         glass     "tint" (nearly black) or "light"
//         box       a box on bars across the roof (true: black; or its colour); only on a roof long enough
//         ladder    a ladder on bars across the roof, as a tradesman's van has; only on a long roof
//         stripe    a band in this colour along the blank side of a van
//         spoiler   a wing on the tail or a lip on the roof's end, on the makes that have a place for one
//         canopy    a hard top with windows over the bed of a make that has a bed
//         cover     a cover drawn flat over the bed
//   axle(into, make, { rim })
//       one axle of a make, wheel to wheel, about the line it turns on (x, through the frame's
//       origin). A place makes a mesh of it, puts one at each of MAKES[make].axles, `wheel`
//       above the ground, and turns it about x by the distance covered over `wheel`.
//   carSnow(into, make, { y = 0, box, canopy, cover })
//       the snow that lies on a parked one (roof, bonnet, boot or bed), for a place's snow batch;
//       told what the car has on it, it lies on that too.
//   MAKES
//       hatch, saloon, estate, suv, pickup, van, and city (short and tall), coupe (low, a long
//       bonnet, a fast roof), mpv (one box), kei (a little lorry with its cab over the front
//       wheels), beetle (round, as small cars once were), crew (a pickup with four doors and a
//       short bed), offroad (square, with its spare wheel on the tail). Of each: `half` (half
//       its length), `wide`, `tall`, `wheel` (the radius of one), `axles` ([front, rear], z of
//       each), and `eyes` and `tails`: [x, y, z] of a headlamp and of a tail lamp above the
//       ground it stands on, x to either side, where a place hangs the glow of one that drives
//       after dark.
//   PAINTWORK, carPaint(rnd, { vivid }), anyCar(rnd, { makes, plate, vivid })
//       the paints cars come in, by name; one of them as a street has them (mostly white, black,
//       silver and grey, some blue and red, now and then something loud; `vivid` above 1 has
//       more of what is not grey), for one throw of a place's seeded dice; and a whole car:
//       { make, colour, options }, the make by the weights a place gives ({ hatch: 3, van: 1 }),
//       the options what such a make is seen with. It takes the same number of throws every
//       time, so what a car is moves nothing else, and it is the same car on every load:
//           const a = anyCar(dice, { makes: { estate: 3, city: 2 }, plate: "eu" });
//           b.in(x, z, ry, (c) => car(c, a.make, a.colour, { ...a.options, y: Y }));
//           snow.in(x, z, ry, (s) => carSnow(s, a.make, { ...a.options, y: Y }));
//
// A car is 610 to 696 triangles (`batch.triangles` before and after says exactly) in ten or so
// parts of one paint each, what it has besides at most 36 more, and its snow 20 to 50. Its shapes are
// worked out once for a make, the first time one is drawn, and kept for the page: drawing a
// car writes them into the batch and makes nothing. A make that is not in MAKES is refused in words.
//
// How one is put together. The body is a side outline pushed across the car: the bumpers, the
// bonnet and the boot are in the outline, and so are the wheel arches, cut into it. Where the
// side meets what lies across, the edge is cut off and the paint turns over on the cut (normals
// that turn across it, as a box of geo.js has): a little along the bonnet and the belt, a hand's
// width at the nose and the tail, so that from above a car has round corners and is not a
// brick. The cabin is a second outline on top of the first that narrows towards the roof. Its
// windows, the lamps (which go round the corners, the part on the side of a headlamp being the
// indicator), the grille, the plates and the shut lines and handles of the doors are panes laid
// a centimetre proud of that skin, so the pillars between the windows are the body's own
// paint. An axle is one roller of rubber from side to side with a rim let into either end,
// worked out once about the line it turns on and put at both axles; the
// dark of the arch behind it is the part of the body's outline that runs round the wheel. A
// car is closed underneath, which nobody sees, because the sun's shadow is cast by what faces
// away from it.
import * as THREE from "three";
import { paint } from "../geo.js";

const SNOW = "#f3f6f9";
// What a car is made of besides its paint: lacquer under a clear coat, dark glass (not as smooth
// as glass is: a pane is flat, and one that mirrors a low sun whole is a white flare in the glow), rubber,
// the black of an arch, alloy, chrome, black plastic, the lenses of its lamps (a headlamp's is
// silvered glass, which shows on white paint too), a plate.
const lacquer = (colour) => paint(colour, 0.44);
/** Paint with metal in it: smoother, and it takes the sky's light as metal does. */
const metallic = (colour) => paint(colour, 0.36, 0.4);
const GLASS = paint("#1c2732", 0.4, 0.1), TINT = paint("#0c1014", 0.4, 0.1), LIGHT_GLASS = paint("#3d5163", 0.4, 0.1), RUBBER = paint("#17181b", 0.95), ARCH = paint("#0c0d0f", 1);
const ALLOY = paint("#c4c9cf", 0.36, 1), CHROME = paint("#d5d9dd", 0.2, 1), TRIM = paint("#25272b", 0.6);
const HEADLAMP = paint("#d3dae0", 0.12, 0.6), TAILLAMP = paint("#b3241f", 0.25), AMBER = paint("#e8922a", 0.25), SIGN = paint("#f2c230", 0.35), PLATE = paint("#f2f2ee", 0.5), EURO = paint("#2f55a8", 0.5);
// And what only some have: an anthracite rim, a steel wheel's black, the box on a roof, the cloth of a soft top.
const DARK_RIM = paint("#3b3e44", 0.4, 0.8), STEEL_RIM = paint("#1d1f22", 0.6, 0.3), BOX = paint("#1a1b1e", 0.3), CLOTH = paint("#1f2023", 0.9);
/** How far a pane (glass, a lamp, a shut line) lies above the skin it is on: enough for the depth of the far end of a street. */
const PROUD = 0.009;
/** How far the cabin's edges are eased, how many stretches an arch is cut in, and how many sides a wheel has. */
const CAB_EASE = 0.028, ARCH_STEPS = 10, WHEEL_SIDES = 18;

/**
 * The makes, in metres, nose towards +z, y above the ground.
 *   half, wide, wheel, axles, sill      half the length, the width, a wheel's radius, the axles' z, the body's underside
 *   top                                 the body's outline from the nose's lower edge up, back over the top and down
 *                                       the tail, as [z, y, ease]: `ease` is how far the paint turns over there from
 *                                       the side to what lies across (much at the nose and the tail, whose corners
 *                                       are round as seen from above; a little along the bonnet and the belt)
 *   cab, cabWide                        the cabin's outline from the foot of the windscreen back to the foot of the
 *                                       rear screen, and half its width at the belt and at the roof
 *   glass                               the side windows from the front, [z0, z1] each: null follows the windscreen
 *                                       or the rear screen
 *   doors                               z of every shut line down the side
 *   lamps, rear                         [x0, x1, y0, y1] of a headlamp and of a tail lamp: one that reaches the
 *                                       corner goes round it
 *   plates                              y of the front one and of the rear one
 *   rails, cladding, bed, chrome, bumpers, backDoors, slide     what only some have
 *   grille: false                       none between the lamps (its engine is behind)
 *   rearGlass                           how much of the way down the rear screen is glass, where that is not all of it
 *   rim                                 the wheel it comes with, where that is not an alloy
 *   panel                               [z0, z1, y0, y1] of the blank side of a van's box, where a stripe goes
 *   wing                                [z, y, lift] of a spoiler: its blade's middle, and how high it stands on its feet (0: it lies on the roof's end)
 *   spare                               the height of the middle of the spare wheel on its tail
 */
const SPECS = {
  hatch: {
    half: 2.02, wide: 1.76, wheel: 0.31, axles: [1.27, -1.28], sill: 0.2,
    top: [[1.9, 0.2, 0], [2.02, 0.33, 0.1], [2.02, 0.53, 0.15], [1.99, 0.67, 0.15], [1.88, 0.77, 0.09], [1.45, 0.86, 0.045], [0.9, 0.94, 0.045],
      [-1.6, 0.97, 0.045], [-1.92, 0.94, 0.07], [-2.02, 0.82, 0.11], [-2.02, 0.35, 0.09], [-1.9, 0.2, 0]],
    cab: [[1.0, 0.89], [0.3, 1.4], [-0.45, 1.455], [-1.28, 1.42], [-1.86, 0.93]], cabWide: [0.81, 0.67],
    glass: [[null, -0.2], [-0.29, null]], doors: [0.86, -0.245, -1.02], lamps: [0.4, 0.9, 0.56, 0.68], rear: [0.5, 0.9, 0.72, 0.9], plates: [0.4, 0.56],    wing: [-1.34, 1.4, 0],
  },
  saloon: {
    half: 2.3, wide: 1.8, wheel: 0.33, axles: [1.42, -1.4], sill: 0.2,
    top: [[2.18, 0.2, 0], [2.3, 0.33, 0.1], [2.3, 0.52, 0.16], [2.27, 0.66, 0.16], [2.16, 0.755, 0.09], [1.6, 0.85, 0.045], [1.0, 0.93, 0.045],
      [-1.35, 0.96, 0.045], [-2.1, 0.945, 0.06], [-2.26, 0.89, 0.1], [-2.3, 0.76, 0.14], [-2.3, 0.35, 0.1], [-2.18, 0.2, 0]],
    cab: [[1.08, 0.89], [0.32, 1.385], [-0.3, 1.43], [-0.86, 1.4], [-1.56, 0.93]], cabWide: [0.83, 0.68],
    glass: [[null, -0.24], [-0.33, null]], doors: [0.94, -0.285, -1.2], lamps: [0.42, 0.9, 0.56, 0.67], rear: [0.46, 0.9, 0.7, 0.84], plates: [0.4, 0.55],
  },
  estate: {
    half: 2.35, wide: 1.8, wheel: 0.33, axles: [1.45, -1.4], sill: 0.2,
    top: [[2.23, 0.2, 0], [2.35, 0.33, 0.1], [2.35, 0.52, 0.16], [2.32, 0.66, 0.16], [2.21, 0.755, 0.09], [1.65, 0.85, 0.045], [1.03, 0.93, 0.045],
      [-1.95, 0.97, 0.045], [-2.27, 0.945, 0.07], [-2.35, 0.83, 0.11], [-2.35, 0.35, 0.09], [-2.23, 0.2, 0]],
    cab: [[1.1, 0.89], [0.34, 1.4], [-0.6, 1.45], [-1.92, 1.425], [-2.26, 0.94]], cabWide: [0.83, 0.69],
    glass: [[null, -0.22], [-0.31, -1.22], [-1.31, null]], doors: [0.97, -0.265, -1.26], lamps: [0.42, 0.9, 0.56, 0.67], rear: [0.56, 0.9, 0.74, 0.92], plates: [0.4, 0.58],
    rails: [-0.05, -1.75],
  },
  suv: {
    half: 2.3, wide: 1.88, wheel: 0.37, axles: [1.4, -1.38], sill: 0.28,
    top: [[2.18, 0.28, 0], [2.3, 0.42, 0.09], [2.3, 0.74, 0.14], [2.26, 0.92, 0.14], [2.13, 1.0, 0.08], [1.6, 1.06, 0.045], [1.04, 1.11, 0.045],
      [-1.9, 1.14, 0.045], [-2.23, 1.11, 0.07], [-2.3, 0.97, 0.1], [-2.3, 0.45, 0.08], [-2.18, 0.28, 0]],
    cab: [[1.12, 1.06], [0.44, 1.66], [-0.5, 1.715], [-1.8, 1.685], [-2.2, 1.1]], cabWide: [0.87, 0.73],
    glass: [[null, -0.2], [-0.29, -1.16], [-1.25, null]], doors: [0.9, -0.245, -1.14], lamps: [0.46, 0.95, 0.76, 0.9], rear: [0.6, 0.95, 0.9, 1.1], plates: [0.52, 0.74],
    rails: [0.0, -1.7], cladding: true,
  },
  pickup: {
    half: 2.75, wide: 1.96, wheel: 0.4, axles: [1.75, -1.75], sill: 0.34,
    top: [[2.64, 0.34, 0], [2.75, 0.48, 0.07], [2.75, 0.9, 0.1], [2.72, 1.09, 0.1], [2.6, 1.17, 0.07], [1.9, 1.2, 0.045], [1.16, 1.24, 0.045],
      [-0.5, 1.245, 0.04], [-0.56, 1.2, 0.03, "open"], [-2.69, 1.2, 0.03], [-2.75, 1.14, 0.04], [-2.75, 0.5, 0.04], [-2.64, 0.34, 0]],
    cab: [[1.22, 1.19], [0.62, 1.835], [0.05, 1.88], [-0.38, 1.86], [-0.47, 1.2]], cabWide: [0.91, 0.78],
    glass: [[null, null]], doors: [1.0, -0.4], lamps: [0.56, 1.0, 0.86, 1.04], rear: [0.8, 1.0, 0.76, 1.1], plates: [0.6, 0.62],
    bed: [-0.6, -2.66, 0.82], chrome: [0.5, 0.72], cladding: true,
  },
  van: {
    half: 2.5, wide: 1.94, wheel: 0.35, axles: [1.6, -1.55], sill: 0.3,
    top: [[2.38, 0.3, 0], [2.5, 0.44, 0.08], [2.5, 0.82, 0.13], [2.46, 1.01, 0.13], [2.3, 1.1, 0.08], [1.96, 1.16, 0.04],
      [-2.44, 1.16, 0.03], [-2.5, 1.1, 0.04], [-2.5, 0.48, 0.04], [-2.38, 0.3, 0]],
    cab: [[2.0, 1.12], [1.34, 1.925], [0.95, 1.99], [-2.34, 1.99], [-2.46, 1.91], [-2.48, 1.14]], cabWide: [0.945, 0.865],
    glass: [[null, 1.0]], doors: [1.84, 0.9, -0.36], lamps: [0.52, 1.0, 0.8, 0.96], rear: [0.8, 1.0, 1.22, 1.66], plates: [0.58, 0.66],
    backDoors: true, slide: [-0.36, -1.7, 1.24], bumpers: [0.44, 0.62], panel: [0.72, -2.2, 1.36, 1.62],
  },
  // short and tall, its tail upright: what a town is full of
  city: {
    half: 1.75, wide: 1.64, wheel: 0.29, axles: [1.17, -1.2], sill: 0.2,
    top: [[1.63, 0.2, 0], [1.75, 0.33, 0.1], [1.75, 0.55, 0.15], [1.71, 0.7, 0.15], [1.58, 0.8, 0.09], [1.3, 0.87, 0.045], [0.95, 0.95, 0.045],
      [-1.4, 0.98, 0.045], [-1.68, 0.95, 0.07], [-1.75, 0.84, 0.1], [-1.75, 0.35, 0.09], [-1.63, 0.2, 0]],
    cab: [[1.05, 0.91], [0.5, 1.46], [-0.3, 1.51], [-1.38, 1.48], [-1.66, 0.94]], cabWide: [0.76, 0.64],
    glass: [[null, -0.28], [-0.37, null]], doors: [0.9, -0.33], lamps: [0.38, 0.84, 0.6, 0.72], rear: [0.48, 0.84, 0.72, 0.94], plates: [0.42, 0.56],
  },
  // low, with a long bonnet and a roof that runs down to the tail
  coupe: {
    half: 2.2, wide: 1.86, wheel: 0.33, axles: [1.38, -1.32], sill: 0.17,
    top: [[2.08, 0.17, 0], [2.2, 0.28, 0.1], [2.2, 0.46, 0.17], [2.14, 0.6, 0.17], [1.98, 0.69, 0.1], [1.45, 0.79, 0.05], [0.6, 0.86, 0.045],
      [-1.4, 0.9, 0.045], [-2.0, 0.93, 0.06], [-2.15, 0.89, 0.1], [-2.2, 0.78, 0.14], [-2.2, 0.32, 0.1], [-2.08, 0.17, 0]],
    cab: [[0.55, 0.83], [-0.15, 1.23], [-0.6, 1.27], [-1.0, 1.24], [-1.95, 0.9]], cabWide: [0.82, 0.62],
    glass: [[null, -0.55], [-0.63, null]], doors: [0.5, -0.55], lamps: [0.48, 0.93, 0.5, 0.6], rear: [0.3, 0.93, 0.74, 0.84], plates: [0.34, 0.5],
    wing: [-2.02, 1.05, 0.13],
  },
  // one box: the windscreen runs on from the bonnet, and the roof is long and high
  mpv: {
    half: 2.4, wide: 1.9, wheel: 0.34, axles: [1.5, -1.45], sill: 0.24,
    top: [[2.28, 0.24, 0], [2.4, 0.38, 0.09], [2.4, 0.62, 0.15], [2.36, 0.8, 0.15], [2.22, 0.92, 0.09], [1.85, 1.02, 0.045], [1.5, 1.08, 0.045],
      [-2.0, 1.1, 0.045], [-2.33, 1.07, 0.07], [-2.4, 0.95, 0.1], [-2.4, 0.42, 0.08], [-2.28, 0.24, 0]],
    cab: [[1.68, 1.03], [0.75, 1.65], [0.2, 1.73], [-2.05, 1.71], [-2.3, 1.06]], cabWide: [0.88, 0.76],
    glass: [[null, 0.3], [0.21, -0.9], [-0.99, null]], doors: [1.25, 0.25, -0.95], lamps: [0.5, 0.95, 0.7, 0.84], rear: [0.72, 0.95, 0.95, 1.5], plates: [0.5, 0.72],
    rails: [0.1, -1.9], slide: [-0.98, -2.1, 0.99],
  },
  // a little lorry: the cab over the front wheels, a flat face, a bed with low sides
  kei: {
    half: 1.8, wide: 1.52, wheel: 0.27, axles: [1.2, -0.95], sill: 0.25,
    top: [[1.72, 0.25, 0], [1.8, 0.36, 0.06], [1.8, 0.78, 0.08], [1.78, 0.9, 0.06], [1.72, 0.94, 0.04],
      [0.38, 0.94, 0.03], [0.32, 0.9, 0.03, "open"], [-1.74, 0.9, 0.03], [-1.8, 0.85, 0.04], [-1.8, 0.45, 0.04], [-1.72, 0.25, 0]],
    cab: [[1.74, 0.9], [1.5, 1.7], [1.3, 1.78], [0.5, 1.78], [0.4, 1.7], [0.36, 0.92]], cabWide: [0.72, 0.66],
    glass: [[null, null]], doors: [1.62, 0.52], lamps: [0.36, 0.76, 0.6, 0.74], rear: [0.5, 0.76, 0.5, 0.62], plates: [0.53, 0.56],
    bed: [0.28, -1.71, 0.66], bumpers: [0.3, 0.44], rim: "steel",
  },
  // round: a bonnet that falls away, a dome for a cabin, a tail that falls away as the bonnet does
  beetle: {
    half: 2.03, wide: 1.6, wheel: 0.32, axles: [1.25, -1.15], sill: 0.22,
    top: [[1.9, 0.22, 0], [2.03, 0.36, 0.1], [2.03, 0.5, 0.14], [1.98, 0.64, 0.14], [1.8, 0.78, 0.1], [1.45, 0.9, 0.07], [0.95, 0.98, 0.05],
      [-0.9, 0.98, 0.05], [-1.45, 0.9, 0.07], [-1.8, 0.76, 0.1], [-1.98, 0.6, 0.14], [-2.03, 0.46, 0.14], [-2.03, 0.36, 0.1], [-1.9, 0.22, 0]],
    cab: [[0.85, 0.95], [0.42, 1.42], [0.0, 1.5], [-0.5, 1.5], [-0.98, 1.4], [-1.5, 0.88]], cabWide: [0.72, 0.56],
    glass: [[null, -0.3], [-0.38, null]], doors: [0.75, -0.3], lamps: [0.36, 0.62, 0.62, 0.76], rear: [0.44, 0.62, 0.5, 0.62], plates: [0.53, 0.53],
    chrome: [0.34, 0.44], grille: false, rearGlass: 0.6, rim: "disc",
  },
  // a pickup with four doors: the cab is long and the bed short
  crew: {
    half: 2.8, wide: 1.98, wheel: 0.4, axles: [1.8, -1.72], sill: 0.34,
    top: [[2.69, 0.34, 0], [2.8, 0.48, 0.07], [2.8, 0.92, 0.1], [2.77, 1.11, 0.1], [2.65, 1.19, 0.07], [1.95, 1.22, 0.045], [1.3, 1.26, 0.045],
      [-1.0, 1.265, 0.04], [-1.06, 1.22, 0.03, "open"], [-2.74, 1.22, 0.03], [-2.8, 1.16, 0.04], [-2.8, 0.5, 0.04], [-2.69, 0.34, 0]],
    cab: [[1.36, 1.21], [0.78, 1.85], [0.2, 1.9], [-0.85, 1.88], [-0.97, 1.22]], cabWide: [0.92, 0.79],
    glass: [[null, 0.12], [0.03, null]], doors: [1.1, 0.08, -0.95], lamps: [0.56, 1.0, 0.88, 1.06], rear: [0.8, 1.0, 0.78, 1.12], plates: [0.6, 0.62],
    bed: [-1.1, -2.71, 0.84], bumpers: [0.5, 0.72], cladding: true,
  },
  // square and upright on big wheels, the spare on its tail
  offroad: {
    half: 2.1, wide: 1.84, wheel: 0.39, axles: [1.35, -1.25], sill: 0.36,
    top: [[2.0, 0.36, 0], [2.1, 0.48, 0.05], [2.1, 0.95, 0.07], [2.06, 1.08, 0.06], [1.95, 1.13, 0.04], [0.85, 1.16, 0.04],
      [-2.0, 1.16, 0.03], [-2.06, 1.1, 0.04], [-2.06, 0.5, 0.04], [-1.96, 0.36, 0]],
    cab: [[0.85, 1.14], [0.62, 1.78], [0.45, 1.84], [-1.9, 1.84], [-2.0, 1.76], [-2.02, 1.14]], cabWide: [0.86, 0.8],
    glass: [[null, -0.15], [-0.25, -1.0], [-1.1, null]], doors: [0.75, -0.2, -1.05], lamps: [0.5, 0.8, 0.9, 1.06], rear: [0.74, 0.92, 0.7, 0.9], plates: [0.62, 0.62],
    rails: [0.2, -1.7], bumpers: [0.42, 0.56], cladding: true, spare: 1.12,
  },
};

/** What a place needs to know of each make (the header says what each is). */
export const MAKES = Object.fromEntries(Object.entries(SPECS).map(([name, s]) => [name, {
  half: s.half, wide: s.wide, tall: Math.max(...s.cab.map(([, y]) => y)), wheel: s.wheel, axles: s.axles,
  eyes: [(s.lamps[0] + Math.min(s.lamps[1], s.wide / 2 - 0.15)) / 2, (s.lamps[2] + s.lamps[3]) / 2, s.half + 0.03],
  tails: [(s.rear[0] + Math.min(s.rear[1], s.wide / 2 - 0.1)) / 2, (s.rear[2] + s.rear[3]) / 2, -s.half - 0.02],
}]));

// --- shapes of one's own ---------------------------------------------------------------------

/** Triangles written point by point, each facing the way its normals say, whichever way round it was given. */
class Mould {
  #position = [];
  #normal = [];

  /** a, b, c are [x, y, z]; `na` and the others which way each faces (one for all three makes it flat). */
  tri(a, b, c, na, nb = na, nc = na) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    if (gx * gx + gy * gy + gz * gz < 1e-14) return; // no area: two of its points are one
    const facing = gx * (na[0] + nb[0] + nc[0]) + gy * (na[1] + nb[1] + nc[1]) + gz * (na[2] + nb[2] + nc[2]);
    if (facing < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
    this.#position.push(...a, ...b, ...c);
    this.#normal.push(...na, ...nb, ...nc);
  }

  /** Four points in order round a face. */
  quad(a, b, c, d, na, nb = na, nc = na, nd = na) {
    this.tri(a, b, c, na, nb, nc);
    this.tri(a, c, d, na, nc, nd);
  }

  /** A flat face of any number of points that bulges nowhere, facing roughly `towards`. */
  pane(points, towards) {
    const [a, b, c] = points, u = sub(b, a), v = sub(c, a);
    let n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    if (n[0] * towards[0] + n[1] * towards[1] + n[2] * towards[2] < 0) n = n.map((k) => -k);
    for (let i = 1; i < points.length - 1; i++) this.tri(points[0], points[i], points[i + 1], n);
  }

  /** A box between two corners; `open` names the faces to leave out ("x-", "y+", …). */
  box([x0, y0, z0], [x1, y1, z1], open = "") {
    const face = (name, pts, n) => { if (!open.includes(name)) this.quad(...pts, n); };
    face("x-", [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
    face("x+", [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]);
    face("y-", [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    face("y+", [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
    face("z-", [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]);
    face("z+", [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
  }

  /** What `Batch.put` takes, or null when nothing was written. */
  form() {
    return this.#position.length ? { position: new Float32Array(this.#position), normal: new Float32Array(this.#normal) } : null;
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((k) => k / l); };
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Where the line from [z, y] `a` to `b` is at height `y`. */
const zAt = (a, b, y) => mix(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
const SMOOTH = Math.cos((50 * Math.PI) / 180); // an outline that bends by less than this is taken as round there

/**
 * An outline pushed across the car. `points` go round it, each { z, y, ease, skin }: `ease` is
 * how far the edge between the side and what lies across is cut off there, `skin` the mould
 * the strip across takes from this point to the next ("body", "arch", "roof" (which is the
 * body's skin, in a mould of its own so that it can be another paint), or null for none: a part
 * that stands on another). `wide(z, y)` is half the width there. The sides go into the mould
 * called `sides`.
 */
function pushed(points, wide, moulds, sides = "body") {
  const n = points.length, at = (i) => points[(i + n) % n];
  let area = 0;
  for (let i = 0; i < n; i++) area += at(i).z * at(i + 1).y - at(i + 1).z * at(i).y;
  const turn = area > 0 ? 1 : -1;
  // which way each stretch of the outline faces, as [z, y], and each point between two of them
  const faces = points.map((p, i) => { const q = at(i + 1), l = Math.hypot(q.z - p.z, q.y - p.y) || 1; return [(turn * (q.y - p.y)) / l, (-turn * (q.z - p.z)) / l]; });
  const between = points.map((_, i) => { const a = faces[(i + n - 1) % n], b = faces[i], l = Math.hypot(a[0] + b[0], a[1] + b[1]); return l > 1e-6 ? [(a[0] + b[0]) / l, (a[1] + b[1]) / l] : b; });
  const kin = (p) => (p.skin === "roof" ? "body" : p.skin); // one skin with the body's: the paint turns over from one to the other
  const round = (i, j) => kin(at(i)) === kin(at(j)) && faces[(i + n) % n][0] * faces[(j + n) % n][0] + faces[(i + n) % n][1] * faces[(j + n) % n][1] > SMOOTH;
  /** The way the strip from point `s` on faces at point `v`, one of its two ends. */
  const across = (s, v) => {
    const other = v === s ? s - 1 : s + 1, [fz, fy] = round(Math.min(s, other), Math.max(s, other)) ? between[(v + n) % n] : faces[s];
    return [0, fy, fz];
  };
  const half = points.map((p) => wide(p.z, p.y));
  const edge = points.map((p, i) => ({ z: p.z - between[i][0] * p.ease, y: p.y - between[i][1] * p.ease })); // the side's own outline, inside the eased edge
  // the sides: the outline as triangles, and at each point the way the side faces there
  const cut = THREE.ShapeUtils.triangulateShape(edge.map((p) => new THREE.Vector2(p.z, p.y)), []);
  const side = (i, s) => [s * half[i], edge[i].y, edge[i].z];
  const lean = points.map(() => [0, 0, 0]);
  for (const [a, b, c] of cut) {
    const u = sub(side(b, 1), side(a, 1)), v = sub(side(c, 1), side(a, 1));
    let g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (g[0] < 0) g = g.map((k) => -k);
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) lean[i][k] += g[k];
  }
  const facing = (i, s) => { const [x, y, z] = unit(lean[i]); return [s * x, y, z]; };
  for (const s of [1, -1]) {
    for (const [a, b, c] of cut) moulds[sides].tri(side(a, s), side(b, s), side(c, s), facing(a, s), facing(b, s), facing(c, s));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = points[i], q = points[j];
    const top = (k, s) => [s * (half[k] - points[k].ease), points[k].y, points[k].z];
    if (p.ease || q.ease) { // the eased edge: from the side's outline up to the strip across, the paint turning over on the way
      for (const s of [1, -1]) moulds[p.skin === "roof" ? "roof" : sides].quad(side(i, s), side(j, s), top(j, s), top(i, s), facing(i, s), facing(j, s), across(i, j), across(i, i));
    }
    if (p.skin) moulds[p.skin].quad(top(i, 1), top(i, -1), top(j, -1), top(j, 1), across(i, i), across(i, i), across(i, j), across(i, j));
  }
}

/** The shapes of a make, by what each is painted with; worked out the first time one is drawn. */
const made = new Map();
function shapes(make) {
  if (made.has(make)) return made.get(make);
  const s = SPECS[make];
  if (!s) throw new Error(`There is no make of car called "${make}" (there are: ${Object.keys(SPECS).join(", ")}).`);
  const W = s.wide / 2, m = Object.fromEntries(["body", "roof", "arch", "glass", "trim", "lamp", "amber", "tail", "tyre", "rim", "spoke", "cap", "chrome", "eu", "us", "euro", "sign",
    "spare", "hub", "bars", "box", "ladder", "stripe", "wing", "canopy", "canopyGlass", "cover", "snow", "snowBed", "snowBox", "snowCanopy", "snowCover"].map((k) => [k, new Mould()]));
  const both = (fn) => { fn(1); fn(-1); };
  const cab = s.cab, last = cab.length - 1, roof = Math.max(...cab.map(([, y]) => y));
  /** Where a line of [z, y, …] points is at `z`: the highest of it there, and what else its points carry (the ease), or null. */
  const over = (line, z) => {
    let best = null;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      if (a[0] === b[0] || (z - a[0]) * (z - b[0]) > 0) continue;
      const t = (z - a[0]) / (b[0] - a[0]), y = mix(a[1], b[1], t);
      if (!best || y > best[0]) best = [y, mix(a[2] ?? 0, b[2] ?? 0, t)];
    }
    return best;
  };
  /** How far forward the car reaches at height `y` (with `way` -1: how far back), body or cabin; the ease of that end there, and half its width. */
  const reach = (y, way) => {
    let best = null;
    for (const line of [s.top, cab]) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1];
        if (a[1] === b[1] || (y - a[1]) * (y - b[1]) > 0) continue;
        const t = (y - a[1]) / (b[1] - a[1]), z = mix(a[0], b[0], t);
        if (!best || way * z > way * best[0]) best = line === s.top ? [z, mix(a[2], b[2], t), W] : [z, CAB_EASE, cabWide(y)];
      }
    }
    return best;
  };
  const end = (y, way = 1) => reach(y, way)[0];
  /** From `y0` up to `y1` in steps that end wherever that end of the car has a bend: a pane laid on it in those steps lies on the skin all the way. */
  const steps = (y0, y1, way) => {
    const bends = [...s.top, ...cab].filter(([z]) => way * z > 0).map(([, y]) => y).filter((y) => y > y0 + 0.03 && y < y1 - 0.03).sort((a, b) => a - b);
    const at = [y0, ...bends.filter((y, k) => !k || y - bends[k - 1] > 0.03), y1];
    return at.slice(0, -1).map((y, k) => [y, at[k + 1]]);
  };

  // --- the body ---
  const arc = s.wheel + (s.wheel > 0.36 ? 0.085 : 0.075), dip = Math.asin((s.wheel - s.sill) / arc);
  const arch = (z) => Array.from({ length: ARCH_STEPS + 1 }, (_, k) => {
    const a = Math.PI + dip - ((Math.PI + 2 * dip) * k) / ARCH_STEPS;
    return { z: z + arc * Math.cos(a), y: s.wheel + arc * Math.sin(a), ease: 0, skin: k < ARCH_STEPS ? "arch" : "body" };
  });
  pushed([...s.top.map(([z, y, ease, open]) => ({ z, y, ease, skin: open ? null : "body" })), ...arch(s.axles[1]), ...arch(s.axles[0])], () => W, m);
  const belt = Math.max(...[cab[0][0] - 0.25, (cab[0][0] + cab[last][0]) / 2, cab[last][0] + 0.25].map((z) => over(s.top, z)?.[0] ?? 0)); // the body's top edge under the cabin

  // --- the cabin, which stands on it and narrows towards the roof ---
  const foot = Math.min(cab[0][1], cab[last][1]);
  const cabWide = (y) => mix(s.cabWide[0], s.cabWide[1], clamp((y - foot) / (roof - foot)));
  pushed(cab.map(([z, y], i) => ({ z, y, ease: CAB_EASE, skin: i === last ? null : i > 0 && i < last - 1 ? "roof" : "body" })), (z, y) => cabWide(y), m);
  /**
   * A pane of glass on the stretch of the cabin's outline from one of its points to the next,
   * from `t0` to `t1` of the way and `inset` from the edges; with `gap`, two of them, one either
   * side of the middle.
   */
  const screen = (from, to, t0, t1, inset, gap = 0) => {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    let out = [0, (to[0] - from[0]) / l, -(to[1] - from[1]) / l]; // square to it, and of the two ways the one that points up or, for an upright one, outwards
    if (out[1] < -0.01 || (Math.abs(out[1]) <= 0.01 && out[2] * ((from[0] + to[0]) / 2) < 0)) out = out.map((k) => -k);
    const at = (t, x) => [x, mix(from[1], to[1], t) + out[1] * PROUD, mix(from[0], to[0], t) + out[2] * PROUD];
    const half = (t) => cabWide(mix(from[1], to[1], t)) - CAB_EASE - inset;
    if (!gap) return void m.glass.pane([at(t0, half(t0)), at(t1, half(t1)), at(t1, -half(t1)), at(t0, -half(t0))], out);
    both((sx) => m.glass.pane([at(t0, sx * half(t0)), at(t1, sx * half(t1)), at(t1, sx * gap), at(t0, sx * gap)], out));
  };
  const above = (a, b, y) => clamp((y - a[1]) / (b[1] - a[1])); // how far along the way from a to b the height y is
  screen(cab[0], cab[1], above(cab[0], cab[1], belt + 0.05), 0.94, 0.065);
  if (s.backDoors) screen(cab[last - 1], cab[last], 0.1, 0.62, 0.12, 0.06); // a van's back: two doors, a window in each
  else screen(cab[last - 1], cab[last], 0.07, above(cab[last - 1], cab[last], belt + 0.06) * (s.bed ? 0.62 : s.rearGlass ?? 1), s.bed ? 0.14 : 0.065);
  // the side windows: between the belt and the roof, from the windscreen's pillar to the rear screen's
  const sillY = belt + 0.045, headY = roof - 0.105;
  const fore = (y) => zAt(cab[0], cab[1], y) - 0.085, aft = (y) => zAt(cab[last - 1], cab[last], y) + (s.bed ? 0.1 : 0.13);
  for (const [z0, z1] of s.glass) {
    const f = (y) => (z0 === null ? fore(y) : z0), r = (y) => (z1 === null ? aft(y) : z1);
    if (f(headY) - r(headY) < 0.05) continue;
    both((sx) => {
      const p = (z, y) => [sx * (cabWide(y) + PROUD), y, z];
      m.glass.pane([p(f(sillY), sillY), p(f(headY), headY), p(r(headY), headY), p(r(sillY), sillY)], [sx, 0.2, 0]);
    });
  }

  // --- what lies on the skin: lamps, grille, plates, the doors' shut lines and handles ---
  const SKIN = W + PROUD; // the body's side, and a pane on it
  /**
   * A lamp on the nose (`way` 1) or the tail (-1), from `x0` out and from `y0` up to `y1`: a
   * pane on the end and, where `x1` is past the corner, one round the corner and one on the side.
   */
  const lamp = (mould, [x0, x1, from, to], way, side = mould) => both((sx) => {
    const plan = (y) => { // the lamp's outline as seen from above at height y, as [x, z] points
      const [tip, ease, w] = reach(y, way), z = tip + way * PROUD;
      if (x1 < w - ease) return [[x0, z], [x1, z]];
      return [[x0, z], [w - ease + PROUD * 0.4, z], [w + PROUD, tip - way * (ease - PROUD * 0.4)], [w + PROUD, tip - way * (ease + 0.11)]];
    };
    for (const [y0, y1] of steps(from, to, way)) {
      const low = plan(y0 + 1e-4), high = plan(y1 - 1e-4);
      for (let k = 0; k < low.length - 1; k++) {
        const p = (line, i, y) => [sx * line[i][0], y, line[i][1]];
        m[k === 2 ? side : mould].pane([p(low, k, y0), p(high, k, y1), p(high, k + 1, y1), p(low, k + 1, y0)], [sx * [0, 0.7, 1][k], 0, way * [1, 0.7, 0][k]]);
      }
    }
  });
  lamp("lamp", s.lamps, 1, "amber"); // what of a headlamp is on the side is the indicator
  lamp("tail", s.rear, -1);
  /** A pane on the nose (`way` 1) or the tail (-1), from x0 to x1 and y0 to y1. */
  const onEnd = (mould, x0, x1, from, to, way, proud = PROUD) => {
    const z = (y) => end(y, way) + way * proud;
    for (const [y0, y1] of steps(from, to, way)) mould.pane([[x0, y0, z(y0 + 1e-4)], [x0, y1, z(y1 - 1e-4)], [x1, y1, z(y1 - 1e-4)], [x1, y0, z(y0 + 1e-4)]], [0, 0, way]);
  };
  const flat = (y, way) => W - reach(y, way)[1] - 0.03; // half the width of the flat of the nose or the tail at a height
  const [lx0, , ly0, ly1] = s.lamps;
  if (s.grille !== false) onEnd(m.trim, -(lx0 - 0.05), lx0 - 0.05, ly0 + 0.01, ly1 - 0.01, 1); // the grille, between the lamps
  if (!s.bumpers && !s.chrome) { // an intake under the bumper, and its like at the back
    onEnd(m.trim, -flat(s.sill + 0.1, 1) + 0.1, flat(s.sill + 0.1, 1) - 0.1, s.sill + 0.06, s.sill + 0.17, 1);
    onEnd(m.trim, -flat(s.sill + 0.1, -1) + 0.12, flat(s.sill + 0.1, -1) - 0.12, s.sill + 0.07, s.sill + 0.14, -1);
  }
  const [plateF, plateR] = s.plates;
  for (const [way, py] of [[1, plateF], [-1, plateR]]) {
    onEnd(m.eu, -0.26, 0.26, py - 0.055, py + 0.055, way, PROUD * 2 + (s.bumpers || s.chrome ? 0.03 : 0));
    onEnd(m.euro, way * -0.26, way * -0.215, py - 0.055, py + 0.055, way, PROUD * 3 + (s.bumpers || s.chrome ? 0.03 : 0)); // the blue band, on the plate's left as one reads it
    onEnd(m.us, -0.155, 0.155, py - 0.08, py + 0.08, way, PROUD * 2 + (s.bumpers || s.chrome ? 0.03 : 0));
  }
  // shut lines down the side, a handle behind each door's front edge but the first, and a mirror
  const sideTop = (z) => { const [y, ease] = over(s.top, z); return y - ease - 0.012; }; // where the side's skin ends under the eased edge
  const line = (mould, sx, z0, y0, z1, y1, thick) => { // a line on the side's skin, upright or level
    const upright = Math.abs(z1 - z0) < Math.abs(y1 - y0), dz = upright ? thick / 2 : 0, dy = upright ? 0 : thick / 2;
    mould.pane([[sx * SKIN, y0 - dy, z0 - dz], [sx * SKIN, y0 + dy, z0 + dz], [sx * SKIN, y1 + dy, z1 + dz], [sx * SKIN, y1 - dy, z1 - dz]], [sx, 0, 0]);
  };
  const sideFoot = (z) => Math.max(s.sill + 0.07, ...s.axles.map((a) => (Math.abs(z - a) < arc ? s.wheel + Math.sqrt(arc * arc - (z - a) ** 2) + 0.015 : 0))); // and where it begins: above the sill, or above an arch
  both((sx) => {
    s.doors.forEach((z, k) => {
      line(m.trim, sx, z, sideFoot(z), z, sideTop(z), 0.018);
      if (k > 0) line(m.trim, sx, z + 0.07, sideTop(z) - 0.13, z + 0.21, sideTop(z) - 0.13, 0.032);
    });
    if (s.slide) line(m.trim, sx, s.slide[0], s.slide[2], s.slide[1], s.slide[2], 0.022); // the rail a sliding door runs on
    if (s.cladding) line(m.trim, sx, s.axles[1] + arc + 0.03, s.sill + 0.075, s.axles[0] - arc - 0.03, s.sill + 0.075, 0.15); // black along the sill
    const mz = zAt(cab[0], cab[1], belt + 0.1) - 0.1, my = belt + 0.03, mirror = s.bumpers || s.bed ? m.trim : m.body;
    mirror.box([sx * (cabWide(my) - 0.02), my, mz - 0.04], [sx * (cabWide(my) + 0.15), my + 0.1, mz + 0.04], sx > 0 ? "x-" : "x+");
    if (s.rails) m.trim.box([sx * (s.cabWide[1] - 0.1), roof - 0.005, s.rails[1]], [sx * (s.cabWide[1] - 0.06), roof + 0.04, s.rails[0]], "y-");
  });
  { // the sign a taxi has on its roof, for a place to ask for
    const z = (cab[1][0] + cab[last - 1][0]) / 2 + 0.25, y = over(cab, z)[0] - 0.005;
    m.sign.box([-0.19, y, z - 0.07], [0.19, y + 0.12, z + 0.07], "y-");
  }
  for (const [mould, band] of [[m.trim, s.bumpers], [m.chrome, s.chrome]]) { // a van's bumpers are black plastic right across, a pickup's are chrome
    if (!band) continue;
    for (const way of [1, -1]) {
      const [z, ease] = reach((band[0] + band[1]) / 2, way), w = W + 0.015, tip = z + way * 0.03, cut = ease * 0.8;
      const plan = [[-w, z - way * 0.3], [-w, tip - way * cut], [-w + cut, tip], [w - cut, tip], [w, tip - way * cut], [w, z - way * 0.3]]; // seen from above: round the corners as the body is
      for (let k = 0; k < plan.length - 1; k++) {
        const [ax, az] = plan[k], [bx, bz] = plan[k + 1];
        mould.pane([[ax, band[0], az], [ax, band[1], az], [bx, band[1], bz], [bx, band[0], bz]], [(ax + bx) / 2, 0, way * (k === 2 ? 1 : 0.5)]);
      }
      mould.pane(plan.map(([x, zz]) => [x, band[1], zz]), [0, 1, 0]);
    }
  }
  if (s.bed) { // a pickup's bed: let into the body behind the cab between walls a hand thick, its floor lined
    const [z0, z1, floor] = s.bed, [rail, ease] = over(s.top, (z0 + z1) / 2), w = W - 0.1, lid = s.top.filter(([, , , open]) => open).map(([z]) => z)[0], aft = s.top[s.top.findIndex(([, , , open]) => open) + 1][0];
    m.trim.quad([-w, floor, z1], [w, floor, z1], [w, floor, z0], [-w, floor, z0], [0, 1, 0]);
    both((sx) => {
      m.body.quad([sx * w, floor, z1], [sx * w, floor, z0], [sx * w, rail, z0], [sx * w, rail, z1], [-sx, 0, 0]);
      m.body.quad([sx * w, rail, aft], [sx * w, rail, lid], [sx * (W - ease), rail, lid], [sx * (W - ease), rail, aft], [0, 1, 0]); // the top of each wall
    });
    for (const [a, b, way] of [[z0, lid, -1], [z1, aft, 1]]) {
      m.body.quad([-w, floor, a], [w, floor, a], [w, rail, a], [-w, rail, a], [0, 0, way]);
      m.body.quad([-w, rail, a], [w, rail, a], [w, rail, b], [-w, rail, b], [0, 1, 0]);
    }
  }

  // --- the wheels: a roller of rubber right across, and at either end a wall, a rim and the dark between its spokes ---
  // One axle, about the line it turns on: a car that stands has it put at each of its axles, one that drives turns it.
  const r = s.wheel, T = W + 0.012, rim = r * 0.63;
  const spin = (k, radius) => { const a = (k / WHEEL_SIDES) * 2 * Math.PI; return [radius * Math.sin(a), radius * Math.cos(a)]; }; // [along the car, up] from the axle
  const p = (x, [dz, y]) => [x, y, dz];
  for (let k = 0; k < WHEEL_SIDES; k++) {
    const a = spin(k, r), b = spin(k + 1, r), na = [0, a[1] / r, a[0] / r], nb = [0, b[1] / r, b[0] / r];
    m.tyre.quad(p(T - 0.035, a), p(-T + 0.035, a), p(-T + 0.035, b), p(T - 0.035, b), na, na, nb, nb); // the tread
    both((sx) => {
      const c = spin(k, rim), d = spin(k + 1, rim), out = [sx, 0, 0];
      m.tyre.quad(p(sx * (T - 0.035), a), p(sx * (T - 0.035), b), p(sx * T, d), p(sx * T, c), unit([sx * 0.6, na[1], na[2]]), unit([sx * 0.6, nb[1], nb[2]]), out, out); // its wall, round at the shoulder
      m.rim.tri(p(sx * (T - 0.012), c), p(sx * (T - 0.012), d), [sx * (T - 0.04), 0, 0], unit([sx, c[1] * 0.9, c[0] * 0.9]), unit([sx, d[1] * 0.9, d[0] * 0.9]), out); // the rim, dished
    });
  }
  both((sx) => {
    for (let k = 0; k < 5; k++) { // five spokes: the dark between them, a finger above the dish
      const a = (k / 5) * 2 * Math.PI + 0.3, at = (radius, da) => [sx * (T - 0.012 - 0.028 * (1 - radius / rim) + PROUD), radius * Math.cos(a + da), radius * Math.sin(a + da)];
      m.spoke.tri(at(rim * 0.3, 0), at(rim * 0.88, -0.42), at(rim * 0.88, 0.42), [sx, 0, 0]);
    }
  });

  both((sx) => { // a steel wheel's cap: a disc on the hub, proud of the dish
    const at = (k) => { const a = (k / 6) * 2 * Math.PI; return [sx * (T - 0.016), rim * 0.52 * Math.cos(a), rim * 0.52 * Math.sin(a)]; };
    const out = (k) => { const a = (k / 6) * 2 * Math.PI; return unit([sx, Math.cos(a) * 0.5, Math.sin(a) * 0.5]); };
    for (let k = 0; k < 6; k++) m.cap.tri([sx * (T - 0.008), 0, 0], at(k), at(k + 1), [sx, 0, 0], out(k), out(k + 1));
  });

  // --- what only some have, and only when asked: each in a mould of its own ---
  const roofAt = (z) => over(cab, z)[0], span = [cab[1][0] - 0.12, cab[last - 1][0] + 0.12]; // the roof, as far as it is level enough to carry something
  const long = span[0] - span[1], mid = (span[0] + span[1]) / 2;
  if (long > 1.2) { // two bars across, and on them a box, or a ladder where the roof is long
    const reachOf = Math.min(1.9, long), bar = reachOf * 0.3, on = Math.max(roofAt(mid + bar), roofAt(mid - bar)) + 0.07, w = s.cabWide[1] - 0.03;
    for (const z of [mid + bar, mid - bar]) m.bars.box([-w, roofAt(z) - 0.01, z - 0.03], [w, on, z + 0.03], "y-x-x+");
    const z0 = mid + reachOf / 2, z1 = mid - reachOf / 2, tall = 0.3; // the box: a wedge at the front, its lid a little rounder than its sides
    pushed([[z0, on + 0.02, 0], [z0 - 0.05, on + tall * 0.5, 0], [z0 - 0.5, on + tall, 0.05], [z1 + 0.1, on + tall, 0.05], [z1, on + 0.02, 0]]
      .map(([z, y, ease], i, all) => ({ z, y, ease, skin: i < all.length - 1 ? "box" : null })), () => Math.min(0.42, w - 0.12), m, "box");
    m.snowBox.box([-0.3, on + tall, z1 + 0.2], [0.3, on + tall + 0.06, z0 - 0.55], "y-");
    if (long > 2) {
      const l0 = mid + Math.min(1.5, long / 2 - 0.05), l1 = mid - Math.min(1.5, long / 2 - 0.05), x = w - 0.3;
      for (const sx of [-0.19, 0.19]) m.ladder.box([x + sx - 0.02, on, l1], [x + sx + 0.02, on + 0.05, l0], "y-z-z+");
      for (let k = 0, n = Math.min(6, Math.floor((l0 - l1) / 0.3)); k < n; k++) {
        const z = mix(l0, l1, (k + 0.5) / n);
        m.ladder.quad([x - 0.19, on + 0.035, z - 0.018], [x + 0.19, on + 0.035, z - 0.018], [x + 0.19, on + 0.035, z + 0.018], [x - 0.19, on + 0.035, z + 0.018], [0, 1, 0]);
      }
    }
  }
  if (s.panel) { // a band along the blank side of a van's box
    const [z0, z1, y0, y1] = s.panel;
    both((sx) => m.stripe.pane([[sx * (cabWide(y0) + PROUD), y0, z0], [sx * (cabWide(y1) + PROUD), y1, z0], [sx * (cabWide(y1) + PROUD), y1, z1], [sx * (cabWide(y0) + PROUD), y0, z1]], [sx, 0.1, 0]));
  }
  if (s.wing) { // a spoiler: a blade across, on two feet where it stands clear
    const [z, y, lift] = s.wing, w = W - 0.14;
    m.wing.box([-w, y, z - 0.11], [w, y + 0.03, z + 0.11]);
    if (lift) both((sx) => m.wing.box([sx * 0.5 - 0.02, y - lift, z - 0.05], [sx * 0.5 + 0.02, y, z + 0.07], "y-y+"));
  }
  if (s.spare) { // the spare wheel, on the tail: its tread, its wall, and a cover on its hub
    const z0 = end(s.spare, -1), z1 = z0 - 0.24, R = s.wheel - 0.02, sides = 10;
    const ring = (k, radius) => { const a = (k / sides) * 2 * Math.PI; return [radius * Math.sin(a), s.spare + radius * Math.cos(a)]; };
    for (let k = 0; k < sides; k++) {
      const a = ring(k, R), b = ring(k + 1, R), c = ring(k, R * 0.6), d = ring(k + 1, R * 0.6), na = [a[0] / R, (a[1] - s.spare) / R, 0], nb = [b[0] / R, (b[1] - s.spare) / R, 0];
      m.spare.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1 + 0.03], [a[0], a[1], z1 + 0.03], na, nb, nb, na);
      m.spare.quad([a[0], a[1], z1 + 0.03], [b[0], b[1], z1 + 0.03], [d[0], d[1], z1], [c[0], c[1], z1], unit([na[0], na[1], -0.6]), unit([nb[0], nb[1], -0.6]), [0, 0, -1], [0, 0, -1]);
      m.hub.tri([c[0], c[1], z1 - 0.004], [d[0], d[1], z1 - 0.004], [0, s.spare, z1 - 0.03], [0, 0, -1]);
    }
  }
  if (s.bed) { // over the bed: a cover drawn flat, or a hard top with windows that carries the cab's roof on to the tail
    const [z0, z1] = s.bed, lid = s.top.find(([, , , open]) => open)[0], aft = s.top[s.top.findIndex(([, , , open]) => open) + 1][0], rail = over(s.top, (z0 + z1) / 2)[0];
    m.cover.quad([-(W - 0.05), rail + 0.012, lid], [W - 0.05, rail + 0.012, lid], [W - 0.05, rail + 0.012, aft], [-(W - 0.05), rail + 0.012, aft], [0, 1, 0]);
    m.snowCover.box([-(W - 0.14), rail + 0.012, aft + 0.1], [W - 0.14, rail + 0.07, lid - 0.1], "y-");
    const high = roof - 0.02, wide = (y) => mix(W - 0.025, s.cabWide[1] + 0.02, clamp((y - rail) / (high - rail)));
    const back = [[aft + 0.16, high], [aft + 0.01, rail]]; // its back leans as a rear screen does
    pushed([[lid + 0.02, rail - 0.01, 0], [lid + 0.02, high, CAB_EASE], [back[0][0], high, CAB_EASE], [back[1][0], back[1][1] - 0.01, 0]]
      .map(([z, y, ease], i) => ({ z, y, ease, skin: i < 3 ? "canopy" : null })), (z, y) => wide(y), m, "canopy");
    const y0 = rail + 0.14, y1 = high - 0.12;
    both((sx) => m.canopyGlass.pane([[sx * (wide(y0) + PROUD), y0, lid - 0.2], [sx * (wide(y1) + PROUD), y1, lid - 0.2], [sx * (wide(y1) + PROUD), y1, zAt(back[0], back[1], y1) + 0.14], [sx * (wide(y0) + PROUD), y0, zAt(back[0], back[1], y0) + 0.14]], [sx, 0.2, 0]));
    const lean = unit([0, back[0][0] - back[1][0], -(high - rail)]), onBack = (sx, y) => [sx * (wide(y) - 0.13), y + lean[1] * PROUD, zAt(back[0], back[1], y) + lean[2] * PROUD];
    m.canopyGlass.pane([onBack(1, y0), onBack(1, y1), onBack(-1, y1), onBack(-1, y0)], lean);
    m.snowCanopy.box([-(s.cabWide[1] - 0.07), high, back[0][0] + 0.08], [s.cabWide[1] - 0.07, high + 0.07, lid - 0.06], "y-");
  }

  // --- the snow that lies on one ---
  const lie = (z0, z1, w, thick = 0.07) => { // a slab of it from z0 back to z1, lying on whatever is under it there
    const under = (z) => Math.max(over(s.top, z)?.[0] ?? -1, over(cab, z)?.[0] ?? -1), a = under(z0), b = under(z1);
    const P = (sx, z, y, lift) => [sx * w, y + lift, z];
    m.snow.quad(P(1, z0, a, thick), P(-1, z0, a, thick), P(-1, z1, b, thick), P(1, z1, b, thick), unit([0, z0 - z1, b - a]));
    both((sx) => m.snow.quad(P(sx, z0, a, 0), P(sx, z0, a, thick), P(sx, z1, b, thick), P(sx, z1, b, 0), [sx, 0, 0]));
    m.snow.quad(P(1, z0, a, 0), P(-1, z0, a, 0), P(-1, z0, a, thick), P(1, z0, a, thick), [0, 0, 1]);
    m.snow.quad(P(1, z1, b, 0), P(-1, z1, b, 0), P(-1, z1, b, thick), P(1, z1, b, thick), [0, 0, -1]);
  };
  const roofFrom = cab[1][0] - 0.06, roofTo = cab[last - 1][0] + 0.06;
  lie(roofFrom, (roofFrom + roofTo) / 2, s.cabWide[1] - 0.07);
  lie((roofFrom + roofTo) / 2, roofTo, s.cabWide[1] - 0.07);
  if (s.half - cab[0][0] > 0.7) lie(s.half - 0.22, cab[0][0] + 0.2, W - 0.15, 0.055); // the bonnet
  if (s.bed) m.snowBed.box([-(W - 0.12), s.bed[2], s.bed[1] + 0.03], [W - 0.12, s.bed[2] + 0.1, s.bed[0] - 0.03], "y-");
  else if (cab[last][0] + s.half > 0.6) lie(cab[last][0] - 0.16, -s.half + 0.14, W - 0.15, 0.055); // the boot

  const out = Object.fromEntries(Object.entries(m).map(([k, mould]) => [k, mould.form()]));
  made.set(make, out);
  return out;
}

/** What each of a car's shapes is painted with, in the order they are written; the body takes the car's own, and so does the roof unless it is told another. */
const PAINTS = [["arch", ARCH], ["trim", TRIM], ["lamp", HEADLAMP], ["amber", AMBER], ["tail", TAILLAMP], ["chrome", CHROME], ["spare", RUBBER]];
/** An axle's, by the wheel it has: the tyre, the rim, and what lies on the rim (the dark between an alloy's spokes, a steel wheel's cap). */
const RIMS = {
  alloy: [["tyre", RUBBER], ["rim", ALLOY], ["spoke", ARCH]],
  dark: [["tyre", RUBBER], ["rim", DARK_RIM], ["spoke", ARCH]],
  steel: [["tyre", RUBBER], ["rim", STEEL_RIM], ["cap", CHROME]],
  disc: [["tyre", RUBBER], ["rim", ALLOY], ["cap", CHROME]],
};
const rimOf = (make, rim) => RIMS[rim ?? SPECS[make].rim ?? "alloy"] ?? RIMS.alloy;
const GLAZING = { tint: TINT, light: LIGHT_GLASS };
/** A colour is a plain lacquer; a `paint` is taken as it is. */
const coat = (colour) => (typeof colour === "string" ? lacquer(colour) : colour);

/**
 * A car of a make into the frame `into` is in, its nose towards +z, its wheels on height `y`.
 * `plate`: "eu" or "us". `taxi`: with a sign on its roof. `wheels: false`: without its wheels.
 * The rest is what it has besides (the top of this file says what each is).
 */
export function car(into, make, colour, { y = 0, plate = "eu", taxi = false, wheels = true, roof = null, rim = null, glass = null, box = null, ladder = false, stripe = null, spoiler = false, canopy = false, cover = false } = {}) {
  const f = shapes(make), s = SPECS[make], body = coat(colour), panes = GLAZING[glass] ?? GLASS;
  const put = (look, form) => { if (form) into.put(look, form, 0, y, 0); };
  put(body, f.body);
  put(roof ? coat(roof) : body, f.roof);
  put(panes, f.glass);
  for (const [part, look] of PAINTS) put(look, f[part]);
  put(body, f.hub); // the cover on a spare wheel
  if (wheels) for (const z of s.axles) for (const [part, look] of rimOf(make, rim)) into.put(look, f[part], 0, y + s.wheel, z);
  put(PLATE, plate === "us" ? f.us : f.eu);
  if (plate !== "us") put(EURO, f.euro);
  if (taxi) put(SIGN, f.sign);
  if (box || (ladder && f.ladder)) put(TRIM, f.bars);
  if (box) put(box === true ? BOX : coat(box), f.box);
  else if (ladder) put(ALLOY, f.ladder);
  if (stripe) put(coat(stripe), f.stripe);
  if (spoiler) put(body, f.wing);
  if (canopy) { put(body, f.canopy); put(panes, f.canopyGlass); } else if (cover) put(TRIM, f.cover);
  return into;
}

/** One axle of a make, wheel to wheel, about the line it turns on (x, through the origin of the frame `into` is in). `rim`: which wheel, where not the make's own. */
export function axle(into, make, { rim = null } = {}) {
  const f = shapes(make);
  for (const [part, look] of rimOf(make, rim)) into.put(look, f[part], 0, 0, 0);
  return into;
}

/** The snow on a parked car of a make, into `into` (a place's snow batch), the car's wheels on height `y`; `box`, `canopy` and `cover` as the car was drawn with. */
export function carSnow(into, make, { y = 0, box = null, canopy = false, cover = false } = {}) {
  const f = shapes(make);
  into.put(SNOW, f.snow, 0, y, 0);
  if (box && f.snowBox) into.put(SNOW, f.snowBox, 0, y, 0);
  const bed = canopy ? f.snowCanopy : cover ? f.snowCover : f.snowBed;
  if (bed) into.put(SNOW, bed, 0, y, 0);
  return into;
}

// --- the cars a street has --------------------------------------------------------------------

/** The paints cars come in, by name: a place may ask for one (`car(c, "saloon", PAINTWORK.silver)`). */
export const PAINTWORK = {
  white: lacquer("#f1f1ee"), pearl: paint("#e9e7e0", 0.36, 0.15), black: lacquer("#1e2024"), onyx: metallic("#2a2d33"),
  silver: metallic("#c3c8cd"), grey: metallic("#868d95"), anthracite: metallic("#4a5058"), cement: lacquer("#8e949a"),
  navy: metallic("#1f3760"), blue: lacquer("#2f62b3"), ice: metallic("#8fb4d4"), petrol: metallic("#1f6f78"),
  red: lacquer("#c8352e"), wine: metallic("#7f2231"), green: metallic("#2c5440"), sage: lacquer("#9db19a"),
  sand: metallic("#cbbf9f"), bronze: metallic("#6a5140"), cream: lacquer("#e9dcb4"),
  yellow: lacquer("#e6b422"), orange: lacquer("#de6d2b"), sky: lacquer("#7fb2d6"), mint: lacquer("#9fd4c4"), violet: metallic("#6a4a8c"), lime: lacquer("#9bc53d"),
};
/** How many in a thousand wear each, and whether it is a grey (white, black, silver) or a colour: `vivid` weighs the colours. */
const WORN = [
  ["white", 150, 0], ["pearl", 40, 0], ["black", 70, 0], ["onyx", 90, 0], ["silver", 110, 0], ["grey", 75, 0], ["anthracite", 85, 0], ["cement", 25, 0],
  ["navy", 55, 1], ["blue", 50, 1], ["ice", 25, 1], ["petrol", 18, 1], ["red", 60, 1], ["wine", 30, 1], ["green", 22, 1], ["sage", 12, 1],
  ["sand", 22, 1], ["bronze", 18, 1], ["cream", 8, 1], ["yellow", 10, 1], ["orange", 12, 1], ["sky", 10, 1], ["mint", 6, 1], ["violet", 5, 1], ["lime", 4, 1],
];
/** One of `list` ([what, weight, …]) by its weight, for a number from 0 to 1; `weigh` may change a weight. */
const byWeight = (list, r, weigh = (entry) => entry[1]) => {
  let left = r * list.reduce((sum, entry) => sum + weigh(entry), 0);
  for (const entry of list) if ((left -= weigh(entry)) < 0) return entry;
  return list[list.length - 1];
};
const worn = (r, vivid) => PAINTWORK[byWeight(WORN, r, ([, weight, colour]) => weight * (colour ? vivid : 1))[0]];

/** A car's paint as a street has them, for one throw of `rnd` (a place's seeded dice). `vivid` above 1: more of what is not grey. */
export function carPaint(rnd, { vivid = 1 } = {}) {
  return worn(rnd(), vivid);
}

/** The makes of a street that is nowhere in particular, each with its weight: a place gives its own. */
const ANYWHERE = { hatch: 16, saloon: 12, estate: 10, suv: 14, city: 9, mpv: 6, van: 6, pickup: 5, crew: 4, coupe: 4, offroad: 3, beetle: 2, kei: 1 };
/**
 * What a make is seen with, each a share of them from 0 to 1. `white`: how many are white whatever
 * else is worn (vans, little lorries); `vivid`: how much more colour than a street has (or less);
 * `carries`: what is on the roof or over the bed, of which a car has one at most; `roof`: [share,
 * the paints] of a roof in another paint; `stripe`: a van's band; `tint`, and `rims`: the glass and the wheels.
 */
const SEEN = {
  hatch: { carries: { box: 0.07, spoiler: 0.12 }, roof: [0.07, ["black"]], tint: 0.15, rims: { dark: 0.2, steel: 0.12 } },
  saloon: { vivid: 0.7, tint: 0.2, rims: { dark: 0.15 } },
  estate: { vivid: 0.8, carries: { box: 0.2 }, tint: 0.25, rims: { dark: 0.15 } },
  suv: { vivid: 0.7, carries: { box: 0.12 }, roof: [0.06, ["black"]], tint: 0.45, rims: { dark: 0.35 } },
  pickup: { white: 0.2, carries: { cover: 0.2, canopy: 0.14 }, tint: 0.2, rims: { dark: 0.25, steel: 0.3 } },
  van: { white: 0.55, vivid: 0.5, carries: { ladder: 0.3 }, stripe: 0.4, rims: { steel: 0.7 } },
  city: { vivid: 1.8, roof: [0.3, ["black", "white"]], rims: { dark: 0.15, steel: 0.2 } },
  coupe: { vivid: 2.2, carries: { spoiler: 0.45 }, roof: [0.25, [CLOTH]], tint: 0.2, rims: { dark: 0.45 } },
  mpv: { vivid: 0.7, carries: { box: 0.15 }, tint: 0.5, rims: { dark: 0.1 } },
  kei: { white: 0.5, carries: { canopy: 0.3, cover: 0.15 } },
  beetle: { vivid: 3, roof: [0.3, ["white", "cream"]] },
  crew: { vivid: 0.7, carries: { cover: 0.28, canopy: 0.18 }, tint: 0.5, rims: { dark: 0.4 } },
  offroad: { vivid: 1.6, carries: { box: 0.06 }, roof: [0.5, ["black", CLOTH, "white"]], tint: 0.2, rims: { dark: 0.4, steel: 0.15 } },
};
/** The bands tradesmen and parcel firms paint on a van. */
const LIVERY = ["#e6b422", "#c8352e", "#2f62b3", "#2f7d5c", "#de6d2b", "#24272c"];

/**
 * A whole car for six throws of `rnd` (a place's seeded dice; always six, so that nothing
 * after it moves): { make, colour, options }, for `car(into, make, colour, { ...options, y })`
 * and `carSnow(into, make, { ...options, y })`. `makes`: the weight of each make that may come
 * ({ hatch: 3, van: 1 }); `plate` is handed on; `vivid` as in `carPaint`.
 */
export function anyCar(rnd, { makes = ANYWHERE, plate = "eu", vivid = 1 } = {}) {
  const [r0, r1, r2, r3, r4, r5] = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()];
  const make = byWeight(Object.entries(makes), r0)[0], seen = SEEN[make] ?? {};
  if (!SPECS[make]) throw new Error(`There is no make of car called "${make}" (there are: ${Object.keys(SPECS).join(", ")}).`);
  const colour = r1 < (seen.white ?? 0) ? PAINTWORK.white : worn(r2, vivid * (seen.vivid ?? 1));
  const options = { plate };
  let left = r3; // what it carries: one of them, or nothing
  for (const [what, share] of Object.entries(seen.carries ?? {})) {
    if ((left -= share) < 0) { options[what] = true; break; }
  }
  if (options.box && r4 > 0.6) options.box = r4 > 0.8 ? PAINTWORK.silver : PAINTWORK.white;
  if (seen.roof && r4 < seen.roof[0]) {
    const other = seen.roof[1][Math.floor((r4 / seen.roof[0]) * seen.roof[1].length)], tone = PAINTWORK[other] ?? other;
    if (tone !== colour && !(tone === PAINTWORK.black && colour === PAINTWORK.onyx)) options.roof = tone;
  }
  if (seen.stripe && r4 < seen.stripe) options.stripe = LIVERY[Math.floor((r4 / seen.stripe) * LIVERY.length)];
  left = r5;
  for (const [rim, share] of Object.entries(seen.rims ?? {})) {
    if ((left -= share) < 0) { options.rim = rim; break; }
  }
  if ((r5 * 7.31) % 1 < (seen.tint ?? 0)) options.glass = "tint";
  return { make, colour, options };
}
