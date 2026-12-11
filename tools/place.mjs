// npm run place -- <id> [out.png]
//
// For whoever is drawing a place (web/places/README.md): opens it on the demo and says what
// is wrong with it, in words, and leaves two pictures of the floor from above.
//
//   - whether it opens at all, and what the page threw or logged if not
//   - the plan's faults (web/office/audit.js): furniture in a wall or in each other, something
//     hung across a door, a room or a door that leads nowhere, floor that ends in nothing, a
//     lift whose door, car, shaft and place to wait do not agree
//   - every seat and standing spot that cannot be walked to from the lift
//   - what it has: desks, seats, rooms to meet in, and what its grounds are built of
//   - a picture of the whole floor from straight above, north at the top, as the plan is drawn,
//     and the same with the plan written over it: a grid in the plan's own numbers, every
//     room's id, where people stand (SPOTS) and each lift's door, car and place to wait
//
// It starts a demo server and a headless Chrome of its own and stops both again, and touches
// no server that is already running (its own ports: 4492 and 9242; PLACE_PORT and
// PLACE_CHROME_PORT change them, CHROME says where the browser is). The pictures go to out.png
// and out-plan.png, or to the system's folder for temporary files as hotdesk-<id>.png and
// hotdesk-<id>-plan.png.
//
// A place has to be in web/places/index.js, or in an add-on (notes/addons.md), to be opened.
// Ends with 0 when nothing is wrong.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PLACE_PORT ?? 4492);
const CHROME_PORT = Number(process.env.PLACE_CHROME_PORT ?? 9242);
const BROWSERS = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean);

const [id, out = join(tmpdir(), `hotdesk-${id}.png`)] = process.argv.slice(2);
if (!id) {
  console.error("usage: npm run place -- <id> [out.png]     (the id of a place in web/places/index.js or in an add-on)");
  process.exit(2);
}
const browser = BROWSERS.find((path) => existsSync(path));
if (!browser) {
  console.error("No Chrome was found. Say where one is: CHROME=/path/to/chrome npm run place -- " + id);
  process.exit(2);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(probe, ms = 5000, step = 200) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) {
    const found = await probe().catch(() => null);
    if (found) return found;
  }
  return null;
}

const profile = mkdtempSync(join(tmpdir(), "hotdesk-place-"));
const server = spawn(process.execPath, ["server/main.js", "--demo"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ["ignore", "ignore", "pipe"] });
let serverSaid = "";
server.stderr.on("data", (chunk) => (serverSaid += chunk));
const chrome = spawn(browser, ["--headless=new", `--remote-debugging-port=${CHROME_PORT}`, `--user-data-dir=${profile}`, "--window-size=1440,900", "about:blank"], { stdio: "ignore" });
function tidy() {
  server.kill();
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still be letting go of it */ }
}
process.on("SIGINT", () => { tidy(); process.exit(130); });

const IN_THE_PAGE = `(async () => {
  const o = hotdesk.office, from = o.spots.lifts[0]?.wait, far = [];
  const lost = new Map(); // what cannot be walked to, and how many of each
  const count = (what) => lost.set(what, (lost.get(what) ?? 0) + 1);
  for (const s of o.seats) if (!from || !o.nav.path(from, s.access)) count(s.role === "desk" ? "desk" + (s.room ? " in " + s.room : "") : s.role + " seat" + (s.room ? " in " + s.room : ""));
  for (const [kind, list] of Object.entries(o.spots)) if (kind !== "lifts") for (const s of list ?? []) if (!from || !o.nav.path(from, s)) count("spot of SPOTS." + kind);
  for (const [what, n] of lost) far.push(n + " " + what + (n > 1 && !what.startsWith("spot") ? " (" + n + " of them)" : ""));
  const { audit } = await import("/office/audit.js");
  let triangles = 0, meshes = 0;
  o.group.traverse((n) => { if (!n.isMesh || !n.userData.outdoors) return; const g = n.geometry; triangles += (g.index ? g.index.count : g.attributes.position.count) / 3; meshes++; });
  const people = [...hotdesk.people.people.values()].filter((p) => !p.remote && !p.visitor && !p.leaving);
  // the picture: the whole floor from straight above, north at the top, with nothing of the page over it
  const e = o.extent, cam = hotdesk.camera, half = Math.tan((cam.fov * Math.PI) / 360), tilt = 0.03;
  const up = 1.12 * Math.max(e.z / half, e.x / (half * cam.aspect));
  if (hotdesk.following) hotdesk.follow();
  hotdesk.controls.target.set(0, 0, 0);
  cam.position.set(0, up * Math.cos(tilt), up * Math.sin(tilt));
  hotdesk.controls.update();
  const bare = document.createElement("style");
  bare.textContent = "body > :not(canvas) { visibility: hidden !important; }";
  document.head.append(bare);
  return {
    faults: audit(hotdesk.place, o), far,
    has: { desks: o.desks.length, "desks to book": o.desks.filter((d) => d.bookable).length, seats: o.seats.length, "rooms to meet in": hotdesk.people.rooms.join(", ") || "none",
      "people in the demo": people.length, "of them without a desk": people.filter((p) => !p.desk).length, "triangles out of doors": Math.round(triangles), "meshes out of doors": meshes },
  };
})()`;

