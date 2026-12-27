#!/usr/bin/env python3
"""FRICTION ZERO — Episode 01 Master Audio & Rhubarb Lip-Sync Pipeline.

Produces:
  - Per-cue mastered voice stems: renders/aura_v_3d_test/friction_zero_ep01_voices/<id>.wav
  - Per-cue Rhubarb phonetic lipsync: aura_cinema_3d/projects/friction_zero/ep01/lipsync/<id>.lipsync.json
  - Master stereo WAV (48kHz, EXACT 112.000s / 3360f, -14.0 LUFS / -1.0 dBFS TP):
      renders/aura_v_3d_test/friction_zero_ep01_master_112s.wav
      public/aura_3d_test/friction_zero_ep01_master_112s.wav
  - 3360-frame audio envelope JSON (Ep01AudioEnvFrame schema):
      aura_cinema_3d/projects/friction_zero/ep01/ep01_audio_envelope.json

3-Tier Voice Resolution per cue:
  Tier 1: Cloud Colab/Kaggle drop  (renders/voice_takes/friction_zero_ep1/<cue_id>.wav)
  Tier 2: Local VoiceStudio API    (http://localhost:3900/health, single fast 1.5s ping)
  Tier 3: Expressive neural edge_tts (3 retries + secondary voice) -> Windows System.Speech
          -> formant synth fallback, sculpted through scipy VoiceDNA.acousticChain DSP.
"""

from __future__ import annotations

import asyncio
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

REPO_ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO_ROOT / "aura_cinema_3d" / "voices"))
from voice_studio_client import (  # noqa: E402
    is_voicestudio_available,
    synthesize_via_voicestudio,
)

PROJECT_DIR = Path(__file__).resolve().parent
SCRIPT_PATH = PROJECT_DIR / "dialogue_script.json"
VOICES_DNA_DIR = REPO_ROOT / "aura_cinema_3d" / "voices"
CLOUD_TAKES_DIR = REPO_ROOT / "renders" / "voice_takes" / "friction_zero_ep1"
LIPSYNC_DIR = PROJECT_DIR / "lipsync"
STEM_DIR = REPO_ROOT / "renders" / "aura_v_3d_test" / "friction_zero_ep01_voices"
BGM_SRC = REPO_ROOT / "assets" / "bgm" / "mortalume_slowwalk.wav"
RHUBARB_EXE = (
    REPO_ROOT
    / ".tools"
    / "rhubarb"
    / "Rhubarb-Lip-Sync-1.13.0-Windows"
    / "rhubarb.exe"
)
OUT_DIR = REPO_ROOT / "renders" / "aura_v_3d_test"
PUB_DIR = REPO_ROOT / "public" / "aura_3d_test"
OUT_MASTER = OUT_DIR / "friction_zero_ep01_master_112s.wav"
OUT_PUBLIC = PUB_DIR / "friction_zero_ep01_master_112s.wav"
OUT_ENV = PROJECT_DIR / "ep01_audio_envelope.json"

SR = 48000
FPS = 30
TOTAL_FRAMES = 3360
DURATION_SEC = 112.0
SPF = SR // FPS  # 1600 samples per frame
N_SAMPLES = TOTAL_FRAMES * SPF  # 5,376,000 exact samples = 112.000s

# Exact silence drop windows matching FRICTION_ZERO_EP01.silenceDropFrames
SILENCE_DROP_FRAMES: tuple[tuple[int, int], ...] = (
    (1086, 1093),  # 00:36.20 - 00:36.43 (~0.22s+) before mu = 0.00 snap
    (2886, 2893),  # 01:36.20 - 01:36.43 (~0.22s+) before AIR DRAG = infinity snap
)
STAR_GLINT_WINDOWS: tuple[tuple[int, int, float], ...] = (
    (1548, 1552, 0.035),  # 00:51.60 - 0.13s pitch-black star-glint dip
    (3045, 3049, 0.045),  # 01:41.50 - 0.13s pre-melt star-glint dip
)
NIGHT_START_S = 64.0

SECONDARY_EDGE_VOICES: dict[str, list[str]] = {
    "soren": ["en-US-GuyNeural", "en-US-DavisNeural"],
    "darius": ["en-US-EricNeural", "en-US-TonyNeural"],
    "mina": ["en-US-AvaNeural", "en-US-JennyNeural"],
    "veyr": ["en-US-RogerNeural", "en-GB-ThomasNeural"],
    "proctor": ["en-GB-OliverNeural", "en-US-SteffanNeural"],
}

EMOTION_MODS: dict[str, dict[str, float | int]] = {
    "deadpan": {"rate_pct": -2, "pitch_hz": -1, "gain": 0.96, "exag_comp": 0.0},
    "smug": {"rate_pct": 2, "pitch_hz": 1, "gain": 1.00, "exag_comp": 0.2},
    "scream": {"rate_pct": 10, "pitch_hz": 6, "gain": 1.18, "exag_comp": 1.2},
    "panic": {"rate_pct": 9, "pitch_hz": 5, "gain": 1.06, "exag_comp": 0.5},
    "curious": {"rate_pct": 3, "pitch_hz": 2, "gain": 1.00, "exag_comp": 0.1},
    "command": {"rate_pct": -3, "pitch_hz": -2, "gain": 1.08, "exag_comp": 0.7},
    "whisper": {"rate_pct": -6, "pitch_hz": -3, "gain": 0.88, "exag_comp": 0.3},
    "hoarse": {"rate_pct": -8, "pitch_hz": -4, "gain": 0.90, "exag_comp": 0.5},
}

RNG = np.random.default_rng(7701)


# ---------------------------------------------------------------------------
# Basic I/O and scipy DSP helpers
# ---------------------------------------------------------------------------

def load_voice_dna(speaker: str) -> dict[str, Any]:
    dna_path = VOICES_DNA_DIR / f"{speaker}.json"
    if not dna_path.is_file():
        raise FileNotFoundError(f"Missing VoiceDNA profile: {dna_path}")
    return json.loads(dna_path.read_text(encoding="utf-8"))


def _read_audio_mono_48k(path: Path) -> np.ndarray:
    data, sr_in = sf.read(str(path), always_2d=True, dtype="float32")
    mono = data[:, :2].mean(axis=1)
    if sr_in != SR and len(mono) > 1:
        new_len = max(1, int(round(len(mono) * SR / sr_in)))
        old_x = np.arange(len(mono), dtype=np.float64)
        new_x = np.linspace(0.0, len(mono) - 1, new_len, dtype=np.float64)
        mono = np.interp(new_x, old_x, mono).astype(np.float32)
    return mono.astype(np.float32)


