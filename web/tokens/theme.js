// Hotdesk's colour sets, and which of them applies.
//
//   classic   Hotdesk's own
//
// and whatever sets add-ons bring (notes/addons.md): each a stylesheet of its own, linked by
// the page as /addons.css. A set is Hotdesk's custom properties (style.css lists them) with
// its own values. This module only says which set applies, with the attribute `data-colours`
// on <html>, and remembers the choice in the browser. A page runs /addons.js and then links
// this module from its <head>,
//
//   <script src="/addons.js"></script>
//   <script type="module" src="/tokens/theme.js" blocking="render"></script>
//
// and it applies the remembered set as soon as it runs; `blocking="render"` has the browser wait
// for that before it draws anything, so the page does not show another set for a moment first
// (a browser that does not know the attribute may). A page that never loads the module shows
// Classic.
//
//   ?colours=classic   that set for this page load only, not remembered (for stills and tests)

const added = globalThis.hotdeskAddOns ?? {};
/** The sets by name, with what each is called on the page. */
export const COLOURS = { classic: "Classic", ...added.colours };
/** The set Hotdesk opens in: Classic, unless an add-on says another. */
export const DEFAULT_COLOURS = Object.hasOwn(COLOURS, added.opens?.colours ?? "") ? added.opens.colours : "classic";
const KEY = "hotdesk.colours";

const known = (name) => (Object.hasOwn(COLOURS, name ?? "") ? name : null);
// A private window may refuse to keep anything: then the choice lasts as long as the page.
function recalled() {
  try { return known(localStorage.getItem(KEY)); } catch { return null; }
}
const asked = known(new URLSearchParams(location.search).get("colours"));

function apply(name) {
  document.documentElement.dataset.colours = name;
}

/** The set that applies right now. */
export function currentColours() {
  return known(document.documentElement.dataset.colours) ?? DEFAULT_COLOURS;
}

/** Applies a set and remembers it. @returns the set that applies afterwards */
export function setColours(name) {
  if (!known(name)) return currentColours();
  apply(name);
  try { localStorage.setItem(KEY, name); } catch { /* private window */ }
  return name;
}

/** Switches to the next set (with one set only, it stays). */
export function nextColours() {
  const names = Object.keys(COLOURS);
  return setColours(names[(names.indexOf(currentColours()) + 1) % names.length]);
}

apply(asked ?? recalled() ?? DEFAULT_COLOURS);
// How many sets there are: with one, the page has no use for its switch (style.css hides it).
document.documentElement.dataset.colourSets = String(Object.keys(COLOURS).length);
// Another window of Hotdesk has switched: this one follows, unless its address says which set to show.
addEventListener("storage", (ev) => {
  if (ev.key === KEY && !asked) apply(recalled() ?? DEFAULT_COLOURS);
});
