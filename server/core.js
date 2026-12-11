// A client of herdr-core, the way the Herdr window is one: a single `hc connect` process in
// framed mode. Requests, the event stream and any number of live terminal views share it.
//
// After a one-line hello, both directions are frames: channel (u32 LE), kind (u8), length
// (u32 LE), payload. Channel 0 carries JSON-RPC, one message per frame; every other channel is
// a stream the core opened in answer to a request (events.subscribe, terminal.attach).
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DATA = 0, CREDIT = 1, CLOSE = 2, RESIZE = 3, FOCUS = 4, FACTS = 5, AUTOMATIC_INPUT = 6;
const WINDOW = 1 << 20; // bytes a stream may send before it needs more credit
const HISTORY = 2000; // scrollback lines sent first on attach, as the Herdr window asks for

/** `name` on PATH, else in ~/.local/bin where Herdr's installer puts it. */
export function findBin(name) {
  for (const dir of (process.env.PATH ?? "").split(":")) {
    if (dir && existsSync(join(dir, name))) return join(dir, name);
  }
  const local = join(homedir(), ".local", "bin", name);
  return existsSync(local) ? local : null;
}

/** One `hc connect` process. Emits "close" once, with the reason. */
class Connection extends EventEmitter {
  /** What the core said in its hello (version, methods, features), once `ready` resolves. */
  hello = null;
  #child;
  #pending = new Map();
  #nextId = 1;
  #closed = false;
  #buf = Buffer.alloc(0);
  #framed = false;
  #streams = new Map(); // channel -> fn(kind, payload)
  #early = new Map(); // frames that came before anyone listened on their channel
  #settle;

