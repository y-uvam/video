# Cartoon Pipeline — Proper Animated Episodes (Not Slideshows)

> **DEFAULT ROUTE (2026-12-25): ANIME-PAINTED frame-by-frame.**
> Painted anime drawings on twos (12 drawings/sec action, 8/sec dialogue,
> 24fps), character sheet first, sequential frame generation.
> **Read `docs/ANIME_CARTOON_PIPELINE.md` + `skills/anime-cartoon/SKILL.md` first.**
> The rig system below is the **fallback** for when no image generation is
> available — real movement, flat look. Never present rigs or slideshows as
> the painted cartoon Yuvam asked for.

**Problem this fixes:** the Ravanketu parts were 44–53s videos built from only
4–5 still images with Ken Burns zoom. That is a slideshow, however nice the art.
Cartoons (Doraemon/Shinchan style, and Kaalvakra Part 1) work because characters
**act**: pose, expression and mouth change every 1–3 seconds inside one story flow.

**Honest limit:** Kaalvakra Part 1 (~7,500 Instagram views) was generated with a
true video-generation model. This repo has HyperFrames + FFmpeg + Edge TTS +
Whisper — no image/video model. So pick the route by what tool is available:

## FALLBACK route — frame-by-frame rig cartoon (no image generation available)

Yuvam's requirement (2026-12-24): complete cartoon flow like Doraemon — many
images joined so it looks like a real cartoon. The math: **30fps => 10s = 300
frames, ~33s = 1000 frames.** Generating 240-1000 separate AI images would
break character consistency (every image morphs a little). Studios solve this
with rigs, and so does this repo:

1. Animator authors **key poses** (joint angles at key times) + reusable
   **cycles** (walk/run/idle/talk/roar/bow/wave) per character in episode.json.
2. Engine (`animations/cartoon-common/cartoon_engine.js`) **inbetweens every
   joint on every frame** at 30fps (spline inbetweening) with easing, anticipation, overshoot,
   squash-stretch and arcs. Secondary motion (hair strands, sash, garland,
   cloth) lags the body. Lip-sync mouth shapes come from the Hindi line
   itself (viseme classes per akshar).
3. Same rig every frame = design can never drift. Zero AI images needed.

Proof scene: `animations/kaalvakra-flow-demo/` (11s = 330 frames @30fps: walk-in,
arm raise, Yagya fire flare/die, lip-sync roar, sages run, impact freeze).
Build: `./scripts/make_episode.sh kaalvakra-flow-demo --renderer canvas`

**Smoothness defaults (2026-12-24, Yuvam: "flow aur smooth karo"):** 30fps
default (QC gate still >=24); Catmull-Rom spline inbetweening with velocity
continuity at keys (no direction snaps); spring-damper secondary motion
(hair/cloth/sash/garland/bell follow-through from root+lean velocity);
8-phase walk/run with hip sway, shoulder counter-rotation, toe/heel roll
and stride+cadence matched to root travel (no foot sliding); micro-life
always on (breathing, smooth blink, eye darts, weight shift); critically-
damped camera + decaying shake; subtle limb smear/motion-blur ghost;
viseme lip-sync gliding over 2-3 frames with continuous jaw; smooth-noise
FX (no random jitter). Measure any episode:
`node scripts/smoothness.mjs animations/<ep>/episode.json` (joint jerk
rad/s^3, lower = smoother; foot-slide ratio ~1.0 = planted feet).

Authoring a full episode scene-by-scene:
- Split story into shots of 2-4s, one beat each, continuous flow.
- Per character per shot: `cycle` for locomotion/idle life + `keys` for acting
  (pose library: idle, walkContactL/Pass/R, run*, point, raiseArm, roar,
  threaten, bow, pray, sit, standTall, punchWind/Hit, swordWind/Slash,
  recoil, scared, fall, crouch, hold, wave — or raw joint objects).
- Keys every 0.4-0.9s during acting; ease `anticipate` into big moves,
  `outBack` into hits, `hold` only for declared impact freeze.
- Backgrounds: ashram, forest_dawn, palace, battlefield, sky_divine, room,
  library (layered parallax). Props: yagya (live fire flare/die), door, book.
- QC frame-motion gate enforces: fps>=24, frames=duration*fps, joints move
  every second, no static hold >0.5s, image shots FAIL unless
  `"allowKeyframeMode": true`.

## Other routes (not default)

