// Hire and send home: start a Claude Code from the office so that it is in Herdr too, and end
// a terminal the way closing it in Herdr does.
//
// Starting goes through the Herdr window when one is open (`herdr-app do space.new` or
// `tab.new`, with `focus: false` so the window stays where the person is). With no window,
// Hotdesk starts the terminal itself exactly as Herdr would (same shell wrapper, environment,
// `keep`, and the `herdr.space`/`herdr.tab` labels): Herdr adopts terminals that carry those
// labels the next time it starts, as a new space or tab for ids it has not seen.
//
// Ending is herdr-core's `terminal.kill`, which is all that closing a pane does in Herdr; the
// window drops the pane when the program has gone, and with it an emptied tab or space.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { findBin } from "../core.js";

const AGENT = "claude";
// What the Herdr app gives the terminals it starts (hc.rs, `run`).
const ENV = { TERM: "xterm-256color", COLORTERM: "truecolor", TERM_PROGRAM: "herdr" };

const bad = (message) => Object.assign(new Error(message), { status: 400 });
const freshId = (prefix) => prefix + randomBytes(16).toString("hex"); // as Herdr makes them: sp/tb + 32 hex digits

/** The folder to work in, checked: absolute (or under ~), there, and a folder. */
function folderOf(value, madeUp = false) {
  if (typeof value !== "string" || !value.trim()) throw bad("Which folder should they work in?");
  let dir = value.trim();
  if (dir === "~" || dir.startsWith("~/")) dir = join(homedir(), dir.slice(1));
  if (!isAbsolute(dir)) throw bad("The folder has to be a full path, such as /Users/you/source/project.");
  // The demo's agents work in folders that do not exist, and those are what its hire form offers. A path taken from the form's list ends in "/".
  if (madeUp) return dir.replace(/(?<=.)\/+$/, "");
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    throw bad(`There is no folder ${dir}.`);
  }
  if (!stat.isDirectory()) throw bad(`${dir} is a file, not a folder.`);
  return realpathSync(dir);
}

const same = (path, dir) => {
  try {
    return Boolean(path) && realpathSync(path) === dir;
  } catch {
    return false;
  }
};

/**
 * An agent with its first message in the person's own shell, which stays open when the agent
 * exits: the argv Herdr builds (window.rs, `unix_agent_argv`), so both start the same thing.
 */
function agentArgv(cmd) {
  const shell = process.env.SHELL || "/bin/sh";
  const name = basename(shell);
  const login = process.platform === "darwin"; // terminal sessions on macOS load the login profile, PATH included
  if (!["sh", "bash", "zsh", "dash", "ksh", "fish"].includes(name)) {
    const path = process.env.PATH ? `PATH='${process.env.PATH.replaceAll("'", "'\\''")}' ` : "";
    return ["/bin/sh", "-c", `${path}"$@"; exec "$0" -i`, shell, ...cmd];
  }
  const stay = login ? "-li" : "-i";
  const script = name === "fish" ? `command $argv[2..]; exec $argv[1] ${stay}` : `"$@"; exec "$0" ${stay}`;
  return [shell, login ? "-lic" : "-ic", script, shell, ...cmd];
}

/**
 * Runs one command in the open Herdr window. Gives `{ reply }`, or `{ missing: true }` when
 * there is no window to ask (or no herdr-app at all); throws what the window said otherwise.
 * Most of the window's commands act on whatever has the focus there when they are not told
 * what to act on: whoever calls this names the space, tab or terminal it means.
 */
export function herdr(command, args) {
  const bin = findBin("herdr-app");
  if (!bin) return Promise.resolve({ missing: true });
  return new Promise((done, fail) => {
    execFile(bin, ["do", command, JSON.stringify(args)], { timeout: 40_000 }, (err, stdout, stderr) => {
      let reply = null;
      try {
        reply = JSON.parse(stdout);
      } catch { /* an error went to stderr instead */ }
      if (!err && reply && !reply.error) return done({ reply });
      if (/no Herdr window/.test(stderr)) return done({ missing: true });
      fail(new Error(`Herdr: ${reply?.error ?? (stderr.trim().replace(/^herdr-app:\s*/, "") || err?.message || "no answer")}`));
    });
  });
}

const STARTING = 20_000; // ms a hired terminal is taken for a person before its Claude Code has said so itself

