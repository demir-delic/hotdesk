// The office in Bangkok: one floor of a tower on Ploenchit Road, with the road and the railway
// over it to the north. This is the whole of what web/office/build.js is handed as the place's
// `layout`; every name exported here is read there (its header lists them).
//
// The plan is invented: no drawing of the real floor was found. What stands on it is taken from
// photographs published of an office in Ploenchit Tower (fitted out by pbm in 2021, photographed
// by W Workspace): white and blue, a co-lab with a round stage and high tables, a long
// boardroom at the windows, seats let into a blue wall. It is kept small on purpose
// (place.js says why).
//
// The plan is drawn in decimetres, so a "pixel" is 10 cm and a desk of 80 x 160 cm is 8 x 16.
// The inside of the floor runs from [40, 40] to [300, 230]: 26 m by 19 m.
// Directions are plan directions: n = up, s = down, e = right, w = left.
import { planScale } from "../../office/plan.js";

export const PX_PER_M = 10;
export const PLAN_SIZE = [340, 270];
export const ORIGIN = [170, 135];

/** Plan px -> world metres, for this folder's own use (the surroundings). World +x is east, +z is south. */
export const { wx, wz, wlen } = planScale({ PX_PER_M, ORIGIN });

// --- thick walls ------------------------------------------------------------------------
// [x, y, w, h]. The facade is glass to the north, the south and most of the east (PARTITIONS).
export const WALLS = [
  [36, 36, 4, 198], // the west end of the floor
  [300, 36, 4, 74], // the east wall of the co-lab, which the big screen hangs on
  [204, 147, 56, 3], // the co-lab's kitchen wall, with the corridor behind it
  // the core: boardroom | lobby | lifts | the quiet room
  [130, 167, 3, 67], // boardroom | lobby
  [172.6, 167, 2.8, 17], [172.6, 198, 2.8, 12], [172.6, 224, 2.8, 10], // lobby | lifts, a doorway for each car
  [175.4, 167, 29.6, 3], // the lifts, along the corridor
  [202, 170, 3, 64], // lifts | the quiet room
  [175.4, 230, 26.6, 4], // the facade behind the lifts
];

/** Walls that are painted: a wall whose middle lies in one of the rects gets the colour, every other wall is white. The core is blue. */
export const PAINT = [{ color: "#2a4f9b", rects: [[128, 164, 207, 236]] }];

// --- rooms ------------------------------------------------------------------------
// rects are [x0, y0, x1, y1]. `floor` picks the material and whether people may walk there
// (carpet, corridor, oak and tile are walked on; stairs, lift and closed are not). A desk belongs
// to the room it stands in and is numbered under that room's `code` ("PT 700 D4").
export const ROOMS = [
  { id: "team", code: "PT 700", title: "Team area", floor: "carpet", rects: [[40, 40, 200, 150]] },
  { id: "colab", title: "Co-lab", floor: "corridor", rects: [[200, 40, 300, 147], [200, 147, 204, 150], [260, 147, 300, 150]] },
  { id: "corridor", title: "Corridor", floor: "corridor", rects: [[40, 150, 300, 170]] },
  { id: "board", title: "Boardroom", floor: "carpet", rects: [[40, 170, 130, 230]] },
  { id: "lobby", title: "Lift lobby", floor: "corridor", rects: [[133, 170, 172.6, 230]] },
  { id: "lift", title: "Lifts", floor: "lift", rects: [[175.4, 170, 202, 230]] },
  { id: "quiet", title: "Quiet room", floor: "carpet", rects: [[205, 170, 300, 230]] },
];

/** The rooms whose desks are handed out to whoever comes in. */
export const TEAM_ROOMS = ["team"];
/** Where a group meets, in the order the rooms fill up: rooms or zones that have seats which are not desks. */
export const MEETING_ROOMS = ["townhall", "board"];
/** Where idle people sit down: with their coffee, and for a rest. */
export const LOUNGES = { coffee: ["colab"], rest: ["quiet"] };

// Places within a room that people refer to by name; used for labels and seat roles.
export const ZONES = [
  // the corner of the co-lab with the stage and the big screen, where the remote people dial in
  { id: "townhall", title: "Town hall", rect: [236, 42, 298, 92] },
];

// --- thin partitions --------------------------------------------------------------
// Each is a segment [x0, y0, x1, y1]; door openings are simply left out.
//   window: facade (parapet + glass)   glass: interior glazing
const seg = (kind, ...list) => list.map((s) => ({ kind, s }));
export const PARTITIONS = [
  ...seg("window",
    [40, 40, 300, 40], // north, over the road
    [300, 110, 300, 230], // east, south of the co-lab's wall
    [40, 230, 130, 230], [133, 230, 172.6, 230], [205, 230, 300, 230], // south
  ),
  ...seg("glass",
    [40, 170, 70, 170], [82, 170, 130, 170], // the boardroom, its doorway between
    [205, 170, 240, 170], [254, 170, 300, 170], // the quiet room
  ),
];

// --- lifts ---------------------------------------------------------------------------
// Two cars, their doors on the lobby. `door` is the doorway in the lobby wall (a segment down the
// middle of that wall), `car` the car behind it, `wait` where people stand for it. A shaft is
// everything inside the lift block's walls: what the cars leave of it is solid.
const lifts = (core, doorX, carX0, carX1, waitX, doors) => doors.map(([y0, y1]) => ({
  core, door: [doorX, y0, doorX, y1], car: [carX0, (y0 + y1) / 2 - 7, carX1, (y0 + y1) / 2 + 7], wait: [waitX, (y0 + y1) / 2],
}));
export const LIFTS = lifts("c", 174, 175.4, 197.4, 166.5, [[184, 198], [210, 224]]);
export const LIFT_SHAFTS = { c: [175.4, 170, 202, 230] };

