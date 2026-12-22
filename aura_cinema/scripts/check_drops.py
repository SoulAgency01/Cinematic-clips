#!/usr/bin/env python3
"""Check web-drop assets for aura_cinema projects and normalize video clips.

Scans shots_keyframes/, shots_video/, and voice_studio/, auto-normalizes any
dropped C01-C11.mp4 clips via FFmpeg to 1080x1920 @ 30fps CFR (yuv420p) with
optional center crop-zoom watermark removal, and prints the exact next clip
plus free generator waterfall recommendation.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

DEFAULT_CAST = ["cast_renn.png", "cast_pip.png", "cast_king.png", "cast_guards.png"]
DEFAULT_CLIPS = [f"C{i:02d}" for i in range(1, 12)]
DEFAULT_MANGA = ["M01"]
DEFAULT_VOICES = [f"line_{i:02d}.wav" for i in range(1, 7)]

TARGET_W = 1080
TARGET_H = 1920
TARGET_FPS = 30

DEFAULT_WATERFALL: dict[str, dict[str, Any]] = {
    "C01": {"lane": "action_wide", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Dreamina (Seedance 2.5)", "fallback2": "Kling (Kling 4.0 / 3.0)"},
    "C02": {"lane": "action_wide", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Dreamina (Seedance 2.5)", "fallback2": "Kling (Kling 4.0 / 3.0)"},
    "C03": {"lane": "action_wide", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Dreamina (Seedance 2.5)", "fallback2": "Kling (Kling 4.0 / 3.0)"},
    "C04": {"lane": "facial_acting", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
    "C05": {"lane": "facial_acting", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
    "C06": {"lane": "facial_acting", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
    "C07": {"lane": "facial_acting", "durationSec": 5, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
    "C08": {"lane": "action_wide", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Dreamina (Seedance 2.5)", "fallback2": "Kling (Kling 4.0 / 3.0)"},
    "C09": {"lane": "facial_acting", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
    "C10": {"lane": "action_wide", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Dreamina (Seedance 2.5)", "fallback2": "Kling (Kling 4.0 / 3.0)"},
    "C11": {"lane": "facial_acting", "durationSec": 4, "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)", "fallback1": "Kling (Kling 4.0 / 3.0)", "fallback2": "Dreamina (Seedance 2.5)"},
}


def load_json_if_exists(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[WARN] Could not parse {path}: {exc}")
        return None


def extract_manifest(project_dir: Path) -> tuple[list[str], list[str], list[str], list[str], dict[str, dict[str, Any]]]:
    """Read blueprint.json and quota_tracker.json if present; fallback to defaults."""
    blueprint = load_json_if_exists(project_dir / "blueprint.json")
    quota = load_json_if_exists(project_dir / "quota_tracker.json")

    cast = list(DEFAULT_CAST)
    clips = list(DEFAULT_CLIPS)
    manga = list(DEFAULT_MANGA)
    voices = list(DEFAULT_VOICES)
    waterfall: dict[str, dict[str, Any]] = {k: dict(v) for k, v in DEFAULT_WATERFALL.items()}

    if blueprint:
        bp_clips = blueprint.get("clips") or blueprint.get("sourceClips")
        if isinstance(bp_clips, list) and bp_clips:
            parsed_vid = []
            parsed_img = []
            for item in bp_clips:
                if isinstance(item, str):
                    stem = Path(item).stem
                    if item.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                        parsed_img.append(stem)
                    else:
                        parsed_vid.append(stem)
                elif isinstance(item, dict) and item.get("id"):
                    cid = str(item["id"])
                    kind = str(item.get("kind") or "video").lower()
                    if kind == "image":
                        parsed_img.append(cid)
                    else:
                        parsed_vid.append(cid)
                    waterfall.setdefault(cid, {})
                    if item.get("genDurationSec"):
                        waterfall[cid].setdefault("durationSec", item["genDurationSec"])
                    if item.get("category"):
                        waterfall[cid].setdefault("lane", item["category"])
                    if item.get("primaryTool"):
                        waterfall[cid].setdefault("primary", item["primaryTool"])
                    if item.get("fallback1"):
                        waterfall[cid].setdefault("fallback1", item["fallback1"])
                    if item.get("fallback2"):
                        waterfall[cid].setdefault("fallback2", item["fallback2"])
            if parsed_vid:
                clips = parsed_vid
            if parsed_img:
                manga = parsed_img
        elif isinstance(bp_clips, dict) and bp_clips:
            clips = [str(k) for k in bp_clips.keys()]

        bp_manga = blueprint.get("mangaFrames") or blueprint.get("impactFrames")
        if isinstance(bp_manga, list) and bp_manga:
            parsed_m = [
                Path(m).stem if isinstance(m, str) else str(m.get("id", ""))
                for m in bp_manga
            ]
            parsed_m = [m for m in parsed_m if m]
            if parsed_m:
                manga = parsed_m

        bp_voices = blueprint.get("voiceLines") or blueprint.get("dialogue")
        if isinstance(bp_voices, list) and bp_voices:
            parsed_v = []
            for item in bp_voices:
                if isinstance(item, str):
                    parsed_v.append(item if item.endswith(".wav") else f"{item}.wav")
                elif isinstance(item, dict):
                    fn = item.get("filename") or (f"{item['id']}.wav" if item.get("id") else None)
                    if fn:
                        parsed_v.append(str(fn))
            if parsed_v:
                voices = parsed_v

        bp_cast = blueprint.get("castAnchors")
        if isinstance(bp_cast, list) and bp_cast:
            cast = [str(c) if str(c).endswith(".png") else f"{c}.png" for c in bp_cast]

    if quota:
        q_clips = quota.get("clips")
        if isinstance(q_clips, dict):
            for cid, meta in q_clips.items():
                if isinstance(meta, dict):
                    waterfall.setdefault(cid, {}).update(meta)

    return cast, clips, manga, voices, waterfall


def probe_video(ffprobe_bin: str, video_path: Path) -> dict[str, Any] | None:
    cmd = [
        ffprobe_bin,
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,pix_fmt,duration",
        "-of", "json",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        return None
    try:
        payload = json.loads(res.stdout)
        streams = payload.get("streams") or []
        return streams[0] if streams else None
    except json.JSONDecodeError:
        return None


def parse_fps(rate_str: str | None) -> float:
    if not rate_str or rate_str == "0/0":
        return 0.0
    if "/" in rate_str:
        num, den = rate_str.split("/", 1)
        try:
            d = float(den)
            return float(num) / d if d else 0.0
        except ValueError:
            return 0.0
    try:
        return float(rate_str)
    except ValueError:
        return 0.0


def is_already_normalized(info: dict[str, Any] | None) -> bool:
    if not info:
        return False
    w = int(info.get("width") or 0)
    h = int(info.get("height") or 0)
    pix_fmt = str(info.get("pix_fmt") or "")
    r_fps = parse_fps(info.get("r_frame_rate"))
    avg_fps = parse_fps(info.get("avg_frame_rate"))
    return (
        w == TARGET_W
        and h == TARGET_H
        and pix_fmt == "yuv420p"
        and abs(r_fps - TARGET_FPS) < 0.05
        and abs(avg_fps - TARGET_FPS) < 0.05
    )


def normalize_video(
    ffmpeg_bin: str,
    ffprobe_bin: str | None,
    video_path: Path,
    crop_watermark: float,
    force: bool,
) -> str:
    info = probe_video(ffprobe_bin, video_path) if ffprobe_bin else None
    if crop_watermark <= 1.0 and not force and is_already_normalized(info):
        return "ok (already 1080x1920@30fps)"

    zoom = max(1.0, crop_watermark)
    scaled_w = int(math.ceil((TARGET_W * zoom) / 2.0) * 2)
    scaled_h = int(math.ceil((TARGET_H * zoom) / 2.0) * 2)
    vf = (
        f"scale={scaled_w}:{scaled_h}:force_original_aspect_ratio=increase,"
        f"crop={TARGET_W}:{TARGET_H},"
        f"fps={TARGET_FPS},"
        "setsar=1,"
        "format=yuv420p"
    )

    tmp_path = video_path.with_name(f"{video_path.stem}_norm.mp4")
    cmd = [
        ffmpeg_bin,
        "-y",
        "-i", str(video_path),
        "-vf", vf,
        "-vsync", "cfr",
        "-r", str(TARGET_FPS),
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "18",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-an",
        str(tmp_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not tmp_path.is_file() or tmp_path.stat().st_size == 0:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        err_tail = (res.stderr or "").strip().splitlines()[-3:]
        raise RuntimeError(f"FFmpeg failed on {video_path.name}: {' | '.join(err_tail)}")

    os.replace(tmp_path, video_path)
    tag = f"crop={zoom:.2f}x" if zoom > 1.0 else "fit"
    return f"normalized -> 1080x1920@30fps ({tag})"


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate & normalize aura_cinema web-drop assets.")
    parser.add_argument(
        "--project",
        default="aura_cinema/projects/aura_v_20s",
        help="Path to project directory (default: aura_cinema/projects/aura_v_20s)",
    )
    parser.add_argument(
        "--crop-watermark",
        type=float,
        default=1.0,
        help="Optional center crop-zoom factor (>1.0, e.g. 1.06) to trim corner watermarks.",
    )
    parser.add_argument(
        "--force-normalize",
        action="store_true",
        help="Re-encode dropped MP4s even if already 1080x1920 @ 30fps yuv420p.",
    )
    args = parser.parse_args()

    if args.crop_watermark < 1.0:
        print(f"[ERROR] --crop-watermark must be >= 1.0 (got {args.crop_watermark})")
        return 1

    project_dir = Path(args.project).resolve()
    if not project_dir.is_dir():
        print(f"[ERROR] Project directory not found: {project_dir}")
        return 1

    kf_dir = project_dir / "shots_keyframes"
    vid_dir = project_dir / "shots_video"
    voice_dir = project_dir / "voice_studio"
    for d in (kf_dir, vid_dir, voice_dir):
        d.mkdir(parents=True, exist_ok=True)

    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")

    cast, clips, manga, voices, waterfall = extract_manifest(project_dir)

    print(f"=== AURA CINEMA DROP CHECK: {project_dir.name} ===")
    print(f"Project Path: {project_dir}\n")

    # 1. Cast anchors
    cast_done = 0
    print("[Cast Anchors — shots_keyframes/]")
    for fn in cast:
        exists = (kf_dir / fn).is_file()
        cast_done += int(exists)
        mark = "DONE" if exists else "MISS"
        print(f"  [{mark}] {fn}")

    # 2. Keyframes + manga frame
    kf_done = 0
    missing_kf: list[str] = []
    print("\n[Start Keyframes & Manga Frame — shots_keyframes/]")
    for cid in clips:
        fn = f"{cid}.png"
        exists = (kf_dir / fn).is_file()
        kf_done += int(exists)
        if not exists:
            missing_kf.append(cid)
        mark = "DONE" if exists else "MISS"
        print(f"  [{mark}] {fn}")
    manga_done = 0
    missing_manga: list[str] = []
    for mid in manga:
        fn = f"{mid}.png"
        exists = (kf_dir / fn).is_file()
        manga_done += int(exists)
        if not exists:
            missing_manga.append(mid)
        mark = "DONE" if exists else "MISS"
        print(f"  [{mark}] {fn} (manga impact frame)")

    # 3. Dropped videos (+ auto-normalize)
    vid_done = 0
    missing_vid: list[str] = []
    print("\n[I2V Video Clips — shots_video/]")
    for cid in clips:
        vp = vid_dir / f"{cid}.mp4"
        if not vp.is_file():
            missing_vid.append(cid)
            print(f"  [MISS] {vp.name}")
            continue
        vid_done += 1
        if ffmpeg_bin:
            try:
                status = normalize_video(ffmpeg_bin, ffprobe_bin, vp, args.crop_watermark, args.force_normalize)
            except Exception as exc:
                print(f"  [FAIL] {vp.name} — {exc}")
                return 1
        else:
            status = "present (ffmpeg not found — skipped normalization)"
        print(f"  [DONE] {vp.name}  ({status})")

    # 4. Voice stems
    voice_done = 0
    missing_voice: list[str] = []
    print("\n[Voice Stems — voice_studio/]")
    for fn in voices:
        exists = (voice_dir / fn).is_file()
        voice_done += int(exists)
        if not exists:
            missing_voice.append(fn)
        mark = "DONE" if exists else "MISS"
        print(f"  [{mark}] {fn}")

    # Summary & Next Action
    print("\n--- SUMMARY ---")
    print(f"  Cast Anchors : {cast_done}/{len(cast)}")
    print(f"  Keyframes    : {kf_done}/{len(clips)} (+ {manga_done}/{len(manga)} manga)")
    print(f"  Video Clips  : {vid_done}/{len(clips)}")
    print(f"  Voice Stems  : {voice_done}/{len(voices)}")

    print("\n--- NEXT ACTION ---")
    if missing_kf:
        nxt = missing_kf[0]
        print(f"  Next Keyframe: {nxt}.png (Nano Banana / Gemini web image gen)")
        print("  Prompt file  : 01_NANO_BANANA_KEYFRAMES.md")
    elif missing_manga:
        nxt = missing_manga[0]
        print(f"  Next Image   : {nxt}.png (hand-inked B&W manga impact frame w/ electric-blue aura)")
        print("  Prompt file  : 01_NANO_BANANA_KEYFRAMES.md")
    if missing_vid:
        nxt = missing_vid[0]
        meta = waterfall.get(nxt, {})
        dur = meta.get("durationSec", 4)
        lane = meta.get("lane", "action_wide")
        primary = meta.get("primary", "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)")
        fb1 = meta.get("fallback1", "Dreamina (Seedance 2.5)")
        fb2 = meta.get("fallback2", "Kling (Kling 4.0 / 3.0)")
        print(f"  Next I2V Clip: {nxt}.mp4 ({dur}s, lane={lane})")
        print(f"    Primary    : {primary}")
        print(f"    Fallback 1 : {fb1}")
        print(f"    Fallback 2 : {fb2}")
        print("  Prompt file  : 02_I2V_WATERFALL_PROMPTS.md")
    if missing_voice:
        print(f"  Next Voice   : {', '.join(missing_voice)}")
        print("    Generator  : colab/aura_v_20s_voice.ipynb (free Colab T4 + Chatterbox TTS)")
    if not (missing_kf or missing_manga or missing_vid or missing_voice):
        print("  ALL ASSETS READY! Run master_audio_20s.py and render the final 20s cut.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