export default function install(ctx) {
  // A hired terminal is listed about a quarter of a second before its Claude Code first reports
  // (measured 2026-12-04: listed after 55 ms as a bare shell, claude-code after 308 ms). For that
  // moment Hotdesk already knows who is coming, so the page never sees a shell turn into a person.
  const starting = new Map(); // id -> when it was hired
  const hired = (id) => {
    for (const [old, since] of starting) if (Date.now() - since >= STARTING) starting.delete(old);
    if (typeof id !== "string") return null;
    starting.set(id, Date.now());
    ctx.changed(); // Herdr may have listed it before it answered
    return id;
  };
  ctx.enrich((agent) => {
    const since = starting.get(agent.id);
    if (since === undefined) return {};
    if (!agent.person && Date.now() - since < STARTING) return { person: true, state: agent.state ?? "idle" };
    starting.delete(agent.id); // it speaks for itself now, or never came to be one
    return {};
  });

  /** Someone on this machine whose Herdr space is in `dir`: a new agent there joins that space. */
  function teammate(dir) {
    const there = ctx.agents().filter((a) => a.machine === null && a.spaceId && same(a.cwd, dir));
    return there.find((a) => a.person) ?? there[0] ?? null;
  }

  ctx.route("POST /api/hire", async (req, res) => {
    const { folder, prompt, name } = await ctx.readBody(req);
    const dir = folderOf(folder, ctx.DEMO);
    if (prompt !== undefined && prompt !== null && typeof prompt !== "string") throw bad("The first message has to be text.");
    if (name !== undefined && name !== null && typeof name !== "string") throw bad("The name has to be text.");
    const task = (prompt ?? "").trim();
    const tabName = (name ?? "").trim();
    if (task.length > 20_000) throw bad("That first message is too long.");
    if (tabName.length > 80) throw bad("That name is too long.");

    if (ctx.DEMO) return ctx.json(res, 200, { ok: true, id: ctx.core.hire({ folder: dir, prompt: task, name: tabName }) });

    // A message that starts with a dash would be read as one of Claude Code's own options.
    const cmd = task.startsWith("-") ? [AGENT, "--"] : [AGENT];
    const mate = teammate(dir);

    const asked = mate
      ? await herdr("tab.new", { space: mate.spaceId, folder: dir, argv: cmd, focus: false, ...(task && { task }), ...(tabName && { name: tabName }) })
      : await herdr("space.new", { folder: dir, argv: cmd, focus: false, ...(task && { task }), ...(tabName && { tab: tabName }) });
    if (!asked.missing) return ctx.json(res, 200, { ok: true, id: hired(asked.reply.terminal ?? asked.reply.result?.terminal) });

    // No Herdr window. The labels are what puts the terminal in a space and tab once Herdr
    // starts; `where` is Herdr's own wording of that place, which it rewrites when it adopts it.
    const tabs = new Set(ctx.agents().filter((a) => mate && a.spaceId === mate.spaceId).map((a) => a.tabId));
    const place = `${mate ? mate.space : basename(dir)} / ${tabName || tabs.size + 1}`;
    const started = await ctx.core.request("terminal.run", {
      argv: agentArgv(task ? [...cmd, task] : cmd),
      cwd: dir,
      env: ENV,
      keep: true,
      labels: { "herdr.space": mate?.spaceId ?? freshId("sp"), "herdr.tab": freshId("tb"), "herdr.seen": "0", where: place },
      // Hotdesk itself may run in a Herdr terminal; the new agent is nobody's helper.
      no_parent: true,
      no_notify: true,
      wait: false,
    }, 30_000);
    return ctx.json(res, 200, { ok: true, id: hired(started.address) });
  });

  ctx.route("POST /api/dismiss", async (req, res) => {
    const { id } = await ctx.readBody(req);
    if (!ctx.known(id)) return ctx.json(res, 404, { error: "no such terminal" });
    if (!ctx.DEMO && id === process.env.HC_TERMINAL_ID) return ctx.json(res, 409, { error: "That terminal is running Hotdesk itself." });
    if (ctx.DEMO) ctx.core.dismiss(id);
    else await ctx.core.request("terminal.kill", { terminal: id }, 30_000); // hangup, then terminate, then kill: it can take a moment
    return ctx.json(res, 200, { ok: true });
  });
}
