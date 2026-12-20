# Pro Video Edit & Post-Processing Recipes

Distilled selectively from `29Sandesh/antigravity-animated-shorts` (`templates/audio/mix.py`, `references/reports/grade.md`, `references/reports/outlines.md`, `templates/bridge/lensblur.ts`).

## 1. YouTube Shorts / Reels Safe Zones (1080×1920)
| Zone | Coordinates | Notes |
|---|---|---|
| Top UI Danger | `y: 0–150px` | Status bar, search/camera icons |
| Right Action Rail | `x: 910–1080px, y: 820–1600px` | Like, comment, share, remix buttons |
| Bottom Description Danger | `y: 1382–1920px` (bottom 28%) | Channel handle, caption, audio marquee |
| **Safe Content Box** | `x: 64–880px, y: 170–1360px` | Keep HUD banners top-third, captions lower-third |

## 2. Audio Ducking & Mastering
- **Timestamp-keyed ducking**: Drive ducking from the speech word-timestamp spans (pre-roll `0.08s`, post-roll `0.12s`, fast attack `~0.07s`, smooth release `~0.45s`) so BGM dips cleanly before the syllable arrives and swells in silent beats.
- **Two-pass loudness normalization**:
  1. Measure: `ffmpeg -i mix.wav -af loudnorm=I=-14:TP=-1:LRA=11:print_format=json -f null -`
  2. Apply: `ffmpeg -i mix.wav -af loudnorm=I=-14:TP=-1:LRA=11:measured_I=...:linear=true mix_final.wav`
  3. Verify: `ffmpeg -i mix_final.wav -af ebur128=peak=true -f null -`
- **Silence check**: `silencedetect=n=-45dB:d=0.3` flags accidental dead gaps.

## 3. Dark Manhwa Ink, Contrast & Color Grading
- **Lifted obsidian blacks**: Keep shadow base slightly colored (`#080A12` / cool indigo-obsidian) rather than dead `#000000`, giving depth under atmospheric bloom.
- **Crisp ink contrast**: Character/caption outlines should stay crisp (`~3–6px` at 1080p equivalent, neutral near-black `#0B0A0C`) so foreground elements detach cleanly from blurred or glowing backgrounds.
- **Edge vignette**: Darken corners toward ~0.85× center luminance to focus attention toward the cultivator silhouette and HUD center axis.
- **Subtle film grain**: Low-opacity monochrome turbulence overlay breaks up gradient banding on dark sky/aura plates.

## 4. Background Softness (2.5D Depth Separation)
- For still manhwa plates behind crisp kinetic captions or HUD banners, apply slight radial edge darkening or subtle blur (`backdrop-filter: blur(10px)` on dark glass HUD panels) instead of expensive 3D postprocessing passes (keeps 8GB RAM laptops fast and CI renders cheap).
