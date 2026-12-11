# Hotdesk

A 3D office in the browser that is a second way to use Herdr: each Claude Code session running in
herdr-core is a person at a desk, shells are equipment, and the card of whoever is selected is
their live terminal. It has to hold up as a daily tool and be charming enough to make users smile.

## Read first, keep current

- `NOTES.md`: the way into the notes (which file under `notes/` holds what) and the
  decisions. Read it before doing anything, then the file under `notes/` for what you are
  about to change; not all of them.
- `ROADMAP.md`: what is open about Hotdesk itself: what is untried, the limits somebody
  would meet, what would be good. The small print (small defects, what is not checked) is in
  `notes/small-print.md`. An item is in one of the two, once, and nowhere else, and leaves in
  the same sitting it is built or checked.
- `ARCHITECTURE.md`: one page on how it is built. It must stay true: when a part is added,
  moved or renamed, or what is stored or refused changes, it is changed in the same commit;
  `README.md` when how it is installed, run or extended changes, `CONTRIBUTING.md` when how
  it is checked does.
- `CLAUDE.local.md`, where a checkout has one, is read beside this file: whose machine this
  is, what is running on it and what its owner has asked for. It comes first where the two
  differ.

What goes into the notes is only what the code and the commit message cannot say (the top
of `NOTES.md` says what that is), and a decision, in one row of its table. How a thing came
to be, what it was before, what a round of work found and fixed and how each thing looks are
the commit's to say. A sentence that is no longer true is taken out, not added to.

## Public and private

The repository is public. Everything in it is written for somebody who has a fresh clone and
has never met whoever wrote it:

- **A public file names no person and quotes nobody.** A wish is written as what holds
  ("after dark, rooms are lit, not people"), a decision as "maintainer" or "while building,
  open to change".
- **It names no machine**: no home folder, no port, path, browser window or keyboard of one
  person's. A measurement says what it was taken on in general words ("an Apple-silicon
  laptop, WebKit at 1728 x 1117") and keeps its date.
- **It names no employer and no real office**, nor anything of one: a floor plan, a desk
  number, a brand's colours, a photograph. A place may say that it is drawn after something
  that is itself published, and where.
- **It tells no history.** How a thing came to be is the commit's to say.
- **Every sentence is true of a fresh clone**: it points at no file that is not in one.

That holds for the code and its comments, `README.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`,
`ROADMAP.md`, `NOTES.md` with `notes/`, and this file. `npm run public`
(`tools/public.mjs`) says, file and line, where a public file breaks the rule; run it before
a commit that touches words.

What is not public has three homes, none of them in a public clone:

| Where | What goes there |
|---|---|
| `CLAUDE.local.md` | The machine and its owner: the server that is running, the browsers and their windows, paths, what must never be touched, how the owner wants the work done. |
| `private/` | `private/BACKLOG.md`: only what cannot be public (the owner's words, what is the owner's to try or decide, the machine, the brief of a round of work); where an item is also in `ROADMAP.md` or `notes/small-print.md`, it points there and does not say it again. `private/DECISIONS.md`: the decisions as they were said. `private/public-words.txt`: the words `npm run public` looks for, one to a line. |
| `extras/<name>/` | An add-on (`notes/addons.md`): a place after a real office, a company's colours, logo and font, with notes and checks of their own. What is open about an add-on's place is in its own notes (`extras/<name>/NOTES.md`), not in `ROADMAP.md`. |

A session that learns something of the person it works for, of their machine or of their
company writes it to that side, never to this one; what is learned of Hotdesk itself, of
Herdr, of Claude Code or of a browser is public and goes into `notes/`. A new word that
must not appear in public (a name, a town, a product) is added to
`private/public-words.txt` when it is first met.

## Running it

Node is the version pinned in `.node-version`; make sure a tool shell has that one first on
its PATH, with Herdr's binaries (`~/.local/bin`).

- `npm run dev` is Hotdesk on the real herdr-core, `npm run demo` the same page with made-up
  agents. **The default port, 4477, belongs to whoever you work for, whose browser is usually
  attached: never stop a server there, never start another.** Run your own on another port
  (`PORT=4478 node server/main.js --demo`) and stop it by the PID listening on that port,
  never with `pkill` by name. Saving a file under `server/` restarts a server started with
  `npm run dev`, so save only what parses.
- `npm run check` is the smoke check against the demo (its own server and headless Chrome, about
  two minutes; `CHECK_PORT` and `CHECK_CHROME_PORT` move it when several run at once). Run it
  before and after a change. It does not judge how anything looks.
