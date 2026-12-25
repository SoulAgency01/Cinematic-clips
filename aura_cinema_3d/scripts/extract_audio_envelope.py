#!/usr/bin/env python3
"""Extracts deterministic 30fps audio-reactive envelope JSON from master_13s.wav.

Outputs per-frame normalized [0..1] arrays:
- subBass   (25-140 Hz kick/808 energy)
- midEnergy (140-2200 Hz harmonic/synth body)
- voiceRms  (combined active speech amplitude from line_02..line_06.wav)
"""

from __future__ import annotations

import json
import wave
from pathlib import Path

import numpy as np

FPS = 30
DURATION_FRAMES = 405
MASTER_WAV = Path(r"C:\cinematic_clips\renders\aura_v_3d_test\master_13s.wav")
OUT_JSON = Path(r"C:\cinematic_clips\aura_cinema_3d\projects\aura_v_13s\audio_envelope.json")
VOICE_DIR = Path(r"C:\cinematic_clips\aura_cinema\projects\aura_v_20s\voice_studio")

VOICE_PLACEMENTS = [
    ("line_02.wav", 0.12),
    ("line_03.wav", 1.65),
    ("line_04.wav", 3.50),
    ("line_05.wav", 6.25),
    ("line_06.wav", 11.62),
]


def read_wav_mono(path: Path) -> tuple[int, np.ndarray]:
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
    if nch > 1:
        data = data.reshape(-1, nch).mean(axis=1)
    return sr, data


def norm_arr(arr: np.ndarray, p: float = 98.0) -> list[float]:
    scale = float(np.percentile(arr, p)) if arr.size else 1.0
    if scale < 1e-6:
        scale = 1.0
    return [round(float(min(1.0, max(0.0, v / scale))), 4) for v in arr]


def main() -> None:
    sr, master = read_wav_mono(MASTER_WAV)
    hop = sr / FPS
    win = int(sr / 15)  # 66ms FFT window for solid sub-bass resolution
    freqs = np.fft.rfftfreq(win, 1.0 / sr)
    sub_mask = (freqs >= 25.0) & (freqs <= 140.0)
    mid_mask = (freqs > 140.0) & (freqs <= 2200.0)
    hann = np.hanning(win)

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

    voice_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    for fn, start_sec in VOICE_PLACEMENTS:
        vp = VOICE_DIR / fn
        if not vp.is_file():
            continue
        vsr, vdata = read_wav_mono(vp)
        vhop = vsr / FPS
        for lf in range(int(np.ceil(len(vdata) / vhop))):
            gf = int(round(start_sec * FPS)) + lf
            if 0 <= gf < DURATION_FRAMES:
                a = int(lf * vhop)
                seg = vdata[a : a + int(vhop)]
                if seg.size > 0:
                    voice_raw[gf] = max(voice_raw[gf], float(np.sqrt(np.mean(seg * seg))))

    # Mild temporal smoothing so lights feel physical instead of jittery
    def smooth(a: np.ndarray, k: float = 0.55) -> np.ndarray:
        out = a.copy()
        for i in range(1, len(out)):
            out[i] = max(out[i], out[i - 1] * k)
        return out

    payload = {
        "fps": FPS,
        "durationFrames": DURATION_FRAMES,
        "source": MASTER_WAV.name,
        "subBass": norm_arr(smooth(sub_raw, 0.62)),
        "midEnergy": norm_arr(smooth(mid_raw, 0.55)),
        "voiceRms": norm_arr(smooth(voice_raw, 0.45), 99.0),
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"ENVELOPE_OK: {OUT_JSON} ({DURATION_FRAMES} frames, peak_sub_at_f={int(np.argmax(sub_raw))})")


if __name__ == "__main__":
    main()
