import { drawKaalvakra } from './kaalvakra_rig.js';

// ============================================================
// CONFIG & DETERMINISTIC PRNG
// ============================================================
const W = 1920;
const H = 1080;
const DURATION = 23.5;

const canvas = document.getElementById('scene-canvas');
const ctx = canvas.getContext('2d');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(10802026);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

function lerpRGB(c1, c2, t) {
  t = clamp01(t);
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}
const rgbStr = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Color blending across 4 mythological seasons
function sampleSeason(t, spring, autumn, storm, cosmic) {
  if (t < 5.8) return lerpRGB(spring, autumn, smoothstep(4.2, 5.8, t));
  if (t < 11.6) return lerpRGB(autumn, storm, smoothstep(9.8, 11.6, t));
  if (t < 17.6) return lerpRGB(storm, cosmic, smoothstep(16.4, 17.6, t));
  return cosmic;
}

// ============================================================
// PRE-GENERATED DETERMINISTIC ENVIRONMENT & PARTICLE DATA
// ============================================================
// Distant trees, mid-ground ancient banyans, vines, leaves, rain, embers, stars
const STARS = Array.from({ length: 110 }, () => ({
  x: rng() * W,
  y: rng() * H * 0.56,
  r: 0.9 + rng() * 2.1,
  phase: rng() * Math.PI * 2,
}));

const FAR_TREES = Array.from({ length: 18 }, (_, i) => ({
  x: -160 + (i / 17) * (W + 320) + (rng() - 0.5) * 60,
  w: 38 + rng() * 44,
  h: 480 + rng() * 260,
  canopyR: 95 + rng() * 85,
  lean: (rng() - 0.5) * 0.14,
  swayPhase: rng() * Math.PI * 2,
}));

const MID_TREES = [
  { x: 140,  w: 112, h: 780, canopyR: 250, swayPhase: 0.4, vines: 4 },
  { x: 390,  w: 76,  h: 690, canopyR: 195, swayPhase: 1.7, vines: 3 },
  { x: 640,  w: 58,  h: 640, canopyR: 165, swayPhase: 2.5, vines: 2 },
  { x: 1295, w: 62,  h: 660, canopyR: 170, swayPhase: 3.1, vines: 2 },
  { x: 1545, w: 84,  h: 720, canopyR: 215, swayPhase: 0.9, vines: 3 },
  { x: 1800, w: 124, h: 800, canopyR: 265, swayPhase: 2.1, vines: 4 },
];

const LEAVES = Array.from({ length: 120 }, () => ({
  x0: rng() * (W + 600),
  y0: rng() * H,
  speed: 190 + rng() * 420,
  vy: 35 + rng() * 110,
  size: 7 + rng() * 12,
  rot: rng() * Math.PI * 2,
  rotSpd: (rng() - 0.5) * 7.5,
  huePick: rng(),
  depth: rng(),
}));

const SPRING_POLLEN = Array.from({ length: 55 }, () => ({
  x0: rng() * W,
  y0: rng() * H * 0.88,
  speed: 16 + rng() * 32,
  r: 2.2 + rng() * 3.8,
  phase: rng() * Math.PI * 2,
}));

const RAIN = Array.from({ length: 340 }, () => ({
  x0: rng() * (W + 500) - 200,
  y0: rng() * H,
  len: 36 + rng() * 68,
  speed: 1250 + rng() * 800,
  alpha: 0.18 + rng() * 0.42,
  depth: rng(),
}));

const SPLASHES = Array.from({ length: 36 }, () => ({
  x: 100 + rng() * (W - 200),
  y: 785 + rng() * 210,
  phase: rng(),
  speed: 1.6 + rng() * 1.4,
}));

const EMBERS = Array.from({ length: 95 }, () => ({
  angle: rng() * Math.PI * 2,
  radius: 60 + rng() * 340,
  y0: rng() * 760,
  speed: 58 + rng() * 135,
  r: 2.2 + rng() * 4.8,
  phase: rng() * Math.PI * 2,
  gold: rng(),
}));

const BIRDS = Array.from({ length: 6 }, (_, i) => ({
  x0: 180 + i * 75,
  y0: 215 + (i % 3) * 32 + rng() * 20,
  speed: 95 + rng() * 28,
  wingPhase: rng() * Math.PI * 2,
  scale: 0.6 + rng() * 0.5,
}));

