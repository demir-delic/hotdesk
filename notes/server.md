# The server: what the page can ask of it

What a route takes and answers is in the header of its file in `server/features/` (`put`,
`open`, `frames`, `theme`, `rename`, `folders`, `peek`, and for the feed's `tool`, `subs`,
`context`, `cost`, `usage`, `spent`, `tally`, `weather` and `weathers`: `hook.js`, `tally.js`,
`weather.js`); `ARCHITECTURE.md` says how the parts hang together. Here is what those do not
say.

Rules for every request: the Host must be `127.0.0.1:PORT` or `localhost:PORT` (else 421).
Anything but GET needs an `Origin` equal to `http://<Host>` (else 403), and so does the WebSocket
upgrade. Bodies are capped at 64 KB (413). Errors come back as `{error}`. Dot-files and anything
outside `web/` are not served. The server listens on 127.0.0.1 only and survives a feature that
throws.

| Route | Body | Answer | Refusals |
|---|---|---|---|
| `GET /api/state`, `GET /events` | | `{type:"agents", agents, core, demo, weather, weathers}`; `core` is `up`, `connecting`, `down: …` or `demo` | |
| `GET /ws/term?id=` | WebSocket | the live terminal | |
| `POST /api/answer` | `{id, key, expect}` | `{ok}`. The screen is read again and the key pressed only if that choice still says `expect`. `key` is the number of a numbered choice; in a list without numbers `↵` is the choice the cursor is on and `↓` or `↑` (one for each line) another one: then the arrows are pressed first, and Enter only once the screen shows the cursor on that choice. | 404; 409 no longer waiting; 409 the question has changed (and the screen is read again, so the buttons catch up) |
| `POST /api/seen` | `{id, turn}` | `{ok}`. Raises Herdr's `herdr.seen` label, never lowers it. | 404; 400 no such turn |
| `POST /api/focus` | `{id}` | `{ok}`. Shows the terminal in the Herdr window. | 404; 500 with Herdr's words |
| `POST /api/hire` | `{folder, prompt?, name?}` | `{ok, id}`. Starts `claude` (with `-- <prompt>` if given) in that folder. | 400: folder missing, not a full path, not there, a file; prompt over 20,000 or name over 80 characters |
| `POST /api/dismiss` | `{id}` | `{ok}`. Kills the terminal, helpers with it. | 404; 409 the terminal running Hotdesk itself |
| `POST /api/note` | `{id, text}` | `{ok, sent}`. Empty text takes the note back. | 404; 400 over 2,000 characters |
| `POST /api/hook` | a Claude Code hook event or status line input, terminal in `X-Herdr-Terminal` | always `200 {}` | The one route a local program without an Origin may call. Not there in the demo. |

Hire goes through the Herdr window (`herdr-app do tab.new` or `space.new`, without taking the
focus): a new tab in the space of an agent already working in that folder, else a new space. The
newcomer carries Herdr's labels and shows up there like any other. Without a window to ask, the
core starts the terminal and a running Herdr adopts it.

A note for someone working or waiting is kept in the label `office.note` on their terminal and
typed to them (`terminal.send`) when their turn ends, once, even with two offices open on one
core. It survives a restart of the server. A note for someone free is typed at once.

What each agent in the feed carries, beyond herdr-core's own fields and what the hook adds:

| Field | Comes from |
|---|---|
| `person` | Claude Code only: the status app is `claude-code` or the foreground program is `claude`; also for 20 s after a hire. False again when Claude Code exits and leaves its shell. |
| `state` | the core's status with Herdr's seen rule; null for a terminal that never reported one (a shell) |
| `machine` | the address prefix of a terminal on another machine (`machine/t7`) |
| `cols`, `rows` | the terminal's size, which follows the leading viewer |
| `choices` | `[{key, label, selected}]` from screen reads at 0, 0.2, 0.6, 1.5, 3.5 and 7 s after becoming blocked, and again after an answer or a refused one |
| `note` | the label `office.note` |

## How long a helper is listed

A sub-agent is listed for as long as it works, not only while its caller is in a turn:
whoever still works can be seen in the office.

- **In the foreground** it works inside its caller's turn: listed while that turn runs,
  forgotten at `Stop`, `StopFailure` or the next `UserPromptSubmit` (a turn that is broken off
  sends no `Stop`, and leaves no ghost this way).
- **In the background** it is listed until it stops, whatever its caller does. What makes it
  count as in the background is in the header of `server/features/hook.js`.
- **An end nobody told of** (Hotdesk was not running, a hook timed out, the sub-agent was
  killed): a `Stop`'s list of what is in flight is taken as it is; a `SubagentStop`'s list,
  without the one that is stopping, removes whoever it leaves out and has been known for
  10 s; and with no list at all, whoever has been silent for 15 minutes (no event of its own,
  on no list; looked at once a minute) is taken to have stopped, and is back if heard of
  again. Fifteen minutes is longer than the longest tool call, a shell command of ten.
- A helper whose start was missed (Hotdesk was started anew) is taken on at its next tool
  or the next list; one that stopped more than 10 s ago and is named again counts as resumed.

A sub's record always says "working", and a helper whose caller is in the office sits in a
meeting room. The demo still ends its helpers with the turn (`server/demo.js`).

## What it cost

