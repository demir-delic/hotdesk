// Hotdesk's local server: serves the page, streams agent state to it, relays live
// terminals, and carries the few things the page may ask of Herdr.
//
//   npm run dev     live agents from herdr-core
//   npm run demo    made-up agents (no Herdr needed)
//
// Listens on 127.0.0.1 only.
//
// Most of what the page can ask for lives in server/features/*.js. Every file there is loaded
// at start and has a default export `install(ctx)`; `ctx` is described where it is built below.
import { execFile } from "node:child_process";
import { createReadStream, existsSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ADDONS, addonMounts, pageScript, pageStyles } from "./addons.js"; // before whatever reads web/places/index.js
import { Core, findBin, toAgent } from "./core.js";
import { DemoCore } from "./demo.js";
import { choices, presses } from "./prompt.js";
import { serveTerminals } from "./term.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT ?? 4477);
const DEMO = process.argv.includes("--demo");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".wasm": "application/wasm", ".woff2": "font/woff2", ".mjs": "text/javascript; charset=utf-8", ".jpg": "image/jpeg",
  ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".map": "application/json",
};
// URL prefix -> folder, the first that fits. An add-on's places are served where Hotdesk's
// own are, and whatever else it brings under /extras/<name>/ (server/addons.js).
const MOUNTS = [
  ["/vendor/three/", join(ROOT, "node_modules", "three")],
  ...addonMounts(),
  ["/", join(ROOT, "web")],
];
// The mark on the browser's tab is an add-on's logo, or Hotdesk's own; browsers ask for
// /favicon.ico by themselves. /assets/logo.png is there only when an add-on brought one.
const SINGLE_FILES = { "/favicon.ico": ADDONS.logo ?? join(ROOT, "web", "favicon.svg"), ...(ADDONS.logo && { "/assets/logo.png": ADDONS.logo }) };

// --- state ------------------------------------------------------------------------
let raw = []; // what the core last said: terminal records, or the demo's ready-made agents
let agents = [];
let coreNote = DEMO ? "demo" : "connecting";
const clients = new Set();
const enrichers = []; // (agent, raw record) => fields to add
const extras = new Map(); // key -> () => value, for top-level facts in the snapshot (the weather)
const watchers = []; // (agents, previous) => void, after every change

function snapshot() {
  const body = { type: "agents", agents, core: coreNote, demo: DEMO };
  for (const [key, get] of extras) body[key] = get();
  return JSON.stringify(body);
}
function broadcast() {
  const data = `data: ${snapshot()}\n\n`;
  for (const res of clients) res.write(data);
}
/** Works the agents out afresh from what the core last said, and tells every page. */
function publish() {
  const previous = agents;
  agents = raw.map((record) => {
    const agent = DEMO ? { ...record } : toAgent(record);
    for (const enrich of enrichers) {
      try {
        Object.assign(agent, enrich(agent, record));
      } catch (err) {
        console.error(`enrich: ${err.message}`);
      }
    }
    return agent;
  });
  broadcast();
  for (const watch of watchers) {
    try {
      watch(agents, previous);
    } catch (err) {
      console.error(`watch: ${err.message}`);
    }
  }
}
let publishTimer = null;
function changed() {
  publishTimer ??= setTimeout(() => {
    publishTimer = null;
    publish();
  }, 20);
}

const core = DEMO ? new DemoCore() : new Core();
if (DEMO) {
  core.on("agents", (list) => {
    raw = list;
    publish();
  });
} else {
  core.on("terminals", (terminals) => {
    raw = terminals;
    coreNote = "up";
    publish();
  });
  core.on("down", (reason) => {
    coreNote = `down: ${reason}`;
    console.error(`herdr-core: ${reason}`);
    broadcast();
  });
  core.on("warning", (msg) => console.error(`herdr-core: ${msg}`));
}

// --- http -------------------------------------------------------------------------
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

/**
 * The request body as bytes; rejects when it is larger than `limit`. It rejects at once, and
 * what is still on its way is read and dropped: cutting the connection under an upload would
 * take the answer with it (the page would see a network error instead of the 413).
 */
