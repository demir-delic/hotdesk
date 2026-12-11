// A part of `npm run check` (tools/check/run.mjs says what a part is handed): what follows the
// agents on a meeting room's screen and on the place's sign for the day's bill, in every place.
//
// The page's feed is closed and it is told a cast of this file's own, as `ownCast` in run.mjs
// does: somebody with three helpers, each with a task and all but one in a tool; what each of
// the people has cost; how much of the limits is used (one of them in money, and passed); and
// what the day has cost with those who have left. What the office was told is asked of it (`hotdesk.meetingScreen(room)`,
// `hotdesk.billSign()`): what is on the sheets is not read, and how they look is not judged.
const HELPERS = [["Read the migration notes", "Read"], ["Find every caller of payoutFor()", null], ["Open the pull request", "mcp__github__create_pull_request"]];
const USAGE = { fiveHour: { used: 0.624, resets: 1_800_000_030_000 }, sevenDay: { used: 0.31, resets: 1_800_300_000_000 }, spend: { used: 1.204, resets: null, usd: 60.2, limit: 50, period: "day" } };
const SPENT = { today: 61.239, gone: 4.5 };

const IN_THE_PAGE = `(async () => {
  const said = await new Promise((done) => { const feed = new EventSource("/events"); feed.onmessage = (ev) => { feed.close(); done(JSON.parse(ev.data)); }; });
  const tell = hotdesk.feed.onmessage, here = hotdesk.place.id, remembered = localStorage.getItem("hotdesk.place");
  hotdesk.feed.close();
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const frames = async (n) => { for (let i = 0; i < n; i++) await frame(); };
  const HELPERS = ${JSON.stringify(HELPERS)}, USAGE = ${JSON.stringify(USAGE)}, SPENT = ${JSON.stringify(SPENT)};
  const [host, ...others] = said.agents.filter((a) => a.person && !a.parent && !a.machine).map((a) => ({ ...a, subs: [], note: null, cost: null }));
  const money = (k, more = 0) => ({ usd: 2 * (k + 1) + 0.004 + more, today: (k % 2 ? k + 1 : (k + 1) / 2) + more, apiMs: 1000, added: 1, removed: 0 });
  // Whoever is in: the host with these helpers, the others as the demo had them. The page tells the people what the feed's top
  // level says of everybody together as far as it does; they are told here as well, so that this hangs on nothing but them.
  const cast = ({ helpers = [], costs = false, more = 0, usage = null, spent = null }) => {
    const subs = helpers.map(([desc, tool], k) => ({ id: "scene" + k, type: "general-purpose", desc, tool, since: 1000 + k }));
    const agents = [{ ...host, ...(helpers.length ? { state: "working", title: "Checked: what is on the agenda" } : {}), subs }, ...others].map((a, k) => ({ ...a, cost: costs ? money(k, more) : null }));
    tell({ data: JSON.stringify({ ...said, usage, spent, agents }) });
    hotdesk.people.setUsage(usage, spent);
  };
  /** Every material, texture and geometry the office holds, by what makes each the one it is. */
  const held = () => {
    const seen = new Set();
    hotdesk.office.group.traverse((node) => {
      if (node.geometry) seen.add("geometry " + node.geometry.uuid);
      for (const material of [].concat(node.material ?? [])) {
        seen.add("material " + material.uuid);
        for (const value of Object.values(material)) if (value?.isTexture) seen.add("texture " + value.uuid);
      }
    });
    return [...seen].sort();
  };
  const result = {};

  // An office built afresh with nobody in a meeting and nothing known of what anybody cost.
  cast({});
  await hotdesk.travel(here, { journey: false, again: true });
  await frames(12);
  const o = hotdesk.office, people = hotdesk.people;
  result.rooms = people.rooms;
  result.quiet = { screens: people.rooms.map((room) => o.meetingScreen(room)), sign: o.billSign() };
  const before = held();

  // The helpers come, and what everybody has cost is heard.
  cast({ helpers: HELPERS, costs: true, usage: USAGE, spent: SPENT });
  const room = () => people.people.get(host.id)?.meetSeat?.room ?? null;
  for (let i = 0; i < 300 && !(room() && o.meetingScreen(room())?.rows.length === HELPERS.length); i++) await frame();
  await frames(3);
  result.room = room();
  result.slide = result.room && o.meetingScreen(result.room);
  result.helpers = HELPERS.map((unused, k) => people.people.get(host.id + "#scene" + k)?.name ?? null);
  result.staff = [host, ...others].map((a, k) => ({ name: people.people.get(a.id)?.name ?? null, ...money(k) }));
  result.sign = o.billSign();

  // One of them picks up another tool; everybody costs a little more, four times within a second.
  cast({ helpers: HELPERS.map(([desc, tool], k) => [desc, k === 1 ? "Bash" : tool]), costs: true, usage: USAGE, spent: SPENT });
  await frames(3);
  result.tools = o.meetingScreen(result.room)?.rows.map((row) => row.tool);
  for (let step = 1; step <= 4; step++) {
    cast({ helpers: HELPERS, costs: true, more: step, usage: USAGE, spent: { today: SPENT.today + step, gone: SPENT.gone } });
    await frames(3);
  }
  result.soon = o.billSign();
  const after = held();
  result.anew = after.filter((thing) => !before.includes(thing));
  result.kept = before.length;

  // A screen is told a plain text, and nothing; nobody says how the limits stand or what the day has cost.
  const other = people.rooms.find((name) => name !== result.room) ?? null; // (a place with one room to meet in has no other)
  if (other) {
    o.setMeetingScreen(other, "Just the one line");
    result.text = o.meetingScreen(other);
    o.setMeetingScreen(other, null);
    result.off = o.meetingScreen(other);
  }
  cast({ helpers: HELPERS, costs: true, more: 4 });
  await frames(3);
  result.unsaid = o.billSign()?.bill ?? null;

  // The same place with none of its own furniture brings no sign: the office has none, and being told a bill is nothing to it.
  const { buildOffice } = await import("/office/build.js"), place = hotdesk.place, layout = place.layout;
  const bare = buildOffice({ ...place, layout: { ...layout, FURNITURE: layout.FURNITURE.filter((it) => !Object.hasOwn(place.builders ?? {}, it.type ?? it.t)), SPOTS: { ...layout.SPOTS, game: [] } } });
  bare.setBill({ rows: [{ name: "Nobody", usd: 1, today: 1 }], usd: 1, today: 1, usage: null });
  result.bare = bare.billSign();
  bare.dispose();

  // What of the place's own hangs on a wall (its kind says so) is judged as hung: taken off its wall, the audit says so.
  const { audit } = await import("/office/audit.js");
  result.faults = audit(place, o);
  const hung = layout.FURNITURE.find((it) => typeof place.builders?.[it.type ?? it.t]?.hung === "function");
  if (hung) {
    const wait = o.spots.lifts[0].wait, off = [layout.ORIGIN[0] + wait.x * layout.PX_PER_M, layout.ORIGIN[1] + wait.z * layout.PX_PER_M];
    const moved = { ...place, layout: { ...layout, FURNITURE: layout.FURNITURE.map((it) => (it === hung ? { ...it, p: off } : it)) } };
    result.hung = { kind: hung.t, faults: audit(moved, o).filter((fault) => fault.toLowerCase().includes("the " + (hung.type ?? hung.t) + " ")) };
  }
  if (remembered === null) localStorage.removeItem("hotdesk.place"); else localStorage.setItem("hotdesk.place", remembered); // the journeys were the check's
  return result;
})()`;

