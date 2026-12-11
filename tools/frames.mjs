// Where frames come late in Hotdesk as it is really used: reads what the page wrote down
// about its own frames (web/art/frames.js, server/features/frames.js: `.hotdesk/frames/<day>.jsonl`)
// and prints it in few lines. This is the first thing to read when the question is whether
// the office stutters, or where: nothing needs to be measured for it.
//
//   npm run frames                    the last seven days, by place, style, day or dark, and what the view was doing
//   npm run frames -- --days 1        only today
//   npm run frames -- --by weather    told apart by something else: any of place, art, dark, mode, weather, card, px,
//   npm run frames -- --by art,mode   people, scale, engine, day (the date), hour; several with commas
//   npm run frames -- --where place=<id>,art=lit     only the frames of which that is true
//   npm run frames -- --all           also what a browser nobody sat at reported (left out otherwise)
//   npm run frames -- --json          the rows as JSON
//
// Columns: minutes of frames, frames, the share that came late (more than half a refresh of
// the screen after they were due) and how many refreshes went by without a picture for every
// thousand frames; the usual wait and what was due (ms: 16.7 at sixty a second while the view
// moves or somebody walks, 33.3 otherwise); the longest wait; the page's own work on a frame,
// usual and hardest, with between them the page's other work per frame ("besides": the
// server's word taken in, the roster, the card's terminal) (ms; what the graphics card then
// does is not in it: frames late with little work are the card's, or something else on the
// machine); the share of the canvas a
// moving view was drawn at (below 0.75: the painter had to go smaller to keep up).
// Then the stalls: waits of a tenth of a second and more, the worst first.
//
// How to read it: a row with much time and a late share of a few per cent or more is a
// stutter that is seen; a share under one per cent is the machine at something else now and then.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The reports of the last `days` days in `dir`, oldest first. A line that is not JSON is skipped. */
export function read(dir, days = 7) {
  if (!existsSync(dir)) return [];
  const names = readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(n)).sort().slice(-days);
  const reports = [];
  for (const name of names) {
    for (const line of readFileSync(join(dir, name), "utf8").split("\n")) {
      if (!line) continue;
      try { reports.push(JSON.parse(line)); } catch { /* a line cut short by a crash */ }
    }
  }
  return reports;
}

/** How a late frame came, as the page counts it (web/main.js, where the timer is). */
const HOW = ["timerLate", "passedOver", "askedLate"];
const two = (n) => String(n).padStart(2, "0");
/** What a bucket or a stall is told apart by, under one of the names `--by` takes. */
function fact(name, record, report) {
  const at = new Date(record.at ?? report.at);
  if (name === "engine") return report.engine;
  if (name === "day") return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  if (name === "hour") return `${two(at.getHours())}h`;
  if (name === "dark") return record.dark ? "dark" : "day";
  if (name === "card") return record.card ? "card" : "-";
  return String(record[name] ?? "?");
}

/**
 * The reports as rows, one for each combination of the facts in `by`, the most time first.
 * @param where  { name: value } that a bucket must match to count
 * @param all    also the reports of a browser nobody sat at
 */
