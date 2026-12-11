# How the office is drawn

What stands behind the rules of CLAUDE.md's "How it is drawn": how the light, the night and
the painter work where the code does not make it obvious, why a thing is done the roundabout
way, and what a frame costs now and how that is known. What each thing looks like is in the
code.

## How the office is lit and what it is made of

**What everything is made of**

- **Surfaces** (`web/office/surface.js`). Every lit material is made there and is physically
  based: a surface has a colour, a roughness and is metal or is not. `painted()` is for what a
  `Batch` merged and reads roughness and metal per vertex; `surface({ … })` is for a mesh of
  one colour or texture; `glazing({ … })` is glass, whose reflection is not thinned by how
  clear the pane is. No other file makes a lit material, which is what let people's shadows
  (below) be added in one place.
- **Shapes** (`geo.js`). `box` has its edges eased (cut off up to 14 mm wide with normals that
  turn across the cut: 44 triangles for 12, and the edge catches the light); a box thinner
  than 2 cm stays a sheet. A `cyl` of eight sides or more is drawn round with at least twenty;
  fewer sides mean a prism. A batch for what is unlit, glass or out of doors is made with
  `{ edge: 0 }`.
- **Furniture.** Sofas, benches and armchairs are shallower than their rectangle on the plan:
  the seat ends 23 cm in front of where people sit, so their legs hang down in front of it
  and not inside it. Blinds are a few slats each a finger thick: as thin and close as real
  ones they ran into a grey shimmer.
- **Floors** (`textures.js`, `floorTextures()`). Each is worked out number by number, without
  a canvas (so Safari has nothing to get wrong), as up to three pictures: its colour, its
  relief and how rough each spot is. The relief is kept as directions in the floor's own
  space: read the usual way, as heights, it cost a frame 2 ms wherever floor filled the
  screen. Together the floors cost a frame about 0.2 ms; working the pictures out takes 28 ms
  when the page loads.

**Light**

- **The sky as light** (`sky.js`). Whenever the light is set, the sky as it is then (with most
  of its blue taken out, since what a desk mirrors indoors is a ceiling) is drawn into an
  environment map: steel, glass and laminate mirror it and by day it carries half of the
  light from all round, the hemisphere light the rest. After dark the sky has none to give
  and the hemisphere light keeps its own share. Shadow edges are 2.6 steps of the shadow map
  soft.
- **After dark the lights are on in the rooms somebody is in** (`surface.js`, `roomlight`;
  `build.js`, `setLamps`). A room's light is all over it, the same everywhere, and it is not
  a lamp of the scene: the scene has no lamp. It is a picture of the floor from above, 1024
  spots a side (7.5 cm on a floor 77 m long), that says how much of the rooms' light falls on each
  spot, and every surface reads its own spot from it and adds its own colour in that light,
  more on what faces up (0.62 to 1). A face that stands upright reads the spot 25 cm in front
  of it, so the two faces of a wall 6 cm thick lie in two rooms. Each room has a picture of
  its own, made when the place is built (60 ms for 29 rooms): its floor, and a metre of
  whatever lies beyond that no wall, lift block or closed door keeps the light from, fading
  out, so light spills through a doorway and through glass and no line is drawn where two
  rooms are open to each other. What is read is the brightest of the rooms lit now, each at
  its level; it is put together anew only in the frames in which a level changes (0.15 to
  1 ms). `setLamps` has a room's light come on and go out over 0.7 s, and at once when it was
  last told more than half a second ago. The light is "#ffe2bd" at 0.5 of a surface's own
  colour (`roomlight.lay`); nothing below the floor is in a room; no room's light shines on a
  journey's aircraft (`lamplight.away`).
  *Why not lamps.* Six lamps cannot light whole rooms: a team area is over twenty metres long
  and people sit in five rooms at once; and every surface added up six lamps for every point,
  where it now reads one picture once. Lamps that follow the people light small patches,
  and what is wanted is whole rooms lit, or a big part of one.
  *Whose rooms.* `sim.js` (`lit`) says where the office's people are: you, whoever is on the
  floor, and whoever is in the WC, though they are out of sight there. A place's own people
  are not the office's: its `surroundings` may return `inside()`, where they are indoors, and
  their rooms are lit as well.
  *Limits.* A lift's door stops no light, shut or open; nothing casts a shadow in a room's
  light and nothing glints in it; a walled room drawn inside another's floor (a meeting room
  in a team area) is lit with it.
