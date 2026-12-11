# How Herdr and Claude Code behave

Measured against herdr-core 0.1.23 on an Apple-silicon laptop (M1 Pro) unless it says
otherwise. The sources are `hc schema` and the Herdr app's client (`src/hc.rs` in
herdr-app), not the core's own documentation.
Claude Code was 2.1.335, and 2.1.337 where it says so. None of this is in any code.

## Status, labels, sending

- Herdr records the last turn a person looked at in the `herdr.seen` label (`docs/labels.md` in the
  Herdr source). Anyone not blocked, in error or working is "done" while `turn > herdr.seen`, else
  idle; without the label, the core's own state stands. Clients write the label only to raise it.
- Herdr labels every terminal it starts with `herdr.seen`, shells too. A terminal that never
  reported a status has no state, whatever its labels say.
- `terminal.keys` and `terminal.send` wait for about 3 s of quiet in the terminal before typing, and
  `terminal.send` up to a minute for a person's unfinished draft. Measured: an answer to a real
  Claude Code dialog took 0.0 s, one to a terminal that was not quiet 2.3 s, a note to a free
  terminal 5.2 s.
- Claude Code reports a live one-line description of its current action as the status `msg`.
- Claude Code's built-in sub-agents are not herdr-core terminals. Only helpers started with `hc run`
  have a `parent`.
- Events are sparse: 45 s of a working Claude Code gave 2 status events and 3 heartbeats (one every
  15 s). `terminal.list` answers in 0.1 ms.
- A terminal nobody views is 200x120, whatever size it was started with.
- `terminal.kill` leaves the terminal on the core's list as finished (hidden from `hc ls`);
  `terminal.rm` takes it off. Tabs closed in the Herdr window are there the same way.
- `terminal.put` writes to `~/.local/state/herdr-core/default/files/<terminal>/`; the folder goes
  with `terminal.rm`, not with kill.
- `herdr-app do agent.focus` takes `--terminal <id>`. `hc machine ls` is empty here: no agent on
  another machine has ever been seen by Hotdesk.
- `terminal.keys` takes `down`, `up` and `enter` and sends `ESC[B`, `ESC[A` and `\r`.
- `hc run --bg --json --name <name> --cwd <folder> bash` starts a scratch shell and answers at
  once with its address; `hc kill <address>` and `hc rm <address>` end it.
- `terminal.read` with `lines: 0` trims the end of every row and drops the blank rows after
  the last that says something, with no final newline.
- A status set by OSC 7501 lasts only while the program that printed it is in the
  foreground: a stand-in person needs `printf …; sleep 1200`.
- `hc send` from inside a terminal to one that has reported a status wraps the text in
  `<hc from="t1d">…</hc>`; `env -u HC_TERMINAL_ID hc send …` does not.
- `hc run` from inside a terminal makes that terminal the parent and types notes into it: a
  scratch terminal is started with `--no-parent --no-notify`. Names given with `terminal.run`
  must be unique among live terminals. A terminal's `cwd` comes back resolved
  (`/private/tmp/…`).
- A terminal started without Herdr's labels has no state at all once Claude Code has left it;
  one hired through the Herdr window reads idle.
- A program that prints OSC 7501 (`state=blocked:app=claude-code:kind=permission:msg=<base64>`)
  is a person to the office: any dialog can be tested with a stand-in, without Claude Code.

## `terminal.read`

- `lines: 0` returns the screen as text (`how: "screen"`): 1 ms or less, no effect on the program.
- `lines > 0` on an ordinary program returns scrollback (`how: "history"`), equally cheap.
- `lines > 0` on a **full-screen program** (Claude Code with `"tui": "fullscreen"`) is read **by scrolling the program** (`how: "stitched"`). Measured on an idle Claude
  Code at 115x43: 1.1–1.3 s for 28 lines, and keys typed in that terminal meanwhile are held until
  it finishes.
