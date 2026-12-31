#!/usr/bin/env python3
"""Aura Hybrid Studio v2.0 — Layer 1 Pre-Flight Validator & Run Diagnostics.

Modes:
1. Default pre-flight check:
   python preflight_check.py --manifest aura_hybrid_ltx/shot_manifest.json
   Validates enabled shots against aura_hybrid_ltx/kaggle_dataset/:
   - Keyframe exists
   - Hard-blocks drifted frames 16687.png / 16688.png
   - VoiceDNA shots have both 48kHz and 24kHz WAVs
   - stage1W % 32 == 0, stage1H % 32 == 0, numFrames % 8 == 1, fps == 24
   - Prints estimated Kaggle T4 runtime and OVER_BATCH_WARNING if > 7.5h

2. Diagnostics & retry manifest mode:
   python preflight_check.py --diagnose-run aura_hybrid_ltx/cloud_outputs/outputs/run_metrics.json \
       [--manifest aura_hybrid_ltx/shot_manifest.json] \
       [--out-retry aura_hybrid_ltx/retry_manifest.json]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_DATASET = ROOT / "kaggle_dataset"
DEFAULT_MANIFEST = ROOT / "shot_manifest.json"
BLOCKED_KEYFRAMES = {"16687.png", "16688.png"}
OVER_BATCH_LIMIT_MIN = 7.5 * 60.0  # 450 minutes


def resolve_voice_names(wav_file: str) -> tuple[str, str]:
    if wav_file.endswith("_24k_mono.wav"):
        name_24 = wav_file
        name_48 = wav_file.replace("_24k_mono.wav", ".wav")
    else:
        name_48 = wav_file
        stem = wav_file[:-4] if wav_file.lower().endswith(".wav") else wav_file
        name_24 = f"{stem}_24k_mono.wav"
    return name_48, name_24


def estimate_clip_minutes(num_frames: int, stage1_res: str) -> float:
    if num_frames <= 73:
        base = 14.5
    elif num_frames == 121:
        base = 24.0
    else:
        base = 24.0 * (num_frames / 121.0)
    # Slight scaling if user explicitly overrides above 448x800
    try:
        w, h = (int(x) for x in stage1_res.lower().split("x"))
        px_ratio = (w * h) / float(448 * 800)
        if px_ratio > 1.05:
            base *= px_ratio * 1.15
    except Exception:
        pass
    return base


def run_preflight(manifest_path: Path, dataset_dir: Path) -> int:
    if not manifest_path.exists():
        print(f"[ERROR] Manifest missing: {manifest_path}", file=sys.stderr)
        print("PREFLIGHT_OK=0")
        return 1

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    kf_dir = dataset_dir / "keyframes"
    aud_dir = dataset_dir / "audio"
    errors: list[str] = []
    warnings: list[str] = []
    enabled_shots = [s for s in manifest.get("shots", []) if s.get("enabled", False)]

    if not enabled_shots:
        errors.append("Zero enabled shots in manifest")

    total_est_min = 5.1  # boot + ComfyUI + 37.85 GB /tmp download

    for s in enabled_shots:
        sid = s.get("shotId", "<unknown>")
        kf_file = str(s.get("keyframeFile", ""))
        if not kf_file:
            errors.append(f"{sid}: missing keyframeFile")
        else:
            if Path(kf_file).name in BLOCKED_KEYFRAMES:
                errors.append(f"{sid}: HARD-BLOCKED drifted keyframe '{kf_file}'")
            elif not (kf_dir / kf_file).exists():
                errors.append(f"{sid}: keyframe not found in {kf_dir / kf_file}")

        res_str = str(s.get("stage1Res", manifest.get("defaults", {}).get("stage1Res", "448x800")))
        try:
            w_str, h_str = res_str.lower().split("x")
            w, h = int(w_str), int(h_str)
            if w % 32 != 0 or h % 32 != 0:
                errors.append(f"{sid}: stage1Res {res_str} not divisible by 32")
            if (w, h) != (448, 800):
                warnings.append(f"{sid}: non-default stage1Res {res_str} (default production is 448x800 -> 896x1600)")
        except Exception:
            errors.append(f"{sid}: invalid stage1Res format '{res_str}'")

        frames = int(s.get("numFrames", 0))
        if frames <= 0 or frames % 8 != 1:
            errors.append(f"{sid}: numFrames={frames} must satisfy numFrames % 8 == 1")
        elif frames < 121:
            warnings.append(f"{sid}: numFrames={frames} ({frames/24.0:.2f}s) is below 121f (5.0s @ 24fps) story-episode default minimum")

        fps = int(s.get("fps", 0))
        if fps != 24:
            errors.append(f"{sid}: fps={fps} must equal 24")

        amode = s.get("audioMode", "")
        if amode == "voicedna_frozen_audio":
            wf = str(s.get("voiceWavFile", ""))
            if not wf:
                errors.append(f"{sid}: voicedna_frozen_audio requires voiceWavFile")
            else:
                name_48, name_24 = resolve_voice_names(wf)
                if not (aud_dir / name_48).exists():
                    errors.append(f"{sid}: missing 48kHz WAV {aud_dir / name_48}")
                if not (aud_dir / name_24).exists():
                    errors.append(f"{sid}: missing 24kHz WAV {aud_dir / name_24}")

        clip_est = estimate_clip_minutes(frames, res_str)
        total_est_min += clip_est
        print(f"  [SHOT] {sid} | kf={kf_file} | {res_str}->{int(res_str.split('x')[0])*2}x{int(res_str.split('x')[1])*2 if 'x' in res_str else 0} | {frames}f@{fps} | {amode} | est={clip_est:.1f}m")

    print(f"EST_TOTAL_MINUTES={total_est_min:.1f} ({total_est_min/60.0:.2f}h) enabled={len(enabled_shots)}")
    if total_est_min > OVER_BATCH_LIMIT_MIN:
        msg = f"OVER_BATCH_WARNING: estimated {total_est_min/60.0:.2f}h exceeds 7.50h safe Kaggle overnight window — split into smaller batches!"
        warnings.append(msg)
        print(msg)

    for w in warnings:
        print(f"[WARN] {w}")
    for e in errors:
        print(f"[ERROR] {e}", file=sys.stderr)

    if errors:
        print(f"PREFLIGHT_OK=0 ({len(errors)} error(s))")
        return 1
    print("PREFLIGHT_OK=1")
    return 0


def run_diagnose(metrics_path: Path, manifest_path: Path, out_retry: Path) -> int:
    if not metrics_path.exists():
        print(f"[ERROR] run_metrics.json not found: {metrics_path}", file=sys.stderr)
        return 1

    metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
    clips = metrics.get("clips", [])
    errs = metrics.get("errors", [])
    print(f"RUN_STATUS={metrics.get('status', 'unknown')} PASSED={len(clips)} FAILED={len(errs)}")
    for c in clips:
        print(f"  [PASS] {c.get('shotId')} | {c.get('stage1Res', '?')}->{c.get('stage2Res', '?')} | {c.get('minutes', 0)}m | {c.get('sizeMb', 0)}MB | probeOk={c.get('probeOk', True)}")
    failed_ids: list[str] = []
    for e in errs:
        sid = e.get("shotId", "<unknown>")
        failed_ids.append(sid)
        rh = e.get("routingHint", "code_bug")
        snippet = str(e.get("error", "")).splitlines()[0][:180]
        print(f"  [FAIL] {sid} | routingHint={rh} | {snippet}")

    if failed_ids and manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        retry_shots = []
        for s in manifest.get("shots", []):
            if s.get("shotId") in failed_ids:
                sc = {k: v for k, v in s.items() if not k.startswith("_")}
                sc["enabled"] = True
                retry_shots.append(sc)
        retry_manifest = {
            **{k: v for k, v in manifest.items() if k != "shots"},
            "projectId": f"{manifest.get('projectId', 'retry')}_retry",
            "description": f"Auto-generated retry manifest from {metrics_path.name} ({len(retry_shots)} failed shot(s)).",
            "skipIfExists": True,
            "shots": retry_shots,
        }
        out_retry.parent.mkdir(parents=True, exist_ok=True)
        out_retry.write_text(json.dumps(retry_manifest, indent=2), encoding="utf-8")
        print(f"RETRY_MANIFEST_WRITTEN={out_retry} shots={len(retry_shots)}")
    elif not failed_ids:
        print("NO_FAILED_SHOTS=1")
    return 0


def main() -> None:
    ap = argparse.ArgumentParser(description="Aura Hybrid v2.0 Pre-Flight Validator & Run Diagnostics")
    ap.add_argument("--manifest", default=str(DEFAULT_MANIFEST), help="Path to shot_manifest.json")
    ap.add_argument("--dataset", default=str(DEFAULT_DATASET), help="Path to kaggle_dataset directory")
    ap.add_argument("--diagnose-run", default="", help="Path to run_metrics.json to diagnose & generate retry manifest")
    ap.add_argument("--out-retry", default=str(ROOT / "retry_manifest.json"), help="Output path for retry manifest")
    args = ap.parse_args()

    if args.diagnose_run:
        sys.exit(run_diagnose(Path(args.diagnose_run), Path(args.manifest), Path(args.out_retry)))
    sys.exit(run_preflight(Path(args.manifest), Path(args.dataset)))


if __name__ == "__main__":
    main()
