#!/usr/bin/env python3
"""High-Contrast 2D Anime Face Texture Atlas Generator (Phase 2.4 + Phase 10.3).

Draws each expression on an exact physical-aspect canvas matching the curved 3D
FaceMesh plate (W:H ≈ 1.275:1), then packs into a crisp 1024x1024 transparent PNG
4x2 sprite atlas (repeat=(0.25, 0.5)) so eyes & mouths render with ZERO stretching!

Outputs:
  - public/assets/faces/hero_white_atlas.png       (1024x1024, 4x2)
  - public/assets/faces/sidekick_black_atlas.png   (1024x1024, 4x2)
  - public/assets/faces/giant_titan_atlas.png      (1024x1024, 4x2)
  - public/assets/faces/<char>_sweat_panic.png     (512x402, standalone bonus)
  - public/assets/faces/<char>_smug_wink.png       (512x402, standalone bonus)

Slot layout (col 0..3, row 0 top / row 1 bottom):
  0: deadpan           1: smirk       2: closed_eyes_calm  3: open_laugh
  4: shock             5: talk_open   6: talk_mid          7: glowing_eye_glint
"""
from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets" / "faces"

ATLAS_W = 1024
ATLAS_H = 1024
CELL_W = ATLAS_W // 4   # 256
CELL_H = ATLAS_H // 2   # 512

# Physical aspect of curved FaceMesh plate (~0.421 x 0.33 m => W:H = 1.275)
DRAW_W = 512
DRAW_H = 402

EXPRESSIONS = [
    "deadpan",
    "smirk",
    "closed_eyes_calm",
    "open_laugh",
    "shock",
    "talk_open",
    "talk_mid",
    "glowing_eye_glint",
]

PALETTES = {
    "hero_white": {
        "brow": (212, 224, 245, 255),
        "outline": (14, 18, 30, 255),
        "sclera": (248, 252, 255, 255),
        "iris_outer": (0, 128, 255, 255),
        "iris_mid": (38, 198, 255, 255),
        "iris_inner": (165, 246, 255, 255),
        "pupil": (6, 22, 62, 255),
        "glint_glow": (30, 198, 255, 235),
        "glint_core": (245, 254, 255, 255),
        "mouth_in": (142, 36, 54, 255),
        "tongue": (228, 102, 122, 255),
        "lash_thick": 11,
        "is_titan": False,
    },
    "sidekick_black": {
        "brow": (18, 22, 32, 255),
        "outline": (10, 12, 20, 255),
        "sclera": (246, 249, 252, 255),
        "iris_outer": (10, 96, 80, 255),
        "iris_mid": (28, 178, 142, 255),
        "iris_inner": (118, 242, 204, 255),
        "pupil": (8, 16, 20, 255),
        "glint_glow": (22, 216, 152, 235),
        "glint_core": (235, 255, 248, 255),
        "mouth_in": (138, 38, 52, 255),
        "tongue": (218, 98, 114, 255),
        "lash_thick": 12,
        "is_titan": False,
    },
    "giant_titan": {
        "brow": (250, 196, 56, 255),
        "outline": (16, 8, 28, 255),
        "sclera": (255, 232, 108, 255),
        "iris_outer": (255, 138, 8, 255),
        "iris_mid": (255, 204, 34, 255),
        "iris_inner": (255, 250, 168, 255),
        "pupil": (255, 255, 242, 255),
        "glint_glow": (255, 196, 26, 245),
        "glint_core": (255, 255, 238, 255),
        "mouth_in": (88, 18, 42, 255),
        "tongue": (195, 72, 92, 255),
        "lash_thick": 11,
        "is_titan": True,
    },
}


