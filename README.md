# Hotdesk

**A real-time 3D office for [Herdr](https://github.com/herdrdev/herdr-app)**. Every Claude Code
session is a person at a desk, with a live, performant Ghostty terminal.

https://github.com/user-attachments/assets/26103ed2-d9d8-4a68-8111-4b57d67d6cdc

- **Real terminals:** type, click, and use keyboard shortcuts.
- **Add your own office:** two places included, with lighting, weather, and NPCs.
- **Agents and subagents:** work is visible, and idle agents have routines.
- **Fully local:** one local server, no account, nothing sent anywhere.

## Install

You need [Node](https://nodejs.org) and git. There are two ways, and they end in the same
folder.

### With npx

    npx hotdesk

fetches the source into a folder you name, installs what it needs, looks for Herdr (and
offers to run its installer when it is missing) and wires Claude Code to the folder. It says
what it will change and asks first. Then:

    cd hotdesk
    npm run dev

Open http://127.0.0.1:4477: the people in the office are the Claude Code sessions in your
Herdr. Click somebody. Press P for another place, G for another art style, L for another way
of drawing the people.

**Only to look first:**

    npx hotdesk --demo

fetches and installs the same, then starts a demo with made-up people. It needs neither
Herdr nor Claude Code and changes nothing outside the folder.

### From source

    git clone https://github.com/demir-delic/hotdesk.git hotdesk
    cd hotdesk
    npm install
    npm run demo     # made-up people, nothing else needed
    npm run setup    # wire Claude Code to this folder
    npm run dev      # the Claude Code sessions in your Herdr

**What setup changes outside this folder** is one file, Claude Code's `settings.json`: a hook
that tells Hotdesk what tool a session is using and which helpers it has called in, and
the status line command, which tells it what a session has cost. Your own status line is kept
and drawn as before. Setup says what it will change, asks first, and leaves a copy of the
file beside it. `--dry-run` only says what would change, `--no-status-line` wires the hook
only, and

    npm run setup -- --remove

puts everything back. Nothing needs administrator rights, and nothing is installed outside
the folder. The entries hold this folder's full path: after moving it, run setup again.

## Keyboard shortcuts

| Key | |
|---|---|
| Space | whoever needs you next |
| Tab, Shift+Tab | the next person, the one before |
| ⌘P | pick somebody by name |
| ⌘⇧P | everything Hotdesk can do, by name |
| ⌘J | whoever has waited longest for you |
| ⌘E | put the card away |
| ⌘⇧E | end the session of whoever is selected (asks first; again says yes) |
| P, G, L | another place, art style, way of drawing the people |
| Q, E, arrows | turn and tilt the view |
| ? | every key there is (⌘/ while you type in a terminal) |

## Is Hotdesk safe?

The page can type into your terminals, so it's a fair question.

- **Only your computer can reach it.** The server listens on 127.0.0.1, not on the network.
- **Other websites in your browser can't use it.** Only Hotdesk's own page can type into a
  terminal or change anything, and other sites can't read what the server answers.
- **Nothing leaves your machine.** Even the weather is made up, unless you ask for the real
  one with `HOTDESK_WEATHER=1`: then Open-Meteo is asked about each place's coordinates.

## Where it runs

Written and used daily on macOS, in Safari and Chrome. Linux and Windows have not been
tried: setup and the hook are written for all three, the server is not yet (`ROADMAP.md`).

## Make it yours

There is no build step: plain ES modules and three.js. Save a file and load the page again.

- **Your own office** is a folder under `web/places/`: copy `web/places/starter/`, draw your
  plan, and `npm run place -- <id>` says what is wrong with it (`web/places/README.md`).
- **Your company's office and colours, kept to yourselves,** are an add-on: a folder under
  `extras/` that Hotdesk picks up without a change to its own files (`notes/addons.md`).
- Furniture is a function in `web/office/furniture/`, an art style an entry in
  `web/art/index.js`, a way of drawing the people an entry in `web/people/looks.js`.

| | |
|---|---|
| `PORT` | where the server listens (4477) |
| `HOTDESK_PORT` | where the hook looks for it, when that is not 4477: set it where Claude Code runs |
| `HOTDESK_EXTRAS` | another folder of add-ons than `extras/`, or `none` for Hotdesk by itself |

`ARCHITECTURE.md` describes how Hotdesk is built, `CONTRIBUTING.md` how to work on it and
check it, `ROADMAP.md` what is open, and `NOTES.md` why things are as they are.
