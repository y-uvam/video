#!/usr/bin/env node
/**
 * render_canvas.mjs — deterministic MP4 render fallback (no Chrome needed).
 *
 * Pipes cartoon_engine.js frames (@napi-rs/canvas) into ffmpeg H.264 + AAC.
 * This is the reliable renderer used by scripts/make_episode.py when
 * HyperFrames/Chrome is unavailable. Same engine + episode.json as the
 * HyperFrames preview, so what you preview is what renders.
 *
 * Usage:
 *   node scripts/render_canvas.mjs --episode animations/<ep>/episode.json \
 *     --audio animations/<ep>/soundtrack.wav --out export/<ep>.mp4 [--fps 30] [--crf 20]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const episodePath = path.resolve(args.episode || '');
const outPath = path.resolve(args.out || 'export/episode.mp4');
const audioPath = args.audio ? path.resolve(args.audio) : null;
const fps = parseInt(args.fps || '0', 10) || null; // null -> episode.json fps (default 30)
const crf = args.crf || '20';
if (!args.episode || !fs.existsSync(episodePath)) {
  console.error('ERROR: --episode <episode.json> is required and must exist.');
  console.error('Next step: ./scripts/new_episode.sh <name> [kids|mythology|dark-reel], edit episode.json, re-run.');
  process.exit(2);
}

let canvasMod;
try {
  canvasMod = await import('@napi-rs/canvas');
} catch {
  console.error('ERROR: @napi-rs/canvas is not installed (canvas render fallback unavailable).');
  console.error('Next step: run ./setup.sh  (or: npm install) in the repo root, then re-run.');
  process.exit(2);
}
const { createCanvas, GlobalFonts } = canvasMod;

// Devanagari + Latin fonts: search common Linux/macOS locations, fail loudly.
const FONT_CANDIDATES = [
  ['/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf', 'Noto Sans Devanagari'],
  ['/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf', 'Noto Sans Devanagari'],
  ['/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 'Noto Sans'],
  ['/Library/Fonts/NotoSansDevanagari-Bold.ttf', 'Noto Sans Devanagari'],
  [path.join(process.env.HOME || '', 'Library/Fonts/NotoSansDevanagari-Bold.ttf'), 'Noto Sans Devanagari'],
];
let devanagari = false;
for (const [p, family] of FONT_CANDIDATES) {
  if (fs.existsSync(p)) { GlobalFonts.registerFromPath(p, family); if (family.includes('Devanagari')) devanagari = true; }
}
if (!devanagari) {
  console.error('WARNING: Noto Sans Devanagari font not found — Hindi subtitles may render as boxes.');
  console.error('Next step: install it (macOS: brew install --cask font-noto-sans-devanagari; Ubuntu: sudo apt install fonts-noto-core).');
}

const cfg = JSON.parse(fs.readFileSync(episodePath, 'utf8'));
// Route B: preload shot keyframe images (paths relative to episode folder).
const epDir = path.dirname(episodePath);
const shotImages = [...new Set((cfg.shots || []).map((s) => s.image).filter(Boolean))];
if (shotImages.length) {
  const { loadImage } = canvasMod;
  globalThis.__episodeImages = {};
  for (const rel of shotImages) {
    const p = path.join(epDir, rel);
    if (!fs.existsSync(p)) {
      console.error(`ERROR: shot image missing: ${p}`);
      console.error('Next step: generate/copy the keyframe into the episode assets/ folder, then re-run.');
      process.exit(2);
    }
    globalThis.__episodeImages[rel] = await loadImage(p);
  }
  console.log(`  loaded ${shotImages.length} keyframe image(s) (Route B)`);
}
const canvas = createCanvas(cfg.width || 1080, cfg.height || 1920);
globalThis.document = { getElementById: () => canvas };
globalThis.window = {};
globalThis.gsap = { timeline: () => ({ to() { return this; } }) };
const enginePath = path.join(ROOT, 'animations/cartoon-common/cartoon_engine.js');
const { mountCartoon } = await import(pathToFileURL(enginePath).href);
const { renderAt } = mountCartoon(cfg);

const FPS = fps || cfg.fps || 30;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const total = Math.round(cfg.duration * FPS);
const ffArgs = ['-y', '-v', 'error',
  '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${cfg.width}x${cfg.height}`, '-r', String(FPS), '-i', '-'];
if (audioPath && fs.existsSync(audioPath)) ffArgs.push('-i', audioPath);
else ffArgs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
ffArgs.push('-c:v', 'libx264', '-preset', 'medium', '-crf', crf, '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-t', String(cfg.duration), '-movflags', '+faststart', outPath);
const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exited ' + c)))));
for (let i = 0; i < total; i++) {
  renderAt(i / FPS);
  if (!ff.stdin.write(canvas.data())) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 150 === 0) console.log(`  frame ${i}/${total}`);
}
ff.stdin.end();
await done;
console.log(`rendered ${outPath} (${total} frames @ ${FPS}fps, ${cfg.width}x${cfg.height})`);
