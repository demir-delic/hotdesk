// A made-up afternoon for `npm run demo`: agents that cycle through every state the office
// can show, without touching herdr-core. Good for showing the office to someone, and for
// working on behaviour that real agents only rarely produce (approvals, sub-agents, exits).
//
// Its agents are ready-made: they carry every field the page gets for a real one, including
// what the features in server/features/ add from the Claude Code hook (`tool`, `subs`,
// `context`), from its status line (`cost`) and from labels (`note`). Besides people there are
// terminals that are not people (a shell beside an agent, a dev server in a space of its own),
// one agent on another machine, and now and then a usage limit.
//
// What a real office reads, this one makes up as well: a screen for everybody (`read`, which
// is what a peek shows: the size a terminal has when nobody views it, a conversation that
// grows with every step of work, a dialog where the prompt would be), for every built-in
// sub-agent a tool that changes and a transcript that grows with it (`transcript`), what each
// session has cost, which grows while somebody works, what the day has cost (`spent`) and
// how much of the two limits is used (`usage`).
import { EventEmitter } from "node:events";
import { basename } from "node:path";
import { DemoViewer, broken, typed } from "./demo-term.js";

const SPACES = [
  { name: "claims-api", tabs: ["fix flaky payout test", "upgrade spring boot", "2"] },
  { name: "policy-portal", tabs: ["dark mode", "a11y audit"] },
  { name: "herdr-office", tabs: ["1"] },
  { name: "infra", tabs: ["rotate certs"] },
];

const WORK = [
  "Reading src/payout/PayoutService.kt",
  "Running the payout test suite",
  "Searching for usages of legacyRound()",
  "Editing PayoutServiceTest.kt",
  "Checking the CI logs for the last three runs",
  "Thinking about the rounding edge case",
  "Running gradle build",
  "Fetching the Spring Boot migration guide",
];
const ASKS = [
  { kind: "permission", msg: "Run `gradle test --tests PayoutServiceTest`?" },
  { kind: "permission", msg: "Edit build.gradle.kts?" },
  { kind: "question", msg: "Keep the old rounding behind a flag, or remove it?" },
  { kind: "permission", msg: "Run `git push origin fix/payout-rounding`?" },
  { kind: "auth", msg: "Login to the artifact registry expired" },
];

// The tool each of those lines means, as the Claude Code hook would name it (null: just thinking).
const TOOLS = ["Read", "Bash", "Grep", "Edit", "Bash", null, "Bash", "WebFetch"];
const JOBS = WORK.map((msg, i) => ({ msg, tool: TOOLS[i] }));
// What each of those steps leaves on the screen, as Claude Code draws a tool call and what came
// back. Some rows are long: a terminal nobody views is 200 columns wide, and so are its rows.
const SHOWS = new Map([
  ["⏺ Read(src/main/kotlin/payout/PayoutService.kt)", "  ⎿  Read 214 lines"],
  ["⏺ Bash(gradle test --tests PayoutServiceTest)", "  ⎿  > Task :test", "     PayoutServiceTest > rounds half up at the cent boundary FAILED",
    "         org.opentest4j.AssertionFailedError: expected: <12.35> but was: <12.34> at app//com.example.claims.payout.PayoutServiceTest.roundsHalfUpAtTheCentBoundary(PayoutServiceTest.kt:41)",
    "     7 tests completed, 1 failed"],
  ["⏺ Search(pattern: \"legacyRound\\(\", path: \"src\")", "  ⎿  Found 4 files", "     src/main/kotlin/payout/PayoutService.kt", "     src/main/kotlin/payout/PayoutMath.kt",
    "     src/main/kotlin/payout/RefundService.kt", "     src/test/kotlin/payout/PayoutServiceTest.kt"],
  ["⏺ Update(src/test/kotlin/payout/PayoutServiceTest.kt)", "  ⎿  Updated src/test/kotlin/payout/PayoutServiceTest.kt with 6 additions and 2 removals",
    "       41 -    assertEquals(BigDecimal(\"12.34\"), service.payout(claim))", "       41 +    assertEquals(BigDecimal(\"12.35\"), service.payout(claim))"],
  ["⏺ Bash(gh run list --workflow ci.yml --limit 3)", "  ⎿  completed  failure  Fix payout rounding         ci  fix/payout-rounding  push  11873422019  4m12s  about 2 hours ago",
    "     completed  success  Upgrade Spring Boot to 3.5  ci  main                 push  11871990342  3m58s  about 3 hours ago",
    "     completed  failure  Fix payout rounding         ci  fix/payout-rounding  push  11869001277  4m09s  about 17 hours ago"],
  ["⏺ The amount is rounded twice: once in PayoutMath.legacyRound() and again when the payout is written, so 12.345 leaves as 12.34 where the test, and the customer, expect 12.35."],
  ["⏺ Bash(gradle build)", "  ⎿  BUILD SUCCESSFUL in 38s", "     12 actionable tasks: 5 executed, 7 up-to-date"],
  ["⏺ Fetch(https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.5-Release-Notes)", "  ⎿  Received 84.2KB (200 OK)"],
].map((rows, i) => [WORK[i], rows]));
const KEPT = 60; // rows of conversation kept for a screen

