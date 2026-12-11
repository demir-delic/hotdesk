#!/usr/bin/env node
// Sets Hotdesk up on somebody's computer, and takes it off again. The same on macOS, Linux
// and Windows: it needs Node and git and nothing else.
//
//   npx hotdesk [dir]                from nothing: clone the source into `dir` (asked for when it
//                                    is not given), then the same as `npm run setup` in there
//   npx hotdesk --demo [dir]         from nothing, only to look: clone, install what the page
//                                    needs and start the demo. Nothing outside the folder changes
//   npm run setup                    in a clone: install what the page needs, look for Herdr, and
//                                    wire Claude Code's hook and status line to this folder
//   npm run setup -- --remove        take the hook out and put the status line back as it was
//   npm run setup -- --dry-run       say what would change, and change nothing
//
//   --yes              do not ask before changing Claude Code's settings (Herdr's installer is
//                      never run without being asked: without a keyboard its command is printed)
//   --no-status-line   wire the hook only: Hotdesk then knows no cost
//
// What it changes outside the project is one file, Claude Code's settings (`settings.json` in
// $CLAUDE_CONFIG_DIR, else in ~/.claude), and only two things in it: an entry under each of
// EVENTS in "hooks", and the "statusLine" command. Everything else in the file is written back
// as it was read. A copy from before is left beside it (`settings.json.before-hotdesk-<time>`),
// what is about to change is said first, and nothing is written without a yes.
//
// The entries hold the full path of this folder and of the Node that ran this: after the folder
// has moved, or Node was replaced, run it again. It can be run as often as you like.
//
// The status line that was there before is kept in `.hotdesk/statusline.json` in the project;
// tools/hotdesk-statusline.mjs runs it, so the line looks as it did.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const WINDOWS = process.platform === "win32";
/** The hook events Hotdesk listens to (server/features/hook.js). */
const EVENTS = [
  "SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
  "SubagentStart", "SubagentStop", "Stop", "StopFailure", "PostCompact", "SessionEnd",
];
/** Herdr's own installers, as its README gives them. */
const HERDR = WINDOWS
  ? { show: "irm https://releases.herdr.dev/app/install.ps1 | iex   (in PowerShell)", run: ["powershell", ["-NoProfile", "-Command", "irm https://releases.herdr.dev/app/install.ps1 | iex"]] }
  : { show: "curl -fsSL https://releases.herdr.dev/app/install.sh | sh", run: ["sh", ["-c", "curl -fsSL https://releases.herdr.dev/app/install.sh | sh"]] };

const flags = new Set(process.argv.slice(2).filter((arg) => arg.startsWith("--")));
const words = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const YES = flags.has("--yes"), DRY = flags.has("--dry-run");

const say = (text = "") => console.log(text);
/** A question with yes or no for an answer. Without a keyboard it is no, unless --yes says otherwise. */
async function yes(question, { always = YES } = {}) {
  if (always) return true;
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}
async function ask(question, fallback) {
  if (!process.stdin.isTTY) return fallback;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [${fallback}] `);
  rl.close();
  return answer.trim() || fallback;
}
/** Runs a program with its output on ours. True when it ended well. */
const run = (bin, args, options = {}) => spawnSync(bin, args, { stdio: "inherit", ...options }).status === 0;

// --- what is written into the settings ----------------------------------------------------------

/** A path as it stands in a command: in double quotes, with forward slashes on Windows too (every shell there takes them). */
function quoted(path) {
  const plain = WINDOWS ? path.replaceAll("\\", "/") : path;
  if (/["$`\\\n]/.test(plain)) throw new Error(`The path ${path} has a character in it that cannot stand in a command. Move the folder and run setup again.`);
  return `"${plain}"`;
}
const commandFor = (script) => `${quoted(process.execPath)} ${quoted(join(ROOT, "tools", script))}`;

