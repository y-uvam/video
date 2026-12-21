#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COPY_MODE=0

if [[ "${1:-}" == "--copy" ]]; then
  COPY_MODE=1
  shift
fi

if [[ $# -lt 3 ]]; then
  cat <<'EOF'
Usage: scripts/cut.sh [--copy] <input_video> <start_time> <end_time> [output_file]

Examples:
  scripts/cut.sh "raw videos/clip.mp4" 00:00:05 00:00:25
  scripts/cut.sh "raw videos/clip.mp4" 12.5 34.0 "export/intro.mp4"
  scripts/cut.sh --copy "raw videos/clip.mp4" 00:01:00 00:02:00 "export/fast.mp4"

Notes:
  - Default mode re-encodes (H.264 + AAC) for frame-accurate cuts.
  - --copy performs a fast lossless stream copy (cuts snap to nearest keyframe).
  - If [output_file] is omitted, writes to export/<name>_cut.<ext>.
EOF
  exit 1
fi

INPUT="$1"
START="$2"
END="$3"

if [[ $# -ge 4 ]]; then
  OUTPUT="$4"
else
  BASENAME="$(basename "$INPUT")"
  NAME="${BASENAME%.*}"
  EXT="${BASENAME##*.}"
  OUTPUT="${ROOT_DIR}/export/${NAME}_cut.${EXT}"
fi

mkdir -p "$(dirname "$OUTPUT")"

if [[ "$COPY_MODE" -eq 1 ]]; then
  ffmpeg -y -ss "$START" -to "$END" -i "$INPUT" -c copy "$OUTPUT"
else
  ffmpeg -y -ss "$START" -to "$END" -i "$INPUT" \
    -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p \
    -c:a aac -b:a 192k \
    -movflags +faststart \
    "$OUTPUT"
fi

echo "Saved cut to: $OUTPUT"
