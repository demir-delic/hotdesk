// What a frame costs, in milliseconds, in every style: by day and after dark, looking at the
// team room, close to a desk, and at the whole floor with the grounds round it.
//
//   node tools/check/page.mjs tools/check/cost.mjs [place…]        (default: every place)
//   node tools/check/wkpage.mjs tools/check/cost.mjs [place…]      the same in the system's WebKit, Safari's engine
//
//   HOTDESK_PORT   the demo server to measure (default 4478)
//   SIZE          the window in points, as 1728x1117 (default 1440x900), at two pixels to the point
//   COST_PARTS=1  also what each part of the full light costs by itself (buffer, shade, glow)
//
// A frame is drawn and one pixel of it read back, which makes the browser wait for the graphics
// card; twenty in a row are timed, five times over, and the best average is the number. It is
// higher than a frame costs in the running page (nothing waits there) and it rises when
// anything else draws on the same card (Hotdesk open in a browser does), so compare
// numbers taken in the same minute, before and after a change, not with last week's.
// The window is 1440 x 900 at two pixels to the point unless SIZE says otherwise: 2880 x 1800,
// 5.2 million pixels. A 16-inch laptop's own is about 1728 x 1117, half as many again.
// "lit, moving" is the full light as it is drawn while the view moves, when a frame has a
// sixtieth of a second: the scene smaller each way, by the share under "moving at". That is
// the size the painter starts from for a canvas of this many pixels; in the running page it
// goes smaller when frames come late and larger again when none does (painter.js, MOTION).
const MEASURE = `(async (styles) => {
  const o = hotdesk, gl = o.renderer.getContext(), px = new Uint8Array(4), scene = o.sky.scene, out = {};
  const time = (moving = false) => {
    const go = () => { o.painter.render(scene, o.camera, { moving }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let i = 0; i < 8; i++) go();
    let best = 1e9;
    for (let round = 0; round < 5; round++) {
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) go();
      best = Math.min(best, (performance.now() - t0) / 20);
    }
    return +best.toFixed(1);
  };
  const { ART } = await import("/art/index.js");
  for (const name of styles) {
    o.painter.use(typeof name === "string" ? ART[name] : name[1]);
    out[typeof name === "string" ? name : name[0]] = time();
    if (name === "lit") { // as a view that moves is drawn: smaller (painter.js, MOTION)
      out["lit, moving"] = time(true);
      out["moving at"] = o.painter.scale(true);
    }
  }
  o.painter.use(null);
  o.painter.render(scene, o.camera);
  out.triangles = o.renderer.info.render.triangles;
  out.calls = o.renderer.info.render.calls;
  o.painter.use(ART[o.art]);
  return out;
})`;
const CLOSE = `(() => { const o = hotdesk, p = o.people.me.pos, d = 5.5, a = 0.7, t = 1.05; if (o.following) o.follow(); o.controls.target.set(p.x, 0.6, p.z); o.camera.position.set(p.x + d * Math.sin(t) * Math.sin(a), d * Math.cos(t), p.z + d * Math.sin(t) * Math.cos(a)); o.controls.update(); })()`;

export default async (page, places) => {
  const [wide, high] = (process.env.SIZE ?? "1440x900").split("x").map(Number);
  await page.size(wide, high, false, 2);
  const port = process.env.HOTDESK_PORT ?? 4478, rows = [];
  if (!places.length) {
    await page.nav(`http://127.0.0.1:${port}/?time=11:00&weather=clear`, 3000);
    places = await page.eval("hotdesk.places.map((p) => p.id)");
  }
  const styles = ["plain", "lit", "comic"];
  if (process.env.COST_PARTS === "1") {
    const lit = await page.eval(`import("/art/index.js").then((m) => m.ART.lit.paint)`);
    styles.push(["buffer", { paint: { saturate: 1 } }], ["shade", { paint: { ao: lit.ao, aoReach: lit.aoReach } }], ["glow", { paint: { bloom: lit.bloom, bloomFrom: lit.bloomFrom, bloomSpread: lit.bloomSpread } }]);
  }
  for (const place of places) {
    // The address takes the computer's time: find the hour that is late morning, and the one that is night, where the place is.
    await page.nav(`http://127.0.0.1:${port}/?place=${place}&time=11:00&weather=clear`, 3500);
    const behind = await page.eval(`(() => { const zone = hotdesk.places.find((p) => p.id === ${JSON.stringify(place)})?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, at = (z) => new Date(new Date().toLocaleString("en-US", { timeZone: z })); return Math.round((at("Europe/Berlin") - at(zone)) / 3600000); })()`);
    const hour = (h) => `${String((h + behind + 24) % 24).padStart(2, "0")}:00`;
    for (const [when, time] of [["day", hour(11)], ["dark", hour(22)]]) {
      await page.nav(`http://127.0.0.1:${port}/?place=${place}&time=${time}&weather=clear`, 4500);
      for (const view of ["team", "close", "floor"]) {
        if (view === "close") await page.eval(CLOSE);
        else await page.eval(`hotdesk.view('${view}', true)`);
        await page.wait(900);
        rows.push({ place, when, view, ...(await page.eval(`${MEASURE}(${JSON.stringify(styles)})`)) });
      }
    }
  }
  const keys = Object.keys(rows[0]);
  const table = [keys, ...rows.map((r) => keys.map((k) => String(r[k])))];
  const width = keys.map((_, i) => Math.max(...table.map((row) => row[i].length)));
  console.log(table.map((row) => row.map((cell, i) => (i < 3 ? cell.padEnd(width[i]) : cell.padStart(width[i]))).join("  ")).join("\n"));
  return page.logs.length ? { logs: page.logs } : `ms per frame at ${wide * 2} x ${high * 2}${page.engine === "webkit" ? " in WebKit" : ""}, read back after every frame`;
};
