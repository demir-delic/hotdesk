// node tools/check/wkpage.mjs <script.js> [arguments…]
//
// What page.mjs is for Chrome, for the system's WebKit: Safari's engine, without touching
// Safari. What a frame costs there is not what it costs in
// Chrome, so the scripts that measure (cost.mjs, motion.mjs, walk.mjs, load.mjs) are run
// through this as well:
//
//   SIZE=1728x1117 node tools/check/wkpage.mjs tools/check/cost.mjs
//   RATE=screen node tools/check/wkpage.mjs tools/check/motion.mjs     asked for a frame at every refresh of the
//                              screen (120 a second on a laptop with a fast one), as Safari is on such a screen: WebKit asks sixty times otherwise,
//                              and says "rate: the screen's" when it took the switch
//
// The page is in a window of a helper's own that is never on a screen (wkpage.swift, built
// into /tmp the first time and whenever its source is newer; it needs the Swift that comes
// with Xcode's command line tools). The window has the screen's pixels to the point (two on
// most laptops), whatever a script asks for. Every run is a new WebKit with an empty store, and it is
// gone when the script returns: nothing has to be started or stopped.
//
// The script's default export is `async (page, args) => result`, as for page.mjs, and `page` has:
//
//   engine                     "webkit" (page.mjs says "chrome")
//   nav(url, settle ms)        open a page and wait
//   first(source)              a script every page opened from now on runs before anything of its own
//   eval(expression)           evaluate in the page (promises are awaited); throws what it throws
//   shot(file)                 a PNG of the 3D canvas alone, after one frame drawn for it (WebKit's
//                              own snapshot of a view leaves a 3D canvas out); `snap(file)` is that snapshot
//   size(width, height)        in points
//   middle(selector)   lookAt(planX, planY, distance, azimuth°, polar°)   wait(ms)   logs
//
// There are no clicks and no keys here: what needs them is checked in Chrome.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

if (!process.argv[2]) {
  console.error("usage: node tools/check/wkpage.mjs <script.js> [arguments…]");
  process.exit(2);
}
const source = join(dirname(fileURLToPath(import.meta.url)), "wkpage.swift"), tool = "/tmp/hotdesk-wkpage";
if (!existsSync(tool) || statSync(source).mtimeMs > statSync(tool).mtimeMs) {
  const built = spawnSync("swiftc", ["-O", "-o", `${tool}.${process.pid}`, source], { encoding: "utf8" });
  if (built.status !== 0) {
    console.error(`could not build ${source} (is swiftc there?)\n${built.stderr}`);
    process.exit(2);
  }
  spawnSync("mv", ["-f", `${tool}.${process.pid}`, tool]); // in one step: another run may be starting the old one this moment
}

const host = spawn(tool, [], { stdio: ["pipe", "pipe", "inherit"] });
const pending = new Map(), logs = [];
let nextId = 1;
createInterface({ input: host.stdout }).on("line", (line) => {
  let said;
  try { said = JSON.parse(line); } catch { return; }
  if (said.log) { logs.push(said.log); return; }
  const waiting = pending.get(said.id);
  pending.delete(said.id);
  if (said.ok) waiting?.done(said.value);
  else waiting?.fail(new Error(said.error));
});
host.on("exit", () => { for (const { fail } of pending.values()) fail(new Error("the WebKit helper has gone")); });
const send = (op, rest = {}) => new Promise((done, fail) => { const id = nextId++; pending.set(id, { done, fail }); host.stdin.write(`${JSON.stringify({ id, op, ...rest })}\n`); });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const no = (what) => () => { throw new Error(`${what} cannot be done in WebKit from here: use page.mjs, which drives Chrome`); };

const page = {
  engine: "webkit", send, wait, logs,
  async nav(url, settle = 3000) { await send("nav", { url }); await wait(settle); },
  first(js) { return send("first", { js }); },
  async eval(expression) {
    const value = await send("eval", { js: expression });
    return value === null || value === undefined ? undefined : JSON.parse(value);
  },
  /** The 3D canvas as the page draws it, after one frame drawn for the purpose. */
  async shot(file) {
    const data = await page.eval(`(() => { const o = window.hotdesk, canvas = o?.renderer.domElement ?? document.querySelector("canvas"); if (o) o.painter.render(o.sky.scene, o.camera); return canvas.toDataURL("image/png"); })()`);
    writeFileSync(file, Buffer.from(data.slice(data.indexOf(",") + 1), "base64"));
    return file;
  },
  /** The view as WebKit snapshots it: the page without its 3D canvas. */
  async snap(file) { await send("snap", { file: resolve(file) }); return file; },
  async size(width, height) { return send("size", { width, height }); },
  move: no("Moving the pointer"), click: no("A click"), key: no("A key"), type: no("Typing"),
  middle(selector) {
    return page.eval(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n || !n.getClientRects().length) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  },
  /** Looks at a point of the floor plan (in its pixels) from `distance` metres, turned and tilted as given. */
  async lookAt(planX, planY, distance = 20, azimuth = 20, polar = 45) {
    await page.eval(`(() => {
      const o = window.hotdesk, a = ${azimuth} * Math.PI / 180, p = ${polar} * Math.PI / 180, d = ${distance};
      const at = o.office.at(${planX}, ${planY}); // the plan of whichever place the office is in
      if (o.following) o.follow();
      o.controls.target.set(at.x, 0, at.z);
      o.camera.position.set(at.x + d * Math.sin(p) * Math.sin(a), d * Math.cos(p), at.z + d * Math.sin(p) * Math.cos(a));
      o.controls.update();
    })()`);
    await wait(900);
  },
};

let code = 0;
try {
  const mod = await import(pathToFileURL(resolve(process.argv[2])).href);
  const out = await mod.default(page, process.argv.slice(3));
  if (out !== undefined) console.log(typeof out === "string" ? out : JSON.stringify(out, null, 1));
} catch (err) {
  console.error(err.stack ?? err.message);
  code = 1;
} finally {
  if (logs.length) console.log(`--- the page logged ---\n${[...new Set(logs)].join("\n")}`);
  host.stdin.end();
  host.kill();
}
process.exit(code);
