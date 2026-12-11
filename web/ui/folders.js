// The folder field of the hire form finds folders the way a shell's Tab does. Typing a path
// ("/…" or "~/…") lists the folders that begin so, under the field; Tab takes the one there is,
// or goes as far as they all agree; the arrows choose one and Tab or Enter takes it; a folder
// that is taken ends in "/" and lists what is in it, so going on typing goes deeper. Anything
// else that is typed is looked for among the folders in use, which is also what an empty field
// offers. The server lists folders only (server/features/folders.js).
//
// Enter with nothing chosen stays the form's (it hires), and so does Tab once a folder has been
// taken and nothing more is typed: it goes on to the next field.
import { el, tilde } from "./dom.js";

const pathLike = (text) => text.startsWith("/") || text.startsWith("~");

/** As far as the names all agree, in the letters of the first, upper and lower case alike. */
function agreed(names) {
  let common = names[0] ?? "";
  for (const name of names) {
    let i = 0;
    while (i < common.length && i < name.length && common[i].toLowerCase() === name[i].toLowerCase()) i++;
    common = common.slice(0, i);
  }
  return common;
}

export class FolderField {
  /**
   * @param input the text field
   * @param list  the box under it that holds what is found
   * @param on {
   *   find(path) -> Promise<{ dir, begins, home, folders: [{ name, path }], more, none }>   the folders that begin as typed
   *   changed()   the field was filled in from the list
   * }
   */
  constructor(input, list, on) {
    this.input = input;
    this.list = list;
    this.on = on;
    this.inUse = []; // folders somebody works in, as full paths, most likely first
    this.home = null; // the home folder, once known, so that "~" can be written
    this.rows = []; // what is listed: { path, name, deeper, node }
    this.at = -1; // the row the keys are on, -1 for none
    this.dir = ""; // the folder the rows are in, when they came from the server
    this.begins = ""; // what was typed of a name in it
    this.asked = 0; // counts the questions, so that a late answer to an old one is dropped
    this.pending = null; // the question still out
    input.addEventListener("input", () => this.#look());
    input.addEventListener("keydown", (ev) => this.#key(ev));
    input.addEventListener("blur", () => this.close());
    // A press on the list must not take the keyboard out of the field (that would close the list under the pointer).
    list.addEventListener("pointerdown", (ev) => ev.preventDefault());
  }

  get open() {
    return !this.list.hidden;
  }

  /** The form opens: these are the folders in use and the home folder, as far as the page knows them. */
  set(inUse, home) {
    this.inUse = inUse;
    this.home = home ?? this.home;
    this.close();
  }

  close() {
    this.asked++; // an answer still on its way is not shown
    this.pending = null;
    this.rows = [];
    this.at = -1;
    this.list.hidden = true;
    this.list.replaceChildren();
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  /** A full path as it is written in the field: under "~" where what is typed is, or where nothing says otherwise. */
  #write(path) {
    if (this.input.value.startsWith("/")) return path; // typed in full: it stays in full
    if (!this.home) return tilde(path);
    return path === this.home || path.startsWith(`${this.home}/`) ? `~${path.slice(this.home.length)}` : path;
  }

  /**
   * Lists what fits what is typed.
   * @param quiet true after a folder was taken: with nothing in it, there is nothing to say
   */
  #look(quiet = false) {
    const typed = this.input.value, asked = ++this.asked;
    const used = new Set(this.inUse);
    if (!pathLike(typed)) {
      const words = typed.trim().toLowerCase();
      this.dir = "";
      this.begins = words;
      this.pending = null;
      this.#show(this.inUse.filter((path) => tilde(path).toLowerCase().includes(words)).map((path) => ({ path, name: tilde(path), deeper: false })), null, used);
      return Promise.resolve();
    }
    const done = this.on.find(typed).then((found) => {
      if (asked !== this.asked) return;
      this.pending = null;
      this.home = found.home ?? this.home;
      this.dir = found.dir;
      this.begins = found.begins;
      const rows = found.folders.map((f) => ({ path: f.path, name: f.name, deeper: true }));
      if (quiet && !rows.length) return this.close();
      this.#show(rows, found.more ? "More than these: type on." : rows.length ? null : found.none && found.none.replaceAll(found.dir, this.#write(found.dir)), used);
    }, () => {
      if (asked === this.asked) this.close(); // a server that cannot look: the field is a plain one
    });
    this.pending = done;
    return done;
  }

  #show(rows, foot, used) {
    this.rows = rows;
    this.at = -1;
    const nodes = rows.map((row, i) => {
      const node = el("div", "found");
      node.id = `hire-found-${i}`;
      node.setAttribute("role", "option");
      node.append(el("b", "", row.name));
      if (row.deeper) node.append(el("i", "", "/"));
      if (row.deeper && used.has(row.path)) node.append(el("span", "used", "in use"));
      node.onpointermove = () => { if (this.at !== i) this.#move(i); };
      node.onclick = () => this.#take(i);
      row.node = node;
      return node;
    });
    if (foot) nodes.push(el("p", "foot", foot));
    if (rows.length) {
      const keys = el("p", "keys");
      keys.append(el("kbd", "", "Tab"), " take it · ", el("kbd", "", "↑"), " ", el("kbd", "", "↓"), " choose");
      nodes.push(keys);
    }
    this.list.replaceChildren(...nodes);
    this.list.hidden = nodes.length === 0;
    this.input.setAttribute("aria-expanded", String(!this.list.hidden));
    this.input.removeAttribute("aria-activedescendant");
    if (this.list.hidden) return;
    // It hangs under the field, as high as the window has room for.
    const room = innerHeight - this.input.getBoundingClientRect().bottom - 16;
    this.list.style.maxHeight = `${Math.max(96, Math.min(236, Math.round(room)))}px`;
    this.list.scrollTop = 0;
  }

  #move(i) {
    this.at = i;
    this.rows.forEach((row, k) => {
      row.node.classList.toggle("at", k === i);
      row.node.setAttribute("aria-selected", String(k === i));
    });
    if (i >= 0) {
      this.input.setAttribute("aria-activedescendant", this.rows[i].node.id);
      this.rows[i].node.scrollIntoView({ block: "nearest" });
    } else this.input.removeAttribute("aria-activedescendant");
  }

