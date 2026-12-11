// How the running page fares while people walk and run: how evenly frames come, and what the
// page itself does between two of them, part by part. Where cost.mjs says what one frame costs
// the graphics card and motion.mjs whether frames are missed while the view turns, this watches
// the office going about its day with the view standing still, or following somebody.
//
//   node tools/check/page.mjs tools/check/walk.mjs [scene…]          (default: rest exit follow)
//   node tools/check/wkpage.mjs tools/check/walk.mjs [scene…]        the same in the system's WebKit, Safari's engine
//
//   rest     the demo as it is, the view standing still
//   exit     helpers of one agent sit in a meeting and are all taken off the list in the same
//            moment: they get up and run for the lifts together ("crazy lag when a ton of
//            subagents left"); timed from that moment until the last of them has gone
//   follow   the same, with the camera following one of the runners
//
//   HOTDESK_PORT   the demo server to measure (default 4478)
//   SIZE          the window in points, as 1728x1117 (default 1440x900), at two pixels to the point
//   HELPERS       how many leave at once (default 7)
//   SECONDS       how long `rest` is watched (default 10)
//   QUERY         the rest of the address (default "time=11:00&weather=clear"; "time=22:00" for the lamps, "art=plain", "place=<id>")
//
// Per scene: how many frames were drawn a second; the wait from one frame the browser asked
// for to the next (the usual one, the one only one in twenty exceeds, the longest, and how
// many were longer than one and a half screen refreshes: frames the browser itself missed);
// then what the page's own work took in an average frame and in its worst, by part:
//
//   sim      everybody's next step and pose (people.update), `routes` of it finding ways on the grid
//   tags     name tags and bubbles moved (hud.place)
//   shadows  people's shadows drawn (sky.castMoving)
//   draw     the frame handed to the graphics card (painter.render): the page's share, not the card's
//   roster   the list and the card brought up to date, once a second (hud.refresh)
//   sync     a word from the server taken in (people.sync)
//
// The browser's clock ticks in whole milliseconds in WebKit, so a part's worst is to the
// millisecond and its average is right over many frames.
const WATCH = `(async (scene, helpers, seconds) => {
  const o = hotdesk, next = () => new Promise((done) => requestAnimationFrame(done)), wait = (ms) => new Promise((done) => setTimeout(done, ms));
  if (o.following) o.follow();
  // the last word from the server, and no further ones: from here on the list is made up
  const said = await new Promise((done) => { const feed = new EventSource("/events"); feed.onmessage = (ev) => { feed.close(); done(JSON.parse(ev.data)); }; });
  const tell = o.feed.onmessage;
  o.feed.close();
  const parts = { sim: [o.people, "update"], routes: [o.office.nav, "path"], tags: [o.hud, "place"], shadows: [o.sky, "castMoving"], draw: [o.painter, "render"], roster: [o.hud, "refresh"], sync: [o.people, "sync"], light: [o.sky, "update"] };
  let frame = null; // what the frame being watched has taken so far, by part
  const frames = [], calls = {};
  const undo = [];
  for (const [part, [thing, method]] of Object.entries(parts)) {
    const own = thing[method];
    thing[method] = function (...args) {
      const t0 = performance.now();
      try { return own.apply(this, args); } finally {
        const took = performance.now() - t0;
        calls[part] = (calls[part] ?? 0) + 1;
        if (frame) frame[part] = (frame[part] ?? 0) + took;
        if (part === "draw" && frame) frame.drawn = true;
      }
    };
    undo.push(() => { delete thing[method]; });
  }
  let runners = [];
  if (scene !== "rest") {
    const host = said.agents.find((a) => a.person && !a.parent && !a.machine && a.state === "working") ?? said.agents.find((a) => a.person && !a.machine);
    const crowd = { ...said, agents: said.agents.map((a) => (a === host ? { ...a, state: "working", subs: Array.from({ length: helpers }, (unused, k) => ({ id: "walk" + k, type: "general-purpose", desc: "helper " + (k + 1) })) } : a)) };
    tell({ data: JSON.stringify(crowd) });
    // they come up in the lifts and sit down with whoever called them: wait until all of them sit
    const mine = () => [...o.people.people.values()].filter((p) => p.sub && p.agent.parent === host.id);
    for (let tries = 0; tries < 240; tries++) {
      await wait(500);
      if (mine().length === helpers && mine().every((p) => p.seatedIn && p.arrived)) break;
    }
    runners = mine();
    const seated = runners.filter((p) => p.seatedIn).length;
    o.view("team", true);
    if (scene === "follow" && runners[0]) o.follow(runners[0].id);
    await wait(1500);
    for (const key of Object.keys(calls)) delete calls[key];
    runners.seated = seated;
  }
  // watch: every frame the browser asks for, until the time is up or the last runner has gone
  const waits = [];
  let last = await next();
  const began = last, until = scene === "rest" ? began + seconds * 1000 : began + 60000;
  frame = {};
  // this is the moment: nobody lists the helpers any more (taking that in is part of the first frame watched)
  if (scene !== "rest") tell({ data: JSON.stringify({ ...said, agents: said.agents.map((a) => (a.subs?.length ? { ...a, subs: [] } : a)) }) });
  for (;;) {
    const now = await next(); // main.js asked first, so its frame has run by now
    waits.push(now - last);
    frame.wait = now - last;
    frames.push(frame);
    frame = {};
    last = now;
    if (now > until) break;
    if (scene !== "rest" && now - began > 2000 && runners.every((p) => !o.people.people.has(p.id))) break;
  }
  frame = null;
  for (const back of undo) back();
  const took = (last - began) / 1000, drawn = frames.filter((f) => f.drawn);
  waits.sort((a, b) => a - b);
  const at = (share) => +waits[Math.min(waits.length - 1, Math.floor(waits.length * share))].toFixed(1);
  const refresh = Math.min(at(0.5), 1000 / 60); // a screen may ask faster than sixty times a second; a loaded machine answers slower
  const names = Object.keys(parts), usual = {}, worst = {};
  for (const name of names) {
    usual[name] = +(drawn.reduce((sum, f) => sum + (f[name] ?? 0), 0) / Math.max(1, drawn.length)).toFixed(2);
    worst[name] = +Math.max(0, ...frames.map((f) => f[name] ?? 0)).toFixed(1);
  }
  const own = (f) => names.reduce((sum, name) => sum + (name === "routes" ? 0 : f[name] ?? 0), 0);
  const slow = [...frames].sort((a, b) => own(b) - own(a)).slice(0, 3).map((f) => names.filter((name) => (f[name] ?? 0) >= 1).map((name) => name + " " + Math.round(f[name])).join(", ") + " (then " + Math.round(f.wait) + " ms to the next)");
  tell({ data: JSON.stringify(said) }); // as the server last had it
  return {
    seconds: +took.toFixed(1), drawn: +(drawn.length / took).toFixed(1), usual: at(0.5), "1 in 20": at(0.95), longest: at(1), missed: waits.filter((w) => w > refresh * 1.5).length, of: waits.length,
    routes: calls.routes ?? 0, people: o.people.people.size, runners: runners.length, seated: runners.seated ?? 0, usualWork: usual, worstWork: worst, slow,
  };
})`;