### Route A — Video model available (best quality)
Shot-by-shot image-to-video clips, 2–5s each, chained (next clip starts from
previous clip's end frame), character reference sheet locked, one action per
clip, Hindi dialogue line in the prompt. Prompt templates:
`skills/cartoon-episode/SKILL.md`. Assemble clips + subtitles in HyperFrames/FFmpeg.

### Route B — Image keyframes (SLIDESHOW-RISK, not default)
Yuvam rejected this as a slideshow (2026-12-24). QC now fails image shots
unless the episode explicitly sets `"allowKeyframeMode": true`.
Sequential cartoon keyframes: same design/palette/screen side, pose or
expression changes every 0.8–2s (14 frames ≈ 30–50s episode). Assemble with
camera pan/zoom, crossfades, FX, safe-zone Hindi subtitles. This is cartoon
storybook motion — characters do not lip-sync inside a frame. Say so honestly.
Put frames in `animations/<episode>/assets/` — they are committed now
(`.gitignore` allows `animations/**/assets/*.jpg|png`), so a fresh clone renders.
Engine support is built in: set `"route": "B"` and per shot
`"image": "assets/01.jpg"` (+ optional `"imageFocusY": 0.42`); the same
one-command pipeline (`./scripts/make_episode.sh <name>`) animates camera
pan/zoom/shake over each keyframe with FX (embers/fire/smoke/divine/glow/
impact/sparkles), transitions, karaoke safe-zone subtitles, hook/end cards,
Hindi voice + SFX (drums/thunder/fire/conch/bell) and QC (image files must
exist, every image shot needs actionBeats). Reference implementation:
`animations/kaalvakra-part2/` (28 keyframes, Part 1 reference sheet locked).

### Route C — Frame-by-frame rigs (the DEFAULT above)
Code-drawn character rigs: `animations/cartoon-common/cartoon_engine.js`
(template folder keeps a re-export shim for old episodes).
Real animation: walk cycle, arm poses (point/raise/attack/pray/wave/scared),
blink, mouth flap synced to dialogue, expressions, hair/tail/cloth sway,
parallax backgrounds (forest_dawn, palace, battlefield, sky_divine), camera
moves/shake, impact frames, speed lines, glow, particles, safe-zone subtitles,
hook + end cards. Flat vector look — not painted art, but genuinely animated.
Demo: Bal Hanuman Part 1 (28s, 10 shots) in the template's `episode.json`.

## Profiles — best defaults every time

| Profile | Use for | Defaults |
| --- | --- | --- |
| `kids` | Bal Hanuman, moral stories | vibrant warm grade, cheerful ducked music, karaoke subtitles (yellow highlight), shots ≤3.2s, emotion icons |
| `mythology` | Kaalvakra, gods vs Asuras | natural muted grade, epic drone/flute/drums, gold karaoke highlight, shots ≤3.5s |
| `dark-reel` | dark-vibe devotional Reels | dark cinematic grade + grain, pulse music, glow bursts, shots ≤3.0s |

Engine defaults for every episode: easing/anticipation/overshoot,
squash-and-stretch, secondary motion (bell/hair/cloth/tail/whiskers),
contact shadows, cel shading + rim light, blink variety, intensity-aware
mouth shapes, emotion icons, transitions (whip/doorWipe/fade/pop),
close-up/reaction framing, karaoke word-highlight subtitles in the safe
zone, SFX hooks, ~-16 LUFS loudness. Full field schema: `docs/EPISODE_SCHEMA.md`.

## Make an episode (ONE COMMAND)

```bash
./setup.sh                                        # once: Node deps + .venv + fonts check
./scripts/new_episode.sh kaalvakra-part2 mythology  # scaffold (profile: kids|mythology|dark-reel)
# edit animations/kaalvakra-part2/episode.json    # shots/characters/dialogue/emotion
./scripts/make_episode.sh kaalvakra-part2         # QC -> voice -> render -> contact sheet -> verify -> publish copy
# inspect export/kaalvakra-part2-contact-sheet.png, then publish export/kaalvakra-part2.mp4
```

`make_episode.sh` fails loudly with the next step if a tool is missing,
uses HyperFrames when it works and the deterministic canvas renderer
(`scripts/render_canvas.mjs`) otherwise, and always outputs 1080×1920 +
720×1280 MP4s, a contact sheet, ffprobe/loudness verification and
`export/<ep>-publish.md`. Flags: `--renderer auto|canvas|hyperframes`,
`--fps 24` (default from episode.json), `--skip-voice` (reuse soundtrack.wav).

`episode.json` shot fields: `start/end`, `background`, `camera`
(zoom0/zoom1/panX/panY/shake), `fx` (sparkles/embers/speed_lines/glow/impact/rain),
`characters` (id, x0→x1, ground0→ground1, scale, facing, pose, expression,
action idle/walk/run/fly/float/bounce/crouch, speaking), `dialogue`
(speaker/text/start/end), `actionBeats`. Characters are defined once under
`characters` (palette + crown/tail/sari/armour/beard/tilak/peacock/sunHalo/
longHair/glowEyes/child) and stay identical in every shot — that is the
consistency lock for Route C. Keep `index.html` `data-duration` = episode duration.

Voice cast (Hindi only): `animations/cartoon-common/voice_cast.json` —
narrator, kaalvakra, asura, brahma, krishna, shiva, hanuman, surya, rishi,
child, anjana, boy, robot, ravanketu, devyani + emotion presets
(panic/excited/sleepy/angry/warm…). `scripts/build_voice.py` builds the
soundtrack from episode.json dialogue timing (cached lines, ducked profile
music, SFX hooks, loudness normalization). Run `./setup.sh` once; no machine paths.

## QC checklist (before calling anything done)

- [ ] `scripts/qc_episode.py` PASS (shot count, ≤4s shots, 2s hook, speaking
      characters, Part + cliffhanger, vertical format)
- [ ] Snapshot frames inspected: characters visible, acting, expressions match
      dialogue, full-body with breathing room
- [ ] Subtitles inside safe zone (y 0.62–0.78H), max 2 lines, synced, shown once
- [ ] Hook text in first 2s; end card above Instagram UI (centred ~0.72H)
- [ ] Hindi audio listened to (or honestly flagged as unchecked)
- [ ] Generation route + count stated to Yuvam before generating (A/B/C)
- [ ] Publish copy ready: Part number, comment question, follow line, hashtags,
      exact pinned-comment text for Yuvam to paste/pin

## Paste-ready prompt for Antigravity (Yuvam: copy this)

```text
Read AGENTS.md, CARTOON_PIPELINE.md, docs/EPISODE_SCHEMA.md and
skills/cartoon-episode/SKILL.md in this repo and follow them exactly.
Make a new cartoon episode:
Story: [apni story yahan likho, e.g. Kaalvakra Part 2 — Kaalvakra builds his
Asura army, destroys the Rishis' yagyas, sages go to Krishna in Dwarka]
Part: [2]   Duration: [45-60 seconds]   Format: vertical 1080x1920.
Profile: [mythology / kids / dark-reel]
Rules: hand-drawn 2D cartoon only (no 3D/photoreal), Hindi dialogue only,
character designs exactly consistent (Kaalvakra: very tall muscular Asura,
dark brown skin, glowing red eyes, long black hair, black-red armour; Krishna:
blue skin, yellow dhoti, peacock-feather crown), hook in first 2 seconds,
cliffhanger + follow hook at end, karaoke subtitles only in central safe zone.
NO SLIDESHOW: minimum shots = ceil(duration/3.5), no shot over 4 seconds
without action beats, at least one close-up/reaction shot, at least two
transition types, dialogue emotion tags matching character expressions,
character moves and speaks on screen in every dialogue shot.
First tell me which route you will use (A video model / B image keyframes /
C code rigs) and the exact clip/frame count, then wait for my go-ahead.
Then: ./scripts/new_episode.sh <name> <profile>, write episode.json, and build
with ONE command: ./scripts/make_episode.sh <name> (QC must PASS). Show me the
contact-sheet frames and publish copy (Part number + pinned comment text).
Do not claim a render works unless you inspected frames. Do not commit secrets.
```

## Known remaining gaps (honest)

- Route C art is flat vector rigs. Painted Kaalvakra Part 1 quality still needs
  Route A (video model) or B (image model) frames/clips dropped into `assets/`.
- Ravanketu part images are not in git history (old `.gitignore` blocked them).
  Copy the local `assets/*.jpg` into `animations/ravanketu/assets/` and commit —
  paths/subtitles/hook/end-card are already fixed for when they land.
- Ravanketu shots are still 7–20s stills; they will FAIL the new QC until
  re-cut into ≥15 shots with action beats or regenerated via Route A/B.
- Edge TTS Hindi pronunciation must be listen-checked before publishing.