- To look at the office, drive a headless Chrome with `tools/check/page.mjs`; its header
  says how. Look at the stills you take. Give every Chrome its own `--user-data-dir` and
  stop it by matching that path. Never use `--screenshot` with `--virtual-time-budget`: the
  page's open event stream keeps it from returning.
- Scripts for it, each with its use at the top, in `tools/check/`: `look.mjs` (a still of
  one spot), `cost.mjs` (what a frame costs), `motion.mjs` (whether frames are missed while
  the view turns), `walk.mjs` (the page while people walk and run), `load.mjs` (the first
  seconds of an opening; `COLD=1`: as on a first visit).
- **Safari draws what Chrome does not and costs what Chrome does not**, and neither it nor
  another browser on its engine can be driven from a script. `tools/check/wkpage.mjs` runs
  the same scripts in the system's WebKit, Safari's engine (`SIZE=<width>x<height>`: at the
  size of a real window), and `tools/check/webkit.sh` takes a still there.
  **WebKit by itself asks the page for a frame sixty times a second, Safari as often as the
  screen refreshes**: `RATE=screen` with `wkpage.mjs` is that page, and whether frames come
  evenly is measured there (`motion.mjs`: "drawn" and "late"). What is changed in how the
  office is drawn is looked at in WebKit too, and what a frame costs is said for WebKit at
  the size of a real window. What only Safari itself can show (the page's layers over the
  picture, its keys) is for a person to try: say so, and say what.
- No build step and no framework: plain ES modules, three.js from `node_modules`. No new
  dependency without checking that it is maintained, and saying so.

## Places

The office can be in one of several places, each a folder under `web/places/` or brought by an
add-on (`notes/places.md`, `notes/addons.md`). Nothing under `web/office/`, `web/people/`,
`web/ui/`, `web/journey/`, `web/art/` or in `web/main.js` names a place, a room of its plan
or a word of its language: that belongs in the place's folder, and what a place may bring is
listed at the top of `web/office/build.js`. `web/places/index.js` and every `facts.js` are
read by the server too: plain data, no imports, and a change to them shows after the server
restarts. What is changed in the generic code is looked at in every place. `npm run check`
holds each place to the same things, among them that its plan has no fault:
`web/office/audit.js` says in words what is wrong with one (`npm run place -- <id>`). Run it
after a change to a plan, and walk the place besides: it does not judge how anything looks.

## How it is drawn

`notes/drawing.md` has what stands behind each of these.

- **Materials come from `web/office/surface.js`**, shapes from the `Batch` of
  `web/office/geo.js`. No other file makes a lit material. A colour that is always the same
  stuff gets its finish where it is named (`paint(colour, rough, metal)`; the office's own
  are in `web/office/palette.js`), not where it is used. `box` eases its edges; a wall or
  anything built against its neighbour is a `slab`.
- **Furniture every office has is a file per sort of thing** under `web/office/furniture/`,
  each kind `kind(kit, item)` exactly as a place's own builders are. What people stand on
  (seats, what is walked round, marks) is part of a kind and is held by `npm run check`.
- **What stands out of doors in every place is a file per sort of thing too**, under
  `web/office/outdoors/` (`notes/drawing.md`, "Out of doors: the things every place shares").
  A place's `surroundings.js` draws them into its own batches and
  says how far it is dressed (`reach`): the view cannot be moved past that. Everything out
  of doors is drawn whole in every frame, so it has a ceiling of triangles and meshes per
  place in `tools/check/parts/outside.mjs`: what is added out there is paid for out there,
  and whoever raises a ceiling says in `notes/drawing.md` what a frame costs now.
- **Every frame goes through `web/art/painter.js`**, in one of three styles
  (`web/art/index.js`; G in Hotdesk, `?art=<name>`): "Lit", which Hotdesk opens in, "Plain"
  and "Comic". Plain is the scene drawn straight to the screen and must stay exactly that:
  it is the way out for a browser or a battery that Lit is too much for. Lit and Comic draw
  the scene smaller than the canvas and enlarge it, smaller still while the view moves if
  frames come late (`REST_PIXELS`, `MOTION`, `web/art/pace.js`), so that no frame is
  missed. The styles are these three: another is the maintainer's to ask for.
- Nothing under `web/office/`, `web/people/` or `web/places/` knows there are styles, and it
  stays so: what a style needs is added to the painter, never to the scene.
- **Whether it stutters is read, not measured.** The page writes down how its frames came
  while Hotdesk is in use (`web/art/frames.js`; kept in `.hotdesk/frames/`, never by the
  demo), and `npm run frames` says where they came late: read that first
  when performance is the question, and measure (below) only to judge a change before it is
  committed. How they are coming right now is on a plate in the page (`web/ui/meter.js`: ⇧F,
  "Frames" in the palette, `?meter=1`), and `hotdesk.meter.read()` gives a script the same
  numbers whether the plate shows or not.
