// Peek: what is on somebody's screen right now, or what one of Claude Code's own sub-agents
// has been at, without selecting anybody.
//
//   POST /api/peek { id }
//
// For a terminal the answer is its screen as text:
//
//   { ok, kind: "screen", cols, rows, lines: [text…] }
//
// one string a row, as herdr-core gives them: nothing at the end of a row that is blank, and
// no rows after the last one that says something. Nothing is attached and nothing selected,
// so the terminal keeps its size and its program notices nothing (`terminal.read` with
// `lines: 0`, a millisecond; never history: notes/herdr.md, `terminal.read`). `cols` and `rows` are
// the size the terminal has, which is 200 by 120 while nobody views it.
//
// A built-in sub-agent has no terminal. Its id is `<terminal>#<sub id>`, as the page makes it
// of its caller's and its own, and the answer is the end of its transcript:
//
//   { ok, kind: "transcript", lines: [{ kind, text, at }] }
//
// the last dozen things in it, oldest first. `kind` is "task" (what it was told), "says"
// (what it said), "tool" (a tool it started on: `text` is the tool's name and the one thing
// that says what it is at, a command, a path, a pattern; `name` is the tool's name alone) or
// "result" (what came back; with `error: true` when the tool failed). `text` is 300 characters
// at most, `at` when it was written (ms).
//
// 404 for nobody: no such terminal, or no such helper of theirs.
// `{ ok, kind: "none", why }` where there is somebody and nothing to read.
//
// Where a sub-agent's transcript is. Claude Code writes it beside its caller's conversation:
// `<the conversation's transcript without ".jsonl">/subagents/agent-<sub id>.jsonl` (seen
// with 2.1.337; no hook event says so). The conversation's own path is known from the hook
// (features/hook.js), and like it this file is read only under Claude Code's own folder. It
// grows to many megabytes, so only its end is read, and that again only when the file has
// changed. A helper that has stopped can still be read for as long as its caller's terminal
// is there: the file stays.
import { open } from "node:fs/promises";
import { transcriptOf, transcriptPath } from "./hook.js";

const THINGS = 12; // things of a transcript that a peek gets
const LONGEST = 300; // characters of each
const PART = 256 * 1024; // a transcript is read from its end in parts of this size, as many as it takes to find a dozen things
const FAR = 8 << 20; // and no further back than this: rows can be long (what was sent to the model is kept in them)
const SUB = /^[\w-]{1,64}$/; // a sub-agent's id: Claude Code names its transcript after it
const KEPT = 32; // transcripts whose end is remembered until the file changes

const COLOURS = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g; // what a program writes to a terminal besides text
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f]/g; // all but tab and line feed

/** Text for one row of a peek: nothing a terminal would have taken for a command, and LONGEST characters at most. */
function clip(text) {
  const clean = String(text ?? "").slice(0, 16 * LONGEST).replace(COLOURS, "").replace(CONTROLS, "").trim();
  const chars = [...clean];
  return chars.length > LONGEST ? `${chars.slice(0, LONGEST - 1).join("").trimEnd()}…` : clean;
}

// The one thing in a tool's input that says what the tool is at, by the first of these it has.
const ABOUT = ["command", "pattern", "file_path", "notebook_path", "path", "url", "query", "skill", "description", "prompt", "subject", "message"];
function about(input, cwd) {
  if (!input || typeof input !== "object") return "";
  const said = (value) => typeof value === "string" && value.trim() !== "";
  const thing = ABOUT.map((key) => input[key]).find(said) ?? Object.values(input).find(said) ?? "";
  // A path under the folder it works in is said from there, as Claude Code itself shows it.
  return typeof cwd === "string" && cwd.length > 1 && thing.startsWith(`${cwd}/`) ? thing.slice(cwd.length + 1) : thing;
}

/** What a tool gave back, as text. */
function gave(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (part?.type === "text" && typeof part.text === "string" ? part.text : part?.type === "image" ? "[a picture]" : "")).filter(Boolean).join("\n");
}

/**
 * The things one entry of a transcript holds, in their order. Only what was said to the
 * sub-agent and by it counts: Claude Code keeps more in the file (what it sent to the model,
 * what it attached, reminders of its own).
 */
