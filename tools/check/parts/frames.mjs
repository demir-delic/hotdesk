// The log of how the frames came (web/art/frames.js, server/features/frames.js, tools/frames.mjs):
// the page counts its frames and tells the server, the demo's server keeps the last report and
// writes no file, and the tool that reads the files makes rows of a report.
import { print, summarise } from "../../frames.mjs";

export default async function frames({ check, until, sleep, page, post, ask }) {
  const before = JSON.parse((await ask("GET", "/api/frames")).text);
  check("the demo's server writes no frames down", before.file === null, JSON.stringify(before).slice(0, 200));

  // a second of the view turning, then of standing still (which is "walk" while somebody walks or a car drives in sight); then the page is told to send what it counted
  await page(`(async () => { const next = () => new Promise(requestAnimationFrame); for (const until = performance.now() + 1000; performance.now() < until;) { hotdesk.orbit(0.004, 0); await next(); } })()`);
  await sleep(1000);
  await page("hotdesk.frames.flush()");
  const told = await until(async () => { const now = JSON.parse((await ask("GET", "/api/frames")).text); return now.kept > before.kept && now; }, 4000, 100);
  const buckets = told?.last?.buckets ?? [], modes = new Set(buckets.map((b) => b.mode));
  const sane = (b) => b.frames > 0 && b.late >= 0 && b.late <= b.frames && b.wait > 0 && b.wait < 2000 && b.pulse > 0 && b.work >= 0 && b.hardest >= b.work && typeof b.place === "string" && typeof b.art === "string" && /^\d+x\d+$/.test(b.px) && b.scale > 0 && b.scale <= 1;
  check("the page tells the server how its frames came: while the view turned and while it stood, each with the place, the style and the canvas' size",
    modes.has("view") && (modes.has("still") || modes.has("walk")) && buckets.every(sane) && typeof told.last.engine === "string", JSON.stringify(told?.last ?? told).slice(0, 600));

  check("frames with nothing in them are a 400", (await post("/api/frames", { buckets: [] })).status === 400);
  check("and frames told from another site are refused", (await post("/api/frames", { buckets: [{ mode: "view", frames: 1 }] }, "http://evil.example")).status === 403);

  // the tool: two reports, one of them from a browser nobody sat at
  const report = (auto, late) => ({ at: Date.UTC(2026, 11, 8, 12), engine: "webkit", ...(auto ? { auto } : {}), buckets: [
    { mode: "view", scale: 0.75, place: "here", art: "lit", dark: false, weather: "clear", card: false, px: "3456x2234", frames: 600, late, missed: late * 2, wait: 16.7, pulse: 16.7, longest: 120, work: 4, hardest: 9, secs: 10, after: { sky: 1 } },
    { mode: "still", scale: 1, place: "here", art: "lit", dark: false, weather: "clear", card: false, px: "3456x2234", frames: 300, late: 0, missed: 0, wait: 33.3, pulse: 16.7, longest: 34, work: 3, hardest: 5, secs: 10, after: {} },
  ], stalls: late ? [{ at: Date.UTC(2026, 11, 8, 12), ms: 120, work: 9, mode: "view", place: "here", art: "lit" }] : [] });
  const sum = summarise([report(false, 30), report(true, 600)]), view = sum.rows.find((r) => r.key.includes("view")), still = sum.rows.find((r) => r.key.includes("still"));
  check("the tool that reads them says of each kind of view how many frames came late, and leaves out a browser nobody sat at",
    sum.rows.length === 2 && view?.frames === 600 && view.late === 5 && view.missed === 100 && view.due === 16.7 && still?.late === 0 && still.due === 33.4 && sum.stalls.length === 1
      && summarise([report(false, 30), report(true, 600)], { all: true }).rows.find((r) => r.key.includes("view")).frames === 1200 && /sky 1/.test(print(sum)) && /Stalls/.test(print(sum)),
    JSON.stringify(sum).slice(0, 600));
}
