#!/usr/bin/env python3
"""Procedural Psychological Horror & Thriller SFX Suite (Vault 45).

Generates lightweight mono 16-bit PCM WAVs (<250 KB each) into assets/sfx/
and mirrors them into public/assets/sfx/:
- vault_beep.wav        (sharp metallic countdown reset beep)
- fluorescent_die.wav   (electrical buzz + sudden power drop)
- table_slam.wav        (heavy metallic palm slam)
- heartbeat_dread.wav   (deep sub-bass double thump)
- horror_riser.wav      (tense metallic swell into sudden silence)
- radio_static.wav      (short tactical earpiece crackle)
- door_knock_heavy.wav  (chilling metallic knock on blast door)
- blast_door_hiss.wav   (hydraulic door opening + sub-bass boom)
"""
from __future__ import annotations

import math
import random
import shutil
import struct
import wave
from pathlib import Path

SR = 22050  # Crisp highs up to 11kHz while keeping every SFX tiny (<180 KB)


def write_wav(path: Path, samples: list[float]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = min(1.0, 0.90 / peak)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray()
        for s in samples:
            val = max(-32767, min(32767, int(s * scale * 32767)))
            buf += struct.pack("<h", val)
        wf.writeframes(bytes(buf))
    size_kb = path.stat().st_size / 1024.0
    print(f"[SFX] Wrote {path.name} ({len(samples)/SR:.2f}s, {size_kb:.1f} KB)")


def make_vault_beep() -> list[float]:
    dur = 0.24
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 14.0) * (1.0 - math.exp(-t * 450.0))
        sig = (
            math.sin(2.0 * math.pi * 1960.0 * t) * 0.72
            + math.sin(2.0 * math.pi * 3920.0 * t) * 0.22
            + math.sin(2.0 * math.pi * 980.0 * t) * 0.14
        )
        out.append(sig * env)
    return out


def make_fluorescent_die() -> list[float]:
    rng = random.Random(101)
    dur = 1.05
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        if t < 0.42:
            # 60Hz/120Hz erratic electrical buzz
            flicker = 0.35 + 0.65 * (1.0 if math.sin(t * 95.0) > -0.2 else 0.1)
            buzz = (
                math.sin(2.0 * math.pi * 120.0 * t) * 0.45
                + math.sin(2.0 * math.pi * 240.0 * t) * 0.30
                + math.sin(2.0 * math.pi * 360.0 * t) * 0.18
                + rng.uniform(-1.0, 1.0) * 0.32
            )
            out.append(buzz * flicker * 0.8)
        else:
            # Sudden pitch-falling power drop + faint dark tail
            dt = t - 0.42
            freq = 120.0 * math.exp(-dt * 6.5) + 28.0
            env = math.exp(-dt * 5.2)
            out.append((math.sin(2.0 * math.pi * freq * dt) * 0.8 + rng.uniform(-1.0, 1.0) * 0.15) * env)
    return out


def make_table_slam() -> list[float]:
    rng = random.Random(202)
    dur = 0.68
    n = int(SR * dur)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 165.0 * math.exp(-t * 9.0) + 46.0
        phase += 2.0 * math.pi * freq / SR
        thud = math.sin(phase) * math.exp(-t * 6.5)
        ring = (
            math.sin(2.0 * math.pi * 410.0 * t) * 0.25
            + math.sin(2.0 * math.pi * 685.0 * t) * 0.18
        ) * math.exp(-t * 14.0)
        slap = rng.uniform(-1.0, 1.0) * math.exp(-t * 58.0) * 0.85
        out.append(math.tanh((thud + ring + slap) * 1.5))
    return out


def make_heartbeat_dread() -> list[float]:
    dur = 1.65
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        s = 0.0
        # Double thump at 0.0s and 0.28s, repeated softer at 0.92s and 1.20s
        for beat_t, amp, f0 in [(0.0, 1.0, 62.0), (0.28, 0.72, 54.0), (0.92, 0.95, 60.0), (1.20, 0.68, 52.0)]:
            if t >= beat_t:
                dt = t - beat_t
                freq = f0 * math.exp(-dt * 4.5) + 32.0
                s += math.sin(2.0 * math.pi * freq * dt) * math.exp(-dt * 9.5) * amp
        out.append(math.tanh(s * 1.35))
    return out


