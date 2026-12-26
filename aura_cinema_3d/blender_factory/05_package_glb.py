"""Stage 05: GLB Packaging (Draco/Meshopt-Ready) & Empty-Scene Round-Trip Verification.

Headless execution:
    blender --background --python 05_package_glb.py -- \\
        --input path/to/04_tested.blend --output path/to/character.glb

Responsibilities:
1. Cleans temporary QC studio cameras/lights and ensures all images are packed.
2. Enforces start/end keyframes on all actions prior to glTF export.
3. Exports compressed .glb (Draco when supported by the installed Blender build,
   quantized/meshopt-ready vertex layouts, export_force_sampling=True,
   export_bake_anim=True, export_bake_anim_force_startend_keying=True,
   export_def_bones=True, NLA tracks).
4. Resets Blender to a brand-new empty scene (bpy.ops.wm.read_factory_settings(use_empty=True)),
   re-imports the exported .glb, and asserts:
   - Armature object presence
   - Non-zero deform bone count
   - Zero unweighted vertices (and <= 4 bone weights per vertex)
   - Non-zero baked animation frame range (end - start >= 1)
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import bpy


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Stage 05: Export GLB & verify round-trip re-import.")
    parser.add_argument("--input", required=True, help="Input Stage 04 .blend path.")
    parser.add_argument("--output", required=True, help="Output .glb path.")
    parser.add_argument(
        "--compression",
        choices=("auto", "draco", "none"),
        default="auto",
        help="GLB mesh compression mode (default: auto uses Draco if available).",
    )
    parser.add_argument("--draco-level", type=int, default=6, help="Draco compression level 0-10 (default: 6).")
    parser.add_argument("--image-format", choices=("AUTO", "JPEG", "WEBP", "NONE"), default="AUTO", help="glTF embedded image format (default: AUTO).")
    parser.add_argument("--report-json", default="", help="Optional path to write JSON QC round-trip report.")
    return parser.parse_args(argv)


def _iter_action_fcurves(action: bpy.types.Action):
    if hasattr(action, "fcurves") and action.fcurves is not None:
        for fc in action.fcurves:
            yield fc
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", []):
                for cbag in getattr(strip, "channelbags", []):
                    for fc in getattr(cbag, "fcurves", []):
                        yield fc


def _cleanup_qc_objects() -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    """Remove temporary QC cameras/lights/targets and return character armatures and meshes."""
    for obj in list(bpy.data.objects):
        if obj.name.startswith("QC_") or obj.type in {"LIGHT", "CAMERA"}:
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type == "EMPTY" and not obj.children:
            bpy.data.objects.remove(obj, do_unlink=True)

    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    if not armatures:
        raise RuntimeError("No ARMATURE object present for GLB export.")
    if not meshes:
        raise RuntimeError("No non-empty MESH objects present for GLB export.")
    return armatures, meshes


def _pack_valid_images() -> int:
    packed = 0
    for img in bpy.data.images:
        if img is None or img.type in {"RENDER_RESULT", "COMPOSITING"} or img.source == "GENERATED":
            continue
        if img.packed_file is None and img.has_data:
            try:
                img.pack()
                packed += 1
            except Exception:
                pass
    return packed


def _guarantee_action_start_end_keys() -> None:
    """Ensure every F-curve in every action has explicit boundary keyframes (start/end keying guard)."""
    for act in bpy.data.actions:
        s_f, e_f = act.frame_range
        start_f = int(round(s_f))
        end_f = int(round(e_f))
        if end_f <= start_f:
            end_f = start_f + 1
        for fc in _iter_action_fcurves(act):
            if not fc.keyframe_points:
                continue
            existing = {int(round(kp.co.x)) for kp in fc.keyframe_points}
            if start_f not in existing:
                fc.keyframe_points.insert(float(start_f), fc.evaluate(float(start_f)))
            if end_f not in existing:
                fc.keyframe_points.insert(float(end_f), fc.evaluate(float(end_f)))
            fc.update()


def export_character_glb(output_glb: Path, compression: str, draco_level: int, image_format: str) -> dict[str, object]:
    """Export rigged + animated character GLB using dynamic RNA property filtering."""
    valid_props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())

    # Select strictly character armatures and meshes
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type in {"ARMATURE", "MESH"}:
            obj.select_set(True)

    base_kwargs: dict[str, object] = {
        "filepath": str(output_glb),
        "export_format": "GLB",
        "use_selection": True,
        "export_yup": True,
        "export_apply": False,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_skins": True,
        "export_def_bones": True,
        "export_animations": True,
        "export_bake_anim": True,
        "export_force_sampling": True,
        "export_bake_anim_force_startend_keying": True,
        "export_nla_strips": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_optimize_animation_size": False,
        "export_lights": False,
        "export_cameras": False,
    }
    if image_format != "AUTO" and "export_image_format" in valid_props:
        base_kwargs["export_image_format"] = image_format

    use_draco = compression in {"auto", "draco"} and "export_draco_mesh_compression_enable" in valid_props
    if use_draco:
        base_kwargs["export_draco_mesh_compression_enable"] = True
        base_kwargs["export_draco_mesh_compression_level"] = max(0, min(10, draco_level))
        base_kwargs["export_draco_position_quantization"] = 14
        base_kwargs["export_draco_normal_quantization"] = 10
        base_kwargs["export_draco_texcoord_quantization"] = 12
        base_kwargs["export_draco_generic_quantization"] = 12

    filtered = {k: v for k, v in base_kwargs.items() if k in valid_props}
    skipped = sorted(k for k in base_kwargs if k not in valid_props)

    output_glb.parent.mkdir(parents=True, exist_ok=True)
    draco_used = bool(filtered.get("export_draco_mesh_compression_enable", False))
    try:
        bpy.ops.export_scene.gltf(**filtered)
    except Exception as exc:
        if compression == "auto" and draco_used:
            print(f"[STAGE05][WARN] Draco GLB export unavailable ({exc}); retrying without Draco compression.")
            filtered["export_draco_mesh_compression_enable"] = False
            draco_used = False
            bpy.ops.export_scene.gltf(**filtered)
        else:
            raise

    size_bytes = output_glb.stat().st_size
    return {
        "glb_path": str(output_glb),
        "size_bytes": size_bytes,
        "size_mb": round(size_bytes / (1024.0 * 1024.0), 3),
        "draco_enabled": draco_used,
        "applied_export_flags": sorted(filtered.keys()),
        "unsupported_flags_in_blender_version": skipped,
    }


def verify_glb_roundtrip(glb_path: Path) -> dict[str, object]:
    """Re-import exported GLB into a brand-new empty Blender scene and assert contract."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))

    armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    assert len(armatures) >= 1, f"Round-trip GLB check failed: no ARMATURE found in {glb_path}"

    arm_obj = armatures[0]
    all_bones = list(arm_obj.data.bones)
    deform_bones = [b for b in all_bones if b.use_deform]
    # Note: glTF importer creates deform bones on skin joints; verify non-zero count
    deform_bone_names = {b.name for b in (deform_bones if deform_bones else all_bones)}
    assert len(deform_bones) > 0, (
        f"Round-trip GLB check failed: armature '{arm_obj.name}' has 0 deform bones (total={len(all_bones)})."
    )

    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    assert len(meshes) >= 1, f"Round-trip GLB check failed: no non-empty MESH found in {glb_path}"

    total_verts = 0
    unweighted_verts = 0
    max_influences = 0
    mesh_reports: list[dict[str, object]] = []

    for mobj in meshes:
        valid_vg_ids = {vg.index for vg in mobj.vertex_groups if vg.name in deform_bone_names}
        m_verts = len(mobj.data.vertices)
        m_unweighted = 0
        m_max_inf = 0
        for v in mobj.data.vertices:
            weights = [g.weight for g in v.groups if g.group in valid_vg_ids and g.weight > 0.0]
            m_max_inf = max(m_max_inf, len(weights))
            if sum(weights) < 1e-4:
                m_unweighted += 1
        total_verts += m_verts
        unweighted_verts += m_unweighted
        max_influences = max(max_influences, m_max_inf)
        mesh_reports.append(
            {
                "name": mobj.name,
                "vertices": m_verts,
                "vertex_groups": len(mobj.vertex_groups),
                "unweighted_verts": m_unweighted,
                "max_influences": m_max_inf,
            }
        )

    assert unweighted_verts == 0, (
        f"Round-trip GLB check failed: {unweighted_verts} unweighted vertices found across re-imported meshes!"
    )
    assert max_influences <= 4, (
        f"Round-trip GLB check failed: vertex influence count {max_influences} exceeds 4!"
    )

    actions = list(bpy.data.actions)
    assert len(actions) >= 1, f"Round-trip GLB check failed: 0 baked animations found in {glb_path}"

    action_ranges: list[dict[str, object]] = []
    max_span = 0.0
    for act in actions:
        s_f, e_f = float(act.frame_range[0]), float(act.frame_range[1])
        span = e_f - s_f
        # Fallback inspection across fcurves if frame_range reports collapsed bounds
        if span < 1.0:
            xs = [kp.co.x for fc in _iter_action_fcurves(act) for kp in fc.keyframe_points]
            if xs:
                s_f, e_f = float(min(xs)), float(max(xs))
                span = e_f - s_f
        max_span = max(max_span, span)
        action_ranges.append({"name": act.name, "start": round(s_f, 3), "end": round(e_f, 3), "span": round(span, 3)})

    assert max_span >= 1.0, (
        f"Round-trip GLB check failed: baked animation frame range span ({max_span}) < 1 frame! Actions={action_ranges}"
    )

    return {
        "verified": True,
        "armature_count": len(armatures),
        "armature_name": arm_obj.name,
        "total_bones": len(all_bones),
        "deform_bone_count": len(deform_bones),
        "mesh_count": len(meshes),
        "total_verts": total_verts,
        "unweighted_verts": unweighted_verts,
        "max_influences": max_influences,
        "action_count": len(actions),
        "max_anim_span_frames": round(max_span, 3),
        "actions": action_ranges,
        "meshes": mesh_reports,
    }


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    output_glb = Path(args.output).resolve()

    if not input_path.is_file():
        raise FileNotFoundError(f"Stage 04 blend file not found: {input_path}")

    bpy.ops.wm.open_mainfile(filepath=str(input_path))
    _cleanup_qc_objects()
    newly_packed = _pack_valid_images()
    _guarantee_action_start_end_keys()

    export_info = export_character_glb(
        output_glb=output_glb,
        compression=args.compression,
        draco_level=args.draco_level,
        image_format=args.image_format,
    )
    roundtrip_report = verify_glb_roundtrip(output_glb)

    summary = {"packed_extra_images": newly_packed, "export": export_info, "roundtrip_qc": roundtrip_report}
    if args.report_json:
        report_path = Path(args.report_json).resolve()
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(f"[STAGE05] Saved QC report -> {report_path}")

    print(f"[STAGE05] Export summary: {export_info}")
    print(f"[STAGE05] Round-trip QC PASSED: {roundtrip_report}")


if __name__ == "__main__":
    main()
