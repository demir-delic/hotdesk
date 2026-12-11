// A terminal view connected to a real terminal: the Hotdesk server relays one herdr-core attach
// channel over a WebSocket (server/term.js has the protocol).
//
//   const term = await openTerminal(element, "t7");
//   term.onState = ({ focused, connected, cols, rows, closedReason }) => {};
//   term.focus(); term.blur(); term.screenText(); term.close();
import { TerminalView } from "./view.js";

const INPUT = 0, AUTOMATIC = 1; // the first byte of a binary message to the server
const RETRIES = [300, 1000, 2000, 4000, 8000]; // how long to wait before each new try after the connection dropped; the last one repeats

/**
 * Shows terminal `id` in `container` and attaches to it.
 * @param options {
 *   observe            watch only: an observer never changes the terminal's size and cannot type
 *   shortcut(ev)       the page's own keys that work while typing; return true when the key was taken
 *   notice(text)       something to tell the person (a failed upload)
 *   look, keys, optionAsAlt, clipboardWrite   see view.js and input.js; left out, the last two follow Herdr's settings on this Mac
 * }
 */
export async function openTerminal(container, id, options = {}) {
  const term = new TerminalSession(container, id, options);
  await term.start();
  return term;
}

class TerminalSession {
  constructor(container, id, options) {
    this.container = container;
    this.id = id;
    this.options = options;
    this.onState = null;
    this.state = { focused: false, connected: false, cols: 0, rows: 0, closedReason: null, foreign: false, error: null };
    this.socket = null;
    this.closed = false;
    this.tries = 0;
  }

  async start() {
    const o = this.options;
    this.view = await TerminalView.create(this.container, {
      input: (bytes) => {
        this.#claim();
        this.#bytes(INPUT, bytes);
      },
      reply: (bytes) => this.#bytes(AUTOMATIC, bytes),
      resize: (cols, rows) => this.#say({ t: "resize", cols, rows }),
      focus: (on) => {
        this.#say({ t: "focus", on });
        this.#set({ focused: on });
      },
      shortcut: o.shortcut,
      notice: o.notice,
      upload: (file) => this.#upload(file),
      path: (text, look) => this.#path(text, look),
    }, { ...o, find: this.id }); // the find bar stays with the terminal: it is remembered under its id
    this.press = () => this.#claim();
    this.container.addEventListener("pointerdown", this.press);
    this.leave = () => this.close();
    addEventListener("pagehide", this.leave); // or the terminal keeps Hotdesk's size after the page is gone
    this.#connect();
  }

  #set(change) {
    Object.assign(this.state, change);
    this.onState?.({ ...this.state });
  }

  #connect() {
    const scheme = location.protocol === "https:" ? "wss" : "ws";
    const socket = (this.socket = new WebSocket(`${scheme}://${location.host}/ws/term?id=${encodeURIComponent(this.id)}`));
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      const { cols, rows } = this.view.wanted;
      this.#say({ t: "attach", cols, rows, display: this.view.display, observe: this.options.observe === true });
    };
    socket.onmessage = (ev) => {
      if (typeof ev.data !== "string") return this.view.write(new Uint8Array(ev.data));
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.t === "open") {
        this.tries = 0;
        // What Option does on this Mac, as Herdr has it; an option given by the caller stands.
        if (msg.option && this.options.optionAsAlt === undefined) this.view.input.optionAsAlt = msg.option;
        if (msg.clipboard === false && this.options.clipboardWrite === undefined) this.view.clipboardWrite = false;
        this.view.setSize(msg.cols, msg.rows);
        this.#set({ connected: true, cols: msg.cols, rows: msg.rows, foreign: Boolean(this.view.foreign), error: null, closedReason: null });
        // A view that already has the keyboard says so again: focus is what gives a viewer the size.
        if (this.state.focused) this.#say({ t: "focus", on: true });
      } else if (msg.t === "size") {
        this.view.setSize(msg.cols, msg.rows);
        this.claimed = false;
        this.#set({ cols: msg.cols, rows: msg.rows, foreign: Boolean(this.view.foreign) });
      } else if (msg.t === "closed") {
        this.ended = true;
        this.#set({ connected: false, closedReason: msg.reason || "ended" });
      } else if (msg.t === "error") {
        this.ended = true; // the server will not have this terminal: trying again would not help
        this.#set({ connected: false, error: msg.message ?? "the terminal could not be opened" });
      }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.closed || this.ended) return;
      // The server went away (it restarts when its files change) or lost herdr-core: try again
      // for as long as the card stays open, and take a fresh paint.
      this.#set({ connected: false });
      const wait = RETRIES[Math.min(this.tries++, RETRIES.length - 1)];
      this.retry = setTimeout(async () => {
        if (this.closed) return;
        await this.view.reset();
        if (!this.closed) this.#connect();
      }, wait);
    };
  }

  /**
   * Typing or clicking in a terminal that another window has sized says "this one is mine now".
   * Focus is what gives a viewer the size, and this view may have had it all along: say it again.
   */
  #claim() {
    if (!this.view.foreign || this.claimed || this.options.observe) return;
    this.claimed = true;
    this.#say({ t: "focus", on: true });
  }

  #say(msg) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg));
  }

  #bytes(tag, bytes) {
    if (this.socket?.readyState !== WebSocket.OPEN || !bytes.length || this.options.observe) return;
    const out = new Uint8Array(bytes.length + 1);
    out[0] = tag;
    out.set(bytes, 1);
    this.socket.send(out);
  }

  /** Copies a dropped or pasted file beside the terminal and returns the path its program can read. */
  async #upload(file) {
    const name = file.name || `pasted-${Date.now()}.${(file.type.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "")}`;
    const res = await fetch(`/api/put?id=${encodeURIComponent(this.id)}&name=${encodeURIComponent(name)}`, {
      method: "POST", headers: { "content-type": "application/octet-stream" }, body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404 && !data.error) throw new Error("this Hotdesk server cannot take files yet");
    if (!res.ok || !data.path) throw new Error(data.error ?? res.statusText);
    return data.path;
  }

  /**
   * A piece of this terminal's screen that may be a file path. With `look` the server only says
   * whether it is one; without, it opens the file, or shows it in the Finder (features/open.js).
   */
  async #path(text, look) {
    const res = await fetch("/api/open", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: this.id, path: text, look: look === true }),
    });
    const data = await res.json().catch(() => ({}));
    return { ...data, ok: res.ok && data.ok === true, status: res.status };
  }

  focus() { this.view.focus(); }
  blur() { this.view.blur(); }
  screenText() { return this.view.screenText(); }

  /** Detaches: the terminal gets the size of whoever else is looking at it back. */
  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.retry);
    removeEventListener("pagehide", this.leave);
    this.container.removeEventListener("pointerdown", this.press);
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000);
    this.view.dispose();
    this.onState = null;
  }
}
