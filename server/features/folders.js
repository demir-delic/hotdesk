// Folders to hire into: what the hire form offers while a path is typed, as a shell's Tab does.
//
//   POST /api/folders {path}   ->   {ok, dir, begins, home, folders: [{name, path}], more, none}
//
// `path` is what has been typed so far: a full path, or one under "~". Everything up to its last
// "/" is the folder that is looked into, and what follows is how a name has to begin: "~/so"
// looks in the home folder for folders that begin "so", "~/source/" gives the folders in
// ~/source. `dir` is that folder in full, `home` the home folder (so that the page can write
// "~" again), `more` says the list was cut short, and `none` says in words why there is
// nothing: no such folder, or one that may not be read.
//
// Folders only: never a file, and nothing of what is in a folder but the names of the folders
// in it. A name beginning with a dot is listed only once a dot has been typed, as a shell has
// it. Upper and lower case are not told apart, as the Mac's disk does not. A POST, so that only
// Hotdesk's own page may ask (main.js: Host and Origin), and like everything here it is
// served on 127.0.0.1 only. In the demo the folders are the made-up computer's (demo.js).
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const MOST = 60; // folders in one answer: a list longer than this is not read, it is typed into
const LONGEST = 4096; // characters of path
const bad = (message) => Object.assign(new Error(message), { status: 400 });

/** What was typed, taken apart: the folder to look into (in full) and how the names must begin. */
export function typedPath(value, home) {
  if (typeof value !== "string") throw bad("The path has to be text.");
  if (value.length > LONGEST) throw bad("That path is too long.");
  let path = value.trimStart();
  if (path === "~") path = "~/";
  if (path.startsWith("~/")) path = home + path.slice(1);
  if (!isAbsolute(path)) throw bad("A full path, or one under ~: /Users/you/source or ~/source.");
  const cut = path.lastIndexOf("/");
  return { dir: join(path.slice(0, cut + 1)), begins: path.slice(cut + 1) };
}

/** The folders in `dir`, by name; a link counts when it leads to a folder. Null when `dir` is no folder; throws when it may not be read. */
async function foldersIn(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return null;
    throw err;
  }
  const names = [];
  const links = [];
  for (const entry of entries) {
    if (entry.isDirectory()) names.push(entry.name);
    else if (entry.isSymbolicLink()) links.push(entry.name);
  }
  // Where a link leads is asked of the link alone: nothing behind it is read.
  await Promise.all(links.map(async (name) => {
    if (await stat(join(dir, name)).then((s) => s.isDirectory(), () => false)) names.push(name);
  }));
  return names;
}

export default function install(ctx) {
  const home = ctx.DEMO ? ctx.core.home : homedir();
  ctx.route("POST /api/folders", async (req, res) => {
    const { path } = await ctx.readBody(req);
    const { dir, begins } = typedPath(path, home);
    const answer = (extra) => ctx.json(res, 200, { ok: true, dir, begins, home, folders: [], more: false, none: null, ...extra });
    let names;
    try {
      names = ctx.DEMO ? ctx.core.folders(dir) : await foldersIn(dir);
    } catch (err) {
      return answer({ none: err.code === "EACCES" || err.code === "EPERM" ? `${dir} may not be read.` : `${dir} cannot be read (${err.code ?? err.message}).` });
    }
    if (!names) return answer({ none: `There is no folder ${dir}.` });
    const lower = begins.toLowerCase();
    const found = names
      .filter((name) => name.toLowerCase().startsWith(lower) && (begins.startsWith(".") || !name.startsWith(".")))
      .sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" }) || (a < b ? -1 : 1));
    return answer({
      folders: found.slice(0, MOST).map((name) => ({ name, path: join(dir, name) })),
      more: found.length > MOST,
      none: found.length ? null : begins ? `No folder in ${dir} begins with “${begins}”.` : `There are no folders in ${dir}.`,
    });
  });
}