const CLOUDS = Array.from({ length: 9 }, (_, i) => ({
  x0: (i / 9) * (W + 700) - 350,
  y: 60 + (i % 3) * 85 + rng() * 40,
  w: 360 + rng() * 240,
  h: 95 + rng() * 55,
  speed: 22 + rng() * 36,
}));

// Pre-generated crisp hand-inked 2D forked lightning bolts in open central sky gaps!
const LIGHTNING_EVENTS = [
  { t: 13.00, dur: 0.42, x: 760,  seed: 11 },
  { t: 15.30, dur: 0.48, x: 1170, seed: 29 },
  { t: 16.80, dur: 0.52, x: 960,  seed: 47 },
];

function buildBoltPath(xStart, seed) {
  const brng = mulberry32(seed);
  const pts = [{ x: xStart, y: -20 }];
  let cx = xStart;
  let cy = -20;
  for (let i = 0; i < 11; i++) {
    cx += (brng() - 0.5) * 140;
    cy += 58 + brng() * 36;
    pts.push({ x: cx, y: cy });
  }
  const branches = [];
  for (const idx of [3, 5, 7]) {
    const bp = [{ ...pts[idx] }];
    let bx = pts[idx].x;
    let by = pts[idx].y;
    const dir = brng() > 0.5 ? 1 : -1;
    for (let j = 0; j < 4; j++) {
      bx += dir * (35 + brng() * 65);
      by += 44 + brng() * 32;
      bp.push({ x: bx, y: by });
    }
    branches.push(bp);
  }
  return { pts, branches };
}

const BOLTS = LIGHTNING_EVENTS.map((ev) => ({
  ...ev,
  geo: buildBoltPath(ev.x, ev.seed),
}));

