#!/usr/bin/env python3
"""
Procedural cinematic sound design for the Cube Multiplier (28.0s, 48 kHz stereo).
Synchronized to exact animation timestamps in scene.js:
  Flash 1 (1 -> 2):       t = 3.80s
  Flash 2 (2 -> 8):       t = 6.75s
  Flash 3 (8 -> 64):      t = 9.50s
  Flash 4 (64 -> 512):    t = 12.10s
  Flash 5 (512 -> 4096):  t = 15.60s  (CLIMAX)
"""
import wave
from pathlib import Path
import numpy as np

SR = 48000
DUR = 28.0
N = int(SR * DUR)
t = np.arange(N, dtype=np.float64) / SR
rng = np.random.default_rng(20261220)

L = np.zeros(N, dtype=np.float64)
R = np.zeros(N, dtype=np.float64)


def add_stereo(start_s, sig_l, sig_r=None):
    if sig_r is None:
        sig_r = sig_l
    i0 = int(start_s * SR)
    if i0 >= N:
        return
    ln = min(len(sig_l), N - i0)
    if ln <= 0:
        return
    if i0 < 0:
        skip = -i0
        if skip >= len(sig_l):
            return
        L[: ln - skip] += sig_l[skip:ln]
        R[: ln - skip] += sig_r[skip:ln]
    else:
        L[i0 : i0 + ln] += sig_l[:ln]
        R[i0 : i0 + ln] += sig_r[:ln]


def one_pole_lp(x, cutoff_hz):
    dt = 1.0 / SR
    rc = 1.0 / (2.0 * np.pi * cutoff_hz)
    alpha = dt / (rc + dt)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha * (x[i] - acc)
        y[i] = acc
    return y


def simple_reverb(sig, delay_ms=140, feedback=0.45, wet=0.35):
    d = int(SR * delay_ms / 1000.0)
    out = np.zeros_like(sig)
    buf = np.zeros(len(sig), dtype=np.float64)
    # 3-tap Schroeder-like comb stack for lush studio tail
    for tap_ms, gain in [(delay_ms, 0.55), (delay_ms * 1.43, 0.35), (delay_ms * 2.11, 0.25)]:
        td = int(SR * tap_ms / 1000.0)
        if td < len(sig):
            tmp = sig.copy()
            for k in range(1, 5):
                shift = td * k
                if shift < len(sig):
                    out[shift:] += tmp[:-shift] * (feedback ** k) * gain
    return sig * (1 - wet) + out * wet


# ------------------------------------------------------------
# 1. Subtle deep studio ambient bed (rises gently in tension)
# ------------------------------------------------------------
drone_env = np.clip(t / 1.4, 0, 1) * np.clip((DUR - t) / 2.2, 0, 1)
# Vacuum silence dip just before climax flash (15.32 -> 15.60)
vac_dip = 1.0 - 0.88 * np.exp(-((t - 15.46) / 0.14) ** 2)
drone = (
    0.095 * np.sin(2 * np.pi * 41.20 * t)
    + 0.055 * np.sin(2 * np.pi * 61.74 * t + 0.4)
    + 0.025 * np.sin(2 * np.pi * 82.41 * t + 1.1 * np.sin(2 * np.pi * 0.18 * t))
)
tension = 0.65 + 0.55 * np.clip(t / 15.6, 0, 1)
L += drone * drone_env * vac_dip * tension
R += drone * drone_env * vac_dip * tension * (0.96 + 0.04 * np.sin(2 * np.pi * 0.22 * t))


# ------------------------------------------------------------
# 2. Robotic servo whirr + magnetic clamp click
# ------------------------------------------------------------
def add_servo(start_s, dur, f0=180, f1=420, amp=0.07, pan=0.0):
    n = int(dur * SR)
    u = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(np.linspace(f0, f1, n)) / SR
    env = np.sin(np.pi * u / dur) ** 0.7
    sig = (np.sin(phase) + 0.35 * np.sin(phase * 2.01) + 0.12 * np.sin(phase * 3.0)) * env * amp
    gl = np.sqrt(0.5 * (1 - pan))
    gr = np.sqrt(0.5 * (1 + pan))
    add_stereo(start_s, sig * gl, sig * gr)


def add_clamp_clack(at_s, amp=0.22):
    n = int(0.11 * SR)
    u = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    click = np.exp(-u / 0.008) * noise * 0.7 + np.exp(-u / 0.025) * np.sin(2 * np.pi * 920 * u) * 0.55
    body = np.exp(-u / 0.04) * np.sin(2 * np.pi * 240 * u) * 0.65
    add_stereo(at_s, (click + body) * amp)


