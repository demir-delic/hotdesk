#!/bin/bash
# The commit queue for work done in parallel (CLAUDE.md, "Working in parallel").
#
# Several subagents edit one tree and share its git index, so none of them runs git. A track
# that has built and checked one item of its brief hands over the files it changed, exactly as
# they are at that moment, and carries on working; the main session makes one commit of each
# entry. That is how a round's history comes out item by item while the tracks never wait.
#
#   tools/queue.sh snap <track> "<commit message>" <file>...   a track: queue one finished item
#   tools/queue.sh wait                                        returns when something is queued
#   tools/queue.sh list                                        the entries that wait, oldest first
#   tools/queue.sh show <entry>                                its message and what it changes
#   tools/queue.sh commit <entry>                              commit it, file it under done/
#
# The queue lives in $HOTDESK_QUEUE (default /tmp/hotdesk-queue): queue/ and done/.
#
# A snapshot is the whole file, so a track snaps only when its files hold no half-done work,
# and two tracks never own the same file. A file that no longer exists is recorded as deleted.
# `commit` puts the snapshot into the index only: the working tree keeps the track's newer
# work, which `git status` goes on showing as changed. It refuses when something else is
# staged, and when a .js or .mjs in the entry does not parse.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
base="${HOTDESK_QUEUE:-/tmp/hotdesk-queue}"
queue="$base/queue"
mkdir -p "$queue" "$base/done"
node="${NODE:-node}" # the Node on the PATH: the one .node-version names, if the PATH is set as CLAUDE.md says

cmd="${1:-}"
[ $# -gt 0 ] && shift

files_of() { (cd "$1/files" && find . -type f | sed 's|^\./||' | sort); }

# Puts an entry's snapshot into the index named by GIT_INDEX_FILE (the real one by default).
stage() {
  local entry="$1" rel sha mode
  while IFS= read -r rel; do
    sha=$(git -C "$root" hash-object -w "$entry/files/$rel")
    mode=100644; [ -x "$entry/files/$rel" ] && mode=100755
    git -C "$root" update-index --add --cacheinfo "$mode,$sha,$rel"
  done < <(files_of "$entry")
  if [ -f "$entry/deleted" ]; then
    while IFS= read -r rel; do git -C "$root" update-index --force-remove "$rel"; done < "$entry/deleted"
  fi
}

case "$cmd" in
  snap)
    [ $# -ge 3 ] || { echo "usage: queue.sh snap <track> \"<commit message>\" <file>..." >&2; exit 2; }
    track="$1"; message="$2"; shift 2
    name="$(date +%Y%m%d-%H%M%S)-$track-$$"
    dir="$queue/.tmp-$name"
    mkdir -p "$dir/files"
    for file in "$@"; do
      case "$file" in /*) abs="$file" ;; *) abs="$root/$file" ;; esac
      rel="${abs#"$root"/}"
      case "$rel" in /*|*..*) echo "not inside the project: $file" >&2; rm -rf "$dir"; exit 2 ;; esac
      if [ -f "$root/$rel" ]; then
        mkdir -p "$dir/files/$(dirname "$rel")"
        cp -p "$root/$rel" "$dir/files/$rel"
      else
        echo "$rel" >> "$dir/deleted"
      fi
    done
    printf '%s\n' "$message" > "$dir/message"
    mv "$dir" "$queue/$name" # an entry appears whole or not at all
    echo "queued for commit: $name"
    ;;
  wait)
    until [ -n "$(ls "$queue")" ]; do sleep 15; done
    ls "$queue"
    ;;
  list)
    ls "$queue"
    ;;
  show)
    entry="$queue/${1:?which entry}"
    cat "$entry/message"
    echo
    index="$(mktemp)"
    ( export GIT_INDEX_FILE="$index"; git -C "$root" read-tree HEAD; stage "$entry"; git -C "$root" diff --cached --stat; git -C "$root" diff --cached )
    rm -f "$index"
    ;;
  commit)
    entry="$queue/${1:?which entry}"
    [ -z "$(git -C "$root" diff --cached --name-only)" ] || { echo "something is staged already:" >&2; git -C "$root" diff --cached --name-only >&2; exit 1; }
    while IFS= read -r rel; do
      case "$rel" in *.js|*.mjs) "$node" --check "$entry/files/$rel" || { echo "does not parse: nothing was staged or committed" >&2; exit 1; } ;; esac
    done < <(files_of "$entry")
    stage "$entry"
    if [ -z "$(git -C "$root" diff --cached --name-only)" ]; then
      echo "nothing in it differs from HEAD: filed without a commit"
    else
      git -C "$root" commit -q -F "$entry/message"
      git -C "$root" log --oneline -1
    fi
    mv "$entry" "$base/done/"
    ;;
  *)
    sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
