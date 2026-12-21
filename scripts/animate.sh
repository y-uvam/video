#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
HF_BIN="${ROOT_DIR}/node_modules/.bin/hyperframes"

if [[ ! -x "$HF_BIN" ]]; then
  echo "Error: hyperframes not found at $HF_BIN" >&2
  exit 1
fi

if [[ $# -lt 1 ]]; then
  cat <<'EOF'
Usage: scripts/animate.sh <command> [project_dir=animations/starter] [extra args...]

Commands:
  init <name> [args...]     Scaffold a new HyperFrames project inside animations/<name>
  preview [project]         Start live preview Studio for a project
  check [project]           Lint + runtime validate + layout inspect a project
  render [project] [out]    Render a project to MP4 (default: export/<project>.mp4)
  doctor                    Run HyperFrames system check
  <any other command>       Passed straight to hyperframes CLI
EOF
  exit 1
fi

CMD="$1"
shift

case "$CMD" in
  init)
    NAME="${1:-my-video}"
    shift || true
    cd "${ROOT_DIR}/animations"
    "$HF_BIN" init "$NAME" --non-interactive --skip-skills "$@"
    ;;
  preview|check)
    PROJECT="${1:-starter}"
    shift || true
    if [[ -d "${ROOT_DIR}/animations/${PROJECT}" ]]; then
      cd "${ROOT_DIR}/animations/${PROJECT}"
    else
      cd "$PROJECT"
    fi
    "$HF_BIN" "$CMD" "$@"
    ;;
  render)
    PROJECT="${1:-starter}"
    if [[ $# -ge 1 ]]; then shift; fi
    if [[ -d "${ROOT_DIR}/animations/${PROJECT}" ]]; then
      PROJ_DIR="${ROOT_DIR}/animations/${PROJECT}"
      PROJ_NAME="$(basename "$PROJECT")"
    else
      PROJ_DIR="$PROJECT"
      PROJ_NAME="$(basename "$PROJECT")"
    fi
    if [[ $# -ge 1 && "$1" != -* ]]; then
      OUT="$1"
      shift
    else
      OUT="${ROOT_DIR}/export/${PROJ_NAME}.mp4"
    fi
    mkdir -p "$(dirname "$OUT")"
    cd "$PROJ_DIR"
    "$HF_BIN" render -o "$OUT" "$@"
    echo "Saved animation to: $OUT"
    ;;
  *)
    cd "$ROOT_DIR"
    "$HF_BIN" "$CMD" "$@"
    ;;
esac
