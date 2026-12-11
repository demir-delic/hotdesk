// What Claude Code is doing, which herdr-core cannot see: the tool in use, the built-in
// sub-agents at work and the tool each of them is in, how full the context window is, what the
// session has cost, and how much of the account's limits is used.
//
// Claude Code tells Hotdesk through its hooks: tools/hotdesk-hook.sh is run as a hook command,
// gets the event as JSON on stdin and posts it here with the terminal it runs in. What its
// status line is told comes the same way (tools/hotdesk-statusline.sh). From that Hotdesk
// keeps, per terminal, and adds to each agent:
//
//   tool      the tool in use right now (its Claude Code name: "Bash", "Edit", "Agent"…), null between tools
//   subs      [{ id, type, desc, tool, since }]  built-in sub-agents at work right now, in a turn
//             or after it: `tool` is the tool that one is in (null between tools), `since` when
//             it was first heard of (ms)
//   context   0..1, how full the context window is; null while unknown
//   cost      { usd, today, apiMs, added, removed }: what the session has cost so far by Claude
//             Code's own estimate at list price, how much of that since the day began by this
//             computer's clock, the time spent waiting for the model, and the lines changed.
//             Null for a session whose status line Hotdesk has not heard.
//
// and to the feed's top level:
//
//   usage     { fiveHour, sevenDay, spend }, each { used, resets } or null: how much of the
//             five-hour and the seven-day limit of a subscription is used (0 to 1) and when
//             it starts anew (ms); `spend` is the spend limit a gateway sets, where there is
//             one, with { usd, limit, period } besides when the gateway says them. Null when
//             no status line has said any of it.
//   spent     { today, gone }: what the day has cost by every session Hotdesk heard of,
//             and how much of that by sessions that are no longer anybody's in the office
//             (ended, cleared, or their terminal closed).
//
// Nothing is ever sent back to Claude Code: the answer to a hook is always an empty OK.
// Events may arrive out of order (the hook can be set to run in the background), so every
// tool and sub-agent is tracked by its own id. One thing is kept on disk, so that a restart
// of the server does not lose it: what every session had cost when the day began (below,
// "The day's share").
//
// Events used (https://code.claude.com/docs/en/hooks, read 2026-12-04): SessionStart,
// UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, SubagentStart, SubagentStop,
// Stop, StopFailure, PostCompact, SessionEnd.
//
// How long a sub-agent is listed: for as long as it works, whatever the one who called it in
// is doing. Claude Code says so in four ways: SubagentStart and SubagentStop; the Agent tool
// call that asked for it, which returns when the sub-agent is done, or at once with
// "async_launched" when it was sent to the background; `background_tasks`, the list of what is
// in flight in the background, which comes with a Stop and with every SubagentStop; and the
// sub-agent's own tool events, which bear its id. An end that nobody told of (Hotdesk was
// not running, a hook timed out, the turn was broken off, the sub-agent was killed) must not
// leave somebody listed for ever, and what makes it good depends on where the sub-agent runs:
//
//   In the foreground it works inside its caller's turn. It is listed only while that turn
//   runs, and forgotten when the turn ends (Stop, StopFailure) or the next one starts
//   (UserPromptSubmit).
//   In the background it is listed until it stops. Whoever is in the background and missing
//   from a list of what is in flight has stopped. Where no list comes either, whoever has not
//   been heard of for QUIET (no event of its own, on no list) is taken to have stopped; one
//   that is heard of after all is listed again.
//
// A sub-agent is known to be in the background when its Agent call said so, when a list names
// it, or when it starts on a tool while its caller has been in no turn for longer than an event
// can be late. Until then it is taken to be in the foreground.
//
// How exact `context` is. The tokens in the window are exact: they are the prompt size of the
// conversation's last model response, read from the transcript the hook names, which is the
// number Claude Code's own status line shows; it is one response behind while a turn runs. The
// size of the window is not in any hook event or in the transcript, so it is worked out: a
// million tokens when the model's name says so ("…[1m]"), when the session's model is the
// configured one and that says so, when the conversation has already outgrown 200,000, or for a
// model known to have it anyway; 200,000 otherwise. Only Claude Code's status line is told the
// real size. If that is relayed here too (tools/hotdesk-statusline.sh), its numbers are used and
// `context` is exact.
//
// The day's share. Claude Code says what a session has cost since it began, and a session can
// run for days. For what it cost today Hotdesk has to know what it had cost when the day
// began: it keeps, for every session it hears of, the cost at the day's start (`base`) beside
// the cost now, in memory and in `.hotdesk/day-<port>.json` inside the project (git ignores the
// folder; the port keeps a second Hotdesk on the same tree out of the first one's file). When
// the date changes, by this computer's clock, every session's cost so far becomes its base. A
// session first heard of today starts from nothing if it began today, and from what it has
// cost by then if it is older: what an older session spent today before Hotdesk first
// heard of it is not counted. Whether it began today is read off the time it has been running
// and, because that leaves out the time a session picked up again was not running, off the
// birth of its transcript. A count that starts again under the same session (Claude Code does
// not always bring the cost back when a session is picked up again) keeps what it had come to
// today. `/clear` starts a new session at nothing: the old one stays in the day's total as
// one that has gone. Sessions not heard of for two days leave the file at the next day's start.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { ran } from "./tally.js";

