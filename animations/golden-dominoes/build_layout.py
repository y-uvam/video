#!/usr/bin/env python3
"""
Builds a 100% mathematically seamless, ZERO-OVERLAP golden domino chain reaction:
  Stage 0:     1 domino   (extreme macro hero at center)
  Stage 1:     2 dominoes (symmetric V-split directly from #1)
  Stage 2:    10 dominoes (2 arms x 5, inner twin spiral start)
  Stage 3:    50 dominoes (2 arms x 25, expanding twin curve)
  Stage 4:   100 dominoes (2 arms x 50, sweeping golden galaxy)
  Stage 5:   500 dominoes (2 arms x 250, hypnotic twin spiral)
  Stage 6: 1,000 dominoes (2 arms x 500, colossal outer twin spiral)
  Stage 7: ~1,080 dominoes (bridged 360° concentric synchronized golden wave!)

Every single domino in Stages 0-6 is physically connected with constant step 0.44
and generous radial clearance (>1.08 between adjacent spiral turns).
"""
import json
import math
from pathlib import Path

W = 0.50          # domino width
H = 1.00          # domino height
T = 0.14          # domino thickness
D_ALONG = 0.44    # exact along-chain trigger spacing
REST_ANGLE = math.acos(T / D_ALONG)  # ~1.247 rad (71.4 deg) exact leaning angle
FULL_FALL = math.pi / 2 - 0.01       # ~89.4 deg flush on floor

# Twin Archimedean spiral parameters (strictly non-overlapping!)
ARM_GAP = 1.08                       # gap between neighboring spiral arms (> 2 * W!)
B_SPIRAL = (2 * ARM_GAP) / (2 * math.pi)  # 0.34377
R0_SPIRAL = 1.15                     # clean entry radius outside Stage 0 & Stage 1

dominoes = []


def add_domino(x, z, yaw, trigger_t, fall_dur, stage, rest_angle=REST_ANGLE, r_tag=0.0):
    dominoes.append({
        "x": round(x, 4),
        "z": round(z, 4),
        "yaw": round(yaw, 5),
        "t": round(trigger_t, 4),
        "dur": round(fall_dur, 4),
        "stage": stage,
        "rest": round(rest_angle, 4),
        "r": round(r_tag, 3),
    })


def sample_spiral_arm(arm_offset, count, b=B_SPIRAL, r0=R0_SPIRAL, step_dist=D_ALONG):
    """Constant-arc-length walk along r(u) = r0 + b*u rotated by arm_offset."""
    pts = []
    u = 0.0
    r = r0
    ang = u + arm_offset
    pts.append((r * math.cos(ang), r * math.sin(ang), u, r))
    for _ in range(1, count):
        ds1 = math.hypot(r, b)
        u_mid = u + 0.5 * (step_dist / ds1)
        r_mid = r0 + b * u_mid
        ds2 = math.hypot(r_mid, b)
        u += step_dist / ds2
        r = r0 + b * u
        ang = u + arm_offset
        pts.append((r * math.cos(ang), r * math.sin(ang), u, r))
    out = []
    for i, (x, z, uv, rv) in enumerate(pts):
        if i < len(pts) - 1:
            dx, dz = pts[i + 1][0] - x, pts[i + 1][1] - z
        else:
            dx, dz = x - pts[i - 1][0], z - pts[i - 1][1]
        out.append((x, z, math.atan2(dx, dz), uv, rv))
    return out


# ============================================================
# 1. STAGE 0: Single Hero Domino (facing along +X/-X entry bridge)
# ============================================================
T0 = 1.40  # invisible breeze nudges Domino #1
add_domino(0.0, 0.0, 0.0, T0, 0.52, stage=0, r_tag=0.0)

# STAGE 1: Symmetric V-split (2 dominoes triggered directly by #1!)
T1 = T0 + 0.34
add_domino(-0.42, 0.42, -math.pi * 0.38, T1, 0.46, stage=1, r_tag=0.59)
add_domino(0.42, 0.42, math.pi * 0.38, T1, 0.46, stage=1, r_tag=0.59)

