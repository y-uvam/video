# Kaalvakra Part 2 — कालवक्र का आतंक (Route B keyframes)

28 sequential keyframes in `assets/`, generated with Part 1 references locked
for consistency:
- Kaalvakra: `refs/kaalvakra-sheet.webp` from the Part 1 project
  (dark brown skin, glowing red eyes, long black hair, black-red-gold armour).
- Krishna / series style: Part 2 picture-reel cover
  (blue skin, yellow dhoti, peacock-feather crown).
Script: Yuvam's exact Hindi dialogue (see `script.json`), split at natural
pauses. Profile: mythology. Duration 80.4s, vertical 1080x1920.

Build (QC → Hindi voice → render → contact sheet → publish copy):
```bash
./scripts/make_episode.sh kaalvakra-part2 --renderer canvas --python <venv-python>
```
Route B honesty: keyframe cartoon motion (camera/FX/subtitles), not true
video-model animation. True clips are planned after the video-generation
reset (25 Dec 2026, 7:12 PM IST). Hindi TTS pronunciation: listen-check
before publishing. Nothing here is published.
