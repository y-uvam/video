/**
 * Canonical 2D Cel-Shaded Character Rig: KAALVAKRA
 * Reuse this exact module across all future Kaalvakra clips for 100% consistent design.
 * Origin (x, y) is the bottom center of his crossed lotus base resting on the ground/altar.
 */
export const KAALVAKRA_PALETTE = {
  ink: '#120908',
  skin: '#5b3320',
  skinShadow: '#3a1e12',
  skinHighlight: '#7d4a30',
  hair: '#141016',
  hairDeep: '#09070a',
  hairSheen: '#322d40',
  armourDark: '#1d1317',
  armourDeep: '#10090c',
  armourRed: '#701318',
  armourRedDeep: '#440a0e',
  armourRedLight: '#a62328',
  bronze: '#b68436',
  bronzeDeep: '#6b4918',
  bronzeLight: '#e3bb68',
  cloth: '#4d0e14',
  clothDeep: '#2c070b',
  eyeCore: '#ffb8b8',
  eyeRed: '#ff1f1f',
};

function strokeInk(ctx, lw = 3.2) {
  ctx.strokeStyle = KAALVAKRA_PALETTE.ink;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawFlowingHairBack(ctx, t, wind, rainWet, auraGlow) {
  const P = KAALVAKRA_PALETTE;
  const gust = wind * 1.0;
  const rainDrop = rainWet * 28;
  const lift = auraGlow * -34;

  // Multi-layered flowing hair silhouette behind shoulders & back
  const locks = [
    { x0: -32, y0: -286, w: 34, len: 215, phase: 0.0, amp: 14 },
    { x0: -18, y0: -298, w: 38, len: 242, phase: 1.1, amp: 18 },
    { x0: 0,   y0: -302, w: 42, len: 256, phase: 2.3, amp: 16 },
    { x0: 18,  y0: -298, w: 36, len: 238, phase: 3.4, amp: 19 },
    { x0: 32,  y0: -286, w: 32, len: 205, phase: 4.5, amp: 14 },
  ];

  for (const lk of locks) {
    const wave1 = Math.sin(t * (2.6 + Math.abs(gust) * 4.5) + lk.phase) * (lk.amp * (0.45 + Math.abs(gust) * 1.25));
    const wave2 = Math.cos(t * (3.4 + Math.abs(gust) * 5.2) + lk.phase * 1.3) * (lk.amp * (0.35 + Math.abs(gust) * 1.1));
    const pushX = gust * 112 + wave1;
    const tipX = lk.x0 + gust * 178 + wave2;
    const tipY = lk.y0 + lk.len + rainDrop + lift - Math.abs(gust) * 34;

    ctx.beginPath();
    ctx.moveTo(lk.x0 - lk.w * 0.5, lk.y0);
    ctx.bezierCurveTo(
      lk.x0 - lk.w * 0.6 + pushX * 0.4,
      lk.y0 + lk.len * 0.35 + lift * 0.3,
      lk.x0 - lk.w * 0.4 + pushX * 0.85,
      lk.y0 + lk.len * 0.72 + rainDrop * 0.6 + lift * 0.7,
      tipX,
      tipY
    );
    ctx.bezierCurveTo(
      lk.x0 + lk.w * 0.5 + pushX * 0.92,
      lk.y0 + lk.len * 0.68 + rainDrop * 0.6 + lift * 0.7,
      lk.x0 + lk.w * 0.65 + pushX * 0.45,
      lk.y0 + lk.len * 0.32 + lift * 0.3,
      lk.x0 + lk.w * 0.5,
      lk.y0
    );
    ctx.closePath();

    ctx.fillStyle = lk.phase > 2 && lk.phase < 4 ? P.hairDeep : P.hair;
    ctx.fill();
    strokeInk(ctx, 2.8);

    // Subtle crisp 2D sheen streak inside hair lock
    ctx.beginPath();
    ctx.moveTo(lk.x0 + 4, lk.y0 + 18);
    ctx.quadraticCurveTo(
      lk.x0 + pushX * 0.52,
      lk.y0 + lk.len * 0.42 + lift * 0.4,
      lk.x0 + pushX * 0.95,
      lk.y0 + lk.len * 0.72 + lift * 0.65
    );
    ctx.strokeStyle = auraGlow > 0.2 ? 'rgba(255, 200, 110, 0.35)' : 'rgba(110, 115, 145, 0.28)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }
}

function drawPauldron(ctx, side, rimColor, rimAlpha) {
  // side = -1 (viewer left) or +1 (viewer right)
  const P = KAALVAKRA_PALETTE;
  ctx.save();
  ctx.scale(side, 1);

  // Curved forged shoulder horn anchored cleanly onto outer pauldron ridge
  ctx.beginPath();
  ctx.moveTo(86, -214);
  ctx.quadraticCurveTo(116, -228, 134, -248);
  ctx.quadraticCurveTo(120, -210, 106, -184);
  ctx.closePath();
  ctx.fillStyle = P.armourDeep;
  ctx.fill();
  strokeInk(ctx, 3.0);

  // Upper outer dark-red plate
  ctx.beginPath();
  ctx.moveTo(42, -238);
  ctx.quadraticCurveTo(88, -246, 112, -206);
  ctx.quadraticCurveTo(118, -182, 108, -158);
  ctx.lineTo(66, -166);
  ctx.quadraticCurveTo(50, -196, 42, -238);
  ctx.closePath();
  ctx.fillStyle = P.armourRed;
  ctx.fill();
  strokeInk(ctx, 3.4);

  // Stepped cel-shadow lower band
  ctx.beginPath();
  ctx.moveTo(48, -208);
  ctx.quadraticCurveTo(86, -214, 112, -184);
  ctx.lineTo(108, -158);
  ctx.lineTo(66, -166);
  ctx.closePath();
  ctx.fillStyle = P.armourRedDeep;
  ctx.fill();

  // Inner overlapping obsidian plate
  ctx.beginPath();
  ctx.moveTo(44, -238);
  ctx.quadraticCurveTo(78, -236, 98, -206);
  ctx.lineTo(74, -196);
  ctx.quadraticCurveTo(54, -210, 44, -238);
  ctx.closePath();
  ctx.fillStyle = P.armourDark;
  ctx.fill();
  strokeInk(ctx, 2.8);

  // Tarnished bronze edge trim
  ctx.beginPath();
  ctx.moveTo(44, -238);
  ctx.quadraticCurveTo(86, -244, 110, -206);
  ctx.strokeStyle = P.bronze;
  ctx.lineWidth = 4.6;
  ctx.stroke();

  // Decorative bronze rivet
  ctx.beginPath();
  ctx.arc(82, -188, 5, 0, Math.PI * 2);
  ctx.fillStyle = P.bronzeLight;
  ctx.fill();
  strokeInk(ctx, 1.8);

  // Environmental rim highlight on upper ridge
  if (rimAlpha > 0.02) {
    ctx.beginPath();
    ctx.moveTo(46, -239);
    ctx.quadraticCurveTo(86, -247, 111, -210);
    ctx.strokeStyle = rimColor;
    ctx.globalAlpha = rimAlpha * 0.85;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

export function drawKaalvakra(ctx, opts = {}) {
  const {
    x = 0,
    y = 0,
    scale = 1,
    t = 0,
    wind = 0,
    rainWet = 0,
    auraGlow = 0,
    rimColor = '#ffd28a',
    rimAlpha = 0.35,
    eyeGlow = 1.0,
    lightningFlash = 0,
  } = opts;

  const P = KAALVAKRA_PALETTE;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ground contact shadow directly under crossed lotus posture
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 6, 152, 24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.fill();
  ctx.restore();

  // ============================================================
  // 1. LONG FLOWING BLACK HAIR (back layer, moves vividly in wind/rain/aura)
  // ============================================================
  drawFlowingHairBack(ctx, t, wind, rainWet, auraGlow);

  // ============================================================
  // 2. LOWER BODY — Crossed Lotus Legs (Padmasana) + Crimson Wrap
  // ============================================================
  // Back thigh/knees base silhouette
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    // Muscular bare knee & lower shin fold
    ctx.beginPath();
    ctx.moveTo(30, -86);
    ctx.quadraticCurveTo(106, -94, 134, -44);
    ctx.quadraticCurveTo(138, -8, 102, 2);
    ctx.quadraticCurveTo(42, 12, -16, 4);
    ctx.lineTo(-10, -56);
    ctx.closePath();
    ctx.fillStyle = P.skin;
    ctx.fill();
    strokeInk(ctx, 3.6);

    // Cel-shade muscle plane underneath thigh
    ctx.beginPath();
    ctx.moveTo(22, -24);
    ctx.quadraticCurveTo(96, -24, 132, -32);
    ctx.quadraticCurveTo(132, -4, 98, 2);
    ctx.quadraticCurveTo(40, 12, -16, 4);
    ctx.closePath();
    ctx.fillStyle = P.skinShadow;
    ctx.fill();

    // Foot tucked inward near center
    ctx.beginPath();
    ctx.ellipse(26, -12, 22, 11, -0.22, 0, Math.PI * 2);
    ctx.fillStyle = P.skinShadow;
    ctx.fill();
    strokeInk(ctx, 2.4);

    // Armored shin/knee greave accent band
    ctx.beginPath();
    ctx.moveTo(96, -54);
    ctx.quadraticCurveTo(124, -44, 118, -14);
    ctx.lineTo(102, -10);
    ctx.quadraticCurveTo(104, -36, 86, -46);
    ctx.closePath();
    ctx.fillStyle = P.armourDark;
    ctx.fill();
    strokeInk(ctx, 2.6);

    ctx.restore();
  }

  // Flowing deep crimson dhoti/armored waist drape overlapping center
  ctx.beginPath();
  ctx.moveTo(-66, -92);
  ctx.quadraticCurveTo(0, -100, 66, -92);
  ctx.lineTo(86, -22);
  ctx.quadraticCurveTo(38, -2, 0, 2);
  ctx.quadraticCurveTo(-38, -2, -86, -22);
  ctx.closePath();
  ctx.fillStyle = P.cloth;
  ctx.fill();
  strokeInk(ctx, 3.4);

  // Drape center fold shadow
  ctx.beginPath();
  ctx.moveTo(-18, -88);
  ctx.lineTo(18, -88);
  ctx.lineTo(30, -2);
  ctx.lineTo(-30, -2);
  ctx.closePath();
  ctx.fillStyle = P.clothDeep;
  ctx.fill();

  // Center armored crimson loin tasset with bronze border
  ctx.beginPath();
  ctx.moveTo(-26, -92);
  ctx.lineTo(26, -92);
  ctx.lineTo(20, -20);
  ctx.lineTo(0, -4);
  ctx.lineTo(-20, -20);
  ctx.closePath();
  ctx.fillStyle = P.armourRed;
  ctx.fill();
  strokeInk(ctx, 3.0);

  ctx.beginPath();
  ctx.moveTo(-22, -88);
  ctx.lineTo(0, -12);
  ctx.lineTo(22, -88);
  ctx.strokeStyle = P.bronze;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Heavy waist belt
  ctx.beginPath();
  ctx.roundRect(-62, -106, 124, 24, 8);
  ctx.fillStyle = P.armourDark;
  ctx.fill();
  strokeInk(ctx, 3.4);

  // Bronze circular center belt buckle medallion
  ctx.beginPath();
  ctx.arc(0, -94, 15, 0, Math.PI * 2);
  ctx.fillStyle = P.bronze;
  ctx.fill();
  strokeInk(ctx, 2.8);
  ctx.beginPath();
  ctx.arc(0, -94, 7, 0, Math.PI * 2);
  ctx.fillStyle = P.armourRedLight;
  ctx.fill();

  // ============================================================
  // 3. MUSCULAR ARMS (completely still in Dhyana / Chin mudra on knees!)
  // ============================================================
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    // Muscular dark-brown bicep + tricep descending powerfully
    ctx.beginPath();
    ctx.moveTo(68, -214);
    ctx.quadraticCurveTo(106, -192, 108, -142);
    ctx.lineTo(126, -86);
    ctx.lineTo(94, -76);
    ctx.lineTo(74, -138);
    ctx.quadraticCurveTo(64, -172, 54, -200);
    ctx.closePath();
    ctx.fillStyle = P.skin;
    ctx.fill();
    strokeInk(ctx, 3.5);

    // Stepped shadow along inner arm
    ctx.beginPath();
    ctx.moveTo(58, -196);
    ctx.quadraticCurveTo(78, -162, 86, -110);
    ctx.lineTo(94, -76);
    ctx.lineTo(74, -138);
    ctx.quadraticCurveTo(64, -172, 54, -200);
    ctx.closePath();
    ctx.fillStyle = P.skinShadow;
    ctx.fill();

    // Warm rim highlight on outer bicep
    if (rimAlpha > 0.02) {
      ctx.beginPath();
      ctx.moveTo(103, -184);
      ctx.quadraticCurveTo(110, -152, 108, -132);
      ctx.strokeStyle = rimColor;
      ctx.globalAlpha = rimAlpha * 0.7;
      ctx.lineWidth = 4.0;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Heavy dark red-black forearm bracer (gauntlet)
    ctx.beginPath();
    ctx.moveTo(124, -116);
    ctx.lineTo(132, -68);
    ctx.lineTo(98, -60);
    ctx.lineTo(88, -106);
    ctx.closePath();
    ctx.fillStyle = P.armourRed;
    ctx.fill();
    strokeInk(ctx, 3.2);

    // Bronze cuff trim
    ctx.beginPath();
    ctx.moveTo(88, -106);
    ctx.lineTo(124, -116);
    ctx.strokeStyle = P.bronze;
    ctx.lineWidth = 4.0;
    ctx.stroke();

    // Calm meditating hand resting palm-up on knee
    ctx.beginPath();
    ctx.ellipse(112, -56, 20, 10, 0.14, 0, Math.PI * 2);
    ctx.fillStyle = P.skin;
    ctx.fill();
    strokeInk(ctx, 2.8);

    // Subtle curled fingers (mudra)
    ctx.beginPath();
    ctx.moveTo(124, -60);
    ctx.quadraticCurveTo(134, -52, 128, -46);
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.restore();
  }

  // ============================================================
  // 4. BROAD TORSO & DARK RED-BLACK ASURA CUIRASS
  // ============================================================
  // Strong thick muscular neck & trapezius
  ctx.beginPath();
  ctx.moveTo(-48, -238);
  ctx.quadraticCurveTo(-28, -252, -22, -272);
  ctx.lineTo(22, -272);
  ctx.quadraticCurveTo(28, -252, 48, -238);
  ctx.closePath();
  ctx.fillStyle = P.skin;
  ctx.fill();
  strokeInk(ctx, 3.4);

  // Under-chin shadow on neck
  ctx.beginPath();
  ctx.moveTo(-22, -264);
  ctx.quadraticCurveTo(0, -246, 22, -264);
  ctx.lineTo(20, -242);
  ctx.quadraticCurveTo(0, -236, -20, -242);
  ctx.closePath();
  ctx.fillStyle = P.skinShadow;
  ctx.fill();

  // Main armored chestplate V-taper silhouette
  ctx.beginPath();
  ctx.moveTo(-74, -232);
  ctx.quadraticCurveTo(0, -248, 74, -232);
  ctx.lineTo(62, -162);
  ctx.lineTo(54, -104);
  ctx.lineTo(-54, -104);
  ctx.lineTo(-62, -162);
  ctx.closePath();
  ctx.fillStyle = P.armourDark;
  ctx.fill();
  strokeInk(ctx, 3.8);

  // Deep crimson pectoral armor plates (left & right)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);

    ctx.beginPath();
    ctx.moveTo(8, -226);
    ctx.quadraticCurveTo(44, -232, 66, -218);
    ctx.lineTo(56, -172);
    ctx.quadraticCurveTo(32, -160, 8, -168);
    ctx.closePath();
    ctx.fillStyle = P.armourRed;
    ctx.fill();
    strokeInk(ctx, 2.8);

    // Lower pectoral shadow bevel
    ctx.beginPath();
    ctx.moveTo(10, -184);
    ctx.lineTo(56, -182);
    ctx.lineTo(56, -172);
    ctx.quadraticCurveTo(32, -160, 8, -168);
    ctx.closePath();
    ctx.fillStyle = P.armourRedDeep;
    ctx.fill();

    // Bronze segmented rib straps
    ctx.beginPath();
    ctx.moveTo(14, -150);
    ctx.lineTo(52, -142);
    ctx.moveTo(12, -130);
    ctx.lineTo(48, -122);
    ctx.strokeStyle = P.bronzeDeep;
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.restore();
  }

  // Central sternal vertical bronze ridge & sacred crimson core gem
  ctx.beginPath();
  ctx.moveTo(0, -234);
  ctx.lineTo(0, -108);
  ctx.strokeStyle = P.bronze;
  ctx.lineWidth = 5.0;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -212);
  ctx.lineTo(14, -196);
  ctx.lineTo(0, -178);
  ctx.lineTo(-14, -196);
  ctx.closePath();
  ctx.fillStyle = P.bronzeLight;
  ctx.fill();
  strokeInk(ctx, 2.2);

  ctx.beginPath();
  ctx.moveTo(0, -205);
  ctx.lineTo(7, -196);
  ctx.lineTo(0, -186);
  ctx.lineTo(-7, -196);
  ctx.closePath();
  ctx.fillStyle = '#c41818';
  ctx.fill();

  // Layered Pauldrons (mounted over shoulders)
  drawPauldron(ctx, -1, rimColor, rimAlpha);
  drawPauldron(ctx, 1, rimColor, rimAlpha);

  // ============================================================
  // 5. HEAD — Fierce Asura Sculpt + Glowing Red Eyes!
  // ============================================================
  // Broad strong jawline & dark-brown face
  ctx.beginPath();
  ctx.moveTo(-29, -304);
  ctx.quadraticCurveTo(-32, -278, -22, -262);
  ctx.quadraticCurveTo(0, -248, 22, -262);
  ctx.quadraticCurveTo(32, -278, 29, -304);
  ctx.quadraticCurveTo(28, -330, 0, -332);
  ctx.quadraticCurveTo(-28, -330, -29, -304);
  ctx.closePath();
  ctx.fillStyle = P.skin;
  ctx.fill();
  strokeInk(ctx, 3.6);

  // Sharp sculpted cheekbones / lower-jaw cel shadow
  ctx.beginPath();
  ctx.moveTo(-28, -286);
  ctx.quadraticCurveTo(-18, -262, 0, -254);
  ctx.quadraticCurveTo(18, -262, 28, -286);
  ctx.quadraticCurveTo(22, -262, 0, -249);
  ctx.quadraticCurveTo(-22, -262, -28, -286);
  ctx.closePath();
  ctx.fillStyle = P.skinShadow;
  ctx.fill();

  // Subtle dark ears
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 31, -294, 5, 11, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = P.skinShadow;
    ctx.fill();
    strokeInk(ctx, 2.4);
  }

  // Subtle warrior brow ridge & straight sculpted nose
  ctx.beginPath();
  ctx.moveTo(0, -300);
  ctx.lineTo(-4, -279);
  ctx.lineTo(4, -279);
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Traditional dark vermilion tilak vertical mark on forehead (pure mythological marker)
  ctx.beginPath();
  ctx.moveTo(-3.5, -319);
  ctx.lineTo(3.5, -319);
  ctx.lineTo(0, -305);
  ctx.closePath();
  ctx.fillStyle = '#b81d18';
  ctx.fill();

  // Firm closed serious lips (deep tapasya concentration)
  ctx.beginPath();
  ctx.moveTo(-11, -269);
  ctx.quadraticCurveTo(0, -266, 11, -269);
  ctx.strokeStyle = '#240f0a';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Thick fierce arched dark eyebrows
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 5, -299);
    ctx.lineTo(side * 22, -304);
    ctx.lineTo(side * 20, -298);
    ctx.lineTo(side * 6, -295);
    ctx.closePath();
    ctx.fillStyle = P.hairDeep;
    ctx.fill();
  }

  // GLOWING RED EYES (razor-crisp burning ruby eyes — keeps dark-brown face clean!)
  for (const side of [-1, 1]) {
    const ex = side * 12;
    const ey = -292;

    // Tight soft additive crimson eye halo (never washes out the nose/forehead)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hr = 11.5 * Math.min(1.35, eyeGlow);
    const eg = ctx.createRadialGradient(ex, ey, 0.5, ex, ey, hr);
    eg.addColorStop(0.0, 'rgba(255, 65, 45, 0.62)');
    eg.addColorStop(0.45, 'rgba(210, 14, 14, 0.24)');
    eg.addColorStop(1.0, 'rgba(180, 0, 0, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp eye socket shape
    ctx.beginPath();
    ctx.moveTo(ex - side * 7, ey + 1);
    ctx.quadraticCurveTo(ex, ey - 5.2, ex + side * 8, ey - 1.5);
    ctx.quadraticCurveTo(ex, ey + 3.4, ex - side * 7, ey + 1);
    ctx.closePath();
    ctx.fillStyle = P.eyeRed;
    ctx.fill();
    strokeInk(ctx, 1.8);

    // Hot crimson-white glowing pupil core
    ctx.beginPath();
    ctx.ellipse(ex, ey - 0.5, 2.8, 2.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = P.eyeCore;
    ctx.fill();
  }

  // Forehead dark black hair crown + sweeping wind-whipped organic side locks
  const bangShift = wind * 24 + Math.sin(t * 3.8) * (4 + Math.abs(wind) * 9);
  ctx.beginPath();
  ctx.moveTo(-32, -304);
  ctx.quadraticCurveTo(-36, -338, 0, -342);
  ctx.quadraticCurveTo(36, -338, 32, -304);
  ctx.quadraticCurveTo(22, -320, 10, -318);
  ctx.lineTo(2, -324);
  ctx.lineTo(-10, -318);
  ctx.quadraticCurveTo(-22, -320, -32, -304);
  ctx.closePath();
  ctx.fillStyle = P.hair;
  ctx.fill();
  strokeInk(ctx, 3.4);

  // Tapered flowing front side-locks framing jaw cleanly
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 25, -316);
    ctx.quadraticCurveTo(
      side * 38 + bangShift * 0.55,
      -286 + rainWet * 10,
      side * 30 + bangShift * 1.1,
      -250 + rainWet * 18 - auraGlow * 14
    );
    ctx.quadraticCurveTo(
      side * 24 + bangShift * 0.45,
      -280 + rainWet * 8,
      side * 19,
      -304
    );
    ctx.closePath();
    ctx.fillStyle = P.hair;
    ctx.fill();
    strokeInk(ctx, 2.2);
  }

  // Subtle rim highlight around top of head & shoulders during lightning/aura
  if (lightningFlash > 0.02) {
    ctx.save();
    ctx.globalAlpha = lightningFlash * 0.68;
    ctx.strokeStyle = '#d4eeff';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, -308, 34, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-110, -210);
    ctx.quadraticCurveTo(-72, -248, -36, -240);
    ctx.moveTo(110, -210);
    ctx.quadraticCurveTo(72, -248, 36, -240);
    ctx.stroke();
    ctx.restore();
  }

  if (auraGlow > 0.05) {
    ctx.save();
    ctx.globalAlpha = auraGlow * 0.55;
    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(0, -308, 36, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
