"""Shared headless Blender (bpy) PBR + Beveled Rigging Helpers for Option B/C.

Compatible with Blender 4.x and Blender 5.x.
Coordinate convention:
  - Blender: Z-up, character faces -Y
  - glTF export (export_yup=True): Three.js Y-up, character faces +Z
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Sequence

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
TEX_DIR = ROOT / "public" / "assets" / "textures"
MODELS_DIR = ROOT / "public" / "assets" / "models"
SOURCES_DIR = ROOT / "blender_factory" / "sources"


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30


def _load_image(path: Path, colorspace: str) -> bpy.types.Image | None:
    if not path.exists():
        return None
    img = bpy.data.images.load(str(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    try:
        img.pack()
    except Exception:
        pass
    return img


def make_pbr_material(
    name: str,
    base_color: tuple[float, float, float, float] = (0.5, 0.5, 0.5, 1.0),
    texture_folder: str | None = None,
    metallic: float = 0.0,
    roughness: float = 0.5,
    specular_ior: float = 0.5,
    emission_color: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
    uv_scale: float = 1.0,
    normal_strength: float = 0.85,
    alpha: float = 1.0,
    tint_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (260, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular_ior
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha

    if emission_color is not None and emission_strength > 0.0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission_color
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength

    if texture_folder:
        folder = TEX_DIR / texture_folder
        if folder.exists():
            tc = nt.nodes.new("ShaderNodeTexCoord")
            tc.location = (-780, 0)
            mapping = nt.nodes.new("ShaderNodeMapping")
            mapping.location = (-580, 0)
            mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
            nt.links.new(tc.outputs["UV"], mapping.inputs["Vector"])

            bc_img = _load_image(folder / "basecolor.jpg", "sRGB")
            if bc_img:
                tex = nt.nodes.new("ShaderNodeTexImage")
                tex.location = (-300, 260)
                tex.image = bc_img
                nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
                if tint_strength > 0.0:
                    mix = nt.nodes.new("ShaderNodeMix")
                    mix.data_type = "RGBA"
                    mix.blend_type = "MULTIPLY"
                    mix.location = (-10, 260)
                    mix.inputs["Factor"].default_value = tint_strength
                    mix.inputs["B"].default_value = base_color
                    nt.links.new(tex.outputs["Color"], mix.inputs["A"])
                    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
                else:
                    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

            rg_img = _load_image(folder / "roughness.jpg", "Non-Color")
            if rg_img:
                tex_r = nt.nodes.new("ShaderNodeTexImage")
                tex_r.location = (-300, 0)
                tex_r.image = rg_img
                nt.links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
                nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

            nm_img = _load_image(folder / "normal.jpg", "Non-Color")
            if nm_img:
                tex_n = nt.nodes.new("ShaderNodeTexImage")
                tex_n.location = (-300, -280)
                tex_n.image = nm_img
                nt.links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
                nmap = nt.nodes.new("ShaderNodeNormalMap")
                nmap.location = (0, -280)
                nmap.inputs["Strength"].default_value = normal_strength
                nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
                nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_face_material(name: str, atlas_filename: str | None = None) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    bsdf.inputs["Roughness"].default_value = 0.35
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.15
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Leave a tiny fallback atlas bound if present so glTF exports clean UVs + material slot
    if atlas_filename:
        atlas_path = ROOT / "public" / "assets" / "faces" / atlas_filename
        if atlas_path.exists():
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.location = (-160, 80)
            tex.image = _load_image(atlas_path, "sRGB")
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs["Alpha"].default_value = 0.0

    # Blender 4.x compatibility (removed in 4.3+, handled safely)
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "BLEND"
        except Exception:
            pass
    return mat


def set_smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.update()


def apply_bevel(obj: bpy.types.Object, width: float = 0.03, segments: int = 2) -> None:
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30.0)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def box_uv_unwrap(obj: bpy.types.Object, scale: float = 1.0) -> None:
    """Deterministic cubic box UV projection via bmesh (zero headless context failures)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co * scale
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x + 0.5, co.y + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y + 0.5, co.z + 0.5)
            else:
                loop[uv_layer].uv = (co.x + 0.5, co.z + 0.5)
    bm.to_mesh(me)
    bm.free()
    me.update()