- **The sun's shadows** are drawn once and kept until the light is next set (every half
  minute, and that waits while the camera moves): drawing 400,000 triangles as the sun sees
  them costs more than a frame.
- **People's shadows** (`surface.js`, `sky.js`, `figure.js`). People move, so they are not in
  that picture. They have a second one, as large as the sun's (4096 pixels a side: at half
  that a shadow shows its steps close up; drawing it costs 0.25 ms either way), drawn with the sun's own camera
  and holding only what is on the layer `MOVING` (a figure's solid parts from the size of a
  hand up, and the case it pulls). Every surface that takes the sun's shadow reads it in the
  same breath: `surface.js` adds one line after three.js's own where the sun is dimmed (it
  finds that line by its text, and says so in the console should a later three.js word it
  differently; people would then cast no shadow, nothing worse). `main.js` asks for the
  picture when somebody has moved, thirty times a second at most, and twice a second besides.
- **Pools of lamp light** (`textures.js`, `glowTexture`) are a soft disc laid over the floor
  by adding. The disc is worked out number by number and is solid, with its fading in its
  colour. Two faults came from doing it otherwise. Drawn on a canvas, it came out strewn with
  coloured specks in Safari and nowhere else, like light through a prism:
  Safari hands a canvas that has see-through pixels to WebGL with stray colours among them,
  wherever a colour is a shade stronger than its own opacity. And with the fading in the
  opacity, a pool faded one way drawn straight to the screen and another in the full light,
  where it became a disc with a rim. No canvas with see-through pixels is used for light
  again; the other canvases with transparency (decals, the lettering on the aircraft) are
  drawn over what is behind them, where a stray shade is not seen.

**The frame** (`web/art/painter.js`, the style "Lit")

- **The scene** is drawn once, into a buffer (of the canvas' size, or smaller: `REST_PIXELS`, below) that holds light (not
  finished colours) in 32 bits a pixel and is smoothed with 2 samples where the screen has
  two pixels to the point, 4 where it has one. Where the graphics card cannot draw into that
  format the painter finds out once and takes 64 bits. Smoothing is what a buffer costs: with
  4 samples and 64 bits it was 4 ms of a frame, like this it is about 1.
- **The shade** where things stand close together is a pass of the painter's own at half the
  size each way, from the depth the scene's drawing left behind (so glass, which writes no
  depth, is not in the way). Every point takes eight looks round itself, each
  point starting its round at another angle in a pattern that repeats every four points; the
  smoothing afterwards is two runs of four along and across, which takes such a pattern out
  whole, and it does not cross from one thing onto another. three.js's `GTAOPass` looked as good and cost five times as much.
- **The glow** round whatever is brighter than 1.7 times white paper (the office's `glow`
  batch is drawn at 2.4 times, so lamps and screens glow and a desk in the summer sun does
  not) is taken at a quarter of the size, shrunk by half three more times and spread on the
  way back up. Its largest picture has a sixteenth of the screen's pixels.
- **The plate** is one pass over the canvas that lays shade and glow onto the picture, rolls
  off the brightest whites and, in "Comic", draws.
- **The painter keeps every program**, about a hundred. three.js threw 22 away with every
  journey and made them anew for the first frame of the new place. The programs of all three
  lights (day, dusk, night) are made ready five seconds after the opening. After a change of
  style or of place the picture stands while its programs are made, not the page.