def _write_wav_mono_16(path: Path, mono: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(mono, -0.9999, 0.9999) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def _write_wav_stereo_16(path: Path, stereo: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(stereo, -0.9999, 0.9999) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def _highpass_sos(sig: np.ndarray, cutoff_hz: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    wn = float(np.clip(cutoff_hz / nyq, 1e-4, 0.95))
    sos = butter(order, wn, btype="high", output="sos")
    return sosfilt(sos, sig).astype(np.float32)


def _lowpass_sos(sig: np.ndarray, cutoff_hz: float, order: int = 3) -> np.ndarray:
    nyq = SR * 0.5
    wn = float(np.clip(cutoff_hz / nyq, 1e-4, 0.98))
    sos = butter(order, wn, btype="low", output="sos")
    return sosfilt(sos, sig).astype(np.float32)


def _bandpass_sos(sig: np.ndarray, lo_hz: float, hi_hz: float, order: int = 3) -> np.ndarray:
    nyq = SR * 0.5
    lo = float(np.clip(lo_hz / nyq, 1e-4, 0.92))
    hi = float(np.clip(hi_hz / nyq, lo + 1e-3, 0.98))
    sos = butter(order, [lo, hi], btype="band", output="sos")
    return sosfilt(sos, sig).astype(np.float32)


def _biquad_low_shelf(sig: np.ndarray, freq_hz: float, gain_db: float, slope: float = 0.9) -> np.ndarray:
    if abs(gain_db) < 0.05 or len(sig) == 0:
        return sig.astype(np.float32)
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * float(np.clip(freq_hz, 20.0, SR * 0.45)) / SR
    cw = math.cos(w0)
    sw = math.sin(w0)
    alpha = sw * 0.5 * math.sqrt(max(0.05, (a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0))
    sq = 2.0 * math.sqrt(a) * alpha
    b0 = a * ((a + 1.0) - (a - 1.0) * cw + sq)
    b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cw)
    b2 = a * ((a + 1.0) - (a - 1.0) * cw - sq)
    a0 = (a + 1.0) + (a - 1.0) * cw + sq
    a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cw)
    a2 = (a + 1.0) + (a - 1.0) * cw - sq
    sos = np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)
    return sosfilt(sos, sig).astype(np.float32)


def _biquad_peaking(sig: np.ndarray, freq_hz: float, gain_db: float, q: float = 1.2) -> np.ndarray:
    if abs(gain_db) < 0.05 or len(sig) == 0:
        return sig.astype(np.float32)
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * float(np.clip(freq_hz, 40.0, SR * 0.46)) / SR
    cw = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(0.2, q))
    b0 = 1.0 + alpha * a
    b1 = -2.0 * cw
    b2 = 1.0 - alpha * a
    a0 = 1.0 + alpha / a
    a1 = -2.0 * cw
    a2 = 1.0 - alpha / a
    sos = np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)
    return sosfilt(sos, sig).astype(np.float32)


def _apply_slapback_reverb(sig: np.ndarray, mix: float, decay_ms: float, night_mode: bool) -> np.ndarray:
    if mix <= 0.005 or len(sig) == 0:
        return sig.astype(np.float32)
    # Multi-tap early reflections approximating stone courtyard vs rainy night cavern
    taps = (
        [(34.0, 0.44), (68.0, 0.28), (118.0, 0.16), (176.0, 0.09)]
        if night_mode
        else [(23.0, 0.48), (47.0, 0.26), (82.0, 0.12)]
    )
    scale = float(np.clip(decay_ms / 180.0, 0.6, 2.4))
    wet = np.zeros_like(sig, dtype=np.float32)
    tail_src = _lowpass_sos(sig, 3800.0 if night_mode else 5200.0, order=2)
    for ms, g in taps:
        d = int(round(ms * scale * SR / 1000.0))
        if 0 < d < len(sig):
            wet[d:] += tail_src[:-d] * g
    wet_norm = wet * (mix * (1.28 if night_mode else 0.90))
    return (sig * (1.0 - mix * 0.25) + wet_norm).astype(np.float32)


def _soft_compress(sig: np.ndarray, ratio: float = 3.2, threshold_db: float = -18.0) -> np.ndarray:
    if len(sig) == 0:
        return sig.astype(np.float32)
    thr = 10.0 ** (threshold_db / 20.0)
    env = np.abs(sig)
    # Fast attack / smooth release envelope follower via single-pole block smoothing
    att = math.exp(-1.0 / (0.006 * SR))
    rel = math.exp(-1.0 / (0.085 * SR))
    win = max(1, int(0.002 * SR))
    blocks = (len(sig) + win - 1) // win
    gain_blk = np.ones(blocks, dtype=np.float32)
    state = 0.0
    for i in range(blocks):
        peak = float(np.max(env[i * win : min(len(sig), (i + 1) * win)]))
        coeff = att if peak > state else rel
        state = coeff ** win * state + (1.0 - coeff ** win) * peak
        if state > thr:
            db_over = 20.0 * math.log10(max(state / thr, 1e-6))
            db_red = db_over * (1.0 - 1.0 / max(1.0, ratio))
            gain_blk[i] = 10.0 ** (-db_red / 20.0)
    gain = np.repeat(gain_blk, win)[: len(sig)]
    return (sig * gain).astype(np.float32)


