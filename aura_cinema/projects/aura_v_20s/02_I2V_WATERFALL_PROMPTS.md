# 02 — Flow → Kling → Hailuo Free I2V Waterfall Prompts (`aura_v_20s`)

**Drop Folder:** `aura_cinema/projects/aura_v_20s/shots_video/` (`C01.mp4`–`C11.mp4`)  
**Auto-Normalize & Per-Clip Watermark Crop:**  
`.\venv\Scripts\python.exe aura_cinema\scripts\check_drops.py --match-grade`  
*(Reads `"generator"` per clip from `quota_tracker.json`: applies `1.06x` crop ONLY to `kling` / `hailuo` clips; leaves clean `flow` clips at native `100%` framing.)*  
**Clip Lengths:** `4s` each, except **`C07.mp4` = `5s`** (`0.0–1.8s` drives `S10`; calm tail `2.8–3.8s` is reused for `S14`). `M01.png` is a static hand-inked Manga Impact PNG (`kind: image`), not an I2V clip.

## Region-Safe Free Generator Waterfall Routing (Run Top-to-Bottom)

| Priority Tier | Free Tool | Watermark | Best For |
|---|---|---|---|
| **Tier 1 (Primary)** | **Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`)** | Clean (0% crop) | All `C01–C11` shots; top motion physics & clean lighting |
| **Tier 2 (Backup 1)** | **Kling AI (`kling.ai`)** | `1.06x` crop | Strongest facial close-ups (`C04`, `C05`, `C06`, `C07`, `C09`, `C11`) & when Flow caps |
| **Tier 3 (Overflow Backup 2)** | **Hailuo AI (`hailuoai.video`)** | `1.06x` crop | Overflow when Flow & Kling cap |

*(Dreamina / Seedance is region-blocked and permanently removed.)*

## Cross-Generator Consistency Directives
- **Always keep:** `"preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), beveled 3D stylized shading, exact character outfits, and character faces from input image."`
- **Camera Speed Locking:** Use `"slow steady cinema push-in"` or `"stabilized crane momentum"`.
- **`C02.png` Anti-Warp Reminder:** Glowing crimson **`TRAITOR`** stone carvings are **already baked into `C02.png`** — animate ONLY footsteps, wet puddle ripples, and rim glow!

## Global Negative Prompt
```text
photorealistic human skin, morphing outfits, extra limbs, warped helmet visors, misspelled text, floating disconnected wheat straw, flickering windows, sudden style shift, jittery camera shake, black bars, watermark, subtitles
```

---

### `C01.mp4` — High OTS King Pointing Crane-Down (`4s`, `S01`–`S02`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C01.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), beveled 3D stylized shading, exact character outfits, and character faces. Commanding high over-the-shoulder push-in with stabilized crane momentum starting behind the colossal King's crimson velvet shoulder and outstretched pointing arm, smoothly craning downward along the line of his pointed hand toward the rain-slick cobblestone square below where dark-navy and gold Royal Guards and crowd ring around Pip and Renn. Cool mist drifts past glowing amber windows, subtle fabric sway, zero sudden cuts.
```

