# Worked Example — Panchmukhi Hanuman as a TRUE cartoon

Yuvam's 30s Panchmukhi video (2026-12-25) had premium painted images but only
~8 of them with zoom/lightning FX = slideshow. This is the same scene replanned
under `docs/ANIME_CARTOON_PIPELINE.md`: painted anime drawings on twos,
12 drawings/sec in action, 8/sec in dialogue, 24fps timeline.

## Full 30s version — 338 drawings

| Shot | Time | Type | Drawings | Pose progression (one continuous action) | Camera |
| --- | --- | --- | --- | --- | --- |
| 01 | 0–3.0s | action | 36 | Asura anticipation crouch → purple sword raises overhead → swings down in arc → speed lines peak | push-in |
| 02 | 3.0–5.5s | action | 30 | Hanuman lands into frame (dust burst) → forearm rises → sword clashes on arm guard → sparks, both strain | static, impact shake on clash |
| 03 | 5.5–8.0s | fight | 30 | Hanuman pushes sword aside → asura stumbles back 3 steps → recovers, snarls, raises free hand | pan right following asura |
| 04 | 8.0–10.5s | action | 30 | Asura gestures → five coloured flames ignite one by one around him → flames grow, light flickers on pillars | pull-out reveal |
| 05 | 10.5–13.0s | dialogue | 20 | Hanuman close-up: eyes narrow → jaw sets → mouth shapes for "जय श्री राम!" → head lifts | slow push-in |
| 06 | 13.0–16.0s | transformation | 36 | Golden energy gathers at chest → expands in waves → fur/hair lifts → aura ring bursts outward, debris rises | pull-out |
| 07 | 16.0–19.0s | transformation | 36 | Faces emerge ONE BY ONE: Narasimha (left) → Garuda (right) → Varaha → Hayagriva, each with its own expression snap | slow rotate feel via framing shift |
| 08 | 19.0–21.5s | impact | 30 | Panchmukhi roar: all five mouths open in sequence → shockwave ring → pillars crack, dust falls | shake, then settle |
| 09 | 21.5–24.0s | action | 30 | Five faces turn to five flames → simultaneous blow → flames stretch, shrink, extinguish in slow motion, smoke curls | static wide |
| 10 | 24.0–27.0s | fight | 36 | Hanuman leaps (anticipation crouch → launch → mace overhead) → mace slams down → golden explosion impact frames | follow pan up, shake on hit |
| 11 | 27.0–30.0s | dialogue | 24 | Smoke clears → Panchmukhi stands victorious, aura calming → end hook pose + follow text in assembly | slow push-in |

**Total: 338 unique drawings.** That is the honest price of 30s. Generate shot
by shot; contact-sheet each shot; reject drifted faces/outfits.

Per-shot generation: first frame from character sheet + background plate,
every next frame from **previous frame + sheet**, prompt only the small pose
change (templates in `skills/anime-cartoon/SKILL.md`). Locked style string
verbatim from `animations/cartoon-common/anime_style.json`.

## ⛔ MANDATORY FIRST TEST — ONE SHOT ONLY (2.5s, 30 drawings)

Do NOT start with the 10s/114-drawing prompt below. On 2026-12-25 an agent
given the full prompt still delivered a slideshow. Prove the system on ONE
shot first, show Yuvam, and stop. Only after he approves shot01 do you run
the 10s version.

