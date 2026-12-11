// How evenly the office is drawn while the camera moves: the time from one frame to the next
// in the running page, in every style, while the view turns for a few seconds. Where cost.mjs
// says what a frame costs, this says whether frames are missed: a stutter is a wait far longer
// than the others.
//
//   node tools/check/page.mjs tools/check/motion.mjs [place…]        (default: every place)
//   node tools/check/wkpage.mjs tools/check/motion.mjs [place…]      the same in the system's WebKit, Safari's engine
//
//   HOTDESK_PORT     the demo server to measure (default 4478)
//   SIZE            the window in points, as 1728x1117 (default 1440x900), at two pixels to the point
//   MOTION_SECONDS  how long the view turns in each style (default 6)
//   WHEN            "dark" for ten at night where the place is, when the lamps are lit (default: eleven in the morning)
//
// Per style: how often the browser asked for a frame, the usual wait from one asking to the
// next (the median), the wait only one in twenty exceeds, the longest, how many waits were
// longer than one and a half screen refreshes (an asking was left out); then the page's own
// count (web/art/beat.js, web/ui/meter.js): the screen's refresh as it measured it, the
// frames it drew and how many of them came late; and the share of the canvas' size each way
// that the scene was being drawn at by the end: the painter draws a moving view smaller when frames come late, and larger again
// when none does (painter.js, MOTION; Plain is always 1). A headless Chrome refreshes sixty
// times a second, so the usual wait is 16.7 ms when every frame is done in time. With
// RATE=screen in WebKit (wkpage.mjs) the browser asks at every refresh of a faster screen,
// and unevenly after every frame drawn: there only the page's own count says anything. The first
// second and a half after the style is switched is left out: that is the graphics card making
// ready, once. Anything else that draws on the same card at the same time (Hotdesk open
// in a browser does) shows here as missed frames, and as a smaller size.
const MEASURE = `(async (art, seconds) => {
  const o = hotdesk;
  o.setArt(art);
  if (o.following) o.follow();
  const next = () => new Promise((done) => requestAnimationFrame(done));
  for (const until = performance.now() + 1500; performance.now() < until;) { o.orbit(0.004, 0); await next(); } // the style's programs are made ready with the picture standing (main.js, setArt), then the first frames
  const waits = [], before = o.meter.read().since;
  let last = await next();
  for (const until = last + seconds * 1000; last < until;) {
    o.orbit(0.004, Math.sin(last / 700) * 0.0015);
    const now = await next();
    waits.push(now - last);
    last = now;
  }
  waits.sort((a, b) => a - b);
  const at = (share) => +waits[Math.min(waits.length - 1, Math.floor(waits.length * share))].toFixed(1);
  // A screen may refresh faster than sixty times a second, a loaded machine draws slower. (The usual wait, not the
  // shortest tenth: where the browser's clock ticks in whole ms and a late frame is followed by an early one, those are far too short.)
  const refresh = Math.min(at(0.5), 1000 / 60);
  const since = o.meter.read().since;
  return { asked: waits.length, usual: at(0.5), "1 in 20": at(0.95), longest: at(1), missed: waits.filter((w) => w > refresh * 1.5).length, refresh: +o.beat.period.toFixed(1), drawn: since.frames - before.frames, late: since.late - before.late, size: o.painter.scale?.(true) ?? 1 };
})`;

export default async (page, places) => {
  const [wide, high] = (process.env.SIZE ?? "1440x900").split("x").map(Number);
  await page.size(wide, high, false, 2);
  const port = process.env.HOTDESK_PORT ?? 4478, seconds = Number(process.env.MOTION_SECONDS ?? 6), rows = [];
  if (!places.length) {
    await page.nav(`http://127.0.0.1:${port}/?time=11:00&weather=clear`, 3000);
    places = await page.eval("hotdesk.places.map((p) => p.id)");
  }
  for (const place of places) {
    let time = "11:00";
    if (process.env.WHEN === "dark") { // the address takes the computer's time: find the hour that is night where the place is
      await page.nav(`http://127.0.0.1:${port}/?place=${place}&time=11:00&weather=clear`, 3500);
      const behind = await page.eval(`(() => { const zone = hotdesk.places.find((p) => p.id === ${JSON.stringify(place)})?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, at = (z) => new Date(new Date().toLocaleString("en-US", { timeZone: z })); return Math.round((at("Europe/Berlin") - at(zone)) / 3600000); })()`);
      time = `${String((22 + behind + 24) % 24).padStart(2, "0")}:00`;
    }
    await page.nav(`http://127.0.0.1:${port}/?place=${place}&time=${time}&weather=clear`, 9000); // past the moment the page makes the lamps' programs ready
    await page.eval("hotdesk.view('team', true)");
    await page.wait(800);
    for (const art of ["plain", "lit", "comic"]) rows.push({ place, style: art, ...(await page.eval(`${MEASURE}(${JSON.stringify(art)}, ${seconds})`)) });
  }
  const keys = Object.keys(rows[0]);
  const table = [keys, ...rows.map((r) => keys.map((k) => String(r[k])))];
  const width = keys.map((_, i) => Math.max(...table.map((row) => row[i].length)));
  console.log(table.map((row) => row.map((cell, i) => (i < 2 ? cell.padEnd(width[i]) : cell.padStart(width[i]))).join("  ")).join("\n"));
  return page.logs.length ? { logs: page.logs } : `ms from one frame to the next while the view turns${process.env.WHEN === "dark" ? " after dark" : ""}, at ${wide * 2} x ${high * 2}${page.engine === "webkit" ? " in WebKit" : ""}`;
};