function thingsOf(entry, written) {
  if (!entry || (entry.type !== "user" && entry.type !== "assistant") || entry.isMeta) return [];
  const at = Date.parse(entry.timestamp) || written;
  const content = entry.message?.content;
  const blocks = typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : [];
  const things = [];
  for (const block of blocks) {
    if (block?.type === "text" && typeof block.text === "string") {
      const text = clip(block.text);
      if (text) things.push({ kind: entry.type === "user" ? "task" : "says", text, at });
    } else if (block?.type === "tool_use" && entry.type === "assistant") {
      const name = typeof block.name === "string" && block.name ? block.name.slice(0, 80) : "tool";
      things.push({ kind: "tool", text: clip(`${name} ${about(block.input, entry.cwd)}`), name, at });
    } else if (block?.type === "tool_result" && entry.type === "user") {
      things.push({ kind: "result", text: clip(gave(block.content)), at, ...(block.is_error === true && { error: true }) });
    }
  }
  return things;
}

export default function install(ctx) {
  const nobody = (res) => ctx.json(res, 404, { error: "There is nobody of that name." });
  const none = (res, why) => ctx.json(res, 200, { ok: true, kind: "none", why });
  const ends = new Map(); // path -> { size, mtimeMs, lines }: a transcript's end, until the file changes

  /** The last things in the transcript at `path`, oldest first; null when there is no such file. */
  async function tail(path) {
    let file;
    try {
      file = await open(path, "r");
    } catch {
      return null;
    }
    try {
      const { size, mtimeMs } = await file.stat();
      const kept = ends.get(path);
      if (kept?.size === size && kept.mtimeMs === mtimeMs) return kept.lines;
      let lines = [];
      let cut = Buffer.alloc(0); // the beginning of a row whose start lies in the part before
      for (let from = size; from > 0 && size - from < FAR && lines.length < THINGS;) {
        const length = Math.min(PART, from);
        from -= length;
        const { buffer } = await file.read(Buffer.alloc(length), 0, length, from);
        const part = Buffer.concat([buffer, cut]);
        const whole = from === 0 ? 0 : part.indexOf(10) + 1; // where the first row begins that is all there
        if (from > 0 && whole === 0) {
          cut = part; // one row, and not yet its start
          continue;
        }
        cut = part.subarray(0, whole);
        const rows = part.subarray(whole).toString("utf8").split("\n");
        for (let i = rows.length - 1; i >= 0 && lines.length < THINGS; i--) {
          if (!rows[i]) continue;
          let entry;
          try {
            entry = JSON.parse(rows[i]);
          } catch {
            continue; // the row that is being written
          }
          lines.unshift(...thingsOf(entry, mtimeMs));
        }
      }
      lines = lines.slice(-THINGS);
      ends.delete(path);
      ends.set(path, { size, mtimeMs, lines });
      if (ends.size > KEPT) ends.delete(ends.keys().next().value);
      return lines;
    } finally {
      await file.close();
    }
  }

  ctx.route("POST /api/peek", async (req, res) => {
    const { id } = await ctx.readBody(req);
    if (typeof id !== "string") return nobody(res);
    const hash = id.indexOf("#");
    const agent = ctx.agentOf(hash < 0 ? id : id.slice(0, hash));
    if (!agent) return nobody(res);

    if (hash < 0) {
      let text;
      try {
        text = await ctx.screen(agent.id);
      } catch (err) {
        return none(res, `Their screen could not be read: ${err.message}`);
      }
      const lines = typeof text === "string" && text !== "" ? text.split("\n") : [];
      return ctx.json(res, 200, { ok: true, kind: "screen", cols: agent.cols ?? null, rows: agent.rows ?? null, lines });
    }

    const sub = id.slice(hash + 1);
    if (ctx.DEMO) {
      const lines = ctx.core.transcript(agent.id, sub);
      return lines ? ctx.json(res, 200, { ok: true, kind: "transcript", lines }) : nobody(res);
    }
    if (!SUB.test(sub)) return nobody(res);
    const conversation = transcriptOf(agent.id);
    const path = conversation ? transcriptPath(`${conversation.slice(0, -".jsonl".length)}/subagents/agent-${sub}.jsonl`) : null;
    const lines = path ? await tail(path) : null;
    if (lines) return ctx.json(res, 200, { ok: true, kind: "transcript", lines });
    if (!agent.subs?.some((x) => x.id === sub)) return nobody(res);
    return none(res, path ? "They have written nothing down yet." : "Where their caller's conversation is written is not known yet.");
  });
}
