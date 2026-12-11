// npm run check
//
// A smoke check of the whole office against the demo agents: starts a demo server and a headless
// Chrome of its own, drives the page the way a person would, and says what held and what did not.
// It touches neither herdr-core nor a server that is already running (its own ports: 4490 for
// the server, 9240 for Chrome; CHECK_PORT and CHECK_CHROME_PORT change them, CHROME the browser).
// CHECK_PATIENCE=4 lets every wait take four times as long, for a machine that is slow at drawing.
//
// What it covers is the joins between the parts: the server's rules for requests, the page
// loading without an error, the card as a terminal (its width, paths over two rows, the find
// bar), answering, the menu on a right click, naming a tab, a shell as equipment, the folders of the hire form, hiring to
// a desk, notes, sending home, notices, the lift cars at every frame, every look, the weather,
// every art style, the palette, every place and the journey between them, a group's room and
// a game for two in each place, the line-up page. It does not replace looking at the office:
// nothing here judges how anything looks.
//
// The demo's people change by themselves at random, every few seconds: what is checked is
// waited for (`until`), two moments are compared only for who was there at both, and what
// needs a certain cast closes the page's feed and tells it one of its own (`ownCast`, near
// the end).
//
// Checks may be kept in files of their own, so that work done in parallel has no need of
// this file: every `tools/check/parts/<name>.mjs` is run near the end, in the order of the
// names, each on Hotdesk's page opened anew. A part's default export is
// `async (h) => …`, and `h` is what this file has: `check(name, ok, detail)`,
// `until(probe, ms, step)`, `sleep`, `q` (JSON.stringify), `page(expression)` (evaluated in
// the page, promises awaited), `post(path, body)` and `ask(method, path, { headers, body })`
// (requests to the check's own demo server), `send(method, params)` (Chrome's debugger),
// `click({ x, y })`, `middle(selector)`, `key(name, code, vk, text, modifiers)`, `open(query)`
// (Hotdesk's page anew, e.g. `open("&place=" + places[1])`, waiting for people), `BASE`,
// `places` (the ids of every place), `budgets` (below) and `problems` (what the page threw or
// logged as an error).
//
// An add-on's checks are parts too: every `check/<name>.mjs` of an add-on that is there
// (server/addons.js; HOTDESK_EXTRAS=none checks Hotdesk without any) is run after
// Hotdesk's own. Such a file may also export `budget`, what the grounds of its places may cost
// out of doors, by place and day as BUDGET in parts/outside.mjs has it.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ADDONS } from "../../server/addons.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PORT = Number(process.env.CHECK_PORT ?? 4490);
const CHROME_PORT = Number(process.env.CHECK_CHROME_PORT ?? 9240);
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

