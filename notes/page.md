# The page: the card, the keys and what is drawn over the office

How the terminal in the card works where the code does not make it obvious, which keys are
whose and why, what the browser remembers, and the limits of what is drawn over the office
(the menu, the peek, notices, the bill, the two colour sets). What each file does is in its
own header; the keys are the two tables in `web/ui/keymap.js`.

## The card is a real terminal

Selecting anyone (a person, a shell on a desk, a unit in the server closet, a face on the
call screen) opens one card on the right, half the window wide, that is their terminal. It
is a viewer of the terminal in the same way the Herdr window is one: the program's own bytes in,
the person's keys out. The keyboard is in the terminal the moment the card opens: there is
no step between clicking on somebody and starting to type.

```
Claude Code ── pty ── herdr-core ── terminal.attach ── server/term.js ── WebSocket ── web/term: libghostty-vt + canvas
```

- **Engine.** Herdr's own libghostty-vt, built to WebAssembly from the Ghostty source vendored in
  Herdr (850 KB, a copy kept in `web/term/`). The page does not depend on Herdr's updates; the copy
  changes only when `npm run build:vt` is run. The drawing (canvas), selection and input wiring are
  written here, with Herdr's `src/terminal.rs` as the reference.
- **Size: a viewer takes the terminal's size.** Hotdesk attaches as a normal viewer with
  the focus, at the card's own size, and Claude Code wraps to it: 66x30 in a 1100x700 window,
  88x41 at 1440x900, 106x54 at 1728x1117. An observer cannot type, so this follows from "no
  extra step". The terminal gets its old size back when the card closes, someone else is
  selected, or the page goes away. When another window leads the size (a Herdr pane with the
  focus, or the pane Herdr opens for someone just hired), the card says so, scales the picture
  to fit, and takes the size on the first key or click. Whatever only looks (the right-click
  menu, a peek) selects nobody, so it takes no terminal's size.
- **Nothing is polled and no history is read.** `terminal.read` for history is got from a
  full-screen Claude Code by scrolling the program (1.1 s each, holding every typed key):
  Herdr slows to a crawl for whoever types in a terminal while it is read that way.
- **Look.** The font and theme Herdr is set to, through `/api/theme`; with a dark theme the card's own trim turns dark too,
  in values of its own. Otherwise the trim follows the UI's colour set. The find bar and the marks
  on the canvas use the terminal theme's colours only.
- **Keys.** Every plain key belongs to the program, Esc and Tab included. The editing keys are
  the `terminal` part of Herdr's `keys.json`, entry for entry. Option follows Herdr's `option_as_alt`
  and the Mac's keyboard layout: on a layout such as USInternational-PC Option types characters
  (Option+P is ö), exactly as in Herdr.
- **Hotdesk's keys while typing** (`TYPING_KEYS` in `web/ui/keymap.js`, with what a browser lets a
  page have): ⌘[ goes back to whoever was selected before (a trail of up to 50; whoever has
  left is passed over, and with nobody to go back to it is the row above); ⌘Esc or ⌘. hands
  the keyboard to the office and back. Tab or Space pressed again within 1.5 s of a step walks
  on instead of being typed.
- **Find** (the header of `web/term/find.js`). A full-screen Claude Code keeps its history to
  itself, so there only the screen is searched, and the bar says so. The bar's state is kept
  under the terminal's id (in the page's memory, for 200 terminals, gone on a reload). The
  keyboard in the find field counts as the keyboard in the terminal, as in Herdr: the program
  is not told that it lost it, the card keeps its outline, ⌘Esc works from the field.
