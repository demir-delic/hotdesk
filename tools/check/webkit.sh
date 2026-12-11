#!/bin/bash
# A still of one spot of the office in the system's WebKit (Safari's engine), the way look.mjs
# takes one in Chrome:
#
#   tools/check/webkit.sh <out.png> <place> <planX> <planY> [distance m] [azimuth°] [polar°] [style] [query]
#
#   "" for <place> is the place Hotdesk opens in.
#
#   HOTDESK_PORT   the demo server to look at (default 4478)
#   SETTLE, AFTER seconds to wait for the office at most (40) and after the camera is placed (3)
#   READY, CANVAS for a page that is not the office: when it is there, and how its picture is had
#                 (webkit.swift says what each is; the camera is then not placed, so give the page's
#                 whole address as URL, e.g. URL=http://127.0.0.1:4478/lineup.html)
#
# Ends with status 3, and says so, if the office never came up, and with 4 if its canvas could
# not be read: the still is then the bare page.
#
# The still is the 3D canvas alone, 2880 x 1800. The tool is built from webkit.swift into /tmp
# the first time and whenever the source is newer; it needs the Swift that comes with Xcode's
# command line tools and opens no window on a screen.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
tool=/tmp/hotdesk-webkit-still
if [ ! -x "$tool" ] || [ "$here/webkit.swift" -nt "$tool" ]; then
  swiftc -O -o "$tool" "$here/webkit.swift" 2>/dev/null || { echo "could not build $here/webkit.swift (is swiftc there?)" >&2; exit 2; }
fi
out=${1:?usage: webkit.sh <out.png> <place> <planX> <planY> [distance] [azimuth] [polar] [style] [query]}
place=${2:-}; x=${3:-0}; y=${4:-0}; d=${5:-20}; az=${6:-20}; po=${7:-45}; art=${8:-lit}; query=${9:-time=11:00&weather=clear}
look="(() => { const o = window.hotdesk, a = $az * Math.PI / 180, p = $po * Math.PI / 180, d = $d, at = o.office.at($x, $y); if (o.following) o.follow(); o.controls.target.set(at.x, 0, at.z); o.camera.position.set(at.x + d * Math.sin(p) * Math.sin(a), d * Math.cos(p), at.z + d * Math.sin(p) * Math.cos(a)); o.controls.update(); return 'looking'; })()"
if [ -n "$URL" ]; then look=""; fi # another page than the office: it has no camera of the office's to place
"$tool" "${URL:-http://127.0.0.1:${HOTDESK_PORT:-4478}/?place=$place&$query&art=$art}" "$out" "${SETTLE:-40}" "$look" "${AFTER:-3}" > "$tool.said" || status=$?
grep -v "^script: looking" "$tool.said" || true
exit ${status:-0}