- **The scene is drawn with 1.5 pixels to the point at most** (`REST_PIXELS`), at rest and
  in motion, and enlarged onto the canvas by the plate: three quarters of the canvas each
  way on a screen with two pixels to the point, 56 % of the pixels. What is wanted is more
  than sixty frames a second at all times, with room to spare:
  a frame is paid for by its pixels, nothing else in it costs more than 1.7 ms ("Where a
  frame in Lit goes"), and in a window of 1728 x 1117 points this took Lit from 8.7 to
  13.2 ms down to 6.7 to 8.9 (2026-12-08). The picture at rest is a shade softer than the screen could show; Plain is not
  touched. Setting it to 2 is as it was.
- **A moving view is drawn at a size the painter finds** (`web/art/pace.js`, `MOTION` from 1
  down to 0.48): a size smaller when a fifth of the frames come late, a size larger after
  ten seconds of moving with none late, and a size that failed is left alone for 20 s, then
  twice as long. The buffer of the size at rest is kept.
- **Whoever walks or runs in sight** of a view that stands still is drawn sixty times a second
  where the card keeps that up, and thirty where it does not; with nobody walking the office
  is drawn thirty times a second by design. A screen that asks 120 times a second is answered
  sixty times.
- **When a frame is drawn goes by the screen's refreshes, counted** (`web/art/beat.js`),
  never by how long ago the browser last asked for one. Measured in WebKit on a screen that
  refreshes 120 times a second, which is what Safari is asked at on such a screen (the
  frame log's refresh there is 8.3 ms; `RATE=screen` with `wkpage.mjs` is that page): an empty page is asked
  every 8 or 9 ms, the office every 1 to 30, since an asking comes when the page and the
  card are done with the frame before, and the next one at its refresh, early by as much.
  A loop that drew whenever 12.5 ms had gone by drew one refresh after a frame and two
  after the next, by turns (the log's usual wait while the view moved was 14 ms, neither 8
  nor 17), and that was the stutter with every frame done in time, and most of the 2 to 4
  per cent the log called late. Counted, a frame is drawn every second refresh there
  (every fourth with nothing moving, every one and every second at sixty), and what moves
  is moved by the refreshes that went by, so equal steps are shown at equal steps. The
  count knows which refresh an asking belongs to by where on the screen's period the
  askings fall that came after one on which nothing was drawn; the file's header has how,
  and what it does when the period was measured wrong. An asking in the last quarter
  before a refresh is taken for that refresh: WebKit asks a ms or two early now and then,
  and to let such a one go by costs a whole refresh.
- **An open Web Inspector stalls the page.** One of a WebKit browser, left open on Hotdesk for a day
  (2.5 GB by then), was busy for four seconds every 139 s, and the page it looks at
  stood still seven or eight times for 100 to 600 ms each time, whatever it was doing and
  through every reload (2026-12-08; found by watching which process was busy when the
  log's stalls came). Stalls that come to the second are looked for outside the page
  first.
- **A frame that is due is drawn whether the browser asks for it or not.** Asked 120 times
  a second, WebKit leaves an asking out now and then and brings others late, with nothing
  for the page to be busy at (an empty page, a minute, on a card nothing else drew on: 42
  of 7,200 left out and 26 more than 6 ms late; asked sixty times a second, none), and
  every second or fourth of those is one a frame was due on: that was the one per cent
  late that was left when frames were counted by refreshes. A timer set for a third of a
  refresh after the due one draws the frame if the asking has not (`standBy` in
  `main.js`; such a timer fired within 5 ms of its refresh 426 times of 443). The plate
  and the log count those frames ("unasked"). **Not known:** when the browser shows a
  frame drawn so. The card is at it from the timer on and the browser has it at whatever
  it does next, which is why it is taken to be in time; that cannot be seen from a window
  on no screen.

### What a frame costs

**How it is measured.** `tools/check/cost.mjs` draws a frame and reads one pixel back, which
makes the browser wait for the graphics card; twenty in a row, five times over, the best
average counts. That is more than a frame costs in the running page (the reading back is
some 2 ms of each number), and anything else that draws on the same card raises it, so only
numbers taken back to back compare. `tools/check/motion.mjs` turns the view in the running
page and reports the wait from one frame to the next (`WHEN=dark` for after dark);
`walk.mjs` watches the running page while people walk; `load.mjs` times an opening, with
`COLD=1` as on a first visit. Each runs in Chrome through `page.mjs` and in the system's
WebKit through `wkpage.mjs`; `tools/check/webkit.sh` saves the canvas from WebKit to look at.

### In Safari's engine, at the size of a real window

Hotdesk is used in Safari, in a window that fills a laptop's screen: about 1728 x 1117
points at two pixels to the point, 3456 x 2234, half as many pixels again as the tools' own
2880 x 1800. So the numbers that count are taken with `SIZE=1728x1117` in front of each
tool, in WebKit. On an Apple-silicon laptop (M1 Pro), on a quiet card, 2026-12-06, as the
range over three views (a team room, close to a desk, the whole floor) and the two places
there were then:

| ms per frame | Plain | Lit | Lit, while the view moves | Comic |
|---|---|---|---|---|
| WebKit, by day | 4.5 to 5.8 | 8.1 to 9.3 | 5.8 to 6.6 | 6.2 to 6.9 |
| WebKit, after dark | 5.5 to 7.0 | 8.8 to 10.4 | 6.5 to 7.1 | 6.9 to 8.3 |

That is 325,000 to 506,000 triangles in 66 to 384 draws, and a moving view at three quarters
of the size; Chrome is 0.5 to 1 ms dearer. Since then the rooms' light took the lamps'
place (after dark, the commit before
and after in turn on a busy card: Plain 10.3 to 11.2 ms before and 5.6 to 6.4 after, Lit
15.3 to 17.9 and 11.3 to 13.9) and Boise's grounds grew (2026-12-08, by day, with another
browser drawing on the card: Plain 5.9 to 7.0, Lit 10.4 to 11.4, moving 7.5 to 8.3, Comic 8.1 to 8.9).

- **Where a frame in Lit goes** (Chrome at 2880 x 1800, 2026-12-05): 8.3 ms the scene itself,
  2.4 the buffer and the last pass, 1.7 the shade and 0.3 the glow. In WebKit at 3456 x 2234
  with the scene at full size (2026-12-08, a team room of twenty desks by day, 10.7 ms; each
  taken away by itself): the buffer's two samples 1.7 ms, the sun's shadow read five times
  for one 0.8 and no shadows at all 1.5, the sky's mirror 1.0, the canvas' own smoothing
  (which Lit does not need) 0.5, fog and glass nothing; a scene of one flat colour 7.3 and
  an empty one 5.0, of which the buffer and the plate are 3.5. At 1.5 pixels to the point
  the frame was 8.3, at 1.25 6.6, at one 5.5: about 1 ms for every million pixels and
  3.7 ms that no size takes away. **Before measuring, see that the Mac is on mains**
  (`pmset -g batt`): on a nearly empty battery every number here doubled from one run to
  the next, Plain's too.
- **While the view moves** a frame has a sixtieth of a second, and the page's own work is
  2 ms of it (1.6 to 2.1 handing the drawing over, 0.4 people's shadows, 0.1 to 0.2 the
  people, 0.1 the name tags): the rest is the graphics card's. Turning the view for six
  seconds in WebKit: 357 to 361 frames of 360, the usual wait 17 ms, none to four late, by
  day and after dark; the size stayed at three quarters.
- **What is not every frame**: setting the light anew every half minute takes 3 ms and has the
  next frame redraw the sun's shadows (about 8 ms more), and waits while the view moves;
  people's shadows are some 200 small draws when somebody has moved.
- **Opening**, WebKit: the first full picture 0.53 to 0.65 s after the page was asked for on
  a usual visit (the place built by 0.25 to 0.37 s). Safari keeps programs between visits; on
  a first visit after a change to how the office is drawn (`COLD=1`) it is 3.8 to 4.1 s, the
  page at work under the cloud meanwhile.
- **A journey**: the place is built in 75 to 100 ms behind the cloud (a batch writes its
  parts straight into the rows of its mesh, or it would be 240); the longest wait between two
  frames is 100 to 173 ms, and 0.56 s on the first flight, with its programs new. Nightfall
  makes no program and has a wait of 42 ms. The card holds 98 programs when the office has
  opened and 103 after the first round trip and after every one that follows.

**After the scene went to 1.5 pixels to the point** (2026-12-08, WebKit at 3456 x 2234,
another browser drawing beside it; three views of each of three places): Plain 4.3 to 7.5 ms,
Lit 6.7 to 8.9 by day and 6.7 to 8.2 after dark, moving the same, Comic 4.8 to 7.3. The
same tree at full size an hour before: Lit 8.7 to 13.2.

**What it cannot say.** A WebKit window that is on no screen does not show what Safari's
own compositing of the page over the picture costs. `backdrop-filter` behind every name tag
and panel was the first suspect for that, and was taken out without a number to show for it.

### Out of doors: the things every place shares

Cars, a scooter, bikes, whoever is out and the ground that is not lawn are kinds of the
office's, in `web/office/outdoors/`, naming no place; each file's header has what it takes.
`batch.triangles` (`geo.js`) says what a kind costs.

- **Cars** (`car.js`) vary in colour and shape in every place. A place keeps no list of colours: `anyCar(rnd, { makes, plate, vivid })` draws a
  make by the weights the place gives, one of the paints of `PAINTWORK`, and what that make
  is seen with. **A real car park is two thirds white, black, silver and grey, and at those
  weights a street comes out dull**: `vivid` weighs everything else up (1.6 in Boise: about
  half are greys). Bangkok's are chosen by hand.
- **A scooter** (`scooter.js`), not a low-poly one. It is four fifths of
  a real one, as the bicycle is: it stands beside people 1.41 m tall. It leans on its side
  stand with the bars turned, and that is in its shapes: all of them stand alike.
- **A bicycle** (`bicycle.js`) is the size of the office's people, not of a real one (wheels
  of 48 cm, the saddle at 0.55 m, the bars at 0.73): their legs are half a metre long.
- **Whoever is out** (`passerby.js`) is drawn after the office's own people, in the same
  measures and with `figure.js`'s own walk and run. **Each person is one mesh and one draw**:
  built once, standing, out of the batch's parts, every run of parts noted with the joint it
  hangs on, and `tick` writes each point where its joint has taken it. The stride goes by the
  distance covered, so no foot slides. Whoever was not in the last picture is not posed. Twelve
  take 0.06 ms of a frame in Chrome and 0.04 in WebKit when all are in the picture. Every
  node of theirs says `userData.passerby`.
- **They cast a shadow**, two ways,
  as the office's own people do. The sun's: each mesh is on the layer of what moves
  (`MOVING`, `surface.js`), so it is in the small shadow picture that is drawn again when
  somebody has moved; `stirred` counts when one of them has moved in the picture, and
  `main.js` adds it to what it watches. That picture reaches as far as the sun's own
  (the floor and 12 to 18 m round it): further out nobody and nothing casts one. And a
  soft dark round on the ground under each (long under a bicycle), one mesh for a whole lot
  of people, there in every weather and after dark, since the sun stands
  low in this office's light and its shadow of a person is long and faint on pale paving.
  The shadow picture is drawn up to thirty times a second while a passer-by is in sight.
  **What moves out of doors is moved before that picture is drawn** (`office.tick` in
  `frame()`): drawn first, every shadow lies where its caster was a frame ago, which for a
  car is 35 cm behind it.
- **They walk into nothing and nobody** (`passerby.js` has the measures). A place still only draws a line. *Things:* when the office is built
  (`settled`, called by `build.js`), every lot looks once at what stands out of doors
  where it was built, and a route that leads through something is bent round it where
  there is a way round. Where there is none (a doorway, a deck, a ramp) and at the two ends
  of a route that is not a loop, it is left as drawn; **a short stretch with no way round
  is listed (`unsettled`) and fails the smoke check, so the place moves the line or the
  thing.** What hangs on something that is moved or turned is not seen. *People:* while
  they go, each looks ahead for the others of their lot, passes or goes round, never aside
  into a thing nor across one to the room behind it, and slows down and follows where there is no way by. **Somebody held up
  for two and a half seconds walks on regardless** of whoever is in the way, not of what
  stands there: without that, two who meet between a
  post and a tree stand nose to nose for good. Lots do not see each other (Bangkok's
  walkway is one, its pavements another), and nobody looks out for what drives: no route
  crosses a lane.
  `rehearse(seconds, { heed })` goes through time at once and counts the steps somebody was
  in a thing or in somebody; the smoke check holds every place to none in a thing and fewer
  than one step in a hundred in each other, over an hour: one meeting where neither can
  step aside is some 120 steps, more than a hundredth of five minutes by itself.
- **What drives** (`drive.js`): a car now and then in every place, on the street nearest
  the building. A place draws the line a car keeps; the file moves it. A car may
  stop, stand, and go along a line tail first, which is how one parks and leaves again.
  **It sees where the others are, not where they are going**: it brakes for a car or a
  person that is in its line, and where two lines cross or share a stretch the place has
  one of them give way (`yield`); without that, two that backed out of neighbouring bays at
  once stood tail to tail for good. Whoever is on foot or on a bicycle does not look out
  for cars. **While a car faster than 1.5 m/s is in the picture, frames come at the
  screen's rate and the shadow picture is drawn in each** (`stirred.swift`), as for
  somebody who walks indoors and with the same falling back to thirty where the card does
  not keep up: at thirty a car goes 35 cm from one frame to the next, and that does not
  look smooth. A street in view is worth sixty frames a second. Bangkok's traffic is on it
  too: its bus is a vehicle of the place's own (`own`), and its cars begin
  and end at the tile's edge, in sight, cut off there (`within`, `edge`), which is why
  one that sets off arrives at speed and looks only along its own line for room. Five
  meshes a car; a car is a draw only while it is in the picture. A frame in Boise, WebKit
  at 3456 x 2234, with other sessions drawing on the card: the whole floor by day 7.4 to
  7.8 ms in Plain and 12.0 to 12.2 in Lit, inside what two runs of the tree before differed
  by.
- **The ground that is not lawn** (`ground.js`, with `groundTexture(kind)` in `textures.js`):
  `done()` makes one flat mesh for each kind that was used. A picture is laid by where in the
  world a spot is, so pieces of a kind meet without a seam; asphalt, tarmac and gravel lie
  turned against the world, so along a road the picture repeats only every 109 m. Colour
  only, worked out number by number like the floors, and the page's: made on first use (about
  20 ms for all five) and kept through every journey. No new program. Roads and paths stay
  clear under snow and do not look wet in rain.