let failed = 0;
function check(name, ok, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${!ok && detail ? `\n        ${String(detail).slice(0, 400)}` : ""}`);
}
/**
 * How many times as long a wait may take as on the machine the waits were chosen on. A machine
 * that draws without a graphics card (GitHub's runners) is several times slower at everything
 * the page does, and what is waited for is whether a thing happens, not how soon.
 */
const PATIENCE = Math.max(1, Number(process.env.CHECK_PATIENCE) || 1);
/** Waits until `probe()` gives something truthy, and returns it; null when it never does. */
async function until(probe, ms = 5000, step = 200) {
  for (const end = Date.now() + ms * PATIENCE; Date.now() < end; await sleep(step)) {
    const found = await probe().catch(() => null);
    if (found) return found;
  }
  return null;
}

// --- the two processes this check owns ------------------------------------------------------------
const profile = mkdtempSync(join(tmpdir(), "hotdesk-check-"));
const server = spawn(process.execPath, ["server/main.js", "--demo"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ["ignore", "ignore", "pipe"] });
let serverErrors = "";
server.stderr.on("data", (chunk) => (serverErrors += chunk));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${CHROME_PORT}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "about:blank"], { stdio: "ignore" });
function tidy() {
  server.kill();
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still be letting go of it */ }
}
process.on("SIGINT", () => { tidy(); process.exit(130); });

/** One request, with exactly the headers given (fetch would not let Host or Origin be set). */
function ask(method, path, { headers = {}, body = null } = {}) {
  return new Promise((done, fail) => {
    const req = request({ host: "127.0.0.1", port: PORT, method, path, headers }, (res) => {
      let text = "";
      res.on("data", (chunk) => (text += chunk));
      res.on("end", () => done({ status: res.statusCode, text }));
    });
    req.on("error", fail);
    req.end(body);
  });
}
const post = (path, body, origin = BASE) => ask("POST", path, { headers: { "content-type": "application/json", ...(origin && { origin }) }, body: JSON.stringify(body) });
const q = JSON.stringify;

try {
  // --- the server's rules ------------------------------------------------------------------------
  const up = await until(() => ask("GET", "/api/state").then((r) => r.status === 200 && r), 8000);
  check("the demo server starts and lists agents", up && JSON.parse(up.text).agents.length > 0, serverErrors);
  if (!up) throw new Error("no server, nothing else can be checked");
  const sky = JSON.parse(up.text).weather;
  check("the feed carries weather, marked as invented", sky?.invented === true && ["clear", "cloudy", "rain", "snow", "fog"].includes(sky.kind) && Number.isFinite(sky.temp), q(sky));
  check("a request for another Host is refused", (await ask("GET", "/api/state", { headers: { host: "evil.example" } })).status === 421);
  check("a POST without an Origin is refused", (await post("/api/dismiss", { id: "x" }, null)).status === 403);
  check("a POST from another site is refused", (await post("/api/dismiss", { id: "x" }, "http://evil.example")).status === 403);
  check("a POST for an unknown terminal is a 404", (await post("/api/dismiss", { id: "x" })).status === 404);
  check("a body that is too large is a 413", (await post("/api/note", { id: "x", text: "a".repeat(70_000) })).status === 413);
  check("dot-files are not served", (await ask("GET", "/.DS_Store")).status === 404);
  check("nothing outside web/ is served", (await ask("GET", "/%2e%2e/package.json")).status === 404);
  check("the old screen and prompt routes are gone", (await ask("GET", "/api/screen?id=t1")).status === 404 && (await post("/api/prompt", { id: "t1", text: "x" })).status === 404);
  // A path on a terminal's screen can be asked about; the demo opens nothing.
  const anyone = JSON.parse(up.text).agents[0].id;
  const looked = await post("/api/open", { id: anyone, path: "/etc/hosts", look: true });
  check("a path on a terminal's screen can be looked up", looked.status === 200 && JSON.parse(looked.text).how === "text" && JSON.parse(looked.text).length === 10, looked.text);
  const opened = await post("/api/open", { id: anyone, path: "/etc/hosts" });
  check("and the demo opens nothing", opened.status === 200 && JSON.parse(opened.text).demo === true, opened.text);
  check("a path that is not there, a device and no path are refused",
    (await post("/api/open", { id: anyone, path: "/etc/no-such-file" })).status === 404 && (await post("/api/open", { id: anyone, path: "/dev/null" })).status === 400 && (await post("/api/open", { id: anyone })).status === 400);
  check("opening needs an Origin and a terminal Hotdesk knows", (await post("/api/open", { id: anyone, path: "/etc/hosts" }, null)).status === 403 && (await post("/api/open", { id: "x", path: "/etc/hosts" })).status === 404);
  // A tab is named as in Herdr: everybody in it is listed under the name, and "" takes it back.
  // (Whoever has the most terminals in their tab: the demo's helpers come and go by themselves.)
  const first = JSON.parse(up.text).agents;
  const inTab = (a, list) => list.filter((o) => o.tabId === a.tabId).map((o) => o.tab);
  const named = first.filter((a) => a.person && !a.machine && !a.parent && a.tabId).sort((a, b) => inTab(b, first).length - inTab(a, first).length)[0];
  const tabs = async () => inTab(named, JSON.parse((await ask("GET", "/api/state")).text).agents);
  const rename = (name, what = "tab", origin = BASE) => post("/api/rename", { id: named.id, what, name }, origin);
  const given = await rename("checked by name"), under = await tabs();
  check("a tab is named by the route, and the feed lists everybody in it under the name", given.status === 200 && under.length > 0 && under.every((tab) => tab === "checked by name"), `${given.text} ${q(under)}`);
  const taken = await rename(""), numbered = await tabs();
  check("an empty name gives the tab its number again", taken.status === 200 && numbered.length > 0 && numbered.every((tab) => /^\d+$/.test(tab)), `${taken.text} ${q(numbered)}`);
  check("a name with \" / \" in it, a name for what is neither a tab nor a space and a name sent without an Origin are refused",
    (await rename("a / b")).status === 400 && (await rename("x", "pane")).status === 400 && (await rename("x", "tab", null)).status === 403);
  if (!/^\d+$/.test(named.tab)) await rename(named.tab); // as it was
  // The folders to hire into: those that begin as typed, on the demo's made-up disk.
  const folders = await post("/api/folders", { path: "~/source/c" });
  check("the folders that begin as typed are listed, with ~ understood", folders.status === 200 && q(JSON.parse(folders.text).folders.map((f) => f.name)) === q(["claims-api", "claims-web"]), folders.text);
  check("folders are listed for Hotdesk's own page only, and for a full path or one under ~", (await post("/api/folders", { path: "~/source/c" }, null)).status === 403 && (await post("/api/folders", { path: "source/c" })).status === 400);

  // --- the page ----------------------------------------------------------------------------------
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${CHROME_PORT}/json/list`)).json()).find((t) => t.type === "page"), 10_000);
  if (!target) throw new Error(`no headless Chrome on port ${CHROME_PORT} (looked for ${CHROME})`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let nextId = 1;
  const pending = new Map();
  const problems = []; // exceptions and console errors, whatever the page was doing at the time
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === "Runtime.exceptionThrown") problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") problems.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  };
  const send = (method, params = {}) => new Promise((done) => { const id = nextId++; pending.set(id, (msg) => done(msg.result ?? {})); ws.send(JSON.stringify({ id, method, params })); });
  const page = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  /** `modifiers` as Chrome counts them: 1 Option, 2 Ctrl, 4 ⌘, 8 Shift. */
  const key = async (name, code, vk, text, modifiers = 0) => {
    await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: name, code, windowsVirtualKeyCode: vk, text, modifiers });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk, modifiers });
  };
  const click = async (at) => {
    if (!at) return false;
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
    await sleep(250);
    return true;
  };
  const middle = (selector) => page(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n || !n.getClientRects().length) return null; const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  // The journey is checked with its flight, and the page flies only where motion is welcome
  // (web/journey/travel.js). Whether it is, is the machine's setting, and a machine that asks
  // for less motion (GitHub's macOS runners do) would fail every check of the flight.
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await send("Page.navigate", { url: `${BASE}/?time=11:00` });
  const loaded = await until(() => page("window.hotdesk?.people?.people?.size > 0"), 15_000);
  check("the page loads and people are in", loaded);
  if (!loaded) throw new Error(`the page did not come up: ${problems.join(" | ")}`);
  await page(`(() => {
    const o = window.hotdesk, V = o.camera.position.constructor;
    window.at = (x, y, z) => { const v = new V(x, y, z).project(o.camera); return { x: Math.round((v.x + 1) / 2 * innerWidth), y: Math.round((1 - v.y) / 2 * innerHeight) }; };
    window.agent = (id) => o.subject(id)?.agent;
    window.posts = [];
    const real = window.fetch;
    window.fetch = async (url, init) => { const res = await real(url, init); if (init?.method === "POST") { const c = { path: String(url), status: res.status }; window.posts.push(c); res.clone().json().then((j) => (c.answer = j), () => {}); } return res; };
  })()`);
  // The lifts are looked at once for every frame the browser draws, from here until the page is
  // left: `liftWatch.open` gets a door that is open at all on a car that is not here (further
  // than the last fifth of its run away), `came` whoever comes into sight in a car and how far
  // below the floor they stood, `went` whoever left for good by one and where the car was when
  // they had gone (1 is a storey down). A journey replaces the office and everybody's record.
  await page(`(() => {
    const w = window.liftWatch = { frames: 0, open: [], came: [], went: [] };
    let staff = null, seen = new Map();
    const look = () => {
      requestAnimationFrame(look);
      const o = hotdesk.office, people = hotdesk.people;
      w.frames++;
      o.spots.lifts.forEach((l, i) => { if (o.liftDoorOpen(i) > 0 && o.liftCarAt(i) > 0.2 && w.open.length < 20) w.open.push({ lift: i, door: o.liftDoorOpen(i), car: o.liftCarAt(i) }); });
      if (people !== staff) { staff = people; seen = new Map(); }
      for (const [p, was] of seen) {
        if (people.people.get(p.id) === p) continue;
        seen.delete(p);
        if (was.leaving && was.car != null) w.went.push({ id: p.id, lift: was.car, car: o.liftCarAt(was.car) });
      }
      for (const p of people.people.values()) {
        if (p.remote) continue;
        const shown = !p.hidden;
        if (shown && p.car != null && !seen.get(p)?.shown) w.came.push({ id: p.id, lift: p.car, y: p.fig.root.position.y });
        seen.set(p, { shown, car: p.car, leaving: p.leaving });
      }
    };
    requestAnimationFrame(look);
  })()`);
  check("no error box on the page", await page(`document.getElementById("fatal").hidden`));
  // Hotdesk opens under a cloud, with name tags and bubbles out of the way, until its first picture is ready.
  check("the cloud Hotdesk opens under lifts, and the name tags are back",
    await until(() => page(`document.getElementById("cloud").hidden && !document.body.classList.contains("flying") && getComputedStyle(document.getElementById("labels")).visibility === "visible" && hotdesk.hud.tags.size > 0`), 20_000, 100));

  // The building: lifts with doors that open, a room per phone booth, every poster once, and
  // nothing on a desk nobody has.
  const lifts = await page(`hotdesk.office.spots.lifts.map((l) => Boolean(l.core && l.wait && l.door && l.car))`);
  check("the place has lifts, each with a core, a door, a car and a place to wait", lifts.length > 0 && lifts.every(Boolean), q(lifts));
  const spare = lifts.length - 1; // the last lift: nobody in the demo is near it at this point
  await page(`hotdesk.office.setLiftDoor(${spare}, true)`);
  const doorOpen = await until(() => page(`hotdesk.office.liftDoorOpen(${spare}) > 0.9`), 8000, 50);
  await page(`hotdesk.office.setLiftDoor(${spare}, false)`);
  check("a lift door opens and shuts again", doorOpen && (await until(() => page(`hotdesk.office.liftDoorOpen(${spare}) === 0`), 8000, 50)));
  const booths = await page(`hotdesk.office.seats.filter((s) => s.role === "booth").map((s) => s.room)`);
  check("each phone booth is a room of its own", booths.every(Boolean) && new Set(booths).size === booths.length, q(booths));
  const posters = await page(`hotdesk.office.posters`);
  check("every poster hangs once", posters.length > 0 && new Set(posters).size === posters.length, q(posters));
  const desks = await until(() => page(`(() => { const o = hotdesk.office, all = o.desks.map((d) => ({ id: d.id, owner: o.deskOwner(d), things: o.deskThings(d).length })); return all.some((d) => d.owner !== null) && all; })()`), 5000);
  check("a desk nobody has is bare, and one somebody has holds one or two things of theirs", desks && desks.every((d) => (d.owner === null ? d.things === 0 : d.things === 1 || d.things === 2)), q(desks && desks.filter((d) => d.owner !== null || d.things)));
  // A tree in a tub reaches 0.7 m with its leaves: none stands nearer than that to a pane (a
  // window or glazing of the plan, to the plan's pixel), or a leaf comes through the glass.
  const leafy = `(() => {
    const L = hotdesk.place.layout, panes = L.PARTITIONS.filter((p) => p.kind === "window" || p.kind === "glass").map((p) => p.s);
    const far = ([x, y], [x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) / L.PX_PER_M; };
    return { trees: L.FURNITURE.filter((it) => it.t === "plantpot").length, near: L.FURNITURE.filter((it) => it.t === "plantpot").map((it) => [it.p, Math.min(...panes.map((s) => far(it.p, s)))]).filter(([, d]) => d < 0.69).map(([at, d]) => "[" + at + "] " + d.toFixed(2) + " m") };
  })()`;
  const inLeaf = await page(leafy);
  check("no tree in a tub stands so near a pane that its leaves come through", inLeaf.near.length === 0, q(inLeaf));
  // Whoever was called in by somebody (a helper with a terminal of their own, or one of Claude
  // Code's built-in sub-agents) is told from a Claude Code of its own at a glance: four fifths
  // of the size, under a name tag of a helper's make. The demo opens with four of them.
  const called = await until(() => page(`(() => {
    const all = [...hotdesk.people.people.values()].filter((p) => !p.remote && !p.leaving && hotdesk.hud.tags.has(p.id))
      .map((p) => ({ name: p.name, called: Boolean(p.agent.parent), small: p.fig.size < 1, tag: hotdesk.hud.tags.get(p.id).root.classList.contains("helper") }));
    return all.some((p) => p.called) && all.some((p) => !p.called) && all;
  })()`), 60_000, 500);
  check("whoever was called in by somebody is drawn smaller and has a helper's name tag, and nobody else", called && called.every((p) => p.small === p.called && p.tag === p.called), q(called && called.filter((p) => p.small !== p.called || p.tag !== p.called)));

  // The colour sets: the one Hotdesk opens in unless the browser remembers another; with
  // more than one (an add-on brings them) the switch in the top bar goes to the next, and with
  // one it is not there.
  const colours = () => page(`import("/tokens/theme.js").then((m) => ({ set: document.documentElement.dataset.colours, ink: getComputedStyle(document.documentElement).getPropertyValue("--ink").trim().toLowerCase(), kept: localStorage.getItem("hotdesk.colours"), sets: Object.keys(m.COLOURS), opens: m.DEFAULT_COLOURS, shown: document.getElementById("colours").getClientRects().length > 0 }))`);
  const inSet = await colours();
  check("the page opens in the colour set Hotdesk opens in, with nothing remembered", inSet.set === inSet.opens && inSet.kept === null && inSet.sets.includes("classic") && (inSet.set !== "classic" || inSet.ink === "#1d2430"), q(inSet));
  if (inSet.sets.length > 1) {
    const next = inSet.sets[(inSet.sets.indexOf(inSet.set) + 1) % inSet.sets.length];
    await click(await middle("#colours"));
    const other = await colours();
    check("the switch in the top bar changes to the next colour set, and the browser remembers it", other.set === next && other.ink !== inSet.ink && other.kept === next, q(other));
    for (let i = 1; i < inSet.sets.length; i++) await click(await middle("#colours"));
    check("and round to the first again", (await colours()).set === inSet.set);
  } else check("with one colour set there is no switch in the top bar", !inSet.shown, q(inSet));
  check("invented weather is named in the top bar without a temperature, real weather with one",
    (await page(`(hotdesk.hud.weather({ kind: "rain", temp: 7, invented: true }), document.getElementById("weather").textContent.trim())`)) === "rain"
    && /^7°/.test(await page(`(hotdesk.hud.weather({ kind: "rain", temp: 7 }), document.getElementById("weather").textContent.trim())`)));

  // Following without a terminal: the camera stays with them, no card opens, a chip says who.
  const walker = await page(`hotdesk.listing().find((s) => s.kind === "person" && !s.agent.sub && hotdesk.people.people.has(s.id))?.id ?? null`);
  await page(`hotdesk.watch(${q(walker)})`);
  const watched = await page(`({ following: hotdesk.following, selected: hotdesk.selected, card: document.getElementById("card").hidden, chip: !document.getElementById("following").hidden && document.getElementById("following-name").textContent, eyes: document.querySelectorAll(".row .eye.on").length, name: hotdesk.people.people.get(${q(walker)})?.name })`);
  check("someone can be followed without their terminal, and a chip says who", walker && watched.following === walker && watched.selected === null && watched.card && watched.chip === watched.name && watched.eyes === 1, q(watched));
  await click(await middle("#following-stop"));
  check("the chip lets go of them", (await page(`hotdesk.following`)) === null && (await page(`document.getElementById("following").hidden`)));

  // Someone waiting: the choices are in the card and on the bubble, and a click answers.
  const waiting = await until(() => page(`hotdesk.listing().find((s) => s.agent.state === "blocked" && s.agent.choices?.length)?.id ?? null`), 60_000, 1000);
  check("the demo has someone waiting with choices", waiting);
  if (waiting) {
    await page(`hotdesk.select(${q(waiting)})`);
    await sleep(1200);
    const seen = await page(`({ card: document.querySelectorAll("#card-answers button").length, bubble: hotdesk.hud.tags.get(${q(waiting)})?.bubble.querySelectorAll(".answers button").length, feed: agent(${q(waiting)}).choices.length })`);
    check("their choices are buttons in the card and on the bubble", seen.card === seen.feed && seen.bubble > 0, q(seen));
    await click(await middle("#card-answers button"));
    const answered = await until(() => page(`agent(${q(waiting)})?.state !== "blocked"`), 4000);
    check("a click on a choice answers", answered && (await page(`posts.some((c) => c.path === "/api/answer" && c.status === 200)`)));
  }

  // A right click is a menu of what can be done with whoever or whatever was clicked
  // (web/ui/menu.js): a person, on the floor, on their name tag or on their row; a desk; the
  // floor. It selects nobody by itself: on the real core a selection takes a terminal's size.
  // (A right click is the right button pressed and let go of in one place; dragged, it turns the view.)
  const rightClick = async (at, drag = 0) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "right", buttons: 2, clickCount: 1 });
    for (let step = 1; drag && step <= 6; step++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x + (drag * step) / 6, y: at.y, button: "right", buttons: 2 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x + drag, y: at.y, button: "right", clickCount: 1 });
    await sleep(150);
  };
  /** The menu that is open: who it is headed by, its items, those that cannot be done, the one that is marked; null when none is. */
  const menuNow = () => page(`(() => {
    const m = document.getElementById("menu"), names = (which) => [...m.querySelectorAll(which)].map((n) => n.querySelector(".name").textContent);
    return m.hidden ? null : { title: m.querySelector("header b")?.textContent ?? "", items: names(".item"), off: names(".item.off"), answers: names(".item.answer"), at: names(".item.at")[0] ?? null, selected: hotdesk.selected, keys: document.activeElement?.id ?? null };
  })()`);
  {
    const escape = () => key("Escape", "Escape", 27);
    const azimuth = () => page(`Math.atan2(hotdesk.camera.position.x - hotdesk.controls.target.x, hotdesk.camera.position.z - hotdesk.controls.target.z)`);
    const onCanvas = `document.elementFromPoint(p.x, p.y) === hotdesk.renderer.domElement`;
    await page(`hotdesk.select(null)`);
    await page(`hotdesk.run("viewTeam")`);
    await sleep(1500);
    // Their row and their name tag: where the pointer is on nobody else.
    const row = await page(`(() => { for (const s of hotdesk.listing()) { const node = hotdesk.hud.roster.rows.get(s.id)?.root; if (s.kind !== "person" || !node) continue; const r = node.getBoundingClientRect(), p = { x: Math.round(r.left + 50), y: Math.round(r.top + r.height / 2) }; if (document.elementFromPoint(p.x, p.y)?.closest(".row") === node) return { id: s.id, name: s.name, ...p }; } return null; })()`);
    if (row) await rightClick(row);
    const rowMenu = await menuNow();
    await escape();
    // (Not one of Claude Code's own helpers, whose tag may be on its way out with them, and nobody who is leaving.)
    const tag = await page(`(() => { for (const [id, t] of hotdesk.hud.tags) { const who = hotdesk.people.people.get(id); if (!who || who.leaving || who.agent.sub || !hotdesk.listing().some((s) => s.id === id)) continue; const r = t.name.getBoundingClientRect(), p = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; if (r.width && document.elementFromPoint(p.x, p.y)?.closest(".tag") === t.root) return { id, name: hotdesk.subject(id)?.name, ...p }; } return null; })()`);
    if (tag) await rightClick(tag);
    const tagMenu = await menuNow();
    await escape();
    check("a right click on a row of the roster and on a name tag opens that person's menu, and selects nobody",
      row && tag && rowMenu?.title === row.name && tagMenu?.title === tag.name && rowMenu.selected === null && tagMenu.selected === null && (await menuNow()) === null, `${q(row)} ${q(rowMenu)} ${q(tag)} ${q(tagMenu)}`);
    // Somebody in the office: whoever stands nearer the camera may be in the way, so the first whose own menu opens.
    const inScene = await page(`[...hotdesk.people.people.values()].filter((p) => !p.hidden && !p.remote && !p.leaving && !p.agent.sub).map((p) => ({ id: p.id, name: p.name, ...at(p.pos.x, 0.8, p.pos.z) })).filter((p) => p.x > 440 && p.y > 100 && ${onCanvas})`);
    let clicked = null;
    for (const p of inScene) {
      await rightClick(p);
      const menu = await menuNow();
      if (menu?.title === p.name) { clicked = { ...p, menu }; break; }
      await escape();
    }
    check("a right click on somebody in Hotdesk opens a menu headed by their name, with the keyboard in it, and selects nobody",
      clicked && clicked.menu.items[0] === "Open their terminal" && clicked.menu.keys === "menu" && clicked.menu.selected === null && (await page(`document.getElementById("card").hidden`)), q(clicked ?? inScene));
    await key("ArrowDown", "ArrowDown", 40);
    const marked = (await menuNow())?.at;
    await key("Enter", "Enter", 13, "\r");
    check("the arrows mark its items, and Enter on the first opens their terminal with the keyboard in it",
      marked === "Open their terminal" && (await until(() => page(`hotdesk.selected === ${q(clicked?.id ?? "")} && hotdesk.hud.typing && document.getElementById("menu").hidden`), 5000)), `marked: ${marked}, selected: ${await page(`hotdesk.selected`)}`);
    await sleep(900); // the picture has moved over for the card
    // With a card open and the keyboard in it: a menu elsewhere leaves the card alone, and Esc gives the keyboard back.
    // (Somewhere beside the card where the pointer is on nobody: a click there, further down, must not select somebody else.)
    const elsewhere = async () => {
      for (const p of await page(`[[560, 640], [640, 700], [500, 560], [600, 480], [460, 700], [520, 400], [620, 320]].map(([x, y]) => ({ x, y })).filter((p) => ${onCanvas})`)) {
        await rightClick(p);
        const menu = await menuNow();
        if (menu && !/^(Open|Type in) (their|this) terminal$/.test(menu.items[0])) return { spot: p, menu };
        await escape();
      }
      return { spot: null, menu: null };
    };
    const { spot, menu: beside } = await elsewhere();
    await escape();
    const back = await until(() => page(`document.getElementById("menu").hidden && hotdesk.hud.typing && hotdesk.selected === ${q(clicked?.id ?? "")}`), 3000);
    check("with a card open, a right click elsewhere opens a menu and leaves the card as it is, and Esc closes it and gives the keyboard back to the terminal",
      beside && beside.selected === clicked?.id && beside.keys === "menu" && back, `${q(spot)} ${q(beside)}`);
    // A click anywhere else closes a menu, like any menu, and that click does not go on to close the card as a click on the floor otherwise does.
    // (The spot is looked for anew: somebody may have walked onto the first one since, and a click on them would select them.)
    const { spot: there, menu: again } = await elsewhere();
    await click(there);
    check("a click elsewhere closes the menu, and the card stays open", again && (await menuNow()) === null && (await page(`hotdesk.selected`)) === clicked?.id, q(again));
    await page(`hotdesk.hud.closeFloating()`); // (the click may have been on a desk, whose popover it opened)
    const from = await azimuth();
    if (spot) await rightClick(spot, 90);
    const turned = Math.abs((await azimuth()) - from);
    check("the right button dragged turns the view as it did, and opens nothing", spot && (await menuNow()) === null && turned > 0.05, `turned by ${turned}`);
    await page(`hotdesk.select(null)`);
    await page(`hotdesk.run("north")`);
    await sleep(1500); // the picture slides back, and the view turns north again
    // A desk nobody has, and the floor.
    const freeNow = () => page(`hotdesk.office.desks.filter((d) => d.bookable && !hotdesk.people.occupant(d)).map((d) => ({ id: d.id, ...at(d.x, 0.75, d.z) })).filter((p) => p.x > 440 && p.y > 100 && p.y < 820 && ${onCanvas})`);
    let free = await freeNow();
    if (!free.length) {
      // None in sight: in a small place the view may rest where every free desk is off the picture. Look at one.
      await page(`(() => { const d = hotdesk.office.desks.find((d) => d.bookable && !hotdesk.people.occupant(d)); if (d) hotdesk.run("lookAt", d.x, d.z); })()`);
      await sleep(1500);
      free = await freeNow();
    }
    let empty = null;
    for (const d of free.slice(0, 12)) {
      await rightClick(d);
      const menu = await menuNow();
      if (menu?.title === d.id) { empty = { ...d, menu }; break; }
      await escape();
    }
    check("a right click on a desk nobody has opens a menu headed by its number, to book it or to hire someone to it",
      empty && q(empty.menu.items) === q(["Book this desk", "Hire someone to this desk…"]) && empty.menu.off.length === 0, q(empty ?? free));
    await click(await middle("#menu-hire"));
    check("and hiring from it opens the hire form for that desk",
      await until(() => page(`document.getElementById("menu").hidden && !document.getElementById("hire").hidden && document.getElementById("hire-about").textContent.includes(${q(empty?.id ?? "no desk")}) && document.activeElement?.id === "hire-folder"`), 2000), await page(`document.getElementById("hire-about").textContent`));
    await page(`hotdesk.hud.closeFloating()`);
    const where = await page(`hotdesk.place.title`);
    // (Points of the window where the pointer is on the floor, well clear of every desk and of everybody.)
    const bare = await page(`(() => {
      const o = hotdesk, V = o.camera.position.constructor, found = [];
      for (let y = 160; y < 860; y += 70) for (let x = 470; x < 1400; x += 90) {
        const p = { x, y };
        if (!(${onCanvas})) continue;
        const far = new V((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, 0.5).unproject(o.camera).sub(o.camera.position), t = -o.camera.position.y / far.y;
        if (!(t > 0)) continue;
        const fx = o.camera.position.x + far.x * t, fz = o.camera.position.z + far.z * t, clear = (q) => Math.hypot(q.x - fx, q.z - fz) > 1.6;
        if (o.office.desks.every((d) => clear(d) && clear(d.seat)) && [...o.people.people.values()].every((q) => clear(q.pos)) && (o.office.games ?? []).every((g) => g.ends.every(clear))) found.push(p);
      }
      return found;
    })()`);
    let ground = null;
    for (const p of bare.slice(0, 10)) {
      await rightClick(p);
      const menu = await menuNow();
      if (menu?.title === where) { ground = { ...p, menu }; break; }
      await escape();
    }
    check("a right click on the floor opens the office's own menu: hiring, who needs you, looking there, the views, and the rest by name",
      ground && ["Hire someone…", "Go to who needs you next", "Look here", "View: the whole floor", "Everything Hotdesk can do…"].every((name) => ground.menu.items.includes(name)), q(ground ?? bare));
    const target = () => page(`[hotdesk.controls.target.x, hotdesk.controls.target.z]`);
    const looking = await target();
    await click(await middle("#menu-lookAt"));
    const looks = await until(async () => { const [x, z] = await target(); return Math.hypot(x - looking[0], z - looking[1]) > 2; }, 3000, 100);
    check("and \"Look here\" brings the view to that spot", ground && looks && (await menuNow()) === null);
    await page(`hotdesk.run("viewTeam")`);
    // By the keyboard: ⌘K, of whoever is selected, else the office's own, with the first item marked; again closes it.
    await key("k", "KeyK", 75, undefined, 4);
    const byKey = await menuNow();
    await key("k", "KeyK", 75, undefined, 4);
    check("⌘K opens the menu by the keyboard (the office's own with nobody selected) with its first item marked, and closes it again",
      byKey?.title === where && byKey.at === "Hire someone…" && (await menuNow()) === null, q(byKey));
    // Somebody else who waits with choices: their menu lists them, and a click on one answers as the bubble's button does.
    // Whether one of the demo's own people is asking just now is chance. If none is, somebody is
    // hired into a folder nobody works in: they ask whether it is trusted, which is two choices
    // (with nobody's card open the menu offers them, as the bubble does), and are sent away after.
    const waiting = (only) => page(`(() => {
      for (const s of hotdesk.listing()) {
        const a = s.agent, node = hotdesk.hud.roster.rows.get(s.id)?.root;
        if (a.state !== "blocked" || !a.choices?.length || !node || (${q(only)} ? s.id !== ${q(only)} : a.msg === "trust this folder")) continue;
        const r = node.getBoundingClientRect(), p = { x: Math.round(r.left + 50), y: Math.round(r.top + r.height / 2) };
        if (document.elementFromPoint(p.x, p.y)?.closest(".row") === node) return { id: s.id, choices: a.choices.map((c) => c.label), ...p };
      }
      return null;
    })()`);
    let asking = await until(() => waiting(null), 3000, 500), hiredToAsk = null;
    if (!asking) {
      const hire = await post("/api/hire", { folder: "/Users/demo/source/asks-first" });
      hiredToAsk = hire.status === 200 ? JSON.parse(hire.text).id : null;
      asking = hiredToAsk && (await until(() => waiting(hiredToAsk), 10_000, 300));
    }
    check("somebody waits with choices: one of the demo's own, or one hired into a folder nobody works in", asking, `hired: ${hiredToAsk}`);
    if (asking) {
      const sent = await page(`posts.filter((c) => c.path === "/api/answer" && c.status === 200).length`);
      await rightClick(asking);
      const menu = await menuNow();
      await click(await middle("#menu .item.answer"));
      const answered = await until(() => page(`agent(${q(asking.id)})?.state !== "blocked" && posts.filter((c) => c.path === "/api/answer" && c.status === 200).length === ${sent + 1}`), 4000);
      check("their menu lists their choices, and a click on one answers as the button on their bubble does, with nobody selected",
        q(menu?.answers) === q(asking.choices.slice(0, 5)) && answered && (await page(`hotdesk.selected === null && document.getElementById("menu").hidden`)), `${q(asking)} ${q(menu)}`);
    }
    if (hiredToAsk) await post("/api/dismiss", { id: hiredToAsk });
    await sleep(1200); // the view is back over the team
  }

  // The card is a terminal with the keyboard in it.
  const someone = await page(`hotdesk.listing().find((s) => s.kind === "person" && s.agent.state === "idle" && !s.agent.parent)?.id ?? hotdesk.listing().find((s) => s.kind === "person" && !s.agent.parent && s.agent.state !== "blocked").id`);
  await page(`hotdesk.select(${q(someone)})`);
  // (Typing waits until the terminal is connected: keys pressed before that go nowhere, and on a busy machine it takes a moment.)
  const TERM = `document.getElementById("card-term").terminal`;
  const card = await until(() => page(`document.querySelectorAll("#card canvas").length === 1 && document.activeElement?.classList.contains("term-keys") && ${TERM}?.state.connected && { following: hotdesk.following }`), 8000);
  check("selecting a person opens their terminal with the keyboard in it", card);
  check("and follows them", card?.following === someone);
  for (const ch of "hello") await key(ch, `Key${ch.toUpperCase()}`, ch.toUpperCase().charCodeAt(0), ch);
  await key("Enter", "Enter", 13, "\r");
  // (What they are said to be thinking about lasts only until the demo gives them something else to do: the line on their screen stays.)
  check("typing in the card reaches the terminal", await until(() => page(`/hello/.test(agent(${q(someone)}).msg ?? "") || /^> hello\\s*$/m.test(${TERM}.screenText())`), 4000));
  await key("Tab", "Tab", 9);
  await sleep(300);
  check("Tab stays in the terminal", (await page("hotdesk.selected")) === someone);

  // The card's left edge is dragged to make it narrower. The terminal is told its new size when
  // the pointer rests (after 140 ms) and when the drag ends, not on the way: every change of
  // its size has the program lay its screen out again. (Three hundred px in fifteen steps: on
  // a machine so busy that a step takes that long, the pointer has rested, hence "at most three".)
  const wide = await page(`(() => { const view = ${TERM}.view, tell = view.on.resize; window.sizesTold = []; view.on.resize = (cols, rows) => { sizesTold.push(cols); tell(cols, rows); }; return { card: document.getElementById("card").offsetWidth, cols: view.cols }; })()`);
  const edge = await middle("#card-edge");
  check("the card has an edge to drag", edge);
  if (edge) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: edge.x, y: edge.y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: edge.x, y: edge.y, button: "left", clickCount: 1 });
    for (let step = 1; step <= 15; step++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: edge.x + step * 20, y: edge.y, button: "left", buttons: 1 }); await sleep(15); }
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: edge.x + 300, y: edge.y, button: "left", clickCount: 1 });
    const narrow = await until(() => page(`!document.body.classList.contains("sizing") && sizesTold.length > 0 && ${TERM}.view.cols === sizesTold.at(-1)
      && { card: document.getElementById("card").offsetWidth, cols: ${TERM}.view.cols, kept: localStorage.getItem("hotdesk.card.width"), typing: hotdesk.hud.typing }`), 4000, 50);
    check("dragged 300 px, it makes the card that much narrower, with the keyboard still in the terminal, and the browser remembers the width",
      narrow && Math.abs(narrow.card - (wide.card - 300)) <= 1 && narrow.kept === String(narrow.card) && narrow.typing === true, `${q(wide)} then ${q(narrow)}`);
    await sleep(300); // a size told late would come now
    const told = await page(`sizesTold`);
    check("the terminal is told its new size when the drag rests, not at every step", told.length >= 1 && told.length <= 3 && told.at(-1) < wide.cols, `${q(told)} columns told, from ${wide.cols}`);
  }
  await page(`hotdesk.run("cardWidth")`); // the usual width again, as the palette's command gives it
  check("and the usual width comes back by name", await until(() => page(`document.getElementById("card").offsetWidth === ${wide.card} && ${TERM}.view.cols === ${wide.cols} && !localStorage.getItem("hotdesk.card.width")`), 4000, 50));

  // A path that runs over two rows is found whole, underlined with ⌘ held and opened on a click.
  // In someone's terminal the program breaks the line itself (the demo's does as Claude Code
  // does); in a shell, further down, the terminal wraps it. The path is one that exists, made
  // ten characters longer than the terminal is wide.
  const long = `/etc/${"./".repeat(Math.ceil(wide.cols / 2))}hosts`;
  /**
   * Types a line into the terminal in the card and waits until the demo's terminal has taken
   * it: it is on the screen, and the prompt at the foot is empty again. Whoever it is may have
   * a dialog open by now, which takes no line: the demo's people start asking at random. Then
   * the dialog is answered first.
   */
  const typeLine = async (id, text) => {
    await until(() => page(`${TERM}?.id === ${q(id)} && ${TERM}.state.connected && document.activeElement?.classList.contains("term-keys")`), 5000, 50); // keys typed before it is connected go nowhere
    for (let tries = 0; tries < 3; tries++) {
      if (await page(`agent(${q(id)})?.state === "blocked"`)) await key("1", "Digit1", 49, "1");
      await send("Input.insertText", { text });
      await key("Enter", "Enter", 13, "\r");
      const took = await until(() => page(`(() => {
        const screen = ${TERM}.screenText();
        return (/^❯\\s*$/m.test(screen) && screen.replace(/\\s/g, "").includes(${q(text.replace(/\s/g, ""))})) || (agent(${q(id)})?.state === "blocked" && "dialog");
      })()`), 8000, 50);
      if (took !== "dialog") return took === true;
    }
    return false;
  };
  /**
   * With ⌘ held, the pointer is put on the row of the terminal that ends in `tail`, and the
   * mouse is pressed there: `{ wraps, rows, path, opened }`. `wraps` says whether the terminal
   * itself ran the row above on into this one, `rows` which rows the link under the pointer is
   * underlined on, `path` what it says, `opened` what the server answered to the click.
   */
  const linkEndingIn = async (tail) => {
    const at = await page(`(() => {
      const term = ${TERM}, engine = term.view.engine;
      for (let row = engine.rows - 1; row > 0; row--) {
        const text = engine.linkRow(engine.top + row)?.text.trimEnd() ?? "";
        if (!text.endsWith(${q(tail)})) continue;
        const box = term.view.canvas.getBoundingClientRect(), cell = term.view.renderer.cell;
        return { row, wraps: engine.linkRow(engine.top + row - 1).wraps, x: box.left + (text.length - 2.5) * cell.width, y: box.top + (row + 0.5) * cell.height };
      }
      return null;
    })()`);
    if (!at) return null;
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y, modifiers: 4 });
    const link = `(() => { const link = ${TERM}.view.input.hover; return link ? { rows: link.spans.map((s) => s.y), path: link.path ?? null } : null; })()`;
    const whole = (await until(() => page(`${link}?.rows.length > 1 && ${link}`), 4000, 50)) ?? (await page(link)); // the server says whether it is a path, and the link may grow when it has
    const sent = await page(`posts.length`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1, modifiers: 4 });
    const opened = await until(() => page(`posts.slice(${sent}).find((c) => c.path === "/api/open" && c.status === 200 && c.answer && !c.answer.look)?.answer ?? null`), 4000, 50);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y - 80 }); // ⌘ let go, and off the path
    return { row: at.row, wraps: at.wraps, ...whole, opened };
  };
  const broken = (await typeLine(someone, `look at ${long}`)) && (await linkEndingIn("hosts"));
  check("a path the program broke over two rows of someone's terminal is found whole with ⌘ held, and underlined on both",
    broken && broken.wraps === false && broken.path === long && q(broken.rows) === q([broken.row - 1, broken.row]), q(broken));
  check("a click on it asks the server to open it, which the demo does not", broken?.opened?.demo === true && /\/etc\/hosts$/.test(broken.opened.path), q(broken?.opened));

  // ⌘F finds on the terminal's screen, and Esc hands the keyboard back.
  await key("f", "KeyF", 70, undefined, 4);
  check("⌘F opens a find bar with the keyboard in it", await until(() => page(`(() => { const bar = document.querySelector("#card .term-find"); return Boolean(bar) && !bar.hidden && document.activeElement === bar.querySelector("input"); })()`), 2000));
  for (const ch of "hello") await key(ch, `Key${ch.toUpperCase()}`, ch.toUpperCase().charCodeAt(0), ch);
  const found = await until(() => page(`(() => { const count = document.querySelector("#card .term-find-count")?.textContent ?? "", marks = document.getElementById("card-term").terminal?.view.finder?.marks()?.length ?? 0; return /^\\d+ of \\d+$/.test(count) && marks > 0 && { count, marks }; })()`), 2000);
  check("what was typed into the terminal is found and marked", found, await page(`document.querySelector("#card .term-find-count")?.textContent`));
  await key("Escape", "Escape", 27);
  check("Esc closes the bar and the keyboard is back in the terminal", await until(() => page(`document.querySelector("#card .term-find").hidden && document.activeElement?.classList.contains("term-keys")`), 2000));

  // F2 names the tab of whoever is selected, as in Herdr. The name is the Herdr window's to
  // keep (here the demo's): it comes back through the feed, and the keyboard goes back to where it was.
  const tabWas = await page(`agent(${q(someone)}).tab`);
  await key("F2", "F2", 113);
  const asksName = await until(() => page(`!document.getElementById("rename").hidden && document.activeElement?.id === "rename-name" && document.getElementById("rename-title").textContent`), 2000);
  check("F2 asks for a name for the tab of whoever is selected, with the keyboard in its field", /tab/.test(asksName ?? ""), asksName);
  await send("Input.insertText", { text: "named with F2" });
  await key("Enter", "Enter", 13, "\r");
  check("the name comes back through the feed and onto the card, and the keyboard goes back into the terminal",
    await until(() => page(`agent(${q(someone)}).tab === "named with F2" && document.getElementById("card-tab").textContent === "named with F2" && document.getElementById("rename").hidden && hotdesk.hud.typing === true`), 4000),
    await page(`JSON.stringify({ tab: agent(${q(someone)}).tab, card: document.getElementById("card-tab").textContent, form: !document.getElementById("rename").hidden, typing: hotdesk.hud.typing, error: document.getElementById("rename-error").textContent })`));
  await post("/api/rename", { id: someone, what: "tab", name: /^\d+$/.test(tabWas) ? "" : tabWas }); // as it was

  // ⌘[ goes back through who was selected, whatever the roster's order has become.
  const typing = () => until(() => page(`document.activeElement?.classList.contains("term-keys")`), 3000);
  const three = await page(`hotdesk.listing().filter((s) => s.kind === "person" && !s.agent.sub && hotdesk.people.people.has(s.id)).slice(0, 3).map((s) => s.id)`);
  for (const id of three) { await page(`hotdesk.select(${q(id)})`); await typing(); }
  await key("[", "BracketLeft", 219, undefined, 4);
  const stepOne = await until(() => page(`hotdesk.selected === ${q(three[1])}`), 2000);
  await typing();
  await key("[", "BracketLeft", 219, undefined, 4);
  check("⌘[ goes back to whoever was selected before, and to the one before that", three.length === 3 && stepOne && (await until(() => page(`hotdesk.selected === ${q(three[0])}`), 2000)), await page(`hotdesk.selected + ", trail " + JSON.stringify(hotdesk.trail)`));

  // ⌘P is a picker over the roster, also from a terminal.
  await typing();
  await key("p", "KeyP", 80, undefined, 4);
  check("⌘P opens the picker with the keyboard in it", await until(() => page(`!document.getElementById("picker").hidden && document.activeElement?.id === "picker-text"`), 2000));
  await key("Escape", "Escape", 27);
  check("Esc closes it and the terminal has the keyboard again", await until(() => page(`document.getElementById("picker").hidden && hotdesk.hud.typing === true`), 2000));
  await key("p", "KeyP", 80, undefined, 4);
  const wanted = await page(`hotdesk.people.people.get(${q(three[2])}).name`);
  for (const ch of wanted) await key(ch, "", 0, ch);
  const rows = await until(() => page(`document.getElementById("picker-text").value === ${q(wanted)} && document.querySelectorAll("#picker .row").length`), 2000);
  await key("Enter", "Enter", 13, "\r");
  check("what is typed there filters the list, and Enter goes to the one chosen", rows >= 1 && (await until(() => page(`document.getElementById("picker").hidden && Boolean(hotdesk.people.people.get(hotdesk.selected)?.name.includes(${q(wanted)}))`), 2000)), `${rows} rows for ${wanted}, selected ${await page(`hotdesk.selected`)}`);

  // A shell is equipment, and opens as a terminal too.
  const gear = await page(`hotdesk.listing().find((s) => s.kind === "equipment")?.id ?? null`);
  check("the demo has a shell", gear);
  if (gear) {
    await page(`hotdesk.select(${q(gear)})`);
    const shell = await until(() => page(`document.querySelectorAll("#card canvas").length === 1 && { state: document.getElementById("card-state").textContent, close: document.getElementById("card-dismiss").textContent }`), 4000);
    check("a shell opens as a terminal, with no state of its own", shell && !/idle/i.test(shell.state), q(shell));
    // A line longer than the shell is wide is wrapped by the terminal: the rows are read as one line.
    const wrapping = (await typeLine(gear, `ls ${long}`)) && (await linkEndingIn("hosts"));
    check("in a shell the terminal wraps the path itself, and it is found whole there too, and opened on a click",
      wrapping && wrapping.wraps === true && wrapping.path === long && q(wrapping.rows) === q([wrapping.row - 1, wrapping.row]) && wrapping.opened?.demo === true, q(wrapping));
    // The find bar stays with its terminal, as Herdr's stays with its pane: three lines with a
    // word in them (and the demo's line that says what was typed last) are four matches.
    for (const n of ["one", "two", "three"]) await typeLine(gear, `echo needle ${n}`);
    await key("f", "KeyF", 70, undefined, 4);
    await until(() => page(`document.activeElement === document.querySelector("#card .term-find input")`), 2000);
    for (const ch of "needle") await key(ch, `Key${ch.toUpperCase()}`, ch.toUpperCase().charCodeAt(0), ch);
    const stands = (n) => until(() => page(`document.querySelector("#card .term-find-count")?.textContent === "${n} of 4"`), 3000, 50);
    await stands(1);
    await key("Enter", "Enter", 13, "\r");
    await stands(2);
    await key("Enter", "Enter", 13, "\r");
    const third = await stands(3);
    await page(`hotdesk.select(${q(someone)})`);
    const elsewhere = await until(() => page(`${TERM}?.id === ${q(someone)} && document.activeElement?.classList.contains("term-keys") && [...document.querySelectorAll("#card .term-find")].every((bar) => bar.hidden)`), 4000);
    await page(`hotdesk.select(${q(gear)})`);
    const asLeft = `(() => { const bar = document.querySelector("#card .term-find"); return ${TERM}?.id === ${q(gear)} && Boolean(bar) && { shown: !bar.hidden, sought: bar.querySelector("input").value, count: bar.querySelector(".term-find-count").textContent, keys: document.activeElement === bar.querySelector("input"), typing: hotdesk.hud.typing }; })()`;
    const kept = (await until(() => page(`(() => { const bar = ${asLeft}; return bar && bar.shown && bar.sought === "needle" && bar.count === "3 of 4" && bar.keys && bar.typing === true && bar; })()`), 5000, 50)) ?? (await page(asLeft));
    check("the find bar stays with its terminal: with someone else selected there is none, and back in the shell it is as it was left, on the third of four matches with the keyboard in its field",
      third && elsewhere && kept?.count === "3 of 4" && kept.keys && kept.typing === true, `third: ${third}, elsewhere: ${elsewhere}, ${q(kept)}`);
    await key("Escape", "Escape", 27); // closed again: the keyboard is the shell's
  }

  // The hire form finds folders as a shell's Tab does: on the demo's made-up disk, one folder of the home folder begins "so".
  await page(`hotdesk.select(null), hotdesk.view("team", true)`);
  await click(await middle("#hire-open"));
  await until(() => page(`!document.getElementById("hire").hidden && document.activeElement?.id === "hire-folder"`), 2000);
  await page(`document.getElementById("hire-folder").select()`);
  for (const ch of "~/so") await key(ch, "", 0, ch);
  const offers = `[...document.querySelectorAll("#hire-found .found b")].map((n) => n.textContent).join()`;
  const begins = await until(() => page(`!document.getElementById("hire-found").hidden && document.getElementById("hire-folder").value === "~/so" && ${offers} === "source"`), 3000, 50);
  await key("Tab", "Tab", 9);
  const within = await until(() => page(`document.getElementById("hire-folder").value === "~/source/" && document.activeElement?.id === "hire-folder" && ${offers}.split(",").includes("claims-api")`), 3000, 50);
  check("typing a path into the hire form lists the folders that begin so, and Tab takes the one there is and lists what is in it", begins && within,
    `"~/so" offered source: ${begins}; after Tab the field says ${await page(`document.getElementById("hire-folder").value`)} and offers ${await page(offers)}`);
  await click(await middle("#hire-close"));

  // Hire to an empty desk: the newcomer is selected and sits there.
  await until(() => page(`document.getElementById("hire").hidden`), 2000);
  await sleep(700);
  const desk = await page(`(() => { const c = document.getElementById("scene"); const d = hotdesk.office.desks.find((d) => { const p = at(d.x, 0.75, d.z); return d.bookable && !d.seat.taken && d.room === "team" && p.x > 420 && p.y > 120 && p.y < 800 && document.elementFromPoint(p.x, p.y) === c; }); return d ? { ...at(d.x, 0.75, d.z), id: d.id } : null; })()`);
  check("a free desk can be clicked", desk);
  let hired = null;
  if (desk && (await click(desk)) && (await click(await middle("#desk-hire"))) && (await click(await middle("#hire-go")))) {
    hired = await until(() => page(`posts.find((c) => c.path === "/api/hire")?.answer?.id ?? null`), 4000);
    check("hiring from a desk is accepted", hired, await page(`document.getElementById("hire-error")?.textContent`));
    const seated = hired && (await until(() => page(`hotdesk.selected === ${q(hired)} && hotdesk.subject(${q(hired)})?.where === ${q(`Desk ${desk.id}`)}`), 3000));
    check("the newcomer is selected and has the desk they were hired to", seated, hired && (await page(`hotdesk.selected + " / " + hotdesk.subject(${q(hired)})?.where`)));
    // Nobody appears in a lift car that can be seen: the car is a storey down when they get in, and they come up in it.
    const rode = hired && (await until(() => page(`liftWatch.came.find((c) => c.id === ${q(hired)}) ?? null`), 5000, 50));
    check("they came into sight in a lift car that was a storey down, out of sight", rode && rode.y < -2.5, q(rode));
  }

  // A note for someone busy waits on their desk, and can be taken back.
  const busy = await page(`hotdesk.listing().find((s) => s.kind === "person" && s.agent.state === "working" && !s.agent.note && !s.agent.parent && !s.agent.machine)?.id ?? null`);
  if (busy) {
    const left = await post("/api/note", { id: busy, text: "Run the linter before you finish" });
    check("a note for someone busy is kept", left.status === 200 && JSON.parse(left.text).sent === false, left.text);
    check("and shows on their name tag", await until(() => page(`agent(${q(busy)})?.note && !hotdesk.hud.tags.get(${q(busy)}).memo.hidden`), 3000));
    await post("/api/note", { id: busy, text: "" });
    check("and can be taken back", await until(() => page(`!agent(${q(busy)})?.note`), 3000));
  } else check("the demo has someone busy to leave a note for", false);

  // The desk is theirs for as long as they are there, by the seed their face comes from.
  if (hired) check("the desk they were hired to is theirs, and yours is yours", await until(() => page(`hotdesk.office.deskOwner(${q(desk.id)}) === hotdesk.people.people.get(${q(hired)}).seed && hotdesk.office.deskOwner(hotdesk.people.myDesk) === "you"`), 3000));

  // Sending home asks first. They leave by a lift: its door opens for them and shuts behind them.
  // (From the farthest desk the walk to the lift takes half a minute.)
  if (hired) {
    await page(`hotdesk.select(${q(hired)})`);
    await sleep(800);
    await click(await middle("#card-dismiss"));
    check("sending home asks first", await page(`document.getElementById("confirm").open`));
    await page(`window.doorSeen = false, window.doorWatch = setInterval(() => { if (hotdesk.office.spots.lifts.some((l, i) => hotdesk.office.liftDoorOpen(i) > 0.9)) window.doorSeen = true; }, 100)`);
    await click(await middle("#confirm-yes"));
    check("and then they leave", await until(() => page(`!hotdesk.subject(${q(hired)})`), 45_000, 500));
    check("through a lift door that opened for them", await page(`clearInterval(window.doorWatch), window.doorSeen`));
    const sank = await until(() => page(`liftWatch.went.find((c) => c.id === ${q(hired)}) ?? null`), 3000, 50);
    check("and down with the car: it was a storey below when they had gone", sank?.car === 1, q(sank));
    check("which shuts behind them, and their desk is nobody's again", await until(() => page(`hotdesk.office.spots.lifts.every((l, i) => hotdesk.office.liftDoorOpen(i) === 0) && [...hotdesk.people.doors.values()].every((users) => users.size === 0) && hotdesk.office.deskOwner(${q(desk.id)}) === null`), 8000));
  }

  // Hired into a folder nobody works in, they ask first whether it is trusted: a list without
  // numbers, "No, exit" selected. The bubble has both buttons, and the server refuses an answer
  // that is not what their screen says.
  //
  // Asking is "starting to wait", which is what a notice from the system is for while Hotdesk
  // is not in front. A stand-in for the browser's notices keeps what would have been posted,
  // and they are switched on first, with the button beside the bell. Switching them on posts
  // one at once, as a try: a page cannot see whether the system shows the browser's notices.
  await page(`(() => {
    window.noticed = [];
    window.Notification = class {
      static permission = "default";
      static requestPermission() { this.permission = "granted"; return Promise.resolve("granted"); }
      constructor(title, options = {}) { Object.assign(this, { title, ...options }); noticed.push(this); }
      close() { this.onclose?.(); }
    };
  })()`);
  await click(await middle("#notices"));
  check("a click on the button beside the bell asks the browser for its leave and switches notices on, and the browser remembers that",
    await until(() => page(`hotdesk.hud.notices.active && document.getElementById("notices").getAttribute("aria-pressed") === "true" && localStorage.getItem("hotdesk.notices") === "on"`), 3000));
  const tried = await page(`({ tags: noticed.map((n) => n.tag), said: document.getElementById("toast").hidden ? "" : document.getElementById("toast").textContent })`);
  check("and one notice is posted at once as a try, with a word on where to look if none appeared", tried.tags.length === 1 && tried.tags[0] === "hotdesk:try" && /as a try/.test(tried.said), q(tried));
  const blurred = await page(`[(dispatchEvent(new Event("blur")), hotdesk.hud.notices.inFront), (dispatchEvent(new Event("focus")), hotdesk.hud.notices.inFront)]`);
  check("a window that says it lost the keyboard counts as not in front, until it says it has it back", blurred[0] === false && blurred[1] === true, q(blurred));
  const fresh = await post("/api/hire", { folder: "/Users/demo/source/brand-new" });
  const newcomer = fresh.status === 200 ? JSON.parse(fresh.text).id : null;
  check("a hire into a folder nobody works in is accepted", newcomer, fresh.text);
  if (newcomer) {
    const asked = await until(() => page(`(() => { const a = agent(${q(newcomer)}); return a?.msg === "trust this folder" && a.choices?.length === 2 && a.choices.map((c) => c.key + " " + c.label + (c.selected ? " *" : "")); })()`), 5000);
    check("and they ask whether the folder is trusted, with \"No, exit\" selected", asked && asked[0] === "↵ No, exit *" && asked[1] === "↓ Yes, I trust this folder", q(asked));
    check("an answer that is not the one on their screen is refused", (await post("/api/answer", { id: newcomer, key: "↵", expect: "Yes, I trust this folder" })).status === 409);
    // Whoever's card is open has the dialog itself in front of them, with the keyboard in it:
    // there it gets no buttons, neither on the bubble nor under the terminal.
    const offered = () => page(`(() => { const tag = hotdesk.hud.tags.get(${q(newcomer)}); return { selected: hotdesk.hud.selected === ${q(newcomer)}, bubble: tag?.bubble.querySelectorAll(".answers button").length ?? -1, footer: document.getElementById("card-answers").hidden ? 0 : document.getElementById("card-answers").children.length }; })()`);
    check("with nobody's card open, their bubble has both buttons", await until(async () => { const o = await offered(); return !o.selected && o.bubble === 2; }, 6000), q(await offered()));
    await page(`hotdesk.select(${q(newcomer)})`);
    check("with their card open, neither their bubble nor the card's footer has a button for it", await until(async () => { const o = await offered(); return o.selected && o.bubble === 0 && o.footer === 0; }, 4000), q(await offered()));
    await page(`hotdesk.select(null)`);
    // A click in the page's own terms: the bubble moves while they walk in from the lift.
    const pressed = await until(() => page(`(() => { const b = [...(hotdesk.hud.tags.get(${q(newcomer)})?.bubble.querySelectorAll(".answers button") ?? [])].find((n) => /trust this folder/.test(n.textContent)); if (b) b.click(); return Boolean(b); })()`), 6000);
    const trusted = pressed && (await until(() => page(`(() => { const a = agent(${q(newcomer)}); return Boolean(a) && a.state !== "blocked" && !a.choices?.length; })()`), 5000));
    check("the button on their bubble trusts it, and they stay", trusted, `pressed: ${pressed}, ${await page(`JSON.stringify(agent(${q(newcomer)}) ?? null)`)}`);
  }
  // That was with the office in front: nothing is posted there. Then its window is behind
  // another (the page is told it has not got the keyboard), and somebody else asks.
  const inFront = await page(`noticed.filter((n) => n.tag !== "hotdesk:try").map((n) => n.title)`);
  check("while Hotdesk is in front, nobody's question is posted as a notice", newcomer && inFront.length === 0, q(inFront));
  await page(`document.hasFocus = () => false`);
  const second = await post("/api/hire", { folder: "/Users/demo/source/newer-still" });
  const asker = second.status === 200 ? JSON.parse(second.text).id : null;
  const theirs = `noticed.filter((n) => n.tag === ${q(`hotdesk:${asker}`)})`;
  const posted = asker && (await until(() => page(`agent(${q(asker)})?.state === "blocked" && ${theirs}.length > 0 && { notices: ${theirs}.length, title: ${theirs}[0].title, name: hotdesk.subject(${q(asker)}).name }`), 6000, 50));
  check("behind another window, somebody who starts waiting is one notice, by name", posted && posted.notices === 1 && posted.title === `${posted.name} needs you`, `${second.text} ${q(posted)}`);
  await page(`(delete document.hasFocus, ${theirs}[0]?.onclick())`);
  check("and a click on the notice opens their terminal", asker && (await until(() => page(`hotdesk.selected === ${q(asker)}`), 3000)));
  await page(`hotdesk.select(null)`);
  if (asker) await post("/api/dismiss", { id: asker });
  await click(await middle("#notices"));
  check("the same button switches notices off again", await until(() => page(`!hotdesk.hud.notices.active && localStorage.getItem("hotdesk.notices") === "off"`), 3000));

  // A face fits its name: a beard only under a name that is his, and hers never bald or short.
  const misfits = await page(`Promise.all([import("/people/figure.js"), import("/people/names.js")]).then(([{ colours }, { EVERY_NAME, whose }]) => {
    const wrong = [];
    for (const name of EVERY_NAME) for (let seed = 0; seed < 200; seed++) {
      const c = colours("check" + seed, false, false, name), kind = whose(name);
      if ((c.beard && kind !== "his") || (kind === "hers" && (c.style === "bald" || c.style === "short"))) wrong.push(name + "/" + seed + ": " + c.style + (c.beard ? " with a beard" : ""));
      for (const value of Object.values(c)) value?.dispose?.();
    }
    return { names: EVERY_NAME.length, wrong: wrong.slice(0, 5), everyone: [...hotdesk.people.people.values()].filter((p) => p.fig.name !== p.name).map((p) => p.name) };
  })`);
  check(`no face contradicts its name (${misfits.names} names, 200 faces each), and everyone in the office is drawn by theirs`, misfits.names >= 30 && misfits.wrong.length === 0 && misfits.everyone.length === 0, q(misfits));
  check("the people know every phone booth as a meeting room", await page(`hotdesk.office.seats.filter((s) => s.role === "booth").every((s) => hotdesk.people.rooms.includes(s.room))`));

  // Every look, and the weather, draw without an error.
  const before = problems.length;
  const looks = await page(`import("/people/looks.js").then((m) => m.LOOK_NAMES)`);
  const boneless = await page(`import("/people/figure.js").then(({ Figure }) => ${q(looks)}.filter((look) => { const f = new Figure("x", { look }); return !(f.foreL && f.foreR && f.pelvis); }))`);
  check("every look has forearms and a pelvis", boneless.length === 0, q(boneless));
  const attempt = (expression) => page(expression).catch((err) => problems.push(err.message)); // one that throws is a finding, not the end of the check
  for (const look of looks) { await attempt(`hotdesk.people.setLook(${q(look)})`); await sleep(350); }
  await attempt(`hotdesk.people.setLook(${q(looks.includes("soft") ? "soft" : looks[0])})`);
  check(`all ${looks.length} looks draw`, problems.length === before, problems.slice(before).join(" | "));
  const beforeWeather = problems.length;
  for (const kind of ["rain", "snow", "fog", "cloudy", "clear"]) { await attempt(`hotdesk.office.setWeather({ kind: ${q(kind)}, intensity: 0.8 })`); await sleep(350); }
  check("rain, snow, fog and clouds draw", problems.length === beforeWeather, problems.slice(beforeWeather).join(" | "));

  // --- art styles: the same office, drawn another way -------------------------------------------------
  // A frame is drawn the way the page draws it and 64 points of it are read back, in the same
  // breath, so that nobody has moved in between.
  const beforeArt = problems.length;
  const art = await page(`import("/art/index.js").then((m) => ({ names: m.ART_NAMES, first: m.DEFAULT_ART }))`);
  const points = (draw) => `(() => {
    const o = hotdesk, gl = o.renderer.getContext(), scene = o.office.group.parent, px = new Uint8Array(4), seen = [];
    ${draw};
    for (let i = 0; i < 64; i++) {
      gl.readPixels(Math.floor(gl.drawingBufferWidth * (0.06 + 0.88 * (i % 8) / 7)), Math.floor(gl.drawingBufferHeight * (0.06 + 0.88 * Math.floor(i / 8) / 7)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      seen.push((px[0] << 16) | (px[1] << 8) | px[2]);
    }
    return seen;
  })()`;
  // Hotdesk opens in full light. "Plain" is the scene drawn straight to the screen, and has to stay exactly that.
  const near = (said, hex) => [1, 3, 5].every((k) => Math.abs(parseInt(said.slice(k, k + 2), 16) - parseInt(hex.slice(k, k + 2), 16)) <= 1);
  const lit = await page(`(() => { const drawn = ${points("o.painter.render(scene, o.camera)")}; return { art: hotdesk.art, colours: new Set(drawn).size, tint: hotdesk.painter.tint("#dfeaf1") }; })()`);
  await attempt(`hotdesk.setArt("plain")`);
  await sleep(250);
  const asBuilt = await page(`(() => { const direct = ${points("o.renderer.render(scene, o.camera)")}, painted = ${points("o.painter.render(scene, o.camera)")}; return { same: direct.join() === painted.join(), colours: new Set(direct).size, tint: hotdesk.painter.tint("#dfeaf1"), points: direct }; })()`);
  check(`Hotdesk opens in full light (${art.first}), which leaves an empty sky the colour it is; "plain" is the scene straight to the screen, point for point`,
    lit.art === art.first && lit.colours >= 8 && near(lit.tint, "#dfeaf1") && asBuilt.same && asBuilt.colours >= 8 && asBuilt.tint === "#dfeaf1",
    q({ lit, plain: { ...asBuilt, points: undefined } }));
  // The drawings: a picture of their own, and an empty sky stays a sky (a style paints over the scene, not over the weather).
  const poor = [], drawings = art.names.filter((n) => n !== art.first && n !== "plain");
  for (const name of drawings) {
    await attempt(`hotdesk.setArt(${q(name)})`);
    await sleep(250);
    const drawn = await page(points("o.painter.render(scene, o.camera)")).catch((err) => { problems.push(err.message); return []; });
    const own = drawn.filter((c, i) => c !== asBuilt.points[i]).length, colours = new Set(drawn).size;
    if (colours < 3 || own < 16) poor.push(`${name}: ${colours} colours, ${own} of 64 points its own`);
    const said = await page(`hotdesk.painter.tint("#dfeaf1")`);
    if (!/^#[0-9a-f]{6}$/.test(said) || said === "#000000") poor.push(`${name}: an empty sky comes out as ${said}`);
  }
  check(`the styles are ${art.names.join(", ")}; ${drawings.join(", ")} draws a picture of its own and says what it makes of an empty sky`,
    art.names.join() === "lit,plain,comic" && poor.length === 0 && problems.length === beforeArt, [...poor, ...problems.slice(beforeArt)].join(" | "));
  const last = art.names.at(-1);
  await page(`document.activeElement?.blur?.()`);
  await key("g", "KeyG", 71, "g");
  await sleep(300);
  const wrapped = await page(`({ art: hotdesk.art, kept: localStorage.getItem("hotdesk.drawn") })`);
  check("G goes on to the next style, round to the first, and the browser remembers it", (await page(`hotdesk.art`)) === art.first && wrapped.kept === art.first, `after ${last}: ${q(wrapped)}`);
  const share = await page(`hotdesk.painter.motion`);
  check("a moving view is drawn at a share of its size: more than nothing, and no more than all of it", share > 0 && share <= 1, share);

  // The time of day by hand: T goes through the moments of the sun over the place, Shift+T is the real time again.
  const hour = () => page(`({ time: hotdesk.hud.on.state().time, day: Number(hotdesk.sky.day.toFixed(2)), clock: document.getElementById("clock").textContent })`);
  const hours = [];
  for (const shift of [0, 0, 8]) {
    await key(shift ? "T" : "t", "KeyT", 84, shift ? "T" : "t", shift);
    await sleep(200);
    hours.push(await hour());
  }
  check("T pretends it is day and then dusk, the clock says that it is pretended, and Shift+T is the real time again",
    hours[0].time === "day" && hours[0].day > 0.9 && hours[0].clock.endsWith("(test)") && hours[1].time === "dusk" && hours[1].day > 0.2 && hours[1].day < 0.8
    && hours[2].time === null && /^\d\d:\d\d$/.test(hours[2].clock), q(hours));
  await attempt(`hotdesk.run("time", "11:00")`); // as the check opens the office, for what follows

  // ⇧⌘P is the picker's field as the command palette, as in Herdr: everything Hotdesk can do,
  // by name, and Enter does what is chosen.
  await key("p", "KeyP", 80, undefined, 12);
  const listed = await until(() => page(`!document.getElementById("picker").hidden && document.getElementById("picker-text").value === ">" && document.activeElement?.id === "picker-text"
    && { commands: document.querySelectorAll("#picker .row.command").length, others: document.querySelectorAll("#picker .row:not(.command)").length }`), 2000);
  check("⇧⌘P opens the palette: what Hotdesk can do, each a row, and nobody's name among them", listed?.commands >= 20 && listed.others === 0, q(listed));
  for (const ch of last) await key(ch, "", 0, ch);
  const chosen = await until(() => page(`document.getElementById("picker-text").value === ${q(`>${last}`)} && document.querySelector("#picker .row.command.at b")?.textContent`), 2000);
  await key("Enter", "Enter", 13, "\r");
  check(`"${last}" typed there finds the style of that name, and Enter draws the office in it`, new RegExp(last, "i").test(chosen ?? "") && (await until(() => page(`hotdesk.art === ${q(last)} && document.getElementById("picker").hidden`), 3000)), `${chosen}, drawn in ${await page(`hotdesk.art`)}`);
  await attempt(`hotdesk.setArt(${q(art.first)})`); // as Hotdesk opens, for what follows

  // --- places: the office moves, the people stay ----------------------------------------------------
  const feedNow = JSON.parse((await ask("GET", "/api/state")).text);
  const placeIds = await page(`hotdesk.places.map((p) => p.id)`);
  check("the feed has invented weather for every place, and the first place's is still `weather`",
    placeIds.length >= 2 && placeIds.every((id) => feedNow.weathers?.[id]?.invented === true && Number.isFinite(feedNow.weathers[id].temp)) && q(feedNow.weather) === q(feedNow.weathers[placeIds[0]]), q(feedNow.weathers));
  const home = await page(`hotdesk.place.id`), away = placeIds.find((id) => id !== home);
  const cast = `JSON.stringify([...hotdesk.people.people.values()].filter((p) => !p.leaving).map((p) => [p.id, p.name, p.seed, p.fig.look]).sort())`;
  const deskIds = `JSON.stringify(hotdesk.office.desks.map((d) => d.id))`;
  /**
   * Whoever is in the office now, was in the cast `before` (as `cast` gave it), and is not who they
   * were. The demo's helpers come and go by themselves every few seconds: what must hold is that
   * whoever was there before and is there now has the name, the face and the look they had.
   */
  const changedSince = (before) => page(`(() => { const before = new Map(${before}.map((row) => [row[0], JSON.stringify(row)])); return ${cast.replace("JSON.stringify(", "(")}.map((row) => JSON.stringify(row)).filter((row) => before.has(JSON.parse(row)[0]) && before.get(JSON.parse(row)[0]) !== row); })()`);
  /** What is wrong with the place the office is in, as a list: empty when it is sound. */
  const sound = `(() => {
    const o = hotdesk.office, wrong = [], from = o.spots.lifts[0]?.wait;
    if (!from) wrong.push("no lift");
    if (!o.desks.some((d) => d.bookable)) wrong.push("no desk to book");
    if (new Set(o.desks.map((d) => d.id)).size !== o.desks.length) wrong.push("a desk id twice");
    if (new Set(o.posters).size !== o.posters.length) wrong.push("a poster twice: " + o.posters);
    if (!hotdesk.people.rooms.length) wrong.push("nowhere to meet");
    for (const key of ["done", "leaving", "remote"]) if (typeof o.phrases?.[key] !== "string") wrong.push("no phrase " + key); // the place's, or the plain one (at midday nothing is said without the place's)
    const far = from ? o.seats.filter((s) => !o.nav.path(from, s.access)).map((s) => s.id) : [];
    if (far.length) wrong.push("cannot be walked to from the lift: " + far.slice(0, 6));
    for (const [kind, list] of Object.entries(o.spots)) if (kind !== "lifts") for (const s of list ?? []) if (from && !o.nav.path(from, s)) wrong.push("spot out of reach: " + kind);
    return wrong;
  })()`;
  const homeWrong = await page(sound);
  check(`${home} is sound: desks, lifts, posters, words, every seat and spot within reach of a lift`, homeWrong.length === 0, q(homeWrong));
  // What is wrong with its plan, in words (web/office/audit.js): furniture in walls or in each other,
  // posters across doors and corners, rooms and doors that lead nowhere. A sound plan gives nothing.
  const audited = `import("/office/audit.js").then((m) => m.audit(hotdesk.place, hotdesk.office))`;
  const homeFaults = await page(audited);
  check(`${home}'s plan has no fault: nothing stands in a wall, hangs across a door or leads nowhere`, Array.isArray(homeFaults) && homeFaults.length === 0, q(homeFaults));

  // Someone's card is open and being typed into when the office moves: it must stay that way.
  const traveller = await page(`hotdesk.listing().find((s) => s.kind === "person" && !s.person.leaving && !s.person.hidden)?.id ?? null`);
  await page(`hotdesk.select(${q(traveller)})`);
  await until(() => page(`Boolean(document.getElementById("card-term").terminal) && document.activeElement?.classList.contains("term-keys")`), 5000);
  const was = { cast: await page(cast), desks: await page(deskIds), myDesk: await page(`localStorage.getItem("hotdesk.myDesk")`) };
  await page(`window.cardWas = document.getElementById("card-term").terminal`);
  // A menu that is open when the office moves is about what is no longer there: it closes,
  // and the keyboard is back in the terminal it was taken from.
  await key("k", "KeyK", 75, undefined, 4);
  const menuBefore = await menuNow();
  const there = await page(`hotdesk.travel(${q(away)}, { journey: false }).then((p) => p.id)`);
  await sleep(600);
  check("a menu that is open when the office moves closes, and the keyboard is back in the terminal it was taken from",
    menuBefore?.keys === "menu" && menuBefore.selected === traveller && (await menuNow()) === null && (await page(`hotdesk.hud.typing`)), q(menuBefore));
  check(`the office moves to another place (${away}) without a reload, and the browser remembers it`,
    there === away && (await page(`hotdesk.place.id === ${q(away)} && hotdesk.office.place.id === ${q(away)} && localStorage.getItem("hotdesk.place") === ${q(away)}`)));
  const moved = await changedSince(was.cast);
  check("the same people are there, with their names, faces and looks", moved.length === 0 && (await page(`hotdesk.people.people.size`)) > 0, `${q(moved)}\n        before: ${was.cast}`);
  check("whoever was selected still is, in the same terminal, with the keyboard in it",
    await page(`hotdesk.selected === ${q(traveller)} && document.getElementById("card-term").terminal === window.cardWas && document.activeElement?.classList.contains("term-keys")`));
  check("the desks are that place's own, and everybody on the floor has one",
    (await page(deskIds)) !== was.desks && (await page(`[...hotdesk.people.people.values()].filter((p) => !p.remote && !p.visitor && !p.leaving).every((p) => p.desk)`)));
  const awayWrong = await page(sound);
  check(`${away} is sound too`, awayWrong.length === 0, q(awayWrong));
  const awayFaults = await page(audited);
  check(`${away}'s plan has no fault either`, Array.isArray(awayFaults) && awayFaults.length === 0, q(awayFaults));
  const awayLeaf = await page(leafy);
  check(`nor does a tree in a tub stand so near a pane in ${away} that its leaves come through, and one of the two places has such trees`, awayLeaf.near.length === 0 && inLeaf.trees + awayLeaf.trees > 0, q(awayLeaf));
  const bar = await page(`(() => {
    const place = hotdesk.place, text = document.querySelector("#top .place").textContent;
    return { title: document.getElementById("place-title").textContent === place.title, there: Intl.DateTimeFormat().resolvedOptions().timeZone === place.zone || /there/.test(text), text };
  })()`);
  check("the top bar names the place, and says its time of day when that is not the computer's", bar.title && bar.there, bar.text);
  check("what people say is that place's", await page(`import("/ui/words.js").then((m) => m.say("done") === hotdesk.place.phrases.done && m.say("done") !== ${q(await page(`import("/places/${home}/place.js").then((m) => m.default.phrases.done)`))})`));
  await sleep(1200);
  check("its sky and weather draw without an error", problems.length === 0, [...new Set(problems)].join(" | "));

  // The switch in the top bar, and ⌘P: both offer the way back.
  await click(await middle("#place-open"));
  const offered = await until(() => page(`!document.getElementById("places").hidden && document.getElementById("places").textContent`), 2000);
  check("the switch lists the places", offered && (await page(`hotdesk.places.every((p) => document.getElementById("places").textContent.includes(p.title))`)), offered);
  await key("Escape", "Escape", 27);
  await until(() => page(`document.getElementById("places").hidden`), 2000);
  await key("p", "KeyP", 80, undefined, 4);
  for (const ch of "fly") await key(ch, "", 0, ch);
  const flyRow = await until(() => page(`[...document.querySelectorAll("#picker .row")].map((n) => n.textContent).find((t) => /Fly to/.test(t)) ?? null`), 2000);
  check("⌘P offers the journey", flyRow, await page(`document.getElementById("picker").textContent.slice(0, 200)`));

  // The way back is a flight, taken from the picker: aboard for a few seconds, then out of the lifts.
  await key("Enter", "Enter", 13, "\r");
  // (The flight is made, and its programs made ready, before it is seen: a machine that draws without a graphics card takes seconds over that.)
  const aloft = await until(() => page(`Boolean(hotdesk.flight) && !document.getElementById("journey").hidden && document.getElementById("journey-route").textContent`), 20_000, 100);
  check("Enter there starts a flight, with the route on a plate", aloft && aloft.includes("→"), `${aloft}, place ${await page(`hotdesk.place.id`)}`);
  check("and the card is still open in the air", await page(`hotdesk.selected === ${q(traveller)} && document.getElementById("card-term").terminal === window.cardWas`));
  const landed = await until(() => page(`!hotdesk.flight && hotdesk.place.id === ${q(home)} && hotdesk.journey && JSON.stringify(hotdesk.journey)`), 12_000, 100);
  check(`it lands in ${home}`, landed, `${await page(`hotdesk.place.id`)} ${await page(`JSON.stringify(hotdesk.journey)`)}`);
  const luggage = await page(`(() => {
    const floor = [...hotdesk.people.people.values()].filter((p) => !p.remote && !p.hidden);
    return { floor: floor.length, cases: floor.filter((p) => p.fig.carry === "suitcase").length, other: floor.filter((p) => !["suitcase", "folder"].includes(p.fig.carry)).map((p) => p.name), mine: hotdesk.people.me.fig.carry };
  })()`);
  check("everybody comes out of the lifts with a suitcase, and yours stands by your desk", luggage.cases > 0 && luggage.other.length === 0 && luggage.mine === "suitcase", q(luggage));
  check("the desks are the first place's again, and the desk you had there is still yours",
    (await page(deskIds)) === was.desks && (await page(`localStorage.getItem("hotdesk.myDesk")`)) === was.myDesk, `${await page(`localStorage.getItem("hotdesk.myDesk")`)} was ${was.myDesk}`);
  const changed = await changedSince(was.cast);
  check("and everybody who made both journeys is who they were", changed.length === 0, `${q(changed)}\n        before: ${was.cast}`);
  const settled = await until(() => page(`[...hotdesk.people.people.values()].every((p) => p.car == null) && hotdesk.office.spots.lifts.every((l, i) => hotdesk.office.liftDoorOpen(i) === 0)`), 40_000, 500);
  check("they all leave the cars, and every lift door shuts behind them", settled, await page(`JSON.stringify([...hotdesk.people.people.values()].filter((p) => p.car != null).map((p) => p.name))`));

  // Nothing of a place stays behind: two more round trips, and the graphics card holds what it held.
  // The programs the graphics card has made are another matter: the painter keeps every one, so
  // that no journey has them made anew (each is known by a number that is never given twice).
  const held = `(({ geometries, textures }) => ({ geometries, textures, programs: hotdesk.renderer.info.programs.map((p) => p.id + " " + p.type) }))(hotdesk.renderer.info.memory)`;
  const trip = async () => { await page(`hotdesk.travel(${q(away)}, { journey: false }).then(() => hotdesk.travel(${q(home)}, { journey: false })).then(() => true)`); await sleep(700); return page(held); };
  const once = await trip(), twice = await trip();
  check("travelling there and back leaves nothing behind on the graphics card", Math.abs(twice.geometries - once.geometries) <= 5 && Math.abs(twice.textures - once.textures) <= 5, `${q({ ...once, programs: once.programs.length })} then ${q({ ...twice, programs: twice.programs.length })}`);
  const thrown = once.programs.filter((program) => !twice.programs.includes(program)), anew = twice.programs.filter((program) => !once.programs.includes(program));
  check("and throws away none of the programs the graphics card had made", once.programs.length > 20 && thrown.length === 0, `${thrown.length} of ${once.programs.length} are gone: ${thrown.join(", ")}`);
  check("nor does a journey to a place the office has been in make one anew", anew.length === 0, `the second journey there and back made ${anew.length} anew: ${anew.join(", ")}`);
  await page(`hotdesk.select(null)`);

  // What the lifts did through all of this, frame by frame: a hire, two newcomers, people sent
  // home, the demo's helpers coming and going, and everybody coming up after the flight.
  const rides = await page(`liftWatch`);
  check("at no frame was a lift door open on a car that was not there", rides.frames > 300 && rides.open.length === 0, `${rides.frames} frames, ${q(rides.open)}`);
  const seenArriving = rides.came.filter((c) => !(c.y < -2.5));
  check("and everybody who came into sight in a lift car did so a storey down", rides.came.length > 3 && seenArriving.length === 0, `${rides.came.length} came, ${q(seenArriving)}`);

  /**
   * What a group and two idle people do in the place the page is in, with a cast of the check's
   * own: the page's feed is closed and it is told who is in, so that nothing hangs on what the
   * demo's people happen to be doing, and each cast is found in an office built afresh.
   *
   *   a group   somebody with eight of Claude Code's built-in sub-agents, then a ninth:
   *             `nine` and `ten` are the rooms each of them is kept a seat in, `seats` how
   *             many seats every meeting room has, `ways` how far each is on foot from the
   *             host's desk, `booths` the rooms that are phone booths
   *   a game    two with nothing to do are asked to play (`people.play()`, in `play`), and
   *             their way to the table is gone through at ten frames to the second of the
   *             office's own time, a minute of it at most (`walked`, seconds): `playing` is
   *             each one's pose, whether a hand holds something and where they are said to
   *             be, `says` the place's words for that. Then the first gets work, and two
   *             frames on `called` says their pose, how many games are on, whether a hand
   *             still holds anything and whether what was held lies where it lay.
   *   a door    the first car of a core is a storey down when Hotdesk opens, and nobody
   *             here needs a lift: its door is asked for, and `door` says which lift, where
   *             its car was then (`from`, 1 is a storey down) and when the door stood open
   *             (`car`, 0 is here), and at how many frames on the way the door was open at
   *             all with the car further off than the last fifth of its run (`early`).
   */
  const ownCast = () => page(`(async () => {
    const said = await new Promise((done) => { const feed = new EventSource("/events"); feed.onmessage = (ev) => { feed.close(); done(JSON.parse(ev.data)); }; });
    const tell = hotdesk.feed.onmessage, here = hotdesk.place.id, remembered = localStorage.getItem("hotdesk.place");
    hotdesk.feed.close();
    const cast = (agents) => tell({ data: JSON.stringify({ ...said, agents }) });
    const afresh = () => hotdesk.travel(here, { journey: false, again: true });
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const [host, ...others] = said.agents.filter((a) => a.person && !a.parent && !a.machine).map((a) => ({ ...a, subs: [], note: null }));

    const group = (n) => cast([{ ...host, state: "working", subs: Array.from({ length: n }, (unused, k) => ({ id: "check" + k, type: "general-purpose", desc: "helper " + (k + 1) })) }, ...others]);
    const rooms = () => [...hotdesk.people.people.values()].filter((p) => !p.leaving && (p.id === host.id || p.agent.parent === host.id)).map((p) => p.meetSeat?.room ?? null);
    group(8);
    await afresh();
    for (let i = 0; i < 120 && !(rooms().length === 9 && rooms().every(Boolean)); i++) await frame();
    const nine = rooms();
    group(9);
    for (let i = 0; i < 120 && !(rooms().length === 10 && rooms().every(Boolean)); i++) await frame();
    const result = { nine, ten: rooms(), seats: Object.fromEntries(hotdesk.people.rooms.map((room) => [room, hotdesk.people.tables.get(room).length])), ways: Object.fromEntries(hotdesk.people.rooms.map((room) => [room, Math.round(hotdesk.people.wayToRoom(room, host.id) * 10) / 10])), booths: hotdesk.office.seats.filter((s) => s.role === "booth").map((s) => s.room) };

    const idle = (states) => cast([host, others[0]].map((a, k) => ({ ...a, state: states[k] })));
    idle(["idle", "idle"]);
    await afresh();
    const people = hotdesk.people, players = [host, others[0]].map((a) => people.people.get(a.id)), games = hotdesk.office.games ?? [];
    Object.assign(result, { games: games.length, play: people.play() });
    if (result.play) {
      let t = performance.now() / 1000, steps = 0;
      const step = () => people.update(0.1, people.clock + 100, (t += 0.1));
      for (; steps < 600 && !players.every((p) => p.fig.pose === "play" && p.fig.held); steps++) step();
      result.walked = steps / 10;
      result.playing = players.map((p) => ({ pose: p.fig.pose, holds: Boolean(p.fig.held), where: people.whereabouts(p) }));
      result.says = hotdesk.place.phrases.away?.game ?? null;
      idle(["working", "idle"]);
      step();
      step();
      result.called = {
        pose: players[0].fig.pose, games: people.matches.size, holds: players.some((p) => p.fig.held),
        lies: games[0].held.every((thing) => thing && thing.parent === hotdesk.office.group && thing.position.distanceTo(thing.userData.lies.position) < 1e-6),
      };
    }
    const o = hotdesk.office, lift = o.spots.lifts.findIndex((l, i) => o.liftCarAt(i) === 1);
    result.door = { lift, from: o.liftCarAt(lift), early: 0 };
    o.setLiftDoor(lift, true);
    for (let i = 0; i < 1200 && !(o.liftDoorOpen(lift) > 0.9); i++) {
      await frame();
      if (o.liftDoorOpen(lift) > 0 && o.liftCarAt(lift) > 0.2) result.door.early++;
    }
    Object.assign(result.door, { open: o.liftDoorOpen(lift), car: o.liftCarAt(lift) });
    o.setLiftDoor(lift, false);
    if (remembered === null) localStorage.removeItem("hotdesk.place"); else localStorage.setItem("hotdesk.place", remembered); // the journeys were the check's
    return result;
  })()`);
  /** Whether the room each of a group is kept a seat in is one room, no phone booth, and the nearest to their host's desk that seats them all (`ways`, in metres on foot). */
  const together = (rooms, { seats, ways, booths }) => new Set(rooms).size === 1 && rooms[0] !== null && !booths.includes(rooms[0])
    && ways[rooms[0]] === Math.min(...Object.keys(seats).filter((room) => seats[room] >= rooms.length).map((room) => ways[room]));

  // The address can say where the office is for one page load; a place there is not, is the first one.
  await send("Page.navigate", { url: `${BASE}/?time=11:00&place=${away}` });
  check(`?place=${away} opens there, without the browser remembering it`,
    (await until(() => page(`window.hotdesk?.people?.people?.size > 0 && hotdesk.place.id === ${q(away)}`), 15_000)) && (await page(`localStorage.getItem("hotdesk.place") === ${q(home)}`)));
  const abroad = await ownCast();
  check(`in ${away}, a group of nine is kept seats in one room, the nearest that seats them all, and when a tenth joins all ten are`,
    abroad.nine.length === 9 && abroad.ten.length === 10 && together(abroad.nine, abroad) && together(abroad.ten, abroad), q(abroad));
  /** What is held of a place's games: where there is one, two set off for it and play; where there is none, nobody sets off. */
  const played = (where, cast) => {
    if (!cast.games) return check(`${where} has nothing to play at, and nobody sets off for a game there`, cast.play === false, q({ games: cast.games, play: cast.play }));
    check(`${where} has something for two to play at: two with nothing to do set off for it together, and within a minute each is at their end with what is played with in hand, and is said to be playing`,
      cast.play === true && cast.playing?.every((p) => p.pose === "play" && p.holds && p.where === cast.says) && typeof cast.says === "string", q({ ...cast, nine: undefined, ten: undefined, seats: undefined }));
    check("whoever of the two gets work runs off at once: the game is over, and what they held lies where it lay",
      cast.called?.pose === "run" && cast.called.games === 0 && cast.called.holds === false && cast.called.lies === true, q(cast.called));
  };
  played(away, abroad);
  check(`a lift door asked for in ${away} while its car is a storey down opens when the car has come up, and at no frame before`, abroad.door.from === 1 && abroad.door.open > 0.9 && abroad.door.car === 0 && abroad.door.early === 0, q(abroad.door));
  const quiet = problems.length;
  await send("Page.navigate", { url: `${BASE}/?time=11:00&place=nowhere` });
  const fallback = await until(() => page(`window.hotdesk?.people?.people?.size > 0 && { id: hotdesk.place.id, said: document.getElementById("fatal").hidden ? "" : document.getElementById("fatal").textContent }`), 15_000);
  check("a place there is not, is the first one, with the reason on the page", fallback?.id === placeIds[0] && /nowhere/.test(fallback.said), q(fallback));
  problems.length = quiet; // that it could not be opened is said on the page, and may be said in the console too
  const atHome = await ownCast();
  check(`in ${home}, a group of nine is kept seats in one room, the nearest that seats them all, and when a tenth joins all ten are`,
    atHome.nine.length === 9 && atHome.ten.length === 10 && together(atHome.nine, atHome) && together(atHome.ten, atHome), q(atHome));
  played(home, atHome);
  check("one of the two places has something to play at", abroad.games + atHome.games > 0, q([abroad.games, atHome.games]));
  check(`a lift door asked for in ${home} while its car is a storey down opens when the car has come up, and at no frame before`, atHome.door.from === 1 && atHome.door.open > 0.9 && atHome.door.car === 0 && atHome.door.early === 0, q(atHome.door));

  // The parts: checks kept in files of their own (see the top of this file), Hotdesk's and then each add-on's.
  const parts = fileURLToPath(new URL("./parts/", import.meta.url));
  const open = async (query = "") => {
    await send("Page.navigate", { url: `${BASE}/?time=11:00${query}` });
    return until(() => page("window.hotdesk?.people?.people?.size > 0"), 15_000);
  };
  const partFiles = [...(existsSync(parts) ? readdirSync(parts).filter((f) => f.endsWith(".mjs")).sort().map((f) => join(parts, f)) : []), ...ADDONS.checks];
  const partsRead = [], budgets = {};
  for (const file of partFiles) {
    const name = file.startsWith(parts) ? file.slice(parts.length) : file.slice(ROOT.length);
    try {
      const module = await import(pathToFileURL(file).href);
      Object.assign(budgets, module.budget);
      partsRead.push([name, module.default]);
    } catch (err) {
      check(`${name} can be read`, false, err.stack ?? String(err));
    }
  }
  for (const [name, part] of partsRead) {
    if (typeof part !== "function") continue; // a file of budgets only
    const there = await open();
    if (!there) { check(`${name}: Hotdesk's page opens for it`, false, problems.join(" | ")); continue; }
    try {
      await part({ check, until, sleep, q, page, post, ask, send, click, middle, key, open, BASE, places: placeIds, budgets, problems });
    } catch (err) {
      check(`${name} ran to its end`, false, err.stack ?? String(err));
    }
  }

  await send("Page.navigate", { url: `${BASE}/journey.html` });
  const route = await until(() => page(`window.journey?.flight?.caption?.title ?? null`), 8000);
  check("the journey's own page loads, with a flight to look at", route && route.includes("→"), route);

  await send("Page.navigate", { url: `${BASE}/lineup.html` });
  check("the line-up page loads", await until(() => page(`Boolean(window.lineup)`), 8000));
  check("and its cast is named, each drawn to fit the name", await until(() => page(`document.querySelectorAll(".who").length === 24 && lineup.stands.every((stand) => stand.cast.every((w) => w.fig.name === w.name))`), 3000), await page(`document.querySelectorAll(".who").length`));
  await sleep(500);
  // Held still while whoever sits at each stand's desk types (?pose=type&t=1): the elbows bend
  // in the seated poses, and where the arms are long enough the hands are on the keyboard,
  // which lies on the stand's desk from 0.295 to 0.425 m along and 0.21 m to either side of
  // the chair, 0.754 m up. A hand is at the end of a forearm, `m.hand - m.elbow` from the elbow.
  await send("Page.navigate", { url: `${BASE}/lineup.html?pose=type&t=1` });
  const typists = await until(() => page(`window.lineup?.stands.every((stand) => stand.cast[3].fig.pose === "type" && stand.cast[3].fig.j.sit === 1) && import("/people/looks.js").then(({ LOOKS }) => lineup.stands.map((stand) => {
    const fig = stand.cast[3].fig, Point = fig.root.position.constructor;
    stand.group.updateWorldMatrix(true, true);
    const hands = [fig.foreL, fig.foreR].map((fore) => stand.group.worldToLocal(fore.localToWorld(new Point(0, fig.m.elbow - fig.m.hand, 0))));
    return {
      look: LOOKS[stand.name].title, elbows: [fig.j.eL, fig.j.eR].map((bend) => +bend.toFixed(2)),
      onKeys: hands.every((hand) => hand.x > 0.275 && hand.x < 0.445 && Math.abs(hand.z + 0.75) < 0.23 && hand.y > 0.72 && hand.y < 0.82),
      sizes: stand.cast.map((who) => [Boolean(who.visitor), who.fig.size]),
    };
  }))`), 8000);
  check("whoever sits and types has bent elbows, in every look", typists?.length === looks.length && typists.every((w) => w.elbows.every((bend) => bend < -0.1)), q(typists?.map((w) => [w.look, w.elbows])));
  const reach = ["Blocks", "Rounded", "Paper cut"];
  check(`and both hands on the keyboard in the looks whose arms reach it (${reach.join(", ")})`, typists && reach.every((look) => typists.find((w) => w.look === look)?.onKeys), q(typists?.map((w) => [w.look, w.onKeys])));
  check("the helper of every stand is four fifths of the others' size", typists?.every((w) => w.sizes.every(([helper, size]) => size === (helper ? 0.8 : 1)) && w.sizes.some(([helper]) => helper)), q(typists?.map((w) => w.sizes)));
  check("nothing threw and nothing was logged as an error along the way", problems.length === 0, [...new Set(problems)].join(" | "));
  check("the server logged no error", serverErrors.trim() === "", serverErrors);
  ws.close();
} catch (err) {
  check("the check ran to its end", false, err.stack ?? err.message);
} finally {
  tidy();
}
console.log(failed ? `\n${failed} failed` : "\nall held");
process.exit(failed ? 1 : 0);
