# Video Engine

> **Making cartoon episodes? Start here:** `AGENTS.md` (master rules),
> `CARTOON_PIPELINE.md` (3 routes: video model / image keyframes / code rigs,
> plus the paste-ready Antigravity prompt), and
> `skills/cartoon-episode/SKILL.md` (step-by-step skill + prompt templates).
> New episode in two commands:
> `./scripts/new_episode.sh <name> [kids|mythology|dark-reel]` then edit
> `episode.json`, then `./scripts/make_episode.sh <name>` — QC gate → Hindi
> voice → render 1080×1920 + 720×1280 → contact sheet → verify → publish copy.
> QC rejects slideshows and enforces shot variety, transitions, expression
> match and loudness, so every episode ships at the same quality bar.

Local, open-source video production stack set up with:

- **HyperFrames** (`node_modules/.bin/hyperframes`) — HTML/CSS/GSAP animations → MP4/WebM
- **FFmpeg** (`ffmpeg` via Homebrew) — frame-accurate cuts, encoding, muxing
- **Whisper** (`.venv/bin/whisper`) — speech-to-text captions (`.srt`, `.vtt`, `.txt`, `.json`, `.tsv`)
- **Edge TTS** (`.venv/bin/edge-tts`) — neural voice-over + matching `.srt` subtitles

## Setup (Fresh Machine)

Prerequisites: **Node.js 22+**, **FFmpeg** (`brew install ffmpeg`), **Python 3.11+**, and optionally **`uv`**.

```bash
git clone https://github.com/y-uvam/video.git
cd video
./setup.sh
```

## Folder Layout

| Folder | Purpose |
| --- | --- |
| `raw videos/` | Source footage |
| `style reference/` | Visual/pacing references |
| `audio/` | Generated voice-overs (Edge TTS) and audio assets |
| `captions/` | Whisper transcripts and subtitle files |
| `animations/` | HyperFrames compositions (`starter/` ready to go) |
| `export/` | Final cut clips and rendered videos |
| `scripts/` | Convenience wrappers for all four tools |
| `.venv/` | Isolated Python environment (`openai-whisper`, `edge-tts`) |

## Quick Commands

### 1. Animations (HyperFrames)
```bash
# Preview the starter composition in the browser
./scripts/animate.sh preview starter

# Run lint, runtime validation, and layout inspection
./scripts/animate.sh check starter

# Render starter to export/starter.mp4
./scripts/animate.sh render starter

# Scaffold a new composition in animations/my-intro
./scripts/animate.sh init my-intro
```

### 2. Cuts (FFmpeg)
```bash
# Frame-accurate cut (H.264 + AAC) -> export/clip_cut.mp4
./scripts/cut.sh "raw videos/clip.mp4" 00:00:05 00:00:25

# Custom output path
./scripts/cut.sh "raw videos/clip.mp4" 12.5 34.0 "export/intro.mp4"

# Fast lossless cut (snaps to nearest keyframe)
./scripts/cut.sh --copy "raw videos/clip.mp4" 00:01:00 00:02:00 "export/fast.mp4"
```

### 3. Captions (Whisper)
```bash
# Transcribe with default 'base' model + word timestamps -> captions/
./scripts/caption.sh "raw videos/clip.mp4"

# Specify model and language
./scripts/caption.sh "audio/voiceover.mp3" small en
```

### 4. Voice-Over (Edge TTS)
```bash
# Generate MP3 + SRT from text -> audio/voiceover.mp3
./scripts/voiceover.sh "Welcome to the video."

# Generate from a script file with a specific voice and speed
./scripts/voiceover.sh script.txt "audio/intro.mp3" en-US-AndrewNeural "+5%"

# List available voices (optionally filtered)
./scripts/voiceover.sh --list-voices en-
```

## Optional: HyperFrames AI Skills
To add HyperFrames authoring skills to your coding agents later:
```bash
npx hyperframes skills update
```
