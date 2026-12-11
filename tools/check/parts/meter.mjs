// The plate that says how the frames are coming right now (web/ui/meter.js): its numbers are
// there whether it shows or not, ⇧F shows it and takes it away, and it is remembered.
export default async function meter({ check, sleep, page }) {
  await page(`(async () => { const next = () => new Promise(requestAnimationFrame); for (const until = performance.now() + 1200; performance.now() < until;) { hotdesk.orbit(0.004, 0); await next(); } })()`);
  const hidden = await page("(() => ({ ...hotdesk.meter.read(), shown: !document.getElementById('meter').hidden }))()");
  check("how the frames are coming is there to be read while the plate does not show: frames a second, the wait, the page's work, what was drawn, the scene",
    !hidden.shown && !hidden.on && hidden.fps > 5 && hidden.of >= 30 && hidden.wait > 0 && hidden.wait < 500 && hidden.work > 0 && hidden.mode === "view" && hidden.draws > 10 && hidden.triangles > 10_000
      && hidden.programs > 0 && hidden.geometries > 0 && typeof hidden.place === "string" && /^\d+x\d+$/.test(hidden.px) && hidden.scale > 0 && hidden.scale <= 1 && Array.isArray(hidden.lates),
    JSON.stringify(hidden).slice(0, 600));

  await page(`dispatchEvent(new KeyboardEvent("keydown", { key: "F", shiftKey: true, bubbles: true }))`);
  await sleep(1200);
  const shown = await page("(() => ({ on: hotdesk.meter.on, text: document.getElementById('meter').innerText, kept: localStorage.getItem('hotdesk.meter'), following: hotdesk.following, since: hotdesk.meter.read().since }))()");
  check("⇧F shows it, with what it counts written on it, counts what comes late from then on, and follows nobody",
    shown.on && /\d+ fps of \d+/.test(shown.text) && /wait \d/.test(shown.text) && /\d+ draws/.test(shown.text) && /late of/.test(shown.text) && shown.kept === "1" && !shown.following && shown.since.secs <= 2 && shown.since.frames > 5,
    JSON.stringify(shown).slice(0, 600));

  const gone = await page(`(() => { hotdesk.run("meter"); return { on: hotdesk.meter.on, hidden: document.getElementById("meter").hidden, kept: localStorage.getItem("hotdesk.meter") }; })()`);
  check("and asked again it is gone, and stays gone when the page is opened anew", !gone.on && gone.hidden && gone.kept === "0", JSON.stringify(gone));
}
