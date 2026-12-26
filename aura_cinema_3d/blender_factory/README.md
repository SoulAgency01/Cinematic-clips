# Aura Cinema 3D — Headless Blender (`bpy`) Character Factory

Battle-hardened 5-stage headless Blender pipeline turning raw `.glb` / `.gltf` / `.fbx` / `.obj` character meshes (including AI-generated meshes) into normalized, shoulder-refined, zero-orphan-skinned, animation-verified `.glb` assets ready for Three.js / React Three Fiber (`aura_cinema_3d`).

## Pipeline Stages

| Stage | Script | Responsibility |
| --- | --- | --- |
| **01** | `01_import_normalize.py` | Imports asset, resolves broken/relative `//Textures/...` paths to verified absolute paths and packs images (`img.pack()`), bakes wrapper transforms, aligns canonical orientation (`+Z` up, `-Y` front -> glTF `+Y` up, `+Z` forward), scales to `1.85m`, grounds feet at `Z=0`. |
| **02** | `02_prep_mesh.py` | Computes exact combined bounding box, shifts local origin strictly to the hip line (`0.52 * height`) while keeping world feet at `Z=0` (zero buried waist-high boots in Three.js), audits shoulder-band (`0.78–0.86` height) loop density via `bmesh`, and runs targeted `bmesh.ops.subdivide_edges` when `< 8` shoulder subdivisions are detected. |
| **03** | `03_rig_skin.py` | Fits & builds a programmatic Rigify `human_metarig` (with clean Mixamo/Rigify-compatible deform hierarchy fallback if Rigify is unavailable), binds via `ARMATURE_AUTO`, repairs any orphaned vertices (`total_weight < 1e-4`) onto nearest deform bone capsule segments, limits vertex influences to `<= 4`, normalizes weights, and asserts `unweighted_verts == 0`. |
| **04** | `04_action_test.py` | Locks `scene.render.fps` & `fps_base = 1.0` **before** inserting keyframes, generates clamped QC actions (`T_Pose`, `Idle`, `SwordGuard`, `HighSlash`) on NLA tracks, and renders multi-angle QC stills with engine fallback: `BLENDER_EEVEE_NEXT` -> `BLENDER_EEVEE` -> `CYCLES` (CPU) -> `BLENDER_WORKBENCH`. |
| **05** | `05_package_glb.py` | Exports Draco-enabled (when supported) / meshopt-ready `.glb` (`export_force_sampling=True`, `export_bake_anim=True`, `export_bake_anim_force_startend_keying=True`, `export_def_bones=True`), then re-imports into a fresh empty scene (`read_factory_settings(use_empty=True)`) and asserts armature, deform bones, zero unweighted verts, and baked animation span `>= 1` frame. |

## Usage

### PowerShell Orchestrator

```powershell
# Check if Blender CLI is detected (safe/non-fatal if absent)
.\aura_cinema_3d\blender_factory\run_blender_factory.ps1 -CheckOnly

# Run full 01 -> 05 pipeline
.\aura_cinema_3d\blender_factory\run_blender_factory.ps1 `
  -InputAsset .\raw\hero.fbx `
  -CharacterName hero `
  -Fps 30
```

### Direct Headless `blender` Invocations

```powershell
blender --background --python aura_cinema_3d/blender_factory/01_import_normalize.py -- --input hero.fbx --output _work/01.blend
blender --background --python aura_cinema_3d/blender_factory/02_prep_mesh.py -- --input _work/01.blend --output _work/02.blend
blender --background --python aura_cinema_3d/blender_factory/03_rig_skin.py -- --input _work/02.blend --output _work/03.blend
blender --background --python aura_cinema_3d/blender_factory/04_action_test.py -- --input _work/03.blend --output _work/04.blend --preview-dir _work/qc --fps 30
blender --background --python aura_cinema_3d/blender_factory/05_package_glb.py -- --input _work/04.blend --output output/hero.glb --report-json output/hero.qc.json
```

## Syntax Verification

```powershell
.\venv\Scripts\python.exe -m py_compile `
  aura_cinema_3d/blender_factory/01_import_normalize.py `
  aura_cinema_3d/blender_factory/02_prep_mesh.py `
  aura_cinema_3d/blender_factory/03_rig_skin.py `
  aura_cinema_3d/blender_factory/04_action_test.py `
  aura_cinema_3d/blender_factory/05_package_glb.py
```
