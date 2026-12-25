# Skill: Anime-Painted Cartoon Episodes (DEFAULT route)

Use this skill for **every mythology / anime / action cartoon request** when image
generation is available (Antigravity image model, or any image tool). This is the
default route because Yuvam wants videos that look **exactly like cartoons**:
premium painted anime look **and** real frame-by-frame movement.

The flat vector rig route (`skills/cartoon-episode/`) is a **fallback only** for
when no image generation is available at all. Never silently substitute rigs or
slideshows for a painted-anime request.

Full pipeline + worked example: `docs/ANIME_CARTOON_PIPELINE.md`,
`docs/examples/panchmukhi-hanuman.md`. Locked style preset:
`animations/cartoon-common/anime_style.json`.

## The one rule that makes it a cartoon

A cartoon is **many drawings**, not a few beautiful posters with zoom.

| Shot type | Unique drawings / second | Timeline |
| --- | --- | --- |
| Action / fight | **12** | 24fps, each drawing held 2 frames ("on twos") |
| Transformation / impact | **12** (+ impact frames) | 24fps |
| Dialogue / idle | **8 minimum** | 24fps |

- **NEVER below 8 unique drawings in any second of character action.**
- Math: **10s Reel = 80–120 drawings. 30s = 240–360 drawings.**
- That count is real time/cost in image generation. State it to Yuvam **before**
  generating. If it is too much: **shorten the scene, never cut drawings.**
  A 10s true cartoon beats a 30s slideshow every time.
- One image held > 0.35s during action = slideshow. QC fails it.

## Workflow (mandatory order)

1. **Script + shot breakdown.** Shots of **2–4s**, each shot = **ONE continuous
   action** (anticipation → action → follow-through → settle). Per shot write:
   seconds, action type, drawings needed, pose progression, camera, dialogue.
   Save as `animations/<ep>/episode.json` (`"route": "anime-painted"`) **before**
   generating anything, so a stopped job resumes cleanly.
2. **Character sheet first.** One sheet per character: front view, side view,
   4–6 expressions, locked colours, outfit, jewellery, weapons. Save in
   `animations/<ep>/character-sheet/`. Also generate **background plates**
   (empty locations) into `animations/<ep>/backgrounds/`.
3. **Generate frames shot by shot, sequentially.** Frame N is generated using
   **frame N-1 + the character sheet as references**. The prompt describes only
   the **small pose change** from the previous frame. Identical framing and
   background within a shot unless the plan says the camera moves.
   Save as `animations/<ep>/frames/shotNN/frame_001.png`, `frame_002.png`, …
4. **Consistency check per shot.** Build a contact sheet of the shot; reject and
   regenerate any frame where face, design, outfit, colours or background drift.
   Do not assemble a shot with a drifted frame in it.
5. **QC gate.** `python3 scripts/qc_episode.py animations/<ep>/episode.json`
   must PASS (drawings/sec, max hold, frame gaps, hook, Hindi dialogue).
6. **Assemble.** `./scripts/assemble_frames.sh <ep>` — ffmpeg only: holds each
   drawing 2 frames at 24fps, secondary camera move + FX, safe-zone subtitles,
   voice/music/SFX, renders 1080×1920 + 720×1280 + contact sheet into `export/`.
7. **Inspect + publish copy.** Open the contact sheet, check movement poses,
   subtitles in safe zone, hook/end hook. Give Yuvam title/caption/pinned comment.

## Prompt templates (copy verbatim, fill placeholders)

Locked style string + negative prompt live in
`animations/cartoon-common/anime_style.json`. Paste them **word-for-word** into
every prompt. Never paraphrase the style between frames.

### 1. Character sheet
```
Character reference sheet, {CHARACTER_NAME}, {LOCKED_DESIGN: age/build/skin/hair/
eyes/outfit colours/jewellery/weapon}, front view, side view, and six facial
expressions (calm, angry, shouting, surprised, determined, smiling) on one sheet,
same character in every panel, neutral dark background, {STYLE_STRING}.
Negative: {NEGATIVE_PROMPT}
```

### 2. Background plate
```
Empty background plate, no characters, {LOCATION: e.g. ancient underground
kingdom, stone pillars, five ritual flames, dramatic god rays}, wide vertical
composition with clear empty centre space for characters, {STYLE_STRING}.
Negative: {NEGATIVE_PROMPT}
```

### 3. Sequential frame (the workhorse — one per drawing)
```
Use the attached previous frame and character sheet as exact references.
Same character, same face, same outfit, same colours, same background,
same camera framing. ONLY change: {SMALL_POSE_CHANGE: e.g. "right arm raised
20 degrees higher, sword tilting back, hair flowing slightly left, mouth
opening wider"}. {STYLE_STRING}. Negative: {NEGATIVE_PROMPT}
```
First frame of a shot: reference the character sheet + background plate instead
of a previous frame, and state the starting pose + framing fully.

### 4. Transformation / impact frame
```
Use the attached previous frame and character sheet as exact references.
Same character and background. ONLY change: {TRANSFORMATION_STEP: e.g. "second
face emerging on the left shoulder, golden divine energy expanding outward,
speed lines radiating, debris lifting"}. Impact frame, dramatic anime
cinematography, {STYLE_STRING}. Negative: {NEGATIVE_PROMPT}
```

## Hard rules

- Hindi dialogue/narration only; subtitles Hindi, central safe zone
  (y ≈ 0.62–0.78), hook in first 2s, Part number + follow hook for series posts.
- Expression matches audio. Full-body with breathing room unless deliberate close-up.
- State the **exact drawing count** before generating; never call image
  generation unlimited; if a limit hits, stop, report done vs remaining.
- Camera zoom/pan, lightning overlays and glow are **polish**, never movement.
  If a shot has < 8 drawings/sec it is a slideshow — say so, do not ship it
  as a cartoon.
- No text/watermark inside generated frames; subtitles are added in assembly.
