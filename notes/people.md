# The people, and the scenery that follows them

The rules of the simulation in `web/people/` (who is a person, what each real state means in
the office, what is remembered, what is true and what is for show), and which thing in the
office stands for which fact about the sessions (`web/office/live.js`). How a pose, a face or
a prop is drawn is in the code.

## The people

- **Never against the real status.** The simulation never delays or contradicts an agent's
  real status. Status rings and labels switch at once; a person who is away runs back. Only
  idle agents get a life of their own.
- **Who is a person.** Only Claude Code. Every other terminal is equipment: a laptop on a stand at
  the desk of the agent in the same Herdr space (same tab preferred, two per desk), otherwise a
  labelled unit in the server closet (24 places).
- **Identity.** A terminal is `id@created`. Name, face, colours and a desk given by hand hang on
  that, so they survive page loads and whatever else comes and goes.
- **Names.** Dealt from 18 variants of Claude, oldest terminal first, and remembered per browser
  for three days after the terminal was last seen. Built-in sub-agents draw from a list of 12
  diminutives; those are not remembered by the browser, but kept for as long as the page is
  open, so that a helper is who it was after a journey. Two browsers can disagree.
- **Desks.** The desk someone was hired to, if remembered and free; else a free team desk in a
  teammate's cluster; else a new cluster near "You".
