# episode.json Schema — every field

One file drives animation, voice, subtitles, QC and publish copy.
Scaffold: `./scripts/new_episode.sh <name> [kids|mythology|dark-reel]`.
Build: `./scripts/make_episode.sh <name>` (QC → voice → render → verify).
Rules: root `AGENTS.md`. Profiles: `animations/cartoon-common/profiles.json`.

```jsonc
{
  "id": "kaalvakra-part2",            // folder name
  "title": "कालवक्र — असुर सेना",       // Hindi title (publish copy + title card)
  "part": 2,                          // REQUIRED: Part number, stated everywhere
  "partLabel": "PART 2",
  "profile": "mythology",             // kids | mythology | dark-reel (grade/music/subtitles)
  "route": "rig-frame-by-frame",      // DEFAULT. A video model | B image keyframes (slideshow-risk, QC fails unless allowKeyframeMode) | rig-frame-by-frame
  "fps": 30,                          // smooth default; frames = duration*fps (10s=300, ~33s=1000). QC fails <24
  "allowKeyframeMode": false,         // true only to explicitly accept image-slideshow mode
  "width": 1080, "height": 1920,      // vertical only (QC enforces)
  "duration": 48.0,                   // seconds; = last shot end; keep index.html data-duration in sync
  "seed": 20261224,                   // deterministic particles/grain
  "grade": "mythology-natural",       // optional override: kids-vibrant | mythology-natural | dark-cinematic
  "musicMood": "mythology-epic",      // optional override: kids-cheerful | mythology-epic | dark-pulse
  "filmGrain": 0.04, "vignette": 0.34, // optional overrides (profile defaults otherwise)
  "hook": { "start": 0, "end": 2.0,   // REQUIRED: action + text inside first 2s
            "text": "कालवक्र ने यज्ञ क्यों रोके?" },
  "titleCard": { "start": 0, "end": 0 },   // optional; omit for hook-first episodes
  "cliffhanger": "क्या कृष्ण द्वारका से आएंगे?",  // REQUIRED end hook
  "followHook": "Follow करो — Part 3 जल्द!",      // animated under end card
  "endCard": { "start": 45.8, "text": "आगे क्या हुआ? PART 3 जल्द!" }, // safe zone ~0.72H

  "characters": {                     // consistency lock: define ONCE, reuse every shot
    "kaalvakra": {                    // presets: animations/cartoon-common/characters.json
      "name": "कालवक्र",               // REQUIRED (QC)
      "skin": "#5b3320", "outfit": "#701318", "cloth": "#4f0f14",
      "hair": "#141016", "accent": "#b68436", "eyeColor": "#ff1e1e",
      "armour": true, "longHair": true, "glowEyes": true, "tilak": true
      // flags: child crown tail sari bun beard beardColor peacock sunHalo
      //        glasses shorts sleeves shoes; kind: "robotCat" | "boy" (default humanoid)
      // rig flags: muscular pointedEars hairStrands(7) tilakColor sash sashTail garland
    }
  },

  "shots": [{                         // min shots = ceil(duration/3.5); no shot >4s w/o actionBeats
    "id": "s01",
    "start": 0.0, "end": 3.1,
    "background": "ashram",           // ashram | forest_dawn | palace | battlefield | sky_divine | room | library (layered parallax)
    "image": "assets/01.jpg",         // Route B only: keyframe fills frame, camera/FX/subtitles animate over it; rigs skipped. QC checks file exists + actionBeats present
    "imageFocusY": 0.42,              // Route B crop focus (0 top .. 1 bottom) so faces stay in frame
    "framing": "closeup",             // closeup | reaction | medium | wide (≥1 closeup/reaction per episode)
    "transition": "pop",              // cut | whip | doorWipe | fade | pop (≥2 types per episode)
    "camera": { "zoom0": 1.05, "zoom1": 1.13, "panX": -10, "panY": -6, "shake": 4,
                "shakeAt": { "t": 5.95, "amp": 18, "dur": 0.6 } },  // impact shake burst at absolute t
    "freeze": { "start": 9.65, "end": 10.15 },  // deliberate impact freeze (only legal static hold)
    "fx": ["impact", "embers"],       // sparkles embers particles speed_lines motion_arcs glow impact rain smoke fire divine dust
    "sfx": ["drum", "chime"],         // pop chime whoosh boing drum slide page (auto-hooks also fire)
    "actionBeats": ["roars", "raises mace"],   // ≥2 required if shot > 4s
    "reactionShot": false,            // true when listener reacts while another speaks off-screen
    "props": [{ "type": "yagya",      // yagya (live fire: "fire":{"flareAt":5.95,"dieAt":6.85} absolute t) | door | book
                "x": 0.83, "ground": 0.88, "scale": 0.52,
                "appear": 0.5,        // fraction of shot to scale/glow in
                "open": 0.6, "front": false, "color": "#c4534a" }],
    "characters": [{
      "id": "kaalvakra",
      "x0": 0.35, "x1": 0.42,         // screen x fraction, start -> end (eased)
      "ground0": 0.87, "ground1": 0.87, // ground line fraction (lower = airborne/flying)
      // FRAME-BY-FRAME acting (default route): key poses + cycle.
      // Engine inbetweens EVERY joint EVERY frame at fps.
      "cycle": { "name": "walk", "speed": 1.0, "phase": 0, "amp": 1 },
      //   cycles: walk run idle talk roar bow wave (additive over keys for walk/run)
      "keys": [                       // t = seconds from shot start; ease = move INTO this key
        { "t": 0,   "pose": "crouch" },
        { "t": 0.5, "pose": "raiseArm", "ease": "anticipate" },
        { "t": 1.1, "pose": "roar",     "ease": "outBack" }
      ],
      // pose library: idle walkContactL walkPass walkContactR runContactL runPass
      //   runContactR point raiseArm roar threaten bow pray sit standTall
      //   punchWind punchHit swordWind swordSlash recoil scared fall crouch hold wave
      // or raw joints: {"armL":[shoulder,elbow],"armR":[...],"legL":[hip,knee],
      //   "legR":[...],"lean":0.1,"head":0,"rootY":0,"squashY":1}  (radians, 0=down, +=front)
      // eases: linear inOut out outBack anticipate hold(impact freeze only)
      // QC: no same-pose key gap >0.5s without cycle/freeze = static hold FAIL
      "scale": 0.52,                  // height as fraction of frame height
      "facing": 1,                    // 1 = right, -1 = left (keep screen side consistent)
      "pose": "attack",               // idle point raise attack pray wave scared hold pocket
      "expression": "angry",          // neutral angry happy sad surprised (must match dialogue emotion)
      "action": "bounce",             // idle walk run fly float bounce crouch
      "speaking": true,               // mouth flap while dialogue window is active
      "emotion": "anger",             // icon: sweat anger heart zzz stars question
      "intensity": 1.2,               // mouth/acting intensity 0.5–1.4
      "framing": "closeup"            // optional per-character override of shot framing
    }],
    "dialogue": {                     // Hindi only; karaoke subtitles auto-synced to this window
      "speaker": "kaalvakra",         // must match a voice_cast.json entry (or narrator)
      "text": "अब कोई यज्ञ नहीं होगा!",
      "start": 0.18, "end": 2.8,
      "emotion": "angry",             // panic excited happy surprised sad sleepy angry warm neutral
      "intensity": 1.25               // voice rate/pitch + mouth intensity
    }
  }]
}
```

