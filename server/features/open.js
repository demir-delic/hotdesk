// Paths that can be clicked. Cmd+click on a path in a terminal asks this route to open it:
//
//   POST /api/open { id, path, line?, look? }   ->  { ok, how, path, line, length }
//
// `path` is the text as it stands on the screen: absolute, under ~ or a variable ($HOME, $PWD,
// or one of this server's environment), or relative to the folder of terminal `id`; it may
// carry `:line`, `:line:column`, `:from-to` or `#Lline`, and it may run on into the words after
// it, which are dropped one by one until something exists (`length` says how much of the text
// was the path, for the page to underline). With `look` nothing is opened: the page asks that
// while the pointer rests on a path, to know whether it is one. A path that stands on several
// rows of the screen arrives here in one piece: the page joins the rows (web/term/links.js).
//
// Herdr resolves the same way (herdr-app/src/links.rs, `resolve`) and then hands the path to
// `open`, which starts whatever the file's type is tied to: an .app is launched, a .command
// runs in Terminal, a program without an extension too. A path on a terminal's screen is
// written by whatever runs there, so this route never runs anything. What it does instead,
// decided from the file itself and not from its name alone:
//
//   edit     text (no NUL byte, valid UTF-8, under 20 MB) of a kind that is a document by
//            nature (source, notes, data, a web page: DOCUMENTS below) and not marked
//            executable: handed to the app for its kind, as Herdr does (`open`)
//   text     any other text: a script, a .command, a file with no extension or one marked
//            executable. The app for its kind may be one that runs it (Terminal, a launcher),
//            so it goes to the plain text editor as a document (`open -t`)
//   view     a picture, a PDF, sound or film, by extension: the default viewer (`open`)
//   folder   a plain folder: shown in the Finder (`open`)
//   reveal   everything else (a program, an app or any other bundle, an archive, a disk image,
//            an installer, a file too large): selected in the Finder, not opened (`open -R`)
//
// Refused: a terminal Hotdesk does not know or one on another machine, a path that does not
// exist, and what is neither a file nor a folder (a device, a socket).
//
// HOTDESK_OPENER names a program to run instead of `open`, as `<program> <how> <path> [line]`
// with `how` one of edit (both kinds of text), view, folder, reveal. That is how a line number
// reaches an editor (`open` cannot pass one), and how the tests record what would have been
// opened. For Visual Studio Code, say, a script of one line:
//
//   case "$1" in edit) exec code -g "$2${3:+:$3}" ;; reveal) exec open -R "$2" ;; *) exec open "$2" ;; esac
//
// The demo opens nothing.
import { closeSync, existsSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";

// Text that the app for its kind shows or edits and never runs. What is not listed is still
// opened, in the plain text editor: a list of what is harmless can be left short, a list of
// what is not could never be complete.
const DOCUMENTS = new Set((
  "txt text log md markdown mdx rst adoc asciidoc org tex bib rtf csv tsv diff patch " +
  "json jsonc json5 jsonl ndjson yaml yml toml ini cfg conf properties xml xsd xsl plist lock gradle cmake ipynb " +
  "html htm xhtml css scss sass less svg vue svelte astro " +
  "js mjs cjs jsx ts mts cts tsx c h cc cpp cxx hpp hh m mm swift java kt kts scala groovy go rs zig cs fs dart r jl hs ml mli " +
  "ex exs erl clj cljs el scm rkt lua sql graphql gql proto thrift tf hcl nix sol asm s wat glsl vert frag wgsl metal"
).split(" "));
const VIEWED = new Set("png jpg jpeg gif webp avif heic heif tif tiff bmp ico icns pdf mp3 m4a wav aiff flac mp4 m4v mov webm".split(" "));
const TEXT_LIMIT = 20 * 1024 * 1024; // a larger text is shown in the Finder: a click should not make an editor load a gigabyte
const MAX_PATH = 4096;

const bad = (status, message) => Object.assign(new Error(message), { status });

/** `5`, `5-12` or `5-L12`: the first line, or null. */
function firstLine(text) {
  const m = /^(\d+)(?:-L?\d+)?$/.exec(text);
  const line = m ? Number(m[1]) : 0;
  return line > 0 && line < 1e7 ? line : null;
}

/**
 * The ways a piece of screen text may spell a path, most literal first: as it stands (a file
 * may be called `notes:12`), without the punctuation of the sentence around it, and without
 * `:line`, `:line:column`, `:from-to` or `#Lline` at its end. Each is `{ path, line, used }`,
 * `used` being how much of the text it takes up, the line with it and the punctuation not.
 */
export function spellings(text) {
  const out = [];
  for (const whole of new Set([text, text.replace(/[.,;:!?)\]}'"]+$/, "")])) {
    const add = (path, line = null) => { if (path && !out.some((o) => o.path === path)) out.push({ path, line, used: whole.length }); };
    add(whole);
    const hash = /^(.+)#L(\d+(?:-L?\d+)?)$/.exec(whole);
    if (hash && firstLine(hash[2])) add(hash[1], firstLine(hash[2]));
    const range = /^(.+):(\d+-L?\d+)$/.exec(whole);
    if (range && firstLine(range[2])) add(range[1], firstLine(range[2]));
    const place = /^(.+?):(\d+)(?::\d+)?$/.exec(whole);
    if (place && firstLine(place[2])) add(place[1], firstLine(place[2]));
  }
  return out;
}

/**
 * A spelled path as a full one: `~` is the home folder, `$HOME` and `$PWD` are what they say,
 * any other variable it starts with is what this server's own environment holds (as Herdr
 * reads its own: the terminal's is not to be had), and the rest is relative to `cwd`. A
 * variable that is not set stays as it is written.
 */
export function expand(path, cwd, home = homedir(), env = process.env) {
  let p = path;
  const named = /^\$([A-Za-z_][A-Za-z0-9_]*)(?=\/|$)/.exec(p);
  if (p === "~" || p.startsWith("~/")) p = join(home, p.slice(1));
  else if (named) {
    const base = named[1] === "HOME" ? home : named[1] === "PWD" ? cwd : env[named[1]];
    if (base) p = join(base, p.slice(named[0].length));
  }
  if (isAbsolute(p)) return p;
  return cwd && isAbsolute(cwd) ? join(cwd, p) : null;
}

/**
 * What a piece of screen text points to: `{ file, line, length }` with `file` the real path of
 * something that exists, or null. Words are dropped from the end until something exists: the
 * page cannot tell where a path with spaces in it ends.
 */
export function resolve(text, cwd, home = homedir()) {
  let rest = text;
  for (let tries = 0; rest && tries < 12; tries++) {
    for (const { path, line, used } of spellings(rest)) {
      const full = expand(path, cwd, home);
      if (!full) continue;
      try {
        statSync(full); // follows links: a link to nothing is nothing
        return { file: realpathSync(full), line, length: used };
      } catch { /* not there under this spelling */ }
    }
    const cut = rest.lastIndexOf(" ");
    if (cut < 1) break;
    rest = rest.slice(0, cut).trimEnd();
  }
  return null;
}

/** True when the start of a file reads as text: no NUL byte and valid UTF-8. An empty file is text. */
function isText(file) {
  const buffer = Buffer.alloc(8192);
  let fd;
  try {
    fd = openSync(file, "r");
    const n = readSync(fd, buffer, 0, buffer.length, 0);
    const head = buffer.subarray(0, n);
    if (head.includes(0)) return false;
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true }); // a character cut off at the end is fine
    return true;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * What is done with a real path: "edit", "text", "view", "folder" or "reveal" (see the top of
 * this file), or null for what is neither a file nor a folder.
 */
export function decide(file) {
  const stat = statSync(file);
  if (stat.isDirectory()) {
    // A bundle (an .app, a .workflow, a .prefPane …) is a folder that `open` would start.
    const bundle = extname(basename(file)) !== "" || existsSync(join(file, "Contents"));
    return bundle ? "reveal" : "folder";
  }
  if (!stat.isFile()) return null;
  const kind = extname(file).slice(1).toLowerCase();
  if (VIEWED.has(kind)) return "view";
  if (stat.size > TEXT_LIMIT || !isText(file)) return "reveal";
  return DOCUMENTS.has(kind) && (stat.mode & 0o111) === 0 ? "edit" : "text";
}

/** The program and arguments that carry out `how` on `file`. Nothing here goes through a shell. */
export function command(how, file, line, opener = process.env.HOTDESK_OPENER) {
  if (opener) return [opener, [how === "text" ? "edit" : how, file, ...(line ? [String(line)] : [])]];
  if (process.platform !== "darwin") throw bad(501, "Opening files is only set up for macOS; HOTDESK_OPENER names a program to use instead.");
  const flags = { edit: [], text: ["-t"], view: [], folder: [], reveal: ["-R"] }[how];
  return ["/usr/bin/open", [...flags, file]];
}

export default function install(ctx) {
  ctx.route("POST /api/open", async (req, res) => {
    const { id, path, line, look } = await ctx.readBody(req);
    const agent = ctx.agentOf(id);
    if (!agent) return ctx.json(res, 404, { error: "no such terminal" });
    if (typeof path !== "string" || !path.trim() || path.length > MAX_PATH || /[\u0000-\u001f\u007f]/.test(path)) return ctx.json(res, 400, { error: "That is not a path." });
    if (agent.machine) return ctx.json(res, 409, { error: "That terminal runs on another machine: its files are not on this one." });
    const found = resolve(path.trim(), agent.cwd || null);
    if (!found) return ctx.json(res, 404, { error: `There is no file ${path.trim()}.` });
    const how = decide(found.file);
    if (!how) return ctx.json(res, 400, { error: `${found.file} is neither a file nor a folder.` });
    const at = found.line ?? (Number.isInteger(line) && line > 0 && line < 1e7 ? line : null);
    const answer = { ok: true, how, path: found.file, line: how === "edit" || how === "text" ? at : null, length: found.length };
    if (look === true) return ctx.json(res, 200, { ...answer, look: true });
    if (ctx.DEMO) return ctx.json(res, 200, { ...answer, demo: true }); // the demo opens nothing
    const [program, args] = command(how, found.file, answer.line);
    await ctx.run(program, args);
    return ctx.json(res, 200, answer);
  });
}