// --- desks ------------------------------------------------------------------------
// Six clusters of four in two rows: 24 desks. A dot is the middle of a desk; two dots side by
// side are a pair whose chairs are on the outside.
export const DESK_SIZE = [8, 16];
const cluster = (cx, cy) => [[cx - 4, cy - 8], [cx + 4, cy - 8], [cx - 4, cy + 8], [cx + 4, cy + 8]];
const COLUMNS = [72, 116, 160], WINDOW_ROW = 72, CORRIDOR_ROW = 118;
export const DESK_DOTS = [...COLUMNS.flatMap((cx) => cluster(cx, WINDOW_ROW)), ...COLUMNS.flatMap((cx) => cluster(cx, CORRIDOR_ROW))];
/** Order in which desk clusters are numbered, as [x, y] of any dot in the cluster. */
export const DESK_CLUSTER_ORDER = [...COLUMNS.map((cx) => [cx - 4, CORRIDOR_ROW - 8]), ...COLUMNS.map((cx) => [cx - 4, WINDOW_ROW - 8])];
/** The desk "you" sit at until you book another one: [x, y] of its dot. East of it is open floor, for whoever queues. */
export const DEFAULT_MY_DESK = [164, 126];

// --- furniture --------------------------------------------------------------------
// An item is built by the kind its `type` names: one every office has (web/office/furniture/),
// or this place's own (builders.js: the stage). `facing` is the way its front looks: "n", "e",
// "s" or "w", or a compass bearing in degrees for what stands at any angle (the armchairs).
const chairs = (kind, facing, role, room, ...pts) => pts.map((at) => ({ type: "chair", kind, facing, role, room, at }));
const row = (xs, y) => xs.map((x) => [x, y]);
const col = (x, ys) => ys.map((y) => [x, y]);
const HIGH_TABLES = [221, 259]; // the west edge of each of the co-lab's two high tables

export const FURNITURE = [
  // --- team area: planters between the desks and the corridor, the board, coats ---------------
  { type: "planter", rect: [56, 143, 88, 147] }, { type: "planter", rect: [100, 143, 132, 147] }, { type: "planter", rect: [144, 143, 176, 147] },
  { type: "board", at: [186, 95], facing: "w" },
  { type: "coatrack", at: [47, 142] },
  { type: "plantpot", at: [48, 50] },

  // --- co-lab: the stage and the big screen, the kitchen along its south wall, two high tables --
  { type: "stage", center: [272, 66], radius: 17 },
  { type: "screen", kind: "video", at: [299.4, 66], facing: "w", room: "townhall", remote: true },
  ...chairs("meeting", "e", "meeting", "townhall", ...col(243, [48, 60, 72, 84])),
  { type: "counter", rect: [208, 139, 246, 145], facing: "n" },
  { type: "fridge", rect: [247, 138, 255, 145], facing: "n" },
  ...HIGH_TABLES.flatMap((x) => [
    { type: "table", kind: "high", rect: [x, 108, x + 18, 117] },
    ...chairs("stool", "s", "lounge", "colab", ...row([x + 4, x + 9, x + 14], 104.5)),
    ...chairs("stool", "n", "lounge", "colab", ...row([x + 4, x + 9, x + 14], 120.5)),
    { type: "lamp", kind: "bulbs", at: [x + 9, 112.5] },
  ]),
  { type: "planter", rect: [202, 50, 206, 90] }, // between the desks and the co-lab
  { type: "plantpot", at: [292, 118] },

  // --- boardroom: the long table at the windows -------------------------------------------------
  { type: "table", kind: "meeting", rect: [62, 193, 108, 207] },
  ...chairs("meeting", "s", "meeting", "board", ...row([68, 79, 91, 102], 189.5)),
  ...chairs("meeting", "n", "meeting", "board", ...row([68, 79, 91, 102], 210.5)),
  ...chairs("meeting", "e", "meeting", "board", [58.5, 200]), ...chairs("meeting", "w", "meeting", "board", [111.5, 200]),
  { type: "screen", at: [118, 173], facing: "s", room: "board" },
  { type: "rug", rect: [50, 181, 120, 219], tone: "blue" },
  { type: "plantpot", at: [48, 221] },

  // --- lobby ------------------------------------------------------------------------------------
  { type: "plantpot", at: [140, 221] },

  // --- the quiet room: sofas along the blue wall and under the south windows ---------------------
  { type: "sofa", rect: [206, 178, 214, 214], facing: "e", room: "quiet" },
  { type: "sofa", rect: [246, 220, 282, 228], facing: "n", room: "quiet" },
  { type: "rug", center: [250, 198], radius: 20, tone: "teal" },
  { type: "round", center: [250, 198], radius: 2.8 },
  { type: "armchair", at: [272, 192], facing: 289, room: "quiet" }, { type: "armchair", at: [236, 186], facing: 151, room: "quiet" },
  { type: "plantpot", at: [291, 178] },
];

// --- places people go -----------------------------------------------------------------
// Standing spots: [x, y, facing]. `coffee` and `window` are where idle people go. A kind of
// spot a place does not have (here: printer, wc, badge, game) is one nobody goes to.
export const SPOTS = {
  coffee: [[216, 130, "s"], [227, 130, "s"], [238, 130, "s"]],
  window: [[94, 47, "n"], [138, 47, "n"], [188, 47, "n"], [222, 47, "n"], [293, 160, "e"], [293, 205, "e"]],
};

// Camera homes: [x, y] of what to look at and how many metres of floor to fit across. `team` is
// where the page opens, `floor` the whole of it.
export const VIEWS = {
  team: { at: [130, 100], span: 26 },
  floor: { at: [170, 140], span: 38 },
};
