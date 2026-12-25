#!/usr/bin/env bash
# Scaffold a new cartoon episode.
# Usage: ./scripts/new_episode.sh <episode-name> [anime|kids|mythology|dark-reel]
#   e.g. ./scripts/new_episode.sh panchmukhi-10s anime     # DEFAULT painted route
#        ./scripts/new_episode.sh kaalvakra-part2 mythology # rig fallback
# "anime" = anime-painted frame-by-frame (docs/ANIME_CARTOON_PIPELINE.md):
# character-sheet/ + backgrounds/ + frames/shotNN/ + audio/, route anime-painted.
# Profile names scaffold the flat rig template (fallback, no image generation).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="${1:-}"
PROFILE="${2:-anime}"
if [[ -z "$NAME" ]]; then
  echo "Usage: ./scripts/new_episode.sh <episode-name> [anime|kids|mythology|dark-reel]" >&2
  exit 1
fi
case "$PROFILE" in anime|kids|mythology|dark-reel) ;; *)
  echo "Error: mode must be anime (default painted route) or a rig profile kids|mythology|dark-reel (got: $PROFILE)" >&2; exit 1;;
esac

# --- Anime-painted scaffold (DEFAULT route) ---
if [[ "$PROFILE" == "anime" ]]; then
  DST="${ROOT_DIR}/animations/${NAME}"
  if [[ -e "$DST" ]]; then
    echo "Error: animations/${NAME} already exists" >&2
    exit 1
  fi
  mkdir -p "${DST}/character-sheet" "${DST}/backgrounds" "${DST}/frames/shot01" "${DST}/audio"
  touch "${DST}/character-sheet/.gitkeep" "${DST}/backgrounds/.gitkeep" \
        "${DST}/frames/shot01/.gitkeep" "${DST}/audio/.gitkeep"
  python3 - "$DST" "$NAME" <<'PYEOF'
import json, pathlib, sys
dst, name = pathlib.Path(sys.argv[1]), sys.argv[2]
episode = {
  "id": name,
  "title": "TODO Hindi title",
  "route": "anime-painted",
  "profile": "mythology",
  "width": 1080, "height": 1920, "duration": 10, "fps": 24,
  "drawingsPerSecond": 12,
  "partLabel": "TODO PART LABEL (or set standalone: true)",
  "hook": {"start": 0, "end": 2.0, "text": "TODO hook text"},
  "cliffhanger": "TODO cliffhanger",
  "followHook": "Follow करो — Part 2 जल्द!",
  "characters": {
    "hero": {"name": "TODO", "sheet": "character-sheet/hero-sheet.png",
             "design": "TODO locked design: build/skin/hair/eyes/outfit colours/weapon"}
  },
  "shots": [
    {"id": "shot01", "start": 0, "end": 2.5, "actionType": "action",
     "framing": "wide", "camera": "push-in", "framesDir": "frames/shot01",
     "drawings": 30, "characters": ["hero"],
     "poseProgression": "TODO anticipation -> action -> follow-through -> settle"}
  ]
}
(dst / "episode.json").write_text(
    json.dumps(episode, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
(dst / "README.md").write_text(
    f"# {name} — anime-painted episode\n\n"
    "Route: painted frame-by-frame cartoon (DEFAULT). Rules + numbers: "
    "`docs/ANIME_CARTOON_PIPELINE.md`, skill: `skills/anime-cartoon/SKILL.md`, "
    "locked style: `animations/cartoon-common/anime_style.json`.\n\n"
    "Order: shot plan in episode.json -> character sheet -> background plates "
    "-> frames shot by shot (frame N from frame N-1 + sheet) -> contact-sheet "
    "check -> QC -> ./scripts/assemble_frames.sh " + name + "\n",
    encoding="utf-8")
PYEOF
  echo "Created animations/${NAME}/ (anime-painted: character-sheet/ backgrounds/ frames/shot01/ audio/)."
  echo "Next:"
  echo "  1. Write the shot plan in animations/${NAME}/episode.json (2-4s shots, drawings/sec: action 12, dialogue 8)"
  echo "  2. Generate character sheet + background plates, then frames/shotNN/frame_###.png sequentially"
  echo "  3. python3 scripts/qc_episode.py animations/${NAME}/episode.json   # must PASS"
  echo "  4. ./scripts/assemble_frames.sh ${NAME}                            # render 1080+720+contact sheet"
  exit 0
fi

SRC="${ROOT_DIR}/animations/cartoon-template"
DST="${ROOT_DIR}/animations/${NAME}"
if [[ -e "$DST" ]]; then
  echo "Error: animations/${NAME} already exists" >&2
  exit 1
fi

cp -R "$SRC" "$DST"
# Episodes share the ONE engine in cartoon-template (no stale per-episode copies):
# drop the copied engine/gsap and point index.html at the shared files.
rm -f "${DST}/cartoon_engine.js" "${DST}/gsap.min.js"
python3 - "$DST" "$NAME" "$PROFILE" <<'PY'
import json, pathlib, sys
dst, name, profile = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
for fname in ("meta.json", "package.json"):
    p = dst / fname
    data = json.loads(p.read_text(encoding="utf-8"))
    if "id" in data: data["id"] = name
    data["name"] = name
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
ep = dst / "episode.json"
data = json.loads(ep.read_text(encoding="utf-8"))
data["id"] = name
data["profile"] = profile
ep.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
html = dst / "index.html"
s = html.read_text(encoding="utf-8")
s = s.replace('src="./gsap.min.js"', 'src="../cartoon-template/gsap.min.js"')
s = s.replace("from './cartoon_engine.js'", "from '../cartoon-template/cartoon_engine.js'")
html.write_text(s, encoding="utf-8")
PY

echo "Created animations/${NAME}/ (profile: ${PROFILE}, shared engine from cartoon-template)."
echo "Next:"
echo "  1. Edit animations/${NAME}/episode.json  (shots/dialogue; schema: docs/EPISODE_SCHEMA.md)"
echo "  2. ./scripts/make_episode.sh ${NAME}     # QC -> Hindi voice -> render -> contact sheet -> publish copy"
echo "  3. Inspect export/${NAME}-contact-sheet.png before publishing."
