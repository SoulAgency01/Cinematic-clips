# Aura 3D Engine — `VoiceDNA` Studio Operator Manual

Cross-episode character voice consistency powered by declarative `VoiceDNA` JSON profiles (`aura_cinema_3d/voices/*.json`).

## 3-Step Workflow

### 1. Design Your Cast Once (Free Colab T4 / Kaggle T4×2)
Open [`colab/aura_voice_studio.ipynb`](../../colab/aura_voice_studio.ipynb) on a free T4 GPU:
- **Cell 1 (`Qwen3-TTS 1.7B VoiceDesign`)**: Reads each `VoiceDNA.voiceDesignPrompt` and produces a permanent 10s `ref_voice.wav` seed clip (`renn_ref.wav`, `pip_ref.wav`, `king_ref.wav`, `vaelen_ref.wav`, `malakor_ref.wav`). Save them once to Google Drive.
- **Cell 2 (`Chatterbox TTS` + `Qwen3-TTS Base` backup)**: Reads any episode's `dialogue_script.json` + locked `ref_voice.wav` clips, synthesizes **3 seeded acting takes per cue**, and renders inline `<audio>` audition players.
- **Cell 3 (Optional Secret Weapon)**: Use **Orpheus TTS 3B** for `<laugh>`, `<sigh>`, `<gasp>`, `<chuckle>` tags or **Seed-VC** to map your own 3-second phone voice delivery onto any character's timbre.
- **Cell 4 (Acoustic Mastering + Export)**: Applies each character's `acousticChain` EQ/reverb/loudness normalization and downloads `voice_takes_<project_id>.zip`.

### 2. Drop Winning Takes (or Run Local `VoiceStudio`)
- **Cloud Drop (Recommended):** Extract winning takes to `renders/voice_takes/<project_id>/line_01.wav` … `line_06.wav` (gitignored).
- **Optional Local API Hook:** If [`debpalash/VoiceStudio`](https://github.com/debpalash/VoiceStudio) is running locally at `http://localhost:3900`, [`voice_studio_client.py`](./voice_studio_client.py) routes synthesis straight through `/v1/audio/speech` (with a fast `1.5s` health check timeout so offline runs never stall).

### 3. Build Local Master + Automatic `rhubarb.exe` Lip-Sync
```powershell
.\venv\Scripts\python.exe aura_cinema_3d\scripts\build_wave4b_audio.py
```
Automatic 3-tier resolution per character:
1. `renders/voice_takes/wave4b/line_0X.wav` (cloud Colab/Kaggle export)
2. Local `VoiceStudio` (`http://localhost:3900`)
3. Expressive multi-voice local neural fallback (`edge_tts` distinct voices -> `System.Speech` -> formant) sculpted through each character's `VoiceDNA.acousticChain` EQ, pitch/formant shift, reverb, and compression.
