// smoothness.mjs — measure joint-motion smoothness of an episode by sampling
// the engine's own pose evaluation (characterJoints) at a fixed rate.
// Reports angular velocity / acceleration / JERK (rad/s, rad/s^2, rad/s^3):
// lower jerk = smoother flow (fewer direction snaps at key poses).
// Usage: node scripts/smoothness.mjs animations/<ep>/episode.json [--hz 24]
//        [--engine path/to/cartoon_engine.js] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const epPath = args.find((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const hz = parseFloat(opt('hz', '24'));
const asJson = args.includes('--json');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const enginePath = opt('engine', path.join(ROOT, 'animations/cartoon-common/cartoon_engine.js'));
const cfg = JSON.parse(fs.readFileSync(epPath, 'utf8'));

// Stub canvas: engine only needs a 2d context that swallows draw calls.
const grad = { addColorStop() {} };
const ctx = new Proxy({}, {
  get: (o, k) => {
    if (k === 'measureText') return () => ({ width: 120 });
    if (typeof k === 'string' && k.startsWith('create')) return () => grad;
    return () => undefined;
  },
  set: () => true,
});
globalThis.document = { getElementById: () => ({ getContext: () => ctx, width: cfg.width, height: cfg.height }) };
globalThis.window = {};
globalThis.gsap = { timeline: () => ({ to() { return this; } }) };
const { mountCartoon } = await import(pathToFileURL(path.resolve(enginePath)).href);
const eng = mountCartoon(cfg);

const flat = (J) => {
  if (!J) return null;
  const out = [];
  for (const k of Object.keys(J).sort()) {
    if (Array.isArray(J[k])) out.push(J[k][0], J[k][1]); else out.push(J[k]);
  }
  return out;
};
const stats = (arr) => {
  if (!arr.length) return { mean: 0, p95: 0, max: 0 };
  const s = [...arr].sort((a, b) => a - b);
  return {
    mean: arr.reduce((a, b) => a + b, 0) / arr.length,
    p95: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))],
    max: s[s.length - 1],
  };
};

const dt = 1 / hz;
const vel = [], acc = [], jerk = [];
const perChar = {};
for (const shot of cfg.shots || []) {
  for (const c of shot.characters || []) {
    const speaking = shot.dialogue && shot.dialogue.speaker === c.id;
    const rows = [];
    const env = {
      groundSpeed: Math.abs(((c.x1 ?? c.x0) - c.x0) * (cfg.width || 1080)) / Math.max(0.1, shot.end - shot.start),
      heightPx: (c.scale ?? 0.48) * (cfg.height || 1920),
    };
    for (let t = shot.start; t <= shot.end + 1e-9; t += dt) {
      const J = eng.characterJoints(c, t - shot.start, t, speaking, env);
      const f = flat(J);
      if (f) rows.push(f);
    }
    const cv = [], ca = [], cj = [];
    for (let i = 1; i < rows.length; i++) {
      for (let j = 0; j < rows[i].length; j++) {
        const v = (rows[i][j] - rows[i - 1][j]) / dt;
        cv.push(Math.abs(v));
        if (i >= 2) {
          const vPrev = (rows[i - 1][j] - rows[i - 2][j]) / dt;
          ca.push(Math.abs((v - vPrev) / dt));
          if (i >= 3) {
            const vPrev2 = (rows[i - 2][j] - rows[i - 3][j]) / dt;
            cj.push(Math.abs(((v - vPrev) / dt - (vPrev - vPrev2) / dt) / dt));
          }
        }
      }
    }
    vel.push(...cv); acc.push(...ca); jerk.push(...cj);
    const key = `${shot.id}/${c.id}`;
    perChar[key] = { jerkMean: +stats(cj).mean.toFixed(2), jerkP95: +stats(cj).p95.toFixed(2) };
  }
}
// Foot-slide design check: root ground speed vs stride-implied ground speed.
const foot = [];
for (const shot of cfg.shots || []) {
  for (const c of shot.characters || []) {
    if (!c.cycle || !['walk', 'run'].includes(c.cycle.name)) continue;
    const dur = shot.end - shot.start;
    const rootSpeed = Math.abs(((c.x1 ?? c.x0) - c.x0) * (cfg.width || 1080)) / dur;
    const hgt = (c.scale ?? 0.48) * (cfg.height || 1920);
    const legLen = hgt * 0.46;
    let omega, swing;
    if (eng.cycleParams) {
      const cp = eng.cycleParams(c.cycle, rootSpeed, hgt);
      omega = cp.omega; swing = cp.swing;
    } else { // legacy constants
      omega = (c.cycle.name === 'run' ? 11 : 7.6) * (c.cycle.speed ?? 1);
      swing = c.cycle.name === 'run' ? 0.95 : 0.62;
    }
    const strideAmp = legLen * Math.sin(swing); // foot travel amplitude px
    const implied = (2 / Math.PI) * omega * strideAmp; // avg stance foot speed
    foot.push({
      shot: shot.id, char: c.id, cycle: c.cycle.name,
      rootSpeedPxS: Math.round(rootSpeed), impliedFootSpeedPxS: Math.round(implied),
      slideRatio: +(implied / Math.max(1, rootSpeed)).toFixed(2),
      omega: +omega.toFixed(2), swing: +swing.toFixed(2),
    });
  }
}
const result = {
  episode: cfg.id, renderFps: cfg.fps || 30, duration: cfg.duration,
  frames: Math.round(cfg.duration * (cfg.fps || 30)), sampleHz: hz,
  jointVelocityRadS: stats(vel), jointAccelRadS2: stats(acc), jointJerkRadS3: stats(jerk),
  perCharacter: perChar, footSlide: foot,
};
for (const k of ['jointVelocityRadS', 'jointAccelRadS2', 'jointJerkRadS3'])
  for (const m of ['mean', 'p95', 'max']) result[k][m] = +result[k][m].toFixed(2);
if (asJson) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`${result.episode}: ${result.duration}s @ ${result.renderFps}fps = ${result.frames} frames (sampled ${hz}Hz)`);
  console.log(`  joint velocity  mean ${result.jointVelocityRadS.mean}  p95 ${result.jointVelocityRadS.p95} rad/s`);
  console.log(`  joint accel     mean ${result.jointAccelRadS2.mean}  p95 ${result.jointAccelRadS2.p95} rad/s^2`);
  console.log(`  joint JERK      mean ${result.jointJerkRadS3.mean}  p95 ${result.jointJerkRadS3.p95}  max ${result.jointJerkRadS3.max} rad/s^3  (lower = smoother)`);
  for (const f of foot) console.log(`  foot ${f.shot}/${f.char} ${f.cycle}: root ${f.rootSpeedPxS}px/s vs stride-implied ${f.impliedFootSpeedPxS}px/s (slide ratio ${f.slideRatio}, omega ${f.omega}, swing ${f.swing})`);
}
