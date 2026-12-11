// What hotdesk-hook.mjs and hotdesk-statusline.mjs share: handing one piece of JSON from Claude
// Code to Hotdesk's server, without ever being in the way.
import { request } from "node:http";

/**
 * Posts `body` (JSON as Claude Code wrote it) to Hotdesk's /api/hook, as coming from the
 * Herdr terminal this process runs in. Resolves when Hotdesk has answered, has refused the
 * connection (it is not running) or `wait` milliseconds are over; never rejects, never prints.
 * Outside a Herdr terminal there is nothing to tell, and nothing is sent.
 */
export function tell(body, wait) {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal || !body.length) return Promise.resolve();
  return new Promise((done) => {
    const req = request({
      host: "127.0.0.1", port: Number(process.env.HOTDESK_PORT) || 4477, path: "/api/hook", method: "POST",
      headers: { "content-type": "application/json", "content-length": body.length, "x-herdr-terminal": terminal },
      timeout: Math.min(500, wait), // for the connection: a Hotdesk that is there answers in a millisecond
    }, (res) => { res.resume(); res.on("end", done); res.on("error", done); });
    const over = setTimeout(() => { req.destroy(); done(); }, wait);
    over.unref?.();
    req.on("timeout", () => { req.destroy(); done(); });
    req.on("error", done);
    req.end(body);
  });
}