- The core does not scroll a program that is working, blocked or in error: then it returns the
  screen only, with `complete: false`.
- Never call it with `lines > 0` on a timer. Hotdesk only ever reads the screen.

## Two ways to talk to the core

- **Lines:** one JSON message per line. A connection that subscribes to events from then on only
  carries notifications.
- **Framed** (what the Herdr window and now Hotdesk use): send `hello` with `{"framed": true}`
  as a line; after the one-line reply, both directions are frames of `channel` (u32 LE), `kind`
  (u8), `length` (u32 LE), payload. Channel 0 is JSON-RPC. On a framed connection
  `events.subscribe` returns a channel of its own and requests keep working.
- Frame kinds: 0 DATA, 1 CREDIT (u32 LE, bytes the receiver is ready for), 2 CLOSE, 3 RESIZE
  (cols, rows as u16 LE), 4 FOCUS (one byte), 5 FACTS (the viewer's colours and cell size, JSON),
  6 AUTOMATIC_INPUT (the viewer's terminal engine answering a query, as opposed to a person typing).

## `terminal.attach`: a live terminal

`terminal.attach {terminal, cols, rows, history, display, observe, resize_notifications}` on a
framed connection returns a channel that carries a first paint of the current screen (2–5 KB for
Claude Code) and then the program's bytes as they come. Keys go back as DATA on the same channel.
The viewer grants credit for what it has consumed; a 2.5 MB burst passes the 1 MiB window.

A terminal has one size. Who decides it, measured with three viewers on one terminal:

| Step | Size afterwards |
|---|---|
| Nobody attached | 200x120 |
| A attaches at 115x43 | 115x43 |
| B attaches at 90x30 with `observe: true` | 115x43: an observer never changes it |
| C attaches at 90x30 as a normal viewer | 90x30: the newest viewer leads |
| A sends FOCUS on | 115x43: focus takes the lead back |
| A types, or repeats its RESIZE | unchanged |
| C sends FOCUS on, then RESIZE 100x36 | 90x30, then 100x36: the leader's resize applies |
| B (observer) types a key, sends RESIZE | nothing happens, the key is not delivered |
| C detaches | 115x43 |
| A detaches, only the observer left | 200x120 |

Every viewer receives the same bytes, drawn for the leader's size. `history` on attach is
scrollback of the main screen only, so it is empty for a full-screen Claude Code.

The core answers a program's terminal queries itself, once each, with the attached viewer's
`display` facts (tested: DA1, DA2, XTVERSION, OSC 10/11, DECRQM, the kitty keyboard query, cell
and window pixels, DSR). The only reply left to the viewer was the size report after a resize
with mode 2048 on, which the page sends as AUTOMATIC_INPUT. When the server process is killed
with a card open, the terminal is back at 200x120 within 50 ms.

## The terminal engine

- Herdr draws terminals with **libghostty-vt**, the terminal-state part of Ghostty, built from the
  source vendored in `vendor/ghostty` (1.3.2-dev) with Zig 0.16. It has no renderer: Herdr paints
  the cells itself with GPUI.
- **That same source builds for the browser:** in herdr-app's `vendor/ghostty`,
  `zig build -Demit-lib-vt -Dtarget=wasm32-freestanding -Doptimize=ReleaseSmall` gives
  `ghostty-vt.wasm`, 850 KB, in about a minute (`tools/build_vt.sh`). Ghostty marks this API
  unstable; everything that touches an export or a struct layout is in `web/term/engine.js`, which
  reads the layouts from the module itself.
- Fed the first paint of an attach stream of a Claude Code terminal, that build produced a screen
  identical to the core's own `terminal.read` in all 43 rows.
- `ghostty-web` 0.4.0 on npm was read and rejected (see Decisions in `NOTES.md`): a patched Ghostty of its own
  with no mouse encoder.

## Claude Code (2.1.335) in a terminal

- Full-screen Claude Code switches on mouse reporting (SGR), focus events, bracketed paste,
  synchronized output, and the kitty keyboard protocol (flags 5): Ctrl+V leaves as `ESC[118;5u`,
  Alt+P as `ESC[112;3u`.
- It copies its own selection twice, by OSC 52 and by `pbcopy`.
- Ctrl+U clears to the start of the visual line, not the whole input.
- **Trust dialog** (a folder it has not seen): reported as blocked, kind permission, "trust this
  folder". The screen ends in `❯ No, exit` / `  Yes, I trust this folder` / a blank line /
  `Enter to confirm · Esc to cancel`: two choices without numbers, the cursor on "No, exit".
  Down and Up move the cursor, and the redraw is on screen by the time `terminal.keys` returns
  (32 ms). After "No, exit" Claude Code
  leaves and the shell it was started from remains.
- **Permission dialog:** the status message is `approve Write: <path>`; the choices are `1. Yes`,
  `2. Yes, and … for this session (shift+tab)`, `3. No`. `echo` through Bash does not ask.
- **Hooks:** the script takes 17–19 ms per event. Haiku launched its Agent call in the background;
  `SubagentStop`'s `background_tasks` still lists the agent that is stopping; internal helpers send
  `SubagentStop` with an empty `agent_type`. Only the status line input carries
  `context_window_size` (1,000,000 for `claude-haiku-5-5`); for a model whose name says its window
  (`claude-fable-5-2[1m]`) the hook can work it out without the status line.
- `/bin/bash` 3.2 has no bracketed paste, so a multi-line paste into it runs line by line, as in
  any terminal.
- **A sub-agent's transcript** (2.1.337; its place and format are Claude Code's own and not
  documented): `<conversation>/subagents/agent-<id>.jsonl`, many megabytes for a long one
  (133 MB seen), with `agent-<id>.meta.json` beside it (`agentType`, `description`,
  `toolUseId`). Besides the conversation it holds `attachment`, `api-request`,
  `api-request-shape` and `api-request-blob` rows; the last have a `message.role` and are up
  to 77 KB each, so a `message.role` alone does not make an entry part of the conversation.
- **The status line** runs after an answer of the main conversation, not while it waits on
  helpers in the background; `/clear` starts a new session whose cost begins at nothing.

## For whoever tests against a real Claude Code

- A scratch Claude Code in a new folder first asks whether the folder is trusted, with "No, exit"
  selected. Trusting it (Down, Enter) lets a first message given at hire run at once, on the
  default model: that is how two turns ran on Fable instead of Haiku.
- `!command` in Claude Code is answered by the model as well, so it is not free.
- A hook can be tried without touching `~/.claude/settings.json`: start the scratch Claude Code
  with `--settings <file>`.
- Scratch terminals: `terminal.kill`, then `terminal.rm`. Headless Chrome has a clipboard of its
  own, but a real Claude Code's `pbcopy` writes the Mac's.
- The trust dialog can be answered "No, exit" for nothing: no model turn, no trust entry, no
  session record. "Yes" is only ever pressed on a stand-in.

## Guesses to confirm

- Why Orion shows no notices (seen 2026-12-06; Orion 1.1.4, Kagi's browser on Safari's
  engine). Not found out for certain: Orion cannot be driven by a script and its release notes
  say nothing of a page's notices. What is known: the page's button was there, so Orion has
  `Notification`; and macOS's own list of who may post (`defaults read com.apple.ncprefs`)
  has Orion as `auth = 0`, as it has apps that never asked or were never answered, where
  every app that was allowed has `auth = 7`. So the likely cause is
  that macOS has never given Orion leave: System Settings › Notifications › Orion. That list's
  format is not documented, so this is a reading, not a fact. Second suspect: Orion may keep
  a notice to itself while its own window is in front. The try on switching on tells which.

- The usage-limit rule (`usageLimit()` in `web/people/facts.js`) is written from wording; no real
  limit message from Herdr has been seen. The same goes for `kind: "auth"`.
