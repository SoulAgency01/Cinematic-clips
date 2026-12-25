# Aura Cinema 3D — Series & Biome Pipeline

Build multi-arc vertical cinema episodes (`1080×1920 @ 30fps`) powered by reusable `BiomeDNA` worlds, instant runtime mood swaps, and deterministic Wave 2B combat choreography.

## 1. Launch Biomes

Three art-directed flagship worlds ship in `aura_cinema_3d/biomes/` and are registered in `aura_cinema_3d/world/BiomeRegistry.ts`:

| ID | Archetype | Default Mood | Key Traits |
| --- | --- | --- | --- |
| `grand_arena` | `arena` | `crimson_eclipse` | 10 fluted/chipped columns, crimson banners, 6 blazing braziers, stadium tiers, ash embers |
| `arcane_academy` | `courtyard` | `moonlit_mist` | Veined mirror marble, gothic colonnades, glowing amber lancets, academy spires, arcane motes |
| `twilight_square` | `street` | `twilight_rain` | Timber-framed townhouses, `fbm` rain puddles & ripples, hanging lanterns, rain streaks |

Every biome reserves a guaranteed obstacle-free `combatClearRadius` center arena for actors and combat staging.

## 2. Forge a New Biome

Generate, steer by keywords, validate, write JSON, and auto-register in `BiomeRegistry.ts` with one CLI command:

```bash
# List registered biomes, archetypes, and moods
npx tsx aura_cinema_3d/scripts/forge_biome.ts --list

# Dry-run validation & DNA inspection (writes nothing)
npx tsx aura_cinema_3d/scripts/forge_biome.ts \
  --id obsidian_sanctum \
  --name "Obsidian Sanctum" \
  --archetype cavern \
  --prompt "obsidian lava dragon temple eclipse" \
  --dry-run

# Create & auto-register a new biome JSON
npx tsx aura_cinema_3d/scripts/forge_biome.ts \
  --id frozen_citadel \
  --name "Frozen Citadel" \
  --archetype courtyard \
  --mood moonlit_mist \
  --seed 4096 \
  --radius 3.4 \
  --prompt "frozen ice moon temple rain"
```

Supported archetypes: `arena`, `courtyard`, `street`, `cavern`, `throne`, `forest`.  
Supported moods: `twilight_rain`, `crimson_eclipse`, `golden_dusk`, `fog_silhouette`, `moonlit_mist`.

## 3. Preview Biomes in Remotion

Use `BiomeTurntablePreview` (`aura_cinema_3d/world/BiomeStudio.tsx`) once wired in `src/Root.tsx`:
- Default playback runs `120` frames (`4` presets × `30` frames): `establishing`, `low_reflection`, `fog_silhouette`, `combat_overhead`.
- Pass `props` to lock onto any single angle or test a 1-line mood swap:

```bash
npx remotion still src/index.ts BiomeTurntablePreview out/arena_est.png \
  --props='{"biomeId":"grand_arena","angle":"establishing","quality":"studio_laptop"}'

npx remotion still src/index.ts BiomeTurntablePreview out/academy_dusk.png \
  --props='{"biomeId":"arcane_academy","moodOverride":"golden_dusk","angle":"low_reflection"}'
```

## 4. Author Multi-Arc Episodes

Author episode JSON scripts conforming to `SeriesEpisodeScript` in [seriesSchema.ts](file:///c:/cinematic_clips/aura_cinema_3d/series/types/seriesSchema.ts):
- Group shots into `arcs[]`, each declaring a `defaultBiomeId` and optional `defaultMood`.
- Override `biomeId`, `moodOverride`, or `fogSilhouetteIntensity` per shot without duplicating world geometry.
- Schedule `combatEvents[]` (`slash_arc`, `blade_clash`, `hitstop`, `shockwave`, `aura_burst`, `impact_flash`, `camera_shake`, `lightning_strike`) inside `combatClearRadius`.
- Attach `dialogue[]` cues with frame bounds, emphasis styling, and lipsync JSON references.
