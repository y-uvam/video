#!/usr/bin/env python3
"""
Procedural cinematic soundscape for Kaalvakra's Penance (23.5s, 48 kHz stereo).
Mixed cleanly underneath the Hindi narration (narration.mp3 starts at t=1.60s, ends at t=15.06s!)
so every single Hindi word is crystal clear and NEVER cut off!

Layers:
  - Act 1 (0.0-5.8s): soft morning breeze + delicate forest flute/tanpura fifth + gentle birds
  - Act 2 (5.8-11.6s): sweeping autumn wind gusts
  - Act 3 (11.6-17.6s): heavy monsoon rain + 3 deep rolling thunder cracks (13.0, 15.3, 16.8s!)
  - Act 4 (17.6-23.5s): sacred deep tanpura/om harmonic drone + celestial golden chimes
"""
import subprocess
import wave
from pathlib import Path
import numpy as np

SR = 48000
DUR = 23.5
N = int(SR * DUR)
t = np.arange(N, dtype=np.float64) / SR
rng = np.random.default_rng(10802026)

ROOT = Path(__file__).parent

L = np.zeros(N, dtype=np.float64)
R = np.zeros(N, dtype=np.float64)


def smoothstep(e0, e1, x):
    u = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def add_stereo(at_s, sig_l, sig_r=None):
    if sig_r is None:
        sig_r = sig_l
    i0 = int(at_s * SR)
    if i0 < 0 or i0 >= N:
        return
    ln = min(len(sig_l), N - i0)
    L[i0 : i0 + ln] += sig_l[:ln]
    R[i0 : i0 + ln] += sig_r[:ln]


