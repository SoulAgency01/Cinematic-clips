"""Stage 01: Import & Normalize raw 3D character assets for Aura Cinema 3D.

Headless execution:
    blender --background --python 01_import_normalize.py -- \\
        --input path/to/model.glb --output path/to/01_normalized.blend

Responsibilities:
1. Imports .glb / .gltf / .fbx (plus .obj fallback) into a clean empty Blender scene.
2. Resolves relative image paths (e.g. //Textures/..., ../textures/..., broken absolute
   paths from external DCCs) to verified absolute paths and packs every valid image
   into the .blend via img.pack() so headless/cloud renders never produce flat black assets.
3. Bakes hierarchy transforms cleanly into mesh data, normalizes character scale to
   --target-height (default 1.85m), grounds feet at Z=0, centers X/Y at origin, and
   aligns character orientation to Blender canonical convention (+Z up, -Y front ->
   exports via glTF export_yup=True as Three.js +Y up, +Z forward).
4. Saves the stage checkpoint .blend.
"""
from __future__ import annotations

import argparse
import math
import sys
import urllib.parse
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".tga", ".webp", ".exr", ".tif", ".tiff", ".bmp")
SKIP_IMAGE_TYPES = {"RENDER_RESULT", "COMPOSITING"}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Stage 01: Import & normalize character asset.")
    parser.add_argument("--input", required=True, help="Input .glb, .gltf, .fbx, or .obj file.")
    parser.add_argument("--output", required=True, help="Output stage 01 .blend checkpoint path.")
    parser.add_argument("--target-height", type=float, default=1.85, help="Normalized character height in meters (default: 1.85).")
    parser.add_argument(
        "--up-axis",
        choices=("AUTO", "Z", "Y"),
        default="AUTO",
        help="Source up-axis hint; AUTO detects supine Y-up raw FBX/OBJ imports (default: AUTO).",
    )
    parser.add_argument(
        "--source-facing",
        choices=("-Y", "+Y", "+X", "-X"),
        default="-Y",
        help="Direction the imported asset faces in Blender space before normalization (default: -Y).",
    )
    parser.add_argument("--yaw-deg", type=float, default=0.0, help="Additional Z-axis yaw correction in degrees (default: 0.0).")
    parser.add_argument("--fps", type=int, default=30, help="Scene frame rate (default: 30).")
    parser.add_argument("--strict-textures", action="store_true", help="Fail with non-zero exit code if any material image remains unresolved.")
    return parser.parse_args(argv)


def reset_empty_scene(fps: int) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = fps
    scene.render.fps_base = 1.0


def import_asset(input_path: Path) -> None:
    ext = input_path.suffix.lower()
    if ext in {".glb", ".gltf"}:
        bpy.ops.import_scene.gltf(filepath=str(input_path))
    elif ext == ".fbx":
        valid_props = set(bpy.ops.import_scene.fbx.get_rna_type().properties.keys())
        kwargs: dict[str, object] = {"filepath": str(input_path)}
        if "automatic_bone_orientation" in valid_props:
            kwargs["automatic_bone_orientation"] = True
        if "use_image_search" in valid_props:
            kwargs["use_image_search"] = True
        bpy.ops.import_scene.fbx(**kwargs)
    elif ext == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=str(input_path))
        else:
            bpy.ops.import_scene.obj(filepath=str(input_path))
    else:
        raise ValueError(f"Unsupported input asset format '{ext}'. Expected .glb, .gltf, .fbx, or .obj.")


def _build_texture_index(search_roots: list[Path]) -> tuple[dict[str, Path], dict[str, Path]]:
    """Index image files under search_roots by lowercase filename and lowercase stem."""
    by_name: dict[str, Path] = {}
    by_stem: dict[str, Path] = {}
    seen_dirs: set[Path] = set()
    for root in search_roots:
        if not root.exists():
            continue
        resolved_root = root.resolve()
        if resolved_root in seen_dirs:
            continue
        seen_dirs.add(resolved_root)
        for path in resolved_root.rglob("*"):
            if not path.is_file():
                continue
            if path.suffix.lower() not in IMAGE_EXTENSIONS:
                continue
            name_key = path.name.lower()
            stem_key = path.stem.lower()
            by_name.setdefault(name_key, path)
            by_stem.setdefault(stem_key, path)
    return by_name, by_stem


