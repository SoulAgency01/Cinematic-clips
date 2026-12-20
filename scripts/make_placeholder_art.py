#!/usr/bin/env python3
"""Generate dark high-contrast manhwa-toned placeholder art plates for testing.

Usage:
    python scripts/make_placeholder_art.py episodes/ep00_test
"""
from __future__ import annotations

import json
import math
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 1080, 1920


def draw_scene_plate(scene: dict, idx: int, out_path: Path) -> None:
    atmosphere = scene.get("atmosphere", "normal")
    base_top = (8, 10, 20)
    base_mid = (16, 20, 36)
    base_bot = (5, 6, 12)

    if atmosphere == "tribulation_gold":
        accent = (212, 175, 55)
        secondary = (0, 229, 255)
        glow_center = (W // 2, int(H * 0.36))
    elif atmosphere == "time_stop":
        accent = (0, 229, 255)
        secondary = (160, 210, 255)
        glow_center = (W // 2, int(H * 0.44))
    elif atmosphere == "blood_qi":
        accent = (255, 42, 75)
        secondary = (120, 12, 34)
        glow_center = (W // 2, int(H * 0.42))
    else:
        accent = (212, 175, 55)
        secondary = (80, 110, 160)
        glow_center = (W // 2, int(H * 0.4))

    # Build vertical obsidian gradient
    img = Image.new("RGB", (W, H), base_top)
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        if t < 0.5:
            k = t * 2.0
            c = tuple(int(base_top[i] + (base_mid[i] - base_top[i]) * k) for i in range(3))
        else:
            k = (t - 0.5) * 2.0
            c = tuple(int(base_mid[i] + (base_bot[i] - base_mid[i]) * k) for i in range(3))
        draw.line([(0, y), (W, y)], fill=c)

    # Atmospheric radial aura bloom
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx, cy = glow_center
    for r in range(620, 40, -28):
        alpha = int(14 * ((1 - r / 620) ** 1.7) * 2.8)
        gdraw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(*accent, min(90, alpha)))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=28))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")

    # Geometric dark-manhwa mountain / pillar silhouettes + energy arcs
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(layer)

    # Distant jagged peaks
    peaks = [
        (0, 1280),
        (180, 1020),
        (330, 1190),
        (540, 880),
        (740, 1160),
        (910, 990),
        (1080, 1240),
        (1080, 1920),
        (0, 1920),
    ]
    ldraw.polygon(peaks, fill=(7, 9, 16, 235))

    # Central cultivator silhouette (minimalist dark manhwa stand-in)
    if idx == 0:
        # Rising protagonist with golden tribulation lightning bolt above
        ldraw.line([(540, 0), (505, 260), (565, 430), (525, 690)], fill=(*accent, 230), width=10)
        ldraw.line([(540, 0), (505, 260), (565, 430), (525, 690)], fill=(255, 245, 210, 240), width=3)
        # Cultivator cloak & head
        ldraw.ellipse([498, 760, 582, 846], fill=(10, 12, 22, 255), outline=(*accent, 190), width=3)
        ldraw.polygon([(468, 862), (612, 862), (690, 1340), (390, 1340)], fill=(10, 12, 22, 255), outline=(*secondary, 150))
        # Glowing core orb
        ldraw.ellipse([512, 918, 568, 974], fill=(*secondary, 175), outline=(255, 255, 255, 220), width=2)
    else:
        # Ancient Elder towering silhouette + concentric cyan time-stop rings
        for radius, width, alpha in [(210, 4, 180), (320, 2, 120), (450, 3, 95)]:
            ldraw.ellipse(
                [cx - radius, cy - radius, cx + radius, cy + radius],
                outline=(*accent, alpha),
                width=width,
            )
        ldraw.polygon([(380, 620), (700, 620), (810, 1460), (270, 1460)], fill=(8, 12, 22, 245), outline=(*accent, 140))
        ldraw.ellipse([475, 515, 605, 645], fill=(8, 12, 22, 255), outline=(*accent, 190), width=3)
        # Glowing cyan eye flares
        ldraw.ellipse([508, 568, 532, 582], fill=(*accent, 255))
        ldraw.ellipse([548, 568, 572, 582], fill=(*accent, 255))

    # Diagonal energy shards / rain streaks
    for i in range(18):
        angle = (i / 18.0) * math.pi * 2.0
        r1 = 260 + (i % 4) * 70
        r2 = r1 + 140
        x1 = cx + math.cos(angle) * r1
        y1 = cy + math.sin(angle) * r1
        x2 = cx + math.cos(angle) * r2
        y2 = cy + math.sin(angle) * r2
        ldraw.line([(x1, y1), (x2, y2)], fill=(*secondary, 65), width=2)

    img = Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="JPEG", quality=90)
    print(f"[ART] Generated placeholder plate: {out_path} ({out_path.stat().st_size // 1024} KB)")


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/make_placeholder_art.py <episode_dir>")
        sys.exit(1)

    root = Path(__file__).resolve().parent.parent
    ep_dir = Path(sys.argv[1]).resolve()
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        print(f"[ERROR] Missing {ep_json}")
        sys.exit(1)

    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_id = episode["id"]
    public_ep_dir = root / "public" / "episodes" / ep_id

    for idx, scene in enumerate(episode.get("scenes", [])):
        rel = scene["imageFile"]
        dst = ep_dir / rel
        draw_scene_plate(scene, idx, dst)
        pub_dst = public_ep_dir / rel
        pub_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(dst, pub_dst)

    print(f"[ART] Synced placeholder plates to {public_ep_dir}")


if __name__ == "__main__":
    main()
