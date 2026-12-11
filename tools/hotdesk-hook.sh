#!/bin/sh
# Claude Code hook -> Hotdesk.
#
# Claude Code runs this as a hook command with the event as JSON on stdin. It passes the event
# on to Hotdesk's local server (server/features/hook.js), together with the Herdr terminal
# this Claude Code runs in, so the office can show the tool in use, the sub-agents at work and
# how full the context window is.
#
# It must never get in Claude Code's way: it prints nothing, always exits 0, gives up after a
# second and a half, and when Hotdesk is not running the connection is refused at once.
# It talks to 127.0.0.1 only (never through a proxy); the port is HOTDESK_PORT, else 4477.
#
# Wiring it up is a "hooks" entry in a Claude Code settings file; see notes/server.md, "Wiring the hook".

# Not in a Herdr terminal, or no curl: nothing to tell. The event is still read to its end, so
# Claude Code never writes into a closed pipe.
if [ -z "$HC_TERMINAL_ID" ] || ! command -v curl >/dev/null 2>&1; then
  cat >/dev/null 2>&1
  exit 0
fi

curl -q --silent --output /dev/null --noproxy '*' --max-time 1.5 --connect-timeout 0.5 \
  --header "Content-Type: application/json" --header "Expect:" \
  --header "X-Herdr-Terminal: $HC_TERMINAL_ID" \
  --data-binary @- "http://127.0.0.1:${HOTDESK_PORT:-4477}/api/hook" >/dev/null 2>&1

exit 0
