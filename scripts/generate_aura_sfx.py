#!/usr/bin/env python3
"""Procedural Aura SFX Generator (Phase 4.1).

Synthesizes 8 crisp, punchy 48000 Hz stereo 16-bit PCM WAVs into assets/sfx/aura/
and mirrors them into public/assets/sfx/aura/:
  - sub_boom.wav
  - stone_shatter.wav
  - coin_clink.wav
  - whoosh.wav
  - dap_clap.wav
  - giant_step.wav
  - eye_glint_ding.wav
  - silence_cut.wav
"""
from __future__ import annotations

import math
import random
import shutil
import struct
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sfx" / "aura"
PUB_DIR = ROOT / "public" / "assets" / "sfx" / "aura"

SR = 48000


def write_stereo_wav(path: Path, left: list[float], right: list[float] | None = None) -> None:
    if right is None:
        right = left
    n = min(len(left), len(right))
    peak = max((max(abs(left[i]), abs(right[i])) for i in range(n)), default=1.0) or 1.0
    scale = min(1.0, 0.90 / peak)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray(n * 4)
        for i in range(n):
            lv = max(-32767, min(32767, int(left[i] * scale * 32767)))
            rv = max(-32767, min(32767, int(right[i] * scale * 32767)))
            struct.pack_into("<hh", buf, i * 4, lv, rv)
        wf.writeframes(bytes(buf))
    print(f"[AURA SFX] {path.name} ({n / SR:.2f}s @ {SR}Hz stereo, {path.stat().st_size // 1024} KB)")


def make_sub_boom() -> tuple[list[float], list[float]]:
    dur = 1.65
    n = int(SR * dur)
    rng = random.Random(11)
    l, r = [], []
    phase = 0.0
    for i in range(n):
        t = i / SR
        f = 135.0 * math.exp(-t * 6.5) + 34.0
        phase += math.tau * f / SR
        env = (1.0 - math.exp(-t * 180.0)) * math.exp(-t * 2.15)
        body = math.sin(phase) * env + math.sin(phase * 2.0) * env * 0.28
        punch_l = rng.uniform(-1.0, 1.0) * math.exp(-t * 36.0) * 0.42
        punch_r = rng.uniform(-1.0, 1.0) * math.exp(-t * 36.0) * 0.42
        l.append(math.tanh((body + punch_l) * 1.6))
        r.append(math.tanh((body + punch_r) * 1.6))
    return l, r


def make_stone_shatter() -> tuple[list[float], list[float]]:
    dur = 1.20
    n = int(SR * dur)
    rng = random.Random(22)
    l, r = [], []
    shards = [(rng.uniform(0.0, 0.28), rng.uniform(620, 3200), rng.uniform(-0.8, 0.8), rng.uniform(12, 26)) for _ in range(18)]
    lp_l = lp_r = 0.0
    for i in range(n):
        t = i / SR
        crack = math.sin(math.tau * (110.0 * math.exp(-t * 8.0) + 40.0) * t) * math.exp(-t * 9.0) * 0.85
        noise_l = rng.uniform(-1.0, 1.0) * math.exp(-t * 10.5) * 0.72
        noise_r = rng.uniform(-1.0, 1.0) * math.exp(-t * 10.5) * 0.72
        lp_l += 0.35 * (noise_l - lp_l)
        lp_r += 0.35 * (noise_r - lp_r)
        sl = sr = 0.0
        for st, sf, pan, dec in shards:
            if t >= st:
                dt = t - st
                val = math.sin(math.tau * sf * dt) * math.exp(-dt * dec) * 0.14
                sl += val * (1.0 - max(0.0, pan))
                sr += val * (1.0 + min(0.0, pan))
        l.append(math.tanh((crack + lp_l + sl) * 1.35))
        r.append(math.tanh((crack + lp_r + sr) * 1.35))
    return l, r


def make_coin_clink() -> tuple[list[float], list[float]]:
    dur = 0.65
    n = int(SR * dur)
    l, r = [], []
    partials = [(3220.0, 1.0, 7.5), (5460.0, 0.62, 10.0), (7840.0, 0.35, 13.5), (10240.0, 0.18, 17.0)]
    for i in range(n):
        t = i / SR
        env = 1.0 - math.exp(-t * 1400.0)
        sig_l = sig_r = 0.0
        for f, amp, dec in partials:
            sig_l += math.sin(math.tau * f * t) * amp * math.exp(-t * dec)
            sig_r += math.sin(math.tau * (f * 1.0025) * t) * amp * math.exp(-t * dec)
        l.append(sig_l * env * 0.45)
        r.append(sig_r * env * 0.45)
    return l, r


