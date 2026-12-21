#!/usr/bin/env python3
"""
Procedural cinematic audio for Golden Domino Chain Reaction.
Reads exact millisecond hit timestamps from audio_events.json (ALL 2,728 dominoes!)
and synthesizes:
  - Deep subtle dark studio ambience
  - Invisible air-whoosh nudge on Domino #1 (t = 1.40s)
  - Crisp, realistic metallic/brass domino CLACK for every collision (stereo panned by X!)
  - Escalating rhythmic intensity & warm harmonic resonant tail
  - Deep cinematic sub-bass impact + sweeping molten-gold wave cascade at the 360° climax!
"""
import json
import wave
from pathlib import Path
import numpy as np

SR = 48000
ROOT = Path(__file__).parent
events = json.loads((ROOT / "audio_events.json").read_text())
DUR = float(events["duration"])
N = int(SR * DUR)
t = np.arange(N, dtype=np.float64) / SR
rng = np.random.default_rng(20261221)

L = np.zeros(N, dtype=np.float64)
R = np.zeros(N, dtype=np.float64)


def add_stereo(at_s, sig, pan=0.0, gain=1.0):
    i0 = int(at_s * SR)
    if i0 < 0 or i0 >= N:
        return
    ln = min(len(sig), N - i0)
    gl = np.sqrt(0.5 * (1.0 - np.clip(pan, -1.0, 1.0))) * gain
    gr = np.sqrt(0.5 * (1.0 + np.clip(pan, -1.0, 1.0))) * gain
    L[i0 : i0 + ln] += sig[:ln] * gl
    R[i0 : i0 + ln] += sig[:ln] * gr


# Pre-build a crisp bank of realistic golden brass/metallic domino clack impulses!
def make_gold_clack(pitch_mult=1.0, heavy=False):
    dur = 0.095 if heavy else 0.055
    n = int(dur * SR)
    u = np.arange(n) / SR
    # Sharp percussive attack noise (brass hitting brass!)
    noise = rng.normal(0, 1, n)
    click = noise * np.exp(-u / (0.0045 if heavy else 0.0028)) * 0.72
    # Resonant woody-metallic body modes
    f1 = 520.0 * pitch_mult
    f2 = 1380.0 * pitch_mult
    f3 = 2920.0 * pitch_mult
    body = (
        np.sin(2 * np.pi * f1 * u) * np.exp(-u / (0.028 if heavy else 0.015)) * 0.48
        + np.sin(2 * np.pi * f2 * u) * np.exp(-u / (0.020 if heavy else 0.011)) * 0.42
        + np.sin(2 * np.pi * f3 * u) * np.exp(-u / 0.007) * 0.28
    )
    # Crisp attack envelope
    env = 1.0 - np.exp(-u / 0.0007)
    return (click + body) * env


# Pre-generate 16 subtle pitch variations for hyper-natural non-robotic metallic sparkle
clack_bank = [make_gold_clack(0.86 + 0.02 * k) for k in range(16)]
hero_clack = make_gold_clack(0.78, heavy=True)

# 1. Subtle low dark studio tone (clean tension bed)
amb_env = np.clip(t / 1.2, 0, 1) * np.clip((DUR - t) / 2.2, 0, 1)
swell = 0.55 + 0.55 * np.clip(t / events["tWaveStart"], 0, 1)
amb = (
    0.055 * np.sin(2 * np.pi * 49.0 * t)
    + 0.032 * np.sin(2 * np.pi * 73.42 * t + 0.4)
) * amb_env * swell
L += amb
R += amb * 0.96

# 2. Subtle invisible breeze push right before Domino #1 moves (1.18s -> 1.48s)
w_n = int(0.38 * SR)
wu = np.arange(w_n) / SR
whoosh = rng.normal(0, 1, w_n) * np.sin(np.pi * wu / 0.38) ** 1.4 * 0.08
add_stereo(1.18, whoosh, pan=0.0, gain=0.9)

