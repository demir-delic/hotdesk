// A notice from the system when somebody starts waiting or has finished while Hotdesk is not
// in front: its window hidden, or behind another one. Herdr posts a toast then, "unless they're
// looking"; in a browser that is a notification (the standard Web Notifications). A click on
// one brings Hotdesk forward with that person selected.
//
// Asked for with a click on the button in the top bar (a browser gives its leave only then),
// remembered in the browser, and switched off the same way. Never a flood:
//
//   - nothing while Hotdesk is in front: there the bubble, the sound and the roster say it
//   - one notice per person at a time (a newer one takes the older one's place)
//   - a helper that finishes reports to whoever called them in, not to you: no notice
//   - several at once, or more than a few within a minute, are one notice that counts them
//   - a notice goes away by itself once its person no longer waits, and all of them when
//     Hotdesk comes to the front
//
// A page cannot see whether a notice it posted was shown: the browser may have the page's
// leave and the system may still keep the browser's notices to itself (macOS: System
// Settings, Notifications, the browser's own line; a Focus). So switching them on posts one
// at once, as a try, and says where to look when none appears.
import { recall, remember } from "./dom.js";
import { groupOf } from "./roster.js";

const KEY = "hotdesk.notices";
const AT_ONCE = 2; // more than this in one word from the server: one notice for all of them
const WINDOW = 60_000; // ms
const MOST = 3; // single notices within that time; what comes on top is counted in one
const MANY = "hotdesk:many"; // the tag of the notice that counts
const TRY = "hotdesk:try"; // the tag of the one posted when notices are switched on
// Where the leave of the system is given, said when a notice may not have been shown.
const WHERE = /Mac/.test(navigator.platform ?? "")
  ? "System Settings › Notifications must allow this browser, and a Focus hides them"
  : "the system's own settings must allow this browser's notifications";

export class Notices {
  /**
   * @param button the toggle in the top bar
   * @param on {
   *   subject(id)         what a terminal id stands for (see main.js), or null
   *   listing()           everything in the roster
   *   select(id)          open their terminal
   *   needsMe()           go to whoever has waited longest
   *   question(agent)     what someone waiting asks, in a few words
   *   sounds()            whether the office makes its own sounds right now
   *   toast(text, ms)
   * }
   */
  constructor(button, on) {
    this.button = button;
    this.on = on;
    this.shown = new Map(); // tag -> { notice, id, what }: the notices still up
    this.recent = []; // when the last single notices were posted
    this.posted = []; // the last few, for checking from the console: { title, body, tag, shown, error }
    this.focused = null; // what the window's own focus and blur last said; null before either
    button.hidden = !this.supported; // a browser without them (a phone's) has nothing to switch on
    button.onclick = () => this.toggle();
    // Looking at the office is what the notices were for.
    addEventListener("focus", () => { this.focused = true; this.clear(); });
    addEventListener("blur", () => { this.focused = false; });
    document.addEventListener("visibilitychange", () => { if (this.inFront) this.clear(); });
    this.#show();
  }

  get supported() {
    return typeof window.Notification === "function";
  }

  /** What the browser says: "granted", "denied", or "default" while it has not been asked. */
  get leave() {
    return this.supported ? window.Notification.permission : "denied";
  }

  /** Whether notices are posted: the person wants them and the browser allows them. */
  get active() {
    return recall(KEY) === "on" && this.leave === "granted";
  }

  /**
   * Somebody is looking at Hotdesk: its window is shown and has the keyboard. Whatever says
   * otherwise is believed (the page hidden, the document without the focus, the window's last
   * word a blur): a notice too many does less harm than one that never came.
   */
  get inFront() {
    return document.visibilityState === "visible" && document.hasFocus() && this.focused !== false;
  }

  /** Switches the notices on or off. Called from a click or a key: only then may the browser be asked for its leave. */
  async toggle() {
    if (!this.supported) return this.on.toast("This browser has no notifications for a page.", 5000);
    if (this.active) {
      remember(KEY, "off");
      this.clear();
      this.#show();
      return this.on.toast("Notices off");
    }
    let leave = this.leave;
    if (leave === "default") leave = await ask();
    if (leave !== "granted") {
      this.#show();
      return this.on.toast(leave === "denied"
        ? "The browser does not allow notices from this page. Allow them in its settings for this address, then switch them on here."
        : "No notices: the browser was not given leave.", 7000);
    }
    remember(KEY, "on");
    this.#show();
    this.try();
  }

  /**
   * Posts a notice now, with Hotdesk in front or not, and says what became of it: the only
   * way to find out whether the browser's notices reach the screen at all. The browser tells
   * the page when it could not post one; whether the system then showed it, nobody tells.
   * @returns the notice, or null where none can be posted
   */
  try() {
    if (!this.supported || this.leave !== "granted") {
      this.on.toast("No notice can be posted: the browser has not given this page leave.", 6000);
      return null;
    }
    const said = `Notices on. One was posted just now as a try: if you saw none, ${WHERE}.`;
    const notice = this.#post(TRY, "Hotdesk will tell you here", "when someone needs you or has finished while Hotdesk is not in front.", { id: null, what: "try" });
    if (!notice) {
      this.on.toast("Notices are on, but this browser would not post one from a page.", 8000);
      return null;
    }
    notice.addEventListener?.("error", () => this.on.toast(`The browser could not post a notice: ${WHERE}.`, 10_000));
    this.on.toast(said, 9000);
    setTimeout(() => { if (this.shown.get(TRY)?.notice === notice) { this.shown.delete(TRY); notice.close(); } }, 8000); // a try need not stay
    return notice;
  }