def add_iris_slam(at_s, amp=0.24):
    n = int(0.24 * SR)
    u = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    # Sharp metallic pneumatic thud
    thud = np.exp(-u / 0.055) * np.sin(2 * np.pi * (145 * np.exp(-u * 6.5) + 48) * u)
    hiss = np.exp(-u / 0.032) * noise * 0.38
    ring = np.exp(-u / 0.09) * np.sin(2 * np.pi * 1340 * u) * 0.16
    sig = (thud * 0.9 + hiss + ring) * amp
    add_stereo(at_s, sig, sig * 0.95)


# ------------------------------------------------------------
# 3. Plasma charge riser (pitch + harmonics accelerate!)
# ------------------------------------------------------------
def add_charge_riser(start_s, end_s, f_start=90, f_end=680, amp=0.18, is_climax=False):
    dur = end_s - start_s
    n = int(dur * SR)
    u = np.arange(n) / SR
    p = u / dur
    freq = f_start * (f_end / f_start) ** (p ** 1.45)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = (p ** 1.8) * np.clip((1.0 - p) / 0.04, 0, 1)
    if is_climax:
        # Dramatic implosion silence right at end of final charge
        cut = np.clip((0.83 - p) / 0.08, 0, 1)
        env = (np.clip(p / 0.80, 0, 1) ** 1.9) * np.where(p < 0.78, 1.0, cut)
    sig_l = (
        np.sin(phase) * 0.55
        + np.sin(phase * 1.5) * 0.30
        + np.sin(phase * 2.005) * 0.22
    ) * env * amp
    sig_r = (
        np.sin(phase + 0.35) * 0.55
        + np.sin(phase * 1.503) * 0.30
        + np.sin(phase * 1.995) * 0.22
    ) * env * amp
    add_stereo(start_s, sig_l, sig_r)


# ------------------------------------------------------------
# 4. Multiplication burst: sub-drop + glassy harmonic chord
# ------------------------------------------------------------
def add_burst(at_s, chord_hz, power=1.0, is_climax=False):
    tail = 5.6 if is_climax else 2.2
    n = int(tail * SR)
    u = np.arange(n) / SR

    # Punchy sub-bass drop
    sub_dur = 1.65 if is_climax else 0.75
    f_sub = (160.0 if is_climax else 130.0) * np.exp(-u * 6.5) + (34.0 if is_climax else 40.0)
    sub_phase = 2 * np.pi * np.cumsum(f_sub) / SR
    sub = np.sin(sub_phase) * np.exp(-u / (sub_dur * 0.6)) * (0.58 if is_climax else 0.42) * power

    # Crisp transient impact crack
    noise = rng.normal(0, 1, n)
    crack = noise * np.exp(-u / (0.09 if is_climax else 0.045)) * (0.30 if is_climax else 0.18) * power

    # Luminous glass/metallic harmonic chord burst
    ch_l = np.zeros(n, dtype=np.float64)
    ch_r = np.zeros(n, dtype=np.float64)
    for idx, f in enumerate(chord_hz):
        atk = 1.0 - np.exp(-u / 0.014)
        dec = np.exp(-u / (2.8 if is_climax else 0.95 + idx * 0.12))
        detune = 1.0 + (idx - 1.5) * 0.0025
        tone_l = np.sin(2 * np.pi * f * u) + 0.25 * np.sin(2 * np.pi * f * 2.0 * u)
        tone_r = np.sin(2 * np.pi * f * detune * u + 0.4) + 0.25 * np.sin(2 * np.pi * f * 2.002 * u)
        g = (0.14 if is_climax else 0.11) / np.sqrt(len(chord_hz)) * power
        ch_l += tone_l * atk * dec * g
        ch_r += tone_r * atk * dec * g

    sig_l = simple_reverb(sub + crack + ch_l, delay_ms=135, feedback=0.44, wet=0.38)
    sig_r = simple_reverb(sub + crack + ch_r, delay_ms=162, feedback=0.46, wet=0.40)
    add_stereo(at_s, sig_l, sig_r)


# ------------------------------------------------------------
# 5. Vortex suction whoosh for large batches
# ------------------------------------------------------------
def add_vortex_whoosh(start_s, end_s, amp=0.14):
    dur = end_s - start_s
    n = int(dur * SR)
    u = np.arange(n) / SR
    p = u / dur
    env = np.sin(np.pi * p) ** 0.8 * (0.4 + 0.8 * p)
    noise = rng.normal(0, 1, n)
    # Modulated resonant sweep
    sweep = np.sin(2 * np.pi * np.cumsum(140 + 480 * (p ** 2)) / SR)
    w_l = (0.45 * sweep + 0.55 * noise) * env * amp
    w_r = (0.45 * sweep + 0.55 * rng.normal(0, 1, n)) * env * amp
    add_stereo(start_s, w_l, w_r)


