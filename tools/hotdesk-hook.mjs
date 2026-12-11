#!/usr/bin/env node
// Claude Code hook -> Hotdesk. The same as hotdesk-hook.sh, for wherever there is no `sh`
// and no `curl` (Windows): `npm run setup` wires this one.
//
// Claude Code runs it as a hook command with the event as JSON on stdin. It passes the event on
// to Hotdesk's local server (server/features/hook.js), together with the Herdr terminal this
// Claude Code runs in, so the office can show the tool in use, the sub-agents at work and how
// full the context window is.
//
// It must never get in Claude Code's way: it prints nothing, always exits 0, gives up after a
// second and a half, and when Hotdesk is not running the connection is refused at once. It
// talks to 127.0.0.1 only (node:http uses no proxy); the port is HOTDESK_PORT, else 4477.
import { tell } from "./hotdesk-tell.mjs";

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("error", () => process.exit(0));
// The event is read to its end even when there is nobody to tell, so Claude Code never writes
// into a closed pipe.
process.stdin.on("end", () => tell(Buffer.concat(chunks), 1500).then(() => process.exit(0)));
