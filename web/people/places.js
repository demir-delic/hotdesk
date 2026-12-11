// Who was given which desk by hand (hired to it). Like a name, the choice belongs to a terminal
// (see `identity` in facts.js) and is kept in the browser, so the person is found at that desk
// again after a page load. Everybody else is seated by the office as they come in.
//
// A desk is a desk of one place, so each place has a memory of its own: `placeKey` gives the
// name it is kept under.
const KEY = "hotdesk.places";
const KEEP = 3 * 86_400_000; // a terminal that is gone is remembered this long, in case it was only the list that blinked
const REFRESH = 600_000;

/**
 * The name under which the browser keeps something that belongs to one place: `base.<id>`. The
 * place that was the only one before there were places (`legacyKeys`) keeps the bare name, so
 * that what was remembered then is still found.
 */
export const placeKey = (base, place) => (!place || place.legacyKeys ? base : `${base}.${place.id}`);

export class Places {
  #known = new Map(); // terminal -> { desk: the desk's id, seen }
  #refreshed = 0;
  #key;

  /** @param key where the browser keeps it: `placeKey("hotdesk.places", place)` */
  constructor(key = KEY) {
    this.#key = key;
    try {
      for (const [id, desk, seen] of JSON.parse(localStorage.getItem(key) ?? "[]")) this.#known.set(id, { desk, seen });
    } catch { /* a private window, or nothing sensible stored: nobody has a desk of their own */ }
  }

  /** The id of the desk this terminal was given, or null. */
  of(id) {
    return this.#known.get(id)?.desk ?? null;
  }

  give(id, desk) {
    this.#known.set(id, { desk, seen: Date.now() });
    this.#save();
  }

  /** Keeps the memory of terminals that still exist from running out. */
  refresh(live) {
    const now = Date.now();
    if (now - this.#refreshed < REFRESH) return;
    this.#refreshed = now;
    for (const [id, entry] of this.#known) if (live.has(id)) entry.seen = now;
    this.#save();
  }

  #save() {
    const now = Date.now();
    for (const [id, { seen }] of this.#known) if (now - seen > KEEP) this.#known.delete(id);
    try {
      localStorage.setItem(this.#key, JSON.stringify([...this.#known].map(([id, { desk, seen }]) => [id, desk, seen])));
    } catch { /* private window: the desks hold until the page is closed */ }
  }
}
