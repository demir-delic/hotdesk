#!/usr/bin/env node
// Claude Code status line -> Hotdesk, and then on to the status line that was there before.
// The same as hotdesk-statusline.sh, for wherever there is no `sh` and no `curl` (Windows):
// `npm run setup` wires this one.
//
// Claude Code tells only its status line command what a session has cost so far, how much of
// the account's limits is used and how large the context window really is. With this as the
// status line command Hotdesk is told too (server/features/hook.js): what each person has
// cost and the day's bill come from here and from nowhere else.
//
// The status line that was there before is not lost: setup writes its command into
// `.hotdesk/statusline.json` in the project ({ "command": "…" }, or null where there was none),
// and this runs it through the shell, as Claude Code did, with the same input, and passes its
// output through untouched. `npm run setup -- --remove` puts that command back.
//
// Hotdesk is told while that command runs and is waited for no longer than a third of a
// second: 127.0.0.1 only, port HOTDESK_PORT, else 4477; silent when Hotdesk is not running.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tell } from "./hotdesk-tell.mjs";

/** The status line command that was there before setup, or null. */
function before() {
  try {
    const kept = JSON.parse(readFileSync(new URL("../.hotdesk/statusline.json", import.meta.url), "utf8"));
    return typeof kept.command === "string" && kept.command.trim() ? kept.command : null;
  } catch { return null; }
}

/** Runs `command` in the shell with `input` on stdin, its output going where ours goes. Resolves when it has ended. */
function draw(command, input) {
  return new Promise((done) => {
    const child = spawn(command, { shell: true, stdio: ["pipe", "inherit", "inherit"] });
    child.on("error", done);
    child.on("close", done);
    child.stdin.on("error", () => {}); // a command that does not read its input
    child.stdin.end(input);
  });
}

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("error", () => process.exit(0));
process.stdin.on("end", async () => {
  const input = Buffer.concat(chunks), command = before();
  await Promise.all([tell(input, 300), command ? draw(command, input) : null]);
  process.exit(0);
});
