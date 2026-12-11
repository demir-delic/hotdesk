# Hotdesk: what exists and what is decided

This file is the way into the notes: where each subject is written down, how far things are
checked, and what has been decided. What is open is in [ROADMAP.md](ROADMAP.md) and, the small print, in
[notes/small-print.md](notes/small-print.md); how it is
built, on one page, is in [ARCHITECTURE.md](ARCHITECTURE.md).

The notes hold what the code and the commits cannot say: why a thing is as it is where
that keeps somebody from undoing it, what was measured of Herdr, Claude Code and browsers,
what is invented and what is drawn after something real, and the rules that hold for
whatever is added. How a thing came to be is in the commits.

## Where what is

Read the file of what you are about to change, not all of them.

| File | What it holds | Sections the code points to by name |
|---|---|---|
| [notes/places.md](notes/places.md) | What a place is and brings, the places there are, what of each is invented, out of doors, the journey | "Places", "Bangkok" |
| [notes/addons.md](notes/addons.md) | What an add-on is: places, colour sets and a logo from outside the repository | |
| [notes/drawing.md](notes/drawing.md) | Materials, light, shadows, night and weather, the painter and its styles, what a frame costs and how that is measured and read | "How the office is lit and what it is made of", "Out of doors: the things every place shares", "What a frame costs", "Boise's grounds in tiles", "How the frames came", "Art styles" |
| [notes/page.md](notes/page.md) | The card as a terminal, keys, mouse and touch, rename, notices, the palette, peek, the colour sets | "Paths that can be clicked" |
| [notes/server.md](notes/server.md) | What the page can ask of the server, the hook and the status line, what it cost, what Hotdesk counts, the weather | "Wiring the hook" |
| [notes/people.md](notes/people.md) | Who is a person, what each real state means in the office, what is remembered, the scenery that stands for a fact | "The people", "Told what to do" |
| [notes/herdr.md](notes/herdr.md) | How herdr-core and Claude Code behave, as measured; guesses to confirm | `terminal.read`, `terminal.attach`, "For whoever tests against a real Claude Code" |
| [notes/small-print.md](notes/small-print.md) | Small defects by subject, and what nobody has checked: what is open and too small for ROADMAP.md | |

A comment in the code that says "NOTES.md, …" means the section of that name in one of
these.

## How far things are checked

Everything was run in headless Chrome, in the demo and, where it says so, against the real
herdr-core on scratch terminals. Safari cannot be driven by a script: what is drawn is
looked at in the system's WebKit, and the rest is known from daily use in Safari. What
moves (the walk, the lift doors, the flight between places) was judged from stills and
measured positions and by a person watching, not by a tool. Linux and Windows are untried.

Two things to know of the tools:

- The smoke check's parts are files of their own (`tools/check/parts/<name>.mjs`, each run
  near the end on the office's page opened anew), so that people working side by side need
  not share one file. The demo changes by itself at random (a helper comes, another goes,
  every few seconds), so a check that compares the cast at two moments has to compare who
  was there at both.
- `tools/check/webkit.sh` draws no frames of the office's own: what is drawn on a frame
  after the office was built, as the day's bill is, shows there as it was built, so such a
  thing is looked at with `look.mjs` through `wkpage.mjs`.

## Decisions

"Maintainer" is what whoever Hotdesk is made for asked for; "while building" was chosen
on the way and is open to change.

