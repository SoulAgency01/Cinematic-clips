#!/usr/bin/env python3
"""Builds Wave 4A dialogue stems, Rhubarb lipsync JSONs, and cozy 20.0s stereo 48kHz master.

Features:
- Local voice synthesis (edge_tts primary -> Windows System.Speech -> formant fallback)
  with warm distinct character pitch/formant/EQ sculpting for Pip, Renn, and King
- Authentic phonetic Rhubarb Lip Sync JSON generation (with energy-ratio fallback)
- Cozy warm acoustic / lo-fi groove soundtrack (Fmaj7 -> Em7 -> Dm9 -> Cmaj7)
- Hard 0.22s BGM silence drop (16.40s..16.62s) right before Renn's "Quality control."
- Mastering to -14.0 LUFS / -1.0 dBFS + 600-frame voiceRms/subBass envelope JSON
"""

from __future__ import annotations

import asyncio
import json
import re
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
PROJECT_DIR = REPO_ROOT / "aura_cinema_3d" / "projects" / "wave4a_everyday_story"
DIALOGUE_SCRIPT_PATH = PROJECT_DIR / "dialogue_script.json"
LIPSYNC_DIR = PROJECT_DIR / "lipsync"
VOICE_DIR = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave4a_voices"
RHUBARB_EXE = (
    REPO_ROOT
    / ".tools"
    / "rhubarb"
    / "Rhubarb-Lip-Sync-1.13.0-Windows"
    / "rhubarb.exe"
)
OUT_MASTER = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave4a_master_20s.wav"
OUT_PUBLIC = REPO_ROOT / "public" / "aura_3d_test" / "wave4a_master_20s.wav"
OUT_ENV = PROJECT_DIR / "wave4a_audio_envelope.json"

SR = 48000
FPS = 30
DURATION_FRAMES = 600
DURATION_SEC = 20.0
N_SAMPLES = int(round(DURATION_SEC * SR))

SILENCE_START_S = 16.40
SILENCE_END_S = 16.62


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
    if sr != SR:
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
    cleaned = text.replace("—", ", ").replace("...", ", ")
    return re.sub(r"\s+", " ", cleaned).strip()


async def _synth_edge_tts_mp3(text: str, voice: str, rate: str, pitch: str, out_mp3: Path) -> None:
    import edge_tts

    comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
    await comm.save(str(out_mp3))
    if not out_mp3.is_file() or out_mp3.stat().st_size < 256:
        raise RuntimeError(f"edge_tts returned empty mp3 for {voice}")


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


