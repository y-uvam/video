#!/usr/bin/env python3
"""Assemble an anime-painted episode from frame sequences (ffmpeg only).

Usage:
    python3 scripts/assemble_frames.py <episode-name>
    python3 scripts/assemble_frames.py animations/<episode>/episode.json
    ./scripts/assemble_frames.sh <episode-name>

Reads episode.json (route "anime-painted"): per shot, takes
frames/shotNN/frame_*.png in order and holds each unique drawing for
shotSeconds/drawings on a 24fps timeline (12 drawings/sec = hold 2 frames,
the anime "on twos" standard). Applies a SECONDARY camera move + grade,
burns Hindi subtitles in the safe zone, muxes soundtrack.wav /
audio/soundtrack.* when present, and writes:
    export/<ep>.mp4                  1080x1920
    export/<ep>-720x1280.mp4         chat/phone copy
    export/<ep>-contact-sheet.png    one frame per shot
Camera/FX are polish only — drawings carry the motion (see
docs/ANIME_CARTOON_PIPELINE.md).

HARD GATE: before rendering, this script counts the ACTUAL frame files
per shot and REFUSES (exit nonzero, nothing rendered) if any action shot
has < 12 drawings/sec, dialogue/idle < 8/sec, frame numbers are missing,
or total drawings < planned in episode.json. Zoom/pan on stills is not a
substitute for drawings. The ONLY override is --allow-slideshow, reserved
for deliberate picture-Reels that Yuvam explicitly asked for — never for
anything called a cartoon. Run scripts/preflight_anime.py after each shot.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from preflight_anime import analyze_episode, print_report  # noqa: E402
FRAME_RE = re.compile(r"frame_(\d+)\.(png|jpe?g|webp)$", re.I)


def run(cmd):
    print("+", " ".join(str(c) for c in cmd[:6]), "...")
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-3000:])
        raise SystemExit(f"command failed: {cmd[0]} (exit {r.returncode})")
    return r


def shot_frames(ep_dir: Path, shot: dict) -> list[Path]:
    frames_dir = ep_dir / shot.get("framesDir", f"frames/{shot.get('id', 'shot')}")
    if not frames_dir.is_dir():
        raise SystemExit(f"{shot.get('id')}: frames folder missing: {frames_dir} "
                         "(generate the drawings first — see docs/ANIME_CARTOON_PIPELINE.md)")
    files = sorted((p for p in frames_dir.iterdir() if FRAME_RE.search(p.name)),
                   key=lambda p: int(FRAME_RE.search(p.name).group(1)))
    if not files:
        raise SystemExit(f"{shot.get('id')}: no frame_###.png drawings in {frames_dir}")
    return files


def camera_filter(camera: str, frames_out: int, fps: int) -> str:
    """Secondary camera move only. Base: scale/crop to 1080x1920."""
    base = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"
    if camera == "push-in":
        return (f"{base},zoompan=z='min(1+0.10*on/{frames_out},1.10)':"
                f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps={fps}")
    if camera == "pull-out":
        return (f"{base},zoompan=z='max(1.10-0.10*on/{frames_out},1.0)':"
                f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps={fps}")
    if camera == "shake":  # impact shots only, decays via crop offset
        return ("scale=1188:2112:force_original_aspect_ratio=increase,"
                "crop=1080:1920:x='54+18*sin(n*2.7)*exp(-n/18)':y='96+14*cos(n*3.1)*exp(-n/18)'")
    return base  # static / pan handled by drawings themselves


def ass_time(t: float) -> str:
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def build_subtitles(cfg: dict, tmp: Path) -> Path | None:
    events = []
    hook = cfg.get("hook") or {}
    if hook.get("text"):
        events.append((float(hook.get("start", 0)), float(hook.get("end", 2.0)),
                       hook["text"], "Hook"))
    for shot in cfg.get("shots", []):
        dlg = shot.get("dialogue") or {}
        if dlg.get("text"):
            events.append((float(shot["start"]), float(shot["end"]), dlg["text"], "Sub"))
    end = cfg.get("endCard") or {}
    if end.get("text"):
        events.append((float(end.get("start", cfg.get("duration", 0) - 1.5)),
                       float(cfg.get("duration", 0)), end["text"], "Hook"))
    if not events:
        return None
    # Safe zone: MarginV 430/1920 puts text at ~y 0.72-0.78, clear of IG UI.
    lines = [
        "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour,"
        " Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV",
        "Style: Sub,Arial,54,&H00FFFFFF,&H00000000,&H64000000,-1,1,3,1,2,60,60,430",
        "Style: Hook,Arial,68,&H00FFE9A8,&H00000000,&H64000000,-1,1,4,1,2,60,60,470",
        "", "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for start, end_t, text, style in events:
        lines.append(f"Dialogue: 0,{ass_time(start)},{ass_time(end_t)},{style},,0,0,0,,{text}")
    p = tmp / "subs.ass"
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return p


def main() -> int:
    argv = sys.argv[1:]
    allow_slideshow = "--allow-slideshow" in argv
    argv = [a for a in argv if a != "--allow-slideshow"]
    if not argv:
        print(__doc__)
        return 2
    arg = argv[0]
    ep_json = Path(arg) if arg.endswith(".json") else ROOT / "animations" / arg / "episode.json"
    if not ep_json.exists():
        raise SystemExit(f"episode.json not found: {ep_json}")
    cfg = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_dir = ep_json.parent

    # HARD GATE — count real drawings on disk; refuse slideshows.
    gate = analyze_episode(ep_json)
    print_report(gate)
    if not gate["pass"]:
        if not allow_slideshow:
            print("\n" + "=" * 72)
            print("ASSEMBLY REFUSED — this is a SLIDESHOW, not a cartoon.")
            print("Generate the missing drawings listed above (12/sec action,")
            print("8/sec dialogue), run scripts/preflight_anime.py until PASS,")
            print("then assemble. Shorten the scene, never cut drawings.")
            print("If image generation cannot make sequential frames or hit a")
            print("limit: STOP and report to Yuvam. Delivering this slideshow")
            print("instead is a FAILURE, not a fallback.")
            print("=" * 72)
            return 3
        print("\n" + "!" * 72)
        print("WARNING: --allow-slideshow override used. Output is a")
        print("picture-Reel/slideshow and must NEVER be presented to Yuvam")
        print("as a cartoon. Only valid if he explicitly asked for one.")
        print("!" * 72 + "\n")
    name = cfg.get("id") or ep_dir.name
    fps = int(cfg.get("fps") or 24)
    export = ROOT / "export"
    export.mkdir(exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="assemble-") as td:
        tmp = Path(td)
        segments = []
        for shot in cfg.get("shots", []):
            files = shot_frames(ep_dir, shot)
            length = float(shot["end"]) - float(shot["start"])
            drawings = len(files)
            in_fps = drawings / length  # each drawing held length/drawings seconds
            frames_out = max(1, round(length * fps))
            seg = tmp / f"{shot['id']}.mp4"
            # image2 sequence via concat list (handles any frame naming gaps
            # already rejected by QC; here we just play them in order)
            lst = tmp / f"{shot['id']}.txt"
            hold = length / drawings
            lst.write_text("".join(f"file '{f.resolve()}'\nduration {hold:.6f}\n"
                                   for f in files) + f"file '{files[-1].resolve()}'\n",
                           encoding="utf-8")
            vf = camera_filter(shot.get("camera", "static"), frames_out, fps)
            vf += f",fps={fps},format=yuv420p"
            run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                 "-vf", vf, "-t", f"{length:.3f}", "-r", str(fps),
                 "-c:v", "libx264", "-preset", "medium", "-crf", "18", str(seg)])
            segments.append(seg)
            print(f"  {shot['id']}: {drawings} drawings / {length:.1f}s "
                  f"= {in_fps:.1f} drawings/sec, camera={shot.get('camera', 'static')}")

        concat = tmp / "all.txt"
        concat.write_text("".join(f"file '{s}'\n" for s in segments), encoding="utf-8")
        joined = tmp / "joined.mp4"
        run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat),
             "-c", "copy", str(joined)])

        subs = build_subtitles(cfg, tmp)
        audio = next((p for p in [ep_dir / "soundtrack.wav",
                                  *sorted((ep_dir / "audio").glob("soundtrack.*"))]
                      if p.exists()), None)
        out1080 = export / f"{name}.mp4"
        cmd = ["ffmpeg", "-y", "-i", str(joined)]
        if audio:
            cmd += ["-i", str(audio)]
        vf = "eq=saturation=1.05:contrast=1.03,vignette=PI/5"
        if subs:
            vf += f",subtitles={subs}"
        cmd += ["-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "18",
                "-r", str(fps)]
        if audio:
            cmd += ["-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "160k",
                    "-shortest", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11"]
        cmd += [str(out1080)]
        run(cmd)

        out720 = export / f"{name}-720x1280.mp4"
        run(["ffmpeg", "-y", "-i", str(out1080), "-vf", "scale=720:1280",
             "-c:v", "libx264", "-preset", "medium", "-crf", "20",
             "-c:a", "copy", str(out720)])

        n_shots = len(cfg.get("shots", []))
        sheet = export / f"{name}-contact-sheet.png"
        run(["ffmpeg", "-y", "-i", str(out1080),
             "-vf", f"fps=1/{max(1.0, float(cfg.get('duration', n_shots)) / max(n_shots,1)):.2f},"
                    f"scale=270:480,tile={min(n_shots, 5)}x{-(-n_shots // 5)}",
             "-frames:v", "1", str(sheet)])

    for out in (out1080, out720, sheet):
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries",
             "stream=width,height,r_frame_rate,nb_frames",
             "-show_entries", "format=duration,size",
             "-of", "default=noprint_wrappers=1", str(out)],
            capture_output=True, text=True)
        print(f"\n{out.relative_to(ROOT)}\n{probe.stdout.strip()}")
    print("\nAssembled. Inspect the contact sheet before publishing.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
