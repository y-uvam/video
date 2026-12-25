---

> **FALLBACK ROUTE.** The DEFAULT cartoon route is anime-painted
> (`skills/anime-cartoon/SKILL.md`, `docs/ANIME_CARTOON_PIPELINE.md`): painted
> drawings on twos when image generation is available. Use this flat rig
> skill only when no image generation is available, and tell Yuvam so.
name: cartoon-episode
description: Produce a vertical 2D cartoon episode (Hindi, 1080x1920) that is genuinely animated — acting/speaking characters, not a slideshow — via video-model clips, image-model keyframes, or code-drawn canvas rigs.
---

# Cartoon Episode Skill

Use for every new episode/Reel/Short in this repo. Read root `AGENTS.md` first;
its anti-slideshow rules and QC gate are mandatory.

## Step 0 — Pick the route and state the count

| Route | Available tool | Output | Quality note |
| --- | --- | --- | --- |
| A | Video-generation model | 2–5s image-to-video clips, chained | Closest to Kaalvakra Part 1 |
| B | Image model only | Sequential keyframes every 0.8–2s + HyperFrames camera/FX | Cartoon storybook motion, no in-frame lip-sync |
| C | No generation model | Code-drawn rigs in `animations/cartoon-template/` | Real pose/expression/mouth/walk animation, flat vector look |

Before generating, tell Yuvam: route, exact clip/frame count, total duration,
and any known generation limit. Wait for go-ahead on large batches.

## Step 1 — Script (Hindi only)

- Hook line/action inside the **first 2 seconds** (question, danger, or wonder).
- Short spoken lines (one idea per line, ~3–6s each). Dialogue, not essay narration.
- End on a **cliffhanger** + follow hook. State the Part number.
- Save as `script.json` (`lines: [{speaker, text, pause}]`) for the audio builder.

## Step 2 — Profile + shot list (`episode.json`)

Scaffold with a profile: `./scripts/new_episode.sh <name> [kids|mythology|dark-reel]`
(profile = grade/music/subtitle/pacing defaults, `animations/cartoon-common/profiles.json`),
then edit `episode.json` (full schema: `docs/EPISODE_SCHEMA.md`).
Rules: min shots = ceil(duration/3.5); no shot > 4s without `actionBeats`;
at least one `framing:"closeup"|"reaction"` shot; at least two transition
types (`whip|doorWipe|fade|pop`); every dialogue line tagged with `emotion`
+ `intensity`; character `expression` must match the line emotion; `emotion`
icons (sweat/anger/heart/zzz/stars/question) on big reactions; `followHook`
at the end. Characters keep the same screen side unless the story moves them
on screen. Engine defaults (easing, squash-stretch, secondary motion,
shadows, rim light, karaoke subtitles) apply automatically — never
re-implement them per episode.

## Step 3 — Character bible / reference (lock before generating)

One reference sheet per recurring character; reuse it in every shot/episode.

**Reference-sheet prompt template (Route A/B):**
```text
Character reference sheet, hand-drawn 2D cartoon, clean ink outlines, flat cel shading,
natural muted colours, plain light background, full body, front view + side view +
three expressions (neutral, angry, happy) of the SAME character:
[CHARACTER: e.g. Kaalvakra — very tall muscular Asura, dark brown skin, glowing red
eyes, long black hair past shoulders, black-red layered armour with bronze trim,
maroon waist cloth]. No 3D, no photorealism, no text, no watermark.
```

## Step 4A — Video-model clips (Route A)

One action per clip, 2–5s. Chain clips: each clip's start pose = previous clip's
end frame (use the previous end frame as the input image where the tool allows).

**Image-to-video shot prompt template:**
```text
Hand-drawn 2D cartoon animation, 9:16 vertical, natural muted colours, detailed
Indian mythology background: [BACKGROUND]. Start exactly from the input frame:
[CHARACTER] on the [left/right] of frame, [START POSE]. Action: [ONE ACTION,
e.g. raises his mace and roars / walks toward camera / turns with angry expression].
Camera: [slow push-in / pan left / slight shake on impact]. Expression matches the
line. Hindi dialogue, clear pronunciation, synced lip movement: "[HINDI LINE]".
Keep the character design, outfit, colours and screen position exactly consistent
with the reference. No scene change, no repeated action, no English dialogue,
no subtitles, no text, no watermark, no 3D, no photorealism.
```

## Step 4B — Sequential keyframes (Route B)

Generate frames as one continuous scene, pose/expression changing a little each
frame (a beat every 0.8–2s). Assemble in HyperFrames with slow zoom/pan,
short crossfades, FX and safe-zone subtitles. Say plainly: this is frame-sequence
cartoon motion, not true in-frame animation.

