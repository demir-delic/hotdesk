// Live terminals for the page: a WebSocket per open terminal, relaying one herdr-core attach
// channel both ways. The page holds the terminal engine; nothing is interpreted here.
//
//   page -> server   text    {"t":"attach","cols":C,"rows":R,"display":{bg,fg,cursor,cell},"observe":false}   first
//                            {"t":"resize","cols":C,"rows":R}   {"t":"focus","on":true}   {"t":"facts","display":{…}}
//                    binary  0x00 + bytes   a person's input (keys, paste, mouse reports)
//                            0x01 + bytes   the page's terminal engine answering a query by itself
//   server -> page   binary  the program's bytes, starting with a paint of the current screen
//                    text    {"t":"open","cols":C,"rows":R,"option":"on"|"off"|"left"|"right","clipboard":true}
//                            {"t":"size","cols":C,"rows":R}
//                            {"t":"closed","reason":"…"}      {"t":"error","message":"…"}
//   After "closed" or "error" the page stops. A socket that closes without either (the server
//   restarting, or the server having lost herdr-core) makes the page try again.
//
// "option" and "clipboard" in "open" are how Herdr would treat this terminal on this Mac right
// now: what the Option key does, and whether programs may write the clipboard. See herdrWays().
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";

const PATH = "/ws/term";
// Closing the socket with this code and no "closed" or "error" before it means "not now":
// the page keeps the card open and tries again (1013 is WebSocket's "try again later").
const AGAIN = 1013;
const cells = (n) => Number.isInteger(n) && n >= 2 && n <= 1000;
const colour = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);

/** Only what the core's `display` takes: default colours and the cell size in pixels. */
function displayOf(d) {
  if (!d || typeof d !== "object") return {};
  const cell = Array.isArray(d.cell) && d.cell.length === 2 && d.cell.every((n) => Number.isInteger(n) && n > 0 && n < 500) ? d.cell : undefined;
  return { bg: colour(d.bg), fg: colour(d.fg), cursor: colour(d.cursor), cell };
}

// The layouts on which Herdr takes Option for Alt when nothing is set (gpui-macos, events.rs);
// on every other layout Option types that layout's characters (ö, @, €).
const ALT_LAYOUTS = new Set(["US", "USInternational", "ABC", "ABC-India"].map((name) => `com.apple.keylayout.${name}`));

/**
 * Two things Herdr decides for a terminal that the page cannot find out by itself.
 *
 *   option     what Option does: `option_as_alt` in Herdr's settings.json ("on", "off", "left",
 *              "right"), and when that is absent or "auto", by the keyboard layout in use (a
 *              browser cannot see the layout). "off" when it cannot be found out, as in Herdr.
 *   clipboard  whether a program may put text on the clipboard: `clipboard_write`, true unless set to false.
 */
export async function herdrWays() {
  const home = process.env.HERDR_APP_HOME || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "herdr-app");
  let settings = {};
  try {
    settings = JSON.parse(await readFile(join(home, "settings.json"), "utf8")) ?? {};
  } catch { /* no settings, or not valid: Herdr's defaults apply */ }
  const clipboard = settings.clipboard_write !== false;
  if (["on", "off", "left", "right"].includes(settings.option_as_alt)) return { option: settings.option_as_alt, clipboard };
  if (process.platform !== "darwin") return { option: "off", clipboard };
  const layout = await new Promise((done) => {
    execFile("/usr/bin/defaults", ["read", "com.apple.HIToolbox", "AppleCurrentKeyboardLayoutInputSourceID"], { timeout: 2000 }, (err, out) => done(err ? "" : out.trim()));
  });
  return { option: ALT_LAYOUTS.has(layout) ? "on" : "off", clipboard };
}

/**
 * @param server the http server
 * @param core   something with attach(id, { cols, rows, display, observe }) and "event" events
 * @param allowed (req) => whether this upgrade comes from Hotdesk's own page
 * @param known  (id) => whether that terminal exists
 */
export function serveTerminals(server, { core, allowed, known }) {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 16 << 20 });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url, "http://office");
    if (url.pathname !== PATH || !allowed(req)) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => relay(ws, url.searchParams.get("id")));
  });

  function relay(ws, id) {
    let viewer = null;
    let attaching = false;
    const say = (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
    const fail = (message) => { say({ t: "error", message }); ws.close(1011); };
    if (!known(id)) return fail("no such terminal");

    // A normal viewer is not told when another viewer takes the size lead; the event stream says so.
    const onEvent = (ev) => {
      if (viewer && ev.terminal === id && ev.type === "size" && ev.data) say({ t: "size", cols: ev.data.cols, rows: ev.data.rows });
    };
    core.on("event", onEvent);

    async function attach(msg) {
      if (viewer || attaching) return;
      if (!cells(msg.cols) || !cells(msg.rows)) return fail("attach needs cols and rows");
      attaching = true;
      const ways = herdrWays().catch(() => ({ option: "off", clipboard: true })); // found out while the core answers
      let v;
      try {
        v = await core.attach(id, { cols: msg.cols, rows: msg.rows, display: displayOf(msg.display), observe: msg.observe === true });
      } catch (err) {
        if (core.up === false) return ws.close(AGAIN); // the core is away, not the terminal
        return fail(err.message);
      }
      if (ws.readyState !== ws.OPEN) return v.detach(); // the page left while the core was answering
      viewer = v;
      v.on("data", (bytes) => {
        // Credit goes back to the core only once the bytes have left for the page, so a page
        // that cannot keep up slows the stream down at its source.
        ws.send(bytes, { binary: true }, (err) => { if (!err) v.credit(bytes.length); });
      });
      v.on("resize", (cols, rows) => say({ t: "size", cols, rows }));
      v.on("close", (reason) => {
        // Looked at a tick later: a server that loses the core ends its viewers before it says it is down.
        process.nextTick(() => {
          // The core is away (restarting, say), and the terminal itself may be fine.
          if (core.up === false) return ws.close(AGAIN);
          say({ t: "closed", reason });
          ws.close(1000);
        });
      });
      // Nothing of the program is passed on before "open": the page sets its size by it.
      const opened = { t: "open", cols: v.cols ?? msg.cols, rows: v.rows ?? msg.rows, ...(await ways) };
      if (ws.readyState !== ws.OPEN || !v.open) return;
      say(opened);
      v.start();
    }

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        if (!viewer || data.length < 2) return;
        if (data[0] === 0) viewer.write(data.subarray(1));
        else if (data[0] === 1) viewer.auto(data.subarray(1));
        return;
      }
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.t === "attach") attach(msg);
      else if (!viewer) return;
      else if (msg.t === "resize" && cells(msg.cols) && cells(msg.rows)) viewer.resize(msg.cols, msg.rows);
      else if (msg.t === "focus") viewer.focus(msg.on === true);
      else if (msg.t === "facts") viewer.facts(displayOf(msg.display));
    });
    ws.on("error", () => {});
    ws.on("close", () => {
      core.off("event", onEvent);
      viewer?.detach(); // or the terminal would keep the office's size
    });
  }

  return {
    /** Closes every open terminal view (the server is going down). */
    close() {
      for (const ws of wss.clients) ws.terminate();
    },
  };
}
