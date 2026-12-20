---
name: ffmpeg-skill
description: Local FFmpeg / ffprobe verification and audio-video post-processing reference (powered by `npx ffmpeg-skill`).
---

# FFmpeg Skill Reference

Verified via `npx ffmpeg-skill doctor`:
- Package: `ffmpeg-skill 4.40.43` (refresh anytime via `npx ffmpeg-skill`)
- Runtime: `python 3.12.10`, `ffmpeg 9.1-full_build-www.gyan.dev`, `ffprobe 9.1-full_build-www.gyan.dev`
- Status: `94 capabilities available, 0 required missing` (optional `whisper`/`parakeet` intentionally omitted under strict 8GB RAM mode)

## Key Commands
- Doctor check: `npx --yes ffmpeg-skill doctor`
- Two-pass loudness normalize: `-14 LUFS`, `TP=-1`, `LRA=11`
- Probe video spec: `ffprobe -v error -show_entries stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration -of json <file>`
- Windows install fix (if missing): `winget install Gyan.FFmpeg`
