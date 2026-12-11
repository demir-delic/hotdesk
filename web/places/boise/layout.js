// The office in Boise: the upper floor of a two-storey building on the south bank of the river,
// with the Greenbelt path between the two. This is the whole of what web/office/build.js is
// handed as the place's `layout`; every name exported here is read there (its header lists them).
//
// Nothing here was measured: there is no plan and no photo, and no real building stands behind
// it. The plan was drawn by hand in decimetres, so a "pixel" is 10 cm and a desk of 80 x 160 cm
// is 8 x 16. The inside of the building runs from [40, 50] to [500, 260]: 46 m by 21 m.
//
// Directions are plan directions: n = up, s = down, e = right, w = left. The river is to the north.
import { planScale } from "../../office/plan.js";

export const PX_PER_M = 10;
export const PLAN_SIZE = [540, 300];
export const ORIGIN = [270, 155];

/** Plan px -> world metres, for this folder's own use (the surroundings). World +x is east, +z is south. */
export const { wx, wz, wlen } = planScale({ PX_PER_M, ORIGIN });

/** The office is one floor up: this many metres above the car park. */
export const STOREY = 3.6;

// --- thick walls ------------------------------------------------------------------------
// [x, y, w, h]. The facade is glass nearly all the way round (PARTITIONS); what is solid is the
// west end, the wall between the Tributary and the team area, the core and the walls between the
// rooms of the south band.
export const WALLS = [
  [36, 46, 4, 62], [36, 154, 4, 110], // the west end of the building, with a window for the Tributary between the two (PARTITIONS)
  // The Tributary | the team area: solid, with no way through. It was glass with a doorway, and
  // after dark the members' room stood dark behind it beside the lit team area.
  [98, 50, 4, 108],
  [184, 260, 32, 4], [256, 260, 102, 4], [398, 260, 4, 4], // the south facade behind the restrooms, and behind lifts and servers; the Rapids have a window
  // between the rooms of the south band
  [120, 178, 4, 82], // Table Rock | Bogus Basin
  [184, 178, 4, 82], // Bogus Basin | restrooms
  [213, 178, 3, 82], // restrooms | lobby
  [254.6, 175, 2.8, 17], [254.6, 206, 2.8, 16], [254.6, 236, 2.8, 24], // lobby | lifts, a doorway for each car
  [284, 178, 3, 82], // lifts | stairs and servers
  [287, 222, 67, 4], // stairs | servers
  [354, 178, 4, 58], [354, 247, 4, 13], // stairs and servers | booths and the Rapids, the server closet's door between
  [358, 202, 13, 4], [385, 202, 13, 4], // booths | the Rapids, the way in between
  [398, 178, 4, 82], // booths and the Rapids | Sawtooth
  // along the corridor
  [188, 175, 8, 3], [206, 175, 10, 3], // restrooms, their door between
  [257.4, 175, 32.6, 3], // the lift block, and on to the stairs' door
  [300.5, 175, 57.5, 3], // stairs: their door is west of this, onto the landing both flights start from
  // the kitchen wall of the Eddy, which the team area hangs its posters on
  [390, 50, 4, 70],
];

/**
 * Walls that are painted: a wall whose middle lies in one of the rects gets the colour, every
 * other wall is white. The core is the colour of the river on a clear day, the poster wall and
 * the west end are sagebrush.
 */
export const PAINT = [
  { color: "#8fb3b8", rects: [[186, 170, 400, 266]] },
  { color: "#c5c9a4", rects: [[30, 40, 42, 270], [388, 46, 396, 122]] },
];

