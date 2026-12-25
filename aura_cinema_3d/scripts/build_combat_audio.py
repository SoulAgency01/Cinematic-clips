#!/usr/bin/env python3
"""Builds and masters the 14.0s stereo 48kHz Wave 2B combat showcase soundtrack.

Reads:
- aura_cinema_3d/projects/wave2b_combat_showcase/wave2b_duel_script.json
- assets/bgm/mortalume_slowwalk.wav (graceful synthesized dark phonk bed fallback if missing)

Outputs:
- renders/aura_v_3d_test/wave2b_master_14s.wav     (-14.0 LUFS / -1.0 dBFS TP)
- public/aura_3d_test/wave2b_master_14s.wav        (mirror for Remotion staticFile)
- aura_cinema_3d/projects/wave2b_combat_showcase/wave2b_audio_envelope.json
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_PATH = (
    REPO_ROOT
    / "aura_cinema_3d"
    / "projects"
    / "wave2b_combat_showcase"
    / "wave2b_duel_script.json"
)
BGM_PATH = REPO_ROOT / "assets" / "bgm" / "mortalume_slowwalk.wav"
OUT_MASTER = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave2b_master_14s.wav"
OUT_PUBLIC = REPO_ROOT / "public" / "aura_3d_test" / "wave2b_master_14s.wav"
OUT_ENV = (
    REPO_ROOT
    / "aura_cinema_3d"
    / "projects"
    / "wave2b_combat_showcase"
    / "wave2b_audio_envelope.json"
)

SR = 48000
BGM_DROP_SEC = 4.50


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def bandpass_fft(sig: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    if len(sig) == 0:
        return sig.astype(np.float32)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    hp = 1.0 / np.sqrt(1.0 + (max(1.0, lo_hz) / np.maximum(freqs, 1e-3)) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(lo_hz + 1.0, hi_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * (hp * lp), n=len(sig)).astype(np.float32)


def lowpass_fft(sig: np.ndarray, hi_hz: float) -> np.ndarray:
    if len(sig) == 0:
        return sig.astype(np.float32)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(1.0, hi_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * lp, n=len(sig)).astype(np.float32)


def pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    """Equal-power pan: pan in [-1.0 (left), +1.0 (right)]."""
    ang = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * (np.pi * 0.25)
    return np.stack([mono * np.cos(ang), mono * np.sin(ang)], axis=1).astype(np.float32)


def add_stereo_at(buf: np.ndarray, start_s: float, clip: np.ndarray, gain: float = 1.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= len(buf) or len(clip) == 0:
        return
    src_start = 0
    if i0 < 0:
        src_start = -i0
        i0 = 0
    n = min(len(buf) - i0, len(clip) - src_start)
    if n <= 0:
        return
    buf[i0 : i0 + n] += clip[src_start : src_start + n] * gain


def add_mono_at(
    buf: np.ndarray, start_s: float, mono: np.ndarray, pan: float = 0.0, gain: float = 1.0
) -> None:
    add_stereo_at(buf, start_s, pan_stereo(mono, pan), gain)


def add_stereo_delay_reverb(
    sig: np.ndarray, taps: list[tuple[int, float, float]]
) -> np.ndarray:
    out = sig.copy()
    for d_ms, gl, gr in taps:
        shift = int(SR * d_ms / 1000.0)
        if 0 < shift < len(sig):
            out[shift:, 0] += sig[:-shift, 1] * gl
            out[shift:, 1] += sig[:-shift, 0] * gr
    return out


def read_wav_stereo_48k(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    if nch == 1:
        data = np.stack([data, data], axis=1)
    else:
        data = data.reshape(-1, nch)[:, :2]
    if sr != SR:
        new_n = int(round(len(data) * SR / sr))
        old_idx = np.linspace(0, len(data) - 1, new_n)
        out = np.zeros((new_n, 2), dtype=np.float32)
        for c in range(2):
            out[:, c] = np.interp(old_idx, np.arange(len(data)), data[:, c])
        return out
    return data


def write_wav_stereo_16bit(path: Path, data: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(data, -0.999, 0.999)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def synth_dark_phonk_fallback(n_samples: int, rng: np.random.Generator) -> np.ndarray:
    """Deterministic dark phonk bed fallback if mortalume_slowwalk.wav is unavailable."""
    bpm = 128.0
    beat_s = 60.0 / bpm
    t = np.arange(n_samples, dtype=np.float32) / SR
    out = np.zeros((n_samples, 2), dtype=np.float32)

    # Dark sub-drone
    drone = 0.08 * np.sin(2.0 * np.pi * 55.0 * t) + 0.04 * np.sin(2.0 * np.pi * 82.41 * t)
    out[:, 0] += drone
    out[:, 1] += drone * 0.98

    n_beats = int(np.ceil((n_samples / SR) / beat_s))
    for b in range(n_beats):
        bt = b * beat_s
        # Kick
        kdur = int(0.32 * SR)
        kdt = np.arange(kdur, dtype=np.float32) / SR
        kfreq = 44.0 + 95.0 * np.exp(-kdt * 26.0)
        kick = np.sin(2.0 * np.pi * np.cumsum(kfreq) / SR) * np.exp(-kdt * 8.5)
        add_mono_at(out, bt, kick, 0.0, 0.52)

        # Crisp dark snare on 2 and 4
        if b % 2 == 1:
            sdur = int(0.18 * SR)
            sdt = np.arange(sdur, dtype=np.float32) / SR
            sn = bandpass_fft(rng.standard_normal(sdur).astype(np.float32), 700.0, 5200.0)
            sn *= np.exp(-sdt * 22.0)
            add_mono_at(out, bt, sn, 0.0, 0.24)

        # Cowbell motif
        for sub_idx, freq in ((0.0, 587.33), (0.5, 698.46)):
            cdur = int(0.16 * SR)
            cdt = np.arange(cdur, dtype=np.float32) / SR
            cb = (
                np.sign(np.sin(2.0 * np.pi * freq * cdt)) * 0.4
                + np.sign(np.sin(2.0 * np.pi * freq * 1.498 * cdt)) * 0.3
            )
            cb = bandpass_fft(cb.astype(np.float32), 420.0, 2600.0) * np.exp(-cdt * 16.0)
            add_mono_at(out, bt + sub_idx * beat_s, cb, 0.18 if sub_idx == 0 else -0.18, 0.11)

    return out


def analyze_bgm_features(mono_48k: np.ndarray) -> dict[str, Any]:
    """Extracts BPM, beat timestamps, and onset count via librosa (with numpy/scipy fallback)."""
    dur_sec = len(mono_48k) / SR
    try:
        import librosa

        target_sr = 22050
        # Fast linear downsample for analysis
        n_ana = int(round(len(mono_48k) * target_sr / SR))
        idx = np.linspace(0, len(mono_48k) - 1, n_ana)
        y = np.interp(idx, np.arange(len(mono_48k)), mono_48k).astype(np.float32)

        onset_env = librosa.onset.onset_strength(y=y, sr=target_sr, hop_length=512)
        onset_frames = librosa.onset.onset_detect(
            onset_envelope=onset_env, sr=target_sr, hop_length=512, backtrack=False
        )
        onset_times = librosa.frames_to_time(onset_frames, sr=target_sr, hop_length=512)

        tempo, beat_frames = librosa.beat.beat_track(
            onset_envelope=onset_env, sr=target_sr, hop_length=512
        )
        beat_times = librosa.frames_to_time(beat_frames, sr=target_sr, hop_length=512)
        bpm_val = float(np.atleast_1d(tempo)[0])
        if not np.isfinite(bpm_val) or bpm_val <= 20.0:
            bpm_val = 128.0
        return {
            "method": "librosa",
            "bpm": round(bpm_val, 2),
            "beatsSec": [round(float(t), 4) for t in beat_times if 0.0 <= t <= dur_sec],
            "onsetSec": [round(float(t), 4) for t in onset_times if 0.0 <= t <= dur_sec],
            "onsetCount": int(len(onset_times)),
        }
    except Exception as exc:
        print(f"LIBROSA_FALLBACK: {exc!r} -> using deterministic numpy spectral flux")
        hop = 1024
        win = 2048
        hann = np.hanning(win).astype(np.float32)
        n_hops = max(1, (len(mono_48k) - win) // hop)
        prev = None
        flux = np.zeros(n_hops, dtype=np.float32)
        for i in range(n_hops):
            seg = mono_48k[i * hop : i * hop + win] * hann
            mag = np.abs(np.fft.rfft(seg))
            if prev is not None:
                flux[i] = float(np.sum(np.maximum(0.0, mag - prev)))
            prev = mag
        thr = float(np.mean(flux) + 1.15 * np.std(flux))
        onsets = []
        last_i = -10
        for i in range(1, n_hops - 1):
            if flux[i] > thr and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1] and i - last_i >= 4:
                onsets.append(i * hop / SR)
                last_i = i
        bpm_val = 128.0
        step = 60.0 / bpm_val
        beats = list(np.arange(0.0, dur_sec, step))
        return {
            "method": "numpy_fallback",
            "bpm": bpm_val,
            "beatsSec": [round(float(t), 4) for t in beats],
            "onsetSec": [round(float(t), 4) for t in onsets],
            "onsetCount": len(onsets),
        }


# ---------------------------------------------------------------------------
# Procedural Anime Combat Foley Generators
# ---------------------------------------------------------------------------


def synth_whoosh(
    dur_s: float, lo_start: float, hi_end: float, rng: np.random.Generator, sharp: float = 1.0
) -> np.ndarray:
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    low_band = bandpass_fft(noise, max(120.0, lo_start * 0.6), max(450.0, lo_start * 1.9))
    hi_band = bandpass_fft(noise, max(450.0, hi_end * 0.65), min(12000.0, hi_end * 1.65))
    u = dt / max(1e-4, dur_s)
    sweep = smoothstep(0.0, 1.0, u)
    env = (np.sin(np.pi * u) ** (1.25 * sharp)) * (0.45 + 0.55 * sweep)
    return (low_band * (1.0 - sweep) + hi_band * sweep) * env


def synth_footstep_wet(rng: np.random.Generator) -> np.ndarray:
    n = int(0.11 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    thud = np.sin(2.0 * np.pi * (88.0 * dt + 22.0 * (1.0 - np.exp(-dt * 40.0)) / 40.0)) * np.exp(-dt * 42.0)
    splash = bandpass_fft(rng.standard_normal(n).astype(np.float32), 1400.0, 6200.0) * np.exp(-dt * 28.0)
    return thud * 0.55 + splash * 0.24


def synth_punch_impact(rng: np.random.Generator, heavy: float = 1.0) -> np.ndarray:
    """52 Hz punch sub-thud + crisp transient slap + crunch."""
    n = int(0.42 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    # Pitch drop landing solidly around 52 Hz for visceral punch weight
    f_sweep = 48.0 + 78.0 * np.exp(-dt * 34.0)
    phase = 2.0 * np.pi * np.cumsum(f_sweep) / SR
    sub = np.sin(phase) * np.minimum(1.0, dt / 0.002) * np.exp(-dt * 11.5)
    body = np.sin(2.0 * np.pi * 52.0 * dt) * np.exp(-dt * 7.8) * 0.55
    slap = bandpass_fft(rng.standard_normal(n).astype(np.float32), 680.0, 5200.0)
    slap *= np.minimum(1.0, dt / 0.001) * np.exp(-dt * 42.0)
    crunch = bandpass_fft(rng.standard_normal(n).astype(np.float32), 180.0, 1250.0)
    crunch *= np.exp(-dt * 20.0)
    return ((sub * 0.92 + body * 0.55) * heavy + slap * 0.68 + crunch * 0.42).astype(np.float32)


def synth_electric_crackle(
    dur_s: float, rng: np.random.Generator, density_hz: float = 28.0
) -> np.ndarray:
    n = int(round(dur_s * SR))
    out = np.zeros(n, dtype=np.float32)
    n_arcs = max(3, int(round(dur_s * density_hz)))
    for _ in range(n_arcs):
        i0 = int(rng.integers(0, max(1, n - 400)))
        alen = int(rng.integers(140, 1100))
        alen = min(alen, n - i0)
        dt = np.arange(alen, dtype=np.float32) / SR
        amp = float(rng.uniform(0.18, 0.72))
        zap_f = float(rng.uniform(1400.0, 5200.0))
        spike = rng.standard_normal(alen).astype(np.float32)
        spike = bandpass_fft(spike, 1800.0, 9800.0)
        osc = np.sin(2.0 * np.pi * (zap_f * dt - 800.0 * dt * dt))
        env = np.minimum(1.0, dt / 0.001) * np.exp(-dt * float(rng.uniform(95.0, 260.0)))
        out[i0 : i0 + alen] += (spike * 0.65 + osc * 0.35) * env * amp
    return np.tanh(out * 1.4).astype(np.float32)


def synth_katana_unsheathe(rng: np.random.Generator) -> np.ndarray:
    n = int(0.68 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    scrape = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2600.0, 9600.0)
    scrape_env = smoothstep(0.0, 0.04, dt) * (1.0 - smoothstep(0.16, 0.30, dt))
    # Singing blade resonance
    ring_env = np.minimum(1.0, np.maximum(0.0, dt - 0.04) / 0.015) * np.exp(-np.maximum(0.0, dt - 0.04) * 5.2)
    f0 = 3180.0 + 420.0 * (1.0 - np.exp(-dt * 12.0))
    ring = (
        0.55 * np.sin(2.0 * np.pi * np.cumsum(f0) / SR)
        + 0.36 * np.sin(2.0 * np.pi * np.cumsum(f0 * 1.503) / SR)
        + 0.22 * np.sin(2.0 * np.pi * np.cumsum(f0 * 2.24) / SR)
    ) * ring_env
    return (scrape * scrape_env * 0.48 + ring * 0.42).astype(np.float32)


def synth_sword_clash_tick(rng: np.random.Generator, pitch_scale: float = 1.0) -> np.ndarray:
    n = int(0.28 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    base = 1780.0 * pitch_scale
    env = np.minimum(1.0, dt / 0.001) * np.exp(-dt * 14.0)
    fm_mod = np.sin(2.0 * np.pi * base * 2.41 * dt) * 1.9 * np.exp(-dt * 22.0)
    metal = (
        0.65 * np.sin(2.0 * np.pi * base * dt + fm_mod)
        + 0.35 * np.sin(2.0 * np.pi * base * 1.71 * dt)
        + 0.22 * np.sin(2.0 * np.pi * base * 2.93 * dt)
    ) * env
    spark = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2800.0, 11000.0) * np.exp(-dt * 36.0)
    thump = np.sin(2.0 * np.pi * 88.0 * dt) * np.exp(-dt * 24.0) * 0.34
    return (metal * 0.56 + spark * 0.38 + thump).astype(np.float32)


def synth_fm_parry_clang(rng: np.random.Generator) -> np.ndarray:
    """Signature FM metallic steel-on-steel anime parry clang."""
    n = int(1.35 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    ratios = [
        (1.0, 0.72, 3.6, 2.8),
        (1.414, 0.56, 4.4, 3.4),
        (2.756, 0.44, 6.2, 4.2),
        (4.132, 0.28, 9.5, 5.0),
    ]
    base_f = 920.0
    metal = np.zeros(n, dtype=np.float32)
    for ratio, amp, decay, mod_idx in ratios:
        freq = base_f * ratio
        mod = np.sin(2.0 * np.pi * freq * 1.732 * dt) * mod_idx * np.exp(-dt * (decay * 1.4))
        metal += np.sin(2.0 * np.pi * freq * dt + mod) * np.exp(-dt * decay) * amp
    atk = np.minimum(1.0, dt / 0.0012)
    metal *= atk * 0.38

    # White-hot steel transient & electric spark burst
    spark = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2400.0, 12500.0)
    spark *= np.minimum(1.0, dt / 0.001) * np.exp(-dt * 28.0) * 0.58

    # Sub shock punch
    sub_f = 42.0 + 96.0 * np.exp(-dt * 18.0)
    sub = np.sin(2.0 * np.pi * np.cumsum(sub_f) / SR) * np.minimum(1.0, dt / 0.002) * np.exp(-dt * 7.5) * 0.62
    return (metal + spark + sub).astype(np.float32)


def synth_crater_rumble(
    dur_s: float, rng: np.random.Generator, debris_bursts: int = 16, heavy: float = 1.0
) -> np.ndarray:
    """Rock-shatter crater impact + seismic sub-boom + tumbling rubble ticks."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    f_drop = 34.0 + 78.0 * np.exp(-dt * 11.5)
    sub = np.sin(2.0 * np.pi * np.cumsum(f_drop) / SR) * np.minimum(1.0, dt / 0.003) * np.exp(-dt * 2.6)

    crack = bandpass_fft(rng.standard_normal(n).astype(np.float32), 260.0, 2900.0)
    crack *= np.minimum(1.0, dt / 0.0015) * np.exp(-dt * 15.0)

    rumble = bandpass_fft(rng.standard_normal(n).astype(np.float32), 28.0, 185.0)
    rumble_env = np.minimum(1.0, dt / 0.015) * np.exp(-dt * 1.45) * (0.78 + 0.22 * np.sin(2.0 * np.pi * 4.5 * dt))

    debris = np.zeros(n, dtype=np.float32)
    for _ in range(debris_bursts):
        t0 = float(rng.uniform(0.05, min(0.95, dur_s - 0.12)))
        i0 = int(t0 * SR)
        dlen = min(int(0.09 * SR), n - i0)
        ddt = np.arange(dlen, dtype=np.float32) / SR
        tick = bandpass_fft(rng.standard_normal(dlen).astype(np.float32), 620.0, 4200.0)
        debris[i0 : i0 + dlen] += tick * np.exp(-ddt * 48.0) * float(rng.uniform(0.14, 0.42))

    return ((sub * 0.90 + rumble * rumble_env * 0.95 + crack * 0.72 + debris * 0.56) * heavy).astype(np.float32)


