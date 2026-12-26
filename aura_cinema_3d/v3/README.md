# Aura Cinema 3D Engine — v3 Architecture & Wave 3B Production Guide

Deterministic anime/manhwa 3D combat engine layered cleanly on top of Wave 2A (`world/`) and Wave 2B (`combat/`) with zero `useFrame` loops, zero unseeded `Math.random()`, and `--gl=angle` WebGL2 stability on 8 GB Windows laptops.

---

## Wave 3A Module Overview (`aura_cinema_3d/v3/`)

| Folder | Module | Role |
| --- | --- | --- |
| `types/` | `celAndTsl.ts`, `spacingAndStory.ts`, `mocapAndFace.ts`, `index.ts` | Contracts for `CelStyleProfile`, `SpacingRule`, `Epic45sScript`, `MoodKeyframe`, `DialogueCue`, `TechniqueCardCue`, `ActTitleCue`, `SwordArrayWindow`, `BeamSliceSplitEvent`, `DelayedMultiSlashEvent`, `BreathMistWindow`, ARKit-52, and TSL shader presets. |
| `shaders/` | `AnimeCelMaterial.ts`, `AntiWashoutGuard.ts`, `FaceShadowRamp.ts`, `InvertedHullOutline.tsx` | 3-band `NearestFilter` anime cel terminator (`onBeforeCompile`), `maxVfxTintBlend <= 0.28` + `rim_preserved` hit-flash anti-washout protection, angle-aware face decal stabilizer, and screen-constant clip-space `BackSide` inverted-hull outlines. |
| `kinematics/` | `SpacingGuard.ts`, `FootPlantLock.ts`, `ReachClampIK.ts`, `PacingRhythm.ts` | Weapon-tiered XZ separation (`1.85m / 2.45m / 2.95m`) with lateral bypass arc for `nine_heavens_void_severance`, `y = 0` boot-sole floor-contact clamping, reach-compensated shoulder pitch/lean, and anime anticipation–snap–hold curves. |
| `vfx/` | `AwakeningPulseWave.tsx`, `FloatingSwordArray.tsx`, `BreathMistAndAura.tsx`, `BeamSliceSplitVfx.tsx`, `DelayedMultiSlashBurst.tsx` | Permanently mounted, `visible`-toggled 3D set-piece shaders: crystal shockwave & mandala pulse, 9-sword imperial halo, 70mm cold breath mist, crimson beam cleave into two diverging curved halves, and back-turned `*CLINK*` + 14-slash burst. |
| `director/` | `EpicStagePool.tsx`, `EpicCameraDirector.tsx`, `MoodTransitionController.ts`, `ReactHygieneGuard.ts` | Permanently mounted Three.js stage pool, 45s story camera director (dialogue close-ups, 70mm breath portrait, wide sword halo, cleave orbit, `*CLINK*` scabbard frame, pillar/brazier occlusion guard), smooth `MoodKeyframe` evaluator, and 6-light/envelope hygiene guards. |
| `adapters/` | `MocapBakeImporter.ts`, `Audio2FaceAdapter.ts`, `ARKitToFaceDecal.ts` | Zero-local-PyTorch offline Remotion playback adapters for Colab T4 GVHMR/ExMR `.glb` + manifest bakes and 30fps `py_audio2face` ARKit-52 curves (see `v3/adapters/README.md`). |

Additional Wave 3 subsystems used by `Wave3BEpic45s`:
- **HUD Overlays (`aura_cinema_3d/hud/`)**: `RiveHudBridge.tsx` (optional `.riv` bridge with crisp vector SVG fallback), `TechniqueCardOverlay.tsx`, `ManhwaCaptions.tsx`, `CinematicLetterbox.tsx`, and `ActTitleCard.tsx`.
- **Forward TSL / WGSL Library (`aura_cinema_3d/tsl/`)**: Node-descriptor AST & WGSL emitters (`tslCelToon`, `tslOutlinePass`, `tslVatDecoder`, `tslParticleCompute`) ready for `three@r170+` WebGPU upgrades while production stays on `--gl=angle` WebGL2.

---

## Wave 3B Production Composition (`Wave3BEpic45s`)

- **Script**: `aura_cinema_3d/projects/wave3b_sword_grandmaster/wave3b_epic_script.json` (`1,350` frames @ `30fps` = `45.0s`, `grand_arena`, `studio_laptop`).
- **Component**: `aura_cinema_3d/projects/wave3b_sword_grandmaster/Wave3BEpic45s.tsx` (mounts `<EpicStagePool />` inside `<ThreeCanvas>` plus 2D cinema/impact/HUD overlays and `1332..1350` fade-to-black curtain).
- **Audio & Lip-Sync**: `public/aura_3d_test/wave3b_master_45s.wav` (`renders/aura_v_3d_test/wave3b_master_45s.wav`), `wave3b_audio_envelope.json`, and Rhubarb `lipsync/line_01.lipsync.json`..`line_05.lipsync.json`.

---

## Running `render_wave3b_chunked.ps1`

To avoid Chromium WebGL memory bloat on 8 GB RAM laptops, `Wave3BEpic45s` bundles once and renders in 3 separate 450-frame muted chunks (`0-449`, `450-899`, `900-1349`), checks each chunk log for `X4000` / GLSL shader errors, stitches with FFmpeg `-c:v copy`, and muxes the mastered 48 kHz stereo WAV:

```powershell
# Default studio_laptop quality render (45.0s -> renders/aura_v_3d_test/wave3b_sword_grandmaster_45s.mp4)
.\aura_cinema_3d\scripts\render_wave3b_chunked.ps1

# Reuse existing remotion-tmp/w3b_bundle after re-running, or target ultra_cinematic
.\aura_cinema_3d\scripts\render_wave3b_chunked.ps1 -SkipBundle
.\aura_cinema_3d\scripts\render_wave3b_chunked.ps1 -QualityProfile ultra_cinematic
```

Outputs:
- Bundle: `remotion-tmp/w3b_bundle/`
- Chunks & logs: `renders/aura_v_3d_test/wave3b_chunks/chunk_01.mp4`..`chunk_03.mp4` (`chunk_01.log`..`chunk_03.log`)
- Final muxed video: `renders/aura_v_3d_test/wave3b_sword_grandmaster_45s.mp4`