export function summarise(reports, { by = ["place", "art", "dark", "mode"], where = {}, all = false } = {}) {
  const rows = new Map(), stalls = [];
  for (const report of reports) {
    if (report.auto && !all) continue;
    const wanted = (record) => Object.entries(where).every(([name, value]) => fact(name, record, report) === value);
    for (const b of report.buckets ?? []) {
      if (!wanted(b)) continue;
      const key = by.map((name) => fact(name, b, report));
      let row = rows.get(key.join("\t"));
      if (!row) rows.set(key.join("\t"), row = { key, secs: 0, frames: 0, late: 0, missed: 0, wait: 0, due: 0, longest: 0, work: 0, besides: 0, hardest: 0, scale: 0, after: {}, unasked: 0, how: {} });
      row.secs += b.secs ?? (b.wait * b.frames) / 1000;
      row.frames += b.frames;
      row.late += b.late ?? 0;
      row.missed += b.missed ?? 0;
      row.unasked += b.unasked ?? 0;
      for (const how of HOW) if (b[how]) row.how[how] = (row.how[how] ?? 0) + b[how];
      row.wait += b.wait * b.frames;
      row.due += (b.mode === "still" ? Math.ceil(30.5 / b.pulse) * b.pulse : b.pulse < 11 ? 2 * b.pulse : b.pulse) * b.frames;
      row.work += (b.work ?? 0) * b.frames;
      row.besides += (b.besides ?? 0) * b.frames;
      row.scale += (b.scale ?? 1) * b.frames;
      row.longest = Math.max(row.longest, b.longest ?? 0);
      row.hardest = Math.max(row.hardest, b.hardest ?? 0);
      for (const [what, n] of Object.entries(b.after ?? {})) row.after[what] = (row.after[what] ?? 0) + n;
    }
    for (const s of report.stalls ?? []) if (wanted(s)) stalls.push({ ...s, engine: report.engine });
  }
  const out = [...rows.values()].map((r) => ({
    key: r.key, minutes: +(r.secs / 60).toFixed(1), frames: r.frames, late: +(100 * r.late / r.frames).toFixed(2), missed: +(1000 * r.missed / r.frames).toFixed(1),
    wait: +(r.wait / r.frames).toFixed(1), due: +(r.due / r.frames).toFixed(1), longest: r.longest, work: +(r.work / r.frames).toFixed(1), besides: +(r.besides / r.frames).toFixed(1), hardest: r.hardest,
    scale: +(r.scale / r.frames).toFixed(2), after: r.after, unasked: r.unasked, how: r.how,
  })).sort((a, b) => b.minutes - a.minutes);
  stalls.sort((a, b) => b.ms - a.ms);
  return { by, rows: out, stalls };
}

function table(head, lines) {
  const wide = head.map((h, i) => Math.max(h.length, ...lines.map((l) => String(l[i]).length)));
  return [head, ...lines].map((l) => l.map((c, i) => (typeof c === "number" ? String(c).padStart(wide[i]) : String(c).padEnd(wide[i]))).join("  ").trimEnd()).join("\n");
}

/** The summary as text. */
export function print({ by, rows, stalls }, { most = 12 } = {}) {
  if (!rows.length) return "No frames are written down yet. Hotdesk's server (not the demo) writes them to .hotdesk/frames/ once a minute while its page is open and looked at.";
  const out = [table([...by, "min", "frames", "late %", "missed ‰", "wait", "due", "longest", "work", "besides", "hardest", "scale"],
    rows.map((r) => [...r.key, r.minutes, r.frames, r.late, r.missed, r.wait, r.due, r.longest, r.work, r.besides, r.hardest, r.scale]))];
  const after = {};
  for (const r of rows) for (const [what, n] of Object.entries(r.after)) after[what] = (after[what] ?? 0) + n;
  if (Object.keys(after).length) out.push(`Late frames that came after something the page did (frame: a frame that took long itself; the rest are the browser's or the card's): ${Object.entries(after).map(([what, n]) => `${what} ${n}`).join(", ")}`);
  const how = {}; let unasked = 0;
  for (const r of rows) { unasked += r.unasked; for (const [what, n] of Object.entries(r.how)) how[what] = (how[what] ?? 0) + n; }
  if (unasked || Object.keys(how).length) out.push(`Frames the browser did not ask for in time, drawn by the page's timer: ${unasked}. How the late ones came (since the page says): ${how.passedOver ?? 0} only after a refresh had gone by with neither an asking nor the timer, ${how.timerLate ?? 0} by a timer that was late itself, ${how.askedLate ?? 0} asked for late in their own refresh.`);
  if (stalls.length) {
    const when = (s) => { const at = new Date(s.at); return `${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`; };
    out.push(`Stalls (a tenth of a second or more): ${stalls.length}; the ${Math.min(most, stalls.length)} longest:`);
    out.push(table(["when", "ms", "page's work", "mode", "after", "place", "art", "", "weather", "card"],
      stalls.slice(0, most).map((s) => [when(s), s.ms, s.work ?? "?", s.mode, s.after ?? "-", s.place ?? "?", s.art ?? "?", s.dark ? "dark" : "day", s.weather ?? "?", s.card ? "card" : "-"])));
  }
  return out.join("\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  const dir = value("--dir", join(dirname(fileURLToPath(import.meta.url)), "..", ".hotdesk", "frames"));
  const where = Object.fromEntries(String(value("--where", "")).split(",").filter(Boolean).map((pair) => pair.split("=")));
  const summary = summarise(read(dir, Number(value("--days", 7))), { by: String(value("--by", "place,art,dark,mode")).split(","), where, all: args.includes("--all") });
  console.log(args.includes("--json") ? JSON.stringify(summary, null, 1) : print(summary));
}
