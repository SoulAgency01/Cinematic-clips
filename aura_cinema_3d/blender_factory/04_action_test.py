"""Stage 04: FPS-Locked QC Action Retargeting, Keyframe Clamping & Multi-Angle Preview Renders.

Headless execution:
    blender --background --python 04_action_test.py -- \\
        --input path/to/03_rigged.blend --output path/to/04_tested.blend \\
        --preview-dir path/to/qc_previews --fps 30

Responsibilities:
1. Explicitly sets scene.render.fps = args.fps and scene.render.fps_base = 1.0 BEFORE
   inserting any armature keyframes so action timings never drift.
2. Resolves Rigify FK controls (switching IK_FK -> 1.0 FK mode) OR Mixamo/deform bone
   hierarchies uniformly, generating canonical QC actions:
   - T_Pose
   - Idle
   - SwordGuard
   - HighSlash
3. Clamps F-curve keyframe handles (AUTO_CLAMPED) across Blender 3.x/4.x/5.x action APIs,
   forces start/end keyframes on every animated bone (bake_anim_force_startend_keying
   contract), pushes actions onto NLA tracks, and sets clean scene frame bounds.
4. Renders multi-angle headless QC preview stills with automatic engine fallback chain:
   BLENDER_EEVEE_NEXT -> BLENDER_EEVEE -> CYCLES (CPU safe) -> BLENDER_WORKBENCH.
5. Saves the stage checkpoint .blend.
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector

ENGINE_FALLBACK_CHAIN = ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES", "BLENDER_WORKBENCH")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Stage 04: QC test actions & multi-angle renders.")
    parser.add_argument("--input", required=True, help="Input Stage 03 .blend path.")
    parser.add_argument("--output", required=True, help="Output Stage 04 .blend checkpoint path.")
    parser.add_argument("--preview-dir", default="", help="Directory for multi-angle QC render PNGs.")
    parser.add_argument("--fps", type=int, default=30, help="Target scene FPS locked before keying (default: 30).")
    parser.add_argument("--res-x", type=int, default=768, help="Preview render width (default: 768).")
    parser.add_argument("--res-y", type=int, default=768, help="Preview render height (default: 768).")
    parser.add_argument("--samples", type=int, default=16, help="Render sample count for Cycles/Eevee (default: 16).")
    parser.add_argument("--skip-renders", action="store_true", help="Generate actions only without rendering QC PNGs.")
    return parser.parse_args(argv)


def _find_armature_and_meshes() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not arms:
        raise RuntimeError("No ARMATURE object found in Stage 03 blend.")
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    if not meshes:
        raise RuntimeError("No non-empty MESH objects found in Stage 03 blend.")
    return arms[0], meshes


def _resolve_semantic_bones(arm_obj: bpy.types.Object) -> tuple[str, dict[str, str]]:
    """Map canonical humanoid semantic joints onto Rigify controls or Mixamo deform bones."""
    pbs = arm_obj.pose.bones
    is_rigify = "upper_arm_fk.L" in pbs and "upper_arm_fk.R" in pbs

    if is_rigify:
        # Force Rigify limbs into pure FK mode so direct QC pose keys drive DEF-* reliably
        for ctrl_name in ("upper_arm_parent.L", "upper_arm_parent.R", "thigh_parent.L", "thigh_parent.R"):
            if ctrl_name in pbs and "IK_FK" in pbs[ctrl_name]:
                pbs[ctrl_name]["IK_FK"] = 1.0

        candidates = {
            "hips": ["torso", "hips", "DEF-spine"],
            "spine": ["spine_fk", "spine_fk.001", "DEF-spine.001"],
            "chest": ["chest", "spine_fk.002", "spine_fk.003", "DEF-spine.003"],
            "neck": ["neck", "DEF-spine.004"],
            "head": ["head", "DEF-spine.006"],
            "l_shoulder": ["shoulder.L", "DEF-shoulder.L"],
            "l_upper_arm": ["upper_arm_fk.L", "DEF-upper_arm.L"],
            "l_forearm": ["forearm_fk.L", "DEF-forearm.L"],
            "l_hand": ["hand_fk.L", "DEF-hand.L"],
            "r_shoulder": ["shoulder.R", "DEF-shoulder.R"],
            "r_upper_arm": ["upper_arm_fk.R", "DEF-upper_arm.R"],
            "r_forearm": ["forearm_fk.R", "DEF-forearm.R"],
            "r_hand": ["hand_fk.R", "DEF-hand.R"],
            "l_thigh": ["thigh_fk.L", "DEF-thigh.L"],
            "l_shin": ["shin_fk.L", "DEF-shin.L"],
            "l_foot": ["foot_fk.L", "DEF-foot.L"],
            "r_thigh": ["thigh_fk.R", "DEF-thigh.R"],
            "r_shin": ["shin_fk.R", "DEF-shin.R"],
            "r_foot": ["foot_fk.R", "DEF-foot.R"],
        }
        mode = "rigify_fk"
    else:
        candidates = {
            "hips": ["Hips", "mixamorig:Hips", "mixamorigHips", "pelvis", "DEF-spine"],
            "spine": ["Spine", "mixamorig:Spine", "mixamorigSpine", "Spine1", "DEF-spine.001"],
            "chest": ["Spine2", "Chest", "mixamorig:Spine2", "mixamorigSpine2", "DEF-spine.003"],
            "neck": ["Neck", "mixamorig:Neck", "mixamorigNeck", "DEF-spine.004"],
            "head": ["Head", "mixamorig:Head", "mixamorigHead", "DEF-spine.006"],
            "l_shoulder": ["LeftShoulder", "mixamorig:LeftShoulder", "shoulder.L"],
            "l_upper_arm": ["LeftArm", "mixamorig:LeftArm", "mixamorigLeftArm", "upper_arm.L"],
            "l_forearm": ["LeftForeArm", "mixamorig:LeftForeArm", "mixamorigLeftForeArm", "forearm.L"],
            "l_hand": ["LeftHand", "mixamorig:LeftHand", "mixamorigLeftHand", "hand.L"],
            "r_shoulder": ["RightShoulder", "mixamorig:RightShoulder", "shoulder.R"],
            "r_upper_arm": ["RightArm", "mixamorig:RightArm", "mixamorigRightArm", "upper_arm.R"],
            "r_forearm": ["RightForeArm", "mixamorig:RightForeArm", "mixamorigRightForeArm", "forearm.R"],
            "r_hand": ["RightHand", "mixamorig:RightHand", "mixamorigRightHand", "hand.R"],
            "l_thigh": ["LeftUpLeg", "mixamorig:LeftUpLeg", "mixamorigLeftUpLeg", "thigh.L"],
            "l_shin": ["LeftLeg", "mixamorig:LeftLeg", "mixamorigLeftLeg", "shin.L"],
            "l_foot": ["LeftFoot", "mixamorig:LeftFoot", "mixamorigLeftFoot", "foot.L"],
            "r_thigh": ["RightUpLeg", "mixamorig:RightUpLeg", "mixamorigRightUpLeg", "thigh.R"],
            "r_shin": ["RightLeg", "mixamorig:RightLeg", "mixamorigRightLeg", "shin.R"],
            "r_foot": ["RightFoot", "mixamorig:RightFoot", "mixamorigRightFoot", "foot.R"],
        }
        mode = "mixamo_deform"

    resolved: dict[str, str] = {}
    for sem_key, names in candidates.items():
        for name in names:
            if name in pbs:
                resolved[sem_key] = name
                break
    return mode, resolved


def _iter_action_fcurves(action: bpy.types.Action):
    """Yield FCurves across Blender 3.x/4.x (action.fcurves) and Blender 4.4+/5.x (layers)."""
    if hasattr(action, "fcurves") and action.fcurves is not None:
        for fc in action.fcurves:
            yield fc
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", []):
                for cbag in getattr(strip, "channelbags", []):
                    for fc in getattr(cbag, "fcurves", []):
                        yield fc


def _clamp_action_fcurves(action: bpy.types.Action, linear: bool = False) -> int:
    """Apply clean clamped handles on every keyframe so interpolation never overshoots."""
    count = 0
    for fc in _iter_action_fcurves(action):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR" if linear else "BEZIER"
            if not linear:
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
            count += 1
        fc.update()
    return count


def _ensure_action_slot(arm_obj: bpy.types.Object, action: bpy.types.Action) -> None:
    """Attach Blender 5.x action slot cleanly when present."""
    if hasattr(action, "slots") and len(action.slots) == 0:
        try:
            slot = action.slots.new(id_type="OBJECT", name=arm_obj.name)
            arm_obj.animation_data.action_slot = slot
        except Exception:
            pass


def _push_nla_track(arm_obj: bpy.types.Object, action: bpy.types.Action, start_frame: int) -> None:
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = action.name
    strip = track.strips.new(action.name, start_frame, action)
    strip.name = action.name
    strip.frame_start = float(start_frame)
    strip.frame_end = float(max(start_frame + 1, int(round(action.frame_range[1]))))
    action.use_fake_user = True


def _character_height(mesh_objs: list[bpy.types.Object]) -> tuple[float, Vector]:
    zs: list[float] = []
    for obj in mesh_objs:
        mw = obj.matrix_world
        for v in obj.data.vertices:
            zs.append((mw @ v.co).z)
    min_z, max_z = min(zs), max(zs)
    height = max(max_z - min_z, 0.5)
    center = Vector((0.0, 0.0, min_z + 0.52 * height))
    return height, center


def generate_qc_actions(arm_obj: bpy.types.Object, bone_map: dict[str, str], fps: int, char_height: float) -> dict[str, tuple[int, int]]:
    """Create canonical QC actions (T_Pose, Idle, SwordGuard, HighSlash) at locked FPS."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()

    # Clear existing actions/NLA tracks cleanly so Stage 04 is idempotent
    for track in list(arm_obj.animation_data.nla_tracks):
        arm_obj.animation_data.nla_tracks.remove(track)
    arm_obj.animation_data.action = None

    pbs = arm_obj.pose.bones
    for pb in pbs:
        pb.rotation_mode = "XYZ"

    def _effective_parent_world_delta(pb: bpy.types.PoseBone) -> Matrix:
        """Compute current armature-space rotation delta inherited from pb's parent."""
        if pb.parent is None or not pb.bone.use_inherit_rotation:
            return Matrix.Identity(3)
        bpy.context.view_layer.update()
        p_pose3 = pb.parent.matrix.to_3x3()
        p_rest3 = pb.parent.bone.matrix_local.to_3x3()
        return p_pose3 @ p_rest3.inverted()

    # Helper applying a world/character-space delta rotation cleanly in bone rest space
    def set_world_rot(sem_key: str, rx_deg: float = 0.0, ry_deg: float = 0.0, rz_deg: float = 0.0) -> None:
        bname = bone_map.get(sem_key)
        if not bname or bname not in pbs:
            return
        pb = pbs[bname]
        rest3 = pb.bone.matrix_local.to_3x3()
        r_world = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
        r_local = rest3.inverted() @ r_world @ rest3
        pb.rotation_euler = r_local.to_euler("XYZ")

    def align_bone_to_world_dir(sem_key: str, target_dir: Vector, twist_deg: float = 0.0) -> None:
        """Rotate bone so its rest direction aligns cleanly with target_dir in character space."""
        bname = bone_map.get(sem_key)
        if not bname or bname not in pbs:
            return
        pb = pbs[bname]
        v_rest = pb.bone.tail_local - pb.bone.head_local
        if v_rest.length < 1e-6 or target_dir.length < 1e-6:
            return
        q = v_rest.normalized().rotation_difference(target_dir.normalized())
        w_target = Matrix.Rotation(math.radians(twist_deg), 3, target_dir.normalized()) @ q.to_matrix()
        w_parent = _effective_parent_world_delta(pb)
        w_rel = w_parent.inverted() @ w_target
        rest3 = pb.bone.matrix_local.to_3x3()
        r_local = rest3.inverted() @ w_rel @ rest3
        pb.rotation_euler = r_local.to_euler("XYZ")
        bpy.context.view_layer.update()

    def set_hips_offset(dx: float = 0.0, dy: float = 0.0, dz: float = 0.0) -> None:
        bname = bone_map.get("hips")
        if not bname or bname not in pbs:
            return
        pb = pbs[bname]
        rest3 = pb.bone.matrix_local.to_3x3()
        pb.location = rest3.inverted() @ Vector((dx, dy, dz))

    def clear_pose() -> None:
        for pb in pbs:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def key_pose_bones(frame: int) -> None:
        keyed_names = set(bone_map.values())
        for bname in keyed_names:
            if bname not in pbs:
                continue
            pb = pbs[bname]
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if bname == bone_map.get("hips"):
                pb.keyframe_insert(data_path="location", frame=frame)

    def f_at(sec: float) -> int:
        return max(1, int(round(1 + sec * fps)))

    # Canonical poses
    def pose_t_pose() -> None:
        align_bone_to_world_dir("l_upper_arm", Vector((1.0, 0.0, 0.0)))
        align_bone_to_world_dir("l_forearm", Vector((1.0, 0.0, 0.0)))
        align_bone_to_world_dir("l_hand", Vector((1.0, 0.0, 0.0)))
        align_bone_to_world_dir("r_upper_arm", Vector((-1.0, 0.0, 0.0)))
        align_bone_to_world_dir("r_forearm", Vector((-1.0, 0.0, 0.0)))
        align_bone_to_world_dir("r_hand", Vector((-1.0, 0.0, 0.0)))

    def pose_idle(phase: float) -> None:
        breath = math.sin(phase * math.tau)
        set_hips_offset(0.0, 0.0, breath * 0.012 * char_height)
        set_world_rot("chest", rx_deg=breath * 2.2, rz_deg=math.sin(phase * math.tau) * 1.5)
        set_world_rot("head", rx_deg=-breath * 1.8)
        align_bone_to_world_dir("l_upper_arm", Vector((0.36, -0.08, -0.92 + breath * 0.03)))
        align_bone_to_world_dir("l_forearm", Vector((0.20, -0.22, -0.95)))
        align_bone_to_world_dir("r_upper_arm", Vector((-0.36, -0.08, -0.92 - breath * 0.03)))
        align_bone_to_world_dir("r_forearm", Vector((-0.20, -0.22, -0.95)))
        set_world_rot("l_thigh", rx_deg=2.0, ry_deg=3.0)
        set_world_rot("r_thigh", rx_deg=-2.0, ry_deg=-3.0)

    def pose_sword_guard(phase: float) -> None:
        bob = math.sin(phase * math.tau)
        set_hips_offset(0.0, 0.02 * char_height, (-0.055 + bob * 0.01) * char_height)
        set_world_rot("hips", rx_deg=6.0, rz_deg=-18.0)
        set_world_rot("spine", rx_deg=5.0, rz_deg=8.0)
        set_world_rot("chest", rx_deg=6.0 + bob * 1.5, rz_deg=14.0)
        set_world_rot("head", rx_deg=-8.0, rz_deg=-8.0)
        # Right sword arm extended forward/up in classic two-handed / guard readiness
        align_bone_to_world_dir("r_upper_arm", Vector((-0.35, -0.78, -0.22)))
        align_bone_to_world_dir("r_forearm", Vector((0.18, -0.82, 0.54)))
        align_bone_to_world_dir("r_hand", Vector((0.12, -0.86, 0.50)))
        # Left off-hand raised defensively near hilt/chest
        align_bone_to_world_dir("l_upper_arm", Vector((0.46, -0.68, -0.36)))
        align_bone_to_world_dir("l_forearm", Vector((-0.24, -0.85, 0.45)))
        # Athletic combat stance legs
        set_world_rot("l_thigh", rx_deg=24.0, ry_deg=8.0, rz_deg=10.0)
        set_world_rot("l_shin", rx_deg=-42.0)
        set_world_rot("l_foot", rx_deg=18.0)
        set_world_rot("r_thigh", rx_deg=-18.0, ry_deg=-8.0, rz_deg=-12.0)
        set_world_rot("r_shin", rx_deg=-26.0)
        set_world_rot("r_foot", rx_deg=18.0)

    def pose_high_slash(stage: str) -> None:
        if stage == "windup":
            set_hips_offset(0.0, 0.04 * char_height, -0.04 * char_height)
            set_world_rot("hips", rx_deg=-6.0, rz_deg=-26.0)
            set_world_rot("chest", rx_deg=-14.0, rz_deg=-24.0)
            set_world_rot("head", rx_deg=10.0, rz_deg=22.0)
            # Overhead coiled backswing
            align_bone_to_world_dir("r_upper_arm", Vector((-0.42, 0.18, 0.88)))
            align_bone_to_world_dir("r_forearm", Vector((-0.18, 0.45, 0.87)))
            align_bone_to_world_dir("l_upper_arm", Vector((0.55, -0.45, 0.68)))
            align_bone_to_world_dir("l_forearm", Vector((0.15, -0.58, 0.80)))
            set_world_rot("l_thigh", rx_deg=16.0, ry_deg=6.0)
            set_world_rot("l_shin", rx_deg=-30.0)
            set_world_rot("r_thigh", rx_deg=-18.0, ry_deg=-6.0)
            set_world_rot("r_shin", rx_deg=-22.0)
        elif stage == "impact":
            set_hips_offset(0.0, -0.08 * char_height, -0.075 * char_height)
            set_world_rot("hips", rx_deg=12.0, rz_deg=24.0)
            set_world_rot("chest", rx_deg=18.0, rz_deg=30.0)
            set_world_rot("head", rx_deg=-14.0, rz_deg=-22.0)
            # Diagonal cleaving slash across body
            align_bone_to_world_dir("r_upper_arm", Vector((0.15, -0.92, -0.35)))
            align_bone_to_world_dir("r_forearm", Vector((0.35, -0.88, -0.32)))
            align_bone_to_world_dir("l_upper_arm", Vector((0.76, 0.28, -0.56)))
            align_bone_to_world_dir("l_forearm", Vector((0.82, 0.36, -0.42)))
            set_world_rot("l_thigh", rx_deg=34.0, ry_deg=10.0)
            set_world_rot("l_shin", rx_deg=-52.0)
            set_world_rot("l_foot", rx_deg=18.0)
            set_world_rot("r_thigh", rx_deg=-24.0, ry_deg=-10.0)
            set_world_rot("r_shin", rx_deg=-22.0)
        else:
            pose_sword_guard(0.0)

    specs = [
        (
            "T_Pose",
            True,
            [(1, pose_t_pose), (max(2, f_at(0.5)), pose_t_pose)],
        ),
        (
            "Idle",
            False,
            [
                (1, lambda: pose_idle(0.0)),
                (f_at(0.5), lambda: pose_idle(0.25)),
                (f_at(1.0), lambda: pose_idle(0.5)),
                (f_at(1.5), lambda: pose_idle(0.75)),
                (f_at(2.0), lambda: pose_idle(1.0)),
            ],
        ),
        (
            "SwordGuard",
            False,
            [
                (1, lambda: pose_sword_guard(0.0)),
                (f_at(0.4), lambda: pose_sword_guard(0.25)),
                (f_at(0.8), lambda: pose_sword_guard(0.5)),
                (f_at(1.2), lambda: pose_sword_guard(0.75)),
                (f_at(1.6), lambda: pose_sword_guard(1.0)),
            ],
        ),
        (
            "HighSlash",
            False,
            [
                (1, lambda: pose_high_slash("guard")),
                (f_at(0.35), lambda: pose_high_slash("windup")),
                (f_at(0.65), lambda: pose_high_slash("impact")),
                (f_at(1.1), lambda: pose_high_slash("impact")),
                (f_at(1.5), lambda: pose_high_slash("guard")),
            ],
        ),
    ]

    ranges: dict[str, tuple[int, int]] = {}
    for act_name, is_linear, keyframes in specs:
        # Remove existing identically named action if present
        old = bpy.data.actions.get(act_name)
        if old is not None:
            bpy.data.actions.remove(old)

        act = bpy.data.actions.new(name=act_name)
        arm_obj.animation_data.action = act
        _ensure_action_slot(arm_obj, act)

        deduped_frames: list[tuple[int, object]] = []
        seen_f: set[int] = set()
        for fr, fn in keyframes:
            if fr in seen_f:
                fr = max(seen_f) + 1
            seen_f.add(fr)
            deduped_frames.append((fr, fn))

        for fr, fn in deduped_frames:
            clear_pose()
            fn()
            key_pose_bones(fr)

        _clamp_action_fcurves(act, linear=is_linear)
        start_f = deduped_frames[0][0]
        end_f = deduped_frames[-1][0]
        ranges[act_name] = (start_f, end_f)

        arm_obj.animation_data.action = None
        _push_nla_track(arm_obj, act, start_f)

    # Restore clean first action on scene bounds
    max_end = max(end for _, end in ranges.values())
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = max_end
    bpy.context.scene.frame_set(1)
    return ranges


