#!/usr/bin/env python3
"""Forensic 20.3s reference video decoder for Aura Cinema (low-RAM mode).

Inspects ONLY 00:00.000 -> --max-sec (default 20.300s / 609 frames @ 30fps):
1. Detects scene cuts via PySceneDetect (with FFmpeg fallback).
2. Saves one mid-frame thumbnail per shot in blueprint.json:
   ref/extracted_20s/S01.png ... S17.png
3. Computes low-frequency (20-160 Hz) RMS energy envelope, onset strengths,
   dead-silence windows, and locked millisecond cue regions via librosa +
   soundfile (with pure-stdlib FFmpeg PCM fallback) and writes:
   ref/audio_map_20s.json

If the reference video is missing, prints a clear copy instruction and exits
cleanly with code 0.
"""

from __future__ import annotations

import argparse
import array
import json
import math
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


REPO_ROOT = Path(__file__).resolve().parents[2]
FPS_DEFAULT = 30
HOP_MS = 20  # 50 Hz envelope: crisp millisecond precision with tiny memory footprint
LOW_HZ = 20.0
HIGH_HZ = 160.0

DEFAULT_CUE_WINDOWS: List[Tuple[str, float, float, str]] = [
    ("narration", 0.0, 4.2, "Narration hook ('In this town...')"),
    ("bass_drop_1", 4.3, 6.8, "Bass Drop #1 + shockwave dome blast"),
    ("dead_silence_1", 6.8, 11.6, "Dead Silence #1 dialogue stare-down"),
    ("bass_drop_2", 11.6, 12.2, "Bass Drop #2 + Manga Impact Frame"),
    ("tension_dialogue_build", 12.2, 20.3, "Royal Guards tension & banter build"),
]


