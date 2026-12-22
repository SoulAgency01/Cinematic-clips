#!/usr/bin/env python3
"""Lightweight CC0 PBR Texture & Twilight HDRI Fetcher with Zero-Blocker Fallback.

Downloads compact CC0 assets (512px-1024px) from Poly Haven into:
  - public/assets/hdri/twilight_sunset_1k.hdr
  - public/assets/textures/<material>/{basecolor,normal,roughness,ao}.jpg

If any download is offline, slow, or rate-limited, automatically synthesizes
seamless high-detail procedural PBR maps (BaseColor, Normal, Roughness, AO)
and a valid Radiance RGBE twilight-sunset equirectangular .hdr sky map using
pure Python + Pillow so Phase 2 NEVER stalls.
"""
from __future__ import annotations

import math
import random
import struct
from pathlib import Path
from typing import Callable

import requests
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "public" / "assets" / "textures"
HDRI_DIR = ROOT / "public" / "assets" / "hdri"

TEX_SIZE = 512
REQUEST_TIMEOUT = 15

# Verified Poly Haven asset slugs (best-effort download; graceful procedural fallback)
HDRI_CANDIDATES = [
    "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_02_1k.hdr",
    "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr",
    "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/evening_road_01_puresky_1k.hdr",
]

TEXTURE_URLS: dict[str, dict[str, list[str]]] = {
    "cobblestone": {
        "basecolor": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/cobblestone_floor_08_diff_1k.jpg",
        ],
        "normal": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/cobblestone_floor_08_nor_gl_1k.jpg",
        ],
        "roughness": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/cobblestone_floor_08_rough_1k.jpg",
        ],
        "ao": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/cobblestone_floor_08/cobblestone_floor_08_ao_1k.jpg",
        ],
    },
    "slate_brick": {
        "basecolor": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_brick_02_red/castle_brick_02_red_diff_1k.jpg",
        ],
        "normal": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_brick_02_red/castle_brick_02_red_nor_gl_1k.jpg",
        ],
        "roughness": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_brick_02_red/castle_brick_02_red_rough_1k.jpg",
        ],
        "ao": [
            "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/castle_brick_02_red/castle_brick_02_red_ao_1k.jpg",
        ],
    },
}


def clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def download_binary(urls: list[str], dest: Path, min_bytes: int = 8192) -> bool:
    headers = {"User-Agent": "AuraEngineAssetFetcher/1.0"}
    for url in urls:
        try:
            r = requests.get(url, headers=headers, timeout=REQUEST_TIMEOUT, stream=True)
            if r.status_code == 200:
                dest.parent.mkdir(parents=True, exist_ok=True)
                data = r.content
                if len(data) >= min_bytes:
                    dest.write_bytes(data)
                    return True
        except Exception as exc:
            print(f"  [FALLBACK-INFO] Download skipped ({url.rsplit('/', 1)[-1]}): {type(exc).__name__}")
    return False


def resize_jpg(path: Path, size: int = TEX_SIZE, quality: int = 84) -> None:
    im = Image.open(path).convert("RGB")
    if im.size != (size, size):
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    im.save(path, format="JPEG", quality=quality, optimize=True)


def height_to_normal_and_ao(height_img: Image.Image, strength: float = 3.2) -> tuple[Image.Image, Image.Image]:
    """Convert seamless grayscale heightmap [0..255] into OpenGL tangent-space Normal + AO maps."""
    w, h = height_img.size
    hp = height_img.load()
    normal = Image.new("RGB", (w, h))
    npix = normal.load()
    ao = Image.new("L", (w, h))
    apix = ao.load()

    blurred = height_img.filter(ImageFilter.GaussianBlur(radius=5)).load()

    for y in range(h):
        ym = (y - 1) % h
        yp = (y + 1) % h
        for x in range(w):
            xm = (x - 1) % w
            xp = (x + 1) % w
            dx = (hp[xp, y] - hp[xm, y]) / 255.0 * strength
            dy = (hp[x, yp] - hp[x, ym]) / 255.0 * strength
            nx, ny, nz = -dx, dy, 1.0
            inv = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
            npix[x, y] = (
                int((nx * inv * 0.5 + 0.5) * 255),
                int((ny * inv * 0.5 + 0.5) * 255),
                int((nz * inv * 0.5 + 0.5) * 255),
            )
            # Crevice darkening where height dips below local blur
            diff = (hp[x, y] - blurred[x, y]) / 255.0
            ao_val = clamp01(0.84 + diff * 1.35)
            apix[x, y] = int(ao_val * 255)

    return normal, ao.convert("RGB")