def _trim_silence(mono: np.ndarray, thresh: float = 0.006, pad_s: float = 0.045) -> np.ndarray:
    nz = np.where(np.abs(mono) > thresh)[0]
    if len(nz) == 0:
        return mono
    pad = int(round(pad_s * SR))
    i0 = max(0, int(nz[0]) - pad // 2)
    i1 = min(len(mono), int(nz[-1]) + pad)
    trimmed = mono[i0:i1].copy()
    fade = min(int(0.012 * SR), len(trimmed) // 4)
    if fade > 1:
        trimmed[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        trimmed[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return trimmed


def _atempo_chain(tempo: float) -> str:
    # FFmpeg atempo supports [0.5, 2.0] per stage
    parts: list[str] = []
    rem = float(tempo)
    while rem > 2.0:
        parts.append("atempo=2.0")
        rem /= 2.0
    while rem < 0.5:
        parts.append("atempo=0.5")
        rem /= 0.5
    parts.append(f"atempo={rem:.4f}")
    return ",".join(parts)


def _time_fit_ffmpeg(in_wav: Path, out_wav: Path, target_tempo: float) -> None:
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(in_wav),
            "-af", _atempo_chain(target_tempo),
            "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le",
            str(out_wav),
        ],
        check=True,
    )


def apply_voice_dna_dsp(
    raw_wav: Path,
    out_wav: Path,
    dna: dict[str, Any],
    cue: dict[str, Any],
    biome: str,
    slot_dur_s: float,
    apply_local_sculpt: bool,
) -> float:
    chain = dna["acousticChain"]
    mod = EMOTION_MODS.get(cue.get("emotion", "deadpan"), EMOTION_MODS["deadpan"])
    is_vo = bool(cue.get("isVoiceOver", False))
    night_mode = biome == "twilight_square_night" and not is_vo

    mono = _read_audio_mono_48k(raw_wav)
    mono = _trim_silence(mono, thresh=0.006, pad_s=0.05)

    # Gentle pitch/time sculpt for local fallbacks (preserve naturalness on Tier 1 cloud takes)
    if apply_local_sculpt:
        semi = float(dna["localFallback"].get("pitchSemitones", 0.0))
        if cue.get("emotion") == "hoarse":
            semi -= 0.7
        elif cue.get("emotion") == "whisper":
            semi -= 0.3
        ratio = (2.0 ** (semi / 12.0)) * 0.45 + 0.55
        if abs(ratio - 1.0) > 0.015:
            tmp_in = out_wav.with_suffix(".pre_p.wav")
            tmp_out = out_wav.with_suffix(".post_p.wav")
            _write_wav_mono_16(tmp_in, mono)
            af = (
                f"asetrate={int(round(SR * ratio))},"
                f"aresample={SR},"
                f"{_atempo_chain(min(1.30, max(0.76, 1.0 / ratio)))}"
            )
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_in), "-af", af, "-ar", str(SR), "-ac", "1", str(tmp_out)],
                check=True,
            )
            mono = _read_audio_mono_48k(tmp_out)
            tmp_in.unlink(missing_ok=True)
            tmp_out.unlink(missing_ok=True)

    # scipy acousticChain EQ
    mono = _highpass_sos(mono, float(chain["highpassHz"]), order=2)
    low_db = float(chain["lowShelfDb"]) + (1.2 if cue.get("emotion") == "whisper" else 0.0)
    mono = _biquad_low_shelf(mono, float(chain["lowShelfHz"]), low_db)
    pres_db = float(chain["presenceDb"]) + (1.2 if cue.get("emotion") == "scream" else 0.0)
    mono = _biquad_peaking(mono, float(chain["presenceHz"]), pres_db, q=1.15)

    # Slight airy grit for hoarse/whisper cues
    if cue.get("emotion") == "whisper":
        breath = _bandpass_sos(RNG.standard_normal(len(mono)).astype(np.float32), 1400.0, 5600.0, order=2)
        env = _lowpass_sos(np.abs(mono), 18.0, order=2)
        mono = mono + breath * np.clip(env * 0.42, 0.0, 0.14)

    # Room reverb tailored to V.O. / Day Courtyard / Night Rain Cavern
    rev_mix = float(chain.get("reverbMix", 0.06))
    rev_decay = float(chain.get("reverbDecayMs", 180.0))
    if is_vo:
        rev_mix *= 0.35
        rev_decay *= 0.65
    elif night_mode:
        rev_mix = min(0.28, rev_mix * 1.45 + 0.04)
        rev_decay *= 1.35
    mono = _apply_slapback_reverb(mono, rev_mix, rev_decay, night_mode=night_mode)

    # Soft compressor + saturation warmth
    comp_ratio = float(chain.get("compressorRatio", 3.2)) + float(mod["exag_comp"])
    mono = _soft_compress(mono, ratio=comp_ratio, threshold_db=-19.0)
    if cue.get("emotion") in ("scream", "hoarse"):
        mono = np.tanh(mono * 1.35).astype(np.float32) * 0.90

    # Gentle speed-fit ONLY if overflowing the cue slot (never cuts words!)
    mono = _trim_silence(mono, thresh=0.004, pad_s=0.04)
    dur_s = len(mono) / SR
    max_dur = max(0.35, slot_dur_s - 0.04)
    if dur_s > max_dur:
        tempo = min(1.42, dur_s / max_dur)
        tmp_fit_in = out_wav.with_suffix(".fit_in.wav")
        tmp_fit_out = out_wav.with_suffix(".fit_out.wav")
        _write_wav_mono_16(tmp_fit_in, mono)
        _time_fit_ffmpeg(tmp_fit_in, tmp_fit_out, tempo)
        mono = _read_audio_mono_48k(tmp_fit_out)
        tmp_fit_in.unlink(missing_ok=True)
        tmp_fit_out.unlink(missing_ok=True)

    # Normalize cleanly with headroom (zero clipping)
    peak = float(np.max(np.abs(mono)))
    if peak > 1e-6:
        mono = mono / peak * float(np.clip(0.84 * float(mod["gain"]), 0.62, 0.94))

    _write_wav_mono_16(out_wav, mono)
    return len(mono) / SR


# ---------------------------------------------------------------------------
# 3-Tier Voice Synthesis
# ---------------------------------------------------------------------------

def _clean_tts_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("—", ", ").replace("...", ", ")).strip()


def _shift_rate(base_rate: str, delta_pct: int) -> str:
    m = re.match(r"([+-]?\d+)%", base_rate.strip())
    val = (int(m.group(1)) if m else 0) + delta_pct
    val = max(-35, min(35, val))
    return f"{val:+d}%"


def _shift_pitch(base_pitch: str, delta_hz: int) -> str:
    m = re.match(r"([+-]?\d+)Hz", base_pitch.strip(), flags=re.IGNORECASE)
    val = (int(m.group(1)) if m else 0) + delta_hz
    val = max(-35, min(35, val))
    return f"{val:+d}Hz"


async def _synth_edge_tts_with_retry(
    text: str,
    speaker: str,
    voice: str,
    rate: str,
    pitch: str,
    out_mp3: Path,
) -> str:
    import edge_tts

    candidates = [voice] + [v for v in SECONDARY_EDGE_VOICES.get(speaker, []) if v != voice]
    last_err: Exception | None = None
    for v_name in candidates:
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(text, voice=v_name, rate=rate, pitch=pitch)
                await comm.save(str(out_mp3))
                if out_mp3.is_file() and out_mp3.stat().st_size >= 256:
                    return v_name
                raise RuntimeError(f"Empty mp3 from {v_name}")
            except Exception as exc:
                last_err = exc
                if attempt < 2:
                    await asyncio.sleep(0.65 * (attempt + 1))
    raise RuntimeError(f"edge_tts exhausted all retries for {speaker}: {last_err}")


def _synth_system_speech_wav(text: str, speaker: str, out_wav: Path) -> None:
    gender = "Female" if speaker == "mina" else "Male"
    rate = -2 if speaker == "veyr" else (1 if speaker in ("mina", "darius") else 0)
    safe_txt = text.replace("'", "''")
    safe_out = str(out_wav).replace("'", "''")
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$voices = $s.GetInstalledVoices() | Where-Object {{ $_.VoiceInfo.Gender -eq '{gender}' }}; "
        "if ($voices.Count -gt 0) { $s.SelectVoice($voices[0].VoiceInfo.Name) }; "
        f"$s.Rate = {rate}; "
        f"$s.SetOutputToWaveFile('{safe_out}'); "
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