function readBytes(req, limit = 64_000) {
  return new Promise((done, fail) => {
    let chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      if (chunks === null) return;
      size += chunk.length;
      if (size > limit) {
        chunks = null;
        fail(Object.assign(new Error("That is more than this takes."), { status: 413 }));
      } else chunks.push(chunk);
    });
    req.on("end", () => chunks && done(Buffer.concat(chunks)));
    req.on("error", fail);
  });
}
/** The request body as a JSON object ({} when there is none); anything else is a 400. */
async function readBody(req, limit) {
  const body = (await readBytes(req, limit)).toString();
  let value = {};
  try {
    if (body) value = JSON.parse(body);
  } catch {
    value = null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Object.assign(new Error("invalid JSON"), { status: 400 });
  return value;
}

const run = (bin, args) =>
  new Promise((done, fail) => {
    execFile(bin, args, { timeout: 8000 }, (err, stdout, stderr) => (err ? fail(new Error(stderr.trim() || err.message)) : done(stdout)));
  });

const known = (id) => typeof id === "string" && agents.some((a) => a.id === id);
const agentOf = (id) => (typeof id === "string" ? agents.find((a) => a.id === id) : undefined);
/** A terminal's screen as text. Never with history: see notes/herdr.md, `terminal.read`. */
const screen = async (id) => (DEMO ? core.read(id) : (await core.request("terminal.read", { terminal: id, lines: 0 })).text);

const routes = new Map(); // "POST /api/answer" -> { handler, open }
/**
 * What a feature in server/features/ gets to work with.
 *
 *   route("POST /api/x", async (req, res, url) => …, { open })
 *       `open` lets a caller without an Origin header in (a local program such as a Claude Code
 *       hook). A browser page from another site always sends one and is still refused.
 *   enrich((agent, record) => fields)   fields to add to an agent each time the list is worked
 *       out; `record` is herdr-core's terminal record (in the demo, the demo's own agent).
 *       Must be quick and synchronous: keep what takes time in a cache and call changed().
 *   extra(key, () => value)             a top-level fact in what the page receives
 *   watch((agents, previous) => …)      after every change to the list
 *   changed()                           something a feature keeps has changed: tell the pages
 */
const ctx = {
  DEMO, ROOT, PORT, core, json, readBody, readBytes, run, known, agentOf, screen, changed,
  agents: () => agents,
  route: (key, handler, { open = false } = {}) => routes.set(key, { handler, open }),
  enrich: (fn) => enrichers.push(fn),
  extra: (key, get) => extras.set(key, get),
  watch: (fn) => watchers.push(fn),
};

ctx.route("GET /api/state", (req, res) => json(res, 200, JSON.parse(snapshot())));

// What the add-ons bring, as every page asks for it before anything else of its own runs.
const text = (res, type, body) => {
  res.writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  res.end(body);
};
ctx.route("GET /addons.js", (req, res) => text(res, "text/javascript", pageScript()));
ctx.route("GET /addons.css", (req, res) => text(res, "text/css", pageStyles()));

// Give the answer of one of the choices on a waiting agent's screen. The page says which choice
// it showed; the screen is read again here and a key only pressed if it still says so. A list
// without numbers (the trust dialog) is answered with the arrow keys and Enter: the cursor is
// moved first, and Enter only pressed once the screen shows the cursor on that choice.
const LANDS = [0, 50, 150, 400, 800]; // ms between looks at the screen after the cursor was moved
ctx.route("POST /api/answer", async (req, res) => {
  const { id, key, expect } = await readBody(req);
  const agent = agentOf(id);
  if (!agent) return json(res, 404, { error: "no such terminal" });
  if (agent.state !== "blocked") return json(res, 409, { error: "They are no longer waiting for an answer." });
  const changed = () => {
    core.emit("look", id); // features/choices.js reads the screen again, so that the buttons say what is there now
    return json(res, 409, { error: "The question on their screen has changed. Look again." });
  };
  const press = presses(key);
  const offered = async (as) => choices(await screen(id)).some((c) => c.key === as && c.label === expect);
  if (!press || !(await offered(key))) return changed();
  if (DEMO) core.answer(id, key);
  else {
    const type = (keys) => core.request("terminal.keys", { terminal: id, keys }, 30_000);
    if (press.move.length) {
      await type(press.move);
      let there = false;
      for (const ms of LANDS) {
        await new Promise((done) => setTimeout(done, ms));
        if ((there = await offered("↵"))) break; // "↵" is the key of the choice the cursor is on
      }
      if (!there) return changed(); // the cursor is not on it: Enter would answer something else
    }
    await type([press.confirm]);
  }
  core.emit("look", id); // the next question may follow at once, under the same status
  return json(res, 200, { ok: true });
});

// Record that a person has looked at a finished turn (Herdr's herdr.seen label), which is
// what turns "finished" back into idle, here and in Herdr. Only ever raises it.
ctx.route("POST /api/seen", async (req, res) => {
  const { id, turn } = await readBody(req);
  const agent = agentOf(id);
  if (!agent) return json(res, 404, { error: "no such terminal" });
  if (!Number.isInteger(turn) || turn < 0 || turn > agent.turn) return json(res, 400, { error: "no such turn" });
  if (agent.seen !== null && agent.seen >= turn) return json(res, 200, { ok: true, already: true });
  if (DEMO) core.seen(id, turn);
  else await core.request("terminal.label", { terminal: id, labels: { "herdr.seen": String(turn) } });
  return json(res, 200, { ok: true });
});

ctx.route("POST /api/focus", async (req, res) => {
  const { id } = await readBody(req);
  if (!known(id)) return json(res, 404, { error: "no such terminal" });
  if (DEMO) return json(res, 200, { ok: true, demo: true });
  const app = findBin("herdr-app");
  if (!app) return json(res, 500, { error: "herdr-app was not found" });
  await run(app, ["do", "agent.focus", "--terminal", id]);
  // Bring the Herdr window forward; it is fine if this fails (not on macOS, app elsewhere).
  const bundle = join(homedir(), "Applications", "Herdr.app");
  if (process.platform === "darwin") await run("open", existsSync(bundle) ? [bundle] : ["-a", "Herdr"]).catch(() => {});
  return json(res, 200, { ok: true });
});

const featureDir = join(ROOT, "server", "features");
for (const file of existsSync(featureDir) ? readdirSync(featureDir).filter((f) => f.endsWith(".js")).sort() : []) {
  try {
    const feature = await import(pathToFileURL(join(featureDir, file)).href);
    await feature.default(ctx);
  } catch (err) {
    console.error(`features/${file} did not load: ${err.stack ?? err.message}`); // the rest of Hotdesk still works
  }
}
core.start();

function serveFile(res, file) {
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("not found");
  }
  res.writeHead(200, {
    "content-type": MIME[extname(file)] ?? "application/octet-stream",
    "cache-control": file.includes(`${sep}node_modules${sep}`) ? "max-age=86400" : "no-store",
  });
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

// Only answer requests addressed to this machine by name, and only let this page change
// anything: keeps other sites in the browser from poking at the terminals.
const hostOk = (req) => req.headers.host === `127.0.0.1:${PORT}` || req.headers.host === `localhost:${PORT}`;
const ownPage = (req) => req.headers.origin === `http://${req.headers.host}`;

const server = createServer(async (req, res) => {
  // For the browser: nothing here is for another site to embed, frame or guess the type of.
  // A GET needs no Origin (the page's own scripts and images send none), so this is what keeps
  // another site's <script src> or <img src> from being handed an answer.
  res.setHeader("cross-origin-resource-policy", "same-origin");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  if (!hostOk(req)) {
    res.writeHead(421);
    return res.end();
  }
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = routes.get(`${req.method} ${url.pathname}`);
  if (req.method !== "GET" && !ownPage(req) && !(route?.open && req.headers.origin === undefined)) {
    res.writeHead(403);
    return res.end();
  }

  try {
    if (url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(`data: ${snapshot()}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (route) return await route.handler(req, res, url);
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "not found" });
    if (SINGLE_FILES[url.pathname]) return serveFile(res, SINGLE_FILES[url.pathname]);

    let path;
    try {
      path = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    } catch {
      res.writeHead(400);
      return res.end();
    }
    if (path.includes("/.")) { // no dot-files (web/.DS_Store), and nothing with ".." in it
      res.writeHead(404);
      return res.end();
    }
    for (const [prefix, dir] of MOUNTS) {
      if (!path.startsWith(prefix)) continue;
      const file = normalize(join(dir, path.slice(prefix.length)));
      if (file !== dir && !file.startsWith(dir + sep)) break; // path escaped its folder
      return serveFile(res, file);
    }
    res.writeHead(404);
    res.end();
  } catch (err) {
    if (!res.headersSent) json(res, err.status ?? 500, { error: err.message });
    else res.end();
  }
});

// A WebSocket handshake carries an Origin too, and a page from another site could otherwise
// open one: the same two checks as above.
serveTerminals(server, { core, known, allowed: (req) => hostOk(req) && ownPage(req) });

setInterval(() => {
  for (const res of clients) res.write(": keep-alive\n\n");
}, 15_000).unref();

// A slip in one feature (a promise nobody waited for, a throw in a timer) is logged, not fatal:
// under `node --watch-path` a server that has died stays dead until a file changes.
process.on("unhandledRejection", (err) => console.error(`unhandled: ${err?.stack ?? err}`));
process.on("uncaughtException", (err) => console.error(`uncaught: ${err?.stack ?? err}`));
server.on("error", (err) => {
  console.error(err.code === "EADDRINUSE" ? `Port ${PORT} is taken: is Hotdesk already running? (PORT=… picks another)` : `server: ${err.message}`);
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Hotdesk open at http://127.0.0.1:${PORT}${DEMO ? "  (demo agents)" : ""}`);
});