# Decode narration.mp3 to 48kHz stereo float PCM via ffmpeg
raw_wav = ROOT / "_narration_48k.wav"
subprocess.run([
    "ffmpeg", "-y", "-i", str(ROOT / "narration.mp3"),
    "-ar", str(SR), "-ac", "2", "-f", "wav", str(raw_wav),
], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

with wave.open(str(raw_wav), "rb") as wf:
    n_ch = wf.getnchannels()
    pcm_bytes = wf.readframes(wf.getnframes())
narr = np.frombuffer(pcm_bytes, dtype=np.int16).astype(np.float64) / 32768.0
narr = narr.reshape(-1, n_ch)
narr_dur = len(narr) / SR

# Normalize narration cleanly so voice is rich & upfront
narr_peak = np.max(np.abs(narr)) + 1e-9
narr = (narr / narr_peak) * 0.86

# Gentle ducking envelope when narrator speaks (1.60s -> 1.60 + narr_dur)
narr_start = 1.60
narr_end = narr_start + narr_dur
speaking = smoothstep(narr_start - 0.35, narr_start + 0.15, t) * (1.0 - smoothstep(narr_end - 0.1, narr_end + 0.6, t))
sfx_duck = 1.0 - 0.42 * speaking  # subtle 42% dip keeps ambience lush yet narration ultra-clear!

# 1. Soft Sacred Tanpura-style drone (mythological warmth throughout, swells in Act 4!)
aura_swell = smoothstep(14.8, 19.6, t)
drone_env = np.clip(t / 1.8, 0, 1) * np.clip((DUR - t) / 1.8, 0, 1)
drone = (
    0.065 * np.sin(2 * np.pi * 65.41 * t)   # C2
    + 0.042 * np.sin(2 * np.pi * 98.00 * t + 0.5)  # G2 (sacred fifth!)
    + 0.032 * np.sin(2 * np.pi * 130.81 * t + 1.2)  # C3
    + 0.018 * np.sin(2 * np.pi * 196.00 * t + 0.3) * aura_swell
) * drone_env * (0.58 + 0.95 * aura_swell)
L += drone * sfx_duck
R += drone * sfx_duck * (0.95 + 0.05 * np.sin(2 * np.pi * 0.17 * t))

# 2. Delicate morning birds in Act 1 (0.4 -> 5.0s)
for bt in [0.65, 1.25, 2.85, 4.10]:
    bn = int(0.24 * SR)
    bu = np.arange(bn) / SR
    bf = 2400 + 850 * np.sin(2 * np.pi * 14 * bu)
    b_env = np.sin(np.pi * bu / 0.24) ** 1.6
    chirp = np.sin(2 * np.pi * np.cumsum(bf) / SR) * b_env * 0.028
    pan = 0.25 if int(bt * 10) % 2 == 0 else 0.75
    add_stereo(bt, chirp * (1 - pan), chirp * pan)

# 3. Wind ambience (sweeps fiercely through Act 2 & Act 3)
def band_noise(amp_env, seed_off=0, cutoff_smooth=120):
    local_rng = np.random.default_rng(700 + seed_off)
    nz = local_rng.normal(0, 1, N)
    # Fast vectorized moving-average lowpass for warm wind rumble
    k = cutoff_smooth
    kernel = np.ones(k) / k
    filt = np.convolve(nz, kernel, mode="same")
    return filt * amp_env

wind_env = (
    0.04 * (1 - smoothstep(4.5, 6.2, t))
    + 0.28 * smoothstep(4.8, 7.2, t) * (1 - smoothstep(11.4, 13.4, t)) * (0.72 + 0.28 * np.sin(2 * np.pi * 0.42 * t))
    + 0.16 * smoothstep(11.2, 12.8, t) * (1 - smoothstep(17.2, 19.0, t))
)
L += band_noise(wind_env, 1, 95) * sfx_duck
R += band_noise(wind_env, 2, 105) * sfx_duck

# 4. Heavy Monsoon Rain (Act 3: 11.4 -> 18.8s)
rain_env = smoothstep(11.2, 12.8, t) * (1 - smoothstep(17.2, 19.0, t)) * 0.22
L += band_noise(rain_env, 3, 6) * sfx_duck
R += band_noise(rain_env, 4, 6) * sfx_duck

# 5. Three Rolling Thunder Cracks synced EXACTLY to LIGHTNING_EVENTS (13.0, 15.3, 16.8s!)
def add_thunder(at_s, amp=0.52):
    dur = 2.6
    tn = int(dur * SR)
    tu = np.arange(tn) / SR
    crack = rng.normal(0, 1, tn) * np.exp(-tu / 0.14) * 0.55
    rumble_raw = np.convolve(rng.normal(0, 1, tn), np.ones(180) / 180, mode="same")
    rumble = rumble_raw * np.exp(-tu / 1.15) * (1 - np.exp(-tu / 0.04)) * 3.8
    sub = np.sin(2 * np.pi * np.cumsum(72 * np.exp(-tu * 2.2) + 32) / SR) * np.exp(-tu / 0.55) * 0.52
    sig_l = (crack + rumble + sub) * amp
    sig_r = (crack * 0.92 + rumble * 1.06 + sub) * amp
    add_stereo(at_s, sig_l, sig_r)

add_thunder(13.00, amp=0.38)
add_thunder(15.30, amp=0.58)
add_thunder(16.80, amp=0.62)

# 6. Act 4 Celestial Golden Energy Chimes (17.6 -> 23.5s)
chime_notes = [(17.6, 523.25), (18.4, 659.25), (19.3, 783.99), (20.4, 1046.5), (21.5, 783.99)]
for ct, cf in chime_notes:
    cn = int(2.4 * SR)
    cu = np.arange(cn) / SR
    ch = (np.sin(2 * np.pi * cf * cu) + 0.25 * np.sin(2 * np.pi * cf * 2.0 * cu)) * np.exp(-cu / 0.85) * 0.06
    add_stereo(ct, ch * 0.95, ch * 1.05)

# Mix crisp Hindi narration upfront on top of the ducked soundscape
i0 = int(narr_start * SR)
ln = min(len(narr), N - i0)
L[i0 : i0 + ln] += narr[:ln, 0]
R[i0 : i0 + ln] += narr[:ln, 1]

# Soft limiting + normalize cleanly to -1.0 dBFS
stereo = np.stack([L, R], axis=1)
stereo = np.tanh(stereo * 1.06)
peak = np.max(np.abs(stereo)) + 1e-9
stereo = (stereo / peak) * 0.90

out_path = ROOT / "soundtrack.wav"
pcm = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype(np.int16)
with wave.open(str(out_path), "wb") as wf:
    wf.setnchannels(2)
    wf.setsampwidth(2)
    wf.setframerate(SR)
    wf.writeframes(pcm.tobytes())

raw_wav.unlink(missing_ok=True)
print(f"Saved soundtrack: {out_path} ({DUR:.1f}s, narration={narr_start:.2f}s->{narr_end:.2f}s, tail={DUR-narr_end:.2f}s)")
