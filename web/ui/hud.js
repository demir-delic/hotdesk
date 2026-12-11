// Everything drawn over the 3D view, as the page (main.js) sees it: one `Hud`, which is the way
// in to the parts, each a file of its own, and keeps them out of each other's way (one popover
// at a time, the keyboard back to the terminal it was taken from):
//
//   tags.js      name tags and speech bubbles that follow people
//   card.js      the card of whoever is selected, with their terminal
//   topbar.js    the clock, the weather, the compass, the view and colour buttons
//   roster.js    the roster and the day's bill        place.js    where the office is, and the list of places
//   desk.js      a desk's popover with its notes      hire.js     hiring and sending home
//   menu.js      the menu on a right click            peek.js     a peek at somebody's last lines
//   picker.js    the picker and the palette           rename.js   a name for a tab or a space
//   notify.js    notices from the system              journey.js  what shows of a journey besides the flight
import { Card } from "./card.js";
import { DeskPop } from "./desk.js";
import { CardEdge } from "./cardsize.js";
import { $, ago, el, setText } from "./dom.js";
import { Staff } from "./hire.js";
import { Journey } from "./journey.js";
import { keyLabel } from "./keymap.js";
import { KeySheet } from "./keysheet.js";
import { Menu, menuOf } from "./menu.js";
import { Notices } from "./notify.js";
import { Peek } from "./peek.js";
import { Picker } from "./picker.js";
import { PlaceSwitch } from "./place.js";
import { Rename } from "./rename.js";
import { Bill, Roster, detail, groupOf, rosterOrder } from "./roster.js";
import { TYPED_AFTER, Tags, offered, question } from "./tags.js";
import { TopBar } from "./topbar.js";
import { commands } from "./commands.js";
import { setWords } from "./words.js";
export { ago };

// The keys that work while a terminal has the keyboard, as the hints show them (the table is keymap.js).
// ⌘F is the terminal's own (web/term/input.js): it finds on its screen.
const TYPING_HINT = `${keyLabel("next")} next · ${keyLabel("pick")} go to · ${keyLabel("needsMe")} who needs you · ${keyLabel("deselect")} close · ${keyLabel("letGo")} let go · ${keyLabel("help")} keys`;
// The same under the roster, where it takes the place of Hotdesk's plain keys while a terminal
// has the keyboard: two lines, as many as Hotdesk's own (index.html says why).
const hints = (list) => list.flatMap(([action, what], i) => [i ? " · " : "", el("kbd", "", keyLabel(action)), ` ${what}`]);
$("keys-typing")?.replaceChildren(...hints([["next", "next"], ["back", "back"], ["needsMe", "who needs you"]]));
$("keys-typing-2")?.replaceChildren(...hints([["pick", "go to"], ["deselect", "close"], ["letGo", "let go"], ["help", "keys"]]));
$("keys-pick")?.replaceChildren(...hints([["pick", "go to"]]));
$("keys-palette")?.replaceChildren(...hints([["palette", "more"]]));