const cents = (usd) => Math.round(usd * 100) / 100;

export default async ({ check, until, q, page, open, places, problems }) => {
  for (const place of places) {
    if (!(await open(`&place=${place}`))) { check(`scene: ${place} opens`, false, problems.join(" | ")); continue; }
    const quiet = problems.length;
    const r = await page(IN_THE_PAGE);

    // --- the meeting room's screen ---
    check(`in ${place}, a meeting room's screen is off while nobody meets there`, r.rooms.length > 0 && r.quiet.screens.every((slide) => slide === null), q(r.quiet.screens));
    const rows = r.slide?.rows ?? [];
    check(`and lists who sits in the room when helpers come: what they were called together for as the heading, then each helper by name with their task and the tool they are in`,
      r.room !== null && r.slide?.title === "Checked: what is on the agenda" && rows.length === HELPERS.length && r.helpers.every(Boolean)
        && HELPERS.every(([task, tool]) => rows.some((row) => r.helpers.includes(row.name) && row.task === task && row.tool === tool)) && new Set(rows.map((row) => row.name)).size === rows.length,
      q({ room: r.room, slide: r.slide, helpers: r.helpers }));
    check("the row of a helper who picks up another tool follows", q([...(r.tools ?? [])].sort()) === q(["Bash", "Read", "mcp__github__create_pull_request"].sort()), q(r.tools));
    if (r.rooms.length > 1) check("a screen still takes a plain text, and nothing turns it off", r.text?.title === "Just the one line" && r.text.rows.length === 0 && r.off === null, q([r.text, r.off]));

    // --- the plan: every place is held to it here, however many there are ---
    check(`${place}'s plan has no fault: nothing stands in a wall or in something else, hangs across a door or leads nowhere`, Array.isArray(r.faults) && r.faults.length === 0, q(r.faults));

    // --- the day's bill ---
    // A place may leave the sign out. Whether this one brings it is what its office says before anything is known
    // (no place is named here, so that one that is added is judged as the others are): with one, everything below
    // is held; without, that being told a bill makes none.
    const bill = r.sign?.bill, staff = r.staff ?? [];
    if (r.quiet.sign === null) {
      check(`${place} brings no sign for the day's bill, and being told one is nothing to it`, r.quiet.sign === null && r.sign === null && r.soon === null && r.unsaid === null, q([r.quiet.sign, r.sign, r.soon, r.unsaid]));
      check("no texture, material or geometry of the office is made anew when a meeting begins", r.kept > 20 && r.anew.length === 0, q({ kept: r.kept, anew: r.anew }));
      check(`nothing of this threw or was logged as an error in ${place}`, problems.length === quiet, [...new Set(problems.slice(quiet))].join(" | "));
      continue;
    }
    check(`${place} brings a sign for the day's bill, with nothing on it while nothing is known`, r.quiet.sign !== null && r.quiet.sign.bill === null && r.quiet.sign.drawings === 1, q(r.quiet.sign));
    check("the bill has a row for each of the people with what they have cost, whoever cost most today first",
      Boolean(bill) && bill.rows.length === staff.length && staff.every((who) => bill.rows.some((row) => row.name === who.name && row.usd === cents(who.usd) && row.today === cents(who.today)))
        && bill.rows.every((row, k) => k === 0 || row.today <= bill.rows[k - 1].today),
      q({ rows: bill?.rows, staff }));
    check("its sums are what the sessions have cost and what the day has cost as the feed says it, with the share of those who have left; the limits are on it, the one in money as far past as it is",
      Boolean(bill) && bill.usd === cents(staff.reduce((sum, who) => sum + who.usd, 0)) && bill.today === cents(SPENT.today) && bill.gone === SPENT.gone
        && bill.usage?.fiveHour.used === 0.62 && bill.usage.sevenDay.used === 0.31 && bill.usage.fiveHour.resets === 1_800_000_000_000 + 60_000 && bill.usage.sevenDay.resets === USAGE.sevenDay.resets
        && bill.usage.spend?.used === 1.2 && bill.usage.spend.usd === 60.2 && bill.usage.spend.limit === 50 && bill.usage.spend.resets === null,
      q({ usd: bill?.usd, today: bill?.today, gone: bill?.gone, usage: bill?.usage }));
    const unsaid = r.unsaid;
    check("with no word on the limits or the day, the bill has none and its sum is what the rows come to",
      Boolean(unsaid) && unsaid.usage === null && unsaid.gone === null && unsaid.today === cents(unsaid.rows.reduce((sum, row) => sum + row.today, 0)), q(unsaid && { ...unsaid, rows: unsaid.rows.length }));
    // Told five more bills within a second, the sheet was drawn on for the first of all and not again; it is within a few seconds.
    const late = await until(() => page(`(() => { const sign = hotdesk.office.billSign(); return sign.drawings > ${r.soon?.drawings ?? 0} && sign; })()`), 9000, 250);
    check("the sheet is drawn on for the first bill at once, and for what follows within a second only when a few seconds have passed",
      r.sign?.drawings === 2 && r.soon?.drawings === 2 && r.soon.bill.today === cents(SPENT.today + 4) && late?.drawings === 3, q({ first: r.sign?.drawings, soon: r.soon?.drawings, late: late?.drawings }));
    check("no texture, material or geometry of the office is made anew when a meeting begins and the bill changes", r.kept > 20 && r.anew.length === 0, q({ kept: r.kept, anew: r.anew }));
    check(`the same place without furniture of its own has no sign, and a bill is nothing to it`, r.bare === null, q(r.bare));
    if (r.hung) check(`${place}'s own ${r.hung.kind} hangs on a wall and is judged so: taken off it, the plan's audit says that it hangs on nothing`, r.hung.faults.length > 0 && r.hung.faults.some((fault) => /hangs on nothing/.test(fault)), q(r.hung));
    check(`nothing of this threw or was logged as an error in ${place}`, problems.length === quiet, [...new Set(problems.slice(quiet))].join(" | "));
  }
};