// The plan written over the picture: a canvas of its own over the page, drawn once the view has come to rest.
const OVER_IT = `(() => {
  const L = hotdesk.place.layout, cam = hotdesk.camera, V = cam.position.constructor;
  const sheet = document.createElement("canvas");
  sheet.width = innerWidth; sheet.height = innerHeight;
  sheet.style.cssText = "position:fixed;inset:0;z-index:99999;pointer-events:none";
  document.body.append(sheet);
  const g = sheet.getContext("2d");
  /** A point of the plan, in its own numbers, on the screen. */
  const to = (px, py) => { const v = new V((px - L.ORIGIN[0]) / L.PX_PER_M, 0.02, (py - L.ORIGIN[1]) / L.PX_PER_M).project(cam); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; };
  const line = (a, b, colour, width = 1, dash = []) => { g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash); g.beginPath(); g.moveTo(...to(...a)); g.lineTo(...to(...b)); g.stroke(); };
  const box = ([x0, y0, x1, y1], colour, width, dash) => { for (const [a, b] of [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]]) line(a, b, colour, width, dash); };
  const word = (text, [x, y], colour = "#111", back = "rgba(255,255,255,0.82)", size = 11) => {
    g.font = "600 " + size + "px -apple-system, Helvetica, Arial, sans-serif";
    const wide = g.measureText(text).width;
    g.fillStyle = back; g.fillRect(x - wide / 2 - 3, y - size / 2 - 2, wide + 6, size + 4);
    g.fillStyle = colour; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y + 0.5);
  };
  const dot = ([x, y], colour, r = 4) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.setLineDash([]); g.stroke(); };

  // the grid, in the plan's own numbers: about a dozen lines across
  const [W, H] = L.PLAN_SIZE, step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => W / s <= 14) ?? 1000;
  for (let x = 0; x <= W; x += step) { line([x, 0], [x, H], "rgba(20,40,90,0.28)"); word(String(x), to(x, 0), "#14285a", "rgba(255,255,255,0.7)", 10); }
  for (let y = 0; y <= H; y += step) { line([0, y], [W, y], "rgba(20,40,90,0.28)"); if (y) word(String(y), to(0, y), "#14285a", "rgba(255,255,255,0.7)", 10); }
  // the rooms: every rect now, the id on the largest once everything else is drawn
  for (const room of L.ROOMS ?? []) for (const r of room.rects) box(r, "rgba(200,30,90,0.75)", 1, [5, 4]);
  for (const zone of L.ZONES ?? []) { box(zone.rect, "rgba(120,60,200,0.7)", 1, [2, 3]); word(zone.id, to((zone.rect[0] + zone.rect[2]) / 2, zone.rect[1] + (zone.rect[3] - zone.rect[1]) * 0.25), "#fff", "rgba(110,60,190,0.85)", 11); }
  // where people stand, with the way they look
  const LOOKS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
  for (const [kind, spots] of Object.entries(L.SPOTS ?? {})) for (const [x, y, facing] of spots ?? []) {
    const [dx, dy] = LOOKS[facing] ?? [0, 0], far = 0.5 * L.PX_PER_M;
    line([x, y], [x + dx * far, y + dy * far], "#0a6", 2);
    dot(to(x, y), "#0a6");
    const [sx, sy] = to(x, y);
    word(kind, [sx, sy - 12], "#063", "rgba(255,255,255,0.8)", 10);
  }
  // the lifts: the door, the car, the place to wait
  for (const lift of L.LIFTS ?? []) {
    box(lift.car, "#e07000", 2);
    line(lift.door.slice(0, 2), lift.door.slice(2, 4), "#e00000", 4);
    dot(to(...lift.wait), "#e07000", 5);
    const [sx, sy] = to(...lift.wait);
    word("wait", [sx, sy - 13], "#803c00", "rgba(255,255,255,0.8)", 10);
  }
  for (const room of L.ROOMS ?? []) {
    const [x0, y0, x1, y1] = [...room.rects].sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
    word(room.id, to((x0 + x1) / 2, y0 + (y1 - y0) * 0.5), "#fff", "rgba(170,20,80,0.88)", 12);
  }
  g.setLineDash([]);
  word("grid: the plan's own numbers, every " + step + "   ·   dashed: rooms, with their ids   ·   green: SPOTS, and the way people look   ·   orange: a lift's car and place to wait, red its door", [innerWidth / 2, innerHeight - 14], "#111", "rgba(255,255,255,0.9)", 11);
})()`;