// --- rooms ------------------------------------------------------------------------
// rects are [x0, y0, x1, y1]. `floor` picks the material and whether people may walk there
// (carpet, corridor, oak and tile are walked on; stairs, lift and closed are not). A desk belongs
// to the room it stands in and is numbered under that room's `code` ("GB2 200 D4").
export const ROOMS = [
  { id: "team", code: "GB2 200", title: "Team area", floor: "carpet", rects: [[100, 50, 390, 158]] },
  // The west end of the floor is let to whoever rents a desk by the month: a room of its own
  // behind a wall, with a window of its own in the west end. Its desks are numbered with the team area's, as they were when they were part
  // of it, and nobody of the office is given one (BLOCKED_DESKS, MEMBERS).
  { id: "tributary", code: "GB2 200", title: "The Tributary", floor: "oak", rects: [[40, 50, 100, 158]] },
  // the kitchen and café at the east end, open to the team area south of the kitchen wall
  { id: "eddy", title: "The Eddy", floor: "oak", rects: [[394, 50, 500, 158], [390, 120, 394, 158]] },
  // the deck over the river: out of doors, and the one room it rains on (surroundings.js)
  { id: "deck", title: "River deck", floor: "oak", rects: [[300, 24, 500, 50]] },
  { id: "corridor", title: "Corridor", floor: "corridor", rects: [[40, 158, 500, 178]] },
  // the south band, west to east
  { id: "tableRock", title: "Table Rock", floor: "carpet", rects: [[40, 178, 120, 260]] },
  { id: "bogus", title: "Bogus Basin", floor: "carpet", rects: [[124, 178, 184, 260]] },
  { id: "wc", title: "Restrooms", floor: "tile", rects: [[188, 178, 213, 260]] },
  { id: "lobby", title: "Elevator lobby", floor: "corridor", rects: [[216, 178, 254.6, 260]] },
  { id: "lift", title: "Elevators", floor: "lift", rects: [[257.4, 178, 284, 260]] },
  { id: "stairs", title: "Stairs", floor: "stairs", rects: [[287, 178, 354, 222]] },
  // nobody walks in: it borrows the lifts' metal floor
  { id: "server", title: "Server closet", floor: "lift", rects: [[287, 226, 354, 260]] },
  { id: "booths", title: "Phone booths", floor: "carpet", rects: [[358, 178, 371, 202], [385, 178, 398, 202]] },
  // the game room behind the booths, and the passage between them that leads to it from the corridor
  { id: "rapids", title: "The Rapids", floor: "oak", rects: [[358, 206, 398, 260], [371, 178, 385, 206]] },
  { id: "sawtooth", title: "Sawtooth library", floor: "carpet", rects: [[402, 178, 500, 260]] },
];

/** The rooms whose desks are handed out to whoever comes in. */
export const TEAM_ROOMS = ["team"];
/** Where a group meets, in the order the rooms fill up: rooms or zones that have seats which are not desks. */
export const MEETING_ROOMS = ["bogus", "booth1", "booth2", "campfire", "tableRock"];
/** Where idle people sit down: with their coffee, and for a rest. */
export const LOUNGES = { coffee: ["eddy"], rest: ["sawtooth", "deck", "eddy"] };

// Places within a room that people refer to by name; used for labels and seat roles.
export const ZONES = [
  // each booth is a room of its own: a call in one does not light the other's screen
  { id: "booth1", title: "Phone booth", rect: [358, 178, 371, 202] },
  { id: "booth2", title: "Phone booth", rect: [385, 178, 398, 202] },
  // the corner of the team area where the remote people dial in, round a fire that is all LEDs
  { id: "campfire", title: "Campfire", rect: [246, 52, 332, 102] },
];

// --- thin partitions --------------------------------------------------------------
// Each is a segment [x0, y0, x1, y1]; door openings are simply left out.
//   window: facade (parapet + glass)   glass: interior glazing
//   door: a closed door nobody walks through (`glass: true`: a glass one)
const seg = (kind, ...list) => list.map((s) => ({ kind, s }));
export const PARTITIONS = [
  ...seg("window",
    [40, 50, 300, 50], // the team area looks straight out over the river
    [300, 50, 330, 50], [342, 50, 412, 50], [424, 50, 500, 50], // onto the deck, a door from the team area and one from the Eddy
    [500, 50, 500, 260], // the east end, towards the foothills
    [40, 108, 40, 154], // the west end: the Tributary's own window, south of its lockers
    [40, 260, 120, 260], [124, 260, 184, 260], [216, 260, 254.6, 260], [358, 260, 398, 260], [402, 260, 500, 260], // south, over the car park
  ),
  ...seg("glass",
    [40, 178, 58, 178], [70, 178, 120, 178], // Table Rock
    [124, 178, 160, 178], [171, 178, 184, 178], // Bogus Basin
    [40, 158, 51, 158], [61, 158, 100, 158], // the Tributary, with its doorway to the corridor
    [367, 178, 371, 178], [385, 178, 389, 178], // the booths: a door at the outer end of each front,
    [371, 178, 371, 202], [385, 178, 385, 202], // and glass along the passage that runs between the two to the Rapids
    [402, 178, 440, 178], [454, 178, 500, 178], // Sawtooth
  ),
  ...seg("door", [356, 236, 356, 247]), // the server closet, from the Rapids
  { kind: "door", glass: true, s: [290, 176.5, 300.5, 176.5] }, // the stairwell: a glass leaf, onto the landing
];

