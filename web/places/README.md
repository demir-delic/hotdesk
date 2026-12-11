# Making a place of your own

A place is one folder here and one line in `index.js`. The office, the people and everything
they do are the same everywhere; a place says what the floor looks like and where on Earth
it is.

| Folder | What it is for |
|---|---|
| `starter/` | The least a place can be: three files, a plan with one of everything a plan needs. **Copy this.** It is in no list, so nobody travels there. |
| `bangkok/` | A small real place. One of each thing a place may add: words of its own, a piece of furniture of its own, grounds outside. Read it second. |
| `boise/` | A large one, with everything: a calendar, posters, signs, a game, stairs, a queue for logins. Look things up in it. |

## 1. Copy the starter

```sh
cp -R web/places/starter web/places/harbour
```

- In `web/places/harbour/facts.js`, set `id` to the folder's name (`"harbour"`) and give it a
  `title`, a `where`, its latitude and longitude, and its time zone.
- In `web/places/index.js`, add `import harbour from "./harbour/facts.js";` and put `harbour`
  into the list of Hotdesk's own places there. The first of that list is where the
  office opens.

Start the demo (`npm run demo`) and open <http://127.0.0.1:4477/?place=harbour&view=floor>.
You have the starter's floor under your own name. `P` in the page lists it with the others.
Put yours last in the list unless Hotdesk should open there.

The page reads your files anew each time it is loaded, so save and reload. Only `facts.js`
and `index.js` are read by the server too: start the server again when you change those.

## 2. Draw the plan

Everything is in `layout.js`, in the plan's own pixels: x to the east, y to the south. The
starter draws in decimetres (`PX_PER_M = 10`), so a number is 10 cm. `ORIGIN` is the pixel
that becomes the middle of the world; put it in the middle of your floor. `PLAN_SIZE` is the
size of the whole drawing: leave some air round the floor.

Work in this order, and look after every step:

1. **Rooms** (`ROOMS`): rectangles of floor, `[x0, y0, x1, y1]`. Rooms that touch are open to
   each other. Make them meet exactly: a strip no room covers has no floor, and nobody can
   cross it. Glass and windows are lines on the edge where two rooms meet and take no floor;
   only a thick wall stands between two rooms, and each ends at its face.
2. **Walls and glass** (`WALLS`, `PARTITIONS`): thick walls are rectangles `[x, y, w, h]`,
   windows and glass are segments along the edges of rooms. Every edge of the floor needs one
   or the other. A doorway is a gap you leave: about a metre wide looks right, and under half
   a metre nobody gets through.
3. **The lift** (`LIFTS`, `LIFT_SHAFTS`): the fiddly part. `starter/layout.js` lists the five
   things that have to agree, and how they lie for a lift on another side of the lobby. The
   easy way is to move the starter's lift as a whole: add the same number to every x (or y)
   of its walls, its room, its `door`, `car`, `wait` and its shaft.
4. **Desks** (`DESK_DOTS`): the middle of each desk. They come in pairs that face each other.
5. **Furniture** (`FURNITURE`) and **where people stand** (`SPOTS`).
6. **The camera's homes** (`VIEWS`): what `Team` and `Floor` in the top bar look at.

## 3. Ask what is wrong with it

```sh
npm run place -- harbour
```

The place has to be in `index.js` first. This opens it in a browser of its own and says, in
words and with the plan's coordinates, whatever is wrong:

- something standing in a wall or in something else, or hung where there is no wall
- a room nobody can walk into, and why where that can be said (a strip without floor, no
  doorway)
- floor that ends in nothing: an edge with no wall or window on it
- a lift whose door, car, shaft and place to wait do not agree
- a seat or a spot nobody can walk to

