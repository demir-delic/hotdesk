// The starter's plan: one room of desks, a meeting room, a lobby with a counter and one lift.
// This is the whole of what web/office/build.js is handed as the place's `layout`; every name
// exported here is read there (its header lists them all, with the ones left out here).
//
//      20                         120                  180
//   20  +--------------------------+--------------------+
//       |                          :                    |
//       |   desks      desks       :   meeting room     |
//       |                          :                    |
//   64  |          team            +- - - - - - - - - - +
//       |                            lobby    counter   |
//   87  |                                   +===========+
//       |   sofa                    board   #  lift     #
//  120  +-----------------------------------+===========+
//
// The plan is drawn in decimetres: a "pixel" is 10 cm, so a desk of 80 x 160 cm is 8 x 16 and
// the floor above is 16 m by 10 m. Any scale will do (PX_PER_M says which), and so will a
// drawing traced from a picture. x grows to the east and y to the south; a facing is the plan
// direction something looks in: n = up, s = down, e = right, w = left.

/** How many pixels of the plan are a metre. */
export const PX_PER_M = 10;
/** The size of the whole drawing, with some air round the floor. */
export const PLAN_SIZE = [200, 140];
/** The pixel that is the middle of the world: the middle of the floor. */
export const ORIGIN = [100, 70];

// --- thick walls ------------------------------------------------------------------------
// [x, y, w, h]: a wall is a rectangle of the plan, as thick as it is drawn. Only the lift's
// block has any here; the rest of the outside is glass (PARTITIONS).
export const WALLS = [
  [155.2, 87, 2.8, 11], [155.2, 112, 2.8, 12], // lobby | lift, with the doorway between them
  [158, 87, 26, 3], // the lift's north side, which the counter stands at
  [180, 90, 4, 34], // behind the lift
  [158, 120, 22, 4], // and south of it
];

// --- rooms ------------------------------------------------------------------------
// rects are [x0, y0, x1, y1], and a room may have several. `floor` picks the material and
// whether people may walk there (carpet, corridor, oak and tile are walked on; stairs, lift and
// closed are not). Rooms that touch with nothing between them are open to each other; a strip
// that no room covers has no floor. A desk belongs to the room it stands in and is numbered
// under that room's `code` ("ST 100 D4").
export const ROOMS = [
  { id: "team", code: "ST 100", title: "Team area", floor: "carpet", rects: [[20, 20, 120, 120]] },
  { id: "meeting", title: "Meeting room", floor: "carpet", rects: [[120, 20, 180, 64]] },
  { id: "lobby", title: "Lobby", floor: "corridor", rects: [[120, 64, 180, 87], [120, 87, 155.2, 120]] },
  { id: "lift", title: "Lift", floor: "lift", rects: [[158, 90, 180, 120]] },
];

/** The rooms whose desks are handed out to whoever comes in. */
export const TEAM_ROOMS = ["team"];
/** Where a group meets, in the order the rooms fill up: rooms that have seats which are not desks. */
export const MEETING_ROOMS = ["meeting"];
/** Where idle people sit down: with their coffee, and for a rest. */
export const LOUNGES = { coffee: ["team"], rest: ["team"] };

// --- thin partitions --------------------------------------------------------------
// Each is a segment [x0, y0, x1, y1]. A doorway is a gap: leave it out.
//   window: the facade (a parapet with glass on it)   glass: glazing between rooms
const seg = (kind, ...list) => list.map((s) => ({ kind, s }));
export const PARTITIONS = [
  ...seg("window",
    [20, 20, 180, 20], // north
    [20, 20, 20, 120], // west
    [20, 120, 158, 120], // south, as far as the lift
    [180, 20, 180, 90], // east, likewise
  ),
  ...seg("glass",
    [120, 20, 120, 36], [120, 48, 120, 64], // the meeting room, its doorway between
    [120, 64, 180, 64],
  ),
];

