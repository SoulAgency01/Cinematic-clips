# 01 — Nano Banana Keyframes (`aura_v_20s`)

**Target Format:** `9:16` Vertical (`1080x1920`), **Output Folder:** `aura_cinema/projects/aura_v_20s/shots_keyframes/`  
**Style Lock:** Beveled Roblox-meets-Cinema 3D stylized render, twilight-indigo wet cobblestone square (`#131b3a`), dark slate-roof medieval townhouses with warm amber/yellow square glowing windows (`#ff8f1f` / `#ffd24a`), crisp dual-tone rim lighting, cinematic volumetric mist, shallow depth of field, zero photorealism, zero text watermarks.

> **Workflow Tip:** Generate the **4 Master Cast Anchors** first, then attach the matching cast anchor image(s) as visual references in Nano Banana / Gemini when generating `C01.png`–`C11.png` so outfits, proportions, and faces stay 100% locked across every cut.

---

## Global Style Suffix (Append if your tool drops style consistency)

```text
beveled Roblox-meets-Cinema 3D stylized character animation frame, smooth chamfered blocky silhouettes with high-craft PBR fabrics and subtle subsurface skin shading, twilight-indigo wet cobblestone medieval town square (#131b3a), slate-roof townhouses with warm amber and yellow glowing square windows (#ff8f1f and #ffd24a), volumetric cool blue moonlight haze, crisp rim lighting, shallow depth of field, anamorphic cinema lens bokeh, vertical 9:16 framing, ultra-sharp render, no UI, no watermarks, no captions
```

---

## Part A — 4 Master Cast Anchors (Character Reference Sheets)

### `cast_renn.png` — Renn (Protagonist)
- **Use as ref for:** `C01`, `C02`, `C03`, `C04`, `C07`, `C08`, `C10`, `C11`
```text
Vertical 9:16 full-body character turnaround anchor sheet in clean neutral studio lighting on soft twilight-indigo backdrop (#131b3a). Beveled Roblox-meets-Cinema 3D stylized character: Renn, confident young hero with light warm skin, wavy brown swept hair parted slightly off-center, calm half-lidded eyes, subtle confident posture, golden wheat straw gripped loosely at the corner of his mouth. Wearing an olive-green chunky ribbed knit sweater with visible wool weave, a rich crimson-red scarf fastened with a round brushed-gold brooch and delicate gold leaf trim along the hem, dark charcoal tapered trousers, and sturdy dark leather laced boots. Crisp bevels, subtle PBR cloth texture, soft amber rim light (#ff8f1f) contrasting cool indigo fill. Show clean front 3/4 view and crisp close portrait face lock, no text, no labels.
```

### `cast_pip.png` — Pip (Nervous Baker Sidekick)
- **Use as ref for:** `C01`, `C02`, `C03`, `C05`, `C08`, `C09`, `C10`
```text
Vertical 9:16 full-body character turnaround anchor sheet in clean neutral studio lighting on soft twilight-indigo backdrop (#131b3a). Beveled Roblox-meets-Cinema 3D stylized character: Pip, expressive young baker sidekick with warm dark-brown skin, a small scatter of white flour specks dusted on his right cheek, wide worried eyes, rounded slightly shorter silhouette. Wearing a puffy white knit baker's hat slightly tilted, a cream-colored laced medieval tunic with rolled sleeves, a beige stitched canvas apron with small wooden spoon and pastry brush tucked into the front pocket, brown work trousers, and scuffed leather boots. Crisp chamfered geometry, rich fabric bump, warm amber rim highlight (#ffd24a). Front 3/4 view and expressive face close-up, no text, no labels.
```

### `cast_king.png` — The King (Colossal Antagonist)
- **Use as ref for:** `C01`, `C06`, `C08`
```text
Vertical 9:16 full-body colossal character anchor sheet in dramatic low-angle lighting against deep twilight-indigo (#131b3a). Beveled Roblox-meets-Cinema 3D stylized character: towering colossal King, intimidating broad-shouldered giant scale dwarfing normal townsfolk. Wearing a heavy crimson velvet robe richly embroidered with gold filigree patterns and wide sculpted gold lapels, a heavy layered gold chain necklace holding a glowing red diamond-cut chest pendant, and a chunky faceted golden crown inset with a large red center diamond gem. Dark geometric sculpted beard and mustache, furrowed brow, blazing glowing amber-yellow eyes (#ff9c1a) casting subtle fiery bloom onto his cheekbones. High-craft PBR velvet and brushed gold reflections, no text, no labels.
```

