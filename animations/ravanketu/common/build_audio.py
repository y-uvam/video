#!/usr/bin/env python3
"""
Reusable multi-character Hindi voice + mythological music/SFX builder for all 5 Ravanketu episodes.
Uses exact locked voice cast across ALL 5 parts:
  - narrator : hi-IN-SwaraNeural (user's #4 preferred natural Hindi voice)
  - krishna  : en-US-AndrewMultilingualNeural (calm, warm, divine male)
  - ravanketu: hi-IN-MadhurNeural (deep intimidating demon processing via FFmpeg)
  - shiva    : en-US-BrianMultilingualNeural (deep peaceful celestial echo)
  - rishi    : hi-IN-MadhurNeural (warm mature sage tone, distinct from Ravanketu)
  - devyani  : en-US-AvaMultilingualNeural (clear, expressive young female)

Usage:
  python build_audio.py <part_dir>/script.json
"""
import json
import os
import shutil
import subprocess
import sys
import wave
from pathlib import Path
import numpy as np

SR = 48000


def _find_edge_tts() -> str:
    """Resolve edge-tts without hardcoded machine paths.

    Order: $EDGE_TTS_BIN, repo .venv (animations/ravanketu/common -> repo root),
    then PATH. Run ./setup.sh if none is found.
    """
    env_bin = os.environ.get("EDGE_TTS_BIN")
    if env_bin and Path(env_bin).exists():
        return env_bin
    repo_root = Path(__file__).resolve().parents[3]
    for candidate in (
        repo_root / ".venv" / "bin" / "edge-tts",
        repo_root / ".venv" / "Scripts" / "edge-tts.exe",
    ):
        if candidate.exists():
            return str(candidate)
    found = shutil.which("edge-tts")
    if found:
        return found
    raise SystemExit(
        "edge-tts not found. Run ./setup.sh from the repo root "
        "(creates .venv with edge-tts), or set EDGE_TTS_BIN."
    )


EDGE_TTS = _find_edge_tts()

# Locked voice cast & per-character studio mastering (zero harsh robot artifacts)
VOICE_CAST = {
    "narrator": {
        "voice": "hi-IN-SwaraNeural",
        "af": "highpass=f=85,equalizer=f=190:t=q:w=1.2:g=2.4,equalizer=f=3200:t=q:w=1.4:g=1.4,equalizer=f=6800:t=q:w=2.0:g=-2.5,acompressor=threshold=-20dB:ratio=2.5:attack=12:release=140:makeup=2,aecho=0.8:0.86:26|44:0.07|0.04",
        "gain": 1.00,
    },
    "krishna": {
        "voice": "en-US-AndrewMultilingualNeural",
        "af": "highpass=f=75,equalizer=f=170:t=q:w=1.1:g=2.8,equalizer=f=3000:t=q:w=1.4:g=1.4,acompressor=threshold=-20dB:ratio=2.4:attack=14:release=150:makeup=2,aecho=0.8:0.88:34|58:0.10|0.06",
        "gain": 1.04,
    },
    "ravanketu": {
        "voice": "hi-IN-MadhurNeural",
        "af": "asetrate=24000*0.86,aresample=48000,atempo=1.08,highpass=f=58,equalizer=f=110:t=q:w=1.0:g=4.5,equalizer=f=2200:t=q:w=1.3:g=1.8,acompressor=threshold=-18dB:ratio=3.2:attack=8:release=120:makeup=2.5,aecho=0.8:0.85:48|88:0.15|0.09",
        "gain": 1.12,
    },
    "shiva": {
        "voice": "en-US-BrianMultilingualNeural",
        "af": "asetrate=24000*0.91,aresample=48000,atempo=1.06,highpass=f=62,equalizer=f=130:t=q:w=1.0:g=3.5,acompressor=threshold=-20dB:ratio=2.5:attack=15:release=160:makeup=2,aecho=0.8:0.90:65|125:0.19|0.12",
        "gain": 1.08,
    },
    "rishi": {
        "voice": "hi-IN-MadhurNeural",
        "af": "asetrate=24000*0.95,aresample=48000,atempo=1.02,highpass=f=82,equalizer=f=190:t=q:w=1.2:g=2.0,equalizer=f=2900:t=q:w=1.4:g=1.4,acompressor=threshold=-20dB:ratio=2.6:attack=12:release=140:makeup=2,aecho=0.8:0.86:28|46:0.08|0.04",
        "gain": 1.02,
    },
    "devyani": {
        "voice": "en-US-AvaMultilingualNeural",
        "af": "highpass=f=105,equalizer=f=260:t=q:w=1.2:g=2.0,equalizer=f=3600:t=q:w=1.5:g=1.6,acompressor=threshold=-20dB:ratio=2.4:attack=12:release=135:makeup=2,aecho=0.8:0.86:24|40:0.07|0.04",
        "gain": 1.04,
    },
}