// --- lifts ---------------------------------------------------------------------------
// Two cars, their doors on the lobby. `door` is the doorway in the lobby wall (a segment down the
// middle of that wall), `car` the car behind it, `wait` where people stand for it. A shaft is
// everything inside the lift block's walls: what the cars leave of it is solid.
const lifts = (core, doorX, carX0, carX1, waitX, doors) => doors.map(([y0, y1]) => ({
  core, door: [doorX, y0, doorX, y1], car: [carX0, (y0 + y1) / 2 - 7, carX1, (y0 + y1) / 2 + 7], wait: [waitX, (y0 + y1) / 2],
}));
export const LIFTS = lifts("c", 256, 257.4, 279.4, 248.5, [[192, 206], [222, 236]]);
export const LIFT_SHAFTS = { c: [257.4, 178, 284, 260] };

// --- desks ------------------------------------------------------------------------
// Eight clusters of four in two rows: 32 desks. A dot is the middle of a desk; two dots side by
// side are a pair whose chairs are on the outside. The six clusters of the team area can be
// booked (the sixth came when the Tributary took two, and is numbered after all the others, so
// that every desk kept its number); the two in the Tributary cannot.
export const DESK_SIZE = [8, 16];
const cluster = (cx, cy) => [[cx - 4, cy - 8], [cx + 4, cy - 8], [cx - 4, cy + 8], [cx + 4, cy + 8]];
export const DESK_DOTS = [
  ...[124, 168, 212].flatMap((cx) => cluster(cx, 82)), // by the river windows
  ...[124, 168, 212].flatMap((cx) => cluster(cx, 128)), // by the corridor
];
/** Order in which desk clusters are numbered, as [x, y] of any dot in the cluster. */
export const DESK_CLUSTER_ORDER = [
  [80, 128], // D1-D4
  [124, 128], // D5-D8
  [168, 128], // D9-D12
  [80, 82], // D13-D16
  [124, 82], // D17-D20
  [168, 82], // D21-D24
  [212, 82], // D25-D28
  [212, 128], // D29-D32
];
/** The Tributary's eight: desks as the others are, with the numbers they always had, that nobody of the office can have. */
export const BLOCKED_DESKS = [{ room: "tributary", dots: [...cluster(80, 82), ...cluster(80, 128)] }];
/**
 * Who works in the Tributary: [x, y] of their desk's dot, which way they look, and what they
 * are drawn from. They are not people of the office: no name, no ring, not in the roster,
 * nothing to click. Two of the eight desks are free.
 */
const TENANTS = [
  [76, 74, "e", "tributary: ada"], [84, 74, "w", "tributary: ben"], [76, 90, "e", "tributary: cy"],
  [84, 120, "w", "tributary: dot"], [76, 136, "e", "tributary: eli"], [84, 136, "w", "tributary: fay"],
];
/** A desk chair stands this far behind the middle of its desk (web/office/build.js), in plan pixels, and its seat is this high, in metres. */
const CHAIR = { back: 7.1, seat: 0.46 };
/**
 * The same people for whoever draws them (surroundings.js): `at` is where the middle of the hips
 * is, in plan pixels (the middle of the desk's chair), `f` the way they look ("e" or "w", as a
 * desk's facing is said), `seed` what they look like, `seat` how high the chair's seat is above
 * the floor, in metres. Each is one for the `"work"` of web/office/outdoors/passerby.js.
 */
export const MEMBERS = TENANTS.map(([x, y, f, seed]) => ({ at: [x + (f === "e" ? -CHAIR.back : CHAIR.back), y], f, seed, seat: CHAIR.seat }));
/** The desk "you" sit at until you book another one: [x, y] of its dot. East of it is open floor, for whoever queues. */
export const DEFAULT_MY_DESK = [216, 90];

// --- furniture --------------------------------------------------------------------
const chairs = (kind, f, role, room, ...pts) => pts.map((p) => ({ t: "chair", kind, f, role, room, p }));
const row = (xs, y) => xs.map((x) => [x, y]);
const col = (x, ys) => ys.map((y) => [x, y]);
const TABLES = [107, 119, 131, 143]; // the café tables along the Eddy's east windows

