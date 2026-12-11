#!/bin/bash
# Rebuilds web/term/ghostty-vt.wasm: the terminal engine of the Herdr app (libghostty-vt, the
# Ghostty source vendored in Herdr), compiled for the browser. Takes about a minute.
#
#   HERDR_APP=<your clone of herdr-app> tools/build_vt.sh
#   ZIG=<path to zig 0.16> …          when `zig` on the PATH is not that one
#
# web/term/engine.js reads struct layouts and enum values from the module itself, so a build
# from a newer Ghostty usually needs no change there. If a function it calls has gone or
# changed its arguments, engine.js is the one file to fix.
set -euo pipefail

HERDR_APP="${HERDR_APP:?say where your clone of herdr-app is: HERDR_APP=<path> tools/build_vt.sh}"
ZIG="${ZIG:-zig}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$HERDR_APP/vendor/ghostty"
WORK="${TMPDIR:-/tmp}/hotdesk-build-vt"

[ -d "$SRC" ] || { echo "No Ghostty source at $SRC (set HERDR_APP)." >&2; exit 1; }
command -v "$ZIG" >/dev/null || { echo "No Zig at $ZIG (set ZIG; Ghostty 1.3 needs Zig 0.16)." >&2; exit 1; }

mkdir -p "$WORK"
(cd "$SRC" && "$ZIG" build -Demit-lib-vt -Dtarget=wasm32-freestanding -Doptimize=ReleaseSmall \
  --prefix "$WORK/out" --cache-dir "$WORK/cache")

cp "$WORK/out/bin/ghostty-vt.wasm" "$HERE/web/term/ghostty-vt.wasm"
ls -l "$HERE/web/term/ghostty-vt.wasm"