// --- the lift -------------------------------------------------------------------------
// People come and go by it, so there has to be one, and this is the part of a plan that is
// easiest to get wrong. Five things have to agree (`npm run place` says which does not):
//
//   the wall between the lobby and the lift, with a gap for the doorway   WALLS, the first line
//   `door`    the doorway: a segment down the middle of that wall, exactly as long as the gap
//   `car`     the car: a rect that begins at the wall's far face, as wide as the door and
//             opposite it, about 2.2 m deep
//   `wait`    where people stand for it: straight in front of the door, about a metre out,
//             on floor they can walk on
//   the shaft: everything inside the lift's walls, and the same rect as the room "lift"
//
// The lobby's floor ends at the near face of that wall and the lift's room begins at its far
// face: the wall itself is on neither. Here the lift is east of the lobby, so the wall runs
// north to south and the door is a segment with one x. For a lift on another side, turn all
// five together: with the lift north of the lobby the wall runs east to west, the door is a
// segment with one y, the car lies north of it and people wait south of it.
//
// `core` names the shaft a car runs in; cars side by side may share one (give each its own
// gap in the wall, its own `door`, `car` and `wait`; web/places/bangkok/ has two).
export const LIFTS = [{ core: "a", door: [156.6, 98, 156.6, 112], car: [158, 98, 180, 112], wait: [148, 105] }];
export const LIFT_SHAFTS = { a: [158, 90, 180, 120] };

// --- desks ------------------------------------------------------------------------
// A dot is the middle of a desk. Two dots side by side are a pair that face each other, with
// their chairs on the outside; here two clusters of four, so eight desks. (A desk by itself goes
// into DESKS instead, as { at: [x, y], facing } with the way whoever sits there looks.)
export const DESK_SIZE = [8, 16];
const cluster = (cx, cy) => [[cx - 4, cy - 8], [cx + 4, cy - 8], [cx - 4, cy + 8], [cx + 4, cy + 8]];
export const DESK_DOTS = [...cluster(46, 52), ...cluster(86, 52)];
/** The order in which the clusters are numbered, as [x, y] of any dot in each. */
export const DESK_CLUSTER_ORDER = [[42, 44], [82, 44]];
/** The desk "you" sit at until you book another: [x, y] of its dot. Whoever needs you queues beside it, so leave some floor there. */
export const DEFAULT_MY_DESK = [90, 60];

// --- furniture --------------------------------------------------------------------
// An item is built by the kind its `type` names: one every office has (web/office/furniture/;
// web/places/README.md lists them with an item of each), or one of the place's own (`builders`
// in place.js). It says where it is as `at` (a point: its middle), `rect` ([x0, y0, x1, y1]) or
// `center` and `radius`, and which way its front looks as `facing`: "n", "e", "s" or "w". For a
// seat that is the way whoever sits there looks; for a counter, the side people stand at.
// A seat that is not at a desk says which `room` it is in and what it is for (`role`):
// "meeting" seats are where a group sits, "lounge" seats where idle people do.
const chairs = (facing, y, ...xs) => xs.map((x) => ({ type: "chair", kind: "meeting", facing, role: "meeting", room: "meeting", at: [x, y] }));

export const FURNITURE = [
  // --- team area --------------------------------------------------------------------------
  { type: "board", at: [117, 92], facing: "w" }, // the team's board: who is doing what
  { type: "sofa", rect: [30, 108, 66, 116], facing: "n", room: "team" },
  { type: "rug", rect: [26, 92, 70, 118], tone: "blue" },
  { type: "plantpot", at: [28, 28] },
  { type: "coatrack", at: [112, 112] },

  // --- meeting room: a table for six, and the screen that lists who meets ----------------
  { type: "table", kind: "meeting", rect: [136, 33, 164, 47] },
  ...chairs("s", 29.5, 142, 150, 158),
  ...chairs("n", 50.5, 142, 150, 158),
  { type: "screen", at: [150, 61], facing: "n", room: "meeting" },

  // --- lobby: coffee ---------------------------------------------------------------------
  { type: "counter", rect: [160, 80, 178, 86], facing: "n" },
  { type: "plantpot", at: [128, 112] },
];

// --- places people go -----------------------------------------------------------------
// Standing spots: [x, y, facing]. `coffee` and `window` are where idle people go. A kind of
// spot a place does not have (printer, wc, badge, game) is one nobody goes to.
export const SPOTS = {
  coffee: [[165, 72, "s"], [173, 72, "s"]],
  window: [[60, 26, "n"], [26, 70, "w"], [100, 114, "s"]],
};

// Camera homes: [x, y] of what to look at and how many metres of floor to fit across. `team` is
// where the page opens, `floor` the whole of it.
export const VIEWS = {
  team: { at: [80, 60], span: 16 },
  floor: { at: [100, 70], span: 24 },
};
