# CombatForge 3D (`aura_cinema_3d/combat`)

Deterministic, Remotion-scrubbable anime 3D combat choreography and VFX engine built directly on top of **BiomeForge (Wave 2A)** and **CinemaRenderer v2**.

## Architecture

Every module is a 100% pure deterministic function of `rawFrame`, `vfxAnimTime`, `cameraAnimTime`, and seeded PRNGs — zero `Date.now()`, zero `useFrame`, and zero unseeded `Math.random()`.

- **Split-Clock Time Dilation (`CombatCore.ts`)**
  - `validateCombatScript(script)` validates structure, fighters, beats, hit frames, slow-mo windows, floor impacts, and registered biomes.
  - `evaluateCombatFrame(script, rawFrame, audioEnvelope?)` compiles a complete `CompiledFrameState`:
    - Actor animation freezes cleanly during `hitstopFrames` (`isHitstop = true`, `hitstopProgress: 0 -> 1`) and slows during `slowMoWindow` (`slowMoFactor ?? 0.25`).
    - `cameraAnimTime = rawFrame / fps` and `vfxAnimTime = rawFrame / fps` keep advancing smoothly at 1× so cameras orbit frozen clashes while lightning crackles and reflections shimmer.
    - Tracks smooth `weaponDrawProgress` (`0` holstered → `1` wielded), 3-frame pure-white `hitFlashIntensity` (`1.0, 0.72, 0.35`), expressive `CombatExpressionId`, `eyeTrailActive`, `afterimageIntensity`, `smearIntensity`, `elementCharge`, elemental `rimTintHex`, persistent cooling `activeScars`, up to 6 pooled `dynamicLights`, and `sfxCues`.
    - For `parry_clash` beats with `hitstopFrames >= 3`, `activeImpactFrame` starts at `hf + 2` so `hf` showcases steel-on-steel crossing sparks first before punching into the impact frame inside the hitstop.
- **Cinematography (`CameraShake.ts`, `CombatCamera.tsx`)**
  - Deterministic smooth 1D value-noise camera shake scaled quadratically (`trauma^2`).
  - Supports all 8 `CameraCueKind`s: `wide_duel`, `whip_pan`, `orbit_hitstop`, `dutch_dash`, `low_hero`, `beam_clash`, `judgment_split`, `aftermath_push`.
  - Snappy `+7–10°` **Impact FOV Punch** decaying over 8 frames and Dutch roll (`±7.5°` on `dutch_dash`).
  - **Pillar/Obstacle Occlusion Guard**: clamps horizontal camera radius inside `biome.combatClearRadius + 1.35` (except high overhead shots) and runs XZ line-of-sight cylinder checks against perimeter `pillar`, `pillar_chipped`, `townhouse`, `cavern_rib`, `gothic_arch` piers, and `colonnade_span` piers — deflecting smoothly toward the nearest clear gap if occluded.
  - Macro debug zoom targets: `'renn_weapon_grip'` and `'parry_midpoint'`.
- **Stage & Permanently Mounted VFX (`CombatComposer.tsx`)**
  - Memoized `<BiomeStage />` paired with `CombatActorAdapter` and permanently mounted VFX pools (no mid-clip mount/unmount shader recompilation) plus 2D DOM finishing layers (`BiomePostOverlay`, `SpeedLinesOverlay`, `JudgmentCutScreenSplit`, `ImpactFramesOverlay`).
  - `<ThreeCanvas>` runs with `far: 120` to accommodate `DynamicSkyDome` (`radius = 75`).
- **Preview Studio (`CombatStudio.tsx`)**
  - `CombatMovePreview`: 90-frame 4-angle turntable composition for previewing any single `move` + `weapon` + `element` + `impactStyle` inside any registered `biomeId`.

## `forge_combat.ts` CLI

Generate and validate `CombatScript` JSON presets into `aura_cinema_3d/projects/<id>/combat_script.json`:

```powershell
# List presets, biomes, moods, fighters, weapons, elements, moves, and impact styles
.\node_modules\.bin\tsx aura_cinema_3d/scripts/forge_combat.ts --list

# Validate a preset without writing files
.\node_modules\.bin\tsx aura_cinema_3d/scripts/forge_combat.ts --id demo_duel --biome grand_arena --preset sword_aura_duel --fighters renn,king --dry-run

# Forge a CombatScript JSON file
.\node_modules\.bin\tsx aura_cinema_3d/scripts/forge_combat.ts --id rooftop_clash --biome twilight_square --mood twilight_rain --fighters renn,pip --preset beam_clash --element lightning_cyan --seed 404
```

Supported `--preset` values:
- `sword_aura_duel`
- `fist_brawl`
- `beam_clash`
- `judgment_finisher`

## Catalog Reference

### 17 Combat Moves (`CombatMoveId`)
`idle_combat_stance`, `punch_3hit_combo`, `uppercut_launch`, `sword_m1_4hit`, `sword_draw_slash`, `judgment_cut`, `vortex_slash_360`, `dash_blitz`, `guard_block`, `parry_counter`, `dodge_backstep`, `hit_stagger`, `knockback_slide`, `ground_slam`, `power_up_charge`, `beam_cast`, `aura_unleash`

### 4 Weapons (+ `unarmed`)
| ID | Kind | Notes |
| --- | --- | --- |
| `katana_azure` | `katana` | Round tsuba, hip scabbard holster |
| `royal_greatsword` | `greatsword` | Winged cross guard, two-handed / back socket |
| `energy_gauntlets` | `gauntlets` | Rune knuckle, dual offhand pair |
| `iron_spear` | `spear` | Collar lug, back socket |

### 5 Elemental Themes (`ElementThemeId`)
- `lightning_cyan` (`#3bd6ff` / `#0b75ff`)
- `solar_gold` (`#ffcf48` / `#ff7a14`)
- `crimson_flame` (`#ff3b28` / `#a40d1e`)
- `void_purple` (`#9b4bff` / `#4714a8`)
- `frost_blue` (`#7ce8ff` / `#2885d6`)

### 5 Impact Frame Styles (`ImpactFrameStyle`)
- `crimson_ink`
- `inverted_xray`
- `halftone_manga`
- `electric_cyan_void`
- `gold_divine_burst`
