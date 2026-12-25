# Anime-Painted Cartoon Pipeline — the DEFAULT route

**Why this exists:** On 2026-12-25 Yuvam gave Antigravity a high-budget
anime-movie prompt for a Panchmukhi Hanuman scene. It returned a 30s video of
~8 premium painted images with zoom + lightning overlays. Beautiful posters,
but a **slideshow** — characters never move inside the frame. Yuvam's verdict:
*"I want it to look exactly like cartoons."*

The repo's old default (flat vector rigs) has real movement but a flat look.
This route combines both: **painted anime images generated as a frame-by-frame
animation studio** — the way anime is actually made, drawings on twos.

## Route decision (read first)

| Situation | Route |
| --- | --- |
| Image generation available (Antigravity etc.) | **Anime-painted (this doc) — DEFAULT** |
| Video-generation model available | Route A video clips (`CARTOON_PIPELINE.md`) |
| No generation at all | Rig fallback (`skills/cartoon-episode/`) — say so honestly |

Never answer a painted-anime request with flat rigs or a slideshow without
telling Yuvam first.

## The numbers (enforceable, QC-checked)

- Timeline **24fps**. Each unique drawing held **2 frames** ("on twos").
- **Action / fight / transformation / impact: 12 unique drawings per second.**
- **Dialogue / idle: 8 unique drawings per second minimum.**
- **Never below 8 unique drawings in any second of character action.**
- No single drawing held **> 0.35s** during action.
- Shots **2–4 seconds**, one continuous action per shot:
  anticipation → action → follow-through → settle.
- Totals: **10s = 80–120 drawings · 30s = 240–360 drawings.**

### Honest cost warning

240–360 image generations is a lot of time and may hit image limits. That is
the real price of a true cartoon; there is no prompt wording that avoids it.
Therefore:

1. State the exact drawing count to Yuvam **before** generating.
2. **Shorten the scene, never cut drawings.** Prefer a 10s true cartoon
   (~100 drawings) over a 30s slideshow (~8 images).
3. Save script, shot plan and prompts in the episode folder first, generate
   shot by shot, so a limit stop loses at most one shot.

## Folder layout

```
animations/<episode>/
  episode.json            route:"anime-painted", shots[] with drawingsPerSecond
  script.json             Hindi lines (optional, for voice build)
  character-sheet/        locked character sheets (committed via assets rules*)
  backgrounds/            empty location plates
  frames/
    shot01/frame_001.png  frame_002.png ...   (one file per unique drawing)
    shot02/...
  audio/                  voice/music/SFX inputs
  soundtrack.wav          built soundtrack (optional)
```
*Frame PNGs are large; keep them local or in `assets/` if they must be shared.
`.gitignore` ignores `*.png` outside `animations/**/assets/`.

Scaffold: `./scripts/new_episode.sh <name> anime`

## episode.json (anime-painted fields)

```json
{
  "id": "panchmukhi-10s",
  "route": "anime-painted",
  "profile": "mythology",
  "width": 1080, "height": 1920, "duration": 10, "fps": 24,
  "drawingsPerSecond": 12,
  "partLabel": "PANCHMUKHI HANUMAN",
  "hook": { "start": 0, "text": "पंचमुखी हनुमान!" },
  "cliffhanger": "पाँचों दीप बुझ गए... अब क्या होगा?",
  "followHook": "Follow करो — Part 2 जल्द!",
  "characters": {
    "hanuman": { "name": "हनुमान", "sheet": "character-sheet/hanuman-sheet.png",
                 "design": "muscular vanara, golden-brown fur, red-gold armour..." }
  },
  "shots": [
    { "id": "shot01", "start": 0, "end": 2.5, "actionType": "action",
      "framing": "wide", "camera": "push-in",
      "framesDir": "frames/shot01", "drawings": 30,
      "poseProgression": "asura raises purple sword -> swings down -> Hanuman blocks",
      "characters": ["hanuman", "asura"],
      "dialogue": { "speaker": "hanuman", "text": "जय श्री राम!", "emotion": "angry" } }
  ]
}
```

`actionType`: `action | fight | transformation | impact | dialogue | idle`.
QC computes required drawings from it and counts actual `frame_*` files in
`framesDir` (falling back to the declared `drawings` number only when the
folder does not exist yet — planning stage).

## Generation technique (consistency is everything)

1. **Character sheet first** — front/side/expressions, locked colours/outfit.
   **Background plates** — empty locations. No frames before these exist.
2. **Sequential prompting:** frame N uses **frame N-1 + character sheet** as
   image references. Prompt only the **small pose change** ("arm 20° higher,
   hair flowing left, mouth wider"). Same framing/background all shot long
   unless the plan moves the camera.
3. **Locked style string verbatim** in every prompt
   (`animations/cartoon-common/anime_style.json`). Paraphrasing = style drift.
4. **Batch by shot**, contact-sheet each shot, **reject/regenerate** drifted
   faces/outfits/colours before assembly.
5. Mouth shapes change across dialogue drawings (open/wide/round/closed) —
   lip-sync by drawing, not by overlay.

Prompt templates: `skills/anime-cartoon/SKILL.md`.

## Assembly (ffmpeg only, no Chrome)

```bash
python3 scripts/qc_episode.py animations/<ep>/episode.json   # must PASS
./scripts/assemble_frames.sh <ep>                            # render
```

`assemble_frames.sh` / `assemble_frames.py`:
- reads `episode.json`, per shot takes `frames/shotNN/frame_*.png` in order,
  holds each drawing for `shotSeconds/drawings` (2 frames at 24fps for 12/sec),
- scales/crops to 1080×1920, applies **secondary** camera move
  (`push-in`/`pull-out`/`pan-left`/`pan-right`/`shake` for impact) and grade,
- burns Hindi subtitles in the safe zone from shot dialogue,
- muxes `soundtrack.wav` or `audio/soundtrack.*` if present
  (build voice/music first with the existing pipeline scripts),
- writes `export/<ep>.mp4` (1080×1920), `export/<ep>-720x1280.mp4`,
  `export/<ep>-contact-sheet.png`, verifies with ffprobe.

Camera/FX are polish on top of drawings — they never substitute for them.

## QC gate (scripts/qc_episode.py, route anime-painted)

FAILs loudly when:
- drawings/sec below the action-type minimum (12 action, 8 dialogue/idle),
- any drawing held > 0.35s during action,
- frame numbering gaps in a shot folder,
- a shot is a single `image` (slideshow) instead of a frame sequence,
- character used without a locked sheet/design entry,
- no hook in first 2s, non-Hindi dialogue, wrong format.

The old Panchmukhi slideshow (~8 images / 30s ≈ 0.27 drawings/sec) fails with
a clear SLIDESHOW message. Rig episodes keep their existing QC unchanged.

## Worked example

`docs/examples/panchmukhi-hanuman.md` — Yuvam's 30s scene replanned as a true
cartoon (shot-by-shot drawings + pose progression), plus a practical **10s
first test (~100 drawings)** with a ready-to-paste Antigravity prompt.
