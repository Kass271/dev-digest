#!/usr/bin/env bash
# Convert <outDir>/raw.webm into a NEW VERSION of the demo:
#   <destDir>/v<N>/demo.mp4 + demo.gif, and <destDir>/LATEST = "v<N>".
# Usage: to-media.sh <outDir> <destDir>   (outDir relative to the skill, destDir to the repo)
#
# Versioning: N = highest existing v<N> + 1. A legacy unversioned
# <destDir>/demo.mp4 counts as v1 (left in place: old PR links point at it).
# Override with DEMO_VERSION=<N> to re-encode an existing version.
# The GIF is re-encoded with lower fps/width until it is <= GIF_MAX_MB (default 8).
set -euo pipefail
SKILL="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(git -C "$SKILL" rev-parse --show-toplevel)"
case "$1" in /*) SRC="$1" ;; *) SRC="$SKILL/$1" ;; esac
case "$2" in /*) DEST="$2" ;; *) DEST="$ROOT/$2" ;; esac
[ -f "$SRC/raw.webm" ] || { echo "no recording: $SRC/raw.webm" >&2; exit 1; }
mkdir -p "$DEST"

next_version() {
  local max=0 d n
  [ -f "$DEST/demo.mp4" ] && max=1            # legacy unversioned demo = v1
  for d in "$DEST"/v[0-9]*; do
    [ -d "$d" ] || continue
    n="${d##*/v}"
    [[ "$n" =~ ^[0-9]+$ ]] && [ "$n" -gt "$max" ] && max="$n"
  done
  echo $((max + 1))
}

N="${DEMO_VERSION:-$(next_version)}"
OUT="$DEST/v$N"
mkdir -p "$OUT"

ffmpeg -y -loglevel error -i "$SRC/raw.webm" -c:v libx264 -pix_fmt yuv420p -crf 28 -movflags +faststart "$OUT/demo.mp4"

GIF_MAX_BYTES=$(( ${GIF_MAX_MB:-8} * 1024 * 1024 ))
for spec in "8 960 96" "6 900 80" "4 800 64" "3 760 64" "2 700 48"; do
  set -- $spec
  ffmpeg -y -loglevel error -i "$SRC/raw.webm" \
    -vf "fps=$1,scale=$2:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=$3:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle" \
    "$OUT/demo.gif"
  size=$(wc -c < "$OUT/demo.gif" | tr -d ' ')
  [ "$size" -le "$GIF_MAX_BYTES" ] && break
done

echo "v$N" > "$DEST/LATEST"
echo "version: v$N"
ls -lh "$OUT"/demo.mp4 "$OUT"/demo.gif
