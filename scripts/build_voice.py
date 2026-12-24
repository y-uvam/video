#!/usr/bin/env python3
"""Build an episode soundtrack: Hindi voices + ducked music + SFX, loudness-normalized.

Usage:
    .venv/bin/python scripts/build_voice.py animations/<episode>/episode.json
    .venv/bin/python scripts/build_voice.py animations/<episode>          (folder ok)

Reads dialogue timing/emotion from episode.json (preferred — subtitles and
mouth flap stay in sync), voice cast + emotion presets from
animations/cartoon-common/voice_cast.json, music mood from the episode
profile (animations/cartoon-common/profiles.json). Writes
animations/<episode>/soundtrack.wav + timing.json. Voice lines are cached by
content hash in animations/<episode>/audio-cache/ so re-runs are fast and
only changed lines re-synthesize.

Per-line emotion (dialogue.emotion: panic/excited/happy/surprised/sad/
sleepy/angry/warm) adjusts Edge TTS rate+pitch. Music ducks under dialogue.
SFX hooks: shot.sfx = ["pop"|"chime"|"whoosh"|"boing"|"drum"|"slide"|"page"]
plus automatic hooks for doorWipe/pop transitions, impact/sparkles FX and
door props. Final mix normalized to ~-16 LUFS, true peak <= -1 dB.
"""
import asyncio
import hashlib
import json
import os
import re
import ssl
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SR = 48000


def die(msg, nxt):
    print(f"ERROR: {msg}\nNext step: {nxt}", file=sys.stderr)
    sys.exit(2)


try:
    import numpy as np
except ImportError:
    die("numpy is not installed in this Python.", "run ./setup.sh, then use .venv/bin/python")


def load_json(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def pct_add(a, b):
    """'+8%' + '+18%' -> '+26%' (Edge TTS rate/pitch strings)."""
    def val(x):
        m = re.match(r"([+-]?\d+)", str(x or "+0"))
        return int(m.group(1)) if m else 0
    unit = "Hz" if "Hz" in str(a) or "Hz" in str(b) else "%"
    v = val(a) + val(b)
    return f"{v:+d}{unit}"


async def synth_edge(text, voice, pitch, rate, out_mp3):
    try:
        import aiohttp
        import edge_tts
        import edge_tts.communicate as comm
    except ImportError:
        die("edge-tts is not installed in this Python.", "run ./setup.sh, then use .venv/bin/python")
    ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE") or None)
    comm.SSL_CTX = ctx
    last = None
    for attempt in range(3):
        try:
            conn = aiohttp.TCPConnector(ssl=ctx)
            c = edge_tts.Communicate(text, voice, pitch=pitch, rate=rate,
                                     connector=conn, proxy=os.environ.get("https_proxy"))
            await c.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 800:
                return
            raise RuntimeError("empty TTS output")
        except Exception as exc:  # noqa: BLE001
            last = exc
            await asyncio.sleep(1.5 * (attempt + 1))
    die(f"Edge TTS failed for line {text[:30]!r}: {last}",
        "check internet/proxy, then re-run (cached lines are kept)")


def ffmpeg(args, **kw):
    return subprocess.run(["ffmpeg", "-y", "-v", "error", *args], check=True, **kw)


def read_wav(path):
    with wave.open(str(path)) as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float64) / 32768.0
        return pcm.reshape(-1, wf.getnchannels())


def line_pcm(ep_dir, speaker, text, cast, emotion_presets, emotion, window):
    cfg = cast.get(speaker) or cast.get("narrator")
    if not cfg:
        die(f"no voice cast entry for speaker '{speaker}'",
            "add it to animations/cartoon-common/voice_cast.json")
    emo = emotion_presets.get(emotion or "neutral", {})
    pitch = pct_add(cfg.get("pitch", "+0Hz"), emo.get("pitch", "+0Hz"))
    rate = pct_add(cfg.get("rate", "+0%"), emo.get("rate", "+0%"))
    key = hashlib.sha1(f"{speaker}|{text}|{cfg['voice']}|{pitch}|{rate}".encode()).hexdigest()[:14]
    cache = ep_dir / "audio-cache"
    cache.mkdir(exist_ok=True)
    mp3 = cache / f"{speaker}-{key}.mp3"
    if not (mp3.exists() and mp3.stat().st_size > 800):
        asyncio.run(synth_edge(text, cfg["voice"], pitch, rate, mp3))
    wav = cache / f"{speaker}-{key}.wav"
    # Trim silence, apply character mastering, fit the dialogue window.
    af = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03," \
         "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse"
    if cfg.get("af"):
        af += "," + cfg["af"]
    ffmpeg(["-i", str(mp3), "-af", af, "-ar", str(SR), "-ac", "2", str(wav)])
    pcm = read_wav(wav)
    dur = len(pcm) / SR
    if window and dur > window + 0.3:
        tempo = min(1.3, dur / window)
        fitted = cache / f"{speaker}-{key}-fit.wav"
        ffmpeg(["-i", str(wav), "-af", f"atempo={tempo:.3f}", "-ar", str(SR), "-ac", "2", str(fitted)])
        pcm = read_wav(fitted)
        dur = len(pcm) / SR
        if dur > window + 0.35:
            print(f"  WARN line '{text[:28]}…' is {dur:.1f}s for a {window:.1f}s window — shorten the line or widen the shot")
    pk = np.max(np.abs(pcm)) + 1e-9
    return pcm / pk * 0.86 * float(cfg.get("gain", 1.0)), dur