def make_whoosh() -> tuple[list[float], list[float]]:
    dur = 0.72
    n = int(SR * dur)
    rng = random.Random(33)
    l, r = [], []
    lp_l = lp_r = 0.0
    for i in range(n):
        t = i / SR
        norm = t / dur
        env = math.sin(norm * math.pi) ** 1.7
        cutoff = 0.03 + 0.38 * (math.sin(norm * math.pi) ** 1.4)
        lp_l += cutoff * (rng.uniform(-1.0, 1.0) - lp_l)
        lp_r += cutoff * (rng.uniform(-1.0, 1.0) - lp_r)
        l.append(lp_l * env * 1.65)
        r.append(lp_r * env * 1.65)
    return l, r


def make_dap_clap() -> tuple[list[float], list[float]]:
    dur = 0.38
    n = int(SR * dur)
    rng = random.Random(44)
    l, r = [], []
    for i in range(n):
        t = i / SR
        slap = rng.uniform(-1.0, 1.0) * math.exp(-t * 48.0)
        snap = math.sin(math.tau * 880.0 * t) * math.exp(-t * 32.0) * 0.45
        body = math.sin(math.tau * 210.0 * t) * math.exp(-t * 22.0) * 0.55
        l.append(math.tanh((slap + snap + body) * 1.45))
        r.append(math.tanh((slap * 0.94 + snap * 1.04 + body) * 1.45))
    return l, r


def make_giant_step() -> tuple[list[float], list[float]]:
    dur = 1.15
    n = int(SR * dur)
    rng = random.Random(55)
    l, r = [], []
    phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        freq = 92.0 * math.exp(-t * 4.8) + 28.0
        phase += math.tau * freq / SR
        thud = math.sin(phase) * math.exp(-t * 3.1) * (1.0 - math.exp(-t * 140.0))
        lp += 0.14 * (rng.uniform(-1.0, 1.0) - lp)
        rubble = lp * math.exp(-t * 6.5) * 0.72
        l.append(math.tanh((thud + rubble) * 1.7))
        r.append(math.tanh((thud + rubble * 0.92) * 1.7))
    return l, r


def make_eye_glint_ding() -> tuple[list[float], list[float]]:
    dur = 0.90
    n = int(SR * dur)
    l, r = [], []
    for i in range(n):
        t = i / SR
        atk = 1.0 - math.exp(-t * 800.0)
        # Shimmering crystalline anime eye-flash chime (A6 + E7 + A7)
        s1 = math.sin(math.tau * 1760.0 * t) * math.exp(-t * 5.0) * 0.52
        s2 = math.sin(math.tau * 2637.0 * t) * math.exp(-t * 6.2) * 0.36
        s3 = math.sin(math.tau * 3520.0 * t) * math.exp(-t * 8.4) * 0.24
        shimmer = 0.85 + 0.15 * math.sin(math.tau * 14.0 * t)
        l.append((s1 + s2 + s3) * atk * shimmer)
        r.append((s1 * 0.97 + s2 * 1.03 + s3) * atk * (1.7 - shimmer))
    return l, r


def make_silence_cut() -> tuple[list[float], list[float]]:
    """Crisp reverse-suck vacuum cutoff emphasizing dead-silence comedy/aura breaks."""
    dur = 0.16
    n = int(SR * dur)
    rng = random.Random(66)
    l, r = [], []
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 38.0) * (1.0 - math.exp(-t * 900.0))
        sub = math.sin(math.tau * (180.0 * math.exp(-t * 18.0) + 42.0) * t) * 0.7
        click = rng.uniform(-1.0, 1.0) * math.exp(-t * 95.0) * 0.5
        l.append(math.tanh((sub + click) * env * 2.2))
        r.append(math.tanh((sub + click * 0.9) * env * 2.2))
    return l, r


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PUB_DIR.mkdir(parents=True, exist_ok=True)
    gens = {
        "sub_boom.wav": make_sub_boom,
        "stone_shatter.wav": make_stone_shatter,
        "coin_clink.wav": make_coin_clink,
        "whoosh.wav": make_whoosh,
        "dap_clap.wav": make_dap_clap,
        "giant_step.wav": make_giant_step,
        "eye_glint_ding.wav": make_eye_glint_ding,
        "silence_cut.wav": make_silence_cut,
    }
    for name, fn in gens.items():
        left, right = fn()
        dst = OUT_DIR / name
        write_stereo_wav(dst, left, right)
        shutil.copy2(dst, PUB_DIR / name)
    print(f"[DONE] Synced {len(gens)} Aura SFX WAVs to {PUB_DIR}")


if __name__ == "__main__":
    main()