/** Is this hook or status line command one of Hotdesk's, wherever its folder was and whichever of the two kinds it is? */
const isHook = (command) => /(?:office|hotdesk)-hook\.(sh|mjs)/.test(command ?? "");
const isRelay = (command) => /(?:office|hotdesk)-statusline\.(sh|mjs)/.test(command ?? "");
/** What a status line command of Hotdesk's first kind (`hotdesk-statusline.sh <the command before>`) has behind it, or null. */
const behindRelay = (command) => command.replace(/^.*?(?:office|hotdesk)-statusline\.sh["']?\s*/, "").trim() || null;

/** The settings without anything of Hotdesk's under "hooks". `keepEmpty`: "hooks" stays where it is even with nothing left in it. */
function withoutHooks(settings, keepEmpty = false) {
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    if (!Array.isArray(groups)) { hooks[event] = groups; continue; }
    const kept = [];
    for (const group of groups) {
      if (!Array.isArray(group?.hooks) || !group.hooks.some((hook) => isHook(hook?.command))) { kept.push(group); continue; }
      const rest = group.hooks.filter((hook) => !isHook(hook?.command));
      if (rest.length) kept.push({ ...group, hooks: rest });
    }
    if (kept.length) hooks[event] = kept;
  }
  // every key where it was: the file is somebody's own, and is read by them again
  const next = {};
  for (const [key, value] of Object.entries(settings)) {
    if (key !== "hooks") next[key] = value;
    else if (Object.keys(hooks).length || keepEmpty) next.hooks = hooks;
  }
  return next;
}

/**
 * The settings with Hotdesk wired in, and the status line command that was there before
 * (`before`: a command, or null for none; `kept` is what an earlier setup had found).
 */
function wired(settings, { statusLine, kept }) {
  const next = withoutHooks(settings, true);
  next.hooks = { ...next.hooks };
  const entry = { type: "command", command: commandFor("hotdesk-hook.mjs"), async: true, timeout: 5 };
  for (const event of EVENTS) next.hooks[event] = [...(next.hooks[event] ?? []), { hooks: [entry] }];
  const now = settings.statusLine?.command ?? null;
  let before = now;
  if (/(?:office|hotdesk)-statusline\.mjs/.test(now ?? "")) before = kept;
  else if (isRelay(now)) before = behindRelay(now);
  if (statusLine) next.statusLine = { ...settings.statusLine, type: "command", command: commandFor("hotdesk-statusline.mjs") };
  else if (isRelay(now)) Object.assign(next, restored(settings.statusLine, before));
  return { next, before };
}

/** `{ statusLine }` as it was before Hotdesk stood in front of it; nothing at all where there was none. */
const restored = (statusLine, before) => (before ? { statusLine: { ...statusLine, command: before } } : { statusLine: undefined });

/** The settings with nothing of Hotdesk's in them. */
function unwired(settings, kept) {
  const next = withoutHooks(settings);
  const now = settings.statusLine?.command ?? null;
  if (isRelay(now)) Object.assign(next, restored(settings.statusLine, /(?:office|hotdesk)-statusline\.mjs/.test(now) ? kept : behindRelay(now)));
  if (next.statusLine === undefined) delete next.statusLine;
  return next;
}

// --- the files ------------------------------------------------------------------------------------

const KEPT = join(ROOT, ".hotdesk", "statusline.json");
const readKept = () => { try { return JSON.parse(readFileSync(KEPT, "utf8")).command ?? null; } catch { return null; } };

/** Claude Code's settings file: where it is (through a link, where it really is) and what it holds. */
function readSettings() {
  const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  let file = join(dir, "settings.json");
  if (!existsSync(file)) return { file, text: null, settings: {} };
  file = realpathSync(file);
  const text = readFileSync(file, "utf8");
  try {
    const settings = JSON.parse(text);
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("it is not an object");
    return { file, text, settings };
  } catch (err) {
    throw new Error(`${file} cannot be read as JSON (${err.message}). Nothing was changed: put it right, or wire the hook by hand (README.md says how).`);
  }
}

/** Now, by the computer's own clock, as 20261207-234335. */
function stamp() {
  const now = new Date(), two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
}

/** Writes the settings whole or not at all, leaving a copy of what was there. Returns the copy's path, or null when there was nothing. */
function writeSettings({ file, text }, next) {
  mkdirSync(dirname(file), { recursive: true });
  let copy = null;
  if (text !== null) {
    copy = `${file}.before-hotdesk-${stamp()}`;
    for (let n = 2; existsSync(copy); n++) copy = `${file}.before-hotdesk-${stamp()}-${n}`; // never over an earlier copy
    copyFileSync(file, copy);
  }
  const fresh = `${file}.hotdesk-new`;
  writeFileSync(fresh, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(fresh, file);
  return copy;
}

// --- the steps -----------------------------------------------------------------------------------

/** `name` where Herdr's installers put it or on the PATH, or null. */
function findHerdr(name) {
  const dirs = [...(process.env.PATH ?? "").split(delimiter), join(homedir(), ".local", "bin")];
  if (WINDOWS && process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, "Programs", "herdr-app"));
  for (const dir of dirs) {
    for (const file of WINDOWS ? [`${name}.exe`, name] : [name]) if (dir && existsSync(join(dir, file))) return join(dir, file);
  }
  return null;
}

/** Where the source can be cloned from: $HOTDESK_REPO, else what package.json names. */
function source() {
  if (process.env.HOTDESK_REPO) return process.env.HOTDESK_REPO;
  try {
    const { repository } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const url = typeof repository === "string" ? repository : repository?.url;
    if (!url) return null;
    return /^github:/.test(url) ? `https://github.com/${url.slice(7)}.git` : url.replace(/^git\+/, "");
  } catch { return null; }
}

/** Run from a copy that is not a clone (npx keeps one in its cache): get the source, and carry on in there. */
async function fromNothing() {
  const from = source();
  if (!from) throw new Error("This copy is not a git clone and does not say where the source is. Clone the project yourself and run `npm run setup` in it.");
  if (!run("git", ["--version"], { stdio: "ignore" })) throw new Error("git was not found. Install it (https://git-scm.com) and run this again.");
  const dir = resolve(words[0] ?? await ask("Where should Hotdesk's source go?", join(process.cwd(), "hotdesk")));
  if (existsSync(join(dir, "tools", "setup.mjs"))) say(`${dir} is there already: setting that one up.`);
  else if (existsSync(dir)) throw new Error(`${dir} exists and is not Hotdesk. Name another folder.`);
  else if (DRY) return say(`Would clone ${from} into ${dir} and set it up there.`);
  else if (!run("git", ["clone", from, dir])) throw new Error(`Cloning ${from} did not work.`);
  process.exitCode = spawnSync(process.execPath, [join(dir, "tools", "setup.mjs"), ...flags], { stdio: "inherit" }).status ?? 1;
}

function checkNode() {
  let wanted = null;
  try { wanted = readFileSync(join(ROOT, ".node-version"), "utf8").trim(); } catch { /* no pin */ }
  const have = process.versions.node;
  if (wanted && Number(have.split(".")[0]) < Number(wanted.split(".")[0])) {
    say(`! This is Node ${have}. Hotdesk is written and checked on Node ${wanted}; an older one has not been tried.`);
  } else say(`✓ Node ${have}`);
}

function packages() {
  if (existsSync(join(ROOT, "node_modules", "three")) && existsSync(join(ROOT, "node_modules", "ws"))) return say("✓ What the page needs is installed (node_modules)");
  if (DRY) return say("  Would run `npm install` (three.js and ws).");
  say("  Installing what the page needs (npm install)…");
  if (!run("npm", ["install"], { cwd: ROOT, shell: WINDOWS })) throw new Error("`npm install` did not work. Run it in the project's folder to see why, then run setup again.");
}

async function herdr() {
  const hc = findHerdr("hc");
  if (hc) return say(`✓ Herdr's core: ${hc}`);
  say("! Herdr was not found (no `hc` on the PATH or where its installer puts it).");
  say("  Without it Hotdesk runs as a demo with made-up people: `npm run demo`.");
  say(`  Herdr's own installer:  ${HERDR.show}`);
  if (DRY || !process.stdin.isTTY) return;
  if (!(await yes("  Run Herdr's installer now? It downloads and runs code from releases.herdr.dev.", { always: false }))) return;
  if (!run(...HERDR.run)) say("! Herdr's installer did not finish. Run it yourself, as above; the rest carries on.");
  else if (findHerdr("hc")) say("✓ Herdr is installed.");
}

/** A line for every difference between what stands in the settings and what would. */
function differences(settings, next) {
  const lines = [];
  const ours = (s) => EVENTS.filter((event) => (s.hooks?.[event] ?? []).some((group) => group?.hooks?.some((hook) => isHook(hook?.command))));
  const [had, has] = [ours(settings), ours(next)];
  const command = (s) => Object.values(s.hooks ?? {}).flat().flatMap((group) => group?.hooks ?? []).find((hook) => isHook(hook?.command))?.command;
  if (has.length && command(settings) !== command(next)) lines.push(`hooks: ${command(next)}\n         under ${has.length} events (${had.length ? "in place of the entry that is there" : "added; what else is there stays"})`);
  if (!has.length && had.length) lines.push(`hooks: Hotdesk's entry is taken out of ${had.length} events`);
  const [was, is] = [settings.statusLine?.command ?? null, next.statusLine?.command ?? null];
  if (was !== is) lines.push(`statusLine: ${is ?? "(none)"}\n         was: ${was ?? "(none)"}`);
  return lines;
}

async function wire() {
  const read = readSettings(), kept = readKept();
  const { next, before } = flags.has("--remove")
    ? { next: unwired(read.settings, kept), before: null }
    : wired(read.settings, { statusLine: !flags.has("--no-status-line"), kept });
  const lines = differences(read.settings, next);
  const relay = /(?:office|hotdesk)-statusline\.mjs/.test(next.statusLine?.command ?? "");
  if (!lines.length && JSON.stringify(read.settings) === JSON.stringify(next)) {
    if (relay && !DRY && readKept() !== before) keep(before);
    return say(flags.has("--remove") ? `✓ Nothing of Hotdesk's is in ${read.file}` : `✓ Claude Code is wired to this folder already (${read.file})`);
  }
  say(`  ${DRY ? "Would change" : "To change"} in ${read.file}:`);
  for (const line of lines) say(`    ${line}`);
  if (relay && before) say(`    The status line you have now is kept and drawn as before: ${before}`);
  if (DRY) return;
  if (!(await yes("  Change it?"))) return say(process.stdin.isTTY ? "  Left as it is." : "  Left as it is: there is nobody to ask. Run it again with --yes to change it.");
  if (relay) keep(before); // before the settings name the relay: it must find the line to draw
  const copy = writeSettings(read, next);
  if (!relay) rmSync(KEPT, { force: true });
  say(`✓ Written.${copy ? ` As it was before: ${copy}` : ""}`);
  say("  Claude Code sessions that are running pick it up by themselves; `/hooks` in one shows the entries.");
}
function keep(command) {
  mkdirSync(dirname(KEPT), { recursive: true });
  writeFileSync(KEPT, `${JSON.stringify({ command, note: "The status line command from before `npm run setup`; tools/hotdesk-statusline.mjs runs it, `npm run setup -- --remove` puts it back." }, null, 2)}\n`);
}

/** Whether nothing listens on a port of this computer yet. */
const free = (port) => new Promise((answer) => {
  const probe = createServer();
  probe.once("error", () => answer(false));
  probe.listen(port, "127.0.0.1", () => probe.close(() => answer(true)));
});

/**
 * Only to look: what the page needs, then the demo's server, here in front until it is stopped.
 * It looks for no Herdr and touches no settings. The port is the usual one, or the next that
 * is free when a Hotdesk is running there already.
 */
async function demo() {
  checkNode();
  packages();
  if (DRY) return say("  Would start the demo, and change nothing outside this folder.");
  let port = Number(process.env.PORT ?? 4477);
  for (const last = port + 20; port < last && !(await free(port)); port++);
  say(`\nThe demo has made-up people and needs neither Herdr nor Claude Code. Ctrl+C stops it.\nFor your own sessions afterwards:\n  cd ${ROOT}\n  npm run setup\n  npm run dev\n`);
  process.exitCode = spawnSync(process.execPath, ["server/main.js", "--demo"], { cwd: ROOT, stdio: "inherit", env: { ...process.env, PORT: String(port) } }).status ?? 0;
}

async function main() {
  if (flags.has("--help")) return say(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((line, i, all) => all.slice(0, i + 1).every((l) => l.startsWith("//"))).map((line) => line.slice(3)).join("\n"));
  if (!existsSync(join(ROOT, ".git"))) return fromNothing();
  say(`Hotdesk in ${ROOT}\n`);
  if (flags.has("--demo")) return demo();
  if (flags.has("--remove")) {
    await wire();
    return say("\nThe folder itself is yours to delete. Herdr and Node were not touched.");
  }
  checkNode();
  packages();
  await herdr();
  await wire();
  say(`\nTo open it:\n  cd ${ROOT}\n  npm run demo    made-up people, nothing else needed\n  npm run dev     the Claude Code sessions in your Herdr\nthen http://127.0.0.1:4477 in a browser. To take it off again: npm run setup -- --remove`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exitCode = 1;
});
