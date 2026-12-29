#!/usr/bin/env python3
"""Automated QA Verification & Single 4x3 Contact Sheet Generator.

Checks rendered MP4 via ffprobe:
- codec: h264
- resolution: 1080x1920
- fps: 30/1
- pixel format: yuv420p
- duration within +/-0.1s of manifest
- audio: aac, 48000 Hz, 2 channels

Then extracts 12 evenly/event-spaced frames directly from the MP4 and stitches
ONE single 4x3 contact sheet (~1440x1920) with frame/timestamp overlays.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def pick_12_frames(manifest: dict, total_frames: int) -> list[int]:
    """Select 12 crisp frames covering key edit events + even coverage across the MP4."""
    candidates: set[int] = set()

    # Key event moments (glints, flashes, midpoints of slots, equations, counters)
    for g in manifest.get("starGlints") or []:
        candidates.add(int(g["startFrame"]) + 1)
    for fl in manifest.get("impactFlashes") or []:
        candidates.add(int(fl["frame"]))
    for s in manifest.get("slots") or []:
        mid = int(s["startFrame"]) + int(s["durationFrames"]) // 2
        candidates.add(mid)
    for eq in manifest.get("equations") or []:
        mid = (int(eq["startFrame"]) + int(eq["endFrame"])) // 2
        candidates.add(mid)
    for c in manifest.get("counters") or []:
        mid = (int(c["startFrame"]) + int(c["endFrame"])) // 2
        candidates.add(mid)

    # Evenly spaced backbone
    for i in range(12):
        f = int(round((total_frames - 2) * (i + 0.5) / 12.0))
        candidates.add(max(0, min(total_frames - 1, f)))

    valid = sorted(f for f in candidates if 0 <= f < total_frames)
    if len(valid) <= 12:
        # Pad if needed
        step = max(1, (total_frames - 1) // 12)
        cur = 0
        while len(valid) < 12:
            if cur not in valid:
                valid.append(min(total_frames - 1, cur))
            cur += step
        return sorted(valid)[:12]

    # Always keep rare short events (glints & flashes) first, then fill evenly
    pinned = sorted({
        *(int(g["startFrame"]) + 1 for g in (manifest.get("starGlints") or [])),
        *(int(fl["frame"]) for fl in (manifest.get("impactFlashes") or [])),
    })
    chosen = [f for f in pinned if 0 <= f < total_frames]
    remaining = [f for f in valid if f not in chosen]
    need = 12 - len(chosen)
    if need > 0 and remaining:
        for i in range(need):
            idx = int(round(i * (len(remaining) - 1) / max(1, need - 1))) if need > 1 else len(remaining) // 2
            f = remaining[idx]
            if f not in chosen:
                chosen.append(f)
    # Fill any tiny duplicate shortfall
    for f in valid:
        if len(chosen) >= 12:
            break
        if f not in chosen:
            chosen.append(f)
    return sorted(chosen[:12])


def main() -> None:
    ap = argparse.ArgumentParser(description="Verify rendered Hybrid MP4 and generate 4x3 contact sheet")
    ap.add_argument("--video", required=True, help="Path to rendered MP4")
    ap.add_argument("--manifest", required=True, help="Path to HybridEditManifest JSON")
    ap.add_argument("--sheet", required=True, help="Output 4x3 contact sheet PNG path")
    args = ap.parse_args()

    video = Path(args.video).resolve()
    manifest = json.loads(Path(args.manifest).resolve().read_text(encoding="utf-8"))
    sheet_path = Path(args.sheet).resolve()
    sheet_path.parent.mkdir(parents=True, exist_ok=True)

    if not video.exists() or video.stat().st_size == 0:
        print(f"[ERROR] Video missing or empty: {video}", file=sys.stderr)
        sys.exit(1)

    pr = subprocess.run([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,nb_frames,sample_rate,channels:format=duration,size",
        "-of", "json", str(video),
    ], capture_output=True, text=True)
    if pr.returncode != 0:
        print(f"[ERROR] ffprobe failed:\n{pr.stderr}", file=sys.stderr)
        sys.exit(1)

    info = json.loads(pr.stdout)
    streams = info.get("streams") or []
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    dur = float(info["format"]["duration"])
    expected_fps = int(manifest.get("fps", 30))
    expected_frames = int(manifest["durationFrames"])
    expected_dur = expected_frames / expected_fps

    checks = {
        "video_present": v is not None,
        "codec_h264": bool(v and v.get("codec_name") == "h264"),
        "res_1080x1920": bool(v and v.get("width") == manifest["width"] and v.get("height") == manifest["height"]),
        "fps_30": bool(v and v.get("r_frame_rate") in (f"{expected_fps}/1", str(expected_fps))),
        "pix_yuv420p": bool(v and v.get("pix_fmt") == "yuv420p"),
        "dur_tol_0_1s": abs(dur - expected_dur) <= 0.1,
        "audio_aac_48k_stereo": bool(
            a and a.get("codec_name") == "aac" and str(a.get("sample_rate")) == "48000" and int(a.get("channels", 0)) == 2
        ),
    }

    failed = [k for k, ok in checks.items() if not ok]
    if failed:
        print(f"[ERROR] Probe checks failed: {failed} | v={v} | a={a} | dur={dur:.3f} (exp {expected_dur:.3f})", file=sys.stderr)
        print("PROBE_OK=0")
        sys.exit(1)
    print(f"PROBE_OK=1 codec=h264 {v['width']}x{v['height']} fps={v['r_frame_rate']} pix={v['pix_fmt']} dur={dur:.3f}s audio=aac/{a['sample_rate']}Hz/{a['channels']}ch")

    # Build 4x3 contact sheet (~1440x1920 => 4 cols * 360w, 3 rows * 640h)
    total_frames = int(v.get("nb_frames") or expected_frames)
    frames = pick_12_frames(manifest, total_frames)

    tile_w, tile_h = 360, 640
    cols, rows = 4, 3
    sheet = Image.new("RGB", (cols * tile_w, rows * tile_h), (6, 9, 18))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("arial.ttf", 20)
    except OSError:
        font = ImageFont.load_default()

    tmp_frame_dir = Path(sheet_path.parent) / "_qa_frames_tmp"
    tmp_frame_dir.mkdir(parents=True, exist_ok=True)
    for idx, fn in enumerate(frames):
        ts = fn / expected_fps
        fp = tmp_frame_dir / f"f_{idx:02d}.png"
        ext = subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{ts:.4f}",
            "-i", str(video),
            "-frames:v", "1",
            "-vf", f"scale={tile_w}:{tile_h}",
            str(fp),
        ], capture_output=True, text=True)
        if ext.returncode == 0 and fp.exists():
            im = Image.open(fp).convert("RGB")
            col = idx % cols
            row = idx // cols
            x, y = col * tile_w, row * tile_h
            sheet.paste(im, (x, y))
            lbl = f"F{fn:03d} | {ts:.2f}s"
            draw.rectangle([x + 6, y + 6, x + 168, y + 34], fill=(6, 9, 18), outline=(0, 240, 255), width=1)
            draw.text((x + 12, y + 9), lbl, fill=(246, 249, 255), font=font)
            fp.unlink(missing_ok=True)

    try:
        tmp_frame_dir.rmdir()
    except OSError:
        pass

    sheet.save(sheet_path, format="PNG")
    print(f"SHEET_OUT={sheet_path} SIZE={sheet.size[0]}x{sheet.size[1]} FRAMES={frames}")


if __name__ == "__main__":
    main()