export class Hud {
  /**
   * @param on what the page can do, from main.js:
   *   select(id), open(id), book(desk), view(name), turn(angle, to), follow(), answer(id, choice), prompt(id, text),
   *   watch(id)                      follow someone without opening their terminal; again lets go
   *   unfollow()                     stop following
   *   walk(group)                    go to the next one in a group of the roster
   *   subject(id)                    what a terminal id stands for (see main.js), or null
   *   occupant(desk)                 who has a desk: `{ occupant, who, gear }`
   *   remoteAt(id)                   where on the call screen someone on another machine is, or null
   *   note(id, text)                 leave a note (empty text takes it back); resolves to `{ sent }`
   *   hiring()                       `{ folders, home, seated }` for the hire form
   *   engage({ folder, prompt, desk })  start an agent
   *   dismiss(id)                    end a terminal (after the confirmation here)
   *   helpers(id)                    how many helpers someone has called in
   *   refresh()                      redraw the lists now
   *   listing()                      everything in the roster, for the picker
   *   places()                       every place the office can be in: `[{ id, title, where, zone }]`
   *   travel(id)                     take the office to another place
   *   skipFlight()                   cut the flight of a journey short
   *   now()                          the office's clock, in ms
   *   post(path, body)               ask the Hotdesk server for something; rejects with its words
   *   ask(path, body, what)          the same for a route an older server may lack ("cannot <what> yet")
   *   run(name, ...args)             do anything Hotdesk can do, by name: main.js's `ACTS`, else `act` below
   *   acts()                         the names of main.js's `ACTS`
   *   state()                        how things stand: `{ selected, following, look, art, sound, place, flying, views }`
   *   under(x, y)                    who stands at that point of the window, in the office (a terminal id), or null
   *
   * And what main.js asks of the page besides the methods it calls by name: `act(name, ...args)`
   * for a key or a command that is the page's own, and `news(list)` when somebody has just
   * started waiting or has finished.
   */
  constructor(on) {
    this.on = on;
    this.selected = null;
    this.cards = new Card(this);
    this.size = { w: innerWidth, h: innerHeight };
    // The top bar's own parts (topbar.js), the name tags and bubbles (tags.js), the card with its terminal (card.js).
    this.top = new TopBar({ view: on.view, turn: on.turn, toast: (text) => this.toast(text), remeasure: () => this.remeasure() });
    this.labels = new Tags(this);
    this.tags = this.labels.tags; // each person's tag by terminal id
    $("card-follow").onclick = () => on.follow();
    // The card's left edge is dragged to make the terminal wider or narrower (cardsize.js).
    this.cardEdge = new CardEdge($("card"), $("card-edge"), $("card-term"));
    this.watched = null; // who is followed with no card open: the chip under the top bar says so
    $("following-who").onclick = () => this.watched && on.select(this.watched);
    $("following-stop").onclick = () => on.unfollow();
    this.panels = []; // the roster and the card as [x, y, w, h], as last measured

    const size = () => this.size;
    const toast = (text) => this.toast(text);
    this.roster = new Roster({
      select: on.select, watch: on.watch, walk: on.walk, refresh: on.refresh,
      memo: (id, rect) => this.memo(id, rect),
      menu: (id, at) => this.menuFor({ id }, at),
      // The pointer on somebody's row: their peek comes up beside the list, not over it.
      rest: (id, ev, row) => this.peeker.rest(id, ev, { source: row, clear: () => $("roster").getBoundingClientRect() }),
      leave: () => this.peeker.leave(),
    });
    // By the time a click or a right click arrives, its press has taken the keyboard out of the
    // terminal: whether it was there is noted on the press (before the menu hears of the press
    // and closes: a menu opened from a terminal counts as that terminal, and so does a pinned peek).
    this.helpFromTerminal = false; // the same for the sheet of keys
    this.sheet = new KeySheet({ closed: () => { if (this.helpFromTerminal && this.term && !this.typing) this.term.focus(); this.helpFromTerminal = false; } });
    this.menuTarget = null; // what the open menu is about (see menuOf), so that it can be kept true
    this.menuFromTerminal = false; // whether a terminal had the keyboard when it was opened: it gets it back
    this.peekFromTerminal = false; // the same for a pinned peek
    this.sim = null; // the people, as last handed to `refresh`
    addEventListener("pointerdown", () => {
      this.pressedWhileTyping = this.typing || Boolean(this.menu?.open && this.menuFromTerminal) || Boolean(this.peeker?.pinned && this.peekFromTerminal);
    }, true);
    // The menu on a right click (menu.js): what can be done with whoever or whatever was clicked.
    this.menu = new Menu({
      refused: (item) => this.toast(`${item.name}: ${item.off}.`),
      closed: (chosen) => {
        this.menuTarget = null;
        if (!chosen) this.#afterMenu(); // an item that was chosen is done first (`done`)
      },
      done: () => this.#afterMenu(),
    }, size);
    // A peek (peek.js): somebody's last lines without selecting them, under the pointer or pinned.
    this.peeker = new Peek({
      subject: on.subject, select: on.select, now: on.now, under: on.under,
      read: (id) => on.ask("/api/peek", { id }, "read anybody's screen for a peek"),
      detail: (s) => (this.sim ? detail(s, this.sim) : ""),
      quiet: () => this.#busy(),
      selected: () => this.selected,
      card: () => ($("card").hidden ? null : $("card").getBoundingClientRect()),
      closed: (pinned) => { if (pinned) this.#afterPeek(); },
      next: () => this.peekNext(),
    }, size);
    // What the day has cost, beside the counts in the top bar, and who cost what under it (roster.js).
    this.bill = new Bill({ typing: () => this.typing, back: () => { if (!this.typing) this.letGo(); } }, size);
    $("card-cost").onpointerdown = () => { this.bill.pressedWhileTyping = this.typing; };
    $("card-cost").onclick = () => this.act("bill");
    this.deskpop = new DeskPop({
      book: on.book, note: on.note, toast,
      select: (id) => { this.deskpop.hide(); on.select(id); },
      hire: (desk, rect) => { this.deskpop.hide(); this.hire(rect, desk); },
    }, size);
    this.staff = new Staff({
      hire: on.engage, dismiss: on.dismiss, toast,
      folders: (path) => on.ask("/api/folders", { path }, "look for folders"),
    }, size);
    this.picker = new Picker({
      list: on.listing, select: on.select, watch: on.watch, now: on.now, wall: on.wall,
      // The journeys there are from here: to every other place, and none while one is under way.
      places: () => (this.places.bound ? [] : on.places().filter((p) => p.id !== this.where?.id)),
      travel: on.travel,
      // Closed without a choice: the keyboard goes back into the terminal it was taken from.
      closed: (picked) => { if (!picked && this.pickedFromTerminal && !this.typing) this.letGo(); },
      // As the command palette: what Hotdesk can do, by name (commands.js).
      commands: () => commands(this),
      refused: (command) => this.toast(`${command.name}: ${command.off}.`),
    });
    // What shows of a journey besides the flight: the cloud the office fades into, and the plate with the route (journey.js).
    this.journey = new Journey({ skip: on.skipFlight });
    // Where the office is, in the top bar, and the list of places under it (place.js).
    this.places = new PlaceSwitch({
      places: on.places, travel: on.travel, now: on.wall ?? on.now, // (it only tells the time of day in each place)
      typing: () => this.typing,
      back: () => { if (!this.typing) this.letGo(); },
    }, size);
    // A name for a tab or a space (rename.js). The card's line with the two is the way in, with F2 and Shift+F2.
    this.renamer = new Rename({
      rename: (id, what, name) => on.ask("/api/rename", { id, what, name }, "name tabs and spaces"),
      toast,
      // The keyboard goes back into the terminal it was taken from.
      closed: () => { if (this.renamedFromTerminal && !this.typing) this.letGo(); },
    }, size);
    for (const what of ["tab", "space"]) {
      const button = $(`card-${what}`);
      // Whether the terminal has the keyboard is asked before the click takes it away.
      button.onpointerdown = () => { this.clickedFromTerminal = this.typing; };
      button.onclick = () => this.rename(what, this.clickedFromTerminal);
    }
    $("hire-open").onclick = () => (this.staff.open ? this.staff.close() : this.hire($("hire-open").getBoundingClientRect()));
    // A notice from the system while Hotdesk is not in front (notify.js): the button beside the bell switches them on.
    this.notices = new Notices($("notices"), {
      subject: on.subject, listing: on.listing, question,
      select: on.select,
      needsMe: () => on.run("needsMe"),
      sounds: () => Boolean(on.state().sound),
      toast: (text, ms) => this.toast(text, ms),
    });
    // "Send home" sits in the card's footer. Found by its id on any click, so that it keeps
    // working when the card is rebuilt around it.
    document.addEventListener("click", (ev) => {
      if (ev.target.closest?.("#card-dismiss") && this.selected) this.sendHome(this.selected);
    });
  }

  // --- what Hotdesk can do that is the page's own -------------------------------------------------
  /**
   * Does one of the page's own things by name: what main.js is asked for and does not know (a
   * key from keymap.js, `hotdesk.run(name)`), it asks of here. @returns false for a name nobody knows
   */
  act(name, ...args) {
    const act = this.#acts[name];
    if (!act) return false;
    act(...args);
    return true;
  }

  #acts = {
    pick: () => this.pick(),
    letGo: () => this.letGo(),
    places: () => this.placeMenu(),
    hire: () => (this.staff.open ? this.staff.close() : this.hire($("hire-open").getBoundingClientRect())),
    sendHome: (id = this.selected) => { if (id) this.sendHome(id); },
    colours: () => $("colours").click(),
    notices: () => this.notices.toggle(),
    palette: () => this.palette(),
    cardWider: () => this.cardEdge.step(1),
    cardNarrower: () => this.cardEdge.step(-1),
    cardWidth: () => this.cardEdge.reset(),
    note: (id = this.selected) => { if (id) this.memo(id, $("card-where").getBoundingClientRect()); },
    renameTab: () => this.rename("tab"),
    renameSpace: () => this.rename("space"),
    menu: () => this.menuKey(),
    noticesTry: () => this.notices.try(),
    // (id, { x, y }): somebody's peek, pinned beside the point where it was asked for with a click; without a point, beside their row
    peek: (id = this.watched, at = null) => { if (id) this.peek(id, at ? { at } : this.#beside(id), at ? Boolean(this.pressedWhileTyping) : this.typing); },
    peekNext: () => this.peekNext(),
    bill: () => this.billToggle(),
    help: () => this.help(),
  };

  /** Every key there is, on one sheet (keysheet.js); asked for again, it goes. The terminal that had the keyboard gets it back. */
  help() {
    if (this.sheet.open) return this.sheet.hide();
    this.helpFromTerminal = this.typing;
    this.closeFloating();
    this.sheet.show();
  }

  /**
   * Somebody has just started waiting, or has finished: `[{ id, what }]`, `what` being "waiting"
   * or "finished". Whoever was already so when the page opened is not in it, and nobody is in
   * it twice for one change (main.js, announce).
   */
  news(list) {
    this.notices.news(list);
  }

  // --- hiring, sending home, notes: see hire.js and desk.js -------------------------------------------
  /** Opens the form that starts a new agent: under the rectangle `at`, or for a `desk` in place of its popover. */
  hire(at, desk = null) {
    this.menu.hide();
    this.peeker.hide();
    this.bill.hide();
    this.deskpop.hide();
    this.places.hide();
    this.staff.hire({ at, how: desk ? "over" : "below", desk, ...this.on.hiring() });
  }

  /** Asks whether a terminal should really be ended, and ends it on a yes. */
  sendHome(id) {
    const s = this.on.subject(id);
    if (s) this.staff.dismiss(s, this.on.helpers(id));
  }

  /**
   * Opens the form that names the tab or the space of whoever is selected; asked for again, it closes.
   * @param what "tab" or "space"
   * @param fromTerminal whether the keyboard was in a terminal just before (a key says so itself; a click has taken it away by now)
   * @param id whose it is, when that is not whoever is selected (their menu asks)
   * @param at the rectangle the form hangs on, when that is not the card's line that says where
   */
  rename(what, fromTerminal = this.typing, id = this.selected, at = null) {
    const s = id ? this.on.subject(id) : null;
    if (!s) return this.toast(`Select someone first: it is their ${what} that gets the name.`);
    if (this.renamer.about(s.id, what)) return this.renamer.close();
    // A terminal started outside the Herdr window (a helper, a shell on the core) is in no tab of its own there.
    if (!s.agent[`${what}Id`]) return this.toast(`${s.name}'s terminal is in no ${what} of the Herdr window, so there is nothing to name.`);
    this.renamer.close(); // open for the other of the two: that one's keyboard is settled first
    this.renamedFromTerminal = fromTerminal;
    this.peeker.hide();
    this.bill.hide();
    this.deskpop.hide();
    this.staff.close();
    this.picker.hide();
    this.places.hide();
    const key = `${what}Id`;
    const mates = this.on.listing().filter((o) => o.id !== s.id && o.agent[key] === s.agent[key]).length;
    this.renamer.ask(s, what, at ?? $("card-where").getBoundingClientRect(), mates);
  }

  // --- the menu on a right click: see menu.js ----------------------------------------------------------
  /**
   * Opens the menu of what was clicked with the right button, where the pointer is. It selects
   * nobody: opening somebody's terminal is one of its items.
   * @param target `{ id }` (anything in the feed), `{ desk }` or `{ floor, game }` (see menuOf)
   * @param at `{ x, y }`, or a rectangle to hang it under
   * @param fromTerminal whether a terminal had the keyboard just before: it gets it back when the menu closes and nothing else has taken it
   * @param marked whether the first item is marked from the start (asked for by a key)
   */
  menuFor(target, at, fromTerminal = Boolean(this.pressedWhileTyping), marked = false) {
    this.menu.hide();
    const spec = this.places.bound ? null : menuOf(this, target, at); // none during a journey: the office is not there
    if (!spec) return;
    this.renamer.close(); // first: it gives the keyboard back to the terminal it was opened from
    this.peeker.hide();
    this.bill.hide();
    this.deskpop.hide();
    this.staff.close();
    this.picker.hide();
    this.places.hide();
    this.menuTarget = { target, at };
    this.menuFromTerminal = fromTerminal;
    this.menu.show(spec, at, marked);
  }

  /** The menu went away. With nothing else of the page's having taken the keyboard, it goes back into the terminal it was taken from. */
  #afterMenu() {
    if (this.menu.open) return; // an item has opened somebody else's menu: the visit goes on
    const free = !document.activeElement || document.activeElement === document.body;
    if (this.menuFromTerminal && free && this.term && !this.typing) this.term.focus();
    this.menuFromTerminal = false;
  }

  /**
   * The menu by a key: of whoever is selected, else of whoever is followed, else the office's
   * own. Asked for again, it closes.
   */
  menuKey() {
    if (this.menu.open) return this.menu.hide();
    const id = this.selected ?? this.watched;
    const anchor = this.selected ? $("card-name") : this.watched ? $("following") : null;
    const at = anchor?.getClientRects().length ? anchor.getBoundingClientRect() : { x: Math.round(this.size.w / 2) - 130, y: Math.round(this.size.h * 0.3) };
    this.menuFor(id ? { id } : { floor: null, game: -1 }, at, this.typing, true);
  }

  // --- a peek at somebody's last lines: see peek.js ------------------------------------------------------
  /**
   * Pins somebody's peek: what is on their screen, or for one of Claude Code's own helpers the
   * last of its transcript. It selects nobody. Whoever's card is open has their terminal in
   * front of them already.
   * @param how where it goes (peek.js, `pin`): `{ at: { x, y }, over, clear }`
   * @param fromTerminal whether a terminal had the keyboard just before: it gets it back when the peek closes
   * @returns whether it is up
   */
  peek(id, how = {}, fromTerminal = this.typing) {
    const s = this.on.subject(id);
    if (!s || this.places.bound) return false; // (none during a journey: the office is not there)
    if (id === this.selected) {
      this.toast(`${s.name}'s terminal is open already.`);
      return false;
    }
    // Asked for from a pinned peek (the key for the next one): the keyboard is still the terminal's it was first taken from.
    const typed = fromTerminal || this.typing || Boolean(this.peeker.pinned && this.peekFromTerminal);
    this.peekFromTerminal = false; // whatever closes now gives the keyboard to nothing: the peek is about to take it
    this.closeFloating();
    const up = this.peeker.pin(id, how);
    this.peekFromTerminal = up && typed;
    if (!up && typed && this.term && !this.typing) this.term.focus();
    return up;
  }

  /**
   * Pins the peek of who needs you next, without going there: those waiting first, then those
   * finished, each longest waiting first, as "who needs me" goes. Asked again, it is the one after.
   */
  peekNext() {
    const among = this.on.listing().filter((s) => ["blocked", "done"].includes(groupOf(s)) && s.id !== this.selected).sort(rosterOrder);
    if (!among.length) return this.toast(this.selected ? "Nobody else needs you right now." : "Nobody needs you right now.");
    const next = among[(among.findIndex((s) => s.id === this.peeker.about) + 1) % among.length];
    this.peek(next.id, this.#beside(next.id));
  }

  /** Where a peek goes that was asked for by a key: beside their row of the roster, else beside their name tag, else in the middle. */
  #beside(id) {
    const row = this.roster.rows.get(id)?.root, list = $("roster");
    if (row?.getClientRects().length) {
      const r = row.getBoundingClientRect(), box = list.getBoundingClientRect();
      return { at: { x: r.right - 24, y: Math.max(box.top, Math.min(box.bottom, r.top + r.height / 2)) }, clear: () => list.getBoundingClientRect() };
    }
    const name = this.tags.get(id)?.name;
    if (name?.getClientRects().length) {
      const r = name.getBoundingClientRect();
      return { at: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, clear: () => name.getBoundingClientRect() };
    }
    return {};
  }

  /** A pinned peek went away. With nothing else of the page's having taken the keyboard, it goes back into the terminal it was taken from. */
  #afterPeek() {
    const free = !document.activeElement || document.activeElement === document.body;
    if (this.peekFromTerminal && free && this.term && !this.typing) this.term.focus();
    this.peekFromTerminal = false;
  }

