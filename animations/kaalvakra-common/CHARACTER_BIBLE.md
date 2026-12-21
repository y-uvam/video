# Character Bible — Kaalvakra (Canonical 2D Design)

Use `kaalvakra_rig.js` (`drawKaalvakra(...)`) in **every future clip** to preserve Kaalvakra's exact design, proportions, line art, and palette.

## Core Identity
- **Name:** Kaalvakra (Asura warrior)
- **Style:** Strictly 2D hand-inked cel-shaded mythological animation (clean `#120908` ink outlines, stepped shadow planes, zero 3D shading).
- **Proportions:** Tall, broad-shouldered muscular V-taper frame; thick neck, broad deltoids, muscular forearms, strong crossed legs in lotus meditation pose (`padmasana`).
- **Expression:** Serious, stoic, focused warrior expression (not goofy/chibi). Thick dark arched brows, sculpted jaw, subtle dark vermilion forehead mark (tilak).

## Fixed Color Palette
| Part | Base | Cel Shadow | Highlight / Trim |
| --- | --- | --- | --- |
| Ink Outline | `#120908` | — | — |
| Skin | `#5b3320` | `#3a1e12` | `#7d4a30` |
| Glowing Eyes | `#ff1e1e` | `#990808` | `#ffb0b0` core |
| Hair | `#141016` | `#09070a` | `#2d2938` sheen |
| Armour Dark | `#1c1216` | `#10090c` | `#3a252c` |
| Armour Red | `#701318` | `#440a0e` | `#a62328` |
| Armour Trim / Bronze | `#b68436` | `#6e4b19` | `#e0b866` |
| Waist Cloth / Dhoti | `#4f0f14` | `#2e080c` | `#781c22` |

## Signature Visual Markers
1. **Glowing crimson eyes** with soft radial red bloom halo (always readable against dark skies).
2. **Long black hair** flowing past shoulders down behind back, built as dynamic flowing locks that react to wind, rain, or divine aura.
3. **Dark red-black layered pauldrons** with curved swept shoulder ridges and tarnished bronze trim.
4. **Sculpted red-black cuirass** with central V-ridge, bronze chest medallion, and muscular dark-brown arms exposed between pauldrons and heavy bracers.
5. **Layered crimson waist tassets** + ornate circular bronze belt buckle over deep maroon lower wrap.

## Reusable Rig Interface (`kaalvakra_rig.js`)
```js
drawKaalvakra(ctx, {
  x, y,            // hip/base center resting on ground/altar
  scale: 1.0,
  t: 0,            // timeline seconds (drives hair & subtle aura glow ONLY; body stays still!)
  wind: 0,         // -1..+1+ (wind intensity pushing hair sideways)
  rainWet: 0,      // 0..1 (weights hair downward & adds subtle specular wetness rim)
  auraGlow: 0,     // 0..1 (lifts hair slightly & bathes edges in golden tapasya rim)
  rimColor: '#ffd28a',
  rimAlpha: 0.35,
  eyeGlow: 1.0,    // 0.6..1.8 (boosts crimson eye blaze during lightning/power)
  lightningFlash: 0, // 0..1 (sharp cool blue-white outline flash)
});
```