### `cast_guards.png` — Royal Guards (Unit Anchor)
- **Use as ref for:** `C01`, `C03`, `C08`
```text
Vertical 9:16 lineup reference sheet showing a disciplined squad of 15 to 20 dark-navy and gold armored Royal Guards standing in tight formation on twilight-indigo wet cobblestones (#131b3a). Beveled Roblox-meets-Cinema 3D stylized armor: matte dark-navy steel cuirass with raised polished gold chevron V chest plate, matching dark-navy pauldrons with gold edging, enclosed visored helmets topped with sharp gold brow bands, navy gauntlets and greaves, each guard gripping an upright tall dark-wood spear with gleaming faceted gold spear tip. Moody indigo backlighting with warm amber window bounce (#ff8f1f), crisp metal speculars, no text, no labels.
```

---

## Part B — 11 Start Keyframes (`C01.png`–`C11.png` matching `blueprint.json` `S01`–`S17`)

| File | Shots | Attached Cast Refs | Framing Role |
|---|---|---|---|
| `C01.png` | `S01`, `S02` | `cast_king`, `cast_pip`, `cast_renn`, `cast_guards` | High OTS behind colossal King pointing into square |
| `C02.png` | `S03`, `S04`, `S05` | `cast_pip`, `cast_renn` | **Baked glowing crimson `TRAITOR` cobblestones** |
| `C03.png` | `S06` | `cast_renn`, `cast_pip`, `cast_guards` | High-angle wide white-blue shockwave dome |
| `C04.png` | `S07` | `cast_renn` | Tight side-profile Renn chewing wheat straw |
| `C05.png` | `S08` | `cast_pip` | Tight front close-up Pip darting eyes nervously |
| `C06.png` | `S09` | `cast_king` | Low-angle push-in towering King blazing amber eyes |
| `C07.png` | `S10`, `S14` (tail) | `cast_renn` | Tight front deadpan Renn (`5s` clip, tail reused) |
| `M01.png` | `S11` (impact) | *(silhouette)* | **Hand-inked B&W manga impact frame + electric-blue aura** |
| `C08.png` | `S12`, `S13` | `cast_pip`, `cast_renn`, `cast_guards`, `cast_king` | High diagonal OTS overlooking 15–20 Royal Guards |
| `C09.png` | `S15` | `cast_pip` | Medium-tight front shot Pip animated banter |
| `C10.png` | `S16` | `cast_renn`, `cast_pip` | **Dedicated steep top-down two-shot** |
| `C11.png` | `S17` | `cast_renn` | **Dedicated tight close-up Renn smirk (`"And?"`)** |

---

### `C01.png` — High OTS King Pointing Into Square (`S01`, `S02`)
**Refs:** `cast_king.png`, `cast_pip.png`, `cast_renn.png`, `cast_guards.png`
```text
Vertical 9:16 high over-the-shoulder establishing shot from behind the towering colossal King's massive crimson gold-embroidered velvet shoulder and chunky golden crown corner in the foreground edge, his outstretched gloved arm pointing straight down into a sprawling twilight-indigo wet cobblestone medieval square (#131b3a). Far below between slate-roof townhouses glowing with warm amber and yellow square windows (#ff8f1f and #ffd24a), a crowd and 15 to 20 dark-navy and gold armored Royal Guards holding upright gold-tipped spears surround two tiny stylized figures — Pip in his puffy white baker's hat and Renn in his olive sweater and crimson scarf. Moody volumetric twilight mist, beveled Roblox-meets-Cinema 3D style, crisp moonlight rim edges, shallow depth of field, no text, no watermark.
```

### `C02.png` — Baked Crimson `TRAITOR` Cobblestones (`S03`, `S04`, `S05`, Bass Drop #1)
**Refs:** `cast_pip.png`, `cast_renn.png`
```text
Vertical 9:16 dramatic low-angle tracking frame angled slightly downward toward Pip standing tensely in the mid-ground (puffy white knit baker's hat, warm dark-brown skin with flour specks on right cheek, cream laced tunic, beige stitched apron with baking utensils) as wet twilight-indigo cobblestones (#131b3a) fill the lower foreground. Etched razor-sharp directly into the wet stone surface directly ahead of Pip's boots are deeply carved glowing crimson-red capital letters reading "TRAITOR" — exact crisp serif stone grooves radiating warm crimson inner glow reflected in thin puddles, exact spelling T-R-A-I-T-O-R, zero extra letters, zero distortion. To the left edge sits space for Renn stepping calmly beside him in olive sweater and crimson scarf. Warm amber square window bokeh (#ff8f1f / #ffd24a) behind, beveled Roblox-meets-Cinema 3D style, razor-sharp focus on the etched word "TRAITOR".
```
> **QA Check for `C02.png`:** Verify spelling is strictly `T-R-A-I-T-O-R` before running I2V! Baking exact text into `C02.png` prevents I2V misspelling.

