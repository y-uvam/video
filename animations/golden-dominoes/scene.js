import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DOMINO_META, DOMINO_DATA } from './domino_data.js';

// ============================================================
// CONFIG & DETERMINISTIC HELPERS
// ============================================================
const WIDTH = 1080;
const HEIGHT = 1920;
const DURATION = DOMINO_META.duration; // 24.7s
const COUNT = DOMINO_DATA.length;      // 2,728 dominoes
const { W, H, T } = DOMINO_META;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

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

// Realistic gravity tipping curve (slow initial tip -> accelerates sharply -> crisp stop + tiny damped settle bounce!)
function tipAngle(t, triggerT, fallDur, restAngle) {
  const dt = t - triggerT;
  if (dt <= 0) return 0;
  if (dt >= fallDur + 0.22) return restAngle;

  if (dt <= fallDur) {
    const p = dt / fallDur;
    // Gravity pendulum-like acceleration: blends slow nudge with accelerating drop
    const eased = 0.22 * p + 0.78 * Math.pow(p, 2.15);
    return Math.min(1, eased) * restAngle;
  }

  // Tiny tactile metallic settle bounce on impact against leaning neighbor!
  const bt = (dt - fallDur) / 0.22;
  const bounce = Math.sin(bt * Math.PI * 2.0) * Math.exp(-bt * 4.5) * 0.032;
  return restAngle - Math.abs(bounce);
}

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
renderer.toneMappingExposure = 0.94;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020203);
scene.fog = new THREE.FogExp2(0x020203, 0.011);

const camera = new THREE.PerspectiveCamera(44, WIDTH / HEIGHT, 0.08, 220);

