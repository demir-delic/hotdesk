// What a terminal record from the server means in the office: who counts as a person, what a
// shell is called, which pose goes with which tool. Nothing in here touches the scene.

/** Programs that are a shell waiting for a command, not something running. */
const SHELLS = new Set(["bash", "zsh", "fish", "sh", "dash", "ksh", "tcsh", "csh", "nu", "login"]);

/** Only Claude Code is a person; every other terminal is equipment. */
export function isPerson(a) {
  if (typeof a.person === "boolean") return a.person;
  return Boolean(a.agent && (a.app === "claude-code" || a.program === "claude")); // a server from before `person`
}

/**
 * What makes a terminal the same terminal: its address together with when it was created.
 * Names and faces hang on this, so they survive page loads and whatever else comes and goes.
 */
export const identity = (a) => `${a.id}@${a.created ?? 0}`;

/** Oldest first, so anything dealt out in order goes to the same terminals every time. */
export const byAge = (a, b) => (a.created ?? 0) - (b.created ?? 0) || String(a.id).localeCompare(String(b.id));

const program = (a) => (a.program ?? "").replace(/^.*\//, "").replace(/^-/, "");

/** What a person would call a terminal that is not an agent: where it is, then what runs in it. */
export function gearLabel(a) {
  const where = [a.space, a.tab && a.tab !== "1" ? a.tab : null].filter(Boolean).join(" / ");
  return [a.machine, where, a.name || program(a) || "shell"].filter(Boolean).join(" · ");
}

/** True when something other than a plain shell is in the foreground: a dev server, a build, a REPL. */
export function isRunning(a) {
  const name = program(a).toLowerCase();
  return name !== "" && !SHELLS.has(name);
}

// There is no field for "out of usage", so it is read off the status. Either the kind says so
// (none of these has been seen from Herdr yet), or the message does. A question or a
// permission request is never taken for one, whatever its wording, and neither is the line a
// working agent reports about what it is doing: both may well mention a rate limit.
const LIMIT_KINDS = new Set(["limit", "usage", "usage_limit", "usage-limit", "rate_limit", "rate-limit", "quota"]);
const LIMIT_WORDS = new RegExp([
  "\\b(usage|rate|session|weekly|daily|hourly|5-hour|spending|opus|sonnet) limit",
  "limit (reached|exceeded|hit)\\b",
  "\\b(hit|reached|exceeded) (your|the) .{0,24}limit",
  "\\bout of (extra )?usage\\b",
  "\\blimit (will )?resets?\\b",
  "\\bquota (reached|exceeded)\\b",
  "\\bcredit balance is too low\\b",
].join("|"), "i");
export function usageLimit(a) {
  if (LIMIT_KINDS.has(a.kind)) return true;
  if (a.state === "working" || a.kind === "permission" || a.kind === "question") return false;
  return LIMIT_WORDS.test(a.msg ?? "");
}

// The pose that goes with the tool in use. Anything not listed is plain typing.
const TOOL_POSE = {
  bash: "shell", bashoutput: "shell", killshell: "shell", killbash: "shell",
  edit: "edit", write: "edit", multiedit: "edit", notebookedit: "edit",
  read: "read", notebookread: "read",
  grep: "search", glob: "search", ls: "search", toolsearch: "search",
  webfetch: "phone", websearch: "phone", agent: "phone", task: "phone",
  todowrite: "think", exitplanmode: "think", enterplanmode: "think", askuserquestion: "think", skill: "think",
};
export function toolPose(tool) {
  if (!tool) return "type";
  const key = String(tool).toLowerCase();
  return TOOL_POSE[key] ?? (key.startsWith("mcp__") ? "phone" : "type"); // an MCP tool is a call to somewhere else
}

/** The column of the team board someone's sticky note belongs in. */
export const boardColumn = (state) => ({ working: "working", blocked: "blocked", error: "blocked", done: "done" })[state] ?? "idle";

/**
 * Claude Code's built-in sub-agents are not terminals. Each gets a record of its own, shaped
 * like a helper started with `hc run`, so it can sit in the meeting with its parent. `before`
 * is the record it had on the last sync: a sub-agent has been at it since it was first seen.
 */
export function subRecord(parent, sub, k, before, now) {
  return {
    id: `${parent.id}#${sub.id ?? k}`, sub: true, type: sub.type ?? null, agent: true, person: true, machine: null,
    app: parent.app, program: parent.program, title: sub.desc || sub.type || "sub-agent", name: null, cwd: parent.cwd,
    space: parent.space, spaceId: parent.spaceId, tab: parent.tab, tabId: parent.tabId,
    state: "working", kind: null, msg: sub.desc ?? "", progress: null, since: before?.since ?? sub.since ?? now, turn: 0, seen: null,
    parent: parent.id, created: before?.created ?? sub.since ?? now,
    tool: sub.tool ?? null, // the tool this helper is in right now, where the feed says (server/features/hook.js)
  };
}