  /** Writes a row into the field. A folder found on the disk ends in "/" and is looked into at once: going on typing goes deeper. */
  #take(i) {
    const row = this.rows[i];
    if (!row) return;
    this.#fill(this.#write(row.path) + (row.deeper ? "/" : ""));
    if (row.deeper) this.#look(true);
    else this.close();
  }

  #fill(text) {
    this.input.value = text;
    this.input.setSelectionRange(text.length, text.length);
    this.on.changed();
  }

  /** Tab, as in a shell: the one there is, else as far as they all agree, else the first is marked (and the next Tab takes it). */
  #complete() {
    if (!this.rows.length) return;
    if (this.at >= 0) return this.#take(this.at);
    if (this.rows.length === 1) return this.#take(0);
    const common = this.rows[0].deeper ? agreed(this.rows.map((row) => row.name)) : "";
    if (common.length > this.begins.length) {
      this.#fill(this.#write(this.dir + common));
      this.#look();
    } else this.#move(0);
  }

  #key(ev) {
    if (ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const taken = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      taken();
      const by = ev.key === "ArrowDown" ? 1 : -1;
      if (!this.open || !this.rows.length) this.#look().then(() => { if (this.rows.length) this.#move(by > 0 ? 0 : this.rows.length - 1); });
      else this.#move(this.at < 0 ? (by > 0 ? 0 : this.rows.length - 1) : (this.at + by + this.rows.length) % this.rows.length);
    } else if (ev.key === "Tab" && !ev.shiftKey) {
      // A question still out is waited for: Tab straight after the last letter completes that letter too.
      if (this.pending) { taken(); this.pending.then(() => this.#complete()); }
      // Nothing typed at this level and nothing chosen: Tab is the form's again, and goes on to the next field.
      else if (!this.open || !this.rows.length || (this.at < 0 && !this.begins)) this.close();
      else { taken(); this.#complete(); }
    } else if (ev.key === "Enter" && this.open && this.at >= 0) {
      taken();
      this.#take(this.at);
    } else if (ev.key === "Escape" && this.open) {
      taken();
      this.close();
    }
  }
}

/**
 * The folders in use on this computer, the selected one's first and then the most used: what
 * the hire form offers. `records` is every terminal of the feed by id.
 */
export function foldersInUse(records, selectedId) {
  const uses = new Map();
  for (const a of records.values()) if (!a.machine && a.cwd) uses.set(a.cwd, (uses.get(a.cwd) ?? 0) + (a.person ?? a.agent ? 2 : 1));
  const mine = selectedId ? records.get(selectedId) : null;
  if (mine && !mine.machine && mine.cwd) uses.set(mine.cwd, Infinity);
  return [...uses].sort((a, b) => b[1] - a[1]).map(([cwd]) => cwd);
}
/** The home folder, read off the folders in use, so that "~" can be typed in the hire form; null when none says. */
export function homeFolder(records) {
  for (const a of records.values()) {
    const home = a.machine ? null : /^\/(Users|home)\/[^/]+/.exec(a.cwd ?? "");
    if (home) return home[0];
  }
  return null;
}