  constructor(bin) {
    super();
    const child = spawn(bin, ["connect"], { stdio: ["pipe", "pipe", "pipe"] });
    this.#child = child;
    this.ready = new Promise((resolve, reject) => (this.#settle = { resolve, reject }));
    this.ready.catch(() => {}); // "close" reports it
    child.stdout.on("data", (chunk) => this.#read(chunk));
    let stderr = "";
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-400)));
    child.stdin.on("error", () => {}); // a write after the core went away; "exit" reports it
    child.on("error", (err) => this.#close(String(err)));
    child.on("exit", () => this.#close(stderr.trim() || "hc connect ended"));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "hello", params: { framed: true } }) + "\n");
  }

  request(method, params = {}, timeout = 10_000) {
    if (this.#closed) return Promise.reject(new Error("herdr-core is not connected"));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer });
      this.ready.then(() => this.send(0, DATA, Buffer.from(JSON.stringify({ jsonrpc: "2.0", id, method, params }))), () => {});
    });
  }

  /** Hands every frame of a stream to `fn(kind, payload)`, starting with any that already came. */
  listen(channel, fn) {
    this.#streams.set(channel, fn);
    const early = this.#early.get(channel);
    this.#early.delete(channel);
    for (const [kind, payload] of early ?? []) fn(kind, payload);
  }

  forget(channel) {
    this.#streams.delete(channel);
    this.#early.delete(channel);
  }

  send(channel, kind, payload = Buffer.alloc(0)) {
    if (this.#closed) return;
    const head = Buffer.alloc(9);
    head.writeUInt32LE(channel, 0);
    head.writeUInt8(kind, 4);
    head.writeUInt32LE(payload.length, 5);
    this.#child.stdin.write(payload.length ? Buffer.concat([head, payload]) : head);
  }

  /** Tells the core this side has taken `n` more bytes of a stream and is ready for as many again. */
  credit(channel, n) {
    const payload = Buffer.alloc(4);
    payload.writeUInt32LE(n);
    this.send(channel, CREDIT, payload);
  }

  end() {
    this.#child.kill();
  }

  #read(chunk) {
    this.#buf = this.#buf.length ? Buffer.concat([this.#buf, chunk]) : chunk;
    if (!this.#framed) {
      const end = this.#buf.indexOf(10);
      if (end < 0) return;
      let hello = null;
      try {
        hello = JSON.parse(this.#buf.subarray(0, end).toString());
      } catch { /* reported just below */ }
      this.#buf = this.#buf.subarray(end + 1);
      if (!hello?.result) return this.#close(hello?.error?.message ?? "herdr-core did not answer the hello");
      this.#framed = true;
      this.hello = hello.result;
      this.#settle.resolve(hello.result);
    }
    while (this.#buf.length >= 9) {
      const channel = this.#buf.readUInt32LE(0), kind = this.#buf.readUInt8(4), length = this.#buf.readUInt32LE(5);
      if (this.#buf.length < 9 + length) break;
      const payload = this.#buf.subarray(9, 9 + length);
      this.#buf = this.#buf.subarray(9 + length);
      if (channel === 0) this.#reply(payload);
      else if (this.#streams.has(channel)) this.#streams.get(channel)(kind, payload);
      else if (this.#early.has(channel)) this.#early.get(channel).push([kind, payload]);
      else this.#early.set(channel, [[kind, payload]]);
    }
  }

  #reply(payload) {
    let msg;
    try {
      msg = JSON.parse(payload.toString());
    } catch {
      return;
    }
    const waiting = this.#pending.get(msg.id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    this.#pending.delete(msg.id);
    if (msg.error) waiting.reject(new Error(msg.error.message ?? "herdr-core error"));
    else waiting.resolve(msg.result);
  }

  #close(reason) {
    if (this.#closed) return;
    this.#closed = true;
    this.#settle.reject(new Error(reason));
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(new Error("herdr-core connection lost"));
    }
    this.#pending.clear();
    this.emit("close", reason);
  }
}

/**
 * One live view of a terminal (terminal.attach): the program's bytes in, a person's keys out.
 * Emits "data" (Buffer), "resize" (cols, rows; observers only) and "close" (reason) once.
 * Nothing is emitted before start(), so listeners can be attached first.
 *
 * The viewer has to grant credit for what it has taken (`credit(n)`), or the stream stops after
 * the first megabyte: that is how a slow page holds the core back instead of piling bytes up here.
 */
class Viewer extends EventEmitter {
  open = true;
  #conn;
  #automatic;

  constructor(conn, result) {
    super();
    this.#conn = conn;
    this.channel = result.channel;
    this.cols = result.terminal?.cols ?? null;
    this.rows = result.terminal?.rows ?? null;
    // Replies of the page's terminal engine to the program's queries are not a person typing.
    // An older core has no frame kind for that and takes them as ordinary input.
    this.#automatic = result.automatic_input === true && (conn.hello?.features ?? []).includes("automatic_input");
  }

  start() {
    this.#conn.listen(this.channel, (kind, payload) => {
      if (kind === DATA) this.emit("data", payload);
      else if (kind === RESIZE && payload.length >= 4) this.emit("resize", payload.readUInt16LE(0), payload.readUInt16LE(2));
      else if (kind === CLOSE) this.end(closeReason(payload));
    });
    this.#conn.credit(this.channel, WINDOW);
  }

  /** Keys, paste or mouse reports from a person. */
  write(bytes) {
    if (this.open && bytes.length) this.#conn.send(this.channel, DATA, bytes);
  }

  /** What the viewer's terminal engine answers by itself. */
  auto(bytes) {
    if (this.open && bytes.length) this.#conn.send(this.channel, this.#automatic ? AUTOMATIC_INPUT : DATA, bytes);
  }

  resize(cols, rows) {
    if (!this.open) return;
    const payload = Buffer.alloc(4);
    payload.writeUInt16LE(cols, 0);
    payload.writeUInt16LE(rows, 2);
    this.#conn.send(this.channel, RESIZE, payload);
  }

  /** Having the keyboard: the focused viewer's size is the terminal's size. */
  focus(on) {
    if (this.open) this.#conn.send(this.channel, FOCUS, Buffer.from([on ? 1 : 0]));
  }

  /** The viewer's colours and cell size changed; the core answers the program's queries with them. */
  facts(display) {
    if (this.open) this.#conn.send(this.channel, FACTS, Buffer.from(JSON.stringify(display)));
  }

  credit(n) {
    if (this.open && n > 0) this.#conn.credit(this.channel, n);
  }

  /** Stops viewing. Without this the terminal would keep this viewer's size. */
  detach() {
    if (!this.open) return;
    this.#conn.send(this.channel, CLOSE);
    this.end("detached");
  }

  end(reason) {
    if (!this.open) return;
    this.open = false;
    this.#conn.forget(this.channel);
    this.emit("close", reason);
  }
}

function closeReason(payload) {
  try {
    const reason = JSON.parse(payload.toString());
    return typeof reason === "string" ? reason : reason?.reason ?? reason?.message ?? JSON.stringify(reason);
  } catch {
    return payload.toString() || "closed";
  }
}

/**
 * Emits "terminals" (the live list) whenever anything about a terminal changes, "event" for
 * each change as the core describes it, "down" when the core cannot be reached (it keeps
 * retrying), and "warning" for a failed refresh.
 */
export class Core extends EventEmitter {
  up = false;
  #conn = null;
  #viewers = new Set();
  #refreshTimer = null;
  #stopped = false;

