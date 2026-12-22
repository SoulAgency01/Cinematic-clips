"""Headless Blender Generator: giant_titan.glb (20-Foot Armored Giant & King Variant).

- Towering 3.8x hero scale (~7.4 units tall in Three.js)
- Bulky beveled deep violet-obsidian plate armor (#2a1b4e, metallic 0.85, roughness 0.25)
- Hammered glowing gold trim (#f5bd33)
- Floating emissive golden halo ring behind head (HaloMesh)
- Dedicated UV FaceMesh plate + blazing golden eyes
- Toggleable Golden Crown (CrownMesh) & Crimson Cape (CapeMesh) for King variants
- Mixamo-compatible armature + 8 embedded reusable NLA animation actions
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C


def main() -> None:
    C.reset_scene()
    S = 3.8  # Towering ~20-foot giant scale relative to hero_white

    mat_armor = C.make_pbr_material(
        "VioletArmorMat",
        base_color=(0.16, 0.10, 0.31, 1.0),
        texture_folder="violet_armor",
        metallic=0.86,
        roughness=0.25,
        uv_scale=1.8,
        normal_strength=0.9,
        tint_strength=1.0,
    )
    mat_gold = C.make_pbr_material(
        "HammeredGoldMat",
        base_color=(0.96, 0.74, 0.20, 1.0),
        texture_folder="gold_trim",
        metallic=0.92,
        roughness=0.24,
        emission_color=(0.96, 0.68, 0.16, 1.0),
        emission_strength=0.45,
        uv_scale=2.0,
    )
    mat_halo = C.make_pbr_material(
        "GoldenHaloMat",
        base_color=(1.0, 0.84, 0.28, 1.0),
        metallic=0.65,
        roughness=0.18,
        emission_color=(1.0, 0.76, 0.16, 1.0),
        emission_strength=3.6,
    )
    mat_dark_under = C.make_pbr_material("UnderArmorMat", base_color=(0.06, 0.04, 0.11, 1.0), roughness=0.42, metallic=0.55)
    mat_cape = C.make_pbr_material(
        "CrimsonCapeMat",
        base_color=(0.48, 0.05, 0.11, 1.0),
        texture_folder="wool_fabric",
        roughness=0.72,
        uv_scale=1.6,
        tint_strength=1.0,
    )
    mat_face = C.make_face_material("FaceMat", "giant_titan_atlas.png")

    arm = C.create_mixamo_armature("Armature", scale=S)

    # Massive armored torso + chest gold chevron
    torso = C.create_beveled_box("TitanTorso", (0.76 * S, 0.44 * S, 0.60 * S), (0.0, 0.0, 1.26 * S), mat_armor, bevel_width=0.055 * S)
    C.bind_mesh_to_bone(torso, arm, "Chest")

    chest_core = C.create_beveled_box("ChestGoldPlate", (0.44 * S, 0.08 * S, 0.26 * S), (0.0, -0.21 * S, 1.32 * S), mat_gold, bevel_width=0.018 * S)
    C.bind_mesh_to_bone(chest_core, arm, "Chest")

    chest_gem = C.create_beveled_cylinder("ChestGem", 0.065 * S, 0.045 * S, 0.06 * S, (0.0, -0.255 * S, 1.32 * S), mat_halo, vertices=6, bevel_width=0.008 * S, rotation=(math.pi * 0.5, 0.0, 0.0))
    C.bind_mesh_to_bone(chest_gem, arm, "Chest")

    waist = C.create_beveled_box("TitanWaist", (0.58 * S, 0.36 * S, 0.26 * S), (0.0, 0.0, 0.90 * S), mat_dark_under, bevel_width=0.032 * S)
    C.bind_mesh_to_bone(waist, arm, "Hips")
    belt = C.create_beveled_box("TitanBelt", (0.64 * S, 0.40 * S, 0.09 * S), (0.0, 0.0, 0.98 * S), mat_gold, bevel_width=0.018 * S)
    C.bind_mesh_to_bone(belt, arm, "Hips")

    # Bulky spiked armor pauldrons
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        pauldron = C.create_beveled_box(
            f"{side}Pauldron", (0.34 * S, 0.42 * S, 0.24 * S),
            (0.49 * S * sgn, 0.0, 1.48 * S), mat_armor, bevel_width=0.045 * S, rotation=(0.0, 0.24 * sgn, 0.0)
        )
        C.bind_mesh_to_bone(pauldron, arm, f"{side}Shoulder")
        trim = C.create_beveled_box(
            f"{side}PauldronTrim", (0.36 * S, 0.44 * S, 0.055 * S),
            (0.50 * S * sgn, 0.0, 1.56 * S), mat_gold, bevel_width=0.012 * S, rotation=(0.0, 0.24 * sgn, 0.0)
        )
        C.bind_mesh_to_bone(trim, arm, f"{side}Shoulder")

    # Armored Helmet Head + FaceMesh + HaloMesh + CrownMesh (toggleable)
    neck = C.create_beveled_cylinder("Neck", 0.14 * S, 0.17 * S, 0.14 * S, (0.0, 0.0, 1.56 * S), mat_dark_under, vertices=16, bevel_width=0.015 * S)
    C.bind_mesh_to_bone(neck, arm, "Neck")

    head = C.create_rounded_roblox_head("HeadMesh", radius=0.22 * S, height=0.38 * S, location=(0.0, 0.0, 1.78 * S), material=mat_armor)
    C.bind_mesh_to_bone(head, arm, "Head")

    helmet_crest = C.create_beveled_box("HelmetCrest", (0.08 * S, 0.34 * S, 0.14 * S), (0.0, 0.0, 1.98 * S), mat_gold, bevel_width=0.018 * S)
    C.bind_mesh_to_bone(helmet_crest, arm, "Head")

    # Dedicated emissive FaceMesh plate for blazing golden eyes / sweat_panic
    face = C.create_curved_face_plate("FaceMesh", radius=0.23 * S, width_angle=math.radians(98), height=0.28 * S, location=(0.0, 0.0, 1.77 * S), material=mat_face)
    C.bind_mesh_to_bone(face, arm, "Head")

    # Floating emissive Golden Halo Ring behind head (HaloMesh)
    halo = C.create_torus(
        "HaloMesh", major_radius=0.46 * S, minor_radius=0.032 * S,
        location=(0.0, 0.34 * S, 1.88 * S), material=mat_halo, major_seg=44, minor_seg=12,
        rotation=(math.pi * 0.5, 0.0, 0.0),
    )
    C.bind_mesh_to_bone(halo, arm, "Head")

    # Toggleable Golden Crown (CrownMesh) for King variants
    crown_band = C.create_torus(
        "CrownMesh", major_radius=0.225 * S, minor_radius=0.036 * S,
        location=(0.0, 0.0, 1.97 * S), material=mat_gold, major_seg=20, minor_seg=8,
    )
    C.bind_mesh_to_bone(crown_band, arm, "Head")
    for k in range(6):
        ang = k * math.tau / 6.0
        spike = C.create_hair_spike(
            f"CrownSpike_{k}", 0.18 * S, 0.048 * S, 0.036 * S,
            (math.cos(ang) * 0.215 * S, math.sin(ang) * 0.215 * S, 1.99 * S),
            (0.0, 0.0, ang), mat_gold, bend=0.04
        )
        C.bind_mesh_to_bone(spike, arm, "Head")

    # Toggleable Crimson Cape (CapeMesh)
    cape = C.create_beveled_box(
        "CapeMesh", (0.86 * S, 0.045 * S, 1.25 * S),
        (0.0, 0.30 * S, 0.90 * S), mat_cape, bevel_width=0.018 * S, rotation=(0.14, 0.0, 0.0)
    )
    C.bind_mesh_to_bone(cape, arm, "Chest")

    # Massive Armored Arms & Gauntlets
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        u_arm = C.create_beveled_box(f"{side}UpperArm", (0.28 * S, 0.28 * S, 0.36 * S), (0.50 * S * sgn, 0.0, 1.28 * S), mat_armor, bevel_width=0.038 * S)
        C.bind_mesh_to_bone(u_arm, arm, f"{side}Arm")
        f_arm = C.create_beveled_box(f"{side}ForeArm", (0.30 * S, 0.30 * S, 0.32 * S), (0.52 * S * sgn, 0.0, 0.96 * S), mat_armor, bevel_width=0.038 * S)
        C.bind_mesh_to_bone(f_arm, arm, f"{side}ForeArm")
        gaunt = C.create_beveled_box(f"{side}GauntletTrim", (0.33 * S, 0.33 * S, 0.065 * S), (0.52 * S * sgn, 0.0, 0.86 * S), mat_gold, bevel_width=0.012 * S)
        C.bind_mesh_to_bone(gaunt, arm, f"{side}ForeArm")
        hand = C.create_beveled_box(f"{side}Hand", (0.24 * S, 0.24 * S, 0.22 * S), (0.52 * S * sgn, 0.0, 0.74 * S), mat_dark_under, bevel_width=0.042 * S)
        C.bind_mesh_to_bone(hand, arm, f"{side}Hand")

    # Colossal Armored Legs & Greaves
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        thigh = C.create_beveled_box(f"{side}Thigh", (0.29 * S, 0.31 * S, 0.42 * S), (0.19 * S * sgn, 0.0, 0.64 * S), mat_armor, bevel_width=0.038 * S)
        C.bind_mesh_to_bone(thigh, arm, f"{side}UpLeg")
        knee = C.create_beveled_box(f"{side}KneeTrim", (0.22 * S, 0.12 * S, 0.12 * S), (0.19 * S * sgn, -0.15 * S, 0.46 * S), mat_gold, bevel_width=0.016 * S)
        C.bind_mesh_to_bone(knee, arm, f"{side}Leg")
        shin = C.create_beveled_box(f"{side}Shin", (0.30 * S, 0.32 * S, 0.36 * S), (0.19 * S * sgn, 0.0, 0.28 * S), mat_armor, bevel_width=0.038 * S)
        C.bind_mesh_to_bone(shin, arm, f"{side}Leg")
        boot = C.create_beveled_box(f"{side}Foot", (0.31 * S, 0.42 * S, 0.17 * S), (0.19 * S * sgn, -0.06 * S, 0.085 * S), mat_gold, bevel_width=0.028 * S)
        C.bind_mesh_to_bone(boot, arm, f"{side}Foot")

    C.bake_reusable_actions(arm, scale=S, hands_in_pockets=False)
    C.export_glb(
        glb_path=C.MODELS_DIR / "giant_titan.glb",
        blend_path=C.SOURCES_DIR / "giant_titan.blend",
    )


if __name__ == "__main__":
    main()