// Built-in sub-agents. herdr-core never sees these; the real ones are known from the hook, and
// what each has done so far is in a transcript of its own. Here each has what it was asked
// (`task`) and goes through `steps` for as long as it works: something it says, or a tool
// with the one thing that says what it is at and with what comes back.
const SUBS = [
  {
    type: "Explore", desc: "Find every caller of legacyRound()",
    task: "Find every place in this repository that calls legacyRound(), directly or through PayoutMath. For each one say which file and function it is in and whether the result is rounded again afterwards. Do not change anything.",
    steps: [
      ["says", "I'll search for the name first, then read each caller."],
      ["Grep", "legacyRound\\(", "src/main/kotlin/payout/PayoutService.kt:88\nsrc/main/kotlin/payout/PayoutMath.kt:14\nsrc/main/kotlin/payout/RefundService.kt:132\nsrc/test/kotlin/payout/PayoutServiceTest.kt:41"],
      ["Read", "src/main/kotlin/payout/PayoutMath.kt", "    12\t/** Rounds to the cent the way the old ledger did: half down. */\n    13\t@Deprecated(\"use Money.round()\")\n    14\tfun legacyRound(amount: BigDecimal): BigDecimal = amount.setScale(2, RoundingMode.HALF_DOWN)"],
      ["Read", "src/main/kotlin/payout/PayoutService.kt", "    86\t    fun payout(claim: Claim): BigDecimal {\n    87\t        val gross = claim.amount * claim.share\n    88\t        return write(legacyRound(gross))\n    89\t    }"],
      ["says", "PayoutService.payout() rounds with legacyRound() and then write() rounds once more, half up. That is the double rounding. RefundService next."],
      ["Read", "src/main/kotlin/payout/RefundService.kt", "   130\t    private fun refundOf(payment: Payment): BigDecimal {\n   131\t        val part = payment.amount * payment.refundable\n   132\t        return legacyRound(part)\n   133\t    }"],
      ["Glob", "src/**/*Round*.kt", "src/main/kotlin/payout/PayoutMath.kt\nsrc/main/kotlin/money/RoundingPolicy.kt"],
    ],
  },
  {
    type: "general-purpose", desc: "Run the integration tests and report the failures",
    task: "Run the integration tests of the claims API (gradle integrationTest) and report every failure: the test, the assertion and the line. If the database container does not come up, say so and stop; do not try to fix anything.",
    steps: [
      ["Bash", "docker compose up -d postgres", " Container claims-api-postgres-1  Started"],
      ["Bash", "gradle integrationTest", "> Task :integrationTest\n\nPayoutFlowIT > pays out a split claim FAILED\n    org.opentest4j.AssertionFailedError at PayoutFlowIT.kt:77\n\n31 tests completed, 1 failed\n\nFAILURE: Build failed with an exception."],
      ["says", "One of 31 fails: PayoutFlowIT, \"pays out a split claim\". I'll read the report for the assertion."],
      ["Read", "build/reports/tests/integrationTest/classes/PayoutFlowIT.html", "expected: <24.69> but was: <24.68>\n\tat com.example.claims.payout.PayoutFlowIT.paysOutASplitClaim(PayoutFlowIT.kt:77)"],
      ["Bash", "gradle integrationTest --tests PayoutFlowIT --info", "PayoutFlowIT > pays out a split claim FAILED\n    expected: <24.69> but was: <24.68>\n1 test completed, 1 failed"],
      ["says", "It fails the same way when run alone, so it is not the order of the tests. A cent is lost when the claim is split in two."],
      ["Edit", "notes/integration-failures.md", "The file notes/integration-failures.md has been updated."],
    ],
  },
  {
    type: "Plan", desc: "Plan the Spring Boot 3.5 upgrade",
    task: "Plan the upgrade of this service from Spring Boot 3.3 to 3.5: what has to change in build.gradle.kts, which of our own code the release notes touch, and in which order to do it so that every step can be released by itself. Read, do not edit.",
    steps: [
      ["Read", "build.gradle.kts", "plugins {\n    id(\"org.springframework.boot\") version \"3.3.6\"\n    id(\"io.spring.dependency-management\") version \"1.1.6\"\n    kotlin(\"jvm\") version \"2.0.21\"\n}"],
      ["WebFetch", "https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-3.5-Release-Notes", "Upgrading from Spring Boot 3.4: spring.data.redis.url is no longer… (84.2KB)"],
      ["Grep", "management\\.endpoint", "src/main/resources/application.yml:41\nsrc/main/resources/application-prod.yml:12"],
      ["says", "Two of the changes reach us: the actuator's heapdump endpoint is closed by default from 3.5, and the Redis URL property moved. Neither blocks 3.4."],
      ["Read", "src/main/resources/application.yml", "management:\n  endpoints:\n    web:\n      exposure:\n        include: health,info,prometheus,heapdump"],
      ["says", "So: 3.3 to 3.4 first, with nothing but the version. Then the two properties. Then 3.5."],
    ],
  },
  {
    type: "Explore", desc: "Where is the payout rounding configured?",
    task: "Find out where the rounding mode for payouts is configured: a property, a bean, a constant. Say which file wins when more than one says something.",
    steps: [
      ["Grep", "RoundingMode", "src/main/kotlin/money/RoundingPolicy.kt:9\nsrc/main/kotlin/payout/PayoutMath.kt:14\nsrc/main/kotlin/config/MoneyConfig.kt:22"],
      ["Read", "src/main/kotlin/config/MoneyConfig.kt", "    20\t    @Bean\n    21\t    fun roundingPolicy(@Value(\"\\${claims.money.rounding:HALF_UP}\") mode: String) =\n    22\t        RoundingPolicy(RoundingMode.valueOf(mode))"],
      ["Grep", "claims\\.money\\.rounding", "src/main/resources/application.yml:63:    rounding: HALF_UP"],
      ["says", "The mode is the property claims.money.rounding, HALF_UP unless set. PayoutMath.legacyRound() ignores it and is HALF_DOWN on its own."],
      ["Read", "src/main/kotlin/money/RoundingPolicy.kt", "     7\t/** How amounts are rounded to the cent, for everything that goes through Money. */\n     8\tclass RoundingPolicy(val mode: RoundingMode) {\n     9\t    fun round(amount: BigDecimal): BigDecimal = amount.setScale(2, mode)"],
    ],
  },
  {
    type: "code-reviewer", desc: "Review the payout diff",
    task: "Review the diff of the branch fix/payout-rounding against main. Look for anything that changes an amount a customer is paid, and for tests that pass for the wrong reason.",
    steps: [
      ["Bash", "git diff main...fix/payout-rounding --stat", " src/main/kotlin/payout/PayoutService.kt         |  9 +++++----\n src/test/kotlin/payout/PayoutServiceTest.kt     | 14 ++++++++++++--\n 2 files changed, 17 insertions(+), 6 deletions(-)"],
      ["Bash", "git diff main...fix/payout-rounding -- src/main", "-        return write(legacyRound(gross))\n+        return write(policy.round(gross))"],
      ["Read", "src/test/kotlin/payout/PayoutServiceTest.kt", "    39\t    @Test\n    40\t    fun `rounds half up at the cent boundary`() {\n    41\t        assertEquals(BigDecimal(\"12.35\"), service.payout(claim))"],
      ["says", "The change is right for payouts. RefundService still calls legacyRound(), so a refund of a payout can now differ from it by a cent."],
      ["Grep", "legacyRound", "src/main/kotlin/payout/PayoutMath.kt:14\nsrc/main/kotlin/payout/RefundService.kt:132"],
    ],
  },
];
const TOLD = 12; // things of a transcript that a look at it gets
const HELP = /\b(helpers?|sub-?agents?)\b/i; // what somebody is told who is to call helpers in
const HELPERS = 40; // transcripts kept, of helpers at work and of those that have left
const NOTES = [
  "When you are done: run the integration tests as well.",
  "Afterwards, write down what changed in CHANGELOG.md.",
  "Next, check whether the old flag is still read anywhere.",
];
// A usage limit. This is what Claude Code 2.1.335 tells herdr-core when a turn ends on one, as
// far as its code shows: state "error", no kind, and its own sentence as the message.
const LIMIT = { kind: null, msg: "You've hit your session limit · resets 6pm" };
// What Claude Code 2.1.335 reports while it asks whether a folder it has not seen is trusted,
// and what is on its screen then (recorded on 2026-12-05): two choices without numbers, the
// cursor on "No, exit".
const TRUST = { kind: "permission", msg: "trust this folder" };
const trustScreen = (folder, onYes = false) => `${"─".repeat(100)}\n Accessing workspace:\n\n ${folder}\n\n Quick safety check: Is this a project you created or one you trust? (Like your own code, a well-known\n open source project, or work from your team). If not, take a moment to review what's in this folder first.\n\n Claude Code'll be able to read, edit, and execute files here.\n\n Security guide\n\n ${onYes ? "  " : "❯ "}No, exit\n ${onYes ? "❯ " : "  "}Yes, I trust this folder\n\n Enter to confirm · Esc to cancel\n`;
// Where herdr-core puts a file sent with terminal.put.
const FILES = "/Users/demo/.local/state/herdr-core/default/files";

