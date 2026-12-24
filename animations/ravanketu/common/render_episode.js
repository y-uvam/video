/**
 * Shared 9:16 vertical (1080x1920) HyperFrames motion-comic renderer for all 5 Ravanketu episodes.
 * Reads window.EPISODE_CONFIG defined per episode and renders deterministic frames with:
 *   - Ornate mythological PART N title card
 *   - Smooth Ken Burns cinematic camera pushes/pans/zooms + impact shake
 *   - Crisp golden cross-dissolves between painted 2D artworks
 *   - Live procedural 2D VFX overlays (embers, purple aura, golden aura, lightning, rain, sparks, chakra halo)
 *   - Cliffhanger tease / finale glow hold
 */
export function mountEpisode(cfg) {
  const W = 1080;
  const H = 1920;
  const DURATION = cfg.duration;

  const canvas = document.getElementById('scene-canvas');
  const ctx = canvas.getContext('2d');

  // Pre-load all shot images synchronously before registering timeline
  const images = cfg.shots.map((sh) => {
    const img = new Image();
    img.src = sh.src;
    return img;
  });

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
  const rng = mulberry32(cfg.seed || 777);
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };

  // Pre-generated particle pools for live VFX
  const PARTICLES = Array.from({ length: 85 }, () => ({
    x0: rng() * W,
    y0: rng() * H,
    speed: 48 + rng() * 140,
    r: 2.2 + rng() * 5.2,
    drift: (rng() - 0.5) * 45,
    phase: rng() * Math.PI * 2,
  }));

  const RAIN = Array.from({ length: 170 }, () => ({
    x0: rng() * (W + 400) - 200,
    y0: rng() * H,
    len: 38 + rng() * 68,
    speed: 1400 + rng() * 750,
    alpha: 0.16 + rng() * 0.34,
  }));

  function drawCoverImage(img, scale, panX, panY, alpha) {
    if (!img.complete || img.naturalWidth === 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const coverScale = Math.max(W / iw, H / ih) * scale;
    const dw = iw * coverScale;
    const dh = ih * coverScale;
    const dx = (W - dw) * 0.5 + panX;
    const dy = (H - dh) * 0.5 + panY;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function drawFX(fx, t, localP, alpha) {
    if (!fx || alpha <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = alpha;

    if (fx === 'purple_aura' || fx === 'golden_aura' || fx === 'embers' || fx === 'fire') {
      ctx.globalCompositeOperation = 'lighter';
      const isPurple = fx === 'purple_aura';
      const isGold = fx === 'golden_aura';
      for (const p of PARTICLES) {
        const y = H - ((p.y0 + t * p.speed) % (H + 120));
        const x = (p.x0 + Math.sin(t * 1.8 + p.phase) * 32 + p.drift * 0.4 + W) % W;
        const fade = Math.sin(clamp01((H - y) / H) * Math.PI);
        if (isPurple) {
          ctx.fillStyle = `rgba(195, 95, 255, ${fade * 0.55})`;
        } else if (isGold) {
          ctx.fillStyle = `rgba(255, 222, 115, ${fade * 0.62})`;
        } else {
          ctx.fillStyle = p.phase > 3 ? `rgba(255, 130, 35, ${fade * 0.72})` : `rgba(255, 215, 95, ${fade * 0.65})`;
        }
        ctx.beginPath();
        ctx.arc(x, y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle ambient radial pulse glow
      const g = ctx.createRadialGradient(W * 0.5, H * 0.48, 60, W * 0.5, H * 0.48, 560);
      const pulse = 0.78 + 0.22 * Math.sin(t * 3.1);
      if (isPurple) {
        g.addColorStop(0, `rgba(165, 50, 255, ${0.14 * pulse})`);
      } else if (isGold) {
        g.addColorStop(0, `rgba(255, 200, 75, ${0.18 * pulse})`);
      } else {
        g.addColorStop(0, `rgba(255, 110, 25, ${0.13 * pulse})`);
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    if (fx === 'rain_storm') {
      ctx.strokeStyle = 'rgba(185, 222, 255, 0.36)';
      ctx.lineWidth = 2.0;
      for (const r of RAIN) {
        const x = ((r.x0 - t * r.speed * 0.22) % (W + 400) + (W + 400)) % (W + 400) - 200;
        const y = (r.y0 + t * r.speed) % (H + 100) - 50;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - r.len * 0.22, y + r.len);
        ctx.stroke();
      }
      // Occasional dramatic lightning flicker
      const lt = (t * 0.65) % 3.2;
      if (lt > 0 && lt < 0.14) {
        ctx.fillStyle = `rgba(205, 232, 255, ${0.28 * (1 - lt / 0.14)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    if (fx === 'divine_blue' || fx === 'sparkles') {
      ctx.globalCompositeOperation = 'lighter';
      for (const p of PARTICLES) {
        const y = (p.y0 - t * (p.speed * 0.42) + H) % H;
        const x = (p.x0 + Math.sin(t * 1.4 + p.phase) * 24 + W) % W;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.5 + p.phase));
        ctx.fillStyle =
          fx === 'divine_blue'
            ? `rgba(145, 220, 255, ${tw * 0.55})`
            : `rgba(255, 236, 160, ${tw * 0.52})`;
        ctx.beginPath();
        ctx.arc(x, y, p.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (fx === 'chakra_spin') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(W * 0.5, H * 0.42);
      ctx.rotate(t * 4.2);
      const cg = ctx.createRadialGradient(0, 0, 15, 0, 0, 290);
      cg.addColorStop(0, 'rgba(255, 245, 195, 0.35)');
      cg.addColorStop(0.45, 'rgba(255, 195, 55, 0.22)');
      cg.addColorStop(1, 'rgba(255, 140, 20, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, 290, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawTitleCard(t) {
    const endT = cfg.titleDuration || 3.4;
    if (t > endT) return;
    const fadeIn = smoothstep(0.0, 0.45, t);
    const fadeOut = 1 - smoothstep(endT - 0.85, endT, t);
    const a = fadeIn * fadeOut;
    if (a <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = a;

    // Subtle dark-gold top/center backdrop for crisp readability
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(6, 3, 12, 0.52)');
    bg.addColorStop(0.4, 'rgba(8, 4, 16, 0.72)');
    bg.addColorStop(0.65, 'rgba(8, 4, 16, 0.55)');
    bg.addColorStop(1, 'rgba(6, 3, 12, 0.38)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Ornate golden horizontal dividers
    const lineW = 360 * smoothstep(0.15, 0.9, t);
    ctx.strokeStyle = '#e5b95c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - lineW, H * 0.415);
    ctx.lineTo(W * 0.5 + lineW, H * 0.415);
    ctx.moveTo(W * 0.5 - lineW, H * 0.555);
    ctx.lineTo(W * 0.5 + lineW, H * 0.555);
    ctx.stroke();

    // Series eyebrow
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2d080';
    ctx.font = '600 30px Georgia, serif';
    ctx.fillText('RAVANKETU • THE DEMON KING', W * 0.5, H * 0.375);

    // PART N giant glowing gold title
    ctx.shadowColor = 'rgba(255, 168, 36, 0.85)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#ffe59c';
    ctx.font = 'bold 92px Georgia, serif';
    ctx.fillText(cfg.partLabel, W * 0.5, H * 0.46);

    // Subtitle
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 44px Georgia, serif';
    ctx.fillText(cfg.title, W * 0.5, H * 0.52);

    ctx.restore();
  }

  // Hindi subtitles + hook text, central safe zone only (0.62–0.78H):
  // clear of the phone notch (top) and Instagram profile/caption UI (bottom).
  function wrapLines(text, maxWidth, font) {
    ctx.font = font;
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  function drawSafeText(text, cy, font, fill) {
    const lines = wrapLines(text, W * 0.86, font).slice(0, 2);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lh = parseInt(font.match(/(\d+)px/)[1], 10) * 1.22;
    const blockH = lines.length * lh;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.fillStyle = 'rgba(10,6,10,0.62)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - widest / 2 - 32, cy - blockH / 2 - 18, widest + 64, blockH + 36, 24);
    ctx.fill();
    lines.forEach((l, i) => {
      const y = cy - blockH / 2 + lh * (i + 0.5);
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(16,8,4,0.92)';
      ctx.strokeText(l, W / 2, y);
      ctx.fillStyle = fill;
      ctx.fillText(l, W / 2, y);
    });
  }
  function drawHook(t) {
    const hook = cfg.hook;
    if (!hook) return;
    const text = typeof hook === 'string' ? hook : hook.text;
    const start = typeof hook === 'string' ? 0 : hook.start ?? 0;
    const end = typeof hook === 'string' ? 2.2 : hook.end ?? 2.2;
    if (t < start || t > end) return;
    const a = smoothstep(start, start + 0.25, t) * (1 - smoothstep(end - 0.35, end, t));
    ctx.save();
    ctx.globalAlpha = a;
    drawSafeText(text, H * 0.3, '800 62px "Noto Sans Devanagari", sans-serif', '#ffe9a8');
    ctx.restore();
  }
  function drawSubtitles(t) {
    // cfg.subtitles or cfg.timing.lines: [{start, end, text}]. Long narration
    // lines are chunked (~7 words) and shown sequentially inside their window.
    const subs = cfg.subtitles || cfg.timing?.lines || [];
    const sub = subs.find((s) => t >= s.start && t <= s.end);
    if (!sub) return;
    if (t >= DURATION - 2.6 && cfg.endLabel) return; // end card owns the safe zone
    const words = String(sub.text).split(/\s+/);
    const chunkSize = 7;
    const chunks = [];
    for (let i = 0; i < words.length; i += chunkSize) chunks.push(words.slice(i, i + chunkSize).join(' '));
    const p = clamp01((t - sub.start) / Math.max(0.1, sub.end - sub.start));
    const chunk = chunks[Math.min(chunks.length - 1, Math.floor(p * chunks.length))];
    drawSafeText(chunk, H * 0.7, '700 52px "Noto Sans Devanagari", sans-serif', '#ffffff');
  }

  function drawEndCard(t) {
    if (!cfg.endLabel) return;
    const startT = DURATION - 2.6;
    if (t < startT) return;
    const a = smoothstep(startT, startT + 0.8, t);
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(0, H * 0.55, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.55, 'rgba(8,4,14,0.62)');
    g.addColorStop(1, 'rgba(4,2,8,0.88)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);

    // Safe zone: centred at 0.72H, above Instagram profile/caption UI.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 165, 32, 0.85)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffe290';
    ctx.font = 'bold 46px "Noto Sans Devanagari", Georgia, serif';
    ctx.fillText(cfg.endLabel, W * 0.5, H * 0.72);
    ctx.restore();
  }

  function renderAt(t) {
    ctx.fillStyle = '#050308';
    ctx.fillRect(0, 0, W, H);

    const xfade = 0.75; // smooth golden cinematic cross-dissolve between shots!

    for (let i = 0; i < cfg.shots.length; i++) {
      const sh = cfg.shots[i];
      const inStart = sh.start - (i === 0 ? 0 : xfade * 0.5);
      const outEnd = sh.end + (i === cfg.shots.length - 1 ? 0 : xfade * 0.5);
      if (t < inStart || t > outEnd) continue;

      let alpha = 1;
      if (i > 0 && t < sh.start + xfade * 0.5) {
        alpha = smoothstep(inStart, sh.start + xfade * 0.5, t);
      }
      if (i < cfg.shots.length - 1 && t > sh.end - xfade * 0.5) {
        alpha = Math.min(alpha, 1 - smoothstep(sh.end - xfade * 0.5, outEnd, t));
      }

      const localP = clamp01((t - sh.start) / (sh.end - sh.start));
      const scale = lerp(sh.z0 ?? 1.03, sh.z1 ?? 1.14, localP);
      let panX = lerp(sh.x0 ?? 0, sh.x1 ?? 0, localP);
      let panY = lerp(sh.y0 ?? 0, sh.y1 ?? 0, localP);

      // Subtle cinematic tremor on dramatic action/shake shots
      if (sh.shake) {
        const sAmp = sh.shake * Math.sin(localP * Math.PI);
        panX += Math.sin(t * 58) * sAmp;
        panY += Math.cos(t * 72) * sAmp * 0.6;
      }

      drawCoverImage(images[i], scale, panX, panY, alpha);
      drawFX(sh.fx, t, localP, alpha);
    }

    // Subtle film vignette for luxury theatrical polish
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.25, W * 0.5, H * 0.5, H * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(4,2,8,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Subtle golden flash right at the Clip A -> Clip B seam!
    if (cfg.seamTime) {
      const dt = Math.abs(t - cfg.seamTime);
      if (dt < 0.35) {
        ctx.fillStyle = `rgba(255, 225, 145, ${(1 - dt / 0.35) * 0.38})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    drawTitleCard(t);
    drawHook(t);
    drawSubtitles(t);
    drawEndCard(t);
  }

  // Register deterministic paused GSAP timeline for HyperFrames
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

  // Ensure initial frame paints cleanly once images settle
  let loaded = 0;
  const tryPaint = () => {
    loaded++;
    if (loaded === images.length) renderAt(0);
  };
  images.forEach((im) => {
    if (im.complete) tryPaint();
    else {
      im.addEventListener('load', tryPaint);
      im.addEventListener('error', tryPaint);
    }
  });
  renderAt(0);
}
