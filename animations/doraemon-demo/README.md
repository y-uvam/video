# Doraemon Demo — PRIVATE SETUP TEST ONLY

> **Copyright warning:** Doraemon is a copyrighted character (Fujiko F. Fujio /
> Shogakukan / TV Asahi). This demo exists ONLY to prove the cartoon pipeline
> in this repo works (rigs, dialogue, subtitles, render). Do NOT upload it to
> YouTube/Instagram, do NOT monetize it, and do not use Doraemon or any other
> copyrighted cartoon character on the channel. For publishable episodes use
> original characters (Kaalvakra, Bal Hanuman, your own creations).

- Episode: `episode.json` (11 shots, 31.75s, 1080x1920, Hindi dialogue)
- Story: boy panics about homework/exam -> robot cat arrives -> anywhere
  door gadget -> library -> sleepy twist -> moral: hard work is the real gadget.
- Engine: `../cartoon-template/cartoon_engine.js` (`kind: "robotCat"` rig,
  `room`/`library` backgrounds, `door`/`book` props).
- QC: `python3 ../../scripts/qc_episode.py episode.json` (must PASS).
