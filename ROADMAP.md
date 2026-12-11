# What is open

What is not there yet, what is untried, and what would be welcome. The small print (small
defects by subject, and what nobody has checked) is in
[notes/small-print.md](notes/small-print.md). Between them the two files are the one place
for what is open about Hotdesk itself: a thing is listed once, and leaves when it is built
or checked. How Hotdesk is built is in [ARCHITECTURE.md](ARCHITECTURE.md), how to work on it
in [CONTRIBUTING.md](CONTRIBUTING.md). What is open about a place that an add-on brings is
in that add-on's own notes.

## Welcome first: a place of your own

The office can be anywhere, and a place is one folder. `web/places/README.md` walks through
making one from `web/places/starter/`, and `npm run place -- <id>` says in words what is
wrong with a plan. A place that is good to look at, drawn after somewhere real that is
published or invented from nothing, is the contribution that needs least knowledge of the
rest. A place after an office that is not public belongs in an add-on
([notes/addons.md](notes/addons.md)), not here.

## Untried

- **Linux and Windows.** Written and used on macOS. The setup script and the relays are
  written for all three systems; the server is not yet: on Windows it does not find Herdr
  where Herdr's installer puts it (`findBin` in `server/core.js` looks on the PATH and in
  `~/.local/bin`), and opening a clicked file is set up for macOS only.
- **Keys on Linux and Windows.** Every key that works while typing needs ⌘
  (`TYPING_KEYS` in `web/ui/keymap.js`; `combo` in `web/term/input.js` reads `metaKey`),
  which there is the system's own key; the labels are always ⌘ ⌥ ⇧; copy and paste in the
  terminal are ⌘C and ⌘V only; nothing but `web/ui/notify.js` asks what system it is. The
  plain keys work anywhere. Herdr ships a table for macOS and one for the rest
  (`defaults/keys.macos.json`, `defaults/keys.json`, on Alt and Ctrl): a second table of
  typing keys after the latter, chosen by the system, with labels to match. A browser
  there keeps Ctrl+W, Ctrl+T, Ctrl+N and Ctrl+Tab, and Ctrl+letter is the terminal's.
- **A machine without administrator rights.** Nothing asks for them as far as the code was
  read; no installer was run on such a machine.
- **Browsers.** Chrome and Safari are what it is checked and used in. Firefox has not been
  looked at.
- **A weaker graphics card.** What a frame costs is known for one Apple-silicon laptop
  ([notes/drawing.md](notes/drawing.md), "What a frame costs"). "Plain" is the style for a
  machine the others are too much for; whether Hotdesk should open in it there by itself
  is open.
- **The real weather.** It is invented. With `HOTDESK_WEATHER=1` the feature asked the
  service once from a script and got an answer for each place (2026-12-11); a server has
  never run with it, so how the page shows a real temperature is unseen.
- **The workflow for GitHub** has never run.
- **Agents on other machines** are drawn from what the feed says of them and were never seen
  for real.

## Limits somebody would meet

- **One card.** Herdr shows two terminals side by side; Hotdesk shows one.
- **Kitty graphics** are not drawn in the card's terminal.
- **Notices** come from the page, so only while it is open; they were run against a
  stand-in only, and one browser on Safari's engine showed none.
- **What it cost** is Claude Code's own estimate at list price, heard only when a status
  line runs: while somebody waits on helpers in the background it stands still.
- **Lunch and working hours** go by the computer's clock, in whatever place the office is.
- **A place's plan**: stairs run along x only, desks pair east to west only, lifts stand one
  above the other on the plan, and an office on the ground floor is not supported.
- **Touch**: the view can be moved and people selected; there is no menu by touch.
- **For the seconds of a journey** no bubble can be answered; the card's buttons can.
- **After a restart of the server** helpers in the background are taken for foreground ones
  until they are next heard of.
- **Where people cannot step aside** (a doorway, a narrow corridor) they pass through each
  other.
- **Sending home** ends one terminal at a time: there is no closing a whole space or
  several at once, and the terminal that runs Hotdesk's own server is refused.
- **A helper started with `hc run`** is in no tab of the Herdr window, so its card cannot
  name one.
- **A dialog without numbers** gets buttons only when "Enter to confirm" stands under its
  list. A choice that wraps onto two lines is read as two and refused when answered.
- **The sun is the real one**, so a place far to the west is dark through a European
  morning.
- **A view that stands still** is drawn thirty times a second, by design; a moving one
  sixty.

## Would be good

- The long names of an item of furniture (`type`, `at`, `rect`, …) in Boise's layout and in
  the kinds under `web/office/furniture/`, and the short ones gone.
- A seat that says itself whether a table is in reach.
- The find bar's state kept through a reload.
- Notices from the server, so that they come with no page open.
- Hotdesk as an app with a window and an icon of its own.
- The day's states kept and played back as a film of half a minute.
- Lamps after dark on whoever rides a bicycle or runs, and on a parked car. The cars that
  drive have them (`web/office/outdoors/drive.js`). Out of doors has a ceiling of triangles
  and meshes, and nothing may be a light made anew.
- Words from the menu for somebody across the floor, without opening their terminal: "Stop"
  for one who works, `/compact` for one whose context is nearly full.
- Tell the room: one prompt to everyone selected, or to a whole team.
- A file handed over by dropping it on a person in the scene (dropping on the card works).
- While you were away: finished turns as a list with their first lines.
- The day's end: a slip on your desk with turns finished, questions answered, the longest
  wait.
- Needs that are read and never tended: bars for what is already known (context left, how
  long somebody has waited). No bar that has to be kept full.
- Scenes for a team: a fire drill, a conga through the corridor. Picking somebody up and
  putting them down.
- Some light gamification, once everything else is stable. Nothing is designed; finished
  turns are already counted.
- How it performs judged by a script that plays the page as it is used (opening, turning,
  walking to a desk, a journey, a card open) and holds it to numbers kept in the
  repository. Today `cost.mjs` and `motion.mjs` are run and read by hand.
- A script that runs one part of the smoke check by itself against a running demo.
- Graphics nobody has asked for: a new look of people with hands and clothes; rows of
  ceiling lamps in what desks mirror; shadows of what moves out of doors; the shade left
  out while the camera moves, should a machine need it.
- The place of a journey prepared under the flight, so that the flight begins at the word
  to go. Three things are still longer than a frame: a place's grounds (one step of 35 to
  75 ms), moving in (50 to 125 ms) and the new office's first frame (50 to 125 ms), in
  WebKit at 1728 x 1117 (2026-12-08). Other ways: the place prepared when the list of
  places opens, places once visited kept.
- A table football table in a lounge. A lighter Rounded person (merged meshes), should the
  cost matter.

## Not wanted

- More art styles: there are three, and better graphics come before a fourth.
- A build step, a framework, or a dependency that is not kept up.
- A game of its own: the people may be told a little, and what they do stays what their
  sessions do.
