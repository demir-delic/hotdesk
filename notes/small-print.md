# The small print: small defects, and what is not checked

What is open about Hotdesk itself and too small or too particular for
[ROADMAP.md](../ROADMAP.md), which has what is untried, the limits somebody would meet and
what would be good. A thing is in one of the two files, once, and leaves when it is mended
or checked.

## Small defects, by subject

None stops Hotdesk from being used.

**The card and its terminal**

- A web address that a program broke over two rows is found only as far as its row goes,
  and a path broken at a space is not found, as in Herdr. With ⌘ held, the underline of a
  path does not follow a screen that scrolls. Web addresses written as plain text are found
  for http and https only.
- Esc in the hire form does not hand the keyboard back to the terminal.
- When the cursor of the trust dialog is moved in the card, the buttons show the old choice
  until one is pressed: that answer is refused, and then they catch up.
- The toast after a hire covers the first answer button in the card's footer for its 2.6 s.
  At 390 px "Send home" is pushed out of the footer for anyone not waiting.
- After a hire, the pane Herdr opens for the newcomer leads the terminal's size until the
  first key or click in the card; the card says so.
- A terminal that was sent home stays on the core's list as finished, where Herdr's own
  closed tabs are too.
- G is not among the keys hinted under the roster: it has no room. `?` lists it.

**Peek, the menu, notices**

- A peek does not follow: somebody walking takes theirs away, and a bubble that moves after
  the panel came up can end under it. One at a time. Columns are counted as characters, so
  wide characters can spoil a paragraph, and a table aligned with fewer than five spaces
  loses its columns when its rows fold. Text only: no colours, no cursor.
- The menu stays where it opened while its person walks on. A long reason is cut short (the
  whole of it is in the tooltip and the toast). "Start a game" counts who is idle from the
  roster, and says that nobody could play when they are idle but not sitting about. A right
  click on "You", the top bar, the card or a popover is the browser's own menu.
- The try on switching notices on stays for 8 s and its toast for 9 s. The notices' button
  cuts the place's name short in a window between 761 and about 1,060 points wide.

**What it cost, and what Hotdesk counts**

- Helpers have no cost of their own. What an older session spent today before Hotdesk first
  heard of it is not counted. Nothing is known of sessions on other machines. After a
  journey to a place with a longer name the day's sum gives way up to a second late.
- A sub-agent's transcript is read where and how Claude Code 2.1.337 writes it, which is
  not documented.
- A push made outside Claude Code is not heard, and one inside a script or an alias is not
  seen. A wait that ends because Esc was pressed counts as answered; one that ended while
  the server was down is lost. The commands somebody repeats are forgotten when the server
  restarts. The line on the boards reads from the team view and not from the whole floor.
- The signs: the camera comes no nearer than 6 m, where names, sums and bars read and the
  small print barely; both face south; a plant covers the lower left of Boise's board from
  a low southern angle; a spend limit's period is not shown; the date on a sheet changes
  with its next drawing. On the call screen a shared slide's rows are hard to read, and it
  holds twelve faces: more are not shown.

**People**

- A shell on its agent's desk cannot be clicked in the scene while the agent sits there
  (the person is picked first); the desk popover and the roster reach it. A unit in the
  server closet can be picked through a wall from a low camera, and units beyond the 24
  places can only be reached from the roster.
- With four or more waiting in one spot and a card open in a small window, bubbles fold and
  some names still overlap.
- A suitcase is not something people walk round: others may pass through it. More than four
  who leave in one lift car stand inside each other; with no car downstairs a newcomer
  waits 1.2 s more. In a flight more than 20 passengers are not seated: the plate says how
  many more are aboard.
- A group walks over each time it outgrows its room. The nearest room that fits may be far
  larger than the group, and a second group then goes further. In Boise nine sit round the
  campfire before Table Rock.
- Sitting: on a sofa a wedge of air is left behind the hips. Big heads and Peg dolls cannot
  reach the keys, and a Peg's cup stays beside the head; Pictogram types with nearly
  straight arms; the "meeting" pose on a sofa has its hands at table height in the air; the
  seated wave is a straight arm; the arms of somebody whose laptop is shut hang behind the
  desk chair's armrests; neighbours' arms overlap in the aircraft.
- A game cut short has bats and ball back on the table at once. In Big heads the bat is
  behind the head for part of a stroke. "Ping pong?" is not shown while it would cover a
  name tag.
- Told what to do: a helper in a meeting cannot be told anything while whoever called it in
  is there; "You" stay at the desk and are not in the group photo; when a second word is
  said to everybody, whoever is on the way walks on to the new place without a pause; the
  speech bubbles of two circles can overlap in a narrow kitchen.