def _synth_formant_fallback(speaker: str, dur_s: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(round(max(0.45, dur_s * 0.80) * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f0_map = {"soren": 116.0, "darius": 146.0, "mina": 238.0, "veyr": 86.0, "proctor": 128.0}
    f0 = f0_map.get(speaker, 130.0)
    vib = 1.0 + 0.018 * np.sin(2.0 * math.pi * 4.8 * t)
    phase = 2.0 * math.pi * np.cumsum(f0 * vib) / SR
    sig = sum((np.sin(k * phase) / k) * (0.85 ** k) for k in range(1, 9))
    syll = 0.55 + 0.45 * np.maximum(0.0, np.sin(2.0 * math.pi * 3.8 * t))
    env = np.sin(math.pi * np.linspace(0.0, 1.0, n)) ** 0.55 * syll
    sig = _bandpass_sos(sig * env + rng.standard_normal(n).astype(np.float32) * 0.015, 170.0, 3600.0)
    return (sig / (np.max(np.abs(sig)) + 1e-6) * 0.65).astype(np.float32)


def synthesize_cue_stem(
    cue: dict[str, Any],
    dna: dict[str, Any],
    biome: str,
    slot_dur_s: float,
    voicestudio_up: bool,
    tmp_dir: Path,
) -> tuple[Path, str, float]:
    cid = cue["id"]
    speaker = cue["speaker"]
    text = _clean_tts_text(cue["text"])
    out_wav = STEM_DIR / f"{cid}.wav"
    tier1_wav = CLOUD_TAKES_DIR / f"{cid}.wav"

    # Tier 1: Cloud Colab/Kaggle drop
    if tier1_wav.is_file() and tier1_wav.stat().st_size > 1024:
        dur = apply_voice_dna_dsp(tier1_wav, out_wav, dna, cue, biome, slot_dur_s, apply_local_sculpt=False)
        return out_wav, "tier1_cloud", dur

    raw_wav = tmp_dir / f"{cid}_raw.wav"

    # Tier 2: Local VoiceStudio API (checked once up front via fast 1.5s ping)
    if voicestudio_up and synthesize_via_voicestudio(text, dna, raw_wav):
        dur = apply_voice_dna_dsp(raw_wav, out_wav, dna, cue, biome, slot_dur_s, apply_local_sculpt=False)
        return out_wav, "tier2_voicestudio", dur

    # Tier 3a: edge_tts neural synthesis (3 retries + secondary fallback voice)
    fb = dna["localFallback"]
    mod = EMOTION_MODS.get(cue.get("emotion", "deadpan"), EMOTION_MODS["deadpan"])
    edge_rate = _shift_rate(fb["edgeRate"], int(mod["rate_pct"]))
    edge_pitch = _shift_pitch(fb["edgePitch"], int(mod["pitch_hz"]))
    mp3_path = tmp_dir / f"{cid}.mp3"
    try:
        used_voice = asyncio.run(
            _synth_edge_tts_with_retry(text, speaker, fb["edgeTtsVoice"], edge_rate, edge_pitch, mp3_path)
        )
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(mp3_path), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(raw_wav)],
            check=True,
        )
        dur = apply_voice_dna_dsp(raw_wav, out_wav, dna, cue, biome, slot_dur_s, apply_local_sculpt=True)
        return out_wav, f"tier3_edge_tts({used_voice})", dur
    except Exception as edge_exc:
        print(f"  WARN {cid}: edge_tts failed ({edge_exc}); trying System.Speech...")

    # Tier 3b: Windows System.Speech offline fallback
    try:
        _synth_system_speech_wav(text, speaker, raw_wav)
        if raw_wav.is_file() and raw_wav.stat().st_size > 512:
            dur = apply_voice_dna_dsp(raw_wav, out_wav, dna, cue, biome, slot_dur_s, apply_local_sculpt=True)
            return out_wav, "tier3_system_speech", dur
    except Exception as sys_exc:
        print(f"  WARN {cid}: System.Speech failed ({sys_exc}); using formant fallback.")

    # Tier 3c: Deterministic formant fallback
    mono = _synth_formant_fallback(speaker, slot_dur_s, seed=int(dna["chatterbox"]["seed"]) + len(cid))
    _write_wav_mono_16(raw_wav, mono)
    dur = apply_voice_dna_dsp(raw_wav, out_wav, dna, cue, biome, slot_dur_s, apply_local_sculpt=False)
    return out_wav, "tier3_formant", dur


# ---------------------------------------------------------------------------
# Rhubarb phonetic lipsync + fast RMS/ZCR Python fallback
# ---------------------------------------------------------------------------

def _rms_zcr_lipsync_fallback(wav_path: Path, dur_s: float) -> dict[str, Any]:
    mono = _read_audio_mono_48k(wav_path)
    step = int(SR * 0.055)
    raw_cues: list[tuple[float, float, str]] = []
    for idx in range(0, len(mono), step):
        seg = mono[idx : min(len(mono), idx + step)]
        if len(seg) < 16:
            continue
        rms = float(np.sqrt(np.mean(seg ** 2) + 1e-12))
        zcr = float(np.mean(np.abs(np.diff(np.signbit(seg)))))
        if rms < 0.018:
            shape = "X"
        elif zcr > 0.24:
            shape = "G" if rms < 0.11 else "B"  # fricatives / teeth
        elif rms < 0.055:
            shape = "A"  # closed / m-b-p
        elif rms < 0.10:
            shape = "B"
        elif rms < 0.16:
            shape = "C" if zcr > 0.09 else "E"
        elif rms < 0.24:
            shape = "D"
        else:
            shape = "F" if zcr < 0.08 else "D"
        t0 = round(idx / SR, 2)
        t1 = round(min(dur_s, (idx + len(seg)) / SR), 2)
        if t1 > t0:
            if raw_cues and raw_cues[-1][2] == shape:
                raw_cues[-1] = (raw_cues[-1][0], t1, shape)
            else:
                raw_cues.append((t0, t1, shape))
    if not raw_cues:
        raw_cues = [(0.0, round(max(0.05, dur_s), 2), "X")]
    return {
        "metadata": {"soundFile": str(wav_path), "duration": round(dur_s, 2), "generator": "rms_zcr_fallback"},
        "mouthCues": [{"start": a, "end": b, "value": v} for a, b, v in raw_cues],
    }


def generate_lipsync(cue_id: str, wav_path: Path, dur_s: float) -> str:
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)
    out_json = LIPSYNC_DIR / f"{cue_id}.lipsync.json"
    if RHUBARB_EXE.is_file():
        try:
            subprocess.run(
                [
                    str(RHUBARB_EXE),
                    "-f", "json",
                    "-r", "phonetic",
                    str(wav_path),
                    "-o", str(out_json),
                ],
                check=True,
                capture_output=True,
                text=True,
                timeout=35,
            )
            if out_json.is_file() and out_json.stat().st_size > 20:
                return "rhubarb_phonetic"
        except Exception as exc:
            print(f"  WARN {cue_id}: rhubarb failed ({exc}); using RMS/ZCR fallback.")
    data = _rms_zcr_lipsync_fallback(wav_path, dur_s)
    out_json.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return "rms_zcr_fallback"