def synth_fire_vortex(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    env = smoothstep(0.0, 0.16, u) * (1.0 - smoothstep(0.84, 1.0, u))
    nl = rng.standard_normal(n).astype(np.float32)
    nr = rng.standard_normal(n).astype(np.float32)
    roar_l = bandpass_fft(nl, 95.0, 620.0) * (0.65 + 0.35 * np.sin(2.0 * np.pi * 3.8 * dt))
    roar_r = bandpass_fft(nr, 105.0, 660.0) * (0.65 + 0.35 * np.sin(2.0 * np.pi * 3.8 * dt + 1.4))
    lick_l = bandpass_fft(nl, 680.0, 2900.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 6.4 * dt + 0.5))
    lick_r = bandpass_fft(nr, 720.0, 3100.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 6.1 * dt + 2.1))
    # Solar orb warm harmonic swell peaking ~40% into vortex
    orb_env = smoothstep(0.12, 0.42, u) * (1.0 - smoothstep(0.75, 1.0, u))
    orb = (
        0.22 * np.sin(2.0 * np.pi * 110.0 * dt)
        + 0.16 * np.sin(2.0 * np.pi * 165.0 * dt)
        + 0.08 * np.sin(2.0 * np.pi * 330.0 * dt)
    ) * orb_env
    left = (roar_l * 0.72 + lick_l * 0.32) * env + orb
    right = (roar_r * 0.72 + lick_r * 0.32) * env + orb * 0.96
    return np.stack([left, right], axis=1).astype(np.float32)