def _candidate_raw_paths(raw_filepath: str, source_dir: Path) -> list[Path]:
    """Generate candidate paths from Blender relative //, URL-encoded, and mixed-slash paths."""
    if not raw_filepath:
        return []
    decoded = urllib.parse.unquote(raw_filepath.strip())
    normalized_slashes = decoded.replace("\\", "/")
    candidates: list[Path] = []

    try:
        absp = bpy.path.abspath(decoded, start=str(source_dir))
        if absp:
            candidates.append(Path(absp))
    except Exception:
        pass

    stripped = normalized_slashes
    while stripped.startswith("//") or stripped.startswith("./"):
        stripped = stripped[2:]
    stripped_rel = stripped.lstrip("/")

    if stripped_rel:
        candidates.append(source_dir / stripped_rel)
        candidates.append(source_dir.parent / stripped_rel)

    raw_path = Path(decoded)
    if raw_path.is_absolute():
        candidates.append(raw_path)

    # Handle relative segments embedded inside foreign DCC paths (e.g. C:\Export\Textures\foo.png)
    parts = [p for p in normalized_slashes.split("/") if p and p != "."]
    for marker in ("textures", "texture", "maps", "images", "assets"):
        lower_parts = [p.lower() for p in parts]
        if marker in lower_parts:
            idx = lower_parts.index(marker)
            sub_rel = Path(*parts[idx:])
            candidates.append(source_dir / sub_rel)
            candidates.append(source_dir.parent / sub_rel)

    if parts:
        basename = parts[-1]
        candidates.append(source_dir / basename)
        candidates.append(source_dir / "Textures" / basename)
        candidates.append(source_dir / "textures" / basename)
    return candidates


def resolve_and_pack_textures(source_path: Path, strict: bool = False) -> dict[str, int]:
    """Resolve relative/broken texture paths to verified absolute paths and pack them."""
    source_dir = source_path.resolve().parent
    search_roots = [source_dir]
    if source_dir.name.lower() in {"source", "sources", "model", "models", "fbx", "glb", "gltf", "mesh"}:
        search_roots.append(source_dir.parent)
    else:
        for tex_sub in ("Textures", "textures", "Maps", "maps", "Images", "images"):
            if (source_dir / tex_sub).is_dir():
                search_roots.append(source_dir / tex_sub)
        if (source_dir.parent / "Textures").is_dir():
            search_roots.append(source_dir.parent / "Textures")
        if (source_dir.parent / "textures").is_dir():
            search_roots.append(source_dir.parent / "textures")

    by_name, by_stem = _build_texture_index(search_roots)

    stats = {"already_packed": 0, "resolved_and_packed": 0, "unresolved": 0}
    unresolved_names: list[str] = []

    # Ensure materials have valid node trees and fix missing color spaces where obvious
    for mat in bpy.data.materials:
        if mat is None:
            continue
        if not mat.use_nodes:
            mat.use_nodes = True
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE" or not node.image:
                continue
            img = node.image
            # Inspect downstream sockets to guard color spaces
            linked_inputs = {link.to_socket.name.lower() for out in node.outputs for link in out.links}
            if any(k in linked_inputs for k in ("normal", "roughness", "metallic", "height", "specular", "alpha")):
                try:
                    if img.colorspace_settings.name == "sRGB":
                        img.colorspace_settings.name = "Non-Color"
                except Exception:
                    pass

    for img in bpy.data.images:
        if img is None:
            continue
        if img.type in SKIP_IMAGE_TYPES or img.source == "GENERATED":
            continue

        if img.packed_file is not None:
            stats["already_packed"] += 1
            continue

        raw_fp = img.filepath_raw or img.filepath or ""
        resolved: Path | None = None

        for cand in _candidate_raw_paths(raw_fp, source_dir):
            try:
                if cand.is_file():
                    resolved = cand.resolve()
                    break
            except OSError:
                continue

        if resolved is None:
            base_name = Path(raw_fp.replace("\\", "/")).name if raw_fp else f"{img.name}.png"
            if base_name.lower() in by_name:
                resolved = by_name[base_name.lower()].resolve()
            else:
                stem = Path(base_name).stem.lower()
                if stem in by_stem:
                    resolved = by_stem[stem].resolve()
                else:
                    # Fallback on image datablock name stripped of Blender .001 suffixes
                    clean_stem = Path(img.name.split(".")[0]).stem.lower()
                    if clean_stem in by_stem:
                        resolved = by_stem[clean_stem].resolve()

        if resolved is not None and resolved.is_file():
            abs_str = str(resolved)
            img.filepath = abs_str
            img.filepath_raw = abs_str
            try:
                img.reload()
            except Exception:
                pass
            try:
                img.pack()
                stats["resolved_and_packed"] += 1
                print(f"[STAGE01][TEX] Resolved & packed '{img.name}' -> {abs_str}")
            except Exception as exc:
                stats["unresolved"] += 1
                unresolved_names.append(f"{img.name} ({exc})")
                print(f"[STAGE01][WARN] Failed packing resolved image '{img.name}' ({abs_str}): {exc}")
        else:
            stats["unresolved"] += 1
            unresolved_names.append(f"{img.name} (raw='{raw_fp}')")
            print(f"[STAGE01][WARN] Unresolved image texture: {img.name} (raw='{raw_fp}')")

    if strict and stats["unresolved"] > 0:
        raise FileNotFoundError(f"Unresolved textures in strict mode: {unresolved_names}")

    return stats


