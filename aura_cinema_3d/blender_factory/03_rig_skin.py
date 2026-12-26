"""Stage 03: Programmatic Rigify Metarig / Fallback Armature & Zero-Orphan Skinning.

Headless execution:
    blender --background --python 03_rig_skin.py -- \\
        --input path/to/02_prepped.blend --output path/to/03_rigged.blend

Responsibilities:
1. Fits and builds a programmatic Rigify human_metarig and generates the deform rig
   (with clean automatic fallback to a canonical Mixamo/Rigify-compatible humanoid
   bone hierarchy when Rigify is disabled or unavailable in minimal headless builds).
2. Binds all character meshes via ARMATURE_AUTO (with safe recovery if Bone Heat fails
   on non-manifold AI-generated meshes).
3. Scans EVERY mesh vertex across deform meshes: detects orphaned/unweighted vertices
   (total deform weight < 1e-4), binds them cleanly to the nearest deform bone capsule
   segment(s), enforces max 4 vertex groups per vertex (limit_total=4), normalizes
   weights, and asserts unweighted_verts == 0.
4. Saves the stage checkpoint .blend.
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import addon_utils
import bpy
from mathutils import Vector


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Stage 03: Rigify/Mixamo rig & zero-orphan skinning.")
    parser.add_argument("--input", required=True, help="Input Stage 02 .blend path.")
    parser.add_argument("--output", required=True, help="Output Stage 03 .blend checkpoint path.")
    parser.add_argument(
        "--skeleton-mode",
        choices=("auto", "rigify", "mixamo"),
        default="auto",
        help="Rig backend: auto tries Rigify metarig first with Mixamo-named fallback (default: auto).",
    )
    parser.add_argument("--max-influences", type=int, default=4, help="Maximum bone weights per vertex (default: 4).")
    return parser.parse_args(argv)


def _world_mesh_points(mesh_objs: list[bpy.types.Object]) -> list[Vector]:
    pts: list[Vector] = []
    for obj in mesh_objs:
        mw = obj.matrix_world
        pts.extend(mw @ v.co for v in obj.data.vertices)
    if not pts:
        raise RuntimeError("No vertices found in character meshes.")
    return pts


def _measure_body_landmarks(pts: list[Vector]) -> dict[str, object]:
    """Extract height, hip line, shoulder pivot, arm trajectory, and leg spacing from vertices."""
    min_z = min(p.z for p in pts)
    max_z = max(p.z for p in pts)
    height = max(max_z - min_z, 1e-5)

    def mean_pt(subset: list[Vector], default: Vector) -> Vector:
        if not subset:
            return default
        acc = Vector((0.0, 0.0, 0.0))
        for p in subset:
            acc += p
        return acc / len(subset)

    def band(u0: float, u1: float, x0: float = -10.0, x1: float = 10.0) -> list[Vector]:
        z0 = min_z + u0 * height
        z1 = min_z + u1 * height
        return [p for p in pts if z0 <= p.z <= z1 and x0 <= p.x <= x1]

    hip_y = mean_pt(band(0.49, 0.55, -0.14 * height, 0.14 * height), Vector((0.0, 0.0, min_z + 0.52 * height))).y
    chest_y = mean_pt(band(0.70, 0.78, -0.14 * height, 0.14 * height), Vector((0.0, hip_y, min_z + 0.74 * height))).y
    head_pts = band(0.87, 0.99, -0.12 * height, 0.12 * height)
    head_y = mean_pt(head_pts, Vector((0.0, chest_y, min_z + 0.92 * height))).y

    # Detect left (+X) and right (-X) arm geometry to support both T-pose and A-pose
    def fit_arm(sign: float) -> dict[str, Vector]:
        arm_band = [p for p in pts if min_z + 0.42 * height <= p.z <= min_z + 0.88 * height and sign * p.x > 0.12 * height]
        if len(arm_band) < 6:
            return {
                "clavicle": Vector((sign * 0.045 * height, chest_y, min_z + 0.80 * height)),
                "shoulder": Vector((sign * 0.115 * height, chest_y, min_z + 0.81 * height)),
                "elbow": Vector((sign * 0.255 * height, chest_y + 0.015 * height, min_z + 0.78 * height)),
                "wrist": Vector((sign * 0.395 * height, chest_y, min_z + 0.75 * height)),
                "hand_tip": Vector((sign * 0.475 * height, chest_y, min_z + 0.74 * height)),
            }
        max_reach = max(sign * p.x for p in arm_band)
        s_x = max(0.095 * height, min(0.16 * height, max_reach * 0.30))
        e_x = s_x + (max_reach - s_x) * 0.44
        w_x = s_x + (max_reach - s_x) * 0.84
        tol = max(0.03 * height, (max_reach - s_x) * 0.14)

        def at_x(target_x: float, fallback_z: float) -> Vector:
            sub = [p for p in arm_band if abs(sign * p.x - target_x) <= tol]
            return mean_pt(sub, Vector((sign * target_x, chest_y, fallback_z)))

        shoulder = at_x(s_x, min_z + 0.81 * height)
        elbow = at_x(e_x, min_z + 0.76 * height)
        wrist = at_x(w_x, min_z + 0.71 * height)
        hand_tip = Vector((sign * max_reach, wrist.y, wrist.z + (wrist.z - elbow.z) * 0.25))
        clavicle = Vector((sign * 0.035 * height, chest_y, min_z + 0.80 * height))
        return {"clavicle": clavicle, "shoulder": shoulder, "elbow": elbow, "wrist": wrist, "hand_tip": hand_tip}

    def fit_leg(sign: float) -> dict[str, Vector]:
        leg_band = [p for p in pts if min_z <= p.z <= min_z + 0.50 * height and sign * p.x >= 0.015 * height and abs(p.x) <= 0.24 * height]
        if len(leg_band) < 6:
            lx = sign * 0.085 * height
            return {
                "thigh": Vector((lx, hip_y, min_z + 0.50 * height)),
                "knee": Vector((lx, hip_y - 0.012 * height, min_z + 0.28 * height)),
                "ankle": Vector((lx, hip_y, min_z + 0.06 * height)),
                "toe": Vector((lx, hip_y - 0.09 * height, min_z + 0.012 * height)),
            }
        thigh = mean_pt([p for p in leg_band if min_z + 0.43 * height <= p.z <= min_z + 0.50 * height], Vector((sign * 0.08 * height, hip_y, min_z + 0.49 * height)))
        knee = mean_pt([p for p in leg_band if min_z + 0.24 * height <= p.z <= min_z + 0.32 * height], Vector((thigh.x, hip_y - 0.012 * height, min_z + 0.28 * height)))
        ankle = mean_pt([p for p in leg_band if min_z + 0.04 * height <= p.z <= min_z + 0.09 * height], Vector((thigh.x, hip_y, min_z + 0.06 * height)))
        foot_front = min((p.y for p in leg_band if p.z <= min_z + 0.07 * height), default=ankle.y - 0.10 * height)
        toe = Vector((ankle.x, min(ankle.y - 0.05 * height, foot_front * 0.88), min_z + 0.012 * height))
        return {"thigh": thigh, "knee": knee, "ankle": ankle, "toe": toe}

    return {
        "min_z": min_z,
        "max_z": max_z,
        "height": height,
        "hip_y": hip_y,
        "chest_y": chest_y,
        "head_y": head_y,
        "left_arm": fit_arm(1.0),
        "right_arm": fit_arm(-1.0),
        "left_leg": fit_leg(1.0),
        "right_leg": fit_leg(-1.0),
    }


def _enable_rigify() -> bool:
    try:
        addon_utils.enable("rigify", default_set=False, persistent=False)
    except Exception:
        pass
    if not hasattr(bpy.ops.object, "armature_human_metarig_add"):
        try:
            bpy.ops.preferences.addon_enable(module="rigify")
        except Exception:
            return False
    return hasattr(bpy.ops.object, "armature_human_metarig_add") and hasattr(bpy.ops.pose, "rigify_generate")


def _fit_rigify_metarig(metarig: bpy.types.Object, lm: dict[str, object]) -> None:
    """Reposition human_metarig bones to match measured character height and limb geometry."""
    min_z = float(lm["min_z"])
    height = float(lm["height"])
    hip_y = float(lm["hip_y"])
    chest_y = float(lm["chest_y"])
    head_y = float(lm["head_y"])

    bpy.context.view_layer.objects.active = metarig
    metarig.select_set(True)

    # First scale metarig uniformly to character height before fine-tuning joints
    mb_zs = [b.head_local.z for b in metarig.data.bones] + [b.tail_local.z for b in metarig.data.bones]
    meta_h = max(max(mb_zs) - min(mb_zs), 1e-4)
    uniform = (height * 0.98) / meta_h
    metarig.scale = (uniform, uniform, uniform)
    metarig.location = (0.0, 0.0, min_z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bpy.ops.object.mode_set(mode="EDIT")
    eb = metarig.data.edit_bones

    def move_chain(chain_names: list[str], points: list[Vector]) -> None:
        existing = [n for n in chain_names if n in eb]
        if not existing or len(points) < 2:
            return
        for idx, bname in enumerate(existing):
            p0 = points[min(idx, len(points) - 2)]
            p1 = points[min(idx + 1, len(points) - 1)]
            if (p1 - p0).length > 1e-4:
                eb[bname].head = p0
                eb[bname].tail = p1

    spine_pts = [
        Vector((0.0, hip_y, min_z + 0.52 * height)),
        Vector((0.0, hip_y, min_z + 0.60 * height)),
        Vector((0.0, chest_y, min_z + 0.68 * height)),
        Vector((0.0, chest_y, min_z + 0.77 * height)),
        Vector((0.0, chest_y, min_z + 0.84 * height)),
        Vector((0.0, head_y, min_z + 0.88 * height)),
        Vector((0.0, head_y, min_z + 0.99 * height)),
    ]
    move_chain(["spine", "spine.001", "spine.002", "spine.003", "spine.004", "spine.005", "spine.006"], spine_pts)

    for suffix, key in ((".L", "left_arm"), (".R", "right_arm")):
        arm = lm[key]
        if f"shoulder{suffix}" in eb:
            eb[f"shoulder{suffix}"].head = arm["clavicle"]
            eb[f"shoulder{suffix}"].tail = arm["shoulder"]
        move_chain(
            [f"upper_arm{suffix}", f"forearm{suffix}", f"hand{suffix}"],
            [arm["shoulder"], arm["elbow"], arm["wrist"], arm["hand_tip"]],
        )

    for suffix, key in ((".L", "left_leg"), (".R", "right_leg")):
        leg = lm[key]
        move_chain(
            [f"thigh{suffix}", f"shin{suffix}", f"foot{suffix}", f"toe{suffix}"],
            [leg["thigh"], leg["knee"], leg["ankle"], leg["toe"], leg["toe"] + Vector((0.0, -0.04 * height, 0.0))],
        )

    bpy.ops.object.mode_set(mode="OBJECT")
    metarig.select_set(False)


def build_rigify_armature(lm: dict[str, object]) -> bpy.types.Object | None:
    """Create and generate a Rigify deform rig from human_metarig; return None on failure."""
    if not _enable_rigify():
        return None
    try:
        before_objs = set(bpy.data.objects)
        bpy.ops.object.armature_human_metarig_add()
        added = [o for o in bpy.data.objects if o not in before_objs and o.type == "ARMATURE"]
        if not added:
            return None
        metarig = added[0]
        metarig.name = "RigifyMetarig"
        _fit_rigify_metarig(metarig, lm)

        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = metarig
        metarig.select_set(True)

        before_gen = set(bpy.data.objects)
        bpy.ops.pose.rigify_generate()
        generated = [o for o in bpy.data.objects if o not in before_gen and o.type == "ARMATURE"]
        if not generated:
            bpy.data.objects.remove(metarig, do_unlink=True)
            return None

        rig_obj = generated[0]
        rig_obj.name = "Armature"
        bpy.data.objects.remove(metarig, do_unlink=True)
        deform_bones = [b for b in rig_obj.data.bones if b.use_deform]
        if not deform_bones:
            bpy.data.objects.remove(rig_obj, do_unlink=True)
            return None
        return rig_obj
    except Exception as exc:
        print(f"[STAGE03][WARN] Rigify generation fell back to clean Mixamo/Rigify hierarchy ({exc})")
        for obj in list(bpy.data.objects):
            if obj.type == "ARMATURE" and "metarig" in obj.name.lower():
                bpy.data.objects.remove(obj, do_unlink=True)
        return None


def build_clean_humanoid_armature(lm: dict[str, object]) -> bpy.types.Object:
    """Build a canonical Mixamo/Rigify-compatible deform skeleton cleanly in Edit Mode."""
    min_z = float(lm["min_z"])
    height = float(lm["height"])
    hip_y = float(lm["hip_y"])
    chest_y = float(lm["chest_y"])
    head_y = float(lm["head_y"])

    arm_data = bpy.data.armatures.new("Armature")
    arm_obj = bpy.data.objects.new("Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name: str, head: Vector, tail: Vector, parent: str | None = None, connected: bool = False) -> None:
        b = eb.new(name)
        b.head = head
        b.tail = tail if (tail - head).length > 1e-4 else head + Vector((0.0, 0.0, 0.05 * height))
        b.use_deform = True
        if parent and parent in eb:
            b.parent = eb[parent]
            b.use_connect = connected

    hips_head = Vector((0.0, hip_y, min_z + 0.52 * height))
    spine_base = Vector((0.0, hip_y, min_z + 0.59 * height))
    spine1_top = Vector((0.0, chest_y, min_z + 0.69 * height))
    chest_top = Vector((0.0, chest_y, min_z + 0.82 * height))
    neck_top = Vector((0.0, head_y, min_z + 0.88 * height))
    head_top = Vector((0.0, head_y, min_z + 0.99 * height))

    add_bone("Hips", hips_head, spine_base)
    add_bone("Spine", spine_base, spine1_top, "Hips", connected=True)
    add_bone("Spine2", spine1_top, chest_top, "Spine", connected=True)
    add_bone("Neck", chest_top, neck_top, "Spine2", connected=True)
    add_bone("Head", neck_top, head_top, "Neck", connected=True)

    for prefix, key in (("Left", "left_arm"), ("Right", "right_arm")):
        arm = lm[key]
        add_bone(f"{prefix}Shoulder", arm["clavicle"], arm["shoulder"], "Spine2", connected=False)
        add_bone(f"{prefix}Arm", arm["shoulder"], arm["elbow"], f"{prefix}Shoulder", connected=True)
        add_bone(f"{prefix}ForeArm", arm["elbow"], arm["wrist"], f"{prefix}Arm", connected=True)
        add_bone(f"{prefix}Hand", arm["wrist"], arm["hand_tip"], f"{prefix}ForeArm", connected=True)

    for prefix, key in (("Left", "left_leg"), ("Right", "right_leg")):
        leg = lm[key]
        add_bone(f"{prefix}UpLeg", leg["thigh"], leg["knee"], "Hips", connected=False)
        add_bone(f"{prefix}Leg", leg["knee"], leg["ankle"], f"{prefix}UpLeg", connected=True)
        add_bone(f"{prefix}Foot", leg["ankle"], leg["toe"], f"{prefix}Leg", connected=True)
        toe_tip = leg["toe"] + Vector((0.0, -0.05 * height, 0.0))
        add_bone(f"{prefix}ToeBase", leg["toe"], toe_tip, f"{prefix}Foot", connected=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.select_set(False)
    return arm_obj


def _bind_armature_auto(mesh_objs: list[bpy.types.Object], arm_obj: bpy.types.Object) -> None:
    """Attempt ARMATURE_AUTO binding per mesh, guaranteeing valid Armature parent & modifier."""
    for mesh_obj in mesh_objs:
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        try:
            bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        except RuntimeError as exc:
            print(f"[STAGE03][WARN] ARMATURE_AUTO failed for '{mesh_obj.name}' ({exc}); attaching ARMATURE for capsule fallback.")
            try:
                bpy.ops.object.parent_set(type="ARMATURE")
            except Exception:
                mesh_obj.parent = arm_obj
                mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
                mod.object = arm_obj

        if not any(m.type == "ARMATURE" and m.object == arm_obj for m in mesh_obj.modifiers):
            mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
            mod.object = arm_obj


def _point_to_segment_distance(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    len_sq = ab.length_squared
    if len_sq < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / len_sq))
    proj = a + ab * t
    return (p - proj).length


def repair_and_enforce_skin_weights(
    mesh_objs: list[bpy.types.Object],
    arm_obj: bpy.types.Object,
    max_influences: int,
) -> dict[str, int]:
    """Bind orphaned verts to nearest deform bone capsule, normalize, limit <= 4, assert 0 unweighted."""
    deform_bones = [b for b in arm_obj.data.bones if b.use_deform]
    if not deform_bones:
        raise RuntimeError("Armature has zero deform bones.")

    arm_mw = arm_obj.matrix_world
    bone_segments = [
        (b.name, arm_mw @ b.head_local, arm_mw @ b.tail_local)
        for b in deform_bones
    ]
    deform_bone_names = {name for name, _, _ in bone_segments}

    total_verts = 0
    repaired_orphans = 0
    pruned_influences = 0

    for obj in mesh_objs:
        mesh = obj.data
        mesh_mw = obj.matrix_world
        vg_by_idx = {vg.index: vg for vg in obj.vertex_groups}
        deform_vg_indices = {vg.index for vg in obj.vertex_groups if vg.name in deform_bone_names}

        for v in mesh.vertices:
            total_verts += 1
            deform_weight_sum = sum(g.weight for g in v.groups if g.group in deform_vg_indices)
            if deform_weight_sum >= 1e-4:
                continue

            # Orphaned vertex: bind to closest 1-2 deform bone capsules smoothly
            world_pos = mesh_mw @ v.co
            dists = sorted(
                ((_point_to_segment_distance(world_pos, h, t), bname) for bname, h, t in bone_segments),
                key=lambda item: item[0],
            )
            d0, b0 = dists[0]
            if len(dists) > 1 and dists[1][0] <= max(d0 * 1.25, d0 + 1e-3):
                d1, b1 = dists[1]
                w0_raw = 1.0 / max(d0, 1e-5)
                w1_raw = 1.0 / max(d1, 1e-5)
                w_sum = w0_raw + w1_raw
                assignments = [(b0, w0_raw / w_sum), (b1, w1_raw / w_sum)]
            else:
                assignments = [(b0, 1.0)]

            for bname, weight in assignments:
                vg = obj.vertex_groups.get(bname)
                if vg is None:
                    vg = obj.vertex_groups.new(name=bname)
                    vg_by_idx[vg.index] = vg
                    deform_vg_indices.add(vg.index)
                vg.add([v.index], weight, "REPLACE")
            repaired_orphans += 1

        # Remove non-deform vertex groups so limit_total strictly accounts for deform bones
        for vg in list(obj.vertex_groups):
            if vg.name not in deform_bone_names:
                obj.vertex_groups.remove(vg)

        # Apply Blender operators for limit_total <= 4 and weight normalization
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.mode_set(mode="OBJECT")
        if len(obj.vertex_groups) > 0:
            bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=max_influences)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

        # Deterministic verification + precision cleanup pass per vertex
        vg_lookup = {vg.index: vg for vg in obj.vertex_groups}
        for v in mesh.vertices:
            entries = sorted(
                ((vg_lookup[g.group].name, g.weight) for g in v.groups if g.group in vg_lookup and g.weight > 0.0),
                key=lambda item: item[1],
                reverse=True,
            )
            if len(entries) > max_influences:
                pruned_influences += len(entries) - max_influences
                top_entries = entries[:max_influences]
                for drop_name, _ in entries[max_influences:]:
                    obj.vertex_groups[drop_name].remove([v.index])
                entries = top_entries
            w_sum = sum(w for _, w in entries)
            if w_sum > 0.0 and abs(w_sum - 1.0) > 1e-4:
                for bname, w in entries:
                    obj.vertex_groups[bname].add([v.index], w / w_sum, "REPLACE")

    # Mandatory zero-orphan & influence count assertion across all deform meshes
    unweighted_verts = 0
    max_seen_influences = 0
    for obj in mesh_objs:
        valid_ids = {vg.index for vg in obj.vertex_groups if vg.name in deform_bone_names}
        for v in obj.data.vertices:
            active_weights = [g.weight for g in v.groups if g.group in valid_ids and g.weight > 0.0]
            max_seen_influences = max(max_seen_influences, len(active_weights))
            if sum(active_weights) < 1e-4:
                unweighted_verts += 1

    assert unweighted_verts == 0, f"Skin validation failed: {unweighted_verts} unweighted vertices remain!"
    assert max_seen_influences <= max_influences, (
        f"Skin validation failed: max vertex influences {max_seen_influences} > {max_influences}!"
    )

    return {
        "total_verts": total_verts,
        "repaired_orphans": repaired_orphans,
        "pruned_influences": pruned_influences,
        "unweighted_verts": unweighted_verts,
        "max_seen_influences": max_seen_influences,
        "deform_bone_count": len(deform_bones),
    }


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()

    if not input_path.is_file():
        raise FileNotFoundError(f"Stage 02 blend file not found: {input_path}")

    bpy.ops.wm.open_mainfile(filepath=str(input_path))
    mesh_objs = [obj for obj in bpy.data.objects if obj.type == "MESH" and len(obj.data.vertices) > 0]
    if not mesh_objs:
        raise RuntimeError("No non-empty MESH objects found in Stage 02 blend.")

    pts = _world_mesh_points(mesh_objs)
    landmarks = _measure_body_landmarks(pts)

    arm_obj: bpy.types.Object | None = None
    rig_backend = "mixamo_fallback"
    if args.skeleton_mode in {"auto", "rigify"}:
        arm_obj = build_rigify_armature(landmarks)
        if arm_obj is not None:
            rig_backend = "rigify"
        elif args.skeleton_mode == "rigify":
            print("[STAGE03][WARN] Rigify mode requested but unavailable; falling back to canonical humanoid armature.")

    if arm_obj is None:
        arm_obj = build_clean_humanoid_armature(landmarks)

    _bind_armature_auto(mesh_objs, arm_obj)
    skin_stats = repair_and_enforce_skin_weights(mesh_objs, arm_obj, max_influences=args.max_influences)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output_path))
    print(f"[STAGE03] Skeleton backend: {rig_backend}")
    print(f"[STAGE03] Skinning stats: {skin_stats}")
    print(f"[STAGE03] Saved checkpoint -> {output_path}")


if __name__ == "__main__":
    main()
