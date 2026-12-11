# How Hotdesk is built

One page for whoever wants to read or change the code. `README.md` says how to run it,
`CONTRIBUTING.md` how to check a change.

## The shape of it

```
Claude Code ── pty ── herdr-core (hc) ── hc connect ── server/ (Node, 127.0.0.1:4477) ─┬─ /events ──── web/ (three.js page)
     │                    │                                 ▲                          ├─ /ws/term ── the card's terminal
     │                    └── the Herdr window              │                          └─ /api/… ──── what the page asks for
     └── hook and status line (tools/hotdesk-hook.mjs, hotdesk-statusline.mjs) ── /api/hook
```

Hotdesk is a second client of herdr-core, beside the Herdr window. Three things follow
from that, and most of the code makes sense once they are known:

- **The server keeps nothing of the sessions.** The core says "something changed", the server
  asks for the list again and sends the whole of it to the page. The page shows what the core
  says right now; nothing is kept in step by hand.
- **The page is a view, the simulation is honest.** `web/people/sim.js` decides where
  everybody is and what they do from each session's real status. Somebody at the coffee
  machine is a session that is idle; nobody is busy for show.
- **The terminal is the real one.** A card's terminal is the same stream the Herdr window
  draws, relayed over a WebSocket and drawn by Ghostty's terminal engine in the page.

What Herdr does not know, Claude Code tells Hotdesk itself: a hook reports the tool in
use, the helpers a session has called in and how full its context is, and the status line
command reports what a session has cost. Both are small relays that post to the server on
127.0.0.1 and never hold Claude Code up. Without them Hotdesk works, with less to show.

## Where things are

| Part | What it does |
|---|---|
| `server/main.js` | Serves `web/`, streams the list of sessions to the page (`/events`, server-sent events), checks every request, and loads every file in `server/features/`. |
| `server/addons.js` | Finds the add-ons under `extras/` when the server starts (an `addon.js` in each says what it brings and what Hotdesk opens in), serves their places where a built-in one would be, and tells every page of them before anything is drawn. `HOTDESK_EXTRAS=none` is Hotdesk by itself. |
| `server/core.js` | The one connection to herdr-core (`hc connect`): requests, events and the channels of live terminals. |
| `server/term.js` | A WebSocket per open terminal (`/ws/term`), relayed both ways. |
| `server/features/` | One file per thing the page can ask for (hire, notes, peek, rename, what the hook reports, what it cost, …). Each exports `install(ctx)`; `ctx` is described in `server/main.js`. |
| `server/demo.js`, `demo-term.js` | Made-up sessions and a made-up terminal for `npm run demo`: the same page, no Herdr. |
| `web/main.js` | Scene, camera, input, selection and the render loop. It hands each part what it needs as one object; no part imports it. |
| `web/journey/` | Travelling to another place: `travel.js` is a journey's order, `flight.js` the flight drawn on the way. |
| `web/office/` | Builds an office out of whatever place it is handed, and knows none of them. `build.js` turns a place into a scene (its header lists what a place brings), `furniture/` and `outdoors/` hold what every office has, `surface.js` makes every lit material, `audit.js` says what is wrong with a plan. |
| `web/places/` | A folder per place: its plan, furniture of its own, surroundings and words. `starter/` is the one to copy. |
| `extras/` | Add-ons, each a folder that is no part of the repository: places, colour sets and a logo from outside (`notes/addons.md`). Hotdesk runs without any. |
| `web/people/` | `sim.js` (who is where, doing what: it holds the people together, and each subject is a file under `sim/`: desks, meetings, lifts, moving, games, gossip, what people are told to do), `figure.js` (poses), `looks.js` (the ways of drawing people). |
| `web/art/` | How a frame is drawn. `painter.js` draws every frame in one of the styles listed in `index.js`; the scene does not know there are styles. `beat.js` counts the screen's refreshes, and the render loop draws every so many of them. |
| `web/term/` | The terminal in the page: the engine (`ghostty-vt.wasm`, below), a canvas renderer, input, find, links. |
| `web/ui/` | Everything drawn over the 3D view, a file per thing, with `hud.js` the way in: name tags (`tags.js`), the card (`card.js`), the top bar, the roster, pickers, menus, notices, the sheet of every key (`keysheet.js`, `?`); `postcard.js` draws the picture with its name tags as a JPEG to keep; `meter.js` is the plate that says how the frames are coming right now (⇧F), and gives a script the same numbers (`hotdesk.meter.read()`). |
| `tools/` | `setup.mjs` (install and remove), the hook and status line relays, `place.mjs` (checks a place), `public.mjs` (says where a public file names a person, a machine or a company), `commits.mjs` (says which commit messages are not Conventional Commits; `hooks/` has git refuse one), `check/` (the smoke check and scripts that drive a headless browser). |

## What is remembered, and where

- A note for a session is a label on its terminal in herdr-core.
- Names, desks given by hand, the look, the art style, the colour set and whether the
  frame meter shows are in the browser's `localStorage`.
- `.hotdesk/` in the project (ignored by git) holds the few things the server keeps: what
  each session had cost when the day began, the tallies the posters and the office's gossip
  draw on (days without a push with force and whose terminal the last one was, how long and
  how often sessions waited for an answer today), a log of late frames, and the status line command from before setup.

Nothing else is stored, and nothing leaves the computer.

## What the server refuses

The page can type into terminals, so the server is strict about who may talk to it. It
listens on 127.0.0.1 only, answers no request whose `Host` is not that address (so no other
site can reach it through a name that points at your machine), and takes anything but a
plain read only from its own page. A WebSocket for a terminal is held to the same rules.
The only ways in that are not the page are the hook and the status line relays, which carry
no `Origin` because they are not a browser.

## The terminal engine

`web/term/ghostty-vt.wasm` is the only binary in the repository. It is
[Ghostty](https://ghostty.org)'s terminal library (libghostty-vt, MIT) built for the browser
from the source that [Herdr vendors](https://github.com/herdrdev/herdr-app) under
`vendor/ghostty`, unchanged. To build it yourself you need that source and Zig 0.16:

    HERDR_APP=<your clone of herdr-app> ZIG=<path to zig 0.16> npm run build:vt

It writes the file in place, and the build is reproducible: `git status` afterwards shows no
change when your source is the one the file was built from (last checked on 2026-12-08:
Ghostty 1.3.2-dev as vendored in herdr-app `c451af0`, byte for byte). `web/term/engine.js`
is the only file that speaks to the module.

## Why it is built this way

- **No build step, no framework, two dependencies** (`three` and `ws`). Save a file and load the page again. A dependency is added only when it is
  maintained and needed.
- **A place is data.** Nothing outside a place's own folder names a place, a room or a word
  of its language, so an office can be added without touching the rest, from inside the
  repository or as an add-on, and `npm run place -- <id>` says in words what is wrong with
  one.
- **A frame has to stay cheap.** Shapes are merged into few meshes, no material or light is
  made while Hotdesk runs, and the smoke check holds a ceiling of triangles for what
  stands out of doors. "Plain" is the style for a machine the others are too much for.
- **Checked from outside.** There are no unit tests. `npm run check` starts a demo server
  and a headless Chrome, drives the page as somebody would, and checks the server's rules
  for requests. It does not judge how anything looks.
