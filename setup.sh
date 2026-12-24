#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "=== Setting up Video Engine ==="

# 1. Check FFmpeg
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "FFmpeg/ffprobe not found. Install first (macOS: brew install ffmpeg | Ubuntu: sudo apt install ffmpeg)" >&2
  exit 1
fi
echo "OK: $(ffmpeg -version | head -n 1)"

# 2. Check Node.js & install HyperFrames
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ is required. Install it from https://nodejs.org" >&2
  exit 1
fi
echo "OK: Node $(node -v)"
# Installs HyperFrames + @napi-rs/canvas (deterministic render fallback, no Chrome needed)
npm install

# 3. Create Python virtual environment & install Whisper + Edge TTS + NumPy
if command -v uv >/dev/null 2>&1; then
  uv venv .venv --python 3.11
  uv pip install --python .venv/bin/python -r requirements.txt
else
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r requirements.txt
fi

# 4. Ensure headless Chrome is cached for HyperFrames rendering (optional:
#    scripts/make_episode.sh falls back to canvas rendering without it)
./node_modules/.bin/hyperframes browser ensure || echo "WARN: HyperFrames browser unavailable; canvas render fallback will be used."
# Devanagari font for Hindi subtitles in canvas renders
if ! fc-list 2>/dev/null | grep -qi devanagari; then
  echo "WARN: Noto Sans Devanagari font not found. Install: macOS: brew install --cask font-noto-sans-devanagari | Ubuntu: sudo apt install fonts-noto-core"
fi

# 5. Ensure working directories exist
mkdir -p "raw videos" "style reference" audio captions export animations
chmod +x scripts/*.sh setup.sh

echo ""
echo "=== Video Engine ready! ==="
echo "Make an episode in one command:"
echo "  ./scripts/new_episode.sh my-episode mythology   # or kids / dark-reel"
echo "  ./scripts/make_episode.sh my-episode            # QC -> voice -> render -> verify"