const WHOLE = 1 << 20; // an event up to this size is parsed whole
const EDGE = 64 * 1024; // of a larger one (PostToolUse carries whole files) only this much of each end is kept
const REMEMBER = 64; // ids of finished tools and sub-agents kept, to recognise an event that comes late
const SUBS = 24; // sub-agents kept for one terminal: far more than Claude Code runs at once, and an end to what a stuck sender can pile up
const LATE = 10_000; // an event is never as late as this: Claude Code gives the hook 5 s (notes/server.md, "Wiring the hook")
const QUIET = 15 * 60_000; // nothing heard of a sub-agent in the background for this long: it has stopped. Longer than its longest tool call, a shell command of ten minutes
const LOOK = 60_000; // how often the quiet ones are looked for
const ADDRESS = /^[\w.-]{1,64}(\/[\w.-]{1,64})?$/; // t7, or machine/t7
const GRACE = 30_000; // a hook can speak before herdr-core has listed its terminal
const MOST = 200; // terminals remembered at once
const SESSION = /^[\w-]{1,80}$/; // a session's id
const SESSIONS = 400; // sessions kept for the day's bill; the one longest unheard of goes first
const STALE = 2 * 86_400_000; // a session not heard of for this long leaves the file when the day changes
const WRITE = 2000; // the day's file is written at most this often, except when a session is new to it

const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
/** Whether an event comes from inside a sub-agent (Claude Code adds the sub-agent's id to it). */
const inSub = (ev) => typeof ev.agent_id === "string" && ev.agent_id !== "";
/** Whether somebody is in the middle of a turn, by herdr-core's word. */
const inTurn = (agent) => agent?.state === "working" || agent?.state === "blocked";

/** The event, however large it is. */
function readEvent(req) {
  return new Promise((done, fail) => {
    let chunks = [], size = 0, head = null, tail = null;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (head !== null) {
        tail = Buffer.concat([tail, chunk]).subarray(-EDGE);
        return;
      }
      chunks.push(chunk);
      if (size <= WHOLE) return;
      const all = Buffer.concat(chunks);
      chunks = [];
      head = Buffer.from(all.subarray(0, EDGE));
      tail = Buffer.from(all.subarray(-EDGE));
    });
    req.on("end", () => {
      if (head === null) {
        try {
          const event = JSON.parse(Buffer.concat(chunks).toString());
          return done(event && typeof event === "object" ? event : null);
        } catch {
          return done(null);
        }
      }
      // Too large to be worth parsing. What Hotdesk needs is short and sits at the two ends:
      // the event's name and the tool's before the tool's input, its id after the result.
      const [start, end] = [head.toString("latin1"), tail.toString("latin1")];
      const first = (re, text) => re.exec(text)?.[1];
      const last = (re, text) => [...text.matchAll(re)].at(-1)?.[1];
      done({
        hook_event_name: first(/"hook_event_name":\s*"(\w+)"/, start),
        tool_name: first(/"tool_name":\s*"([^"\\]+)"/, start),
        tool_use_id: last(/"tool_use_id":\s*"([\w-]+)"/g, end) ?? first(/"tool_use_id":\s*"([\w-]+)"/, start),
        agent_id: first(/"agent_id":\s*"([\w-]+)"/, start) ?? last(/"agent_id":\s*"([\w-]+)"/g, end),
        transcript_path: first(/"transcript_path":\s*"([^"\\]+)"/, start),
      });
    });
    req.on("error", fail);
  });
}

/**
 * Where the conversation of the Claude Code in a terminal is written, or null: for
 * features/peek.js, which reads a sub-agent's transcript from beside it.
 */
let conversation = () => null;
export const transcriptOf = (terminal) => conversation(terminal);