def make_horror_riser() -> list[float]:
    rng = random.Random(303)
    dur = 2.6
    n = int(SR * dur)
    out = []
    p1 = 0.0
    p2 = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        norm = t / dur
        # Exponential tension swell cutting abruptly dead silent in last 0.08s
        env = (norm ** 2.4) if norm < 0.97 else max(0.0, (1.0 - norm) / 0.03)
        f1 = 85.0 + 420.0 * (norm ** 2.1)
        f2 = 91.0 + 690.0 * (norm ** 2.2)  # eerie dissonant beating interval
        p1 += 2.0 * math.pi * f1 / SR
        p2 += 2.0 * math.pi * f2 / SR
        metal = math.sin(p1) * 0.45 + math.sin(p2) * 0.35 + math.sin(p1 * 2.5) * 0.14
        noise = rng.uniform(-1.0, 1.0)
        lp += (0.04 + 0.35 * norm) * (noise - lp)
        out.append(math.tanh((metal + lp * 0.55) * env * 1.4))
    return out


def make_radio_static() -> list[float]:
    rng = random.Random(404)
    dur = 0.46
    n = int(SR * dur)
    out = []
    lp = 0.0
    hp = 0.0
    for i in range(n):
        t = i / SR
        env = (1.0 - math.exp(-t * 160.0)) * math.exp(-max(0.0, t - 0.28) * 14.0)
        raw = rng.uniform(-1.0, 1.0)
        lp += 0.45 * (raw - lp)
        hp = lp - 0.78 * hp
        squelch = math.sin(2.0 * math.pi * 1480.0 * t) * 0.35 if t < 0.06 else 0.0
        out.append(math.tanh((hp * 1.6 + squelch) * env * 1.2))
    return out


def make_door_knock_heavy() -> list[float]:
    rng = random.Random(505)
    dur = 1.05
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        s = 0.0
        # Three chilling spaced metallic knocks
        for kt, amp in [(0.02, 1.0), (0.36, 0.92), (0.70, 1.08)]:
            if t >= kt:
                dt = t - kt
                boom = math.sin(2.0 * math.pi * (82.0 * math.exp(-dt * 8.0) + 42.0) * dt) * math.exp(-dt * 8.5)
                clang = (
                    math.sin(2.0 * math.pi * 315.0 * dt) * 0.38
                    + math.sin(2.0 * math.pi * 590.0 * dt) * 0.22
                ) * math.exp(-dt * 12.0)
                hit = rng.uniform(-1.0, 1.0) * math.exp(-dt * 90.0) * 0.55
                s += (boom + clang + hit) * amp
        out.append(math.tanh(s * 1.3))
    return out


def make_blast_door_hiss() -> list[float]:
    rng = random.Random(606)
    dur = 2.1
    n = int(SR * dur)
    out = []
    lp = 0.0
    phase = 0.0
    for i in range(n):
        t = i / SR
        # Hydraulic release burst -> metallic scrape -> sub-bass boom
        hiss_env = (1.0 - math.exp(-t * 25.0)) * math.exp(-t * 1.65)
        raw = rng.uniform(-1.0, 1.0)
        lp += 0.32 * (raw - lp)
        hiss = (raw - lp) * hiss_env * 0.65

        freq = 92.0 * math.exp(-t * 1.9) + 31.0
        phase += 2.0 * math.pi * freq / SR
        boom = math.sin(phase) * math.exp(-t * 1.8) * 0.72

        grind = math.sin(2.0 * math.pi * (140.0 + 38.0 * math.sin(t * 7.5)) * t) * math.exp(-t * 2.2) * 0.22
        out.append(math.tanh((hiss + boom + grind) * 1.25))
    return out


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out_dir = root / "assets" / "sfx"
    pub_dir = root / "public" / "assets" / "sfx"
    out_dir.mkdir(parents=True, exist_ok=True)
    pub_dir.mkdir(parents=True, exist_ok=True)

    generators = {
        "vault_beep.wav": make_vault_beep,
        "fluorescent_die.wav": make_fluorescent_die,
        "table_slam.wav": make_table_slam,
        "heartbeat_dread.wav": make_heartbeat_dread,
        "horror_riser.wav": make_horror_riser,
        "radio_static.wav": make_radio_static,
        "door_knock_heavy.wav": make_door_knock_heavy,
        "blast_door_hiss.wav": make_blast_door_hiss,
    }
    for name, fn in generators.items():
        path = out_dir / name
        write_wav(path, fn())
        shutil.copy2(path, pub_dir / name)

    print(f"[SFX] Synced {len(generators)} thriller SFX WAVs to {pub_dir}")


if __name__ == "__main__":
    main()
