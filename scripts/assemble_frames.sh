#!/usr/bin/env bash
# Assemble an anime-painted episode from frame sequences (ffmpeg only).
# Usage: ./scripts/assemble_frames.sh <episode-name>
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec python3 "${ROOT_DIR}/scripts/assemble_frames.py" "$@"