def draw_anime_eye(
    d: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    w: float,
    h: float,
    pal: dict,
    side: int,
    openness: float = 1.0,
    pupil_scale: float = 1.0,
    angry: float = 0.0,
    glow: bool = False,
) -> None:
    if pal["is_titan"]:
        pts = [
            (cx - w * 0.56, cy - h * 0.14 * (1 - side * angry * 0.45)),
            (cx + w * 0.04 * side, cy - h * 0.46 * openness),
            (cx + w * 0.56, cy - h * 0.10 * (1 + side * angry * 0.45)),
            (cx + w * 0.34, cy + h * 0.34 * openness),
            (cx - w * 0.34, cy + h * 0.34 * openness),
        ]
        d.polygon(pts, fill=pal["iris_outer"], outline=pal["outline"])
        d.line(pts + [pts[0]], fill=pal["outline"], width=5)
        inner = [
            (cx - w * 0.38, cy - h * 0.04),
            (cx, cy - h * 0.25 * openness),
            (cx + w * 0.38, cy - h * 0.04),
            (cx + w * 0.20, cy + h * 0.20 * openness),
            (cx - w * 0.20, cy + h * 0.20 * openness),
        ]
        d.polygon(inner, fill=pal["iris_mid"])
        core = [
            (cx - w * 0.18, cy),
            (cx, cy - h * 0.12 * openness),
            (cx + w * 0.18, cy),
            (cx, cy + h * 0.12 * openness),
        ]
        d.polygon(core, fill=pal["iris_inner"])
        if glow:
            d.ellipse([cx - w * 0.13, cy - h * 0.14, cx + w * 0.13, cy + h * 0.14], fill=pal["glint_core"])
        return

    eh = max(12.0, h * openness)
    top = cy - eh * 0.50
    bot = cy + eh * 0.50
    left = cx - w * 0.50
    right = cx + w * 0.50

    d.rounded_rectangle([left, top, right, bot], radius=min(eh * 0.34, 24), fill=pal["sclera"], outline=pal["outline"], width=5)
    # Soft upper sclera shadow (iconic JJK anime look)
    d.rounded_rectangle([left + 3, top + 3, right - 3, top + eh * 0.24], radius=10, fill=(214, 228, 246, 255))

    ir_w = w * 0.56 * pupil_scale
    ir_h = eh * 0.84 * min(1.0, pupil_scale * 1.05)
    d.ellipse([cx - ir_w * 0.5, cy - ir_h * 0.44, cx + ir_w * 0.5, cy + ir_h * 0.54], fill=pal["iris_outer"])
    d.ellipse([cx - ir_w * 0.40, cy - ir_h * 0.28, cx + ir_w * 0.40, cy + ir_h * 0.50], fill=pal["iris_mid"])
    d.ellipse([cx - ir_w * 0.28, cy + ir_h * 0.04, cx + ir_w * 0.28, cy + ir_h * 0.48], fill=pal["iris_inner"])

    pu_r = max(6.0, min(ir_w, ir_h) * 0.26 * pupil_scale)
    d.ellipse([cx - pu_r, cy - pu_r * 0.8, cx + pu_r, cy + pu_r * 1.2], fill=pal["pupil"])

    # Glossy dual catchlights
    d.ellipse([cx - ir_w * 0.32, cy - ir_h * 0.28, cx - ir_w * 0.02, cy + ir_h * 0.02], fill=(255, 255, 255, 255))
    d.ellipse([cx + ir_w * 0.14, cy + ir_h * 0.14, cx + ir_w * 0.30, cy + ir_h * 0.30], fill=(255, 255, 255, 240))

    # Sharp slanted anime upper lash
    tilt_in = angry * 14.0
    if side < 0:
        p1, p2 = (left - 10, top + 6 - tilt_in * 0.35), (right + 8, top + 4 + tilt_in)
    else:
        p1, p2 = (left - 8, top + 4 + tilt_in), (right + 10, top + 6 - tilt_in * 0.35)
    d.line([p1, p2], fill=pal["outline"], width=pal["lash_thick"])