It also leaves two pictures of the floor from straight above, north at the top: one as it
is, and one with your plan written over it (a grid in the plan's numbers, every room's id,
the spots where people stand and the way they look, each lift's door, car and place to wait).
Read coordinates off the second one. (It needs Chrome; `CHROME=/path/to/chrome` says where,
if it is not found.)

If the place does not build at all (no lift, no desk, a kind of furniture nobody builds),
the page says why in a line at the top and shows the first place instead; `npm run place`
prints the same line.

`npm run check` is the whole smoke check. It holds every place in `index.js` to the same
rules, whatever it is called: add yours to the list and it is checked with the others.

## Furniture every office has

An item says what it is, where it is, and which way it looks:

| Name | What it says |
|---|---|
| `type` | What it is: `"sofa"`, `"table"`, … Some come in several kinds (`kind`) |
| `at` | A point `[x, y]`: its middle. For what is hung on a wall, the point on the wall |
| `rect` | `[x0, y0, x1, y1]`, for what has a length and a width |
| `center`, `radius` | For what is round |
| `facing` | The way its front looks: `"n"`, `"e"`, `"s"` or `"w"` (n is up on the plan). A seat faces the way whoever sits on it looks; a counter, a screen or a board faces the people in front of it. What stands free at any angle (an armchair) may give a compass bearing in degrees instead: 0 north, 90 east, 180 south, 270 west |
| `room` | The room or zone a seat belongs to (its `id`) |
| `role` | What a chair is for: `"meeting"` where a group sits, `"lounge"` where idle people do |

These are in the starter's scale:

```js
{ type: "chair", kind: "meeting", facing: "s", role: "meeting", room: "meeting", at: [142, 29.5] } // at a meeting table
{ type: "chair", kind: "stool", facing: "s", role: "lounge", room: "colab", at: [225, 104.5] }     // at a high table: stools go with it
{ type: "sofa", rect: [30, 108, 66, 116], facing: "n", room: "team" }
{ type: "armchair", at: [272, 192], facing: 289, room: "quiet" }       // looks a little north of west
{ type: "table", kind: "meeting", rect: [136, 33, 164, 47] }           // kinds: meeting, high, cafe
{ type: "round", center: [250, 198], radius: 2.8 }                     // a small round table
{ type: "counter", rect: [160, 80, 178, 86], facing: "n" }             // the kitchen: people stand north of it
{ type: "fridge", rect: [247, 138, 255, 145], facing: "n" }
{ type: "screen", at: [150, 61], facing: "n", room: "meeting" }        // lists who meets in that room
{ type: "screen", kind: "video", at: [299.4, 66], facing: "w", room: "townhall", remote: true } // where remote people dial in
{ type: "board", at: [117, 92], facing: "w" }                          // the team's board
{ type: "rug", rect: [26, 92, 70, 118], tone: "blue" }                 // or center and radius for a round one
{ type: "lamp", kind: "bulbs", at: [230, 112.5] }                      // kinds: bulbs, dome
{ type: "planter", rect: [56, 143, 88, 147] }
{ type: "plantpot", at: [28, 28] }
{ type: "coatrack", at: [112, 112] }
```

Chairs at a table stand about 3.5 dm from its edge and face it. A standing spot in `SPOTS`
is `[x, y, facing]`: where somebody stands, and the way they look (at the counter, out of
the window).

There are more (`bench`, `pouf`, `cabinet`, `shelf`, `rack`, `stairs`, `poster`, `decal`,
`frame`, `curtain`, `printer`); `boise/layout.js` uses them all, and the code of each is in
`web/office/furniture/`. The oldest place, `boise/`, writes the same
names in short: `t` for `type`, `p` for `at`, `r` for `rect`, `c` and `rad` for `center` and
`radius`, `f` for `facing`, and `rot` for an angle in radians. Both spellings work; use the
long ones.

Three things the office needs from the furniture:

- **A room to meet in** is a room or zone named in `MEETING_ROOMS` that has seats with
  `role: "meeting"`. Give it a `screen` and the screen lists who is meeting there.
- **Somewhere to sit with nothing to do** is a seat with `role: "lounge"` (a sofa or an
  armchair is one already) in a room named in `LOUNGES`: `coffee` for the rooms people sit in
  with a coffee, `rest` for the ones they sit in without.
- **Coffee** is `SPOTS.coffee`: where people stand for it, facing the counter.

## The weather

`climate` in `facts.js` is what the invented weather is made from: twelve numbers a line,
January first. `mean` is the temperature over day and night in °C and `swing` how far the
afternoon is above it; `cloud` is how much of the sky is covered on an ordinary day (0 to
1); `wet` is how readily it rains (rain falls when a wave between 0 and 1 is above it: at
0.7 about one hour in ten, at 0.9 hardly ever); `showers` runs from 0 (steady rain) to 1 (short
heavy showers late in the day); `fog` is the share of calm mornings that start in fog.
Rough numbers are fine: `starter/facts.js`
is a mild, damp place in the north, `bangkok/facts.js` the tropics, `boise/facts.js` dry
with cold winters.

## What else a place may bring

All of it is optional and goes into the object `place.js` exports. The top of
`web/office/build.js` says what each is handed.

| Key | What it is | Example |
|---|---|---|
| `phrases` | The words the office says differently here; the rest is plain English | `bangkok/phrases.js` |
| `builders` | Furniture only this place has: `{ type: (kit, item) => … }`, built for every item of that `type` | `bangkok/builders.js` |
| `surroundings` | What is outside the windows. Without it the floor stands in the sky | `bangkok/surroundings.js` |
| `calendar` | What is on a given day, for the place's own builders | `boise/calendar.js` |
| `posters`, `decals` | Drawings for the walls | `boise/posters.js`, `boise/signs.js` |

Two rules the smoke check holds grounds to: somebody is out there on foot and moves
(`web/office/outdoors/passerby.js` gives you walkers in a few lines), and the grounds are
built of no more than 130,000 triangles in 60 meshes, since all of it is drawn in every
frame.