## Defaults you get for free (do not re-implement per episode)

Easing/anticipation/overshoot on poses, squash-and-stretch, secondary motion
(bell/hair/cloth/tail/whiskers), contact shadows, cel shading + rim light,
blink variety, intensity-aware mouth shapes, emotion icons, transitions,
karaoke word-highlight subtitles (safe zone 0.62–0.78H, max 2 lines),
profile colour grade + vignette/grain, ducked music, SFX hooks,
loudness normalization (~-16 LUFS), contact sheet + publish copy.

## Quality gates (QC must PASS before render)

`python3 scripts/qc_episode.py animations/<ep>/episode.json [--audio file]`
checks format, shot count/length, hook ≤2s, close-up/reaction presence,
transition variety, dialogue coverage, expression↔emotion match, character
consistency fields, profile validity, follow hook, Part + cliffhanger,
Hindi dialogue, and audio loudness when a soundtrack exists.


## Anime-painted route (`"route": "anime-painted"`, DEFAULT)

Full rules: `docs/ANIME_CARTOON_PIPELINE.md`. Episode fields: `fps: 24`,
`drawingsPerSecond: 12`, `characters.<id>.sheet` + `.design` (locked),
shots with `actionType` (`action|fight|transformation|impact|dialogue|idle`),
`framesDir` (`frames/shotNN`), `drawings` (planned count), `camera`
(`static|push-in|pull-out|shake`), `poseProgression`, optional `dialogue`.
QC enforces >=12 drawings/sec in action types, >=8 in dialogue/idle,
max hold 0.35s in action, no frame gaps, no single-image shots.
Assemble with `./scripts/assemble_frames.sh <name>`.