// The folders of the demo's made-up computer, for the hire form to find (features/folders.js):
// each project its agents work in, a few nobody works in yet, and what else a home folder has.
const HOME = "/Users/demo";
const PROJECT = { docs: {}, src: { main: {}, test: {} }, scripts: {} };
const DISK = {
  Applications: {},
  Users: {
    Shared: {},
    demo: {
      ".config": { herdr: {} },
      Desktop: {},
      Documents: { invoices: {}, "meeting notes": {} },
      Downloads: {},
      source: {
        ...Object.fromEntries([...SPACES.map((space) => space.name), "claims-web", "docs-site", "playground", "policy-admin", "pricing-model"].map((name) => [name, PROJECT])),
      },
    },
  },
  tmp: {},
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const HOUR = 3_600_000;
const money = (usd) => Math.round(usd * 1e4) / 1e4;
/** What a session has cost, as Hotdesk would have it from Claude Code's status line. `earlier`: how much of it before today. */
const cost = (usd, earlier = 0, apiMs = usd * 95_000, added = Math.round(usd * 31), removed = Math.round(usd * 9)) => ({ usd, today: money(usd - earlier), apiMs: Math.round(apiMs), added, removed });

export class DemoCore extends EventEmitter {
  up = true;
  #agents = [];
  #nextId = 2;
  #timer = null;
  #ticks = 0;
  #unasked = 0; // ticks since somebody last waited for an answer that has choices
  #files = new Map(); // terminal -> names of the files put beside it
  #asking = new Map(); // terminal at the trust dialog -> the first message that waits behind it
  #onYes = new Set(); // those of them whose cursor has been moved down to "Yes, I trust this folder"
  #log = new Map(); // terminal -> the rows of conversation on its screen since it was last told something
  #told = new Map(); // sub-agent id -> { of: whose it is, steps, k, result, lines }: its transcript, and where in its script it is
  #gone = 0; // what those who have left had cost today
  #limits = { fiveHour: { used: 0.37, resets: Date.now() + 2.2 * HOUR, lasts: 5 * HOUR }, sevenDay: { used: 0.62, resets: Date.now() + 76 * HOUR, lasts: 168 * HOUR } };

  start() {
    const now = Date.now();
    for (const space of SPACES) {
      space.tabs.forEach((tab, i) => {
        this.#agents.push(this.#make(space.name, tab, { created: now - 3_600_000 - i * 60_000 }));
      });
    }
    // A varied opening scene: two already waiting on the person, one finished, some idle, and
    // desks with little paper on them and with a lot (`context`).
    const [a, b, c, d, e, f, g] = this.#agents;
    // What each session has cost goes with how much paper is on the desk; one of them has picked
    // up what was begun yesterday, so only a part of what it cost is today's.
    Object.assign(a, { state: "working", ...JOBS[1], since: now - 240_000, context: 0.41, cost: cost(4.18) });
    Object.assign(b, { state: "blocked", ...ASKS[1], since: now - 95_000, context: 0.27, cost: cost(2.05) });
    Object.assign(c, { state: "idle", since: now - 1_500_000, context: 0.88, cost: cost(21.4, 11.65) });
    // One has two built-in sub-agents out, at work for half a minute already.
    Object.assign(d, { state: "working", msg: "Waiting for 2 agents", tool: "Agent", since: now - 30_000, context: 0.63, cost: cost(9.37) });
    d.subs = [this.#sub(d, SUBS[0], now - 30_000, 3), this.#sub(d, SUBS[1], now - 26_000, 2)];
    Object.assign(e, { state: "blocked", ...ASKS[2], since: now - 20_000, context: 0.12, cost: cost(0.66) });
    Object.assign(f, { state: "done", since: now - 50_000, title: "Trace the floor plan into a layout", context: 0.55, cost: cost(6.9) });
    Object.assign(g, { state: "idle", since: now - 120_000, context: 0.07, cost: cost(0.31) });
    // One agent has called in two helpers (terminals of their own, started with `hc run`).
    this.#agents.push(this.#make(a.space, a.tab, { ...this.#beside(a), state: "working", msg: "Reviewing the diff", tool: "Read", title: "review payout diff", context: 0.09, cost: cost(0.48) }));
    this.#agents.push(this.#make(a.space, a.tab, { ...this.#beside(a), state: "working", msg: "Running integration tests", tool: "Bash", title: "integration tests", context: 0.05, cost: cost(0.22) }));
    // Someone on another machine (addressed as machine/t7), with a note waiting on the desk. A
    // status line there talks to that machine, not to this Hotdesk: what they cost is not known.
    this.#agents.push(this.#make("pricing-model", "backtest", {
      id: "homeoffice/t3", machine: "homeoffice", cwd: "/home/demo/source/pricing-model", created: now - 5_400_000,
      state: "working", ...JOBS[6], since: now - 400_000, context: 0.34, note: NOTES[0],
    }));
    // Everybody has been at something: the more paper, the more of it is still on the screen.
    for (const x of this.#agents) for (let n = Math.ceil((x.context ?? 0) * 5); n > 0; n--) this.#show(x, pick(WORK));
    this.#show(d, d.msg);
    // Terminals that are not people: a shell in a tab beside an agent, and a space with no
    // agent at all whose shell runs a dev server.
    this.#agents.push(this.#shell(f.space, "2", { program: "zsh", title: "zsh", created: now - 3_000_000 }));
    this.#agents.push(this.#shell("docs-site", "1", { program: "node", title: "npm run dev", created: now - 7_200_000 }));
    this.#emit();
    this.#timer = setInterval(() => this.#tick(), 3500);
  }

  stop() {
    clearInterval(this.#timer);
  }

  get agents() {
    return this.#agents;
  }

  /** The home folder of the demo's made-up computer: what "~" stands for in its hire form. */
  home = HOME;

  /** The names of the folders in a folder of the made-up computer, or null when it has no such folder. Nothing on the real disk is looked at. */
  folders(dir) {
    let at = DISK;
    for (const name of dir.split("/").filter(Boolean)) {
      if (!Object.hasOwn(at, name)) return null;
      at = at[name];
    }
    return Object.keys(at);
  }

  /**
   * A terminal's screen as text, as herdr-core gives it: a row a line, nothing at the end of a
   * row that is blank, and no blank rows after the last one that says something.
   */
  async read(id) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a) throw new Error("no such terminal");
    let rows;
    if (this.#asking.has(id)) rows = trustScreen(a.cwd, this.#onYes.has(id)).split("\n");
    else if (!a.person) {
      rows = a.program === "node"
        ? [`demo@office ${a.space} % npm run dev`, "", `> ${a.space}@1.0.0 dev`, "> vite", "", "  VITE v6.0.3  ready in 412 ms", "", "  ➜  Local:   http://localhost:5173/", "  ➜  press h + enter to show help"]
        : [...typed(this, id).flatMap((text) => [`demo@office ${a.space} % ${text}`, ""]), `demo@office ${a.space} %`];
    } else rows = this.#screen(a);
    return rows.map((row) => row.trimEnd()).join("\n").trimEnd();
  }

  /**
   * The screen of a Claude Code that fills its terminal, at the size the terminal has: the
   * conversation from the top, and at the bottom the box to type in, or the dialog that
   * stands in its place while it asks something.
   */
  #screen(a) {
    const w = a.cols ?? 200, h = a.rows ?? 120;
    const top = [` ✻ Claude Code   demo terminal ${a.id}`, `   ${a.cwd}`, "", `> ${a.title}`, ""];
    for (const text of typed(this, a.id)) top.push(...broken(text, w - 4).map((row, i) => `${i ? " " : ">"} ${row}`), "");
    top.push(...(this.#log.get(a.id) ?? []));
    if (a.state === "working") top.push(`✻ ${a.msg || "Working…"} (esc to interrupt)`);
    else if (a.state === "done") top.push("⏺ Done.");
    else if (a.state === "error") top.push(`⏺ ${a.msg || "Something went wrong"}`);
    const rule = "─".repeat(w);
    const bottom = a.state !== "blocked" ? [rule, "❯", rule, "  ⏵⏵ demo · nothing typed here leaves the office"]
      : a.kind === "auth" ? [rule, ` ${a.msg}`, "", " Run /login to sign in again."]
      : a.kind === "question" ? [rule, ` ${a.msg}`, "", " ❯ 1. Keep it behind a flag", "   2. Remove it", "   3. Something else"]
      : [rule, ` ${a.msg}`, "", " ❯ 1. Yes", "   2. Yes, and don't ask again", "   3. No, and tell Claude what to do differently (esc)"];
    const room = Math.max(0, h - bottom.length);
    const body = top.slice(-room).map((row) => [...row].slice(0, w).join("")); // the oldest rows have scrolled away
    while (body.length < room) body.push("");
    return [...body, ...bottom];
  }

  /** The rows of conversation on somebody's screen since they were last told something, oldest first: the tool calls and what came back. */
  conversation(id) {
    return this.#log.get(id) ?? [];
  }

  /** A step of work goes onto the screen of whoever does it: the tool call and what came back, as Claude Code draws them. */
  #show(a, msg) {
    const rows = SHOWS.get(msg) ?? (/^Waiting for \d/.test(msg) ? a.subs.map((sub) => `⏺ Agent(${sub.desc})`) : null);
    if (!rows || !a.person) return;
    const log = this.#log.get(a.id) ?? this.#log.set(a.id, []).get(a.id);
    log.push(...rows, "");
    if (log.length > KEPT) log.splice(0, log.length - KEPT);
  }

  /**
   * The last things in the transcript of one of somebody's built-in sub-agents, oldest first,
   * as server/features/peek.js reads them from a real one; null when there is no such helper.
   * One that has left can still be read, as its file could.
   */
  transcript(id, subId) {
    const told = this.#told.get(subId);
    return told?.of === id ? told.lines.slice(-TOLD).map((line) => ({ ...line })) : null;
  }

  /**
   * How much of the two limits is used, as a status line says it: account-wide, and each
   * starts anew when its time is up. `spend` is the limit a gateway sets: the demo has none.
   */
  usage() {
    const now = Date.now();
    const said = Object.entries(this.#limits).map(([name, limit]) => {
      if (limit.resets <= now) Object.assign(limit, { used: 0.01, resets: now + limit.lasts });
      return [name, { used: Math.round(limit.used * 1000) / 1000, resets: limit.resets }];
    });
    return { ...Object.fromEntries(said), spend: null };
  }

  /** What the day has cost, by everybody Hotdesk heard: those here, and those who have left (`gone`). */
  spent() {
    return { today: money(this.#agents.reduce((sum, x) => sum + (x.cost?.today ?? 0), this.#gone)), gone: money(this.#gone) };
  }

  /** A made-up live terminal, with the surface of core.js's Viewer. */
  async attach(id, opts) {
    if (!this.#agents.some((x) => x.id === id)) throw new Error("no such terminal");
    return new DemoViewer(this, id, opts);
  }

  // What Hotdesk can do to an agent, acted out.
  answer(id, key) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a || a.state !== "blocked") throw new Error("not waiting for an answer");
    // The trust dialog: "↵" is whichever choice the cursor is on, "↓" the one below it (Yes), "↑" the one above (No).
    if (this.#asking.has(id)) this.#trust(a, key === "↵" ? this.#onYes.has(id) : key === "↓");
    else if (key === "3") this.#set(a, "idle");
    else this.#work(a);
    this.#emit();
  }

  /** Where the cursor of someone's trust dialog is: "no", "yes", or null when they are not at that dialog. */
  trustCursor(id) {
    return this.#asking.has(id) ? (this.#onYes.has(id) ? "yes" : "no") : null;
  }

  /** The arrow keys in the demo's terminal: the cursor goes down to "Yes, I trust this folder" or back up. */
  moveTrustCursor(id, down) {
    if (!this.#asking.has(id)) return;
    if (down) this.#onYes.add(id);
    else this.#onYes.delete(id);
  }

  /** The answer to the trust dialog: Claude Code starts, or it exits and leaves the shell it was started from. */
  #trust(a, yes) {
    const prompt = this.#asking.get(a.id);
    this.#asking.delete(a.id);
    this.#onYes.delete(a.id);
    if (!yes) return Object.assign(a, { person: false, app: null, program: "zsh", title: "zsh", state: "idle", kind: null, msg: "", since: Date.now() });
    a.cost = cost(0); // Claude Code has started, and its status line has spoken
    if (prompt) this.#begin(a, prompt);
    else this.#set(a, "idle");
  }

  send(id, text) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a) throw new Error("no such terminal");
    a.title = text.slice(0, 80);
    this.#log.delete(id); // what was on the screen before has scrolled away
    if (a.person) this.#begin(a, text); // a shell just runs it
    this.#emit();
  }

  /**
   * A new Claude Code in `folder`: beside whoever works there already, else in a space of its
   * own. In a folder nobody works in it first asks whether the folder is trusted, as the real
   * one does in a folder it has not seen, and a first message waits for the answer.
   */
  hire({ folder, prompt = "", name = "" }) {
    const mate = this.#agents.find((x) => x.cwd === folder && !x.parent);
    const space = mate?.space ?? (basename(folder) || "home");
    // A space is the one it is by its id, whatever it is called: it may have been renamed since.
    const spaceId = mate?.spaceId ?? `sp-${space}-${this.#nextId}`;
    const tabs = new Set(this.#agents.filter((x) => x.spaceId === spaceId).map((x) => x.tab));
    let tab = name;
    for (let n = 1; !tab; n++) if (!tabs.has(String(n))) tab = String(n); // unnamed tabs go by their number, as in Herdr
    const a = this.#make(space, tab, { cwd: folder, turn: 0, seen: 0, spaceId });
    if (prompt) a.title = prompt.slice(0, 80);
    if (!this.#agents.some((x) => x.cwd === folder)) {
      this.#asking.set(a.id, prompt);
      this.#set(a, "blocked", TRUST);
    } else {
      a.cost = cost(0); // nothing yet: its status line speaks as soon as Claude Code is up
      if (prompt) this.#begin(a, prompt);
    }
    this.#agents.push(a);
    this.#emit();
    return a.id;
  }

  /** Ends a terminal as closing it in Herdr does: its helpers end with it. */
  dismiss(id) {
    if (!this.#agents.some((x) => x.id === id)) throw new Error("no such terminal");
    const gone = new Set([id]);
    for (let before = 0; before !== gone.size;) {
      before = gone.size;
      for (const x of this.#agents) if (gone.has(x.parent)) gone.add(x.id);
    }
    for (const x of this.#agents) if (gone.has(x.id)) this.#leave(x);
    this.#agents = this.#agents.filter((x) => !gone.has(x.id));
    for (const each of gone) this.#files.delete(each), this.#asking.delete(each), this.#onYes.delete(each);
    this.#emit();
  }

  /**
   * Names a tab or a space, as `tab.rename` and `space.rename` do in the Herdr window: every
   * terminal in it is listed under the new name. An empty name takes it back: the tab goes by
   * a number again (here the lowest that no other tab of the space goes by), the space is
   * called after the folder its first terminal is in. server/features/rename.js has checked the name.
   * @param what "tab" or "space"
   */
  rename(id, what, name) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a) throw new Error("no such terminal");
    if (what === "space") {
      const members = this.#agents.filter((x) => x.spaceId === a.spaceId);
      const called = name || basename(members[0].cwd) || "home";
      for (const x of members) x.space = called;
    } else {
      const others = new Set(this.#agents.filter((x) => x.spaceId === a.spaceId && x.tabId !== a.tabId).map((x) => x.tab));
      let called = name;
      for (let n = 1; !called; n++) if (!others.has(String(n))) called = String(n);
      for (const x of this.#agents) if (x.tabId === a.tabId) x.tab = called;
    }
    this.#emit();
  }

  /** Leaves a note on the desk, or takes it away (empty text). server/features/notes.js delivers it. */
  note(id, text) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a) throw new Error("no such terminal");
    a.note = text || null;
    this.#emit();
  }

  /** Where herdr-core would have put a file sent beside the terminal; nothing is written. */
  put(id, name) {
    if (!this.#agents.some((x) => x.id === id)) throw new Error("no such terminal");
    const taken = this.#files.get(id) ?? this.#files.set(id, new Set()).get(id);
    const clean = name.replace(/\s+/g, "_");
    const dot = clean.lastIndexOf(".") > 0 ? clean.lastIndexOf(".") : clean.length;
    let file = clean;
    for (let n = 2; taken.has(file); n++) file = `${clean.slice(0, dot)}-${n}${clean.slice(dot)}`; // a suffix when the name is taken
    taken.add(file);
    return `${FILES}/${id.slice(id.indexOf("/") + 1)}/${file}`;
  }

  seen(id, turn) {
    const a = this.#agents.find((x) => x.id === id);
    if (!a) throw new Error("no such terminal");
    a.seen = turn;
    if (a.state === "done") this.#set(a, "idle");
    this.#emit();
  }

  #make(space, tab, extra = {}) {
    const id = `t${this.#nextId++}`;
    return {
      id, agent: true, person: true, machine: null, app: "claude-code", program: "claude", title: tab === String(Number(tab)) ? `${space} session` : tab,
      // The ids are what a space and a tab are known by: their names can be changed (rename, above).
      name: null, cwd: `/Users/demo/source/${space}`, space, spaceId: `sp-${space}`, tab, tabId: `tb-${id}`,
      state: "idle", kind: null, msg: "", progress: null, since: Date.now(), turn: 1, seen: null, parent: null, created: Date.now(),
      cols: 200, rows: 120,
      // what the Claude Code hook, its status line and the note label add to a real agent
      tool: null, subs: [], context: null, cost: null, note: null,
      ...extra,
    };
  }

  /** What makes a terminal a helper of `a`: it is started from theirs and runs in their tab. */
  #beside(a) {
    return { parent: a.id, spaceId: a.spaceId, tabId: a.tabId };
  }

  /** A terminal that is not a person: it never reported a status, so it has no state at all. */
  #shell(space, tab, extra = {}) {
    return { ...this.#make(space, tab), agent: false, person: false, app: null, state: null, since: null, turn: 0, ...extra };
  }

  /**
   * One of `a`'s built-in sub-agents, as the feed lists it: `tool` is the tool it is in (null
   * between two), `since` when it was first heard of. `done` steps of its script lie behind it.
   */
  #sub(a, kind = pick(SUBS), since = Date.now(), done = 0) {
    const sub = { id: Math.random().toString(16).slice(2, 18).padEnd(16, "0"), type: kind.type, desc: kind.desc, tool: null, since };
    this.#told.set(sub.id, { of: a.id, steps: kind.steps, k: 0, result: "", lines: [{ kind: "task", text: kind.task, at: since }] });
    if (this.#told.size > HELPERS) this.#told.delete(this.#told.keys().next().value);
    for (let n = 1; n <= done; n++) this.#step(sub, since + ((Date.now() - since) * n) / (done + 1));
    return sub;
  }

  /** A sub-agent goes on: what it was in comes back, and it says something or starts on the next tool. */
  #step(sub, at = Date.now()) {
    const told = this.#told.get(sub.id);
    if (!told) return;
    if (sub.tool) told.lines.push({ kind: "result", text: told.result, at });
    const [what, text, result = ""] = told.steps[told.k++ % told.steps.length];
    if (what === "says") told.lines.push({ kind: "says", text, at });
    else told.lines.push({ kind: "tool", text: `${what} ${text}`, name: what, at });
    sub.tool = what === "says" ? null : what;
    told.result = result;
    if (told.lines.length > 2 * TOLD) told.lines.splice(0, told.lines.length - 2 * TOLD);
  }

  /**
   * Somebody is told something and starts on it. Whoever is told to get help ("ask two helpers
   * to…") calls two in at once, so that helpers can be had when they are wanted.
   */
  #begin(a, text) {
    this.#work(a, { msg: `Thinking about: ${text.slice(0, 60)}`, tool: null });
    if (HELP.test(text) && !a.parent) this.#callIn(a, 2);
  }

  /** `a` calls in built-in sub-agents and waits for them. */
  #callIn(a, n) {
    this.#set(a, "working", { msg: `Waiting for ${n} ${n === 1 ? "agent" : "agents"}`, tool: "Agent" });
    a.subs = Array.from({ length: n }, () => this.#sub(a));
    this.#show(a, a.msg);
  }

  /** What `a`'s session has cost goes up: an answer of the model's, and what it changed. Nothing for someone Hotdesk hears no status line of. */
  #spend(a, usd, apiMs, added = 0, removed = 0) {
    if (!a.cost) return;
    const c = a.cost;
    a.cost = { usd: money(c.usd + usd), today: money(c.today + usd), apiMs: Math.round(c.apiMs + apiMs), added: c.added + added, removed: c.removed + removed };
    this.#limits.fiveHour.used = Math.min(1, this.#limits.fiveHour.used + usd * 0.004);
    this.#limits.sevenDay.used = Math.min(1, this.#limits.sevenDay.used + usd * 0.0006);
  }

  /** Somebody leaves for good: what they cost today stays on the day's bill. */
  #leave(a) {
    this.#gone += a.cost?.today ?? 0;
    this.#log.delete(a.id);
  }

  #set(a, state, extra = {}) {
    Object.assign(a, { kind: null, msg: "", progress: null, tool: null }, extra, { state, since: Date.now() });
    if (state !== "working") a.subs = []; // sub-agents only run inside a turn
  }

  /** A step of work. Every response adds to the conversation, to the screen and to what the session has cost; near the top Claude Code compacts the conversation. */
  #work(a, job = pick(JOBS)) {
    this.#set(a, "working", job);
    let context = (a.context ?? 0.03) + 0.008 + Math.random() * 0.03;
    if (context > 0.93) {
      context = 0.16 + Math.random() * 0.08;
      Object.assign(a, { msg: "Compacting the conversation", tool: null });
    }
    a.context = Math.round(context * 1000) / 1000;
    this.#show(a, a.msg);
    // An answer costs more the longer the conversation it has to read again.
    const edit = a.tool === "Edit";
    this.#spend(a, 0.02 + a.context * (0.1 + Math.random() * 0.3), 3000 + Math.random() * 24_000, edit ? 6 : 0, edit ? 2 : 0);
  }

  #tick() {
    this.#ticks++;
    // Built-in sub-agents get on with it whatever else happens: most of them move on with every
    // tick, to the next tool or to a word in between, and whoever called them in pays for it.
    for (const x of this.#agents) {
      for (const sub of x.subs) {
        if (Math.random() > 0.6) continue;
        this.#step(sub);
        this.#spend(x, 0.01 + Math.random() * 0.05, 1500 + Math.random() * 6000);
      }
    }
    const people = this.#agents.filter((x) => x.person);
    const alone = (x) => x.state === "working" && !x.parent && !x.subs.length && !this.#agents.some((y) => y.parent === x.id);
    // Now and then (first after 40 s, then every 2 min 20 s) someone runs into a usage limit…
    if (this.#ticks % 40 === 12) {
      const unlucky = people.find(alone);
      if (unlucky) {
        this.#set(unlucky, "error", LIMIT);
        return this.#emit();
      }
    }
    // Somebody waiting for an answer is what Hotdesk is for, and chance alone can leave the
    // demo without one for minutes: after a quarter of a minute without, whoever works alone asks.
    const asks = (x) => x.state === "blocked" && x.kind !== "auth" && !this.#asking.has(x.id);
    this.#unasked = people.some(asks) ? 0 : this.#unasked + 1;
    if (this.#unasked > 4) {
      const next = people.find(alone);
      if (next) {
        this.#unasked = 0;
        this.#set(next, "blocked", pick(ASKS.filter((ask) => ask.kind !== "auth")));
        return this.#emit();
      }
    }
    // …and now and then the person leaves a note on the desk of someone who is busy.
    if (this.#ticks % 25 === 8) {
      const busy = people.filter((x) => x.state === "working" && !x.parent && !x.note);
      if (busy.length) pick(busy).note = pick(NOTES);
    }
    // Whoever has a note on the desk gets a turn more often and wraps up sooner, so that its
    // delivery can be seen without waiting minutes.
    const noted = people.filter((x) => x.note && x.state === "working");
    const a = this.#ticks % 3 === 0 && noted.length ? pick(noted) : pick(people);
    if (!a || this.#asking.has(a.id)) return this.#emit(); // nobody answers the trust dialog but the person

    const children = this.#agents.filter((x) => x.parent === a.id);
    const r = Math.random();
    if (a.parent) {
      // helpers work, then leave
      if (r < 0.12) {
        this.#leave(a);
        this.#agents = this.#agents.filter((x) => x !== a);
      } else this.#work(a);
    } else if (a.state === "working" && a.subs.length) {
      // built-in sub-agents come back one by one, or another is sent out, while their agent waits
      if (r < 0.4) a.subs = a.subs.slice(1);
      else if (r < 0.55 && a.subs.length < 3) a.subs = [...a.subs, this.#sub(a)];
      if (a.subs.length) a.msg = `Waiting for ${a.subs.length} ${a.subs.length === 1 ? "agent" : "agents"}`;
      else this.#work(a);
    } else if (a.state === "working") {
      if (a.note && !children.length && r < 0.6) { a.turn++; this.#set(a, "done"); }
      else if (r < 0.4) this.#work(a);
      else if (r < 0.58 && !children.length) this.#set(a, "blocked", pick(ASKS));
      else if (r < 0.74 && !children.length) { a.turn++; this.#set(a, "done"); }
      else if (r < 0.82 && !children.length && this.#agents.length < 18) {
        this.#agents.push(this.#make(a.space, a.tab, { ...this.#beside(a), state: "working", ...pick(JOBS), title: "helper", context: 0.04, cost: cost(0) }));
      } else if (r < 0.92 && !children.length) this.#callIn(a, r < 0.87 ? 2 : 1);
      else this.#work(a);
    } else if (a.state === "blocked") {
      if (r < 0.5) this.#work(a); // "approved"
    } else if (a.state === "done") {
      if (r < 0.6) this.#set(a, "idle"); // "looked at"
    } else if (a.state === "error") {
      if (r < 0.3) this.#set(a, "idle"); // the limit has reset
    } else if (r < 0.35) {
      this.#work(a); // "prompted"
    }
    this.#emit();
  }

  #emit() {
    this.emit("agents", this.#agents);
  }
}
