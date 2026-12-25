#!/usr/bin/env python3
"""Preflight gate for anime-painted episodes: planned vs ACTUAL drawings.

Usage:
    python3 scripts/preflight_anime.py <episode-name>
    python3 scripts/preflight_anime.py animations/<episode>/episode.json
    python3 scripts/preflight_anime.py <episode-name> --shot shot01

Run this AFTER generating each shot, and before assembly. It counts the
real frame files on disk (never the declared numbers), checks drawings/sec
against the hard minimums (action/fight/transformation/impact >= 12/sec,
dialogue/idle >= 8/sec), lists the exact missing frame numbers, and exits
nonzero on FAIL. scripts/assemble_frames.py runs the same gate and REFUSES
to render a slideshow — there is no way around it except the explicit
--allow-slideshow flag (deliberate picture-Reels only, never "cartoon").
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRAME_RE = re.compile(r"frame_(\d+)\.(png|jpe?g|webp)$", re.I)
MIN_DPS = {"action": 12, "fight": 12, "transformation": 12, "impact": 12,
           "dialogue": 8, "idle": 8}


def resolve_episode(arg: str) -> Path:
    p = Path(arg)
    if arg.endswith(".json") and p.exists():
        return p
    if p.is_dir() and (p / "episode.json").exists():
        return p / "episode.json"
    cand = ROOT / "animations" / arg / "episode.json"
    if cand.exists():
        return cand
    raise SystemExit(f"episode.json not found for: {arg}")


def analyze_shot(ep_dir: Path, shot: dict) -> dict:
    sid = shot.get("id", "shot")
    length = float(shot["end"]) - float(shot["start"])
    action_type = shot.get("actionType") or "action"
    min_dps = MIN_DPS.get(action_type, 12)
    planned = int(shot.get("drawings") or 0)
    frames_dir = ep_dir / shot.get("framesDir", f"frames/{sid}")
    nums = []
    if frames_dir.is_dir():
        nums = sorted(int(FRAME_RE.search(p.name).group(1))
                      for p in frames_dir.iterdir() if FRAME_RE.search(p.name))
    actual = len(nums)
    # Missing = gaps in 1..max(planned, highest present). Extra frames
    # beyond plan do not excuse a gap inside the planned sequence.
    top = max(planned, nums[-1] if nums else 0)
    missing = [n for n in range(1, top + 1) if n not in set(nums)]
    dps = actual / length if length else 0.0
    problems = []
    if not frames_dir.is_dir():
        problems.append(f"frames folder missing: {frames_dir}")
    if planned and actual < planned:
        problems.append(f"only {actual}/{planned} drawings generated")
    if dps < min_dps:
        problems.append(f"SLIDESHOW: {dps:.1f} drawings/sec, {action_type} "
                        f"needs >= {min_dps}/sec")
    if missing:
        problems.append(f"missing {len(missing)} frame numbers: "
                        f"{missing[:12]}" + (" ..." if len(missing) > 12 else ""))
    if action_type not in MIN_DPS:
        problems.append(f"unknown actionType '{action_type}'")
    return {"id": sid, "type": action_type, "seconds": length,
            "planned": planned, "actual": actual, "dps": dps,
            "min_dps": min_dps, "missing": missing,
            "next_missing": missing[:12], "problems": problems,
            "pass": not problems}


def analyze_episode(ep_json: Path, only_shot: str | None = None) -> dict:
    cfg = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_dir = ep_json.parent
    shots = [analyze_shot(ep_dir, s) for s in cfg.get("shots", [])
             if only_shot is None or s.get("id") == only_shot]
    if only_shot and not shots:
        raise SystemExit(f"shot not found in episode.json: {only_shot}")
    total_planned = sum(s["planned"] for s in shots)
    total_actual = sum(s["actual"] for s in shots)
    ok = bool(shots) and all(s["pass"] for s in shots) \
        and total_actual >= total_planned
    return {"cfg": cfg, "ep_dir": ep_dir, "shots": shots,
            "total_planned": total_planned, "total_actual": total_actual,
            "pass": ok}


def print_report(result: dict) -> None:
    cfg = result["cfg"]
    print(f"PREFLIGHT anime-painted: {cfg.get('id') or result['ep_dir'].name} "
          f"(route={cfg.get('route')})")
    print(f"{'shot':<10} {'type':<15} {'sec':>5} {'planned':>8} "
          f"{'actual':>7} {'draw/sec':>9} {'min':>4}  verdict")
    for s in result["shots"]:
        print(f"{s['id']:<10} {s['type']:<15} {s['seconds']:>5.1f} "
              f"{s['planned']:>8} {s['actual']:>7} {s['dps']:>9.1f} "
              f"{s['min_dps']:>4}  {'PASS' if s['pass'] else 'FAIL'}")
        for p in s["problems"]:
            print(f"    ! {p}")
        if s["next_missing"]:
            names = ", ".join(f"frame_{n:03d}.png" for n in s["next_missing"])
            more = len(s["missing"]) - len(s["next_missing"])
            print(f"    next to generate: {names}"
                  + (f" ... and {more} more" if more > 0 else ""))
    print(f"TOTAL: {result['total_actual']}/{result['total_planned']} drawings")
    if result["pass"]:
        print("PREFLIGHT PASS — assembly allowed.")
    else:
        print("PREFLIGHT FAIL — DO NOT ASSEMBLE. Generate the missing "
              "drawings above. Shorten the scene, never cut drawings.")


def main() -> int:
    args = [a for a in sys.argv[1:]]
    only_shot = None
    if "--shot" in args:
        i = args.index("--shot")
        only_shot = args[i + 1]
        del args[i:i + 2]
    if not args:
        print(__doc__)
        return 2
    result = analyze_episode(resolve_episode(args[0]), only_shot)
    print_report(result)
    return 0 if result["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
