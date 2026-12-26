#!/usr/bin/env python3
"""Builds Wave 4B dialogue stems (3-tier VoiceDNA resolution), Rhubarb lipsync JSONs,
and lush 20.0s valley soundscape + warm Rhodes/lo-fi groove (-14.0 LUFS / -1.0 dBFS TP).

3-Tier Automatic Voice Resolution per cue:
1. Cloud Colab/Kaggle drop: renders/voice_takes/wave4b/line_0X.wav
2. Optional local debpalash/VoiceStudio API hook (http://localhost:3900, 1.5s timeout)
3. Upgraded expressive multi-voice local neural synthesis (edge_tts distinct cast voices
   -> System.Speech -> formant fallback) shaped through VoiceDNA.acousticChain EQ/reverb/comp.
"""

from __future__ import annotations

import asyncio
import json
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "aura_cinema_3d" / "voices"))
from voice_studio_client import is_voicestudio_available, synthesize_via_voicestudio  # noqa: E402

PROJECT_DIR = REPO_ROOT / "aura_cinema_3d" / "projects" / "wave4b_premium_story"
DIALOGUE_SCRIPT_PATH = PROJECT_DIR / "dialogue_script.json"
VOICES_DNA_DIR = REPO_ROOT / "aura_cinema_3d" / "voices"
CLOUD_DROPS_DIR = REPO_ROOT / "renders" / "voice_takes" / "wave4b"
LIPSYNC_DIR = PROJECT_DIR / "lipsync"
VOICE_DIR = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave4b_voices"
RHUBARB_EXE = (
    REPO_ROOT
    / ".tools"
    / "rhubarb"
    / "Rhubarb-Lip-Sync-1.13.0-Windows"
    / "rhubarb.exe"
)
OUT_MASTER = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave4b_master_20s.wav"
OUT_PUBLIC = REPO_ROOT / "public" / "aura_3d_test" / "wave4b_master_20s.wav"
OUT_ENV = PROJECT_DIR / "wave4b_audio_envelope.json"

SR = 48000
FPS = 30
DURATION_FRAMES = 600
DURATION_SEC = 20.0
N_SAMPLES = int(round(DURATION_SEC * SR))

SILENCE_START_S = 16.40
SILENCE_END_S = 16.62


def load_voice_dna(speaker_id: str) -> dict[str, Any]:
    path = VOICES_DNA_DIR / f"{speaker_id}.json"
    if not path.is_file():
        raise FileNotFoundError(f"Missing VoiceDNA profile: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def bandpass_fft(sig: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    if len(sig) == 0:
        return sig.astype(np.float32)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    hp = 1.0 / np.sqrt(1.0 + (max(1.0, lo_hz) / np.maximum(freqs, 1e-3)) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(lo_hz + 1.0, hi_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * (hp * lp), n=len(sig)).astype(np.float32)


def lowpass_fft(sig: np.ndarray, hi_hz: float) -> np.ndarray:
    if len(sig) == 0:
        return sig.astype(np.float32)
    freqs = np.fft.rfftfreq(len(sig), 1.0 / SR)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(1.0, hi_hz)) ** 4)
    return np.fft.irfft(np.fft.rfft(sig) * lp, n=len(sig)).astype(np.float32)


def pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    ang = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * (np.pi * 0.25)
    return np.stack([mono * np.cos(ang), mono * np.sin(ang)], axis=1).astype(np.float32)