- Lunch and going home at 19:00 follow the computer's clock, so in a far place "Lunch!" is
  said in the middle of its night.

**Places and plans**

- How many fit in a lift car after a journey is worked out from the distance between door
  and car, because a place does not say how large a car is (`spots.lifts[i]` could carry
  it). The horizon is never in the picture, so Boise's hills are drawn far lower than hills
  are. What the camera's home shows of a place is what faces south or west.
- In Boise the server closet's notice faces east, so the camera's home does not show it,
  and the kitchen counter seems to stand some 10 cm off its wall (one still, not measured).
- A closed door has a strip of the next room's floor in front of it, a few centimetres
  wide, where two floor finishes meet under the leaf. A door wider than about 1.2 m is one
  leaf.
- The audit does not find a strip without floor narrower than 0.4 m, and judges no floor
  finish, nothing above the walls' cut and nothing out of doors. It keeps a copy of what
  `web/office/build.js` could export (`WALKABLE`, a function that makes the kit). The smoke
  check would pass a place whose bill sign broke as one that brings none.
- In a place's layout `window` is a kind of partition and a kind of spot, `coffee` a lounge
  and a spot. The header of `web/office/build.js` does not say that a poster's drawing may
  count (the poster kind in `fittings.js` says it), and its comment at `layoutDesks` does
  not say that `single` is the way whoever sits there looks.

**How it is drawn**

- People's shadows are drawn thirty times a second at most and hold nothing smaller than a
  hand. Things that come and go on desks are sharp boxes, and are drawn into the sun's
  shadows only when the light is next set, up to half a minute later.
- While the view moves, the picture is three quarters as sharp in Lit and Comic, and
  sharpens 0.4 s after the last movement; while somebody is followed who walks, it stays
  so. On a card that is busy with something else it is drawn smaller and softer still.
- The shade is worked out from what the picture shows, so it is missing under whatever is
  hidden or off the edge, and something seen through glass is shaded as if the glass were
  not there. It is worked out at half size and is a little soft.
- A ledge a centimetre or two high throws a dashed line of shadow: one point of the sun's
  shadow picture is about 3 cm of floor.
- The flight and the line-up page have no sky to mirror.
- Every piece of a kind of furniture is the same piece; table tops have square corners on
  the plan; the printer is low, 0.98 m to its feeder; the rug has no raised edge; Boise's
  far cottonwoods are prisms and its river is flat.
- A lift car that crosses the dark of its shaft has its walls standing out of a black floor
  for about a quarter of a second.
- Comic: every tile behind the kitchen counter gets an ink line; its lines thin out from
  60 m, so from the whole-floor view it is mostly its tones; after dark its dots lie over
  nearly everything.
- On a first visit after a change to how the office is drawn, the opening's cloud stays for
  about four seconds. It could start shown, sparing 0.1 s of bare backdrop.
- `web/main.js` warms programs for lamps that no longer exist, and `web/office/surface.js`
  keeps the patch for a ceiling lamp's light (`ADD_LIGHT`, `LIGHTS`): one clean-up.
- Half the canvas is drawn under an open card.

**Frames that still come late** (WebKit asked 120 times a second, at 1728 x 1117, Lit,
2026-12-08; `notes/drawing.md` has how frames are counted)

- At rest, one late frame every half minute: the light set anew is 40 to 50 ms of the
  card's time. The sun's shadows and the sky's mirror would have to be drawn in two
  frames, or less often.
- When the cast changes (a helper comes or goes), the page is 12 to 38 ms at taking that
  in, 12 of it finding ways to a meeting room (`people.sync`, `wayToRoom`), and the frame
  after it is 10 to 12 ms in the painter: two or three frames late each time.
- About one frame in three hundred while the view turns, the painter is 7 to 16 ms where
  it is 2 as a rule: not found why.
- Waits of 240 to 500 ms on arriving from a journey, and once as the light was set anew
  after dark: not looked into. `buildOffice` takes 165 to 240 ms, the largest part of a
  usual opening. The lawn's picture is drawn anew for every office (3.5 to 7 ms of a
  journey).

**Out of doors**

- What moves out of doors casts no shadow of the sun's: it has the shade under it. Bangkok's
  road is beyond what the sun's picture of what moves reaches.
- Somebody held up for two and a half seconds walks on regardless, which in Bangkok is
  about three seconds in fifteen minutes of somebody in somebody. Lots do not see each
  other. Nobody on foot or on a bicycle looks out for what drives (a car stops for them).
  What stands on a mesh that is moved or turned is not seen by them.
