# Production Standards & Style Bible — Dark Cultivation 2.5D Engine

Adapted selectively from `29Sandesh/antigravity-animated-shorts` (`references/STYLE_BIBLE.md`) for Dark Korean Manhwa × Cultivation 2.5D Shorts (1080×1920, 30fps).

## Format & Pacing
- **Canvas**: 1080×1920 vertical (9:16), 30 fps.
- **Voice onset**: Dialogue begins within frames 1–4 (no dead intro, no logo bumper).
- **Cadence**: Fast, crisp narration (~3.4–4.0 words/s) with tight pauses (<0.25s gaps between phrases).
- **Motion discipline**:
  - Holds occupy a large portion of screen time; fast camera moves use **ease-out bursts** (peak velocity at frame 1 of the move, decaying over ~8–10 frames).
  - Never use hard unmotivated jumps; pair major beat shifts with **3-frame hit-stop + 1-frame flash** or **6–8 frame crossfades**.
  - Slow Ken Burns push-ins keep held artwork alive.
- **Impact hierarchy**: Each scene has at most one primary accent glow (Antique Gold `#D4AF37`, Tribulation Cyan `#00E5FF`, or Blood-Qi Crimson `#FF2A4B`) against Obsidian glass (`rgba(8, 10, 18, 0.86)`).

## Audio & Loudness Targets
- **Integrated loudness**: `-14.0 LUFS` (±1.5 LU) for YouTube Shorts / Reels / TikTok delivery.
- **True peak**: `≤ -1.0 dBTP` (two-pass FFmpeg `loudnorm`, verified via `ebur128=peak=true`).
- **Music ducking**: Background bed sits ~10–15 dB below speech (hard-ducked up to `-20 dB` under key dramatic lines via sidechain or timed envelope keyed from word timestamps).
- **Character FX separation**: Keep narration crisp and central (`protagonist`); use resonant low-end pitch/echo (`ancient_god`) and metallic high-pass (`system`) sparingly so intelligibility stays high.

## Visual Inspection Checklist (`qa_contact_sheet.py`)
- [ ] All HUD banners sit inside top safe zone (`y: 160–420px`, below status bar, clear of right icons).
- [ ] All kinetic captions sit inside lower-third safe zone (`y: 1200–1370px`, strictly above YouTube Shorts' bottom 28% description bar at `y ≥ 1382px` and left of the right-side action buttons at `x ≥ 910px`).
- [ ] No unplanned black frames (`mean luma < 0.04`), unplanned white flashes (`mean luma > 0.93`), or frozen spans `≥ 12` frames (excluding intentional 3-frame hit-stops).
- [ ] Deep shadows keep lifted obsidian color separation (never flat crushed clipping across the whole frame) with subtle corner vignette darkening.
- [ ] Final rendered MP4 verified with `ffprobe` (1080×1920, 30fps, audio stream present, duration > 0) and `ebur128`.