### `C03.png` — Wide Translucent Shockwave Dome (`S06`)
**Refs:** `cast_renn.png`, `cast_pip.png`, `cast_guards.png`
```text
Vertical 9:16 high-angle wide action pullback over the wet twilight-indigo cobblestone square (#131b3a) at the explosive moment a giant translucent white-blue shockwave energy dome (#1d7fff / #5bc0ff with blazing white rim crest) blasts outward from centered tiny Renn and Pip. Surrounding villagers and 15 to 20 dark-navy and gold armored Royal Guards with gold chevron V chest plates and upright gold-tipped spears stagger backward shielding their visored helmets from flying spray and mist. Steep slate-roof townhouses with warm amber and yellow glowing square windows (#ff8f1f / #ffd24a) frame the symmetrical canyon street. Crisp rim lighting, beveled Roblox-meets-Cinema 3D style, grand cinema scale.
```

### `C04.png` — Tight Side-Profile Renn Wheat Straw (`S07`)
**Refs:** `cast_renn.png`
```text
Vertical 9:16 tight side-profile close-up of Renn amidst swirling post-blast debris and sleek horizontal pale-gold spark streaks tearing across dark twilight-indigo air (#131b3a). Wavy brown swept hair slightly tousled by wind, light skin, calm unbothered half-lidded eyes gazing straight ahead, golden wheat straw held steady at the corner of his mouth. Olive-green chunky ribbed knit sweater collar and flowing crimson-red scarf with polished round gold brooch and gold leaf trim sharply rim-lit with warm amber window glow (#ff8f1f) against cool blue twilight bounce. Beveled Roblox-meets-Cinema 3D style, ultra-crisp shallow depth of field.
```

### `C05.png` — Tight Front Close-Up Pip Nervous (`S08`, Dead Silence #1)
**Refs:** `cast_pip.png`
```text
Vertical 9:16 tight front close-up portrait of Pip framed chest-up during eerie dead silence. Puffy white knit baker's hat tilted slightly, warm dark-brown skin dusted with subtle white flour specks on his right cheek, wide anxious eyes darting sideways, tense lips barely parted mid-whisper ("Bro, keep walking."), cream laced tunic collar and beige stitched apron straps crisp in foreground. Background melts completely into soft deep twilight-indigo (#131b3a) and blurred warm amber square window bokeh (#ff8f1f / #ffd24a). Beveled Roblox-meets-Cinema 3D style, intimate shallow cinema depth of field, crisp cool moonlight rim on hat edge.
```

### `C06.png` — Low-Angle Towering King Snarl (`S09`)
**Refs:** `cast_king.png`
```text
Vertical 9:16 extreme low-angle close-medium hero frame looking steeply upward at the colossal King towering above the dark slate eaves and glowing warm square windows (#ffd24a) of the twilight-indigo square (#131b3a). Heavy crimson velvet gold-embroidered robe with wide gold lapels, heavy layered gold chain necklace with glowing red diamond chest pendant, chunky faceted golden crown inset with a large red center diamond gem. Dark geometric beard and snarling jaw framed by intense blazing amber-yellow glowing eyes (#ff9c1a) casting fiery bloom across his beveled brows. Swirling dark twilight mist, beveled Roblox-meets-Cinema 3D style, monumental threatening authority.
```

### `C07.png` — Tight Front Deadpan Renn (`S10` + Reused Tail `S14`)
**Refs:** `cast_renn.png`
```text
Vertical 9:16 tight front-facing medium close-up of Renn staring deadpan straight toward camera with slightly raised skeptical brows and golden wheat straw angled down-right in the corner of his mouth. Wavy brown swept hair, light skin, crisp olive-green chunky ribbed knit sweater shoulders, rich crimson-red scarf fastened with round brushed-gold brooch and gold leaf trim catching dual-tone lighting: cool twilight-indigo rim (#131b3a) plus subtle pale-gold and faint electric-blue ambient sparks drifting vertically in the dark out-of-focus background behind warm amber square window bokeh (#ff8f1f). Beveled Roblox-meets-Cinema 3D style, razor-sharp iconic hero composition.
```

### `C08.png` — High Diagonal OTS Overlooking Royal Guards (`S12`, `S13`)
**Refs:** `cast_pip.png`, `cast_renn.png`, `cast_guards.png`, `cast_king.png`
```text
Vertical 9:16 high diagonal over-the-shoulder perspective framed just behind Pip's puffy white baker's hat and Renn's wavy brown hair and crimson scarf edge in the lower foreground, looking straight across the rain-slick twilight-indigo cobblestone square (#131b3a). Below in tight symmetrical ranks stand 15 to 20 dark-navy and gold armored Royal Guards wearing gold chevron V chest plates and visored helmets with gold brow bands, holding a dense forest of upright gold-tipped spears. Towering in the far distance framed cleanly between slate-roof townhouses with warm amber and yellow glowing square windows (#ff8f1f / #ffd24a) looms the colossal crimson-robed King silhouette. Beveled Roblox-meets-Cinema 3D style, epic spatial depth.
```