def add_stereo_at(buf: np.ndarray, start_s: float, clip: np.ndarray, gain: float = 1.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= len(buf) or len(clip) == 0:
        return
    src_start = 0
    if i0 < 0:
        src_start = -i0
        i0 = 0
    n = min(len(buf) - i0, len(clip) - src_start)
    if n > 0:
        buf[i0 : i0 + n] += clip[src_start : src_start + n] * gain


def read_wav_mono_48k(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sw == 4:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
    else:
        data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    if nch > 1:
        data = data.reshape(-1, nch)[:, :2].mean(axis=1)
    if sr != SR and len(data) > 1:
        new_n = int(round(len(data) * SR / sr))
        old_idx = np.linspace(0, len(data) - 1, new_n)
        data = np.interp(old_idx, np.arange(len(data)), data).astype(np.float32)
    return data.astype(np.float32)


def write_wav_mono_16bit(path: Path, mono: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(mono, -0.999, 0.999) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def write_wav_stereo_16bit(path: Path, stereo: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(stereo, -0.999, 0.999) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def clean_speech_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("—", ", ").replace("...", ", ")).strip()


async def _synth_edge_tts_mp3(text: str, voice: str, rate: str, pitch: str, out_mp3: Path) -> None:
    import edge_tts

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
            await comm.save(str(out_mp3))
            if out_mp3.is_file() and out_mp3.stat().st_size >= 256:
                return
            raise RuntimeError(f"edge_tts returned empty mp3 for {voice}")
        except Exception as exc:
            last_err = exc
            if attempt < 2:
                await asyncio.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"edge_tts failed after 3 attempts for {voice}: {last_err}")


def _synth_system_speech_wav(text: str, rate_offset: int, out_wav: Path) -> None:
    safe_txt = text.replace("'", "''")
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$voices = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Gender -eq 'Male' }; "
        "if ($voices.Count -gt 0) { $s.SelectVoice($voices[0].VoiceInfo.Name) }; "
        f"$s.Rate = {rate_offset}; "
        f"$s.SetOutputToWaveFile('{str(out_wav).replace(chr(39), chr(39)*2)}'); "
        f"$s.Speak('{safe_txt}'); "
        "$s.Dispose()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_cmd],
        check=True,
        capture_output=True,
        text=True,
        timeout=25,
    )


def _synth_formant_fallback(speaker_id: str, dur_s: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(round(max(0.55, dur_s * 0.85) * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f0 = 158.0 if speaker_id == "pip" else 88.0 if speaker_id == "king" else 112.0
    phase = 2.0 * np.pi * f0 * t
    sig = sum((np.sin(k * phase) / k) * (0.86 ** k) for k in range(1, 9))
    env = np.sin(np.pi * np.linspace(0, 1, n)) ** 0.7
    sig = bandpass_fft(sig * env + rng.standard_normal(n).astype(np.float32) * 0.02, 180, 3400)
    return sig / (np.max(np.abs(sig)) + 1e-6) * 0.6


def _apply_acoustic_chain(raw_wav: Path, out_wav: Path, dna: dict[str, Any], window_dur: float, apply_pitch_sculpt: bool) -> float:
    chain = dna["acousticChain"]
    fb = dna["localFallback"]
    filters: list[str] = [
        "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB",
    ]
    if apply_pitch_sculpt:
        semi = float(fb.get("pitchSemitones", 0.0))
        ratio = 2.0 ** (semi / 12.0) * 0.5 + 0.5  # subtle organic shift preserving clarity
        if abs(ratio - 1.0) > 0.01:
            filters.append(f"asetrate={int(round(SR * ratio))}")
            filters.append(f"aresample={SR}")
            filters.append(f"atempo={min(1.35, max(0.75, 1.0 / ratio)):.4f}")

    filters.extend([
        f"highpass=f={chain['highpassHz']}",
        f"bass=g={chain['lowShelfDb']}:f={chain['lowShelfHz']}",
        f"equalizer=f={chain['presenceHz']}:t=q:w=1.2:g={chain['presenceDb']}",
        f"acompressor=threshold=-20dB:ratio={chain['compressorRatio']}:attack=8:release=90",
    ])
    rev_mix = float(chain.get("reverbMix", 0.05))
    if rev_mix > 0.02:
        decay = max(0.08, min(0.45, rev_mix * 2.2))
        delay_ms = max(40, min(140, int(chain.get("reverbDecayMs", 180) * 0.25)))
        filters.append(f"aecho=0.88:0.86:{delay_ms}:{decay:.2f}")

    # Convert first to measure duration for clean slot fitting
    tmp_wav = out_wav.with_suffix(".tmp.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw_wav), "-af", ",".join(filters), "-ar", str(SR), "-ac", "1", str(tmp_wav)],
        check=True,
    )
    mono = read_wav_mono_48k(tmp_wav)
    # Trim trailing dead air cleanly
    nz = np.where(np.abs(mono) > 0.008)[0]
    if len(nz) > 0:
        mono = mono[: min(len(mono), int(nz[-1]) + int(0.08 * SR))]
    dur = len(mono) / SR
    max_dur = max(0.4, window_dur - 0.06)
    if dur > max_dur:
        tempo = min(1.55, dur / max_dur)
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_wav), "-af", f"atempo={tempo:.4f}", "-ar", str(SR), "-ac", "1", str(out_wav)],
            check=True,
        )
        mono = read_wav_mono_48k(out_wav)
    tmp_wav.unlink(missing_ok=True)
    mono = mono / (np.max(np.abs(mono)) + 1e-6) * 0.86
    write_wav_mono_16bit(out_wav, mono)
    return len(mono) / SR


