// What the server says of helpers, of what a session costs and of the limits, and the peek:
// the feed's fields and POST /api/peek, against the demo. Nothing here needs the page.
//
// The demo's people change by themselves, so whoever is looked at is hired for it: somebody
// who is told to get helpers calls two in at once (server/demo.js), and is sent home at the end.
export default async function server({ check, until, q, post, ask }) {
  const state = async () => JSON.parse((await ask("GET", "/api/state")).text);
  const peek = async (id, origin) => {
    const answer = await post("/api/peek", { id }, origin);
    let body = {};
    try { body = JSON.parse(answer.text); } catch { /* a refusal has no body */ }
    return { status: answer.status, ...body };
  };
  const amount = (n) => Number.isFinite(n) && n >= 0;
  const window = (w) => w && w.used >= 0 && w.used <= 1 && w.resets > Date.now();

  // --- the feed ------------------------------------------------------------------------------
  const first = await state();
  check("the feed says how much of the five-hour and the seven-day limit is used and when each starts anew, and that no gateway sets a spend limit",
    window(first.usage?.fiveHour) && window(first.usage?.sevenDay) && first.usage.spend === null, q(first.usage));
  const paid = first.agents.filter((a) => a.cost);
  check("people carry what their session has cost: five numbers, today's share no more than the whole",
    paid.length >= 3 && paid.every((a) => a.person && ["usd", "today", "apiMs", "added", "removed"].every((key) => amount(a.cost[key])) && a.cost.today <= a.cost.usd), q(paid.map((a) => [a.id, a.cost])));
  check("what is no person has cost nothing, and nothing is known of whoever works on another machine",
    first.agents.filter((a) => !a.person || a.machine).every((a) => a.cost === null) && first.agents.some((a) => !a.person), q(first.agents.filter((a) => !a.person || a.machine).map((a) => [a.id, a.cost])));
  const sum = (agents) => agents.reduce((total, a) => total + (a.cost?.today ?? 0), 0);
  check("the day's bill is what those here have cost today and what those who have left had",
    amount(first.spent?.gone) && Math.abs(first.spent.today - first.spent.gone - sum(first.agents)) < 0.001, `${q(first.spent)} against ${sum(first.agents)}`);

  // --- somebody with two helpers --------------------------------------------------------------
  const folder = first.agents.find((a) => a.person && !a.machine && !a.parent)?.cwd;
  const hired = JSON.parse((await post("/api/hire", { folder, prompt: "Ask two helpers to look at the rounding" })).text);
  const host = async () => (await state()).agents.find((a) => a.id === hired.id);
  const began = await host();
  check("somebody told to get helpers has two, each with a type, a task, the tool it is in or none, and since when",
    began?.subs.length === 2 && began.subs.every((s) => typeof s.id === "string" && typeof s.type === "string" && typeof s.desc === "string" && (s.tool === null || typeof s.tool === "string") && Math.abs(Date.now() - s.since) < 60_000), q(began?.subs));
  if (!began?.subs.length) return;

  // --- a peek at a terminal -------------------------------------------------------------------
  const screen = await peek(hired.id);
  check("a peek at somebody is their screen as text: a row a string, no wider and no taller than their terminal",
    screen.status === 200 && screen.ok === true && screen.kind === "screen" && screen.cols === began.cols && screen.rows === began.rows
    && Array.isArray(screen.lines) && screen.lines.length > 0 && screen.lines.length <= screen.rows && screen.lines.every((row) => typeof row === "string" && [...row].length <= screen.cols), q({ ...screen, lines: screen.lines?.length }));
  check("the screen is theirs: it names their terminal and the helpers they called in, and has the box to type in right across it",
    screen.lines?.some((row) => row.includes(`demo terminal ${hired.id}`)) && began.subs.every((s) => screen.lines.some((row) => row.includes(s.desc))) && screen.lines.includes("─".repeat(screen.cols)), q(screen.lines?.filter(Boolean).slice(0, 12)));
  const after = await host();
  check("and nobody was selected for it: their terminal has the size it had", after?.cols === began.cols && after.rows === began.rows, q([after?.cols, after?.rows]));
  const shell = first.agents.find((a) => !a.person);
  const prompt = await peek(shell.id);
  check("a shell's screen can be peeked at too, and ends where its last row does", prompt.kind === "screen" && prompt.lines.length > 0 && prompt.lines.every((row) => row === row.trimEnd()) && prompt.lines.at(-1) !== "", q(prompt));

  // --- a peek at a helper ---------------------------------------------------------------------
  const sub = began.subs[1], subId = `${hired.id}#${sub.id}`;
  const KINDS = ["task", "says", "tool", "result"];
  const sound = (lines) => Array.isArray(lines) && lines.length > 0 && lines.length <= 12
    && lines.every((line, k) => KINDS.includes(line.kind) && typeof line.text === "string" && [...line.text].length <= 300 && Number.isFinite(line.at) && (k === 0 || line.at >= lines[k - 1].at));
  const told = await peek(subId);
  check("a peek at a helper is the end of its transcript, oldest first, beginning with what it was told",
    told.status === 200 && told.kind === "transcript" && sound(told.lines) && told.lines[0].kind === "task", q(told));
  // It gets on by itself: a tool, what came back, a word in between. Looked at between two
  // looks at the feed that agree, so that no step falls between the feed and the transcript.
  const moved = await until(async () => {
    const before = (await host())?.subs.find((s) => s.id === sub.id), now = await peek(subId), since = (await host())?.subs.find((s) => s.id === sub.id);
    if (before?.tool !== since?.tool || !(now.lines?.length > told.lines.length) || !now.lines.some((line) => line.kind === "tool")) return null;
    return { feed: before ? before.tool : "gone", lines: now.lines };
  }, 25_000, 400);
  check("its transcript grows while it works, a dozen things at most, and names the tools it used",
    moved && sound(moved.lines) && moved.lines.some((line) => line.kind === "tool" && line.text.startsWith(`${line.name} `)), q(moved));
  const last = moved?.lines.at(-1);
  check("and the tool the feed says it is in is the one its transcript ends in, none when it ends in something else",
    moved && (moved.feed === "gone" || moved.feed === (last.kind === "tool" ? last.name : null)), q({ feed: moved?.feed, last }));
  const later = await host();
  check("what its helpers do, the one who called them in pays for: their session has cost more than it had, all of it today",
    later?.cost?.usd > began.cost?.usd && later.cost.today === later.cost.usd && later.cost.apiMs > began.cost.apiMs, `${q(began.cost)} then ${q(later?.cost)}`);

  // --- what is refused ------------------------------------------------------------------------
  check("a peek at nobody, at a helper nobody has and without saying at whom is a 404",
    (await peek("nobody")).status === 404 && (await peek(`${hired.id}#nobody`)).status === 404 && (await peek(`nobody#${sub.id}`)).status === 404 && (await peek()).status === 404);
  check("and a peek is for Hotdesk's own page only", (await peek(hired.id, null)).status === 403 && (await peek(hired.id, "http://evil.example")).status === 403);

  // --- gone home ------------------------------------------------------------------------------
  const bill = (await state()).spent, owed = (await host())?.cost?.today ?? 0;
  await post("/api/dismiss", { id: hired.id });
  const closed = await state();
  check("whoever is sent home stays on the day's bill",
    !closed.agents.some((a) => a.id === hired.id) && closed.spent.gone >= bill.gone + owed - 0.001 && Math.abs(closed.spent.today - closed.spent.gone - sum(closed.agents)) < 0.001, `${q(bill)} then ${q(closed.spent)}, owed ${owed}`);
  check("and with them their helpers are nobody any more", (await peek(subId)).status === 404);
}
