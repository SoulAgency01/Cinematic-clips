"""Headless Blender Generator: sidekick_black.glb (Megumi-Inspired Best Friend).

- Matching upgraded Roblox-anime proportions (beveled rounded head + FaceMesh UV plate)
- Sharp spiky jet-black layered 3D hair (#11131a, soft sheen)
- Dark navy-charcoal tactical academy jacket (#1b2234) with popped collar
- Sculpted utility belt, cross-body strap & satchel detail, PBR wool weave maps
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

    mat_skin = C.make_pbr_material("SkinMat", base_color=(0.94, 0.78, 0.68, 1.0), roughness=0.48, specular_ior=0.35)
    mat_hair = C.make_pbr_material("JetBlackHairMat", base_color=(0.06, 0.07, 0.10, 1.0), roughness=0.30, metallic=0.08, specular_ior=0.62)
    mat_jacket = C.make_pbr_material(
        "AcademyJacketMat",
        base_color=(0.11, 0.14, 0.22, 1.0),
        texture_folder="wool_fabric",
        roughness=0.72,
        uv_scale=2.2,
        normal_strength=0.68,
        tint_strength=1.0,
    )
    mat_pants = C.make_pbr_material(
        "PantsMat",
        base_color=(0.06, 0.08, 0.13, 1.0),
        texture_folder="wool_fabric",
        roughness=0.78,
        uv_scale=2.0,
        normal_strength=0.5,
        tint_strength=1.0,
    )
    mat_leather = C.make_pbr_material("LeatherMat", base_color=(0.05, 0.05, 0.07, 1.0), roughness=0.34, metallic=0.14)
    mat_brass = C.make_pbr_material("BrassMat", base_color=(0.68, 0.56, 0.30, 1.0), metallic=0.88, roughness=0.28)
    mat_face = C.make_face_material("FaceMat", "sidekick_black_atlas.png")

    arm = C.create_mixamo_armature("Armature", scale=0.98)

    # Torso & popped academy collar
    torso = C.create_beveled_box("Torso", (0.54, 0.30, 0.55), (0.0, 0.0, 1.22), mat_jacket, bevel_width=0.04)
    C.bind_mesh_to_bone(torso, arm, "Chest")

    hem = C.create_beveled_box("JacketHem", (0.56, 0.32, 0.22), (0.0, 0.0, 0.90), mat_jacket, bevel_width=0.03)
    C.bind_mesh_to_bone(hem, arm, "Hips")

    collar_b = C.create_beveled_box("CollarBack", (0.38, 0.13, 0.19), (0.0, 0.085, 1.53), mat_jacket, bevel_width=0.024)
    C.bind_mesh_to_bone(collar_b, arm, "Chest")
    collar_l = C.create_beveled_box("CollarL", (0.11, 0.22, 0.17), (0.16, -0.02, 1.51), mat_jacket, bevel_width=0.02, rotation=(0.0, 0.0, -0.25))
    C.bind_mesh_to_bone(collar_l, arm, "Chest")
    collar_r = C.create_beveled_box("CollarR", (0.11, 0.22, 0.17), (-0.16, -0.02, 1.51), mat_jacket, bevel_width=0.02, rotation=(0.0, 0.0, 0.25))
    C.bind_mesh_to_bone(collar_r, arm, "Chest")

    # Tactical cross-body strap, utility belt & hip satchel
    strap = C.create_beveled_box("CrossStrap", (0.065, 0.33, 0.62), (0.02, 0.0, 1.22), mat_leather, bevel_width=0.01, rotation=(0.0, 0.56, 0.0))
    C.bind_mesh_to_bone(strap, arm, "Chest")
    belt = C.create_beveled_box("UtilityBelt", (0.58, 0.34, 0.075), (0.0, 0.0, 0.97), mat_leather, bevel_width=0.012)
    C.bind_mesh_to_bone(belt, arm, "Hips")
    buckle = C.create_beveled_box("BeltBuckle", (0.10, 0.04, 0.08), (0.0, -0.172, 0.97), mat_brass, bevel_width=0.008)
    C.bind_mesh_to_bone(buckle, arm, "Hips")
    satchel = C.create_beveled_box("HipSatchel", (0.13, 0.22, 0.20), (-0.31, 0.04, 0.90), mat_leather, bevel_width=0.024)
    C.bind_mesh_to_bone(satchel, arm, "Hips")
    pouch = C.create_beveled_box("FrontPouch", (0.12, 0.09, 0.11), (0.20, -0.175, 0.94), mat_leather, bevel_width=0.015)
    C.bind_mesh_to_bone(pouch, arm, "Hips")

    # Head + FaceMesh
    neck = C.create_beveled_cylinder("Neck", 0.082, 0.092, 0.13, (0.0, 0.0, 1.51), mat_skin, vertices=18, bevel_width=0.01)
    C.bind_mesh_to_bone(neck, arm, "Neck")

    head = C.create_rounded_roblox_head("HeadMesh", radius=0.22, height=0.39, location=(0.0, 0.0, 1.73), material=mat_skin)
    C.bind_mesh_to_bone(head, arm, "Head")

    face = C.create_curved_face_plate("FaceMesh", radius=0.228, width_angle=math.radians(104), height=0.32, location=(0.0, 0.0, 1.71), material=mat_face)
    C.bind_mesh_to_bone(face, arm, "Head")

    # Sharp spiky jet-black Megumi-inspired sea-urchin hair
    hair_cap = C.create_beveled_cylinder("HairCap", 0.238, 0.220, 0.19, (0.0, 0.02, 1.86), mat_hair, vertices=24, bevel_width=0.04)
    C.bind_mesh_to_bone(hair_cap, arm, "Head")

    spikes = [
        (0.36, 0.095, 0.060, (0.00, -0.02, 1.92), (-0.30, 0.00, 0.00), 0.12),
        (0.35, 0.090, 0.056, (-0.13, 0.00, 1.89), (-0.25, -0.68, 0.15), 0.15),
        (0.36, 0.090, 0.056, (0.14, 0.00, 1.89), (-0.20, 0.72, -0.15), 0.15),
        (0.32, 0.088, 0.054, (-0.21, 0.04, 1.81), (0.05, -1.18, 0.10), 0.18),
        (0.33, 0.088, 0.054, (0.21, 0.04, 1.81), (0.08, 1.18, -0.10), 0.18),
        (0.35, 0.098, 0.062, (0.00, 0.10, 1.92), (0.58, 0.00, 0.00), 0.14),
        (0.34, 0.092, 0.058, (-0.14, 0.12, 1.88), (0.72, -0.52, 0.08), 0.15),
        (0.34, 0.092, 0.058, (0.14, 0.12, 1.88), (0.72, 0.52, -0.08), 0.15),
        (0.29, 0.088, 0.052, (-0.16, 0.15, 1.78), (1.75, -0.65, 0.00), 0.16),
        (0.29, 0.088, 0.052, (0.16, 0.15, 1.78), (1.75, 0.65, 0.00), 0.16),
        (0.28, 0.090, 0.054, (0.00, 0.16, 1.78), (1.95, 0.00, 0.00), 0.12),
        # Sharp forehead bangs
        (0.21, 0.058, 0.032, (-0.14, -0.17, 1.89), (-2.55, -0.25, 0.08), -0.12),
        (0.19, 0.050, 0.030, (-0.04, -0.20, 1.91), (-2.75, -0.08, 0.04), -0.10),
        (0.20, 0.052, 0.030, (0.06, -0.20, 1.91), (-2.72, 0.16, -0.05), -0.10),
        (0.21, 0.058, 0.032, (0.15, -0.16, 1.89), (-2.52, 0.28, -0.08), -0.12),
    ]
    for idx, (ln, wd, th, loc, rot, bend) in enumerate(spikes):
        sp = C.create_hair_spike(f"HairSpike_{idx:02d}", ln, wd, th, loc, rot, mat_hair, bend=bend)
        C.bind_mesh_to_bone(sp, arm, "Head")

    # Arms
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        u_arm = C.create_beveled_box(f"{side}UpperArm", (0.20, 0.21, 0.33), (0.37 * sgn, 0.0, 1.28), mat_jacket, bevel_width=0.03)
        C.bind_mesh_to_bone(u_arm, arm, f"{side}Arm")
        f_arm = C.create_beveled_box(f"{side}ForeArm", (0.18, 0.19, 0.28), (0.37 * sgn, 0.0, 0.99), mat_jacket, bevel_width=0.026)
        C.bind_mesh_to_bone(f_arm, arm, f"{side}ForeArm")
        cuff = C.create_beveled_box(f"{side}Cuff", (0.195, 0.205, 0.045), (0.37 * sgn, 0.0, 0.865), mat_brass, bevel_width=0.008)
        C.bind_mesh_to_bone(cuff, arm, f"{side}ForeArm")
        hand = C.create_beveled_box(f"{side}Hand", (0.135, 0.135, 0.145), (0.37 * sgn, 0.0, 0.775), mat_skin, bevel_width=0.03)
        C.bind_mesh_to_bone(hand, arm, f"{side}Hand")

    # Legs & Boots
    for side, sgn in (("Left", 1.0), ("Right", -1.0)):
        thigh = C.create_beveled_box(f"{side}Thigh", (0.23, 0.24, 0.41), (0.14 * sgn, 0.0, 0.64), mat_pants, bevel_width=0.03)
        C.bind_mesh_to_bone(thigh, arm, f"{side}UpLeg")
        shin = C.create_beveled_box(f"{side}Shin", (0.21, 0.22, 0.35), (0.14 * sgn, 0.0, 0.295), mat_pants, bevel_width=0.026)
        C.bind_mesh_to_bone(shin, arm, f"{side}Leg")
        boot = C.create_beveled_box(f"{side}Boot", (0.22, 0.32, 0.155), (0.14 * sgn, -0.045, 0.078), mat_leather, bevel_width=0.024)
        C.bind_mesh_to_bone(boot, arm, f"{side}Foot")

    C.bake_reusable_actions(arm, scale=0.98, hands_in_pockets=False)
    C.export_glb(
        glb_path=C.MODELS_DIR / "sidekick_black.glb",
        blend_path=C.SOURCES_DIR / "sidekick_black.blend",
    )


if __name__ == "__main__":
    main()