def link_obj(obj: bpy.types.Object, collection: bpy.types.Collection | None = None) -> bpy.types.Object:
    col = collection or bpy.context.scene.collection
    if obj.name not in col.objects:
        col.objects.link(obj)
    return obj


def create_beveled_box(
    name: str,
    size: tuple[float, float, float],
    location: tuple[float, float, float],
    material: bpy.types.Material,
    bevel_width: float = 0.032,
    segments: int = 2,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 1.6,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = location
    obj.rotation_euler = rotation
    link_obj(obj)
    apply_bevel(obj, width=bevel_width, segments=segments)
    box_uv_unwrap(obj, scale=uv_scale)
    set_smooth(obj)
    obj.data.materials.append(material)
    return obj


def create_beveled_cylinder(
    name: str,
    radius1: float,
    radius2: float,
    depth: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
    vertices: int = 20,
    bevel_width: float = 0.015,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 1.5,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
    )
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = location
    obj.rotation_euler = rotation
    link_obj(obj)
    if bevel_width > 0.0:
        apply_bevel(obj, width=bevel_width, segments=2)
    box_uv_unwrap(obj, scale=uv_scale)
    set_smooth(obj)
    obj.data.materials.append(material)
    return obj


def create_rounded_roblox_head(
    name: str,
    radius: float,
    height: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
) -> bpy.types.Object:
    """Signature upgraded Roblox-anime rounded cylinder head with generous top/bottom bevels."""
    return create_beveled_cylinder(
        name=name,
        radius1=radius,
        radius2=radius,
        depth=height,
        location=location,
        material=material,
        vertices=28,
        bevel_width=radius * 0.24,
        uv_scale=1.2,
    )


def create_curved_face_plate(
    name: str,
    radius: float,
    width_angle: float,
    height: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
    segs_x: int = 12,
) -> bpy.types.Object:
    """Curved UV-mapped front face plate hugging the rounded head facing Blender -Y."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    half_h = height * 0.5
    cols = []
    for i in range(segs_x + 1):
        u = i / segs_x
        ang = (u - 0.5) * width_angle  # -half..+half around -Y
        x = math.sin(ang) * radius
        y = -math.cos(ang) * radius
        v_bot = bm.verts.new((x, y, -half_h))
        v_top = bm.verts.new((x, y, half_h))
        cols.append((v_bot, v_top, u))

    for i in range(segs_x):
        vb0, vt0, u0 = cols[i]
        vb1, vt1, u1 = cols[i + 1]
        f = bm.faces.new((vb0, vb1, vt1, vt0))
        f.loops[0][uv_layer].uv = (u0, 0.0)
        f.loops[1][uv_layer].uv = (u1, 0.0)
        f.loops[2][uv_layer].uv = (u1, 1.0)
        f.loops[3][uv_layer].uv = (u0, 1.0)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = location
    link_obj(obj)
    set_smooth(obj)
    obj.data.materials.append(material)
    return obj


def create_hair_spike(
    name: str,
    length: float,
    base_width: float,
    base_thick: float,
    location: tuple[float, float, float],
    rotation: tuple[float, float, float],
    material: bpy.types.Material,
    bend: float = 0.22,
) -> bpy.types.Object:
    """Sculpted tapered curved 3D anime hair lock with diamond-beveled cross-section."""
    bm = bmesh.new()
    rings = 5
    segs = 6
    ring_verts = []
    for r in range(rings):
        t = r / (rings - 1)
        # Taper softly in middle then pinch into crisp anime tip
        scale = (1.0 - t * t) ** 0.72 if t < 0.99 else 0.04
        y_bend = math.sin(t * math.pi * 0.85) * bend * length
        z_pos = t * length
        rv = []
        for s in range(segs):
            ang = s * math.tau / segs
            rx = math.cos(ang) * base_width * scale
            ry = math.sin(ang) * base_thick * scale + y_bend
            rv.append(bm.verts.new((rx, ry, z_pos)))
        ring_verts.append(rv)

    for r in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((
                ring_verts[r][s],
                ring_verts[r][sn],
                ring_verts[r + 1][sn],
                ring_verts[r + 1][s],
            ))
    bm.faces.new(reversed(ring_verts[0]))
    bm.faces.new(ring_verts[-1])

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = location
    obj.rotation_euler = rotation
    link_obj(obj)
    box_uv_unwrap(obj, scale=2.0)
    set_smooth(obj)
    obj.data.materials.append(material)
    return obj


def create_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    location: tuple[float, float, float],
    material: bpy.types.Material,
    major_seg: int = 36,
    minor_seg: int = 12,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        u = i * math.tau / major_seg
        cu, su = math.cos(u), math.sin(u)
        ring = []
        for j in range(minor_seg):
            v = j * math.tau / minor_seg
            cv, sv = math.cos(v), math.sin(v)
            rr = major_radius + minor_radius * cv
            ring.append(bm.verts.new((rr * cu, rr * su, minor_radius * sv)))
        rings.append(ring)
    for i in range(major_seg):
        inext = (i + 1) % major_seg
        for j in range(minor_seg):
            jnext = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = location
    obj.rotation_euler = rotation
    link_obj(obj)
    box_uv_unwrap(obj, scale=1.0)
    set_smooth(obj)
    obj.data.materials.append(material)
    return obj


def create_mixamo_armature(
    name: str = "Armature",
    scale: float = 1.0,
) -> bpy.types.Object:
    """Create a clean Mixamo-compatible humanoid skeleton facing Blender -Y."""
    s = scale
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    link_obj(arm_obj)

    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(bname: str, head: tuple[float, float, float], tail: tuple[float, float, float], parent: str | None = None):
        b = eb.new(bname)
        b.head = Vector(head) * s
        b.tail = Vector(tail) * s
        if parent:
            b.parent = eb[parent]
        return b

    # Core spine
    add_bone("Hips", (0.0, 0.0, 0.88), (0.0, 0.0, 1.04))
    add_bone("Spine", (0.0, 0.0, 1.04), (0.0, 0.0, 1.26), "Hips")
    add_bone("Chest", (0.0, 0.0, 1.26), (0.0, 0.0, 1.50), "Spine")
    add_bone("Neck", (0.0, 0.0, 1.50), (0.0, 0.0, 1.58), "Chest")
    add_bone("Head", (0.0, 0.0, 1.58), (0.0, 0.0, 1.98), "Neck")

    # Left arm (+X side when facing -Y)
    add_bone("LeftShoulder", (0.12, 0.0, 1.44), (0.31, 0.0, 1.44), "Chest")
    add_bone("LeftArm", (0.31, 0.0, 1.44), (0.36, 0.0, 1.15), "LeftShoulder")
    add_bone("LeftForeArm", (0.36, 0.0, 1.15), (0.36, 0.0, 0.88), "LeftArm")
    add_bone("LeftHand", (0.36, 0.0, 0.88), (0.36, 0.0, 0.74), "LeftForeArm")

    # Right arm (-X side when facing -Y)
    add_bone("RightShoulder", (-0.12, 0.0, 1.44), (-0.31, 0.0, 1.44), "Chest")
    add_bone("RightArm", (-0.31, 0.0, 1.44), (-0.36, 0.0, 1.15), "RightShoulder")
    add_bone("RightForeArm", (-0.36, 0.0, 1.15), (-0.36, 0.0, 0.88), "RightArm")
    add_bone("RightHand", (-0.36, 0.0, 0.88), (-0.36, 0.0, 0.74), "RightForeArm")

    # Legs
    add_bone("LeftUpLeg", (0.14, 0.0, 0.88), (0.14, 0.0, 0.46), "Hips")
    add_bone("LeftLeg", (0.14, 0.0, 0.46), (0.14, 0.0, 0.12), "LeftUpLeg")
    add_bone("LeftFoot", (0.14, 0.0, 0.12), (0.14, -0.18, 0.02), "LeftLeg")

    add_bone("RightUpLeg", (-0.14, 0.0, 0.88), (-0.14, 0.0, 0.46), "Hips")
    add_bone("RightLeg", (-0.14, 0.0, 0.46), (-0.14, 0.0, 0.12), "RightUpLeg")
    add_bone("RightFoot", (-0.14, 0.0, 0.12), (-0.14, -0.18, 0.02), "RightLeg")

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.select_set(False)
    return arm_obj


def bind_mesh_to_bone(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object, bone_name: str) -> None:
    """Assign 100% weight of mesh_obj vertices to a single bone in arm_obj (crisp stylized Roblox rigging)."""
    vg = mesh_obj.vertex_groups.get(bone_name) or mesh_obj.vertex_groups.new(name=bone_name)
    all_idx = [v.index for v in mesh_obj.data.vertices]
    if all_idx:
        vg.add(all_idx, 1.0, "REPLACE")
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def _push_action(arm_obj: bpy.types.Object, action: bpy.types.Action) -> None:
    """Safely push an action onto its own NLA track (Blender 4.x & 5.x compatible)."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = action.name
    strip = track.strips.new(action.name, int(action.frame_range[0]), action)
    strip.name = action.name
    strip.frame_start = 1
    action.use_fake_user = True
    # Leave Idle as active or clear active so NLA tracks export cleanly
    arm_obj.animation_data.action = None


def bake_reusable_actions(arm_obj: bpy.types.Object, scale: float = 1.0, hands_in_pockets: bool = False) -> None:
    """Bake 8 reusable Mixamo-compatible animation actions directly onto the armature."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    pbs = arm_obj.pose.bones
    for pb in pbs:
        pb.rotation_mode = "XYZ"

    def clear_pose() -> None:
        for pb in pbs:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def key_all(frame: int) -> None:
        for pb in pbs:
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=frame)

    def set_rot(bone: str, rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> None:
        if bone in pbs:
            pbs[bone].rotation_euler = (rx, ry, rz)

    def make_act(name: str, frames: list[tuple[int, callable]]) -> None:
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data.action = act
        # Blender 5.x action slot safety
        if hasattr(act, "slots") and len(act.slots) == 0:
            try:
                slot = act.slots.new(id_type="OBJECT", name=arm_obj.name)
                arm_obj.animation_data.action_slot = slot
            except Exception:
                pass
        for fr, fn in frames:
            clear_pose()
            fn()
            key_all(fr)
        _push_action(arm_obj, act)

    # 1. Idle (subtle breathing + optional hands-in-pockets cool stance)
    def idle_fn(t: float) -> None:
        b = math.sin(t * math.tau)
        pbs["Hips"].location = (0.0, 0.0, b * 0.018 * scale)
        set_rot("Chest", rx=b * 0.03, rz=math.sin(t * math.tau) * 0.02)
        set_rot("Head", rx=-b * 0.025, rz=0.04 * math.sin(t * math.tau))
        if hands_in_pockets:
            set_rot("LeftArm", rx=0.14, ry=-0.12, rz=-0.18)
            set_rot("LeftForeArm", rx=-0.38, rz=0.15)
            set_rot("RightArm", rx=0.14, ry=0.12, rz=0.18)
            set_rot("RightForeArm", rx=-0.38, rz=-0.15)
        else:
            set_rot("LeftArm", rx=0.05 + b * 0.02, rz=-0.08)
            set_rot("RightArm", rx=0.05 - b * 0.02, rz=0.08)

    make_act("Idle", [(1, lambda: idle_fn(0.0)), (16, lambda: idle_fn(0.25)), (31, lambda: idle_fn(0.5)), (46, lambda: idle_fn(0.75)), (61, lambda: idle_fn(1.0))])

    # 2. CasualWalk (confident unbothered anime stride)
    def walk_fn(t: float) -> None:
        s = math.sin(t * math.tau)
        c = math.cos(t * math.tau)
        pbs["Hips"].location = (0.0, 0.0, abs(s) * 0.045 * scale)
        set_rot("Chest", rx=0.05, rz=-s * 0.09)
        set_rot("Head", rx=-0.03, rz=s * 0.05)
        set_rot("LeftUpLeg", rx=s * 0.42)
        set_rot("RightUpLeg", rx=-s * 0.42)
        set_rot("LeftLeg", rx=-max(0.0, -c) * 0.46 - 0.06)
        set_rot("RightLeg", rx=-max(0.0, c) * 0.46 - 0.06)
        if hands_in_pockets:
            set_rot("LeftArm", rx=0.16, rz=-0.16)
            set_rot("LeftForeArm", rx=-0.42, rz=0.14)
            set_rot("RightArm", rx=0.16, rz=0.16)
            set_rot("RightForeArm", rx=-0.42, rz=-0.14)
        else:
            set_rot("LeftArm", rx=-s * 0.34, rz=-0.08)
            set_rot("RightArm", rx=s * 0.34, rz=0.08)
            set_rot("LeftForeArm", rx=0.18 + max(0.0, -s) * 0.18)
            set_rot("RightForeArm", rx=0.18 + max(0.0, s) * 0.18)

    make_act("CasualWalk", [(1, lambda: walk_fn(0.0)), (10, lambda: walk_fn(0.25)), (19, lambda: walk_fn(0.5)), (28, lambda: walk_fn(0.75)), (37, lambda: walk_fn(1.0))])

    # 3. Sprint
    def sprint_fn(t: float) -> None:
        s = math.sin(t * math.tau)
        c = math.cos(t * math.tau)
        pbs["Hips"].location = (0.0, 0.0, abs(s) * 0.11 * scale)
        set_rot("Chest", rx=0.34, rz=-s * 0.18)
        set_rot("Head", rx=-0.26)
        set_rot("LeftUpLeg", rx=s * 0.78)
        set_rot("RightUpLeg", rx=-s * 0.78)
        set_rot("LeftLeg", rx=-max(0.0, -c) * 0.92 - 0.18)
        set_rot("RightLeg", rx=-max(0.0, c) * 0.92 - 0.18)
        set_rot("LeftArm", rx=-s * 0.72, rz=-0.14)
        set_rot("RightArm", rx=s * 0.72, rz=0.14)
        set_rot("LeftForeArm", rx=0.95)
        set_rot("RightForeArm", rx=0.95)

    make_act("Sprint", [(1, lambda: sprint_fn(0.0)), (6, lambda: sprint_fn(0.25)), (11, lambda: sprint_fn(0.5)), (16, lambda: sprint_fn(0.75)), (21, lambda: sprint_fn(1.0))])

    # 4. Stomp (heavy towering giant foot slam)
    def stomp_1() -> None:
        pbs["Hips"].location = (0.0, 0.0, 0.04 * scale)
        set_rot("RightUpLeg", rx=0.72)
        set_rot("RightLeg", rx=-0.85)
        set_rot("Chest", rx=-0.16, rz=0.10)
        set_rot("LeftArm", rx=-0.32, rz=-0.28)
        set_rot("RightArm", rx=-0.38, rz=0.28)

    def stomp_2() -> None:
        pbs["Hips"].location = (0.0, -0.05 * scale, -0.08 * scale)
        set_rot("RightUpLeg", rx=0.12)
        set_rot("RightLeg", rx=-0.15)
        set_rot("LeftUpLeg", rx=-0.12)
        set_rot("Chest", rx=0.24)
        set_rot("Head", rx=-0.16)
        set_rot("LeftArm", rx=0.25, rz=-0.42)
        set_rot("RightArm", rx=0.25, rz=0.42)

    make_act("Stomp", [(1, lambda: idle_fn(0.0)), (12, stomp_1), (20, stomp_2), (36, lambda: idle_fn(0.0))])

    # 5. DapClap (bro-duo hype slap)
    def dap_wind() -> None:
        set_rot("Chest", rz=-0.22)
        set_rot("RightArm", rx=0.85, rz=0.58)
        set_rot("RightForeArm", rx=0.35)

    def dap_hit() -> None:
        set_rot("Chest", rz=0.14)
        set_rot("RightArm", rx=1.22, rz=-0.22)
        set_rot("RightForeArm", rx=0.18)

    make_act("DapClap", [(1, lambda: idle_fn(0.0)), (10, dap_wind), (16, dap_hit), (28, lambda: idle_fn(0.0))])

    # 6. Kneel
    def kneel_fn() -> None:
        pbs["Hips"].location = (0.0, 0.0, -0.34 * scale)
        set_rot("LeftUpLeg", rx=1.08)
        set_rot("LeftLeg", rx=-1.15)
        set_rot("RightUpLeg", rx=-0.25)
        set_rot("RightLeg", rx=-1.45)
        set_rot("Chest", rx=0.26)
        set_rot("Head", rx=0.20)

    make_act("Kneel", [(1, lambda: idle_fn(0.0)), (14, kneel_fn), (30, kneel_fn)])

    # 7. BlownBack (launched backward by infinity shockwave)
    def blown_fn(power: float) -> None:
        pbs["Hips"].location = (0.0, 1.8 * scale * power, 0.65 * scale * power)
        set_rot("Hips", rx=-0.78 * power)
        set_rot("Chest", rx=-0.35 * power)
        set_rot("Head", rx=-0.42 * power)
        set_rot("LeftArm", rx=1.15 * power, rz=-0.65 * power)
        set_rot("RightArm", rx=1.22 * power, rz=0.72 * power)
        set_rot("LeftUpLeg", rx=0.45 * power, rz=-0.18 * power)
        set_rot("RightUpLeg", rx=-0.32 * power, rz=0.18 * power)

    make_act("BlownBack", [(1, lambda: blown_fn(0.0)), (8, lambda: blown_fn(0.65)), (24, lambda: blown_fn(1.15)), (40, lambda: blown_fn(1.45))])

    # 8. Talk (expressive casual gesturing)
    def talk_fn(phase: float) -> None:
        s = math.sin(phase * math.tau)
        set_rot("Head", rx=0.05 * s, rz=0.08 * math.cos(phase * math.tau))
        set_rot("Chest", rx=0.04, rz=0.05 * s)
        if not hands_in_pockets:
            set_rot("RightArm", rx=0.45 + 0.16 * s, rz=0.18)
            set_rot("RightForeArm", rx=0.62 - 0.12 * s)
            set_rot("LeftArm", rx=0.16, rz=-0.12)
        else:
            set_rot("LeftArm", rx=0.14, rz=-0.16)
            set_rot("RightArm", rx=0.14, rz=0.16)

    make_act("Talk", [(1, lambda: talk_fn(0.0)), (10, lambda: talk_fn(0.3)), (20, lambda: talk_fn(0.65)), (30, lambda: talk_fn(1.0))])


def export_glb(glb_path: Path, blend_path: Path | None = None) -> None:
    glb_path.parent.mkdir(parents=True, exist_ok=True)
    if blend_path:
        blend_path.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
        print(f"[BLENDER] Saved master .blend -> {blend_path}")

    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=82,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_animation_mode="NLA_TRACKS",
        export_apply=False,
    )
    size_mb = glb_path.stat().st_size / (1024 * 1024)
    print(f"[BLENDER] Exported GLB -> {glb_path} ({size_mb:.2f} MB)")