def _bake_meshes_to_world_identity() -> list[bpy.types.Object]:
    """Detach meshes from import wrapper empties/armatures and bake world transforms into vertices."""
    bpy.context.view_layer.update()
    mesh_objs = [obj for obj in list(bpy.data.objects) if obj.type == "MESH" and len(obj.data.vertices) > 0]
    if not mesh_objs:
        raise RuntimeError("Imported asset contains no non-empty MESH objects.")

    for obj in mesh_objs:
        if obj.data.users > 1:
            obj.data = obj.data.copy()

        world_mat = obj.matrix_world.copy()

        # Remove any stale armature modifiers from source DCC; Stage 03 builds canonical rig
        for mod in list(obj.modifiers):
            if mod.type == "ARMATURE":
                obj.modifiers.remove(mod)

        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)

        obj.data.transform(world_mat)
        if world_mat.determinant() < 0.0:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(obj.data)
            bm.free()
        obj.data.update()

    # Remove non-mesh helper objects (wrapper empties, imported cameras/lights/old armatures)
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or len(obj.data.vertices) == 0:
            bpy.data.objects.remove(obj, do_unlink=True)

    return [obj for obj in bpy.data.objects if obj.type == "MESH"]


def _combined_bounds(mesh_objs: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for obj in mesh_objs:
        mat = obj.matrix_world
        for v in obj.data.vertices:
            w = mat @ v.co
            xs.append(w.x)
            ys.append(w.y)
            zs.append(w.z)
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def _transform_all_meshes(mesh_objs: list[bpy.types.Object], xform: Matrix) -> None:
    for obj in mesh_objs:
        obj.data.transform(xform)
        obj.data.update()


def normalize_transform(
    mesh_objs: list[bpy.types.Object],
    target_height: float,
    up_axis: str,
    source_facing: str,
    yaw_deg: float,
) -> dict[str, object]:
    """Align upright (+Z up, -Y front), scale to target_height, center X/Y, and ground Z=0."""
    bmin, bmax = _combined_bounds(mesh_objs)
    span = bmax - bmin

    rotated_up = False
    if up_axis == "Y" or (up_axis == "AUTO" and span.y > span.z * 1.45 and span.y > span.x * 1.15):
        _transform_all_meshes(mesh_objs, Matrix.Rotation(math.pi * 0.5, 4, "X"))
        rotated_up = True

    facing_yaw_map = {
        "-Y": 0.0,
        "+Y": 180.0,
        "+X": -90.0,
        "-X": 90.0,
    }
    total_yaw_deg = facing_yaw_map[source_facing] + yaw_deg
    if abs(total_yaw_deg) > 1e-5:
        _transform_all_meshes(mesh_objs, Matrix.Rotation(math.radians(total_yaw_deg), 4, "Z"))

    bmin, bmax = _combined_bounds(mesh_objs)
    raw_height = max(bmax.z - bmin.z, 1e-5)
    scale_factor = target_height / raw_height
    center_x = 0.5 * (bmin.x + bmax.x)
    center_y = 0.5 * (bmin.y + bmax.y)

    # First translate feet to Z=0 and center X/Y, then uniformly scale to target_height
    translate_mat = Matrix.Translation(Vector((-center_x, -center_y, -bmin.z)))
    scale_mat = Matrix.Scale(scale_factor, 4)
    _transform_all_meshes(mesh_objs, scale_mat @ translate_mat)

    final_min, final_max = _combined_bounds(mesh_objs)
    return {
        "mesh_count": len(mesh_objs),
        "rotated_y_to_z_up": rotated_up,
        "yaw_correction_deg": total_yaw_deg,
        "scale_factor": scale_factor,
        "final_min": tuple(round(c, 5) for c in final_min),
        "final_max": tuple(round(c, 5) for c in final_max),
        "final_height": round(final_max.z - final_min.z, 5),
    }


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()

    if not input_path.is_file():
        raise FileNotFoundError(f"Input asset not found: {input_path}")

    reset_empty_scene(fps=args.fps)
    import_asset(input_path)
    tex_stats = resolve_and_pack_textures(input_path, strict=args.strict_textures)
    mesh_objs = _bake_meshes_to_world_identity()
    norm_info = normalize_transform(
        mesh_objs=mesh_objs,
        target_height=args.target_height,
        up_axis=args.up_axis,
        source_facing=args.source_facing,
        yaw_deg=args.yaw_deg,
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output_path))
    print(f"[STAGE01] Textures: {tex_stats}")
    print(f"[STAGE01] Normalization: {norm_info}")
    print(f"[STAGE01] Saved checkpoint -> {output_path}")


if __name__ == "__main__":
    main()