# ---------------------------------------------------------------------------
# Score bed + procedural anime SFX engine
# ---------------------------------------------------------------------------

def _pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    ang = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * (math.pi * 0.25)
    return np.stack([mono * math.cos(ang), mono * math.sin(ang)], axis=1).astype(np.float32)


def _add_stereo(mix: np.ndarray, start_s: float, clip: np.ndarray, gain: float = 1.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= N_SAMPLES or len(clip) == 0:
        return
    s0 = 0
    if i0 < 0:
        s0 = -i0
        i0 = 0
    n = min(N_SAMPLES - i0, len(clip) - s0)
    if n > 0:
        mix[i0 : i0 + n] += clip[s0 : s0 + n] * gain


def _add_mono(mix: np.ndarray, start_s: float, mono: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    _add_stereo(mix, start_s, _pan_stereo(mono, pan), gain=gain)


def _loop_crossfade(src: np.ndarray, target_len: int, xfade_s: float = 1.5) -> np.ndarray:
    xf = min(int(xfade_s * SR), max(64, len(src) // 5))
    out = src.copy()
    while len(out) < target_len + xf:
        t = np.linspace(0.0, math.pi * 0.5, xf, dtype=np.float32)[:, None]
        fade_out = np.cos(t)
        fade_in = np.sin(t)
        blended = out[-xf:] * fade_out + src[:xf] * fade_in
        out = np.concatenate([out[:-xf], blended, src[xf:]], axis=0)
    return out[:target_len].astype(np.float32)


def build_score_bed() -> np.ndarray:
    """Loads mortalume_slowwalk.wav (or synthesizes fallback), shapes Day Trial vs Night Duel."""
    if BGM_SRC.is_file():
        data, sr_in = sf.read(str(BGM_SRC), always_2d=True, dtype="float32")
        if data.shape[1] == 1:
            data = np.repeat(data, 2, axis=1)
        data = data[:, :2]
        if sr_in != SR and len(data) > 1:
            new_n = int(round(len(data) * SR / sr_in))
            old_x = np.arange(len(data), dtype=np.float64)
            new_x = np.linspace(0.0, len(data) - 1, new_n, dtype=np.float64)
            data = np.stack(
                [np.interp(new_x, old_x, data[:, c]) for c in range(2)], axis=1
            ).astype(np.float32)
        full_bgm = _loop_crossfade(data, N_SAMPLES, xfade_s=1.5)
        peak = float(np.max(np.abs(full_bgm))) + 1e-6
        full_bgm = full_bgm / peak
    else:
        t = np.arange(N_SAMPLES, dtype=np.float32) / SR
        bass_f = 46.25 + 3.0 * np.sin(2.0 * math.pi * 0.25 * t)
        ph = 2.0 * math.pi * np.cumsum(bass_f) / SR
        kick = np.sin(2.0 * math.pi * (55.0 * np.exp(-((t % 0.48) * 14.0)) + 34.0) * (t % 0.48))
        kick *= np.exp(-((t % 0.48) * 7.5))
        pulse = np.tanh(np.sin(ph) * 2.1) * 0.35 + kick * 0.45
        hat = _bandpass_sos(RNG.standard_normal(N_SAMPLES).astype(np.float32), 6200.0, 12500.0)
        hat *= np.exp(-((t % 0.24) * 32.0)) * 0.14
        full_bgm = np.stack([pulse + hat, pulse - hat * 0.6], axis=1).astype(np.float32)

    # Day Trial (0..64s): lighter, filtered tense pulse so courtyard comedy/tension breathes
    n_day = int(NIGHT_START_S * SR)
    day_bed = np.stack(
        [_lowpass_sos(full_bgm[:n_day, c], 680.0, order=2) for c in range(2)], axis=1
    ) * 0.20
    # Add crisp subtle pizzicato/clockwork tick pulse during Day Trial standoff
    td = np.arange(n_day, dtype=np.float32) / SR
    tick_env = np.exp(-((td % 0.50) * 34.0)) * (0.3 + 0.7 * np.clip((td - 18.0) / 30.0, 0.0, 1.0))
    tick = np.sin(2.0 * math.pi * 195.0 * td) * tick_env * 0.055
    day_bed[:, 0] += tick
    day_bed[:, 1] += tick * 0.85

    # Night Duel (64..112s): full dark crossfaded score driving aerial combat
    night_bed = full_bgm[n_day:].copy() * 0.34
    xf = int(1.6 * SR)
    t_xf = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    score = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    score[:n_day] = day_bed
    score[n_day:] = night_bed
    # Smooth swell into night duel
    score[n_day - xf : n_day] = day_bed[-xf:] * (1.0 - t_xf) + full_bgm[n_day - xf : n_day] * 0.28 * t_xf

    # Intro fade + clean final tail fade
    fi = int(0.45 * SR)
    fo = int(0.42 * SR)
    score[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    score[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
    return score


def synth_badge_clang(dur_s: float = 0.72) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    modes = [(942.0, 1.0, 5.2), (1685.0, 0.72, 7.8), (2490.0, 0.45, 11.5), (3820.0, 0.28, 16.0)]
    ring = sum(a * np.sin(2.0 * math.pi * f * t) * np.exp(-t * d) for f, a, d in modes)
    clink = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 2400.0, 9500.0) * np.exp(-t * 48.0)
    # Double bounce on stone
    bounce_i = int(0.14 * SR)
    ring[bounce_i:] += ring[:-bounce_i] * 0.34
    return (ring * 0.38 + clink * 0.65).astype(np.float32)


def synth_trial_bell(dur_s: float = 2.8) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    partials = [(196.0, 1.0, 1.05), (392.0, 0.62, 1.35), (466.0, 0.38, 1.8), (588.0, 0.44, 2.2), (984.0, 0.22, 3.1)]
    sig = sum(a * np.sin(2.0 * math.pi * f * t) * np.exp(-t * d) for f, a, d in partials)
    strike = _lowpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 1400.0) * np.exp(-t * 36.0) * 0.55
    return (sig * 0.45 + strike).astype(np.float32)


def synth_crowd(dur_s: float, energy: float = 0.6, roar: bool = False) -> np.ndarray:
    n = int(dur_s * SR)
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)
    noise = RNG.standard_normal(n).astype(np.float32)
    lo, hi = (260.0, 2600.0) if roar else (420.0, 1850.0)
    body = _bandpass_sos(noise, lo, hi, order=2)
    mod_hz = 2.2 if roar else 6.4  # laughter ripples vs stadium swell
    swell = 0.55 + 0.45 * np.sin(2.0 * math.pi * mod_hz * t * dur_s)
    env = np.maximum(0.0, np.sin(t * math.pi)) ** (0.45 if roar else 0.72)
    return (body * swell * env * energy).astype(np.float32)


def synth_cyan_snap(dur_s: float = 0.65) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    glide = 2680.0 * np.exp(-t * 9.5) + 420.0
    glass = np.sin(2.0 * math.pi * np.cumsum(glide) / SR) * np.exp(-t * 6.5)
    shimmer = (
        np.sin(2.0 * math.pi * 1760.0 * t) * 0.45
        + np.sin(2.0 * math.pi * 3520.0 * t) * 0.30
    ) * np.exp(-t * 12.0)
    crack = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 2600.0, 11000.0) * np.exp(-t * 58.0)
    sub = np.sin(2.0 * math.pi * 54.0 * t) * np.exp(-t * 8.5)
    return (glass * 0.52 + shimmer * 0.38 + crack * 0.85 + sub * 0.68).astype(np.float32)


def synth_bench_crash(dur_s: float = 1.15) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    noise = RNG.standard_normal(len(t)).astype(np.float32)
    thud = _lowpass_sos(noise, 240.0) * np.exp(-t * 9.0) * 1.15
    splinter = _bandpass_sos(noise, 1100.0, 5200.0) * (
        np.exp(-t * 28.0) + 0.72 * np.exp(-np.maximum(0.0, t - 0.11) * 32.0) * (t >= 0.11)
        + 0.48 * np.exp(-np.maximum(0.0, t - 0.25) * 38.0) * (t >= 0.25)
    )
    wood_res = np.sin(2.0 * math.pi * 142.0 * t) * np.exp(-t * 11.5) * 0.55
    return (thud + splinter * 0.78 + wood_res).astype(np.float32)


def synth_impact_slam(dur_s: float = 1.55) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    f = 135.0 * np.exp(-t * 5.8) + 33.0
    sub = np.tanh(np.sin(2.0 * math.pi * np.cumsum(f) / SR) * 2.4) * np.exp(-t * 2.6)
    boom = _lowpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 420.0) * np.exp(-t * 3.8)
    crack = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 1600.0, 8800.0) * np.exp(-t * 26.0)
    return (sub * 0.90 + boom * 0.65 + crack * 0.85).astype(np.float32)