- A car's flat panes and bonnet catch a low sun or the moon as one patch of light. Roads
  and paths do not look wet in rain. A car that stands in a bay under snow has none on it.
  Bangkok's cut train shows slivers of its bands' paint at the cut.

**The server, the demo and the tools**

- After a restart of the server, whoever was dropped at a turn's start and speaks again
  more than 10 s later is taken to be in the background (`server/features/hook.js`).
- The demo ends somebody's helpers with their turn: helpers that outlive a turn are only
  seen on the real core. It seldom has two idle at once, so a game there is rare. Its names
  change with every start.
- With `?time=` every "how long" reads wrong, and with `?date=` the top bar keeps today's
  date: test switches that move the time of day and the season only.
- `tools/check/webkit.sh` gives a nearly white still by day and a grey one in snow
  (`look.mjs` through `wkpage.mjs` is right).

## Not checked

What a tool can check is checked in headless Chrome on the demo and looked at in the
system's WebKit ([NOTES.md](../NOTES.md), "How far things are checked"). Beyond that:

- **In motion, on a screen.** The walk, the run, the lift, the flight and its dissolves,
  whoever is out of doors, the cars: judged from stills and measured positions. So are the
  movements between the seated poses, a light coming on, the scenes people are told.
- **By hand.** A real mouse, a trackpad and a right click in any browser; real key repeat;
  Option while an input method is active; touch beyond Chrome's emulation; sound beyond
  what the page schedules.
- **The real core, beyond scratch terminals.** The hook's and the day's file's own logic
  is not in `npm run check` (demo only). Never seen: a real midnight; a peek at a real
  Claude Code while it works; a terminal on another machine; real limits in a status line;
  rename with no Herdr window open (503), Herdr's own refusal (502), a space on another
  machine; the menu and the folders' route on the real core; "Yes, I trust this folder"
  pressed on a real Claude Code; a real `open` of a document kind under the final rule; a
  real usage limit and login prompt; hiring with Herdr not running; sending home in the
  middle of a model turn; the hook over a long session and the status line relay beyond
  one turn; a helper sent to the background with Ctrl+B; agent teams; a helper unheard of
  for the real fifteen minutes; a journey with a real Claude Code's card open; a real push
  with force, a real repeated command, a cheer set off by a real ten-minute turn.
- **Notices** as a real notice from the system, anywhere.
- **People.** Looks other than Rounded for helpers in the aircraft, in a car, with a
  suitcase in a lift, napping; a group of more than sixteen; two groups at once; two tables
  in one place; more than 17 coming up in the lifts at once; Boise with somebody queueing
  at its trailhead board, with more people than its 28 desks, with somebody in a deck
  chair; a game that starts by itself in the running page.
- **Places.** A place that gives its desks one by one (`DESKS`); a place whose banner
  picture arrives after its office has been let go of; two real windows of one browser
  travelling together; a window hidden during the opening or a flight; more than three
  journeys in a row; a journey with cars under way. The smoke check with a small place as the
  second of the list, which is the one "sound" is asked of beside the first.
- **Looks.** Comic in most of what was built after it: whoever is out of doors, the lit
  rooms, Bangkok's street, Boise up close, the scenes, in motion, ten journeys in a row.
  The signs in Plain after dark; the screens in Plain and Comic; a booth's small screen
  with a list. Fog; the seasons by eye; the shade and the shadows under snow and rain; the
  lamps' light out of doors in WebKit, under cloud and snow; the lit rooms at dusk and in
  Bangkok; Boise's lawns in WebKit, after dark and in July; a new make of car driving
  after dark; the two-tone roof in Plain and after dark.
- **What a frame costs, on a quiet card.** `cost.mjs` and `motion.mjs` were last run with
  other browsers drawing on the same card. Owed: both for what is out of doors, the cars
  that drive and Bangkok's street; what a frame costs with Boise's bridge lights and
  lawns, in Bangkok in WebKit at the size of a real window, with the office's tallies, while seven dance, and what counting the frames
  itself costs. Battery. A screen of one device pixel. A graphics card that cannot draw
  into the small format for light.
- **Failures of the smoke check seen once and not found**: the two checks of a path over
  two rows (what was typed into the demo's terminal was not on its screen); "no texture,
  material or geometry of the office is made anew when a meeting begins and the bill
  changes"; Bangkok's walkers in each other for 132 steps against 90. One WebKit still
  showed the lawn black, once.
