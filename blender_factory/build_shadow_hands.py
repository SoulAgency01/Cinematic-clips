"""Headless Blender Generator: shadow_hands.glb (Giant Obsidian Shadow Hands & Tendrils).

Rises from beneath wet cobblestones behind sidekick_black for shadow-void aura beats.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C


def build_shadow_hand(name_prefix: str, x_off: float, y_off: float, z_rot: float, scale: float, mat_void, mat_rim) -> None:
    palm = C.create_beveled_box(
        f"{name_prefix}_Palm", (0.85 * scale, 0.24 * scale, 0.92 * scale),
        (x_off, y_off, 1.55 * scale), mat_void, bevel_width=0.06 * scale, rotation=(0.12, 0.0, z_rot)
    )
    wrist = C.create_beveled_cylinder(
        f"{name_prefix}_Wrist", 0.42 * scale, 0.30 * scale, 1.55 * scale,
        (x_off, y_off + 0.08 * scale, 0.62 * scale), mat_void, vertices=16, bevel_width=0.04 * scale
    )
    # 5 elongated menacing clawed fingers radiating upward
    finger_specs = [
        (-0.48, 0.30, -0.58, 0.86),  # thumb
        (-0.28, 0.56, -0.22, 1.15),
        (-0.02, 0.62, -0.02, 1.32),
        (0.24, 0.56, 0.20, 1.18),
        (0.46, 0.42, 0.42, 0.96),
    ]
    for i, (fx, fz_off, f_tilt, f_len) in enumerate(finger_specs):
        ang_x = 0.24
        C.create_hair_spike(
            f"{name_prefix}_Finger_{i}", f_len * scale, 0.105 * scale, 0.088 * scale,
            (x_off + fx * scale, y_off, (1.72 + fz_off) * scale),
            (ang_x, f_tilt, z_rot), mat_void, bend=-0.38
        )
    # Subtle glowing emerald-obsidian ink vein accent strip
    C.create_beveled_box(
        f"{name_prefix}_Sigil", (0.16 * scale, 0.26 * scale, 0.38 * scale),
        (x_off, y_off - 0.02 * scale, 1.52 * scale), mat_rim, bevel_width=0.02 * scale, rotation=(0.12, 0.0, z_rot)
    )
    _ = (palm, wrist)


def main() -> None:
    C.reset_scene()
    mat_void = C.make_pbr_material("ShadowVoidMat", base_color=(0.015, 0.012, 0.025, 1.0), roughness=0.22, metallic=0.35, specular_ior=0.75)
    mat_rim = C.make_pbr_material(
        "ShadowGlowMat", base_color=(0.08, 0.85, 0.62, 1.0),
        emission_color=(0.08, 0.92, 0.68, 1.0), emission_strength=2.6, roughness=0.2
    )

    build_shadow_hand("LeftShadowHand", -1.45, 0.85, -0.25, 1.18, mat_void, mat_rim)
    build_shadow_hand("RightShadowHand", 1.45, 0.85, 0.25, 1.18, mat_void, mat_rim)

    # Curling ink tendrils erupting behind shoulders
    for i, (tx, ty, ln, tilt_y, bend) in enumerate([
        (-2.1, 1.25, 2.8, -0.55, 0.42),
        (-0.85, 1.45, 3.2, -0.25, 0.35),
        (0.85, 1.45, 3.2, 0.25, 0.35),
        (2.1, 1.25, 2.8, 0.55, 0.42),
    ]):
        C.create_hair_spike(
            f"InkTendril_{i:02d}", ln, 0.16, 0.14, (tx, ty, 0.0), (0.18, tilt_y, 0.0), mat_void, bend=bend
        )

    C.export_glb(glb_path=C.MODELS_DIR / "shadow_hands.glb", blend_path=C.SOURCES_DIR / "shadow_hands.blend")


if __name__ == "__main__":
    main()