- **Mouse.** In a full-screen program the wheel, clicks and drags go to the program as mouse
  reports (the wheel scrolls Claude Code's transcript); Shift+drag selects in the page. In a
  shell the wheel scrolls the page's own scrollback. A selection is copied on release; ⌘C
  copies too. ⌘+click opens a URL, an OSC 8 link or a file path (below).
- **Paste and files.** ⌘V is a bracketed paste. Ctrl+V reaches the program (Claude Code reads the
  Mac's clipboard itself). A dropped file or a pasted image is uploaded with `/api/put`, which has
  the core write it beside the terminal, and its path is pasted. A program may write the
  clipboard (OSC 52), as Herdr's default allows.
- **Answers.** For someone waiting on a numbered dialog the card's footer has the choices as
  buttons, read from the feed. They are also on the bubble. Claude Code's trust dialog gets
  buttons only on the bubble of somebody whose card is not open: with the card open the
  dialog itself is in front of the person with the keyboard in it. One rule (`offered` in `hud.js`) says which choices
  are buttons, for the bubble, the card's footer and the menu.
- **When things go away.** A terminal that exits closes its card. If the server or the core goes
  away, the card says "Connecting…" and retries for as long as it is open.

Measured on 2026-12-04 and 05 against a real Claude Code 2.1.335 in a scratch folder, real page
in headless Chrome at 1440x900:

| What | Result |
|---|---|
| 50 keys typed in the card, 150 ms apart | echo after 8.7 ms median, 22.5 ms at most, none missing |
| From selecting someone to typing | 109–115 ms |
| Server restarted with the card open | back in 3.4 s with the keyboard still in the terminal |

### Paths that can be clicked

With ⌘ held, a file path on the screen is underlined once the server has found it. The page
only says what looks like a path (`web/term/links.js`, Ghostty's pattern as Herdr uses it, plus
bare names such as `NOTES.md`); `POST /api/open` says whether it is one, resolves it as Herdr
does (`links.rs`, `resolve`) and opens it. Herdr hands the path to a plain `open`, which
launches an `.app` and runs a `.command`. A path on a screen is written by whatever runs
there, so this route never runs anything. It decides from the file itself; the five answers
(`edit`, `text`, `view`, `folder`, `reveal`) and `HOTDESK_OPENER`, the only way a line number
reaches an editor, are in the header of `server/features/open.js`.

A path or an address that runs over several rows is found whole, underlined on every row and
opened on a click: Herdr's way (`link_at` in its `vt.rs`), rule for rule, in
`web/term/links.js`. Rows the terminal wrapped itself are read as one line, up to 32 rows each
way and into the scrollback (the engine says which rows wrap). Rows a full-screen program such
as Claude Code broke itself are tried joined, up to four up and down with their indentation
dropped, only across rows that reach within four cells of the right edge, and only for a path
the server says exists; the click waits for the server's word. Herdr's limits are
Hotdesk's: a web address that a program broke is found only as far as its row goes, an OSC 8
link broken by a program opens whole and underlines one row, and a path broken at a space is
not found. Which program opens a file is the system's choice (`open -t` on macOS).

## What the page does by name

- **Everything by name.** `web/main.js` does a thing by its name: `run(name, …args)` looks it
  up in its own table (`ACTS`) or asks the page (`act` in `web/ui/hud.js`). Which key means
  which name is two tables in `web/ui/keymap.js`: the keys that work while typing and the
  plain keys. A plain key is matched by the character it types, not by where it is on the
  keyboard. A part of the page keeps its keys to itself with `data-keys="own"`. The palette's
  keys are read from `keymap.js` so that it names no key Hotdesk does not listen to.
- **Rename.** F2 names the tab of whoever is selected and Shift+F2 their space, as
  `tab.rename` and `space.rename` on the same keys in Herdr. The names are the Herdr window's
  (it writes "space / tab" into the label `where`), so Hotdesk asks the window and the name
  comes back through the feed to both; an empty name takes it back. `POST /api/rename` always
  sends an id and a name, since in the window both commands otherwise act on whatever has the
  focus. A helper started with `hc run` is in no tab, so its card cannot rename.
- **Notices** (`web/ui/notify.js`; its header has the rules against a flood). A page cannot
  see whether a notice it posted reached the screen: the browser may have the page's leave
  while the system keeps the browser's notices to itself. So switching them on posts one at
  once, in front or not, as a try (`hud.notices.try()`). A window whose last word was a blur
  counts as not in front, whatever `document.hasFocus()` says; `hud.notices.posted` keeps what
  the browser said of the last twenty (`shown`, `error`). With the office's own sounds on, a
  notice is silent.
- **The card's width** (`web/ui/cardsize.js`). The browser remembers the width (`#card.sized`:
  400 px at least, never over the roster). While the edge is dragged the terminal keeps the
  size it had; it is told the new one when the pointer rests and when the drag ends, so the
  program lays its screen out once.
- **The menu on a right click** (`web/ui/menu.js`), on people and on things. It selects nobody by itself: opening a terminal is its
  first item. Somebody on another machine cannot be followed; one of Claude Code's own helpers
  has no terminal, so theirs offers the caller's. On a Mac the browser says `contextmenu` the
  moment the button goes down, which is too early: held and dragged, the right button turns
  the view. So `main.js` only notes it and decides when the button is let go of where it was
  pressed (`release`); a pointer that moves with no button down counts as a release the
  browser kept to itself.

## Peek, what a helper is doing, what it cost

- **A peek** (`web/ui/peek.js`) asks `POST /api/peek` once a second while it is up and never
  otherwise, not in a hidden window. Nothing is selected and nothing attached, so their
  terminal keeps its size. None comes up for whoever's card is open. ⇧⌘J pins the peek of who
  needs you next without going there.
- **A screen made readable** (`readable(lines, cols)`). A terminal nobody views is 200
  columns wide, the panel 540 px in 11 px type. Rows the program broke at its edge are put
  back together into paragraphs; a row with a gap of five spaces or more is split left and
  right (a status line). Text only: no colours, no cursor. Columns are counted as characters,
  so wide characters can spoil a join, and a table aligned with fewer than five spaces loses
  its columns when its rows fold.
- **What it cost.** A card's footer and the top bar say it as an estimate at list price, not a
  bill. The sum is the feed's `spent.today`. It is the first thing in the bar to give way;
  under 920 px it is not in the bar.
- No `backdrop-filter`: Safari works a blur over the picture out anew in every frame for
  every name tag and panel.

## The UI's colour sets

A colour set is a set of values for Hotdesk's own custom properties; `web/style.css` names
no colour, corner, shadow or font outside one. **Classic** is Hotdesk's own and the one
it opens in. An add-on may bring more, a company's for one, and say that Hotdesk opens in
its own (`notes/addons.md`).

The people's five status colours are the same in both (`--working`, `--blocked`, `--done`,
`--idle`, `--error`, and `STATUS_COLOR` in `figure.js`). The browser remembers the set
(`hotdesk.colours`), `web/tokens/theme.js` applies it before anything is drawn
(`blocking="render"`), and `?colours=classic` picks one for a single page load. The line-up
page follows the same set. A property added to one set has to be added to every other.

