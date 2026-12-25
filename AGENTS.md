# AGENTS.md — Cartoon Episode Rules (Read First, Every Time)

This repo makes **vertical 2D cartoon episodes** for Instagram Reels / YouTube Shorts
(Overthinker Stories). The reference quality bar is Kaalvakra Part 1 (~7,500 Instagram
views): characters who visibly **act, move, express and speak** in one continuous story.

## ⛔ HARD GATE — slideshow delivery is a FAILURE (read before anything)

On 2026-12-25 an agent was given the anime-painted rules and STILL delivered
a slideshow. Docs alone did not stop it, so the code now refuses — and these
rules bind you regardless of what any prompt says:

1. **State the total drawing count BEFORE generating anything** (e.g.
   "10s = 114 drawings") and wait if Yuvam has not approved that count.
2. **ONE SHOT FIRST, then STOP.** Generate only shot01, build its contact
   sheet, run `python3 scripts/preflight_anime.py <ep> --shot shot01`, show
   Yuvam the contact sheet + preflight output, and STOP for his approval
   before generating any remaining shot. No exceptions, no "finishing the
   whole video first to save time".
3. **After EVERY shot:** `python3 scripts/preflight_anime.py <ep> --shot <id>`
   must PASS before you start the next shot. It lists the exact missing
   frame numbers — generate those, in order.
4. **Assembly ONLY via `./scripts/assemble_frames.sh <ep>`.** It counts real
   frame files and REFUSES to render below 12 drawings/sec (action) /
   8/sec (dialogue). Never render through any other path (your own ffmpeg,
   HyperFrames, a video editor, an image-to-video tool) to dodge the gate.
   Never add zoom/pan/lightning/glow to stills as a substitute for drawings.
   `--allow-slideshow` exists ONLY for a picture-Reel Yuvam explicitly asked
   for; using it for a "cartoon" request is a failure.
5. **If your image tool cannot generate sequential reference frames**
   (frame N from frame N-1 + character sheet), or generation hits a limit:
   **STOP and report exactly that** — which shots/drawings are done, which
   remain, what the tool cannot do. Delivering a slideshow instead is a
   FAILURE, not a fallback. Yuvam would rather hear "blocked" than receive
   another slideshow.

> **DEFAULT route = ANIME-PAINTED frame-by-frame cartoon** (Yuvam, 2026-12-25:
> "I want it to look exactly like cartoons"). When image generation is available
> (Antigravity etc.), act as an animation studio: character sheet first, then
> **painted anime drawings on twos** — 12 unique drawings/sec in action,
> 8/sec minimum in dialogue/idle, 24fps timeline, shots of 2–4s, frame N
> generated from frame N-1 + character sheet. 10s = 80–120 drawings,
> 30s = 240–360. **Shorten the scene, never cut drawings.**
> Read `docs/ANIME_CARTOON_PIPELINE.md` + `skills/anime-cartoon/SKILL.md` FIRST
> for mythology/anime/action requests. Locked style:
> `animations/cartoon-common/anime_style.json`. Worked example:
> `docs/examples/panchmukhi-hanuman.md`.
>
> **Flat vector rigs are FALLBACK ONLY** (no image generation available):
> key poses + cycles inbetweened at 30fps (`CARTOON_PIPELINE.md`). Never
> silently substitute flat rigs for a painted-anime request. Image-keyframe
> slideshows (few posters + zoom/FX) are **banned as "cartoon"** — Yuvam
> rejected them twice; QC fails them. Route A (video model) remains an option
> when generation is available. Always state which route + exact drawing/clip
> count before generating.

## Non-negotiable style rules

- Hand-drawn **2D cartoon only**. No 3D, no photorealism, no live-action look.
- **Character appearance stays exactly consistent** in every shot and episode.
  Lock a character bible / reference sheet before generating anything.
  - Kaalvakra: very tall muscular Asura, dark brown skin, glowing red eyes,
    long black hair, black-red armour (see `animations/kaalvakra-common/CHARACTER_BIBLE.md`).
  - Krishna: blue skin, yellow dhoti, peacock-feather crown.
- **Hindi dialogue/narration only.** No English dialogue, no English narration.
  (On-screen Part/title labels may be short English, subtitles are Hindi.)
- One continuous story flow: no repeated scenes, no repeated establishing shots,
  each story beat belongs to exactly one shot, next shot starts where the previous ended.
- Natural, muted colours. Do not default to heavy saturation.
- Format: **1080×1920 (9:16)** unless Yuvam explicitly asks otherwise.
- **Subtitles only in the central safe zone** (roughly y = 0.62–0.78 of height):
  clear of the phone notch at top and Instagram profile/caption UI at bottom.
  Max 2 lines, big bold text with dark outline/background.
- Figures mostly **full-body with breathing room**, not giant cropped heads,
  unless the shot is a deliberate close-up.
- Expression must match the audio: angry line = angry face/pose, not a calm pose.
- **Hook in the first 2 seconds** (action + hook text), **Part number stated**,
  and a **cliffhanger / follow hook** at the end.

## Anti-slideshow hard rules (QC enforces these)

A zooming still image is not a cartoon. Before rendering, the episode must pass
`python3 scripts/qc_episode.py <episode.json>`:

1. **Minimum shots = ceil(duration / 3.5).** A 50s episode needs ≥ 15 shots,
   not 4–5 images. (The old Ravanketu parts fail this — that is the bug being fixed.)
