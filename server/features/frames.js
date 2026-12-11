// How the frames came in Hotdesk as it is really used: the page counts every frame it draws
// (web/art/frames.js) and says once a minute how they came; this writes it down, a line a
// report, in `.hotdesk/frames/<day>.jsonl` inside the project (git ignores `.hotdesk/`). Nothing
// of it leaves the machine. `npm run frames` (tools/frames.mjs) reads the files and says where
// frames come late; a session that is asked about performance reads that and measures nothing.
//
//   POST /api/frames   { engine, auto, buckets: [{ mode, scale, place, art, …, frames, late, missed, wait, longest, work, hardest, pulse, secs, after }], stalls: [{ at, ms, work, mode, … }] }
//   -> { ok: true }
//   GET  /api/frames   -> { kept, file, last }: how many reports came since the server started, the file they go to (null in the demo), the last one
//
// The demo keeps the last report in memory and writes nothing: the smoke check and every
// measuring script run against a demo server, and what a headless browser did is not what
// somebody using Hotdesk saw. Files older than thirty days are removed.
import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const KEEP_DAYS = 30;
/** What a report may hold: more is cut off, so that no page can fill the disk. */
const BUCKETS = 60, STALLS = 24, FIELDS = 24, TEXT = 48;

const day = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/** A flat record of short strings, finite numbers and booleans; one level of the same under `after`. Everything else is dropped. */
function plain(record, deep = true) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const out = {};
  for (const [name, value] of Object.entries(record).slice(0, FIELDS)) {
    const key = name.slice(0, TEXT);
    if (typeof value === "string") out[key] = value.slice(0, TEXT);
    else if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) out[key] = value;
    else if (deep && name === "after") out[key] = plain(value, false) ?? {};
  }
  return out;
}

export default function install(ctx) {
  const dir = ctx.DEMO ? null : join(ctx.ROOT, ".hotdesk", "frames");
  let kept = 0, last = null, pruned = "";
  /** Removes the files of days long gone, once a day. */
  const prune = (today) => {
    if (pruned === today) return;
    pruned = today;
    const oldest = day(new Date(Date.now() - KEEP_DAYS * 86_400_000));
    for (const name of readdirSync(dir)) {
      if (/^\d{4}-\d\d-\d\d\.jsonl$/.test(name) && name.slice(0, 10) < oldest) rmSync(join(dir, name), { force: true });
    }
  };

  ctx.route("POST /api/frames", async (req, res) => {
    const body = await ctx.readBody(req, 256_000);
    const buckets = (Array.isArray(body.buckets) ? body.buckets : []).slice(0, BUCKETS).map((b) => plain(b)).filter((b) => b && b.frames > 0 && typeof b.mode === "string");
    if (!buckets.length) return ctx.json(res, 400, { error: "no frames in that" });
    const stalls = (Array.isArray(body.stalls) ? body.stalls : []).slice(0, STALLS).map((s) => plain(s, false)).filter((s) => s && s.ms > 0);
    const report = { at: Date.now(), engine: typeof body.engine === "string" ? body.engine.slice(0, TEXT) : "?", ...(body.auto === true ? { auto: true } : {}), buckets, stalls };
    kept++;
    last = report;
    if (dir) {
      const today = day();
      try {
        mkdirSync(dir, { recursive: true });
        prune(today);
        appendFileSync(join(dir, `${today}.jsonl`), `${JSON.stringify(report)}\n`);
      } catch (err) {
        console.error(`frames: not written down: ${err.message}`);
      }
    }
    return ctx.json(res, 200, { ok: true });
  });

  ctx.route("GET /api/frames", (req, res) => ctx.json(res, 200, { kept, file: dir ? join(dir, `${day()}.jsonl`) : null, last }));
}
