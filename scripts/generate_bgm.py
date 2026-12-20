#!/usr/bin/env python3
"""Procedural copyright-free dark cinematic BGM generator.

Generates lightweight 15-second loopable mono WAV beds (<250 KB each) using only Python stdlib:
- assets/bgm/cinematic_pulse.wav  (Stage 1.5 dark sub-bass synth pulse)
- assets/bgm/vault_tension.wav    (Stage 2 noir thriller sub-bass drone + clock-tick percussion)
Mirrors both to public/assets/bgm/.
"""
from __future__ import annotations

import math
import random
import shutil
import struct
import wave
from pathlib import Path

SR = 8000  # 15.0s @ 8000Hz mono 16-bit PCM = 234.4 KB (<250 KB)
DURATION_SEC = 15.0


def soft_clip(x: float) -> float:
    return math.tanh(x)


def generate_cinematic_pulse() -> list[float]:
    n = int(SR * DURATION_SEC)
    beat_hz = 2.0
    roots = [
        (0.0, 6.0, 36.708),
        (6.0, 9.0, 41.203),
        (9.0, 12.0, 32.703),
        (12.0, 15.0, 36.708),
    ]
    out: list[float] = []
    sub_phase = pulse_phase = drone_phase = fifth_phase = lp = 0.0
    for i in range(n):
        t = i / SR
        root = 36.708
        for a, b, f in roots:
            if a <= t < b:
                root = f
                break
        beat_pos = (t * beat_hz) % 1.0
        kick_env = math.exp(-beat_pos * 5.2) * (1.0 - math.exp(-beat_pos * 40.0))
        kick_freq = 44.0 + 48.0 * math.exp(-beat_pos * 18.0)
        eighth_pos = (t * beat_hz * 2.0) % 1.0
        pulse_env = (0.35 + 0.65 * math.exp(-eighth_pos * 6.0)) * (
            0.78 + 0.22 * math.sin(2.0 * math.pi * t / DURATION_SEC)
        )
        pad_lfo = 0.6 + 0.4 * math.sin(2.0 * math.pi * (2.0 / DURATION_SEC) * t - math.pi / 2.0)
        sub_phase += 2.0 * math.pi * kick_freq / SR
        pulse_phase += 2.0 * math.pi * (root * 2.0) / SR
        drone_phase += 2.0 * math.pi * root / SR
        fifth_phase += 2.0 * math.pi * (root * 1.4983) / SR
        kick = math.sin(sub_phase) * kick_env * 0.45
        drone = math.sin(drone_phase) * 0.36
        pulse_raw = (
            math.sin(pulse_phase) * 0.6
            + math.sin(pulse_phase * 2.0) * 0.25
            + math.sin(pulse_phase * 3.0) * 0.12
        )
        pulse = pulse_raw * pulse_env * 0.28
        pad = (math.sin(fifth_phase) * 0.18 + math.sin(drone_phase * 4.0) * 0.08) * pad_lfo
        cutoff = 0.14 + 0.08 * math.sin(2.0 * math.pi * (3.0 / DURATION_SEC) * t)
        lp += cutoff * ((drone + kick + pulse + pad) - lp)
        out.append(soft_clip((lp * 0.8 + kick * 0.45) * 1.15))
    fade_n = int(SR * 0.02)
    for i in range(fade_n):
        w = i / fade_n
        out[i] *= w
        out[n - 1 - i] *= w
    return out


def generate_vault_tension() -> list[float]:
    """Dark noir sub-bass drone + eerie dissonant pulse + exact 1 Hz / 2 Hz clock-tick percussion."""
    rng = random.Random(45)
    n = int(SR * DURATION_SEC)
    out: list[float] = []
    drone_p = detune_p = sub_p = lp = 0.0
    for i in range(n):
        t = i / SR
        # Deep ominous C1/C#1 beating tension drone
        lfo = 0.65 + 0.35 * math.sin(2.0 * math.pi * (1.0 / DURATION_SEC) * t)
        drone_p += 2.0 * math.pi * 34.65 / SR   # C#1
        detune_p += 2.0 * math.pi * 36.71 / SR  # D1 (subtle ominous beating)
        drone = (math.sin(drone_p) * 0.45 + math.sin(detune_p) * 0.28 + math.sin(drone_p * 3.0) * 0.10) * lfo

        # Subtle slow sub pulse every 1.5s (10 exact cycles in 15.0s)
        pulse_pos = (t * (1.0 / 1.5)) % 1.0
        pulse_env = math.exp(-pulse_pos * 4.2) * (1.0 - math.exp(-pulse_pos * 42.0))
        sub_p += 2.0 * math.pi * (42.0 + 26.0 * math.exp(-pulse_pos * 14.0)) / SR
        sub = math.sin(sub_p) * pulse_env * 0.46

        # Crisp ticking clock percussion every 0.5s (alternating tick / tock!)
        half_pos = (t * 2.0) % 1.0
        tick_idx = int(t * 2.0)
        tick_freq = 2250.0 if (tick_idx % 2 == 0) else 1780.0
        tick_env = math.exp(-half_pos * 65.0)
        tick = (
            math.sin(2.0 * math.pi * tick_freq * half_pos) * 0.30
            + rng.uniform(-1.0, 1.0) * 0.18
        ) * tick_env * (0.85 if tick_idx % 2 == 0 else 0.62)

        mixed = drone * 0.65 + sub * 0.55
        lp += 0.12 * (mixed - lp)
        out.append(soft_clip((lp + tick * 0.58) * 1.2))

    fade_n = int(SR * 0.025)
    for i in range(fade_n):
        w = i / fade_n
        out[i] *= w
        out[n - 1 - i] *= w
    return out


def write_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = min(1.0, 0.88 / peak)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray()
        for s in samples:
            val = max(-32767, min(32767, int(s * scale * 32767)))
            buf += struct.pack("<h", val)
        wf.writeframes(bytes(buf))


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out_dir = root / "assets" / "bgm"
    pub_dir = root / "public" / "assets" / "bgm"
    out_dir.mkdir(parents=True, exist_ok=True)
    pub_dir.mkdir(parents=True, exist_ok=True)

    tracks = {
        "cinematic_pulse.wav": generate_cinematic_pulse,
        "vault_tension.wav": generate_vault_tension,
    }
    for name, fn in tracks.items():
        path = out_dir / name
        write_wav(path, fn())
        size_kb = path.stat().st_size / 1024.0
        print(f"[BGM] Generated {path} ({DURATION_SEC:.1f}s @ {SR}Hz mono, {size_kb:.1f} KB)")
        shutil.copy2(path, pub_dir / name)
        print(f"[BGM] Mirrored to {pub_dir / name}")


if __name__ == "__main__":
    main()
