#!/bin/sh
# Claude Code status line -> Hotdesk, and then on to the status line that was there before.
#
# Beside tools/hotdesk-hook.sh. Claude Code tells only its status line command what a session
# has cost so far, how much of the account's limits is used and how large the context window
# really is. With this in front of the existing status line command, Hotdesk is told too
# (server/features/hook.js): what each person has cost and the day's bill come from here and
# from nowhere else, and `context` is exact where Hotdesk otherwise works the window out
# from the model's name.
#
#   "statusLine": { "type": "command", "command": "/path/to/tools/hotdesk-statusline.sh <the command that drew your status line before>" }
#
# Everything after the script's name is the command that draws the status line; it gets the
# same input and its output is passed through untouched. With nothing after it, no status line
# is drawn. Hotdesk is told in the background and never waited for: 127.0.0.1 only (never
# through a proxy), port HOTDESK_PORT, else 4477; silent when Hotdesk is not running.

input=$(cat)

if [ -n "$HC_TERMINAL_ID" ] && command -v curl >/dev/null 2>&1; then
  printf '%s' "$input" | curl -q --silent --output /dev/null --noproxy '*' --max-time 1.5 --connect-timeout 0.5 \
    --header "Content-Type: application/json" --header "Expect:" \
    --header "X-Herdr-Terminal: $HC_TERMINAL_ID" \
    --data-binary @- "http://127.0.0.1:${HOTDESK_PORT:-4477}/api/hook" >/dev/null 2>&1 &
fi

[ "$#" -gt 0 ] || exit 0
printf '%s' "$input" | "$@"