### `C02.mp4` — Baked Crimson `TRAITOR` Cobblestones & Dual Aura (`4s`, `S03`–`S05`, Bass Drop #1)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C02.png` *(TRAITOR already baked — animate ONLY footsteps, ripples & rim glow!)*
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber windows (#ff8f1f), character outfits, faces, and the already-carved crimson stone letters "TRAITOR" strictly locked with zero warping or respelling. Low-angle steady push-in toward Pip behind the glowing stone mark while wet puddles ripple faintly. Camera pulls back and pans smoothly left as Renn steps calmly beside Pip in his olive sweater and crimson scarf. In the final second, only the existing crimson grooves pulse bright white-hot as electric-blue dual rim aura wisps erupt upward around both figures.
```

### `C03.mp4` — Wide Translucent Shockwave Dome (`4s`, `S06`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C03.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber windows (#ff8f1f), beveled 3D stylized armor, outfits, and faces. High-angle wide dynamic pullback as the giant translucent white-blue shockwave energy dome expands explosively outward from centered Renn and Pip. Radial spray, mist, and blue-white energy rings blast villagers and flanking dark-navy and gold Royal Guards backward shielding visored helmets against gale force. Slate-roof townhouses and glowing amber windows stay rock-solid.
```

### `C04.mp4` — Tight Side-Profile Renn Wheat Straw (`4s`, `S07`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C04.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber rim highlight (#ff8f1f), and Renn's exact face, olive sweater, crimson scarf, and golden wheat straw. Locked tight side-profile close-up as Renn calmly chews the wheat straw in unbothered composure while post-shockwave debris and crisp horizontal pale-gold spark streaks fly left-to-right across the dark sky. Scarf tails and wavy brown hair whip briskly in the blast wind while his eyes stay steady and relaxed.
```

### `C05.mp4` — Tight Front Close-Up Pip Nervous (`4s`, `S08`, Dead Silence #1)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C05.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber bokeh windows (#ff8f1f), flour specks on cheek, and Pip's exact face, puffy white baker's hat, and beige apron. Eerie dead-silence stillness with tiny slow steady push-in on Pip's tight close-up. His wide nervous eyes dart sharply left then right checking unseen guards before snapping tense toward Renn while his lips whisper fast ("Bro, keep walking."), shoulders hunching slightly. Background completely steady.
```

### `C06.mp4` — Low-Angle Towering King Snarl (`4s`, `S09`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C06.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, glowing amber eyes (#ff9c1a), crimson gold-embroidered robe, heavy gold chain, red diamond pendant, chunky faceted crown, and King's exact face. Continuous menacing low-angle steady push-in rising toward a tight snarling close-up as the King roars ("You don't even know what he DID."). Blazing amber eyes flare brighter, geometric dark beard and jaw articulate powerfully, mist swirls past gold lapels, zero anatomy warping.
```

### `C07.mp4` — Tight Front Deadpan Renn (`5s`, `S10` + Reused Tail `S14`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C07.png`
- **Duration Note:** Generate **`5s`**! First segment (`0.0–1.8s`) drives `S10`; calm tail (`2.8–3.8s`) is reused for `S14`.
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber window bokeh (#ff8f1f), and Renn's exact face, olive sweater, crimson scarf, gold brooch, and wheat straw. Five-second steady slow front push-in: Seconds 0-2 hold Renn in icy deadpan composure, slightly raised skeptical brows, minimal lip motion on "What'd WE do?". Seconds 2-5 settle effortlessly into a quiet unbothered listening stare with gentle breathing, tiny hair sway, and delicate pale-gold vertical spark embers drifting softly upward in the bokeh behind him.
```

### `C08.mp4` — High Diagonal OTS Overlooking Guards → King (`4s`, `S12`–`S13`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C08.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), Pip and Renn's exact foreground silhouettes, and dark-navy/gold Royal Guard armor. Stabilized sweeping cinema crane-arc gliding smoothly from the high diagonal over-the-shoulder vantage over 15-20 armored guards snapping gold-tipped spears into stance, sweeping down-center into a symmetrical low-angle hero view peering up between glowing amber windows toward the colossal King silhouette in mist.
```

### `C09.mp4` — Medium-Tight Front Shot Pip Banter (`4s`, `S15`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C09.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber window bokeh (#ff8f1f), and Pip's exact face, puffy white baker's hat, cream tunic, flour specks, and stitched apron. Relaxed steady medium-tight front shot with subtle camera breathe as Pip leans slightly left toward off-camera Renn delivering casual banter ("He told me to bring you in for waking that dragon."). Expressive eyebrows lift, small exasperated head shake, open palm gesturing naturally near chest, crisp stylized lip motion.
```

### `C10.mp4` — Dedicated Steep Top-Down Two-Shot (`4s`, `S16`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C10.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) wet cobblestone lighting, warm amber edge reflections (#ff8f1f), and exact outfits and faces of Renn (left) and Pip (right). Overhead 90-degree vertical bird's-eye camera floating slowly upward with gentle counter-clockwise drift. Subtle breeze ripples Renn's crimson scarf tail while wet stone puddles shimmer softly. Symmetrical clean composition, zero facial or body warping.
```

### `C11.mp4` — Dedicated Tight Close-Up Renn Smirk (`4s`, `S17`, `"And?"`)
- **Tier 1 (Primary):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 2 (Backup 1 — Strong Facial Acting):** Kling AI | **Tier 3 (Overflow):** Hailuo AI
- **Input Image:** `shots_keyframes/C11.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) vignette, cool electric-blue rim (#5bc0ff), warm amber window bokeh (#ff8f1f), olive knit collar, gold brooch, wheat straw, and Renn's exact face. Intimate slow steady cinema push-in holding tight on Renn's front portrait. Calm half-lidded eyes lock straight at camera as one mouth corner curves effortlessly upward into a cool amused half-smirk on "And?", tilting the golden wheat straw smoothly upward. Delicate rim sheen glints once across his wavy brown hair, zero distortion.
```