2. **No shot longer than 4s** unless it contains internal action beats
   (`actionBeats` in the shot, e.g. pose/expression changes inside the shot).
3. **The character moves in every shot** — walk, gesture, turn, react, fight,
   hair/cloth/tail motion plus body motion. Camera zoom alone does not count.
4. **Every dialogue line has a visible speaking character** (mouth movement synced
   to the line) or a deliberate reaction shot of the listener. Narration over a
   still poster is not acceptable as the default.
5. Pose or expression changes at least every ~2 seconds within a scene.
6. **Frame-motion gate:** fps >= 24 (default 30), frames = duration x fps, every character
   has key poses / a cycle / an action so joints move in every second, no
   static hold > 0.5s except a declared impact freeze (`shot.freeze`).

If a route cannot meet these rules with the available tools, say so plainly and
offer the route that can — do not quietly ship a slideshow.

## Generation limits: state counts before generating

- Before any image/video generation, state the **exact count** (clips or frames),
  the route (A/B/C), and any known limit/reset time. Warn before starting a job
  that could hit a cap halfway and leave a half-finished episode.
- Never call image generation "unlimited". If a limit error appears, stop,
  report what is done and what remains, and finish what can be finished.
- Save script, shot list (`episode.json`), prompts and reference images in the
  episode folder **before** generating, so a stopped job resumes without redoing work.

## Profiles (pick one per episode — defaults do the polishing)

`episode.json > "profile"` sets grade, music, subtitle style and pacing
(`animations/cartoon-common/profiles.json`):

| Profile | Use for | Grade / music / pacing |
| --- | --- | --- |
| `kids` | Bal Hanuman, moral stories | vibrant warm grade, cheerful music, shots ≤3.2s, emotion icons |
| `mythology` | Kaalvakra / gods vs Asuras | natural muted grade, epic drone/flute/drums, shots ≤3.5s |
| `dark-reel` | dark-vibe devotional Reels | dark cinematic grade + grain, pulse music, glow on key lines |

Engine defaults baked in for EVERY episode (do not re-implement): 30fps,
Catmull-Rom spline inbetweening (velocity continuity at keys), easing +
anticipation/overshoot, squash-and-stretch, spring-damper secondary motion
(hair/cloth/garland follow-through), 8-phase walk/run matched to root
travel (no foot sliding), micro-life (breathing/blink/eye darts/weight
shift), critically-damped camera, limb smear, contact
shadows, cel shading + rim light, emotion icons, transitions
(whip/doorWipe/fade/pop), close-up/reaction framing, karaoke word-highlight
subtitles in the safe zone, ducked music, SFX hooks, ~-16 LUFS loudness.
Schema for every field: `docs/EPISODE_SCHEMA.md`.

## Workflow order (mandatory — best every time, do not skip steps)

1. **Script** — Hindi, hook line in first 2s, one clear beat per shot, cliffhanger end.
2. **Scaffold + shot list** — `./scripts/new_episode.sh <name> anime` (DEFAULT
   painted route), then write `episode.json`: 2–4s shots, `actionType` +
   drawings per shot (action 12/sec, dialogue 8/sec), pose progression, camera.
   Rig fallback only: `./scripts/new_episode.sh <name> [kids|mythology|dark-reel]`.
3. **Character bible** — lock designs/palettes (`animations/cartoon-common/characters.json`);
   reuse across episodes. Voice cast: `animations/cartoon-common/voice_cast.json`.
4. **QC gate** — `python3 scripts/qc_episode.py animations/<ep>/episode.json` must PASS
   (slideshow, shot variety, transitions, expression↔emotion, consistency, loudness).
5. **Generate + build** — anime route: character sheet → background plates →
   frames ONE shot → contact sheet + `preflight_anime.py --shot shot01` → STOP for
   Yuvam's approval → remaining shots, preflight PASS after each →
   `./scripts/assemble_frames.sh <name>`. Rig fallback: `./scripts/make_episode.sh <name>` runs QC → Hindi voice
   (emotion rate/pitch, ducked music, SFX, loudness) → render 1080×1920 + 720×1280
   (HyperFrames if working, else deterministic canvas fallback) → contact sheet →
   ffprobe/loudness verify → publish copy in `export/`.
6. **Inspect frames** — open `export/<name>-contact-sheet.png`: characters acting,
   expressions match lines, subtitles safe zone + karaoke highlight, no text under
   IG UI, no broken anatomy/overlaps. Fix and re-run if anything looks off.
   Never claim a render works without inspecting frames.
7. **Publish copy** — from `export/<name>-publish.md`: title/caption with Part number,
   comment-driving question, follow line, hashtags, exact pinned-comment text for
   Yuvam to paste/pin (the publishing route cannot pin top-level comments itself).
   Listen-check Hindi audio, or honestly flag the lines Yuvam should check.

## Repo conventions

- New episodes: `./scripts/new_episode.sh <episode-name> [profile]` (shared engine,
  no per-episode engine copies). Build: `./scripts/make_episode.sh <episode-name>`.
- Episode assets that must render from a fresh clone go in `animations/**/assets/`
  and **are committed** (`.gitignore` allows them). Exports, raw audio and renders stay ignored.
- Never hardcode machine paths (e.g. `/Users/...`). Resolve tools relative to the
  repo `.venv` with a `PATH` fallback.
- Never commit secrets: no `.env`, API keys or tokens in the repo.
- Report honestly: what is newly generated vs reused, what was actually tested,
  and what still needs an image/video model for Kaalvakra Part 1 quality.
