import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============================================================
// CONFIG & DETERMINISTIC PRNG
// ============================================================
const WIDTH = 1080;
const HEIGHT = 1920;
const DURATION = 28.0;
const MAX_CUBES = 4096; // 16^3

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(20261220);

// Easing helpers
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutQuart = (t) => 1 - Math.pow(1 - clamp01(t), 4);
const easeInCubic = (t) => Math.pow(clamp01(t), 3);
const easeInOutCubic = (t) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeOutBack = (t, s = 1.35) => {
  t = clamp01(t) - 1;
  return 1 + t * t * ((s + 1) * t + s);
};
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp01(t)));

// ============================================================
// RENDERER & SCENE
// ============================================================
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setSize(WIDTH, HEIGHT, false);
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020408);
scene.fog = new THREE.FogExp2(0x020408, 0.028);

const camera = new THREE.PerspectiveCamera(42, WIDTH / HEIGHT, 0.1, 140);

// ============================================================
// PROCEDURAL HDR STUDIO ENVIRONMENT MAP
// ============================================================
function createStudioEnvMap(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x03050a);

  const makePanel = (w, h, color, intensity, pos, rot) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  // Overhead crisp softbox strips for razor-sharp metallic cube reflections
  makePanel(14, 2.2, 0xdff4ff, 3.2, [0, 12, 0], [Math.PI / 2, 0, 0]);
  makePanel(2.0, 14, 0xffffff, 2.6, [6.5, 11, 2], [Math.PI / 2, 0, 0.25]);
  makePanel(2.0, 14, 0x7fd8ff, 2.0, [-6.5, 11, -1], [Math.PI / 2, 0, -0.25]);

  // Key & rim vertical light strips
  makePanel(3.5, 16, 0xeef8ff, 2.8, [12, 5, 10], [0, -Math.PI * 0.65, 0]);
  makePanel(2.4, 15, 0x3ec8ff, 3.0, [-13, 4.5, 5], [0, Math.PI * 0.45, 0]);
  makePanel(3.0, 12, 0xffd6a6, 1.4, [9, 3, -12], [0, -Math.PI * 0.2, 0]);
  makePanel(16, 3.0, 0x3ba8ff, 1.6, [0, 1.5, -14], [0, 0, 0]);

  // Subtle floor bounce strip
  makePanel(18, 18, 0x0a1c2e, 0.6, [0, -8, 0], [-Math.PI / 2, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromScene(envScene, 0.03).texture;
  pmrem.dispose();
  return envTex;
}

scene.environment = createStudioEnvMap(renderer);
scene.environmentIntensity = 1.25;

// ============================================================
// PROCEDURAL PBR TEXTURES
// ============================================================
function createBrushedMetalTextures(baseHex = '#1a202c', streakAmp = 18) {
  const size = 512;
  const colCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = roughCanvas.width = bumpCanvas.width = size;
  colCanvas.height = roughCanvas.height = bumpCanvas.height = size;

  const cCtx = colCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#555555';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const trng = mulberry32(9001);
  for (let i = 0; i < 1600; i++) {
    const y = trng() * size;
    const x = trng() * size;
    const len = 40 + trng() * 200;
    const d = (trng() - 0.5) * streakAmp;
    const alpha = 0.06 + trng() * 0.14;
    cCtx.strokeStyle = d > 0 ? `rgba(220,235,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    cCtx.lineWidth = 1;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + len, y);
    cCtx.stroke();

    const rv = Math.floor(65 + trng() * 70);
    rCtx.strokeStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + len, y);
    rCtx.stroke();

    const bv = Math.floor(110 + d * 1.4);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + len, y);
    bCtx.stroke();
  }

  // Crisp subtle panel seam lines
  cCtx.strokeStyle = 'rgba(0,0,0,0.45)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(4, 4, size - 8, size - 8);
  bCtx.strokeStyle = '#222';
  bCtx.lineWidth = 3;
  bCtx.strokeRect(4, 4, size - 8, size - 8);

  const wrap = (cv, isColor) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: wrap(colCanvas, true),
    roughnessMap: wrap(roughCanvas, false),
    bumpMap: wrap(bumpCanvas, false),
  };
}

function createCubeTextures() {
  const size = 512;
  const colC = document.createElement('canvas');
  const emC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  colC.width = emC.width = rghC.width = bmpC.width = size;
  colC.height = emC.height = rghC.height = bmpC.height = size;

  const c = colC.getContext('2d');
  const e = emC.getContext('2d');
  const r = rghC.getContext('2d');
  const b = bmpC.getContext('2d');

  // Outer machined chrome bevel frame
  c.fillStyle = '#aebfd4';
  c.fillRect(0, 0, size, size);
  r.fillStyle = '#242424'; // ultra-glossy beveled outer edge
  r.fillRect(0, 0, size, size);
  b.fillStyle = '#d8d8d8';
  b.fillRect(0, 0, size, size);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, size, size);

  // Subtle brushed streaks on outer frame
  const trng = mulberry32(4242);
  for (let i = 0; i < 650; i++) {
    const y = trng() * size;
    c.strokeStyle = trng() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(15,25,40,0.09)';
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(size, y);
    c.stroke();
  }

  // Glowing recessed cyan energy channel
  const pad = 54;
  const ch = 22;
  e.strokeStyle = '#38e8ff';
  e.lineWidth = ch;
  e.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Brighter inner white-hot filament line inside the channel
  e.strokeStyle = '#c8faff';
  e.lineWidth = 8;
  e.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  c.strokeStyle = '#5eeeff';
  c.lineWidth = ch;
  c.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  b.strokeStyle = '#141414';
  b.lineWidth = ch + 6;
  b.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Inner dark brushed titanium recessed plate
  const ip = pad + ch * 0.65;
  const grad = c.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.42);
  grad.addColorStop(0, '#3a4a62');
  grad.addColorStop(1, '#1d2534');
  c.fillStyle = grad;
  c.fillRect(ip, ip, size - ip * 2, size - ip * 2);

  r.fillStyle = '#484848';
  r.fillRect(ip, ip, size - ip * 2, size - ip * 2);
  b.fillStyle = '#929292';
  b.fillRect(ip, ip, size - ip * 2, size - ip * 2);

  // Precision corner bolts on inner plate
  const boltOff = ip + 28;
  for (const [bx, by] of [
    [boltOff, boltOff],
    [size - boltOff, boltOff],
    [boltOff, size - boltOff],
    [size - boltOff, size - boltOff],
  ]) {
    c.fillStyle = '#7e93ad';
    c.beginPath();
    c.arc(bx, by, 7, 0, Math.PI * 2);
    c.fill();
    b.fillStyle = '#eaeaea';
    b.beginPath();
    b.arc(bx, by, 7, 0, Math.PI * 2);
    b.fill();
  }

  // Glowing precision diamond core emblem in center of face
  const cx = size / 2;
  const cy = size / 2;
  const drawDiamond = (ctx, rad) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - rad);
    ctx.lineTo(cx + rad, cy);
    ctx.lineTo(cx, cy + rad);
    ctx.lineTo(cx - rad, cy);
    ctx.closePath();
  };
  drawDiamond(e, 74);
  e.fillStyle = '#0e6d99';
  e.fill();
  e.strokeStyle = '#6cf2ff';
  e.lineWidth = 10;
  e.stroke();

  drawDiamond(e, 34);
  e.fillStyle = '#d8fcff';
  e.fill();

  drawDiamond(c, 74);
  c.strokeStyle = '#5eeeff';
  c.lineWidth = 8;
  c.stroke();

  const mk = (cv, isColor) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: mk(colC, true),
    emissiveMap: mk(emC, true),
    roughnessMap: mk(rghC, false),
    bumpMap: mk(bmpC, false),
  };
}

function createFloorGlazeTexture() {
  const size = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');

  // Transparent glossy center, opaque dark obsidian outer edges
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0.0, 'rgba(3, 5, 10, 0.36)');
  grad.addColorStop(0.45, 'rgba(2, 4, 8, 0.56)');
  grad.addColorStop(0.82, 'rgba(2, 4, 8, 0.90)');
  grad.addColorStop(1.0, 'rgba(2, 4, 8, 1.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural tile grid etched into the glossy studio floor
  ctx.strokeStyle = 'rgba(70, 140, 190, 0.06)';
  ctx.lineWidth = 2;
  const step = size / 16;
  for (let i = 0; i <= 16; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const metalDarkTex = createBrushedMetalTextures('#151c27', 22);
const metalMidTex = createBrushedMetalTextures('#2a3547', 26);

const matChassis = new THREE.MeshStandardMaterial({
  map: metalDarkTex.map,
  roughnessMap: metalDarkTex.roughnessMap,
  bumpMap: metalDarkTex.bumpMap,
  bumpScale: 0.015,
  metalness: 0.9,
  roughness: 0.3,
});

const matTrim = new THREE.MeshStandardMaterial({
  map: metalMidTex.map,
  roughnessMap: metalMidTex.roughnessMap,
  bumpMap: metalMidTex.bumpMap,
  bumpScale: 0.012,
  metalness: 0.94,
  roughness: 0.22,
});

const matChrome = new THREE.MeshStandardMaterial({
  color: 0xd8e4f2,
  metalness: 1.0,
  roughness: 0.1,
});

const matAnodized = new THREE.MeshStandardMaterial({
  color: 0x0e131b,
  metalness: 0.85,
  roughness: 0.38,
});

const matGlowCyan = new THREE.MeshStandardMaterial({
  color: 0x0c2230,
  emissive: new THREE.Color(0x28dcff),
  emissiveIntensity: 0.92,
  metalness: 0.2,
  roughness: 0.2,
});

const matGlowChamber = new THREE.MeshStandardMaterial({
  color: 0x04141e,
  emissive: new THREE.Color(0x2adfff),
  emissiveIntensity: 0.85,
  metalness: 0.1,
  roughness: 0.15,
});

const matAmberLED = new THREE.MeshStandardMaterial({
  color: 0x2a1808,
  emissive: new THREE.Color(0xff9b2f),
  emissiveIntensity: 1.35,
  roughness: 0.2,
});

// ============================================================
// GLOSSY REFLECTIVE BLACK STUDIO FLOOR
// ============================================================
const reflectorGeo = new THREE.PlaneGeometry(64, 64);
const floorReflector = new Reflector(reflectorGeo, {
  clipBias: 0.003,
  textureWidth: 1024,
  textureHeight: 1024,
  color: 0x3b4a5e,
});
floorReflector.rotation.x = -Math.PI / 2;
floorReflector.position.y = 0;
scene.add(floorReflector);

const floorGlaze = new THREE.Mesh(
  new THREE.PlaneGeometry(64, 64),
  new THREE.MeshBasicMaterial({
    map: createFloorGlazeTexture(),
    transparent: true,
    depthWrite: false,
  })
);
floorGlaze.rotation.x = -Math.PI / 2;
floorGlaze.position.y = 0.004;
scene.add(floorGlaze);

// Subtle glowing circular floor target rings directly under machine
const floorRing1 = new THREE.Mesh(
  new THREE.RingGeometry(2.05, 2.1, 96),
  new THREE.MeshBasicMaterial({
    color: 0x2cd8ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
floorRing1.rotation.x = -Math.PI / 2;
floorRing1.position.y = 0.008;
scene.add(floorRing1);

const floorRing2 = new THREE.Mesh(
  new THREE.RingGeometry(2.85, 2.88, 96),
  new THREE.MeshBasicMaterial({
    color: 0x2890cc,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
floorRing2.rotation.x = -Math.PI / 2;
floorRing2.position.y = 0.008;
scene.add(floorRing2);

// Expanding shockwave rings (up to 2 simultaneous on climax)
const makeShockRing = () => {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.965, 1.0, 128),
    new THREE.MeshBasicMaterial({
      color: 0x7ef2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  scene.add(m);
  return m;
};
const shockRingA = makeShockRing();
const shockRingB = makeShockRing();

// ============================================================
// FUTURISTIC INDUSTRIAL MACHINE ("QUANTUM REPLICATOR")
// ============================================================
const machine = new THREE.Group();
scene.add(machine);

// 1. Heavy pedestal base
const baseLower = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.28, 3.4, 4, 0.07), matAnodized);
baseLower.position.y = 0.14;
baseLower.receiveShadow = true;
machine.add(baseLower);

const baseGlowStrip = new THREE.Mesh(new THREE.BoxGeometry(3.06, 0.045, 3.06), matGlowCyan);
baseGlowStrip.position.y = 0.295;
machine.add(baseGlowStrip);

const baseMid = new THREE.Mesh(new RoundedBoxGeometry(2.96, 0.34, 2.96, 4, 0.07), matChassis);
baseMid.position.y = 0.48;
machine.add(baseMid);

// Subtle corner bevel bolts on base
for (const sx of [-1, 1]) {
  for (const sz of [-1, 1]) {
    const pad = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.22, 0.46, 3, 0.04), matTrim);
    pad.position.set(sx * 1.48, 0.36, sz * 1.48);
    machine.add(pad);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.05), matAmberLED);
    led.position.set(sx * 1.48, 0.38, sz * 1.71);
    machine.add(led);
  }
}

// 2. Main Reactor Body (recessed octagonal core + cooling fins)
const bodyCore = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 1.26, 8), matAnodized);
bodyCore.position.y = 1.24;
bodyCore.rotation.y = Math.PI / 8;
machine.add(bodyCore);

// Inner recessed plasma chamber glow ring visible through fins
const chamberBand = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.22, 48, 1, true), matGlowChamber);
chamberBand.position.y = 1.24;
machine.add(chamberBand);

// Upper and lower structural collars
const collarLower = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.48, 0.16, 8), matTrim);
collarLower.position.y = 0.72;
collarLower.rotation.y = Math.PI / 8;
machine.add(collarLower);

const collarUpper = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 1.4, 0.24, 8), matChassis);
collarUpper.position.y = 1.84;
collarUpper.rotation.y = Math.PI / 8;
machine.add(collarUpper);

// Cooling fin blades on all 4 cardinal sides
for (let side = 0; side < 4; side++) {
  const finGroup = new THREE.Group();
  finGroup.rotation.y = (side * Math.PI) / 2;
  for (let i = -3; i <= 3; i++) {
    const fin = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.92, 0.28, 2, 0.015), matTrim);
    fin.position.set(i * 0.175, 1.24, 1.18);
    finGroup.add(fin);
  }
  machine.add(finGroup);
}

// 4 Corner Hydraulic Buttress Pillars + Animated Chrome Pistons
const pistonRods = [];
for (let i = 0; i < 4; i++) {
  const angle = Math.PI / 4 + (i * Math.PI) / 2;
  const px = Math.cos(angle) * 1.56;
  const pz = Math.sin(angle) * 1.56;

  const pGroup = new THREE.Group();
  pGroup.position.set(px, 0, pz);
  pGroup.rotation.y = -angle;

  const housing = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.85, 0.36, 3, 0.05), matChassis);
  housing.position.y = 0.92;
  pGroup.add(housing);

  const clampTop = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.18, 0.4, 2, 0.04), matTrim);
  clampTop.position.y = 1.86;
  pGroup.add(clampTop);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.72, 24), matChrome);
  rod.position.y = 1.52;
  pGroup.add(rod);
  pistonRods.push(rod);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 12, 24), matGlowCyan);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 1.36;
  pGroup.add(collarRing);

  machine.add(pGroup);
}

// 3. Top Intake Aperture & Energy Core Pit
const topDeck = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.46, 32), matTrim);
topDeck.rotation.x = -Math.PI / 2;
topDeck.position.y = 1.965;
machine.add(topDeck);

const apertureLip = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.075, 20, 64), matTrim);
apertureLip.rotation.x = Math.PI / 2;
apertureLip.position.y = 1.99;
machine.add(apertureLip);

const apertureGlow = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.032, 16, 64), matGlowChamber);
apertureGlow.rotation.x = Math.PI / 2;
apertureGlow.position.y = 1.95;
machine.add(apertureGlow);

// Deep glowing energy shaft inside machine
const chamberShaft = new THREE.Mesh(
  new THREE.CylinderGeometry(0.84, 0.62, 0.85, 40, 1, true),
  new THREE.MeshBasicMaterial({
    color: 0x05283a,
    side: THREE.BackSide,
  })
);
chamberShaft.position.y = 1.52;
machine.add(chamberShaft);

const coreFloorDisc = new THREE.Mesh(
  new THREE.CircleGeometry(0.84, 48),
  new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.18, 0.82, 1.15),
  })
);
coreFloorDisc.rotation.x = -Math.PI / 2;
coreFloorDisc.position.y = 1.42;
machine.add(coreFloorDisc);

// Subtle radial LED tick markers around the top collar
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  const tick = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.018, 0.14),
    i % 4 === 0 ? matAmberLED : matGlowCyan
  );
  tick.position.set(Math.cos(a) * 1.24, 1.975, Math.sin(a) * 1.24);
  tick.rotation.y = -a + Math.PI / 2;
  machine.add(tick);
}

// 4. Eight Mechanical Iris Shutter Blades
const irisBlades = [];
const bladeShape = new THREE.Shape();
bladeShape.moveTo(0, 0);
bladeShape.lineTo(0.88, 0);
bladeShape.lineTo(0.56, 0.42);
bladeShape.lineTo(-0.08, 0.16);
bladeShape.closePath();
const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
  depth: 0.032,
  bevelEnabled: true,
  bevelThickness: 0.008,
  bevelSize: 0.008,
  bevelSegments: 2,
});
for (let i = 0; i < 8; i++) {
  const pivot = new THREE.Group();
  const a = (i / 8) * Math.PI * 2;
  pivot.position.set(Math.cos(a) * 0.96, 1.92, Math.sin(a) * 0.96);
  pivot.rotation.y = -a + Math.PI;
  const blade = new THREE.Mesh(bladeGeo, matChassis);
  blade.rotation.x = -Math.PI / 2;
  pivot.add(blade);
  machine.add(pivot);
  irisBlades.push(pivot);
}

// 5. Overhead Articulated 4-Arm Robotic Gantry Claw
const gantry = new THREE.Group();
scene.add(gantry);

const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 18, 24), matChrome);
mast.position.y = 9.0;
gantry.add(mast);

const mastSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.85, 16), matChassis);
mastSleeve.position.y = 0.65;
gantry.add(mastSleeve);

const wristHub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.36, 8), matTrim);
wristHub.position.y = 0.18;
gantry.add(wristHub);

const wristGlow = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.024, 12, 32), matGlowCyan);
wristGlow.rotation.x = Math.PI / 2;
wristGlow.position.y = 0.0;
gantry.add(wristGlow);

const clawArms = [];
for (let i = 0; i < 4; i++) {
  const armRoot = new THREE.Group();
  armRoot.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;

  const shoulder = new THREE.Group();
  shoulder.position.set(0.36, 0.12, 0);
  armRoot.add(shoulder);

  const joint1 = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.16, 16), matChrome);
  joint1.rotation.x = Math.PI / 2;
  shoulder.add(joint1);

  const upperBar = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.09, 0.12, 2, 0.02), matChassis);
  upperBar.position.set(0.34, 0, 0);
  shoulder.add(upperBar);

  const elbow = new THREE.Group();
  elbow.position.set(0.68, 0, 0);
  shoulder.add(elbow);

  const joint2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 16), matChrome);
  joint2.rotation.x = Math.PI / 2;
  elbow.add(joint2);

  const foreBar = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.075, 0.095, 2, 0.02), matTrim);
  foreBar.position.set(0.32, 0, 0);
  elbow.add(foreBar);

  const tipPad = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.16, 0.12, 2, 0.02), matAnodized);
  tipPad.position.set(0.64, -0.02, 0);
  elbow.add(tipPad);

  const tipGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.08), matGlowCyan);
  tipGlow.position.set(0.57, -0.02, 0);
  elbow.add(tipGlow);

  gantry.add(armRoot);
  clawArms.push({ shoulder, elbow });
}

// 6. Volumetric Tractor Beam Cone (used during 8→64, 64→512, 512→4096 suction)
const beamMat = new THREE.MeshBasicMaterial({
  color: 0x36e6ff,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const tractorBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 0.72, 6.2, 48, 1, true), beamMat);
tractorBeam.position.y = 5.05;
scene.add(tractorBeam);

// Soft volumetric plasma flash sprite (smooth radial falloff, zero hard edge!)
function createSoftFlashTexture() {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.16, 'rgba(180, 248, 255, 0.92)');
  g.addColorStop(0.42, 'rgba(46, 206, 255, 0.36)');
  g.addColorStop(0.72, 'rgba(18, 120, 200, 0.08)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const flashMat = new THREE.SpriteMaterial({
  map: createSoftFlashTexture(),
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const flashCore = new THREE.Sprite(flashMat);
flashCore.position.y = 2.08;
scene.add(flashCore);

// ============================================================
// LIGHTING (Cinematic dark studio + reactive chamber light)
// ============================================================
const keyLight = new THREE.DirectionalLight(0xeef6ff, 2.4);
keyLight.position.set(6, 12, 8);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x49c9ff, 2.2);
rimLight.position.set(-7, 6, -6);
scene.add(rimLight);

const warmRim = new THREE.DirectionalLight(0xffcf9a, 0.95);
warmRim.position.set(8, 3, -9);
scene.add(warmRim);

const hemiLight = new THREE.HemisphereLight(0x3a648a, 0x050911, 0.45);
scene.add(hemiLight);

const chamberLight = new THREE.PointLight(0x45ebff, 3.2, 16, 1.7);
chamberLight.position.set(0, 2.25, 0);
scene.add(chamberLight);

const monolithLight = new THREE.PointLight(0x3cdfff, 0, 36, 1.6);
monolithLight.position.set(0, 7.0, 6.5);
scene.add(monolithLight);

// ============================================================
// 4,096 GLOWING METALLIC CUBES (SINGLE INSTANCED MESH!)
// ============================================================
const cubeTex = createCubeTextures();
const cubeGeo = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
const cubeMat = new THREE.MeshStandardMaterial({
  map: cubeTex.map,
  emissive: new THREE.Color(0x3adfff),
  emissiveMap: cubeTex.emissiveMap,
  emissiveIntensity: 0.92,
  roughnessMap: cubeTex.roughnessMap,
  bumpMap: cubeTex.bumpMap,
  bumpScale: 0.028,
  metalness: 0.92,
  roughness: 0.22,
});

const cubesMesh = new THREE.InstancedMesh(cubeGeo, cubeMat, MAX_CUBES);
cubesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(cubesMesh);

// Pre-compute deterministic cube metadata
const cubeMeta = new Array(MAX_CUBES);
const baseColor = new THREE.Color();
for (let i = 0; i < MAX_CUBES; i++) {
  const theta = rng() * Math.PI * 2;
  const phi = Math.acos(1 - rng() * 0.82); // upward fountain cone
  const speed = 0.72 + rng() * 0.65;
  cubeMeta[i] = {
    dirX: Math.sin(phi) * Math.cos(theta),
    dirY: Math.cos(phi),
    dirZ: Math.sin(phi) * Math.sin(theta),
    speed,
    spinAxis: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(),
    spinSpeed: (2.2 + rng() * 4.5) * (rng() > 0.5 ? 1 : -1),
    angle: rng() * Math.PI * 2,
    swirlOffset: rng() * Math.PI * 2,
    delay: rng(),
    tint: 0.88 + rng() * 0.22,
  };
  baseColor.setRGB(0.86 * cubeMeta[i].tint, 0.95 * cubeMeta[i].tint, 1.0);
  cubesMesh.setColorAt(i, baseColor);
}
cubesMesh.instanceColor.needsUpdate = true;

// Pre-compute exact symmetrical lattice target coordinates per stage
function buildGridTargets(n, spacing, centerY) {
  const arr = new Float32Array(n * n * n * 3);
  const offset = (n - 1) * 0.5;
  let k = 0;
  for (let y = 0; y < n; y++) {
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        arr[k * 3 + 0] = (x - offset) * spacing;
        arr[k * 3 + 1] = centerY + (y - offset) * spacing;
        arr[k * 3 + 2] = (z - offset) * spacing;
        k++;
      }
    }
  }
  return arr;
}

const STAGE_TARGETS = {
  1: new Float32Array([0, 3.48, 0]),
  2: new Float32Array([-0.58, 3.48, 0, 0.58, 3.48, 0]),
  8: buildGridTargets(2, 0.82, 3.72),
  64: buildGridTargets(4, 0.58, 4.35),
  512: buildGridTargets(8, 0.41, 5.45),
  4096: buildGridTargets(16, 0.365, 6.85),
};

const STAGE_SCALE = {
  1: 0.72,
  2: 0.62,
  8: 0.56,
  64: 0.42,
  512: 0.30,
  4096: 0.255,
};

// Re-order final 4096 wave delay radially + bottom-to-top for hypnotic snap-in
const FINAL_DELAY = new Float32Array(MAX_CUBES);
for (let i = 0; i < MAX_CUBES; i++) {
  const x = STAGE_TARGETS[4096][i * 3 + 0];
  const y = STAGE_TARGETS[4096][i * 3 + 1] - 6.85;
  const z = STAGE_TARGETS[4096][i * 3 + 2];
  const r = Math.hypot(x, y, z) / 4.7;
  FINAL_DELAY[i] = clamp01(r * 0.68 + ((y + 2.8) / 5.6) * 0.22 + cubeMeta[i].delay * 0.12);
}

// ============================================================
// POST-PROCESSING (HDR BLOOM + ACES OUTPUT)
// ============================================================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(WIDTH, HEIGHT), 0.26, 0.38, 1.15);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ============================================================
// TIMELINE CHOREOGRAPHY (28.0 SECONDS — MATCHES AUDIO SCRIPT)
// ============================================================
// Flashes happen at exact timestamps:
//   Flash 1 (1 -> 2):       t = 3.80s
//   Flash 2 (2 -> 8):       t = 6.75s
//   Flash 3 (8 -> 64):      t = 9.50s
//   Flash 4 (64 -> 512):    t = 12.10s
//   Flash 5 (512 -> 4096):  t = 15.60s  (CLIMAX!)
const CYCLES = [
  {
    inCount: 1,
    outCount: 2,
    tPullStart: 1.80,
    tInDone: 3.15,
    tFlash: 3.80,
    tHoldEnd: 5.20,
    burstDur: 0.58,
    useClaw: true,
    burstHeight: 1.15,
    burstSpread: 0.65,
  },
  {
    inCount: 2,
    outCount: 8,
    tPullStart: 5.20,
    tInDone: 6.28,
    tFlash: 6.75,
    tHoldEnd: 8.20,
    burstDur: 0.62,
    useClaw: true,
    burstHeight: 1.5,
    burstSpread: 1.1,
  },
  {
    inCount: 8,
    outCount: 64,
    tPullStart: 8.20,
    tInDone: 9.12,
    tFlash: 9.50,
    tHoldEnd: 11.00,
    burstDur: 0.68,
    useClaw: false,
    burstHeight: 2.0,
    burstSpread: 1.9,
  },
  {
    inCount: 64,
    outCount: 512,
    tPullStart: 11.00,
    tInDone: 11.78,
    tFlash: 12.10,
    tHoldEnd: 13.40,
    burstDur: 0.72,
    useClaw: false,
    burstHeight: 2.6,
    burstSpread: 2.9,
  },
  {
    inCount: 512,
    outCount: 4096,
    tPullStart: 13.40,
    tInDone: 14.55,
    tFlash: 15.60,
    tHoldEnd: 28.00,
    burstDur: 4.85, // explosive fountain -> majestic magnetic lock-in
    useClaw: false,
    burstHeight: 5.8,
    burstSpread: 6.8,
  },
];

// Reusable math objects (zero allocations per frame)
const dummyObj = new THREE.Object3D();
const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpAxisQ = new THREE.Quaternion();
const rotMat = new THREE.Matrix4();
const colTmp = new THREE.Color();

function updateShockwave(mesh, t, tFlash, maxRadius, dur, intensity = 1.0) {
  const dt = t - tFlash;
  if (dt < 0 || dt > dur) {
    mesh.material.opacity = 0;
    mesh.scale.setScalar(0.01);
    return;
  }
  const p = dt / dur;
  const r = lerp(1.0, maxRadius, easeOutQuart(p));
  mesh.scale.setScalar(r);
  mesh.material.opacity = (1 - p) * (1 - p) * 0.78 * intensity;
}

function setClawPose(y, shoulderAngle, elbowAngle) {
  gantry.position.y = y;
  for (let i = 0; i < clawArms.length; i++) {
    clawArms[i].shoulder.rotation.z = shoulderAngle;
    clawArms[i].elbow.rotation.z = elbowAngle;
  }
}

function setIrisOpen(openFactor) {
  // 0 = closed tightly, 1 = wide open
  const rot = lerp(-0.56, 0.72, clamp01(openFactor));
  const rad = lerp(0.96, 1.02, clamp01(openFactor));
  for (let i = 0; i < irisBlades.length; i++) {
    const a = (i / 8) * Math.PI * 2;
    irisBlades[i].position.set(Math.cos(a) * rad, 1.92, Math.sin(a) * rad);
    irisBlades[i].rotation.y = -a + Math.PI + rot;
  }
}

function setPistonCompression(comp) {
  // 0 = resting extended, 1 = slammed down
  const y = lerp(1.54, 1.32, clamp01(comp));
  for (let i = 0; i < pistonRods.length; i++) {
    pistonRods[i].position.y = y;
  }
}

function renderAt(t) {
  // Default baseline states
  let irisOpen = 0.25;
  let clawY = 5.1;
  let shoulderA = -0.35;
  let elbowA = -0.82;
  let pistonComp = 0;
  let beamOpacity = 0;
  let flashOpacity = 0;
  let flashScale = 0.4;
  let chamberIntensity = 0.82;
  let shakeAmp = 0;
  let machineVib = 0;
  let activeCount = 1;
  let chargeGlow = 0;
  let cubeEmissive = 0.92;

  // Determine active cycle
  let stageIdx = -1;
  for (let i = 0; i < CYCLES.length; i++) {
    if (t >= CYCLES[i].tPullStart && t <= CYCLES[i].tHoldEnd) {
      stageIdx = i;
      break;
    }
  }

  // Track subtle global cube cluster rotation for hypnotic alive feel
  const slowRotY = t * 0.36;
  const rotCos = Math.cos(slowRotY);
  const rotSin = Math.sin(slowRotY);

  // ========================================================
  // 1. HERO INTRO (0.0 - 1.8s): 1 floating metallic cube
  // ========================================================
  if (t < CYCLES[0].tPullStart) {
    activeCount = 1;
    irisOpen = 0.46 + 0.06 * Math.sin(t * 2.1);
    clawY = lerp(5.4, 4.72, easeOutCubic(t / 1.8));
    shoulderA = -0.32;
    elbowA = -0.96;

    const bob = Math.sin(t * 2.2) * 0.12;
    dummyObj.position.set(0, 3.48 + bob, 0);
    dummyObj.rotation.set(0.32 + t * 0.48, t * 0.72, 0.15 * Math.sin(t * 1.4));
    dummyObj.scale.setScalar(STAGE_SCALE[1]);
    dummyObj.updateMatrix();
    cubesMesh.setMatrixAt(0, dummyObj.matrix);

    chamberIntensity = 0.78 + 0.16 * Math.sin(t * 3.0);
  } else {
    const cyc = CYCLES[stageIdx];
    const isFinal = cyc.outCount === 4096;

    // ------------------------------------------------------
    // PHASE A: PULL / SUCTION INTO MACHINE
    // ------------------------------------------------------
    if (t < cyc.tInDone) {
      const p = clamp01((t - cyc.tPullStart) / (cyc.tInDone - cyc.tPullStart));
      activeCount = cyc.inCount;
      const inTargets = STAGE_TARGETS[cyc.inCount];
      const inScale = STAGE_SCALE[cyc.inCount];

      irisOpen = lerp(0.5, 1.0, smoothstep(0, 0.25, p));
      if (p > 0.85) irisOpen = lerp(1.0, 0.02, (p - 0.85) / 0.15);

      if (cyc.useClaw) {
        // Precise 2-stage mechanical claw grab + plunge into chamber
        if (p < 0.38) {
          const gp = easeInOutCubic(p / 0.38);
          clawY = lerp(5.55, 3.92, gp);
          shoulderA = lerp(-0.35, -0.18, gp);
          elbowA = lerp(-0.85, -1.36, gp);
        } else if (p < 0.52) {
          // Clamp tightly
          const cp = easeOutBack((p - 0.38) / 0.14, 1.2);
          clawY = 3.92;
          shoulderA = lerp(-0.18, -0.34, cp);
          elbowA = lerp(-1.36, -1.56, cp);
        } else if (p < 0.86) {
          // Pull straight down into the open iris
          const pp = easeInCubic((p - 0.52) / 0.34);
          clawY = lerp(3.92, 2.05, pp);
          shoulderA = -0.34;
          elbowA = -1.56;
        } else {
          // Snap back up clear of flash
          const rp = easeOutCubic((p - 0.86) / 0.14);
          clawY = lerp(2.05, 5.95, rp);
          shoulderA = lerp(-0.34, -0.68, rp);
          elbowA = lerp(-1.56, -0.62, rp);
        }
      } else {
        // High-speed tractor-beam vortex suction!
        clawY = lerp(6.1, 7.6 + stageIdx * 0.9, smoothstep(0, 0.4, p));
        shoulderA = -0.78;
        elbowA = -0.42;
        beamOpacity = Math.sin(p * Math.PI) * (0.28 + stageIdx * 0.08);
        machineVib = Math.pow(p, 2) * (0.015 + stageIdx * 0.008);
      }

      chamberIntensity = lerp(0.85, 1.9 + stageIdx * 0.25, p);
      cubeEmissive = lerp(0.92, 1.25, p * 0.7);

      const spinRate = lerp(0.5, 4.5 + stageIdx * 2.2, easeInCubic(p));
      for (let i = 0; i < cyc.inCount; i++) {
        const tx = inTargets[i * 3 + 0];
        const ty = inTargets[i * 3 + 1];
        const tz = inTargets[i * 3 + 2];

        // Keep 2-cube cluster clearly separated facing camera
        const rAngle = cyc.inCount === 2 ? Math.sin(t * 0.9) * 0.22 : slowRotY;
        const rc = Math.cos(rAngle);
        const rs = Math.sin(rAngle);
        const sx = tx * rc - tz * rs;
        const sz = tx * rs + tz * rc;

        let localP;
        if (cyc.useClaw) {
          localP = p < 0.52 ? 0 : easeInCubic((p - 0.52) / 0.36);
        } else {
          const d = cubeMeta[i].delay * 0.34;
          localP = clamp01((p - d) / (0.94 - d));
          localP = easeInCubic(localP);
        }

        const rScale = 1 - localP * 0.94;
        const swirlA = cyc.useClaw ? 0 : localP * localP * (5.2 + stageIdx * 2.4) + cubeMeta[i].swirlOffset * localP;
        const cx = (sx * Math.cos(swirlA) - sz * Math.sin(swirlA)) * rScale;
        const cz = (sx * Math.sin(swirlA) + sz * Math.cos(swirlA)) * rScale;
        const cy = lerp(ty, 1.58, localP);

        dummyObj.position.set(cx, cy, cz);
        dummyObj.rotation.set(
          0.2 + t * spinRate * 0.45 + cubeMeta[i].angle * localP,
          t * spinRate + cubeMeta[i].angle * 0.5,
          localP * 1.2
        );
        dummyObj.scale.setScalar(inScale * lerp(1.0, 0.38, localP));
        dummyObj.updateMatrix();
        cubesMesh.setMatrixAt(i, dummyObj.matrix);
      }

      // ------------------------------------------------------
      // PHASE B: CHARGE & ANTICIPATION (iris slammed shut)
      // ------------------------------------------------------
    } else if (t < cyc.tFlash) {
      const p = clamp01((t - cyc.tInDone) / (cyc.tFlash - cyc.tInDone));
      activeCount = 0; // cubes inside the sealed chamber!
      irisOpen = 0;
      pistonComp = Math.pow(p, 1.5);
      chargeGlow = p;
      clawY = cyc.useClaw ? lerp(5.95, 6.45, p) : 8.2 + stageIdx * 0.95;
      shoulderA = -0.78;
      elbowA = -0.45;
      // Intense buildup on final climax with dramatic vacuum dip at very end
      if (isFinal) {
        machineVib = Math.sin(p * Math.PI) * 0.065;
        chamberIntensity = p < 0.78 ? lerp(1.8, 4.2, p / 0.78) : lerp(4.2, 0.25, (p - 0.78) / 0.22);
      } else {
        machineVib = p * 0.025;
        chamberIntensity = lerp(1.5, 3.1 + stageIdx * 0.35, p);
      }

      // ------------------------------------------------------
      // PHASE C: FLASH, MULTIPLICATION BURST & HOLD!
      // ------------------------------------------------------
    } else {
      const dt = t - cyc.tFlash;
      activeCount = cyc.outCount;
      const outTargets = STAGE_TARGETS[cyc.outCount];
      const outScale = STAGE_SCALE[cyc.outCount];

      irisOpen = lerp(0.0, 0.95, easeOutExpo(dt / 0.16));
      pistonComp = Math.max(0, 1 - easeOutCubic(dt / 0.35));
      clawY = isFinal ? 22.0 : 5.45 + stageIdx * 1.15;
      shoulderA = -0.82;
      elbowA = -0.4;

      // Dramatic soft plasma discharge flash & camera kick
      const fDecay = isFinal ? 0.85 : 0.44;
      if (dt < fDecay) {
        const fp = 1 - dt / fDecay;
        flashOpacity = fp * fp * (isFinal ? 0.88 : 0.68);
        flashScale = lerp(isFinal ? 3.2 : 2.1, isFinal ? 13.5 : 6.8, easeOutQuart(dt / fDecay));
        chamberIntensity = lerp(0.95, isFinal ? 4.2 : 2.8, fp * fp);
        cubeEmissive = lerp(0.92, isFinal ? 1.85 : 1.55, fp * fp);
        shakeAmp = fp * fp * (isFinal ? 0.24 : 0.045 + stageIdx * 0.022);
      } else {
        chamberIntensity = 0.84 + 0.12 * Math.sin(t * 2.4);
        cubeEmissive = 0.90 + (isFinal ? 0.08 * Math.sin(t * 1.9) : 0);
      }

      // Position & animate every emerged cube
      const outRotY = isFinal
        ? (t - cyc.tFlash) * 0.16
        : cyc.outCount === 2
          ? Math.sin(t * 0.9) * 0.22
          : t * 0.36;
      const oCos = Math.cos(outRotY);
      const oSin = Math.sin(outRotY);

      const waveT = (t - 20.5) * 1.9; // diagonal pulse wave during final hold

      for (let i = 0; i < cyc.outCount; i++) {
        const tx = outTargets[i * 3 + 0];
        const ty = outTargets[i * 3 + 1];
        const tz = outTargets[i * 3 + 2];

        const meta = cubeMeta[i];

        if (!isFinal) {
          // Crisp upward burst fountain -> spring snap into symmetrical grid
          const d = cyc.outCount <= 8 ? 0 : meta.delay * 0.22;
          const p = clamp01((dt - d) / cyc.burstDur);
          const ep = easeOutBack(p, cyc.outCount <= 8 ? 1.55 : 1.15);

          // Fountain arc lift right after flash
          const arc = Math.sin(p * Math.PI) * cyc.burstHeight;
          const rx = tx * oCos - tz * oSin;
          const rz = tx * oSin + tz * oCos;

          const startY = 1.62;
          const spreadFactor = Math.sin(p * Math.PI) * (cyc.outCount <= 8 ? 0.12 : 0.32);

          const x = lerp(0, rx, ep) + meta.dirX * cyc.burstSpread * spreadFactor * 0.35;
          const y = lerp(startY, ty, ep) + arc * 0.42 + Math.sin(t * 2.2 + i * 0.15) * 0.04 * smoothstep(0.6, 1.0, p);
          const z = lerp(0, rz, ep) + meta.dirZ * cyc.burstSpread * spreadFactor * 0.35;

          const tumbleAmt = (1 - smoothstep(0.15, 0.92, p));
          dummyObj.position.set(x, y, z);
          if (cyc.outCount <= 8) {
            dummyObj.rotation.set(
              tumbleAmt * meta.spinSpeed * 0.35,
              outRotY + tumbleAmt * 2.2,
              tumbleAmt * 0.5
            );
          } else {
            dummyObj.rotation.set(
              tumbleAmt * meta.angle + tumbleAmt * dt * meta.spinSpeed * 0.6,
              outRotY + tumbleAmt * dt * meta.spinSpeed * 0.8,
              tumbleAmt * meta.angle * 0.4
            );
          }
          const popScale = outScale * lerp(0.28, 1.0, easeOutCubic(Math.min(1, p * 2.4)));
          dummyObj.scale.setScalar(popScale);
          dummyObj.updateMatrix();
          cubesMesh.setMatrixAt(i, dummyObj.matrix);
        } else {
          // ==================================================
          // CLIMAX: 4,096-CUBE EXPLOSION -> SYMMETRICAL 16x16x16
          // ==================================================
          const burstPhase = clamp01(dt / 1.55); // massive radial outward blast
          const lockDelay = FINAL_DELAY[i] * 1.45;
          const lockPhase = clamp01((dt - 1.35 - lockDelay) / 2.25);
          const eLock = easeInOutCubic(lockPhase);

          // Explosive radial burst position at peak
          const blastProg = easeOutExpo(burstPhase);
          const bx = meta.dirX * cyc.burstSpread * meta.speed * blastProg;
          const by = 2.0 + Math.abs(meta.dirY) * (cyc.burstHeight + 3.6) * meta.speed * blastProg + 2.6 * blastProg;
          const bz = meta.dirZ * cyc.burstSpread * meta.speed * blastProg;

          // Final majestic rotating symmetrical 16×16×16 monolith position
          const rx = tx * oCos - tz * oSin;
          const rz = tx * oSin + tz * oCos;
          const breathe = 1.0 + 0.015 * Math.sin(t * 1.5);
          const hoverY = Math.sin(t * 1.3) * 0.12;
          const fx = rx * breathe;
          const fy = (ty - 6.85) * breathe + 6.85 + hoverY;
          const fz = rz * breathe;

          const x = lerp(bx, fx, eLock);
          const y = lerp(by, fy, eLock);
          const z = lerp(bz, fz, eLock);

          const tumble = 1 - eLock;
          dummyObj.position.set(x, y, z);
          dummyObj.rotation.set(
            tumble * (meta.angle + dt * meta.spinSpeed * 0.7),
            outRotY + tumble * dt * meta.spinSpeed * 0.9,
            tumble * (meta.angle * 0.5)
          );
          const s = outScale * lerp(0.32, 1.0, easeOutCubic(Math.min(1, dt * 3.0)));
          dummyObj.scale.setScalar(s);
          dummyObj.updateMatrix();
          cubesMesh.setMatrixAt(i, dummyObj.matrix);

          // Subtle diagonal luminous ripple across the 4,096 cubes during final hold
          if (t > 19.6) {
            const diag = (tx + (ty - 6.85) + tz) * 0.52;
            const pulse = 0.5 + 0.5 * Math.sin(waveT - diag);
            const boost = 0.78 + Math.pow(pulse, 4.0) * 0.42;
            colTmp.setRGB(
              0.72 * boost * meta.tint,
              0.94 * boost * meta.tint,
              1.08 * boost
            );
            cubesMesh.setColorAt(i, colTmp);
          }
        }
      }
      if (t > 19.6 && isFinal) {
        cubesMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  // Push unused instances out of sight
  cubesMesh.count = activeCount;
  cubesMesh.instanceMatrix.needsUpdate = true;

  // Apply machine animations
  setIrisOpen(irisOpen);
  setClawPose(clawY, shoulderA, elbowA);
  setPistonCompression(pistonComp);

  if (machineVib > 0) {
    machine.position.set(
      Math.sin(t * 95.3) * machineVib,
      Math.cos(t * 117.1) * machineVib * 0.4,
      Math.sin(t * 82.7) * machineVib
    );
  } else {
    machine.position.set(0, 0, 0);
  }

  beamMat.opacity = beamOpacity;
  tractorBeam.rotation.y = t * 4.5;

  flashMat.opacity = flashOpacity;
  flashCore.scale.setScalar(flashScale);

  matGlowChamber.emissiveIntensity = chamberIntensity;
  matGlowCyan.emissiveIntensity = 0.88 + chargeGlow * 1.15 + flashOpacity * 1.1;
  cubeMat.emissiveIntensity = cubeEmissive;

  chamberLight.intensity = 2.4 + chamberIntensity * 2.1;
  const monolithGlow = smoothstep(15.6, 17.5, t);
  monolithLight.intensity = monolithGlow * (4.2 + 1.2 * Math.sin(t * 2.1));

  // Shockwave rings across glossy studio floor
  shockRingA.material.opacity = 0;
  shockRingB.material.opacity = 0;
  for (let i = 0; i < CYCLES.length; i++) {
    const c = CYCLES[i];
    if (t >= c.tFlash && t <= c.tFlash + (i === 4 ? 2.1 : 1.0)) {
      if (i === 4) {
        updateShockwave(shockRingA, t, c.tFlash, 17.5, 1.85, 1.25);
        updateShockwave(shockRingB, t, c.tFlash + 0.16, 14.0, 1.65, 0.95);
      } else {
        updateShockwave(shockRingA, t, c.tFlash, 5.2 + i * 1.9, 0.95, 0.72 + i * 0.1);
      }
    }
  }

  // Smooth zoom-out cinematic camera (centered initially -> towering wide finale!)
  const camK1 = smoothstep(0.0, 5.2, t);
  const camK2 = smoothstep(5.2, 8.2, t);
  const camK3 = smoothstep(8.2, 11.0, t);
  const camK4 = smoothstep(11.0, 13.4, t);
  const camK5 = smoothstep(13.4, 15.6, t);
  const camKF = smoothstep(15.6, 20.8, t);
  const camKH = smoothstep(20.8, 28.0, t);

  const dist =
    6.9 +
    camK1 * 0.9 +
    camK2 * 1.4 +
    camK3 * 2.2 +
    camK4 * 3.1 +
    camK5 * 1.4 +
    camKF * 6.9 +
    camKH * 1.5;

  const camY =
    3.15 +
    camK1 * 0.25 +
    camK2 * 0.45 +
    camK3 * 0.75 +
    camK4 * 1.15 +
    camK5 * 0.45 +
    camKF * 1.9 +
    camKH * 0.75;

  const targetY =
    2.45 +
    camK1 * 0.2 +
    camK2 * 0.35 +
    camK3 * 0.55 +
    camK4 * 0.95 +
    camK5 * 0.3 +
    camKF * 1.25 +
    camKH * 0.25;

  // Subtle slow majestic orbit during the final showcase hold
  const orbitAngle = smoothstep(16.0, 28.0, t) * 0.52 + Math.sin(t * 0.25) * 0.04;
  const cx = Math.sin(orbitAngle) * dist;
  const cz = Math.cos(orbitAngle) * dist;

  // Micro-shake on flashes
  const shX = Math.sin(t * 71.3) * shakeAmp;
  const shY = Math.cos(t * 89.7) * shakeAmp;

  camera.position.set(cx + shX, camY + shY, cz);
  camera.lookAt(0, targetY, 0);

  // Dynamic bloom intensity spike on flashes (crisp, never washed out!)
  bloomPass.strength = 0.25 + flashOpacity * 0.35 + chargeGlow * 0.14;

  composer.render();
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

// Initial crisp synchronous frame
renderAt(0);