export default async (page, scenes) => {
  const [wide, high] = (process.env.SIZE ?? "1440x900").split("x").map(Number);
  await page.size(wide, high, false, 2);
  const port = process.env.HOTDESK_PORT ?? 4478, query = process.env.QUERY ?? "time=11:00&weather=clear";
  const helpers = Number(process.env.HELPERS ?? 7), seconds = Number(process.env.SECONDS ?? 10), rows = [];
  for (const scene of scenes.length ? scenes : ["rest", "exit", "follow"]) {
    await page.nav(`http://127.0.0.1:${port}/?${query}`, 9000); // past the moment the page makes the lamps' programs ready
    await page.eval("hotdesk.view('team', true)");
    await page.wait(800);
    rows.push({ scene, ...(await page.eval(`${WATCH}(${JSON.stringify(scene)}, ${helpers}, ${seconds})`)) });
  }
  const cells = (r) => [r.scene, r.seconds, r.drawn, r.usual, r["1 in 20"], r.longest, `${r.missed} of ${r.of}`, r.routes];
  const table = [["scene", "seconds", "frames/s", "usual", "1 in 20", "longest", "missed", "routes"], ...rows.map((r) => cells(r).map(String))];
  const width = table[0].map((_, i) => Math.max(...table.map((row) => row[i].length)));
  console.log(table.map((row) => row.map((cell, i) => (i < 1 ? cell.padEnd(width[i]) : cell.padStart(width[i]))).join("  ")).join("\n"));
  for (const r of rows) {
    const parts = Object.keys(r.usualWork);
    console.log(`\n${r.scene}${r.runners ? `: ${r.runners} ran for the lifts (${r.seated} had sat down), ${r.people} people in the office afterwards` : `: ${r.people} people in the office`}`);
    console.log(`  the page's own work, ms   ${parts.map((p) => p.padStart(8)).join("")}`);
    console.log(`  in a usual frame          ${parts.map((p) => String(r.usualWork[p]).padStart(8)).join("")}`);
    console.log(`  at its worst              ${parts.map((p) => String(r.worstWork[p]).padStart(8)).join("")}`);
    console.log(`  the three heaviest frames: ${r.slow.join("; ")}`);
  }
  return page.logs.length ? { logs: page.logs } : `the wait from one frame to the next in ms, at ${wide * 2} x ${high * 2}${page.engine === "webkit" ? " in WebKit" : ""}`;
};