```
Read AGENTS.md, docs/ANIME_CARTOON_PIPELINE.md and skills/anime-cartoon/SKILL.md
in this repo and follow them exactly, including the HARD GATE section.
ONE-SHOT TEST ONLY: Panchmukhi Hanuman vs Asura, underground kingdom.
Do NOT make a full video. Do NOT generate any shot except shot01.

- Scaffold: ./scripts/new_episode.sh panchmukhi-10s anime
- Character sheet FIRST: Hanuman (incl. Panchmukhi form: Hanuman centre,
  Narasimha, Garuda, Varaha, Hayagriva faces) and the Asura (purple sword),
  plus one underground-kingdom background plate. Lock designs/colours/outfits.
- Locked style string + negative prompt VERBATIM from
  animations/cartoon-common/anime_style.json in every image prompt.
- shot01 ONLY: 0-2.5s action, exactly 30 drawings (12/sec): asura swings
  purple sword in an arc, Hanuman lands into frame, blocks with forearm,
  sparks. Anticipation -> swing -> clash -> strain, pose changing a little
  in EVERY drawing. Save frames/shot01/frame_001.png ... frame_030.png.
- Generate SEQUENTIALLY: frame N from frame N-1 + character sheet as
  references; prompt only the small pose change; identical framing and
  background. No zoom/pan/lightning instead of drawings.
- Then STOP. Show me: (1) the shot01 contact sheet, (2) the output of
  python3 scripts/preflight_anime.py panchmukhi-10s --shot shot01
  (must PASS: 30/30 drawings, 12.0/sec, no missing frames).
- Do not assemble a video, do not generate shot02-05, until I approve.
- If your image tool cannot use previous-frame references or hits a limit,
  STOP and tell me exactly that. Delivering a slideshow instead is a failure.
```

## Practical first test — 10s version, 114 drawings

Do this first. It proves the system on Yuvam's laptop/Antigravity in one sitting.

| Shot | Time | Type | Drawings | Action |
| --- | --- | --- | --- | --- |
| 01 | 0–2.5s | action | 30 | Asura sword swing → Hanuman lands, blocks, sparks |
| 02 | 2.5–4.5s | transformation | 24 | Golden energy burst, four extra faces emerge one by one |
| 03 | 4.5–6.5s | action | 24 | Panchmukhi roar, five flames extinguish together |
| 04 | 6.5–8.5s | fight | 24 | Leap + mace slam, golden explosion impact |
| 05 | 8.5–10.0s | dialogue | 12 | Victory pose, "जय श्री राम!", follow hook |

**Total: 114 drawings.** Scaffold: `./scripts/new_episode.sh panchmukhi-10s anime`

## Ready-to-paste Antigravity prompt (10s test)

```
Read AGENTS.md, docs/ANIME_CARTOON_PIPELINE.md and skills/anime-cartoon/SKILL.md
in this repo and follow them exactly. Make a 10-second vertical 1080x1920
anime-painted cartoon: Panchmukhi Hanuman vs Asura, underground kingdom,
five ritual flames. This must look exactly like a cartoon: painted anime
drawings on twos, NOT a slideshow, NOT flat rigs.

Rules you must obey:
- Scaffold with ./scripts/new_episode.sh panchmukhi-10s anime
- Character sheet FIRST for Hanuman (incl. Panchmukhi form: Hanuman centre,
  Narasimha, Garuda, Varaha, Hayagriva faces) and the Asura (purple sword),
  plus one underground-kingdom background plate. Lock designs/colours/outfits.
- Use the locked style string and negative prompt VERBATIM from
  animations/cartoon-common/anime_style.json in every image prompt.
- Shot plan (114 drawings total, state this count before generating):
  shot01 0-2.5s action 30 drawings: asura swings purple sword, Hanuman lands
  and blocks, sparks. shot02 2.5-4.5s transformation 24: golden energy burst,
  four extra faces emerge one by one. shot03 4.5-6.5s action 24: Panchmukhi
  roar, five flames extinguish together. shot04 6.5-8.5s fight 24: leap and
  mace slam, golden explosion. shot05 8.5-10s dialogue 12: victory pose,
  Hindi line "जय श्री राम!", follow hook.
- Generate frames SEQUENTIALLY per shot: frame N uses frame N-1 + character
  sheet as references; prompt only the small pose change; identical framing
  and background inside a shot. Save frames/shotNN/frame_001.png etc.
- After each shot, make a contact sheet and regenerate any frame where face,
  design, outfit or colours drift.
- Hindi dialogue only, subtitles added in assembly (safe zone), hook in
  first 2 seconds.
- Run python3 scripts/qc_episode.py animations/panchmukhi-10s/episode.json
  (must PASS: 12 drawings/sec action, 8/sec dialogue, no hold > 0.35s),
  then ./scripts/assemble_frames.sh panchmukhi-10s and show me the final MP4
  and contact sheet from export/.
- If image generation hits a limit, STOP and report which shots/drawings are
  done and which remain. Never reduce drawings per second to finish faster;
  shorten the scene instead and tell me first.
```
