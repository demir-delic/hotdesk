# Add-ons

An add-on is a folder that brings Hotdesk what is not its own: a place that should not be
in Hotdesk's repository, a colour set, a logo. It is how one checkout can be an
organisation's office while the code stays everybody's. Nothing in `web/` or `server/` names
an add-on.

## Where they are found

Every folder under `extras/` that has an `addon.js` in it is an add-on. The server reads them
once, when it starts (`server/addons.js`), so a change to an `addon.js`, or a new place in
one, shows after a restart; a change inside a place or a stylesheet shows on the next load,
as anywhere else.

| | |
|---|---|
| `HOTDESK_EXTRAS` unset | the add-ons in `extras/` |
| `HOTDESK_EXTRAS=<folder>` | those in that folder instead |
| `HOTDESK_EXTRAS=none` | Hotdesk by itself |

An add-on can be a repository of its own, cloned into `extras/<name>/`.

## What one may bring

`addon.js` has one default export, plain data, and every part of it may be left out:

    export default {
      places: ["harbour"],
      colours: { dusk: { title: "Dusk", css: "colours/dusk.css" } },
      logo: "logo.png",
      opens: { place: "harbour", colours: "dusk" },
    };

- **`places`**: ids of folders under the add-on's `places/`. Each is a place exactly as
  `web/places/README.md` describes one, with a `facts.js` and a `place.js`, and is written as
  if it stood in `web/places/`: the server serves it at `/places/<id>/`, so its imports of
  Hotdesk's code (`../../office/geo.js`) are the same. `npm run place -- <id>` checks it.
  An id Hotdesk or another add-on has already is refused.
- **`colours`**: colour sets by name, each with the `title` the page shows and a stylesheet.
  The stylesheet gives every one of Hotdesk's properties (the block "Classic" in
  `web/style.css` lists them) under `:root[data-colours="<name>"]`, and may import others and
  declare fonts beside itself. With more than one set the top bar has a switch; with Classic
  alone it has none.
- **`logo`**: a picture for the browser's tab, also served at `/assets/logo.png` for a place
  that wants it on a wall. If the file is missing Hotdesk keeps its own mark.
- **`opens`**: the place and the colour set Hotdesk opens in until the browser remembers
  another. Without it Hotdesk opens in the first of its own places, in Classic. When two
  add-ons say so, the first by name is heard.

Everything else in the folder is served under `/extras/<name>/`.

An add-on may also bring checks: every `check/<name>.mjs` is run by `npm run check` after
Hotdesk's own, with the same helpers (`tools/check/run.mjs` says what they are). Such a file
may export `budget`, what the grounds of its places may cost out of doors, as `BUDGET` in
`tools/check/parts/outside.mjs` has it for Hotdesk's own; a place without one is held to
the ceiling for any place.

What is wrong with an add-on (a place without its two files, a stylesheet that is not there)
is said on the server's console when it starts, and that part is left out; the rest of
Hotdesk works.

## How the page learns of them

Two addresses the server answers, linked from the head of every page before anything else of
its own:

- `/addons.css` imports each colour set's stylesheet;
- `/addons.js` is a plain script that sets `globalThis.hotdeskAddOns` to
  `{ places, colours, opens }`: the facts of each place, the title of each set, and what the
  office opens in.

`web/places/index.js` and `web/tokens/theme.js` read that one value. The server sets the same
value for itself before it reads `web/places/index.js`, so the list of places is one list on
both sides, with the place Hotdesk opens in first. Both files are plain scripts that block
the page, on purpose: the colour set is known before anything is drawn, so no page shows one
set for a moment and then another.

## What is checked

`npm run check` checks Hotdesk as it is, add-ons and all; `HOTDESK_EXTRAS=none npm run check`
checks it by itself. Both have to hold. The check's own body holds whatever place the office
opens in to the same things, so nothing in it may name a place.
