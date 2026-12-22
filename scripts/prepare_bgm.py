#!/usr/bin/env python3
"""Dark Phonk Slow-Walk BGM Utility & Original Royalty-Free Fallback Generator.

Usage:
  python scripts/prepare_bgm.py [--start 01:50] [--end 02:15]

- If assets/bgm/raw_mortalume.mp3 (or .wav) is present, trims the specified
  slow-walk boss-aura section, normalizes loudness to -14 LUFS @ 48000 Hz stereo,
  and outputs assets/bgm/mortalume_slowwalk.wav (+ mirrors to public/assets/bgm/).
- ALWAYS ensures assets/bgm/aura_phonk_fallback.wav exists: a 100% original,
  hard-hitting Dark Phonk track (distorted brass lead + deep 808 sub-bass +
  cowbell/trap pulse at 128 BPM / half-time 64 BPM slow-walk groove with a clear
  silence-ready drop peak at exactly 9.000s!).
"""
from __future__ import annotations

import argparse
import math
import random
import shutil
import struct
import subprocess
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BGM_DIR = ROOT / "assets" / "bgm"
PUB_BGM_DIR = ROOT / "public" / "assets" / "bgm"
README_PATH = BGM_DIR / "README_BGM.txt"

FALLBACK_SR = 22050  # Compact tracked repo file (~1.2 MB for 15s stereo? Wait: mono=646KB! Or 16kHz mono=468KB!)
FALLBACK_DUR = 18.0


def parse_timestamp(ts: str) -> float:
    parts = [float(p) for p in ts.strip().split(":")]
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return parts[0] * 3600 + parts[1] * 60 + parts[2]


def generate_dark_phonk_fallback(out_wav: Path) -> None:
    """Synthesize punchy 100% original Dark Phonk (128 BPM / 64 BPM half-time slow-walk).

    Structure:
      0.0s - 9.0s: Light ominous cowbell/drone intro (cleanly ducked under banter)
      9.0s - 18.0s: HEAVY 808 sub-bass + distorted brass lead + trap snare/hats DROP!
    """
    sr = 16000  # 18.0s @ 16kHz mono 16-bit PCM = 562 KB (super punchy & repo-light!)
    n = int(sr * FALLBACK_DUR)
    rng = random.Random(777)
    bpm = 128.0
    beat_sec = 60.0 / bpm  # 0.46875s per beat, 0.9375s half-time slow-walk stomp

    # Dark Phonk Phrygian riff frequencies (D#3, E3, G#3, D#3, B2, C#3)
    riff_notes = [155.56, 164.81, 207.65, 155.56, 123.47, 138.59, 155.56, 116.54]
    cowbell_notes = [587.33, 587.33, 622.25, 587.33, 466.16, 523.25, 587.33, 440.00]

    sub_p = brass_p = brass2_p = cb_p = lp = 0.0
    samples: list[float] = []

    for i in range(n):
        t = i / sr
        beat_idx = int(t / beat_sec)
        beat_pos = (t % beat_sec) / beat_sec
        half_pos = (t % (beat_sec * 2.0)) / (beat_sec * 2.0)
        is_drop = t >= 9.0
        dt_drop = t - 9.0 if is_drop else 0.0

        # Intro bed (0-8.55s): moody filtered drone + distant muted cowbell ticks
        # Dramatic silence break (8.55s-9.00s) right before the colossal 9.000s drop!
        if not is_drop:
            if t >= 8.55:
                samples.append(0.0)
                continue
            drone = math.sin(math.tau * 38.89 * t) * 0.22 + math.sin(math.tau * 58.27 * t) * 0.12
            cb_env = math.exp(-beat_pos * 12.0) * (0.18 if beat_idx % 2 == 0 else 0.07)
            cb_f = cowbell_notes[beat_idx % len(cowbell_notes)]
            cb_sig = (math.sin(math.tau * cb_f * beat_pos * beat_sec) + 0.5 * math.sin(math.tau * cb_f * 1.48 * beat_pos * beat_sec)) * cb_env
            raw = drone * 0.50 + cb_sig * 0.26
            lp += 0.14 * (raw - lp)
            samples.append(math.tanh(lp * 1.2) * 0.48)
            continue

        # === DROP SECTION (9.0s - 18.0s): HUGE 808 + DISTORTED BRASS + COWBELL ===
        kick_freq = 148.0 * math.exp(-half_pos * 16.0) + 38.0
        sub_p += math.tau * kick_freq / sr
        kick_env = math.exp(-half_pos * 4.2) * (1.0 - math.exp(-half_pos * 140.0))
        sub_808 = math.tanh(math.sin(sub_p) * 2.1) * kick_env * 0.85

        # Extra massive initial sub slam right at 9.000s for razor-sharp beat_sync lock!
        init_boom = math.sin(math.tau * (105.0 * math.exp(-dt_drop * 6.5) + 34.0) * dt_drop) * math.exp(-dt_drop * 1.8) * 1.35

        # Gritty distorted dark brass lead on slow-walk half-bar
        note_idx = int(dt_drop / beat_sec) % len(riff_notes)
        nf = riff_notes[note_idx]
        brass_p += math.tau * nf / sr
        brass2_p += math.tau * (nf * 1.007) / sr  # menacing detune
        saw1 = (brass_p / math.pi) % 2.0 - 1.0
        saw2 = (brass2_p / math.pi) % 2.0 - 1.0
        brass_env = (1.0 - math.exp(-beat_pos * 30.0)) * (0.45 + 0.55 * math.exp(-beat_pos * 3.0))
        brass = math.tanh((saw1 + saw2) * 1.45) * brass_env * 0.42

        # Iconic Memphis phonk cowbell riff
        cb_f = cowbell_notes[note_idx]
        cb_t = (dt_drop % (beat_sec * 0.5))
        cb_p += math.tau * cb_f / sr
        cb_env = math.exp(-cb_t * 16.0)
        cowbell = math.tanh((math.sin(cb_p) + 0.65 * math.sin(cb_p * 1.48)) * 1.8) * cb_env * 0.32

        # Snappy half-time snare on off-half-beat
        snare_pos = ((dt_drop + beat_sec) % (beat_sec * 2.0))
        snare = (rng.uniform(-1.0, 1.0) * math.exp(-snare_pos * 24.0) * 0.55 +
                 math.sin(math.tau * 220.0 * snare_pos) * math.exp(-snare_pos * 34.0) * 0.35)

        # Rapid trap hi-hat 16th ticks
        hh_pos = dt_drop % (beat_sec * 0.25)
        hh = rng.uniform(-1.0, 1.0) * math.exp(-hh_pos * 90.0) * 0.16

        mix = sub_808 * 0.78 + init_boom * 0.65 + brass * 0.52 + cowbell * 0.44 + snare * 0.40 + hh
        lp += 0.52 * (mix - lp)
        samples.append(math.tanh(lp * 1.35))

    # Micro fades to avoid clicks
    fade_n = int(sr * 0.015)
    for i in range(fade_n):
        samples[i] *= i / fade_n
        samples[n - 1 - i] *= i / fade_n

    peak = max((abs(s) for s in samples), default=1.0) or 1.0
    scale = 0.90 / peak
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        buf = bytearray(n * 2)
        for i, s in enumerate(samples):
            struct.pack_into("<h", buf, i * 2, max(-32767, min(32767, int(s * scale * 32767))))
        wf.writeframes(bytes(buf))
    print(f"[BGM] Generated Dark Phonk fallback: {out_wav.name} ({FALLBACK_DUR:.1f}s @ {sr}Hz mono, {out_wav.stat().st_size // 1024} KB)")


