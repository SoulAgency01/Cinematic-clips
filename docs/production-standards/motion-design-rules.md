# Motion Design Rules (Extracted from `haidrrrry/claude-remotion-skill`)

Source: `remotion-motion-graphics` (copied to `.gemini/skills/remotion-motion-graphics/`).

## Non-Negotiable Animation Laws
1. **No linear interpolation**: Every `interpolate()` uses an explicit easing curve; entrances prefer `spring()`. Always clamp with `extrapolateLeft: "clamp"` and `extrapolateRight: "clamp"`.
2. **2–3 property entrances**: Combine opacity + `translateY` + `scale` (never lone fade-ins).
3. **Stagger timing**: Offset lists, words, cards, and rays by 3–6 frames.
4. **Faster exits than entrances**: Exits take ~10 frames vs ~20 frames for entrances.
5. **Five-layer stack** (bottom → top): background mesh/plate → assets → HUD/graphics/captions → color grade → grain + vignette.
6. **Ken Burns on every still**: Smooth eased scale (1.0 → 1.08+) + subtle directional pan.
7. **Idle breathing**: Elements visible >2s get subtle sin-wave micro-motion.
8. **FPS-derived timing**: Derive frame durations from `fps` via `useVideoConfig()`, never hardcoded magic numbers.
9. **Centralized theme**: All colors, easings, spring presets, and font stacks live in `src/theme.ts`.
10. **Render → Inspect → Fix loop**: Extract still frames / contact sheets (`scripts/qa_contact_sheet.py`), inspect visually, fix issues, re-render.

## Pacing & Sound Targets
- First movement within **15 frames**.
- New visual element at least every **90 frames** (3s at 30fps).
- Contrast fast motion with holds (**15–20 still frames**).
- Place entrance SFX **2–3 frames early** before the visual peak lands.
- Voiceover sits **10–15 dB above** music bed; duck the bed under VO (never duck VO).
- **Two-pass FFmpeg loudness mastering**: Target **-14 LUFS integrated**, true peak **≤ -1 dBTP**, verified with `ebur128`.
- 9:16 vertical safe zone: keep critical HUD banners and kinetic captions strictly inside the middle ~75% vertically and clear of right-side action buttons.
