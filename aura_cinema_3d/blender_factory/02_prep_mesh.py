"""Stage 02: Mesh Preparation — Hip-Line Origin Alignment & Shoulder Topology Subdivision.

Headless execution:
    blender --background --python 02_prep_mesh.py -- \\
        --input path/to/01_normalized.blend --output path/to/02_prepped.blend

Responsibilities:
1. Computes exact combined mesh bounding box across all character meshes.
2. Shifts each mesh object's local origin strictly to the hip line at 0.52 * height
   while anchoring world feet at Z = 0.0 (obj.location.z = 0.52 * height), ensuring
   both canonical hip-pivot origin and zero buried waist-high boots in Three.js/WebGL.
3. Analyzes shoulder-band vertex/edge-loop density around height fraction 0.78-0.86
   lateral edges; when sparse AI-generated topology (< 8 loop subdivisions around a
   shoulder socket) is detected via bmesh, applies targeted bmesh.ops.subdivide_edges
   on the shoulder joint ring so arms raise smoothly without candy-wrapper collapse.
4. Saves the stage checkpoint .blend.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description="Stage 02: Hip-origin alignment & shoulder joint topology prep.")
    parser.add_argument("--input", required=True, help="Input Stage 01 .blend path.")
    parser.add_argument("--output", required=True, help="Output Stage 02 .blend checkpoint path.")
    parser.add_argument("--hip-ratio", type=float, default=0.52, help="Hip line fraction of character height (default: 0.52).")
    parser.add_argument("--shoulder-u-min", type=float, default=0.78, help="Lower normalized height bound for shoulder band (default: 0.78).")
    parser.add_argument("--shoulder-u-max", type=float, default=0.86, help="Upper normalized height bound for shoulder band (default: 0.86).")
    parser.add_argument("--min-shoulder-loops", type=int, default=8, help="Minimum loop subdivisions required around shoulder socket (default: 8).")
    parser.add_argument("--max-subdiv-passes", type=int, default=2, help="Maximum targeted subdivision passes per shoulder socket (default: 2).")
    return parser.parse_args(argv)


def _world_bounds(mesh_objs: list[bpy.types.Object]) -> tuple[Vector, Vector]:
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
    if not xs:
        raise RuntimeError("No vertices found across mesh objects.")
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def shift_origin_to_hip_line(mesh_objs: list[bpy.types.Object], hip_ratio: float) -> dict[str, object]:
    """Shift mesh local origins strictly to (0, 0, hip_ratio * height) while grounding world feet at Z=0."""
    bpy.context.view_layer.update()
    bmin, bmax = _world_bounds(mesh_objs)
    height = max(bmax.z - bmin.z, 1e-5)
    cx = 0.5 * (bmin.x + bmax.x)
    cy = 0.5 * (bmin.y + bmax.y)
    hip_height = hip_ratio * height
    # Ground world min_z -> 0.0 while moving local origin -> (0, 0, hip_height)
    world_hip = Vector((cx, cy, bmin.z + hip_height))

    for obj in mesh_objs:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        mat_world = obj.matrix_world.copy()
        local_offset = Matrix.Translation(-world_hip) @ mat_world
        obj.data.transform(local_offset)
        obj.data.update()
        obj.matrix_world = Matrix.Identity(4)
        obj.location = Vector((0.0, 0.0, hip_height))

    bpy.context.view_layer.update()
    new_min, new_max = _world_bounds(mesh_objs)
    return {
        "height": round(height, 5),
        "hip_origin_z": round(hip_height, 5),
        "world_min_z": round(new_min.z, 5),
        "world_max_z": round(new_max.z, 5),
        "local_z_min": round(new_min.z - hip_height, 5),
        "local_z_max": round(new_max.z - hip_height, 5),
    }


def _estimate_torso_lateral_margin(mesh_objs: list[bpy.types.Object], bmin: Vector, height: float) -> float:
    """Estimate torso core half-width in mid-chest band (u in 0.58..0.72) to locate shoulder sockets."""
    mid_xs: list[float] = []
    for obj in mesh_objs:
        mat = obj.matrix_world
        for v in obj.data.vertices:
            w = mat @ v.co
            u = (w.z - bmin.z) / height
            if 0.58 <= u <= 0.72 and abs(w.x) <= 0.16 * height:
                mid_xs.append(abs(w.x))
    if not mid_xs:
        return 0.095 * height
    mid_xs.sort()
    p85 = mid_xs[min(len(mid_xs) - 1, int(0.85 * len(mid_xs)))]
    return max(0.075 * height, min(0.14 * height, p85 * 0.88))


def _shoulder_socket_edges(
    bm: bmesh.types.BMesh,
    mat_world: Matrix,
    bmin: Vector,
    height: float,
    x_inner: float,
    x_outer: float,
    u_min: float,
    u_max: float,
    side_sign: float,
) -> tuple[list[bmesh.types.BMVert], list[bmesh.types.BMEdge], int]:
    """Identify vertices/edges in one shoulder socket band and estimate loop subdivisions."""
    u_pad = 0.018
    x_in = x_inner * 0.88
    x_out = x_outer * 1.05

    socket_verts: list[bmesh.types.BMVert] = []
    socket_vert_set: set[bmesh.types.BMVert] = set()
    axial_slices: dict[int, set[int]] = {}
    slice_step = max(0.012 * height, 1e-4)

    for v in bm.verts:
        w = mat_world @ v.co
        u = (w.z - bmin.z) / height
        sx = side_sign * w.x
        if (u_min - u_pad) <= u <= (u_max + u_pad) and x_in <= sx <= x_out:
            socket_verts.append(v)
            socket_vert_set.add(v)
            if u_min <= u <= u_max and x_inner <= sx <= x_outer:
                b_idx = int(round(sx / slice_step))
                axial_slices.setdefault(b_idx, set()).add(v.index)

    if not socket_verts:
        return [], [], 0

    socket_edges = [
        e for e in bm.edges
        if (e.verts[0] in socket_vert_set and e.verts[1] in socket_vert_set)
    ]

    # Measure loop subdivision density:
    # 1) Largest circumferential ring vertex count across axial X slices in the socket
    # 2) Axial ring segments across the joint band
    max_ring_verts = max((len(vs) for vs in axial_slices.values()), default=0)
    nonempty_rings = sum(1 for vs in axial_slices.values() if len(vs) >= 3)

    # Also count edges oriented largely transversely (Y/Z plane) around the shoulder ring
    transverse_edges = 0
    for e in socket_edges:
        w0 = mat_world @ e.verts[0].co
        w1 = mat_world @ e.verts[1].co
        dv = w1 - w0
        if dv.length > 1e-6 and abs(dv.x) / dv.length < 0.65:
            transverse_edges += 1

    # Effective loop subdivision score combines ring density and transverse ring edge resolution
    effective_loops = min(max_ring_verts, max(nonempty_rings * 2, transverse_edges // max(1, nonempty_rings)))
    if nonempty_rings < 2:
        effective_loops = min(effective_loops, max_ring_verts)

    return socket_verts, socket_edges, effective_loops


def refine_sparse_shoulders(
    mesh_objs: list[bpy.types.Object],
    u_min: float,
    u_max: float,
    min_loops: int,
    max_passes: int,
) -> dict[str, object]:
    """Subdivide sparse shoulder-joint topology so arms elevate cleanly without collapse."""
    bpy.context.view_layer.update()
    bmin, bmax = _world_bounds(mesh_objs)
    height = max(bmax.z - bmin.z, 1e-5)
    half_width = max(abs(bmin.x), abs(bmax.x))
    x_inner = _estimate_torso_lateral_margin(mesh_objs, bmin, height)
    x_outer = min(max(0.24 * height, x_inner + 0.12 * height), max(0.28 * height, half_width * 0.72))

    report: dict[str, object] = {
        "x_band": [round(x_inner, 4), round(x_outer, 4)],
        "u_band": [u_min, u_max],
        "meshes_refined": [],
    }

    for obj in mesh_objs:
        if len(obj.data.vertices) < 8:
            continue

        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()

        mat_world = obj.matrix_world.copy()
        obj_modified = False
        side_results: dict[str, dict[str, int]] = {}

        for side_label, side_sign in (("left", 1.0), ("right", -1.0)):
            initial_loops = -1
            final_loops = -1
            passes_run = 0

            for pass_idx in range(max_passes + 1):
                s_verts, s_edges, loop_score = _shoulder_socket_edges(
                    bm=bm,
                    mat_world=mat_world,
                    bmin=bmin,
                    height=height,
                    x_inner=x_inner,
                    x_outer=x_outer,
                    u_min=u_min,
                    u_max=u_max,
                    side_sign=side_sign,
                )
                if pass_idx == 0:
                    initial_loops = loop_score
                final_loops = loop_score

                if not s_edges or loop_score >= min_loops or pass_idx >= max_passes:
                    break

                cuts = 2 if loop_score <= 4 and pass_idx == 0 else 1
                res = bmesh.ops.subdivide_edges(
                    bm,
                    edges=s_edges,
                    cuts=cuts,
                    use_grid_fill=True,
                    quad_corner_type="STRAIGHT_CUT",
                    smooth=0.25,
                    smooth_falloff="SMOOTH",
                )
                # Gently relax only newly created interior vertices so joint curves smoothly
                new_verts = [
                    elem for elem in res.get("geom_inner", [])
                    if isinstance(elem, bmesh.types.BMVert) and elem.is_valid
                ]
                if new_verts:
                    bmesh.ops.smooth_vert(bm, verts=new_verts, factor=0.25, use_axis_x=True, use_axis_y=True, use_axis_z=True)

                # Triangulate only >4-gon transition faces created around the subdivision boundary
                ngons = [f for f in bm.faces if f.is_valid and len(f.verts) > 4]
                if ngons:
                    bmesh.ops.triangulate(bm, faces=ngons)

                bm.verts.ensure_lookup_table()
                bm.edges.ensure_lookup_table()
                bm.faces.ensure_lookup_table()
                obj_modified = True
                passes_run += 1

            side_results[side_label] = {
                "initial_loops": initial_loops,
                "final_loops": final_loops,
                "passes": passes_run,
            }

        if obj_modified:
            bm.normal_update()
            bm.to_mesh(obj.data)
            obj.data.update()
        bm.free()

        report["meshes_refined"].append({"name": obj.name, "sides": side_results, "modified": obj_modified})

    return report


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()

    if not input_path.is_file():
        raise FileNotFoundError(f"Stage 01 blend file not found: {input_path}")

    bpy.ops.wm.open_mainfile(filepath=str(input_path))
    mesh_objs = [obj for obj in bpy.data.objects if obj.type == "MESH" and len(obj.data.vertices) > 0]
    if not mesh_objs:
        raise RuntimeError("No non-empty MESH objects found in Stage 01 blend.")

    hip_info = shift_origin_to_hip_line(mesh_objs, hip_ratio=args.hip_ratio)
    shoulder_info = refine_sparse_shoulders(
        mesh_objs=mesh_objs,
        u_min=args.shoulder_u_min,
        u_max=args.shoulder_u_max,
        min_loops=args.min_shoulder_loops,
        max_passes=args.max_subdiv_passes,
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output_path))
    print(f"[STAGE02] Hip origin alignment: {hip_info}")
    print(f"[STAGE02] Shoulder topology audit: {shoulder_info}")
    print(f"[STAGE02] Saved checkpoint -> {output_path}")


if __name__ == "__main__":
    main()