let wrong = 0;
const say = (line) => { wrong++; console.log("  - " + line); };
try {
  if (!(await until(() => fetch(`http://127.0.0.1:${PORT}/api/state`).then((r) => r.ok), 8000))) throw new Error(`the demo server did not start on port ${PORT}: ${serverSaid.trim() || "it said nothing"}`);
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${CHROME_PORT}/json/list`)).json()).find((t) => t.type === "page"), 10_000);
  if (!target) throw new Error(`no headless Chrome came up on port ${CHROME_PORT} (${browser})`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let nextId = 1;
  const pending = new Map(), problems = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === "Runtime.exceptionThrown") problems.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    else if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) problems.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  };
  const send = (method, params = {}) => new Promise((done) => { const n = nextId++; pending.set(n, (msg) => done(msg.result ?? {})); ws.send(JSON.stringify({ id: n, method, params })); });
  const page = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/?place=${encodeURIComponent(id)}&time=11:00&weather=clear&view=floor&journey=0` });
  const up = await until(() => page("window.hotdesk?.people?.people?.size > 0"), 15_000);
  const there = up ? await page("hotdesk.place.id") : null;

  console.log(`\n${id}`);
  if (there !== id) {
    say(up ? `it did not open: the office is in ${there} instead` : "the page did not come up");
    for (const line of new Set(problems)) console.log("      " + line.split("\n")[0]);
  } else {
    const r = await page(IN_THE_PAGE);
    for (const fault of r.faults) say(fault);
    for (const what of r.far) say(`Cannot be walked to from the lift: ${what}.`);
    for (const line of new Set(problems)) say("the page said: " + line.split("\n")[0]);
    if (!wrong) console.log("  nothing is wrong with it (looked at: what stands in a wall or in something else, what hangs on the walls,\n  every room and door, the edges of the floor, the lift, and that every seat and spot can be walked to)");
    console.log("");
    for (const [what, n] of Object.entries(r.has)) console.log(`  ${what}: ${n}`);
    await sleep(1500); // the view has settled
    const shot = await send("Page.captureScreenshot", { format: "png" });
    if (shot.data) { writeFileSync(resolve(out), Buffer.from(shot.data, "base64")); console.log(`\n  a picture of the floor: ${resolve(out)}`); }
    await page(OVER_IT);
    const plan = resolve(out.replace(/(\.png)?$/i, "-plan.png")), drawn = await send("Page.captureScreenshot", { format: "png" });
    if (drawn.data) { writeFileSync(plan, Buffer.from(drawn.data, "base64")); console.log(`  with the plan over it:  ${plan}`); }
  }
  ws.close();
} catch (err) {
  wrong++;
  console.error(err.message);
} finally {
  tidy();
}
process.exit(wrong ? 1 : 0);