// ============================================================
// CUSTOM HDR STUDIO SOFTBOX ENVIRONMENT (CRAFTED FOR 24K GOLD!)
// ============================================================
function createGoldStudioEnv(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060503);

  const panel = (w, h, hex, intensity, pos, rot) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity) })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(m);
  };

  // Balanced warm overhead studio softbox for lush golden specular ribbons (never blown white!)
  panel(24, 4.5, 0xfff3d8, 1.65, [0, 14, 0], [Math.PI / 2, 0, 0]);
  panel(3.8, 24, 0xffe0aa, 1.30, [8, 13, 3], [Math.PI / 2, 0, 0.2]);
  panel(3.8, 24, 0xd8ecff, 1.05, [-9, 13, -2], [Math.PI / 2, 0, -0.2]);

  // Wrap-around amber & cool-white rim strips for dramatic luxury gold contrast
  panel(6, 16, 0xffc970, 1.35, [16, 6, 12], [0, -Math.PI * 0.65, 0]);
  panel(5, 16, 0xe8f3ff, 1.15, [-15, 7, 10], [0, Math.PI * 0.55, 0]);
  panel(18, 4, 0xffa430, 1.05, [0, 3, -18], [0, 0, 0]);
  panel(18, 4, 0xffdca0, 0.80, [0, 4, 18], [0, Math.PI, 0]);

  // Subtle warm dark studio bounce from floor
  panel(30, 30, 0x1a1206, 0.55, [0, -9, 0], [-Math.PI / 2, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const tex = pmrem.fromScene(envScene, 0.03).texture;
  pmrem.dispose();
  return tex;
}

scene.environment = createGoldStudioEnv(renderer);
scene.environmentIntensity = 0.92;

// ============================================================
// PROCEDURAL 24K BRUSHED MIRROR GOLD PBR TEXTURES
// ============================================================
function createGoldTextures() {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  colC.width = rghC.width = bmpC.width = size;
  colC.height = rghC.height = bmpC.height = size;

  const c = colC.getContext('2d');
  const r = rghC.getContext('2d');
  const b = bmpC.getContext('2d');

  // Rich pure 24K gold base
  const bg = c.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0.0, '#f5c74c');
  bg.addColorStop(0.5, '#ffdf78');
  bg.addColorStop(1.0, '#d89d2b');
  c.fillStyle = bg;
  c.fillRect(0, 0, size, size);

// Rich pure 24K gold base (satin mirror sheen, zero flat blowout)
  r.fillStyle = '#363636'; // satin-glossy brushed gold (~0.21 roughness)
  r.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  // Ultra-fine satin brushed metal micro-streaks
  const trng = mulberry32(7777);
  for (let i = 0; i < 1800; i++) {
    const x = trng() * size;
    const y = trng() * size;
    const len = 35 + trng() * 180;
    const bright = trng() > 0.5;
    c.strokeStyle = bright ? 'rgba(255,248,215,0.08)' : 'rgba(130,82,12,0.07)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y + len);
    c.stroke();

    const rv = Math.floor(24 + trng() * 28);
    r.strokeStyle = `rgb(${rv},${rv},${rv})`;
    r.beginPath();
    r.moveTo(x, y);
    r.lineTo(x, y + len);
    r.stroke();

    const bv = Math.floor(118 + (trng() - 0.5) * 26);
    b.strokeStyle = `rgb(${bv},${bv},${bv})`;
    b.beginPath();
    b.moveTo(x, y);
    b.lineTo(x, y + len);
    b.stroke();
  }

  // Subtle precision chamfer border inset (pure minimalist luxury, NO text/dots/logos!)
  const pad = 28;
  c.strokeStyle = 'rgba(165,108,18,0.28)';
  c.lineWidth = 5;
  c.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  b.strokeStyle = '#404040';
  b.lineWidth = 6;
  b.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  const mk = (cv, isColor) => {
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return {
    map: mk(colC, true),
    roughnessMap: mk(rghC, false),
    bumpMap: mk(bmpC, false),
  };
}

function createObsidianGlazeTexture() {
  const size = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');

  // Mirror-clean black glass center fading seamlessly into pure studio void
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0.0, 'rgba(3, 3, 4, 0.28)');
  grad.addColorStop(0.55, 'rgba(2, 2, 3, 0.46)');
  grad.addColorStop(0.84, 'rgba(2, 2, 3, 0.88)');
  grad.addColorStop(1.0, 'rgba(2, 2, 3, 1.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// GLOSSY BLACK REFLECTIVE STUDIO FLOOR
// ============================================================
const floorSize = 96;
const floorReflector = new Reflector(new THREE.PlaneGeometry(floorSize, floorSize), {
  clipBias: 0.003,
  textureWidth: 1024,
  textureHeight: 1024,
  color: 0x4b4338, // subtle warm obsidian mirror sheen
});
floorReflector.rotation.x = -Math.PI / 2;
floorReflector.position.y = 0;
scene.add(floorReflector);

const floorGlaze = new THREE.Mesh(
  new THREE.PlaneGeometry(floorSize, floorSize),
  new THREE.MeshBasicMaterial({
    map: createObsidianGlazeTexture(),
    transparent: true,
    depthWrite: false,
  })
);
floorGlaze.rotation.x = -Math.PI / 2;
floorGlaze.position.y = 0.003;
scene.add(floorGlaze);

// Subtle golden floor ripple ring triggered at the grand climax wave!
const waveRingMat = new THREE.MeshBasicMaterial({
  color: 0xffc855,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const waveRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.0, 128), waveRingMat);
waveRing.rotation.x = -Math.PI / 2;
waveRing.position.y = 0.012;
scene.add(waveRing);

// ============================================================
// CINEMATIC STUDIO LIGHTING
// ============================================================
const keyLight = new THREE.DirectionalLight(0xfff0cf, 1.55);
keyLight.position.set(14, 28, 18);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xffb84d, 1.35);
rimLight.position.set(-18, 12, -16);
scene.add(rimLight);

const coolBack = new THREE.DirectionalLight(0xcbe4ff, 0.72);
coolBack.position.set(-12, 16, 18);
scene.add(coolBack);

const hemi = new THREE.HemisphereLight(0x524022, 0x050403, 0.42);
scene.add(hemi);

// Very gentle ambient-feel fill light (kept high/soft so zero harsh bulb dot on floor!)
const heroSpot = new THREE.PointLight(0xffcf6e, 0.0, 28, 2.0);
heroSpot.position.set(0, 14, 0);
scene.add(heroSpot);

const macroLight = new THREE.PointLight(0xffe7b8, 0.0, 14, 2.0);
macroLight.position.set(2.5, 4.0, 2.5);
scene.add(macroLight);

// ============================================================
// 2,728 IDENTICAL BEVELED 24K GOLD DOMINOES (INSTANCED MESH!)
// ============================================================
const goldTex = createGoldTextures();
const dominoGeo = new RoundedBoxGeometry(W, H, T, 3, 0.024);
// Shift geometry so the bottom-front tipping edge sits EXACTLY at (0, 0, 0)!
// When rotating +theta around local +X, the domino tilts cleanly forward toward +Z
// with zero floor sinking!
dominoGeo.translate(0, H * 0.5, -T * 0.5);

const dominoMat = new THREE.MeshStandardMaterial({
  map: goldTex.map,
  roughnessMap: goldTex.roughnessMap,
  bumpMap: goldTex.bumpMap,
  bumpScale: 0.015,
  metalness: 0.96,
  roughness: 0.22,
});

const dominoMesh = new THREE.InstancedMesh(dominoGeo, dominoMat, COUNT);
dominoMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(dominoMesh);

// Very subtle warm-tone micro-variation across dominoes so waves catch light richly
const colTmp = new THREE.Color();
const crng = mulberry32(1337);
for (let i = 0; i < COUNT; i++) {
  const v = 0.93 + crng() * 0.14;
  colTmp.setRGB(v, v * 0.96, v * 0.88);
  dominoMesh.setColorAt(i, colTmp);
}
dominoMesh.instanceColor.needsUpdate = true;

// ============================================================
// POST-PROCESSING (SUBTLE CINEMA BLOOM FOR GOLD SPECULAR GLINTS)
// ============================================================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(WIDTH, HEIGHT), 0.14, 0.34, 1.35);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Pre-compute front-edge pivot offset for every domino once
const pivotX = new Float32Array(COUNT);
const pivotZ = new Float32Array(COUNT);
const cosYaw = new Float32Array(COUNT);
const sinYaw = new Float32Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  const d = DOMINO_DATA[i];
  const sy = Math.sin(d.yaw);
  const cy = Math.cos(d.yaw);
  sinYaw[i] = sy;
  cosYaw[i] = cy;
  // Front-bottom edge is +T/2 forward along facing vector (sy, cy)
  pivotX[i] = d.x + sy * (T * 0.5);
  pivotZ[i] = d.z + cy * (T * 0.5);
}