def synth_gravity_swell(dur_s: float = 4.6) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    norm = t / max(1e-5, dur_s)
    f = 62.0 - 20.0 * norm
    ph = 2.0 * math.pi * np.cumsum(f) / SR
    brass = np.tanh((np.sin(ph) + 0.5 * np.sin(2.0 * ph) + 0.25 * np.sin(3.0 * ph)) * 1.9)
    rumble = _lowpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 180.0) * 0.5
    env = (norm ** 1.4) * np.exp(-np.maximum(0.0, norm - 0.82) * 14.0)
    return ((brass * 0.55 + rumble * 0.45) * env).astype(np.float32)


def synth_rain_bed(dur_s: float) -> np.ndarray:
    n = int(dur_s * SR)
    l_n = RNG.standard_normal(n).astype(np.float32)
    r_n = RNG.standard_normal(n).astype(np.float32)
    rain_l = _bandpass_sos(l_n, 1400.0, 8200.0, order=2) * 0.14 + _lowpass_sos(l_n, 380.0, order=2) * 0.08
    rain_r = _bandpass_sos(r_n, 1450.0, 8500.0, order=2) * 0.14 + _lowpass_sos(r_n, 360.0, order=2) * 0.08
    # Occasional droplet sparkle
    drops = (RNG.random(n) > 0.9994).astype(np.float32)
    rain_l += _bandpass_sos(drops, 2800.0, 6500.0, order=2) * 0.45
    drops_r = (RNG.random(n) > 0.9994).astype(np.float32)
    rain_r += _bandpass_sos(drops_r, 2800.0, 6500.0, order=2) * 0.45
    fi = min(n // 4, int(1.4 * SR))
    fo = min(n // 4, int(0.8 * SR))
    stereo = np.stack([rain_l, rain_r], axis=1).astype(np.float32)
    stereo[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    stereo[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
    return stereo


def synth_thruster_roar(dur_s: float = 3.2) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    noise = RNG.standard_normal(len(t)).astype(np.float32)
    jet = _bandpass_sos(noise, 180.0, 2600.0)
    whine = np.sin(2.0 * math.pi * (420.0 + 980.0 * np.clip(t / 1.4, 0.0, 1.0)) * t) * 0.16
    ignite = _lowpass_sos(noise, 260.0) * np.exp(-t * 4.2) * 1.15
    env = (1.0 - np.exp(-t * 28.0)) * np.exp(-np.maximum(0.0, t - 1.9) * 1.8)
    return ((jet * 0.65 + whine) * env + ignite).astype(np.float32)


def synth_sword_clang(dur_s: float = 0.72, pitch_scale: float = 1.0) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    freqs = [740.0 * pitch_scale, 1185.0 * pitch_scale, 1940.0 * pitch_scale, 3120.0 * pitch_scale]
    ring = sum(np.sin(2.0 * math.pi * f * t) * np.exp(-t * (5.2 + i * 2.5)) for i, f in enumerate(freqs))
    hit = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 2100.0, 9200.0) * np.exp(-t * 40.0)
    return (ring * 0.25 + hit * 0.82).astype(np.float32)


def synth_drag_groan(dur_s: float = 2.1) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    f = 92.0 - 38.0 * np.clip(t / dur_s, 0.0, 1.0)
    ph = 2.0 * math.pi * np.cumsum(f) / SR
    creak = np.tanh((np.sin(ph) + 0.6 * np.sin(ph * 1.498)) * 2.2)
    hiss = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 900.0, 4800.0) * 0.35
    env = (1.0 - np.exp(-t * 18.0)) * np.exp(-t * 1.15)
    return ((creak * 0.68 + hiss) * env).astype(np.float32)


def synth_thermal_explosion(dur_s: float = 3.2) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    noise = RNG.standard_normal(len(t)).astype(np.float32)
    f = 152.0 * np.exp(-t * 4.5) + 31.0
    sub = np.tanh(np.sin(2.0 * math.pi * np.cumsum(f) / SR) * 2.6) * np.exp(-t * 1.5)
    boom = _lowpass_sos(noise, 390.0) * np.exp(-t * 2.0) * 0.95
    plasma = _bandpass_sos(noise, 1400.0, 9600.0) * np.exp(-t * 3.8) * 1.05
    return (sub * 0.95 + boom * 0.72 + plasma * 0.85).astype(np.float32)


def synth_steam_hiss(dur_s: float = 2.1) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    hiss = _bandpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 2600.0, 10500.0)
    env = (1.0 - np.exp(-t * 22.0)) * np.exp(-t * 1.45)
    return (hiss * env * 0.62).astype(np.float32)


def synth_gravity_thump(dur_s: float = 1.25, f_start: float = 96.0) -> np.ndarray:
    t = np.arange(int(dur_s * SR), dtype=np.float32) / SR
    f = f_start * np.exp(-t * 7.8) + 32.0
    sub = np.tanh(np.sin(2.0 * math.pi * np.cumsum(f) / SR) * 2.2) * np.exp(-t * 3.2)
    gravel = _lowpass_sos(RNG.standard_normal(len(t)).astype(np.float32), 280.0) * np.exp(-t * 8.5) * 0.6
    return (sub * 0.96 + gravel).astype(np.float32)


def add_all_sfx(sfx_mix: np.ndarray) -> None:
    # Day Trial SFX
    _add_mono(sfx_mix, 0.05, synth_badge_clang(), gain=0.62, pan=0.10)
    _add_mono(sfx_mix, 18.00, synth_trial_bell(), gain=0.58, pan=0.0)
    _add_mono(sfx_mix, 25.80, synth_crowd(2.5, energy=0.45, roar=False), gain=0.48, pan=0.0)
    _add_mono(sfx_mix, 36.45, synth_cyan_snap(), gain=0.82, pan=0.0)
    _add_mono(sfx_mix, 38.20, synth_bench_crash(), gain=0.86, pan=0.32)
    _add_mono(sfx_mix, 51.75, synth_impact_slam(), gain=0.95, pan=0.0)
    _add_mono(sfx_mix, 51.90, synth_crowd(3.1, energy=0.78, roar=True), gain=0.52, pan=0.0)
    _add_mono(sfx_mix, 58.00, synth_gravity_swell(), gain=0.56, pan=0.0)

    # Night Duel continuous rain hiss (01:04 - 01:52)
    _add_stereo(sfx_mix, NIGHT_START_S, synth_rain_bed(DURATION_SEC - NIGHT_START_S), gain=0.82)

    # Thruster ignition roar (01:05.5)
    _add_mono(sfx_mix, 65.50, synth_thruster_roar(3.2), gain=0.76, pan=0.22)

    # Aerial sword clangs (01:20 - 01:32)
    clangs = [
        (80.10, 0.96, -0.20, 0.64),
        (81.45, 1.12, 0.25, 0.60),
        (82.90, 0.88, -0.08, 0.72),
        (84.20, 1.24, 0.18, 0.58),
        (85.75, 0.94, -0.24, 0.68),
        (87.10, 1.08, 0.10, 0.74),
        (89.80, 1.18, 0.28, 0.56),
        (91.35, 0.91, -0.14, 0.68),
    ]
    for t_s, pitch_s, pan, gain in clangs:
        _add_mono(sfx_mix, t_s, synth_sword_clang(0.75, pitch_s), gain=gain, pan=pan)

    # Drag-crawl groan after silence drop 2 (01:36.5)
    _add_mono(sfx_mix, 96.45, synth_cyan_snap(0.55), gain=0.66, pan=0.0)
    _add_mono(sfx_mix, 96.50, synth_drag_groan(2.2), gain=0.72, pan=0.0)

    # 3,000C sub-explosion (01:41.65)
    _add_mono(sfx_mix, 101.65, synth_thermal_explosion(3.3), gain=0.98, pan=0.0)

    # Cooling molten blade steam hiss (01:46.0)
    _add_mono(sfx_mix, 106.00, synth_steam_hiss(2.0), gain=0.58, pan=0.14)

    # Heavy Veyr footstep gravity thump (01:47.5)
    _add_mono(sfx_mix, 107.50, synth_gravity_thump(1.3, f_start=92.0), gain=0.88, pan=0.0)

    # Final cliffhanger sub-thump (01:51.6)
    _add_mono(sfx_mix, 111.60, synth_gravity_thump(0.39, f_start=110.0), gain=0.95, pan=0.0)


# ---------------------------------------------------------------------------
# Hard silence enforcement + envelope export
# ---------------------------------------------------------------------------

def _apply_dips_and_silence(stereo: np.ndarray, fade_ms: float = 4.0) -> None:
    fade_n = max(8, int(round(fade_ms * SR / 1000.0)))
    # Subtle star-glint dips
    for f0, f1, atten in STAR_GLINT_WINDOWS:
        s0, s1 = f0 * SPF, min(N_SAMPLES, f1 * SPF)
        stereo[s0:s1] *= atten
    # Dead silence drops with click-free pre/post cosine ramps outside window
    for f0, f1 in SILENCE_DROP_FRAMES:
        s0, s1 = f0 * SPF, min(N_SAMPLES, f1 * SPF)
        if s0 >= fade_n:
            stereo[s0 - fade_n : s0] *= np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]
        stereo[s0:s1] = 0.0
        if s1 + fade_n <= N_SAMPLES:
            stereo[s1 : s1 + fade_n] *= np.linspace(0.0, 1.0, fade_n, dtype=np.float32)[:, None]


