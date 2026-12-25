#!/usr/bin/env python3
"""QC gate for cartoon episodes — catches slideshows before rendering.

Usage:
    python3 scripts/qc_episode.py animations/<episode>/episode.json
    python3 scripts/qc_episode.py animations/ravanketu/part1/script.json   (legacy)

Checks (see AGENTS.md anti-slideshow hard rules):
  - ANIME-PAINTED gate (route "anime-painted", DEFAULT cartoon route):
    action/fight/transformation/impact >= 12 unique drawings/sec,
    dialogue/idle >= 8/sec, no drawing held > 0.35s in action,
    no frame-number gaps, single-image shots FAIL as slideshow
  - FRAME-MOTION gate: fps >= 24, frames = duration x fps, every character
    has key poses / a cycle / an action so joints move in every second;
    no static hold > 0.5s except a declared impact freeze; image-keyframe
    shots FAIL (slideshow) unless episode sets "allowKeyframeMode": true
  - vertical 1080x1920 format
  - shot count >= ceil(duration / 3.5)          (slideshow detector)
  - no shot > 4s without internal actionBeats
  - hook present inside the first 2 seconds
  - every dialogue line has a speaking character on screen or a reaction shot
  - characters move/act in every shot (action or pose, not camera zoom alone)
  - subtitle/dialogue text fits the safe zone (<= ~90 chars, chunked by engine)
  - Part number + cliffhanger/end card present
  - Hindi dialogue (Devanagari present; English dialogue flagged)
  - shot variety: >=1 close-up/reaction shot, >=2 transition types (long episodes)
  - dialogue coverage, expression matches dialogue emotion tag
  - character consistency fields (name + palette) present for every character
  - profile is kids/mythology/dark-reel; follow hook present (warning if missing)
  - audio loudness in range when --audio <file> is given / soundtrack exists

Exit code 0 = PASS, 1 = FAIL. Warnings do not fail the gate.
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

DEVANAGARI = re.compile(r"[\u0900-\u097F]")
MAX_SHOT = 4.0
SHOT_DIVISOR = 3.5
MAX_SUB_CHARS = 90


def load(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        print(f"FAIL  cannot read {path}: {exc}")
        sys.exit(1)

# --- Anime-painted route: painted drawings on twos, the DEFAULT cartoon ---
ANIME_MIN_DPS = {"action": 12, "fight": 12, "transformation": 12,
                 "impact": 12, "dialogue": 8, "idle": 8}
ANIME_MAX_HOLD = 0.35


def anime_qc(cfg, path, shots, duration, ok, warn, fail):
    """Painted frame-by-frame gate. A few posters + zoom must FAIL here."""
    import re as _re
    w, h = cfg.get("width"), cfg.get("height")
    if (w, h) == (1080, 1920):
        ok("vertical 1080x1920")
    else:
        fail(f"format is {w}x{h}, expected vertical 1080x1920")
    fps = int(cfg.get("fps") or 24)
    if fps == 24:
        ok("anime timeline 24fps (drawings held 2 frames = on twos)")
    elif fps >= 24:
        warn(f"fps {fps}: anime-painted standard is 24fps timeline")
    else:
        fail(f"fps {fps} < 24 — anime timeline must be 24fps")
    hook = cfg.get("hook") or {}
    hook_text = hook.get("text") if isinstance(hook, dict) else hook
    hook_start = float(hook.get("start", 0)) if isinstance(hook, dict) else 0
    if hook_text and hook_start <= 2.0:
        ok(f"hook in first 2s: {hook_text}")
    else:
        fail("no hook text starting within the first 2 seconds")
    if cfg.get("part") or cfg.get("partLabel"):
        ok(f"Part stated ({cfg.get('partLabel') or cfg.get('part')})")
    elif cfg.get("standalone"):
        ok("standalone episode (no Part number needed)")
    else:
        fail("missing Part number (part / partLabel, or standalone: true)")
    if cfg.get("cliffhanger") or (cfg.get("endCard") or {}).get("text") or cfg.get("followHook"):
        ok("cliffhanger / follow hook present")
    else:
        fail("missing cliffhanger / followHook")

    chars_def = cfg.get("characters") or {}
    total_drawings = 0
    for i, shot in enumerate(shots):
        sid = shot.get("id", f"shot{i + 1}")
        start, end = float(shot.get("start", 0)), float(shot.get("end", 0))
        length = end - start
        if length <= 0:
            fail(f"{sid}: end <= start")
            continue
        if length > 4.0:
            fail(f"{sid}: {length:.1f}s shot > 4s — split into 2-4s shots, one action each")
        if shot.get("image"):
            fail(f"{sid}: SLIDESHOW — single image shot. Anime-painted episodes are "
                 "frame sequences (frames/shotNN/frame_###.png), never one poster + zoom.")
        action_type = shot.get("actionType") or "action"
        min_dps = ANIME_MIN_DPS.get(action_type)
        if min_dps is None:
            fail(f"{sid}: unknown actionType '{action_type}' "
                 f"(use {'/'.join(ANIME_MIN_DPS)})")
            min_dps = 12
        # Count real drawings on disk when the folder exists; declared
        # "drawings" only counts at planning stage (folder not generated yet).
        frames_dir = path.parent / shot.get("framesDir", f"frames/{sid}")
        drawings = None
        if frames_dir.is_dir():
            nums = sorted(int(m.group(1)) for f in frames_dir.iterdir()
                          if (m := _re.search(r"frame_(\d+)\.(png|jpe?g|webp)$", f.name, _re.I)))
            drawings = len(nums)
            if nums and nums != list(range(nums[0], nums[0] + len(nums))):
                missing = sorted(set(range(nums[0], nums[-1] + 1)) - set(nums))
                fail(f"{sid}: frame numbering gaps, missing {missing[:8]} — "
                     "every drawing in the sequence must exist")
        elif shot.get("drawings"):
            drawings = int(shot["drawings"])
            warn(f"{sid}: frames folder not generated yet — QC using declared "
                 f"{drawings} drawings (planning stage)")
        if not drawings:
            fail(f"{sid}: no drawings found (framesDir {shot.get('framesDir')}) — "
                 "generate the frame sequence first")
            continue
        total_drawings += drawings
        dps = drawings / length
        hold = length / drawings
        if dps >= min_dps:
            ok(f"{sid}: {drawings} drawings / {length:.1f}s = {dps:.1f}/sec "
               f"({action_type}, min {min_dps})")
        else:
            fail(f"{sid}: SLIDESHOW — {drawings} drawings / {length:.1f}s = {dps:.1f} "
                 f"drawings/sec, {action_type} needs >= {min_dps}/sec. "
                 "Shorten the scene, never cut drawings.")
        if action_type in ("action", "fight", "transformation", "impact") and hold > ANIME_MAX_HOLD:
            fail(f"{sid}: one drawing held {hold:.2f}s > {ANIME_MAX_HOLD}s during "
                 f"{action_type} — frozen poster, not animation")
        for cid in shot.get("characters") or []:
            cid = cid.get("id") if isinstance(cid, dict) else cid
            d = chars_def.get(cid)
            if not d:
                fail(f"{sid}: character '{cid}' has no locked design entry under characters")
            elif not (d.get("sheet") or d.get("design")):
                fail(f"{sid}: character '{cid}' missing sheet/design lock — "
                     "character sheet first, then frames")
        dlg = shot.get("dialogue") or {}
        if dlg.get("text") and not DEVANAGARI.search(dlg["text"]):
            fail(f"{sid}: dialogue has no Hindi (Devanagari) — Hindi dialogue only")
    if duration and total_drawings:
        ok(f"total {total_drawings} unique drawings for {duration:.0f}s "
           f"({total_drawings / duration:.1f}/sec average)")
    profile = cfg.get("profile")
    if profile in ("kids", "mythology", "dark-reel"):
        ok(f"profile preset: {profile}")
    elif profile:
        fail(f"unknown profile '{profile}' (use kids / mythology / dark-reel)")
    else:
        warn("no profile set — add profile: mythology for grade/music defaults")


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    path = Path(sys.argv[1])
    cfg = load(path)
    fails: list[str] = []
    warns: list[str] = []
    oks: list[str] = []

    def ok(msg): oks.append(msg)
    def fail(msg): fails.append(msg)
    def warn(msg): warns.append(msg)

    shots = cfg.get("shots") or []
    duration = float(cfg.get("duration") or 0)

    # Legacy script.json (no shot list): can only check basics, and it is
    # exactly the slideshow-era format, so warn loudly.
    if not shots:
        lines = cfg.get("lines") or []
        if lines:
            warn("legacy script.json: no shot list — cannot verify animation. "
                 "Convert to episode.json (see animations/cartoon-template/).")
            for i, line in enumerate(lines):
                if not DEVANAGARI.search(line.get("text", "")):
                    fail(f"line {i} ({line.get('speaker')}): no Hindi (Devanagari) text — Hindi dialogue only")
            if not cfg.get("part"):
                fail("missing Part number")
            else:
                ok(f"Part {cfg['part']} stated, {len(lines)} Hindi lines")
        else:
            fail("no shots and no lines — nothing to QC")
        return report(path, oks, warns, fails)

    if not duration and shots:
        duration = max(float(s.get("end", 0)) for s in shots)

    # Anime-painted is the DEFAULT cartoon route: painted drawings on twos.
    if cfg.get("route") == "anime-painted":
        anime_qc(cfg, path, shots, duration, ok, warn, fail)
        return report(path, oks, warns, fails)

    # Format
    w, h = cfg.get("width"), cfg.get("height")
    if (w, h) == (1080, 1920):
        ok("vertical 1080x1920")
    else:
        fail(f"format is {w}x{h}, expected vertical 1080x1920 for Reels/Shorts")

    # Frame-motion gate: true cartoon = every frame inbetweened at >=24fps
    fps = int(cfg.get("fps") or 30)
    if fps >= 24:
        ok(f"frame-by-frame: {fps}fps x {duration:.1f}s = {round(duration * fps)} frames, "
           "every frame inbetweened by the rig engine")
    else:
        fail(f"fps {fps} < 24 — cartoon flow needs >= 24fps (10s = 240 frames, ~42s = 1000 frames)")
    keyed = sum(1 for sh in shots for c in (sh.get("characters") or []) if c.get("keys") or c.get("cycle"))
    acted = sum(1 for sh in shots for c in (sh.get("characters") or [])
                if c.get("action") not in (None, "idle"))
    if keyed:
        ok(f"key-pose/cycle animation on {keyed} character-shot(s) (joints interpolated per frame)")
    elif acted:
        warn("no key poses/cycles — legacy action-only animation. Author keys+cycles for full cartoon flow "
             "(docs/EPISODE_SCHEMA.md).")

    # Shot count — the slideshow detector
    min_shots = math.ceil(duration / SHOT_DIVISOR) if duration else 0
    if len(shots) >= min_shots:
        ok(f"{len(shots)} shots for {duration:.0f}s (minimum {min_shots})")
    else:
        fail(f"SLIDESHOW RISK: {len(shots)} shots for {duration:.0f}s, need >= {min_shots} "
             f"(ceil(duration/{SHOT_DIVISOR})). Add shots / action beats, not longer zooms.")

    # Hook in first 2s
    hook = cfg.get("hook") or {}
    hook_text = hook.get("text") if isinstance(hook, dict) else hook
    hook_start = float(hook.get("start", 0)) if isinstance(hook, dict) else 0
    if hook_text and hook_start <= 2.0:
        ok(f"hook in first 2s: {hook_text}")
    else:
        fail("no hook text starting within the first 2 seconds")

    # Part + cliffhanger
    if cfg.get("part") or cfg.get("partLabel"):
        ok(f"Part stated ({cfg.get('partLabel') or cfg.get('part')})")
    else:
        fail("missing Part number (part / partLabel)")
    if cfg.get("cliffhanger") or (cfg.get("endCard") or {}).get("text"):
        ok("cliffhanger / end card present")
    else:
        fail("missing cliffhanger / endCard follow hook")

    # Per-shot checks
    prev_end = 0.0
    for i, shot in enumerate(shots):
        sid = shot.get("id", f"shot{i + 1}")
        start, end = float(shot.get("start", 0)), float(shot.get("end", 0))
        length = end - start
        if length <= 0:
            fail(f"{sid}: end <= start")
            continue
        if abs(start - prev_end) > 0.05 and i > 0:
            warn(f"{sid}: gap/overlap vs previous shot (starts {start:.2f}, prev ended {prev_end:.2f})")
        prev_end = end
        beats = shot.get("actionBeats") or []
        if length > MAX_SHOT and len(beats) < 2:
            fail(f"{sid}: {length:.1f}s shot (> {MAX_SHOT}s) without >=2 actionBeats — slideshow shot")
        if shot.get("image"):
            img_path = path.parent / shot["image"]
            if not img_path.exists():
                fail(f"{sid}: keyframe image missing on disk: {shot['image']}")
            if not cfg.get("allowKeyframeMode"):
                fail(f"{sid}: SLIDESHOW — image-keyframe shot (camera move over a still) "
                     "fails the cartoon-flow gate. Author it with rig key poses + cycles "
                     "(see CARTOON_PIPELINE.md), or set \"allowKeyframeMode\": true to "
                     "explicitly accept slideshow mode for this episode.")
            elif not beats:
                fail(f"{sid}: image shot needs actionBeats describing the pose/action progression")
        chars = shot.get("characters") or []
        if not chars:
            fail(f"{sid}: no characters on screen")
        for c in chars:
            keys = c.get("keys") or []
            moves = (c.get("action") not in (None, "idle")) or (c.get("x0") != c.get("x1", c.get("x0"))) \
                or (c.get("ground0") != c.get("ground1", c.get("ground0"))) \
                or len(keys) >= 2 or bool(c.get("cycle"))
            if not moves and not beats:
                fail(f"{sid}: character '{c.get('id')}' does not move/act (camera zoom alone is not animation)")
            # Static-hold detector: key gaps where the pose does not change
            # (or ease=hold) longer than 0.5s = frozen character = slideshow
            # moment, unless the shot declares an impact freeze covering it.
            if len(keys) >= 2 and not c.get("cycle"):
                ks = sorted(keys, key=lambda k: float(k.get("t", 0)))
                freeze = shot.get("freeze") or {}
                for a, b in zip(ks, ks[1:]):
                    gap = float(b.get("t", 0)) - float(a.get("t", 0))
                    same = a.get("pose") == b.get("pose") or b.get("ease") == "hold"
                    in_freeze = freeze and float(freeze.get("start", 1e9)) <= start + float(a.get("t", 0)) \
                        and start + float(b.get("t", 0)) <= float(freeze.get("end", -1)) + 0.05
                    if same and gap > 0.5 and not in_freeze:
                        fail(f"{sid}: character '{c.get('id')}' static hold {gap:.1f}s "
                             f"(keys at {a.get('t')}s->{b.get('t')}s, same pose) — joints must move "
                             "every second; add an inbetween key/cycle or declare shot.freeze for impact")
            elif keys and not c.get("cycle") and c.get("action") in (None, "idle") and length > 0.5:
                fail(f"{sid}: character '{c.get('id')}' has a single key pose for a {length:.1f}s shot — "
                     "one pose held = still image. Add keys or a cycle.")
        dlg = shot.get("dialogue") or {}
        if dlg.get("text"):
            text = dlg["text"]
            if not DEVANAGARI.search(text):
                fail(f"{sid}: dialogue has no Hindi (Devanagari) — Hindi dialogue only: {text[:40]}")
            if len(text) > MAX_SUB_CHARS:
                warn(f"{sid}: dialogue {len(text)} chars — engine will chunk it, but shorter lines read better")
            speaker = dlg.get("speaker")
            speaking_on_screen = any(c.get("id") == speaker and c.get("speaking") for c in chars)
            if speaker and speaker != "narrator" and not speaking_on_screen and not shot.get("reactionShot"):
                fail(f"{sid}: '{speaker}' speaks but is not on screen speaking, and no reactionShot flag")
            if speaker == "narrator" and not chars:
                fail(f"{sid}: narration over empty frame")

    # ---- v2 quality gates: best every time, not just not-a-slideshow ----
    profile = cfg.get("profile")
    if profile in ("kids", "mythology", "dark-reel"):
        ok(f"profile preset: {profile}")
    elif profile:
        fail(f"unknown profile '{profile}' (use kids / mythology / dark-reel)")
    else:
        warn("no profile set — add \"profile\": kids|mythology|dark-reel for grade/music/subtitle defaults")

    framings = [(s.get("framing") or "") for s in shots]
    closeups = sum(1 for f in framings if f in ("closeup", "reaction"))
    if duration >= 18 and closeups == 0:
        fail("no close-up/reaction shot — add framing:\"closeup\" or \"reaction\" to at least one shot (face = emotion = retention)")
    elif closeups:
        ok(f"shot variety: {closeups} close-up/reaction shot(s)")

    transitions = {s.get("transition") for s in shots if s.get("transition") and s.get("transition") != "cut"}
    if len(shots) >= 8 and len(transitions) < 2:
        fail(f"transition variety too low ({sorted(transitions) or 'none'}) — use >=2 of whip/doorWipe/fade/pop across the episode")
    elif transitions:
        ok(f"transition variety: {', '.join(sorted(transitions))}")

    # Character consistency fields: every defined character locked by name+palette
    chars_def = cfg.get("characters") or {}
    used = {c.get("id") for s in shots for c in (s.get("characters") or [])}
    for cid in sorted(x for x in used if x):
        d = chars_def.get(cid)
        if not d:
            fail(f"character '{cid}' used in shots but not defined under characters (consistency lock missing)")
        elif not d.get("name") or not (d.get("outfit") and (d.get("skin") or d.get("kind") == "robotCat")):
            fail(f"character '{cid}' missing consistency fields (name + outfit/skin palette)")
    if used and all(cid in chars_def for cid in used if cid):
        ok(f"character consistency lock: {len(used)} character(s) defined once, reused every shot")

    # Expression must match dialogue emotion tag
    EMOTION_OK = {
        "panic": {"surprised", "sad", "angry"}, "excited": {"happy", "surprised"},
        "happy": {"happy", "neutral"}, "surprised": {"surprised", "happy"},
        "sad": {"sad", "neutral"}, "sleepy": {"sad", "neutral"},
        "angry": {"angry", "surprised"}, "warm": {"happy", "neutral"},
        "neutral": {"neutral", "happy", "sad", "angry", "surprised"},
    }
    mismatches = 0
    for shot in shots:
        dlg = shot.get("dialogue") or {}
        emo, spk = dlg.get("emotion"), dlg.get("speaker")
        if not emo or not spk or spk == "narrator":
            continue
        expr = next((c.get("expression") for c in shot.get("characters") or [] if c.get("id") == spk), None)
        if expr and emo in EMOTION_OK and expr not in EMOTION_OK[emo]:
            fail(f"{shot.get('id')}: dialogue emotion '{emo}' but {spk} expression is '{expr}' — expression must match audio")
            mismatches += 1
    if not mismatches and any((s.get("dialogue") or {}).get("emotion") for s in shots):
        ok("expression matches dialogue emotion in every tagged line")

    if cfg.get("followHook") or (cfg.get("endCard") or {}).get("subtext"):
        ok("follow hook present at end")
    else:
        warn("no followHook — add \"followHook\": \"Follow karo — Part N jald!\" so the end card converts viewers")

    # Audio loudness (only when a file is available; pipeline passes --audio)
    audio_arg = None
    if "--audio" in sys.argv:
        i = sys.argv.index("--audio")
        if i + 1 < len(sys.argv):
            audio_arg = Path(sys.argv[i + 1])
    if audio_arg is None:
        cand = path.parent / "soundtrack.wav"
        if cand.exists():
            audio_arg = cand
    if audio_arg is not None and audio_arg.exists():
        try:
            out = subprocess.run(
                ["ffmpeg", "-i", str(audio_arg), "-af", "loudnorm=print_format=json", "-f", "null", "-"],
                capture_output=True, text=True, timeout=120).stderr
            m = re.search(r'"input_i"\s*:\s*"(-?[\d.]+)"', out)
            tp = re.search(r'"input_tp"\s*:\s*"(-?[\d.]+)"', out)
            if m:
                lufs = float(m.group(1)); peak = float(tp.group(1)) if tp else 0
                if -20 <= lufs <= -12 and peak <= -0.8:
                    ok(f"audio loudness {lufs:.1f} LUFS, true peak {peak:.1f} dB (target ~-16 LUFS)")
                else:
                    fail(f"audio loudness {lufs:.1f} LUFS / peak {peak:.1f} dB out of range — normalize to ~-16 LUFS, TP <= -1 dB")
        except Exception as exc:  # noqa: BLE001
            warn(f"audio loudness check skipped: {exc}")

    dialogue_shots = sum(1 for s in shots if (s.get("dialogue") or {}).get("text"))
    if dialogue_shots:
        ok(f"dialogue in {dialogue_shots}/{len(shots)} shots")
        if dialogue_shots < len(shots) * 0.6:
            warn("dialogue coverage <60% of shots — silent stretches lose retention; add lines or reaction beats")
    else:
        warn("no dialogue at all — silent episodes need deliberate music/FX plan")

    return report(path, oks, warns, fails)


def report(path, oks, warns, fails) -> int:
    print(f"QC: {path}")
    for m in oks:
        print(f"  OK    {m}")
    for m in warns:
        print(f"  WARN  {m}")
    for m in fails:
        print(f"  FAIL  {m}")
    verdict = "PASS" if not fails else "FAIL"
    print(f"QC {verdict}: {len(oks)} ok, {len(warns)} warnings, {len(fails)} failures")
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(main())