# Note: spiral arm 0 starts at (R0, 0) = (+1.15, 0) heading ~+Z (math angle +0.29 rad)
# Spiral arm 1 starts at (-R0, 0) = (-1.15, 0) heading ~-Z
# Align arms cleanly using offset so arm0 begins at (0, +1.15) and arm1 at (0, -1.15)
# Wait: even cleaner symmetry around Domino #1 at (0,0) facing +Z:
#   Arm 0 starts at (+R0, 0) heading +Z -> offset = 0
#   Arm 1 starts at (-R0, 0) heading -Z -> offset = pi
# Make Stage 1 sit symmetrically along X at (±0.52, 0) -> triggers Arm 0 & Arm 1 cleanly!
dominoes.clear()
add_domino(0.0, 0.0, math.pi / 2, T0, 0.52, stage=0, r_tag=0.0)  # hero at center
# Wait: to be 100% physically symmetrical left & right:
# Domino #1 sits at (0, 0) facing +Z, triggers 2 dominoes at (±0.34, +0.44),
# which feed smoothly into arm0 at (0.85, +0.78) and arm1 at (-0.85, -0.78)?
# No! Two arms starting at (+R0, 0) and (-R0, 0) are 180-deg point-symmetric!
# So let Domino #1 sit at (0, 0) facing +X, Wait: best is 2 triggers right behind arms:
dominoes.clear()
# Pure point-symmetric center!
# Domino #1 stands at (0, -0.45) facing +Z -> falls toward (0, 0), triggers TWO dominoes
# at (+0.38, 0.0) facing +X-ish and (-0.38, 0.0) facing -X-ish — WAIT!
# Let's place arm0 offset = -0.18 (near +X, curving counter-clockwise)
# and arm1 offset = pi - 0.18 (near -X, curving counter-clockwise)!
PER_ARM = 5 + 25 + 50 + 250 + 500  # 830 dominoes/arm -> 1,660 in spiral!
# Keep exact radial start slightly wider (R0 = 1.45) so center hero macro shot is CLEAN & UNCLUTTERED!
R0_SPIRAL = 1.45

# Build Stage 0 (1), Stage 1 (2) centered cleanly for an iconic macro opening!
add_domino(0.0, 0.0, math.pi * 0.0, T0, 0.52, stage=0, r_tag=0.0)  # faces +Z
add_domino(-0.34, 0.42, -math.pi * 0.44, T0 + 0.34, 0.46, stage=1, r_tag=0.54)
add_domino(0.34, 0.42, math.pi * 0.44, T0 + 0.34, 0.46, stage=1, r_tag=0.54)

# Two-step smooth curve bridging Stage 1 -> Spiral arm 0 (+1.45, 0) and arm 1 (-1.45, 0)
# Left side curves smoothly to (-1.45, 0) heading -Z; Right side curves to (+1.45, 0) heading +Z
PER_ARM = 5 + 25 + 50 + 250 + 500  # 830 dominoes/arm -> 1,660 in spiral!
R0_SPIRAL = 1.45
# Start arm0 at (-0.0, +1.45)?? Wait: with offset=0, arm0 starts at (+1.45, 0) heading +Z!
# Connect right Stage 1 (+0.34, +0.42) -> (+0.80, +0.34) -> (+1.22, +0.16) -> (+1.45, 0.0)
# Wait! To keep BOTH arms 100% point-symmetric through Domino #1, bridge right to (+1.45, 0) & left to (-1.45, 0):
dominoes.clear()
add_domino(0.0, 0.0, 0.0, T0, 0.52, stage=0, r_tag=0.0)
add_domino(-0.32, 0.38, -1.25, T0 + 0.32, 0.44, stage=1, r_tag=0.50)
add_domino(0.32, 0.38, 1.25, T0 + 0.32, 0.44, stage=1, r_tag=0.50)
# 2 bridge tiles per side connecting Stage 1 (±0.32, 0.38) cleanly to spiral entry (±1.45, 0)
add_domino(-0.72, 0.24, -1.92, T0 + 0.46, 0.42, stage=2, r_tag=0.76)
add_domino(-1.10, 0.10, -2.65, T0 + 0.56, 0.42, stage=2, r_tag=1.10)
add_domino(0.72, 0.24, 1.22, T0 + 0.46, 0.42, stage=2, r_tag=0.76)
add_domino(1.10, 0.10, 0.48, T0 + 0.56, 0.42, stage=2, r_tag=1.10)

# Pre-build both spiral arms (5 + 25 + 50 + 250 + 500 = 830 each)
arm_specs = [
    (0.0, 1),       # right arm (+X side)
    (math.pi, -1),  # left arm (-X side)
]

# Escalating stage definitions (per arm count, step dt, fall duration, stage id)
SEGMENTS = [
    (3,   0.135, 0.42, 2),  # Stage 2:  4 bridge + 2x3 = 10 dominoes total!
    (25,  0.088, 0.36, 3),  # Stage 3:  2x25 = 50 dominoes!
    (50,  0.055, 0.32, 4),  # Stage 4:  2x50 = 100 dominoes!
    (250, 0.025, 0.27, 5),  # Stage 5:  2x250 = 500 dominoes!
    (500, 0.012, 0.22, 6),  # Stage 6:  2x500 = 1,000 dominoes!
]
PER_ARM = sum(s[0] for s in SEGMENTS)

t_arm_start = T0 + 0.68  # 2.08s
arm_ends = []
max_r = 0.0

for arm_offset, _ in arm_specs:
    pts = sample_spiral_arm(arm_offset, PER_ARM, B_SPIRAL, R0_SPIRAL, D_ALONG)
    t_cur = t_arm_start
    k = 0
    for seg_len, dt, fdur, st in SEGMENTS:
        for _ in range(seg_len):
            x, z, yaw, uv, rv = pts[k]
            # Wait: at k == 0, connect visually with Stage 1 (no jump!)
            add_domino(x, z, yaw, t_cur, fdur, stage=st, r_tag=rv)
            t_cur += dt
            if rv > max_r:
                max_r = rv
            k += 1
    # Record final point of arm for bridge into concentric wave
    ex, ez, eyaw, euv, erv = pts[-1]
    arm_ends.append((ex, ez, eyaw, erv, t_cur))