def draw_star_glint(img: Image.Image, cx: float, cy: float, size: float, glow_col: tuple, core_col: tuple) -> None:
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    pts_outer = [
        (cx, cy - size),
        (cx + size * 0.16, cy - size * 0.16),
        (cx + size * 1.55, cy),
        (cx + size * 0.16, cy + size * 0.16),
        (cx, cy + size),
        (cx - size * 0.16, cy + size * 0.16),
        (cx - size * 1.55, cy),
        (cx - size * 0.16, cy - size * 0.16),
    ]
    gd.polygon(pts_outer, fill=glow_col)
    gd.ellipse([cx - size * 0.42, cy - size * 0.42, cx + size * 0.42, cy + size * 0.42], fill=glow_col)
    glow = glow.filter(ImageFilter.GaussianBlur(radius=9))
    img.alpha_composite(glow)

    cd = ImageDraw.Draw(img)
    pts_core = [
        (cx, cy - size * 0.72),
        (cx + size * 0.10, cy - size * 0.10),
        (cx + size * 1.25, cy),
        (cx + size * 0.10, cy + size * 0.10),
        (cx, cy + size * 0.72),
        (cx - size * 0.10, cy + size * 0.10),
        (cx - size * 1.25, cy),
        (cx - size * 0.10, cy - size * 0.10),
    ]
    cd.polygon(pts_core, fill=core_col)


def draw_teardrop(d: ImageDraw.ImageDraw, cx: float, cy: float, size: float) -> None:
    """Smooth classic anime sweat-drop polygon."""
    pts = []
    # Top sharp tip
    pts.append((cx, cy - size * 1.35))
    # Smooth quadratic-like arc around bottom bulb
    steps = 18
    for i in range(steps + 1):
        t = i / steps
        ang = -0.35 + t * (math.pi + 0.70)
        rx = math.cos(ang) * size * 0.56
        ry = math.sin(ang) * size * 0.62 + size * 0.15
        pts.append((cx + rx, cy + ry))
    d.polygon(pts, fill=(72, 202, 255, 255))
    d.line(pts + [pts[0]], fill=(12, 68, 138, 255), width=5, joint="curve")
    d.ellipse([cx - size * 0.28, cy - size * 0.15, cx - size * 0.04, cy + size * 0.25], fill=(238, 253, 255, 255))