def _hard_zero_pcm16_silence_windows(wav_path: Path) -> tuple[float, float, float]:
    """Guarantees EXACT 112.000s (5,376,000 frames) and exact 0.000000 peak in silence drops AFTER loudnorm."""
    with wave.open(str(wav_path), "rb") as wf:
        assert wf.getnchannels() == 2 and wf.getsampwidth() == 2 and wf.getframerate() == SR
        raw = wf.readframes(wf.getnframes())
    pcm = np.frombuffer(raw, dtype=np.int16).reshape(-1, 2).copy()
    if len(pcm) < N_SAMPLES:
        pad = np.zeros((N_SAMPLES - len(pcm), 2), dtype=np.int16)
        pcm = np.concatenate([pcm, pad], axis=0)
    elif len(pcm) > N_SAMPLES:
        pcm = pcm[:N_SAMPLES]

    peaks: list[float] = []
    for f0, f1 in SILENCE_DROP_FRAMES:
        s0, s1 = f0 * SPF, min(N_SAMPLES, f1 * SPF)
        pcm[s0:s1, :] = 0
        peaks.append(float(np.max(np.abs(pcm[s0:s1, :]))) / 32768.0)

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    dur_s = len(pcm) / SR
    return peaks[0], peaks[1], dur_s


def build_envelope(voice_mix: np.ndarray, master_wav: Path) -> list[dict[str, Any]]:
    data, _ = sf.read(str(master_wav), always_2d=True, dtype="float32")
    mono_master = data[:, :2].mean(axis=1)
    mono_voice = voice_mix[:, :2].mean(axis=1)
    sub_sig = _lowpass_sos(mono_master, 125.0, order=3)

    silence_set: set[int] = set()
    for f0, f1 in SILENCE_DROP_FRAMES:
        silence_set.update(range(f0, f1))

    frames: list[dict[str, Any]] = []
    for f in range(TOTAL_FRAMES):
        s0, s1 = f * SPF, (f + 1) * SPF
        v_rms = float(np.sqrt(np.mean(mono_voice[s0:s1] ** 2) + 1e-12))
        b_rms = float(np.sqrt(np.mean(sub_sig[s0:s1] ** 2) + 1e-12))
        is_sil = f in silence_set
        frames.append(
            {
                "frame": f,
                "voiceRms": 0.0 if is_sil else round(min(1.0, v_rms * 3.8), 4),
                "subBass": 0.0 if is_sil else round(min(1.0, b_rms * 4.2), 4),
                "silenceDrop": is_sil,
            }
        )
    return frames


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PUB_DIR.mkdir(parents=True, exist_ok=True)
    STEM_DIR.mkdir(parents=True, exist_ok=True)
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)

    script = json.loads(SCRIPT_PATH.read_text(encoding="utf-8"))
    cues: list[dict[str, Any]] = script["dialogueCues"]
    cue_meta: dict[str, dict[str, Any]] = script.get("cueMetadata", {})

    voicestudio_up = is_voicestudio_available(timeout_s=1.5)
    print(f"VOICESTUDIO_LOCAL={'UP' if voicestudio_up else 'OFFLINE'} | CUES={len(cues)}")

    voice_mix = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    voice_activity = np.zeros(N_SAMPLES, dtype=np.float32)
    dna_cache: dict[str, dict[str, Any]] = {}

    silence_intervals_s = [(f0 / FPS, f1 / FPS) for f0, f1 in SILENCE_DROP_FRAMES]

    with tempfile.TemporaryDirectory(prefix="fz_ep01_") as tmp_s:
        tmp_dir = Path(tmp_s)
        for idx, cue in enumerate(cues):
            cid = cue["id"]
            speaker = cue["speaker"]
            if speaker not in dna_cache:
                dna_cache[speaker] = load_voice_dna(speaker)
            dna = dna_cache[speaker]

            start_s = float(cue["startSec"])
            end_s = float(cue["endSec"])
            # Prevent bleeding into next cue or silence drops
            max_end_s = end_s
            if idx + 1 < len(cues):
                max_end_s = min(max_end_s, float(cues[idx + 1]["startSec"]) - 0.08)
            for sil_a, _ in silence_intervals_s:
                if start_s < sil_a <= max_end_s + 0.15:
                    max_end_s = min(max_end_s, sil_a - 0.08)
            slot_dur_s = max(0.45, max_end_s - start_s)

            biome = cue_meta.get(cid, {}).get(
                "biome", "twilight_square_night" if start_s >= NIGHT_START_S else "arcane_academy_day"
            )
            wav_path, tier, dur_s = synthesize_cue_stem(
                cue, dna, biome, slot_dur_s, voicestudio_up, tmp_dir
            )
            lip_mode = generate_lipsync(cid, wav_path, dur_s)

            mono = _read_audio_mono_48k(wav_path)
            pan = 0.0 if cue.get("isVoiceOver") else float(dna["localFallback"].get("pan", 0.0))
            _add_mono(voice_mix, start_s, mono, gain=1.08, pan=pan)

            i0 = int(round(start_s * SR))
            i1 = min(N_SAMPLES, i0 + len(mono))
            if i1 > i0:
                voice_activity[i0:i1] = np.maximum(voice_activity[i0:i1], np.abs(mono[: i1 - i0]))

            print(f"  [{idx + 1:02d}/{len(cues)}] {cid} ({speaker:7s}) {start_s:6.2f}s dur={dur_s:.2f}s/{slot_dur_s:.2f}s {tier} lipsync={lip_mode}")

    # Score + ducking envelope under dialogue
    score = build_score_bed()
    duck_env = _lowpass_sos(voice_activity, 5.5, order=2)
    duck_gain = np.clip(1.0 - np.clip(duck_env * 3.8, 0.0, 1.0) * 0.56, 0.42, 1.0)[:, None]
    score *= duck_gain

    sfx_mix = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    add_all_sfx(sfx_mix)

    # Combine stems + pre-master dips & silence drops
    mix = score + sfx_mix * 0.88 + voice_mix
    _apply_dips_and_silence(mix, fade_ms=4.0)
    mix = np.tanh(mix * 1.08).astype(np.float32) * 0.94

    raw_master = OUT_DIR / "_fz_ep01_raw.wav"
    _write_wav_stereo_16(raw_master, mix)

    # Master to -14.0 LUFS / -1.0 dBFS TP via FFmpeg loudnorm
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", str(raw_master),
            "-af", "loudnorm=I=-14.0:TP=-1.0:LRA=11.0",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            str(OUT_MASTER),
        ],
        check=True,
    )
    raw_master.unlink(missing_ok=True)

    # Post-loudnorm exact sample-length clamp & literal 0.000000 silence enforcement
    sil_peak_1, sil_peak_2, dur_s = _hard_zero_pcm16_silence_windows(OUT_MASTER)
    shutil.copy2(OUT_MASTER, OUT_PUBLIC)

    frames = build_envelope(voice_mix, OUT_MASTER)
    OUT_ENV.write_text(
        json.dumps(
            {
                "fps": FPS,
                "durationFrames": TOTAL_FRAMES,
                "durationSec": DURATION_SEC,
                "sampleRate": SR,
                "silenceDropFrames": [list(pair) for pair in SILENCE_DROP_FRAMES],
                "frames": frames,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    size_kb = OUT_MASTER.stat().st_size // 1024
    print(
        f"SILENCE_PEAK_1={sil_peak_1:.6f} SILENCE_PEAK_2={sil_peak_2:.6f} "
        f"DURATION={dur_s:.3f}s SIZE_KB={size_kb} ENVELOPE_FRAMES={len(frames)}"
    )
    assert abs(dur_s - DURATION_SEC) < 1e-6, f"Duration mismatch: {dur_s}"
    assert sil_peak_1 == 0.0 and sil_peak_2 == 0.0, f"Silence leaked: {sil_peak_1}, {sil_peak_2}"


if __name__ == "__main__":
    main()
