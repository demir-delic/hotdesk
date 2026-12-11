// A part of `npm run check` (tools/check/run.mjs says what a part is handed): what the people
// can be told to do (web/people/sim/told.js). In every place the page's feed is
// closed and everybody who is a terminal of their own is made idle; then they are told to
// dance, to gossip, to sleep and to stand for a picture, one of them is sent to everywhere the
// place says somebody can go, and a postcard is made. What is held: only those with nothing
// to do take part, whoever gets work is off at once, "as you were" ends it, what is said over
// a cup comes from what is so, and nothing is made anew for the graphics card. How any of it
// looks is not judged.
import { forces } from "../../../server/features/tally.js";

const IN_THE_PAGE = `(async () => {
  hotdesk.feed.close();
  const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((done) => requestAnimationFrame(done)); };
  const P = hotdesk.people, r = {};
  const staff = [...P.people.values()].filter((p) => !p.agent.parent && !p.sub && !p.remote);
  const set = (p, state) => { p.agent = { ...p.agent, state, since: Date.now() - 50 * 60000 }; p.idle = null; p.errand = null; };
  staff.forEach((p, k) => set(p, k === 0 ? "working" : "idle"));
  await frames(20);
  // A page that has just opened goes on having programs made for seconds (the other lights',
  // warmLights in main.js), and on a slow graphics card that reaches into what is counted here.
  await hotdesk.warmed;
  const programs = hotdesk.renderer.info.programs.length;
  r.extras = P.extras;
  r.busy = P.spare(staff[0].id);
  r.danced = P.tell("dance");
  r.staged = P.staged?.word;
  r.left = P.doing(staff[0].id);
  await frames(30);
  const one = staff.find((p) => P.doing(p.id) === "dance");
  set(one, "working");
  await frames(5);
  r.off = [P.doing(one.id), P.staged?.count];
  set(one, "idle");
  r.calmed = [P.calm(), P.bidden, P.staged];
  await frames(5);
  P.setTally({ forcePush: { days: 0, record: 3 }, waits: { count: 0, median: null, longest: null }, gossip: { forcePush: { id: one.id, at: Date.now() }, asks: [{ id: one.id, count: 5 }], again: [{ id: one.id, what: "npm test", times: 6, minutes: 42 }] } });
  r.name = one.name;
  r.rumours = P.rumours().map((line) => line.text);
  r.gossips = P.tell("gossip");
  r.napped = P.tell("nap", one.id);
  r.napping = [P.doing(one.id), P.staged?.word];
  P.calm();
  await frames(5);
  r.goes = P.goes().map((g) => ({ id: g.id, title: g.title, went: (P.calm(one.id), P.send(one.id, g.id)), game: g.game != null }));
  P.calm();
  await frames(5);
  r.photo = P.tell("photo");
  r.frame = P.staged?.frame;
  const stood = [...P.people.values()].filter((p) => P.doing(p.id) === "photo").map((p) => p.idle.steps[0].act);
  r.apart = Math.min(...stood.flatMap((a, i) => stood.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
  r.onFloor = stood.every((a) => hotdesk.office.nav.isFree(a.x, a.z));
  P.calm();
  r.cheer = typeof P.cheer();
  hotdesk.card = null;
  r.asked = hotdesk.run("postcard");
  hotdesk.run("postcard"); // asked again: now
  await frames(6);
  r.card = hotdesk.card ? [hotdesk.card.width, hotdesk.card.height, hotdesk.renderer.domElement.width, hotdesk.renderer.domElement.height] : null;
  hotdesk.run("calm");
  await frames(20);
  r.programs = hotdesk.renderer.info.programs.length - programs;
  r.state = (({ extras, bidden, staged, goes, shot }) => ({ extras, bidden, staged, goes: goes.length, shot }))(hotdesk.hud.on.state());
  return r;
})()`;

export default async ({ check, q, page, open, places, problems }) => {
  check("told: the tally still knows a push with force", forces("git push --force") && !forces("git push"));
  if (!(await open(""))) return check("told: Hotdesk opens", false, problems.join(" | "));
  const said = await page(`fetch("/api/state").then((r) => r.json()).then((state) => state.tally?.gossip ?? null)`);
  check("the feed says what can be said over a cup: who pushed with force, who has asked how often, who runs the same command again and again",
    said && (said.forcePush === null || typeof said.forcePush.id === "string") && Array.isArray(said.asks) && Array.isArray(said.again), q(said));

  for (const place of places) {
    if (!(await open(`&place=${place}`))) { check(`told: ${place} opens`, false, problems.join(" | ")); continue; }
    const quiet = problems.length;
    const r = await page(IN_THE_PAGE);
    check(`in ${place}, a word is said to everybody with nothing to do and to nobody else`,
      r.extras > 0 && r.danced === r.extras && r.staged === "dance" && r.busy === false && r.left === null, q({ extras: r.extras, danced: r.danced, staged: r.staged, busy: r.busy, left: r.left }));
    check("whoever gets work is off at once, and \"as you were\" ends it for the rest",
      r.off[0] === null && r.off[1] === r.danced - 1 && r.calmed[0] === r.danced - 1 && r.calmed[1] === 0 && r.calmed[2] === null, q({ off: r.off, calmed: r.calmed }));
    check("what is said over a cup is what is so: the one who pushed with force, asked five times and ran one command six times is named for each",
      r.rumours.filter((line) => line.includes(r.name)).length >= 3 && r.rumours.some((line) => line.includes("npm test")) && r.rumours.every((line) => typeof line === "string" && line.length > 5) && r.gossips > 0, q(r.rumours));
    check("one of them can be told by themselves, which leaves the others at what they were told",
      r.napped === 1 && r.napping[0] === "nap" && r.napping[1] === "gossip", q(r.napping));
    check("it says where somebody can be sent here, each place by a name of its own, and they go wherever it is not a game for two",
      r.goes.length >= 2 && new Set(r.goes.map((g) => g.id)).size === r.goes.length && r.goes.every((g) => g.title && (g.went || g.game)), q(r.goes));
    check("for a picture they stand on free floor, apart from each other, and the page is told where to look from",
      r.photo > 0 && r.onFloor && (r.photo === 1 || r.apart > 0.55) && [r.frame?.x, r.frame?.z, r.frame?.rot, r.frame?.wide].every(Number.isFinite), q({ photo: r.photo, apart: r.apart, frame: r.frame, onFloor: r.onFloor }));
    check("a postcard is the picture with a border round it", r.asked === true && r.card && r.card[0] > r.card[2] && r.card[1] > r.card[3], q(r.card));
    check("the palette and the menus are told how things stand, and nothing is left on when it is over",
      r.state.extras > 0 && r.state.bidden === 0 && r.state.staged === null && r.state.goes === r.goes.length && r.state.shot === false && r.cheer === "boolean", q(r.state));
    check("no program is made ready for the graphics card by any of it", r.programs === 0, String(r.programs));
    check(`nothing of this threw or was logged as an error in ${place}`, problems.length === quiet, [...new Set(problems.slice(quiet))].join(" | "));
  }
};
