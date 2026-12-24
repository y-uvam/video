# Cartoon Template (Route C — Code-Drawn Animated Characters)

Vertical 1080×1920 HyperFrames episode driven by `episode.json`.
`cartoon_engine.js` draws genuinely animated 2D rigs (walk, poses, blink,
mouth flap, expressions, hair/tail sway) over parallax backgrounds with
camera moves, FX and safe-zone Hindi subtitles. Demo: Bal Hanuman Part 1,
28s, 10 shots.

Do not edit this template into an episode — scaffold a copy:

```bash
./scripts/new_episode.sh my-episode mythology   # profile: kids|mythology|dark-reel
# edit animations/my-episode/episode.json (schema: docs/EPISODE_SCHEMA.md)
./scripts/make_episode.sh my-episode            # QC -> voice -> render -> contact sheet -> publish copy
```

Full rules: root `AGENTS.md`, `CARTOON_PIPELINE.md`,
`skills/cartoon-episode/SKILL.md`. Keep `index.html` `data-duration`
in sync with `episode.json` `duration`.