# ---------------------------------------------------------------- music/SFX
def tone(freq, dur, amp=0.05, kind="pluck"):
    t = np.arange(int(dur * SR)) / SR
    env = np.exp(-t * 4.2) if kind == "pluck" else np.minimum(1, t * 24) * np.exp(-t * 1.1)
    return (np.sin(2 * np.pi * freq * t) + 0.32 * np.sin(2 * np.pi * freq * 2 * t)
            + 0.1 * np.sin(2 * np.pi * freq * 3 * t)) * env * amp


def music_track(mood, dur, seed=7):
    n = int(dur * SR)
    t = np.arange(n) / SR
    mix = np.zeros((n, 2))
    env = np.clip(t / 1.2, 0, 1) * np.clip((dur - t) / 1.8, 0, 1)

    def add(sig, at, gain=1.0):
        i = int(at * SR)
        if sig.ndim == 1:
            sig = np.column_stack([sig, sig])
        j = min(n, i + len(sig))
        if j > i:
            mix[i:j] += sig[:j - i] * gain

    if mood == "kids-cheerful":
        notes = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33]
        tt, k = 0.08, 0
        while tt < dur - 0.3:
            add(tone(notes[k % len(notes)], 0.5, 0.05), tt)
            if k % 4 == 0:
                add(tone(130.81 if (k // 4) % 2 == 0 else 98.0, 1.3, 0.045, "soft"), tt)
            tt += 0.42; k += 1
    elif mood == "dark-pulse":
        drone = (0.07 * np.sin(2 * np.pi * 55 * t) + 0.04 * np.sin(2 * np.pi * 82.41 * t)) * env
        mix[:, 0] += drone; mix[:, 1] += drone * 0.96
        tt = 0.6
        while tt < dur - 0.8:
            d = np.arange(int(0.4 * SR)) / SR
            add(np.sin(2 * np.pi * np.cumsum(110 * np.exp(-d * 7) + 42) / SR) * np.exp(-d / 0.16) * 0.2, tt)
            tt += 0.92
    else:  # mythology-epic (default)
        drone = (0.055 * np.sin(2 * np.pi * 73.42 * t) + 0.036 * np.sin(2 * np.pi * 110 * t)) * env
        mix[:, 0] += drone; mix[:, 1] += drone
        flute = [587.33, 659.25, 739.99, 659.25, 587.33, 440.0, 493.88, 587.33]
        tt, k = 0.7, 0
        while tt < dur - 1.2:
            f = flute[k % len(flute)]
            d = np.arange(int(1.7 * SR)) / SR
            vib = 1 + 0.008 * np.sin(2 * np.pi * 5.2 * d)
            add(np.sin(2 * np.pi * np.cumsum(f * vib) / SR) * np.sin(np.pi * d / 1.7) ** 0.85 * 0.04, tt)
            if k % 4 == 3:
                add(tone(392.0, 2.6, 0.05, "soft"), tt)
            tt += 2.3; k += 1
    return mix


def sfx(kind, seed=7):
    rng = np.random.default_rng(seed)
    if kind == "chime":
        out = np.zeros(int(1.1 * SR))
        for i, f in enumerate([1046.5, 1318.5, 1568.0, 2093.0]):
            sig = tone(f, 0.7, 0.085)
            j = int(i * 0.09 * SR)
            out[j:j + len(sig)] += sig[:len(out) - j]
        return out
    if kind == "pop":
        t = np.arange(int(0.18 * SR)) / SR
        return np.sin(2 * np.pi * (520 * np.exp(-t * 9) + 180) * t) * np.exp(-t * 15) * 0.32
    if kind == "boing":
        t = np.arange(int(0.45 * SR)) / SR
        f = 180 + 260 * np.abs(np.sin(t * 14)) * np.exp(-t * 3)
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5) * 0.22
    if kind == "whoosh":
        n = int(0.85 * SR)
        nz = np.convolve(rng.normal(0, 1, n), np.ones(150) / 150, mode="same")
        return nz * np.sin(np.linspace(0, np.pi, n)) ** 2 * 0.55
    if kind == "drum":
        t = np.arange(int(0.5 * SR)) / SR
        return np.sin(2 * np.pi * np.cumsum(120 * np.exp(-t * 7.5) + 42) / SR) * np.exp(-t / 0.18) * 0.3
    if kind == "slide":
        t = np.arange(int(0.8 * SR)) / SR
        return np.sin(2 * np.pi * np.cumsum(620 * np.exp(-t * 1.1)) / SR) * np.sin(np.linspace(0, np.pi, len(t))) ** 1.5 * 0.12
    if kind == "page":
        n = int(0.32 * SR)
        nz = np.convolve(rng.normal(0, 1, n), np.ones(24) / 24, mode="same")
        return nz * np.sin(np.linspace(0, np.pi, n)) * 0.28
    if kind == "thunder":
        n = int(2.2 * SR)
        nz = rng.normal(0, 1, n)
        crack = np.convolve(nz, np.ones(90) / 90, mode="same") * np.exp(-np.arange(n) / SR / 0.16)
        rumble = np.convolve(nz, np.ones(900) / 900, mode="same") * np.exp(-np.arange(n) / SR / 1.1)
        return (crack * 1.6 + rumble * 5.0) * 0.30
    if kind == "fire":
        n = int(2.6 * SR)
        nz = rng.normal(0, 1, n)
        body = np.convolve(nz, np.ones(240) / 240, mode="same")
        crackle = np.where(np.abs(nz) > 2.6, nz * 0.35, 0)
        env = np.minimum(1, np.arange(n) / (0.25 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.5 * SR))
        return (body * 2.4 + crackle) * env * 0.20
    if kind == "conch":
        dur = 2.4
        t = np.arange(int(dur * SR)) / SR
        f = 196.0 * (1 + 0.012 * np.sin(2 * np.pi * 5.5 * t))
        sig = (np.sin(2 * np.pi * np.cumsum(f) / SR)
               + 0.45 * np.sin(2 * np.pi * np.cumsum(f * 2.02) / SR)
               + 0.18 * np.sin(2 * np.pi * np.cumsum(f * 3.01) / SR))
        env = np.minimum(1, t / 0.22) * np.exp(-np.maximum(0, t - 1.5) / 0.45)
        return sig * env * 0.16
    if kind == "bell":
        dur = 2.6
        t = np.arange(int(dur * SR)) / SR
        sig = (np.sin(2 * np.pi * 659.25 * t) * np.exp(-t / 1.15)
               + 0.5 * np.sin(2 * np.pi * 659.25 * 2.004 * t) * np.exp(-t / 0.65)
               + 0.22 * np.sin(2 * np.pi * 659.25 * 3.01 * t) * np.exp(-t / 0.35))
        return sig * 0.14
    if kind == "drums":
        out = np.zeros(int(2.8 * SR))
        for i, at in enumerate([0, 0.42, 0.84, 1.26, 1.68, 2.1]):
            d = np.arange(int(0.42 * SR)) / SR
            hit = np.sin(2 * np.pi * np.cumsum(118 * np.exp(-d * 7.5) + 42) / SR) * np.exp(-d / 0.17) * 0.34
            j = int(at * SR)
            out[j:j + len(hit)] += hit[:len(out) - j]
        return out
    return np.zeros(1)


def main():
    if len(sys.argv) < 2:
        print(__doc__); return 2
    target = Path(sys.argv[1])
    ep_dir = target if target.is_dir() else target.parent
    ep_path = ep_dir / "episode.json"
    if not ep_path.exists():
        die(f"episode.json not found in {ep_dir}", "scaffold with ./scripts/new_episode.sh <name> [profile]")
    cfg = load_json(ep_path)
    cast = load_json(ROOT / "animations/cartoon-common/voice_cast.json")
    emotion_presets = cast.pop("_emotion_presets", {})
    cast.pop("_comment", None)
    profiles = load_json(ROOT / "animations/cartoon-common/profiles.json")
    profile = profiles.get(cfg.get("profile", "mythology"), {})
    mood = cfg.get("musicMood") or profile.get("musicMood", "mythology-epic")
    duration = float(cfg["duration"])
    n = int(duration * SR)

    # Dialogue lines with timing from episode.json
    lines = []
    for shot in cfg.get("shots", []):
        d = shot.get("dialogue") or {}
        if d.get("text"):
            lines.append({"speaker": d["speaker"], "text": d["text"],
                          "start": float(d["start"]), "end": float(d["end"]),
                          "emotion": d.get("emotion")})
    if not lines:
        die("no dialogue lines in episode.json", "add dialogue {speaker,text,start,end,emotion} to shots")

    mix = np.zeros((n, 2))
    speak = np.zeros(n)

    def add(sig, at, gain=1.0):
        i = int(at * SR)
        if sig.ndim == 1:
            sig = np.column_stack([sig, sig])
        j = min(n, i + len(sig))
        if j > i:
            mix[i:j] += sig[:j - i] * gain

    timing = []
    for i, ln in enumerate(lines, 1):
        window = max(0.4, ln["end"] - ln["start"])
        pcm, dur = line_pcm(ep_dir, ln["speaker"], ln["text"], cast, emotion_presets, ln["emotion"], window)
        add(pcm, ln["start"])
        s0, s1 = int(max(0, ln["start"] - 0.22) * SR), int(min(duration, ln["start"] + dur + 0.28) * SR)
        ramp = np.minimum(1, np.arange(s1 - s0) / (0.18 * SR)) * np.minimum(1, (s1 - s0 - np.arange(s1 - s0)) / (0.18 * SR))
        speak[s0:s1] = np.maximum(speak[s0:s1], ramp)
        timing.append({"line": i, **ln, "voiceDur": round(dur, 3)})
        print(f"  line {i:02d} {ln['speaker']:10s} {ln['start']:5.2f}s dur {dur:.2f}s [{ln['emotion'] or 'neutral'}]")

    # Music ducked under dialogue
    music = music_track(mood, duration, seed=int(cfg.get("seed", 7)))
    duck = (1.0 - 0.55 * speak)[:, None]
    mix += music * duck

    # SFX: explicit shot.sfx + automatic hooks
    for shot in cfg.get("shots", []):
        at = float(shot["start"]) + 0.05
        kinds = list(shot.get("sfx") or [])
        if shot.get("transition") == "doorWipe":
            kinds += ["whoosh", "chime"]
        if shot.get("transition") == "pop":
            kinds += ["pop"]
        if "impact" in (shot.get("fx") or []):
            kinds += ["drum"]
        if any(p.get("type") == "door" and p.get("appear") for p in shot.get("props") or []):
            kinds += ["chime", "whoosh"]
        if (shot.get("dialogue") or {}).get("emotion") == "sleepy":
            kinds += ["slide"]
        for k in kinds:
            add(sfx(k), at, 0.9)

    # Loudness normalize to ~-16 LUFS, true peak <= -1 dB (measured, linear gain)
    raw = ep_dir / "soundtrack-raw.wav"
    peak = np.max(np.abs(mix)) + 1e-9
    mix = mix / peak * 0.92
    with wave.open(str(raw), "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes((mix * 32767).astype(np.int16).tobytes())
    probe = subprocess.run(["ffmpeg", "-i", str(raw), "-af", "loudnorm=print_format=json", "-f", "null", "-"],
                           capture_output=True, text=True).stderr
    mi = re.search(r'"input_i"\s*:\s*"(-?[\d.]+)"', probe)
    mt = re.search(r'"input_tp"\s*:\s*"(-?[\d.]+)"', probe)
    out = ep_dir / "soundtrack.wav"
    if mi and mt:
        gain_db = min(-16.0 - float(mi.group(1)), -1.0 - float(mt.group(1)))
        ffmpeg(["-i", str(raw), "-af", f"volume={gain_db:.2f}dB", "-ar", str(SR), "-ac", "2", str(out)])
        print(f"  loudness {float(mi.group(1)):.1f} -> ~{-16.0 if gain_db == -16.0 - float(mi.group(1)) else float(mi.group(1)) + gain_db:.1f} LUFS (gain {gain_db:+.1f} dB)")
    else:
        raw.replace(out)
        print("  WARN loudness measure failed; soundtrack left unnormalized")
    raw.unlink(missing_ok=True)
    (ep_dir / "timing.json").write_text(json.dumps(
        {"duration": duration, "mood": mood, "lines": timing}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"soundtrack: {out} ({duration:.1f}s, mood={mood}, {len(lines)} lines)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