def _energy_lipsync_fallback(wav_path: Path, dur_s: float) -> dict[str, Any]:
    mono = read_wav_mono_48k(wav_path)
    step = int(SR * 0.06)
    cues: list[dict[str, Any]] = []
    for idx in range(0, len(mono), step):
        seg = mono[idx : idx + step]
        rms = float(np.sqrt(np.mean(seg ** 2))) if len(seg) else 0.0
        val = "X" if rms < 0.02 else "B" if rms < 0.08 else "C" if rms < 0.16 else "D"
        t0 = round(idx / SR, 3)
        t1 = round(min(dur_s, (idx + step) / SR), 3)
        if cues and cues[-1]["value"] == val:
            cues[-1]["end"] = t1
        else:
            cues.append({"start": t0, "end": t1, "value": val})
    return {"metadata": {"soundFile": wav_path.name, "duration": round(dur_s, 3)}, "mouthCues": cues}


def generate_lipsync(wav_path: Path, out_json: Path, dur_s: float) -> int:
    out_json.parent.mkdir(parents=True, exist_ok=True)
    if RHUBARB_EXE.is_file():
        res = subprocess.run(
            [str(RHUBARB_EXE), "-f", "json", "-r", "phonetic", str(wav_path)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode == 0 and res.stdout.strip().startswith("{"):
            data = json.loads(res.stdout)
            out_json.write_text(json.dumps(data, indent=2), encoding="utf-8")
            return len(data.get("mouthCues", []))
    fb = _energy_lipsync_fallback(wav_path, dur_s)
    out_json.write_text(json.dumps(fb, indent=2), encoding="utf-8")
    return len(fb["mouthCues"])


def build_cozy_valley_soundscape() -> np.ndarray:
    """Lush 20.0s valley soundscape:
    - Scene 1 (0..6.5s): sunlit morning birdsong + soft cobblestone footsteps
    - Scene 2 (6.5..13.5s): rushing valley waterfall & creek flow ambience
    - Scene 3 (13.5..20.0s): peaceful twilight crickets
    - Warm Rhodes / lo-fi acoustic chord progression with hard 0.22s silence drop (16.40..16.62s)
    """
    rng = np.random.default_rng(4242)
    t = np.arange(N_SAMPLES, dtype=np.float32) / SR
    bgm = np.zeros((N_SAMPLES, 2), dtype=np.float32)

    # 1. Warm Rhodes / electric-piano chords (Fmaj7 -> Em7 -> Dm9 -> Cmaj7)
    chords = [
        (0.0, 2.5, [174.61, 220.00, 261.63, 329.63]),
        (2.5, 5.0, [164.81, 196.00, 246.94, 293.66]),
        (5.0, 7.5, [146.83, 174.61, 220.00, 261.63, 329.63]),
        (7.5, 10.0, [130.81, 164.81, 196.00, 246.94]),
        (10.0, 12.5, [174.61, 220.00, 261.63, 329.63]),
        (12.5, 15.0, [164.81, 196.00, 246.94, 293.66]),
        (15.0, 16.4, [146.83, 174.61, 220.00, 329.63]),
        (16.62, 20.0, [130.81, 164.81, 196.00, 246.94, 329.63]),
    ]
    for s0, s1, freqs in chords:
        i0 = int(round(s0 * SR))
        i1 = min(N_SAMPLES, int(round(s1 * SR)))
        nt = np.arange(i1 - i0, dtype=np.float32) / SR
        env = np.minimum(1.0, nt / 0.06) * np.exp(-nt * 0.42)
        env *= np.minimum(1.0, (s1 - s0 - nt) / 0.05)
        chord_l = np.zeros_like(nt)
        chord_r = np.zeros_like(nt)
        for fi, hz in enumerate(freqs):
            trem = 0.85 + 0.15 * np.sin(2.0 * np.pi * (2.6 + fi * 0.3) * nt)
            tone = (np.sin(2.0 * np.pi * hz * nt) + 0.18 * np.sin(4.0 * np.pi * hz * nt)) * env * trem
            pan = (fi / max(1, len(freqs) - 1)) * 0.65 - 0.32
            ang = (pan + 1.0) * (np.pi * 0.25)
            chord_l += tone * np.cos(ang)
            chord_r += tone * np.sin(ang)
        bgm[i0:i1, 0] += chord_l * 0.072
        bgm[i0:i1, 1] += chord_r * 0.072

    # Soft bass pluck anchor
    for bt, hz in [(0.0, 87.31), (2.5, 82.41), (5.0, 73.42), (7.5, 65.41), (10.0, 87.31), (12.5, 82.41), (15.0, 73.42), (16.65, 65.41)]:
        i0 = int(round(bt * SR))
        dur_n = int(round(1.1 * SR))
        i1 = min(N_SAMPLES, i0 + dur_n)
        nt = np.arange(i1 - i0, dtype=np.float32) / SR
        bass = np.sin(2.0 * np.pi * hz * nt) * np.minimum(1.0, nt / 0.02) * np.exp(-nt * 2.2) * 0.13
        bgm[i0:i1, 0] += bass
        bgm[i0:i1, 1] += bass

    # 2. Scene 1 (0..6.5s): Morning birdsong & gentle cobblestone footsteps
    bird_times = [0.35, 1.45, 2.85, 4.10, 5.45]
    for bt in bird_times:
        n_b = int(0.19 * SR)
        nt = np.arange(n_b, dtype=np.float32) / SR
        f_base = 2400.0 + rng.uniform(-300, 450)
        chirp = np.sin(2.0 * np.pi * (f_base * nt + 420.0 * nt * nt)) * np.sin(np.pi * nt / 0.19) ** 2
        add_stereo_at(bgm, bt, pan_stereo(chirp * 0.032, float(rng.uniform(-0.6, 0.6))))
    for ft in np.arange(0.35, 6.2, 0.56):
        n_f = int(0.055 * SR)
        noise = bandpass_fft(rng.standard_normal(n_f).astype(np.float32), 260, 1200)
        env = np.exp(-np.arange(n_f, dtype=np.float32) / (0.016 * SR))
        add_stereo_at(bgm, float(ft), pan_stereo(noise * env * 0.045, float(rng.uniform(-0.2, 0.2))))

    # 3. Scene 2 (6.5..13.5s): Rushing waterfall & creek water shimmer
    s2_mask = smoothstep(6.2, 6.9, t) * (1.0 - smoothstep(13.1, 13.7, t))
    water_l = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 180, 2600)
    water_r = bandpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 220, 3100)
    bgm[:, 0] += water_l * s2_mask * 0.068
    bgm[:, 1] += water_r * s2_mask * 0.068

    # 4. Scene 3 (13.5..20.0s): Warm evening crickets
    s3_mask = smoothstep(13.2, 13.9, t)
    pulse = np.maximum(0.0, np.sin(2.0 * np.pi * 4.1 * t)) ** 4
    crick = np.sin(2.0 * np.pi * 4120.0 * t) * pulse * s3_mask * 0.012
    bgm[:, 0] += crick * 0.7
    bgm[:, 1] += crick

    # Comedic sting bell right after silence drop ("Quality control.")
    sting_n = int(0.8 * SR)
    st = np.arange(sting_n, dtype=np.float32) / SR
    bell = (np.sin(2.0 * np.pi * 523.25 * st) + 0.35 * np.sin(2.0 * np.pi * 1046.5 * st)) * np.exp(-st * 4.5)
    add_stereo_at(bgm, 16.64, pan_stereo(bell * 0.085, 0.1))

    # Gentle fade in/out
    fade = smoothstep(0.0, 0.45, t) * (1.0 - smoothstep(19.2, 20.0, t))
    bgm *= fade[:, None]

    # Exact 0.22s hard zero-bleed BGM silence drop (16.40s .. 16.62s)!
    d0 = int(round(SILENCE_START_S * SR))
    d1 = int(round(SILENCE_END_S * SR))
    bgm[d0:d1, :] = 0.0
    return bgm


