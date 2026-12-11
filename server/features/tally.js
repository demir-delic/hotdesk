// What Hotdesk counts about the work itself, for a poster and for the team board: the days
// since anybody last pushed with force, and how long people have waited today for the one
// they work for. In the feed's top level:
//
//   tally: {
//     forcePush: { days, record, last, since },
//     waits: { count, median, longest },
//     gossip: { forcePush: { id, at } | null, asks: [{ id, count }], again: [{ id, what, times, minutes }] },
//   }
//
// `days` is how many nights have passed since the last push with force (since the office began
// to count, while there has been none), `record` the most there have ever been between two,
// the run that is under way among them; `last` is when it happened (ms, null for never) and
// `since` when the count began. `waits` is of today, by the computer's clock: how many times
// somebody who waited for an answer got one, the median and the longest of those waits in ms
// (both null while there has been none). `gossip` is what can be said of somebody over a cup
// (web/people/sim.js, `rumours`): whose terminal last pushed with force and when, how many
// times each of those who are there has been answered today, and who has run one and the same
// shell command at least AGAIN times today (`what` is the start of it, `minutes` from the first
// time to the last). The commands are kept in memory only: a restart forgets them.
//
// A push with force is heard from Claude Code's hook: server/features/hook.js hands every shell
// command that has run to `ran` below. A wait is seen in the list of agents: somebody who was
// blocked on a question or a permission and no longer is, and is still there, has been
// answered, and had waited since their state began. Who waits to log in, or stands at a usage
// limit, waits for something else.
//
// Kept in `.hotdesk/tally-<port>.json` (git ignores the folder), so that a restart of the
// server loses neither the run of days nor the day's waits. The demo counts its own people's
// waits as they happen and makes the days up; it writes nothing.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const DAY = 86_400_000;
const WAITS = 2000; // waits kept for one day: more than anybody answers
const LOOK = 60_000; // how often the date is looked at, for midnight
const AGAIN = 4; // the same command this many times in a day is something to talk about
const COMMANDS = 60; // different commands remembered of one terminal in a day
const WHAT = 28; // letters of a command that are passed on
const NOT_HIM = new Set(["auth", "limit", "usage", "usage_limit", "usage-limit", "rate_limit", "rate-limit", "quota"]);
const LIMIT = /\blimit\b|\bquota\b|\bout of (extra )?usage\b|\bcredit balance\b/i;

const dayOf = (at) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
/** How many nights lie between two moments. */
const nights = (from, to) => Math.max(0, Math.round((dayOf(to) - dayOf(from)) / DAY));

/**
 * Whether a shell command pushes with force: `git push` with `--force`, `--force-with-lease`,
 * `--force-if-includes`, `-f` among its short flags, or a refspec that begins with "+". Each
 * command of a line is looked at by itself, so that a word in another one (a commit's
 * message, an echo) is not taken for it; what stands in quotes is left out.
 */