export const FURNITURE = [
  // --- the Tributary: coworking at the west end, behind a wall --------------------------------------
  // the members' lockers, their coats and skis, a rug down the room under both clusters of desks,
  // whose room it is on the wall towards the team area, the house rules on the glass by its
  // doorway, and what each of them has on the screens
  { t: "cabinet", r: [41, 52, 47, 100], h: 1.15 },
  { t: "coatrack", p: [50, 108] }, { t: "skis", p: [44, 106], f: "e" },
  { t: "poster", p: [98, 104], f: "w", art: "yield" }, // on the wall towards the team area: the west wall has the window
  // (a tree in a tub reaches 0.7 m: each stands at least that far from a pane, so that no leaf comes through the glass)
  { t: "plantpot", p: [48, 150] },
  { t: "planter", r: [64, 150, 96, 154] },
  { t: "rug", r: [60, 62, 97, 148], tone: "mustard" },
  { t: "decal", art: "tributary", p: [102, 104], f: "e", off: 0.02, y: 0.94, w: 0.9, h: 0.5 },
  { t: "decal", art: "members", p: [68, 158], f: "s", off: 0.02, y: 0.94, w: 0.62, h: 0.5 },
  ...TENANTS.map(([x, y, f]) => ({ t: "worksheets", p: [x, y], f })),

  // --- team area -------------------------------------------------------------------------
  // planters between the desks and the corridor
  { t: "planter", r: [108, 150, 140, 154] }, { t: "planter", r: [152, 150, 184, 154] },
  { t: "planter", r: [239, 58, 243, 98] },
  // the poster wall: the kitchen wall, where everyone on the way to coffee walks past
  ...[[56, "boysee"], [68, "potato"], [80, "right"], [92, "trace"], [104, "streak"]].map(([y, art]) => ({ t: "poster", p: [390, y], f: "w", art })),
  { t: "coatrack", p: [358, 57] }, // clear of the notice by the deck door
  { t: "plantpot", p: [384, 114] }, { t: "plantpot", p: [200, 151] },
  { t: "board", p: [262, 146], f: "s" }, { t: "board", p: [338, 146], f: "s" },
  { t: "planter", r: [284, 150, 316, 154] },
  { t: "rug", r: [282, 112, 318, 140], tone: "teal" },
  { t: "table", kind: "high", r: [291, 122, 309, 131] },
  // the campfire: the big screen in front of the window is where the remote people dial in
  { t: "screen", kind: "video", p: [289, 54], f: "s", room: "campfire", remote: true },
  { t: "rug", r: [262, 60, 316, 100], tone: "terracotta" },
  { t: "firepit", p: [289, 76] },
  { t: "sofa", r: [271, 91, 307, 99], f: "n", room: "campfire" },
  ...chairs("meeting", "e", "meeting", "campfire", [267, 70], [267, 80]),
  ...chairs("meeting", "w", "meeting", "campfire", [311, 70], [311, 80]),
  { t: "pouf", c: [278, 66] }, { t: "pouf", c: [300, 66] },
  // by the deck door: what the geese are told
  { t: "decal", art: "geese", p: [348, 50], f: "s", off: 0.09, y: 0.86, w: 0.42, h: 0.3 },

  // --- the Eddy: kitchen along the wall, high table, café tables at the east windows, sofas by the deck ----
  { t: "counter", r: [396, 60, 402, 100], f: "e" },
  { t: "fridge", r: [396, 101, 403, 109], f: "e" },
  // the sandwich board with the day's tab (builders.js), at the end of the kitchen's units: it
  // faces whoever comes in from the team area, and the camera
  { t: "tab", p: [401, 116], f: "s" },
  { t: "table", kind: "high", r: [420, 124, 438, 133] },
  ...chairs("stool", "s", "lounge", "eddy", ...row([424, 429, 434], 120.5)),
  ...chairs("stool", "n", "lounge", "eddy", ...row([424, 429, 434], 136.5)),
  { t: "lamp", kind: "bulbs", p: [429, 128.5] },
  // what the calendar puts on the high table and over it (calendar.js, builders.js)
  { t: "treats", p: [429, 128.5], h: 1.052 },
  { t: "pennants", s: [398, 112, 498, 112], h: 2.3 },
  { t: "bench", r: [490, 100, 498, 152], f: "w", room: "eddy", seats: col(494, TABLES) },
  ...TABLES.flatMap((y) => [
    { t: "table", kind: "cafe", r: [481, y - 3.6, 489.5, y + 3.6] },
    { t: "lamp", kind: "dome", p: [485.2, y] },
  ]),
  ...chairs("cafe", "e", "lounge", "eddy", ...col(476.5, TABLES)),
  { t: "sofa", r: [444, 53, 480, 61], f: "s", room: "eddy" },
  { t: "rug", r: [440, 62, 484, 94], tone: "blue" },
  { t: "round", c: [455, 72], rad: 2.8 }, { t: "round", c: [470, 72], rad: 2.8 },
  { t: "armchair", p: [449, 85], rot: 2.7, room: "eddy" }, { t: "armchair", p: [475, 85], rot: -2.7, room: "eddy" },
  { t: "plantpot", p: [492, 58] }, { t: "plantpot", p: [398, 152] },
  { t: "cooler", p: [408, 105] },
  { t: "tree", p: [410, 148] }, { t: "jackolantern", p: [410, 148] },
  { t: "goose", p: [424, 60], rot: -2.2 }, // it came in by the deck door, as the notice said it would

  // --- the deck ----------------------------------------------------------------------------
  { t: "railing", s: [300, 24, 500, 24] }, { t: "railing", s: [300, 24, 300, 50] }, { t: "railing", s: [500, 24, 500, 50] },
  { t: "stringlights", s: [300, 25, 500, 25], h: 2.25 },
  ...[[358, 37], [370, 37], [452, 37], [464, 37]].map((p) => ({ t: "deckchair", p, f: "n", room: "deck" })),
  { t: "planter", r: [304, 44, 326, 48] }, { t: "planter", r: [476, 44, 498, 48] },
  { t: "heater", p: [382, 41] },

  // --- corridor ------------------------------------------------------------------------------
  { t: "printer", r: [262, 169, 277, 175] },
  { t: "plantpot", p: [483, 170] },

  // --- Table Rock: the big room -----------------------------------------------------------------
  { t: "table", kind: "meeting", r: [60, 213, 100, 227] },
  ...chairs("meeting", "s", "meeting", "tableRock", ...row([66, 76, 84, 94], 209.5)), // (a forearm from the table: what is worked on lies on it)
  ...chairs("meeting", "n", "meeting", "tableRock", ...row([66, 76, 84, 94], 230.5)),
  ...chairs("meeting", "e", "meeting", "tableRock", [56.5, 220]), ...chairs("meeting", "w", "meeting", "tableRock", [103.5, 220]),
  { t: "screen", p: [95, 181], f: "s", room: "tableRock" },
  { t: "rug", r: [48, 198, 112, 242], tone: "moss" },
  { t: "cabinet", r: [41, 184, 46, 204], h: 0.9 },
  { t: "poster", p: [120, 246], f: "w", art: "wild" },
  { t: "plantpot", p: [46, 252] },

  // --- Bogus Basin: the small one ------------------------------------------------------------------
  { t: "table", kind: "meeting", r: [146, 208, 162, 236] },
  ...chairs("meeting", "e", "meeting", "bogus", ...col(142.5, [215, 229])),
  ...chairs("meeting", "w", "meeting", "bogus", ...col(165.5, [215, 229])),
  ...chairs("meeting", "n", "meeting", "bogus", [154, 239.5]),
  { t: "screen", p: [142, 181], f: "s", room: "bogus" },
  { t: "rug", r: [134, 200, 174, 248], tone: "plum" },
  { t: "poster", p: [184, 200], f: "w", art: "friday" },
  { t: "plantpot", p: [178, 252] },

  // --- restrooms: two basins under a mirror by the way in, three stalls down the east wall ---------------
  { t: "vanity", r: [188, 186, 194, 214], f: "e" },
  { t: "stalls", r: [198, 221, 213, 260], f: "w", n: 3 },
  { t: "plantpot", p: [209, 184] },

  // --- lobby: the welcome banner, the trailhead where logins queue, bikes, the frame between the lifts -----
  { t: "banner", p: [221, 184], f: "s" },
  { t: "trailhead", p: [234, 197], f: "s" }, // beside the banner, not in front of it
  { t: "bikes", p: [220, 246], f: "e" },
  { t: "frame", p: [254.6, 214], f: "w" },
  { t: "plantpot", p: [250, 252] },
  { t: "spud", p: [238, 250], h: 2.0 },

  // --- stairs, and the server closet behind them: six cabinets along its north wall, open to the south ------
  { t: "stairs", r: [303, 184, 348, 214] }, // both flights start at its west end: the 1.6 m west of it are the landing
  ...row([300, 306, 312, 318, 324, 330], 230.1).map((p) => ({ t: "rack", p, f: "s" })),
  { t: "closetkit", r: [287, 226, 354, 260] },
  { t: "decal", art: "serverroom", p: [356, 241.5], f: "e", off: 0.035, y: 0.98, w: 0.34, h: 0.34 }, // on its door

  // --- phone booths, each with a small screen on its east side -----------------------------------------
  { t: "table", kind: "desk", r: [359, 195, 370, 201] }, { t: "table", kind: "desk", r: [386, 195, 397, 201] },
  ...chairs("office", "s", "booth", "booth1", [364.5, 190]), ...chairs("office", "s", "booth", "booth2", [391.5, 190]),
  { t: "screen", kind: "small", p: [370.4, 192], f: "w", room: "booth1" }, { t: "screen", kind: "small", p: [397.6, 192], f: "w", room: "booth2" },

  // --- the Rapids: table tennis, a lamp over the net, the score on the wall ----------------------------------
  { t: "pingpong", p: [378, 233], f: "s" },
  { t: "lamp", kind: "dome", p: [378, 233] },
  { t: "decal", art: "score", p: [398, 218], f: "w", y: 0.9, w: 0.7, h: 0.5 },
  { t: "plantpot", p: [393, 252] }, // 0.8 m from the pane

  // --- Sawtooth: books, sofas, somewhere to read a diff in peace ------------------------------------------
  { t: "shelf", r: [412, 254, 470, 259] },
  { t: "poster", p: [402, 192], f: "e", art: "trees" },
  { t: "sofa", r: [458, 181, 494, 189], f: "s", room: "sawtooth" },
  { t: "sofa", r: [490, 204, 498, 240], f: "w", room: "sawtooth" },
  { t: "rug", c: [460, 220], rad: 27, tone: "mustard" },
  { t: "pouf", c: [448, 214] }, { t: "pouf", c: [456, 234] }, { t: "pouf", c: [472, 238] },
  { t: "round", c: [472, 214], rad: 2.8 },
  { t: "armchair", p: [440, 226], rot: 1.4, room: "sawtooth" },
  { t: "round", c: [420, 232], rad: 4.2, h: 0.74 },
  ...chairs("meeting", "s", "lounge", "sawtooth", [420, 225]), ...chairs("meeting", "e", "lounge", "sawtooth", [413, 232]),
  ...chairs("meeting", "n", "lounge", "sawtooth", [420, 239]),
  { t: "plantpot", p: [492, 252] }, { t: "plantpot", p: [408, 186] },
];

