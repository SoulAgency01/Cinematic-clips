# 02 — Seedance-First Free I2V Waterfall Prompts (`aura_v_20s`)

**Drop Folder:** `aura_cinema/projects/aura_v_20s/shots_video/` (`C01.mp4`–`C11.mp4`)  
**Auto-Normalize & Color-Match Command:**  
`.\venv\Scripts\python.exe aura_cinema\scripts\check_drops.py --crop-watermark 1.06 --match-grade`  
**Clip Lengths:** `4s` each, except **`C07.mp4` = `5s`** (`0.0–1.8s` drives `S10`; calm tail `2.8–3.8s` is reused for `S14`). `M01.png` is a static hand-inked Manga Impact PNG (`kind: image`), not an I2V clip.

## Mode B+ Free Generator Waterfall Routing (Run Top-to-Bottom)

| Priority Tier | Free Tool | Daily Free Budget | Best For |
|---|---|---|---|
| **Tier 1 (Primary — Run First Until Cap)** | **Dreamina (`Seedance 2.5`)** | Daily refreshing free credits | Dynamic wide shots, crowd physics, shockwave blasts & camera arcs (`C01`, `C02`, `C03`, `C08`, `C10`) |
| **Tier 2 (Auto-Fallback 1 When Seedance Caps)** | **Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`)** | ~50 free credits/day | Seamless backup for both action and mid-shots |
| **Tier 3 (Overflow Fallback 2 When Flow Caps)** | **Kling (`Kling Video 3.0 Omni / 4.0`)** | Daily / monthly free credits | **Top fallback for tight facial micro-acting, eye darts & smirks (`C04`, `C05`, `C06`, `C07`, `C09`, `C11`)** |

## Cross-Generator Consistency Directives (Prevent Visual Drift!)
- **Always prepend/keep:** `"preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), beveled 3D stylized shading, and exact character outfits from input image."`
- **Camera Speed Locking:** Specify `"slow steady cinema push-in"` or `"stabilized crane momentum"` — avoid chaotic handheld wording that causes different models to mismatch motion energy.
- **Seedance Tip:** Mention exact physics direction (`"left-to-right debris"`, `"radial shockwave dome outward"`); keep prompt concise and physical.
- **Flow Tip:** Keep camera verbs crisp (`"crane downward along pointing hand"`); lock character stillness during dead-silence beats (`C05`, `C07`).
- **Kling Tip:** Flag micro-acting (`"eyes dart sharply left then right"`, `"one mouth corner curls into half-smirk"`) and avoid inventing new objects mid-shot.
- **`C02.png` Anti-Warp Reminder:** The glowing crimson **`TRAITOR`** stone carvings are **already baked into `C02.png`** — instruct I2V ONLY to animate footsteps, puddle ripples, and rim glow!

## Global Negative Prompt (Paste into Negative / Avoid field if available)
```text
photorealistic human skin, morphing outfits, extra limbs, warped helmet visors, misspelled text, floating disconnected wheat straw, flickering windows, sudden style shift, jittery camera shake, black bars, watermark, subtitles
```

---

### `C01.mp4` — High OTS King Pointing Crane-Down (`4s`, `S01`–`S02`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C01.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), beveled 3D stylized shading, and exact character outfits. Commanding high over-the-shoulder push-in with stabilized crane momentum starting behind the colossal King's crimson velvet shoulder and outstretched pointing arm, smoothly craning downward along the line of his pointed hand toward the rain-slick cobblestone square below where dark-navy and gold Royal Guards and crowd ring around Pip and Renn. Cool mist drifts past glowing amber windows, subtle fabric sway, zero sudden cuts.
```

