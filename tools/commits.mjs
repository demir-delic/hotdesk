#!/usr/bin/env node
// Says which commit messages are not Conventional Commits (https://www.conventionalcommits.org),
// the form every commit of this repository has:
//
//   <type>[(<scope>)][!]: <what changed, in a sentence>
//
//   feat      something Hotdesk can do that it could not
//   fix       something that was wrong and is right now
//   perf      the same thing, cheaper
//   refactor  the same thing, written otherwise
//   docs      words only: the documents, the notes, comments
//   test      the checks under tools/check/
//   build     what is installed or packaged: package.json, the terminal engine's build
//   ci        the workflow under .github/
//   style     how the code is set out, and nothing else
//   chore     what is none of these
//   revert    a commit taken back
//
// The scope is optional and says where: a folder or a part (`fix(journey): …`). `!` before the
// colon marks a change somebody who uses Hotdesk has to act on. The first line is at most 100
// characters; whatever else there is to say goes below an empty line.
//
//   npm run commits                      every commit that HEAD has
//   node tools/commits.mjs <range>       those of a range (main..HEAD)
//   node tools/commits.mjs --message <file>   one message, as git hands it to the commit-msg hook
//   node tools/commits.mjs --install     point this clone's git at tools/hooks/ (npm install does it)
//
// A merge that git or GitHub words itself is let through. The exit code is 1 when a message is refused.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = ["feat", "fix", "perf", "refactor", "docs", "test", "build", "ci", "style", "chore", "revert"];
const LONGEST = 100;
const FORM = new RegExp(`^(${TYPES.join("|")})(\\([a-z0-9][a-z0-9 ,./_-]*\\))?!?: \\S.*$`);
const WORDED_BY_GIT = /^(Merge (branch|pull request|remote-tracking branch|tag) |Revert ")/;

/** What is wrong with a message's first line, or null. */
export function wrong(subject) {
  if (WORDED_BY_GIT.test(subject)) return null;
  if (!FORM.test(subject)) return `does not begin with a type and a colon (${TYPES.join(", ")}; a scope in brackets and a ! may stand before the colon)`;
  if (subject.length > LONGEST) return `its first line is ${subject.length} characters long, and ${LONGEST} is the most`;
  return null;
}

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
const args = process.argv.slice(2);

if (args[0] === "--install") {
  // Only in a clone: a copy that npm unpacked somewhere has no git to point anywhere.
  if (existsSync(join(ROOT, ".git"))) {
    try { git("config", "--local", "core.hooksPath", "tools/hooks"); } catch { /* no git: nothing to enforce with */ }
  }
  process.exit(0);
}

let messages; // [what to call it, its first line]
if (args[0] === "--message") {
  // git's own comment lines and what it cut off below the scissors line are not the message.
  const lines = readFileSync(args[1], "utf8").split("\n").filter((line) => !line.startsWith("#"));
  messages = [["this message", lines.find((line) => line.trim()) ?? ""]];
} else {
  const listed = git("log", "--format=%h%x00%s", ...(args.length ? args : ["HEAD"])).split("\n").filter(Boolean);
  messages = listed.map((row) => row.split("\0"));
}
const refused = messages.map(([name, subject]) => [name, subject, wrong(subject)]).filter(([, , why]) => why);
for (const [name, subject, why] of refused) console.log(`${name}: "${subject}"\n    ${why}`);
if (refused.length) console.log(`\n${refused.length} of ${messages.length} ${messages.length === 1 ? "message is" : "messages are"} no Conventional Commit: the top of tools/commits.mjs has the form`);
else if (args[0] !== "--message") console.log(`${messages.length} ${messages.length === 1 ? "commit" : "commits"}, each a Conventional Commit`);
process.exit(refused.length ? 1 : 0);
