#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EDGE_TTS_BIN="${ROOT_DIR}/.venv/bin/edge-tts"

if [[ ! -x "$EDGE_TTS_BIN" ]]; then
  echo "Error: edge-tts not found at $EDGE_TTS_BIN" >&2
  exit 1
fi

if [[ "${1:-}" == "--list-voices" ]]; then
  shift
  if [[ $# -ge 1 ]]; then
    "$EDGE_TTS_BIN" --list-voices | grep -i "$1"
  else
    "$EDGE_TTS_BIN" --list-voices
  fi
  exit 0
fi

if [[ $# -lt 1 ]]; then
  cat <<'EOF'
Usage:
  scripts/voiceover.sh <text_or_file> [output.mp3] [voice=en-US-AriaNeural] [rate=+0%]
  scripts/voiceover.sh --list-voices [filter]

Examples:
  scripts/voiceover.sh "Welcome to the video."
  scripts/voiceover.sh script.txt "audio/intro.mp3" en-US-AndrewNeural "+5%"
  scripts/voiceover.sh --list-voices en-IN

Also generates a matching .srt subtitle file next to the MP3.
EOF
  exit 1
fi

TEXT_OR_FILE="$1"
OUTPUT="${2:-${ROOT_DIR}/audio/voiceover.mp3}"
VOICE="${3:-en-US-AriaNeural}"
RATE="${4:-+0%}"

mkdir -p "$(dirname "$OUTPUT")"
SUBTITLE_OUT="${OUTPUT%.*}.srt"

if [[ -f "$TEXT_OR_FILE" ]]; then
  "$EDGE_TTS_BIN" --file "$TEXT_OR_FILE" --voice "$VOICE" --rate "$RATE" \
    --write-media "$OUTPUT" --write-subtitles "$SUBTITLE_OUT"
else
  "$EDGE_TTS_BIN" --text "$TEXT_OR_FILE" --voice "$VOICE" --rate "$RATE" \
    --write-media "$OUTPUT" --write-subtitles "$SUBTITLE_OUT"
fi

echo "Saved voice-over to: $OUTPUT"
echo "Saved subtitles to:  $SUBTITLE_OUT"