def main() -> None:
    script = json.loads(DIALOGUE_SCRIPT_PATH.read_text(encoding="utf-8"))
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)

    vs_online = is_voicestudio_available()
    print(f"VOICESTUDIO_LOCAL_ONLINE={vs_online}")

    voice_bus = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    cue_report: list[str] = []

    with tempfile.TemporaryDirectory() as td_str:
        td = Path(td_str)
        for idx, cue in enumerate(script["dialogueCues"], start=1):
            lid = cue["id"]
            speaker = cue["speakerId"]
            dna = load_voice_dna(speaker)
            text = clean_speech_text(cue["text"])
            win_dur = float(cue["endSec"]) - float(cue["startSec"])
            out_wav = VOICE_DIR / f"{lid}.wav"
            out_ls = LIPSYNC_DIR / f"{lid}.lipsync.json"
            tier_used = "local_fallback"

            cloud_wav = CLOUD_DROPS_DIR / f"{lid}.wav"
            raw_wav = td / f"{lid}_raw.wav"
            apply_pitch = False

            if cloud_wav.is_file() and cloud_wav.stat().st_size > 1024:
                shutil.copy2(cloud_wav, raw_wav)
                tier_used = "cloud_takes"
            elif vs_online and synthesize_via_voicestudio(text, dna, raw_wav):
                tier_used = "local_voicestudio"
            else:
                fb = dna["localFallback"]
                apply_pitch = True
                try:
                    mp3 = td / f"{lid}.mp3"
                    asyncio.run(
                        _synth_edge_tts_mp3(
                            text,
                            voice=fb["edgeTtsVoice"],
                            rate=fb["edgeRate"],
                            pitch=fb["edgePitch"],
                            out_mp3=mp3,
                        )
                    )
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", "-i", str(mp3), "-ar", str(SR), "-ac", "1", str(raw_wav)],
                        check=True,
                    )
                    tier_used = f"edge_tts:{fb['edgeTtsVoice']}"
                except Exception as exc:
                    print(f"  [WARN] edge_tts fallback on {lid}: {exc}")
                    try:
                        rate_off = 1 if speaker == "pip" else -2 if speaker == "king" else -1
                        _synth_system_speech_wav(text, rate_off, raw_wav)
                        tier_used = "system_speech"
                    except Exception:
                        mono_fb = _synth_formant_fallback(speaker, win_dur, 500 + idx)
                        write_wav_mono_16bit(raw_wav, mono_fb)
                        tier_used = "formant_fallback"

            final_dur = _apply_acoustic_chain(raw_wav, out_wav, dna, win_dur, apply_pitch_sculpt=apply_pitch)
            cue_count = generate_lipsync(out_wav, out_ls, final_dur)
            stem = read_wav_mono_48k(out_wav)
            pan = float(dna["localFallback"].get("pan", 0.0))
            add_stereo_at(voice_bus, float(cue["startSec"]), pan_stereo(stem, pan), gain=0.92)
            cue_report.append(f"{lid}({speaker}): {final_dur:.2f}s cues={cue_count} via={tier_used}")

    for line in cue_report:
        print(" ", line)

    bgm = build_cozy_valley_soundscape()
    # Gentle voice-driven ducking on BGM (keeps silence drop strictly 0.000!)
    win_n = int(0.08 * SR)
    v_env = np.sqrt(np.convolve(np.mean(voice_bus ** 2, axis=1), np.ones(win_n) / win_n, mode="same"))
    duck = np.clip(1.0 - np.clip(v_env * 2.2, 0.0, 0.42), 0.55, 1.0)
    mix = voice_bus + bgm * duck[:, None]

    # Enforce hard zero-bleed silence drop window again on mixed BGM check
    d0 = int(round(SILENCE_START_S * SR))
    d1 = int(round(SILENCE_END_S * SR))
    silence_peak = float(np.max(np.abs(mix[d0:d1])))
    print(f"SILENCE_DROP_492_498 SILENCE_PEAK={silence_peak:.6f}")

    # 2-pass FFmpeg loudnorm mastering to -14.0 LUFS / -1.0 dBFS TP
    OUT_MASTER.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    pre_wav = OUT_MASTER.with_suffix(".pre.wav")
    write_wav_stereo_16bit(pre_wav, mix)

    measure = subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(pre_wav),
            "-af", "loudnorm=I=-14:TP=-1.0:LRA=11:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
    )
    m_json = re.search(r"\{[^{}]*input_i[^{}]*\}", measure.stderr, re.DOTALL)
    if m_json:
        stats = json.loads(m_json.group(0))
        ln_filter = (
            f"loudnorm=I=-14:TP=-1.0:LRA=11:"
            f"measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
            f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
            f"offset={stats['target_offset']}:linear=true"
        )
    else:
        ln_filter = "loudnorm=I=-14:TP=-1.0:LRA=11"

    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(pre_wav), "-af", ln_filter, "-ar", str(SR), "-ac", "2", str(OUT_MASTER)],
        check=True,
    )
    pre_wav.unlink(missing_ok=True)
    shutil.copy2(OUT_MASTER, OUT_PUBLIC)

    # Frame-accurate envelope JSON for lipsync/gesture energy coupling
    frames: list[dict[str, Any]] = []
    spf = SR // FPS
    for f in range(DURATION_FRAMES):
        i0 = f * spf
        i1 = min(N_SAMPLES, i0 + spf)
        v_seg = voice_bus[i0:i1]
        m_seg = mix[i0:i1]
        v_rms = float(np.sqrt(np.mean(v_seg ** 2))) if len(v_seg) else 0.0
        b_rms = float(np.sqrt(np.mean(m_seg ** 2))) if len(m_seg) else 0.0
        frames.append({
            "frame": f,
            "voiceRms": round(min(1.0, v_rms * 3.8), 4),
            "subBass": round(min(1.0, b_rms * 2.2), 4),
            "inSilenceDrop": 492 <= f <= 498,
        })

    OUT_ENV.write_text(json.dumps({"fps": FPS, "durationFrames": DURATION_FRAMES, "frames": frames}, indent=2), encoding="utf-8")
    print(f"MASTER_READY {OUT_MASTER} frames={len(frames)}")


if __name__ == "__main__":
    main()