def write_readme() -> None:
    BGM_DIR.mkdir(parents=True, exist_ok=True)
    README_PATH.write_text(
        """=== AURA ENGINE BGM DROP SLOT ===

To use your MORTALUME slow-walk phonk track (instead of the built-in royalty-free fallback):
1. Drop your audio file here as:
      assets/bgm/raw_mortalume.mp3   (or .wav)
2. Run the one-command PowerShell swapper:
      .\\scripts\\swap_bgm.ps1 -EpisodeDir episodes/aura_clip01_test
   (or customize timestamps: -Start "01:50" -End "02:15")

The swapper trims the heavy boss-aura slow-walk drop, normalizes to -14 LUFS,
auto-detects the exact bass-drop millisecond via beat_sync.py, re-mixes master.wav,
and prints the exact git + gh workflow commands to cloud-render!
""",
        encoding="utf-8",
    )


def trim_user_mortalume(start_ts: str, end_ts: str) -> Path | None:
    raw = None
    for ext in ("mp3", "wav", "m4a", "flac"):
        cand = BGM_DIR / f"raw_mortalume.{ext}"
        if cand.exists():
            raw = cand
            break
    if not raw:
        return None

    start_s = parse_timestamp(start_ts)
    end_s = parse_timestamp(end_ts)
    dur_s = max(5.0, end_s - start_s)
    out = BGM_DIR / "mortalume_slowwalk.wav"
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{start_s:.3f}",
        "-t", f"{dur_s:.3f}",
        "-i", str(raw),
        "-af", "loudnorm=I=-14:TP=-1:LRA=11",
        "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le",
        str(out),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg trim failed: {res.stderr}")
    shutil.copy2(out, PUB_BGM_DIR / out.name)
    print(f"[BGM] Trimmed {raw.name} [{start_ts} -> {end_ts}] => {out} ({out.stat().st_size // 1024} KB)")
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="01:50", help="Start timestamp for raw_mortalume (MM:SS)")
    ap.add_argument("--end", default="02:15", help="End timestamp for raw_mortalume (MM:SS)")
    args = ap.parse_args()

    BGM_DIR.mkdir(parents=True, exist_ok=True)
    PUB_BGM_DIR.mkdir(parents=True, exist_ok=True)
    write_readme()

    fallback = BGM_DIR / "aura_phonk_fallback.wav"
    generate_dark_phonk_fallback(fallback)
    shutil.copy2(fallback, PUB_BGM_DIR / fallback.name)

    active = trim_user_mortalume(args.start, args.end)
    if active:
        print(f"[ACTIVE BGM] User track ready -> {active.relative_to(ROOT)}")
    else:
        print(f"[ACTIVE BGM] No raw_mortalume found; using royalty-free fallback -> {fallback.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