| When | Who | Decision |
|---|---|---|
| 2026-12-04 | maintainer | Hotdesk runs beside Herdr first. Replacing the main Herdr window is a stretch goal. |
| 2026-12-04 | maintainer | Claude Code only; other agents are not a design concern. |
| 2026-12-04 | maintainer | Node, not Deno. |
| 2026-12-04 | maintainer | Opening a terminal is for taking action: no step between clicking on somebody and starting to type. |
| 2026-12-04 | maintainer | The terminal card may take up more of the window, but tastefully. |
| 2026-12-04 | maintainer | No step down from Herdr: Hotdesk is equal to or better than using Herdr itself, and ideally offers what Herdr does not. |
| 2026-12-04 | maintainer | No terminal library that is not kept up. The engine is Herdr's own libghostty-vt as WebAssembly with a renderer written here. |
| 2026-12-04 | maintainer | Work that does not overlap is done in parallel. |
| 2026-12-04 | maintainer | Rounded is the look people open in; the other looks stay to choose from. |
| 2026-12-05 | maintainer | Hotdesk is written so that other places can be swapped in. |
| 2026-12-05 | maintainer | Desks: one nobody has is bare, one somebody has gets one or two personal things besides those that mean something. The two screens of a desk are turned towards whoever sits there. |
| 2026-12-05 | maintainer | Weather is invented; the real service is an opt-in. |
| 2026-12-05 | maintainer | Not more art styles but better graphics: more polygons, more realism, better light. The styles are Lit, Plain and Comic. |
| 2026-12-05 | maintainer | Performance is measured and kept: few ms per frame, no stutter. |
| 2026-12-06 | maintainer | Peek, what a helper is doing, and what it cost are in. The status line relay may stand in front of one's own status line command. |
| 2026-12-06 | maintainer | Helpers are in the office for as long as they work. |
| 2026-12-06 | maintainer | Helpers are told from Claude Codes of their own at a glance, and a big group sits together in a big room. |
| 2026-12-06 | maintainer | A group meets in the nearest room that fits and moves when it needs more. |
| 2026-12-06 | maintainer | The trust dialog has no buttons for whoever's card is open. |
| 2026-12-06 | maintainer | Out of doors has an edge: a bubble in which things stand, and no way past it. What is added there stays inside the performance budget. |
| 2026-12-07 | maintainer | Out of doors up close: no path through a building, no typing on nothing, no tree in a path, no surfaces that flash, little empty lawn. |
| 2026-12-08 | maintainer | After dark, rooms are lit, not people: whole rooms, or a big part of one. |
| 2026-12-08 | maintainer | Posters that count and one's own score. The people can be told three words, be sent somewhere, gossip, and play rare scenes the work sets off; the postcard and the group photo are one command. |
| 2026-12-08 | maintainer | Every place out of doors is a tile on a slab: little round the building, that little detailed, alive and of one fidelity (no low poly), after the real location, at no cost in performance. |
| 2026-12-08 | maintainer | The repository is public; what is of one person, machine or company is an add-on or stays private (`CLAUDE.md`, "Public and private"). Hotdesk opens in Boise, in Classic. |
| 2026-12-04 | while building | The simulation never delays or contradicts an agent's real status. Only idle agents get a life of their own. |
| 2026-12-04 | while building | No build step: plain ES modules, three.js served from `node_modules`. |
| 2026-12-04 | while building | Overview camera and keyboard first; nobody has to walk anywhere to reach an agent. |
| 2026-12-04 | while building | Selecting someone attaches as a normal viewer with the focus, so Hotdesk's card sets the terminal's size while it is open. Follows from "no step": an observer cannot type. |
| 2026-12-04 | while building | Hotdesk's keys while typing are ⌘], ⌘[, ⌘J and ⌘Esc or ⌘. (Herdr's own for next and previous; a browser keeps ⌘W, ⌘T and ⌘N). |
| 2026-12-04 | while building | Option follows Herdr's setting and the keyboard layout. Changing `option_as_alt` in Herdr changes both. |
| 2026-12-04 | while building | Meeting rooms mean delegation (an agent with its helpers or sub-agents). Shells and other programs are equipment, not people. |
| 2026-12-04 | while building | Working hours follow the person: only agents idle for more than 10 minutes go home, and only outside 07:00-19:00. |
| 2026-12-04 | while building | The server listens on 127.0.0.1 only and checks Host and Origin on every request and on the WebSocket, so other sites in the browser cannot reach the terminals. |
| 2026-12-04 | while building | How people are drawn is a swappable "look" on one shared skeleton, so poses and statuses never depend on the look. |
| 2026-12-04 | while building | Answering from the office is never blind: the server reads the screen again and presses the key only if that choice is still there. No keyboard shortcut answers; it takes a click. |
| 2026-12-04 | while building | Looking at a finished agent's card for 1.5 s with the window in front writes `herdr.seen`. It clears "finished" in Herdr too. |
| 2026-12-04 | while building | Daylight follows the real sun over whichever place the office is in; the clock, the date, lunch and working hours stay the computer's. |
| 2026-12-04 | while building | Hire accepts any existing folder, runs only `claude` on the default model and permission mode, and never takes the focus in Herdr. Sending home always asks first, and Enter keeps them. |
| 2026-12-04 | while building | A waiting note is held back while the turn ended in error (a usage limit would swallow it). A note to a shell is typed into it and run. |
| 2026-12-04 | while building | Programs may write the clipboard, as Herdr's default allows. |
| 2026-12-05 | while building | A clicked path is never run. |
| 2026-12-05 | while building | "Yes, I trust this folder" is one click from the overview, like any other answer. |
| 2026-12-05 | while building | An art style is a second drawing of the finished picture (`web/art/`), not a second way of building the office; a style can therefore change no shape. "Lit" is the default; "Plain" stays one key away (G). |
| 2026-12-05 | while building | What is changed in how the office is drawn is looked at in WebKit too (`tools/check/webkit.sh`). |
| 2026-12-06 | while building | A helper in the background whose end is never heard of is dropped after 15 minutes of silence and is back if heard of again. |
| 2026-12-06 | while building | No notice for a helper that finishes, and a notice is silent while the office's sounds are on. |
| 2026-12-06 | while building | How near a room is: the way on foot from the desk of whoever called the helpers in. A room no other group sits in still comes before a nearer one that is shared. |
| 2026-12-06 | while building | Only the trust dialog loses its buttons for whoever's card is open; a numbered question keeps them. |
| 2026-12-06 | while building | The menu on a right click: ⌘K as its key; "Open their terminal" always first and the answers after it, so that a slip does not answer a question. |
| 2026-12-06 | while building | The day's bill is a fact of the feed's top level (`spent`), so that whoever goes home or types `/clear` stays in it. |
| 2026-12-06 | while building | Nothing in the page blurs what is behind it: Safari works a blur out anew in every frame. Not measured. |
| 2026-12-08 | while building | No lamp by day, whatever the weather: `sky.day` is the sun alone. |
| 2026-12-08 | while building | How the frames are coming, on a plate: ⇧F, under the top bar on the left, remembered by the browser; its numbers are the frame log's, of the last second. |
| 2026-12-08 | while building | Frames are drawn by counted refreshes of the screen, not by the time since the browser last asked; a frame is late by that count. No frame late is the aim. |
| 2026-12-08 | while building | The time of day by hand, for looking at a place at any hour: T and ⇧T; `?time=` moves the time of day only. |
| 2026-12-08 | while building | Boise has no football pitch: a tile with no empty lawn has not the ten metres clear that one needs. |
| 2026-12-08 | while building | An add-on is a folder `extras/<name>/`, not a fork. |
| 2026-12-10 | maintainer | The project is called Hotdesk, and so is the program wherever it is named: what a user sets, runs or finds on disk (`HOTDESK_PORT`, `tools/hotdesk-hook.*`, `.hotdesk/`, the browser's `hotdesk.*`), the page's handle (`window.hotdesk`), and the words for what is installed, run, opened and used. "The office" is the place on screen, with its rooms and people, and the code that builds it (`web/office/`). |
| 2026-12-10 | maintainer | `package.json` says where the repository is (`repository`), though that address names its owner: the setup tool fetches the source from it when it is run from a copy that is no clone, and `README.md` gives it to whoever reads it. `npm run public` lets that one address through in those two files. |
| 2026-12-11 | maintainer | Every commit is a Conventional Commit, and the history is held to it: by a hook in a clone, by the workflow on GitHub (`tools/commits.mjs`). |
| 2026-12-11 | maintainer | From inside a terminal one key puts the card away and one ends the session, and `?` shows every key. |
| 2026-12-11 | while building | Those keys are ⌘E and ⌘⇧E (the question is answered with the same key again) and, while typing, ⌘/ for the sheet. |
