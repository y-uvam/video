#!/usr/bin/env python3
"""One-command cartoon episode pipeline — best optimised video every time.

Usage:
    ./scripts/make_episode.sh <episode-name> [--renderer auto|canvas|hyperframes]
                                             [--fps 30] [--skip-voice]
    python3 scripts/make_episode.py animations/<episode> [options]

Steps (fail loudly, with the next step, if a tool is missing):
  1. QC gate        scripts/qc_episode.py — slideshow/quality rules, must PASS
  2. Voice          scripts/build_voice.py — Hindi cast, emotion rate/pitch,
                    ducked music, SFX hooks, ~-16 LUFS (skip with --skip-voice
                    when soundtrack.wav already exists)
  3. Render         HyperFrames if available+working, else deterministic
                    @napi-rs/canvas frame pipe (scripts/render_canvas.mjs)
                    -> export/<name>.mp4 (1080x1920) + export/<name>-720x1280.mp4
  4. Contact sheet  export/<name>-contact-sheet.png (inspect before publish!)
  5. Verify         ffprobe (size/fps/duration/audio) + loudness + QC --audio
  6. Publish copy   export/<name>-publish.md (title, caption, Part, pinned comment)
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def die(msg, nxt):
    print(f"\nERROR: {msg}\nNext step: {nxt}", file=sys.stderr)
    sys.exit(2)


def run(cmd, timeout=None, check=True, **kw):
    print("  $", " ".join(str(c) for c in cmd))
    r = subprocess.run([str(c) for c in cmd], timeout=timeout, **kw)
    if check and r.returncode != 0:
        die(f"command failed ({r.returncode}): {' '.join(str(c) for c in cmd)}",
            "fix the error above, then re-run ./scripts/make_episode.sh <episode>")
    return r


def pick_python(explicit):
    if explicit:
        return explicit
    venv = ROOT / ".venv/bin/python"
    return str(venv) if venv.exists() else sys.executable


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("episode", help="episode name (animations/<name>) or path")
    ap.add_argument("--renderer", choices=["auto", "canvas", "hyperframes"], default="auto")
    ap.add_argument("--fps", type=int, default=None, help="default: episode.json fps or 30 (smooth default)")
    ap.add_argument("--skip-voice", action="store_true", help="reuse existing soundtrack.wav")
    ap.add_argument("--python", default=None, help="python with numpy+edge-tts (default .venv)")
    ap.add_argument("--out-dir", default=str(ROOT / "export"))
    a = ap.parse_args()

    ep = Path(a.episode)
    ep_dir = ep if ep.is_dir() else ROOT / "animations" / a.episode
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        die(f"episode not found: {ep_dir}",
            "./scripts/new_episode.sh <name> [kids|mythology|dark-reel], edit episode.json, re-run")
    name = ep_dir.name
    cfg = json.loads(ep_json.read_text(encoding="utf-8"))
    out_dir = Path(a.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for tool in ("ffmpeg", "ffprobe", "node"):
        if not shutil.which(tool):
            die(f"{tool} not found on PATH",
                "install Node 22+ and FFmpeg, then run ./setup.sh")
    py = pick_python(a.python)

    print(f"== [1/6] QC gate: {name} ==")
    run([sys.executable, ROOT / "scripts/qc_episode.py", ep_json])

    print(f"== [2/6] Voice + music + SFX ==")
    soundtrack = ep_dir / "soundtrack.wav"
    if a.skip_voice and soundtrack.exists():
        print(f"  reusing {soundtrack} (--skip-voice)")
    else:
        chk = subprocess.run([py, "-c", "import numpy, edge_tts"], capture_output=True)
        if chk.returncode != 0:
            die(f"Python {py} lacks numpy/edge-tts for voice building",
                "run ./setup.sh once (creates .venv), or pass --python <venv python>, "
                "or --skip-voice if soundtrack.wav already exists")
        run([py, ROOT / "scripts/build_voice.py", ep_json])

    a.fps = a.fps or int(cfg.get("fps") or 30)
    print(f"== [3/6] Render ({a.renderer}, {a.fps}fps, {round(float(cfg['duration']) * a.fps)} frames) ==")
    mp4 = out_dir / f"{name}.mp4"
    rendered = False
    if a.renderer in ("auto", "hyperframes"):
        hf = ROOT / "node_modules/.bin/hyperframes"
        if hf.exists():
            try:
                print("  trying HyperFrames (falls back to canvas render on any failure)…")
                run([ROOT / "scripts/animate.sh", "render", name, mp4], timeout=420)
                # mux soundtrack (HyperFrames render is silent for canvas episodes)
                tmp = out_dir / f"{name}-silent.mp4"
                mp4.replace(tmp)
                run(["ffmpeg", "-y", "-v", "error", "-i", tmp, "-i", soundtrack,
                     "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
                     "-t", str(cfg["duration"]), "-movflags", "+faststart", mp4])
                tmp.unlink(missing_ok=True)
                rendered = True
            except Exception as exc:  # noqa: BLE001
                print(f"  HyperFrames render unavailable ({exc}); using canvas fallback.")
                if a.renderer == "hyperframes":
                    die("HyperFrames render failed and --renderer hyperframes was forced",
                        "run ./scripts/animate.sh doctor, or re-run with --renderer canvas")
        elif a.renderer == "hyperframes":
            die("hyperframes binary not found in node_modules", "run ./setup.sh (npm install)")
        else:
            print("  HyperFrames not installed; using canvas fallback (run ./setup.sh for HyperFrames).")
    if not rendered:
        if not (ROOT / "node_modules/@napi-rs/canvas").exists():
            die("@napi-rs/canvas not installed (canvas fallback unavailable)",
                "run ./setup.sh (npm install) in repo root, then re-run")
        run(["node", ROOT / "scripts/render_canvas.mjs", "--episode", ep_json,
             "--audio", soundtrack, "--out", mp4, "--fps", a.fps])
    mp4_720 = out_dir / f"{name}-720x1280.mp4"
    run(["ffmpeg", "-y", "-v", "error", "-i", mp4, "-vf", "scale=720:1280",
         "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p",
         "-c:a", "copy", "-movflags", "+faststart", mp4_720])

    print("== [4/6] Contact sheet (inspect these frames before publishing) ==")
    sheet = out_dir / f"{name}-contact-sheet.png"
    dur = float(cfg["duration"])
    run(["ffmpeg", "-y", "-v", "error", "-i", mp4,
         "-vf", f"fps=12/{dur:.2f},scale=360:640,tile=4x3:margin=8:padding=8",
         "-frames:v", "1", sheet])

    print("== [5/6] Verify (ffprobe + loudness + QC with audio) ==")
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=codec_type,width,height,r_frame_rate,nb_frames:format=duration,size",
         "-of", "json", str(mp4)], capture_output=True, text=True)
    info = json.loads(probe.stdout or "{}")
    v = next((s for s in info.get("streams", []) if s["codec_type"] == "video"), {})
    has_audio = any(s["codec_type"] == "audio" for s in info.get("streams", []))
    print(f"  {mp4.name}: {v.get('width')}x{v.get('height')} @ {v.get('r_frame_rate')} "
          f"dur {float(info.get('format', {}).get('duration', 0)):.2f}s "
          f"size {int(info.get('format', {}).get('size', 0)) / 1e6:.1f}MB audio={'yes' if has_audio else 'NO'}")
    frames = int(v.get("nb_frames") or 0)
    expect_frames = round(float(cfg["duration"]) * a.fps)
    print(f"  frames: {frames} (expected ~{expect_frames} = {cfg['duration']}s x {a.fps}fps)")
    if frames and abs(frames - expect_frames) > a.fps:
        die(f"frame count {frames} != duration*fps {expect_frames} — render is not true {a.fps}fps",
            "check episode.json duration/fps and re-run with --renderer canvas")
    if (v.get("width"), v.get("height")) != (1080, 1920) or not has_audio:
        die("render verification failed (expected 1080x1920 with audio)",
            "check episode.json width/height and soundtrack.wav, then re-run")
    run([sys.executable, ROOT / "scripts/qc_episode.py", ep_json, "--audio", soundtrack])

    print("== [6/6] Publish copy ==")
    part = cfg.get("part", "")
    title = cfg.get("title", name)
    hook = (cfg.get("hook") or {}).get("text", "")
    cliff = cfg.get("cliffhanger", "")
    profile = cfg.get("profile", "mythology")
    tags = {
        "kids": "#kidsstory #hindicartoon #moralstory #cartoon #shorts",
        "mythology": "#kaalvakra #indianmythology #hindicartoon #animation #shorts",
        "dark-reel": "#darkvibe #hindicartoon #animation #reels #shorts",
    }.get(profile, "#hindicartoon #animation #shorts")
    publish = out_dir / f"{name}-publish.md"
    publish.write_text(f"""# Publish copy — {title} (Part {part})

## Title
{title} | Part {part}

## Caption / description
{hook}
{cliff}
Part {part} kaisa laga? Comment mein batao 👇
Follow @overthinker.stories for Part {int(part) + 1 if str(part).isdigit() else 'next'}!
{tags}

## Pinned comment (paste + pin yourself — publishing route cannot pin)
{cliff} Part {part} par aapki raay? 👇 Follow @overthinker.stories — agla part jald!

## Files
- Full: {mp4.name} (1080x1920)
- Chat/phone: {mp4_720.name} (720x1280)
- Frames to inspect: {sheet.name}
""", encoding="utf-8")
    print(f"  {publish}")
    print(f"\nDONE: {mp4} + {mp4_720.name} + {sheet.name} + {publish.name}")
    print("Inspect the contact sheet frames before publishing. Hindi audio: listen-check pronunciation.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