  start() {
    const bin = findBin("hc");
    if (!bin) {
      this.emit("down", "hc (herdr-core) was not found on PATH or in ~/.local/bin");
      return;
    }
    const conn = (this.#conn = new Connection(bin));
    conn.on("close", (reason) => this.#lost(conn, reason));
    conn.ready
      .then(() => conn.request("events.subscribe", {}))
      .then(({ channel }) => {
        // Each change is followed by a fresh terminal.list, so the office's picture never
        // depends on having applied every event in order. The 15 s heartbeat doubles as a resync.
        conn.listen(channel, (kind, payload) => {
          if (kind !== DATA) return;
          conn.credit(channel, payload.length);
          let msg = null;
          try {
            msg = JSON.parse(payload.toString());
          } catch { /* not ours to understand */ }
          if (msg?.method === "event" && msg.params) this.emit("event", msg.params);
          this.#scheduleRefresh();
        });
        conn.credit(channel, WINDOW);
        return this.#refresh();
      })
      .catch((err) => this.#lost(conn, err.message));
  }

  stop() {
    this.#stopped = true;
    this.#conn?.end();
  }

  /** `timeout` in ms: sending text can wait a minute for a person to finish typing there. */
  request(method, params, timeout) {
    return this.#conn ? this.#conn.request(method, params, timeout) : Promise.reject(new Error("herdr-core is not connected"));
  }

  /**
   * Opens a live view of a terminal. A normal viewer takes the size lead (see notes/herdr.md, `terminal.attach`); with
   * `observe` it only watches: it can neither type nor change the size.
   */
  async attach(terminal, { cols, rows, display = {}, observe = false }) {
    const conn = this.#conn;
    if (!conn) throw new Error("herdr-core is not connected");
    const result = await conn.request("terminal.attach", {
      terminal, cols, rows, display, observe, history: observe ? 0 : HISTORY, resize_notifications: observe,
    });
    const viewer = new Viewer(conn, result);
    this.#viewers.add(viewer);
    viewer.once("close", () => this.#viewers.delete(viewer));
    return viewer;
  }

  #scheduleRefresh() {
    this.#refreshTimer ??= setTimeout(() => {
      this.#refreshTimer = null;
      this.#refresh();
    }, 40);
  }

  async #refresh() {
    try {
      const { terminals } = await this.request("terminal.list", {});
      this.up = true;
      this.emit("terminals", terminals);
    } catch (err) {
      this.emit("warning", err.message);
    }
  }

  #lost(conn, reason) {
    if (this.#conn !== conn) return; // already handled
    this.#conn = null;
    conn.end();
    this.up = false; // before the viewers hear of it, so that whoever they tell can already see the core is down
    for (const viewer of [...this.#viewers]) viewer.end("herdr-core connection lost");
    this.emit("down", reason);
    if (!this.#stopped) setTimeout(() => this.start(), 2000);
  }
}

/** What the office needs to know about one terminal. */
export function toAgent(t) {
  const labels = t.labels ?? {};
  const [space = "", tab = ""] = (labels.where ?? "").split(" / ");
  const status = t.status ?? null;
  let state = status?.state ?? null;
  // Herdr's rule (docs/labels.md): herdr.seen is the last turn a person looked at. An agent that
  // is not blocked, in error or working is "done" while its turn is ahead of it, else idle.
  // Without the label, the core's own word stands. A terminal with no status at all is not an
  // agent and keeps no state: Herdr labels every terminal it starts, plain shells included, and
  // a shell is neither idle nor finished.
  const seen = labels["herdr.seen"] === undefined ? null : Number(labels["herdr.seen"]);
  if (seen !== null && state !== null && state !== "blocked" && state !== "error" && state !== "working") state = (t.turn ?? 0) > seen ? "done" : "idle";
  const program = t.foreground?.name ?? null;
  return {
    id: t.address,
    agent: Boolean(t.reported),
    // Only Claude Code is a person in the office. `reported` is not enough: a shell keeps it
    // after a Claude Code that ran in it has gone, and then shows whatever runs there next.
    person: status?.app === "claude-code" || program === "claude",
    app: status?.app ?? null,
    program,
    title: t.title ?? "",
    name: t.name ?? null,
    cwd: t.foreground?.cwd ?? t.cwd ?? "",
    space: space || labels["herdr.space"] || "",
    spaceId: labels["herdr.space"] ?? null,
    tab,
    tabId: labels["herdr.tab"] ?? null,
    // A terminal on another machine is addressed as `machine/t7`.
    machine: t.address.includes("/") ? t.address.slice(0, t.address.indexOf("/")) : null,
    state,
    kind: status?.kind ?? null,
    msg: status?.msg ?? "",
    progress: status?.progress ?? null,
    since: t.status_ms ?? null,
    turn: t.turn ?? 0,
    seen,
    parent: t.parent ?? null,
    created: t.created_ms ?? null,
    cols: t.cols ?? null,
    rows: t.rows ?? null,
  };
}
