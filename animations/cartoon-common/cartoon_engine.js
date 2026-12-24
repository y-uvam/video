/**
 * cartoon_engine.js — FRAME-BY-FRAME cartoon engine (default route).
 *
 * How real cartoons work, and how this engine works: the animator authors
 * KEY POSES (joint angles at key times) + reusable CYCLES (walk/run/talk...),
 * and the computer INBETWEENS every joint on EVERY frame at 30fps (default;
 * spline inbetweening + spring-damper secondary motion + micro-life).
 * 10s = 300 frames, 33s ≈ 1000 frames — all drawn by the rig, so the
 * character can never morph or break consistency the way 240 separate
 * AI images would. Image-keyframe shots (shot.image) still render for
 * legacy episodes but are slideshow-risk and QC fails them by default.
 *
 *
 * Driven by episode.json (schema: docs/EPISODE_SCHEMA.md). Characters are
 * parameterized rigs, NOT zooming stills. REUSABLE DEFAULTS baked in for every
 * episode (v2 system): easing + anticipation/overshoot on pose changes,
 * squash-and-stretch, secondary motion (bell/hair/cloth/tail/whiskers),
 * contact shadows, cel shading + rim light, emotion icons (sweat/anger/heart/
 * Zzz/stars), shot transitions (whip/doorWipe/fade/pop), close-up/reaction
 * framing, karaoke word-highlight Hindi subtitles in the safe zone, profile
 * colour grades (kids / mythology / dark-reel, see cartoon-common/profiles.json).
 *
 * Deterministic: renderAt(t) depends only on t, so HyperFrames can seek.
 */
