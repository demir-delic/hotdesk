// The first seconds of the office: when what is there after the page is opened, what the first
// picture waits for, and stills of the canvas at fixed moments. Until the first frame has been
// drawn the canvas is empty and the page shows its backdrop: that is the "blue screen".
//
//   node tools/check/wkpage.mjs tools/check/load.mjs [folder for stills] [query]     the system's WebKit, Safari's engine
//   node tools/check/page.mjs tools/check/load.mjs [folder for stills] [query]       Chrome
//
//   HOTDESK_PORT   the demo server to open (default 4478)
//   SIZE          the window in points, as 1728x1117 (default 1440x900), at two pixels to the point
//   LOADS         how many times the page is opened (default 3): the first may find the graphics card's
//                 programs unmade, later ones find them kept by the system
//   STILLS        the moments of the stills, ms after the page was asked for (default 250,500,750,1000,1500,2000,3000,5000)
//   COLD=1        every opening as the very first is: the system is kept from handing back programs it made
//                 on an earlier visit (after a change to how the office is drawn, the first opening after it is such a one)
//
// `query` is the rest of the address (default "time=11:00&weather=clear"; "art=plain" for that style).
//
// Every time is in ms from the moment the browser began to open the page:
//
//   page       the page's own HTML and style are read (the backdrop and the bars can show)
//   fetched    the last of Hotdesk's scripts has arrived
//   context    main.js has begun: three.js is read and the canvas has its context
//   built      main.js has run to its end: the place is loaded and built, the light is set
//   drawing    the first frame begins
//   drawn      its drawing has been handed to the graphics card (the page's own work is over)
//   shown      the card has finished it: the first full picture is there
//   frame 2    the second frame is finished too, and what that one waited for
//
// and what the page waited for inside the graphics calls until then, by call: making a program
// ready shows as `getProgramParameter` or as the first call after it that needs an answer.
// The stills are taken in a second opening of the page, in which the canvas is made to keep its
// picture so that it can be read at any moment (that costs a little, so it is not the one timed);
// a still is taken as soon after its moment as the page answers, and says when that was.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Runs in the page before anything of its own: notes when things happen and how long every
// graphics call keeps the page waiting. __KEEP__ is replaced by whether the canvas keeps its
// picture, __COLD__ by whether every program is to be new to the graphics card.
const WATCH = `(() => {
  const L = (window.__load = { marks: {}, gl: {}, long: [], draws: 0, programs: 0, frames: [], keep: __KEEP__ });
  const mark = (name) => { if (!(name in L.marks)) L.marks[name] = performance.now(); };
  addEventListener("DOMContentLoaded", () => mark("page"));
  let hotdesk;
  Object.defineProperty(window, "hotdesk", { configurable: true, get: () => hotdesk, set: (value) => { hotdesk = value; mark("built"); } });
  const DRAWS = new Set(["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]);
  const wrap = (proto) => {
    for (const name of Object.getOwnPropertyNames(proto)) {
      const own = Object.getOwnPropertyDescriptor(proto, name);
      if (typeof own.value !== "function" || name === "constructor") continue;
      const call = own.value, draws = DRAWS.has(name), links = name === "linkProgram";
      proto[name] = function (...args) {
        const t0 = performance.now();
        const out = call.apply(this, args);
        const took = performance.now() - t0, tally = (L.gl[name] ??= { calls: 0, ms: 0 });
        tally.calls++;
        tally.ms += took;
        if (took >= 8) L.long.push({ call: name, at: Math.round(t0), ms: Math.round(took) });
        if (draws) L.draws++;
        if (links) L.programs++;
        return out;
      };
    }
  };
  if (window.WebGL2RenderingContext) wrap(WebGL2RenderingContext.prototype);
  // COLD: every shader is given a term of its own that changes nothing one could see (a
  // millionth of the depth, a ten-millionth of the red), so that no program is one the system
  // has kept from an earlier visit: the graphics card has to make each of them anew.
  if (__COLD__ && window.WebGL2RenderingContext) {
    const P = WebGL2RenderingContext.prototype, create = P.createShader, source = P.shaderSource, kinds = new WeakMap(), salt = 1 + Math.floor(Math.random() * 9000);
    P.createShader = function (kind) { const shader = create.call(this, kind); if (shader) kinds.set(shader, kind); return shader; };
    P.shaderSource = function (shader, text) {
      const end = text.lastIndexOf("}"), vertex = kinds.get(shader) === this.VERTEX_SHADER;
      const out = /pc_fragColor/.test(text) ? "pc_fragColor" : /gl_FragColor/.test(text) ? "gl_FragColor" : "";
      const term = vertex ? "gl_Position.z += " + (salt * 1e-10).toExponential(4) + " * gl_Position.w;" : out ? out + ".x += " + (salt * 1e-11).toExponential(4) + ";" : "";
      return source.call(this, shader, end > 0 && term ? text.slice(0, end) + "\\n" + term + "\\n}" + text.slice(end + 1) : text);
    };
  }
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, options) {
    if (kind === "webgl2") mark("context");
    const gl = getContext.call(this, kind, L.keep && kind === "webgl2" ? { ...options, preserveDrawingBuffer: true } : options);
    if (kind === "webgl2" && gl) { L.canvas = this; L.context = gl; }
    return gl;
  };
  // A frame is a callback that draws. After each of the first few, the card is asked for one
  // pixel, which it can only give when it has finished: that is when the picture is there.
  const raf = window.requestAnimationFrame.bind(window), px = new Uint8Array(4);
  window.requestAnimationFrame = (callback) => raf((ts) => {
    const before = L.draws, programs = L.programs, t0 = performance.now();
    callback(ts);
    if (L.draws === before || L.frames.length >= 3) return;
    const drawn = performance.now(), gl = L.context;
    if (!L.keep) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    L.frames.push({ drawing: t0, drawn, shown: performance.now(), draws: L.draws - before, programs: L.programs - programs, before: programs });
  });
  // The canvas as it is at this moment, a quarter of its size each way, as a PNG.
  L.still = () => {
    const from = L.canvas, at = performance.now();
    if (!from) return { at, data: null };
    const small = document.createElement("canvas");
    small.width = Math.round(from.width / 4);
    small.height = Math.round(from.height / 4);
    const pen = small.getContext("2d");
    pen.fillStyle = getComputedStyle(document.body).backgroundColor; // what shows through a canvas nothing has been drawn on
    pen.fillRect(0, 0, small.width, small.height);
    pen.drawImage(from, 0, 0, small.width, small.height);
    return { at, data: small.toDataURL("image/png"), backdrop: pen.fillStyle };
  };
})();`;

