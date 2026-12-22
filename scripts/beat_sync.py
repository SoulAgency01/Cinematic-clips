#!/usr/bin/env python3
"""Millisecond Low-Frequency Beat-Drop Detector (Phase 4.3).

Analyzes the active BGM track (prefers assets/bgm/mortalume_slowwalk.wav over
assets/bgm/aura_phonk_fallback.wav), isolates 20-150 Hz low-end RMS energy,
finds the exact sharpest bass-drop onset timestamp in milliseconds, computes
exact alignment offset (`bgmDropStartTimeSec`) so the BGM drop hits right on
the episode's scripted `dropFrame` at 30fps, and writes beat_sync.json + updates
episode.json's `bgmDropStartTimeSec` cleanly.
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def resolve_active_bgm(episode: dict) -> Path:
    candidates = [
        ROOT / "assets" / "bgm" / "mortalume_slowwalk.wav",
        ROOT / (episode.get("bgmTrack") or "assets/bgm/mortalume_slowwalk.wav"),
        ROOT / (episode.get("bgmFallbackTrack") or "assets/bgm/aura_phonk_fallback.wav"),
        ROOT / "assets" / "bgm" / "aura_phonk_fallback.wav",
    ]
    for c in candidates:
        if c.exists() and c.stat().st_size > 1024:
            return c
    raise FileNotFoundError("No active Aura BGM found! Run scripts/prepare_bgm.py first.")


def detect_bass_drop_ms(audio_path: Path) -> tuple[int, float]:
    """Decode low-pass 20-150 Hz mono PCM via FFmpeg and locate sharpest RMS jump."""
    sr = 4000
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(audio_path),
        "-af", "highpass=f=20,lowpass=f=150",
        "-ar", str(sr), "-ac", "1", "-f", "s16le", "-",
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0 or not res.stdout:
        raise RuntimeError(f"FFmpeg low-end analysis failed for {audio_path}")

    import struct
    n_samples = len(res.stdout) // 2
    samples = struct.unpack(f"<{n_samples}h", res.stdout[: n_samples * 2])

    win = int(sr * 0.05)  # 50 ms window
    hop = int(sr * 0.01)  # 10 ms precision
    energies: list[float] = []
    for start in range(0, max(1, n_samples - win), hop):
        sq = 0.0
        for s in samples[start : start + win]:
            nf = s / 32768.0
            sq += nf * nf
        energies.append(math.sqrt(sq / win))

    if len(energies) < 20:
        return 0, 0.0

    # Find sharpest positive jump from quiet 400ms pre-window to peak 150ms post-window
    best_idx = 0
    best_score = -1.0
    max_e = max(energies) or 1.0
    pre_w = 30   # 300ms before
    post_w = 12  # 120ms after
    for i in range(pre_w, len(energies) - post_w):
        pre_avg = sum(energies[i - pre_w : i]) / pre_w
        post_avg = sum(energies[i : i + post_w]) / post_w
        jump = post_avg - pre_avg
        # Strongly favor transitions that jump up toward high bass energy
        score = jump * 1.4 + (post_avg / max_e) * 0.45 - (pre_avg / max_e) * 0.25
        if score > best_score:
            best_score = score
            best_idx = i

    drop_ms = best_idx * 10
    return drop_ms, best_score


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/beat_sync.py <episode_dir>")
        sys.exit(1)

    ep_dir = Path(sys.argv[1]).resolve()
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        raise FileNotFoundError(f"Missing {ep_json}")

    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    fps = int(episode.get("fps", 30))
    drop_frame = int(episode.get("dropFrame", round(9.0 * fps)))
    target_drop_sec = drop_frame / fps

    bgm_path = resolve_active_bgm(episode)
    detected_ms, score = detect_bass_drop_ms(bgm_path)
    detected_sec = detected_ms / 1000.0

    # bgmDropStartTimeSec = timestamp inside the BGM file where playback begins
    # so that the BGM's drop lands on target_drop_sec (or aligned cleanly if intro < target).
    bgm_offset_sec = round(detected_sec - target_drop_sec, 3)

    report = {
        "episodeId": episode["id"],
        "activeBgm": str(bgm_path.relative_to(ROOT)).replace("\\", "/"),
        "detectedBgmDropMs": detected_ms,
        "detectedBgmDropSec": round(detected_sec, 3),
        "targetDropFrame": drop_frame,
        "targetDropSec": round(target_drop_sec, 3),
        "bgmDropStartTimeSec": bgm_offset_sec,
        "onsetConfidenceScore": round(score, 4),
    }

    (ep_dir / "beat_sync.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    episode["bgmDropStartTimeSec"] = bgm_offset_sec
    ep_json.write_text(json.dumps(episode, indent=2) + "\n", encoding="utf-8")

    print(
        f"[BEAT-SYNC] Active BGM: {report['activeBgm']}\n"
        f"  Detected drop peak : {detected_ms} ms ({detected_sec:.3f}s)\n"
        f"  Target episode drop: frame {drop_frame} ({target_drop_sec:.3f}s @ {fps}fps)\n"
        f"  Aligned seek offset: bgmDropStartTimeSec={bgm_offset_sec:+.3f}s (confidence={score:.3f})"
    )


if __name__ == "__main__":
    main()
