#!/usr/bin/env python3
"""Procedural lightweight SFX generator for Dark Cultivation 2.5D Engine.

Generates tiny mono 44.1kHz 16-bit PCM WAV files (<150KB each) using only Python stdlib:
- assets/sfx/impact.wav  (sub-bass drop + crisp transient crack)
- assets/sfx/click.wav   (sharp mechanical/dao stasis lock click)
- assets/sfx/whoosh.wav  (band-shaped dark energy sweep)
"""
from __future__ import annotations

import math
import os
import random
import struct
import wave
from pathlib import Path

SR = 44100


def write_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = min(1.0, 0.92 / peak)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        frames = bytearray()
        for s in samples:
            val = max(-32767, min(32767, int(s * scale * 32767)))
            frames += struct.pack("<h", val)
        wf.writeframes(bytes(frames))
    size_kb = path.stat().st_size / 1024
    print(f"[SFX] Wrote {path} ({len(samples)/SR:.2f}s, {size_kb:.1f} KB)")


def make_impact() -> list[float]:
    rng = random.Random(42)
    dur = 0.72
    n = int(SR * dur)
    out: list[float] = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 140.0 * math.exp(-t * 6.5) + 34.0
        phase += 2.0 * math.pi * freq / SR
        sub = math.sin(phase) * math.exp(-t * 4.4)
        transient = (rng.uniform(-1.0, 1.0) * math.exp(-t * 48.0)) * 0.75
        body = math.sin(2.0 * math.pi * 88.0 * t) * math.exp(-t * 9.0) * 0.4
        out.append(math.tanh((sub + transient + body) * 1.4))
    return out


def make_click() -> list[float]:
    rng = random.Random(7)
    dur = 0.14
    n = int(SR * dur)
    out: list[float] = []
    for i in range(n):
        t = i / SR
        tick = math.sin(2.0 * math.pi * 1850.0 * t) * math.exp(-t * 80.0)
        metal = math.sin(2.0 * math.pi * 3420.0 * t) * math.exp(-t * 55.0) * 0.55
        snap = rng.uniform(-1.0, 1.0) * math.exp(-t * 140.0) * 0.65
        out.append(tick + metal + snap)
    return out


def make_whoosh() -> list[float]:
    rng = random.Random(99)
    dur = 0.58
    n = int(SR * dur)
    out: list[float] = []
    lp = 0.0
    hp_prev = 0.0
    for i in range(n):
        t = i / SR
        norm = t / dur
        env = math.sin(math.pi * norm) ** 1.6
        cutoff = 0.03 + 0.24 * math.sin(math.pi * norm)
        noise = rng.uniform(-1.0, 1.0)
        lp += cutoff * (noise - lp)
        hp = lp - hp_prev
        hp_prev = lp * 0.85
        rumble = math.sin(2.0 * math.pi * (95.0 + 180.0 * norm) * t) * 0.22
        out.append((hp * 1.9 + lp * 0.55 + rumble) * env)
    return out


def main() -> None:
    out_dir = Path(__file__).resolve().parent
    write_wav(out_dir / "impact.wav", make_impact())
    write_wav(out_dir / "click.wav", make_click())
    write_wav(out_dir / "whoosh.wav", make_whoosh())

    # Mirror tiny SFX into public/assets/sfx so Remotion staticFile() can serve them
    public_sfx = out_dir.parent.parent / "public" / "assets" / "sfx"
    public_sfx.mkdir(parents=True, exist_ok=True)
    for name in ("impact.wav", "click.wav", "whoosh.wav"):
        src = out_dir / name
        dst = public_sfx / name
        dst.write_bytes(src.read_bytes())


if __name__ == "__main__":
    main()
