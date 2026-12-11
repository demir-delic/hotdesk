#!/usr/bin/env node
// Says where a public file breaks the rule for public files (CLAUDE.md, "Public and private"):
// it names no person, no machine and no employer or real office, and points at nothing that
// is not in a fresh clone.
//
//   npm run public                 every tracked file that is public
//   node tools/public.mjs <file>…  only these (tracked or not)
//   node tools/public.mjs --words  also print the words it looked for
//
// Public is every file git tracks except what is under private/ and extras/ and
// CLAUDE.local.md. Each finding is a line `file:line: what`, and the exit code is 1 when
// there is one.
//
// It looks for two kinds of thing:
//
// - What is wrong wherever it stands (PATTERNS, below): somebody's home folder, an e-mail
//   address, a picture in reference/, a decision that names who made it.
// - Particular words: a name, an employer, a town, a desk number. This file names none of
//   them. They are read from private/public-words.txt, one to a line (`#` starts a comment,
//   upper and lower case are the same, and a word is found only as a whole word), so a
//   clone without private/ simply looks for fewer. LICENSE may hold the copyright's name,
//   and package.json the address its `repository` gives, whoever's it is: the setup tool
//   fetches the source from there, and README.md tells whoever reads it to. That address
//   is let through in those two files and nowhere else, and nothing beside it in them is.
//
// It cannot tell a quotation from any other sentence, nor a story of how a thing came to be:
// those are for whoever writes to keep to.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WORDS = join(ROOT, "private", "public-words.txt");
/** Not public: left out of what is read. */
const PRIVATE = [/^private\//, /^extras\//, /^CLAUDE\.local\.md$/];
/** Not text, or not written by anybody. */
const SKIPPED = [/\.(wasm|png|jpe?g|woff2?|ico|mp4|mov|webm)$/, /^package-lock\.json$/];
/** Files in which the particular words may stand. */
const MAY_NAME = [/^LICENSE$/];
/** The file that says where the source is, and those that may name whose it is in saying so. */
const PACKAGE = "package.json";
const MAY_ADDRESS = [PACKAGE, "README.md"];

/** What is wrong wherever it stands: [what to say, pattern, (match) => true when it is fine after all]. */
const PATTERNS = [
  ["a home folder that is somebody's (write /Users/you, or ~)",
    /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)([A-Za-z0-9._-]+)/g,
    (m) => ["you", "demo", "me", "name", "runner"].includes(m[1].toLowerCase())],
  ["an e-mail address",
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
    (m) => /@(example\.(com|org)|users\.noreply\.github\.com)$/i.test(m[0]) || /^(git|noreply)@/i.test(m[0])],
  ["a picture in reference/, which is in no clone",
    /reference\/[^\s`"')]*\.(?:png|jpe?g|heic|pdf)/gi, () => false],
  ["a decision that names who made it (write \"while building\" or \"maintainer\")",
    /\b[A-Z][a-z]+'s call\b/g, () => false],
];

const args = process.argv.slice(2);
const showWords = args.includes("--words");
const named = args.filter((a) => !a.startsWith("--"));

function words() {
  if (!existsSync(WORDS)) return [];
  return readFileSync(WORDS, "utf8").split("\n").map((line) => line.replace(/#.*/, "").trim()).filter(Boolean);
}
/** The address package.json gives as its `repository`, in the ways it is written (the longest first), or none. */
function address() {
  try {
    const { repository } = JSON.parse(readFileSync(join(ROOT, PACKAGE), "utf8"));
    const url = (typeof repository === "string" ? repository : repository?.url) || null;
    if (!url) return [];
    const plain = url.replace(/^git\+/, "");
    return [url, plain, plain.replace(/\.git$/, "")];
  } catch { return []; }
}
const escaped = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A word as a whole word, whatever its case: no letter or digit before or after it. */
const whole = (word) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(word)}(?![\\p{L}\\p{N}])`, "giu");

function publicFiles() {
  const listed = named.length
    ? named.map((file) => relative(ROOT, resolve(file)))
    : execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  return listed.filter((file) => ![...PRIVATE, ...SKIPPED].some((re) => re.test(file)) && existsSync(join(ROOT, file)));
}

const list = words();
const wordPatterns = list.map((word) => [word, whole(word)]);
const source = address();
const findings = [];
for (const file of publicFiles()) {
  const mayName = MAY_NAME.some((re) => re.test(file));
  const letThrough = MAY_ADDRESS.includes(file) ? source : [];
  const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const [what, pattern, fine] of PATTERNS) {
      for (const m of line.matchAll(pattern)) if (!fine(m)) findings.push(`${file}:${i + 1}: ${what}: ${m[0]}`);
    }
    if (mayName) return;
    const read = letThrough.reduce((text, way) => text.replaceAll(way, ""), line);
    for (const [word, pattern] of wordPatterns) {
      pattern.lastIndex = 0;
      if (pattern.test(read)) findings.push(`${file}:${i + 1}: a word that is not public: ${word}`);
    }
  });
}

if (showWords) console.log(list.length ? `looked for: ${list.join(", ")}` : "no private/public-words.txt: looked for no particular word");
for (const finding of findings) console.log(finding);
console.log(findings.length ? `\n${findings.length} to put right` : `nothing in a public file breaks the rule${list.length ? "" : " (no private/public-words.txt: only what is wrong anywhere was looked for)"}`);
process.exit(findings.length ? 1 : 0);