def draw_expression_canvas(char_key: str, expr: str) -> Image.Image:
    pal = PALETTES[char_key]
    w, h = DRAW_W, DRAW_H
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    cy_eye = h * 0.44
    lx = w * 0.30
    rx = w * 0.70
    ey_w = w * 0.24
    ey_h = h * 0.22
    my = h * 0.73
    mx = w * 0.50

    brow_y = cy_eye - ey_h * 0.76
    brow_col = pal["brow"]
    out_col = pal["outline"]

    if expr == "deadpan":
        draw_anime_eye(d, lx, cy_eye, ey_w, ey_h, pal, -1, openness=0.80, angry=0.14)
        draw_anime_eye(d, rx, cy_eye, ey_w, ey_h, pal, 1, openness=0.80, angry=0.14)
        d.line([(lx - 48, brow_y + 4), (lx + 44, brow_y + 8)], fill=brow_col, width=10)
        d.line([(rx - 44, brow_y + 8), (rx + 48, brow_y + 4)], fill=brow_col, width=10)
        d.line([(mx - 36, my), (mx + 36, my)], fill=out_col, width=8)

    elif expr == "smirk":
        draw_anime_eye(d, lx, cy_eye, ey_w, ey_h, pal, -1, openness=0.76, angry=0.22)
        draw_anime_eye(d, rx, cy_eye, ey_w, ey_h, pal, 1, openness=0.72, angry=0.14)
        d.line([(lx - 50, brow_y + 4), (lx + 42, brow_y + 14)], fill=brow_col, width=10)
        d.line([(rx - 42, brow_y + 6), (rx + 50, brow_y - 4)], fill=brow_col, width=10)
        d.arc([mx - 54, my - 34, mx + 60, my + 20], start=18, end=155, fill=out_col, width=9)

    elif expr == "closed_eyes_calm":
        d.arc([lx - 54, cy_eye - 22, lx + 54, cy_eye + 28], start=195, end=345, fill=out_col, width=11)
        d.arc([rx - 54, cy_eye - 22, rx + 54, cy_eye + 28], start=195, end=345, fill=out_col, width=11)
        d.line([(lx - 46, brow_y + 14), (lx + 40, brow_y + 10)], fill=brow_col, width=9)
        d.line([(rx - 40, brow_y + 10), (rx + 46, brow_y + 14)], fill=brow_col, width=9)
        d.arc([mx - 34, my - 22, mx + 36, my + 12], start=14, end=166, fill=out_col, width=7)

    elif expr == "open_laugh":
        d.arc([lx - 52, cy_eye - 28, lx + 52, cy_eye + 32], start=190, end=350, fill=out_col, width=11)
        d.arc([rx - 52, cy_eye - 28, rx + 52, cy_eye + 32], start=190, end=350, fill=out_col, width=11)
        d.line([(lx - 44, brow_y - 4), (lx + 40, brow_y - 12)], fill=brow_col, width=9)
        d.line([(rx - 40, brow_y - 12), (rx + 44, brow_y - 4)], fill=brow_col, width=9)
        d.chord([mx - 58, my - 38, mx + 58, my + 52], start=0, end=180, fill=pal["mouth_in"], outline=out_col, width=7)
        d.ellipse([mx - 28, my + 12, mx + 28, my + 48], fill=pal["tongue"])

    elif expr == "shock":
        draw_anime_eye(d, lx, cy_eye, ey_w * 1.08, ey_h * 1.18, pal, -1, openness=1.12, pupil_scale=0.50)
        draw_anime_eye(d, rx, cy_eye, ey_w * 1.08, ey_h * 1.18, pal, 1, openness=1.12, pupil_scale=0.50)
        d.line([(lx - 50, brow_y - 14), (lx + 40, brow_y - 24)], fill=brow_col, width=10)
        d.line([(rx - 40, brow_y - 24), (rx + 50, brow_y - 14)], fill=brow_col, width=10)
        d.ellipse([mx - 28, my - 26, mx + 28, my + 34], fill=pal["mouth_in"], outline=out_col, width=7)

    elif expr == "talk_open":
        draw_anime_eye(d, lx, cy_eye, ey_w, ey_h, pal, -1, openness=0.86, angry=0.14)
        draw_anime_eye(d, rx, cy_eye, ey_w, ey_h, pal, 1, openness=0.86, angry=0.14)
        d.line([(lx - 48, brow_y + 4), (lx + 42, brow_y + 10)], fill=brow_col, width=10)
        d.line([(rx - 42, brow_y + 10), (rx + 48, brow_y + 4)], fill=brow_col, width=10)
        d.rounded_rectangle([mx - 42, my - 22, mx + 42, my + 32], radius=18, fill=pal["mouth_in"], outline=out_col, width=7)
        d.rectangle([mx - 30, my - 18, mx + 30, my - 4], fill=(252, 253, 255, 255))

    elif expr == "talk_mid":
        draw_anime_eye(d, lx, cy_eye, ey_w, ey_h, pal, -1, openness=0.82, angry=0.14)
        draw_anime_eye(d, rx, cy_eye, ey_w, ey_h, pal, 1, openness=0.82, angry=0.14)
        d.line([(lx - 48, brow_y + 4), (lx + 42, brow_y + 10)], fill=brow_col, width=10)
        d.line([(rx - 42, brow_y + 10), (rx + 48, brow_y + 4)], fill=brow_col, width=10)
        d.rounded_rectangle([mx - 38, my - 12, mx + 38, my + 18], radius=11, fill=pal["mouth_in"], outline=out_col, width=6)

    elif expr == "glowing_eye_glint":
        draw_anime_eye(d, lx, cy_eye, ey_w * 1.05, ey_h * 0.92, pal, -1, openness=0.84, pupil_scale=0.95, angry=0.28, glow=True)
        draw_anime_eye(d, rx, cy_eye, ey_w * 1.05, ey_h * 0.92, pal, 1, openness=0.84, pupil_scale=0.95, angry=0.28, glow=True)
        d.line([(lx - 52, brow_y + 2), (lx + 42, brow_y + 16)], fill=brow_col, width=11)
        d.line([(rx - 42, brow_y + 16), (rx + 52, brow_y + 2)], fill=brow_col, width=11)
        d.arc([mx - 48, my - 30, mx + 54, my + 16], start=14, end=155, fill=out_col, width=9)
        draw_star_glint(img, lx, cy_eye, 58, pal["glint_glow"], pal["glint_core"])
        draw_star_glint(img, rx, cy_eye, 58, pal["glint_glow"], pal["glint_core"])

    elif expr == "sweat_panic":
        # Classic anime dread lines across upper forehead
        for dx_line in (-190, -162, -134, 134, 162, 190):
            d.line([(mx + dx_line, 26), (mx + dx_line, 86)], fill=(70, 118, 192, 185), width=6)
        draw_anime_eye(d, lx, cy_eye, ey_w * 1.04, ey_h * 1.12, pal, -1, openness=1.08, pupil_scale=0.38)
        draw_anime_eye(d, rx, cy_eye, ey_w * 1.04, ey_h * 1.12, pal, 1, openness=1.08, pupil_scale=0.38)
        d.line([(lx - 48, brow_y - 4), (lx + 40, brow_y - 24)], fill=brow_col, width=10)
        d.line([(rx - 40, brow_y - 24), (rx + 48, brow_y - 4)], fill=brow_col, width=10)
        pts = [
            (mx - 54, my + 6),
            (mx - 30, my - 10),
            (mx - 10, my + 8),
            (mx + 10, my - 10),
            (mx + 30, my + 8),
            (mx + 54, my - 6),
        ]
        d.line(pts, fill=out_col, width=9, joint="curve")
        draw_teardrop(d, w * 0.87, h * 0.25, 42)

    elif expr == "smug_wink":
        draw_anime_eye(d, lx, cy_eye, ey_w, ey_h, pal, -1, openness=0.80, angry=0.18)
        d.line([(rx - 46, cy_eye - 26), (rx + 32, cy_eye + 2), (rx - 46, cy_eye + 28)], fill=out_col, width=12, joint="curve")
        d.line([(lx - 48, brow_y + 2), (lx + 42, brow_y + 14)], fill=brow_col, width=10)
        d.line([(rx - 42, brow_y - 8), (rx + 50, brow_y + 4)], fill=brow_col, width=10)
        d.arc([mx - 44, my - 34, mx + 58, my + 24], start=12, end=162, fill=out_col, width=9)

    return img


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for char_key in PALETTES:
        atlas = Image.new("RGBA", (ATLAS_W, ATLAS_H), (0, 0, 0, 0))
        for idx, expr in enumerate(EXPRESSIONS):
            col = idx % 4
            row = idx // 4
            canvas = draw_expression_canvas(char_key, expr)
            cell_img = canvas.resize((CELL_W, CELL_H), Image.Resampling.LANCZOS)
            atlas.paste(cell_img, (col * CELL_W, row * CELL_H))
        atlas_path = OUT_DIR / f"{char_key}_atlas.png"
        atlas.save(atlas_path, format="PNG", optimize=True)
        print(f"[FACES] Saved aspect-matched 4x2 atlas: {atlas_path.name} ({atlas.size[0]}x{atlas.size[1]}, {atlas_path.stat().st_size // 1024} KB)")

        for bonus in ("sweat_panic", "smug_wink"):
            sp = draw_expression_canvas(char_key, bonus)
            sp_path = OUT_DIR / f"{char_key}_{bonus}.png"
            sp.save(sp_path, format="PNG", optimize=True)
            print(f"[FACES] Saved bonus sprite: {sp_path.name} ({sp.size[0]}x{sp.size[1]}, {sp_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