// ============================================================
// DRAWING HELPERS (Strictly 2D Hand-Inked Mythological Style!)
// ============================================================
function drawCloud(c, x, y, w, h, color, alpha) {
  c.save();
  c.fillStyle = rgbStr(color, alpha);
  c.beginPath();
  c.ellipse(x, y, w * 0.5, h * 0.52, 0, 0, Math.PI * 2);
  c.ellipse(x - w * 0.28, y + h * 0.14, w * 0.34, h * 0.42, 0, 0, Math.PI * 2);
  c.ellipse(x + w * 0.29, y + h * 0.12, w * 0.36, h * 0.44, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function drawTree(c, tx, baseY, tw, th, cr, sway, trunkCol, foliageCol, hiCol, inkCol, vines = 0) {
  c.save();
  // Trunk with organic flared roots
  c.beginPath();
  c.moveTo(tx - tw * 1.1, baseY + 12);
  c.quadraticCurveTo(tx - tw * 0.52, baseY - th * 0.18, tx - tw * 0.38 + sway * 0.35, baseY - th * 0.72);
  c.quadraticCurveTo(tx - tw * 0.44 + sway * 0.65, baseY - th * 0.92, tx - tw * 0.22 + sway, baseY - th);
  c.lineTo(tx + tw * 0.22 + sway, baseY - th);
  c.quadraticCurveTo(tx + tw * 0.42 + sway * 0.65, baseY - th * 0.88, tx + tw * 0.4 + sway * 0.35, baseY - th * 0.68);
  c.quadraticCurveTo(tx + tw * 0.58, baseY - th * 0.18, tx + tw * 1.15, baseY + 12);
  c.closePath();
  c.fillStyle = trunkCol;
  c.fill();
  if (inkCol) {
    c.strokeStyle = inkCol;
    c.lineWidth = 3.2;
    c.stroke();
  }

  // Stylized bark texture lines
  if (inkCol) {
    c.strokeStyle = 'rgba(0,0,0,0.28)';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(tx - tw * 0.12 + sway * 0.2, baseY - th * 0.62);
    c.quadraticCurveTo(tx - tw * 0.18, baseY - th * 0.25, tx - tw * 0.42, baseY - 10);
    c.moveTo(tx + tw * 0.14 + sway * 0.22, baseY - th * 0.58);
    c.quadraticCurveTo(tx + tw * 0.2, baseY - th * 0.24, tx + tw * 0.45, baseY - 8);
    c.stroke();
  }

  // Hanging banyan aerial vines swinging gently/wildly in wind!
  for (let v = 0; v < vines; v++) {
    const vx = tx + (v - (vines - 1) * 0.5) * (cr * 0.48) + sway * 0.85;
    const vy0 = baseY - th + 35;
    const vLen = 190 + (v % 2) * 95;
    const vSway = sway * (1.2 + v * 0.22);
    c.beginPath();
    c.moveTo(vx, vy0);
    c.quadraticCurveTo(vx + vSway * 0.55, vy0 + vLen * 0.55, vx + vSway * 1.25, vy0 + vLen);
    c.strokeStyle = inkCol || trunkCol;
    c.lineWidth = 3.4;
    c.stroke();
  }

  // Layered organic cel-shaded foliage clusters (no harsh floating half-circles!)
  const cx = tx + sway;
  const cy = baseY - th;
  const puffs = [
    [-cr * 0.55, 22, cr * 0.52],
    [cr * 0.52, 26, cr * 0.54],
    [-cr * 0.22, -cr * 0.28, cr * 0.58],
    [cr * 0.24, -cr * 0.24, cr * 0.56],
    [0, -cr * 0.05, cr * 0.64],
  ];
  // Outer canopy dark silhouette
  c.fillStyle = foliageCol;
  for (const [px, py, pr] of puffs) {
    c.beginPath();
    c.arc(cx + px, cy + py, pr, 0, Math.PI * 2);
    c.fill();
  }
  // Soft inner sunlit crown puffs (clean single-layer cel highlight, no overlapping rings!)
  if (hiCol) {
    c.save();
    c.fillStyle = hiCol;
    c.beginPath();
    c.arc(cx - cr * 0.24, cy - cr * 0.28, cr * 0.42, 0, Math.PI * 2);
    c.arc(cx + cr * 0.14, cy - cr * 0.26, cr * 0.38, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.restore();
}

function drawSacredMandala(c, cx, cy, t, alpha) {
  if (alpha <= 0.01) return;
  c.save();
  c.translate(cx, cy);
  c.globalCompositeOperation = 'lighter';

  // Soft radiant golden aura bloom behind Kaalvakra
  const g = c.createRadialGradient(0, 0, 20, 0, 0, 410);
  g.addColorStop(0.0, `rgba(255, 226, 120, ${alpha * 0.65})`);
  g.addColorStop(0.32, `rgba(255, 165, 45, ${alpha * 0.34})`);
  g.addColorStop(0.68, `rgba(220, 92, 18, ${alpha * 0.14})`);
  g.addColorStop(1.0, 'rgba(200, 60, 0, 0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, 410, 0, Math.PI * 2);
  c.fill();

  // Rotating concentric lotus petal rings (pure 2D sacred geometry!)
  const drawRing = (radius, petals, rot, strokeAlpha, lw, petalLen) => {
    c.save();
    c.rotate(rot);
    c.strokeStyle = `rgba(255, 214, 110, ${alpha * strokeAlpha})`;
    c.lineWidth = lw;
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
    c.stroke();

    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      c.save();
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, -radius);
      c.quadraticCurveTo(petalLen * 0.45, -radius - petalLen * 0.52, 0, -radius - petalLen);
      c.quadraticCurveTo(-petalLen * 0.45, -radius - petalLen * 0.52, 0, -radius);
      c.strokeStyle = `rgba(255, 225, 130, ${alpha * strokeAlpha * 0.9})`;
      c.lineWidth = lw * 0.85;
      c.stroke();
      c.fillStyle = `rgba(255, 180, 55, ${alpha * strokeAlpha * 0.16})`;
      c.fill();
      c.restore();
    }
    c.restore();
  };

  const rScale = 0.62 + 0.32 * Math.min(1, alpha * 1.15);
  drawRing(106 * rScale, 12, t * 0.24, 0.82, 2.8, 38 * rScale);
  drawRing(156 * rScale, 16, -t * 0.16, 0.65, 2.2, 44 * rScale);
  drawRing(212 * rScale, 24, t * 0.09, 0.42, 1.8, 28 * rScale);

  // Subtle orbiting dotted energy ring
  c.save();
  c.rotate(t * 0.32);
  c.fillStyle = `rgba(255, 238, 175, ${alpha * 0.85})`;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    c.beginPath();
    c.arc(Math.cos(a) * 184 * rScale, Math.sin(a) * 184 * rScale, 3.6, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // Rising golden tapasya flame energy ribbons curving cleanly outside Kaalvakra's silhouette
  for (let r = 0; r < 2; r++) {
    const side = r === 0 ? -1 : 1;
    c.beginPath();
    for (let s = 0; s <= 12; s++) {
      const f = s / 12;
      const rx = side * (198 - f * 72 + Math.sin(t * 3.6 + f * 5.0 + r) * (20 + f * 16));
      const ry = 160 - f * 470;
      if (s === 0) c.moveTo(rx, ry);
      else c.lineTo(rx, ry);
    }
    c.strokeStyle = `rgba(255, 200, 82, ${alpha * 0.52})`;
    c.lineWidth = 5.4;
    c.lineCap = 'round';
    c.stroke();
  }

  c.restore();
}

function drawLightningBolt(c, bolt, intensity) {
  if (intensity <= 0.01) return;
  const strokePoly = (pts, width, color) => {
    c.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.stroke();
  };
  c.save();
  c.globalCompositeOperation = 'lighter';
  strokePoly(bolt.pts, 28, `rgba(110, 195, 255, ${intensity * 0.42})`);
  strokePoly(bolt.pts, 11, `rgba(185, 235, 255, ${intensity * 0.85})`);
  strokePoly(bolt.pts, 4.5, `rgba(255, 255, 255, ${intensity})`);
  for (const br of bolt.branches) {
    strokePoly(br, 10, `rgba(120, 200, 255, ${intensity * 0.35})`);
    strokePoly(br, 3.2, `rgba(255, 255, 255, ${intensity * 0.9})`);
  }
  c.restore();
}

function drawAltarAndGround(c, groundCol, rockCol, rockHi, mossCol, inkCol, rainAmt, auraGlow) {
  // Distant gently rolling forest floor plane
  c.fillStyle = rgbStr(groundCol);
  c.fillRect(-160, 740, W + 320, H - 560);

  // Subtle dark foreground ground mound
  c.beginPath();
  c.moveTo(-160, 815);
  c.quadraticCurveTo(480, 748, 960, 772);
  c.quadraticCurveTo(1440, 750, W + 160, 822);
  c.lineTo(W + 160, H + 160);
  c.lineTo(-160, H + 160);
  c.closePath();
  c.fillStyle = rgbStr(groundCol.map((v) => Math.max(0, v - 14)));
  c.fill();

  // Golden bounce illumination pool on the ground during divine awakening!
  if (auraGlow > 0.04) {
    const ag = c.createRadialGradient(960, 825, 25, 960, 825, 560);
    ag.addColorStop(0, `rgba(255, 196, 80, ${auraGlow * 0.42})`);
    ag.addColorStop(0.55, `rgba(215, 115, 28, ${auraGlow * 0.16})`);
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = ag;
    c.beginPath();
    c.ellipse(960, 825, 560, 125, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Ancient carved mossy stone meditation altar directly beneath Kaalvakra
  c.save();
  c.translate(960, 824);

  // Lower stone slab
  c.beginPath();
  c.moveTo(-265, 56);
  c.lineTo(-240, -6);
  c.lineTo(240, -6);
  c.lineTo(265, 56);
  c.quadraticCurveTo(0, 76, -265, 56);
  c.closePath();
  c.fillStyle = rgbStr(rockCol.map((v) => Math.max(0, v - 14)));
  c.fill();
  c.strokeStyle = inkCol;
  c.lineWidth = 3.5;
  c.stroke();

  // Upper flat altar platform
  c.beginPath();
  c.ellipse(0, -6, 238, 34, 0, 0, Math.PI * 2);
  c.fillStyle = rgbStr(rockCol);
  c.fill();
  c.stroke();

  // Subtle carved step highlight rim
  c.beginPath();
  c.ellipse(0, -10, 224, 26, 0, Math.PI * 1.04, Math.PI * 1.96);
  c.strokeStyle = auraGlow > 0.2 ? 'rgba(255, 212, 112, 0.55)' : rgbStr(rockHi, 0.55);
  c.lineWidth = 3.6;
  c.stroke();

  // Organic patches of ancient forest moss along rock edge
  c.fillStyle = rgbStr(mossCol);
  for (const [mx, my, mw, mh] of [
    [-195, 16, 46, 14],
    [-112, 34, 38, 12],
    [138, 28, 48, 14],
    [206, 8, 36, 12],
  ]) {
    c.beginPath();
    c.ellipse(mx, my, mw, mh, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Wet stone sheen during monsoon rain
  if (rainAmt > 0.1) {
    c.fillStyle = `rgba(150, 195, 235, ${rainAmt * 0.18})`;
    c.beginPath();
    c.ellipse(0, -8, 198, 18, 0, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

// ============================================================
// MAIN DETERMINISTIC FRAME RENDERER
// ============================================================
function renderAt(t) {
  // Smooth seasonal factor curves
  const autumnAmt = smoothstep(4.6, 7.2, t) * (1 - smoothstep(10.6, 12.6, t));
  const stormAmt = smoothstep(10.4, 12.4, t) * (1 - smoothstep(16.6, 18.8, t));
  const cosmicAmt = smoothstep(16.8, 19.4, t);
  const rainAmt = smoothstep(11.4, 13.0, t) * (1 - smoothstep(17.2, 19.2, t));
  const auraGlow = smoothstep(14.8, 19.8, t);

  // Wind intensity curve: gentle spring -> roaring autumn -> heavy monsoon -> calm cosmic lift
  const wind =
    0.16 +
    0.05 * Math.sin(t * 1.4) +
    autumnAmt * (1.05 + 0.25 * Math.sin(t * 3.6)) +
    stormAmt * (0.78 + 0.22 * Math.cos(t * 4.4)) -
    cosmicAmt * 0.12;

  // Compute exact lightning flash intensity
  let lightningFlash = 0;
  let activeBolt = null;
  for (const bolt of BOLTS) {
    const dt = t - bolt.t;
    if (dt >= 0 && dt <= bolt.dur) {
      // Realistic double-flicker stroke
      const p = dt / bolt.dur;
      const flicker = p < 0.2 ? 1.0 : p < 0.35 ? 0.32 : p < 0.55 ? 0.92 : (1 - p) / 0.45;
      if (flicker > lightningFlash) {
        lightningFlash = flicker;
        activeBolt = bolt;
      }
    }
  }

  // Palette sampling across the 4 seasons
  const skyTop = sampleSeason(t, [26, 62, 68], [68, 28, 22], [14, 20, 34], [10, 12, 32]);
  const skyBot = sampleSeason(t, [224, 178, 108], [220, 114, 48], [38, 52, 76], [42, 34, 78]);
  const hillCol = sampleSeason(t, [28, 66, 56], [62, 32, 24], [18, 26, 40], [18, 18, 38]);
  const midTrunk = sampleSeason(t, [44, 30, 22], [46, 26, 18], [20, 20, 28], [22, 18, 28]);
  const midLeaf = sampleSeason(t, [32, 76, 46], [134, 52, 22], [18, 34, 44], [22, 28, 48]);
  const midLeafHi = sampleSeason(t, [92, 148, 68], [214, 112, 38], [46, 78, 98], [94, 76, 112]);
  const groundCol = sampleSeason(t, [36, 58, 38], [64, 38, 22], [18, 26, 36], [20, 20, 34]);
  const rockCol = sampleSeason(t, [68, 72, 66], [76, 60, 50], [42, 50, 62], [52, 46, 60]);
  const rockHi = sampleSeason(t, [142, 148, 120], [164, 118, 80], [102, 130, 160], [162, 134, 96]);
  const mossCol = sampleSeason(t, [46, 106, 48], [116, 74, 28], [24, 62, 54], [38, 68, 52]);
  const fogCol = sampleSeason(t, [198, 178, 126], [192, 102, 54], [40, 54, 76], [48, 38, 74]);

  // Cinematic 2D camera push-in -> lightning tremor -> heroic pull-back hold!
  const camZoom =
    t < 17.4
      ? lerp(1.0, 1.24, smoothstep(0.0, 15.8, t))
      : lerp(1.24, 0.99, smoothstep(17.4, 22.8, t));
  const camPanY =
    t < 17.4
      ? lerp(0, -32, smoothstep(0.0, 15.8, t))
      : lerp(-32, 8, smoothstep(17.4, 22.8, t));
  const shakeX = lightningFlash > 0.25 ? Math.sin(t * 95) * lightningFlash * 8 : 0;
  const shakeY = lightningFlash > 0.25 ? Math.cos(t * 112) * lightningFlash * 5 : 0;

  // ============================================================
  // 1. SKY GRADIENT + SUN/MOON/STARS
  // ============================================================
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.85);
  skyGrad.addColorStop(0, rgbStr(skyTop));
  skyGrad.addColorStop(1, rgbStr(skyBot));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Cosmic starry night fade-in during Act 4
  if (cosmicAmt > 0.05) {
    for (const st of STARS) {
      const tw = 0.55 + 0.45 * Math.sin(t * 2.4 + st.phase);
      ctx.fillStyle = `rgba(255, 248, 220, ${cosmicAmt * tw * 0.85})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Morning golden sun disk (Act 1 -> fades into autumn glow)
  const sunAlpha = 1 - smoothstep(9.2, 11.4, t);
  if (sunAlpha > 0.01) {
    const sunY = lerp(420, 560, smoothstep(0, 10, t));
    const sg = ctx.createRadialGradient(960, sunY, 18, 960, sunY, 440);
    sg.addColorStop(0, `rgba(255, 246, 198, ${sunAlpha * 0.85})`);
    sg.addColorStop(0.28, `rgba(255, 198, 105, ${sunAlpha * 0.42})`);
    sg.addColorStop(1, 'rgba(255, 150, 60, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(960, sunY, 440, 0, Math.PI * 2);
    ctx.fill();
  }

  // Moving storm / autumn clouds
  const cloudAlpha = 0.22 + autumnAmt * 0.28 + stormAmt * 0.58 + cosmicAmt * 0.18;
  const cloudCol = sampleSeason(t, [238, 224, 192], [116, 48, 34], [22, 28, 42], [28, 24, 52]);
  for (const cl of CLOUDS) {
    const cx = ((cl.x0 + t * cl.speed * (1 + wind * 2.2)) % (W + 800)) - 350;
    drawCloud(ctx, cx, cl.y, cl.w, cl.h, cloudCol, cloudAlpha);
  }

  // Distant flying birds in calm morning Act 1
  const birdAlpha = 1 - smoothstep(4.2, 6.0, t);
  if (birdAlpha > 0.02) {
    ctx.strokeStyle = `rgba(28, 38, 32, ${birdAlpha * 0.72})`;
    ctx.lineWidth = 2.6;
    for (const bd of BIRDS) {
      const bx = (bd.x0 + t * bd.speed) % (W + 120);
      const by = bd.y0 + Math.sin(t * 2.2 + bd.wingPhase) * 10;
      const flap = Math.sin(t * 9.5 + bd.wingPhase) * 8 * bd.scale;
      ctx.beginPath();
      cMoveBird(ctx, bx, by, 14 * bd.scale, flap);
      ctx.stroke();
    }
  }

  // Lightning flash washes sky bright slate-blue-white
  if (lightningFlash > 0.02) {
    ctx.fillStyle = `rgba(180, 225, 255, ${lightningFlash * 0.36})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Begin camera transform for world layers
  ctx.save();
  ctx.translate(W * 0.5 + shakeX, H * 0.62 + shakeY);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-W * 0.5, -H * 0.62 + camPanY);

  // Forked 2D lightning bolt directly behind forest canopy silhouettes!
  if (activeBolt && lightningFlash > 0.02) {
    drawLightningBolt(ctx, activeBolt.geo, lightningFlash);
  }

  // ============================================================
  // 2. FAR FOREST HILLS & MISTY SILHOUETTE TREES
  // ============================================================
  ctx.fillStyle = rgbStr(hillCol);
  ctx.beginPath();
  ctx.moveTo(-220, 820);
  ctx.quadraticCurveTo(320, 560, 740, 650);
  ctx.quadraticCurveTo(1180, 540, 1560, 635);
  ctx.quadraticCurveTo(1820, 575, W + 220, 720);
  ctx.lineTo(W + 220, H + 200);
  ctx.lineTo(-220, H + 200);
  ctx.closePath();
  ctx.fill();

  for (const ft of FAR_TREES) {
    const sway = Math.sin(t * (1.2 + wind * 2.2) + ft.swayPhase) * (10 + wind * 26) + wind * 24;
    drawTree(ctx, ft.x, 785, ft.w, ft.h, ft.canopyR, sway, rgbStr(hillCol), rgbStr(hillCol), null, null, 0);
  }

  // Morning / Autumn atmospheric mist band behind mid-forest
  const mistG = ctx.createLinearGradient(0, 440, 0, 860);
  mistG.addColorStop(0, rgbStr(fogCol, 0.0));
  mistG.addColorStop(0.55, rgbStr(fogCol, 0.28 + auraGlow * 0.1));
  mistG.addColorStop(1, rgbStr(fogCol, 0.04));
  ctx.fillStyle = mistG;
  ctx.fillRect(-200, 440, W + 400, 420);

  // Diagonal golden sunbeams filtering down through forest canopy (Act 1)
  if (sunAlpha > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const bx = 520 + i * 240 + Math.sin(t * 0.6 + i) * 18;
      const bg = ctx.createLinearGradient(bx, 0, bx + 220, 860);
      bg.addColorStop(0, `rgba(255, 224, 138, ${sunAlpha * 0.16})`);
      bg.addColorStop(1, 'rgba(255, 210, 120, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 55, -120);
      ctx.lineTo(bx + 70, -120);
      ctx.lineTo(bx + 320, 920);
      ctx.lineTo(bx + 120, 920);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ============================================================
  // 3. MIDGROUND ANCIENT MYTHOLOGICAL TREES (with swaying vines!)
  // ============================================================
  const trunkStr = rgbStr(midTrunk);
  const leafStr = rgbStr(midLeaf);
  const leafHiStr = rgbStr(lerpRGB(midLeaf, midLeafHi, 0.28));
  const inkStr = '#120b09';
  for (const mt of MID_TREES) {
    const sway = Math.sin(t * (1.5 + wind * 2.8) + mt.swayPhase) * (14 + wind * 44) + wind * 32;
    drawTree(ctx, mt.x, 865, mt.w, mt.h, mt.canopyR, sway, trunkStr, leafStr, leafHiStr, inkStr, mt.vines);
  }

  // ============================================================
  // 4. ALTAR, GROUND, DENSE BUSHES & DIVINE MANDALA BEHIND KAALVAKRA
  // ============================================================
  drawAltarAndGround(ctx, groundCol, rockCol, rockHi, mossCol, inkStr, rainAmt, auraGlow);

  // Stylized 2D swaying jungle fern bushes & grass tufts along forest floor
  const bushCol = sampleSeason(t, [26, 64, 38], [86, 40, 20], [16, 30, 38], [20, 24, 42]);
  ctx.fillStyle = rgbStr(bushCol);
  for (const [bx, by, bs] of [
    [190, 810, 1.05], [370, 795, 0.85], [560, 818, 0.72],
    [1365, 816, 0.75], [1565, 798, 0.88], [1740, 814, 1.08],
  ]) {
    const bSway = Math.sin(t * (2.0 + wind * 3.2) + bx * 0.02) * (6 + wind * 18);
    ctx.strokeStyle = inkStr;
    ctx.lineWidth = 2.6;
    for (const [ox, oy, rx, ry] of [
      [-42, 6, 48, 28],
      [44, 6, 52, 30],
      [0, 0, 72, 38],
    ]) {
      ctx.beginPath();
      ctx.ellipse(bx + ox * bs + bSway * 0.3, by + oy * bs, rx * bs, ry * bs, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Stylized grass blades swaying along both sides of the altar
  ctx.strokeStyle = rgbStr(mossCol);
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const gx = i < 12 ? 220 + i * 38 : 1245 + (i - 12) * 38;
    const gy = 835 + (i % 3) * 18;
    const gh = 26 + (i % 4) * 9;
    const gLean = wind * 24 + Math.sin(t * (2.4 + wind * 3.6) + i) * (5 + wind * 12);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx + gLean * 0.45, gy - gh * 0.55, gx + gLean, gy - gh);
    ctx.stroke();
  }

  drawSacredMandala(ctx, 960, 588, t, auraGlow);

  // ============================================================
  // 5. KAALVAKRA (Canonical 2D Rig — Rock-Still Meditation!)
  // ============================================================
  const rimCol =
    lightningFlash > 0.25
      ? '#cceaff'
      : auraGlow > 0.35
        ? '#ffd978'
        : autumnAmt > 0.3
          ? '#ff9d52'
          : '#ffdf9a';
  const rimAlpha = Math.max(0.28, lightningFlash * 0.9, auraGlow * 0.72);
  const eyeGlow = 1.0 + lightningFlash * 0.5 + auraGlow * 0.48 + 0.08 * Math.sin(t * 3.0);

  drawKaalvakra(ctx, {
    x: 960,
    y: 806,
    scale: 1.12,
    t,
    wind,
    rainWet: rainAmt,
    auraGlow,
    rimColor: rimCol,
    rimAlpha,
    eyeGlow,
    lightningFlash,
  });

  // ============================================================
  // 6. FOREGROUND WEATHER: POLLEN / LEAVES / RAIN / EMBERS
  // ============================================================
  // Spring floating golden pollen motes
  if (sunAlpha > 0.05) {
    for (const p of SPRING_POLLEN) {
      const px = (p.x0 + t * p.speed + Math.sin(t * 1.4 + p.phase) * 28) % W;
      const py = (p.y0 - t * 14 + H) % H;
      ctx.fillStyle = `rgba(255, 240, 170, ${sunAlpha * 0.65})`;
      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stylized 2D autumn leaves whipping in fierce wind (Act 2 & fading into Act 3)
  const leafAmt = smoothstep(4.8, 6.4, t) * (1 - smoothstep(11.8, 13.6, t));
  if (leafAmt > 0.02) {
    for (const lf of LEAVES) {
      const lx = W + 220 - ((lf.x0 + t * lf.speed * (0.85 + wind * 0.95)) % (W + 520));
      const ly = (lf.y0 + t * lf.vy + Math.sin(t * 3.8 + lf.rot) * 42) % H;
      const rot = lf.rot + t * lf.rotSpd;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.globalAlpha = leafAmt * (0.55 + 0.45 * lf.depth);
      ctx.fillStyle = lf.huePick < 0.4 ? '#d95322' : lf.huePick < 0.78 ? '#e88b26' : '#a82c1c';
      ctx.beginPath();
      ctx.moveTo(-lf.size, 0);
      ctx.quadraticCurveTo(0, -lf.size * 0.65, lf.size, 0);
      ctx.quadraticCurveTo(0, lf.size * 0.65, -lf.size, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#240b06';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Monsoon diagonal heavy 2D rain + puddle splash ripples (Act 3)
  if (rainAmt > 0.02) {
    ctx.save();
    ctx.lineCap = 'round';
    for (const rn of RAIN) {
      const x = ((rn.x0 - t * rn.speed * 0.28) % (W + 500) + (W + 500)) % (W + 500) - 200;
      const y = (rn.y0 + t * rn.speed) % (H + 100) - 50;
      ctx.strokeStyle =
        lightningFlash > 0.2
          ? `rgba(220, 242, 255, ${rainAmt * rn.alpha * 1.4})`
          : `rgba(162, 200, 232, ${rainAmt * rn.alpha})`;
      ctx.lineWidth = 1.4 + rn.depth * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - rn.len * 0.26, y + rn.len);
      ctx.stroke();
    }
    // Animated raindrop splashes hitting forest floor & altar!
    for (const sp of SPLASHES) {
      const p = (sp.phase + t * sp.speed) % 1;
      const r = 4 + p * 22;
      ctx.strokeStyle = `rgba(185, 222, 248, ${rainAmt * (1 - p) * 0.55})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, r, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Sacred golden rising ember sparks (Act 4 spiritual awakening!)
  if (auraGlow > 0.04) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const em of EMBERS) {
      const py = 860 - ((em.y0 + t * em.speed) % 820);
      const px = 960 + Math.cos(em.angle + t * 0.55) * (em.radius * (0.45 + 0.55 * (1 - py / 900)));
      const fade = Math.sin(clamp01((860 - py) / 820) * Math.PI);
      ctx.fillStyle =
        em.gold > 0.35
          ? `rgba(255, 210, 92, ${auraGlow * fade * 0.88})`
          : `rgba(255, 130, 38, ${auraGlow * fade * 0.72})`;
      ctx.beginPath();
      ctx.arc(px, py, em.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Near foreground corner silhouettes (framing foliage for cinema depth)
  const fgCol = sampleSeason(t, [14, 30, 22], [28, 14, 12], [8, 12, 18], [10, 10, 18]);
  ctx.fillStyle = rgbStr(fgCol);
  const fgSway = Math.sin(t * (1.8 + wind * 3.0)) * (10 + wind * 26);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side === -1 ? -20 : W + 20, H + 10);
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(95 + fgSway * side, -165, 210 + fgSway * side, -195);
    ctx.quadraticCurveTo(150, -90, 260, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end camera transform

  // Subtle cinematic edge vignette (keeps viewer locked on Kaalvakra!)
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.52, W * 0.25, W * 0.5, H * 0.52, W * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,4,8,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function cMoveBird(c, x, y, span, flap) {
  c.moveTo(x - span, y - flap);
  c.quadraticCurveTo(x - span * 0.45, y - 6, x, y);
  c.quadraticCurveTo(x + span * 0.45, y - 6, x + span, y - flap);
}

// ============================================================
// HYPERFRAMES GSAP TIMELINE REGISTRATION
// ============================================================
const state = { t: 0 };
const tl = gsap.timeline({ paused: true });
tl.to(state, {
  t: DURATION,
  duration: DURATION,
  ease: 'none',
  onUpdate: () => renderAt(state.t),
});

window.__timelines = window.__timelines || {};
window.__timelines['main'] = tl;
window.__renderAt = renderAt;

renderAt(0);
