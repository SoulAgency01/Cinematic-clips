"""Headless Blender Generator: town_bridge.glb & citadel_gate.glb.

Builds:
1. town_bridge.glb:
   - Wet reflective cobblestone bridge & medieval street (low-roughness puddle mask!)
   - Beveled stone curbs & arched bridge parapets
   - Slate-blue medieval half-timbered houses (#26304d / #364266) lining both sides
   - Emissive warm orange-amber paned windows (#ff8c1a / #ffd266, emission > 1.8 for selective Bloom!)
   - Wrought-iron street lanterns with warm glowing orbs
   - GroundRuneMesh decal plane for glowing etched sigils/cracks
2. citadel_gate.glb:
   - Grand distant medieval stone Citadel Gate with twin spire towers & glowing golden emblem
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import bmesh
import common as C


def build_town_bridge() -> None:
    C.reset_scene()

    mat_cobble = C.make_pbr_material(
        "WetCobblestoneMat",
        base_color=(0.35, 0.40, 0.50, 1.0),
        texture_folder="cobblestone",
        roughness=0.45,
        metallic=0.08,
        uv_scale=4.5,
        normal_strength=1.1,
    )
    mat_stone = C.make_pbr_material(
        "SlateStoneMat",
        base_color=(0.24, 0.30, 0.46, 1.0),
        texture_folder="slate_brick",
        roughness=0.72,
        uv_scale=2.2,
        normal_strength=0.95,
        tint_strength=1.0,
    )
    mat_house_dark = C.make_pbr_material("HouseDarkMat", base_color=(0.15, 0.19, 0.30, 1.0), roughness=0.78)
    mat_house_mid = C.make_pbr_material("HouseMidMat", base_color=(0.21, 0.26, 0.40, 1.0), roughness=0.76)
    mat_timber = C.make_pbr_material("TimberMat", base_color=(0.08, 0.06, 0.07, 1.0), roughness=0.82)
    mat_roof = C.make_pbr_material("SlateRoofMat", base_color=(0.10, 0.13, 0.24, 1.0), roughness=0.58, metallic=0.14)
    mat_iron = C.make_pbr_material("WroughtIronMat", base_color=(0.06, 0.07, 0.10, 1.0), metallic=0.88, roughness=0.35)
    mat_window = C.make_pbr_material(
        "WarmWindowMat",
        base_color=(1.0, 0.62, 0.16, 1.0),
        emission_color=(1.0, 0.58, 0.12, 1.0),
        emission_strength=3.2,
        roughness=0.18,
    )
    mat_window_bright = C.make_pbr_material(
        "BrightWindowMat",
        base_color=(1.0, 0.84, 0.42, 1.0),
        emission_color=(1.0, 0.80, 0.34, 1.0),
        emission_strength=3.8,
        roughness=0.16,
    )
    mat_rune = C.make_pbr_material(
        "GroundRuneMat",
        base_color=(0.12, 0.75, 1.0, 1.0),
        emission_color=(0.12, 0.75, 1.0, 1.0),
        emission_strength=0.0,
        alpha=0.0,
        roughness=0.3,
    )

    # Wet reflective cobblestone road deck (Z=0 top surface!)
    C.create_beveled_box("BridgeRoad", (9.2, 46.0, 0.5), (0.0, 2.0, -0.25), mat_cobble, bevel_width=0.06, uv_scale=0.38)

    # Side raised stone curbs & parapets lining the bridge
    for sgn, side in ((-1.0, "R"), (1.0, "L")):
        C.create_beveled_box(f"Curb_{side}", (0.85, 46.0, 0.28), (4.65 * sgn, 2.0, 0.14), mat_stone, bevel_width=0.045, uv_scale=0.6)
        C.create_beveled_box(f"Parapet_{side}", (0.48, 46.0, 0.92), (4.92 * sgn, 2.0, 0.52), mat_stone, bevel_width=0.05, uv_scale=0.6)
        # Parapet stone posts
        for py in range(-18, 25, 6):
            C.create_beveled_box(f"Post_{side}_{py}", (0.68, 0.68, 1.24), (4.92 * sgn, float(py), 0.62), mat_stone, bevel_width=0.045)

    # Ground-decal plane (GroundRuneMesh) just above cobblestones
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.verify()
    v1 = bm.verts.new((-2.2, -2.2, 0.02))
    v2 = bm.verts.new((2.2, -2.2, 0.02))
    v3 = bm.verts.new((2.2, 2.2, 0.02))
    v4 = bm.verts.new((-2.2, 2.2, 0.02))
    f = bm.faces.new((v1, v2, v3, v4))
    f.loops[0][uv_l].uv = (0, 0)
    f.loops[1][uv_l].uv = (1, 0)
    f.loops[2][uv_l].uv = (1, 1)
    f.loops[3][uv_l].uv = (0, 1)
    me = bpy.data.meshes.new("GroundRuneMesh")
    bm.to_mesh(me)
    bm.free()
    rune_obj = bpy.data.objects.new("GroundRuneMesh", me)
    C.link_obj(rune_obj)
    rune_obj.data.materials.append(mat_rune)

    # Wrought-iron street lanterns with warm glowing amber bulbs
    for sgn, side in ((-1.0, "R"), (1.0, "L")):
        for idx, py in enumerate((-10.0, -2.0, 6.0, 14.0)):
            lx = 4.35 * sgn
            C.create_beveled_cylinder(f"LanternPole_{side}_{idx}", 0.075, 0.055, 3.6, (lx, py, 1.8), mat_iron, vertices=10, bevel_width=0.008)
            C.create_beveled_box(f"LanternArm_{side}_{idx}", (0.55, 0.08, 0.08), (lx - 0.25 * sgn, py, 3.55), mat_iron, bevel_width=0.01)
            C.create_beveled_box(f"LanternCap_{side}_{idx}", (0.34, 0.34, 0.14), (lx - 0.48 * sgn, py, 3.44), mat_iron, bevel_width=0.02)
            C.create_beveled_box(f"LanternGlow_{side}_{idx}", (0.24, 0.24, 0.32), (lx - 0.48 * sgn, py, 3.22), mat_window_bright, bevel_width=0.03)

    # Medieval Half-Timbered Slate-Blue Houses lining BOTH sides (Blender +Y = distance toward citadel)
    house_specs = [
        # (y_center, width_y, depth_x, height_z, roof_h, variant)
        (-13.5, 6.2, 4.8, 6.6, 2.5, 0),
        (-6.2, 6.8, 5.2, 8.2, 2.9, 1),
        (1.6, 6.0, 4.8, 7.0, 2.4, 0),
        (8.8, 7.2, 5.4, 9.0, 3.2, 1),
        (16.8, 6.5, 5.0, 7.6, 2.7, 0),
    ]
    for sgn, side in ((-1.0, "R"), (1.0, "L")):
        for h_idx, (hy, wy, dx, hz, rh, var) in enumerate(house_specs):
            # Stagger slightly across street for organic medieval skyline
            hy_s = hy + (0.9 if sgn > 0 else -0.6)
            hz_s = hz + ((h_idx % 2) * 0.8 if sgn > 0 else 0.0)
            hx = (5.4 + dx * 0.5) * sgn
            body_mat = mat_house_dark if var == 0 else mat_house_mid

            # Stone ground floor + overhanging upper timber floor
            C.create_beveled_box(f"HouseBase_{side}_{h_idx}", (dx, wy, hz_s * 0.45), (hx, hy_s, hz_s * 0.225), mat_stone, bevel_width=0.06, uv_scale=0.55)
            C.create_beveled_box(f"HouseUpper_{side}_{h_idx}", (dx + 0.42, wy + 0.16, hz_s * 0.55), (hx - 0.18 * sgn, hy_s, hz_s * 0.725), body_mat, bevel_width=0.06)

            # Half-timber framing beams on street-facing facade
            fx = (5.4 - 0.20) * sgn
            for bz in (hz_s * 0.46, hz_s * 0.72, hz_s * 0.98):
                C.create_beveled_box(f"BeamH_{side}_{h_idx}_{bz:.1f}", (0.14, wy + 0.22, 0.20), (fx, hy_s, bz), mat_timber, bevel_width=0.02)

            # Steep pitched slate gable roof
            roof = C.create_beveled_cylinder(
                f"Roof_{side}_{h_idx}", max(dx, wy) * 0.62, 0.12, rh,
                (hx - 0.12 * sgn, hy_s, hz_s + rh * 0.5), mat_roof, vertices=4, bevel_width=0.04, rotation=(0.0, 0.0, math.pi * 0.25)
            )
            _ = roof

            # Warm glowing orange-amber paned windows facing the bridge street
            win_mat = mat_window_bright if (h_idx % 2 == 0) else mat_window
            for floor_z in (hz_s * 0.28, hz_s * 0.62, hz_s * 0.86):
                for wy_off in (-wy * 0.26, wy * 0.26):
                    win_x = (5.38 if floor_z < hz_s * 0.45 else 5.16) * sgn
                    C.create_beveled_box(
                        f"Win_{side}_{h_idx}_{floor_z:.1f}_{wy_off:.1f}", (0.12, 0.92, 1.18),
                        (win_x, hy_s + wy_off, floor_z), win_mat, bevel_width=0.015
                    )
                    # Cross window mullion bar
                    C.create_beveled_box(
                        f"WinBar_{side}_{h_idx}_{floor_z:.1f}_{wy_off:.1f}", (0.16, 0.98, 0.09),
                        (win_x - 0.02 * sgn, hy_s + wy_off, floor_z), mat_timber, bevel_width=0.01
                    )

    C.export_glb(glb_path=C.MODELS_DIR / "town_bridge.glb", blend_path=C.SOURCES_DIR / "town_bridge.blend")


def build_citadel_gate() -> None:
    C.reset_scene()

    mat_stone = C.make_pbr_material(
        "CitadelStoneMat",
        base_color=(0.20, 0.25, 0.42, 1.0),
        texture_folder="slate_brick",
        roughness=0.68,
        uv_scale=2.8,
        normal_strength=1.0,
        tint_strength=1.0,
    )
    mat_roof = C.make_pbr_material("CitadelRoofMat", base_color=(0.09, 0.12, 0.26, 1.0), roughness=0.45, metallic=0.22)
    mat_gold = C.make_pbr_material(
        "CitadelGoldMat",
        base_color=(1.0, 0.80, 0.26, 1.0),
        texture_folder="gold_trim",
        metallic=0.88,
        roughness=0.22,
        emission_color=(1.0, 0.72, 0.18, 1.0),
        emission_strength=3.2,
    )
    mat_win = C.make_pbr_material(
        "CitadelWinMat",
        base_color=(1.0, 0.68, 0.22, 1.0),
        emission_color=(1.0, 0.62, 0.16, 1.0),
        emission_strength=2.9,
    )

    # Grand flanking archway walls & lintel
    C.create_beveled_box("GateWallL", (5.4, 3.8, 12.5), (-6.2, 0.0, 6.25), mat_stone, bevel_width=0.14, uv_scale=0.35)
    C.create_beveled_box("GateWallR", (5.4, 3.8, 12.5), (6.2, 0.0, 6.25), mat_stone, bevel_width=0.14, uv_scale=0.35)
    C.create_beveled_box("GateBridgeTop", (16.2, 4.2, 4.6), (0.0, 0.0, 11.4), mat_stone, bevel_width=0.14, uv_scale=0.35)

    # Twin towering medieval spire turrets
    for sgn, side in ((-1.0, "R"), (1.0, "L")):
        tx = 8.4 * sgn
        C.create_beveled_cylinder(f"TowerBase_{side}", 2.8, 2.5, 19.5, (tx, 0.0, 9.75), mat_stone, vertices=12, bevel_width=0.10, uv_scale=0.45)
        C.create_beveled_cylinder(f"TowerCap_{side}", 3.3, 0.12, 8.6, (tx, 0.0, 23.6), mat_roof, vertices=12, bevel_width=0.06)
        C.create_beveled_cylinder(f"TowerFinial_{side}", 0.22, 0.04, 2.2, (tx, 0.0, 28.6), mat_gold, vertices=10, bevel_width=0.02)
        for wz in (7.5, 12.5, 16.5):
            C.create_beveled_box(f"TowerWin_{side}_{wz:.0f}", (0.72, 0.28, 1.85), (tx, -2.55, wz), mat_win, bevel_width=0.04)

    # Central elevated citadel keep spire
    C.create_beveled_box("KeepBody", (7.6, 4.4, 8.5), (0.0, 2.2, 16.5), mat_stone, bevel_width=0.12)
    C.create_beveled_cylinder("KeepSpire", 4.6, 0.15, 10.2, (0.0, 2.2, 25.4), mat_roof, vertices=8, bevel_width=0.06)

    # Glowing Circular Golden Emblem above the grand gate arch!
    C.create_torus(
        "CitadelEmblemRing", major_radius=2.35, minor_radius=0.22,
        location=(0.0, -2.18, 11.4), material=mat_gold, major_seg=44, minor_seg=12,
        rotation=(math.pi * 0.5, 0.0, 0.0),
    )
    C.create_torus(
        "CitadelEmblemInner", major_radius=1.35, minor_radius=0.14,
        location=(0.0, -2.18, 11.4), material=mat_gold, major_seg=32, minor_seg=10,
        rotation=(math.pi * 0.5, 0.0, 0.0),
    )
    for k in range(8):
        ang = k * math.tau / 8.0
        C.create_beveled_box(
            f"EmblemRay_{k}", (0.20, 0.24, 1.8),
            (math.cos(ang) * 1.45, -2.18, 11.4 + math.sin(ang) * 1.45),
            mat_gold, bevel_width=0.02, rotation=(0.0, ang + math.pi * 0.5, 0.0)
        )

    C.export_glb(glb_path=C.MODELS_DIR / "citadel_gate.glb", blend_path=C.SOURCES_DIR / "citadel_gate.blend")


def main() -> None:
    # Support optional single-asset flag to keep memory extra tight
    target = sys.argv[-1] if len(sys.argv) > 1 else "all"
    if target in ("all", "bridge"):
        build_town_bridge()
    if target in ("all", "gate"):
        build_citadel_gate()


if __name__ == "__main__":
    main()