## Keys, mouse and touch

The keys are `TYPING_KEYS` and `HOTDESK_KEYS` in `web/ui/keymap.js`; the palette (⇧⌘P) lists
everything with its keys, and `?` shows every key on one sheet (`web/ui/keysheet.js`, built
from the two tables; ⌘/ while typing, as `app.help` in Herdr, since in a terminal `?` is the
program's).

- **Out of a terminal by one key.** ⌘E puts the card away and ⌘⇧E asks whether the session
  should end; the same key again in that question says yes, since Safari does not move to
  a button with Tab unless it is set to. Herdr's own keys for closing (⌘W, ⌘⇧W) never
  reach a page.

- **Following without a terminal:** Option+click on a person (in the scene, on their name tag
  or their row), or the eye on their row, keeps the camera on them with no card open. The same
  again lets go, as do Esc, F and panning away.
- **Mouse:** drag pans, a sideways swipe, Shift+wheel or the right button dragged turns, the
  wheel zooms. **Touch:** one finger pans, two pinch, twist, or drag together to turn and
  tilt; a tap selects.
- **Top bar:** as the window narrows the bar gives way in this order: building and floor, the
  date, the time there, the words beside the counts, the turn arrows and Looks; the place's
  name stays. Invented weather is named without a temperature.
- **Bubbles:** an answer that needs typing ("something else") also opens the terminal.

Test switches: `?time=HH:MM`, `?date=` (the season's date only: the top bar keeps today's),
`?view=floor`, `?look=<name>`, `?art=<name>`, `?weather=rain[:0.3]`, `?nav`, `?place=<id>`,
`?journey=0`. `window.hotdesk` (the end of `web/main.js`) exposes the people, the office and
the place (whichever they are now: a journey replaces all three); `office.tick(dt)` moves the
lift doors, so a script that steps the people by hand has to call it. A script that starts a
journey must not let the driver wait for the promise `travel()` returns, or the flight is over
before it looks. A page of its own that loads Hotdesk's stylesheet must not reuse its ids:
`#card` turned the journey page's checkbox into a white panel, so every id there begins `j-`.