def _load_shared_voice_cast() -> None:
    """Merge animations/cartoon-common/voice_cast.json over the built-in cast.

    This is the generalized cartoon cast (kaalvakra, brahma, hanuman, child,
    anjana, surya, ...). Ravanketu speakers keep working unchanged; shared
    entries with the same name intentionally win so voices stay locked
    across series. Hindi dialogue/narration only.
    """
    cast_path = Path(__file__).resolve().parents[2] / "cartoon-common" / "voice_cast.json"
    if not cast_path.exists():
        return
    shared = json.loads(cast_path.read_text(encoding="utf-8"))
    for name, cfg in shared.items():
        if name.startswith("_"):
            continue
        VOICE_CAST[name] = cfg


_load_shared_voice_cast()


def smoothstep(e0, e1, x):
    u = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def synth_line(speaker, text, out_wav: Path):
    if speaker not in VOICE_CAST:
        raise SystemExit(
            f"Unknown speaker '{speaker}'. Known cast: {', '.join(sorted(VOICE_CAST))}. "
            "Add the character to animations/cartoon-common/voice_cast.json."
        )
    cfg = VOICE_CAST[speaker]
    raw_mp3 = out_wav.with_suffix(".raw.mp3")
    if not raw_mp3.exists() or raw_mp3.stat().st_size < 1000:
        import time
        for attempt in range(4):
            try:
                subprocess.run(
                    [EDGE_TTS, "--text", text, "--voice", cfg["voice"], "--write-media", str(raw_mp3)],
                    check=True,
                )
                if raw_mp3.exists() and raw_mp3.stat().st_size >= 1000:
                    break
            except subprocess.CalledProcessError:
                raw_mp3.unlink(missing_ok=True)
                if attempt == 3:
                    raise
                time.sleep(2.5 * (attempt + 1))
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(raw_mp3),
            "-af", cfg["af"],
            "-ar", str(SR), "-ac", "2", "-f", "wav", str(out_wav),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(str(out_wav), "rb") as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float64) / 32768.0
        pcm = pcm.reshape(-1, wf.getnchannels())
    # Peak normalize line gently before mixing
    pk = np.max(np.abs(pcm)) + 1e-9
    pcm = (pcm / pk) * 0.84 * cfg["gain"]
    return pcm


def add_stereo(L, R, at_s, sig_l, sig_r=None):
    if sig_r is None:
        sig_r = sig_l
    i0 = int(at_s * SR)
    N = len(L)
    if i0 < 0 or i0 >= N:
        return
    ln = min(len(sig_l), N - i0)
    if ln <= 0:
        return
    L[i0 : i0 + ln] += sig_l[:ln]
    R[i0 : i0 + ln] += sig_r[:ln]


def add_bell(L, R, at_s, freq=523.25, dur=2.8, amp=0.065):
    n = int(dur * SR)
    u = np.arange(n) / SR
    sig = (
        np.sin(2 * np.pi * freq * u) * np.exp(-u / 1.1)
        + 0.45 * np.sin(2 * np.pi * freq * 2.004 * u) * np.exp(-u / 0.65)
        + 0.20 * np.sin(2 * np.pi * freq * 3.01 * u) * np.exp(-u / 0.35)
    ) * amp
    add_stereo(L, R, at_s, sig * 0.96, sig * 1.04)


def add_drum_hit(L, R, at_s, amp=0.28, f0=115.0, f1=42.0, dur=0.45):
    n = int(dur * SR)
    u = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(f0 * np.exp(-u * 7.5) + f1) / SR
    sig = np.sin(ph) * np.exp(-u / (dur * 0.45)) * amp
    add_stereo(L, R, at_s, sig, sig)


def add_thunder(L, R, at_s, amp=0.38, seed=99):
    rng = np.random.default_rng(seed)
    n = int(2.6 * SR)
    u = np.arange(n) / SR
    crack = rng.normal(0, 1, n) * np.exp(-u / 0.14) * 0.45
    rumble = np.convolve(rng.normal(0, 1, n), np.ones(190) / 190, mode="same") * np.exp(-u / 1.15) * 3.2
    sub = np.sin(2 * np.pi * np.cumsum(68 * np.exp(-u * 2.2) + 32) / SR) * np.exp(-u / 0.55) * 0.42
    sig = (crack + rumble + sub) * amp
    add_stereo(L, R, at_s, sig * 0.95, sig * 1.05)


