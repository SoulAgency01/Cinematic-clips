---
name: aura-hybrid-editor
description: Orchestrates Aura Hybrid Studio Pillar #1 (Editing) using Remotion 2D components, editingTokens, editManifestSchema, and finish_hybrid_edit.py for >= 01:40 vertical episodes and smoke tests.
---

# Aura Hybrid Editor (House-Style Orchestrator)

Use this skill whenever assembling, polishing, validating, or finishing a **Soul Frames / Aura Hybrid Studio** vertical episode (`1080×1920 @ 30fps`) inside `aura_hybrid_ltx/`.

## Core Editing Grammar
1. **Triple-Hook Structure (`>= 01:40` / `>= 3,000f`):**
   - **0.0s Opener Hook** (`<= 1.5s`): Open on kinetic title, action punch, or paradox line—never dead air.
   - **50s–62s Mid-Clip Re-Hook**: Reset attention with a reveal cut, `equation_hud` flash, or `split_eye_cut`.
   - **Final `<= 5.0s` Cliffhanger Button**: Sharp `0.22s` silence drop → reveal beat → **Soul Frames** end card.
2. **Pattern-Interrupt Cadence:** Avoid `> 4.5s` without a cut, zoom punch, speed ramp, caption emphasis, or diegetic math flash.
3. **Signature Impact Rhythm:**
   - **0.22s Silence Drop** (`silenceDrops[]`): Snap BGM to literal `0` volume before climax/reveal words.
   - **0.13s Black Star-Glint** (`4f @ 30fps`) immediately followed by a **2-frame impact flash** (`crimson_ink` or `electric_cyan_void`).
   - **3-Beat Witness Rhythm** (`split_eye_cut` / `reaction_inset`): `0.45–0.65s` per reaction beat.
4. **Diegetic Exploit Math (`equation_hud`):** Keep formulas crisp (`0.8–1.2s`), positioned inside `EDITING_TOKENS.safeAreas.hudBand` (`top: 176`, `right < 905`).
5. **Word-Pop Captions (`WordPopCaptionLayer`):** Keep strictly inside `EDITING_TOKENS.safeAreas.captionBand` (`bottom: 585`, `left: 64`, `right: 195`). Never overlap `hudBand` or counters.
6. **Pure 2D Determinism:** Never import Three.js, `<ThreeCanvas>`, `useFrame()`, `Date.now()`, or `Math.random()` inside `aura_hybrid_ltx/`.

## Module Chain
- **Tokens:** `aura_hybrid_ltx/editing/editingTokens.ts` (colors, springs, `EASE_OUT_EXPO`, 9:16 safe areas)
- **Schema & Lint:** `aura_hybrid_ltx/editing/editManifestSchema.ts`
- **2D Modules:** `aura_hybrid_ltx/remotion/components/`
  - `KineticTitleAndExploitHud.tsx` (mask reveals, `equation_hud`, `TechniqueCardOverlay`)
  - `WordPopCaptionLayer.tsx` (active-word karaoke pop captions)
  - `BeatCutAndRhythmFX.tsx` (zoom punch, `trauma²` shake, 2f impact flash, `0.13s` star-glint, `split_eye_cut`, speed-line grain)
  - `CountdownAndBrandCard.tsx` (drift-free digit counter `10G→50G→100G` + Soul Frames intro/end card)
  - `AudioMixLayer.tsx` (multi-stem ducking + literal `0` silence drops)
- **Compositor:** `aura_hybrid_ltx/remotion/HybridLtxTemplate.tsx`

## Standard CLI Workflow (8 GB RAM Safe)
1. **Validate manifest:**
   `.\node_modules\.bin\tsx.cmd aura_hybrid_ltx\editing\validateEditManifest.ts <manifest.json>`
2. **Finish & render (resumable 450-frame chunks + two-pass `-14.0 LUFS` / `-1.0 dBFS TP`):**
   `.\venv\Scripts\python.exe aura_hybrid_ltx\editing\finish_hybrid_edit.py --manifest <manifest.json> --render-chunks --chunk-size 450 --resume --out renders\<out>.mp4`
3. **Fast voice/mix swap (`<10s`, no video re-render):**
   `.\venv\Scripts\python.exe aura_hybrid_ltx\editing\finish_hybrid_edit.py --manifest <manifest.json> --remux-audio-only --out renders\<out>.mp4`
4. **Automated QA (`ffprobe` + single `4×3` contact sheet):**
   `.\venv\Scripts\python.exe aura_hybrid_ltx\editing\verify_edit.py --video renders\<out>.mp4 --manifest <manifest.json> --sheet renders\<out>_sheet.png`

## Paired Skills
Consult `.agents/skills/`: `remotion-best-practices`, `remotion-markup`, `remotion-captions`, `animation-principles`, `beat-sync-editing`, `short-form-video`, `caption-animation`, `kinetic-typography`, `countdown-video`, `logo-animation`, `youtube-intro-outro`, `color-motion`, `shot-composition`, `motion-art-direction`, `motion-background`.