- **When a frame is drawn goes by the screen's refreshes, counted** (`web/art/beat.js`),
  and what moves is moved by the refreshes that went by: never by the time since the
  browser last asked. Whatever else needs to know how the frames come is told by `frame()`
  in `main.js`, which has the count.
- **A frame has to stay cheap**: few milliseconds, no stutter, and no frame late. After a
  change to shapes, colours, lights or the frame, run `tools/check/cost.mjs` before and
  after, back to back (anything else drawing on the graphics card moves the numbers), and
  say what a frame costs now; after a change to what happens between frames,
  `tools/check/motion.mjs` too. Triangles are a budget: a kind that stands a hundred times
  costs a hundred times. Nothing in the scene is a light, a material or a texture that is
  made anew while Hotdesk runs: the graphics card then makes a program ready, and that is a
  frame missed. A journey builds a new office, and that counts as running: a shader material
  of the office's own is made once for the page and used by every office in turn
  (`web/office/weather.js` shows how). Nothing is drawn before the card has what a frame
  needs (`painter.warm`).
- **Nothing in the page blurs what is behind it** (no `backdrop-filter`): Safari works each
  blur out anew in every frame.
- After a change to shapes, colours or lights, look at it in Lit and in Plain, by day, under
  cloud and after dark, in every place, in Chrome and in WebKit.

## The real Herdr

- The terminals that are live when you start (`hc ls`) belong to whoever you work for, your
  own among them. Never type into them, select them in a real-mode page (selecting takes the
  terminal's size and re-wraps the Claude Code in it), answer, note, send home, resize,
  label or remove them.
- Test only on terminals you create: named `hotdesk-test-…`, or, when hired through the page
  (its form gives no name), known by the id the hire returned. End each with `terminal.kill`
  and then `terminal.rm`. Start one with `hc run --no-parent --no-notify`: without them your
  own terminal becomes its parent and its notes are typed into it.
- A page on the real core is never driven with Tab, Space, ⌘], ⌘[, ⌘J or a picker: those select
  real terminals. Test scripts written against the demo name its terminals (`t2`, `t3`, …),
  which on the real core are somebody's: never run one against a server without `--demo`.
- A real Claude Code costs model turns. Use one only where a shell cannot stand in, in a scratch
  folder, with Haiku. Its trust dialog starts on "No, exit": do not trust a scratch folder into
  which something was hired with a first message, or that message runs on the user's default
  model.
- Nothing outside the project and `/tmp` is edited without the user's word.

## Working in parallel

Work that does not overlap goes to subagents, each owning a list of files, with its own server
port, Chrome port and scratch folder `/tmp/hotdesk-work-<track>`. No two tracks own the same
file. A problem in somebody else's file is reported, not edited.

**Every commit message is a Conventional Commit**: `<type>[(<scope>)]: <what changed, in a
sentence>`, the first line at most 100 characters (`tools/commits.mjs` has the types). A hook
refuses another form in a clone that has run `npm install`, and the workflow on GitHub does
(`npm run commits`). That holds for a message handed to `tools/queue.sh` too.

Commits are made item by item while the work runs, and only by the main session: the tree
and its git index are shared, so a subagent runs no git command that changes anything. A
track hands over each item it has built and checked with
`tools/queue.sh snap <track> "<message>" <file>…` and carries on; the main session looks at
each entry (`show`) and commits it (`commit`); `wait`, run in the background, returns when
something is queued. The script's header has the rest. What several tracks
changed together is checked by the main session when they have finished, with fixes as
commits of their own. When the work is a change to what everything stands on, one track
makes that change first and queues it in steps, and each of the others is started when the
step it needs has been committed.

**More than one session.** A second session may be at work in the same tree at the same
time (`ListAgents` shows it). Look before a round hands out ports, files or a queue. Each
session takes ports nobody listens on and a commit queue of its own
(`HOTDESK_QUEUE=/tmp/hotdesk-queue-<round>`), tells the other which files are its own,
commits with the paths named, and never amends. A file both need is committed as HEAD's
with one's own hunks only, never as it stands in the tree. Nobody stops a process by its
port unless they started it. Every server in the tree serves the same files, so every save
must leave a page that loads.

## What stays on the machine

`reference/` (pictures a place was drawn after) and `.hotdesk/` (what the server keeps) are
ignored by git: nothing in them is committed or sent anywhere. Nobody in the office is
modelled on a real person.
