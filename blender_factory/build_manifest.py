#!/usr/bin/env python3
"""Option C Future-Proof Export Manifest Builder (Phase 9).

Generates blender_factory/export_manifest.json mapping every exported .glb
to its deterministic bpy generator script, PBR texture paths, Mixamo bone
list, and exact file size / polygon counts.
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "public" / "assets" / "models"
OUT_PATH = ROOT / "blender_factory" / "export_manifest.json"

SPECS = [
    {
        "glb": "hero_white.glb",
        "script": "blender_factory/build_hero_white.py",
        "role": "Lead Hero (Gojo-inspired, snow-white spiky hair, NO blindfold, obsidian coat, silver coin)",
        "textures": ["public/assets/textures/wool_fabric", "public/assets/faces/hero_white_atlas.png"],
        "rigged": True,
    },
    {
        "glb": "sidekick_black.glb",
        "script": "blender_factory/build_sidekick_black.py",
        "role": "Best Friend (Megumi-inspired, jet-black spiky hair, tactical navy jacket, satchel)",
        "textures": ["public/assets/textures/wool_fabric", "public/assets/faces/sidekick_black_atlas.png"],
        "rigged": True,
    },
    {
        "glb": "giant_titan.glb",
        "script": "blender_factory/build_giant_titan.py",
        "role": "20-ft Armored Giant & Crowned King Variant (violet-gold armor, halo, crown, cape)",
        "textures": ["public/assets/textures/violet_armor", "public/assets/textures/gold_trim", "public/assets/faces/giant_titan_atlas.png"],
        "rigged": True,
    },
    {
        "glb": "shadow_hands.glb",
        "script": "blender_factory/build_shadow_hands.py",
        "role": "Giant obsidian clawed shadow hands & ink tendrils",
        "textures": [],
        "rigged": False,
    },
    {
        "glb": "town_bridge.glb",
        "script": "blender_factory/build_town_biome.py",
        "role": "Wet reflective cobblestone bridge, slate-blue medieval houses, warm glowing windows, lanterns",
        "textures": ["public/assets/textures/cobblestone", "public/assets/textures/slate_brick"],
        "rigged": False,
    },
    {
        "glb": "citadel_gate.glb",
        "script": "blender_factory/build_town_biome.py",
        "role": "Grand medieval citadel gate with twin spire towers & glowing golden emblem",
        "textures": ["public/assets/textures/slate_brick", "public/assets/textures/gold_trim"],
        "rigged": False,
    },
]


def inspect_glb_json(glb_path: Path) -> dict:
    """Parse glTF binary header & JSON chunk cleanly with zero external deps."""
    data = glb_path.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        return {}
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A:  # 'JSON'
        return {}
    return json.loads(data[20 : 20 + chunk_len].decode("utf-8"))


def main() -> None:
    assets = []
    for sp in SPECS:
        p = MODELS_DIR / sp["glb"]
        entry = dict(sp)
        entry["glbPath"] = f"public/assets/models/{sp['glb']}"
        if p.exists():
            size_bytes = p.stat().st_size
            entry["exists"] = True
            entry["sizeBytes"] = size_bytes
            entry["sizeMB"] = round(size_bytes / (1024 * 1024), 3)
            g = inspect_glb_json(p)
            meshes = g.get("meshes", [])
            accessors = g.get("accessors", [])
            tris = 0
            for m in meshes:
                for prim in m.get("primitives", []):
                    if "indices" in prim:
                        tris += accessors[prim["indices"]].get("count", 0) // 3
            entry["meshCount"] = len(meshes)
            entry["triangleCount"] = tris
            entry["animations"] = [a.get("name") for a in g.get("animations", [])]
            skins = g.get("skins", [])
            nodes = g.get("nodes", [])
            if skins:
                entry["bones"] = [nodes[j].get("name") for j in skins[0].get("joints", [])]
            else:
                entry["bones"] = []
        else:
            entry["exists"] = False
        assets.append(entry)

    manifest = {
        "schemaVersion": "1.0",
        "engineOption": "B_to_C_Ready",
        "blenderFactoryDir": "blender_factory/",
        "colabNotes": "Each generator script is deterministic & self-contained; run blender --background --python <script> on Colab T4 for Option C Cycles/Eevee native renders with zero asset rebuild.",
        "assets": assets,
    }
    OUT_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[MANIFEST] Wrote {OUT_PATH} ({len(assets)} assets mapped)")


if __name__ == "__main__":
    main()