def synth_aura_unleash(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    surge = np.sin(2.0 * np.pi * (46.0 * dt + 115.0 * (1.0 - np.exp(-dt * 6.0)) / 6.0)) * np.exp(-dt * 1.9)
    # Ethereal cyan Stand chorus shimmer
    chor_env = smoothstep(0.05, 0.25, u) * (1.0 - smoothstep(0.80, 1.0, u))
    choir = (
        0.18 * np.sin(2.0 * np.pi * 293.66 * dt)
        + 0.16 * np.sin(2.0 * np.pi * 440.0 * dt + 0.3)
        + 0.12 * np.sin(2.0 * np.pi * 587.33 * dt + 0.9)
        + 0.07 * np.sin(2.0 * np.pi * 880.0 * dt)
    ) * chor_env
    wind = bandpass_fft(rng.standard_normal(n).astype(np.float32), 240.0, 2600.0) * chor_env * 0.42
    mono = surge * 0.62 + choir + wind
    return np.stack([mono, np.roll(mono, 240) * 0.96], axis=1).astype(np.float32)


def synth_energy_beam(charge_s: float, fire_s: float, rng: np.random.Generator) -> np.ndarray:
    n_c = int(round(charge_s * SR))
    n_f = int(round(fire_s * SR))
    n = n_c + n_f
    out = np.zeros((n, 2), dtype=np.float32)

    # Charge phase: rising turbine whine
    dc = np.arange(n_c, dtype=np.float32) / SR
    uc = dc / max(1e-4, charge_s)
    f_c = 190.0 + 1380.0 * (uc ** 2.1)
    whine = (
        np.sin(2.0 * np.pi * np.cumsum(f_c) / SR) * 0.40
        + np.sin(2.0 * np.pi * np.cumsum(f_c * 1.502) / SR) * 0.22
    ) * (uc ** 1.3)
    c_noise = bandpass_fft(rng.standard_normal(n_c).astype(np.float32), 450.0, 4800.0) * (uc ** 1.8) * 0.28
    out[:n_c] = pan_stereo(whine + c_noise, 0.22)

    # Roaring helical blast phase
    df = np.arange(n_f, dtype=np.float32) / SR
    uf = df / max(1e-4, fire_s)
    f_env = np.minimum(1.0, df / 0.015) * (1.0 - smoothstep(0.84, 1.0, uf))
    sub = np.sin(2.0 * np.pi * 56.0 * df + 0.9 * np.sin(2.0 * np.pi * 14.0 * df)) * 0.56
    nl = rng.standard_normal(n_f).astype(np.float32)
    nr = rng.standard_normal(n_f).astype(np.float32)
    roar_l = bandpass_fft(nl, 110.0, 1400.0) * (0.68 + 0.32 * np.sin(2.0 * np.pi * 11.0 * df))
    roar_r = bandpass_fft(nr, 120.0, 1500.0) * (0.68 + 0.32 * np.sin(2.0 * np.pi * 11.0 * df + 1.57))
    sizzle = bandpass_fft(rng.standard_normal(n_f).astype(np.float32), 2400.0, 9600.0) * 0.24
    # Helical plasma sweep across stereo field
    helix_pan = np.sin(2.0 * np.pi * 4.5 * df)
    left = (sub + roar_l * 0.85 + sizzle * (0.5 - 0.35 * helix_pan)) * f_env
    right = (sub + roar_r * 0.85 + sizzle * (0.5 + 0.35 * helix_pan)) * f_env
    out[n_c:] = np.stack([left, right], axis=1).astype(np.float32)
    return out


def synth_judgment_shimmer(dur_s: float) -> np.ndarray:
    """Eerie high metallic shimmer hanging inside the 0.18s silence vacuum."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    env = smoothstep(0.0, 0.22, u) * (0.55 + 0.45 * u)
    sig = (
        0.35 * np.sin(2.0 * np.pi * 5240.0 * dt)
        + 0.24 * np.sin(2.0 * np.pi * 7860.0 * dt + 0.6)
        + 0.16 * np.sin(2.0 * np.pi * 2620.0 * dt)
    ) * env * 0.22
    return np.stack([sig, np.roll(sig, 180) * 0.92], axis=1).astype(np.float32)


def synth_judgment_shatter(rng: np.random.Generator) -> np.ndarray:
    """Dimensional screen-split multi-slice shatter + colossal sub drop."""
    n = int(1.05 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    # Giant razor tear
    tear = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2000.0, 14000.0)
    tear *= np.minimum(1.0, dt / 0.001) * np.exp(-dt * 12.5)
    # Multi-slice glass/steel staggers
    slices = np.zeros(n, dtype=np.float32)
    for delay_s, f_hz, amp in ((0.0, 4120.0, 0.45), (0.033, 5280.0, 0.36), (0.068, 6610.0, 0.30)):
        i0 = int(delay_s * SR)
        dlen = min(int(0.24 * SR), n - i0)
        ddt = np.arange(dlen, dtype=np.float32) / SR
        slices[i0 : i0 + dlen] += (
            np.sin(2.0 * np.pi * f_hz * ddt + 1.8 * np.sin(2.0 * np.pi * f_hz * 1.47 * ddt) * np.exp(-ddt * 18.0))
            * np.exp(-ddt * 11.0)
            * amp
        )
    # Cataclysmic sub drop
    sub_f = 32.0 + 108.0 * np.exp(-dt * 10.0)
    sub = np.sin(2.0 * np.pi * np.cumsum(sub_f) / SR) * np.minimum(1.0, dt / 0.002) * np.exp(-dt * 2.8)
    rumble = synth_crater_rumble(1.05, rng, debris_bursts=18, heavy=0.72)
    mono_l = tear * 0.62 + slices * 0.55 + sub * 0.90 + rumble * 0.72
    mono_r = np.roll(tear, 28) * 0.60 + np.roll(slices, 95) * 0.55 + sub * 0.90 + rumble * 0.70
    return np.stack([mono_l, mono_r], axis=1).astype(np.float32)


def synth_iaido_sheathe_click(rng: np.random.Generator) -> np.ndarray:
    """Calm blade whisper followed by crisp iconic iaido click-sheathe latch."""
    n = int(0.55 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    # Soft latch click at t = 0.08s
    click_off = int(0.08 * SR)
    clen = n - click_off
    cdt = np.arange(clen, dtype=np.float32) / SR
    click_env = np.minimum(1.0, cdt / 0.0008) * np.exp(-cdt * 28.0)
    ring_env = np.minimum(1.0, cdt / 0.001) * np.exp(-cdt * 8.2)
    latch = (
        0.58 * np.sin(2.0 * np.pi * 2940.0 * cdt) * click_env
        + 0.42 * np.sin(2.0 * np.pi * 4380.0 * cdt) * ring_env
        + 0.25 * np.sin(2.0 * np.pi * 6720.0 * cdt) * np.exp(-cdt * 19.0)
    )
    snap = bandpass_fft(rng.standard_normal(clen).astype(np.float32), 2600.0, 12000.0) * np.exp(-cdt * 90.0)
    # Soft steel slide leading into latch
    slide = bandpass_fft(rng.standard_normal(click_off).astype(np.float32), 2200.0, 7400.0)
    slide *= smoothstep(0.0, 0.04, dt[:click_off]) * 0.16
    out = np.zeros(n, dtype=np.float32)
    out[:click_off] = slide
    out[click_off:] = latch * 0.62 + snap * 0.45
    return out


# ---------------------------------------------------------------------------
# Envelope Extraction & LUFS Mastering
# ---------------------------------------------------------------------------


def measure_loudness_ffmpeg(wav_path: Path) -> dict[str, float]:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-i",
            str(wav_path),
            "-af",
            "loudnorm=I=-14.0:TP=-1.0:LRA=9.0:print_format=json",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
        timeout=30,
    )
    stderr = proc.stderr
    j0 = stderr.rfind("{")
    j1 = stderr.rfind("}")
    stats = json.loads(stderr[j0 : j1 + 1])
    return {
        "input_i": float(stats["input_i"]),
        "input_tp": float(stats["input_tp"]),
        "input_lra": float(stats["input_lra"]),
        "input_thresh": float(stats["input_thresh"]),
        "target_offset": float(stats["target_offset"]),
    }


def extract_envelope(
    master_path: Path,
    fps: int,
    duration_frames: int,
    hit_frames: list[int],
    bpm: float,
    beats_sec: list[float],
) -> dict[str, Any]:
    master_st = read_wav_stereo_48k(master_path)
    master = master_st.mean(axis=1)
    hop = SR / fps
    win = int(SR / 15)  # 66ms FFT window
    freqs = np.fft.rfftfreq(win, 1.0 / SR)
    sub_mask = (freqs >= 25.0) & (freqs <= 140.0)
    mid_mask = (freqs > 140.0) & (freqs <= 2200.0)
    hi_mask = (freqs > 1800.0) & (freqs <= 11000.0)
    hann = np.hanning(win).astype(np.float32)

    sub_raw = np.zeros(duration_frames, dtype=np.float32)
    mid_raw = np.zeros(duration_frames, dtype=np.float32)
    hi_raw = np.zeros(duration_frames, dtype=np.float32)
    rms_raw = np.zeros(duration_frames, dtype=np.float32)

    for f in range(duration_frames):
        center = int(round(f * hop))
        s0 = max(0, center - win // 2)
        seg = master[s0 : s0 + win]
        if seg.size < win:
            seg = np.pad(seg, (0, win - seg.size))
        spec = np.abs(np.fft.rfft(seg * hann))
        sub_raw[f] = float(np.sqrt(np.mean(spec[sub_mask] ** 2)))
        mid_raw[f] = float(np.sqrt(np.mean(spec[mid_mask] ** 2)))
        hi_raw[f] = float(np.sqrt(np.mean(spec[hi_mask] ** 2)))
        rms_raw[f] = float(np.sqrt(np.mean(seg ** 2)))

    # Impact spike = positive derivative surge in rms + high transient + scripted hitFrame impulses
    flux = np.zeros(duration_frames, dtype=np.float32)
    for f in range(1, duration_frames):
        d_rms = max(0.0, rms_raw[f] - rms_raw[f - 1] * 0.72)
        d_hi = max(0.0, hi_raw[f] - hi_raw[f - 1] * 0.65)
        flux[f] = d_rms * 2.2 + d_hi * 0.85

    def peak_hold(a: np.ndarray, k: float) -> np.ndarray:
        out = a.copy()
        for i in range(1, len(out)):
            out[i] = max(out[i], out[i - 1] * k)
        return out

    def norm_arr(a: np.ndarray, p: float = 99.0) -> list[float]:
        scale = float(np.percentile(a, p)) if a.size else 1.0
        if scale < 1e-6:
            scale = 1.0
        return [round(float(min(1.0, max(0.0, v / scale))), 4) for v in a]

    spike_norm = np.array(norm_arr(peak_hold(flux, 0.45), 99.2), dtype=np.float32)
    for hf in hit_frames:
        if 0 <= hf < duration_frames:
            spike_norm[hf] = 1.0
            if hf + 1 < duration_frames:
                spike_norm[hf + 1] = max(spike_norm[hf + 1], 0.72)
            if hf + 2 < duration_frames:
                spike_norm[hf + 2] = max(spike_norm[hf + 2], 0.38)

    payload: dict[str, Any] = {
        "fps": fps,
        "durationFrames": duration_frames,
        "source": master_path.name,
        "subBass": norm_arr(peak_hold(sub_raw, 0.60), 98.5),
        "midEnergy": norm_arr(peak_hold(mid_raw, 0.54), 98.5),
        "impactSpike": [round(float(min(1.0, max(0.0, v))), 4) for v in spike_norm],
        "bpm": bpm,
        "beatsSec": beats_sec,
    }
    OUT_ENV.parent.mkdir(parents=True, exist_ok=True)
    OUT_ENV.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def main() -> None:
    script = json.loads(SCRIPT_PATH.read_text(encoding="utf-8"))
    fps = int(script["fps"])
    duration_frames = int(script["durationFrames"])
    duration_sec = duration_frames / fps
    n_samples = int(round(duration_sec * SR))
    t = np.arange(n_samples, dtype=np.float32) / SR
    rng = np.random.default_rng(int(script.get("seed", 20260208)))

    def f2s(frame: float) -> float:
        return float(frame) / fps

    beats = script["beats"]
    hit_frames: list[int] = sorted(
        {int(hf) for b in beats for hf in b.get("hitFrames", [])}
    )

    # 1. Load BGM bed (graceful synthesized dark phonk fallback if missing)
    bgm_source = "synthesized_dark_phonk"
    if BGM_PATH.is_file():
        full_bgm = read_wav_stereo_48k(BGM_PATH)
        # Align mortalume_slowwalk's 4.50s drop right near Beat 2 combo start (frame 56 = 1.867s)
        align_start_s = max(0.0, BGM_DROP_SEC - f2s(56))
        src_start = int(round(align_start_s * SR))
        if src_start + n_samples <= len(full_bgm):
            bgm = full_bgm[src_start : src_start + n_samples].copy()
        else:
            # Safe wraparound if BGM were ever shorter
            bgm = np.zeros((n_samples, 2), dtype=np.float32)
            for i in range(n_samples):
                bgm[i] = full_bgm[(src_start + i) % len(full_bgm)]
        bgm_source = BGM_PATH.name
    else:
        bgm = synth_dark_phonk_fallback(n_samples, rng)

    # Analyze BGM with librosa (or numpy fallback)
    bgm_mono = bgm.mean(axis=1)
    analysis = analyze_bgm_features(bgm_mono)

    # 2. Build dynamic BGM ducking + exact 0.18s tension silence-drop before/on Judgment Cut
    bgm_gain = np.full(n_samples, 0.70, dtype=np.float32)
    # Soft intro fade-in (0.0..0.18s) and clean outro fade (13.35..14.0s)
    bgm_gain *= smoothstep(0.0, 0.18, t)
    bgm_gain *= 1.0 - 0.88 * smoothstep(13.05, 13.98, t)

    # Duck slightly beneath major combat impacts so Foley hits cut razor clear
    duck_events: list[tuple[float, float, float]] = [
        (f2s(64), 0.18, 0.42),
        (f2s(74), 0.20, 0.40),
        (f2s(86), 0.22, 0.36),
        (f2s(178), 0.48, 0.26),   # parry clash ring room
        (f2s(228), 0.52, 0.28),   # ground slam rumble room
        (f2s(292), 0.35, 0.34),   # aura stand unleash
        (f2s(326), 0.65, 0.38),   # energy beam roar
    ]
    for ev_s, dur_s, target_mul in duck_events:
        dip = 1.0 - (1.0 - target_mul) * (
            smoothstep(ev_s - 0.025, ev_s + 0.015, t)
            * (1.0 - smoothstep(ev_s + dur_s * 0.45, ev_s + dur_s, t))
        )
        bgm_gain *= dip

    # Exact 0.18s tension silence-drop right before Judgment Cut (f364..f370 => 12.133s..12.313s)
    jc_hit_s = f2s(370)
    drop_start_s = jc_hit_s - 0.20   # ~12.133s (f364)
    drop_end_s = jc_hit_s - 0.02     # ~12.313s (0.18s silent tension pocket!)
    silence_mul = (
        1.0 - 0.985 * smoothstep(drop_start_s - 0.03, drop_start_s, t)
        * (1.0 - smoothstep(drop_end_s, jc_hit_s + 0.02, t))
    )
    bgm_gain *= silence_mul
    # Calm tail after Judgment Cut (aftermath push-in)
    bgm_gain *= 1.0 - 0.62 * smoothstep(f2s(386), f2s(398), t)

    bgm_mixed = bgm * bgm_gain[:, None]

    # 3. Synthesize layered anime combat Foley synchronized strictly to script beats & hitFrames
    foley = np.zeros((n_samples, 2), dtype=np.float32)

    # Subtle atmospheric arena wind bed (drops out during Judgment Cut silence!)
    arena_wind_l = bandpass_fft(rng.standard_normal(n_samples).astype(np.float32), 140.0, 520.0)
    arena_wind_r = bandpass_fft(rng.standard_normal(n_samples).astype(np.float32), 160.0, 560.0)
    wind_env = (0.045 + 0.03 * np.sin(2.0 * np.pi * 0.31 * t)) * silence_mul
    foley[:, 0] += arena_wind_l * wind_env
    foley[:, 1] += arena_wind_r * wind_env

    # --- Beat 1 (0–56): dash_blitz ---
    for step_f, pan in ((8, -0.45), (17, -0.25), (25, -0.05), (34, 0.12), (43, 0.22)):
        add_mono_at(foley, f2s(step_f), synth_footstep_wet(rng), pan, 0.42)
    add_mono_at(foley, f2s(18), synth_whoosh(1.05, 220.0, 2900.0, rng, 0.9), -0.15, 0.50)
    add_stereo_at(
        foley,
        f2s(26),
        pan_stereo(synth_electric_crackle(0.85, rng, 20.0), -0.1),
        0.28,
    )
    add_mono_at(foley, f2s(52), synth_punch_impact(rng, 0.62), 0.05, 0.55)

    # --- Beat 2 (56–96): punch_3hit_combo (hits: 64, 74, 86) ---
    for idx, hf in enumerate((64, 74, 86)):
        pan = -0.24 if idx % 2 == 0 else 0.24
        heavy = 0.85 + idx * 0.18
        add_mono_at(foley, f2s(hf - 4), synth_whoosh(0.16, 420.0, 3400.0, rng, 1.3), pan, 0.46)
        add_mono_at(foley, f2s(hf), synth_punch_impact(rng, heavy), pan * 0.5, 0.95)
    # High-voltage electric arc crackles across f56–90
    elec_l = synth_electric_crackle(f2s(90 - 56), rng, 34.0)
    elec_r = synth_electric_crackle(f2s(90 - 56), rng, 32.0)
    add_stereo_at(foley, f2s(56), np.stack([elec_l, elec_r], axis=1), 0.34)

    # --- Beat 3 (96–162): sword_m1_4hit (katana unsheathe f96 + hits 118, 132, 146, 158) ---
    add_mono_at(foley, f2s(96), synth_katana_unsheathe(rng), -0.25, 0.82)
    for idx, hf in enumerate((118, 132, 146, 158)):
        pan = -0.45 + idx * 0.30
        add_mono_at(foley, f2s(hf - 3), synth_whoosh(0.17, 650.0, 5200.0, rng, 1.35), pan, 0.44)
        add_mono_at(foley, f2s(hf), synth_sword_clash_tick(rng, 0.95 + idx * 0.10), pan * 0.7, 0.72)

    # --- Beat 4 (162–204): parry_counter (FM metallic parry clang f178 + ink pulse f180) ---
    add_mono_at(foley, f2s(166), synth_whoosh(0.36, 520.0, 5800.0, rng, 1.1), 0.0, 0.46)
    clang = synth_fm_parry_clang(rng)
    add_stereo_at(foley, f2s(178), np.stack([clang, np.roll(clang, 36)], axis=1), 1.05)
    # Extra crimson_ink accent sub-hit at f180
    add_mono_at(foley, f2s(180), synth_punch_impact(rng, 0.72), 0.0, 0.42)
    add_mono_at(foley, f2s(178), synth_electric_crackle(0.55, rng, 40.0), 0.05, 0.30)

    # --- Beat 5 (204–252): ground_slam (leap f206 + rock-shatter crater rumble f228) ---
    add_mono_at(foley, f2s(205), synth_whoosh(0.42, 220.0, 1800.0, rng, 1.0), 0.15, 0.46)
    add_mono_at(foley, f2s(220), synth_whoosh(0.24, 1900.0, 260.0, rng, 1.4), 0.05, 0.56)
    slam_l = synth_crater_rumble(1.35, rng, debris_bursts=20, heavy=1.08)
    slam_r = synth_crater_rumble(1.35, rng, debris_bursts=20, heavy=1.05)
    add_stereo_at(foley, f2s(228), np.stack([slam_l, slam_r], axis=1), 0.92)

    # --- Beat 6 (252–284): power_up_charge (fire vortex roar f252–284) ---
    add_stereo_at(foley, f2s(252), synth_fire_vortex(f2s(284 - 252) + 0.18, rng), 0.78)

    # --- Beat 7 (284–312): aura_unleash (3.5x cyan stand f292 + arcs f288–310) ---
    add_stereo_at(foley, f2s(284), synth_aura_unleash(f2s(312 - 284) + 0.25, rng), 0.80)
    aura_el = synth_electric_crackle(f2s(310 - 288), rng, 38.0)
    aura_er = synth_electric_crackle(f2s(310 - 288), rng, 36.0)
    add_stereo_at(foley, f2s(288), np.stack([aura_el, aura_er], axis=1), 0.36)

    # --- Beat 8 (312–356): beam_cast (charge f312–326, helical beam roar f326–356) ---
    add_stereo_at(
        foley,
        f2s(312),
        synth_energy_beam(f2s(326 - 312), f2s(356 - 326), rng),
        0.78,
    )

    # --- Beat 9 (356–390): judgment_cut (slow-mo dive + 0.18s silence + shimmer + shatter f370) ---
    # Brief slow-mo dive whoosh before silence drop
    add_mono_at(foley, f2s(356), synth_whoosh(0.24, 2400.0, 180.0, rng, 1.2), 0.0, 0.42)
    # Metallic shimmer suspended cleanly inside the 0.18s tension silence vacuum (f364..f370)
    add_stereo_at(foley, drop_start_s, synth_judgment_shimmer(jc_hit_s - drop_start_s + 0.06), 0.90)
    # Cataclysmic Judgment Cut dimensional shatter right on f370
    add_stereo_at(foley, jc_hit_s, synth_judgment_shatter(rng), 1.05)

    # --- Beat 10 (390–420): aftermath calm iaido click-sheathe (f404) ---
    add_mono_at(foley, f2s(404) - 0.08, synth_iaido_sheathe_click(rng), -0.08, 0.85)

    # Arena stone echo reverb glue on Foley only (keeps BGM dry & tight)
    foley_wet = add_stereo_delay_reverb(
        foley, [(108, 0.16, 0.13), (235, 0.10, 0.11)]
    )

    # Combine mix + gentle soft-clip saturation glue + clean 20ms tail fade
    mix = bgm_mixed + foley_wet
    mix = np.tanh(mix * 1.12) * 0.90
    tail_fade = 1.0 - smoothstep(duration_sec - 0.03, duration_sec, t)
    mix *= tail_fade[:, None]

    # 4. Master to -14.0 LUFS / -1.0 dBFS TP (two-pass FFmpeg loudnorm w/ RMS/peak fallback)
    OUT_MASTER.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    master_method = "ffmpeg_loudnorm_2pass"
    try:
        with tempfile.TemporaryDirectory() as td:
            raw_wav = Path(td) / "wave2b_raw.wav"
            write_wav_stereo_16bit(raw_wav, mix)
            stats = measure_loudness_ffmpeg(raw_wav)
            af_pass2 = (
                "loudnorm=I=-14.0:TP=-1.0:LRA=9.0:"
                f"measured_I={stats['input_i']}:"
                f"measured_TP={stats['input_tp']}:"
                f"measured_LRA={stats['input_lra']}:"
                f"measured_thresh={stats['input_thresh']}:"
                f"offset={stats['target_offset']}:"
                "linear=true"
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(raw_wav),
                    "-af",
                    af_pass2,
                    "-ar",
                    str(SR),
                    "-ac",
                    "2",
                    "-c:a",
                    "pcm_s16le",
                    str(OUT_MASTER),
                ],
                check=True,
                timeout=30,
            )
        final_stats = measure_loudness_ffmpeg(OUT_MASTER)
        measured_lufs = final_stats["input_i"]
        measured_tp = final_stats["input_tp"]
    except Exception as exc:
        master_method = f"numpy_rms_limiter_fallback ({exc!r})"
        rms = float(np.sqrt(np.mean(mix ** 2))) + 1e-8
        target_rms = 10.0 ** (-14.5 / 20.0)
        scaled = mix * (target_rms / rms)
        peak = float(np.max(np.abs(scaled))) + 1e-8
        tp_lin = 10.0 ** (-1.0 / 20.0)
        if peak > tp_lin:
            scaled *= tp_lin / peak
        write_wav_stereo_16bit(OUT_MASTER, scaled)
        measured_lufs = float(20.0 * np.log10(np.sqrt(np.mean(scaled ** 2)) + 1e-8))
        measured_tp = float(20.0 * np.log10(np.max(np.abs(scaled)) + 1e-8))

    shutil.copy2(OUT_MASTER, OUT_PUBLIC)

    # 5. Extract combat audio envelope JSON
    env_payload = extract_envelope(
        OUT_MASTER,
        fps=fps,
        duration_frames=duration_frames,
        hit_frames=hit_frames,
        bpm=float(analysis["bpm"]),
        beats_sec=analysis["beatsSec"],
    )

    # Double-check actual WAV duration
    with wave.open(str(OUT_MASTER), "rb") as wf:
        actual_dur = wf.getnframes() / wf.getframerate()
        actual_sr = wf.getframerate()
        actual_ch = wf.getnchannels()

    print(f"BGM_SOURCE: {bgm_source}")
    print(f"ANALYSIS_METHOD: {analysis['method']}")
    print(f"BPM: {analysis['bpm']} | BEATS: {len(analysis['beatsSec'])} | ONSETS: {analysis['onsetCount']}")
    print(f"MASTER_METHOD: {master_method}")
    print(f"MASTER_WAV: {OUT_MASTER} ({actual_dur:.3f}s, {actual_sr}Hz, {actual_ch}ch)")
    print(f"PUBLIC_MIRROR: {OUT_PUBLIC}")
    print(f"LOUDNESS: I={measured_lufs:.2f} LUFS | TP={measured_tp:.2f} dBFS")
    print(
        f"ENVELOPE_JSON: {OUT_ENV} "
        f"(frames={env_payload['durationFrames']}, hitFrames={hit_frames})"
    )


if __name__ == "__main__":
    main()