**What holds it there.** What is out of doors is drawn whole in every frame, so it has a
ceiling in the smoke check (`BUDGET` in `tools/check/parts/outside.mjs`), in triangles and
meshes built, shown or not, on a winter's and a summer's day: Boise 120,000 in 69 and
146,500 in 80; Bangkok 87,000 in 112 on both; an add-on's place has its ceiling in the
add-on (`notes/addons.md`). Every place is a tile with nothing past its edges. **What a
frame costs with Boise's grounds as a tile** (2026-12-08, WebKit at 3456 x 2234, the tree
with wide grounds and the tree with the tile served side by side and measured in turn,
twice, with other sessions drawing on the card): no difference that shows. Lit, the whole
floor by day: 11.7 and 10.4 ms before, 10.7 and 8.0 after; two runs of one tree differed by up to 3 ms, so less than that cannot be told from
these. A frame here is paid for by its pixels ("Boise's grounds in tiles", below), and a
tile has sky where there was lit ground.

**By day the glow out of doors is not drawn** (`build.js`): what is laid over the lawn by
adding, at no brightness, WebKit charged a millisecond and more for and Chrome nothing. The
mesh stays in the scene with nothing to draw (`setDrawRange(0, 0)`), so its program is ready
when dusk comes.

### Boise's grounds in tiles: tried, measured, taken out again

