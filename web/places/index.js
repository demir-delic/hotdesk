// Every place the office can be in.
//
// A place is one folder here. `facts.js` is what is true of it wherever that is needed (its name,
// where on Earth it is, its time zone, its climate): plain data, read by the page and by the
// server alike, so nothing in this file or in a `facts.js` may import anything else. `place.js`
// is the rest, for the page only: the plan, the furniture, the surroundings, the calendar, the
// words people say there. notes/places.md, "Places", says what a place has to bring.
//
// To add a place: a folder with those two files, and a line here. README.md, beside this
// file, walks through it; `starter/` is the folder to copy (and is not listed, on purpose).
//
// An add-on brings places without a line here (notes/addons.md): the server finds them, serves
// each at /places/<id>/ as if its folder stood here, and says so in `globalThis.hotdeskAddOns`
// before this file is read, on its own side (server/addons.js) and in the page (/addons.js).
import bangkok from "./bangkok/facts.js";
import boise from "./boise/facts.js";

const added = globalThis.hotdeskAddOns ?? {};
const all = [boise, bangkok, ...(added.places ?? [])];
const first = all.find((place) => place.id === added.opens?.place) ?? all[0];

/** The first one is where Hotdesk is until somebody travels: the one an add-on says it opens in, else the first of Hotdesk's own. */
export const PLACES = [first, ...all.filter((place) => place !== first)];
export const DEFAULT_PLACE = PLACES[0].id;

/** The facts of a place by its id, or null. */
export const placeFacts = (id) => PLACES.find((place) => place.id === id) ?? null;

/** Everything else a place is made of (the page only: it draws). Rejects when the place cannot be loaded. */
export const loadPlace = (id) => import(`./${id}/place.js`).then((module) => module.default);
