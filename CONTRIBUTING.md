# Working on Hotdesk

There is no build step: plain ES modules, three.js from `node_modules`. Save a file and load
the page again. [ARCHITECTURE.md](ARCHITECTURE.md) is one page on how it is built;
[ROADMAP.md](ROADMAP.md) says what is open; [NOTES.md](NOTES.md) leads to why things are as
they are. `CLAUDE.md` is the same guidance at full length, written for an agent and just as
true for a person.

## Run it

    npm install
    npm run demo                           # made-up people, no Herdr needed
    PORT=4478 node server/main.js --demo   # a second one, beside one that is running

`npm run dev` is Hotdesk on your real Herdr. The page can type into terminals: try
things in the demo, and against the real one only on terminals you made for it.

## Check it

    npm run check       # the smoke check: its own demo server and a headless Chrome, about two minutes
    npm run place -- <id>   # what is wrong with one place's plan, in words
    npm run public      # where a public file names a person, a machine or a company
    npm run commits     # which commit messages are not Conventional Commits

Run the check before and after a change. It holds every place to the same things and the
server to its rules for requests; **it does not judge how anything looks.** For that, look:
`tools/check/look.mjs` takes a still of one spot of a place, `tools/check/page.mjs` drives a
headless Chrome (stills, state, clicks, keys), and `tools/check/wkpage.mjs` runs the same
scripts in the system's WebKit, which is Safari's engine and draws what Chrome does not. The
header of each says how.

After a change to shapes, colours, lights or the frame, say what a frame costs now:
`tools/check/cost.mjs` before and after, back to back, and `tools/check/motion.mjs` when
what happens between frames changed ([notes/drawing.md](notes/drawing.md), "What a frame
costs").

## The rules of the code

- **A place is data.** Nothing under `web/office/`, `web/people/`, `web/ui/`, `web/journey/`,
  `web/art/` or in `web/main.js` names a place, a room of its plan or a word of its
  language. What a place may bring is listed at the top of `web/office/build.js`.
- **Materials come from `web/office/surface.js`**, shapes from the `Batch` of
  `web/office/geo.js`. No other file makes a lit material.
- **A frame stays cheap.** Triangles are a budget; nothing in the scene is a light, a
  material or a texture that is made anew while Hotdesk runs; what stands out of doors
  has a ceiling in `tools/check/parts/outside.mjs`.
- **The scene knows no styles.** What an art style needs is added to `web/art/painter.js`.
- **Nothing in the page blurs what is behind it** (no `backdrop-filter`).
- **No dependency that is not kept up**, and none without saying why it is needed.
- **The simulation is honest.** Where somebody is and what they do is what their session
  does; only somebody idle has a life of their own.

## Words

- Comments say why, and what holds; the commit says what changed and why, in a sentence.
- **Every commit is a [Conventional Commit](https://www.conventionalcommits.org)**:
  `fix(journey): the flight is skipped where motion is unwelcome`. The types and what each
  is for are at the top of `tools/commits.mjs`. `npm install` has git refuse a message of
  another form in your clone (`tools/hooks/`), and the workflow refuses it on GitHub.
- Notes hold only what the code and the commit cannot say. A sentence that is no longer true
  is taken out, not added to.
- **Everything here is public** (`CLAUDE.md`, "Public and private"): no person's name or
  words, no machine of one's own, no employer and no real office. A place after an office
  that is not public, a company's colours or its logo are an add-on: a folder under
  `extras/`, which is no part of this repository ([notes/addons.md](notes/addons.md)).
- When a part is added, moved or renamed, `ARCHITECTURE.md` changes in the same commit;
  `README.md` likewise when how it is installed, run or extended changes.