# ------------------------------------------------------------
# 6. Crystalline cascade chimes (cubes snapping into 16x16x16!)
# ------------------------------------------------------------
def add_snap_cascade(start_s, end_s, count=95, amp=0.055):
    pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0]
    for i in range(count):
        at = start_s + (end_s - start_s) * ((i / count) ** 0.85) + rng.uniform(-0.02, 0.02)
        f = pentatonic[int(rng.integers(0, len(pentatonic)))] * (1.0 + 0.5 * (i / count))
        n = int(0.18 * SR)
        u = np.arange(n) / SR
        ping = np.sin(2 * np.pi * f * u) * np.exp(-u / 0.045) * (1 - np.exp(-u / 0.002))
        pan = rng.uniform(-0.85, 0.85)
        g = amp * (0.5 + 0.5 * (i / count))
        add_stereo(at, ping * g * (1 - pan) * 0.55, ping * g * (1 + pan) * 0.55)


# ============================================================
# PLACE ALL EVENTS TO EXACT TIMELINE TIMESTAMPS
# ============================================================
# Cycle 1: 1 -> 2 (claw grab + flash at 3.80s)
add_servo(1.80, 0.65, 170, 320, 0.065, -0.15)
add_clamp_clack(2.38, 0.24)
add_servo(2.50, 0.60, 340, 140, 0.07, 0.15)
add_iris_slam(3.15, 0.24)
add_charge_riser(3.15, 3.80, 100, 420, 0.15)
add_burst(3.80, [196.0, 293.66, 392.0, 587.33], power=0.82)

# Cycle 2: 2 -> 8 (claw grab + flash at 6.75s)
add_servo(5.20, 0.52, 200, 390, 0.07, 0.15)
add_clamp_clack(5.68, 0.26)
add_servo(5.78, 0.48, 410, 160, 0.075, -0.15)
add_iris_slam(6.28, 0.26)
add_charge_riser(6.28, 6.75, 120, 540, 0.17)
add_burst(6.75, [220.0, 329.63, 440.0, 659.25], power=0.92)

# Cycle 3: 8 -> 64 (vortex suction + flash at 9.50s)
add_vortex_whoosh(8.20, 9.12, 0.11)
add_iris_slam(9.12, 0.28)
add_charge_riser(9.12, 9.50, 150, 690, 0.19)
add_burst(9.50, [261.63, 392.0, 523.25, 659.25, 783.99], power=1.02)

# Cycle 4: 64 -> 512 (bigger vortex + flash at 12.10s)
add_vortex_whoosh(11.00, 11.78, 0.15)
add_iris_slam(11.78, 0.30)
add_charge_riser(11.78, 12.10, 180, 880, 0.22)
add_burst(12.10, [293.66, 440.0, 587.33, 739.99, 880.0], power=1.12)

# Cycle 5: 512 -> 4096 (tornado suction + implosion vacuum + CLIMAX at 15.60s!)
add_vortex_whoosh(13.40, 14.55, 0.20)
add_iris_slam(14.55, 0.34)
add_charge_riser(14.55, 15.60, 110, 1120, 0.26, is_climax=True)
add_burst(15.60, [130.81, 196.0, 261.63, 329.63, 392.0, 523.25, 659.25, 1046.5], power=1.28, is_climax=True)

# Crystalline lock-in cascade as 4,096 cubes snap into the 16x16x16 monolith
add_snap_cascade(17.1, 20.6, count=110, amp=0.055)

# Majestic luminous shimmer pad during final hold (16.5 -> 28.0s)
pad_u = np.clip((t - 16.5) / 2.2, 0, 1) * np.clip((DUR - t) / 1.8, 0, 1)
pad_notes = [261.63, 329.63, 392.0, 523.25, 659.25]
pad_l = np.zeros(N, dtype=np.float64)
pad_r = np.zeros(N, dtype=np.float64)
for idx, f in enumerate(pad_notes):
    shimmer = 0.72 + 0.28 * np.sin(2 * np.pi * (0.31 + idx * 0.07) * t + idx)
    pad_l += np.sin(2 * np.pi * f * t) * shimmer * 0.022
    pad_r += np.sin(2 * np.pi * f * 1.002 * t + 0.6) * shimmer * 0.022
L += pad_l * pad_u
R += pad_r * pad_u

# Soft limiting + normalize to -1.0 dBFS peak
stereo = np.stack([L, R], axis=1)
stereo = np.tanh(stereo * 1.12)
peak = np.max(np.abs(stereo)) + 1e-9
stereo = (stereo / peak) * 0.89

out_path = Path(__file__).parent / "soundtrack.wav"
pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype(np.int16)
with wave.open(str(out_path), "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())

print(f"Saved soundtrack: {out_path} ({DUR:.1f}s, peak={np.max(np.abs(stereo)):.2f})")