/** Where a transcript may be read from: a .jsonl under Claude Code's own folder, nothing else. */
export function transcriptPath(value) {
  if (typeof value !== "string" || !value.endsWith(".jsonl")) return null;
  const path = resolve(value.startsWith("~/") ? join(homedir(), value.slice(2)) : value);
  return path.startsWith(resolve(claudeHome()) + sep) ? path : null;
}

/**
 * How many tokens the conversation's last model response took in as its prompt (fresh, cached
 * and newly cached input together): what Claude Code's own status line calls the tokens
 * "currently in the context window". Read from the end of the transcript; null when it does not
 * say (nothing answered yet, or compacted since).
 */
async function lastPrompt(path) {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    for (const span of [256 * 1024, 8 << 20]) {
      const length = Math.min(size, span);
      const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
      const lines = buffer.toString("utf8").split("\n");
      for (let i = lines.length - 1; i >= (length < size ? 1 : 0); i--) { // the first line of a partial read is cut
        const line = lines[i];
        const compacted = line.includes('"compact_boundary"');
        if (!compacted && !(line.includes('"usage"') && line.includes('"assistant"'))) continue;
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (entry.isSidechain) continue; // a sub-agent's, not the conversation's
        if (entry.type === "system" && entry.subtype === "compact_boundary") {
          const after = entry.compactMetadata?.postTokens;
          return typeof after === "number" && after > 0 ? { used: after, model: null } : null;
        }
        const usage = entry.type === "assistant" ? entry.message?.usage : null;
        if (!usage) continue;
        const used = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
        if (used > 0) return { used, model: typeof entry.message.model === "string" ? entry.message.model : null }; // 0: an error Claude Code wrote itself
      }
      if (length === size) break;
    }
    return null;
  } finally {
    await file.close();
  }
}

/** The model Claude Code starts with when none is given: it says whether the long window is on ("…[1m]"). */
function configuredModel() {
  if (process.env.ANTHROPIC_MODEL) return process.env.ANTHROPIC_MODEL;
  try {
    const model = JSON.parse(readFileSync(join(claudeHome(), "settings.json"), "utf8")).model;
    return typeof model === "string" ? model : null;
  } catch {
    return null;
  }
}

/**
 * The sub-agents Claude Code itself says are still in flight in the background
 * (`background_tasks` of a Stop or SubagentStop event): id -> { type, desc }. Null when the
 * event has no such list. One in the foreground is never on it: the list is what is "running/
 * pending + backgrounded" (Claude Code 2.1.337's own description of the field), and a
 * sub-agent's entry bears the id its events bear.
 */
function inFlight(tasks) {
  if (!Array.isArray(tasks)) return null;
  const running = new Map();
  for (const t of tasks) {
    if ((t?.type !== "subagent" && t?.type !== "teammate") || typeof t.id !== "string" || !t.id) continue;
    running.set(t.id, {
      type: typeof t.agent_type === "string" && t.agent_type ? t.agent_type : t.type,
      desc: typeof t.description === "string" ? t.description.slice(0, 200) : "",
    });
  }
  return running;
}