**Keyframe prompt template (continuity lock):**
```text
Hand-drawn 2D cartoon frame, 9:16 vertical, clean ink outlines, flat cel shading,
natural muted colours. Same character design, outfit, palette, background and
screen position as the reference/previous frame — change ONLY this: [POSE/
EXPRESSION CHANGE, e.g. right arm now raised pointing at the sun, mouth open
speaking, eyebrows up in surprise]. Full body with breathing room, face fully
visible, empty space in lower third for subtitles. No text, no watermark,
no 3D, no photorealism, no extra characters.
```

**Negative prompt (all routes):**
```text
3D render, photorealistic, live action, morphing face, changing outfit or colours,
extra limbs, extra fingers, deformed hands, duplicate character, English text,
subtitles baked in, watermark, logo, blurry, oversaturated neon colours
```

## Step 4C — Frame-by-frame rigs (DEFAULT route)

Author key poses + cycles; engine spline-inbetweens every joint every frame at
30fps default (10s=300 frames, ~33s=1000; QC gate >=24). Smoothness defaults:
spring-damper hair/cloth, 8-phase walk/run matched to root travel (no foot
sliding), micro-life, damped camera, limb smear. Measure:
`node scripts/smoothness.mjs animations/<ep>/episode.json` (jerk, lower=smoother). Per character: `"cycle":{"name":"walk"}`
for locomotion/idle/talk/roar/bow/wave + `"keys":[{"t":0,"pose":"crouch"},
{"t":0.5,"pose":"raiseArm","ease":"anticipate"}]` for acting. Pose library
and joint format: docs/EPISODE_SCHEMA.md. Proof: animations/kaalvakra-flow-demo/.
Image-keyframe route (4B) is slideshow-risk — only with explicit
`"allowKeyframeMode": true` and Yuvam's agreement.

Use `animations/cartoon-template/` (`episode.json` + `cartoon_engine.js`).
Characters are parameterized rigs: breathing/bob, head tilt, arm poses
(idle/point/raise/attack/pray/wave/scared), walk cycle, blink, mouth flap while
speaking, expressions (neutral/angry/happy/sad/surprised), hair/tail/cloth sway,
parallax backgrounds (forest_dawn, palace, battlefield, sky_divine), camera
pan/zoom/shake, impact frames, speed lines, glow, particles, safe-zone subtitles.
Add new characters in `episode.json` under `characters` (palette + accessories:
crown, tail, sari, armour, beard, tilak, peacock feather).

## Step 5 — Voice + music + SFX (Hindi only, one command does it)

Cast + emotion presets: `animations/cartoon-common/voice_cast.json`.
`scripts/build_voice.py` (run automatically by make_episode) synthesizes each
line at its episode.json timing with emotion rate/pitch (panic faster/higher,
sleepy slower/lower, moral warm), ducks profile music under dialogue, fires
SFX hooks (transitions/impact/door/sleepy + explicit `shot.sfx`), caches
lines by hash, and normalizes to ~-16 LUFS. Listen-check Hindi pronunciation
before publishing; if you cannot listen, say so and name the lines to check.

## Step 6 — Subtitles (safe zone)

From `timing.json` dialogue: Hindi text, max 2 lines, big bold with outline,
centred around y = 0.62–0.78 of frame height. Never under the notch (top) or
Instagram profile/caption UI (bottom ~20%). Show each line once, synced to audio.

## Step 7 — Assemble and render (ONE COMMAND)

```bash
./scripts/make_episode.sh <episode>            # QC -> voice -> render -> contact sheet -> verify -> publish copy
./scripts/make_episode.sh <episode> --renderer canvas   # force deterministic canvas render
```

Outputs in `export/`: `<ep>.mp4` (1080×1920), `<ep>-720x1280.mp4`,
`<ep>-contact-sheet.png`, `<ep>-publish.md`. HyperFrames is used when it
works; otherwise the canvas fallback (`scripts/render_canvas.mjs`, same
engine) renders deterministically without Chrome. Inspect the contact sheet
at every shot join: no repeated beat, no character drift, subtitles in safe
zone with karaoke highlight, end card above IG UI.

## Step 8 — QC gate (must PASS before calling it done)

```bash
python3 scripts/qc_episode.py animations/<episode>/episode.json
```

Fails on: too few shots (slideshow), shot > 4s without action beats, missing
2s hook, no close-up/reaction shot, <2 transition types, dialogue without a
speaking/reaction character, expression↔emotion mismatch, missing character
consistency fields, invalid profile, over-long subtitles, non-vertical
format, missing Part/cliffhanger, audio loudness out of range. Fix and
re-run; do not render around a FAIL.

## Step 9 — Publish copy

Provide: title (Part number clear), caption with devotional hook + comment-driving
question + follow line + hashtags, and the exact pinned-comment text for Yuvam
to paste and pin himself. Verify the post is live as a vertical Reel/Short
(not a 16:9 video) before reporting done.
