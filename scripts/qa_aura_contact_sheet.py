#!/usr/bin/env python3
"""Aura Engine Key-Frame Visual QA Contact Sheet Generator (Phase 6.4 & Phase 11.1).

Renders 8 critical showcase frames at 540x960 (--scale=0.5) using Remotion + WebGL swangle
with showSafeArea=true (for QA inspection ONLY — production MP4s use showSafeArea=false!):
  0.8s  (F024) - Act 1 golden_sunset walk
  5.2s  (F156) - Act 2 purple_eclipse + 20-ft giant low-angle + violet magic circle
  7.8s  (F234) - Deadpan cyan eye-flare ding + cyan magic circle
  8.65s (F260) - Giant sweat_panic trembling reaction face
  9.05s (F271) - Selective-color B&W + Cyan Manga Impact Frame
  10.3s (F309) - Crimson apocalypse + sky beam + shockwave + Rank Card slam
  12.2s (F366) - Macro Planet Earth space pullback + atmospheric shockwave ring
  14.5s (F435) - Dead-silence sidekick + shadow hands + Loop Title Card

Usage:
  python scripts/qa_aura_contact_sheet.py episodes/aura_clip01_test
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def find_npx() -> str:
    return shutil.which("npx") or shutil.which("npx.cmd") or "npx"


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/qa_aura_contact_sheet.py <episode_dir>")
        sys.exit(1)

    ep_dir = Path(sys.argv[1]).resolve()
    ep_json = ep_dir / "episode.json"
    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_id = episode["id"]
    fps = int(episode.get("fps", 30))

    # 8 exact milestone showcase frames
    targets = [
        (24, "0.8s | Act1 Walk"),
        (156, "5.2s | Giant+Eclipse"),
        (234, "7.8s | Eye Flare"),
        (260, "8.67s | Sweat Panic"),
        (271, "9.03s | Manga Flash"),
        (309, "10.3s | Beam+Rank"),
        (366, "12.2s | Planet Earth"),
        (435, "14.5s | Loop Card"),
    ]

    tmp_dir = ROOT / "remotion-tmp" / f"qa_{ep_id}"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    props_file = tmp_dir / "qa_aura_props.json"
    props_file.write_text(
        json.dumps({
            "episode": episode,
            "audioSrc": f"episodes/{ep_id}/audio/master.wav",
            "showSafeArea": True,
            "muteAudio": True,
        }),
        encoding="utf-8",
    )

    npx_bin = find_npx()
    gl_backend = os.getenv("REMOTION_GL", "swangle")
    print(f"[AURA QA] Rendering {len(targets)} frames (540x960, gl={gl_backend}) for {ep_id}...")

    tiles: list[tuple[str, Path]] = []
    for idx, (fno, tag) in enumerate(targets):
        out_png = tmp_dir / f"aura_{idx:02d}_f{fno:03d}.png"
        cmd = [
            npx_bin, "remotion", "still",
            "src/index.ts", "AuraComposition",
            str(out_png),
            f"--frame={fno}",
            "--scale=0.5",
            f"--gl={gl_backend}",
            f"--props={props_file}",
            "--overwrite",
            "--log=error",
        ]
        res = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True)
        if res.returncode != 0:
            print(f"[ERROR] Frame {fno} failed:\n{res.stderr or res.stdout}")
            sys.exit(1)
        tiles.append((f"F{fno:03d} {tag}", out_png))
        print(f"  - Rendered F{fno:03d} ({fno / fps:.2f}s) -> {out_png.name}", flush=True)

    # Stitch crisp 4x2 contact sheet (2160x1920 + padding)
    tw, th = 540, 960
    pad = 12
    sheet = Image.new("RGB", (tw * 4 + pad * 5, th * 2 + pad * 3), (8, 10, 18))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("arial.ttf", 22)
    except OSError:
        font = ImageFont.load_default()

    for idx, (label, path) in enumerate(tiles):
        im = Image.open(path).convert("RGB")
        if im.size != (tw, th):
            im = im.resize((tw, th), Image.Resampling.LANCZOS)
        col = idx % 4
        row = idx // 4
        x = pad + col * (tw + pad)
        y = pad + row * (th + pad)
        sheet.paste(im, (x, y))
        draw.rectangle([x + 10, y + 10, x + 310, y + 48], fill=(8, 10, 18), outline=(30, 200, 255), width=2)
        draw.text((x + 18, y + 16), label, fill=(248, 250, 255), font=font)

    out_sheet = ep_dir / "qa_contact_sheet.png"
    sheet.save(out_sheet, format="PNG")
    print(f"[AURA QA] Saved 4x2 contact sheet -> {out_sheet} ({sheet.size[0]}x{sheet.size[1]}, {out_sheet.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