const REPORT = `(() => {
  const L = window.__load, scripts = performance.getEntriesByType("resource").filter((r) => /\\.js(\\?|$)/.test(r.name));
  const first = scripts.filter((r) => r.responseEnd < (L.marks.built ?? 1e9));
  return {
    marks: { ...L.marks, fetched: Math.max(0, ...first.map((r) => r.responseEnd)) }, scripts: first.length, frames: L.frames, long: L.long,
    gl: Object.fromEntries(Object.entries(L.gl).filter(([, v]) => v.ms >= 3).sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => [k, { calls: v.calls, ms: Math.round(v.ms) }])),
    programs: L.programs, parallel: Boolean(L.context?.getExtension("KHR_parallel_shader_compile")), backdrop: getComputedStyle(document.body).backgroundColor,
  };
})()`;

export default async (page, [folder = "", query = "time=11:00&weather=clear"]) => {
  const [wide, high] = (process.env.SIZE ?? "1440x900").split("x").map(Number);
  await page.size(wide, high, false, 2);
  const url = `http://127.0.0.1:${process.env.HOTDESK_PORT ?? 4478}/?${query}`, loads = Number(process.env.LOADS ?? 3);
  const round = (v) => (v === undefined ? "" : String(Math.round(v)));
  const rows = [["load", "page", "fetched", "context", "built", "drawing", "drawn", "shown", "frame 2", "programs", "scripts"]];
  let last = null;
  const cold = process.env.COLD === "1", watch = (keep) => WATCH.replace("__KEEP__", String(keep)).replace("__COLD__", String(cold));
  await page.first(watch(false));
  for (let i = 0; i < loads; i++) {
    await page.nav("about:blank", 300);
    await page.nav(url, 0);
    for (let tries = 0; tries < 80; tries++) {
      await page.wait(250);
      if ((await page.eval("window.__load?.frames.length ?? 0")) >= 3) break;
    }
    const r = (last = await page.eval(REPORT)), [a, b] = r.frames;
    rows.push([String(i + 1), round(r.marks.page), round(r.marks.fetched), round(r.marks.context), round(r.marks.built), round(a?.drawing), round(a?.drawn), round(a?.shown), round(b?.shown), String(r.programs), String(r.scripts)]);
  }
  const width = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  console.log(rows.map((row) => row.map((cell, i) => cell.padStart(width[i])).join("  ")).join("\n"));
  console.log(`\nthe last of them: what the page waited for inside graphics calls, ms (calls)\n${Object.entries(last.gl).map(([name, v]) => `  ${name.padEnd(24)} ${String(v.ms).padStart(5)}  (${v.calls})`).join("\n")}`);
  if (last.long.length) console.log(`and the waits of 8 ms and more, in order\n${last.long.map((w) => `  at ${String(w.at).padStart(5)}  ${String(w.ms).padStart(5)} ms  ${w.call}`).join("\n")}`);
  console.log(`frames: ${last.frames.map((f, i) => `${i + 1}: ${f.draws} draws, ${f.programs} programs first used`).join("; ")}; programs made ready in parallel: ${last.parallel ? "the browser can" : "the browser cannot"}; the backdrop is ${last.backdrop}`);

  if (folder) {
    mkdirSync(folder, { recursive: true });
    const moments = (process.env.STILLS ?? "250,500,750,1000,1500,2000,3000,5000").split(",").map(Number), taken = [];
    await page.first(watch(true));
    await page.nav("about:blank", 300);
    const began = Date.now();
    await page.nav(url, 0);
    for (const moment of moments) {
      await page.wait(Math.max(0, began + moment - Date.now()));
      const still = await page.eval("window.__load ? window.__load.still() : null").catch(() => null);
      if (!still?.data) { taken.push(`${moment}: no canvas yet`); continue; }
      const file = join(resolve(folder), `load-${page.engine}-${String(moment).padStart(4, "0")}.png`);
      writeFileSync(file, Buffer.from(still.data.slice(still.data.indexOf(",") + 1), "base64"));
      taken.push(`${moment}: ${file} (taken at ${Math.round(still.at)})`);
    }
    console.log(`stills, by the moment asked for\n  ${taken.join("\n  ")}`);
  }
  await page.first("");
  return page.logs.length ? { logs: page.logs } : `ms after the page was opened, at ${wide * 2} x ${high * 2} in ${page.engine === "webkit" ? "WebKit" : "Chrome"}${cold ? ", with every program new to the card" : ""}`;
};
