// Add-ons: what is brought to Hotdesk from outside its own code (notes/addons.md).
//
// An add-on is a folder with an `addon.js` in it, one of the folders under `extras/` (or under
// the folder HOTDESK_EXTRAS names; HOTDESK_EXTRAS=none is Hotdesk by itself). It may bring
//
//   places    folders under its `places/`, each with a `facts.js` and a `place.js`, written
//             exactly as one under web/places/ is: the server serves each at /places/<id>/
//   colours   colour sets, each a stylesheet that gives Hotdesk's properties (web/style.css
//             lists them) under :root[data-colours="<name>"]
//   logo      a picture for the browser's tab, also served at /assets/logo.png
//   opens     the place and the colour set Hotdesk opens in
//
// and files of checks under its `check/`, which `npm run check` runs (tools/check/run.mjs).
//
// They are found once, when this module is first imported. What was found is kept in two
// forms: ADDONS, with the folders, for the server and the tools; and `globalThis.hotdeskAddOns`,
// plain data, which is what web/places/index.js and web/tokens/theme.js read. The page is
// handed the same by `pageScript()`, so those two files do not know which side they are on.
// Import this before anything that imports web/places/index.js.
import { existsSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const BUILT_IN = join(ROOT, "web", "places");
const asked = process.env.HOTDESK_EXTRAS ?? "";
/** The folder the add-ons are in, or null when Hotdesk runs without any. */
export const EXTRAS_DIR = asked === "none" ? null : asked ? resolve(asked) : join(ROOT, "extras");

const isDir = (path) => existsSync(path) && statSync(path).isDirectory();
const isFile = (path) => existsSync(path) && statSync(path).isFile();
const name = (text) => typeof text === "string" && /^[a-z0-9][a-z0-9_-]*$/i.test(text);
/** `rel` inside `dir` as a full path, or null when it is not a plain path that stays inside. */
function inside(dir, rel) {
  if (typeof rel !== "string" || !rel || isAbsolute(rel)) return null;
  const full = normalize(join(dir, rel));
  return full.startsWith(dir + sep) ? full : null;
}

/**
 * Everything the add-ons bring.
 *   names     the add-ons that were read, in the order of their folders' names
 *   dirs      name -> its folder
 *   places    [{ id, dir, facts }]
 *   colours   name of the set -> { title, href }, `href` as the page asks for the stylesheet
 *   logo      the picture's full path, or null
 *   opens     { place, colours }: each the id an add-on asked for, or null
 *   checks    the files of checks, full paths, in order
 *   problems  what was wrong with an add-on, in words (said on the server's console too)
 */
export const ADDONS = { names: [], dirs: {}, places: [], colours: {}, logo: null, opens: { place: null, colours: null }, checks: [], problems: [] };

const wrong = (addon, what) => {
  ADDONS.problems.push(`${addon}: ${what}`);
  console.error(`add-on ${addon}: ${what}`);
};

for (const addon of EXTRAS_DIR && isDir(EXTRAS_DIR) ? readdirSync(EXTRAS_DIR).filter(name).sort() : []) {
  const dir = join(EXTRAS_DIR, addon);
  if (!isFile(join(dir, "addon.js"))) continue; // a folder of something else
  let says;
  try {
    says = (await import(pathToFileURL(join(dir, "addon.js")).href)).default;
    if (!says || typeof says !== "object") throw new Error("addon.js has no default export");
  } catch (err) {
    wrong(addon, `it was left out (${err.message})`);
    continue;
  }
  ADDONS.names.push(addon);
  ADDONS.dirs[addon] = dir;

  for (const id of says.places ?? []) {
    const from = name(id) ? join(dir, "places", id) : null;
    if (!from || !isFile(join(from, "facts.js")) || !isFile(join(from, "place.js"))) { wrong(addon, `the place "${id}" has no folder places/${id}/ with a facts.js and a place.js`); continue; }
    if (isFile(join(BUILT_IN, id, "facts.js")) || ADDONS.places.some((p) => p.id === id)) { wrong(addon, `there is a place called "${id}" already`); continue; }
    try {
      const facts = (await import(pathToFileURL(join(from, "facts.js")).href)).default;
      if (facts?.id !== id) throw new Error(`its facts.js says its id is "${facts?.id}"`);
      ADDONS.places.push({ id, dir: from, facts });
    } catch (err) {
      wrong(addon, `the place "${id}" was left out (${err.message})`);
    }
  }
  for (const [set, { title, css } = {}] of Object.entries(says.colours ?? {})) {
    const sheet = inside(dir, css);
    if (!name(set) || set === "classic" || ADDONS.colours[set]) { wrong(addon, `the colour set "${set}" cannot be called that`); continue; }
    if (!sheet || !isFile(sheet)) { wrong(addon, `the colour set "${set}" has no stylesheet at ${css}`); continue; }
    ADDONS.colours[set] = { title: typeof title === "string" && title ? title : set, href: `/extras/${addon}/${css.split(sep).join("/")}` };
  }
  // The picture may be missing (it need not be in git): then Hotdesk keeps its own.
  const logo = says.logo == null ? null : inside(dir, says.logo);
  if (says.logo != null && !logo) wrong(addon, "its logo is not a path inside the add-on");
  if (logo && isFile(logo)) ADDONS.logo ??= logo;
  if (says.opens?.place != null) ADDONS.opens.place ??= String(says.opens.place);
  if (says.opens?.colours != null) ADDONS.opens.colours ??= String(says.opens.colours);
  const checks = join(dir, "check");
  if (isDir(checks)) ADDONS.checks.push(...readdirSync(checks).filter((f) => f.endsWith(".mjs")).sort().map((f) => join(checks, f)));
}
if (ADDONS.opens.place && !ADDONS.places.some((p) => p.id === ADDONS.opens.place) && !isFile(join(BUILT_IN, ADDONS.opens.place, "facts.js"))) {
  wrong("opens", `there is no place called "${ADDONS.opens.place}"`);
  ADDONS.opens.place = null;
}
if (ADDONS.opens.colours && ADDONS.opens.colours !== "classic" && !ADDONS.colours[ADDONS.opens.colours]) {
  wrong("opens", `there is no colour set called "${ADDONS.opens.colours}"`);
  ADDONS.opens.colours = null;
}

/** The same as plain data: what the page, and the files both sides read, are told. */
const told = {
  places: ADDONS.places.map((p) => p.facts),
  colours: Object.fromEntries(Object.entries(ADDONS.colours).map(([set, { title }]) => [set, title])),
  opens: ADDONS.opens,
};
globalThis.hotdeskAddOns = told;

/** URL prefix -> folder, for what the add-ons bring: each place where a built-in one would be, and each add-on's own files. */
export const addonMounts = () => [
  ...ADDONS.places.map((p) => [`/places/${p.id}/`, p.dir]),
  ...ADDONS.names.map((addon) => [`/extras/${addon}/`, ADDONS.dirs[addon]]),
];
/** /addons.js: a plain script every page runs first, so that the modules after it find the add-ons. */
export const pageScript = () => `globalThis.hotdeskAddOns = ${JSON.stringify(told)};\n`;
/** /addons.css: the add-ons' colour sets, for every page to link after Hotdesk's own stylesheet. */
export const pageStyles = () => Object.values(ADDONS.colours).map(({ href }) => `@import url(${JSON.stringify(href)});\n`).join("");