def generate_tileable_noise(size: int, seed: int, octaves: list[tuple[int, float]]) -> list[list[float]]:
    rng = random.Random(seed)
    acc = [[0.0] * size for _ in range(size)]
    total_w = 0.0
    for grid_n, weight in octaves:
        grid = [[rng.random() for _ in range(grid_n)] for _ in range(grid_n)]
        total_w += weight
        scale = grid_n / size
        for y in range(size):
            gy = y * scale
            y0 = int(gy) % grid_n
            y1 = (y0 + 1) % grid_n
            fy = gy - int(gy)
            sy = fy * fy * (3 - 2 * fy)
            for x in range(size):
                gx = x * scale
                x0 = int(gx) % grid_n
                x1 = (x0 + 1) % grid_n
                fx = gx - int(gx)
                sx = fx * fx * (3 - 2 * fx)
                v00 = grid[y0][x0]
                v10 = grid[y0][x1]
                v01 = grid[y1][x0]
                v11 = grid[y1][x1]
                top = v00 + (v10 - v00) * sx
                bot = v01 + (v11 - v01) * sx
                acc[y][x] += (top + (bot - top) * sy) * weight
    for y in range(size):
        row = acc[y]
        for x in range(size):
            row[x] /= total_w
    return acc


def synth_cobblestone(out_dir: Path) -> None:
    """Wet medieval cobblestone street with reflective low-roughness puddles."""
    out_dir.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    rng = random.Random(101)
    height = Image.new("L", (n, n), 34)
    color = Image.new("RGB", (n, n), (28, 34, 48))
    rough = Image.new("L", (n, n), 175)
    hd = ImageDraw.Draw(height)
    cd = ImageDraw.Draw(color)
    rd = ImageDraw.Draw(rough)

    rows = 8
    cols = 6
    rh = n // rows
    cw = n // cols
    for r in range(rows):
        offset = (cw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0 = c * cw + offset + rng.randint(2, 5)
            y0 = r * rh + rng.randint(2, 5)
            x1 = x0 + cw - rng.randint(6, 10)
            y1 = y0 + rh - rng.randint(6, 10)
            tone = rng.randint(68, 108)
            blue_shift = rng.randint(6, 18)
            rad = rng.randint(7, 13)
            h_val = rng.randint(155, 228)
            r_val = rng.randint(115, 168)
            for dx in (0, -n, n):
                box = [x0 + dx, y0, x1 + dx, y1]
                if box[2] < 0 or box[0] > n:
                    continue
                cd.rounded_rectangle(box, radius=rad, fill=(tone, tone + 5, tone + blue_shift))
                hd.rounded_rectangle(box, radius=rad, fill=h_val)
                rd.rounded_rectangle(box, radius=rad, fill=r_val)

    # Subtle surface wear + reflective wet puddles
    noise = generate_tileable_noise(n, 202, [(6, 1.0), (14, 0.5), (32, 0.25)])
    puddles = generate_tileable_noise(n, 303, [(4, 1.0), (8, 0.55)])
    height = height.filter(ImageFilter.GaussianBlur(radius=1.2))
    cpix = color.load()
    hpix = height.load()
    rpix = rough.load()
    for y in range(n):
        for x in range(n):
            nv = (noise[y][x] - 0.5) * 28.0
            r0, g0, b0 = cpix[x, y]
            # Wet puddle darkens albedo and drops roughness dramatically for sky/aura reflections
            p = puddles[y][x]
            wet = clamp01((p - 0.50) * 5.2)
            darken = 1.0 - wet * 0.36
            cpix[x, y] = (
                int(clamp01((r0 + nv) / 255.0 * darken) * 255),
                int(clamp01((g0 + nv) / 255.0 * darken) * 255),
                int(clamp01((b0 + nv + wet * 16.0) / 255.0 * (darken + 0.04)) * 255),
            )
            hpix[x, y] = int(max(0, min(255, hpix[x, y] + nv * 0.65)))
            base_r = rpix[x, y]
            puddle_r = 22  # glossy wet reflection
            rpix[x, y] = int(max(12, min(250, lerp(base_r, puddle_r, wet))))

    normal, ao = height_to_normal_and_ao(height, strength=4.2)
    color.save(out_dir / "basecolor.jpg", quality=88)
    normal.save(out_dir / "normal.jpg", quality=88)
    rough.convert("RGB").save(out_dir / "roughness.jpg", quality=88)
    ao.save(out_dir / "ao.jpg", quality=88)


def synth_wool_fabric(out_dir: Path) -> None:
    """Dark tailored wool/knit fabric weave for hero/sidekick coats."""
    out_dir.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    noise = generate_tileable_noise(n, 404, [(8, 0.8), (24, 0.4), (64, 0.25)])
    height = Image.new("L", (n, n))
    color = Image.new("RGB", (n, n))
    rough = Image.new("L", (n, n))
    hp = height.load()
    cp = color.load()
    rp = rough.load()
    for y in range(n):
        for x in range(n):
            twill = ((x + y) % 8) / 8.0
            warp = 0.5 + 0.5 * math.sin(x * math.pi * 0.5)
            weft = 0.5 + 0.5 * math.sin(y * math.pi * 0.5)
            weave = 0.45 * warp + 0.45 * weft + 0.22 * math.sin(twill * math.tau)
            nv = noise[y][x]
            h_val = clamp01(0.35 + weave * 0.35 + nv * 0.25)
            hp[x, y] = int(h_val * 255)
            # Neutral mid-dark weave so Blender/Three base color tint works accurately
            v = int(lerp(182, 232, h_val))
            cp[x, y] = (v, v, min(255, v + 6))
            rp[x, y] = int(lerp(185, 232, 1.0 - weave * 0.35 + nv * 0.15))

    normal, ao = height_to_normal_and_ao(height, strength=2.6)
    color.save(out_dir / "basecolor.jpg", quality=86)
    normal.save(out_dir / "normal.jpg", quality=86)
    rough.convert("RGB").save(out_dir / "roughness.jpg", quality=86)
    ao.save(out_dir / "ao.jpg", quality=86)


def synth_violet_armor(out_dir: Path) -> None:
    """Brushed obsidian-violet plate metal for the 20-foot Giant Titan."""
    out_dir.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    noise = generate_tileable_noise(n, 505, [(6, 0.7), (16, 0.5), (48, 0.3)])
    rng = random.Random(515)
    streaks = [rng.uniform(-0.18, 0.18) for _ in range(n)]
    height = Image.new("L", (n, n))
    color = Image.new("RGB", (n, n))
    rough = Image.new("L", (n, n))
    hp = height.load()
    cp = color.load()
    rp = rough.load()
    for y in range(n):
        st = streaks[y]
        for x in range(n):
            brush = math.sin(x * 0.09 + y * 0.01) * 0.04 + st
            nv = noise[y][x]
            h = clamp01(0.55 + brush * 0.4 + (nv - 0.5) * 0.35)
            # Subtle riveted armor seam grid
            if y % 128 < 4 or x % 256 < 3:
                h *= 0.35
            hp[x, y] = int(h * 255)
            cp[x, y] = (
                int(clamp01(0.24 + (h - 0.5) * 0.18) * 255),
                int(clamp01(0.14 + (h - 0.5) * 0.12) * 255),
                int(clamp01(0.42 + (h - 0.5) * 0.24) * 255),
            )
            rp[x, y] = int(lerp(52, 108, 1.0 - nv * 0.4 + abs(st)))

    normal, ao = height_to_normal_and_ao(height, strength=3.0)
    color.save(out_dir / "basecolor.jpg", quality=88)
    normal.save(out_dir / "normal.jpg", quality=88)
    rough.convert("RGB").save(out_dir / "roughness.jpg", quality=88)
    ao.save(out_dir / "ao.jpg", quality=88)


def synth_gold_trim(out_dir: Path) -> None:
    """Hammered antique gold metal trim for halos, crowns, and titan accents."""
    out_dir.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    noise = generate_tileable_noise(n, 606, [(10, 0.9), (22, 0.65), (42, 0.3)])
    height = Image.new("L", (n, n))
    color = Image.new("RGB", (n, n))
    rough = Image.new("L", (n, n))
    hp = height.load()
    cp = color.load()
    rp = rough.load()
    for y in range(n):
        for x in range(n):
            nv = noise[y][x]
            dimple = math.sin(nv * math.tau * 1.5) * 0.5 + 0.5
            h = clamp01(0.35 + dimple * 0.5)
            hp[x, y] = int(h * 255)
            cp[x, y] = (
                int(clamp01(lerp(0.84, 1.0, h)) * 255),
                int(clamp01(lerp(0.62, 0.80, h)) * 255),
                int(clamp01(lerp(0.14, 0.32, h)) * 255),
            )
            rp[x, y] = int(lerp(42, 92, 1.0 - h))

    normal, ao = height_to_normal_and_ao(height, strength=2.4)
    color.save(out_dir / "basecolor.jpg", quality=88)
    normal.save(out_dir / "normal.jpg", quality=88)
    rough.convert("RGB").save(out_dir / "roughness.jpg", quality=88)
    ao.save(out_dir / "ao.jpg", quality=88)


def synth_slate_brick(out_dir: Path) -> None:
    """Medieval slate-blue stone masonry for town houses & citadel gate."""
    out_dir.mkdir(parents=True, exist_ok=True)
    n = TEX_SIZE
    rng = random.Random(707)
    height = Image.new("L", (n, n), 38)
    color = Image.new("RGB", (n, n), (32, 42, 66))
    rough = Image.new("L", (n, n), 215)
    hd = ImageDraw.Draw(height)
    cd = ImageDraw.Draw(color)
    rd = ImageDraw.Draw(rough)

    rows = 10
    cols = 5
    rh = n // rows
    cw = n // cols
    for r in range(rows):
        off = (cw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0 = c * cw + off + 3
            y0 = r * rh + 3
            x1 = x0 + cw - 6
            y1 = y0 + rh - 6
            shade = rng.randint(48, 86)
            for dx in (0, -n, n):
                box = [x0 + dx, y0, x1 + dx, y1]
                if box[2] < 0 or box[0] > n:
                    continue
                cd.rounded_rectangle(box, radius=3, fill=(shade, shade + 12, shade + 38))
                hd.rounded_rectangle(box, radius=3, fill=rng.randint(155, 220))
                rd.rounded_rectangle(box, radius=3, fill=rng.randint(165, 210))

    noise = generate_tileable_noise(n, 808, [(8, 0.8), (24, 0.45)])
    height = height.filter(ImageFilter.GaussianBlur(radius=0.8))
    cp = color.load()
    hp = height.load()
    for y in range(n):
        for x in range(n):
            nv = (noise[y][x] - 0.5) * 24.0
            r0, g0, b0 = cp[x, y]
            cp[x, y] = (
                int(max(0, min(255, r0 + nv))),
                int(max(0, min(255, g0 + nv))),
                int(max(0, min(255, b0 + nv * 1.1))),
            )
            hp[x, y] = int(max(0, min(255, hp[x, y] + nv * 0.5)))

    normal, ao = height_to_normal_and_ao(height, strength=3.6)
    color.save(out_dir / "basecolor.jpg", quality=86)
    normal.save(out_dir / "normal.jpg", quality=86)
    rough.convert("RGB").save(out_dir / "roughness.jpg", quality=86)
    ao.save(out_dir / "ao.jpg", quality=86)


def float_rgb_to_rgbe(r: float, g: float, b: float) -> bytes:
    """Encode linear HDR RGB triplet into Radiance RGBE 4 bytes."""
    m = max(r, g, b)
    if m < 1e-32:
        return b"\x00\x00\x00\x00"
    mantissa, exp = math.frexp(m)
    scale = mantissa * 256.0 / m
    return bytes((
        max(0, min(255, int(r * scale))),
        max(0, min(255, int(g * scale))),
        max(0, min(255, int(b * scale))),
        max(0, min(255, exp + 128)),
    ))


def synth_twilight_hdri(dest: Path, w: int = 512, h: int = 256) -> None:
    """Write a valid Radiance RGBE (.hdr) twilight-cobalt sunset equirectangular sky."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    header = f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n".encode("ascii")
    buf = bytearray(header)
    sun_dir = (-0.55, 0.14, -0.82)
    s_len = math.sqrt(sum(c * c for c in sun_dir))
    sx, sy, sz = (c / s_len for c in sun_dir)

    for y in range(h):
        v = y / (h - 1)  # 0=zenith, 0.5=horizon, 1=nadir
        theta = v * math.pi
        sin_t = math.sin(theta)
        cos_t = math.cos(theta)
        for x in range(w):
            u = x / w
            phi = u * math.tau
            dx = sin_t * math.cos(phi)
            dy = cos_t
            dz = sin_t * math.sin(phi)

            if dy >= 0.0:
                # Upper sky: rich cobalt zenith -> indigo mid -> warm peach-gold horizon
                t_hor = math.exp(-dy * 4.2)
                t_mid = math.exp(-dy * 1.45)
                r = lerp(0.06, 0.30, t_mid) + t_hor * 1.45
                g = lerp(0.11, 0.34, t_mid) + t_hor * 0.72
                b = lerp(0.45, 0.85, t_mid) + t_hor * 0.30
                dot = max(0.0, dx * sx + dy * sy + dz * sz)
                sun_glow = (dot ** 28) * 3.8 + (dot ** 6) * 0.65
                r += sun_glow * 1.1
                g += sun_glow * 0.72
                b += sun_glow * 0.38
            else:
                # Ground bounce: soft cobalt + warm sunset reflection
                gnd = clamp01(-dy * 3.5)
                r = lerp(0.45, 0.09, gnd)
                g = lerp(0.32, 0.11, gnd)
                b = lerp(0.42, 0.24, gnd)

            buf += float_rgb_to_rgbe(r, g, b)

    dest.write_bytes(bytes(buf))


def main() -> None:
    HDRI_DIR.mkdir(parents=True, exist_ok=True)
    TEX_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Twilight Sunset HDRI
    hdri_dest = HDRI_DIR / "twilight_sunset_1k.hdr"
    if not hdri_dest.exists() or hdri_dest.stat().st_size < 16384:
        print("[ASSETS] Fetching twilight sunset HDRI from Poly Haven...")
        if download_binary(HDRI_CANDIDATES, hdri_dest, min_bytes=16384):
            print(f"  [OK] Downloaded {hdri_dest.name} ({hdri_dest.stat().st_size // 1024} KB)")
        else:
            print("  [SYNTH] Offline/rate-limited -> synthesizing Radiance RGBE twilight HDRI...")
            synth_twilight_hdri(hdri_dest)
            print(f"  [OK] Synthesized {hdri_dest.name} ({hdri_dest.stat().st_size // 1024} KB)")
    else:
        print(f"[SKIP] {hdri_dest.name} already exists ({hdri_dest.stat().st_size // 1024} KB)")

    # 2. PBR Material Sets
    synths: dict[str, Callable[[Path], None]] = {
        "cobblestone": synth_cobblestone,
        "wool_fabric": synth_wool_fabric,
        "violet_armor": synth_violet_armor,
        "gold_trim": synth_gold_trim,
        "slate_brick": synth_slate_brick,
    }

    for mat_name, synth_fn in synths.items():
        mat_dir = TEX_DIR / mat_name
        mat_dir.mkdir(parents=True, exist_ok=True)
        required = ("basecolor.jpg", "normal.jpg", "roughness.jpg", "ao.jpg")
        if all((mat_dir / f).exists() and (mat_dir / f).stat().st_size > 1024 for f in required):
            print(f"[SKIP] textures/{mat_name} already present")
            continue

        used_download = False
        if mat_name in TEXTURE_URLS:
            print(f"[ASSETS] Attempting CC0 download for textures/{mat_name}...")
            ok_all = True
            for map_key, urls in TEXTURE_URLS[mat_name].items():
                dest = mat_dir / f"{map_key}.jpg"
                if download_binary(urls, dest, min_bytes=4096):
                    resize_jpg(dest, TEX_SIZE)
                else:
                    ok_all = False
                    break
            used_download = ok_all

        if used_download:
            # Boost cobblestone puddle reflections if CC0 cobblestone downloaded
            if mat_name == "cobblestone":
                rp = Image.open(mat_dir / "roughness.jpg").convert("L")
                puddles = generate_tileable_noise(TEX_SIZE, 303, [(4, 1.0), (8, 0.55)])
                px = rp.load()
                for y in range(TEX_SIZE):
                    for x in range(TEX_SIZE):
                        wet = clamp01((puddles[y][x] - 0.52) * 5.0)
                        px[x, y] = int(lerp(px[x, y], 22, wet))
                rp.convert("RGB").save(mat_dir / "roughness.jpg", quality=86)
            print(f"  [OK] Downloaded + resized CC0 set: {mat_name}")
        else:
            print(f"  [SYNTH] Generating procedural seamless 512px PBR set: {mat_name}...")
            synth_fn(mat_dir)
            total_kb = sum((mat_dir / f).stat().st_size for f in required) // 1024
            print(f"  [OK] Synthesized {mat_name} ({total_kb} KB total)")

    print("[DONE] PBR textures & HDRI ready in public/assets/")


if __name__ == "__main__":
    main()