def add_energy_blast(L, R, at_s, amp=0.30, seed=55):
    rng = np.random.default_rng(seed)
    n = int(1.1 * SR)
    u = np.arange(n) / SR
    sw = np.sin(2 * np.pi * np.cumsum(380 * np.exp(-u * 3.6) + 55) / SR) * np.exp(-u / 0.35)
    nz = np.convolve(rng.normal(0, 1, n), np.ones(28) / 28, mode="same") * np.exp(-u / 0.25) * 1.4
    sig = (sw * 0.65 + nz * 0.55) * amp
    add_stereo(L, R, at_s, sig * 0.92, sig * 1.08)


def add_flute_note(L, R, at_s, freq, dur=1.6, amp=0.042):
    n = int(dur * SR)
    u = np.arange(n) / SR
    vib = 1.0 + 0.008 * np.sin(2 * np.pi * 5.2 * u) * np.clip(u / 0.3, 0, 1)
    ph = 2 * np.pi * np.cumsum(freq * vib) / SR
    env = np.sin(np.pi * u / dur) ** 0.85
    sig = (np.sin(ph) + 0.18 * np.sin(ph * 2.0)) * env * amp
    add_stereo(L, R, at_s, sig * 0.95, sig * 1.05)


def build_episode(script_path: Path):
    cfg = json.loads(script_path.read_text(encoding="utf-8"))
    out_dir = script_path.parent
    aud_dir = out_dir / "audio"
    aud_dir.mkdir(exist_ok=True)

    # 1. Synthesize all spoken lines & pack with clean dramatic pauses
    cursor = float(cfg.get("title_lead", 2.2))
    placements = []
    for i, item in enumerate(cfg["lines"]):
        spk = item["speaker"]
        txt = item["text"]
        pause_after = float(item.get("pause", 0.55))
        wav_path = aud_dir / f"line_{i:02d}_{spk}.wav"
        pcm = synth_line(spk, txt, wav_path)
        dur = len(pcm) / SR
        placements.append({
            "index": i,
            "speaker": spk,
            "text": txt,
            "start": round(cursor, 3),
            "end": round(cursor + dur, 3),
            "dur": round(dur, 3),
            "pcm": pcm,
        })
        cursor += dur + pause_after

    end_pad = float(cfg.get("end_pad", 3.6))
    min_dur = float(cfg.get("min_duration", 40.5))
    total_dur = max(min_dur, round(cursor + end_pad, 2))

    # Build full stereo master buffers
    N = int(total_dur * SR)
    t = np.arange(N, dtype=np.float64) / SR
    L = np.zeros(N, dtype=np.float64)
    R = np.zeros(N, dtype=np.float64)

    # Speaking mask for gentle ducking so every Hindi word is crystal clear!
    speak_mask = np.zeros(N, dtype=np.float64)
    for pl in placements:
        s = smoothstep(pl["start"] - 0.25, pl["start"] + 0.08, t) * (1.0 - smoothstep(pl["end"] - 0.05, pl["end"] + 0.30, t))
        speak_mask = np.maximum(speak_mask, s)
    duck = 1.0 - 0.48 * speak_mask

    # 2. Mood-specific mythological music bed & SFX
    mood = cfg.get("mood", "epic")
    rng = np.random.default_rng(cfg.get("seed", 42))
    env_all = np.clip(t / 1.5, 0, 1) * np.clip((total_dur - t) / 2.0, 0, 1)

    if mood == "penance":
        drone = (0.065 * np.sin(2 * np.pi * 65.41 * t) + 0.04 * np.sin(2 * np.pi * 98.0 * t)) * env_all
        wind = np.convolve(rng.normal(0, 1, N), np.ones(110) / 110, mode="same") * 0.16 * env_all
        L += (drone + wind) * duck
        R += (drone + wind * 0.96) * duck
        for ts in [2.6, 8.8, 16.5]:
            add_thunder(L, R, ts, amp=0.34, seed=int(ts * 10))
        add_bell(L, R, 0.2, 392.0, 3.2, 0.075)
        add_bell(L, R, total_dur * 0.48, 523.25, 3.5, 0.08)
        add_energy_blast(L, R, total_dur * 0.62, amp=0.28)
        add_bell(L, R, total_dur - 3.8, 261.63, 3.6, 0.085)

    elif mood == "rise":
        drone = (0.075 * np.sin(2 * np.pi * 55.0 * t) + 0.045 * np.sin(2 * np.pi * 82.41 * t)) * env_all
        fire = np.convolve(rng.normal(0, 1, N), np.ones(24) / 24, mode="same") * 0.11 * env_all
        L += (drone + fire) * duck
        R += (drone + fire * 0.94) * duck
        # Dark war drums
        for dt in np.arange(1.2, total_dur - 1.5, 1.35):
            add_drum_hit(L, R, float(dt), amp=0.22 * (0.7 + 0.3 * np.sin(dt)))
        add_energy_blast(L, R, total_dur * 0.52, amp=0.34)
        add_bell(L, R, 0.15, 293.66, 2.8, 0.065)

    elif mood == "krishna":
        drone = (0.055 * np.sin(2 * np.pi * 73.42 * t) + 0.036 * np.sin(2 * np.pi * 110.0 * t)) * env_all
        L += drone * duck
        R += drone * duck
        # Gentle Indian bansuri notes in first half (Dwarka)
        notes = [(0.8, 587.33), (2.9, 659.25), (5.2, 739.99), (8.0, 659.25), (11.2, 587.33), (14.4, 440.0)]
        for nt, nf in notes:
            if nt < total_dur * 0.52:
                add_flute_note(L, R, nt, nf, 2.0, 0.045)
        add_bell(L, R, 0.2, 587.33, 3.0, 0.06)
        # War drums + energy clashes in second half
        for dt in np.arange(total_dur * 0.54, total_dur - 1.2, 0.95):
            add_drum_hit(L, R, float(dt), amp=0.26)
        add_energy_blast(L, R, total_dur * 0.65, amp=0.32)
        add_energy_blast(L, R, total_dur * 0.78, amp=0.30)

    elif mood == "secret":
        drone = (0.06 * np.sin(2 * np.pi * 61.74 * t) + 0.036 * np.sin(2 * np.pi * 92.5 * t)) * env_all
        wind = np.convolve(rng.normal(0, 1, N), np.ones(140) / 140, mode="same") * 0.14 * env_all
        L += (drone + wind) * duck
        R += (drone + wind * 0.92) * duck
        add_flute_note(L, R, 1.0, 493.88, 2.4, 0.04)
        add_flute_note(L, R, 6.2, 440.0, 2.2, 0.04)
        add_bell(L, R, total_dur * 0.52, 329.63, 3.4, 0.07)
        for dt in np.arange(total_dur * 0.45, total_dur * 0.68, 1.15):
            add_drum_hit(L, R, float(dt), amp=0.24)
        add_thunder(L, R, total_dur * 0.72, amp=0.32, seed=77)

    elif mood == "finale":
        # Dark battle first half -> radiant triumphant D-major resolution!
        dark_env = (1.0 - smoothstep(total_dur * 0.52, total_dur * 0.62, t)) * env_all
        triumph_env = smoothstep(total_dur * 0.55, total_dur * 0.68, t) * env_all
        dark_d = (0.07 * np.sin(2 * np.pi * 55.0 * t) + 0.04 * np.sin(2 * np.pi * 82.41 * t)) * dark_env
        tri_d = (
            0.045 * np.sin(2 * np.pi * 146.83 * t)
            + 0.038 * np.sin(2 * np.pi * 220.0 * t)
            + 0.032 * np.sin(2 * np.pi * 293.66 * t)
            + 0.025 * np.sin(2 * np.pi * 369.99 * t)
        ) * triumph_env
        L += (dark_d + tri_d) * duck
        R += (dark_d + tri_d * 0.96) * duck
        # Battle percussion & chakra climax!
        for dt in np.arange(1.0, total_dur * 0.46, 0.78):
            add_drum_hit(L, R, float(dt), amp=0.28)
        add_energy_blast(L, R, total_dur * 0.30, amp=0.34)
        # Golden Sudarshan Chakra spin hum & flash!
        add_energy_blast(L, R, total_dur * 0.48, amp=0.45, seed=88)
        add_bell(L, R, total_dur * 0.49, 587.33, 4.0, 0.095)
        for nt, nf in [(total_dur * 0.62, 587.33), (total_dur * 0.70, 659.25), (total_dur * 0.78, 739.99), (total_dur * 0.86, 587.33)]:
            add_flute_note(L, R, nt, nf, 2.2, 0.05)

    # 3. Mix all voice lines upfront and crystal clear
    for pl in placements:
        add_stereo(L, R, pl["start"], pl["pcm"][:, 0], pl["pcm"][:, 1])

    stereo = np.stack([L, R], axis=1)
    stereo = np.tanh(stereo * 1.05)
    pk = np.max(np.abs(stereo)) + 1e-9
    stereo = (stereo / pk) * 0.90

    out_wav = out_dir / "soundtrack.wav"
    pcm_out = (np.clip(stereo, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm_out.tobytes())

    timing = {
        "duration": total_dur,
        "lines": [
            {k: v for k, v in pl.items() if k != "pcm"}
            for pl in placements
        ],
    }
    (out_dir / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Built {out_wav} | duration={total_dur:.2f}s | last_line_end={placements[-1]['end']:.2f}s | tail={total_dur - placements[-1]['end']:.2f}s")
    for pl in placements:
        print(f"  [{pl['start']:5.2f}s -> {pl['end']:5.2f}s] {pl['speaker']:10s} ({pl['dur']:.2f}s)")


if __name__ == "__main__":
    build_episode(Path(sys.argv[1]))
