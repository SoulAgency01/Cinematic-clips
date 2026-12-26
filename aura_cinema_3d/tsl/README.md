# `aura_cinema_3d/tsl` — Three.js TSL Node Descriptor & WGSL Emitter Library

Forward-compatible **Three.js Shading Language (TSL)** node graph AST builders, deterministic **WGSL** shader emitters, and optional dynamic runtime binders aligned 1-to-1 with Three.js `r170+` (`three/tsl` & `three/webgpu`) while compiling cleanly with **zero external module errors** under the workspace's pinned `three@0.169.0` + `@types/three@0.169.0` build.

---

## Why Wave 3 Production Renders Stay on `--gl=angle` WebGL2

1. **Pinned Dependency Matrix**: The workspace runs `three@0.169.0`, `@types/three@0.169.0`, `@react-three/fiber@8.17.10`, `@react-three/postprocessing@2.16.3`, and `@remotion/three@4.0.550`. Three.js `0.169.0` does **not** ship public `three/tsl` or `three/webgpu` TypeScript ambient declarations, and `@react-three/fiber@8` targets `WebGLRenderer`.
2. **Deterministic Headless Rendering**: Remotion headless Chromium rendering on Windows/ANGLE (`--gl=angle`) is battle-tested and deterministic across all existing Wave 1–3 GLSL shaders (`WeatheringMaterial.ts`, `skyDomeShader.ts`, `groundReflectionShader.ts`, `HitFlashAndSparks.tsx`, `ImpactFramesShader.tsx`).
3. **GLSL / `onBeforeCompile` Compatibility**: Under `WebGPURenderer`, `ShaderMaterial`, `RawShaderMaterial`, and `onBeforeCompile` are unsupported and silently fall back or fail. Migrating prematurely would break production cel/weathering/combat passes.
4. **Zero-Breakage Bridge**: Every file in `aura_cinema_3d/tsl/` avoids static `import ... from 'three/tsl'` or `'three/webgpu'`. Today it provides pure TypeScript descriptors, WGSL specs, and deterministic CPU/buffer helpers; when the repo upgrades to `three@r170+`, callers pass the dynamically imported modules into `tryBindThreeTsl*` without rewriting shader contracts.

---

## Modules & `TSL_PRESET_BUILDERS` Registry

All presets are keyed by `TslShaderPresetId` (`aura_cinema_3d/v3/types/celAndTsl.ts`) in `TSL_PRESET_BUILDERS`:

| Preset ID | Module | Core Deliverable |
| --- | --- | --- |
| `tsl_cel_toon` | `tslCelToon.ts` | 3-band `NearestFilter` step cel-ramp, ILM channel mask (`r` spec / `g` shadow / `b` ramp / `a` outline), Fresnel rim with hard `maxVfxTintBlend <= 0.28` ceiling preserving dark robes/obsidian armor. |
| `tsl_outline` | `tslOutlinePass.ts` | `inverted_hull` clip-space `w`-compensated screen-constant extrusion (`BackSide`) + `screen_edge` 3×3 Sobel depth & view-normal composite pass. |
| `tsl_vat_cloth` | `tslVatDecoder.ts` | Houdini/Blender VAT 3.0 Half-Float EXR decoder: `uv1` (`channel = 1`) with `NearestFilter`, half-texel row alignment `(frame + 0.5) / frameCount`, bbox displacement decode, octahedral alpha normal & orthonormal TBN reconstruction. |
| `tsl_compute_sparks` | `tslParticleCompute.ts` | `@compute @workgroup_size(64)` deterministic PCG-hashed 3D noise force-field, gravity, exponential drag, floor bounce, and velocity-stretched spark quads with `posVelStrideFloats = 8` (32 bytes = `2 × vec4<f32>`). |

---

## Storage & Texture Contracts

- **Compute Particle Stride (`PARTICLE_POS_VEL_STRIDE_FLOATS = 8`)**:
  - Floats `[0..2]`: `position.xyz` (world space)
  - Float `[3]`: `ageSec`
  - Floats `[4..6]`: `velocity.xyz` (m/s)
  - Float `[7]`: `seed` (`[0, 1)`)
- **VAT 3.0 Texture Rules**:
  - Always sample `uv1` (`uv(1)` / `TEXCOORD_1`) with `NearestFilter`, `generateMipmaps = false`, and `NoColorSpace` (`configureVatTextureSampling(tex)`).
- **VFX Washout Guard (`maxVfxTintBlend <= 0.28`)**:
  - Matches `DEFAULT_CEL_STYLE_PROFILE.maxVfxTintBlend` (`0.28`) so dark obsidian armor and midnight cultivation robes retain silhouette contrast during high-energy clashes.

---

## Full WebGPU Upgrade Path (Post-Wave 3)

When upgrading the project to `three@0.170+` (recommended `r180+`) + React Three Fiber v9+:

1. **Upgrade Packages**: Bump `three` and `@types/three` to a WebGPU-typed release and verify `isWebGpuSupported()` (`navigator.gpu`) in target render nodes (keeping `--gl=angle` WebGL2 as automatic fallback).
2. **Switch Renderer & Pipeline**:
   - Replace `new THREE.WebGLRenderer(...)` with `new WebGPURenderer({ antialias: true })` and call `await renderer.init()` before first render.
   - Replace `EffectComposer` passes with `new RenderPipeline(renderer)` + `pass(scene, camera)` + `mrt({ output, normalView })`.
3. **Bind Live TSL Materials & Compute**:
   ```ts
   import { TSL_PRESET_BUILDERS } from '../tsl';

   // Dynamically load r170+ modules in WebGPU builds:
   const tslMod = await import('three/tsl');
   const webgpuMod = await import('three/webgpu');

   const cel = TSL_PRESET_BUILDERS.tsl_cel_toon.tryBind(tslMod, undefined, {
     webgpuModule: webgpuMod,
     albedoMap,
     ilmMap,
   });
   const sparks = TSL_PRESET_BUILDERS.tsl_compute_sparks.tryBind(tslMod, {
     maxParticles: 250_000,
     elementColorHex: '#3bd6ff',
   }, { webgpuModule: webgpuMod });

   // Per frame (after await renderer.init()):
   // renderer.compute(sparks.computeNode);
   // renderer.render(scene, camera);
   ```
4. **Port Legacy GLSL**: Migrate `WeatheringMaterial.ts`, `skyDomeShader.ts`, and `groundReflectionShader.ts` to TSL `Fn` graphs so one pipeline targets both WebGPU and its automatic WebGL2 fallback.
