"""Headless Blender Generator: hero_white.glb (Gojo-Inspired, NO Blindfold).

Upgraded Roblox R15/R6 hybrid proportions:
- Beveled rounded-cylinder head + curved UV FaceMesh plate
- Layered sculpted 3D spiky snow-white hair (#f4f7ff, glossy sheen roughness 0.28)
- Dark obsidian high-collar tailored coat (#141824) with wool PBR maps
- Silver metallic buttons, lapels, scarf bevels, cuffs, trousers & boots
- Floating glowing silver coin prop (CoinProp)
- Mixamo-compatible armature + 8 embedded reusable NLA animation actions
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import common as C


def main() -> None:
    C.reset_scene()

    # PBR Materials
    mat_skin = C.make_pbr_material("SkinMat", base_color=(0.95, 0.80, 0.70, 1.0), roughness=0.48, specular_ior=0.35)
    mat_hair = C.make_pbr_material("WhiteHairMat", base_color=(0.95, 0.97, 1.0, 1.0), roughness=0.28, metallic=0.05, specular_ior=0.65)
    mat_coat = C.make_pbr_material(
        "ObsidianCoatMat",
        base_color=(0.08, 0.10, 0.16, 1.0),
        texture_folder="wool_fabric",
        roughness=0.72,
        uv_scale=2.2,
        normal_strength=0.65,
        tint_strength=1.0,
    )
    mat_pants = C.make_pbr_material(
        "PantsMat",
        base_color=(0.05, 0.06, 0.10, 1.0),
        texture_folder="wool_fabric",
        roughness=0.78,
        uv_scale=2.0,
        normal_strength=0.5,
        tint_strength=1.0,
    )
    mat_silver = C.make_pbr_material("SilverTrimMat", base_color=(0.82, 0.88, 0.96, 1.0), metallic=0.92, roughness=0.22)
    mat_coin = C.make_pbr_material(
        "CoinMat",
        base_color=(0.92, 0.96, 1.0, 1.0),
        metallic=0.95,
        roughness=0.14,
        emission_color=(0.45, 0.88, 1.0, 1.0),
        emission_strength=2.2,
    )
    mat_boot = C.make_pbr_material("BootMat", base_color=(0.04, 0.04, 0.06, 1.0), roughness=0.35, metallic=0.18)
    mat_face = C.make_face_material("FaceMat", "hero_white_atlas.png")

    arm = C.create_mixamo_armature("Armature", scale=1.0)

    # --- Torso / Tailored High-Collar Obsidian Coat ---
    torso = C.create_beveled_box("Torso", (0.56, 0.31, 0.56), (0.0, 0.0, 1.24), mat_coat, bevel_width=0.042, segments=2)
    C.bind_mesh_to_bone(torso, arm, "Chest")

    # Lower coat skirt / tail hem draping naturally over hips
    coat_hem = C.create_beveled_box("CoatHem", (0.60, 0.35, 0.28), (0.0, 0.02, 0.90), mat_coat, bevel_width=0.035, segments=2)
    C.bind_mesh_to_bone(coat_hem, arm, "Hips")

    # High popped collar wrapping neck (hero silhouette)
    collar_back = C.create_beveled_box("CollarBack", (0.40, 0.14, 0.20), (0.0, 0.09, 1.56), mat_coat, bevel_width=0.026)
    C.bind_mesh_to_bone(collar_back, arm, "Chest")
    collar_l = C.create_beveled_box("CollarL", (0.12, 0.24, 0.18), (0.17, -0.02, 1.54), mat_coat, bevel_width=0.022, rotation=(0.0, 0.0, -0.25))
    C.bind_mesh_to_bone(collar_l, arm, "Chest")
    collar_r = C.create_beveled_box("CollarR", (0.12, 0.24, 0.18), (-0.17, -0.02, 1.54), mat_coat, bevel_width=0.022, rotation=(0.0, 0.0, 0.25))
    C.bind_mesh_to_bone(collar_r, arm, "Chest")

    # Subtle silver lapel zipper & metallic buttons
    for bz in (1.42, 1.28, 1.14, 1.00):
        btn = C.create_beveled_cylinder(f"Button_{bz:.2f}", 0.022, 0.022, 0.024, (0.06, -0.162, bz), mat_silver, vertices=12, bevel_width=0.005, rotation=(math.pi * 0.5, 0.0, 0.0))
        C.bind_mesh_to_bone(btn, arm, "Chest" if bz > 1.05 else "Hips")

    # Belt buckle accent
    belt = C.create_beveled_box("Belt", (0.58, 0.33, 0.07), (0.0, 0.0, 0.99), mat_boot, bevel_width=0.012)
    C.bind_mesh_to_bone(belt, arm, "Hips")
    buckle = C.create_beveled_box("Buckle", (0.11, 0.04, 0.08), (0.0, -0.168, 0.99), mat_silver, bevel_width=0.010)
    C.bind_mesh_to_bone(buckle, arm, "Hips")

    # --- Neck & Upgraded Roblox-Anime Head ---
    neck = C.create_beveled_cylinder("Neck", 0.085, 0.095, 0.14, (0.0, 0.0, 1.54), mat_skin, vertices=18, bevel_width=0.01)
    C.bind_mesh_to_bone(neck, arm, "Neck")

    head = C.create_rounded_roblox_head("HeadMesh", radius=0.225, height=0.40, location=(0.0, 0.0, 1.77), material=mat_skin)
    C.bind_mesh_to_bone(head, arm, "Head")

    # Curved UV Face Plate (named FaceMesh for FaceDecalController)
    face = C.create_curved_face_plate("FaceMesh", radius=0.232, width_angle=math.radians(104), height=0.33, location=(0.0, 0.0, 1.75), material=mat_face)
    C.bind_mesh_to_bone(face, arm, "Head")

    # --- Layered Sculpted 3D Spiky Snow-White Hair (NO BLINDFOLD!) ---
    hair_cap = C.create_beveled_cylinder("HairCap", 0.242, 0.225, 0.20, (0.0, 0.025, 1.90), mat_hair, vertices=24, bevel_width=0.045)
    C.bind_mesh_to_bone(hair_cap, arm, "Head")

    # Crown spiky sweeps (Gojo gravity-defying layered spikes)
    crown_spikes = [
        # (len, width, thick, loc, rot, bend)
        (0.32, 0.105, 0.068, (0.00, -0.04, 1.96), (-0.52, 0.00, 0.00), 0.35),
        (0.30, 0.098, 0.062, (-0.11, -0.02, 1.95), (-0.42, -0.35, 0.12), 0.32),
        (0.31, 0.098, 0.062, (0.11, -0.02, 1.95), (-0.40, 0.38, -0.10), 0.32),
        (0.28, 0.095, 0.060, (-0.18, 0.03, 1.90), (-0.18, -0.78, 0.18), 0.28),
        (0.29, 0.095, 0.060, (0.18, 0.03, 1.90), (-0.16, 0.78, -0.18), 0.28),
        (0.33, 0.110, 0.072, (0.00, 0.08, 1.96), (0.38, 0.00, 0.00), 0.26),
        (0.30, 0.102, 0.068, (-0.12, 0.10, 1.93), (0.48, -0.40, 0.08), 0.28),
        (0.30, 0.102, 0.068, (0.12, 0.10, 1.93), (0.48, 0.40, -0.08), 0.28),
        # Lower back nape spikes
        (0.24, 0.092, 0.056, (0.00, 0.16, 1.82), (2.25, 0.00, 0.00), 0.20),
        (0.23, 0.085, 0.052, (-0.12, 0.14, 1.82), (2.20, -0.35, 0.00), 0.22),
        (0.23, 0.085, 0.052, (0.12, 0.14, 1.82), (2.20, 0.35, 0.00), 0.22),
        # Sharp forehead bangs (framing glowing ice-blue eyes WITHOUT covering them)
        (0.18, 0.062, 0.036, (-0.15, -0.16, 1.92), (-2.65, -0.22, 0.08), -0.18),
        (0.17, 0.056, 0.034, (-0.06, -0.19, 1.95), (-2.82, -0.10, 0.06), -0.15),
        (0.16, 0.054, 0.034, (0.06, -0.19, 1.95), (-2.85, 0.12, -0.06), -0.15),
        (0.18, 0.062, 0.036, (0.15, -0.16, 1.92), (-2.65, 0.24, -0.08), -0.18),
        # Side hair tufts
        (0.22, 0.065, 0.042, (-0.21, -0.04, 1.86), (-2.28, -0.82, 0.12), -0.12),
        (0.22, 0.065, 0.042, (0.21, -0.04, 1.86), (-2.28, 0.82, -0.12), -0.12),
    ]
    for idx, (ln, wd, th, loc, rot, bend) in enumerate(crown_spikes):
        sp = C.create_hair_spike(f"HairSpike_{idx:02d}", ln, wd, th, loc, rot, mat_hair, bend=bend)
        C.bind_mesh_to_bone(sp, arm, "Head")

    # --- Arms & Silver Cuffs ---
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        u_arm = C.create_beveled_box(f"{side}UpperArm", (0.21, 0.22, 0.34), (0.38 * sgn, 0.0, 1.30), mat_coat, bevel_width=0.032)
        C.bind_mesh_to_bone(u_arm, arm, f"{side}Arm")
        f_arm = C.create_beveled_box(f"{side}ForeArm", (0.19, 0.20, 0.29), (0.38 * sgn, 0.0, 1.00), mat_coat, bevel_width=0.028)
        C.bind_mesh_to_bone(f_arm, arm, f"{side}ForeArm")
        cuff = C.create_beveled_box(f"{side}Cuff", (0.205, 0.215, 0.048), (0.38 * sgn, 0.0, 0.875), mat_silver, bevel_width=0.01)
        C.bind_mesh_to_bone(cuff, arm, f"{side}ForeArm")
        hand = C.create_beveled_box(f"{side}Hand", (0.14, 0.14, 0.15), (0.38 * sgn, 0.0, 0.785), mat_skin, bevel_width=0.032)
        C.bind_mesh_to_bone(hand, arm, f"{side}Hand")

    # Signature Floating Silver Coin Prop near right hand (CoinProp)
    coin = C.create_beveled_cylinder(
        "CoinProp", 0.068, 0.068, 0.016, (-0.54, -0.14, 0.90), mat_coin, vertices=24, bevel_width=0.003, rotation=(math.pi * 0.5, 0.0, 0.2)
    )
    C.bind_mesh_to_bone(coin, arm, "RightHand")

    # --- Legs & Boots ---
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        thigh = C.create_beveled_box(f"{side}Thigh", (0.24, 0.25, 0.42), (0.145 * sgn, 0.0, 0.65), mat_pants, bevel_width=0.032)
        C.bind_mesh_to_bone(thigh, arm, f"{side}UpLeg")
        shin = C.create_beveled_box(f"{side}Shin", (0.22, 0.23, 0.36), (0.145 * sgn, 0.0, 0.30), mat_pants, bevel_width=0.028)
        C.bind_mesh_to_bone(shin, arm, f"{side}Leg")
        boot = C.create_beveled_box(f"{side}Boot", (0.23, 0.33, 0.16), (0.145 * sgn, -0.045, 0.08), mat_boot, bevel_width=0.026)
        C.bind_mesh_to_bone(boot, arm, f"{side}Foot")

    # Bake all 8 reusable animation actions (cool hands-in-pockets bias)
    C.bake_reusable_actions(arm, scale=1.0, hands_in_pockets=True)

    C.export_glb(
        glb_path=C.MODELS_DIR / "hero_white.glb",
        blend_path=C.SOURCES_DIR / "hero_white.blend",
    )


if __name__ == "__main__":
    main()
