#!/usr/bin/env python3
"""Mode B+ Drop Checker, Safe ZIP Ingester, Normalizer & Reference Decoder Hook.

Features:
- Auto-detects keyframes_20s.zip and voice_studio_20s.zip placed anywhere inside
  aura_cinema/projects/<project_id>/ or colab_drops/, validates archive entries
  strictly against path traversal (zip-slip), and safely extracts:
    - valid *.png  -> shots_keyframes/
    - line_01..06.wav -> voice_studio/
- Auto-normalizes dropped C01-C11.mp4 via FFmpeg to 1080x1920 @ 30fps CFR
  (yuv420p), supporting --crop-watermark 1.06 (trim corner marks) and optional
  --match-grade (gentle luminance/contrast smoothing across Seedance/Flow/Kling).
- Prints a concise dashboard: X/16 images · Y/11 videos · Z/6 voices + exact next
  missing shot and which Seedance-first waterfall tier to open next.
- Automatically runs decode_20s_ref.py if ref/aura_v_ref.mp4 exists; otherwise
  prints the exact 1-line PowerShell copy command without failing.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

DEFAULT_CAST = ["cast_renn.png", "cast_pip.png", "cast_king.png", "cast_guards.png"]
DEFAULT_CLIPS = [f"C{i:02d}" for i in range(1, 12)]
DEFAULT_MANGA = ["M01"]
DEFAULT_VOICES = [f"line_{i:02d}.wav" for i in range(1, 7)]

TARGET_W = 1080
TARGET_H = 1920
TARGET_FPS = 30

VOICE_WAV_RE = re.compile(r"^line_\d{2}\.wav$", re.IGNORECASE)

DEFAULT_WATERFALL: dict[str, dict[str, Any]] = {
    f"C{i:02d}": {
        "lane": "action_wide" if i in (1, 2, 3, 8, 10) else "facial_acting",
        "durationSec": 5 if i == 7 else 4,
        "primary": "Google Flow (Veo 3.1 Lite / Omni Flash 1.2)",
        "fallback1": "Kling AI (kling.ai)",
        "fallback2": "Hailuo AI (hailuoai.video)",
        "generator": None,
    }
    for i in range(1, 12)
}

WATERMARKED_GENERATORS = {"kling", "hailuo"}
# Google Flow India region-locked sparkle watermark on 720x1280 native output
# (sits at ~x=80%..87%, y=88%..92%, so delogo keeps full framing & TRAITOR text intact).
FLOW_DELOGO_720P = (574, 1128, 54, 58)


def load_json_if_exists(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[WARN] Could not parse {path}: {exc}")
        return None


def safe_is_traversal(member_name: str) -> bool:
    """Reject absolute paths, drive letters, backslashes, or '..' components."""
    normalized = member_name.replace("\\", "/")
    if normalized.startswith("/") or ":" in normalized:
        return True
    parts = Path(normalized).parts
    return any(p in ("..", "") for p in parts)


def ingest_drop_zips(project_dir: Path, kf_dir: Path, voice_dir: Path) -> list[str]:
    """Safely unpack keyframes_20s.zip and voice_studio_20s.zip if present."""
    search_dirs = [project_dir, project_dir / "colab_drops"]
    actions: list[str] = []

    for zip_name, kind in (("keyframes_20s.zip", "keyframes"), ("voice_studio_20s.zip", "voice")):
        found: Path | None = None
        for d in search_dirs:
            cand = d / zip_name
            if cand.is_file():
                found = cand
                break
        if not found:
            continue

        extracted = 0
        skipped = 0
        try:
            with zipfile.ZipFile(found, "r") as zf:
                for info in zf.infolist():
                    if info.is_dir():
                        continue
                    if safe_is_traversal(info.filename):
                        print(f"[SECURITY] Blocked unsafe ZIP entry in {found.name}: {info.filename}")
                        skipped += 1
                        continue
                    base = Path(info.filename.replace("\\", "/")).name
                    if not base or base.startswith("."):
                        continue
                    if kind == "keyframes" and base.lower().endswith(".png"):
                        dst = (kf_dir / base).resolve()
                        if dst.parent != kf_dir.resolve():
                            skipped += 1
                            continue
                        with zf.open(info, "r") as src, open(dst, "wb") as out:
                            shutil.copyfileobj(src, out)
                        extracted += 1
                    elif kind == "voice" and VOICE_WAV_RE.match(base):
                        dst = (voice_dir / base.lower()).resolve()
                        if dst.parent != voice_dir.resolve():
                            skipped += 1
                            continue
                        with zf.open(info, "r") as src, open(dst, "wb") as out:
                            shutil.copyfileobj(src, out)
                        extracted += 1
                    else:
                        skipped += 1
            msg = f"Unpacked {found.name} ({extracted} valid file(s), {skipped} skipped)"
            actions.append(msg)
            print(f"[ZIP INGEST] {msg}")
        except zipfile.BadZipFile as exc:
            print(f"[WARN] Corrupt ZIP skipped ({found.name}): {exc}")

    return actions


def extract_manifest(project_dir: Path) -> tuple[list[str], list[str], list[str], list[str], dict[str, dict[str, Any]]]:
    blueprint = load_json_if_exists(project_dir / "blueprint.json")
    quota = load_json_if_exists(project_dir / "quota_tracker.json")

    cast = list(DEFAULT_CAST)
    clips = list(DEFAULT_CLIPS)
    manga = list(DEFAULT_MANGA)
    voices = list(DEFAULT_VOICES)
    waterfall: dict[str, dict[str, Any]] = {k: dict(v) for k, v in DEFAULT_WATERFALL.items()}

    if blueprint:
        bp_clips = blueprint.get("clips")
        if isinstance(bp_clips, list) and bp_clips:
            parsed_vid, parsed_img = [], []
            for item in bp_clips:
                if isinstance(item, dict) and item.get("id"):
                    cid = str(item["id"])
                    if str(item.get("kind", "video")).lower() == "image":
                        parsed_img.append(cid)
                    else:
                        parsed_vid.append(cid)
                    waterfall.setdefault(cid, {})
                    if item.get("genDurationSec"):
                        waterfall[cid]["durationSec"] = item["genDurationSec"]
            if parsed_vid:
                clips = parsed_vid
            if parsed_img:
                manga = parsed_img

        bp_voices = blueprint.get("voiceLines")
        if isinstance(bp_voices, list) and bp_voices:
            parsed_v = [
                str(v.get("filename") or f"{v['id']}.wav")
                for v in bp_voices
                if isinstance(v, dict) and (v.get("filename") or v.get("id"))
            ]
            if parsed_v:
                voices = parsed_v

    # quota_tracker.json overrides routing order (Seedance -> Flow -> Kling)
    if quota and isinstance(quota.get("clips"), dict):
        for cid, meta in quota["clips"].items():
            if isinstance(meta, dict):
                waterfall.setdefault(cid, {}).update(meta)

    return cast, clips, manga, voices, waterfall


def probe_video(ffprobe_bin: str, video_path: Path) -> dict[str, Any] | None:
    cmd = [
        ffprobe_bin, "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,pix_fmt",
        "-of", "json", str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        return None
    try:
        streams = json.loads(res.stdout).get("streams") or []
        return streams[0] if streams else None
    except json.JSONDecodeError:
        return None


def parse_fps(rate_str: str | None) -> float:
    if not rate_str or rate_str == "0/0":
        return 0.0
    if "/" in rate_str:
        n, d = rate_str.split("/", 1)
        try:
            return float(n) / float(d) if float(d) else 0.0
        except ValueError:
            return 0.0
    try:
        return float(rate_str)
    except ValueError:
        return 0.0


def is_already_normalized(info: dict[str, Any] | None) -> bool:
    if not info:
        return False
    return (
        int(info.get("width") or 0) == TARGET_W
        and int(info.get("height") or 0) == TARGET_H
        and str(info.get("pix_fmt") or "") == "yuv420p"
        and abs(parse_fps(info.get("r_frame_rate")) - TARGET_FPS) < 0.05
        and abs(parse_fps(info.get("avg_frame_rate")) - TARGET_FPS) < 0.05
    )


def normalize_video(
    ffmpeg_bin: str,
    ffprobe_bin: str | None,
    video_path: Path,
    crop_watermark: float,
    match_grade: bool,
    force: bool,
    delogo_flow: bool = False,
) -> str:
    info = probe_video(ffprobe_bin, video_path) if ffprobe_bin else None
    if crop_watermark <= 1.0 and not delogo_flow and not match_grade and not force and is_already_normalized(info):
        return "ok (1080x1920@30fps)"

    zoom = max(1.0, crop_watermark)
    scaled_w = int(math.ceil((TARGET_W * zoom) / 2.0) * 2)
    scaled_h = int(math.ceil((TARGET_H * zoom) / 2.0) * 2)
    vf_parts: list[str] = []
    if delogo_flow and info:
        iw = int(info.get("width") or 0)
        ih = int(info.get("height") or 0)
        if iw == 720 and ih == 1280:
            x, y, w, h = FLOW_DELOGO_720P
            vf_parts.append(f"delogo=x={x}:y={y}:w={w}:h={h}")
        elif iw > 0 and ih > 0 and abs((iw / ih) - (720 / 1280)) < 0.03:
            sx, sy = iw / 720.0, ih / 1280.0
            x, y, w, h = FLOW_DELOGO_720P
            vf_parts.append(f"delogo=x={int(round(x*sx))}:y={int(round(y*sy))}:w={int(round(w*sx))}:h={int(round(h*sy))}")
    vf_parts.extend([
        f"scale={scaled_w}:{scaled_h}:force_original_aspect_ratio=increase",
        f"crop={TARGET_W}:{TARGET_H}",
        f"fps={TARGET_FPS}",
        "setsar=1",
    ])
    if match_grade:
        # Gentle unifying contrast/saturation/cool-indigo toe curve across Seedance/Flow/Kling
        vf_parts.append("eq=contrast=1.04:brightness=-0.01:saturation=1.03:gamma=0.98")
    vf_parts.append("format=yuv420p")

    tmp_path = video_path.with_name(f"{video_path.stem}_norm.mp4")
    cmd = [
        ffmpeg_bin, "-y", "-i", str(video_path),
        "-vf", ",".join(vf_parts),
        "-fps_mode", "cfr", "-r", str(TARGET_FPS),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
        str(tmp_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not tmp_path.is_file() or tmp_path.stat().st_size == 0:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        err_tail = (res.stderr or "").strip().splitlines()[-3:]
        raise RuntimeError(f"FFmpeg failed on {video_path.name}: {' | '.join(err_tail)}")

    os.replace(tmp_path, video_path)
    tags = []
    if delogo_flow:
        tags.append("flow-delogo")
    if zoom > 1.0:
        tags.append(f"crop={zoom:.2f}x")
    if match_grade:
        tags.append("grade-matched")
    return f"normalized -> 1080x1920@30fps ({', '.join(tags) or 'fit'})"


def maybe_decode_reference(repo_root: Path, project_dir: Path) -> None:
    ref_mp4 = repo_root / "ref" / "aura_v_ref.mp4"
    decoder = repo_root / "aura_cinema" / "scripts" / "decode_20s_ref.py"
    if not ref_mp4.is_file():
        print("\n[REF] Missing ref/aura_v_ref.mp4 — copy it anytime with:")
        print('  Copy-Item "PATH\\TO\\your_ref.mp4" "C:\\cinematic_clips\\ref\\aura_v_ref.mp4"')
        return
    if not decoder.is_file():
        return
    print("\n[REF] Found ref/aura_v_ref.mp4 -> running decode_20s_ref.py...")
    res = subprocess.run(
        [sys.executable, str(decoder), "--ref", str(ref_mp4), "--project", str(project_dir)],
        capture_output=True, text=True,
    )
    if res.returncode == 0:
        print("  [OK] Reference decoded into ref/extracted_20s/ & ref/audio_map_20s.json")
    else:
        tail = (res.stderr or res.stdout or "").strip().splitlines()[-3:]
        print(f"  [WARN] decode_20s_ref.py exited {res.returncode}: {' | '.join(tail)}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Mode B+ drop checker, safe ZIP ingester & normalizer.")
    parser.add_argument("--project", default="aura_cinema/projects/aura_v_20s")
    parser.add_argument("--crop-watermark", type=float, default=1.0, help="e.g. 1.06 to trim free-tier corner marks.")
    parser.add_argument("--match-grade", action="store_true", help="Apply gentle cross-generator contrast/gamma match.")
    parser.add_argument("--force-normalize", action="store_true")
    parser.add_argument("--skip-ref-decode", action="store_true")
    args = parser.parse_args()

    if args.crop_watermark < 1.0:
        print(f"[ERROR] --crop-watermark must be >= 1.0 (got {args.crop_watermark})")
        return 1

    repo_root = Path(__file__).resolve().parent.parent.parent
    project_dir = Path(args.project).resolve()
    if not project_dir.is_dir():
        print(f"[ERROR] Project directory not found: {project_dir}")
        return 1

    kf_dir = project_dir / "shots_keyframes"
    vid_dir = project_dir / "shots_video"
    voice_dir = project_dir / "voice_studio"
    drops_dir = project_dir / "colab_drops"
    for d in (kf_dir, vid_dir, voice_dir, drops_dir):
        d.mkdir(parents=True, exist_ok=True)

    # 1. Safe auto-ingest of Colab ZIP bundles
    ingest_drop_zips(project_dir, kf_dir, voice_dir)

    # 2. Inventory & normalization
    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")
    cast, clips, manga, voices, waterfall = extract_manifest(project_dir)

    cast_done = sum(1 for fn in cast if (kf_dir / fn).is_file())
    missing_kf = [cid for cid in clips if not (kf_dir / f"{cid}.png").is_file()]
    missing_manga = [mid for mid in manga if not (kf_dir / f"{mid}.png").is_file()]
    total_images_expected = len(cast) + len(clips) + len(manga)
    total_images_done = cast_done + (len(clips) - len(missing_kf)) + (len(manga) - len(missing_manga))

    vid_done = 0
    missing_vid: list[str] = []
    vid_logs: list[str] = []
    for cid in clips:
        vp = vid_dir / f"{cid}.mp4"
        if not vp.is_file():
            missing_vid.append(cid)
            continue
        vid_done += 1
        if ffmpeg_bin:
            gen_key = str(waterfall.get(cid, {}).get("generator") or "").strip().lower()
            delogo_flow = gen_key == "flow"
            if args.crop_watermark > 1.0:
                clip_crop = args.crop_watermark
            elif gen_key in WATERMARKED_GENERATORS:
                clip_crop = 1.06
            else:
                clip_crop = 1.0
            try:
                st = normalize_video(
                    ffmpeg_bin, ffprobe_bin, vp, clip_crop, args.match_grade, args.force_normalize,
                    delogo_flow=delogo_flow,
                )
            except Exception as exc:
                print(f"[FAIL] {vp.name} — {exc}")
                return 1
            if gen_key:
                st = f"gen={gen_key} | {st}"
        else:
            st = "present (ffmpeg missing)"
        vid_logs.append(f"  [DONE] {vp.name} ({st})")

    missing_voice = [fn for fn in voices if not (voice_dir / fn).is_file()]
    voice_done = len(voices) - len(missing_voice)

    # 3. Concise Mode B+ Dashboard
    print(f"\n=== AURA CINEMA MODE B+ DASHBOARD: {project_dir.name} ===")
    print(f"PROGRESS: {total_images_done}/{total_images_expected} images  ·  {vid_done}/{len(clips)} videos  ·  {voice_done}/{len(voices)} voices")
    if vid_logs:
        for line in vid_logs:
            print(line)

    print("\n--- NEXT MISSING ACTION ---")
    if missing_kf:
        nxt = missing_kf[0]
        print(f"  Next Image : {nxt}.png -> Nano Banana OR overflow Colab (colab/aura_v_20s_keyframes_flux.ipynb)")
    elif missing_manga:
        print(f"  Next Image : {missing_manga[0]}.png -> Nano Banana hand-inked B&W + electric-blue manga panel")

    if missing_vid:
        nxt = missing_vid[0]
        meta = waterfall.get(nxt, {})
        dur = meta.get("durationSec", 4)
        print(f"  Next Video : {nxt}.mp4 ({dur}s, lane={meta.get('lane', 'action_wide')})")
        print(f"    Tier 1   : {meta.get('primary', 'Google Flow (Veo 3.1 Lite / Omni Flash 1.2)')}")
        print(f"    Tier 2   : {meta.get('fallback1', 'Kling AI (kling.ai)')}")
        print(f"    Tier 3   : {meta.get('fallback2', 'Hailuo AI (hailuoai.video)')}")
        print("    Prompts  : aura_cinema/projects/aura_v_20s/02_I2V_WATERFALL_PROMPTS.md")

    if missing_voice:
        print(f"  Next Voice : {', '.join(missing_voice)} -> colab/aura_v_20s_voice.ipynb (Chatterbox / F5-TTS 3-take studio)")

    if not (missing_kf or missing_manga or missing_vid or missing_voice):
        print("  ALL ASSETS READY! Run: .\\aura_cinema\\scripts\\render_parity_20s.ps1")

    if not args.skip_ref_decode:
        maybe_decode_reference(repo_root, project_dir)

    return 0


if __name__ == "__main__":
    sys.exit(main())