export function mountCartoon(cfg) {
  const W = cfg.width || 1080;
  const H = cfg.height || 1920;
  const DURATION = cfg.duration;
  const FPS = cfg.fps || 30; // smooth default; every frame is inbetweened (QC gate >= 24)
  const canvas = document.getElementById('scene-canvas');
  const ctx = canvas.getContext('2d');
  const INK = '#1c110a';

  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
  // Smootherstep (quintic): velocity + acceleration both zero at the ends,
  // so moves start/stop without a snap. All acting eases build on it.
  const smoother = (t) => { const u = clamp01(t); return u * u * u * (u * (u * 6 - 15) + 10); };
  const easeInOut = smoother;
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const bump = (u) => { const x = Math.sin(Math.PI * clamp01(u)); return x * x; }; // smooth 0->1->0
  // Overshoot + settle, C1-smooth everywhere (no derivative jumps).
  const easeOutBack = (t) => { const u = clamp01(t); return smoother(u) + 0.07 * bump((u - 0.5) / 0.5) * (u > 0.5 ? 1 : 0); };
  // Anticipation dip -> drive -> overshoot -> settle, all smooth bumps.
  const easeAnticipate = (t) => {
    const u = clamp01(t);
    return smoother(u) - 0.16 * bump(u / 0.5) * (1 - u) * (u < 0.5 ? 1 : 0)
      + 0.06 * bump((u - 0.55) / 0.45) * (u > 0.55 ? 1 : 0);
  };
  // Root travel ease: mostly constant speed (feet can plant) with soft ends.
  const rootEase = (p) => 0.45 * clamp01(p) + 0.55 * smoother(p);
  // Smooth value noise (hashed lattice + smootherstep): FX flicker without
  // per-frame random jitter or abs() cusps.
  const hash1 = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const noise1 = (x) => {
    const i = Math.floor(x), f = x - i;
    return lerp(hash1(i), hash1(i + 1), smoother(f)) * 2 - 1; // -1..1, C1
  };
  const noise01 = (x) => 0.5 + 0.5 * noise1(x);
  // Profile defaults (mirror of animations/cartoon-common/profiles.json).
  const PROFILES = {
    kids:      { grade: 'kids-vibrant',      sub: '#ffffff', hi: '#ffd93b', hook: '#ffe9a8', vignette: 0.22, grain: 0.0,  fx: 1.15 },
    mythology: { grade: 'mythology-natural', sub: '#ffffff', hi: '#f2d080', hook: '#ffe9a8', vignette: 0.34, grain: 0.04, fx: 1.0 },
    'dark-reel': { grade: 'dark-cinematic',  sub: '#f5ead2', hi: '#ffb347', hook: '#ffd9a0', vignette: 0.52, grain: 0.1,  fx: 1.25 },
  };
  const PROF = { ...(PROFILES[cfg.profile] || PROFILES.mythology) };
  if (cfg.grade) PROF.grade = cfg.grade;
  if (cfg.filmGrain != null) PROF.grain = cfg.filmGrain;
  if (cfg.vignette != null) PROF.vignette = cfg.vignette;
  // Deterministic blink: interval varies per character (2.6–4.2s), never synced.
  // Smooth blink: eyelid amount 0..1 over ~0.18s, interval varies per
  // character (2.6-4.2s), never synced. blinkAt kept for legacy callers.
  const blinkAmount = (t, off) => {
    const iv = 2.6 + ((off * 37) % 1.6);
    const ph = (t + off * 1.7) % iv;
    return ph < 0.18 ? bump(ph / 0.18) : 0;
  };
  const blinkAt = (t, off) => blinkAmount(t, off) > 0.55;
  // Eye darts: gaze target changes every ~0.9s, glides there in ~0.12s.
  const eyeDart = (t, off) => {
    const step = 0.9, i = Math.floor((t + off * 3.1) / step), f = ((t + off * 3.1) % step) / step;
    const a = hash1(i * 3 + Math.floor(off * 10)) * 2 - 1;
    const b = hash1((i + 1) * 3 + Math.floor(off * 10)) * 2 - 1;
    return lerp(a, b, smoother(clamp01(f / 0.14))) * 0.5;
  };
  // Mouth openness: intensity-aware, non-uniform (two summed rates).
  const mouthOpen = (t, off, intensity) => {
    const base = 0.5 + 0.32 * noise1(t * 7.5 + off * 3) + 0.18 * Math.sin(t * 13.1 + off * 2.1);
    return clamp01((0.18 + 0.82 * base) * (0.55 + 0.45 * (intensity ?? 1)));
  };
  // Pose anticipation: blend idle -> target pose with overshoot at shot start.
  function poseBlend(poseName, shotT) {
    const target = ARM_POSES[poseName] || ARM_POSES.idle;
    const k = easeAnticipate(clamp01(shotT / 0.38));
    const idle = ARM_POSES.idle;
    return {
      l: [lerp(idle.l[0], target.l[0], k), lerp(idle.l[1], target.l[1], k)],
      r: [lerp(idle.r[0], target.r[0], k), lerp(idle.r[1], target.r[1], k)],
    };
  }
  // Squash-and-stretch factors from action + landing/bounce phase.
  function squash(action, t, phase) {
    if (action === 'bounce') { const v = Math.sin(t * 5.3); return { sx: 1 - v * 0.045, sy: 1 + v * 0.055 }; }
    if (action === 'crouch') return { sx: 1.07, sy: 0.92 };
    if (action === 'walk' || action === 'run') { const v = Math.sin(phase) * Math.sin(phase); return { sx: 1 + v * 0.015, sy: 1 - v * 0.02 }; }
    if (action === 'fly' || action === 'float') return { sx: 0.98, sy: 1.03 };
    const br = Math.sin(t * 2.1) * 0.008; return { sx: 1 - br, sy: 1 + br };
  }

  // ------------------------------------------------ frame-by-frame system
  // Joint vector (all angles radians, 0 = limb hanging down, + = toward
  // character front): armL/armR [shoulder, elbow], legL/legR [hip, knee],
  // lean (torso), head (tilt), rootY (fraction of height, + = down/crouch),
  // squashY. Author keys in episode.json per character:
  //   "keys": [{"t":0,"pose":"walkContactL"},{"t":0.4,"pose":"point","ease":"anticipate"}]
  // t is seconds from shot start. The engine interpolates EVERY joint on
  // EVERY rendered frame (24fps) — that inbetweening IS the cartoon flow.
  const EASES = {
    linear: (t) => t, inOut: easeInOut, out: easeOutCubic,
    outBack: easeOutBack, anticipate: easeAnticipate,
    hold: (t) => (t < 1 ? 0 : 1), // deliberate impact freeze only
  };
  const JOINTS = ['armL', 'armR', 'legL', 'legR', 'lean', 'head', 'rootY', 'squashY', 'rootX', 'hip', 'shoulder', 'footL', 'footR'];
  const POSE_LIBRARY = {
    idle:        { armL: [0.28, 0.35], armR: [-0.28, 0.35], legL: [0.1, 0.06], legR: [-0.1, 0.06], lean: 0, head: 0, rootY: 0, squashY: 1, rootX: 0, hip: 0, shoulder: 0, footL: 0, footR: 0 },
    walkContactL:{ armL: [-0.55, 0.4], armR: [0.55, 0.5], legL: [0.62, 0.08], legR: [-0.55, 0.25], lean: 0.1, head: 0, rootY: 0.012, squashY: 0.99 },
    walkPass:    { armL: [0, 0.45], armR: [0, 0.45], legL: [0.05, 0.75], legR: [-0.05, 0.1], lean: 0.1, head: 0, rootY: -0.018, squashY: 1.015 },
    walkContactR:{ armL: [0.55, 0.5], armR: [-0.55, 0.4], legL: [-0.55, 0.25], legR: [0.62, 0.08], lean: 0.1, head: 0, rootY: 0.012, squashY: 0.99 },
    runContactL: { armL: [-0.9, 1.1], armR: [0.95, 1.2], legL: [0.95, 0.15], legR: [-0.8, 0.9], lean: 0.3, head: -0.05, rootY: 0.01, squashY: 0.98 },
    runPass:     { armL: [0.1, 1.25], armR: [-0.1, 1.25], legL: [0.2, 1.5], legR: [-0.2, 0.4], lean: 0.32, head: -0.05, rootY: -0.035, squashY: 1.03 },
    runContactR: { armL: [0.95, 1.2], armR: [-0.9, 1.1], legL: [-0.8, 0.9], legR: [0.95, 0.15], lean: 0.3, head: -0.05, rootY: 0.01, squashY: 0.98 },
    point:       { armL: [0.25, 0.4], armR: [1.52, 0.03], legL: [0.22, 0.1], legR: [-0.28, 0.12], lean: 0.14, head: -0.04, rootY: 0.01, squashY: 1 },
    raiseArm:    { armL: [0.3, 0.5], armR: [2.95, 0.12], legL: [0.18, 0.08], legR: [-0.22, 0.1], lean: -0.06, head: -0.14, rootY: -0.01, squashY: 1.02 },
    roar:        { armL: [-1.15, 0.55], armR: [1.35, 0.45], legL: [0.38, 0.28], legR: [-0.42, 0.3], lean: 0.2, head: -0.18, rootY: 0.03, squashY: 0.97 },
    threaten:    { armL: [-0.7, 0.8], armR: [2.2, 0.35], legL: [0.3, 0.2], legR: [-0.35, 0.22], lean: 0.16, head: 0.06, rootY: 0.02, squashY: 0.985 },
    bow:         { armL: [0.35, 2.0], armR: [-0.35, -2.0], legL: [0.08, 0.1], legR: [-0.08, 0.1], lean: 0.62, head: 0.3, rootY: 0.05, squashY: 0.96 },
    pray:        { armL: [0.35, 2.0], armR: [-0.35, -2.0], legL: [0.08, 0.06], legR: [-0.08, 0.06], lean: 0.08, head: 0.14, rootY: 0.01, squashY: 1 },
    sit:         { armL: [0.45, 0.7], armR: [-0.45, 0.7], legL: [1.35, -1.25], legR: [1.25, -1.3], lean: 0.05, head: 0, rootY: 0.24, squashY: 0.97 },
    standTall:   { armL: [0.18, 0.25], armR: [-0.18, 0.25], legL: [0.14, 0.04], legR: [-0.14, 0.04], lean: -0.03, head: -0.06, rootY: -0.012, squashY: 1.02 },
    punchWind:   { armL: [0.7, 1.2], armR: [-1.0, 1.9], legL: [0.35, 0.3], legR: [-0.4, 0.35], lean: -0.18, head: 0.05, rootY: 0.04, squashY: 0.96 },
    punchHit:    { armL: [-0.5, 0.9], armR: [1.62, 0.02], legL: [0.55, 0.15], legR: [-0.55, 0.2], lean: 0.34, head: -0.05, rootY: 0.02, squashY: 1.01 },
    swordWind:   { armL: [0.4, 0.8], armR: [2.7, 0.7], legL: [0.3, 0.25], legR: [-0.38, 0.3], lean: -0.14, head: -0.08, rootY: 0.03, squashY: 0.97 },
    swordSlash:  { armL: [-0.8, 0.6], armR: [0.55, 0.15], legL: [0.6, 0.2], legR: [-0.5, 0.25], lean: 0.42, head: 0.08, rootY: 0.06, squashY: 0.95 },
    recoil:      { armL: [-1.7, -0.5], armR: [1.8, 0.6], legL: [-0.3, 0.4], legR: [0.25, 0.35], lean: -0.3, head: -0.2, rootY: 0.02, squashY: 1.03 },
    scared:      { armL: [-2.05, -0.7], armR: [2.05, 0.7], legL: [0.2, 0.45], legR: [-0.2, 0.45], lean: -0.12, head: -0.1, rootY: 0.05, squashY: 0.94 },
    fall:        { armL: [-2.4, -0.3], armR: [2.5, 0.3], legL: [0.7, 0.5], legR: [-0.5, 0.8], lean: -0.7, head: -0.3, rootY: 0.1, squashY: 1.04 },
    crouch:      { armL: [0.6, 0.9], armR: [-0.6, 0.9], legL: [0.55, 1.0], legR: [-0.5, 1.0], lean: 0.3, head: 0.1, rootY: 0.09, squashY: 0.92 },
    hold:        { armL: [0.7, 1.35], armR: [-0.7, -1.35], legL: [0.1, 0.06], legR: [-0.1, 0.06], lean: 0.05, head: 0.05, rootY: 0.01, squashY: 1 },
    wave:        { armL: [0.28, 0.35], armR: [2.85, 0.35], legL: [0.1, 0.06], legR: [-0.1, 0.06], lean: 0, head: -0.05, rootY: 0, squashY: 1 },
  };
  function resolvePose(pose) {
    const base = { ...POSE_LIBRARY.idle };
    const src = typeof pose === 'string' ? (POSE_LIBRARY[pose] || {}) : (pose || {});
    for (const j of JOINTS) if (src[j] != null) base[j] = Array.isArray(src[j]) ? [...src[j]] : src[j];
    return base;
  }
  function lerpPose(a, b, k) {
    const out = {};
    for (const j of JOINTS) {
      out[j] = Array.isArray(a[j]) ? [lerp(a[j][0], b[j][0], k), lerp(a[j][1], b[j][1], k)] : lerp(a[j], b[j], k);
    }
    return out;
  }
  // Sample a character's key track at shot-local time lt. Keys are the
  // animator's drawings; this returns the inbetweened joint vector for
  // THIS frame. Ease on a key controls the move INTO that key.
  // Catmull-Rom / cubic Hermite spline inbetweening: every joint travels
  // on a spline through ALL key poses with velocity continuity at keys
  // (tangents from neighbouring keys), so there are no direction snaps
  // where one move ends and the next begins. Ease on a key shapes the
  // timing INTO that key; 'hold' stays a deliberate impact freeze.
  function hermite(p0, p1, m0, m1, u) {
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0
      + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  }
  function sampleKeys(keys, lt) {
    if (!keys || !keys.length) return null;
    const ks = [...keys].sort((a, b) => a.t - b.t);
    const poses = ks.map((k) => resolvePose(k.pose));
    if (lt <= ks[0].t) return poses[0];
    if (lt >= ks[ks.length - 1].t) return poses[poses.length - 1];
    let i = 1;
    while (lt > ks[i].t) i++;
    const span = Math.max(0.001, ks[i].t - ks[i - 1].t);
    const u = clamp01((lt - ks[i - 1].t) / span);
    const easeName = ks[i].ease || 'inOut';
    if (easeName === 'hold') return poses[i - 1];
    const ease = EASES[easeName] || EASES.inOut;
    const ue = ease(u);
    // Tangents (per unit u): Catmull-Rom from neighbours, scaled down for
    // acting settle (slow-in/slow-out at keys) but never zeroed, so motion
    // flows THROUGH keys instead of stopping dead at each drawing.
    const iPrev = Math.max(0, i - 2), iNext = Math.min(ks.length - 1, i + 1);
    const tension = easeName === 'anticipate' || easeName === 'outBack' ? 0.35 : 0.55;
    const out = {};
    for (const j of JOINTS) {
      const comps = Array.isArray(poses[i][j]) ? [0, 1] : [null];
      const vals = comps.map((c) => {
        const get = (pi) => (c == null ? poses[pi][j] : poses[pi][j][c]);
        const m0 = tension * (get(i) - get(iPrev)) * span / Math.max(0.001, ks[i].t - ks[iPrev].t);
        const m1 = tension * (get(iNext) - get(i - 1)) * span / Math.max(0.001, ks[iNext].t - ks[i - 1].t);
        return hermite(get(i - 1), get(i), m0, m1, ue);
      });
      out[j] = comps[0] == null ? vals[0] : vals;
    }
    // Arcs: hands/feet travel on a curve, elbow/knee lift peaks mid-move.
    const arc = Math.sin(u * Math.PI);
    out.armL[1] += arc * 0.14; out.armR[1] += arc * 0.14;
    out.legL[1] += arc * 0.09; out.legR[1] += arc * 0.09;
    out.rootY -= arc * 0.006;
    return out;
  }
  // Reusable cycles: additive joint offsets, phase-locked, loop forever.
  // character.cycle = {name:'walk'|'run'|'idle'|'talk'|'roar'|'bow'|'wave',
  //                    speed:1, phase:0, amp:1}
  // Walk/run ground-speed matching: stride + cadence are derived from the
  // character's actual root travel so the planted foot moves backward at
  // root speed (no foot sliding / moonwalking). Authors may still force
  // cycle.speed (cadence target) and cycle.amp (swing multiplier).
  function cycleParams(cycle, groundSpeed, heightPx) {
    const run = cycle.name === 'run';
    const sp = cycle.speed ?? 1;
    const legLen = (heightPx || 900) * 0.46;
    let omega = (run ? 7.2 : 4.6) * sp;              // cadence target rad/s
    let swing = (run ? 0.95 : 0.62) * (cycle.amp ?? 1);
    const v = Math.abs(groundSpeed || 0);
    if (v > 5) {
      // stance foot average speed = (2/pi) * omega * legLen * sin(swing) = v
      const a = Math.PI * v / (2 * omega);            // needed stride amplitude px
      swing = Math.asin(clamp01(a / legLen));
      const minSwing = run ? 0.3 : 0.2, maxSwing = run ? 0.95 : 0.62;
      if (swing < minSwing) { swing = minSwing; omega = Math.PI * v / (2 * legLen * Math.sin(swing)); }
      if (swing > maxSwing) { swing = maxSwing; omega = Math.PI * v / (2 * legLen * Math.sin(swing)); }
      omega = Math.max(1.6, Math.min(12, omega));
    }
    return { omega, swing, run };
  }
  function cycleJoints(cycle, t, speaking, env) {
    if (!cycle || !cycle.name) return null;
    const sp = cycle.speed ?? 1, amp = cycle.amp ?? 1, ph = cycle.phase ?? 0;
    const base = resolvePose('idle');
    const add = (j, v) => { if (Array.isArray(base[j])) { base[j][0] += v[0] * amp; base[j][1] += v[1] * amp; } else base[j] += v * amp; };
    if (cycle.name === 'walk' || cycle.name === 'run') {
      // 8-phase cycle (contact/down/passing/up x2) as smooth Fourier curves
      // through those phases: hip sway, shoulder counter-rotation, body bob
      // (lowest at contact), arm swing opposite legs, knee bend only in
      // swing phase, toe/heel roll, head stabilization against the bob.
      const cp = cycleParams(cycle, env && env.groundSpeed, env && env.heightPx);
      const run = cp.run, swing = cp.swing;
      const p = t * cp.omega + ph;
      const s1 = Math.sin(p), s2 = Math.sin(p + Math.PI);
      const kneeAmp = Math.min(run ? 1.35 : 0.95, swing * (run ? 3.2 : 2.6)); // knee scales with stride
      const knee = (phase) => Math.pow(0.5 + 0.5 * Math.cos(phase), 2.2) * kneeAmp;
      add('legL', [s1 * swing, knee(p)]);
      add('legR', [s2 * swing, knee(p + Math.PI)]);
      add('armL', [s2 * swing * 0.8, 0.1 + 0.12 * (0.5 + 0.5 * Math.cos(p + Math.PI))]);
      add('armR', [s1 * swing * 0.8, 0.1 + 0.12 * (0.5 + 0.5 * Math.cos(p))]);
      const bobAmp = run ? 0.032 : 0.018;
      add('rootY', 0.01 - bobAmp * s1 * s1 + (run ? -0.012 * (0.5 - 0.5 * Math.cos(2 * p)) : 0));
      add('rootX', Math.sin(p) * (run ? 0.012 : 0.016));            // hip sway
      add('hip', Math.sin(p) * 0.07);
      add('shoulder', -Math.sin(p) * 0.1);                          // counter-rotation
      add('lean', (run ? 0.3 : 0.1) + Math.sin(2 * p) * 0.018);
      add('head', -Math.sin(2 * p) * 0.025 - (run ? 0.04 : 0));     // stabilized
      add('footL', Math.sin(p - 0.7) * 0.55);                       // toe/heel roll
      add('footR', Math.sin(p + Math.PI - 0.7) * 0.55);
      add('squashY', -0.014 * s1 * s1);
    } else if (cycle.name === 'idle') {
      // Micro-life: breathing, weight shift, head drift — never frozen.
      const b = Math.sin(t * 2.1 * sp + ph);
      add('rootY', b * 0.006); add('squashY', b * 0.009);
      add('rootX', Math.sin(t * 0.55 * sp + ph) * 0.012);           // weight shift
      add('hip', Math.sin(t * 0.55 * sp + ph) * 0.03);
      add('shoulder', -Math.sin(t * 0.55 * sp + ph) * 0.035);
      add('armL', [b * 0.05, 0.02 * Math.sin(t * 1.7 + ph)]); add('armR', [-b * 0.05, 0.02 * Math.cos(t * 1.6 + ph)]);
      add('head', Math.sin(t * 1.4 * sp + ph) * 0.035 + noise1(t * 0.5 + ph) * 0.015);
      add('lean', Math.sin(t * 1.1 * sp + ph) * 0.02);
    } else if (cycle.name === 'talk') {
      const b = speaking ? Math.pow(Math.sin(t * 6.4 * sp + ph), 2) : Math.sin(t * 2.1 + ph) * 0.3;
      add('head', (speaking ? Math.sin(t * 6.4 * sp + ph) * 0.05 : 0));
      add('rootY', -b * 0.008);
      add('armR', [b * 0.22, b * 0.15]); add('armL', [-b * 0.12, b * 0.1]);
      add('lean', 0.04 + b * 0.03);
      add('shoulder', Math.sin(t * 3.2 * sp + ph) * 0.03);
    } else if (cycle.name === 'roar') {
      const p = t * 9 * sp + ph;
      add('head', -0.14 + Math.sin(p) * 0.03);
      add('armL', [-0.9 + Math.sin(p) * 0.08, 0.3]); add('armR', [1.1 + Math.cos(p) * 0.08, 0.3]);
      add('lean', 0.16); add('rootY', 0.025 + Math.pow(Math.sin(p * 0.5), 2) * 0.008);
    } else if (cycle.name === 'bow') {
      const b = (Math.sin(t * 1.9 * sp + ph - Math.PI / 2) + 1) / 2;
      add('lean', b * 0.55); add('head', b * 0.28); add('rootY', b * 0.045);
      add('armL', [0.1, 1.65]); add('armR', [-0.1, -1.65]);
    } else if (cycle.name === 'wave') {
      add('armR', [2.55, 0.3 + Math.sin(t * 9 * sp + ph) * 0.45]);
    }
    return base;
  }
  // Blend: keys (authored acting) + cycle (locomotion/idle life). When both
  // exist, cycle adds on top of keys so a walking character can still raise
  // an arm on a key. cycleOnly characters use the cycle pose directly.
  function characterJoints(c, lt, t, speaking, env) {
    const keyed = sampleKeys(c.keys, lt);
    const cyc = cycleJoints(c.cycle, t, speaking, env);
    if (keyed && cyc && c.cycle && (c.cycle.name === 'walk' || c.cycle.name === 'run')) {
      const idle = resolvePose('idle');
      const out = { ...keyed };
      for (const j of JOINTS) {
        out[j] = Array.isArray(keyed[j])
          ? [keyed[j][0] + (cyc[j][0] - idle[j][0]), keyed[j][1] + (cyc[j][1] - idle[j][1])]
          : keyed[j] + (cyc[j] - idle[j]);
      }
      return out;
    }
    return keyed || cyc || null;
  }
  // ---------------------------------------------------------- lip-sync
  // Viseme-ish mouth shapes from the Hindi line itself: each Devanagari
  // akshar maps to a mouth class (open/wide/round/closed/teeth), timed
  // across the dialogue window, shapes smoothed between neighbours.
  // Mouth shape = {w: width, h: openness, round: 0..1}.
  const VISEMES = {
    open: { w: 0.62, h: 1.0, round: 0.25 }, wide: { w: 1.0, h: 0.42, round: 0 },
    round: { w: 0.42, h: 0.72, round: 1 }, closed: { w: 0.8, h: 0.06, round: 0 },
    teeth: { w: 0.92, h: 0.3, round: 0 }, mid: { w: 0.78, h: 0.62, round: 0.15 },
  };
  function visemeClass(ch) {
    if ('अआ'.includes(ch)) return 'open';
    if ('इईएऐ'.includes(ch)) return 'wide';
    if ('उऊओऔ'.includes(ch)) return 'round';
    if ('मपबभ'.includes(ch)) return 'closed';
    if ('सशषजझचछ'.includes(ch)) return 'teeth';
    return 'mid';
  }
  function visemeAt(dlg, t, intensity) {
    if (!dlg || !dlg.text) return null;
    const matras = { 'ा': 'open', 'ि': 'wide', 'ी': 'wide', 'े': 'wide', 'ै': 'wide', 'ु': 'round', 'ू': 'round', 'ो': 'round', 'ौ': 'round' };
    const units = [];
    for (const word of dlg.text.split(/\s+/).filter(Boolean)) {
      let cur = null;
      for (const ch of word) {
        if (/[\u093E-\u094C\u0902\u0903\u093C]/.test(ch)) { if (cur) cur.cls = matras[ch] || cur.cls; }
        else if (/[\u0900-\u097F]/.test(ch)) { cur = { cls: visemeClass(ch) }; units.push(cur); }
      }
      units.push({ cls: 'closed', pause: true });
    }
    if (!units.length) return null;
    const prog = clamp01((t - dlg.start) / Math.max(0.1, dlg.end - dlg.start));
    const weights = units.map((u) => (u.pause ? 0.35 : 1));
    const totalW = weights.reduce((a, b) => a + b, 0);
    let pos = prog * totalW, i = 0;
    while (i < units.length - 1 && pos > weights[i]) { pos -= weights[i]; i++; }
    const frac = clamp01(pos / weights[i]);
    // Glide across the akshar boundary over ~2-3 frames at 30fps, with
    // smootherstep through neighbouring shapes: no mouth-shape pops, and
    // the jaw follows openness continuously.
    const shape = (idx) => VISEMES[units[Math.max(0, Math.min(units.length - 1, idx))].cls];
    const k = smoother(clamp01((frac - 0.3) / 0.55));
    const amp = 0.55 + 0.45 * (intensity ?? 1);
    const cr = (get) => lerp(get(shape(i)), get(shape(i + 1)), k);
    const h = Math.max(0.14, cr((v) => v.h) * amp * (units[i].pause ? 0.35 : 1));
    return { w: cr((v) => v.w), round: cr((v) => v.round), h, jaw: h * 0.5 };
  }

  // Spring-damper follow-through, seek-safe: secondary sway is the damped
  // oscillator impulse response convolved with past driver velocity
  // (root travel + lean), sampled backwards from t — renderAt(t) stays a
  // pure function of t for HyperFrames seeking. Presets: hair (soft, slow),
  // cloth/sash (medium), garland/bell (stiffer). Returns lag in driver units.
  const SPRINGS = {
    hair: { freq: 9.5, damp: 3.2 }, cloth: { freq: 12, damp: 4.2 },
    garland: { freq: 15, damp: 5.0 }, bell: { freq: 17, damp: 5.5 },
  };
  function springLag(driverAt, t, preset) {
    const { freq, damp } = SPRINGS[preset] || SPRINGS.cloth;
    const dt = 1 / 30, taps = 16;
    let sum = 0, wsum = 0;
    for (let k = 0; k < taps; k++) {
      const tau = k * dt;
      const w = Math.exp(-damp * tau) * Math.sin(freq * tau);
      sum += w * driverAt(t - tau);
      wsum += Math.abs(w);
    }
    return wsum ? sum / wsum : 0;
  }

  function contactShadow(hgt, air, wMul) {
    ctx.fillStyle = `rgba(30,18,8,${0.16 - air * 0.09})`;
    ctx.beginPath(); ctx.ellipse(0, 10, hgt * wMul * 1.25 * (1 - air * 0.35), hgt * 0.05, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = `rgba(30,18,8,${0.3 - air * 0.18})`;
    ctx.beginPath(); ctx.ellipse(0, 6, hgt * wMul * (1 - air * 0.4), hgt * 0.035, 0, 0, 6.29); ctx.fill();
  }
  // Emotion icons above the head: sweat | anger | heart | zzz | stars | question
  function drawEmotionIcon(kind, x, y, s, t) {
    if (!kind) return;
    ctx.save(); ctx.translate(x, y + Math.sin(t * 3.4) * s * 0.08); ctx.lineJoin = 'round';
    if (kind === 'sweat') {
      for (const [dx, ph] of [[-0.5, 0], [0.55, 0.45]]) {
        const fall = ((t * 0.9 + ph) % 1);
        ctx.globalAlpha = 1 - fall * 0.7; ctx.fillStyle = '#7ec8f2'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(dx * s, fall * s * 0.7 - s * 0.32);
        ctx.quadraticCurveTo(dx * s + s * 0.2, fall * s * 0.7, dx * s, fall * s * 0.7 + s * 0.22);
        ctx.quadraticCurveTo(dx * s - s * 0.2, fall * s * 0.7, dx * s, fall * s * 0.7 - s * 0.32);
        ctx.fill(); ctx.stroke();
      }
    } else if (kind === 'anger') {
      ctx.strokeStyle = '#e23b3b'; ctx.lineWidth = s * 0.14; ctx.lineCap = 'round';
      const pulse = 1 + Math.sin(t * 8) * 0.12;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * s * 0.12 * pulse, Math.sin(a) * s * 0.12 * pulse);
        ctx.lineTo(Math.cos(a) * s * 0.42 * pulse, Math.sin(a) * s * 0.42 * pulse);
        ctx.stroke();
      }
    } else if (kind === 'heart') {
      const pulse = 1 + Math.sin(t * 5.2) * 0.1;
      ctx.scale(pulse, pulse); ctx.fillStyle = '#f2607e'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.42);
      ctx.bezierCurveTo(-s * 0.85, -s * 0.05, -s * 0.42, -s * 0.72, 0, -s * 0.28);
      ctx.bezierCurveTo(s * 0.42, -s * 0.72, s * 0.85, -s * 0.05, 0, s * 0.42);
      ctx.fill(); ctx.stroke();
    } else if (kind === 'zzz') {
      ctx.fillStyle = '#8fb6e8'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const u = ((t * 0.55 + i / 3) % 1);
        ctx.globalAlpha = 1 - u * 0.75;
        ctx.font = `800 ${s * (0.42 + u * 0.5)}px sans-serif`;
        ctx.fillText('Z', u * s * 0.55, -u * s * 0.9);
      }
    } else if (kind === 'stars' || kind === 'question') {
      ctx.fillStyle = kind === 'stars' ? '#ffd93b' : '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
      if (kind === 'question') {
        ctx.font = `900 ${s * 1.05}px sans-serif`; ctx.textAlign = 'center';
        ctx.strokeText('?', 0, s * 0.35); ctx.fillText('?', 0, s * 0.35);
      } else {
        for (let i = 0; i < 3; i++) {
          const a = t * 2.6 + i * 2.09, sx = Math.cos(a) * s * 0.62, sy = Math.sin(a) * s * 0.3;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
          ctx.beginPath();
          for (let k = 0; k < 10; k++) {
            const ang = k * Math.PI / 5, r = k % 2 ? s * 0.11 : s * 0.26;
            k ? ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r) : ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const rng = mulberry32(cfg.seed || 20261224);
  const PARTICLES = Array.from({ length: 70 }, () => ({ x: rng(), y: rng(), r: 2 + rng() * 5, sp: 30 + rng() * 90, ph: rng() * 6.28 }));
  const STARS = Array.from({ length: 90 }, () => ({ x: rng(), y: rng() * 0.5, r: 1 + rng() * 2.4, ph: rng() * 6.28 }));
  const CLOUDS = Array.from({ length: 8 }, (_, i) => ({ x: i / 8 + rng() * 0.06, y: 0.08 + rng() * 0.4, s: 0.7 + rng() * 0.9, sp: 6 + rng() * 14 }));

  // ---------------------------------------------------------- Route B images
  // Shot.image = "assets/01.jpg" (relative to the episode folder). In the
  // browser/HyperFrames the image loads relative to index.html; the canvas
  // renderer (scripts/render_canvas.mjs) preloads files and injects them via
  // globalThis.__episodeImages keyed by the same relative path.
  const EPISODE_IMAGES = {};
  for (const s of cfg.shots || []) {
    if (!s.image || EPISODE_IMAGES[s.image]) continue;
    const injected = (typeof globalThis !== 'undefined' && globalThis.__episodeImages) || {};
    if (injected[s.image]) { EPISODE_IMAGES[s.image] = injected[s.image]; continue; }
    if (typeof Image !== 'undefined') { const im = new Image(); im.src = s.image; EPISODE_IMAGES[s.image] = im; }
  }
  function drawShotImage(shot, p) {
    const img = EPISODE_IMAGES[shot.image];
    if (!img) return false;
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih || (img.complete === false)) return false;
    // Cover-fill the frame; camera zoom/pan (applied by caller) animates it.
    // imageFocusY (0 top .. 1 bottom, default 0.42) keeps faces in frame.
    const scale = Math.max(W / iw, H / ih) * 1.02;
    const dw = iw * scale, dh = ih * scale;
    const focusY = shot.imageFocusY ?? 0.42;
    const dx = (W - dw) / 2;
    const dy = Math.min(0, Math.max(H - dh, H * focusY - dh * focusY));
    ctx.drawImage(img, dx, dy, dw, dh);
    return true;
  }

  // ---------------------------------------------------------- backgrounds
  function skyGradient(stops) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (const [p, c] of stops) g.addColorStop(p, c);
    ctx.fillStyle = g; ctx.fillRect(-80, -80, W + 160, H + 160);
  }
  function sunDisc(x, y, r, t) {
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 2.6);
    g.addColorStop(0, 'rgba(255,214,120,0.85)'); g.addColorStop(0.35, 'rgba(255,170,70,0.35)'); g.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f7c65c'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(x, y, r * (1 + 0.02 * Math.sin(t * 2)), 0, 6.29); ctx.fill(); ctx.stroke();
  }
  function cloud(x, y, s, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#fdf6ec';
    for (const [dx, dy, r] of [[0, 0, 70], [-62, 14, 48], [62, 14, 52], [-24, -26, 46], [30, -22, 42]]) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  }
  function hillLayer(baseY, amp, color, par, seedOff) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-100, H + 100);
    for (let x = -100; x <= W + 100; x += 60) {
      const y = baseY + Math.sin((x + seedOff) * 0.004 + par * 0.002) * amp + Math.sin((x + seedOff) * 0.011) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 100, H + 100); ctx.closePath(); ctx.fill();
  }
  function tree(x, baseY, s, sway, dark) {
    ctx.save(); ctx.translate(x, baseY);
    ctx.fillStyle = dark ? '#3a2a1c' : '#4c3620'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-16 * s, 0); ctx.quadraticCurveTo(-10 * s + sway, -150 * s, -6 * s + sway, -240 * s);
    ctx.lineTo(8 * s + sway, -240 * s); ctx.quadraticCurveTo(12 * s + sway, -140 * s, 18 * s, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = dark ? '#2e4a2c' : '#3d6038';
    for (const [dx, dy, r] of [[0, -300, 95], [-70, -250, 64], [72, -252, 68], [0, -368, 62]]) {
      ctx.beginPath(); ctx.arc(dx * s + sway * 1.6, dy * s, r * s, 0, 6.29); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function pillar(x, baseY, hgt, wdt, color) {
    ctx.fillStyle = color; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.fillRect(x - wdt / 2, baseY - hgt, wdt, hgt); ctx.strokeRect(x - wdt / 2, baseY - hgt, wdt, hgt);
    ctx.fillRect(x - wdt * 0.75, baseY - hgt - 26, wdt * 1.5, 26); ctx.strokeRect(x - wdt * 0.75, baseY - hgt - 26, wdt * 1.5, 26);
    ctx.fillRect(x - wdt * 0.75, baseY - 24, wdt * 1.5, 24); ctx.strokeRect(x - wdt * 0.75, baseY - 24, wdt * 1.5, 24);
  }
  function drawBackground(name, t, camX) {
    const par = camX;
    if (name === 'sky_divine') {
      skyGradient([[0, '#7fb2d9'], [0.45, '#b8d4e8'], [0.75, '#f2d9a8'], [1, '#f7e3bc']]);
      sunDisc(W * 0.8 - par * 0.15, H * 0.2, 92, t);
      for (const c of CLOUDS) {
        const x = (((c.x * (W + 500) + t * c.sp - par * 0.4) % (W + 500)) + W + 500) % (W + 500) - 250;
        cloud(x, c.y * H, c.s, 0.85);
      }
      hillLayer(H * 0.94, 26, 'rgba(240,226,200,0.9)', par, 300);
      for (const c of CLOUDS.slice(0, 4)) {
        const x = (((c.x * (W + 500) + t * c.sp * 1.7 - par * 0.8) % (W + 500)) + W + 500) % (W + 500) - 250;
        cloud(x, H * (0.86 + c.y * 0.18), c.s * 1.25, 0.95);
      }
    } else if (name === 'palace') {
      skyGradient([[0, '#e8c9a0'], [0.5, '#d9a878'], [1, '#b57e52']]);
      sunDisc(W * 0.18 - par * 0.1, H * 0.16, 66, t);
      // distant domes (Dwarka skyline)
      ctx.fillStyle = '#a8764e'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      for (const [fx, fh, fr] of [[0.12, 0.34, 90], [0.5, 0.42, 120], [0.86, 0.36, 96]]) {
        const x = fx * W - par * 0.25, base = H * 0.62;
        ctx.fillRect(x - fr * 0.8, base - fh * H * 0.5, fr * 1.6, fh * H * 0.5); ctx.strokeRect(x - fr * 0.8, base - fh * H * 0.5, fr * 1.6, fh * H * 0.5);
        ctx.beginPath(); ctx.arc(x, base - fh * H * 0.5, fr, Math.PI, 0); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, base - fh * H * 0.5 - fr); ctx.lineTo(x, base - fh * H * 0.5 - fr - 46); ctx.stroke();
      }
      ctx.fillStyle = '#c99a68'; ctx.fillRect(-80, H * 0.62, W + 160, H * 0.38);
      for (let i = 0; i < 5; i++) pillar((0.08 + i * 0.21) * W - par * 0.7, H * 0.9, H * 0.34, 54, '#e3c08d');
      ctx.fillStyle = '#8a5f3a'; ctx.fillRect(-80, H * 0.9, W + 160, H * 0.1);
    } else if (name === 'battlefield') {
      skyGradient([[0, '#5a4a52'], [0.45, '#8a6a5e'], [0.75, '#c08a5e'], [1, '#8a5f42']]);
      sunDisc(W * 0.72 - par * 0.12, H * 0.3, 78, t);
      hillLayer(H * 0.58, 44, '#6e5248', par * 0.4, 700);
      hillLayer(H * 0.68, 36, '#5e463a', par * 0.7, 1400);
      ctx.fillStyle = '#7a5a40'; ctx.fillRect(-80, H * 0.78, W + 160, H * 0.22);
      // broken spears / banners silhouettes
      ctx.strokeStyle = '#33241c'; ctx.lineWidth = 7;
      for (const fx of [0.1, 0.24, 0.82, 0.93]) {
        const x = fx * W - par * 0.9, sway = Math.sin(t * 2.2 + fx * 9) * 7;
        ctx.beginPath(); ctx.moveTo(x, H * 0.86); ctx.lineTo(x + sway, H * 0.6); ctx.stroke();
        ctx.fillStyle = '#7e2f26'; ctx.beginPath();
        ctx.moveTo(x + sway, H * 0.6); ctx.lineTo(x + sway + 74 + Math.sin(t * 5 + fx * 7) * 9, H * 0.625); ctx.lineTo(x + sway, H * 0.655);
        ctx.closePath(); ctx.fill();
      }
    } else if (name === 'room') {
      // Cozy kids' room: cream wall, window, desk, rug, wooden floor.
      skyGradient([[0, '#f3e3c2'], [0.62, '#ecd7ae'], [1, '#e2c491']]);
      // window with sky + curtains (left)
      const wx = W * 0.08 - par * 0.25, wy = H * 0.14, ww = W * 0.34, wh = H * 0.24;
      ctx.fillStyle = '#a8d4ec'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.fillRect(wx, wy, ww, wh); ctx.strokeRect(wx, wy, ww, wh);
      sunDisc(wx + ww * 0.72, wy + wh * 0.3, 40, t);
      cloud(wx + ww * 0.35, wy + wh * 0.42, 0.42, 0.9);
      ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh);
      ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
      ctx.fillStyle = '#d97b6c'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      for (const s of [0, 1]) {
        const cx = s ? wx + ww - 8 : wx + 8;
        ctx.beginPath(); ctx.moveTo(cx, wy - 14);
        ctx.quadraticCurveTo(cx + (s ? -64 : 64), wy + wh * 0.5, cx + (s ? -26 : 26), wy + wh + 26);
        ctx.lineTo(cx, wy + wh + 26); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      // wall poster (right) with a star
      const px = W * 0.66 - par * 0.3, py = H * 0.16;
      ctx.fillStyle = '#fdf6e3'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.fillRect(px, py, W * 0.24, H * 0.15); ctx.strokeRect(px, py, W * 0.24, H * 0.15);
      ctx.fillStyle = '#f2b544'; ctx.beginPath();
      const scx = px + W * 0.12, scy = py + H * 0.075;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 34 : 78;
        const vx = scx + Math.cos(a) * r, vy = scy + Math.sin(a) * r;
        i ? ctx.lineTo(vx, vy) : ctx.moveTo(vx, vy);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // daylight rays from window + wall clock (animated hands) + shelf + lamp
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const ray = ctx.createLinearGradient(wx, wy, wx + ww * 2.1, wy + wh * 2.4);
      ray.addColorStop(0, 'rgba(255,236,180,0.30)'); ray.addColorStop(1, 'rgba(255,236,180,0)');
      ctx.fillStyle = ray;
      ctx.beginPath(); ctx.moveTo(wx + 10, wy + wh); ctx.lineTo(wx + ww, wy + wh);
      ctx.lineTo(wx + ww * 2.15, H * 0.82); ctx.lineTo(wx + ww * 0.7, H * 0.82); ctx.closePath(); ctx.fill();
      ctx.restore();
      const clockX = W * 0.52 - par * 0.28, clockY = H * 0.155;
      ctx.fillStyle = '#fdf6e3'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(clockX, clockY, 62, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        ctx.lineWidth = i % 3 ? 3 : 6;
        ctx.beginPath();
        ctx.moveTo(clockX + Math.cos(a) * 48, clockY + Math.sin(a) * 48);
        ctx.lineTo(clockX + Math.cos(a) * 56, clockY + Math.sin(a) * 56); ctx.stroke();
      }
      ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(clockX, clockY);
      ctx.lineTo(clockX + Math.cos(-1.1 + t * 0.02) * 34, clockY + Math.sin(-1.1 + t * 0.02) * 34); ctx.stroke();
      ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(clockX, clockY);
      ctx.lineTo(clockX + Math.cos(t * 0.5) * 48, clockY + Math.sin(t * 0.5) * 48); ctx.stroke();
      ctx.strokeStyle = '#e23b3b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(clockX, clockY);
      ctx.lineTo(clockX + Math.cos(t * 6.28) * 50, clockY + Math.sin(t * 6.28) * 50); ctx.stroke();
      // small bookshelf + toy ball (left floor) and warm desk lamp glow (right)
      const shx = W * 0.05 - par * 0.55;
      ctx.fillStyle = '#9a6b40'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.fillRect(shx, H * 0.56, W * 0.2, H * 0.24); ctx.strokeRect(shx, H * 0.56, W * 0.2, H * 0.24);
      ['#c4534a', '#4a7ec4', '#57a05e', '#e0a53e', '#8a5fa8'].forEach((c, i) => {
        ctx.fillStyle = c; const bw = 30 + (i % 3) * 7;
        ctx.fillRect(shx + 16 + i * 40, H * 0.585 + (i % 2) * 10, bw, H * 0.085);
        ctx.strokeRect(shx + 16 + i * 40, H * 0.585 + (i % 2) * 10, bw, H * 0.085);
        ctx.fillRect(shx + 16 + i * 40, H * 0.7 + ((i + 1) % 2) * 10, bw, H * 0.075);
        ctx.strokeRect(shx + 16 + i * 40, H * 0.7 + ((i + 1) % 2) * 10, bw, H * 0.075);
      });
      ctx.fillStyle = '#8a5f3a'; ctx.fillRect(shx + 8, H * 0.675, W * 0.2 - 16, 14);
      const lampG = ctx.createRadialGradient(W * 0.8 - par * 0.7, H * 0.6, 20, W * 0.8 - par * 0.7, H * 0.6, 330);
      lampG.addColorStop(0, 'rgba(255,214,130,0.5)'); lampG.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = lampG; ctx.fillRect(W * 0.45, H * 0.4, W * 0.62, H * 0.45);
      // floor + rug
      ctx.fillStyle = '#c99a68'; ctx.fillRect(-80, H * 0.8, W + 160, H * 0.2);
      ctx.strokeStyle = 'rgba(120,80,45,0.55)'; ctx.lineWidth = 4;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-80, H * (0.83 + i * 0.04)); ctx.lineTo(W + 80, H * (0.83 + i * 0.04)); ctx.stroke(); }
      ctx.fillStyle = '#7fae9e'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(W * 0.5 - par * 0.5, H * 0.885, W * 0.42, H * 0.045, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#93c2b2';
      ctx.beginPath(); ctx.ellipse(W * 0.5 - par * 0.5, H * 0.885, W * 0.3, H * 0.03, 0, 0, 6.29); ctx.fill();
      // study desk with books (right, behind characters)
      const dx = W * 0.74 - par * 0.7, dy = H * 0.8;
      ctx.fillStyle = '#9a6b40'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.fillRect(dx - 150, dy - 190, 300, 34); ctx.strokeRect(dx - 150, dy - 190, 300, 34);
      ctx.fillRect(dx - 132, dy - 156, 30, 156); ctx.strokeRect(dx - 132, dy - 156, 30, 156);
      ctx.fillRect(dx + 102, dy - 156, 30, 156); ctx.strokeRect(dx + 102, dy - 156, 30, 156);
      const bookCols = ['#c4534a', '#4a7ec4', '#57a05e'];
      bookCols.forEach((c, i) => {
        ctx.fillStyle = c; ctx.fillRect(dx - 118 + i * 8, dy - 238 + i * 16, 118, 20);
        ctx.strokeRect(dx - 118 + i * 8, dy - 238 + i * 16, 118, 20);
      });
    } else if (name === 'library') {
      skyGradient([[0, '#e9d3ac'], [0.6, '#dcbd8c'], [1, '#c8a26e']]);
      // bookshelves
      const shelfCols = ['#c4534a', '#4a7ec4', '#57a05e', '#e0a53e', '#8a5fa8', '#4aa8a0'];
      for (let s = 0; s < 3; s++) {
        const sx = W * (0.04 + s * 0.335) - par * (0.3 + s * 0.12), sy = H * 0.13, sw = W * 0.3, sh = H * 0.52;
        ctx.fillStyle = '#8a5f3a'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
        ctx.fillRect(sx, sy, sw, sh); ctx.strokeRect(sx, sy, sw, sh);
        for (let row = 0; row < 4; row++) {
          const ry = sy + 26 + row * (sh / 4);
          let bx = sx + 18;
          let k = s * 7 + row * 3;
          while (bx < sx + sw - 44) {
            const bw = 30 + ((k * 37) % 22), bh = sh / 4 - 52 - ((k * 13) % 18);
            ctx.fillStyle = shelfCols[k % shelfCols.length];
            ctx.fillRect(bx, ry + (sh / 4 - 40) - bh, bw, bh);
            ctx.strokeStyle = INK; ctx.lineWidth = 3;
            ctx.strokeRect(bx, ry + (sh / 4 - 40) - bh, bw, bh);
            bx += bw + 7; k++;
          }
          ctx.fillStyle = '#a8764e'; ctx.fillRect(sx + 8, ry + sh / 4 - 40, sw - 16, 16);
        }
      }
      // hanging lamps with warm glow + rolling ladder + reading table globe
      for (const fx of [0.26, 0.74]) {
        const lx = fx * W - par * 0.45;
        ctx.strokeStyle = INK; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, H * 0.085); ctx.stroke();
        const lg = ctx.createRadialGradient(lx, H * 0.13, 16, lx, H * 0.13, 360);
        lg.addColorStop(0, 'rgba(255,220,150,0.55)'); lg.addColorStop(1, 'rgba(255,205,120,0)');
        ctx.fillStyle = lg; ctx.fillRect(lx - 370, 0, 740, H * 0.42);
        ctx.fillStyle = '#e8b34b'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(lx - 78, H * 0.14); ctx.lineTo(lx - 38, H * 0.08);
        ctx.lineTo(lx + 38, H * 0.08); ctx.lineTo(lx + 78, H * 0.14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff0c0';
        ctx.beginPath(); ctx.arc(lx, H * 0.145, 26 + Math.sin(t * 3 + fx * 8) * 2, 0, 6.29); ctx.fill();
      }
      ctx.strokeStyle = '#7a4f2c'; ctx.lineWidth = 13; ctx.lineCap = 'round';
      const ladX = W * 0.88 - par * 0.6;
      ctx.beginPath(); ctx.moveTo(ladX, H * 0.8); ctx.lineTo(ladX - 90, H * 0.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ladX + 92, H * 0.8); ctx.lineTo(ladX + 2, H * 0.2); ctx.stroke();
      ctx.lineWidth = 9;
      for (let i = 0; i < 6; i++) {
        const u = i / 5, y = H * (0.76 - u * 0.5);
        ctx.beginPath(); ctx.moveTo(ladX - 90 * u, y); ctx.lineTo(ladX + 92 - 90 * u, y); ctx.stroke();
      }
      ctx.fillStyle = '#b98a58'; ctx.fillRect(-80, H * 0.8, W + 160, H * 0.2);
      ctx.strokeStyle = 'rgba(120,80,45,0.5)'; ctx.lineWidth = 4;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-80, H * (0.83 + i * 0.04)); ctx.lineTo(W + 80, H * (0.83 + i * 0.04)); ctx.stroke(); }
      ctx.fillStyle = '#a8503f'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(W * 0.5 - par * 0.5, H * 0.89, W * 0.44, H * 0.042, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    } else if (name === 'ashram') {
      // Rishi ashram at dusk: sky -> hills -> hut/trees (mid) -> ground ->
      // foreground grass silhouettes. Each layer parallaxes at its own rate.
      skyGradient([[0, '#4a3a52'], [0.38, '#8a5a52'], [0.66, '#c98a5a'], [1, '#e0aa72']]);
      sunDisc(W * 0.8 - par * 0.12, H * 0.3, 72, t);
      for (const c of CLOUDS.slice(0, 4)) {
        const x = (((c.x * (W + 500) + t * c.sp * 0.6 - par * 0.3) % (W + 500)) + W + 500) % (W + 500) - 250;
        ctx.save(); ctx.globalAlpha = 0.55; cloud(x, c.y * H * 0.6, c.s * 0.8, 0.6); ctx.restore();
      }
      hillLayer(H * 0.58, 46, '#5e4a44', par * 0.35, 500);
      hillLayer(H * 0.68, 34, '#4c4438', par * 0.6, 1100);
      // hut silhouettes (mid layer)
      for (const [fx, fs] of [[0.1, 1.0], [0.88, 1.25]]) {
        const hx = fx * W - par * 0.75, hy = H * 0.84, hs = 150 * fs;
        ctx.fillStyle = '#6b4a30'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
        ctx.fillRect(hx - hs * 0.62, hy - hs * 0.72, hs * 1.24, hs * 0.72);
        ctx.strokeRect(hx - hs * 0.62, hy - hs * 0.72, hs * 1.24, hs * 0.72);
        ctx.fillStyle = '#8a5f34';
        ctx.beginPath();
        ctx.moveTo(hx - hs * 0.85, hy - hs * 0.7); ctx.lineTo(hx, hy - hs * 1.28); ctx.lineTo(hx + hs * 0.85, hy - hs * 0.7);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2c1c10'; ctx.fillRect(hx - hs * 0.16, hy - hs * 0.48, hs * 0.32, hs * 0.48);
        const lamp = 0.75 + 0.25 * Math.sin(t * 7 + fx * 9);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const lg = ctx.createRadialGradient(hx, hy - hs * 0.3, 4, hx, hy - hs * 0.3, hs * 0.5);
        lg.addColorStop(0, `rgba(255,190,90,${0.4 * lamp})`); lg.addColorStop(1, 'rgba(255,160,60,0)');
        ctx.fillStyle = lg; ctx.fillRect(hx - hs * 0.5, hy - hs * 0.85, hs, hs * 0.9); ctx.restore();
      }
      const sway = Math.sin(t * 1.5) * 5;
      tree(W * 0.24 - par * 0.8, H * 0.86, 1.05, sway, true);
      tree(W * 0.68 - par * 0.8, H * 0.85, 0.85, -sway, true);
      ctx.fillStyle = '#5d5a3c'; ctx.fillRect(-80, H * 0.82, W + 160, H * 0.18);
      ctx.fillStyle = 'rgba(240,200,140,0.16)';
      ctx.beginPath(); ctx.ellipse(W * 0.5 - par * 0.9, H * 0.9, W * 0.42, H * 0.045, 0, 0, 6.29); ctx.fill();
      // foreground grass silhouettes (fastest parallax)
      ctx.strokeStyle = '#2e2c1e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      for (let i = 0; i < 42; i++) {
        const gx = ((i * 173 - par * 1.5) % (W + 120) + W + 120) % (W + 120) - 60;
        const gh = 34 + (i % 5) * 13, bend = Math.sin(t * 2 + i * 1.7) * 7;
        ctx.beginPath(); ctx.moveTo(gx, H + 6);
        ctx.quadraticCurveTo(gx + bend, H - gh * 0.6, gx + bend * 1.7, H - gh); ctx.stroke();
      }
    } else { // forest_dawn (default)
      skyGradient([[0, '#8fb6cf'], [0.4, '#cfd9b8'], [0.72, '#f2d9a0'], [1, '#eec98e']]);
      sunDisc(W * 0.78 - par * 0.15, H * 0.24, 84, t);
      for (const c of CLOUDS.slice(0, 4)) {
        const x = (((c.x * (W + 500) + t * c.sp - par * 0.35) % (W + 500)) + W + 500) % (W + 500) - 250;
        cloud(x, c.y * H * 0.7, c.s * 0.8, 0.7);
      }
      hillLayer(H * 0.6, 52, '#7d9a6a', par * 0.4, 100);
      hillLayer(H * 0.72, 40, '#5d7f50', par * 0.7, 900);
      ctx.fillStyle = '#6d8a52'; ctx.fillRect(-80, H * 0.8, W + 160, H * 0.2);
      const sway = Math.sin(t * 1.3) * 5;
      tree(W * 0.1 - par * 0.9, H * 0.88, 1.15, sway, false);
      tree(W * 0.92 - par * 0.9, H * 0.9, 1.3, -sway, false);
      tree(W * 0.26 - par * 0.6, H * 0.84, 0.8, sway * 0.7, true);
    }
  }

  // ---------------------------------------------------------- character rig
  const ARM_POSES = {
    // [shoulderAngle, elbowBend] per arm, radians. Angle 0 = arm down,
    // positive angle swings the hand toward +x (character's front when facing=1,
    // the whole rig is mirrored for facing=-1). Left arm is at -x, right at +x.
    idle:   { l: [0.3, 0.3],    r: [-0.3, 0.3] },
    point:  { l: [0.3, 0.35],   r: [1.5, 0.02] },
    raise:  { l: [-2.88, 0.18], r: [2.88, 0.18] },
    attack: { l: [-0.85, 0.9],  r: [2.45, 0.45] },
    pray:   { l: [0.5, 1.55],   r: [-0.5, -1.55] },
    wave:   { l: [0.3, 0.35],   r: [2.9, 0.3] },
    scared: { l: [-2.05, -0.7], r: [2.05, 0.7] },
    hold:   { l: [0.8, 1.1],    r: [-0.8, -1.1] },
    pocket: { l: [0.35, 0.4],   r: [-0.55, -1.15] },
  };

  function limb(x, y, len1, len2, ang, bend, width, color) {
    const ex = x + Math.sin(ang) * len1, ey = y + Math.cos(ang) * len1;
    const hx = ex + Math.sin(ang + bend) * len2, hy = ey + Math.cos(ang + bend) * len2;
    ctx.strokeStyle = INK; ctx.lineCap = 'round';
    ctx.lineWidth = width + 7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.lineTo(hx, hy); ctx.stroke();
    return { ex, ey, hx, hy };
  }
  function hand(x, y, r, skin) {
    ctx.fillStyle = skin; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); ctx.stroke();
  }

  // ---------------------------------------------------------- robot cat rig
  // def.kind === 'robotCat': big round blue head, white face, red nose,
  // whiskers, red collar + yellow bell, round blue body, white belly pocket.
  function drawRobotCat(def, st, t) {
    const hgt = st.scale * H;
    const action = st.action || 'idle';
    const walking = action === 'walk' || action === 'run';
    const flying = action === 'fly' || action === 'float';
    const phase = t * (action === 'run' ? 11 : 8) + (st.phaseOff || 0);
    let bob = Math.sin(t * 2.2 + (st.phaseOff || 0)) * hgt * 0.008;
    if (walking) bob -= Math.pow(Math.sin(phase), 2) * hgt * 0.02;
    if (action === 'bounce') bob -= Math.pow(Math.sin(t * 5.4), 2) * hgt * 0.035;
    if (flying) bob += Math.sin(t * 2.8 + (st.phaseOff || 0)) * hgt * 0.018;
    if (action === 'crouch') bob += hgt * 0.05;
    const blue = def.outfit || '#2a7fd4', darkBlue = '#1d5fa8';
    const expr = st.expression || 'neutral';

    ctx.save();
    ctx.translate(st.x, st.groundY);
    const air = clamp01((0.86 * H - st.groundY) / (0.4 * H));
    contactShadow(hgt, air, 0.24);
    const sq = squash(action, t, phase);
    ctx.scale((st.facing || 1) * sq.sx, sq.sy);
    ctx.translate(0, bob);
    ctx.rotate((flying ? 0.16 : walking ? 0.05 : 0) + Math.sin(t * 1.6) * 0.015);
    ctx.lineJoin = 'round';

    // red ball tail (behind, on the -x side)
    const tailWag = (st.springGarland || 0) * hgt * 0.6 + noise1(t * 2.4) * hgt * 0.012;
    ctx.fillStyle = '#e23b3b'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(-hgt * 0.24, -hgt * 0.3 + tailWag, hgt * 0.045, 0, 6.29); ctx.fill(); ctx.stroke();

    // stubby legs + white oval feet
    let footL = { x: -hgt * 0.11, y: -hgt * 0.025 }, footR = { x: hgt * 0.11, y: -hgt * 0.025 };
    if (walking) {
      footL = { x: -hgt * 0.11 + Math.sin(phase) * hgt * 0.09, y: -hgt * 0.025 - Math.pow(0.5 + 0.5 * Math.cos(phase), 1.6) * hgt * 0.05 };
      footR = { x: hgt * 0.11 + Math.sin(phase + Math.PI) * hgt * 0.09, y: -hgt * 0.025 - Math.pow(0.5 - 0.5 * Math.cos(phase), 1.6) * hgt * 0.05 };
    } else if (flying) {
      footL = { x: -hgt * 0.13, y: -hgt * 0.06 + Math.sin(t * 4.4) * hgt * 0.02 };
      footR = { x: hgt * 0.13, y: -hgt * 0.06 + Math.cos(t * 4.4) * hgt * 0.02 };
    } else if (action === 'bounce') {
      footL.x = -hgt * 0.15; footR.x = hgt * 0.15;
    }
    for (const f of [footL, footR]) {
      ctx.fillStyle = blue; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(f.x, f.y - hgt * 0.05, hgt * 0.055, hgt * 0.075, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(f.x + hgt * 0.02, f.y, hgt * 0.085, hgt * 0.038, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    }

    // round blue body
    const bodyCY = -hgt * 0.33;
    ctx.fillStyle = blue; ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(0, bodyCY, hgt * 0.245, hgt * 0.26, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    // cel shade plane (right) + rim light (left edge)
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, bodyCY, hgt * 0.245, hgt * 0.26, 0, 0, 6.29); ctx.clip();
    ctx.fillStyle = 'rgba(10,40,90,0.20)'; ctx.fillRect(hgt * 0.05, bodyCY - hgt * 0.27, hgt * 0.22, hgt * 0.54);
    ctx.strokeStyle = 'rgba(190,230,255,0.85)'; ctx.lineWidth = hgt * 0.022; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(0, bodyCY, hgt * 0.232, hgt * 0.247, 0, Math.PI * 0.62, Math.PI * 1.18); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath(); ctx.ellipse(hgt * 0.1, bodyCY + hgt * 0.03, hgt * 0.13, hgt * 0.2, 0.2, 0, 6.29); ctx.fill();
    // white belly + pocket
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, bodyCY + hgt * 0.035, hgt * 0.165, hgt * 0.185, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    const pocketBounce = st.pose === 'pocket' ? Math.pow(Math.sin(t * 7), 2) * hgt * 0.014 : Math.sin(t * 2.2) * hgt * 0.004;
    ctx.beginPath(); ctx.arc(0, bodyCY + hgt * 0.045 + pocketBounce, hgt * 0.115, 0.08 * Math.PI, 0.92 * Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();

    // arms: short blue limbs, white round hands (anticipation-blended pose)
    const pose = poseBlend(st.pose, st.shotT ?? 9);
    let [aL, bL] = pose.l, [aR, bR] = pose.r;
    if (walking && (st.pose || 'idle') === 'idle') { aL = Math.sin(phase + Math.PI) * 0.6; aR = Math.sin(phase) * 0.6; bL = 0.35; bR = 0.35; }
    if (st.pose === 'wave') aR += Math.sin(t * 9.5) * 0.42;
    if (st.pose === 'pocket') aR += Math.sin(t * 7) * 0.08; // rummaging in pocket
    if (action === 'bounce' && st.pose === 'idle') { aL += Math.sin(t * 5.4) * 0.35; aR -= Math.sin(t * 5.4) * 0.35; }
    const shY = bodyCY - hgt * 0.13;
    const hl = limb(-hgt * 0.21, shY, hgt * 0.13, hgt * 0.11, aL, bL, hgt * 0.075, blue);
    const hr = limb(hgt * 0.21, shY, hgt * 0.13, hgt * 0.11, aR, bR, hgt * 0.075, blue);
    hand(hl.hx, hl.hy, hgt * 0.055, '#ffffff');
    hand(hr.hx, hr.hy, hgt * 0.055, '#ffffff');

    // head: big round blue, white face oval
    const headCY = -hgt * 0.74, headR = hgt * 0.265;
    const headTilt = (expr === 'sad' ? 0.09 : expr === 'surprised' ? -0.06 : 0) + Math.sin(t * 1.8 + (st.phaseOff || 0)) * 0.025;
    ctx.save();
    ctx.translate(0, headCY); ctx.rotate(headTilt);
    ctx.fillStyle = blue; ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, headR, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, headR * 0.16, headR * 0.86, headR * 0.78, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    // eyes: tall ovals touching at centre
    const blink = blinkAmount(t, st.phaseOff || 0);
    const dart = eyeDart(t, st.phaseOff || 0);
    const eyeY = -headR * 0.34;
    for (const s of [-1, 1]) {
      const eyeH = headR * (expr === 'surprised' ? 0.34 : 0.3) * (1 - blink * 0.92);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(s * headR * 0.21, eyeY, headR * 0.2, Math.max(headR * 0.02, eyeH), 0, 0, 6.29); ctx.fill(); ctx.stroke();
      if (blink < 0.85) {
        ctx.fillStyle = INK;
        const look = expr === 'sad' ? headR * 0.06 : 0;
        ctx.beginPath(); ctx.ellipse(s * headR * 0.21 + dart * headR * 0.07, eyeY + look + dart * headR * 0.02, headR * 0.075, headR * 0.13 * (1 - blink * 0.7), 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(s * headR * 0.21 - headR * 0.03 + dart * headR * 0.07, eyeY - headR * 0.05 + look, headR * 0.03, 0, 6.29); ctx.fill();
      }
      if (expr === 'angry' || expr === 'sad') {
        ctx.strokeStyle = INK; ctx.lineWidth = headR * 0.08; ctx.lineCap = 'round';
        const inner = expr === 'angry' ? headR * 0.12 : -headR * 0.1;
        ctx.beginPath();
        ctx.moveTo(s * headR * 0.02, eyeY - headR * 0.42 + inner);
        ctx.lineTo(s * headR * 0.42, eyeY - headR * 0.5 - inner * 0.4);
        ctx.stroke();
      }
    }
    // red round nose + centre line down to mouth
    ctx.fillStyle = '#e23b3b'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -headR * 0.02, headR * 0.13, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(-headR * 0.045, -headR * 0.07, headR * 0.04, 0, 6.29); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(0, headR * 0.11); ctx.lineTo(0, headR * 0.3); ctx.stroke();
    // whiskers (secondary twitch)
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    const twitch = noise1(t * 5 + (st.phaseOff || 0)) * headR * 0.018 + (st.speaking ? noise1(t * 9) * headR * 0.012 : 0);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const wy = headR * (0.02 + i * 0.17);
        ctx.beginPath();
        ctx.moveTo(s * headR * 0.34, wy);
        ctx.quadraticCurveTo(s * headR * 0.62, wy + (i - 1) * headR * 0.07 + twitch,
          s * headR * 0.92, wy + (i - 1) * headR * 0.13 + twitch * 1.6);
        ctx.stroke();
      }
    }
    // mouth: big smile / flap while speaking
    if (st.speaking) {
      const open = 0.15 + 0.85 * mouthOpen(t, st.phaseOff || 0, st.intensity);
      ctx.fillStyle = '#7a2a24'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(0, headR * 0.48, headR * 0.34, headR * 0.3 * open, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d97b6c';
      ctx.beginPath(); ctx.ellipse(0, headR * (0.48 + 0.16 * open), headR * 0.18, headR * 0.09 * open, 0, 0, 6.29); ctx.fill();
    } else {
      ctx.strokeStyle = INK; ctx.lineWidth = headR * 0.06; ctx.lineCap = 'round';
      ctx.beginPath();
      if (expr === 'happy') ctx.arc(0, headR * 0.3, headR * 0.42, 0.12 * Math.PI, 0.88 * Math.PI);
      else if (expr === 'sad') ctx.arc(0, headR * 0.78, headR * 0.3, 1.15 * Math.PI, 1.85 * Math.PI);
      else if (expr === 'angry') { ctx.moveTo(-headR * 0.26, headR * 0.52); ctx.quadraticCurveTo(0, headR * 0.42, headR * 0.26, headR * 0.52); }
      else if (expr === 'surprised') { ctx.fillStyle = '#7a2a24'; ctx.ellipse(0, headR * 0.52, headR * 0.16, headR * 0.2, 0, 0, 6.29); ctx.fill(); }
      else ctx.arc(0, headR * 0.32, headR * 0.36, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    // red collar + yellow bell (over body top, under head)
    const collarY = -hgt * 0.5;
    ctx.fillStyle = '#e23b3b'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(0, collarY, hgt * 0.19, hgt * 0.045, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    const bellSwing = (st.springBell || 0) * hgt * 0.55 + Math.sin(t * (walking || action === 'bounce' ? 7.5 : 2.6) - 0.7) * hgt * 0.01;
    ctx.fillStyle = '#f7c948';
    ctx.beginPath(); ctx.arc(bellSwing, collarY + hgt * 0.055, hgt * 0.05, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(bellSwing - hgt * 0.045, collarY + hgt * 0.07); ctx.lineTo(bellSwing + hgt * 0.045, collarY + hgt * 0.07); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(bellSwing, collarY + hgt * 0.085, hgt * 0.012, 0, 6.29); ctx.fill();
    drawEmotionIcon(st.emotion, hgt * 0.3, -hgt * 1.06, hgt * 0.13, t);
    ctx.restore();
  }

  // ---------------------------------------------------------- props
  // shot.props: [{type:'door'|'book', x, ground, scale, appear}] — appear
  // (0..1, default 1) scales the prop in during the shot.
  function drawProp(prop, t, shotP) {
    const appear = prop.appear == null ? 1 : clamp01(shotP / Math.max(0.05, prop.appear));
    if (appear <= 0) return;
    const s = (prop.scale ?? 0.5) * H * (0.6 + 0.4 * easeInOut(appear));
    ctx.save();
    ctx.globalAlpha = appear;
    ctx.translate(prop.x * W, (prop.ground ?? 0.86) * H);
    if (prop.type === 'door') {
      // pink "anywhere door" with knob, gently glowing, door slightly ajar
      const dw = s * 0.52, dh = s;
      const open = prop.open == null ? 0.35 : prop.open;
      const glow = ctx.createRadialGradient(0, -dh / 2, 30, 0, -dh / 2, dw * 1.6);
      glow.addColorStop(0, 'rgba(255,190,220,0.5)'); glow.addColorStop(1, 'rgba(255,160,200,0)');
      ctx.fillStyle = glow; ctx.fillRect(-dw * 1.6, -dh * 1.25, dw * 3.2, dh * 1.45);
      ctx.fillStyle = '#8a5a72'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.fillRect(-dw / 2 - 16, -dh - 16, dw + 32, dh + 16); ctx.strokeRect(-dw / 2 - 16, -dh - 16, dw + 32, dh + 16);
      // light spilling from the opening + floor spill + rising motes
      const spill = ctx.createLinearGradient(0, -dh, 0, 0);
      spill.addColorStop(0, '#fff8dc'); spill.addColorStop(1, '#ffe9b0');
      ctx.fillStyle = spill; ctx.fillRect(-dw / 2, -dh, dw, dh);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const floorSpill = ctx.createRadialGradient(0, 0, 20, 0, 0, dw * 1.5);
      floorSpill.addColorStop(0, `rgba(255,232,170,${0.5 * (0.35 + open)})`); floorSpill.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = floorSpill;
      ctx.beginPath(); ctx.ellipse(0, 8, dw * 1.35, s * 0.07, 0, 0, 6.29); ctx.fill();
      for (let i = 0; i < 16; i++) {
        const u = ((t * 0.22 + i / 16) % 1);
        ctx.fillStyle = `rgba(255,240,190,${(1 - u) * 0.8})`;
        ctx.beginPath();
        ctx.arc(Math.sin(i * 12.9 + t) * dw * 0.42, -u * dh * 0.92, 3.5 + (i % 3) * 2, 0, 6.29); ctx.fill();
      }
      ctx.restore();
      // door panel swung open toward viewer-left
      const panelW = dw * (1 - open * 0.72);
      ctx.fillStyle = '#f49ac1'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-dw / 2, -dh); ctx.lineTo(-dw / 2 + panelW, -dh + dh * 0.045 * open);
      ctx.lineTo(-dw / 2 + panelW, -dh * 0.045 * open); ctx.lineTo(-dw / 2, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(140,60,95,0.8)'; ctx.lineWidth = 5;
      ctx.strokeRect(-dw / 2 + panelW * 0.14, -dh * 0.9, panelW * 0.72, dh * 0.34);
      ctx.strokeRect(-dw / 2 + panelW * 0.14, -dh * 0.46, panelW * 0.72, dh * 0.34);
      ctx.fillStyle = '#f7c948'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(-dw / 2 + panelW * 0.88, -dh * 0.5, s * 0.028, 0, 6.29); ctx.fill(); ctx.stroke();
    } else if (prop.type === 'yagya') {
      // Yagya kund with LIVE fire: layered flickering flames, embers, smoke.
      // prop.fire = {flareAt, dieAt} in absolute episode seconds: fire
      // flares up at flareAt, then dies to embers+smoke after dieAt.
      const fw = s * 0.95, fh = s * 0.34;
      const fire = prop.fire || {};
      let level = 1;
      if (fire.flareAt != null) level += 0.95 * Math.exp(-Math.pow((t - fire.flareAt) / 0.32, 2));
      if (fire.dieAt != null) level *= 1 - 0.93 * smooth(fire.dieAt, fire.dieAt + 0.9, t);
      level = Math.max(0.05, level);
      // glow
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const flick = 0.9 + 0.13 * noise1(t * 6.5) + 0.05 * noise1(t * 17 + 40);
      const gl = ctx.createRadialGradient(0, -fh * 0.7, 10, 0, -fh * 0.7, fw * 1.25 * level);
      gl.addColorStop(0, `rgba(255,170,70,${0.42 * level * flick})`); gl.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = gl; ctx.fillRect(-fw * 1.3, -fh * 2.6, fw * 2.6, fh * 2.9);
      ctx.restore();
      // brick kund (trapezoid pit + rim bricks)
      ctx.fillStyle = '#7a4630'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-fw / 2, 0); ctx.lineTo(-fw * 0.36, -fh); ctx.lineTo(fw * 0.36, -fh); ctx.lineTo(fw / 2, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#935636';
      for (let i = 0; i < 5; i++) {
        const bx = -fw * 0.36 + i * fw * 0.18;
        ctx.fillRect(bx, -fh - s * 0.045, fw * 0.165, s * 0.055);
        ctx.strokeRect(bx, -fh - s * 0.045, fw * 0.165, s * 0.055);
      }
      ctx.strokeStyle = 'rgba(30,16,8,0.55)'; ctx.lineWidth = 4;
      for (const fy of [0.32, 0.62]) {
        ctx.beginPath(); ctx.moveTo(-fw * (0.5 - fy * 0.14), -fh * fy); ctx.lineTo(fw * (0.5 - fy * 0.14), -fh * fy); ctx.stroke();
      }
      // logs
      ctx.strokeStyle = '#3a2414'; ctx.lineWidth = s * 0.045; ctx.lineCap = 'round';
      for (const [x0, y0, x1, y1] of [[-0.2, 0.02, 0.14, -0.1], [0.2, 0.02, -0.12, -0.12], [-0.05, 0.04, 0.05, -0.14]]) {
        ctx.beginPath(); ctx.moveTo(x0 * fw, -fh + y0 * s); ctx.lineTo(x1 * fw, -fh + y1 * s); ctx.stroke();
      }
      // flames: 3 layers of teardrops, each tongue flickers on its own phase
      const flameH = s * 0.62 * level;
      for (const [col, wMul, hMul, n] of [['rgba(230,90,25,0.85)', 0.34, 1.0, 7], ['rgba(248,150,40,0.9)', 0.24, 0.78, 6], ['rgba(255,214,110,0.95)', 0.14, 0.55, 5]]) {
        ctx.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const fx = (i / (n - 1) - 0.5) * fw * 0.52;
          const hh = flameH * hMul * (0.9 + 0.3 * noise01(t * (3.2 + i * 0.35) + i * 7.7));
          const swayX = noise1(t * 2.6 + i * 3.1) * fw * 0.05 + (fire.dieAt != null && t > fire.dieAt ? (t - fire.dieAt) * 26 : 0);
          ctx.beginPath();
          ctx.moveTo(fx - fw * wMul * 0.5, -fh);
          ctx.quadraticCurveTo(fx - fw * wMul * 0.42, -fh - hh * 0.55, fx + swayX, -fh - hh);
          ctx.quadraticCurveTo(fx + fw * wMul * 0.42, -fh - hh * 0.55, fx + fw * wMul * 0.5, -fh);
          ctx.closePath(); ctx.fill();
        }
      }
      // embers rising + smoke (smoke grows as fire dies)
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 22; i++) {
        const u = ((t * 0.35 + i / 22) % 1);
        ctx.fillStyle = `rgba(255,${150 + (i % 4) * 22},60,${(1 - u) * 0.85 * level})`;
        ctx.beginPath();
        ctx.arc(noise1(t * 1.8 + i * 7.3) * fw * 0.3 + u * fw * 0.16, -fh - u * s * 0.85, 2.5 + (i % 3) * 1.6, 0, 6.29);
        ctx.fill();
      }
      ctx.restore();
      const smokeAmt = fire.dieAt != null ? smooth(fire.dieAt - 0.2, fire.dieAt + 1.1, t) : 0.35;
      for (let i = 0; i < 9; i++) {
        const u = ((t * 0.16 + i / 9) % 1);
        const sx = noise1(t * 0.9 + i * 5.1) * fw * 0.2 + u * fw * 0.55;
        const sy = -fh - flameH * 0.8 - u * s * 0.95;
        const sr = (26 + u * 95) * (0.5 + smokeAmt);
        const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
        sg.addColorStop(0, `rgba(52,48,52,${0.34 * (1 - u) * smokeAmt})`); sg.addColorStop(1, 'rgba(52,48,52,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 6.29); ctx.fill();
      }
      // puja items beside the kund: kalash + diya
      ctx.fillStyle = '#b68436'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(fw * 0.62, -s * 0.07, s * 0.075, s * 0.09, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.fillRect(fw * 0.62 - s * 0.03, -s * 0.2, s * 0.06, s * 0.06); ctx.strokeRect(fw * 0.62 - s * 0.03, -s * 0.2, s * 0.06, s * 0.06);
      ctx.fillStyle = '#8a4a2a';
      ctx.beginPath(); ctx.ellipse(-fw * 0.62, -s * 0.025, s * 0.09, s * 0.035, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
      const diya = 0.85 + 0.22 * noise1(t * 9 + 3);
      ctx.fillStyle = `rgba(255,190,80,${0.9 * level})`;
      ctx.beginPath(); ctx.ellipse(-fw * 0.62, -s * 0.075, s * 0.02, s * 0.045 * diya * level, 0, 0, 6.29); ctx.fill();
    } else if (prop.type === 'book') {
      const bw = s * 0.62, bh = s * 0.44, bob = Math.sin(t * 2.6) * s * 0.02;
      ctx.translate(0, -bh + bob); ctx.rotate(Math.sin(t * 1.9) * 0.04);
      ctx.fillStyle = prop.color || '#c4534a'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fdf6e3';
      ctx.beginPath(); ctx.roundRect(-bw / 2 + 30, -bh / 2 + 26, bw - 60, bh - 52, 12); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(90,70,50,0.7)'; ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(-bw / 2 + 44, -bh / 2 + 52 + i * (bh - 90) / 3);
        ctx.lineTo(bw / 2 - 44 - (i % 2) * 40, -bh / 2 + 52 + i * (bh - 90) / 3); ctx.stroke();
      }
      ctx.fillStyle = '#f2b544';
      ctx.beginPath(); ctx.arc(0, -bh / 2 + 2, s * 0.035, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  }

  function drawCharacter(def, st, t) {
    if (def.kind === 'robotCat') { drawRobotCat(def, st, t); return; }
    const hgt = st.scale * H;                    // total height px
    const child = !!def.child;
    const headR = hgt * (child ? 0.145 : 0.115);
    const hipY = -hgt * 0.46;
    const shoulderY = -hgt * 0.78;
    const action = st.action || 'idle';
    const walking = action === 'walk' || action === 'run';
    const flying = action === 'fly' || action === 'float';
    const speed = action === 'run' ? 11 : 7.5;
    const phase = t * speed + (st.phaseOff || 0);
    const J = st.joints || null; // frame-by-frame key/cycle joint vector
    let bob = Math.sin(t * 2.1 + (st.phaseOff || 0)) * hgt * 0.006;      // breathing
    if (walking) bob -= Math.pow(Math.sin(phase), 2) * hgt * 0.022;
    if (action === 'bounce') bob -= Math.pow(Math.sin(t * 5.2), 2) * hgt * 0.03;
    if (flying) bob += Math.sin(t * 2.6 + (st.phaseOff || 0)) * hgt * 0.016;
    if (action === 'crouch') bob += hgt * 0.07;
    if (J) bob = J.rootY * hgt + Math.sin(t * 2.1 + (st.phaseOff || 0)) * hgt * 0.004;
    const lean = J ? J.lean : flying ? 0.34 : walking ? 0.1 : action === 'crouch' ? 0.22 : Math.sin(t * 1.4) * 0.02;

    ctx.save();
    ctx.translate(st.x + (J ? J.rootX * hgt : 0), st.groundY);
    const air = clamp01((0.86 * H - st.groundY) / (0.4 * H));
    contactShadow(hgt, air, 0.21);
    const breath = Math.sin(t * 2.1 + (st.phaseOff || 0)) * 0.006; // chest breathing
    const sq = J ? { sx: 1 - (J.squashY - 1) * 0.6 + breath, sy: J.squashY - breath * 0.5 } : squash(action, t, phase);
    ctx.scale((st.facing || 1) * sq.sx, sq.sy);
    ctx.translate(0, bob);
    ctx.rotate(lean * 0.35 + (J ? J.hip * 0.25 : 0));

    const skin = def.skin, outfit = def.outfit, accent = def.accent, cloth = def.cloth || outfit;
    const bulk = def.muscular ? 1.32 : 1; // Kaalvakra-scale torso/limbs

    // tail (behind body), animated curl
    if (def.tail) {
      ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = hgt * 0.045;
      ctx.beginPath(); ctx.moveTo(-hgt * 0.08, hipY + hgt * 0.04);
      const wag = Math.sin(t * 3.4) * hgt * 0.06;
      ctx.quadraticCurveTo(-hgt * 0.34, hipY - hgt * 0.02 + wag, -hgt * 0.3, hipY - hgt * 0.3 + wag);
      ctx.stroke();
      ctx.strokeStyle = skin; ctx.lineWidth = hgt * 0.03;
      ctx.beginPath(); ctx.moveTo(-hgt * 0.08, hipY + hgt * 0.04);
      ctx.quadraticCurveTo(-hgt * 0.34, hipY - hgt * 0.02 + wag, -hgt * 0.3, hipY - hgt * 0.3 + wag);
      ctx.stroke();
      hand(-hgt * 0.3, hipY - hgt * 0.32 + wag, hgt * 0.035, skin);
    }
    // long hair behind body — strand rig: each strand lags the body motion
    // (follow-through), tips swing wider than roots.
    if (def.longHair && def.hairStrands) {
      const n = def.hairStrands;
      ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const f = n === 1 ? 0 : i / (n - 1);
        const rootX = -headR * 0.85 + f * headR * 1.15;
        const rootY = shoulderY - headR * (0.75 - Math.abs(f - 0.4) * 0.5);
        const len = hgt * (0.42 + 0.1 * Math.sin(f * 9.4));
        // Spring-damper follow-through (st.springHair from root/lean
        // velocity history) + faint breeze; tips lag more than roots.
        const lag = (st.springHair || 0) * hgt * (0.55 + f * 0.7)
          + noise1(t * 1.6 - i * 0.8 + (st.phaseOff || 0)) * hgt * 0.014
          - lean * hgt * 0.13;
        ctx.strokeStyle = INK; ctx.lineWidth = hgt * 0.052;
        ctx.beginPath(); ctx.moveTo(rootX, rootY);
        ctx.quadraticCurveTo(rootX - hgt * 0.09 + lag * 0.4, rootY + len * 0.55, rootX - hgt * 0.05 + lag, rootY + len);
        ctx.stroke();
        ctx.strokeStyle = def.hair; ctx.lineWidth = hgt * 0.038;
        ctx.beginPath(); ctx.moveTo(rootX, rootY);
        ctx.quadraticCurveTo(rootX - hgt * 0.09 + lag * 0.4, rootY + len * 0.55, rootX - hgt * 0.05 + lag, rootY + len);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,120,80,0.35)'; ctx.lineWidth = hgt * 0.012;
        ctx.beginPath(); ctx.moveTo(rootX - hgt * 0.012, rootY + len * 0.1);
        ctx.quadraticCurveTo(rootX - hgt * 0.1 + lag * 0.4, rootY + len * 0.55, rootX - hgt * 0.062 + lag, rootY + len * 0.97);
        ctx.stroke();
      }
    } else if (def.longHair) {
      const sway = Math.sin(t * 1.8) * hgt * 0.02;
      ctx.fillStyle = def.hair; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.9, shoulderY - headR * 0.6);
      ctx.quadraticCurveTo(-hgt * 0.2 + sway, hipY - hgt * 0.1, -hgt * 0.16 + sway, hipY + hgt * 0.22);
      ctx.lineTo(hgt * 0.02, hipY + hgt * 0.16);
      ctx.quadraticCurveTo(-hgt * 0.05, shoulderY, headR * 0.4, shoulderY - headR * 0.9);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // sun halo
    if (def.sunHalo) {
      const hx = 0, hy = shoulderY - headR * 1.05;
      const g = ctx.createRadialGradient(hx, hy, headR * 0.4, hx, hy, headR * 3.1);
      g.addColorStop(0, 'rgba(255,205,90,0.75)'); g.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx, hy, headR * 3.1, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(232,150,40,0.8)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283 + t * 0.35;
        ctx.beginPath();
        ctx.moveTo(hx + Math.cos(a) * headR * 1.55, hy + Math.sin(a) * headR * 1.55);
        ctx.lineTo(hx + Math.cos(a) * headR * (1.95 + 0.12 * Math.sin(t * 3 + i)), hy + Math.sin(a) * headR * (1.95 + 0.12 * Math.sin(t * 3 + i)));
        ctx.stroke();
      }
    }

    // legs
    const legLen1 = hgt * 0.24, legLen2 = hgt * 0.22;
    let legL = 0.1, legR = -0.1, bendL = 0.06, bendR = 0.06;
    if (walking) {
      legL = Math.sin(phase) * 0.62; legR = Math.sin(phase + Math.PI) * 0.62;
      bendL = Math.max(0, -Math.cos(phase)) * 0.85; bendR = Math.max(0, Math.cos(phase)) * 0.85;
    } else if (flying) {
      legL = 0.42 + Math.sin(t * 4.2) * 0.14; legR = -0.3 + Math.cos(t * 4.2) * 0.14;
      bendL = 0.55; bendR = 0.35;
    } else if (action === 'crouch') { legL = 0.55; legR = -0.5; bendL = 1.0; bendR = 1.0; }
    else if (action === 'bounce') { legL = 0.16; legR = -0.16; bendL = 0.3; bendR = 0.3; }
    if (J) { legL = J.legL[0]; bendL = J.legL[1]; legR = J.legR[0]; bendR = J.legR[1]; }
    const legColor = def.sari ? cloth : skin;
    const fl = limb(-hgt * 0.07 * bulk, hipY, legLen1, legLen2, legL, bendL, hgt * 0.066 * (def.muscular ? 1.12 : 1), legColor);
    const fr = limb(hgt * 0.07 * bulk, hipY, legLen1, legLen2, legR, bendR, hgt * 0.066 * (def.muscular ? 1.12 : 1), legColor);
    for (const [f, ankle] of [[fl, J ? J.footL : 0], [fr, J ? J.footR : 0]]) {
      ctx.save(); ctx.translate(f.hx + hgt * 0.025, f.hy); ctx.rotate(ankle * 0.6);
      ctx.fillStyle = def.shoes || skin; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(0, 0, hgt * 0.045, hgt * 0.026, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // torso / outfit
    const swayCloth = (st.springCloth || 0) * hgt * 0.5 + noise1(t * 1.9 + (st.phaseOff || 0)) * hgt * 0.01;
    ctx.fillStyle = outfit; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-hgt * 0.175 * bulk, shoulderY + hgt * 0.02);
    ctx.quadraticCurveTo(-hgt * 0.1 * bulk, shoulderY - hgt * 0.05, 0, shoulderY - hgt * 0.04);
    ctx.quadraticCurveTo(hgt * 0.1 * bulk, shoulderY - hgt * 0.05, hgt * 0.175 * bulk, shoulderY + hgt * 0.02);
    ctx.quadraticCurveTo(hgt * 0.125 * bulk, (shoulderY + hipY) / 2, hgt * 0.115 * bulk, hipY);
    ctx.lineTo(-hgt * 0.115 * bulk, hipY);
    ctx.quadraticCurveTo(-hgt * 0.125 * bulk, (shoulderY + hipY) / 2, -hgt * 0.175 * bulk, shoulderY + hgt * 0.02);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // rim light on torso left edge (cel highlight)
    ctx.save(); ctx.strokeStyle = 'rgba(255,236,200,0.75)'; ctx.lineWidth = hgt * 0.016; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-hgt * 0.16, shoulderY + hgt * 0.05);
    ctx.quadraticCurveTo(-hgt * 0.125, (shoulderY + hipY) / 2, -hgt * 0.11, hipY - hgt * 0.02); ctx.stroke();
    ctx.restore();
    // chest shading + neck
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    ctx.beginPath(); ctx.ellipse(hgt * 0.055, (shoulderY + hipY) / 2, hgt * 0.075, hgt * 0.15, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = skin; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.fillRect(-hgt * 0.038, shoulderY - hgt * 0.075, hgt * 0.076, hgt * 0.07);
    ctx.strokeRect(-hgt * 0.038, shoulderY - hgt * 0.075, hgt * 0.076, hgt * 0.07);
    // waist cloth / dhoti band + belt (skipped flare for shorts-wearing boy)
    ctx.fillStyle = cloth;
    if (!def.shorts) {
    ctx.beginPath();
    ctx.moveTo(-hgt * 0.125, hipY - hgt * 0.01);
    ctx.lineTo(hgt * 0.125, hipY - hgt * 0.01);
    ctx.lineTo(hgt * 0.185 + swayCloth, hipY + hgt * 0.17);
    ctx.quadraticCurveTo(0, hipY + hgt * 0.21, -hgt * 0.185 + swayCloth, hipY + hgt * 0.17);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = accent; ctx.fillRect(-hgt * 0.13, hipY - hgt * 0.02, hgt * 0.26, hgt * 0.03);
    ctx.strokeRect(-hgt * 0.13, hipY - hgt * 0.02, hgt * 0.26, hgt * 0.03);
    if (def.shorts) {
      // boy's shorts over the hips/thighs (cloth colour), two leg openings
      ctx.fillStyle = cloth; ctx.strokeStyle = INK; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-hgt * 0.145, hipY - hgt * 0.015);
      ctx.lineTo(hgt * 0.145, hipY - hgt * 0.015);
      ctx.lineTo(hgt * 0.155, hipY + hgt * 0.13);
      ctx.lineTo(hgt * 0.03, hipY + hgt * 0.13);
      ctx.lineTo(0, hipY + hgt * 0.055);
      ctx.lineTo(-hgt * 0.03, hipY + hgt * 0.13);
      ctx.lineTo(-hgt * 0.155, hipY + hgt * 0.13);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (def.armour) {
      ctx.fillStyle = '#241318';
      ctx.beginPath(); ctx.ellipse(0, (shoulderY + hipY) / 2, hgt * 0.145, hgt * 0.17, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = accent; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, shoulderY + hgt * 0.03); ctx.lineTo(0, hipY - hgt * 0.03); ctx.stroke();
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0, (shoulderY + hipY) / 2, hgt * 0.04, 0, 6.29); ctx.fill(); ctx.stroke();
      // pauldrons
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#3a1518'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(s * hgt * 0.17, shoulderY + hgt * 0.02, hgt * 0.085, hgt * 0.06, s * 0.4, 0, 6.29); ctx.fill(); ctx.stroke();
      }
    }
    if (def.sari) {
      ctx.strokeStyle = accent; ctx.lineWidth = hgt * 0.03;
      ctx.beginPath(); ctx.moveTo(-hgt * 0.15, shoulderY + hgt * 0.02);
      ctx.quadraticCurveTo(hgt * 0.05, (shoulderY + hipY) / 2, hgt * 0.16, hipY + hgt * 0.05); ctx.stroke();
    }
    // necklace
    ctx.strokeStyle = accent; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, shoulderY + hgt * 0.015, hgt * 0.075, 0.25, Math.PI - 0.25); ctx.stroke();
    if (def.sash) { // diagonal sash (Krishna red sash), cloth lag at the tail
      ctx.strokeStyle = def.sash; ctx.lineWidth = hgt * 0.055; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-hgt * 0.14 * bulk, shoulderY + hgt * 0.03);
      ctx.quadraticCurveTo(hgt * 0.02, (shoulderY + hipY) / 2, hgt * 0.13 * bulk, hipY - hgt * 0.01);
      ctx.stroke();
      const tailSway = (st.springCloth || 0) * hgt * 0.85 + noise1(t * 2.2 + (st.phaseOff || 0)) * hgt * 0.016 - lean * hgt * 0.08;
      ctx.lineWidth = hgt * 0.04;
      ctx.beginPath(); ctx.moveTo(hgt * 0.13 * bulk, hipY);
      const stl = def.sashTail ?? 1;
      ctx.quadraticCurveTo(hgt * 0.17 * bulk + tailSway, hipY + hgt * 0.14 * stl, hgt * 0.12 * bulk + tailSway * 1.6, hipY + hgt * 0.26 * stl);
      ctx.stroke();
    }
    if (def.garland) { // flower garland, swings with body (secondary motion)
      const gSway = (st.springGarland || 0) * hgt * 0.4 + noise1(t * 2 + (st.phaseOff || 0)) * hgt * 0.008;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (0.12 + 0.76 * (i / 10));
        const gx = Math.cos(a) * hgt * 0.105 * bulk + gSway * Math.sin(a);
        const gy = shoulderY + hgt * 0.02 + Math.sin(a) * hgt * 0.19;
        ctx.fillStyle = i % 2 ? '#e8e2d4' : '#e8930c'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(gx, gy, hgt * 0.021, 0, 6.29); ctx.fill(); ctx.stroke();
      }
    }

    // arms (anticipation-blended pose + action overrides)
    const pose = poseBlend(st.pose, st.shotT ?? 9);
    let [aL, bL] = pose.l, [aR, bR] = pose.r;
    if (J) { [aL, bL] = J.armL; [aR, bR] = J.armR; }
    if (!J && walking && (st.pose || 'idle') === 'idle') { aL = Math.sin(phase + Math.PI) * 0.55; aR = Math.sin(phase) * 0.55; bL = 0.45; bR = 0.45; }
    if (st.pose === 'wave') aR += Math.sin(t * 9) * 0.38;
    if (st.pose === 'attack') aR += Math.sin(Math.min(1, (t % 1.6) / 0.5) * Math.PI) * -0.5;
    if (action === 'bounce' && st.pose === 'idle') { aL += Math.sin(t * 5.2) * 0.3; aR -= Math.sin(t * 5.2) * 0.3; }
    const armLen1 = hgt * 0.19, armLen2 = hgt * 0.17;
    const shCounter = J ? J.shoulder * hgt * 0.05 : 0; // shoulders counter hips
    // Smear: fast arm moves draw a translucent inbetween limb (motion blur),
    // tasteful alpha, arms only — never the face.
    if (st.prevJoints) {
      for (const [prev, cur, sx] of [[st.prevJoints.armL, [aL, bL], -1], [st.prevJoints.armR, [aR, bR], 1]]) {
        const d = Math.abs(cur[0] - prev[0]) + Math.abs(cur[1] - prev[1]);
        if (d > 0.09) {
          ctx.save(); ctx.globalAlpha = Math.min(0.3, d * 0.9);
          limb(sx * hgt * 0.155 * bulk, shoulderY + hgt * 0.03 - sx * shCounter, armLen1, armLen2,
            (prev[0] + cur[0]) / 2, (prev[1] + cur[1]) / 2, hgt * 0.06 * (def.muscular ? 1.15 : 1), skin);
          ctx.restore();
        }
      }
    }
    const hl = limb(-hgt * 0.155 * bulk, shoulderY + hgt * 0.03 + shCounter, armLen1, armLen2, aL, bL, hgt * 0.055 * (def.muscular ? 1.15 : 1), skin);
    const hr = limb(hgt * 0.155 * bulk, shoulderY + hgt * 0.03 - shCounter, armLen1, armLen2, aR, bR, hgt * 0.055 * (def.muscular ? 1.15 : 1), skin);
    hand(hl.hx, hl.hy, hgt * 0.04, skin);
    hand(hr.hx, hr.hy, hgt * 0.04, skin);
    if (def.sleeves) {
      ctx.fillStyle = outfit; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      for (const sx of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sx * hgt * 0.165, shoulderY + hgt * 0.045, hgt * 0.062, 0, 6.29); ctx.fill(); ctx.stroke();
      }
    }
    // armlets (not on sleeved shirts)
    if (!def.sleeves) { ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(hl.ex, hl.ey, hgt * 0.032, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(hr.ex, hr.ey, hgt * 0.032, 0, 6.29); ctx.fill(); }

    // head
    const headTilt = (J ? J.head : (st.expression === 'sad' ? 0.1 : st.expression === 'surprised' ? -0.07 : 0)) + Math.sin(t * 1.7 + (st.phaseOff || 0)) * 0.03;
    ctx.save();
    ctx.translate(0, shoulderY - headR * 0.92);
    ctx.rotate(headTilt);
    // ears (pointed for Asura rigs)
    ctx.fillStyle = skin; ctx.strokeStyle = INK; ctx.lineWidth = 4;
    for (const s of [-1, 1]) {
      if (def.pointedEars) {
        ctx.beginPath();
        ctx.moveTo(s * headR * 0.78, -headR * 0.28);
        ctx.lineTo(s * headR * 1.42, -headR * 0.52);
        ctx.lineTo(s * headR * 0.86, headR * 0.34);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      } else { ctx.beginPath(); ctx.arc(s * headR * 0.98, headR * 0.05, headR * 0.24, 0, 6.29); ctx.fill(); ctx.stroke(); }
    }
    // face
    ctx.beginPath(); ctx.ellipse(0, 0, headR * 0.92, headR, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    // side hair locks (long hair framing the face, swaying with lag)
    if (def.longHair) {
      ctx.strokeStyle = def.hair; ctx.lineCap = 'round';
      for (const sd of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const sway = (st.springHair || 0) * headR * 1.6 + noise1(t * 2 - i * 0.7 + sd) * headR * 0.05 - lean * headR * 0.3;
          ctx.lineWidth = headR * (0.3 - i * 0.06);
          ctx.beginPath();
          ctx.moveTo(sd * headR * (0.72 - i * 0.1), -headR * 0.62);
          ctx.quadraticCurveTo(sd * headR * 1.02 + sway * 0.4, headR * 0.5, sd * headR * 0.92 + sway, headR * (1.55 - i * 0.22));
          ctx.stroke();
        }
      }
    }
    // hair cap / bun
    ctx.fillStyle = def.hair;
    ctx.beginPath(); ctx.ellipse(0, -headR * 0.52, headR * 0.94, headR * 0.58, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (def.bun) { ctx.beginPath(); ctx.arc(-headR * 0.55, -headR * 0.95, headR * 0.34, 0, 6.29); ctx.fill(); ctx.stroke(); }
    if (def.beard) {
      ctx.beginPath(); ctx.ellipse(0, headR * 0.62, headR * 0.72, headR * 0.62, 0, 0, Math.PI); ctx.closePath();
      ctx.fillStyle = def.beardColor || '#e8e2d4'; ctx.fill(); ctx.stroke();
    }
    // crown
    if (def.crown) {
      ctx.fillStyle = accent; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-headR * 0.72, -headR * 0.78);
      ctx.lineTo(-headR * 0.55, -headR * 1.5); ctx.lineTo(-headR * 0.18, -headR * 1.05);
      ctx.lineTo(0, -headR * 1.72); ctx.lineTo(headR * 0.18, -headR * 1.05);
      ctx.lineTo(headR * 0.55, -headR * 1.5); ctx.lineTo(headR * 0.72, -headR * 0.78);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a62328'; ctx.beginPath(); ctx.arc(0, -headR * 0.95, headR * 0.14, 0, 6.29); ctx.fill(); ctx.stroke();
    }
    if (def.peacock) {
      ctx.save(); ctx.translate(headR * 0.34, -headR * 1.35); ctx.rotate(0.35 + Math.sin(t * 2.2) * 0.06);
      ctx.strokeStyle = '#2e6b4f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(headR * 0.2, -headR * 0.7, headR * 0.34, -headR * 1.15); ctx.stroke();
      ctx.fillStyle = '#2e7d6b'; ctx.beginPath(); ctx.ellipse(headR * 0.36, -headR * 1.28, headR * 0.24, headR * 0.36, 0.3, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#274b8f'; ctx.beginPath(); ctx.ellipse(headR * 0.36, -headR * 1.3, headR * 0.12, headR * 0.2, 0.3, 0, 6.29); ctx.fill();
      ctx.restore();
    }
    if (def.tilak) {
      ctx.fillStyle = def.tilakColor || '#f3e2c2';
      ctx.beginPath(); ctx.ellipse(0, -headR * 0.38, headR * 0.09, headR * 0.26, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#a62328';
      ctx.beginPath(); ctx.ellipse(0, -headR * 0.38, headR * 0.035, headR * 0.2, 0, 0, 6.29); ctx.fill();
    }
    // brows + eyes (blink) + expression
    const expr = st.expression || 'neutral';
    const blink = blinkAmount(t, (st.phaseOff || 0) + 0.9);
    const dart = eyeDart(t, st.phaseOff || 0);
    const eyeY = -headR * 0.08, eyeDX = headR * 0.36;
    ctx.strokeStyle = INK; ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      const browY = eyeY - headR * (expr === 'surprised' ? 0.42 : 0.3);
      const tilt = expr === 'angry' ? s * 0.16 : expr === 'sad' ? -s * 0.13 : 0;
      ctx.lineWidth = headR * 0.09;
      ctx.beginPath();
      ctx.moveTo(s * eyeDX - headR * 0.2, browY + tilt * headR);
      ctx.lineTo(s * eyeDX + headR * 0.2, browY - tilt * headR);
      ctx.stroke();
      const er = headR * (expr === 'surprised' ? 0.17 : 0.14);
      const lid = Math.max(blink, expr === 'happy' && st.speaking ? 0.55 : 0);
      ctx.fillStyle = '#fff8ee';
      ctx.beginPath(); ctx.ellipse(s * eyeDX, eyeY, er, Math.max(er * 0.12, er * 1.15 * (1 - lid)), 0, 0, 6.29); ctx.fill();
      ctx.lineWidth = 3; ctx.stroke();
      if (lid < 0.85) {
        ctx.fillStyle = def.eyeColor || INK;
        if (def.glowEyes) { ctx.shadowColor = '#ff2a1e'; ctx.shadowBlur = 18; }
        ctx.beginPath(); ctx.arc(s * eyeDX + headR * (0.03 + dart * 0.09), eyeY + headR * dart * 0.03, er * 0.52 * (1 - lid * 0.6), 0, 6.29); ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    if (def.glasses) {
      ctx.strokeStyle = INK; ctx.lineWidth = headR * 0.055;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.arc(s * eyeDX, eyeY + headR * 0.02, headR * 0.27, 0, 6.29); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s * (eyeDX + headR * 0.27), eyeY - headR * 0.04);
        ctx.lineTo(s * headR * 0.95, eyeY - headR * 0.1); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(-eyeDX + headR * 0.27, eyeY); ctx.lineTo(eyeDX - headR * 0.27, eyeY); ctx.stroke();
    }
    // nose
    ctx.strokeStyle = 'rgba(28,17,10,0.65)'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(headR * 0.04, eyeY + headR * 0.14); ctx.quadraticCurveTo(headR * 0.13, eyeY + headR * 0.34, 0, eyeY + headR * 0.4); ctx.stroke();
    // mouth: flap while speaking, else expression shape
    const mouthY = headR * 0.58;
    if (st.speaking) {
      // Lip-sync: viseme shape from the Hindi line (open/wide/round/closed),
      // falling back to amplitude flap when no dialogue text is available.
      const v = st.viseme || { w: 0.8, h: 0.12 + 0.88 * mouthOpen(t, st.phaseOff || 0, st.intensity), round: 0.2 };
      const mw = headR * 0.26 * v.w, mh = Math.max(headR * 0.018, headR * 0.24 * v.h);
      const jawY = mouthY + headR * 0.05 * (v.jaw || 0);
      ctx.fillStyle = '#6e2a22'; ctx.strokeStyle = INK; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(0, jawY, mw, mh, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      if (v.h > 0.35) { // teeth strip on open/wide shapes
        ctx.fillStyle = '#fff8ee';
        ctx.beginPath(); ctx.ellipse(0, mouthY - mh * 0.55, mw * 0.82, mh * 0.34, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#c96a5e';
      ctx.beginPath(); ctx.ellipse(0, mouthY + mh * 0.45, mw * 0.55, mh * 0.32, 0, 0, 6.29); ctx.fill();
      if (st.expression === 'angry') { // fangs for roaring Asura
        ctx.fillStyle = '#fff8ee'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(s * mw * 0.72, mouthY - mh * 0.5); ctx.lineTo(s * mw * 0.5, mouthY - mh * 0.5);
          ctx.lineTo(s * mw * 0.62, mouthY + mh * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = INK; ctx.lineWidth = headR * 0.07;
      ctx.beginPath();
      if (expr === 'happy') ctx.arc(0, mouthY - headR * 0.08, headR * 0.24, 0.15 * Math.PI, 0.85 * Math.PI);
      else if (expr === 'sad') ctx.arc(0, mouthY + headR * 0.22, headR * 0.2, 1.15 * Math.PI, 1.85 * Math.PI);
      else if (expr === 'angry') { ctx.moveTo(-headR * 0.18, mouthY + headR * 0.05); ctx.lineTo(headR * 0.18, mouthY - headR * 0.02); }
      else if (expr === 'surprised') { ctx.fillStyle = '#6e2a22'; ctx.ellipse(0, mouthY, headR * 0.13, headR * 0.17, 0, 0, 6.29); ctx.fill(); }
      else ctx.arc(0, mouthY - headR * 0.04, headR * 0.17, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
    }
    // cheek blush for child/happy
    if (child || expr === 'happy') {
      ctx.fillStyle = 'rgba(232,130,100,0.4)';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * headR * 0.58, headR * 0.34, headR * 0.16, headR * 0.1, 0, 0, 6.29); ctx.fill(); }
    }
    ctx.restore();
    drawEmotionIcon(st.emotion, hgt * 0.24, shoulderY - headR * 2.35, hgt * 0.11, t);
    ctx.restore();
  }

  // ---------------------------------------------------------- fx + text
  function drawFX(fxList, t, shot) {
    for (const fx of fxList || []) {
      if (fx === 'sparkles' || fx === 'embers' || fx === 'particles') {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const p of PARTICLES) {
          const y = ((p.y * H - t * p.sp) % H + H) % H;
          const x = p.x * W + noise1(t * 0.7 + p.ph * 4) * 30;
          const tw = 0.35 + 0.65 * noise01(t * 2.2 + p.ph * 6);
          ctx.fillStyle = fx === 'embers' ? `rgba(255,150,60,${tw * 0.75})` : `rgba(255,232,160,${tw * 0.7})`;
          ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.29); ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'speed_lines') {
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineCap = 'round';
        for (let i = 0; i < 26; i++) {
          const y = ((i * 173 + t * 900) % H);
          const x = (i * 389) % W, len = 90 + (i % 5) * 46;
          ctx.lineWidth = 3 + (i % 3) * 2;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * 0.35, y + len); ctx.stroke();
        }
        ctx.restore();
      } else if (fx === 'glow') {
        const g = ctx.createRadialGradient(W * 0.62, H * 0.36, 40, W * 0.62, H * 0.36, 620);
        const pulse = 0.8 + 0.2 * Math.sin(t * 3.2);
        g.addColorStop(0, `rgba(255,205,95,${0.34 * pulse})`); g.addColorStop(1, 'rgba(255,180,60,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      } else if (fx === 'impact') {
        const local = t - shot.start;
        const bursts = [0.12, (shot.end - shot.start) * 0.55];
        for (const b of bursts) {
          const dt = Math.abs(local - b);
          if (dt < 0.16) {
            ctx.fillStyle = `rgba(255,240,200,${(1 - dt / 0.16) * 0.5})`;
            ctx.fillRect(0, 0, W, H);
            ctx.save(); ctx.translate(W * 0.5, H * 0.42); ctx.strokeStyle = `rgba(255,220,150,${1 - dt / 0.16})`; ctx.lineWidth = 7; ctx.lineCap = 'round';
            for (let i = 0; i < 14; i++) {
              const a = (i / 14) * 6.283;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * 130, Math.sin(a) * 130);
              ctx.lineTo(Math.cos(a) * (330 + dt * 900), Math.sin(a) * (330 + dt * 900));
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      } else if (fx === 'motion_arcs') {
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          const cx = W * (0.2 + (i % 3) * 0.3), cy = H * (0.3 + (i % 4) * 0.13);
          const r = 90 + i * 34, a0 = t * 2.4 + i * 1.1;
          ctx.lineWidth = 5 - (i % 3);
          ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + 1.15); ctx.stroke();
        }
        ctx.restore();
      } else if (fx === 'smoke' || fx === 'fire') {
        // Route B atmosphere over painted frames: rising smoke puffs / fire glow.
        ctx.save();
        for (let i = 0; i < 16; i++) {
          const u = ((t * 0.14 + i / 16) % 1);
          const x = W * (0.12 + (i % 5) * 0.19) + Math.sin(t * 0.9 + i * 2.1) * 46;
          const y = H * (0.96 - u * 0.72);
          const r = 60 + u * 190;
          const g = ctx.createRadialGradient(x, y, 4, x, y, r);
          if (fx === 'smoke') {
            g.addColorStop(0, `rgba(38,34,36,${0.30 * (1 - u)})`);
            g.addColorStop(1, 'rgba(38,34,36,0)');
          } else {
            ctx.globalCompositeOperation = 'lighter';
            g.addColorStop(0, `rgba(255,140,40,${0.30 * (1 - u)})`);
            g.addColorStop(0.55, `rgba(230,70,20,${0.16 * (1 - u)})`);
            g.addColorStop(1, 'rgba(200,50,10,0)');
          }
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'divine') {
        // Golden divine light rays from top-centre (Dwarka / Krishna moments).
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.8 + 0.2 * Math.sin(t * 2.2);
        for (let i = -3; i <= 3; i++) {
          const g = ctx.createLinearGradient(W / 2, 0, W / 2 + i * 260, H * 0.85);
          g.addColorStop(0, `rgba(255,224,150,${0.20 * pulse})`);
          g.addColorStop(1, 'rgba(255,224,150,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(W / 2 - 26, -40); ctx.lineTo(W / 2 + 26, -40);
          ctx.lineTo(W / 2 + i * 300 + 120, H * 0.85); ctx.lineTo(W / 2 + i * 300 - 120, H * 0.85);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'dust') {
        // ground dust kicked up by feet / impact, drifting puffs low in frame
        ctx.save();
        for (let i = 0; i < 18; i++) {
          const u = ((t * 0.3 + i / 18) % 1);
          const x = W * (0.08 + (i % 6) * 0.17) + u * 130 + Math.sin(t + i * 2.3) * 22;
          const y = H * (0.9 - u * 0.07);
          const r = 24 + u * 74;
          const g = ctx.createRadialGradient(x, y, 3, x, y, r);
          g.addColorStop(0, `rgba(214,182,140,${0.26 * (1 - u)})`); g.addColorStop(1, 'rgba(214,182,140,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'rain') {
        ctx.save(); ctx.strokeStyle = 'rgba(190,220,255,0.4)'; ctx.lineWidth = 2.5;
        for (let i = 0; i < 110; i++) {
          const x = ((i * 271 - t * 260) % (W + 200) + W + 200) % (W + 200) - 100;
          const y = ((i * 197 + t * 1250) % (H + 120)) - 60;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 14, y + 62); ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function wrapText(text, maxWidth, font) {
    ctx.font = font;
    const words = text.split(/\s+/); const lines = []; let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.slice(0, 2);
  }
  function drawCenteredText(text, cy, font, fill, maxWidth) {
    const lines = wrapText(text, maxWidth, font);
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lh = parseInt(font.match(/(\d+)px/)[1], 10) * 1.22;
    const blockH = lines.length * lh;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.fillStyle = 'rgba(12,7,4,0.62)';
    const padX = 34, padY = 20;
    ctx.beginPath();
    ctx.roundRect(W / 2 - widest / 2 - padX, cy - blockH / 2 - padY, widest + padX * 2, blockH + padY * 2, 26);
    ctx.fill();
    lines.forEach((l, i) => {
      const y = cy - blockH / 2 + lh * (i + 0.5);
      ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,10,4,0.9)'; ctx.strokeText(l, W / 2, y);
      ctx.fillStyle = fill; ctx.fillText(l, W / 2, y);
    });
    return lines.length;
  }
  const SUB_FONT = '700 54px "Noto Sans Devanagari", "Devanagari MT", sans-serif';

  // Karaoke subtitle: words light up in sync with dialogue timing.
  // Safe zone centre 0.70H, max 2 lines, pop-in scale at line start.
  function drawKaraoke(dlg, t) {
    const words = dlg.text.split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const totalChars = words.reduce((a, w) => a + w.length + 1, 0);
    const prog = clamp01((t - dlg.start) / Math.max(0.1, dlg.end - dlg.start));
    let acc = 0, current = words.length - 1;
    for (let i = 0; i < words.length; i++) {
      acc += (words[i].length + 1) / totalChars;
      if (prog <= acc) { current = i; break; }
    }
    ctx.font = SUB_FONT;
    const maxW = W * 0.84, spaceW = ctx.measureText(' ').width;
    const lines = []; let line = [], lineW = 0;
    words.forEach((w, i) => {
      const ww = ctx.measureText(w).width;
      if (lineW + (line.length ? spaceW : 0) + ww > maxW && line.length) { lines.push(line); line = []; lineW = 0; }
      line.push({ w, i, ww }); lineW += (line.length > 1 ? spaceW : 0) + ww;
    });
    if (line.length) lines.push(line);
    const shown = lines.slice(0, 2);
    const lh = 66, cy = H * 0.7;
    const pop = 0.92 + 0.08 * easeOutBack(clamp01((t - dlg.start) / 0.22));
    ctx.save();
    ctx.translate(W / 2, cy); ctx.scale(pop, pop); ctx.translate(-W / 2, -cy);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const widest = Math.max(...shown.map((l) => l.reduce((a, x) => a + x.ww, 0) + spaceW * (l.length - 1)));
    ctx.fillStyle = 'rgba(12,7,4,0.62)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - widest / 2 - 34, cy - shown.length * lh / 2 - 18, widest + 68, shown.length * lh + 36, 26);
    ctx.fill();
    shown.forEach((l, li) => {
      const lw = l.reduce((a, x) => a + x.ww, 0) + spaceW * (l.length - 1);
      let x = W / 2 - lw / 2;
      const y = cy - shown.length * lh / 2 + lh * (li + 0.5);
      for (const { w, i, ww } of l) {
        const isCur = i === current, done = i < current;
        ctx.save();
        if (isCur) { ctx.translate(x + ww / 2, y); ctx.scale(1.14, 1.14); ctx.translate(-(x + ww / 2), -y); }
        ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(20,10,4,0.92)';
        ctx.strokeText(w, x, y);
        ctx.fillStyle = isCur ? PROF.hi : done ? PROF.sub : 'rgba(255,255,255,0.62)';
        ctx.fillText(w, x, y);
        ctx.restore();
        x += ww + spaceW;
      }
    });
    ctx.restore();
  }
  // Shot transitions rendered over the first ~0.32s of a shot.
  function drawTransition(shot, t) {
    const kind = shot.transition; if (!kind || kind === 'cut') return;
    const u = clamp01((t - shot.start) / 0.32); if (u >= 1) return;
    ctx.save();
    if (kind === 'whip') {
      const off = (1 - easeOutCubic(u)) * W;
      ctx.fillStyle = 'rgba(255,248,235,0.85)';
      for (let i = 0; i < 9; i++) {
        const y = (i / 9) * H + Math.sin(i * 7) * 30;
        ctx.globalAlpha = (1 - u) * (0.35 + (i % 3) * 0.2);
        ctx.fillRect(-off + (i % 3) * 180, y, W * 0.75, 16 + (i % 4) * 9);
      }
    } else if (kind === 'doorWipe') {
      const wdt = (1 - easeInOut(u)) * W * 0.56;
      ctx.fillStyle = '#f49ac1'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
      ctx.fillRect(0, 0, wdt, H); ctx.strokeRect(-8, -8, wdt + 8, H + 16);
      ctx.fillRect(W - wdt, 0, wdt, H); ctx.strokeRect(W - wdt, -8, wdt + 8, H + 16);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(W / 2 - 160, 0, W / 2 + 160, 0);
      g.addColorStop(0, 'rgba(255,240,200,0)'); g.addColorStop(0.5, `rgba(255,240,200,${0.55 * (1 - u)})`); g.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = g; ctx.fillRect(W / 2 - 170, 0, 340, H); ctx.restore();
    } else if (kind === 'fade') {
      ctx.fillStyle = `rgba(12,8,6,${(1 - u) * 0.92})`; ctx.fillRect(0, 0, W, H);
    } else if (kind === 'pop') {
      ctx.strokeStyle = `rgba(255,230,160,${(1 - u) * 0.9})`; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(W / 2, H * 0.44, 80 + easeOutCubic(u) * W * 0.62, 0, 6.29); ctx.stroke();
      ctx.fillStyle = `rgba(255,244,210,${(1 - u) * 0.35})`; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
  function drawGrade(t) {
    ctx.save();
    if (PROF.grade === 'kids-vibrant') {
      ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = 'rgba(255,190,90,0.14)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,120,80,0.20)'; ctx.fillRect(0, 0, W, H);
    } else if (PROF.grade === 'dark-cinematic') {
      ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = 'rgba(40,30,70,0.28)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,150,60,0.16)'; ctx.fillRect(0, 0, W, H);
    } else { // mythology-natural: gentle warmth only
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,205,140,0.18)'; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    if (PROF.grain > 0) { // deterministic grain (seeded by frame bucket)
      const grng = mulberry32(9000 + Math.floor(t * 24));
      ctx.save(); ctx.fillStyle = `rgba(255,250,240,${PROF.grain})`;
      for (let i = 0; i < 260; i++) ctx.fillRect(grng() * W, grng() * H, 2.2, 2.2);
      ctx.restore();
    }
  }
  function drawHook(t) {
    const hook = cfg.hook; if (!hook || t < hook.start || t > hook.end) return;
    const a = smooth(hook.start, hook.start + 0.25, t) * (1 - smooth(hook.end - 0.35, hook.end, t));
    ctx.save(); ctx.globalAlpha = a;
    const pop = 1 + 0.06 * Math.sin(Math.min(1, (t - hook.start) / 0.4) * Math.PI);
    ctx.translate(W / 2, H * 0.25); ctx.scale(pop, pop); ctx.translate(-W / 2, -H * 0.25);
    drawCenteredText(hook.text, H * 0.25, '800 64px "Noto Sans Devanagari", sans-serif', PROF.hook, W * 0.84);
    ctx.restore();
  }
  function drawTitleCard(t) {
    const tc = cfg.titleCard; if (!tc || t < tc.start || t > tc.end) return;
    const a = smooth(tc.start, tc.start + 0.4, t) * (1 - smooth(tc.end - 0.5, tc.end, t));
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,6,10,0.45)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2d080'; ctx.font = '600 34px Georgia, serif';
    ctx.fillText(cfg.partLabel || '', W / 2, H * 0.4);
    drawCenteredText(cfg.title || '', H * 0.47, '800 72px "Noto Sans Devanagari", sans-serif', '#fff3d6', W * 0.86);
    ctx.restore();
  }
  function drawEndCard(t) {
    const ec = cfg.endCard; if (!ec || t < ec.start) return;
    const a = smooth(ec.start, ec.start + 0.6, t);
    ctx.save(); ctx.globalAlpha = a;
    // Safe zone: card centred at 0.72H, clear of Instagram caption/profile UI.
    const pop = 0.94 + 0.06 * easeOutBack(clamp01((t - ec.start) / 0.5));
    ctx.translate(W / 2, H * 0.72); ctx.scale(pop, pop); ctx.translate(-W / 2, -H * 0.72);
    drawCenteredText(ec.text, H * 0.72, '800 58px "Noto Sans Devanagari", sans-serif', '#ffe290', W * 0.84);
    if (cfg.followHook || ec.subtext) {
      const bounce = Math.abs(Math.sin(t * 4.6)) * 12;
      drawCenteredText(cfg.followHook || ec.subtext, H * 0.8 - bounce, '700 44px "Noto Sans Devanagari", sans-serif', '#ffffff', W * 0.84);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------- frame render
  function shotAt(t) {
    return cfg.shots.find((s) => t >= s.start && t < s.end) || cfg.shots[cfg.shots.length - 1];
  }
  function renderAt(t) {
    const shot = shotAt(t);
    const p = clamp01((t - shot.start) / (shot.end - shot.start));
    const cam = shot.camera || {};
    // Critically-damped camera: smootherstep push-in/pan (zero velocity and
    // acceleration at both ends), parallax layers follow proportionally.
    const camE = smoother(p);
    const zoom = lerp(cam.zoom0 ?? 1.03, cam.zoom1 ?? 1.1, camE);
    let panX = lerp(0, cam.panX ?? 0, camE);
    let panY = lerp(0, cam.panY ?? 0, camE);
    if (cam.shake) {
      const amp = cam.shake * Math.sin(p * Math.PI);
      panX += noise1(t * 26) * amp; panY += noise1(t * 31 + 9) * amp * 0.6;
    }
    if (cam.shakeAt) { // impact shake: exponential decay, smooth noise drive
      const dt = t - cam.shakeAt.t;
      if (dt >= 0 && dt < (cam.shakeAt.dur ?? 0.5)) {
        const amp = (cam.shakeAt.amp ?? 16) * Math.exp(-dt * 7);
        panX += noise1(t * 34) * amp; panY += noise1(t * 41 + 5) * amp * 0.7;
      }
    }
    // Deliberate impact freeze (keep short): characters hold, world/FX keep
    // living, then settle back into motion over 0.35s instead of snapping.
    let charT = t;
    if (shot.freeze) {
      const f = shot.freeze;
      if (t >= f.start && t <= f.end) charT = f.start;
      else if (t > f.end && t < f.end + 0.35) charT = lerp(f.start, t, smoother((t - f.end) / 0.35));
    }
    ctx.fillStyle = '#14100c'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2 + panX, H / 2 + panY); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);

    // Route B: generated keyframe image fills the frame (camera moves over
    // it, FX/subtitles/transitions still apply). Rig characters are skipped
    // for image shots — the painted frame already contains the acting.
    const hasImage = shot.image ? drawShotImage(shot, p) : false;
    if (!hasImage) drawBackground(shot.background || 'forest_dawn', t, panX * 2);

    // dialogue state for mouth sync
    const dlg = shot.dialogue;
    const speakingNow = dlg && t >= dlg.start && t <= dlg.end ? dlg.speaker : null;

    for (const prop of hasImage ? [] : shot.props || []) if (!prop.front) drawProp(prop, t, p);
    const chars = hasImage ? [] : [...(shot.characters || [])].sort((a, b) => (a.ground0 ?? 0.84) - (b.ground0 ?? 0.84));
    chars.forEach((c, i) => {
      const def = cfg.characters[c.id]; if (!def) return;
      const ep = rootEase(p);
      const shotDur = Math.max(0.1, shot.end - shot.start);
      const env = {
        groundSpeed: Math.abs(((c.x1 ?? c.x0) - c.x0) * W) / shotDur,
        heightPx: (c.scale ?? 0.48) * H,
      };
      const jointsAt = (tt) => characterJoints(c, tt - shot.start, tt, speakingNow === c.id, env);
      // Spring drivers: root travel velocity + lean velocity history.
      const rootVelAt = (tt) => {
        const pp = clamp01((tt - shot.start) / shotDur);
        const d = (rootEase(Math.min(1, pp + 0.01)) - rootEase(Math.max(0, pp - 0.01))) / (0.02 * shotDur);
        return ((c.x1 ?? c.x0) - c.x0) * d; // fraction of W per second
      };
      const driverAt = (tt) => {
        const j1 = jointsAt(tt), j0 = jointsAt(tt - 0.04);
        const leanVel = j1 && j0 ? (j1.lean - j0.lean) / 0.04 : 0;
        return -(rootVelAt(tt) * 0.55 + leanVel * 0.16);
      };
      const springs = {
        springHair: springLag(driverAt, charT, 'hair'),
        springCloth: springLag(driverAt, charT, 'cloth'),
        springGarland: springLag(driverAt, charT, 'garland'),
        springBell: springLag(driverAt, charT, 'bell'),
      };
      // Framing helpers: closeup/reaction = bigger + lower ground (face-forward),
      // wide = smaller. Explicit scale/ground in JSON still wins via multipliers.
      // Shot framing targets the speaking/main character only; others stay
      // medium so a close-up never crops the listener out of the story.
      const isMain = speakingNow ? c.id === speakingNow : i === 0;
      const framing = c.framing || (isMain ? shot.framing : null) || 'medium';
      const fScale = framing === 'closeup' ? 1.26 : framing === 'reaction' ? 1.16 : framing === 'wide' ? 0.82 : 1;
      const fGround = framing === 'closeup' ? 0.055 : framing === 'reaction' ? 0.04 : 0;
      const curJoints = jointsAt(charT);
      const prevJoints = jointsAt(charT - 1 / FPS);
      const st = {
        ...springs,
        joints: curJoints,
        prevJoints,
        viseme: speakingNow === c.id ? visemeAt(dlg, t, dlg.intensity ?? c.intensity ?? 1) : null,
        x: lerp(c.x0, c.x1 ?? c.x0, ep) * W,
        groundY: (lerp(c.ground0 ?? 0.84, c.ground1 ?? c.ground0 ?? 0.84, ep) + fGround) * H,
        scale: (c.scale ?? 0.48) * fScale,
        facing: c.facing ?? 1,
        pose: c.pose || 'idle',
        expression: c.expression || 'neutral',
        action: c.action || 'idle',
        speaking: c.speaking && speakingNow === c.id,
        phaseOff: i * 1.37,
        shotT: t - shot.start,
        emotion: c.emotion || null,
        intensity: (dlg && dlg.speaker === c.id ? dlg.intensity : null) ?? c.intensity ?? 1,
      };
      // Motion-blur ghost: on fast moves, one translucent previous-pose pass
      // clipped below the head (limbs/body only, never face or subtitles).
      if (cfg.motionBlur !== false && curJoints && prevJoints && def.kind !== 'robotCat') {
        let dMax = 0;
        for (const j of JOINTS) {
          const a = curJoints[j], b = prevJoints[j];
          dMax = Math.max(dMax, Array.isArray(a) ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) : Math.abs(a - b));
        }
        if (dMax > 0.1) {
          ctx.save();
          ctx.globalAlpha = Math.min(0.16, dMax * 0.35);
          ctx.beginPath(); ctx.rect(-200, st.groundY - st.scale * H * 0.84, W + 400, H);
          ctx.clip();
          drawCharacter(def, { ...st, joints: prevJoints, prevJoints: null, speaking: false, emotion: null }, charT - 1 / FPS);
          ctx.restore();
        }
      }
      drawCharacter(def, st, charT);
    });

    for (const prop of hasImage ? [] : shot.props || []) if (prop.front) drawProp(prop, t, p);
    drawFX(shot.fx, t, shot);
    ctx.restore();

    drawGrade(t);
    // vignette (profile strength)
    const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, H * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, `rgba(10,6,4,${PROF.vignette})`);
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
    drawTransition(shot, t);

    drawHook(t);
    drawTitleCard(t);
    // Hindi subtitle in central safe zone (0.62–0.78H), synced to dialogue
    if (dlg && t >= dlg.start && t <= dlg.end && !(cfg.endCard && t >= cfg.endCard.start)) {
      drawKaraoke(dlg, t);
    }
    drawEndCard(t);
  }

  const state = { t: 0 };
  const tl = gsap.timeline({ paused: true });
  tl.to(state, { t: DURATION, duration: DURATION, ease: 'none', onUpdate: () => renderAt(state.t) });
  window.__timelines = window.__timelines || {};
  window.__timelines['main'] = tl;
  window.__renderAt = renderAt;
  renderAt(0);
  return { renderAt, fps: FPS, frameCount: Math.round(DURATION * FPS), POSE_LIBRARY, sampleKeys, visemeAt, characterJoints, cycleJoints, cycleParams };
}
