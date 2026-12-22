# 02 — I2V Waterfall Prompts (`aura_v_20s`)

**Drop Folder:** `aura_cinema/projects/aura_v_20s/shots_video/` (`C01.mp4`–`C11.mp4`)  
**Target Spec:** `9:16` vertical, `1080x1920 @ 30fps CFR` (auto-normalized by `python aura_cinema/scripts/check_drops.py --crop-watermark 1.06`)  
**Clip Lengths:** `4s` each, except **`C07.mp4` = `5s`** (first portion drives `S10`; calm tail `2.8–3.8s` is reused for `S14`). `M01.png` is a static manga impact PNG (`kind: image`), not an I2V video.

## Free Generator Waterfall Rules

| Lane | Clips | Primary | Fallback 1 | Fallback 2 |
|---|---|---|---|---|
| **Action / VFX / Wide / Camera-Arc** | `C01`, `C02`, `C03`, `C08`, `C10` | **Google Flow** (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Dreamina** (`Seedance 2.5`) | **Kling** (`Kling 4.0` / `3.0`) |
| **Facial Acting / Close-Ups / Smirks** | `C04`, `C05`, `C06`, `C07`, `C09`, `C11` | **Google Flow** (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Kling** (`Kling 4.0` / `3.0`) | **Dreamina** (`Seedance 2.5`) |

## Global Negative Prompt (Paste into Negative / Avoid field if available)
```text
photorealistic human skin, morphing outfits, extra limbs, warped helmet visors, misspelled text, floating disconnected wheat straw, flickering windows, sudden style shift, jittery camera shake, black bars, watermark, subtitles
```

---

### `C01.mp4` — High OTS King Pointing Crane-Down (`4s`, `S01`–`S02`)
- **Lane:** Action / Wide / Camera-Arc
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Dreamina (`Seedance 2.5`) | **Fallback 2:** Kling (`Kling 4.0` / `3.0`)
- **Input Image:** `shots_keyframes/C01.png`
```text
Commanding high over-the-shoulder push-in starting behind the colossal King's crimson velvet shoulder and outstretched pointing arm, smoothly craning downward along the line of his pointed hand toward the rain-slick twilight-indigo cobblestone square below where dark-navy and gold armored Royal Guards and crowd ring around Pip and Renn. Cool mist drifts past glowing amber square windows, subtle fabric sway, stabilized cinema crane momentum, zero sudden cuts.
```

### `C02.mp4` — Baked Crimson `TRAITOR` Cobblestones & Dual Aura (`4s`, `S03`–`S05`, Bass Drop #1)
- **Lane:** Action / VFX / Camera-Arc
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Dreamina (`Seedance 2.5`) | **Fallback 2:** Kling (`Kling 4.0` / `3.0`)
- **Input Image:** `shots_keyframes/C02.png`
```text
Low-angle cinematic push-in toward Pip behind the glowing etched crimson stone letters "TRAITOR" — keep the carved letters strictly locked, razor-sharp, and perfectly spelled T-R-A-I-T-O-R on the wet cobblestones with zero warping. Camera smoothly pulls back and pans slightly left to reveal Renn stepping calmly beside Pip in his olive sweater and crimson scarf. In the final second, the glowing crimson stone runes surge bright white-hot as electric-blue dual aura wisps erupt upward around both silhouettes. Rain puddle ripples, high-energy cinema rhythm.
```

### `C03.mp4` — Wide Translucent Shockwave Dome (`4s`, `S06`)
- **Lane:** Action / VFX / Wide / Camera-Arc
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Dreamina (`Seedance 2.5`) | **Fallback 2:** Kling (`Kling 4.0` / `3.0`)
- **Input Image:** `shots_keyframes/C03.png`
```text
High-angle wide dynamic pullback as a gigantic translucent white-blue shockwave energy dome expands explosively across the twilight-indigo cobblestone square from centered Renn and Pip. Spray, mist, and blue-white energy rings blast outward throwing villagers and flanking dark-navy and gold Royal Guards backward shielding visored helmets against howling gale force. Slate-roof townhouses and warm amber windows hold rock-solid in background framing.
```

### `C04.mp4` — Tight Side-Profile Renn Wheat Straw (`4s`, `S07`)
- **Lane:** Facial Acting / Close-Up
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C04.png`
```text
Locked tight side-profile close-up of Renn calmly chewing the golden wheat straw in total unbothered composure while swirling post-shockwave debris and crisp horizontal pale-gold spark streaks fly swiftly left-to-right across the dark twilight background. Crimson scarf tails and wavy brown hair whip briskly in the blast wind while his eyes stay steady and relaxed. Subtle amber rim light flicker, smooth cinema slow-motion poise.
```

### `C05.mp4` — Tight Front Close-Up Pip Nervous (`4s`, `S08`, Dead Silence #1)
- **Lane:** Facial Acting / Close-Up
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C05.png`
```text
Eerie dead-silence stillness with tiny micro-drift push-in on Pip's tight front close-up. His wide nervous eyes dart sharply left then right checking unseen guards before snapping tense toward Renn as his lips deliver a fast whispered line ("Bro, keep walking."), shoulders hunching slightly and puffy white baker's hat tilting subtly. Crisp flour specks on cheek locked cleanly, soft warm amber bokeh background completely steady.
```

### `C06.mp4` — Low-Angle Towering King Snarl (`4s`, `S09`)
- **Lane:** Facial Acting / Close-Up
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C06.png`
```text
Continuous menacing low-angle push-in ascending smoothly toward the colossal King culminating in a snarling close-up as he roars fury down at the square ("You don't even know what he DID."). Blazing amber-yellow eyes flare brighter with glowing bloom, heavy geometric dark beard and jaw articulating strongly, crimson gold-embroidered robe lapels swelling in swirling twilight mist. Chunky gold crown and glowing red diamond chest pendant glint sharply, zero anatomy distortion.
```

### `C07.mp4` — Tight Front Deadpan Renn (`5s`, `S10` + Reused Tail `S14`)
- **Lane:** Facial Acting / Close-Up
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C07.png`
- **Duration Note:** Generate **`5s`**! First section (`0.0–1.8s`) drives `S10` deadpan question (`"What'd WE do?"`); calm settling tail (`2.8–3.8s`) is reused cleanly in `blueprint.json` for `S14` calm listening beat with pale-gold vertical sparks.
```text
Five-second controlled front push-in: Seconds 0-2 hold Renn in razor-deadpan composure, slightly raised skeptical brows and wheat straw angled down-right as his lips move minimally on "What'd WE do?" while faint ambient energy hums along his crimson scarf edge. Seconds 2-5 settle effortlessly into a quiet unbothered listening stare with gentle breathing, tiny head tilt, subtle wind lifting wavy brown hair ends, and delicate pale-gold vertical spark embers drifting softly upward in dark indigo bokeh behind him.
```

### `C08.mp4` — High Diagonal OTS Overlooking Guards -> King (`4s`, `S12`–`S13`)
- **Lane:** Action / Wide / Camera-Arc
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Dreamina (`Seedance 2.5`) | **Fallback 2:** Kling (`Kling 4.0` / `3.0`)
- **Input Image:** `shots_keyframes/C08.png`
```text
Sweeping cinema camera-arc gliding smoothly from the high diagonal over-the-shoulder vantage behind Pip and Renn overlooking the dense formation of 15 to 20 dark-navy and gold armored Royal Guards snapping upright gold-tipped spears into guard stance, sweeping down-center into a symmetrical low-angle hero view peering up between warm amber glowing townhouse windows toward the towering colossal King silhouetted in swirling twilight mist.
```

### `C09.mp4` — Medium-Tight Front Shot Pip Banter (`4s`, `S15`)
- **Lane:** Facial Acting / Close-Up
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C09.png`
```text
Relaxed steady front medium-tight shot with gentle subtle camera breathe as Pip leans slightly left toward off-camera Renn delivering casual animated banter ("He told me to bring you in for waking that dragon."). Expressive eyebrows lift, small exasperated head shake, open palm gesturing naturally near his beige stitched apron while the puffy white baker's hat shifts softly. Crisp stylized lip motion, warm amber square window bokeh steady behind.
```

### `C10.mp4` — Dedicated Steep Top-Down Two-Shot (`4s`, `S16`)
- **Lane:** Action / Wide / Camera-Arc
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Dreamina (`Seedance 2.5`) | **Fallback 2:** Kling (`Kling 4.0` / `3.0`)
- **Input Image:** `shots_keyframes/C10.png`
```text
Overhead 90-degree vertical bird's-eye camera floating smoothly upward with razor-gentle counter-clockwise drift looking straight down onto Renn (left) and Pip (right) standing calm on glistening purple-blue twilight-indigo cobblestones. Crisp subtle breeze ripples the tail of Renn's crimson scarf and gentle puddles shimmer softly with warm amber edge reflections from nearby townhouse windows. Ultra-clean symmetrical composition, zero warping.
```

### `C11.mp4` — Dedicated Tight Close-Up Renn Smirk (`4s`, `S17`, `"And?"`)
- **Lane:** Facial Acting / Close-Up / Smirk
- **Primary:** Google Flow (`Veo 3.1 Lite` / `Omni Flash 1.2`) | **Fallback 1:** Kling (`Kling 4.0` / `3.0`) | **Fallback 2:** Dreamina (`Seedance 2.5`)
- **Input Image:** `shots_keyframes/C11.png`
```text
Intimate ultra-subtle cinema push-in holding tight on Renn's front portrait. Calm half-lidded eyes lock straight on camera as one corner of his mouth curves effortlessly upward into a cool amused half-smirk on the punchline "And?", tilting the golden wheat straw smoothly upward. Delicate cool electric-blue rim sheen shimmers once across his wavy brown hair and cheekbone against rich warm amber townhouse window bokeh. Unforgettable effortless charisma, zero distortion.
```

---

## Quick Verification After Each Drop Batch

```powershell
# Normalize dropped videos to 1080x1920 @ 30fps CFR (add --crop-watermark 1.06 if tool adds corner watermark)
python aura_cinema/scripts/check_drops.py --project aura_cinema/projects/aura_v_20s --crop-watermark 1.06
```
