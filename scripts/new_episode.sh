#!/usr/bin/env bash
# Scaffold a new cartoon episode from animations/cartoon-template/.
# Usage: ./scripts/new_episode.sh <episode-name> [kids|mythology|dark-reel]
#   e.g. ./scripts/new_episode.sh kaalvakra-part2 mythology
#        ./scripts/new_episode.sh bal-hanuman-part2 kids
# Profile sets grade/music/subtitle/pacing defaults (cartoon-common/profiles.json).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="${1:-}"
PROFILE="${2:-mythology}"
if [[ -z "$NAME" ]]; then
  echo "Usage: ./scripts/new_episode.sh <episode-name> [kids|mythology|dark-reel]" >&2
  exit 1
fi
case "$PROFILE" in kids|mythology|dark-reel) ;; *)
  echo "Error: profile must be kids, mythology or dark-reel (got: $PROFILE)" >&2; exit 1;;
esac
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