// Reusable math objects (zero allocations per frame)
const matYaw = new THREE.Matrix4();
const matTilt = new THREE.Matrix4();
const matInst = new THREE.Matrix4();
const matTmp = new THREE.Matrix4();

function renderAt(t) {
  let waveEnergy = 0;
  let activeX = 0;
  let activeZ = 0;
  let activeCount = 0;

  for (let i = 0; i < COUNT; i++) {
    const d = DOMINO_DATA[i];
    const angle = tipAngle(t, d.t, d.dur, d.rest);

    // Subtle specular glint highlight flash when domino is mid-fall (catching studio softbox!)
    if (angle > 0.05 && angle < d.rest - 0.02) {
      activeX += d.x;
      activeZ += d.z;
      activeCount++;
      waveEnergy += 1;
    }

    // Build exact transform: Translate(pivot) * RotateY(yaw) * RotateX(angle)
    matYaw.makeRotationY(d.yaw);
    matTilt.makeRotationX(angle);
    matInst.multiplyMatrices(matYaw, matTilt);
    matInst.setPosition(pivotX[i], 0, pivotZ[i]);
    dominoMesh.setMatrixAt(i, matInst);
  }
  dominoMesh.instanceMatrix.needsUpdate = true;

  // Keep reflections silky-clean from studio softboxes (no harsh point-light bulb dots!)
  heroSpot.intensity = 0;
  macroLight.intensity = 0;

  // Grand climax golden shockwave ring racing beneath the 360° domino tsunami!
  const wt = t - DOMINO_META.tWaveStart;
  if (wt >= 0 && wt <= 1.9) {
    const wp = wt / 1.9;
    waveRing.scale.setScalar(lerp(15.6, 23.5, Math.pow(wp, 0.85)));
    waveRingMat.opacity = Math.sin(wp * Math.PI) * 0.48;
  } else {
    waveRingMat.opacity = 0;
  }

  // Slight dramatic bloom bump during the climax synchronized golden wave
  const climaxBoost =
    wt >= 0 && wt <= 2.2 ? Math.sin((wt / 2.2) * Math.PI) * 0.06 : 0;
  bloomPass.strength = 0.14 + climaxBoost;

  // ============================================================
  // UNBROKEN CONTINUOUS CINEMATIC CAMERA CRANE
  // Clean macro hero -> rising pull-back -> full 360° wide finale!
  // ============================================================
  const pMacroHold = smoothstep(0.0, 1.85, t);
  const pSplit = smoothstep(1.65, 3.6, t);
  const pMid = smoothstep(3.4, 7.6, t);
  const pSpiral1 = smoothstep(7.2, 13.8, t);
  const pSpiral2 = smoothstep(13.4, 19.8, t);
  const pWave = smoothstep(19.3, 21.8, t);
  const pHold = smoothstep(21.8, DURATION, t);

  // Smooth orbit angle sweeping across the golden specular reflection
  const camAzimuth =
    -0.46 +
    pMacroHold * 0.20 +
    pSplit * 0.34 +
    pMid * 0.40 +
    pSpiral1 * 0.62 +
    pSpiral2 * 0.54 +
    pWave * 0.24 +
    pHold * 0.14;

  // Distance pulls seamlessly from clean hero macro (3.15) -> FULL wide frame (62.5)!
  const camDist =
    3.15 +
    pMacroHold * 0.35 +
    pSplit * 3.8 +
    pMid * 7.2 +
    pSpiral1 * 14.5 +
    pSpiral2 * 18.0 +
    pWave * 13.5 +
    pHold * 2.0;

  // Elevation rises gracefully from low grazing macro (1.18) -> dramatic high overview (58.0)!
  const camHeight =
    1.18 +
    pMacroHold * 0.22 +
    pSplit * 3.0 +
    pMid * 7.4 +
    pSpiral1 * 15.0 +
    pSpiral2 * 18.2 +
    pWave * 12.2 +
    pHold * 1.8;

  // Look target begins on the hero domino body (0, 0.44, 0.04) -> settles squarely at floor center
  const lookY = lerp(0.44, 0.0, smoothstep(1.8, 7.0, t));
  const lookZ = lerp(0.04, 0.0, smoothstep(1.8, 6.0, t));

  camera.position.set(
    Math.sin(camAzimuth) * camDist,
    camHeight,
    Math.cos(camAzimuth) * camDist
  );
  camera.lookAt(0, lookY, lookZ);

  // Subtle macro-breath shake on the massive climax wave impact!
  if (wt >= 0 && wt < 0.7) {
    const sp = 1 - wt / 0.7;
    camera.position.y += Math.sin(t * 72) * sp * sp * 0.12;
  }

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

renderAt(0);
