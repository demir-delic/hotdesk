// Who is called what. A name belongs to a terminal (see `identity` in facts.js) and stays with
// it: the browser remembers which terminal had which name, so a page load, or a shell turning
// up in the same Herdr tab, changes nobody's name.
import { seeded } from "../office/geo.js";

// Every agent is Claude, so everyone in the office is some kind of Claude. Each name says whose
// it is, hers, his or either, and the face is drawn to fit (`colours` in figure.js): a beard
// only ever goes with a name that is his. The order is the order names are dealt in.
const HERS = "hers", HIS = "his", EITHER = "either";
const NAMES = new Map([
  ["Claudia", HERS], ["Klaus", HIS], ["Jean-Claude", HIS], ["Claudius", HIS], ["Claudette", HERS], ["Klaus-Dieter", HIS],
  ["Claudio", HIS], ["Claudine", HERS], ["Klaudia", HERS], ["Claus-Peter", HIS], ["Nikolaus", HIS], ["Claude-Marie", EITHER],
  ["Klaas", HIS], ["Hans-Claude", HIS], ["Claudelle", HERS], ["Klaus-Jürgen", HIS], ["Claudina", HERS], ["Niklas", HIS],
]);
// Built-in sub-agents come and go by the minute. They get names of their own, so that they
// never use up the ones above and leave a real agent with a number for a name.
const HELPERS = new Map([
  ["Klausi", HIS], ["Claudi", EITHER], ["Kläuschen", HIS], ["Klausl", HIS], ["Claudinchen", HERS], ["Claudito", HIS],
  ["Klauserl", HIS], ["Claudinho", HIS], ["Nikolausi", HIS], ["Claudilein", EITHER], ["Klausito", HIS], ["Clödi", EITHER],
]);
/** Every name the office deals out, for whoever wants to see them all (the line-up, a check). */
export const EVERY_NAME = [...NAMES.keys(), ...HELPERS.keys()];

/**
 * Whose name this is: "hers", "his" or "either"; null for a name the office did not deal ("You").
 * The number a name gets when all are taken ("Klaus 2") does not change whose it is.
 */
export function whose(name) {
  const base = String(name ?? "").replace(/ \d+$/, "");
  return NAMES.get(base) ?? HELPERS.get(base) ?? null;
}

const KEY = "hotdesk.names";
const KEEP = 3 * 86_400_000; // a terminal that is gone is remembered this long, in case it was only the list that blinked
const REFRESH = 600_000;
// What the helpers were called, for as long as the page is open: the browser does not remember
// it, but a helper who is there when the office moves to another place (where everybody is
// dealt their name again) must not come out of the lift as somebody else.
const HELPER_NAMES = new Map(); // identity -> name
const HELPERS_KEPT = 200;

export class Names {
  #known = new Map(); // terminal -> { name, seen }
  #held = new Map(); // name -> who has it in the office right now
  #refreshed = 0;

  constructor() {
    try {
      for (const [id, name, seen] of JSON.parse(localStorage.getItem(KEY) ?? "[]")) this.#known.set(id, { name, seen });
    } catch { /* a private window, or nothing sensible stored: names are dealt afresh */ }
  }

  /**
   * The name of a terminal: the one it had before, else one nobody has. `live` holds every
   * terminal on the list right now, person or not: a terminal that is a shell for the moment
   * keeps its name for when Claude Code starts in it again.
   */
  take(id, live) {
    const was = this.#known.get(id)?.name;
    let name = was && (this.#held.get(was) ?? id) === id ? was : null;
    if (!name) {
      const spoken = new Set();
      for (const [other, { name: theirs }] of this.#known) if (other !== id && live.has(other)) spoken.add(theirs);
      name = this.#deal(NAMES, id, (n) => !this.#held.has(n) && !spoken.has(n)) ?? this.#deal(NAMES, id, (n) => !this.#held.has(n)) ??
        this.#numbered(NAMES, id);
    }
    this.#held.set(name, id);
    this.#known.set(id, { name, seen: Date.now() });
    this.#save();
    return name;
  }

  /**
   * A name for a built-in sub-agent. Not remembered by the browser: it is gone within minutes.
   * Within the page it is, so that whoever asks again for the same one (the people of the next
   * place, after a journey) is told the same name.
   */
  helper(id) {
    const was = HELPER_NAMES.get(id);
    const name = was && (this.#held.get(was) ?? id) === id ? was
      : this.#deal(HELPERS, id, (n) => !this.#held.has(n)) ?? this.#numbered(HELPERS, id);
    this.#held.set(name, id);
    HELPER_NAMES.delete(id); // the newest last, so that the oldest is the first to be forgotten
    HELPER_NAMES.set(id, name);
    if (HELPER_NAMES.size > HELPERS_KEPT) HELPER_NAMES.delete(HELPER_NAMES.keys().next().value);
    return name;
  }

  release(name) {
    this.#held.delete(name);
  }

  /** Keeps the memory of terminals that still exist from running out. */
  refresh(live) {
    const now = Date.now();
    if (now - this.#refreshed < REFRESH) return;
    this.#refreshed = now;
    for (const [id, entry] of this.#known) if (live.has(id)) entry.seen = now;
    this.#save();
  }

  /** The first free name, starting from the one this terminal's identity points at. */
  #deal(names, id, free) {
    const pool = [...names.keys()];
    const start = Math.floor(seeded(`name:${id}`)() * pool.length);
    for (let k = 0; k < pool.length; k++) {
      const name = pool[(start + k) % pool.length];
      if (free(name)) return name;
    }
    return null;
  }

  #numbered(names, id) {
    const pool = [...names.keys()];
    const base = pool[Math.floor(seeded(`name:${id}`)() * pool.length)];
    for (let n = 2; ; n++) if (!this.#held.has(`${base} ${n}`)) return `${base} ${n}`;
  }

  #save() {
    const now = Date.now();
    for (const [id, { name, seen }] of this.#known) if (now - seen > KEEP && this.#held.get(name) !== id) this.#known.delete(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.#known].map(([id, { name, seen }]) => [id, name, seen])));
    } catch { /* private window: the names hold until the page is closed */ }
  }
}
