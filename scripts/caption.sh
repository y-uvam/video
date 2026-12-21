#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WHISPER_BIN="${ROOT_DIR}/.venv/bin/whisper"

if [[ ! -x "$WHISPER_BIN" ]]; then
  echo "Error: Whisper not found at $WHISPER_BIN" >&2
  exit 1
fi

if [[ $# -lt 1 ]]; then
  cat <<'EOF'
Usage: scripts/caption.sh <input_audio_or_video> [model=base] [language] [output_dir=captions]

Examples:
  scripts/caption.sh "raw videos/clip.mp4"
  scripts/caption.sh "audio/voiceover.mp3" small en
  scripts/caption.sh "export/final.mp4" medium "" "export"

Outputs .srt, .vtt, and .txt files into captions/ by default.
EOF
  exit 1
fi

INPUT="$1"
MODEL="${2:-base}"
LANGUAGE="${3:-}"
OUTPUT_DIR="${4:-${ROOT_DIR}/captions}"

mkdir -p "$OUTPUT_DIR"

ARGS=(
  "$INPUT"
  --model "$MODEL"
  --output_dir "$OUTPUT_DIR"
  --output_format all
  --word_timestamps True
)

if [[ -n "$LANGUAGE" ]]; then
  ARGS+=(--language "$LANGUAGE")
fi

"$WHISPER_BIN" "${ARGS[@]}"
echo "Saved captions to: $OUTPUT_DIR"