  /** Somebody has just started waiting or has finished: `[{ id, what }]` (main.js, announce). */
  news(list) {
    if (!this.active || this.inFront) return;
    const fresh = [];
    for (const { id, what } of list) {
      const s = this.on.subject(id);
      if (!s || s.kind === "equipment") continue;
      if (what === "finished" && s.agent.parent) continue; // a helper reports to whoever called them in
      fresh.push({ s, what });
    }
    if (!fresh.length) return;
    const now = Date.now();
    this.recent = this.recent.filter((at) => now - at < WINDOW);
    if (fresh.length > AT_ONCE || this.recent.length + fresh.length > MOST) return this.#count();
    for (const { s, what } of fresh) {
      this.recent.push(now);
      const a = s.agent, place = [a.machine, a.space, a.tab && a.tab !== "1" ? a.tab : null].filter(Boolean).join(" / ");
      const [title, text] = what === "waiting"
        ? [`${s.name} needs you`, a.state === "error" ? a.msg : this.on.question(a)]
        : [`${s.name} has finished`, a.title];
      this.#post(`hotdesk:${s.id}`, title, [text, place].filter(Boolean).join("\n"), { id: s.id, what });
    }
  }

  /** One notice for everybody who is waiting, in the place of one each. */
  #count() {
    const groups = this.on.listing().map(groupOf);
    const waiting = groups.filter((g) => g === "blocked").length, finished = groups.filter((g) => g === "done").length;
    if (!waiting && !finished) return;
    const title = waiting ? `${waiting} ${waiting === 1 ? "needs" : "need"} you` : `${finished} ${finished === 1 ? "has" : "have"} finished`;
    const text = waiting && finished ? `and ${finished} ${finished === 1 ? "has" : "have"} finished` : "";
    this.#post(MANY, title, text, { id: null, what: "many" });
  }

  #post(tag, title, body, about) {
    // The one this takes the place of goes first: taken down after the new one is up, a browser
    // that knows notices by their tag may take the new one down with it.
    const before = this.shown.get(tag);
    if (before) { this.shown.delete(tag); before.notice.close?.(); }
    let notice;
    try {
      // With the office's own sounds on, it has just rung: the notice need not ring as well.
      notice = new window.Notification(title, { body, tag, silent: this.on.sounds() ? true : undefined });
    } catch {
      return null; // a browser that posts notices only from a worker: there are none here
    }
    this.shown.set(tag, { notice, ...about });
    const record = { title, body, tag, shown: false, error: false }; // what the browser said of it, for the console
    this.posted.push(record);
    if (this.posted.length > 20) this.posted.shift();
    notice.onshow = () => { record.shown = true; };
    notice.onerror = () => { record.error = true; };
    notice.onclick = () => {
      window.focus();
      if (about.id) this.on.select(about.id);
      else if (about.what !== "try") this.on.needsMe();
      notice.close();
    };
    notice.onclose = () => { if (this.shown.get(tag)?.notice === notice) this.shown.delete(tag); };
    return notice;
  }

  /**
   * Takes down the notices that have been overtaken: their person no longer waits (answered in
   * Herdr, or gone). Called with every refresh of the lists; with no notice up it does nothing.
   */
  tidy() {
    if (!this.shown.size) return;
    let waits = false;
    for (const [tag, { notice, id, what }] of this.shown) {
      if (!id) continue; // the one that counts is looked at below, a try goes by itself
      const state = this.on.subject(id)?.agent.state;
      const still = what === "waiting" ? state === "blocked" || state === "error" : state === "done";
      if (still) waits = true;
      else { this.shown.delete(tag); notice.close(); }
    }
    const many = this.shown.get(MANY);
    if (many && !waits && !this.on.listing().some((s) => groupOf(s) === "blocked" || groupOf(s) === "done")) {
      this.shown.delete(MANY);
      many.notice.close();
    }
  }

  /** Takes every notice down. */
  clear() {
    for (const { notice } of this.shown.values()) notice.close();
    this.shown.clear();
    this.recent = [];
  }

  #show() {
    const on = this.active, refused = this.supported && this.leave === "denied";
    this.button.classList.toggle("off", !on);
    this.button.setAttribute("aria-pressed", String(on));
    this.button.title = on ? "A notice when someone needs you or has finished while Hotdesk is not in front: switch them off"
      : refused ? "Notices are off, and the browser does not allow them from this page: allow them in its settings first"
      : "Notices are off: switch on a notice for when someone needs you or has finished while Hotdesk is not in front";
  }
}

/** Asks the browser for its leave to post notices. Older Safaris answer through a callback, the others with a promise. */
function ask() {
  return new Promise((done) => {
    try {
      const answer = window.Notification.requestPermission(done);
      answer?.then?.(done, () => done("default"));
    } catch {
      done("default");
    }
  });
}