export function forces(command) {
  if (typeof command !== "string" || command.length > 20_000 || !command.includes("push")) return false;
  const bare = command.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, " Q ");
  return bare.split(/&&|\|\||[;|&\n]|\$\(|`/).some((part) => {
    const words = part.trim().split(/\s+/);
    let at = words.findIndex((w) => w === "git" || w.endsWith("/git"));
    if (at < 0 || words.slice(0, at).some((w) => !/^\w+=/.test(w) && !["sudo", "command", "exec", "time", "then", "do", "{", "("].includes(w))) return false;
    for (at++; at < words.length; at++) { // git's own options before the verb: -C <dir>, -c <name=value>, --no-pager …
      if (words[at] === "-C" || words[at] === "-c") at++;
      else if (!words[at].startsWith("-")) break;
    }
    if (words[at] !== "push") return false;
    return words.slice(at + 1).some((w) => /^--force(-with-lease|-if-includes)?(=.*)?$/.test(w) || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(w) || /^\+[\w./-]/.test(w));
  });
}

let heard = () => {}; // set by install: what is done when a command that has run pushes with force
let noted = () => {}; // and what is done with every command that has run
/** A shell command that has run in the terminal `id`, as the hook tells it. */
export function ran(command, id = null) {
  if (typeof command === "string" && id) noted(command, id);
  if (forces(command)) heard(id);
}

export default function install(ctx) {
  const file = join(ctx.ROOT, ".hotdesk", `tally-${ctx.PORT}.json`);
  // The demo's days are made up: it began to count a while ago and has a record to beat.
  const kept = ctx.DEMO
    ? { since: Date.now() - 4 * DAY, last: Date.now() - 2 * DAY, by: null, record: 12, day: dayOf(Date.now()), waits: [], asks: {} }
    : { since: Date.now(), last: null, by: null, record: 0, day: dayOf(Date.now()), waits: [], asks: {} };
  const commands = new Map(); // terminal -> Map(command -> { n, first, last }), of today
  let around = []; // the terminals that are there, as last seen
  if (!ctx.DEMO) {
    try {
      const was = JSON.parse(readFileSync(file, "utf8"));
      if (was.since > 0) kept.since = was.since;
      if (was.last > 0) kept.last = was.last;
      if (typeof was.by === "string") kept.by = was.by;
      if (was.day === kept.day && was.asks && typeof was.asks === "object") for (const [id, n] of Object.entries(was.asks)) if (n > 0) kept.asks[id] = Math.floor(n);
      if (was.record >= 0) kept.record = Math.floor(was.record);
      if (was.day === kept.day && Array.isArray(was.waits)) kept.waits = was.waits.filter((ms) => ms >= 0).slice(-WAITS);
    } catch { /* no file yet, or not one of ours: the count begins now */ }
  }

  let complained = false;
  function save() {
    if (ctx.DEMO) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify(kept, null, 1));
      renameSync(`${file}.new`, file); // whole or not at all
    } catch (err) {
      if (!complained) console.error(`Hotdesk's tally is kept in memory only: ${err.message}`);
      complained = true;
    }
  }
  save(); // when the count began is not lost with a restart

  /** A new day: nobody has waited yet. True when the date had changed. */
  function roll() {
    const day = dayOf(Date.now());
    if (day === kept.day) return false;
    kept.day = day;
    kept.waits = [];
    kept.asks = {};
    commands.clear();
    save();
    return true;
  }

  noted = (command, id) => {
    const line = command.trim().split("\n")[0].replace(/\s+/g, " ").slice(0, 200);
    if (!line) return;
    const mine = commands.get(id) ?? commands.set(id, new Map()).get(id), now = Date.now();
    const seen = mine.get(line);
    if (seen) { seen.n++; seen.last = now; }
    else if (mine.size < COMMANDS) mine.set(line, { n: 1, first: now, last: now });
  };
  heard = (id) => {
    const now = Date.now();
    kept.record = Math.max(kept.record, nights(kept.last ?? kept.since, now));
    kept.last = now;
    kept.by = id ?? null;
    save();
    ctx.changed();
  };

  const forHim = (a) => a.state === "blocked" && !NOT_HIM.has(a.kind) && (a.kind === "permission" || a.kind === "question" || !LIMIT.test(a.msg ?? ""));
  ctx.watch((agents, previous) => {
    const now = Date.now();
    const there = new Map(agents.map((a) => [a.id, a]));
    around = agents.map((a) => a.id);
    let any = roll();
    for (const was of previous ?? []) {
      const is = there.get(was.id);
      if (!is || is.state === "blocked" || !forHim(was) || !(was.since > 0)) continue;
      const waited = now - was.since;
      if (!(waited >= 0) || waited > 7 * DAY) continue;
      kept.waits.push(waited);
      kept.asks[was.id] = (kept.asks[was.id] ?? 0) + 1;
      if (kept.waits.length > WAITS) kept.waits.shift();
      any = true;
    }
    if (any) save();
  });

  ctx.extra("tally", () => {
    const now = Date.now();
    const days = nights(kept.last ?? kept.since, now);
    const sorted = [...kept.waits].sort((a, b) => a - b), n = sorted.length;
    const median = n ? Math.round(n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : null;
    return {
      forcePush: { days, record: Math.max(kept.record, days), last: kept.last, since: kept.since },
      waits: { count: n, median, longest: n ? Math.round(sorted[n - 1]) : null },
      gossip: {
        // (the demo's push is made up, and so is whose it was: the first of its people)
        forcePush: kept.last && (kept.by ?? (ctx.DEMO ? around[0] : null)) ? { id: kept.by ?? around[0], at: kept.last } : null,
        asks: around.filter((id) => kept.asks[id] > 0).map((id) => ({ id, count: kept.asks[id] })),
        again: around.flatMap((id) => {
          let top = null, what = "";
          for (const [line, seen] of commands.get(id) ?? []) if (seen.n >= AGAIN && seen.n > (top?.n ?? 0)) { top = seen; what = line; }
          return top ? [{ id, what: what.length > WHAT ? `${what.slice(0, WHAT - 1)}…` : what, times: top.n, minutes: Math.max(1, Math.round((top.last - top.first) / 60_000)) }] : [];
        }),
      },
    };
  });

  // Midnight comes whoever speaks or not: the days go up by one and the day's waits begin anew.
  let shown = nights(kept.last ?? kept.since, Date.now());
  setInterval(() => {
    const days = nights(kept.last ?? kept.since, Date.now());
    if (roll() || days !== shown) ctx.changed();
    shown = days;
  }, LOOK).unref();
}