### `C02.mp4` — Baked Crimson `TRAITOR` Cobblestones & Dual Aura (`4s`, `S03`–`S05`, Bass Drop #1)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C02.png` *(TRAITOR already baked — animate ONLY footsteps, ripples & rim glow!)*
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber windows (#ff8f1f), character outfits, and the already-carved crimson stone letters "TRAITOR" strictly locked with zero warping or respelling. Low-angle steady push-in toward Pip behind the glowing stone mark while wet puddles ripple faintly. Camera pulls back and pans smoothly left as Renn steps calmly beside Pip in his olive sweater and crimson scarf. In the final second, only the existing crimson grooves pulse bright white-hot as electric-blue dual rim aura wisps erupt upward around both figures.
```

### `C03.mp4` — Wide Translucent Shockwave Dome (`4s`, `S06`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C03.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber windows (#ff8f1f), and beveled 3D stylized armor/outfits. High-angle wide dynamic pullback as the giant translucent white-blue shockwave energy dome expands explosively outward from centered Renn and Pip. Radial spray, mist, and blue-white energy rings blast villagers and flanking dark-navy and gold Royal Guards backward shielding visored helmets against gale force. Slate-roof townhouses and glowing amber windows stay rock-solid.
```

### `C04.mp4` — Tight Side-Profile Renn Wheat Straw (`4s`, `S07`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C04.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber rim highlight (#ff8f1f), and Renn's exact olive sweater, crimson scarf, and golden wheat straw. Locked tight side-profile close-up as Renn calmly chews the wheat straw in unbothered composure while post-shockwave debris and crisp horizontal pale-gold spark streaks fly left-to-right across the dark sky. Scarf tails and wavy brown hair whip briskly in the blast wind while his eyes stay steady and relaxed.
```

### `C05.mp4` — Tight Front Close-Up Pip Nervous (`4s`, `S08`, Dead Silence #1)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C05.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber bokeh windows (#ff8f1f), flour specks on cheek, and Pip's puffy white baker's hat and beige apron. Eerie dead-silence stillness with tiny slow steady push-in on Pip's tight close-up. His wide nervous eyes dart sharply left then right checking unseen guards before snapping tense toward Renn while his lips whisper fast ("Bro, keep walking."), shoulders hunching slightly. Background completely steady.
```

### `C06.mp4` — Low-Angle Towering King Snarl (`4s`, `S09`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C06.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, glowing amber eyes (#ff9c1a), crimson gold-embroidered robe, heavy gold chain, red diamond pendant, and chunky faceted crown. Continuous menacing low-angle steady push-in rising toward a tight snarling close-up as the King roars ("You don't even know what he DID."). Blazing amber eyes flare brighter, geometric dark beard and jaw articulate powerfully, mist swirls past gold lapels, zero anatomy warping.
```

### `C07.mp4` — Tight Front Deadpan Renn (`5s`, `S10` + Reused Tail `S14`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C07.png`
- **Duration Note:** Generate **`5s`**! First segment (`0.0–1.8s`) drives `S10`; calm tail (`2.8–3.8s`) is reused for `S14`.
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber window bokeh (#ff8f1f), olive sweater, crimson scarf, gold brooch, and wheat straw. Five-second steady slow front push-in: Seconds 0-2 hold Renn in icy deadpan composure, slightly raised skeptical brows, minimal lip motion on "What'd WE do?". Seconds 2-5 settle effortlessly into a quiet unbothered listening stare with gentle breathing, tiny hair sway, and delicate pale-gold vertical spark embers drifting softly upward in the bokeh behind him.
```

### `C08.mp4` — High Diagonal OTS Overlooking Guards → King (`4s`, `S12`–`S13`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C08.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber square windows (#ff8f1f), Pip and Renn's exact foreground silhouettes, and dark-navy/gold Royal Guard armor. Stabilized sweeping cinema crane-arc gliding smoothly from the high diagonal over-the-shoulder vantage over 15-20 armored guards snapping gold-tipped spears into stance, sweeping down-center into a symmetrical low-angle hero view peering up between glowing amber windows toward the colossal King silhouette in mist.
```

### `C09.mp4` — Medium-Tight Front Shot Pip Banter (`4s`, `S15`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C09.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) lighting, warm amber window bokeh (#ff8f1f), and Pip's puffy white baker's hat, cream tunic, flour specks, and stitched apron. Relaxed steady medium-tight front shot with subtle camera breathe as Pip leans slightly left toward off-camera Renn delivering casual banter ("He told me to bring you in for waking that dragon."). Expressive eyebrows lift, small exasperated head shake, open palm gesturing naturally near chest, crisp stylized lip motion.
```

### `C10.mp4` — Dedicated Steep Top-Down Two-Shot (`4s`, `S16`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C10.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) wet cobblestone lighting, warm amber edge reflections (#ff8f1f), and exact outfits of Renn (left) and Pip (right). Overhead 90-degree vertical bird's-eye camera floating slowly upward with gentle counter-clockwise drift. Subtle breeze ripples Renn's crimson scarf tail while wet stone puddles shimmer softly. Symmetrical clean composition, zero facial or body warping.
```

### `C11.mp4` — Dedicated Tight Close-Up Renn Smirk (`4s`, `S17`, `"And?"`)
- **Tier 1 (Primary):** Dreamina (`Seedance 2.5`) | **Tier 2 (Fallback 1):** Google Flow (`Veo 3.1 Lite / Omni Flash 1.2`) | **Tier 3 (Fallback 2 — Top Facial Acting):** Kling (`Kling Video 3.0 Omni / 4.0`)
- **Input Image:** `shots_keyframes/C11.png`
```text
Preserve exact start-frame twilight-indigo (#131b3a) vignette, cool electric-blue rim (#5bc0ff), warm amber window bokeh (#ff8f1f), olive knit collar, gold brooch, and wheat straw. Intimate slow steady cinema push-in holding tight on Renn's front portrait. Calm half-lidded eyes lock straight at camera as one mouth corner curves effortlessly upward into a cool amused half-smirk on "And?", tilting the golden wheat straw smoothly upward. Delicate rim sheen glints once across his wavy brown hair, zero distortion.
```

---

## Quick Verify + Auto-Ingest + Grade Match

```powershell
# Unpack Colab ZIPs + normalize C01-C11.mp4 (crop corner marks + smooth cross-model luminance jumps)
.\venv\Scripts\python.exe aura_cinema\scripts\check_drops.py --crop-watermark 1.06 --match-grade
```
