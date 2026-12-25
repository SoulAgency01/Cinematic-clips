#!/usr/bin/env python3
"""Builds and masters the 12.0s stereo 48kHz Wave 2A world showcase soundtrack.

Outputs:
- C:\\cinematic_clips\\renders\\aura_v_3d_test\\wave2a_master_12s.wav  (-14.0 LUFS / -1.0 dBFS)
- C:\\cinematic_clips\\public\\aura_3d_test\\wave2a_master_12s.wav     (gitignored mirror for Remotion staticFile)
- C:\\cinematic_clips\\aura_cinema_3d\\projects\\wave2a_showcase\\wave2a_audio_envelope.json (360 frames @ 30fps)

Acts:
- Act 1 (0.0-4.0s):  Soft stylized twilight rain patter + distant gentle low rumble
- Act 2 (4.0-8.0s):  Eerie echoing courtyard wind swell + crystalline arcane chime build
- Act 3 (8.0-12.0s): Dramatic storm thunder crack locking mortalume_slowwalk.wav (offset 4.50s)
                     right onto 8.00s (frame 240), sharp clean finish at 12.0s
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 48000
DURATION_SEC = 12.0
FPS = 30
DURATION_FRAMES = int(round(DURATION_SEC * FPS))  # 360
N_SAMPLES = int(round(SR * DURATION_SEC))  # 576000

BGM_PATH = Path(r"C:\cinematic_clips\assets\bgm\mortalume_slowwalk.wav")
BGM_DROP_OFFSET_SEC = 4.50
BGM_ENTER_SEC = 8.00

OUT_MASTER = Path(r"C:\cinematic_clips\renders\aura_v_3d_test\wave2a_master_12s.wav")
OUT_PUBLIC = Path(r"C:\cinematic_clips\public\aura_3d_test\wave2a_master_12s.wav")
OUT_ENV = Path(r"C:\cinematic_clips\aura_cinema_3d\projects\wave2a_showcase\wave2a_audio_envelope.json")


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def one_pole_lp(sig: np.ndarray, cutoff_hz: float) -> np.ndarray:
    # Fast vectorized-approx FFT lowpass (exact, zero phase distortion)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    resp = 1.0 / np.sqrt(1.0 + (freqs / max(1.0, cutoff_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * resp, n=len(sig)).astype(np.float32)


def bandpass_fft(sig: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    hp = 1.0 / np.sqrt(1.0 + (max(1.0, lo_hz) / np.maximum(freqs, 1e-3)) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(lo_hz + 1.0, hi_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * (hp * lp), n=len(sig)).astype(np.float32)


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
        # Linear resample fallback if ever fed non-48k audio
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


def add_stereo_delay_reverb(sig: np.ndarray, delays_ms: list[tuple[int, float, float]]) -> np.ndarray:
    out = sig.copy()
    for d_ms, gain_l, gain_r in delays_ms:
        shift = int(SR * d_ms / 1000.0)
        if shift < len(sig):
            out[shift:, 0] += sig[:-shift, 1] * gain_l
            out[shift:, 1] += sig[:-shift, 0] * gain_r
    return out


def synth_act1_rain_and_rumble(t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    # Rain envelope: fades gently into 0.25s, holds across Act 1, tapers softly into Act 2 mist
    env_rain = (
        smoothstep(0.0, 0.35, t)
        * (1.0 - 0.58 * smoothstep(3.8, 5.2, t))
        * (1.0 - 0.85 * smoothstep(7.4, 8.2, t))
    )
    bed_l = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 750.0, 6200.0)
    bed_r = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 780.0, 6400.0)

    # Subtle stylized raindrop patter ticks (puddles catching warm glow!)
    drops_l = np.zeros(N_SAMPLES, dtype=np.float32)
    drops_r = np.zeros(N_SAMPLES, dtype=np.float32)
    for _ in range(340):
        pos = int(rng.uniform(0.0, 5.6) * SR)
        if pos >= N_SAMPLES - 600:
            continue
        dt = np.arange(520, dtype=np.float32) / SR
        freq = float(rng.uniform(1350.0, 3400.0))
        amp = float(rng.uniform(0.04, 0.13))
        tick = np.sin(2.0 * np.pi * (freq * dt + 600.0 * dt * dt)) * np.exp(-dt * 115.0) * amp
        pan = float(rng.uniform(0.15, 0.85))
        drops_l[pos : pos + 520] += tick * (1.0 - pan)
        drops_r[pos : pos + 520] += tick * pan

    # Gentle distant thunder-bed rumble underneath Act 1
    rumble_env = smoothstep(0.2, 1.4, t) * (1.0 - smoothstep(3.6, 4.6, t))
    rumble_raw = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 28.0, 118.0)
    rumble_mod = 0.72 + 0.28 * np.sin(2.0 * np.pi * 0.43 * t + 0.6)
    rumble = rumble_raw * rumble_mod * rumble_env * 0.55

    # Warm twilight sub-drone bed (D2 = 73.4 Hz + subtle fifth)
    drone = (
        0.048 * np.sin(2.0 * np.pi * 73.42 * t)
        + 0.022 * np.sin(2.0 * np.pi * 110.00 * t + 0.4)
    ) * smoothstep(0.0, 0.8, t) * (1.0 - smoothstep(3.9, 4.6, t))

    left = (bed_l * 0.095 + drops_l * 0.52) * env_rain + rumble * 0.34 + drone
    right = (bed_r * 0.095 + drops_r * 0.52) * env_rain + rumble * 0.32 + drone * 0.96
    return np.stack([left, right], axis=1).astype(np.float32)


def synth_act2_wind_and_chimes(t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    # Courtyard eerie wind swell rising into thick indigo fog (4.0..8.0s)
    env_wind = smoothstep(3.6, 4.9, t) * (0.65 + 0.45 * smoothstep(5.8, 7.6, t)) * (1.0 - smoothstep(7.9, 8.6, t))
    noise_l = rng.standard_normal(N_SAMPLES).astype(np.float32)
    noise_r = rng.standard_normal(N_SAMPLES).astype(np.float32)
    low_gust_l = bandpass_fft(noise_l, 150.0, 440.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 0.36 * t))
    low_gust_r = bandpass_fft(noise_r, 170.0, 460.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 0.36 * t + 1.1))
    whistle_l = bandpass_fft(noise_l, 520.0, 920.0) * (0.4 + 0.6 * np.sin(2.0 * np.pi * 0.52 * t + 0.7))
    whistle_r = bandpass_fft(noise_r, 560.0, 980.0) * (0.4 + 0.6 * np.sin(2.0 * np.pi * 0.48 * t + 2.0))

    # Hollow cathedral arcane pad (D minor / sus2 tension) rising toward frame 240
    pad_env = smoothstep(3.8, 5.2, t) * (0.65 + 0.55 * smoothstep(6.0, 7.88, t)) * (1.0 - smoothstep(7.96, 8.15, t))
    pad_l = (
        0.055 * np.sin(2.0 * np.pi * 146.83 * t)
        + 0.036 * np.sin(2.0 * np.pi * 220.00 * t + 0.25)
        + 0.025 * np.sin(2.0 * np.pi * 174.61 * t + 0.9)
    ) * pad_env
    pad_r = (
        0.055 * np.sin(2.0 * np.pi * 147.20 * t + 0.3)
        + 0.036 * np.sin(2.0 * np.pi * 220.30 * t + 0.5)
        + 0.025 * np.sin(2.0 * np.pi * 174.20 * t + 1.2)
    ) * pad_env

    # Crystalline arcane chime build culminating right before thunder drop at 8.00s
    chimes = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    chime_events = [
        (4.25, 587.33, 0.14, 0.35),   # D5
        (4.95, 698.46, 0.13, 0.68),   # F5
        (5.55, 880.00, 0.16, 0.32),   # A5
        (6.05, 1046.50, 0.16, 0.64),  # C6
        (6.48, 1174.66, 0.18, 0.42),  # D6 (fog rolls in!)
        (6.88, 1318.51, 0.17, 0.62),  # E6
        (7.24, 1567.98, 0.19, 0.38),  # G6
        (7.55, 1760.00, 0.21, 0.55),  # A6
    ]
    for start_s, freq, amp, pan in chime_events:
        i0 = int(start_s * SR)
        dur = int(min(2.2 * SR, N_SAMPLES - i0))
        if dur <= 0:
            continue
        dt = np.arange(dur, dtype=np.float32) / SR
        atk = np.minimum(1.0, dt / 0.012)
        tone = (
            np.sin(2.0 * np.pi * freq * dt) * np.exp(-dt * 2.1)
            + 0.42 * np.sin(2.0 * np.pi * (freq * 2.0) * dt) * np.exp(-dt * 3.8)
            + 0.18 * np.sin(2.0 * np.pi * (freq * 3.01) * dt) * np.exp(-dt * 6.5)
        ) * atk * amp
        chimes[i0 : i0 + dur, 0] += tone * (1.0 - pan * 0.65)
        chimes[i0 : i0 + dur, 1] += tone * (0.35 + pan * 0.65)

    # Subtle reverse riser leading cleanly into the 8.00s bass drop
    riser_env = smoothstep(6.2, 7.95, t) ** 2.2 * (1.0 - smoothstep(7.97, 8.02, t))
    riser_noise = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 450.0, 4200.0)
    riser_tone = np.sin(2.0 * np.pi * (180.0 * t + 75.0 * np.maximum(0.0, t - 6.0) ** 2))
    riser = (riser_noise * 0.28 + riser_tone * 0.18) * riser_env

    dry = np.stack(
        [
            (low_gust_l * 0.34 + whistle_l * 0.11) * env_wind + pad_l + riser * 0.55,
            (low_gust_r * 0.34 + whistle_r * 0.11) * env_wind + pad_r + riser * 0.55,
        ],
        axis=1,
    ) + chimes

    # Courtyard stone echo tail
    wet = add_stereo_delay_reverb(dry, [(145, 0.28, 0.22), (310, 0.18, 0.20), (540, 0.10, 0.12)])
    return wet.astype(np.float32)


def synth_act3_thunder_and_bgm(t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    out = np.zeros((N_SAMPLES, 2), dtype=np.float32)

    # Dramatic storm thunder crack right at 8.00s (frame 240)
    drop_idx = int(round(BGM_ENTER_SEC * SR))
    crack_len = min(int(3.6 * SR), N_SAMPLES - drop_idx)
    dt = np.arange(crack_len, dtype=np.float32) / SR

    # High-energy lightning snap transient (0..180ms)
    snap_l = bandpass_fft(rng.standard_normal(crack_len).astype(np.float32), 900.0, 8500.0)
    snap_r = bandpass_fft(rng.standard_normal(crack_len).astype(np.float32), 900.0, 8500.0)
    snap_env = np.minimum(1.0, dt / 0.004) * np.exp(-dt * 11.5)

    # Deep rolling thunder tail (30..240 Hz)
    roll_l = bandpass_fft(rng.standard_normal(crack_len).astype(np.float32), 28.0, 210.0)
    roll_r = bandpass_fft(rng.standard_normal(crack_len).astype(np.float32), 30.0, 220.0)
    roll_env = np.minimum(1.0, dt / 0.018) * np.exp(-dt * 1.15) * (0.76 + 0.24 * np.sin(2.0 * np.pi * 2.1 * dt))

    # Cinema sub-boom impact dropping 92 Hz -> 34 Hz
    freq_sweep = 34.0 + 62.0 * np.exp(-dt * 8.5)
    phase = 2.0 * np.pi * np.cumsum(freq_sweep) / SR
    sub_boom = np.sin(phase) * np.minimum(1.0, dt / 0.005) * np.exp(-dt * 2.9)

    thunder_l = snap_l * snap_env * 0.52 + roll_l * roll_env * 0.95 + sub_boom * 0.78
    thunder_r = snap_r * snap_env * 0.50 + roll_r * roll_env * 0.95 + sub_boom * 0.78

    out[drop_idx : drop_idx + crack_len, 0] += thunder_l * 0.65
    out[drop_idx : drop_idx + crack_len, 1] += thunder_r * 0.65

    # Secondary distant rumble pulse on King's accuse_point reveal (~10.55s, frame ~316)
    king_idx = int(round(10.53 * SR))
    klen = min(int(1.45 * SR), N_SAMPLES - king_idx)
    if klen > 0:
        kdt = np.arange(klen, dtype=np.float32) / SR
        kboom = np.sin(2.0 * np.pi * (40.0 * kdt + 16.0 * (1.0 - np.exp(-kdt * 7.0)) / 7.0)) * np.exp(-kdt * 2.8)
        ksnap = bandpass_fft(rng.standard_normal(klen).astype(np.float32), 600.0, 4200.0) * np.exp(-kdt * 9.0)
        out[king_idx : king_idx + klen, 0] += kboom * 0.34 + ksnap * 0.14
        out[king_idx : king_idx + klen, 1] += kboom * 0.34 + ksnap * 0.14

    # Lock mortalume_slowwalk.wav's 4.50s bass drop right onto 8.00s (frame 240)!
    bgm = read_wav_stereo_48k(BGM_PATH)
    src_start = int(round(BGM_DROP_OFFSET_SEC * SR))
    copy_len = min(N_SAMPLES - drop_idx, len(bgm) - src_start)
    seg = bgm[src_start : src_start + copy_len].copy()

    # Tiny 12ms attack fade-in to avoid click + crisp 0.22s tail fade at 12.0s
    fi = min(int(0.012 * SR), len(seg))
    seg[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    fo = min(int(0.22 * SR), len(seg))
    seg[-fo:] *= (np.linspace(1.0, 0.0, fo, dtype=np.float32) ** 1.5)[:, None]

    out[drop_idx : drop_idx + copy_len] += seg * 1.12

    # Gentle soft-knee tail clip at final 20ms so 12.0s ends razor clean
    tail_fade = 1.0 - smoothstep(11.96, 12.00, t)
    out *= tail_fade[:, None]
    return out.astype(np.float32)


def extract_envelope(master_path: Path) -> None:
    master_st = read_wav_stereo_48k(master_path)
    master = master_st.mean(axis=1)
    hop = SR / FPS
    win = int(SR / 15)  # 66ms FFT window
    freqs = np.fft.rfftfreq(win, 1.0 / SR)
    sub_mask = (freqs >= 25.0) & (freqs <= 140.0)
    mid_mask = (freqs > 140.0) & (freqs <= 2200.0)
    hann = np.hanning(win).astype(np.float32)

    sub_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    mid_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    for f in range(DURATION_FRAMES):
        center = int(f * hop)
        s0 = max(0, center - win // 2)
        seg = master[s0 : s0 + win]
        if seg.size < win:
            seg = np.pad(seg, (0, win - seg.size))
        spec = np.abs(np.fft.rfft(seg * hann))
        sub_raw[f] = float(np.sqrt(np.mean(spec[sub_mask] ** 2)))
        mid_raw[f] = float(np.sqrt(np.mean(spec[mid_mask] ** 2)))

    def smooth(a: np.ndarray, k: float) -> np.ndarray:
        out = a.copy()
        for i in range(1, len(out)):
            out[i] = max(out[i], out[i - 1] * k)
        return out

    def norm_arr(a: np.ndarray, p: float = 98.5) -> list[float]:
        scale = float(np.percentile(a, p)) if a.size else 1.0
        if scale < 1e-6:
            scale = 1.0
        return [round(float(min(1.0, max(0.0, v / scale))), 4) for v in a]

    payload = {
        "fps": FPS,
        "durationFrames": DURATION_FRAMES,
        "source": master_path.name,
        "subBass": norm_arr(smooth(sub_raw, 0.62)),
        "midEnergy": norm_arr(smooth(mid_raw, 0.55)),
    }
    OUT_ENV.parent.mkdir(parents=True, exist_ok=True)
    OUT_ENV.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(
        f"ENVELOPE_OK: {OUT_ENV} ({DURATION_FRAMES} frames, "
        f"peak_sub_f={int(np.argmax(sub_raw))}, peak_mid_f={int(np.argmax(mid_raw))})"
    )


def main() -> None:
    if not BGM_PATH.is_file():
        raise FileNotFoundError(f"Missing BGM asset: {BGM_PATH}")

    rng = np.random.default_rng(20260201)
    t = np.arange(N_SAMPLES, dtype=np.float32) / SR

    act1 = synth_act1_rain_and_rumble(t, rng)
    act2 = synth_act2_wind_and_chimes(t, rng)
    act3 = synth_act3_thunder_and_bgm(t, rng)

    mix = act1 + act2 + act3
    # Soft saturation glue before loudnorm
    mix = np.tanh(mix * 1.15) * 0.90

    OUT_MASTER.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as td:
        raw_wav = Path(td) / "wave2a_raw.wav"
        write_wav_stereo_16bit(raw_wav, mix)

        # Two-pass FFmpeg loudnorm for exact -14.0 LUFS / -1.0 dBFS true peak
        p1 = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-i",
                str(raw_wav),
                "-af",
                "loudnorm=I=-14.0:TP=-1.0:LRA=9.0:print_format=json",
                "-f",
                "null",
                "-",
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        stderr = p1.stderr
        j0 = stderr.rfind("{")
        j1 = stderr.rfind("}")
        stats = json.loads(stderr[j0 : j1 + 1])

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
        )

    shutil.copy2(OUT_MASTER, OUT_PUBLIC)
    print(f"MASTER_OK: {OUT_MASTER}")
    print(f"MIRROR_OK: {OUT_PUBLIC}")
    extract_envelope(OUT_MASTER)


if __name__ == "__main__":
    main()