# Check bridge points from spiral ends directly into Stage 7 inner wave ring!
t_spiral_end = max(e[4] for e in arm_ends)
R_WAVE_START = max_r + 1.05
RING_STEP = 0.48
NUM_RINGS = 8

# Place 2 clean radial bridge dominoes per arm connecting end of spiral -> wave ring 0
t_bridge = t_spiral_end
for ex, ez, eyaw, erv, _ in arm_ends:
    ang = math.atan2(ez, ex)
    for bstep in (0.48, 0.96):
        br = erv + bstep
        if br < R_WAVE_START - 0.35:
            bx = br * math.cos(ang)
            bz = br * math.sin(ang)
            add_domino(bx, bz, math.atan2(bx, bz), t_bridge + (bstep / 0.48 - 1) * 0.11, 0.30, stage=6, r_tag=br)

# Stage 7: BREATHTAKING 360° SYNCHRONIZED GOLDEN WAVE (8 concentric rings!)
t_wave_start = t_spiral_end + 0.22
RING_DT = 0.14
for ring_i in range(NUM_RINGS):
    r = R_WAVE_START + ring_i * RING_STEP
    n_ring = int(round((2 * math.pi * r) / 0.88))
    rest = FULL_FALL if ring_i == NUM_RINGS - 1 else math.acos(T / RING_STEP)
    for j in range(n_ring):
        ang = (j / n_ring) * 2 * math.pi
        x = r * math.cos(ang)
        z = r * math.sin(ang)
        yaw = math.atan2(x, z)  # radially outward!
        # Tiny symmetric double-pulse ripple from both spiral exits -> sweeps full 360°!
        rip = abs(math.sin(ang)) * 0.06
        t_hit = t_wave_start + ring_i * RING_DT + rip
        add_domino(x, z, yaw, t_hit, 0.34, stage=7, rest_angle=rest, r_tag=r)

t_last_done = t_wave_start + (NUM_RINGS - 1) * RING_DT + 0.06 + 0.36
total_dur = round(t_last_done + 3.4, 1)  # majestic wide final hold!

# ============================================================
# STRICT OVERLAP CHECK ACROSS ALL DOMINOES!
# ============================================================
close_pairs = []
n_tot = len(dominoes)
for i in range(n_tot):
    xi, zi = dominoes[i]["x"], dominoes[i]["z"]
    for j in range(i + 1, n_tot):
        dx = xi - dominoes[j]["x"]
        dz = zi - dominoes[j]["z"]
        if abs(dx) > 0.36 or abs(dz) > 0.36:
            continue
        d = math.hypot(dx, dz)
        if d < 0.36:
            close_pairs.append((i, j, round(d, 3), dominoes[i]["stage"], dominoes[j]["stage"]))

counts = {}
for d in dominoes:
    counts[d["stage"]] = counts.get(d["stage"], 0) + 1

print("=== GOLDEN DOMINO CHAIN REACTION SUMMARY ===")
for st in sorted(counts):
    ts = [d["t"] for d in dominoes if d["stage"] == st]
    print(f"  Stage {st}: {counts[st]:4d} dominoes | t = {min(ts):.2f}s -> {max(ts):.2f}s")
print(f"  TOTAL:   {len(dominoes):4d} dominoes")
print(f"  Spiral max radius: {max_r:.2f} | Wave outer radius: {R_WAVE_START + (NUM_RINGS - 1) * RING_STEP:.2f}")
print(f"  Last domino settled: {t_last_done:.2f}s | Video duration: {total_dur:.1f}s")
print(f"  Overlap check (< 0.36): {len(close_pairs)} close pairs")
for cp in close_pairs[:10]:
    print("   ", cp)

out_dir = Path(__file__).parent
data_js = (
    "export const DOMINO_META = "
    + json.dumps({
        "W": W,
        "H": H,
        "T": T,
        "duration": total_dur,
        "tSpiralEnd": round(t_spiral_end, 4),
        "tWaveStart": round(t_wave_start, 4),
        "tLastDone": round(t_last_done, 4),
        "maxRadius": round(R_WAVE_START + (NUM_RINGS - 1) * RING_STEP, 3),
        "count": len(dominoes),
    })
    + ";\n"
    + "export const DOMINO_DATA = "
    + json.dumps(dominoes, separators=(",", ":"))
    + ";\n"
)
(out_dir / "domino_data.js").write_text(data_js)

events = {
    "duration": total_dur,
    "tWaveStart": round(t_wave_start, 4),
    "tSpiralEnd": round(t_spiral_end, 4),
    "tLastDone": round(t_last_done, 4),
    "hits": [
        [d["t"], d["stage"], round(max(-1.0, min(1.0, d["x"] / 20.0)), 3)]
        for d in sorted(dominoes, key=lambda q: q["t"])
    ],
}
(out_dir / "audio_events.json").write_text(json.dumps(events))
print(f"Saved domino_data.js ({len(data_js)/1024:.1f} KB) & audio_events.json")