// --- places people go -----------------------------------------------------------------
// Standing spots: [x, y, facing]. `coffee`, `window`, `printer` and `wc` are where idle people
// go; `badge` is the queue of those who have to log in, first in line first; `game` is where
// two stand who play, two spots for each thing to play at (builders.js, `kit.game`).
export const SPOTS = {
  coffee: [[411, 68, "w"], [411, 78, "w"], [411, 88, "w"]],
  // at the river windows, at the deck's railing, and at the east end of the corridor
  window: [
    [112, 57, "n"], [146, 57, "n"], [190, 57, "n"],
    [344, 29, "n"], [398, 29, "n"], [432, 29, "n"], [482, 29, "n"],
    [493, 167, "e"],
  ],
  printer: [[269.5, 164, "s"]],
  wc: [[198, 192, "w"], [198, 203, "w"]], // at the two basins
  // The queue at the trailhead: down the lobby from the sign, then back up beside itself.
  badge: [[234, 207, "n"], [234, 215, "n"], [234, 223, "n"], [226, 223, "e"], [226, 215, "s"], [226, 207, "s"]],
  // The two ends of the table in the Rapids, a step behind each: the end its `f` has at its back first, then the one it looks at.
  game: [[378, 213, "s"], [378, 253, "n"]],
};

/**
 * Where somebody with nothing to do can be sent ("Go to…" in their menu; web/people/sim.js,
 * `goes`): a kind of SPOTS to stand at, a room with somewhere to sit, or one of the games.
 */
export const GO = [
  { id: "eddy", title: "The espresso bar", spots: "coffee" },
  { id: "deck", title: "The river deck", room: "deck" },
  { id: "pingpong", title: "The ping pong table", game: 0 },
  { id: "window", title: "The river windows", spots: "window" },
  { id: "sawtooth", title: "The Sawtooth library", room: "sawtooth" },
  { id: "printer", title: "The printer", spots: "printer" },
];

// Camera homes: [x, y] of what to look at and how many metres of floor to fit across. `team` is
// where the page opens, `floor` the whole of it.
export const VIEWS = {
  team: { at: [205, 122], span: 38 },
  floor: { at: [270, 148], span: 60 },
};