const LONG = /\[1m\]/i;
// Models with the long window without saying so in their name. Measured, not documented: on
// 2026-12-04 the status line of a claude-haiku-5-5 session showed 97% left at 33,700 tokens.
const LONG_ANYWAY = /^claude-haiku-5-5/;
const round = (n) => Math.round(Math.min(1, n) * 1000) / 1000;
const money = (usd) => Math.round(usd * 1e4) / 1e4;
const count = (n) => (n > 0 ? Math.round(n) : 0);
/** The date `at` falls on by this computer's clock, and when that day began. */
function dateOf(at = Date.now()) {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function dayStart(at = Date.now()) {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export default function install(ctx) {
  if (ctx.DEMO) { // the demo makes these fields up itself, and what the feed's top level says with them
    ctx.extra("usage", () => ctx.core.usage());
    ctx.extra("spent", () => ctx.core.spent());
    return;
  }

  const states = new Map(); // terminal -> what its Claude Code last said
  const fresh = () => ({
    tools: new Map(), // tool_use_id -> tool name, in the order they started
    finished: [], // tool_use_ids that ended
    subs: new Map(), // agent_id -> { id, type, desc, at: first heard of, heard: last heard of, bg: known to be in the background, tools: tool_use_id -> { name, at } }
    gone: new Map(), // agent_id -> when it was heard to end
    asked: [], // Agent tool calls whose sub-agent has not started yet: { use, type, desc }
    context: null, window: 200_000, model: null, transcript: null,
    session: null, // the session in this terminal, as the day's bill knows it
    told: false, // whether the status line has said how large the window really is
    heard: Date.now(), readAt: 0, timer: null,
  });

  const drop = (id) => {
    clearTimeout(states.get(id)?.timer);
    states.delete(id);
    resumed.delete(id);
  };
  const remember = (list, id) => {
    list.push(id);
    if (list.length > REMEMBER) list.shift();
  };
  /** The tool a sub-agent is in: the one it started on last and has not come back from. */
  const toolOf = (sub) => [...sub.tools.values()].at(-1)?.name ?? null;
  const shown = (s) => JSON.stringify([[...s.tools.values()].at(-1) ?? null, [...s.subs.values()].map((x) => [x.id, x.type, x.desc, x.bg, toolOf(x)]), s.context, s.session]);
  conversation = (terminal) => states.get(terminal)?.transcript ?? null;

  // --- the day's bill, and the limits ---------------------------------------------------------
  const file = join(ctx.ROOT, ".hotdesk", `day-${ctx.PORT}.json`);
  let date = dateOf(); // the day the bases are for
  const sessions = new Map(); // session id -> { terminal, created, usd, base, before, apiMs, added, removed, heard }
  const limits = { fiveHour: null, sevenDay: null, spend: null }; // each { used, resets, … }, as the status line last said
  const resumed = new Map(); // terminal -> the session the file says was last heard in it: for after a restart, until that terminal speaks
  try {
    const kept = JSON.parse(readFileSync(file, "utf8"));
    if (typeof kept.date === "string") date = kept.date;
    for (const [id, e] of Object.entries(kept.sessions ?? {}).sort((a, b) => a[1].heard - b[1].heard)) {
      if (!(e?.usd >= 0) || !(e.base >= 0) || !(e.heard > 0)) continue;
      sessions.set(id, { terminal: String(e.terminal ?? ""), created: e.created ?? null, usd: e.usd, base: e.base, before: e.before > 0 ? e.before : 0, apiMs: count(e.apiMs), added: count(e.added), removed: count(e.removed), heard: e.heard });
      resumed.set(String(e.terminal ?? ""), id); // the one heard of last stays
    }
    for (const name of Object.keys(limits)) {
      const said = kept.limits?.[name];
      if (said?.used >= 0) limits[name] = { ...said, resets: said.resets > 0 ? said.resets : null };
    }
  } catch { /* no file yet, or not one of ours: the day starts from what is heard */ }

  let wrote = 0, writing = null, complained = false;
  /** Writes the day's file: at once when `now`, else within WRITE of the last time. */
  function save(now = false) {
    clearTimeout(writing);
    writing = null;
    const wait = wrote + WRITE - Date.now();
    if (!now && wait > 0) {
      writing = setTimeout(save, wait, true);
      return;
    }
    wrote = Date.now();
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify({ date, sessions: Object.fromEntries(sessions), limits }, null, 1));
      renameSync(`${file}.new`, file); // whole or not at all
    } catch (err) {
      if (!complained) console.error(`the day's bill is kept in memory only: ${err.message}`);
      complained = true;
    }
  }

  /** A new day: what every session has cost so far is where its day begins. True when the date had changed. */
  function roll() {
    if (dateOf() === date) return false;
    date = dateOf();
    for (const [id, e] of sessions) {
      if (Date.now() - e.heard > STALE) sessions.delete(id);
      else Object.assign(e, { base: e.usd, before: 0 });
    }
    save(true);
    return true;
  }
  roll(); // the file may be from another day

  const todayOf = (e) => Math.max(0, e.before + e.usd - e.base);

  /**
   * Whether the session a status line speaks of began today. The time it has been running says
   * so, unless it was begun on another day and picked up again today: that time leaves out
   * when it was not running, and then its transcript is older than the day.
   */
  function beganToday(line) {
    const lasted = line.cost.total_duration_ms;
    if (!(lasted >= 0) || Date.now() - lasted < dayStart()) return false;
    const path = transcriptPath(line.transcript_path);
    let born;
    try {
      born = path ? statSync(path, { throwIfNoEntry: false })?.birthtimeMs : undefined;
    } catch { /* not to be looked at: the time it has run stands */ }
    return !(born < dayStart());
  }

  /** What a status line says its session has cost goes on the day's bill. */
  function spend(id, s, line) {
    const said = line.cost;
    if (!said || typeof said !== "object" || !(said.total_cost_usd >= 0)) return;
    roll();
    const key = typeof line.session_id === "string" && SESSION.test(line.session_id) ? line.session_id : `terminal-${id.replace("/", "-")}`;
    const usd = said.total_cost_usd;
    let e = sessions.get(key), anew = false; // anew: something no later word of the session would bring back, so it is written at once
    if (!e) {
      if (sessions.size >= SESSIONS) sessions.delete([...sessions].reduce((a, b) => (b[1].heard < a[1].heard ? b : a))[0]);
      e = { terminal: id, created: null, usd, base: beganToday(line) ? 0 : usd, before: 0, apiMs: 0, added: 0, removed: 0, heard: 0 };
      sessions.set(key, e);
      anew = true;
    } else if (usd < e.usd - 1e-9) {
      // The count has begun again under the same session: what it had come to today is kept.
      e.before = todayOf(e);
      e.base = 0;
      anew = true;
    }
    Object.assign(e, {
      terminal: id, created: ctx.agentOf(id)?.created ?? (e.terminal === id ? e.created : null), usd,
      apiMs: count(said.total_api_duration_ms), added: count(said.total_lines_added), removed: count(said.total_lines_removed), heard: Date.now(),
    });
    s.session = key;
    resumed.delete(id);
    save(anew);
  }

  /**
   * One of the account's limits, as a status line says it: `used_percentage` of it is used, and
   * it starts anew at `resets_at` (seconds). Every session says what was so when the model last
   * answered it, so one that has been idle can say less than is known for the same window:
   * that is not taken. A window that is over is not kept, as Claude Code itself drops it.
   */
  function limit(name, said) {
    if (!said || typeof said !== "object" || !(said.used_percentage >= 0)) return;
    const resets = said.resets_at > 0 ? said.resets_at * 1000 : null;
    if (resets !== null && resets <= Date.now()) return;
    const used = Math.round(said.used_percentage * 10) / 1000;
    const kept = limits[name];
    if (kept && kept.resets !== null && resets !== null && Math.abs(kept.resets - resets) < 60_000 && used < kept.used) return;
    limits[name] = { used: name === "spend" ? used : Math.min(1, used), resets };
    if (name !== "spend") return;
    if (said.used_usd >= 0) limits.spend.usd = money(said.used_usd);
    if (said.limit_usd >= 0) limits.spend.limit = money(said.limit_usd);
    if (typeof said.period === "string") limits.spend.period = said.period.slice(0, 20);
  }
  /** Drops what has run out. True when something did. */
  function expire() {
    let any = false;
    for (const name of Object.keys(limits)) {
      if (!limits[name] || limits[name].resets === null || limits[name].resets > Date.now()) continue;
      limits[name] = null;
      any = true;
    }
    return any;
  }

  /** The session whose cost is shown for a terminal: the one heard in it, or after a restart the one the file knows it by. */
  function sessionOf(agent) {
    const s = states.get(agent.id);
    if (s?.session) return sessions.has(s.session) ? s.session : null;
    const key = resumed.get(agent.id), e = key ? sessions.get(key) : null;
    // The same terminal, and Claude Code still in it: an address is given again after the core starts anew.
    return e && agent.person && e.created !== null && e.created === agent.created ? key : null;
  }

  /** The context window this conversation runs in. Claude Code does not say; see the notes on `context`. */
  function windowOf(s, used, model) {
    if (s.told) return s.window;
    if (LONG.test(s.model ?? "") || used > 200_000 || LONG_ANYWAY.test(model ?? s.model ?? "")) return 1_000_000;
    const configured = configuredModel();
    if (configured && LONG.test(configured) && model?.includes(configured.replace(LONG, "").trim())) return 1_000_000;
    return s.window; // once long, it stays long
  }

  /**
   * Looks at the transcript soon; at most once a second per terminal. `last` is for the end of
   * a turn: that look replaces one already planned, so the final response is in it.
   */
  function measure(id, delay = 300, last = false) {
    const s = states.get(id);
    if (!s?.transcript) return;
    if (s.timer && !last) return;
    clearTimeout(s.timer);
    // Claude Code writes the transcript a little after the event, hence the pause.
    s.timer = setTimeout(async () => {
      s.timer = null;
      s.readAt = Date.now();
      const found = await lastPrompt(s.transcript).catch(() => null);
      if (states.get(id) !== s) return;
      let context = null;
      if (found) {
        s.window = windowOf(s, found.used, found.model);
        context = round(found.used / s.window);
      }
      if (context === s.context) return;
      s.context = context;
      ctx.changed();
    }, Math.max(delay, s.readAt + 1000 - Date.now()));
  }

  /**
   * A sub-agent that is at work, by its own word or Claude Code's: put on the list if it is
   * not there, and heard of now. Null when it is not taken on: its end was heard a moment ago,
   * so this has only come late, or the list is full. One that ended longer ago has been resumed.
   */
  function hear(s, agentId, type, desc = "") {
    let sub = s.subs.get(agentId);
    if (!sub) {
      if (Date.now() - (s.gone.get(agentId) ?? -Infinity) < LATE || s.subs.size >= SUBS) return null;
      sub = { id: agentId, type, desc: "", at: Date.now(), heard: 0, bg: false, tools: new Map() };
      s.subs.set(agentId, sub);
    }
    sub.heard = Date.now();
    if (!sub.desc && desc) sub.desc = desc;
    return sub;
  }

  function endSub(s, agentId) {
    if (typeof agentId !== "string" || !agentId) return;
    s.subs.delete(agentId);
    s.gone.delete(agentId); // the latest end is the last in the map
    s.gone.set(agentId, Date.now());
    if (s.gone.size > REMEMBER) s.gone.delete(s.gone.keys().next().value);
  }

  /**
   * Who is still at work, once Claude Code has said where things stand. `running` is its list
   * of what is in flight in the background (null when the event brought none), `turnOver`
   * whether the turn of the one who called them in has just ended.
   */
  function settle(s, running, turnOver) {
    for (const [id, sub] of s.subs) {
      if (running?.has(id)) continue;
      // Not named. Nobody in the foreground ever is: they are done when the turn is. In the
      // background, whoever a list leaves out has stopped, unless they were first heard of so
      // lately that a list which comes with a sub-agent's stop may be older than they are.
      const over = sub.bg ? running && (turnOver || Date.now() - sub.at > LATE) : turnOver;
      if (over) s.subs.delete(id);
    }
    for (const [id, task] of running ?? []) {
      const sub = hear(s, id, task.type, task.desc);
      if (sub) sub.bg = true;
    }
  }

  function apply(id, ev) {
    const s = states.get(id);
    const isAgentTool = ev.tool_name === "Agent" || ev.tool_name === "Task"; // "Task" was its name in older versions
    if (inSub(ev) && s.subs.has(ev.agent_id)) s.subs.get(ev.agent_id).heard = Date.now(); // whatever a sub-agent does bears its id
    switch (ev.hook_event_name) {
      case "SessionStart": // startup, resume, /clear, or after compaction: whatever ran before is over
        s.tools.clear();
        s.asked = [];
        if (ev.source !== "compact") s.subs.clear();
        if (typeof ev.model === "string") s.model = ev.model;
        break;
      case "UserPromptSubmit":
        s.tools.clear();
        s.asked = [];
        // Whoever was not in the background worked inside a turn that is over, also when its
        // end was not told (a turn the person breaks off sends no Stop).
        for (const [agentId, sub] of s.subs) if (!sub.bg) s.subs.delete(agentId);
        break;
      case "PreToolUse": {
        if (typeof ev.tool_use_id !== "string" || s.finished.includes(ev.tool_use_id)) break;
        if (inSub(ev)) {
          // A sub-agent that starts on something is at work, whether or not its start was heard
          // (Hotdesk may have been started since). If its caller has been in no turn for
          // longer than an event can be late, it is not in the foreground of one.
          const sub = ev.agent_type ? hear(s, ev.agent_id, String(ev.agent_type)) : s.subs.get(ev.agent_id) ?? null;
          const caller = ctx.agentOf(id);
          if (sub && caller && !inTurn(caller) && Date.now() - (caller.since ?? 0) > LATE) sub.bg = true;
          if (sub) {
            // The tool it is in, by the call's own id: a sub-agent can be in several at once. One
            // whose end was never told does not stand for ever.
            for (const [use, tool] of sub.tools) if (Date.now() - tool.at > QUIET) sub.tools.delete(use);
            if (sub.tools.size < REMEMBER) sub.tools.set(ev.tool_use_id, { name: typeof ev.tool_name === "string" ? ev.tool_name : "tool", at: Date.now() });
          }
        } else if (s.tools.size < REMEMBER || s.tools.has(ev.tool_use_id)) s.tools.set(ev.tool_use_id, typeof ev.tool_name === "string" ? ev.tool_name : "tool");
        if (!isAgentTool) break;
        const type = typeof ev.tool_input?.subagent_type === "string" ? ev.tool_input.subagent_type : null;
        const desc = typeof ev.tool_input?.description === "string" ? ev.tool_input.description.slice(0, 200) : "";
        // The sub-agent may have announced itself first; then this is the description it lacks.
        const early = [...s.subs.values()].find((x) => !x.desc && x.id !== ev.agent_id && Date.now() - x.at < 3000 && (!type || x.type === type));
        if (early) early.desc = desc;
        else if (s.asked.length < REMEMBER) s.asked.push({ use: ev.tool_use_id, type, desc });
        break;
      }
      case "PostToolUse":
      case "PostToolUseFailure":
        // A shell command that has run: Hotdesk counts the days since one pushed with force (tally.js).
        if (ev.hook_event_name === "PostToolUse" && ev.tool_name === "Bash") ran(ev.tool_input?.command, id);
        if (typeof ev.tool_use_id !== "string") break;
        s.tools.delete(ev.tool_use_id);
        for (const sub of s.subs.values()) sub.tools.delete(ev.tool_use_id); // whoever's it was
        if (!s.finished.includes(ev.tool_use_id)) remember(s.finished, ev.tool_use_id);
        if (isAgentTool) {
          s.asked = s.asked.filter((a) => a.use !== ev.tool_use_id);
          const agentId = ev.tool_response?.agentId;
          if (ev.tool_response?.status !== "async_launched") endSub(s, agentId);
          // A sub-agent sent to the background keeps running after its tool call has returned,
          // and this can arrive before its own SubagentStart (seen with Claude Code 2.1.335):
          // it is on the list from here, with the description the call gave it, and known to
          // be in the background.
          else if (typeof agentId === "string" && agentId) {
            const input = ev.tool_input ?? {};
            const type = typeof input.subagent_type === "string" && input.subagent_type ? input.subagent_type : "general-purpose";
            const sub = hear(s, agentId, type, typeof input.description === "string" ? input.description.slice(0, 200) : "");
            if (sub) sub.bg = true;
          }
        }
        break;
      case "SubagentStart": {
        // Claude Code's own internal helpers (prompt suggestions, /btw) have no type: not people.
        if (!inSub(ev) || !ev.agent_type) break;
        const type = String(ev.agent_type);
        const sub = hear(s, ev.agent_id, type); // it starts again when it is resumed
        if (!sub) break;
        sub.type = type;
        if (sub.desc) break;
        // Its description is in the Agent tool call that asked for it: the oldest one for this
        // type, else one that named no type.
        let at = s.asked.findIndex((a) => a.type === type);
        if (at < 0) at = s.asked.findIndex((a) => !a.type);
        if (at >= 0) sub.desc = s.asked.splice(at, 1)[0].desc;
        break;
      }
      case "SubagentStop":
        endSub(s, ev.agent_id);
        // With it comes the list of what is in flight in the background, which still names
        // the one that is stopping: `hear` does not take on whoever has just ended.
        settle(s, inFlight(ev.background_tasks), false);
        break;
      case "Stop":
      case "StopFailure":
        s.tools.clear();
        s.asked = [];
        // The turn is over, and so is whoever worked in its foreground. Sub-agents in the
        // background go on, and a Stop lists what is still in flight: that list is taken as it
        // is, so an event lost on the way (Hotdesk was not running, the hook timed out)
        // leaves nobody behind and nobody out. A StopFailure brings no list, and a Stop need
        // not: then those in the background stay as they are.
        settle(s, inFlight(ev.background_tasks), true);
        break;
      default: // PostCompact and anything else: only the context is looked at again
    }
  }

  ctx.route("POST /api/hook", async (req, res, url) => {
    const id = req.headers["x-herdr-terminal"] ?? url.searchParams.get("terminal");
    const ev = await readEvent(req);
    // Always the same empty answer: Claude Code must never read anything into it.
    const ok = () => ctx.json(res, 200, {});
    if (typeof id !== "string" || !ADDRESS.test(id) || !ev) return ok();
    // The status line's input instead of a hook event: Claude Code's own count and the real
    // window, what the session has cost, and how much of the account's limits is used.
    if (typeof ev.hook_event_name !== "string") {
      if (![ev.context_window, ev.cost, ev.rate_limits].some((part) => part && typeof part === "object")) return ok();
      const s = states.get(id) ?? (states.size < MOST ? states.set(id, fresh()).get(id) : null);
      if (!s) return ok();
      s.heard = Date.now();
      const mark = () => {
        const e = sessions.get(s.session);
        return JSON.stringify([s.context, s.session, e && [e.usd, e.base, e.before, e.apiMs, e.added, e.removed], limits]);
      };
      const before = mark();
      const line = ev.context_window;
      if (line?.context_window_size > 0) {
        s.window = line.context_window_size;
        s.told = true;
        // No tokens yet (nothing answered, or just compacted): what the transcript said stands.
        if (line.total_input_tokens > 0) s.context = round(line.total_input_tokens / s.window);
      }
      const transcript = transcriptPath(ev.transcript_path);
      if (transcript) s.transcript = transcript;
      spend(id, s, ev);
      const rates = ev.rate_limits && typeof ev.rate_limits === "object" ? ev.rate_limits : {};
      limit("fiveHour", rates.five_hour);
      limit("sevenDay", rates.seven_day);
      limit("spend", rates.spend_limit);
      if (mark() !== before) {
        if (rates.five_hour || rates.seven_day || rates.spend_limit) save();
        ctx.changed();
      }
      return ok();
    }
    if (ev.hook_event_name === "SessionEnd") {
      const known = states.has(id) || resumed.has(id);
      drop(id); // what the session cost stays on the day's bill, as one that has gone
      if (known) ctx.changed();
      return ok();
    }
    if (!states.has(id)) {
      if (states.size >= MOST) return ok();
      states.set(id, fresh());
    }
    const s = states.get(id);
    s.heard = Date.now();
    const before = shown(s);
    apply(id, ev);
    const transcript = transcriptPath(ev.transcript_path); // the conversation's own, also on a sub-agent's events
    if (transcript) s.transcript = transcript;
    // The session this terminal is in now: after `/clear` a new one, which has cost nothing yet.
    if (!inSub(ev) && typeof ev.session_id === "string" && SESSION.test(ev.session_id) && s.session !== ev.session_id) {
      s.session = ev.session_id;
      resumed.delete(id);
    }
    if (ev.hook_event_name === "Stop") measure(id, 600, true);
    else measure(id);
    if (shown(s) !== before) ctx.changed();
    return ok();
  }, { open: true });

  ctx.enrich((agent) => {
    const s = states.get(agent.id);
    // Only someone in the middle of a turn uses a tool or has a sub-agent in the foreground:
    // whatever a lost event left behind of those is not shown, and is cleared when their next
    // turn starts. A sub-agent in the background is listed whatever its caller is doing.
    const live = s && inTurn(agent);
    const key = sessionOf(agent), e = key ? sessions.get(key) : null;
    return {
      tool: live ? [...s.tools.values()].at(-1) ?? null : null,
      subs: s ? [...s.subs.values()].filter((sub) => live || sub.bg).map((sub) => ({ id: sub.id, type: sub.type, desc: sub.desc, tool: toolOf(sub), since: sub.at })) : [],
      context: s?.context ?? null,
      cost: e ? { usd: money(e.usd), today: money(todayOf(e)), apiMs: e.apiMs, added: e.added, removed: e.removed } : null,
    };
  });

  ctx.extra("usage", () => {
    expire();
    const { fiveHour, sevenDay, spend } = limits;
    return fiveHour || sevenDay || spend ? { fiveHour, sevenDay, spend } : null;
  });
  ctx.extra("spent", () => {
    const here = new Set(ctx.agents().map(sessionOf));
    let today = 0, gone = 0;
    for (const [key, e] of sessions) {
      today += todayOf(e);
      if (!here.has(key)) gone += todayOf(e);
    }
    return { today: money(today), gone: money(gone) };
  });

  // A sub-agent in the background whose end nobody told of, and no list of what is in flight
  // has come since to say so: after QUIET without a word of it, it is taken to have stopped.
  setInterval(() => {
    let any = false;
    for (const s of states.values()) {
      for (const [agentId, sub] of s.subs) {
        if (!sub.bg || Date.now() - sub.heard < QUIET) continue;
        s.subs.delete(agentId);
        any = true;
      }
    }
    // The day's bill starts anew at midnight, and a limit's window runs out, whoever speaks or not.
    if (roll()) any = true;
    if (expire()) any = true;
    if (any) ctx.changed();
  }, LOOK).unref();

  // A terminal that has ended is forgotten (after a moment's grace for one not listed yet).
  ctx.watch((agents) => {
    const there = new Set(agents.map((a) => a.id));
    for (const [id, s] of states) if (!there.has(id) && Date.now() - s.heard > GRACE) drop(id);
  });
}