### `C09.png` — Medium-Tight Front Shot Pip Banter (`S15`)
**Refs:** `cast_pip.png`
```text
Vertical 9:16 medium-tight waist-up front shot of Pip angled slightly left toward off-camera Renn, captured mid-casual banter after the tension drops: puffy white knit baker's hat, warm dark-brown skin with white flour specks on his right cheek, expressive eyebrows lifted mid-explanation, one hand gesturing casually beside his chest. Wearing cream laced tunic and beige stitched canvas apron with tiny wooden spoon and pastry brush tucked in front pocket. Soft wet twilight-indigo square (#131b3a) and glowing warm amber square window bokeh (#ff8f1f / #ffd24a) behind, beveled Roblox-meets-Cinema 3D style, clean shallow depth of field.
```

### `C10.png` — Dedicated Steep Top-Down Two-Shot (`S16`)
**Refs:** `cast_renn.png`, `cast_pip.png`
```text
Vertical 9:16 extreme steep top-down 90-degree overhead bird's-eye two-shot looking straight down onto wet purple-blue twilight-indigo cobblestones (#131b3a). Perfectly balanced side-by-side center framing: Renn on the left (wavy brown hair crown, olive-green chunky knit sweater shoulders, crimson-red scarf with gold trim draping outward) and Pip on the right (distinctive puffy white knit baker's hat, cream tunic, beige stitched apron edges). Rain-slick stone mortar lines radiate crisply beneath their dark boots with warm amber townhouse window light (#ff8f1f) pooling faintly from frame edges across wet stone puddles. Beveled Roblox-meets-Cinema 3D style, iconic minimalist symmetrical poster framing.
```

### `C11.png` — Dedicated Tight Close-Up Renn Smirk (`S17`, `"And?"`)
**Refs:** `cast_renn.png`
```text
Vertical 9:16 ultra-tight front close-up portrait of Renn filling the frame on the final punchline. Wavy brown swept hair illuminated by crisp cool electric-blue rim highlight (#5bc0ff) on one side and warm amber townhouse window bokeh (#ff8f1f) glowing softly behind the opposite shoulder. Renn lifts one corner of his mouth into a cool amused half-smirk, sharp confident half-lidded eyes locked straight at camera, golden wheat straw angled casually in his smile. Top knit collar of olive-green sweater and gleaming round brushed-gold brooch on his crimson scarf barely visible at the bottom edge. Deep #131b3a twilight vignette, shallowest cinema depth of field, beveled Roblox-meets-Cinema 3D style, unforgettable final hold.
```

---

## Part C — Hand-Inked Manga Impact Frame (`M01.png`)

### `M01.png` — Bass Drop #2 Manga Flash (`S11`, @ `11.6s`)
```text
Vertical 9:16 full-frame hand-inked black-and-white Japanese manga impact panel with stark high-contrast ink brushwork and dense cross-hatching across a dramatic perspective cobblestone medieval street. Aggressive pure black and white radial speed lines explode outward from dead center, heavy ink splatter and shattered wind streaks tearing across overhanging slate rooftops. Dead-center in stark solid black ink silhouette stand two stylized figures side-by-side (a calm taller hero silhouette and shorter round-hatted baker silhouette), violently engulfed by a jagged roaring vivid electric-blue cel-shaded flame aura (#1d7fff outer flames, #5bc0ff mid glow, blinding pure white-hot blazing inner core). Zero background color anywhere except the electric-blue aura and white-hot core. Dynamic comic key-animation impact frame, razor-sharp crisp ink linework, no speech bubbles, no text, no watermark.
```

---

## Swap for Original Series

To convert this entire `aura_v_20s` production engine into a 100% original IP series with zero timeline or prompt re-architecture, swap only the 4 Master Cast Anchor files (`cast_renn.png`, `cast_pip.png`, `cast_king.png`, `cast_guards.png`): replace Renn with an original **white-haired, no-blindfold Gojo-inspired protagonist** (icy blue eyes, sleek dark collar coat), replace Pip with a **black-haired Megumi-inspired tactical sidekick** (spiky dark hair, composed deadpan stance), and reskin the King & Guards into your original faction's boss silhouette and armor palette. Keep the exact `#131b3a` twilight cobblestone lighting, `C01–C11` camera choreography, `M01` manga flash, Bass Drop timings (`4.3s` / `11.6s`), and Dead Silence gate (`6.8s–11.6s`) untouched — every downstream I2V prompt, audio stem slot, and edit cut automatically inherits your new original cast!