def _setup_qc_studio(target_center: Vector, height: float) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Create temporary 3-point lighting, dark neutral backdrop, and aiming camera."""
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("QC_World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.055, 0.075, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    aim_empty = bpy.data.objects.new("QC_Target", None)
    aim_empty.location = target_center
    scene.collection.objects.link(aim_empty)

    def add_area_light(name: str, loc: tuple[float, float, float], energy: float, size: float, color: tuple[float, float, float]) -> None:
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = Vector(loc)
        direction = target_center - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lobj)

    add_area_light("QC_KeyLight", (2.2 * height, -2.5 * height, 1.65 * height), energy=260.0 * height, size=1.4, color=(1.0, 0.97, 0.92))
    add_area_light("QC_FillLight", (-2.4 * height, -1.8 * height, 1.0 * height), energy=110.0 * height, size=2.0, color=(0.75, 0.86, 1.0))
    add_area_light("QC_RimLight", (0.2 * height, 2.6 * height, 1.55 * height), energy=220.0 * height, size=1.2, color=(0.68, 0.85, 1.0))

    cam_data = bpy.data.cameras.new("QC_Camera")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("QC_Camera", cam_data)
    scene.collection.objects.link(cam_obj)
    track = cam_obj.constraints.new(type="TRACK_TO")
    track.target = aim_empty
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"
    scene.camera = cam_obj
    return cam_obj, aim_empty


def _configure_render_engine(engine_id: str, res_x: int, res_y: int, samples: int) -> bool:
    scene = bpy.context.scene
    avail = {item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    if engine_id not in avail:
        return False
    try:
        scene.render.engine = engine_id
    except Exception:
        return False

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    if engine_id in {"BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"}:
        if hasattr(scene, "eevee"):
            if hasattr(scene.eevee, "taa_render_samples"):
                scene.eevee.taa_render_samples = samples
    elif engine_id == "CYCLES":
        scene.cycles.device = "CPU"
        scene.cycles.samples = samples
        if hasattr(scene.cycles, "use_denoising"):
            scene.cycles.use_denoising = False
    elif engine_id == "BLENDER_WORKBENCH":
        if hasattr(scene.display, "shading"):
            scene.display.shading.light = "STUDIO"
            scene.display.shading.color_type = "TEXTURE"
    return True


def render_qc_previews(
    arm_obj: bpy.types.Object,
    action_ranges: dict[str, tuple[int, int]],
    preview_dir: Path,
    target_center: Vector,
    char_height: float,
    res_x: int,
    res_y: int,
    samples: int,
    fps: int,
) -> dict[str, object]:
    """Render multi-angle QC preview stills with automatic render engine fallback."""
    preview_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    cam_obj, aim_empty = _setup_qc_studio(target_center, char_height)

    # Muted NLA soloing helper for clean per-action pose evaluation
    tracks = {t.name: t for t in arm_obj.animation_data.nla_tracks}
    for t in tracks.values():
        t.mute = True

    def f_at(sec: float) -> int:
        return max(1, int(round(1 + sec * fps)))

    shots = [
        ("T_Pose", 1, "T_Pose_front3q.png", Vector((1.15 * char_height, -1.95 * char_height, target_center.z + 0.10 * char_height)), target_center),
        ("T_Pose", 1, "T_Pose_shoulder_detail.png", Vector((0.85 * char_height, -1.15 * char_height, target_center.z + 0.42 * char_height)), Vector((0.0, 0.0, target_center.z + 0.30 * char_height))),
        ("SwordGuard", f_at(0.4), "SwordGuard_front3q.png", Vector((1.25 * char_height, -1.90 * char_height, target_center.z + 0.08 * char_height)), target_center),
        ("HighSlash", f_at(0.65), "HighSlash_side.png", Vector((2.15 * char_height, -0.35 * char_height, target_center.z + 0.12 * char_height)), target_center),
    ]

    rendered_files: list[str] = []
    chosen_engine: str | None = None

    for action_name, frame, filename, cam_loc, aim_pos in shots:
        if action_name not in tracks:
            continue
        for t in tracks.values():
            t.mute = True
        tracks[action_name].mute = False
        scene.frame_set(min(frame, action_ranges[action_name][1]))
        aim_empty.location = aim_pos
        cam_obj.location = cam_loc
        bpy.context.view_layer.update()

        out_png = preview_dir / filename
        scene.render.filepath = str(out_png)

        if chosen_engine is None:
            for candidate in ENGINE_FALLBACK_CHAIN:
                if not _configure_render_engine(candidate, res_x=res_x, res_y=res_y, samples=samples):
                    continue
                try:
                    bpy.ops.render.render(write_still=True)
                    chosen_engine = candidate
                    rendered_files.append(str(out_png))
                    print(f"[STAGE04][RENDER] Confirmed headless engine '{chosen_engine}' -> {out_png}")
                    break
                except Exception as exc:
                    print(f"[STAGE04][WARN] Engine '{candidate}' failed headless render ({exc}); trying fallback...")
            if chosen_engine is None:
                raise RuntimeError(f"All render engines in fallback chain failed: {ENGINE_FALLBACK_CHAIN}")
        else:
            bpy.ops.render.render(write_still=True)
            rendered_files.append(str(out_png))

    for t in tracks.values():
        t.mute = False

    return {"engine": chosen_engine, "rendered_count": len(rendered_files), "files": rendered_files}


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()

    if not input_path.is_file():
        raise FileNotFoundError(f"Stage 03 blend file not found: {input_path}")

    bpy.ops.wm.open_mainfile(filepath=str(input_path))

    # CRITICAL: Configure FPS & fps_base strictly BEFORE inserting any keyframes
    scene = bpy.context.scene
    scene.render.fps = args.fps
    scene.render.fps_base = 1.0

    arm_obj, mesh_objs = _find_armature_and_meshes()
    rig_mode, bone_map = _resolve_semantic_bones(arm_obj)
    char_height, target_center = _character_height(mesh_objs)
    action_ranges = generate_qc_actions(arm_obj, bone_map, fps=args.fps, char_height=char_height)

    render_info: dict[str, object] = {"skipped": True}
    if not args.skip_renders:
        preview_dir = Path(args.preview_dir).resolve() if args.preview_dir else (output_path.parent / "qc_previews")
        render_info = render_qc_previews(
            arm_obj=arm_obj,
            action_ranges=action_ranges,
            preview_dir=preview_dir,
            target_center=target_center,
            char_height=char_height,
            res_x=args.res_x,
            res_y=args.res_y,
            samples=args.samples,
            fps=args.fps,
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output_path))
    print(f"[STAGE04] FPS locked: {scene.render.fps} / base {scene.render.fps_base}")
    print(f"[STAGE04] Rig mode: {rig_mode} | Actions: {action_ranges}")
    print(f"[STAGE04] QC renders: {render_info}")
    print(f"[STAGE04] Saved checkpoint -> {output_path}")


if __name__ == "__main__":
    main()