Boise's grounds were tried built into tiles (38 meshes, left out when out of view)
instead of the one mesh that is in every picture, whole. The tiles
drew 10,000 to 55,000 triangles fewer and were never faster, 0.2 to 0.6 ms slower wherever
many are in the picture, since each is drawn again for the shadows and for the light's
buffer. A frame here is paid for by the pixels (7.7 million of them, lit), not by the
triangles: tiles are not the standard for places.

### How the frames came: a log from Hotdesk as it is used

The page counts its own frames while Hotdesk is in use, and **`npm run frames` is the
first thing to read when the question is whether it stutters, or where**. Nothing is
measured for it.

- **The page** (`web/art/frames.js`, told by `frame()` in `main.js`): of every frame it
  draws, how long after the one before it came and when it was due (a refresh of the screen
  while the view moves, somebody walks in sight or a journey is in the air; a thirtieth of
  a second otherwise). How long it was in coming is the refreshes that went by since the
  frame before, counted (`web/art/beat.js`), and how long after its own refresh the
  browser asked for it; a frame is *late* when that is more than half a refresh over what
  was due; *missed* is the refreshes that went by without a picture. The time from one
  asking to the next is not what counts: in WebKit that says little ("When a frame is
  drawn", above). Also the page's own work on the
  frame in ms (what the card does after is not in it: late frames with little work are the
  card's, or something else on the machine). A wait of a tenth of a second or more is a
  *stall*, kept by itself with the work of the frame before it; two seconds or more is a
  window nobody looked at and is left out. `?frames=0` turns it off. **What the page does
  that is no frame's** (the server's word taken in, the roster every second, the card's
  terminal) holds a frame up as a slow frame does: whoever does such work tells `besides`
  how long it took (`timed`), the log keeps the sum per frame, and a late frame is put
  down to the longest of it (`after`), to the frame before when that took long (`frame`),
  and otherwise to nothing: the browser's, the card's or the machine's.
- **Told apart by** what the view is doing (`still`, `walk`, `view`, `journey`), the size a
  moving view is drawn at and what the scene is (place, style, day or dark and more). A late
  frame in the three seconds after the office is shown is marked `opening`, one after the
  light was set anew `sky` (`frames.note`; more can be marked the same way).
- **Sent** once a minute to `server/features/frames.js`, which writes
  `.hotdesk/frames/<day>.jsonl` in the project (not in git; thirty days are kept). **The demo
  writes nothing** and keeps the last report in memory (`GET /api/frames`): the smoke check
  and every measuring script run against a demo, and a headless browser is not what a person saw.
  A report from a browser that says it is driven (`auto`) is left out by the tool unless
  `--all`.
- **Read** with `npm run frames` (`tools/frames.mjs`; its header has the columns and
  `--days`, `--by`, `--where`, `--json`). A row with much time and a few per cent late is a
  stutter that is seen; under one per cent is the machine at something else. Rows written
  before the afternoon of 2026-12-08 counted a frame late by the time since the browser
  last asked, not by refreshes: they are not to be compared with later ones.

- **Right now** is another thing (`web/ui/meter.js`, a plate that can be shown and hidden,
  for a person and for a script that looks for what is wrong): the last second's frames and what came late since the plate was shown or
  clicked, by the log's own rule of what is late. It counts whether it shows or not, so
  that a script can ask (`hotdesk.meter.read()`) without changing what is drawn; the plate
  is written twice a second, inside the frame, so what it costs is in the page's work it
  shows. **How long the graphics card took is not in it**: WebKit gives a page no clock
  for the card (not tried: known of WebKit, not measured here), so a late frame with little work of the
  page's is still read as the card's or the machine's. The draws and triangles are the
  scene's and the moving shadows'; a style's own passes are a triangle each and left out.

What it cannot do: say whether a change made things better before it is committed (that
is still `cost.mjs` and `motion.mjs`, side by side, on a quiet card), and tell the office
from whatever else drew on the card at that moment, except over many days.

## Art styles

No style can lose the layout or anybody's state: both are data no drawing code owns
(`sim.js` imports no three.js; a place's `layout.js` holds plan pixels and kinds). What is
**not split** is how the office is shaped and coloured: one kind of furniture both says
where one can sit and what is in the way, and draws the thing in its colours, and several
hundred colours are written into those files. Two points are narrow enough to hang a style
on: everything that does not move goes through `Batch` (`geo.js`) into a handful of
materials at the end of `buildOffice`, and every frame goes through one call to draw it.
The styles use the second, so nothing in the scene had to change.

- `web/art/index.js` lists the styles, each `{ title, blurb, paint }`. `paint` is numbers and
  colours only; what each of them does is written at `PAINT` in `painter.js`.
- `painter.render(scene, camera)` stands where `renderer.render` stood, for the office and
  for the flight. The last pass may draw on the picture: **lines** where the depth bends (a
  corner) or jumps (an outline), found in one over the depth, which is even across any flat
  face; louder or quieter colours; **dots** in the dark. `painter.tint(hex)` asks the shader
  what it makes of an empty sky of a colour: the cloud a journey fades into is that.

**What a style cannot do**, drawn this way:

- Change a shape. A chair is the same in every style, a person the same look.
- Know what a thing is. It has a pixel's colour and distance and nothing else.
- Reach the page over the picture: name tags, bubbles, the roster and the card are as the
  colour set has them. The line-up page and the journey's own page draw plain.