def resolve_path(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (REPO_ROOT / p)


def find_ffmpeg() -> Optional[str]:
    return shutil.which("ffmpeg")


def find_ffprobe() -> Optional[str]:
    return shutil.which("ffprobe")


def probe_video_info(video_path: Path) -> Dict[str, Any]:
    ffprobe = find_ffprobe()
    if not ffprobe:
        return {}
    cmd = [
        ffprobe,
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,nb_frames,duration",
        "-show_entries", "format=duration",
        "-of", "json",
        str(video_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        return {}
    try:
        data = json.loads(proc.stdout)
        stream = (data.get("streams") or [{}])[0]
        fmt = data.get("format") or {}
        r_fr = stream.get("r_frame_rate", "30/1")
        num, den = (r_fr.split("/") + ["1"])[:2]
        fps = float(num) / max(float(den), 1.0)
        dur = float(stream.get("duration") or fmt.get("duration") or 0.0)
        return {
            "width": int(stream.get("width") or 0),
            "height": int(stream.get("height") or 0),
            "fps": round(fps, 3),
            "durationSec": round(dur, 4),
        }
    except Exception:
        return {}


def detect_cuts_scenedetect(video_path: Path, max_sec: float, threshold: float = 27.0) -> Optional[List[Dict[str, Any]]]:
    try:
        from scenedetect import SceneManager, open_video  # type: ignore
        from scenedetect.detectors import ContentDetector  # type: ignore
    except ImportError:
        return None

    try:
        video = open_video(str(video_path))
        manager = SceneManager()
        manager.add_detector(ContentDetector(threshold=threshold))
        # Restrict detection strictly to [0, max_sec] in low-RAM mode.
        end_time = video.base_timecode + max_sec
        manager.detect_scenes(video=video, end_time=end_time, show_progress=False)
        scene_list = manager.get_scene_list(start_in_scene=True)
        cuts: List[Dict[str, Any]] = []
        for idx, (start_tc, end_tc) in enumerate(scene_list, start=1):
            start_s = min(float(start_tc.get_seconds()), max_sec)
            end_s = min(float(end_tc.get_seconds()), max_sec)
            if end_s <= start_s:
                continue
            cuts.append({
                "index": idx,
                "startSec": round(start_s, 3),
                "endSec": round(end_s, 3),
                "startMs": int(round(start_s * 1000)),
                "endMs": int(round(end_s * 1000)),
                "detector": "scenedetect",
            })
        return cuts
    except Exception as exc:
        print(f"[warn] scenedetect failed ({exc}); falling back to FFmpeg scene detection.")
        return None


def detect_cuts_ffmpeg(video_path: Path, max_sec: float, scene_thresh: float = 0.28) -> List[Dict[str, Any]]:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print("[warn] ffmpeg not found; skipping scene cut detection.")
        return []

    cmd = [
        ffmpeg,
        "-hide_banner",
        "-loglevel", "info",
        "-t", f"{max_sec:.3f}",
        "-i", str(video_path),
        "-vf", f"select='gt(scene,{scene_thresh})',showinfo",
        "-an",
        "-f", "null",
        "-",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    cut_times: List[float] = [0.0]
    for line in proc.stderr.splitlines():
        if "pts_time:" not in line:
            continue
        marker = line.split("pts_time:", 1)[1]
        token = marker.split()[0]
        try:
            t = float(token)
        except ValueError:
            continue
        if 0.05 < t < max_sec and (t - cut_times[-1]) >= 0.15:
            cut_times.append(t)
    cut_times.append(max_sec)

    cuts: List[Dict[str, Any]] = []
    for i in range(len(cut_times) - 1):
        start_s = cut_times[i]
        end_s = cut_times[i + 1]
        cuts.append({
            "index": i + 1,
            "startSec": round(start_s, 3),
            "endSec": round(end_s, 3),
            "startMs": int(round(start_s * 1000)),
            "endMs": int(round(end_s * 1000)),
            "detector": "ffmpeg_select",
        })
    return cuts


def extract_shot_thumbnails(
    video_path: Path,
    blueprint: Dict[str, Any],
    out_dir: Path,
    max_sec: float,
) -> List[Dict[str, Any]]:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print("[warn] ffmpeg not found; cannot extract reference thumbnails.")
        return []

    out_dir.mkdir(parents=True, exist_ok=True)
    shots = blueprint.get("shots") or []
    extracted: List[Dict[str, Any]] = []

    for shot in shots:
        shot_id = str(shot.get("id", "S00"))
        start_s = float(shot.get("startSec", 0.0))
        end_s = min(float(shot.get("endSec", max_sec)), max_sec)
        if start_s >= max_sec:
            continue
        mid_s = max(0.0, min((start_s + end_s) * 0.5, max(0.0, max_sec - 0.034)))
        out_file = out_dir / f"{shot_id}.png"
        cmd = [
            ffmpeg,
            "-y",
            "-hide_banner",
            "-loglevel", "error",
            "-ss", f"{mid_s:.3f}",
            "-i", str(video_path),
            "-frames:v", "1",
            "-q:v", "2",
            str(out_file),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        ok = proc.returncode == 0 and out_file.exists()
        if not ok:
            print(f"[warn] failed extracting {shot_id} @ {mid_s:.3f}s: {proc.stderr.strip()}")
        extracted.append({
            "shotId": shot_id,
            "midSec": round(mid_s, 3),
            "midMs": int(round(mid_s * 1000)),
            "startSec": round(start_s, 3),
            "endSec": round(end_s, 3),
            "thumbnail": str(out_file.relative_to(REPO_ROOT)).replace("\\", "/") if out_file.is_relative_to(REPO_ROOT) else str(out_file),
            "ok": ok,
        })
    return extracted


def rms_to_db(rms: float) -> float:
    return round(20.0 * math.log10(max(rms, 1e-6)), 2)


def analyze_audio_librosa(
    video_path: Path,
    max_sec: float,
    tmp_dir: Path,
) -> Optional[Dict[str, Any]]:
    try:
        import librosa  # type: ignore
        import numpy as np  # type: ignore
        import soundfile as sf  # type: ignore
    except ImportError:
        return None

    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return None

    wav_path = tmp_dir / "ref_full_20s.wav"
    cmd = [
        ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
        "-t", f"{max_sec:.3f}",
        "-i", str(video_path),
        "-vn", "-ac", "1", "-ar", "22050", "-acodec", "pcm_s16le",
        str(wav_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0 or not wav_path.exists():
        return None

    y, sr = sf.read(str(wav_path), dtype="float32")
    if y.ndim > 1:
        y = np.mean(y, axis=1)
    y = y[: int(sr * max_sec)]
    hop = max(1, int(sr * (HOP_MS / 1000.0)))
    n_fft = 2048

    stft_mag = np.abs(librosa.stft(y, n_fft=n_fft, hop_length=hop, center=True))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=n_fft)
    sub_mask = (freqs >= LOW_HZ) & (freqs <= HIGH_HZ)
    sub_rms = np.sqrt(np.mean(stft_mag[sub_mask, :] ** 2, axis=0)) / max(n_fft * 0.25, 1.0)
    full_rms = librosa.feature.rms(y=y, frame_length=n_fft, hop_length=hop, center=True)[0]
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)

    n = min(len(sub_rms), len(full_rms), len(onset_env))
    times = [round((i * hop) / sr, 3) for i in range(n)]
    low_vals = [float(sub_rms[i]) for i in range(n)]
    full_vals = [float(full_rms[i]) for i in range(n)]
    onset_vals = [float(onset_env[i]) for i in range(n)]

    return {
        "backend": "librosa+soundfile",
        "sampleRate": int(sr),
        "hopMs": HOP_MS,
        "timesSec": times,
        "lowBandRms": low_vals,
        "fullBandRms": full_vals,
        "onsetStrength": onset_vals,
    }


def read_wav_rms_envelope(wav_path: Path, hop_ms: int, max_sec: float) -> Tuple[int, List[float]]:
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        if sampwidth != 2:
            raise ValueError(f"Expected 16-bit PCM wav, got sampwidth={sampwidth}")
        max_frames = int(sr * max_sec)
        hop_frames = max(1, int(sr * (hop_ms / 1000.0)))
        env: List[float] = []
        frames_read = 0
        while frames_read < max_frames:
            to_read = min(hop_frames, max_frames - frames_read)
            raw = wf.readframes(to_read)
            if not raw:
                break
            samples = array.array("h")
            samples.frombytes(raw)
            if sys.byteorder != "little":
                samples.byteswap()
            count = len(samples)
            if count == 0:
                break
            if n_channels > 1:
                acc = 0.0
                frames_in_chunk = count // n_channels
                for i in range(0, frames_in_chunk * n_channels, n_channels):
                    mono = sum(samples[i : i + n_channels]) / (n_channels * 32768.0)
                    acc += mono * mono
                env.append(math.sqrt(acc / max(frames_in_chunk, 1)))
            else:
                acc = 0.0
                for s in samples:
                    v = s / 32768.0
                    acc += v * v
                env.append(math.sqrt(acc / count))
            frames_read += to_read
    return sr, env


def analyze_audio_ffmpeg_fallback(
    video_path: Path,
    max_sec: float,
    tmp_dir: Path,
) -> Optional[Dict[str, Any]]:
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        return None

    sr_target = 16000
    full_wav = tmp_dir / "ref_full_fb.wav"
    low_wav = tmp_dir / "ref_low_fb.wav"

    cmd_full = [
        ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
        "-t", f"{max_sec:.3f}",
        "-i", str(video_path),
        "-vn", "-ac", "1", "-ar", str(sr_target), "-acodec", "pcm_s16le",
        str(full_wav),
    ]
    cmd_low = [
        ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
        "-t", f"{max_sec:.3f}",
        "-i", str(video_path),
        "-vn", "-af", f"highpass=f={int(LOW_HZ)},lowpass=f={int(HIGH_HZ)}",
        "-ac", "1", "-ar", str(sr_target), "-acodec", "pcm_s16le",
        str(low_wav),
    ]

    p1 = subprocess.run(cmd_full, capture_output=True, text=True)
    p2 = subprocess.run(cmd_low, capture_output=True, text=True)
    if p1.returncode != 0 or p2.returncode != 0 or not full_wav.exists() or not low_wav.exists():
        print("[warn] audio stream extraction failed (video may have no audio track).")
        return None

    sr, full_vals = read_wav_rms_envelope(full_wav, HOP_MS, max_sec)
    _, low_vals = read_wav_rms_envelope(low_wav, HOP_MS, max_sec)
    n = min(len(full_vals), len(low_vals))
    full_vals = full_vals[:n]
    low_vals = low_vals[:n]

    onset_vals: List[float] = [0.0]
    for i in range(1, n):
        d_full = max(0.0, full_vals[i] - full_vals[i - 1])
        d_low = max(0.0, low_vals[i] - low_vals[i - 1])
        onset_vals.append(d_full * 0.6 + d_low * 1.4)

    times = [round((i * HOP_MS) / 1000.0, 3) for i in range(n)]
    return {
        "backend": "ffmpeg_pcm_fallback",
        "sampleRate": int(sr),
        "hopMs": HOP_MS,
        "timesSec": times,
        "lowBandRms": low_vals,
        "fullBandRms": full_vals,
        "onsetStrength": onset_vals,
    }


def normalize(values: List[float]) -> List[float]:
    peak = max(values) if values else 0.0
    if peak <= 1e-9:
        return [0.0 for _ in values]
    return [round(v / peak, 4) for v in values]


def find_silence_windows(
    times: List[float],
    low_rms: List[float],
    full_rms: List[float],
    min_duration_sec: float = 0.4,
) -> List[Dict[str, Any]]:
    if not times:
        return []
    low_peak = max(low_rms) if low_rms else 0.0
    full_peak = max(full_rms) if full_rms else 0.0
    low_thr = max(0.004, low_peak * 0.14)
    full_thr = max(0.008, full_peak * 0.16)

    windows: List[Dict[str, Any]] = []
    start_idx: Optional[int] = None
    for i, t in enumerate(times):
        is_quiet = (low_rms[i] <= low_thr) and (full_rms[i] <= full_thr)
        if is_quiet and start_idx is None:
            start_idx = i
        elif not is_quiet and start_idx is not None:
            dur = times[i - 1] - times[start_idx]
            if dur >= min_duration_sec:
                windows.append({
                    "startSec": round(times[start_idx], 3),
                    "endSec": round(times[i - 1], 3),
                    "startMs": int(round(times[start_idx] * 1000)),
                    "endMs": int(round(times[i - 1] * 1000)),
                    "durationSec": round(dur, 3),
                })
            start_idx = None

    if start_idx is not None:
        dur = times[-1] - times[start_idx]
        if dur >= min_duration_sec:
            windows.append({
                "startSec": round(times[start_idx], 3),
                "endSec": round(times[-1], 3),
                "startMs": int(round(times[start_idx] * 1000)),
                "endMs": int(round(times[-1] * 1000)),
                "durationSec": round(dur, 3),
            })
    return windows


def find_bass_peaks(
    times: List[float],
    low_norm: List[float],
    onset_norm: List[float],
    min_gap_sec: float = 0.5,
    threshold: float = 0.48,
) -> List[Dict[str, Any]]:
    peaks: List[Dict[str, Any]] = []
    last_t = -999.0
    n = len(times)
    for i in range(1, max(1, n - 1)):
        score = low_norm[i] * 0.65 + onset_norm[i] * 0.35
        prev_score = low_norm[i - 1] * 0.65 + onset_norm[i - 1] * 0.35
        next_score = low_norm[i + 1] * 0.65 + onset_norm[i + 1] * 0.35
        if score >= threshold and score >= prev_score and score >= next_score:
            if times[i] - last_t >= min_gap_sec:
                peaks.append({
                    "timeSec": round(times[i], 3),
                    "timeMs": int(round(times[i] * 1000)),
                    "lowNorm": round(low_norm[i], 4),
                    "onsetNorm": round(onset_norm[i], 4),
                    "score": round(score, 4),
                })
                last_t = times[i]
    return peaks


def summarize_cue_regions(
    times: List[float],
    low_rms: List[float],
    full_rms: List[float],
    onset_norm: List[float],
    max_sec: float,
) -> Dict[str, Dict[str, Any]]:
    regions: Dict[str, Dict[str, Any]] = {}
    for key, s_start, s_end, label in DEFAULT_CUE_WINDOWS:
        if s_start >= max_sec:
            continue
        c_end = min(s_end, max_sec)
        idxs = [i for i, t in enumerate(times) if s_start <= t <= c_end]
        if idxs:
            sub_low = [low_rms[i] for i in idxs]
            sub_full = [full_rms[i] for i in idxs]
            sub_on = [onset_norm[i] for i in idxs]
            peak_local = max(range(len(idxs)), key=lambda k: sub_low[k])
            peak_t = times[idxs[peak_local]]
            mean_low = sum(sub_low) / len(sub_low)
            mean_full = sum(sub_full) / len(sub_full)
            peak_low = max(sub_low)
            peak_onset = max(sub_on)
        else:
            peak_t = s_start
            mean_low = 0.0
            mean_full = 0.0
            peak_low = 0.0
            peak_onset = 0.0

        regions[key] = {
            "label": label,
            "startSec": round(s_start, 3),
            "endSec": round(c_end, 3),
            "startMs": int(round(s_start * 1000)),
            "endMs": int(round(c_end * 1000)),
            "peakBassSec": round(peak_t, 3),
            "peakBassMs": int(round(peak_t * 1000)),
            "peakLowRmsDb": rms_to_db(peak_low),
            "meanLowRmsDb": rms_to_db(mean_low),
            "meanFullRmsDb": rms_to_db(mean_full),
            "peakOnsetNorm": round(peak_onset, 4),
        }
    return regions


def load_blueprint(project_dir: Path) -> Dict[str, Any]:
    bp_path = project_dir / "blueprint.json"
    if not bp_path.exists():
        print(f"[warn] blueprint not found at {bp_path}; shot thumbnails will be skipped.")
        return {}
    with bp_path.open("r", encoding="utf-8") as f:
        return json.load(f)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Decode the first 20.3s of ref/aura_v_ref.mp4 into shot thumbnails and ref/audio_map_20s.json."
    )
    parser.add_argument(
        "--ref",
        default="ref/aura_v_ref.mp4",
        help="Path to the reference video (default: ref/aura_v_ref.mp4).",
    )
    parser.add_argument(
        "--project",
        default="aura_cinema/projects/aura_v_20s",
        help="Path to project directory containing blueprint.json (default: aura_cinema/projects/aura_v_20s).",
    )
    parser.add_argument(
        "--max-sec",
        type=float,
        default=20.3,
        help="Maximum duration in seconds to inspect (default: 20.3 -> 609 frames @ 30fps).",
    )
    args = parser.parse_args()

    ref_path = resolve_path(args.ref)
    project_dir = resolve_path(args.project)
    max_sec = max(0.5, float(args.max_sec))

    if not ref_path.exists():
        print("============================================================")
        print("Reference video not found — skipping forensic decode cleanly.")
        print("Copy your reference clip to:")
        print(r"  C:\cinematic_clips\ref\aura_v_ref.mp4")
        print(f"(Expected path: {ref_path})")
        print("Then re-run: python aura_cinema/scripts/decode_20s_ref.py")
        print("============================================================")
        return 0

    ref_dir = ref_path.parent
    extracted_dir = ref_dir / "extracted_20s"
    audio_map_path = ref_dir / "audio_map_20s.json"

    blueprint = load_blueprint(project_dir)
    fps = int(blueprint.get("fps") or FPS_DEFAULT)
    max_frames = int(round(max_sec * fps))

    print(f"[decode] Reference : {ref_path}")
    print(f"[decode] Window    : 0.000s -> {max_sec:.3f}s ({max_frames} frames @ {fps}fps)")
    print(f"[decode] Project   : {project_dir}")

    video_info = probe_video_info(ref_path)

    # 1) Scene cut detection (PySceneDetect preferred, FFmpeg fallback).
    cuts = detect_cuts_scenedetect(ref_path, max_sec)
    if cuts is None:
        cuts = detect_cuts_ffmpeg(ref_path, max_sec)
    print(f"[decode] Detected {len(cuts)} scene cuts within {max_sec:.3f}s.")

    # 2) Extract one mid-frame PNG thumbnail per blueprint shot.
    thumbnails = extract_shot_thumbnails(ref_path, blueprint, extracted_dir, max_sec)
    ok_thumbs = sum(1 for t in thumbnails if t["ok"])
    print(f"[decode] Extracted {ok_thumbs}/{len(thumbnails)} shot thumbnails to {extracted_dir}")

    # 3) Low-frequency RMS (20-160 Hz), onset strengths, and dead-silence windows.
    with tempfile.TemporaryDirectory(prefix="aura_decode_20s_") as td:
        tmp_dir = Path(td)
        audio = analyze_audio_librosa(ref_path, max_sec, tmp_dir)
        if audio is None:
            audio = analyze_audio_ffmpeg_fallback(ref_path, max_sec, tmp_dir)

    if audio is not None:
        times = audio["timesSec"]
        low_rms = audio["lowBandRms"]
        full_rms = audio["fullBandRms"]
        low_norm = normalize(low_rms)
        full_norm = normalize(full_rms)
        onset_norm = normalize(audio["onsetStrength"])
        silence_windows = find_silence_windows(times, low_rms, full_rms)
        bass_peaks = find_bass_peaks(times, low_norm, onset_norm)
        cue_regions = summarize_cue_regions(times, low_rms, full_rms, onset_norm, max_sec)
        audio_payload: Dict[str, Any] = {
            "backend": audio["backend"],
            "sampleRate": audio["sampleRate"],
            "hopMs": audio["hopMs"],
            "lowBandHz": [LOW_HZ, HIGH_HZ],
            "cueRegions": cue_regions,
            "silenceWindows": silence_windows,
            "bassPeaks": bass_peaks,
            "envelope": [
                {
                    "tSec": times[i],
                    "tMs": int(round(times[i] * 1000)),
                    "lowNorm": low_norm[i],
                    "fullNorm": full_norm[i],
                    "onsetNorm": onset_norm[i],
                }
                for i in range(len(times))
            ],
        }
        print(
            f"[decode] Audio analysis ({audio['backend']}): "
            f"{len(times)} frames, {len(bass_peaks)} bass peaks, {len(silence_windows)} silence windows."
        )
    else:
        audio_payload = {
            "backend": "unavailable",
            "sampleRate": 0,
            "hopMs": HOP_MS,
            "lowBandHz": [LOW_HZ, HIGH_HZ],
            "cueRegions": summarize_cue_regions([], [], [], [], max_sec),
            "silenceWindows": [],
            "bassPeaks": [],
            "envelope": [],
        }
        print("[warn] Audio analysis unavailable; wrote structural cue windows only.")

    output = {
        "referenceVideo": str(ref_path.relative_to(REPO_ROOT)).replace("\\", "/") if ref_path.is_relative_to(REPO_ROOT) else str(ref_path),
        "projectId": blueprint.get("projectId", project_dir.name),
        "maxSec": round(max_sec, 3),
        "maxMs": int(round(max_sec * 1000)),
        "fps": fps,
        "maxFrames": max_frames,
        "videoInfo": video_info,
        "detectedCuts": cuts,
        "shotThumbnails": thumbnails,
        "audio": audio_payload,
    }

    audio_map_path.parent.mkdir(parents=True, exist_ok=True)
    with audio_map_path.open("w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)
    print(f"[decode] Wrote {audio_map_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
