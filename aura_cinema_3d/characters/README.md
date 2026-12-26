# Future Cast-Import Workflow (`CharacterSketchSpec`)

Every original **Aura 3D Engine** story converts user-supplied 2D character concept art (e.g., Nano Banana front/3-4 reference sheets) into deterministic `ActorRig` characters without touching React or Three.js engine code.

## 1. Folder Convention
Place incoming character reference sheets inside each project's `cast_refs/` directory (gitignored if large or temporary):

```text
aura_cinema_3d/projects/<story_id>/cast_refs/<char_id>.png
aura_cinema_3d/characters/<char_id>.json
```

## 2. Mapping Concept Sketches -> `CharacterDNA`
| Visual Feature in Sketch | Target `CharacterDNA` Field | Notes & Presets |
| :--- | :--- | :--- |
| Height / bulk vs baseline (`1.0`) | `scale`, `proportions.*` | Children/sidekicks `0.92-0.98`, standard heroes `1.0-1.08`, titans/kings `1.22-1.35` |
| Skin, coat, trousers, scarf, hair, iris hex | `palette.*` | Sample midtone swatch directly (avoid specular highlight white); pair dark coats `#151e3b` with restrained `rimStrength` (`<= 0.40`) |
| Hairstyle silhouette | `hairPreset` | `"swept_wavy"`, `"short_side_locks"`, `"royal_short"` |
| Headgear / crown | `hatPreset` | `"none"`, `"bakers_toque"`, `"royal_crown"` |
| Outfit layer geometry | `outfitPreset` | `"knit_scarf_casual"`, `"baker_apron_satchel"`, `"royal_velvet_robe"` |
| Story accessories | `accessories.*` | `wheatStraw`, `scarfBrooch`, `flourDust`, `apronTools`, `satchel`, `royalBeard`, `royalPendant` |
| Fantasy / combat extensions | `v3Extensions.*` | `hornStyle`, `robeHemStyle`, `pauldronStyle`, `magmaCrackHex`, `sideLockLength` |
| Eye shape & brow attitude | `faceStyle` | `"anime_cool"` (2D sclera+iris), `"vinyl_friendly"` (warm vinyl eyes), `"stern_glow"` (luminous slit gaze) |
| Surface sheen / cloth grain | `materialProfile.*` | `"knitRib"`, `"wovenLinen"`, `"royalVelvet"` + `rimColor` matching scene mood |
| Held everyday props & weapons | `sockets.*` | Attach props to `leftHandSocketChild`, `rightHandSocketChild`, `headSocketChild`, `backSocketChild` |

## 3. Minimal Registration Checklist
1. Save `aura_cinema_3d/characters/<char_id>.json` following `CharacterDNA`.
2. Verify colors stay clean under `PEACEFUL_STORY_CEL_PROFILE` (`maxVfxTintBlend <= 0.14`) and combat `AnimeCelMaterial`.
3. Reference `<char_id>` by ID inside `story_script.json` or `wave_script.json` — zero engine rewrites required.