  /** The pointer is on somebody in the office (`id`), or on nobody (null): their peek comes up when it rests there. */
  hover(id, ev) {
    if (id) this.peeker.rest(id, ev);
    else this.peeker.leave();
  }

  /** Whether something of the page's is open that a peek under the pointer would only be in the way of, or a journey is under way. */
  #busy() {
    return this.menu.open || this.deskpop.open || this.staff.open || this.picker.open || this.places.open || this.renamer.open || this.bill.open
      || Boolean(this.places.bound) || $("confirm").open;
  }

  // --- what the day has cost: see roster.js, Bill ----------------------------------------------------------
  /** What the feed's top level says of the limits Claude Code tells of (`{ fiveHour, sevenDay, spend }`) and of what the day has cost (`{ today, gone }`); null for either it does not say. */
  setUsage(usage, spent = null) {
    this.bill.setUsage(usage, spent);
  }

  /** Opens who cost what today under the sum in the top bar; with it open, closes it. */
  billToggle() {
    if (this.bill.open) return this.bill.hide();
    if (!this.bill.any) return this.toast("Nothing to add up yet: no session here has said what it cost.");
    this.menu.hide();
    this.renamer.close();
    this.peeker.hide();
    this.deskpop.hide();
    this.staff.close();
    this.picker.hide();
    this.places.hide();
    this.bill.show();
  }

  /** The choices on a waiting person's screen that are offered as buttons right now: the bubble's rule, for their menu too. */
  choices(id, a) {
    return offered(a, id === this.selected);
  }

  /** What someone waiting asks, in a few words. */
  question(a) {
    return question(a);
  }

  /** Sends one choice of somebody's question, from their menu; what goes wrong is said in a toast. */
  async answer(id, choice) {
    try {
      await this.on.answer(id, choice);
      if (TYPED_AFTER.test(choice.label)) this.on.select(id); // what comes next has to be typed
    } catch (err) {
      this.toast(`${this.on.subject(id)?.name ?? "They"}: ${err.message}`, 6000);
    }
  }

  /** Opens the note for one agent beside `rect`, without their desk (from the roster). */
  memo(id, rect) {
    const s = this.on.subject(id);
    if (!s) return;
    this.staff.close();
    this.peeker.hide();
    this.bill.hide();
    this.deskpop.memo(s, rect);
  }

  /** Closes whatever is floating over the view. @returns whether anything was open (a peek under the pointer does not count: it goes by itself) */
  closeFloating() {
    // The list of places closes when the pointer is pressed anywhere else, before the click arrives here: that click has still closed something.
    const open = this.deskpop.open || this.staff.open || this.picker.open || this.places.open || this.places.shutByThisClick() || this.renamer.open
      || this.menu.open || this.menu.shutByThisClick() || this.peeker.pinned || this.peeker.shutByThisClick() || this.bill.open || this.bill.shutByThisClick();
    this.menu.hide();
    this.peeker.hide();
    this.bill.hide();
    this.renamer.close();
    this.deskpop.hide();
    this.staff.close();
    this.picker.hide();
    this.places.hide();
    return open;
  }

  /** Opens the list of places under the top bar's name of the place; with it open, closes it. */
  placeMenu() {
    if (!this.places.open) {
      this.menu.hide();
      this.peeker.hide();
      this.bill.hide();
      this.deskpop.hide();
      this.staff.close();
      this.picker.hide();
    }
    this.places.toggle();
  }

  /**
   * A journey is under way to the place with these facts (`{ id, title }`), or with null is over:
   * until then the top bar says where the office is going, and offers no second journey.
   */
  setJourney(to) {
    if (to) { // what they were about is not there on the way
      this.menu.hide();
      this.peeker.hide();
    }
    this.places.journey(to);
  }

  /** Opens the picker over the roster (type to filter, Enter selects); with it open, closes it. Open as the palette, it turns to the people. */
  pick() {
    if (this.picker.commanding) return this.picker.show();
    if (!this.picker.open) this.#beforePicking();
    this.picker.toggle();
  }

  /** Opens the command palette: the picker's field with ">" in it, listing what Hotdesk can do (commands.js). Asked for again, it closes. */
  palette() {
    if (this.picker.commanding) return this.picker.hide();
    if (!this.picker.open) this.#beforePicking();
    this.picker.show(">");
  }

  #beforePicking() {
    const typed = this.typing || (this.menu.open && this.menuFromTerminal) || (this.peeker.pinned && this.peekFromTerminal); // from a terminal's menu or peek is from that terminal
    this.menu.hide();
    this.peeker.hide();
    this.bill.hide();
    this.places.hide(); // first, with the form for a name: each gives the keyboard back to a terminal it was opened from
    this.renamer.close();
    this.pickedFromTerminal = typed || this.typing;
    this.deskpop.hide();
    this.staff.close();
  }

  /**
   * The weather beside the clock: `{ kind, temp, invented }`, or null for none. `test` marks an
   * override. Weather Hotdesk has made up is named, but gets no temperature: an invented
   * number would read as a fact.
   */
  weather(w, test = false) {
    this.top.weather(w, test);
  }

  /**
   * The office is in this place now (at the start, and after every journey): what people say
   * from here on is what is said there. `place` is one of web/places/, as main.js loaded it.
   */
  setPlace(place) {
    this.where = place;
    setWords(place?.phrases);
    this.places.set(place);
    this.top.there(this.on.wall?.() ?? this.on.now(), place);
  }


  /** Points the compass needle north; `azimuth` is where the camera stands, clockwise from south. */
  compass(azimuth) {
    this.top.compass(azimuth);
  }

  /** The letters have changed (another colour set, a font that has just loaded): every tag is measured again. */
  remeasure() {
    this.labels.remeasure();
  }

  /** A line of text at the bottom of the window that goes away by itself, after `ms` (longer for something that went wrong and has to be read). */
  toast(text, ms = 2600) {
    const node = $("toast");
    node.textContent = text;
    node.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { node.hidden = true; }, ms);
  }

  /**
   * Who the camera stays with: `{ id, name, card }`, or null for nobody. With a card open its
   * own button says so; with none (`card` false), the chip under the top bar does, and lets go.
   */
  setFollowing(who) {
    const on = Boolean(who);
    const button = $("card-follow");
    button.classList.toggle("on", on);
    button.textContent = on ? "Following" : "Follow";
    button.title = on ? "Stop following (F, or pan away)" : "Keep the camera on them (F)";
    this.watched = who && !who.card ? who.id : null;
    $("following").hidden = !this.watched;
    if (this.watched) setText($("following-name"), who.name);
    this.roster.watching(this.watched);
  }

  fatal(message) {
    const box = $("fatal");
    box.hidden = false;
    box.textContent = message;
  }

  setCore(note, demo) {
    this.top.core(note, demo);
  }


  // --- tags that follow people: see tags.js ------------------------------------------------------
  /** Whoever leaves for good takes their name tag along. */
  drop(id) {
    if (this.menu.about === id) this.menu.hide(); // whoever it was about has left
    this.labels.drop(id);
  }

  /**
   * Moves every tag to its person. Called once per rendered frame.
   * @param spot the selected thing when it is not a person: `{ x, y, z, name }`, or null
   */
  place(camera, people, me, spot = null) {
    this.labels.place(camera, people, me, spot);
  }


  // --- top bar and roster -----------------------------------------------------------------------
  /**
   * Brings the clock, the counts and the roster up to date, and whatever popover is open.
   * Cheap enough to call every second. `list` is every subject in the feed (see main.js).
   */
  refresh(list, sim, now) {
    const wall = this.on.wall?.() ?? now;
    this.top.clock(now, wall);
    this.top.there(wall, this.where);
    this.sim = sim;
    this.roster.refresh(list, sim, now, this.selected);
    this.bill.refresh(list);
    // Whose helper each helper is, by name: looked up here, once a second, so that place() only compares two strings a frame.
    for (const tag of this.tags.values()) if (tag.parent) tag.caller = sim.people.get(tag.parent)?.name ?? "";
    this.peeker.refresh();
    this.picker.refresh();
    this.places.refresh();
    this.deskpop.refresh(this.on.subject, (desk) => this.on.occupant(desk).occupant);
    if (this.menu.open && this.menuTarget) { // what it offers is kept true; it goes when who it is about has left
      const spec = menuOf(this, this.menuTarget.target, this.menuTarget.at);
      if (spec) this.menu.update(spec);
      else this.menu.hide();
    }
    this.notices.tidy();
    // "Send home" is for people; a shell or a dev server is closed.
    const kind = this.selected ? list.find((s) => s.id === this.selected)?.kind : null;
    const dismiss = $("card-dismiss");
    if (dismiss && this.selected) setText(dismiss, kind === "equipment" ? "Close terminal" : "Send home");
    // Only people walk: a shell on a desk or a face on the call screen is not followed.
    $("card-follow").hidden = kind === "equipment" || kind === "remote";
    // What covers the view: a bubble with buttons keeps clear of it, or it could not be clicked (see place()).
    this.panels = ["roster", "keys", "card"].map((id) => $(id)).filter((node) => node?.getClientRects().length).map((node) => {
      const r = node.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    });
  }

  // --- the selected agent: the card is card.js --------------------------------------------------------
  /**
   * @param p what is selected, or null: `{ id, agent, kind, name, where, person }` as built by
   *   subject() in main.js. It need not be a person: `kind` is "person", "equipment" or "remote",
   *   and `person` (the sim's person) is null for the last two.
   */
  select(p, sim, now) {
    const id = p?.id ?? null;
    const same = id !== null && id === this.selected && this.term !== null;
    this.selected = id;
    if (id !== null && this.peeker.about === id) this.peeker.hide(); // their terminal is about to be in front of you
    $("card").hidden = !p;
    if (!same) {
      this.renamedFromTerminal = false; // the form was about whoever was selected before: the keyboard is not theirs to get back
      this.renamer.close();
      this.cards.close();
    }
    if (!p) return;
    this.card(p, sim, now);
    $("card-open").onclick = () => this.on.open(p.id);
    $("card-close").onclick = () => this.on.select(null);
    setText($("card-keys"), TYPING_HINT);
    // Selecting someone is for taking action: the keyboard goes straight into their terminal.
    if (same) return this.term.focus();
    this.note("");
    this.cards.open(p.id);
  }

  /** True while a terminal has the keyboard: then plain keys are its program's, not Hotdesk's. */
  get typing() {
    return this.cards.typing;
  }

  /** The live terminal in the card (term/session.js), or null. */
  get term() {
    return this.cards.term;
  }

  /** Gives the keyboard back to Hotdesk; with Hotdesk holding it, back to the open terminal. */
  letGo() {
    this.cards.letGo();
  }

  /** How wide the card is on screen, 0 without one: the view of the office moves over by half of it. */
  cardWidth() {
    return this.cards.width();
  }

  /** A line under the terminal: what went wrong, or what is going on. */
  note(text, calm = false) {
    this.cards.note(text, calm);
  }

  /** Refreshes the facts around the terminal: who, in what state, where. */
  card(p, sim, now) {
    this.cards.facts(p, sim, now);
  }


  // --- desks: a desk's popover, as a booking tool shows one ------------------------------------------
  /** Opens the popover of a desk beside the point `at`; with null, closes it. See desk.js. */
  desk(desk, at, now) {
    if (!desk) return this.deskpop.hide();
    this.staff.close();
    this.places.hide();
    this.peeker.hide();
    this.bill.hide();
    this.deskpop.desk(desk, this.on.occupant(desk), at, now);
  }
}
