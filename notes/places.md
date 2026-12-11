# Places

What a place is, what each of the places there are is drawn after and what of it is invented,
the rules that hold for whatever is added to one, and how the office gets from one to another.
How to make one is in `web/places/README.md`; what the build reads of one and what it hands a
builder is at the top of `web/office/build.js`.

The office can be in one of several places, and moves between them without the page being
loaded again: the sessions and their people stay, and fly there.

**A place is one folder**, `web/places/<id>/`, and a line in `web/places/index.js`; an add-on
brings places of its own from outside (`notes/addons.md`). Nothing
under `web/office/`, `web/people/`, `web/ui/`, `web/journey/` or in `web/main.js` names a place,
a room of a plan, or a word of a place's language.

`phrases.js` holds every word the office says there; a key a place lacks is said in plain
English (`web/office/words.js`; the page adds its two in `web/ui/words.js`). Only the place's
own builders and surroundings read what `calendar.js` says of a day. The server reads
`facts.js` too, once, for the weather.

The build refuses in words a place without a plan, a room to walk in, a desk and a lift, a
furniture kind nobody builds, and a poster hung twice. Otherwise people make do (whoever has no
desk works on a free seat, a kind of spot the place lacks is one nobody goes to).

Three things are the build's and hold in every place (`build.js`): a partition that runs into
a wall ends at the wall's face, and a stretch shorter than 12 cm is left out; a skirting board
runs along a wall only where a room's floor lies before it, so none is on the outside of the
building; and the storey below stands under every wall, so no outer wall hangs over. The tall
kitchen units are one unit for every 60 cm of their width, in any place.

## Boise

`Greenbelt · 2nd floor`: invented from nothing, no plan, no photo, no real building. The upper
floor of a timber building on the south bank of the river, 46 m by 21 m, drawn by hand in
decimetres, with 24 desks to book (`GB2 200 D5` to `D12` and `D17` to `D32`). English: "May
I?", "Done ✓", "Heading out!", "Lunch!". It has a year of its own (`calendar.js`), a table
tennis table and a trailhead board
where logins queue ("TRAIL CLOSED" on a usage limit).

