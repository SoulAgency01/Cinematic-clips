#!/usr/bin/env python3
"""Procedural copyright-free dark cinematic BGM generator.

Generates a lightweight 15-second loopable dark sub-bass / synth-pulse bed
into assets/bgm/cinematic_pulse.wav (<250 KB) using only Python stdlib,
and mirrors it into public/assets/bgm/cinematic_pulse.wav.
"""
from __future__ import annotations

import math
import shutil
import struct
import wave
from pathlib import Path

SR = 8000          # Ideal bandwidth for dark sub-bass/synth pulse; 15s mono 16-bit = ~234 KB (<250 KB)
DURATION_SEC = 15.0
OUT_NAME = "cinematic_pulse.wav"


def soft_clip(x: float) -> float:
    return math.tanh(x)


def generate_samples() -> list[float]:
    n = int(SR * DURATION_SEC)
    # 120 BPM => 2 beats/sec => 30 beats in 15.0s (seamless loop!)
    beat_hz = 2.0
    bar_sec = 4.0 / beat_hz  # 2.0s per bar -> wait, 15s is 7.5 bars, use 3.0s harmonic cycle (5 exact cycles = 15.0s)
    # Fundamental chord progression: 5 x 3.0s = 15.0s exact loop
    # D1 (36.71 Hz) -> Bb0/C#1 dark tension shift -> A0/D1 resolution
    roots = [
        (0.0, 6.0, 36.708),   # D1
        (6.0, 9.0, 41.203),   # E1
        (9.0, 12.0, 32.703),  # C1
        (12.0, 15.0, 36.708), # D1 (loops cleanly back to 0.0)
    ]

    out: list[float] = []
    sub_phase = 0.0
    pulse_phase = 0.0
    drone_phase = 0.0
    fifth_phase = 0.0

    # Gentle low-pass state for warm analog feel
    lp = 0.0
    for i in range(n):
        t = i / SR

        root = 36.708
        for a, b, f in roots:
            if a <= t < b:
                root = f
                break

        # Sub-bass heartbeat pulse (120 BPM quarter-note swell, loop-aligned)
        beat_pos = (t * beat_hz) % 1.0
        kick_env = math.exp(-beat_pos * 5.2) * (1.0 - math.exp(-beat_pos * 40.0))
        kick_freq = 44.0 + 48.0 * math.exp(-beat_pos * 18.0)

        # Eighth-note rhythmic synth bass pulse
        eighth_pos = (t * beat_hz * 2.0) % 1.0
        pulse_env = (0.35 + 0.65 * math.exp(-eighth_pos * 6.0)) * (
            0.78 + 0.22 * math.sin(2.0 * math.pi * t / DURATION_SEC)
        )

        # Slow dark cinematic pad swell (integer cycles in 15.0s for seamless loop)
        pad_lfo = 0.6 + 0.4 * math.sin(2.0 * math.pi * (2.0 / DURATION_SEC) * t - math.pi / 2.0)

        sub_phase += 2.0 * math.pi * kick_freq / SR
        pulse_phase += 2.0 * math.pi * (root * 2.0) / SR
        drone_phase += 2.0 * math.pi * root / SR
        fifth_phase += 2.0 * math.pi * (root * 1.4983) / SR  # Perfect fifth

        kick = math.sin(sub_phase) * kick_env * 0.45
        drone = math.sin(drone_phase) * 0.36
        # Warm saw-ish pulse harmonic stack
        pulse_raw = (
            math.sin(pulse_phase) * 0.6
            + math.sin(pulse_phase * 2.0) * 0.25
            + math.sin(pulse_phase * 3.0) * 0.12
        )
        pulse = pulse_raw * pulse_env * 0.28
        pad = (math.sin(fifth_phase) * 0.18 + math.sin(drone_phase * 4.0) * 0.08) * pad_lfo

        # Subtle low-pass filter sweep
        cutoff = 0.14 + 0.08 * math.sin(2.0 * math.pi * (3.0 / DURATION_SEC) * t)
        mixed = drone + kick + pulse + pad
        lp += cutoff * (mixed - lp)
        sample = soft_clip((lp * 0.8 + kick * 0.45) * 1.15)
        out.append(sample)

    # Tiny 20ms crossfade/taper at edges to eliminate loop click
    fade_n = int(SR * 0.02)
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
    out_path = root / "assets" / "bgm" / OUT_NAME
    samples = generate_samples()
    write_wav(out_path, samples)
    size_kb = out_path.stat().st_size / 1024.0
    print(f"[BGM] Generated {out_path} ({DURATION_SEC:.1f}s @ {SR}Hz mono, {size_kb:.1f} KB)")

    pub_path = root / "public" / "assets" / "bgm" / OUT_NAME
    pub_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(out_path, pub_path)
    print(f"[BGM] Mirrored to {pub_path}")


if __name__ == "__main__":
    main()
