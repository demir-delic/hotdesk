// node tools/check/page.mjs <script.js> [arguments…]
//
// Runs a script against a page in a headless Chrome that is already running, for looking at the
// office while working on it: stills, state, clicks and keys. `npm run check` is the fixed smoke
// check; this is the tool for everything else.
//
//   CHROME_PORT   the debugging port of the Chrome to drive (default 9228). Start one with
//                 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
//                   --remote-debugging-port=9228 --user-data-dir=/tmp/hotdesk-chrome-<name> about:blank
//                 and stop it by matching that user-data-dir, never by name alone.
//
// The script's default export is `async (page, args) => result`; what it returns is printed,
// and so is whatever the page logged as an error meanwhile. `page` has:
//
//   engine                     "chrome" (wkpage.mjs, the same for the system's WebKit, says "webkit")
//   nav(url, settle ms)        open a page and wait
//   first(source)              a script every page opened from now on runs before anything of its own
//   eval(expression)           evaluate in the page (promises are awaited); throws what it throws
//   shot(file, clip?)          a PNG of the window, or of { x, y, width, height }
//   size(width, height, mobile?, scale?)
//   click(x, y)   move(x, y)   key(key, { code, vk, text, modifiers })   type(text)
//   middle(selector)           the middle of an element, or null when it is not shown
//   lookAt(planX, planY, distance, azimuth°, polar°)   put the office's camera somewhere, in plan pixels
//   wait(ms)   send(method, params)   logs
//
// Hotdesk's page itself offers `window.hotdesk` (people, office, camera, controls, select, follow,
// listing, …) and the switches ?time=HH:MM ?date= ?view=floor ?look= ?weather= .
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PORT = Number(process.env.CHROME_PORT ?? 9228);
if (!process.argv[2]) {
  console.error("usage: node tools/check/page.mjs <script.js> [arguments…]");
  process.exit(2);
}
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json().catch(() => null);
if (!list) {
  console.error(`no Chrome is listening on port ${PORT}: start one first (see the top of this file)`);
  process.exit(2);
}
const target = list.find((t) => t.type === "page") ?? (await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json());
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
let nextId = 1;
const pending = new Map();
const logs = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { done, fail } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) fail(new Error(msg.error.message));
    else done(msg.result);
  } else if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) {
    logs.push(`[${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
  } else if (msg.method === "Runtime.exceptionThrown") {
    logs.push(`[exception] ${msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text}`);
  }
};
const send = (method, params = {}) => new Promise((done, fail) => { const id = nextId++; pending.set(id, { done, fail }); ws.send(JSON.stringify({ id, method, params })); });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setFocusEmulationEnabled", { enabled: true }); // the page behaves as the window in front

const page = {
  engine: "chrome", send, wait, logs,
  async nav(url, settle = 3000) { await send("Page.navigate", { url }); await wait(settle); },
  /** A script every page opened from now on runs before anything of its own; it takes the place of the one before, and "" is none. */
  async first(source) {
    if (page.firstId) await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: page.firstId });
    page.firstId = source ? (await send("Page.addScriptToEvaluateOnNewDocument", { source })).identifier : null;
  },
  async eval(expression) {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  },
  async shot(file, clip = null) {
    const r = await send("Page.captureScreenshot", { format: "png", ...(clip && { clip: { ...clip, scale: 1 } }) });
    writeFileSync(file, Buffer.from(r.data, "base64"));
    return file;
  },
  async size(width, height, mobile = false, scale = 1) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  },
  async move(x, y) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); },
  async click(x, y) {
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await wait(250);
  },
  async key(key, { code = "", vk = 0, text, modifiers = 0 } = {}) {
    const base = { key, code, windowsVirtualKeyCode: vk, modifiers, text };
    await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  },
  async type(text) { for (const ch of text) await page.key(ch, { text: ch }); },
  middle(selector) {
    return page.eval(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n || !n.getClientRects().length) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  },
  /** Looks at a point of the floor plan (in its pixels) from `distance` metres, turned and tilted as given. */
  async lookAt(planX, planY, distance = 20, azimuth = 20, polar = 45) {
    await page.eval(`(async () => {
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
  ws.close();
}
process.exit(code);
