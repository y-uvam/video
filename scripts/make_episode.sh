#!/usr/bin/env bash
# One-command episode pipeline: QC -> voice -> render -> contact sheet -> verify -> publish copy.
# Usage: ./scripts/make_episode.sh <episode-name> [--renderer auto|canvas|hyperframes] [--fps 30] [--skip-voice]
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
exec python3 "${ROOT_DIR}/scripts/make_episode.py" "$@"