- **Without a desk.** In a place with fewer desks than people, whoever has none works on a
  free seat (where people rest first), and with no seat left stands on a bit of floor near
  your desk that is theirs from then on. A desk that cannot be booked is never such a seat
  (Boise's have members of their own on them).
- **Working away from a desk.** Nobody types on nothing: whoever works on a
  seat that is no desk has a laptop: open on the table where one is within reach, else on
  the knees, typed on.
- **Waiting on you.** A login (`kind: "auth"`) queues at the place's sign for logins. A usage limit stays at
  the desk with the laptop shut and shuts the notice on that sign. Everything else queues at
  your desk, longest waiting first. When you answer, a stamp comes down on their form before
  they run back.
- **Finished.** They carry a folder to your in-tray, greet, and go back; the tray's count goes
  down when the turn is seen.
- **Meetings.** A helper with a `parent`, or an agent with sub-agents while it works, sits in a
  meeting room with the others; the room's screen shows what the group was called together
  for and lists each helper who sits there with their task and the tool they are in (the
  caller is not a row: their task is the heading). Helpers stay for as long as they work, also after the turn of whoever
  called them in has ended.
- **Where a group meets.** Whoever calls helpers in, and the helpers, sit together, a big
  group in a big room. The group takes the nearest room (not the smallest) with seats for
  all of it that nobody else has or needs, a room no other
  group sits in before a shared one, and stays while it fits; when another helper makes it
  outgrow the room, the whole group moves to the nearest that fits. How near a room is, is
  the way on foot from the desk of whoever called the helpers in (your desk, when they have
  none on this floor) to the room's first seat. Only a group no room seats is split, over as few rooms as
  possible, and never into a phone booth. The caller counts while on the floor, at the table
  or not. Whoever leaves gives up their seat at the table at once, not when they get up.
- **Helpers.** Whoever was called in by somebody (`visitor`: one of Claude Code's own
  sub-agents, or a terminal started with `hc run`) is drawn at four fifths of the size
  in a vest of one bright yellow-green over their own top, with a red lanyard where
  everybody else's is blue; their name tag says whose helper they are.
- **At the desk.** A pose per tool (shell, edit, read, search, phone for the web or a helper,
  think), paper piling up with context use, a sticky note when a note waits, a jacket over the
  chair of everyone who is in.
- **Elsewhere.** Agents on another machine are faces on the place's call screen. The team
  boards carry everyone as a sticky note in the column of their state; the frame by the team
  door names the employee of the month by finished turns.
- **Going home.** Only agents idle for more than 10 minutes go home, and only outside
  07:00-19:00.
- **Out of sight.** The roster says where somebody is who cannot be seen, in the place's
  words where it has any (`phrases.away`).
- **Moving.** Walk 1.35 m/s; anyone working, waiting, finished or in error hurries at 3.4 m/s.
  One person sets off in each frame: a route takes 0.8 ms across a floor of 37 desks.
- **The lifts.** Someone leaving walks to a lift of the nearer core and is gone when the car
  is down; someone arriving comes up with the car before its door opens. Nobody appears in a
  car or vanishes from one that can be seen. Someone called back to work leaves the car when the door is half open.
  Someone closed while at home for the day is removed without coming back out.
- **After a journey.** Everybody on this computer comes up in the lifts with a trolley case.
  Rings and labels are as the feed says from the first moment, and whoever has work runs.
  Whoever had gone home for the night is not made to walk in.
- **A game for two.** Where the place has something two can play at (`office.games`; Boise's
  table tennis is the first), somebody idle now and then asks whoever sits nearest; both
  walk over, play for about a minute, then go back. A game is a step of an idle person's plan: whoever gets work, is
  asked something or is called into a meeting is off in the same frame, what they held is
  back where it lay, and the other goes back to resting. `hotdesk.people.play()` starts one now.
- **Look.** Six looks on one skeleton; Rounded is the default, and a look chosen in the browser
  (L, or "Use this one" on the line-up page) wins over the default.

### Told what to do

The people can be told what to do, a little: three words, somewhere to go, gossip that is
true, a few rare scenes the work sets off, and a postcard. It is not to become a game of
its own.

The rule that keeps it an office: where
somebody is and how they stand is what the office says about a session, so a word is only
ever said to those with nothing to do, in sight and on this floor; it is a step of their
idle plan, as a game is, so whoever gets work, is asked something or is called into a
meeting is off in the same frame; nobody who waits for an answer is hidden by it; nothing is typed
into a terminal and no turn is spent. In `web/people/sim/told.js`:

- `tell(word, id?)`: to everybody with nothing to do, or to one of them: **dance**,
  **gossip** (to the coffee machine, in twos and threes, a cup in hand), **nap**. A word to
  everybody lasts 75 to 110 s, to one 60 to 100 s; `calm()` (Esc, when nothing else is open,
  selected or followed) ends it, and so does the time. The whole office has one such scene
  at a time (`staged`); one person's is theirs.
- **Gossip is true** (`rumours()`): lines in the place's words (`phrases.gossip`) made
  from what is so: whose terminal last pushed with force, who was
  answered three times or more today, who has run one shell command four times or more
  today (those three the server keeps: `tally.gossip`, tally.js; the commands in memory
  only), who has waited for an answer for three minutes or more, who has been in one turn for
  twenty, whose context is 80 % full, who has three helpers in, who is at a limit or in an
  error, who has cost most today, who has finished most turns, who has had nothing to do
  for 45 minutes. With none of it so, one line says the day is quiet. Nothing is made up
  outside the demo, whose push with force is its first person's, and there is more that is
  so to tell besides (who sits on one project with whom, the tool somebody is in, the
  weather, the time of day and so on: `rumours()` has the list). **The fact in a line stays
  true; the answers are talk and claim nothing**: a line is said as it is
  said over a cup (a list of ways for each fact, one picked), somebody in the circle
  answers it, and whoever it is about never says it and answers for themselves if they
  stand there. A line that only states its fact is dry, and a few facts told round and
  round are tiresome: a fact is told once in a scene, at most
  three of one kind, never two running about the same one, and not again within twenty
  minutes (`HEARD`). When all is told there are three lines about the coffee, which claim
  nothing, and they go back before the time is up. Such a bubble is `loud`: hud.js finds
  it room among the names of those who stand round, with a line back to its owner, and
  shows up to four lines of it, where any other idle bubble stays quiet rather than cover
  a name.
- `send(id, where)`, `goes()`: **"Go to…"**. A place says where somebody can be sent (`GO`
  in its layout.js: a kind of SPOTS to stand at, a room with somewhere to sit, or one of its
  games, each with a name of its own), and a place that names nothing offers whatever it has
  of what every office may have (the coffee machine, a window, the printer, somewhere to
  sit, a game), in plain words. They stay 70 to 130 s.
- **Set off by the work**, with no word from anybody, and rare: a **cheer** from whoever sits
  about within 14 m when a turn ends that took ten minutes or more, or three helpers of one
  group are done in the same breath, and not again within ten minutes; a **yawn** from
  whoever sits about with 90 % of their context used, when it first gets that high and
  at one outing in four after; and at the **first snow** of a day that begins to fall
  while Hotdesk is open, everybody with nothing to do stands at a window for 25 to
  40 s (`people.weather(kind)`, told by main.js with the weather).
- **The postcard** is one command: whoever has nothing to do comes together in rows, the
  view glides round to face them, and the frame is drawn at full size and saved: the
  picture, the name tags and bubbles as they are on the screen (`web/ui/postcard.js` draws
  them from the page's own elements), a white border and the place's greeting. With nobody
  free it is the office as it is. Where they stand is `SPOTS.photo` if a place has one (none
  has), else found. It is kept as a JPEG no longer than 2400 px (about 0.6 MB from a window
  of 1728 x 1117 points; a PNG is more than 8 MB).
- **A nap bends at the hips** (`hinge`, figure.js). A body leans about its own origin, which
  for somebody seated is under the seat: bent far enough to lay the head on the desk, the
  whole body slides off the chair into the desk. A pose that bends further than a facepalm
  does should say `hinge: 1` and take its hands from `overHips`.
- **Shadows of whoever moves where they stand.** The shadows of what moves are drawn again
  when somebody has changed place. The poses in `LIVELY` (figure.js: dance, hurrah, cheese)
  have them drawn thirty times a second while one of them is in sight, as a walk does:
  without that a dance casts a shadow in stop motion.
- `npm run check` holds it in every place (tools/check/parts/told.mjs).

## The scenery that follows the agents

Functions on the office object (`web/office/live.js`, `build.js`), called by the people and the
page. Each is told the whole current state and does nothing when it has not changed. `desk` may
be a desk, its seat or its id.

| Call | Draws |
|---|---|
| `setJacket(desk, colour \| null)` | a jacket over the chair of everyone who is in |
| `setPaper(desk, 0..1)` | a pile for context use, monitor-high at 1, a red sheet on top from 0.9 |
| `setNote(desk, bool)` | a sticky note and an envelope when a note waits |
| `setInTray(desk, n)` | a tray with up to 12 folders; the desk of "You" always has one |
| `setEquipment([{id, label, running, desk}])` | laptops at desks, units in the closet; `equipmentAt(id)` and `pickEquipment(raycaster)` find them |
| `setMeetingScreen(room, text \| { title, rows: [{ name, task, tool }] } \| null)`, `meetingScreen(room)` | a slide on that room's screens: a heading (what the group was called together for) and a row for each helper who sits there, with their task and the tool they are in. What a room was last told |
| `setBill({ rows: [{ name, usd, today }], usd, today, gone, usage } \| null)`, `billSign()` | the day's bill on the sign the place brings for it (`marks.bill`); null in a place without one |
| `setRemote([{id, name, state, machine, seed}])` | up to 12 faces on the place's call screen; `remoteAt(id)` finds one |
| `setBoards([{name, column, color}])` | the sticky notes on both team boards |
| `setEmployeeOfMonth({name, turns, seed} \| null)` | the certificate by the team door |
| `setNotice("closed", bool)` | shuts the place's sign for logins when somebody is at a usage limit |
| `setDeskOwner(desk, seed \| null)` | the owner's one thing, or two on about 45 % of desks, picked by the seed, so the same person has the same things at whichever desk |
| `setWeather({kind, intensity, settled?} \| null)` | clear, cloudy, rain, snow or fog |
| `spots.badge` | the places to queue at the sign for logins; null in a place without one |

- **Desks.** A desk nobody has is bare: screens, keyboard and mouse. What lies on a taken desk
  is the owner's one or two things and whatever means something (paper, note, tray, jacket,
  a shell's laptop).
