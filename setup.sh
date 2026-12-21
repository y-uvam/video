#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "=== Setting up Video Engine ==="

# 1. Check FFmpeg
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg not found. Install it first (macOS: brew install ffmpeg)" >&2
  exit 1
fi
echo "OK: $(ffmpeg -version | head -n 1)"

# 2. Check Node.js & install HyperFrames
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ is required. Install it from https://nodejs.org" >&2
  exit 1
fi
echo "OK: Node $(node -v)"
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

# 4. Ensure headless Chrome is cached for HyperFrames rendering
./node_modules/.bin/hyperframes browser ensure

# 5. Ensure working directories exist
mkdir -p "raw videos" "style reference" audio captions export animations
chmod +x scripts/*.sh setup.sh

echo ""
echo "=== Video Engine ready! ==="
echo "Run ./scripts/animate.sh doctor to verify everything."
