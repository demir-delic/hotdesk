// The page's part of the smoke check for the round of 2026-12-06, "peek, what a helper is doing,
// what it cost": the peek under the pointer and pinned (web/ui/peek.js), a helper's tool and
// transcript, the cost on a card and the day's bill in the top bar (web/ui/roster.js, Bill).
//
// It tells the page a cast of its own (the demo's changes by itself): four of the demo's own
// people, the first with two of Claude Code's helpers and a session of today's (the numbers
// are those of a real one), the second finished with an older session, the third with a cost
// whose share of today is not known, the fourth with none. A screen is asked
// of the check's own demo server; for the two made-up helpers the page's `fetch` answers.
export default async function page({ check, until, sleep, q, page: at, send, click, key, middle }) {
  const USAGE = { fiveHour: { used: 0.37, resets: Date.now() + 3_600_000 }, sevenDay: { used: 0.9, resets: Date.now() + 3 * 86_400_000 }, spend: { used: 1.12, resets: Date.now() + 9 * 86_400_000, usd: 224, limit: 200, period: "monthly" } };
  const staff = await at(`(async () => {
    const said = await new Promise((done) => { const feed = new EventSource("/events"); feed.onmessage = (ev) => { feed.close(); done(JSON.parse(ev.data)); }; });
    const tell = hotdesk.feed.onmessage, here = hotdesk.place.id, remembered = localStorage.getItem("hotdesk.place");
    hotdesk.feed.close();
    const [host, second, third, fourth] = said.agents.filter((a) => a.person && !a.parent && !a.machine).map((a) => ({ ...a, subs: [], note: null, choices: null, kind: null, cost: null }));
    const now = Date.now();
    window.told = [];
    const sim = hotdesk.people, heard = sim.setUsage?.bind(sim);
    if (heard) sim.setUsage = (usage) => { told.push("usage"); return heard(usage); };
    const sync = sim.sync.bind(sim);
    sim.sync = (...args) => { told.push("sync"); return sync(...args); };
    window.cast = (usage, spent, costs = true, helpers = 2) => tell({ data: JSON.stringify({ ...said, usage, spent, agents: [
      { ...host, state: "working", msg: "Waiting for 2 agents", tool: "Agent", since: now - 60_000, cost: costs ? { usd: 84.3, today: 84.3, apiMs: 133 * 60_000, added: 3474, removed: 189 } : null, subs: [
        { id: "pagecheck1", type: "Explore", desc: "Find every caller of legacyRound()", tool: "Grep", since: now - 30_000 },
        { id: "pagecheck2", type: "general-purpose", desc: "Run the integration tests", tool: null, since: now - 20_000 },
      ].slice(0, helpers) },
      { ...second, state: "done", msg: "", since: now - 40_000, cost: costs ? { usd: 21.4, today: 9.75, apiMs: 61_000, added: 5, removed: 1 } : null },
      { ...third, state: "idle", msg: "", since: now - 90_000, cost: costs ? { usd: 1.5, today: null, apiMs: 30_000, added: 0, removed: 0 } : null },
      { ...fourth, state: "idle", msg: "", since: now - 95_000 },
    ] }) });
    cast(${q(USAGE)}, { today: 96.55, gone: 2.5 });
    const order = told.slice();
    await hotdesk.travel(here, { journey: false, again: true }); // everybody is found in their places, the helpers in their room
    if (remembered === null) localStorage.removeItem("hotdesk.place"); else localStorage.setItem("hotdesk.place", remembered); // the journey was the check's
    // What the page asks of /api/peek, counted; a made-up helper's transcript is answered here.
    window.peeks = [];
    const real = window.fetch;
    window.fetch = (url, init) => {
      if (!String(url).endsWith("/api/peek")) return real(url, init);
      const id = JSON.parse(init.body).id;
      peeks.push(id);
      if (!id.includes("#")) return real(url, init);
      return Promise.resolve(new Response(JSON.stringify({ ok: true, kind: "transcript", lines: [
        { kind: "task", text: "Find every caller of legacyRound() and say which of them round money.", at: now - 30_000 },
        { kind: "tool", text: "Grep legacyRound\\\\(", name: "Grep", at: now - 25_000 },
        { kind: "result", text: "Found 4 files", at: now - 24_000 },
        { kind: "says", text: "Four files call it. I'll read each.", at: now - 20_000 },
      ] }), { status: 200, headers: { "content-type": "application/json" } }));
    };
    window.peekNow = () => {
      const p = document.getElementById("peek"), text = (id) => document.getElementById(id).textContent;
      if (p.hidden) return null;
      const r = p.getBoundingClientRect(), open = document.getElementById("peek-open");
      return {
        pinned: p.classList.contains("pinned"), name: text("peek-name"), where: text("peek-where"), what: text("peek-what"), caption: text("peek-caption"),
        lines: document.querySelectorAll("#peek-body .line").length, said: [...document.querySelectorAll("#peek-body .said")].map((n) => n.className.replace("said ", "")),
        tool: document.querySelector("#peek-body .said.tool b")?.textContent ?? null, open: open.hidden ? null : open.textContent,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, keys: p.contains(document.activeElement), events: getComputedStyle(p).pointerEvents, whole: p.style.opacity !== "0",
        selected: hotdesk.selected, card: !document.getElementById("card").hidden,
      };
    };
    /** A point of somebody's row of the roster where the pointer is on that row and on nothing else. */
    window.rowAt = (id) => { const node = hotdesk.hud.roster.rows.get(id)?.root; if (!node) return null; const r = node.getBoundingClientRect(), p = { x: Math.round(r.left + 60), y: Math.round(r.top + r.height / 2) }; return document.elementFromPoint(p.x, p.y)?.closest(".row") === node ? p : null; };
    return { ids: [host, second, third, fourth].map((a) => a.id), names: [host, second, third, fourth].map((a) => hotdesk.subject(a.id)?.name), order };
  })()`);
  const [host, second, third, fourth] = staff.ids, [hostName, secondName] = staff.names;
  const move = (p) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
  const rightClick = async (p) => {
    await move(p);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "right", buttons: 2, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "right", clickCount: 1 });
    await sleep(200);
  };
  const peek = () => at(`peekNow()`);
  /** A pinned peek once what was read is in it: from then on it stays where it is. */
  const pinnedUp = () => until(async () => { const p = await peek(); return p?.pinned && p.whole && (p.lines > 0 || p.said.length > 0) && p; }, 3000, 100);
  const asked = () => at(`peeks.length`);
  const away = { x: 720, y: 80 }; // the top bar: nobody is there
  await at(`hotdesk.select(null)`);
  await sleep(400);

  // --- the feed's top level ---
  check("what the feed says of the two limits is told the people before they are synced", staff.order.indexOf("sync") >= 0 && (!staff.order.includes("usage") || staff.order.indexOf("usage") < staff.order.indexOf("sync")), q(staff.order));

  // --- a peek under the pointer ---
  const row = await at(`rowAt(${q(host)})`);
  await move(away);
  await move({ x: row.x - 8, y: row.y });
  await move(row);
  await sleep(250);
  const early = await peek(), before = await asked();
  const up = await until(async () => { const p = await peek(); return p?.lines > 0 && p; }, 3000, 100);
  check("the pointer resting on a row of the roster brings up their peek after half a second, not before: who, how they are and rows of their screen",
    row && early === null && before === 0 && up && up.name === hostName && !up.pinned && /^Their screen, \d+×\d+$/.test(up.caption) && up.what === "Waiting for 2 agents", `${q(row)} early: ${q(early)} ${q(up)}`);
  const inside = up && row.x >= up.rect.left && row.x <= up.rect.right && row.y >= up.rect.top && row.y <= up.rect.bottom;
  const through = up && (await at(`!document.elementFromPoint(${up ? Math.round((up.rect.left + up.rect.right) / 2) : 0}, ${up ? Math.round((up.rect.top + up.rect.bottom) / 2) : 0})?.closest("#peek")`));
  check("it stands beside the pointer and not under it, takes no clicks, and selects nobody: no card, no terminal attached",
    up && !inside && up.events === "none" && through && up.selected === null && !up.card && (await at(`hotdesk.hud.term === null`)), q(up));
  const first = await asked();
  await sleep(2300);
  const later = await asked();
  await move(away);
  await sleep(150);
  const gone = await peek(), then = await asked();
  await sleep(1700);
  const still = await asked();
  check("the server is asked once a second while it is up, the peek is gone when the pointer leaves, and nothing is asked after that",
    first >= 1 && later - first >= 2 && later - first <= 3 && gone === null && still === then, q({ first, later, then, still, gone }));

  // Somebody in the office, and their name tag.
  await at(`hotdesk.run("viewTeam")`);
  await sleep(1500);
  const standing = await at(`[...hotdesk.people.people.values()].filter((p) => !p.hidden && !p.remote && !p.leaving && !p.agent.sub && !["walk", "run"].includes(p.fig.pose)).map((p) => { const V = hotdesk.camera.position.constructor, v = new V(p.pos.x, 0.8, p.pos.z).project(hotdesk.camera); return { id: p.id, name: p.name, x: Math.round((v.x + 1) / 2 * innerWidth), y: Math.round((1 - v.y) / 2 * innerHeight) }; })
    .filter((p) => p.y > 90 && p.x > 0 && p.x < innerWidth && p.y < innerHeight && document.elementFromPoint(p.x, p.y) === hotdesk.renderer.domElement && hotdesk.hud.on.under(p.x, p.y) === p.id)`);
  let inOffice = null;
  for (const p of standing.slice(0, 4)) {
    await move(away);
    await move({ x: p.x + 2, y: p.y });
    await move(p);
    const shown = await until(async () => { const now = await peek(); return now?.name === p.name && now; }, 2000, 100);
    if (shown) { inOffice = { ...p, shown }; break; }
  }
  const beside = inOffice && !(inOffice.x >= inOffice.shown.rect.left && inOffice.x <= inOffice.shown.rect.right && inOffice.y >= inOffice.shown.rect.top && inOffice.y <= inOffice.shown.rect.bottom);
  check("the pointer resting on somebody in the office brings up their peek beside it, and nobody is selected", inOffice && beside && !inOffice.shown.pinned && inOffice.shown.selected === null, q(inOffice ?? standing));
  await move(away);
  // (The name tag of somebody who is not on their way anywhere: a tag that walks out from under the pointer takes its peek along.)
  const tags = await at(`[...hotdesk.hud.tags].map(([id, t]) => { const s = hotdesk.subject(id); if (!s || s.agent.sub || s.person?.leaving || ["walk", "run"].includes(s.person?.fig.pose)) return null; const r = t.name.getBoundingClientRect(), p = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; return r.width && document.elementFromPoint(p.x, p.y)?.closest(".tag") === t.root ? { id, name: s.name, ...p } : null; }).filter(Boolean)`);
  let onTag = null;
  for (const tag of tags.slice(0, 4)) {
    await move(away);
    await move({ x: tag.x - 3, y: tag.y });
    await move(tag);
    const shown = await until(async () => { const now = await peek(); return now?.name === tag.name && now; }, 2000, 100);
    if (shown) { onTag = shown; break; }
  }
  check("and so does the pointer resting on their name tag", onTag && !onTag.pinned && onTag.selected === null, `${q(tags)} ${q(onTag)}`);
  await move(away);
  await sleep(150);

  // Not for whoever's card is open, and not while a menu is.
  await at(`hotdesk.select(${q(fourth)})`);
  await until(() => at(`hotdesk.hud.typing`), 5000);
  await sleep(900); // the picture moves over for the card
  const own = await at(`rowAt(${q(fourth)})`);
  if (own) { await move({ x: own.x - 8, y: own.y }); await move(own); }
  await sleep(1100);
  const forOpen = await peek();
  await move(away);
  const other = await at(`rowAt(${q(second)})`);
  await rightClick(other);
  const menu = await at(`(() => { const m = document.getElementById("menu"); return m.hidden ? null : [...m.querySelectorAll(".item")].map((n) => [n.querySelector(".name").textContent, n.classList.contains("off")]); })()`);
  const hostRow = await at(`rowAt(${q(host)})`);
  if (hostRow && !(await at(`Boolean(document.elementFromPoint(${hostRow?.x ?? 0}, ${hostRow?.y ?? 0})?.closest("#menu"))`))) { await move({ x: hostRow.x - 8, y: hostRow.y }); await move(hostRow); }
  await sleep(1100);
  const underMenu = await peek();
  check("no peek comes up for whoever's card is open, nor while a menu is", own && forOpen === null && menu && underMenu === null, `${q(forOpen)} ${q(underMenu)}`);

  // --- pinned from the menu, with a card open and the keyboard in its terminal ---
  check("their menu has \"Peek\" right after their terminal", menu && menu[0][0] === "Open their terminal" && menu[1][0] === "Peek" && menu[1][1] === false, q(menu));
  await click(await middle("#menu-peek"));
  const pinned = await pinnedUp();
  check("\"Peek\" pins it: it stays with the keyboard in it, offers their terminal, and the card that was open stays as it was",
    pinned && pinned.pinned && pinned.name === secondName && pinned.keys && pinned.events === "auto" && pinned.open === "Open their terminal" && pinned.selected === fourth, q(pinned));
  // What is selected in it stays selected: nothing is read, and so nothing rewritten, while somebody is copying.
  const held = await at(`(() => { getSelection().selectAllChildren(document.getElementById("peek-body")); return { text: getSelection().toString().length, asked: peeks.length }; })()`);
  await sleep(2300);
  const kept = await at(`({ text: getSelection().toString().length, asked: peeks.length, inside: document.getElementById("peek-body").contains(getSelection().anchorNode) })`);
  await at(`getSelection().removeAllRanges()`);
  const again = await until(() => at(`peeks.length > ${kept.asked}`), 3000, 100);
  check("what is selected in a pinned peek stays selected, with nothing read meanwhile, and the reading goes on once it is let go of",
    held.text > 0 && kept.text === held.text && kept.inside && kept.asked - held.asked <= 1 && again, q({ held, kept, again }));
  await move(away);
  await sleep(1300);
  const stays = await peek();
  await key("Escape", "Escape", 27);
  const back = await until(() => at(`peekNow() === null && hotdesk.hud.typing && hotdesk.selected === ${q(fourth)}`), 3000, 100);
  check("it stays when the pointer leaves, and Esc closes it and gives the keyboard back to the terminal it was taken from", stays?.pinned && back, q(stays));

  // ⇧⌘J: who needs you next, only looked at.
  await key("j", "KeyJ", 74, undefined, 12);
  const next = await pinnedUp();
  check("⇧⌘J pins the peek of who needs you next without going there", next && next.name === secondName && next.keys && next.selected === fourth, q(next));
  // A press anywhere else closes it, and that click does not go on to close the card.
  // (Somewhere the pointer is on the bare floor: on nobody, on no desk and on nothing that stands on one, which the pointer's own shape says.)
  let spot = null;
  for (const p of await at(`Array.from({ length: 17 }, (unused, row) => 80 + row * 45).flatMap((y) => Array.from({ length: 40 }, (unused, column) => ({ x: 30 + column * 34, y }))).filter((p) => document.elementFromPoint(p.x, p.y) === hotdesk.renderer.domElement).slice(0, 80)`)) {
    await move({ x: p.x + 1, y: p.y });
    await move(p);
    if (await at(`hotdesk.renderer.domElement.style.cursor === "" && document.elementFromPoint(${p.x}, ${p.y}) === hotdesk.renderer.domElement`)) { spot = p; break; }
  }
  await click(spot);
  const pressed = { peek: await peek(), selected: await at(`hotdesk.selected`), desk: await at(`!document.getElementById("deskpop").hidden`) };
  check("a press anywhere else closes it, and the card stays open", spot && pressed.peek === null && pressed.selected === fourth, `${q(spot)} ${q(next?.rect)} ${q(pressed)}`);
  await at(`hotdesk.hud.closeFloating()`); // (the click may have been on a desk, whose popover it opened)
  await at(`hotdesk.run("peek", ${q(second)})`);
  await pinnedUp();
  await click(await middle("#peek-open"));
  check("\"Open their terminal\" in a pinned peek opens it", await until(() => at(`peekNow() === null && hotdesk.selected === ${q(second)} && hotdesk.hud.typing`), 5000, 100), `selected: ${await at(`hotdesk.selected`)}`);
  await at(`hotdesk.run("peek", ${q(second)})`);
  await sleep(300);
  check("and nobody's peek is pinned whose terminal is open", (await peek()) === null);
  await at(`hotdesk.select(null)`);
  await sleep(900);

  // --- one of Claude Code's own helpers ---
  const helper = `${host}#pagecheck1`;
  const there = await at(`(() => { const p = hotdesk.people.people.get(${q(helper)}); if (!p) return null; hotdesk.run("lookAt", p.pos.x, p.pos.z); return { name: p.name, hidden: p.hidden }; })()`);
  await sleep(1500);
  const label = await at(`(() => { const t = hotdesk.hud.tags.get(${q(helper)}); if (!t) return null; const r = t.name.getBoundingClientRect(), p = { x: Math.round(r.left + 12), y: Math.round(r.top + r.height / 2) }; return { tool: t.tool.textContent, shown: getComputedStyle(t.tool).display !== "none", other: hotdesk.hud.tags.get(${q(`${host}#pagecheck2`)})?.tool.textContent, x: p.x, y: p.y, clear: document.elementFromPoint(p.x, p.y)?.closest(".tag") === t.root }; })()`);
  check("a helper's name tag says the tool it is in, and says none for one that is between tools", there && label && label.tool === "Grep" && label.shown && label.other === "", `${q(there)} ${q(label)}`);
  if (label?.clear) await click(label);
  else await at(`hotdesk.hud.tags.get(${q(helper)})?.name.click()`);
  const theirs = await pinnedUp();
  check("a click on one of Claude Code's own helpers pins the last of its transcript, and selects nobody: not its caller either",
    theirs && theirs.pinned && theirs.name === there.name && q(theirs.said) === q(["task", "tool", "result", "says"]) && theirs.tool === "Grep" && theirs.selected === null && !theirs.card
    && theirs.caption === "The last of their transcript" && /in Grep/.test(theirs.where) && theirs.what === "Find every caller of legacyRound()", q(theirs));
  check("and it offers its caller's terminal", theirs?.open === `Open ${hostName}'s terminal`, theirs?.open);
  await key("Escape", "Escape", 27);
  if (label?.clear) await rightClick(label);
  else await at(`hotdesk.hud.menuFor({ id: ${q(helper)} }, { x: 600, y: 400 })`);
  const theirMenu = await at(`(() => { const m = document.getElementById("menu"); return m.hidden ? null : { sub: m.querySelector("header span")?.textContent ?? "", items: [...m.querySelectorAll(".item .name")].map((n) => n.textContent) }; })()`);
  check("a helper's menu says the tool it is in, and \"Peek\" is its first item", theirMenu && /in Grep/.test(theirMenu.sub) && theirMenu.items[0] === "Peek", q(theirMenu));
  await key("Escape", "Escape", 27);
  await at(`hotdesk.run("peek", ${q(helper)})`);
  await pinnedUp();
  await click(await middle("#peek-open"));
  check("its caller's terminal is one click away", await until(() => at(`peekNow() === null && hotdesk.selected === ${q(host)}`), 5000, 100), `selected: ${await at(`hotdesk.selected`)}`);

  // A helper that has finished and gone: its pinned peek stays to be read, and is asked about once more and then not again.
  await at(`hotdesk.run("peek", ${q(`${host}#pagecheck2`)})`);
  const going = await pinnedUp();
  await at(`cast(${q(USAGE)}, { today: 96.55, gone: 2.5 }, true, 1)`);
  const left = await until(async () => { const p = await peek(); return p && /has left/.test(p.caption) && p; }, 4000, 100);
  await sleep(600);
  const sinceLeft = await asked();
  await sleep(2300);
  check("the pinned peek of a helper that has gone stays with what was read last and says that they have left; nothing more is asked about them",
    going && left && left.pinned && left.said.length > 0 && left.open === null && (await asked()) === sinceLeft && /has left/.test((await peek())?.caption ?? ""), `${q(left)} ${sinceLeft} ${await asked()}`);
  await key("Escape", "Escape", 27);

  // --- what it cost ---
  await until(() => at(`!document.getElementById("card-cost").hidden`), 3000, 100);
  const onCard = await at(`(() => { const c = document.getElementById("card-cost"); return { hidden: c.hidden, text: c.textContent, title: c.title, inside: c.getBoundingClientRect().right <= document.getElementById("card").getBoundingClientRect().right && document.getElementById("card-dismiss").getBoundingClientRect().right <= document.getElementById("card").getBoundingClientRect().right }; })()`);
  check("a card says what its session has cost so far, as an estimate at list price, with the model's time and the lines, and one sum for a session of today's",
    onCard && !onCard.hidden && /≈ \$84\.30 today/.test(onCard.text) && /model 2 h 13/.test(onCard.text) && /\+3,474 −189/.test(onCard.text) && /estimate/.test(onCard.title) && /list price/.test(onCard.title) && onCard.inside, q(onCard));
  await at(`hotdesk.select(${q(second)})`);
  const older = await until(() => at(`hotdesk.selected === ${q(second)} && /9\\.75/.test(document.getElementById("card-cost").textContent) && document.getElementById("card-cost").textContent`), 3000, 100);
  check("and today's share beside it for a session that is older", older && /≈ \$21\.40/.test(older) && /\$9\.75 today/.test(older), older);
  await at(`hotdesk.select(${q(fourth)})`);
  check("and nothing for a session that has not said", await until(() => at(`hotdesk.selected === ${q(fourth)} && document.getElementById("card-cost").hidden`), 3000, 100));
  const bar = await at(`(() => { const b = document.getElementById("bill-open"), w = (id) => document.getElementById(id).firstElementChild.style.width; return { hidden: b.hidden, sum: document.getElementById("bill-sum").textContent, word: document.getElementById("bill-word").textContent, five: w("bill-fiveHour"), seven: w("bill-sevenDay"), spend: w("bill-spend"), levels: ["fiveHour", "sevenDay", "spend"].map((key) => document.getElementById("bill-" + key).dataset.level), title: b.title }; })()`);
  check("the top bar has what the day has cost as the feed says it, whoever has left among it, and how much of each limit is used: the five-hour, the seven-day and a gateway's spend limit",
    bar && !bar.hidden && bar.sum === "≈ $96.55" && bar.word === "today" && bar.five === "37%" && bar.seven === "90%" && bar.spend === "100%" && q(bar.levels) === q(["", "high", "full"]) && /list price/.test(bar.title), q(bar));
  // The sum gives way where the top bar has too little room for the place's name (a long name, a wide font,
  // a card open beside it): then the bill is opened by name, as the palette does it.
  const gaveWay = await at(`document.getElementById("bill-open").dataset.gone ?? ""`);
  if (!(await click(await middle("#bill-open")))) await at(`hotdesk.hud.act("bill")`);
  check("the sum in the top bar is there to be clicked, or has given way whole to the place's name", (await at(`!document.getElementById("bill").hidden`)) && (/\ball\b/.test(gaveWay) || (await at(`document.getElementById("bill-open").getAttribute("aria-expanded") === "true"`))), gaveWay);
  const bill = await at(`(() => { const b = document.getElementById("bill"); return b.hidden ? null : { total: document.getElementById("bill-total").textContent, rows: [...b.querySelectorAll(".who")].map((n) => [n.querySelector("b").textContent, n.querySelector(".sum").textContent, n.querySelector(".whole").textContent]), limits: [...b.querySelectorAll(".limit")].map((n) => [n.querySelector(".name").textContent, n.querySelector(".sum").textContent, n.querySelector(".until").textContent]), note: document.getElementById("bill-note").textContent, selected: hotdesk.selected }; })()`);
  check("a click on it lists who cost what today, the dearest first and then those who have left, each limit with when it starts anew, and says that it is an estimate",
    bill && bill.total === "≈ $96.55" && q(bill.rows.map((r) => r.slice(0, 2))) === q([[hostName, "$84.30"], [secondName, "$9.75"], [staff.names[2], "$1.50"], ["Those who have left", "$2.50"]]) && bill.rows[1][2] === "of $21.40" && bill.rows[2][2] === "so far"
    && q(bill.limits.map((l) => l.slice(0, 2))) === q([["Five-hour limit", "37 %"], ["Seven-day limit", "90 %"], ["Spend limit", "112 %"]]) && bill.limits.every((l) => /starts anew at /.test(l[2])) && /^\$224\.00 of \$200\.00 · monthly · /.test(bill.limits[2][2])
    && /estimate/.test(bill.note) && /not known/.test(bill.note) && bill.selected === fourth, q(bill));
  await key("Escape", "Escape", 27);
  check("Esc closes it, and the keyboard is back in the terminal", await until(() => at(`document.getElementById("bill").hidden && hotdesk.hud.typing`), 3000, 100));
  await at(`cast(${q(USAGE)}, null)`);
  check("a feed that does not say what the day has cost has the shares of today that are known added up in the page", await until(() => at(`document.getElementById("bill-sum").textContent === "≈ $94.05" && document.getElementById("bill-word").textContent === "today"`), 3000, 100), await at(`document.getElementById("bill-open").textContent`));
  await at(`cast(null, { today: 138.07, gone: 0 })`);
  check("where Claude Code tells of no limit the sum stands by itself, with no bar beside it", await until(() => at(`document.getElementById("bill-sum").textContent === "≈ $138.07" && document.getElementById("bill-meters").hidden && !document.getElementById("bill-open").hidden`), 3000, 100), await at(`document.getElementById("bill-open").outerHTML`));
  await at(`cast(null, null, false)`);
  check("with no session saying what it cost and no limit known, the top bar has no sum", await until(() => at(`document.getElementById("bill-open").hidden`), 3000, 100));
  await at(`hotdesk.select(null)`);
}