Claude Code tells only its status line command what a session has cost so far; the relay in
front of one's own (`tools/hotdesk-statusline.mjs`, "Wiring the hook" below) posts that input to
`/api/hook`, where `server/features/hook.js` knows it by having no event name and any of
`context_window`, `cost`, `rate_limits`. How the day's share is kept (`.hotdesk/day-<port>.json`)
is in that file's header.

- **`cost`**: `usd` is `cost.total_cost_usd`, Claude Code's own estimate at list price (not a
  bill: on a subscription it is what the tokens would have cost). A helper has no cost of its
  own: it is in its caller's.
- **`spent`** is the day's bill: every session heard of, those that have gone among it.
  `/clear` starts a new session at nothing, so a sum over who is in would forget what was
  spent before it.
- **`usage`**: a lower reading for the same window is ignored (an idle session repeats what
  was so when it last asked), and a window whose time is up is dropped. Not every account's
  status line is told its limits (seen 2026-12-06: `usage` stayed null on one): then the
  page and the sign show none.
- **When it is heard.** A status line runs after an answer of the main conversation: while
  somebody waits on helpers in the background their cost stands still.
  `"refreshInterval": <seconds>` in the `statusLine` setting would run it on a timer; that
  is left to whoever owns the settings.

## What Hotdesk counts

`server/features/tally.js` adds `tally` to the feed's top level; its header says what is in it.

- **The days without a push with force.** The hook hands every shell command that has run
  (`PostToolUse` of `Bash`, a helper's too) to `ran`. Each command of a line is judged by
  itself and what stands in quotes is left out, so a commit's message or an `echo` is not
  taken for one.
- **How long people waited for an answer.** Seen in the list of agents, with no hook. Who waits to
  log in or stands at a usage limit is left out.

In the page: **a poster that counts** is a place's drawing with `counts = true` on it, and
`live.js` draws it again with the tally as the drawing's fourth argument, null while nothing
is known. A place without one loses nothing. **One's own score** is a line along the foot of
every team board, in the place's words (`phrases.score`).

## A peek's two sources

`POST /api/peek` (`server/features/peek.js`) reads a terminal's screen through the core
(`terminal.read` with `lines: 0`: 0.5 to 5 ms, nothing attached, the program notices
nothing). One of Claude Code's own helpers has no terminal: its transcript is read only under
Claude Code's own folder and from its end, backwards in parts of 256 KB until a dozen things
are found (8 MB back at most), and remembered until the file's size or time changes: 5 to
9 ms for a transcript of 133 MB that has changed, 1 to 3 ms for one that has not. The rest is
in the file's header.

## The weather is invented

With `HOTDESK_WEATHER` unset the server makes the weather up (`features/weather.js`), for each
place from the date and the hour in that place's own zone and from the `climate` in its
`facts.js`: the same in every browser and after a restart, in spells of 60, 90 or 120
minutes (three slow waves: a pressure system that takes a day or two, clouds over hours,
showers). What a climate is made of is in `web/places/README.md`. A place without one gets a
temperate one.

Boise's climate is written from what is generally known of a high desert at 820 m and is
rough. The top bar names the kind and leaves the temperature out: an invented number would
read as a fact. Nothing calls out unless `HOTDESK_WEATHER=1`; then the service is asked once
per place, with that place's coordinates to two decimals and nothing else. Asked so from
a script, the service answered for each place (2026-12-11); no server has run with it.

## Wiring the hook

`node tools/setup.mjs` does it, asking first, and `--remove` undoes it (`README.md`). What
it wires: a relay (`tools/hotdesk-hook.mjs`; `tools/hotdesk-hook.sh` is the same for a system
with `sh` and `curl`) passes a Claude Code hook event to
`/api/hook` with the Herdr terminal it runs in. It prints nothing, always exits 0, runs in the
background, gives up after 1.5 s and talks to 127.0.0.1 only; when Hotdesk is not running,
the connection is refused at once, and outside a Herdr terminal it does nothing. In
`~/.claude/settings.json` the same entry stands under each of eleven events:

```json
"hooks": {
  "SessionStart": [{ "hooks": [{ "type": "command", "command": "<Hotdesk's folder>/tools/hotdesk-hook.sh", "async": true, "timeout": 5 }] }]
}
```

and likewise for `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`,
`SubagentStart`, `SubagentStop`, `Stop`, `StopFailure`, `PostCompact` and `SessionEnd`. The tool
events give the pose at the desk, the sub-agent events the meetings, the turn and session events
tidy up, and `PostCompact` lets the paper pile shrink. A running session picks it up without a
restart. `/hooks` in Claude Code shows the entries and switches them off; removing the block
does the same.

The status line relay stands in front of the status line command there was, if there was
one. In `~/.claude/settings.json`, for a command that was `bash ~/.claude/my-status-line.sh`:

```json
"statusLine": { "type": "command", "command": "<Hotdesk's folder>/tools/hotdesk-statusline.sh bash ~/.claude/my-status-line.sh" }
```

Taking the relay and the space after it out again undoes it. The relay hands the input on
to the command behind it unchanged and passes that
command's line through, tells Hotdesk in the background and never waits for it. What
Hotdesk gets from it: Claude Code's own context-window numbers, so `context` is exact, and
what a session has cost. Without it Hotdesk works the window out from the model's name
and knows no cost.