**The Tributary** is a coworking space: people nobody controls, doing office work. The west
six metres of the team area are a room of their own (`tributary`) behind a solid wall, with a
doorway to the corridor through its glass front and a window of its own in the west end of
the building. The wall between the two is solid, not glass: a shared glass wall looked wrong
in the light after dark. Its eight desks are the desks they were, with the ids they had (`BLOCKED_DESKS`, the
room carrying the team area's code, so that no desk anywhere was renumbered): nobody of the
office is given one, and a desk that cannot be booked is nobody's spare seat either. Six
members work there (`MEMBERS` in the layout): figures of the kind that is out of doors
(`passerby.js`, the kind "work"), one mesh each, put there by the place's `surroundings.js`
because that is where a place has a tick. **How they are told from the office's own people: they have no
name tag, no ring, no row in the roster and nothing to click, and they never leave their
room**, whose glass says "These are not your agents. Please do not prompt the members." After
dark they are lit as the room is: their material is not among those the night out of doors
darkens.

Out of doors it is a tile, as Bangkok's is: on a slab, with little round it, and that little
detailed, alive and of one fidelity, after the real location. 86 m by 110 m, the view's reach
the tile, the sky past it. The office is invented, its place
is not. *After the real place* (looked up 2026-12-08, from guides to the Greenbelt): the south
bank of the Boise River by the university, the Greenbelt of asphalt with a yellow line down
its middle under black cottonwoods, and a bridge for people and bicycles to the park on the
far bank, as the Friendship Bridge is. *Invented*: the bridge's form, the
lines of both paths, the car park and the street, and the two dry gardens of gravel,
boulders and sagebrush beside the car park, which stand where lawn would have been nobody's.
The river is cut at the tile's edges as a section, and what drifts, drives, walks and rides
comes and goes there. There is no football pitch: one needs ten metres clear all round to
look right, and a tile with no empty lawn has not got them. The sand court and the kitchen
garden are what the lawns hold.

Rules that hold for whatever is added:

- *Nothing is planted in anything paved.* Whatever is laid is remembered (`lay`, `claim` in
  the place's `surroundings.js`), everything paved is laid before anything is planted, and a
  tree, a shrub or a house is put on the nearest spot that is clear (`off`).
- *No two kinds of paving lie on each other at one height*: they took turns pixel by pixel as
  the view moved. Two kinds of ground that lie on each other are 2 cm apart or more: gravel
  and asphalt at 2, slabs and tarmac at 4, what is driven across a pavement at 6. Found by
  reading every piece that is laid, not by a tool: there is none that sees it.
- *Every block has a way in* and *every house has a walk from its door and a drive* to its
  street. Every row of the car park can be driven into.
- The storey under the office is built as a building. The footbridge is level with its banks,
  so that it is walked over; after dark it is lit by seven lights under each handrail, each
  with its own pool on the deck under it, and wider than its hood so that it shows from
  above: where the bridge's light comes from has to be plain to see.
- The office's cars have American plates. Two bays of the row by the building (the third
  and the fifth east of the way in) are kept free: somebody drives in and out of each.

## Bangkok

`Ploenchit · 7th floor`, small on purpose. Indoors it is the smallest place there is: no calendar, no posters and no signs of its own, and one
kind of furniture of its own (the stage).

- *What it is drawn after.* No plan of the real floor was found, so the plan is invented. What
  stands on it is taken from an article with photographs of the headquarters in Ploenchit
  Tower (dsignsomething.com, 2022-06-07: fitted out by pbm in 2021, photographed by W
  Workspace): white and blue, a co-lab with a round stage and high tables, a long boardroom
  at the windows, seats let into a blue wall. Nobody in the office is modelled on a person
  in a photograph. Nothing in the folder names the company whose office that is; the top bar
  says "Bangkok · Ploenchit · 7th floor".
- *The floor*, 26 m by 19 m, with 24 desks. No restroom, printer, login queue or game: nobody
  goes to a kind of spot a place does not have. It is drawn one storey up like the others,
  whatever the top bar says.
- *Its words:* three bubbles in Thai ("เสร็จแล้ว ✓", "กลับบ้านแล้วนะ!", "กินข้าวกัน!"); all else is
  the plain English every place falls back on.
- Its climate is the tropics, written from what is generally known: no snow, no fog, a
  downpour most afternoons from May to October.

### Out of doors

A tile of the city, 72 m by 70 m, as an architect's model has one round the building it
shows; past its edge there is nothing but the sky, and the view's reach is the tile. A small
piece of the city that is true to the real location is better than paving to the horizon
with towers as boxes on it.

- *What is known of the real place* (looked up 2026-12-08, from office listings and a
  review of the building): 898 Ploenchit Road, on the road's south side; a grey tower of 22
  storeys from 1992; about 30 m from exit 4 of Chit Lom station, which is to its west, and
  next to a shopping podium that a walkway joins to that station; the big stores are across
  the road; the Skytrain runs over the middle of Ploenchit Road. Thailand drives on the left.
- *What is drawn from that:* the road along the north side with three lanes each way and
  a planted median, driven on the left; the Skytrain on single piers over the median, with
  a train that passes every minute or so, slowly, as beside a station; a covered walkway under
  the viaduct with a bridge and a stair down to the south pavement; a shopping podium to the
  west, cut off two storeys up as a model's context is.
- *What is made up, in the manner of the city* (**nothing here was seen on a photograph or
  a map, and no street view was to be had**): that the walkway hangs under
  the viaduct on this stretch (published guides only say that a covered way joins the two
  stations); the forecourt with its canopy, the drive under it and a pink taxi waiting; the
  spirit house at its corner; the flags; the soi east of the tower with six shophouses,
  cables on concrete poles, motorcycle taxis and a tuk-tuk; the yard of food stalls behind
  them; the car park, the guard's hut and the barrier behind the tower; the garden of palms
  between the tower and the podium; the bus stop; everybody on foot. No name of a shop or
  of the podium is written anywhere.
- *Traffic and the train come and go at the tile's edge, and are cut off there as the
  ground is.* Of a car or a length of train only what is over the tile is drawn: their
  paint is `painted({ within: [x0, z0, x1, z1] })` (`surface.js`), which leaves out every
  point outside that rectangle of the world and draws the inside of what is cut in one
  dark, as the section of a model; the lamps' light and the shade under a car are
  materials of the file's own with the same cut (`atEdge`). A car or a train is never
  squeezed as it comes into the picture or leaves it.
- *How a car drives*: its two axles are meshes of their own that turn by
  the distance covered (`axle` of `car.js`), and under it lies a soft dark sheet
  (`shadeUnder`). That sheet is not the sun's shadow of the car: the sun's shadows are kept,
  and a car in that picture would have it drawn anew in every frame for as long as Bangkok is
  open.
- *Placed so that people can get by*: the bus shelter stands at the back of the pavement
  (no line that is walked leads through its pane or its bench), whoever waits for the bus
  stands by the kerb, each direction on a pavement keeps to a side of its own, in lines that
  fit between what stands there (two lines that meet head-on in one strip walk through
  each other), and the walkway's south rail is open where the bridge leaves it.
- *Overhead is one group* (the viaduct, the walkway, whoever walks on it, the train): it
  stands higher than the office, so it is not drawn while the view looks from behind it
  (`watch`).
- *After dark* a lit pane is written at half its colour or less (`soft`): at full strength a
  row of shop fronts is a row of white holes.
- *A crown of leaves is eighty triangles here, a bush twenty* (`lumpy`); the Batch's own
  `clump` is 320. The ceiling for Bangkok in `tools/check/parts/outside.mjs` is 82,000
  triangles in 112 meshes; the traffic and the train are draws only while they are on the
  tile, and the lamps only after dark.

## The starter, and making a place

`web/places/starter/` is the folder to copy: three files and a plan of its own with one of
everything a plan needs and a comment on every name. It is in no list, so nobody travels
there; with no grounds it stands by itself in the sky. `tools/check/parts/starter.mjs` holds it
to a plan without fault and to staying three files that bring nothing a place may leave out.
Bangkok is the place to read second: one of each thing a place may add.
`web/places/README.md` walks through it, and `npm run place -- <id>` (`tools/place.mjs`, a
demo server and a headless Chrome of its own; its header names their ports) is how a plan is looked at
while it is drawn.

- *The smoke check names no place for what it brings.* Whether a place has a sign for the
  day's bill is what its office says before anything is known: with one, the bill's checks
  are held; without, that being told a bill makes none. (What that gives up: a place whose
  sign broke so that it had none would pass as one that brings none.) Out of doors, somebody
  on foot is asked only of a place that brings grounds. "Sound" is a desk to book, no poster
  twice, the words the office needs (the place's or the plain ones), and everything within
  reach of a lift. What still names places there is what is true of those places only (the
  budgets out of doors); an add-on's checks are its own (`notes/addons.md`).
- *The names of an item* are long ones, so that nobody has to guess what `rot` or `f` is.
  `web/office/plan.js`, `itemsOf`, gives every item the long names and the short
  ones the kinds read (`rot` in radians, 0 south and turning east), whichever it was written
  in; the builder and the audit both read the list through it. **Boise's layout is still in
  the short ones**: both spellings build. The kinds themselves still read the short
  names.
- The starter's `facts.js` leaves `dice` out (the server makes one of the id), so that a copy
  does not share its weather with every other copy.

**What is wrong with a plan, in words** (`web/office/audit.js`; its header says how to call
it). It names no place and does nothing unless called. Furniture is asked for every day of the
year, since what the calendar brings stands somewhere too. It does not judge floor finishes,
anything above the 1.3 m the walls are cut at, or anything out of doors, and it keeps its own
copy of the kit and of which floors are walked on.

## Where the office is, and travelling

`?place=<id>` for one page load, else `localStorage["hotdesk.place"]`, else the place the
office opens in: Boise, unless an add-on names another (`notes/addons.md`). A place there is
not, or one that cannot be opened, is that one, with the reason on the page. One place at a time per browser: when one window travels, the others of
that browser follow (unless their address says `?place=`).

The switch is the place's name in the top bar (P opens it while Hotdesk has the keyboard);
⌘P offers "Fly to …" once "fly" or a place's name is typed. `travel(id)` in `web/main.js`:

1. The office fades into cloud, and the place is loaded and built behind it: the one long
   frame of a journey, 70 to 100 ms.
2. The flight (`web/journey/flight.js`, 5 s): a small airliner with its roof cut away, as the
   office's walls are cut, and the same people in it (figures of the same seed, name and look),
   each doing in their seat what their agent's state says. "You" fly it. It heads left when
   the way goes west and right when it goes east, in the light of both ends. Its nose, wing
   and tail are an airliner's, not a toy's. A plate says the route
   and the distance and has Skip; a click on the picture skips too, and Esc when the office
   has the keyboard.
3. The offices are swapped: the old office and its `People` are disposed of, a new `People`
   is made in the new office and told the last word from the server in the same breath, so
   nobody the page knows is ever missing.
4. Everybody on this computer comes up in the lifts pulling a suitcase, four to a car, and
   goes where their status sends them.

What stays through a journey: every name, face, look and state; whoever is selected, their
card on the same terminal object with the keyboard in it (a key typed in the air reaches the
terminal); whoever is followed; the roster and the top bar. Ten journeys in a row leave the
graphics card with the same number of geometries and textures. There is no flight when the
system asks for reduced motion, with `?journey=0`, or in a window nobody is looking at: then
everybody is simply found there.

**What is the place's and what is the computer's.** The sun is the real one over the place,
so a European morning is night in Boise (`?time=17:30` shows it by day). The clock, the date,
lunch and working hours stay the computer's; the top bar adds the time at the place when its
zone is another ("03:00 there"). The weather is the place's own. Your desk and the desks given
at hire are remembered per place, as `hotdesk.myDesk.<id>` and `hotdesk.places.<id>`; a place
whose `place.js` says `legacyKeys` keeps the two keys without an id.

**The time of day by hand.** The page has two clocks (`web/main.js`): `now`, the real one,
by which everything is timed (how long somebody has waited, a lift's door, a game), and
`wall`, the time of day, by which the sun stands, the top bar tells the time and the date,
and people go to lunch and home. They are the same until another time of day is asked for:
`?time=14:30` at the start, T while Hotdesk runs (⇧T is the real time at once), or
`hotdesk.run("time", "17:40")`. A moment is where the sun stands over the place in the
computer's day, not an hour. It is kept through a journey, so dusk is dusk in the next place
too. Nothing is remembered: a page loaded again has the real time. The weather stays what the
server says. Because only `wall` is moved, nobody is stuck in a lift when the hour jumps
back, and a "how long" stays true.

## What a place may bring besides

**Something two can play at.** A kind of furniture registers what is played with
`kit.game(rules)` and what is picked up and moved about with `kit.prop(draw)` (the top of
`build.js` says what each takes); the layout's `SPOTS.game` says where the two stand, and the
build refuses a place whose spots and games do not pair. The rules are the place's own
(Boise's `pingpong.js`). Nothing under `web/office/` or `web/people/` names the game.

**The day's bill on a sign.** A kind of the place's own sets `marks.bill = { sheet, paint }` (the top of `build.js`);
a place without the mark has no bill. Boise's is a sandwich board at the end of the Eddy's tall units ("today's
tab"). It has no light of its own: after dark it is as dim as the posters and still
reads.

**The edge of the world.** The view cannot be moved on for ever: there is a bubble in which
things stand, and no way past it. A place's grounds say how far they are dressed, `reach:
{ x: [from, to], z: [from, to], round }` in metres (a rectangle with round corners),
`buildOffice` hands it on as `office.reach` (the floor and 25 m round it for a place that says
nothing), and `main.js` puts the point the view looks at back on that edge after every step of
the controls (`keepInReach`), the camera with it. How far the camera may pull back (175 m) and
tilt are what they were, so from the edge one still sees past it, into what the grounds put
there and the haze. Everything the grounds build carries `userData.outdoors`, and
`tools/check/parts/outside.mjs` holds each place to its reach and to what its grounds may
cost.

**Lamps out of doors.** A street lamp is not a light: every surface adds up every light for
every point, and a place has dozens of lamps. Nor is it a special case of some surfaces:
the light falls on everything by one rule. `lamplight` in `surface.js` keeps the lamps as one
picture of the grounds from above, and every `painted()` and `surface()` reads its own spot
from it by where it is in the world, all by one rule. A place calls `lamplight.lay(pools,
{ y, colour })` with `[x, z, radius]`. The light reaches from the ground to 3.4 m, so the
office floor a storey up gets none. Limits: it casts no shadow, it is as bright under a roof
as beside it, and dark ground (asphalt) shows little of it. Strength 0.65 was chosen by
eye. There are no sheets of glow on the ground: at the height of water they make it
flicker, and nothing that stands in them is lit.

**Known limits of the seam:** stairs run along x only; desk dots pair east to west only; an
office on the ground floor is not supported (`STOREY` is how far up it is); the horizon is
never in the picture, so far hills must be drawn lower than they are.