# 3. EVERY SINGLE DOMINO COLLISION (exact millisecond timestamps!)
hits = events["hits"]
stage_gains = {
    0: 0.55,
    1: 0.48,
    2: 0.40,
    3: 0.30,
    4: 0.22,
    5: 0.14,
    6: 0.095,
    7: 0.075,
}
# Sub-bass accent kicks on major stage escalations for pure cinematic weight!
def add_sub_kick(at_s, amp=0.35, f_hi=125.0, f_lo=38.0, decay=0.45):
    n = int(decay * 2.4 * SR)
    u = np.arange(n) / SR
    f = f_hi * np.exp(-u * 8.0) + f_lo
    ph = 2 * np.pi * np.cumsum(f) / SR
    sig = np.sin(ph) * np.exp(-u / decay) * amp
    add_stereo(at_s, sig, pan=0.0, gain=1.0)


first_by_stage = {}
for idx, (at_s, st, pan) in enumerate(hits):
    if st not in first_by_stage:
        first_by_stage[st] = at_s
    g = stage_gains.get(st, 0.08)
    if st == 0:
        # Intimate close-mic hero click
        add_stereo(at_s + 0.02, hero_clack, pan=0.0, gain=0.85)
    else:
        # Slight upward pitch sparkle as chain escalates to massive climax!
        v_idx = int(rng.integers(0, len(clack_bank)))
        sample = clack_bank[v_idx]
        add_stereo(at_s, sample, pan=pan, gain=g * (0.85 + 0.3 * rng.random()))

# Cinematic low-end impacts locking in each escalation beat
add_sub_kick(first_by_stage.get(1, 1.72), amp=0.20, decay=0.28)
add_sub_kick(first_by_stage.get(3, 2.48), amp=0.26, decay=0.34)
add_sub_kick(first_by_stage.get(4, 4.68), amp=0.30, decay=0.38)
add_sub_kick(first_by_stage.get(5, 7.43), amp=0.36, decay=0.45)
add_sub_kick(first_by_stage.get(6, 13.69), amp=0.42, decay=0.52)

# 4. GRAND CLIMAX: 360° Synchronized Golden Wave (tWaveStart!)
tw = events["tWaveStart"]
add_sub_kick(tw, amp=0.72, f_hi=165.0, f_lo=34.0, decay=1.15)

# Sweeping shimmering golden chord resonance rising beneath the outer wave!
cw_dur = DUR - tw
cw_n = int(cw_dur * SR)
cu = np.arange(cw_n) / SR
atk = 1.0 - np.exp(-cu / 0.06)
dec = np.exp(-cu / 2.8)
chord_freqs = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33]  # lush D major golden shimmer!
cl = np.zeros(cw_n, dtype=np.float64)
cr = np.zeros(cw_n, dtype=np.float64)
for k, f in enumerate(chord_freqs):
    cl += np.sin(2 * np.pi * f * cu) * atk * dec * (0.095 / np.sqrt(len(chord_freqs)))
    cr += np.sin(2 * np.pi * f * (1.0 + 0.0022 * (k - 2)) * cu + 0.4) * atk * dec * (0.095 / np.sqrt(len(chord_freqs)))
i0 = int(tw * SR)
L[i0 : i0 + cw_n] += cl
R[i0 : i0 + cw_n] += cr

# Simple studio reverb tail on final mix for huge cavernous obsidian hall depth
def hall_tail(sig):
    out = np.zeros_like(sig)
    for ms, g in [(115, 0.24), (195, 0.17), (310, 0.12)]:
        d = int(SR * ms / 1000.0)
        if d < len(sig):
            out[d:] += sig[:-d] * g
    return sig * 0.88 + out * 0.42

L = hall_tail(L)
R = hall_tail(R)

stereo = np.stack([L, R], axis=1)
stereo = np.tanh(stereo * 1.18)
peak = np.max(np.abs(stereo)) + 1e-9
stereo = (stereo / peak) * 0.90

out_path = ROOT / "soundtrack.wav"
pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype(np.int16)
with wave.open(str(out_path), "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())

print(f"Saved soundtrack: {out_path} ({DUR:.1f}s, {len(hits)} exact domino clicks, peak=0.90)")