def _synth_formant_fallback(voice_profile: str, dur_s: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(round(max(0.55, dur_s * 0.85) * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f0 = 152.0 if voice_profile == "pip_cheerful" else 92.0 if voice_profile == "king_regal" else 118.0
    phase = 2.0 * np.pi * f0 * t
    sig = sum((np.sin(k * phase) / k) * (0.88 ** k) for k in range(1, 8))
    env = np.sin(np.pi * np.linspace(0, 1, n)) ** 0.7
    sig = bandpass_fft(sig * env + rng.standard_normal(n).astype(np.float32) * 0.02, 220, 3200)
    return sig / (np.max(np.abs(sig)) + 1e-6) * 0.6


def _sculpt_voice(raw_wav: Path, out_wav: Path, profile: str, window_dur: float, td: Path) -> float:
    trim_wav = td / f"{out_wav.stem}_trim.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(raw_wav),
            "-af",
            f"aresample={SR},silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse",
            "-ac",
            "1",
            "-ar",
            str(SR),
            str(trim_wav),
        ],
        check=True,
    )
    mono = read_wav_mono_48k(trim_wav) if trim_wav.is_file() else read_wav_mono_48k(raw_wav)
    if len(mono) < SR // 10:
        mono = read_wav_mono_48k(raw_wav)

    cur_dur = len(mono) / SR
    max_dur = max(0.45, window_dur - 0.08)
    atempo = min(1.38, max(1.0, cur_dur / max_dur))

    if profile == "pip_cheerful":
        pitch_fac = 1.07
        comp_rate = max(0.75, atempo / pitch_fac)
        af = (
            f"asetrate={int(round(SR * pitch_fac))},aresample={SR},"
            f"atempo={comp_rate:.4f},"
            "highpass=f=120,equalizer=f=2400:t=q:w=1.2:g=2.5,alimiter=limit=0.92"
        )
    elif profile == "king_regal":
        pitch_fac = 0.87
        comp_rate = min(1.5, max(0.75, atempo / pitch_fac))
        af = (
            f"asetrate={int(round(SR * pitch_fac))},aresample={SR},"
            f"atempo={comp_rate:.4f},"
            "highpass=f=65,equalizer=f=135:t=q:w=1.1:g=4.0,equalizer=f=2200:t=q:w=1.2:g=2.2,alimiter=limit=0.92"
        )
    else:
        af = (
            f"atempo={atempo:.4f},"
            "highpass=f=85,equalizer=f=210:t=q:w=1.2:g=2.0,equalizer=f=2800:t=q:w=1.2:g=1.8,alimiter=limit=0.92"
        )

    proc_wav = td / f"{out_wav.stem}_proc.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(trim_wav), "-af", af, "-ac", "1", "-ar", str(SR), str(proc_wav)],
        check=True,
    )
    out = read_wav_mono_48k(proc_wav)
    # Peak normalize cleanly to -1.5 dBFS
    peak = float(np.max(np.abs(out))) + 1e-8
    out = out * (0.84 / peak)
    fade_n = min(len(out) // 6, int(0.015 * SR))
    if fade_n > 2:
        out[:fade_n] *= np.linspace(0.0, 1.0, fade_n)
        out[-fade_n:] *= np.linspace(1.0, 0.0, fade_n)
    write_wav_mono_16bit(out_wav, out)
    return len(out) / SR


def _build_lipsync(wav_path: Path, out_json: Path, text: str) -> list[dict[str, Any]]:
    out_json.parent.mkdir(parents=True, exist_ok=True)
    if RHUBARB_EXE.is_file():
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as tf:
            tf.write(text)
            txt_path = Path(tf.name)
        try:
            res = subprocess.run(
                [str(RHUBARB_EXE), "-f", "json", "-r", "phonetic", "-d", str(txt_path), str(wav_path)],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if res.returncode == 0 and res.stdout.strip():
                parsed = json.loads(res.stdout)
                cues = parsed.get("mouthCues", [])
                if cues:
                    out_json.write_text(json.dumps(parsed, indent=2), encoding="utf-8")
                    return cues
        except Exception:
            pass
        finally:
            txt_path.unlink(missing_ok=True)

    mono = read_wav_mono_48k(wav_path)
    step = SR // FPS
    cues: list[dict[str, Any]] = []
    for idx in range(0, len(mono), step):
        seg = mono[idx : idx + step]
        rms = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
        val = "X" if rms < 0.025 else "B" if rms < 0.08 else "C" if rms < 0.16 else "D"
        t0 = round(idx / SR, 3)
        t1 = round(min(len(mono) / SR, (idx + step) / SR), 3)
        if cues and cues[-1]["value"] == val:
            cues[-1]["end"] = t1
        else:
            cues.append({"start": t0, "end": t1, "value": val})
    payload = {"metadata": {"soundFile": wav_path.name, "duration": round(len(mono) / SR, 3), "engine": "rms_fallback"}, "mouthCues": cues}
    out_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return cues


def build_cozy_acoustic_groove() -> np.ndarray:
    """Synthesizes a warm sunlit acoustic nylon + mellow e-piano lo-fi groove (20.0s, 48kHz stereo)."""
    t = np.arange(N_SAMPLES, dtype=np.float32) / SR
    bpm = 88.0
    beat_dur = 60.0 / bpm
    bar_dur = beat_dur * 4.0

    # Fmaj7 -> Em7 -> Dm9 -> Cmaj7 progression
    chords = [
        [174.61, 220.00, 261.63, 329.63],
        [164.81, 196.00, 246.94, 293.66],
        [146.83, 174.61, 220.00, 261.63, 329.63],
        [130.81, 196.00, 246.94, 261.63],
    ]
    roots = [87.31, 82.41, 73.42, 65.41]

    left = np.zeros(N_SAMPLES, dtype=np.float32)
    right = np.zeros(N_SAMPLES, dtype=np.float32)

    # Soft Rhodes pad & bass root
    for bar_idx in range(int(DURATION_SEC / bar_dur) + 2):
        b0 = bar_idx * bar_dur
        b1 = min(DURATION_SEC, (bar_idx + 1) * bar_dur)
        i0 = int(round(b0 * SR))
        i1 = int(round(b1 * SR))
        if i0 >= N_SAMPLES or i1 <= i0:
            continue
        dt = t[i0:i1] - b0
        env = np.minimum(1.0, dt / 0.06) * np.exp(-dt * 0.45)

        pad = np.zeros(i1 - i0, dtype=np.float32)
        notes = chords[bar_idx % len(chords)]
        for n_i, freq in enumerate(notes):
            delay_s = n_i * 0.032
            note_dt = np.maximum(0.0, dt - delay_s)
            gate = (dt >= delay_s).astype(np.float32)
            tone = np.sin(2.0 * np.pi * freq * note_dt) * 0.65 + np.sin(4.0 * np.pi * freq * note_dt) * 0.12
            pad += tone * gate * np.exp(-note_dt * 1.1)

        root_f = roots[bar_idx % len(roots)]
        bass = np.sin(2.0 * np.pi * root_f * dt) * np.exp(-dt * 0.9) * 0.42
        left[i0:i1] += pad * env * 0.16 + bass * 0.28
        right[i0:i1] += pad * env * 0.16 + bass * 0.28

        # Gentle nylon guitar arpeggio plucks on 8th beats
        rng = np.random.default_rng(100 + bar_idx)
        for step_idx in range(8):
            st = b0 + step_idx * (beat_dur * 0.5)
            si0 = int(round(st * SR))
            plen = min(N_SAMPLES - si0, int(0.85 * SR))
            if si0 >= N_SAMPLES or plen <= 32:
                continue
            pdt = np.arange(plen, dtype=np.float32) / SR
            f = notes[(step_idx + (bar_idx % 2)) % len(notes)] * (2.0 if step_idx % 3 == 2 else 1.0)
            pluck = (
                np.sin(2.0 * np.pi * f * pdt) * 0.65
                + np.sin(4.0 * np.pi * f * pdt) * 0.22
                + np.sin(6.0 * np.pi * f * pdt) * 0.06
            ) * np.exp(-pdt * 5.2) * (1.0 - np.exp(-pdt * 180.0))
            pan_val = -0.35 + (step_idx % 3) * 0.35
            ang = (pan_val + 1.0) * (np.pi * 0.25)
            left[si0 : si0 + plen] += pluck * np.cos(ang) * 0.09
            right[si0 : si0 + plen] += pluck * np.sin(ang) * 0.09

        # Soft brushed shaker + warm thump kick on beats 1 & 3
        for beat_i in range(4):
            bt = b0 + beat_i * beat_dur
            bi0 = int(round(bt * SR))
            klen = min(N_SAMPLES - bi0, int(0.18 * SR))
            if klen > 32 and beat_i in (0, 2):
                kdt = np.arange(klen, dtype=np.float32) / SR
                k_freq = 54.0 + 48.0 * np.exp(-kdt * 28.0)
                kick = np.sin(2.0 * np.pi * np.cumsum(k_freq) / SR) * np.exp(-kdt * 14.0) * 0.22
                left[bi0 : bi0 + klen] += kick
                right[bi0 : bi0 + klen] += kick
            shlen = min(N_SAMPLES - bi0, int(0.065 * SR))
            if shlen > 16 and beat_i in (1, 3):
                sdt = np.arange(shlen, dtype=np.float32) / SR
                brush = bandpass_fft(rng.standard_normal(shlen).astype(np.float32), 2600, 6800)
                brush *= np.exp(-sdt * 34.0) * 0.032
                left[bi0 : bi0 + shlen] += brush
                right[bi0 : bi0 + shlen] += brush

    bgm = np.stack([left, right], axis=1).astype(np.float32)
    # Gentle warm opening fade + clean closing fade
    bgm[: int(0.35 * SR)] *= smoothstep(0.0, 0.35, t[: int(0.35 * SR)])[:, None]
    bgm[-int(0.8 * SR) :] *= (1.0 - smoothstep(DURATION_SEC - 0.8, DURATION_SEC, t[-int(0.8 * SR) :]))[:, None]
    return bgm


def build_sfx_layer() -> np.ndarray:
    buf = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    rng = np.random.default_rng(4041)

    # Gentle village cobblestone footsteps across Scene 1 walk (0.3s..5.4s)
    for k in range(11):
        step_t = 0.35 + k * 0.44
        n = int(0.06 * SR)
        dt = np.arange(n, dtype=np.float32) / SR
        thud = np.sin(2.0 * np.pi * 115.0 * np.exp(-dt * 26.0) * dt) * np.exp(-dt * 38.0) * 0.09
        grit = bandpass_fft(rng.standard_normal(n).astype(np.float32), 900, 3400) * np.exp(-dt * 45.0) * 0.045
        add_stereo_at(buf, step_t, pan_stereo(thud + grit, -0.18 if k % 2 == 0 else 0.18), 0.7)

    # Comedic startled sting / intake chime right as Pip spots bitten loaf (11.95s & 14.35s)
    for cue_t, f_base, amp in [(11.92, 620.0, 0.14), (14.32, 540.0, 0.12)]:
        n = int(0.24 * SR)
        dt = np.arange(n, dtype=np.float32) / SR
        bell = np.sin(2.0 * np.pi * f_base * dt * (1.0 + 0.08 * np.exp(-dt * 12.0))) * np.exp(-dt * 14.0) * amp
        add_stereo_at(buf, cue_t, pan_stereo(bell, -0.15), 1.0)

    # Crisp playful wink chime on Renn's "Quality control." (16.66s)
    n_wink = int(0.38 * SR)
    dt_w = np.arange(n_wink, dtype=np.float32) / SR
    wink = (np.sin(2.0 * np.pi * 1046.5 * dt_w) + np.sin(2.0 * np.pi * 1568.0 * dt_w) * 0.45) * np.exp(-dt_w * 9.5) * 0.14
    add_stereo_at(buf, 16.66, pan_stereo(wink, 0.15), 1.0)
    return buf


def build_wave4a_audio() -> None:
    script = json.loads(DIALOGUE_SCRIPT_PATH.read_text(encoding="utf-8"))
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)

    voice_spec = {
        "pip_cheerful": ("en-US-BrianNeural", "+8%", "+4Hz"),
        "renn_dry": ("en-US-AndrewNeural", "-2%", "-2Hz"),
        "king_regal": ("en-GB-RyanNeural", "-6%", "-6Hz"),
    }

    speech_bus = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    voice_env_frames = np.zeros(DURATION_FRAMES, dtype=np.float32)

    with tempfile.TemporaryDirectory() as tmp_dir:
        td = Path(tmp_dir)
        for idx, cue in enumerate(script["dialogueCues"]):
            cid = cue["id"]
            prof = cue["voiceProfile"]
            start_s = float(cue["startSec"])
            end_s = float(cue["endSec"])
            win_dur = max(0.55, end_s - start_s)
            txt = clean_speech_text(cue["text"])

            raw_wav = td / f"{cid}_raw.wav"
            mp3_path = td / f"{cid}.mp3"
            ev_name, ev_rate, ev_pitch = voice_spec.get(prof, ("en-US-AndrewNeural", "+0%", "+0Hz"))
            synth_ok = False
            try:
                asyncio.run(_synth_edge_tts_mp3(txt, ev_name, ev_rate, ev_pitch, mp3_path))
                subprocess.run(
                    ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(mp3_path), "-ac", "1", "-ar", str(SR), str(raw_wav)],
                    check=True,
                )
                synth_ok = True
            except Exception as exc:
                print(f"[warn] edge_tts failed for {cid}: {exc}; trying System.Speech...")
                try:
                    _synth_system_speech_wav(txt, 1 if prof == "pip_cheerful" else 0, raw_wav)
                    synth_ok = True
                except Exception:
                    synth_ok = False

            if not synth_ok:
                write_wav_mono_16bit(raw_wav, _synth_formant_fallback(prof, win_dur, 500 + idx))

            out_wav = VOICE_DIR / f"{cid}.wav"
            actual_dur = _sculpt_voice(raw_wav, out_wav, prof, win_dur, td)
            ls_path = LIPSYNC_DIR / f"{cid}.lipsync.json"
            cues = _build_lipsync(out_wav, ls_path, txt)

            stem = read_wav_mono_48k(out_wav)
            pan_pos = -0.14 if cue["speakerId"] == "pip" else 0.14 if cue["speakerId"] == "king" else 0.0
            add_stereo_at(speech_bus, start_s, pan_stereo(stem, pan_pos), 1.05)

            # Populate frame envelope voiceRms
            step = SR // FPS
            f0 = int(cue["startFrame"])
            for fi in range(int(np.ceil(len(stem) / step))):
                gf = f0 + fi
                if 0 <= gf < DURATION_FRAMES:
                    seg = stem[fi * step : (fi + 1) * step]
                    rms = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
                    voice_env_frames[gf] = max(voice_env_frames[gf], min(1.0, rms * 3.4))
            print(f"[voice] {cid} ({cue['speakerId']}): {actual_dur:.2f}s, rhubarb cues={len(cues)}")

    bgm = build_cozy_acoustic_groove()
    sfx = build_sfx_layer()

    # Duck BGM smoothly during spoken lines + enforce strict 0.22s hard silence drop (16.40s..16.62s)
    t = np.arange(N_SAMPLES, dtype=np.float32) / SR
    bgm_gain = np.ones(N_SAMPLES, dtype=np.float32) * 0.72
    for cue in script["dialogueCues"]:
        s0 = float(cue["startSec"]) - 0.06
        s1 = float(cue["endSec"]) + 0.08
        duck = 1.0 - 0.62 * smoothstep(s0, s0 + 0.09, t) * (1.0 - smoothstep(s1 - 0.09, s1, t))
        bgm_gain = np.minimum(bgm_gain, duck)

    i_sil0 = int(round(SILENCE_START_S * SR))
    i_sil1 = int(round(SILENCE_END_S * SR))
    fade_drop = int(0.012 * SR)
    bgm_gain[max(0, i_sil0 - fade_drop) : i_sil0] *= np.linspace(1.0, 0.0, min(fade_drop, i_sil0))
    bgm_gain[i_sil0:i_sil1] = 0.0
    bgm_gain[i_sil1 : min(N_SAMPLES, i_sil1 + fade_drop)] *= np.linspace(0.0, 1.0, min(fade_drop, N_SAMPLES - i_sil1))

    sfx_gain = np.ones(N_SAMPLES, dtype=np.float32)
    sfx_gain[i_sil0:i_sil1] = 0.0
    speech_sil_mask = np.ones(N_SAMPLES, dtype=np.float32)
    speech_sil_mask[i_sil0:i_sil1] = 0.0

    mix = bgm * bgm_gain[:, None] + sfx * sfx_gain[:, None] + speech_bus * speech_sil_mask[:, None]
    mix[i_sil0:i_sil1] = 0.0

    with tempfile.TemporaryDirectory() as td2:
        raw_mix = Path(td2) / "raw_mix.wav"
        norm_mix = Path(td2) / "norm_mix.wav"
        write_wav_stereo_16bit(raw_mix, mix)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(raw_mix),
                "-af",
                "loudnorm=I=-14.0:TP=-1.0:LRA=8.0",
                "-ar",
                str(SR),
                "-ac",
                "2",
                str(norm_mix),
            ],
            check=True,
        )
        # Re-zero exact silence slice after loudnorm to keep peak strictly 0.000000
        with wave.open(str(norm_mix), "rb") as wf:
            pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).reshape(-1, 2).copy()
        pcm = pcm[:N_SAMPLES]
        if len(pcm) < N_SAMPLES:
            pcm = np.pad(pcm, ((0, N_SAMPLES - len(pcm)), (0, 0)))
        pcm[i_sil0:i_sil1] = 0
        final_float = pcm.astype(np.float32) / 32768.0
        write_wav_stereo_16bit(OUT_MASTER, final_float)
        write_wav_stereo_16bit(OUT_PUBLIC, final_float)

        sil_peak = float(np.max(np.abs(final_float[i_sil0:i_sil1])))
        print(f"SILENCE_DROP_492_498 SILENCE_PEAK={sil_peak:.6f}")

    # Export deterministic 600-frame audio envelope JSON
    frames_env = []
    step = SR // FPS
    for f in range(DURATION_FRAMES):
        seg = bgm[f * step : (f + 1) * step]
        rms = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
        v_rms = float(voice_env_frames[f])
        frames_env.append({
            "frame": f,
            "voiceRms": round(v_rms, 4),
            "subBass": round(min(1.0, rms * 1.6), 4),
            "inSilenceDrop": bool(492 <= f <= 498),
        })
    OUT_ENV.write_text(json.dumps({"fps": FPS, "durationFrames": DURATION_FRAMES, "frames": frames_env}, indent=2), encoding="utf-8")
    print(f"AUDIO_READY master={OUT_MASTER} frames={len(frames_env)}")


if __name__ == "__main__":
    build_wave4a_audio()
