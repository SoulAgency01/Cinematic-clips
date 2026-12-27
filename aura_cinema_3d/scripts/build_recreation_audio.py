#!/usr/bin/env python3
"""Builds 'My Dad Is the Demon King' (151.83s / 4,555f @ 30fps) dialogue stems
(3-tier VoiceDNA resolution with caching), Rhubarb lip-sync JSONs, lush act-shifted
fantasy soundtrack with eerie Void Annihilation dead-silence (f4204..f4378),
all 25 synthesized SFX events, and 2-pass FFmpeg loudnorm master (-14 LUFS / -1 dBFS TP).

3-Tier Automatic Voice Resolution per cue:
1. Cloud drop WAV: renders/voice_takes/demon_king_dad/<id>.wav
2. Optional local debpalash/VoiceStudio API (http://localhost:3900, 1.5s probe ONCE at startup)
3. Expressive local neural synthesis (edge_tts w/ 3-attempt retry & Semaphore(3)
   -> System.Speech -> formant fallback), sculpted through VoiceDNA.acousticChain.

Re-runs automatically skip valid cached dkd_XX.wav + dkd_XX.lipsync.json unless
--force is passed or a newer cloud drop / changed script text invalidates the cue.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import wave
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "aura_cinema_3d" / "voices"))
from voice_studio_client import is_voicestudio_available, synthesize_via_voicestudio  # noqa: E402

PROJECT_DIR = REPO_ROOT / "aura_cinema_3d" / "projects" / "demon_king_dad"
DIALOGUE_SCRIPT_PATH = PROJECT_DIR / "dialogue_script.json"
VOICES_DNA_DIR = REPO_ROOT / "aura_cinema_3d" / "voices"
CLOUD_DROPS_DIR = REPO_ROOT / "renders" / "voice_takes" / "demon_king_dad"
LIPSYNC_DIR = PROJECT_DIR / "lipsync"
VOICE_DIR = REPO_ROOT / "renders" / "aura_v_3d_test" / "dkd_voices"
RHUBARB_EXE = (
    REPO_ROOT
    / ".tools"
    / "rhubarb"
    / "Rhubarb-Lip-Sync-1.13.0-Windows"
    / "rhubarb.exe"
)
OUT_MASTER = REPO_ROOT / "renders" / "aura_v_3d_test" / "dkd_master_152s.wav"
OUT_PUBLIC = REPO_ROOT / "public" / "aura_3d_test" / "dkd_master_152s.wav"
OUT_ENV = PROJECT_DIR / "dkd_audio_envelope.json"

SR = 48000
FPS = 30
DURATION_FRAMES = 4555
DURATION_SEC = DURATION_FRAMES / FPS  # 151.833333...s
SAMPLES_PER_FRAME = SR // FPS  # 1600 exact
N_SAMPLES = DURATION_FRAMES * SAMPLES_PER_FRAME  # 7,288,000 exact

# Void Annihilation eerie dead-silence window (f4204..f4378 / 140.13s..145.93s)
VOID_START_FRAME = 4204
VOID_END_FRAME = 4378
VOID_START_S = VOID_START_FRAME / FPS
VOID_END_S = VOID_END_FRAME / FPS

SPEAKER_FILE_ALIASES = {"lucian": "lucien"}


def load_voice_dna(speaker_id: str) -> dict[str, Any]:
    mapped = SPEAKER_FILE_ALIASES.get(speaker_id, speaker_id)
    path = VOICES_DNA_DIR / f"{mapped}.json"
    if not path.is_file():
        raise FileNotFoundError(f"Missing VoiceDNA profile for '{speaker_id}': {path}")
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


def _is_valid_cached_wav(wav_path: Path) -> bool:
    if not wav_path.is_file() or wav_path.stat().st_size <= 1024:
        return False
    try:
        mono = read_wav_mono_48k(wav_path)
        if len(mono) < int(0.12 * SR):
            return False
        rms = float(np.sqrt(np.mean(mono ** 2)))
        return rms > 0.001
    except Exception:
        return False


def _is_valid_lipsync_json(ls_path: Path) -> int:
    if not ls_path.is_file() or ls_path.stat().st_size < 20:
        return 0
    try:
        data = json.loads(ls_path.read_text(encoding="utf-8"))
        cues = data.get("mouthCues", [])
        return len(cues) if isinstance(cues, list) and len(cues) > 0 else 0
    except Exception:
        return 0


def _meta_path_for(wav_path: Path) -> Path:
    return wav_path.with_suffix(".meta.json")


def _can_reuse_cache(
    out_wav: Path,
    out_ls: Path,
    cloud_wav: Path,
    text: str,
    speaker: str,
    win_dur: float,
    force: bool,
) -> tuple[bool, bool, str]:
    """Returns (reuse_wav, reuse_lipsync, tier_label)."""
    if force:
        return False, False, ""
    if not _is_valid_cached_wav(out_wav):
        return False, False, ""
    meta_path = _meta_path_for(out_wav)
    if not meta_path.is_file():
        return False, False, ""
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception:
        return False, False, ""

    if meta.get("text") != text or meta.get("speakerId") != speaker:
        return False, False, ""
    if abs(float(meta.get("windowDur", -1.0)) - win_dur) > 0.08:
        return False, False, ""

    has_cloud = cloud_wav.is_file() and cloud_wav.stat().st_size > 1024
    cloud_mtime = cloud_wav.stat().st_mtime if has_cloud else 0.0
    if has_cloud and (meta.get("source") != "cloud_takes" or float(meta.get("cloudMtime", 0.0)) < cloud_mtime):
        return False, False, ""
    if not has_cloud and meta.get("source") == "cloud_takes":
        return False, False, ""

    ls_ok = _is_valid_lipsync_json(out_ls) > 0
    return True, ls_ok, f"cached:{meta.get('source', 'wav')}"


def _save_meta(out_wav: Path, text: str, speaker: str, win_dur: float, source: str, cloud_mtime: float) -> None:
    _meta_path_for(out_wav).write_text(
        json.dumps(
            {
                "text": text,
                "speakerId": speaker,
                "windowDur": round(win_dur, 4),
                "source": source,
                "cloudMtime": cloud_mtime,
            },
            indent=2,
        ),
        encoding="utf-8",
    )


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
                await asyncio.sleep(0.75 * (attempt + 1))
    raise RuntimeError(f"edge_tts failed after 3 attempts for {voice}: {last_err}")


def _synth_system_speech_wav(text: str, rate_offset: int, out_wav: Path) -> None:
    safe_txt = text.replace("'", "''")
    safe_out = str(out_wav).replace("'", "''")
    ps_cmd = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$voices = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Gender -eq 'Male' }; "
        "if ($voices.Count -gt 0) { $s.SelectVoice($voices[0].VoiceInfo.Name) }; "
        f"$s.Rate = {rate_offset}; "
        f"$s.SetOutputToWaveFile('{safe_out}'); "
        f"$s.Speak('{safe_txt}'); "
        "$s.Dispose()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_cmd],
        check=True,
        capture_output=True,
        text=True,
        timeout=30,
    )


def _synth_formant_fallback(speaker_id: str, dur_s: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(round(max(0.55, dur_s * 0.85) * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f0 = 148.0 if speaker_id == "lucas" else 90.0 if speaker_id == "varreth" else 162.0 if speaker_id == "lucian" else 120.0
    phase = 2.0 * np.pi * f0 * t
    sig = sum((np.sin(k * phase) / k) * (0.86 ** k) for k in range(1, 9))
    env = np.sin(np.pi * np.linspace(0, 1, n)) ** 0.7
    sig = bandpass_fft(sig * env + rng.standard_normal(n).astype(np.float32) * 0.02, 180, 3400)
    return sig / (np.max(np.abs(sig)) + 1e-6) * 0.6


def _apply_acoustic_chain(
    raw_wav: Path,
    out_wav: Path,
    dna: dict[str, Any],
    window_dur: float,
    apply_pitch_sculpt: bool,
) -> float:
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

    tmp_wav = out_wav.with_suffix(".tmp.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw_wav), "-af", ",".join(filters), "-ar", str(SR), "-ac", "1", str(tmp_wav)],
        check=True,
    )
    mono = read_wav_mono_48k(tmp_wav)
    nz = np.where(np.abs(mono) > 0.008)[0]
    if len(nz) > 0:
        mono = mono[: min(len(mono), int(nz[-1]) + int(0.08 * SR))]
    dur = len(mono) / SR
    max_dur = max(0.40, window_dur - 0.05)
    if dur > max_dur:
        tempo = min(1.65, dur / max_dur)
        tempo_chain = f"atempo={tempo:.4f}"
        tmp_fit = out_wav.with_suffix(".fit.wav")
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(tmp_wav), "-af", tempo_chain, "-ar", str(SR), "-ac", "1", str(tmp_fit)],
            check=True,
        )
        mono = read_wav_mono_48k(tmp_fit)
        tmp_fit.unlink(missing_ok=True)
        nz = np.where(np.abs(mono) > 0.008)[0]
        if len(nz) > 0:
            mono = mono[: min(len(mono), int(nz[-1]) + int(0.06 * SR))]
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
        try:
            res = subprocess.run(
                [str(RHUBARB_EXE), "-f", "json", "-r", "phonetic", str(wav_path)],
                capture_output=True,
                text=True,
                timeout=45,
            )
            if res.returncode == 0 and res.stdout.strip().startswith("{"):
                data = json.loads(res.stdout)
                out_json.write_text(json.dumps(data, indent=2), encoding="utf-8")
                return len(data.get("mouthCues", []))
        except Exception as exc:
            print(f"  [WARN] Rhubarb fallback on {wav_path.name}: {exc}")
    fb = _energy_lipsync_fallback(wav_path, dur_s)
    out_json.write_text(json.dumps(fb, indent=2), encoding="utf-8")
    return len(fb["mouthCues"])


# ---------------------------------------------------------------------------
# Procedural Soundtrack (151.833s fantasy score shifting by act)
# ---------------------------------------------------------------------------

def _synth_marimba_note(hz: float, dur_s: float, vel: float = 1.0) -> np.ndarray:
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    env = np.minimum(1.0, t / 0.006) * np.exp(-t * 6.5)
    sig = (
        np.sin(2.0 * np.pi * hz * t)
        + 0.28 * np.sin(2.0 * np.pi * hz * 4.0 * t) * np.exp(-t * 14.0)
        + 0.08 * np.sin(2.0 * np.pi * hz * 2.0 * t)
    )
    return (sig * env * vel).astype(np.float32)


def _synth_flute_note(hz: float, dur_s: float, vel: float = 1.0, rng: np.random.Generator | None = None) -> np.ndarray:
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    vib = 1.0 + 0.006 * np.sin(2.0 * np.pi * 5.2 * t) * np.minimum(1.0, t / 0.14)
    phase = 2.0 * np.pi * hz * np.cumsum(vib) / SR
    env = smoothstep(0.0, 0.055, t) * (1.0 - smoothstep(max(0.05, dur_s - 0.08), dur_s, t))
    tone = np.sin(phase) + 0.22 * np.sin(2.0 * phase) + 0.06 * np.sin(3.0 * phase)
    if rng is not None:
        breath = bandpass_fft(rng.standard_normal(n).astype(np.float32), max(400.0, hz * 0.7), min(8000.0, hz * 2.4))
        tone = tone + breath * 0.06
    return (tone * env * vel).astype(np.float32)


def _synth_chime_note(hz: float, dur_s: float, vel: float = 1.0) -> np.ndarray:
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    env = np.minimum(1.0, t / 0.005) * np.exp(-t * 3.1)
    sig = (
        np.sin(2.0 * np.pi * hz * t)
        + 0.32 * np.sin(2.0 * np.pi * hz * 2.0 * t) * np.exp(-t * 5.0)
        + 0.14 * np.sin(2.0 * np.pi * hz * 3.0 * t) * np.exp(-t * 8.0)
    )
    return (sig * env * vel).astype(np.float32)


def _synth_string_pad(freqs: list[float], dur_s: float, gain: float = 0.04, cutoff_hz: float = 950.0) -> np.ndarray:
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    env = smoothstep(0.0, min(0.8, dur_s * 0.28), t) * (1.0 - smoothstep(max(0.1, dur_s - min(0.8, dur_s * 0.28)), dur_s, t))
    l_acc = np.zeros(n, dtype=np.float32)
    r_acc = np.zeros(n, dtype=np.float32)
    for fi, hz in enumerate(freqs):
        det = 0.003 * (1 if fi % 2 == 0 else -1)
        f_l = hz * (1.0 + det)
        f_r = hz * (1.0 - det)
        # Warm soft bowed saw approximation (sum of first 6 harmonics)
        wave_l = sum((np.sin(2.0 * np.pi * f_l * k * t) / (k ** 1.25)) for k in range(1, 7))
        wave_r = sum((np.sin(2.0 * np.pi * f_r * k * t) / (k ** 1.25)) for k in range(1, 7))
        trem = 0.90 + 0.10 * np.sin(2.0 * np.pi * (0.45 + fi * 0.11) * t)
        l_acc += wave_l * trem
        r_acc += wave_r * trem
    l_acc = lowpass_fft(l_acc * env, cutoff_hz) * gain
    r_acc = lowpass_fft(r_acc * env, cutoff_hz) * gain
    return np.stack([l_acc, r_acc], axis=1).astype(np.float32)


def _synth_brass_stab(freqs: list[float], dur_s: float, vel: float = 1.0) -> np.ndarray:
    n = int(round(dur_s * SR))
    t = np.arange(n, dtype=np.float32) / SR
    env = smoothstep(0.0, 0.045, t) * (1.0 - smoothstep(max(0.06, dur_s - 0.12), dur_s, t))
    acc_l = np.zeros(n, dtype=np.float32)
    acc_r = np.zeros(n, dtype=np.float32)
    for fi, hz in enumerate(freqs):
        br_l = sum(np.sin(2.0 * np.pi * hz * k * t) / (k ** 0.95) for k in range(1, 8))
        br_r = sum(np.sin(2.0 * np.pi * hz * (1.0025 if fi % 2 == 0 else 0.9975) * k * t) / (k ** 0.95) for k in range(1, 8))
        acc_l += br_l
        acc_r += br_r
    out_l = lowpass_fft(acc_l * env, 1650.0) * (0.048 * vel)
    out_r = lowpass_fft(acc_r * env, 1650.0) * (0.048 * vel)
    return np.stack([out_l, out_r], axis=1).astype(np.float32)


def build_dkd_soundtrack() -> np.ndarray:
    """151.833s fantasy soundtrack shifting cleanly across every act:
    - Act 1a (0.00..3.60s): dark ominous bass pulse & low D-minor drone
    - Act 1b–2 (3.60..15.40s): playful whimsical flute/marimba farm pluck
    - Act 3 (15.40..28.80s): somber dark strings & warm embers + gentle finger-grab celesta
    - Act 4–5 (28.80..53.50s): lighthearted magical chime groove
    - Act 6 (53.50..62.20s): quirky comedic pizzicato & twinkling bracelet chime bridge
    - Act 7–9 (62.20..125.60s): heroic brassy bounce (Orion, Academy exam, Lucian showdown)
    - Act 10 pre-void (125.60..140.13s): hushed suspense thinning to candle shimmer
    - Void Annihilation (140.13..145.93s / f4204..f4378): STRICT dead-silence on BGM!
    - Act 10 cow resolve (145.93..151.83s): soft gentle whimsical chord resolve
    """
    rng = np.random.default_rng(7717)
    t_all = np.arange(N_SAMPLES, dtype=np.float32) / SR
    bgm = np.zeros((N_SAMPLES, 2), dtype=np.float32)

    # ---- Act 1a (0.00 .. 3.60s): Dark ominous bass pulse & low fifth drone ----
    a1a_end = 3.60
    drone = _synth_string_pad([36.71, 55.00, 73.42, 110.00], a1a_end + 0.35, gain=0.068, cutoff_hz=380.0)
    add_stereo_at(bgm, 0.0, drone)
    for beat_t in np.arange(0.0, a1a_end, 0.60):
        n_p = int(0.45 * SR)
        nt = np.arange(n_p, dtype=np.float32) / SR
        f_drop = 68.0 - 28.0 * np.minimum(1.0, nt / 0.16)
        pulse = np.sin(2.0 * np.pi * np.cumsum(f_drop) / SR) * np.exp(-nt * 6.2) * 0.19
        add_stereo_at(bgm, float(beat_t), pan_stereo(pulse, 0.0))

    # ---- Act 1b–2 (3.60 .. 15.40s): Playful whimsical flute/marimba farm pluck ----
    farm_scale = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25]  # D major
    farm_pat = [0, 2, 3, 5, 3, 2, 4, 3, 0, 2, 4, 6, 5, 3, 2, 1]
    step_s = 0.28
    idx = 0
    for mt in np.arange(3.60, 15.10, step_s):
        hz = farm_scale[farm_pat[idx % len(farm_pat)]]
        pan = -0.35 if idx % 2 == 0 else 0.35
        note = _synth_marimba_note(hz, 0.42, vel=0.085)
        add_stereo_at(bgm, float(mt), pan_stereo(note, pan))
        if idx % 4 == 0:
            bass_hz = [146.83, 123.47, 98.00, 110.00][(idx // 4) % 4]
            bn = _synth_marimba_note(bass_hz, 0.65, vel=0.11)
            add_stereo_at(bgm, float(mt), pan_stereo(bn, 0.0))
        idx += 1

    flute_melody = [
        (4.2, 0.48, 587.33), (4.72, 0.36, 659.25), (5.12, 0.56, 739.99), (5.75, 0.45, 587.33),
        (6.8, 0.44, 493.88), (7.3, 0.40, 587.33), (7.8, 0.62, 659.25),
        (9.75, 0.45, 587.33), (10.25, 0.35, 739.99), (10.68, 0.55, 880.00), (11.3, 0.45, 739.99),
        (12.2, 0.50, 659.25), (12.8, 0.45, 587.33), (13.35, 0.72, 587.33),
    ]
    for ft, fdur, fhz in flute_melody:
        add_stereo_at(bgm, ft, pan_stereo(_synth_flute_note(fhz, fdur, vel=0.060, rng=rng), 0.14))

    # ---- Act 3 (15.40 .. 28.80s): Somber dark strings & embers ----
    a3_chords = [
        (15.20, 3.60, [146.83, 174.61, 220.00, 293.66]),  # Dm
        (18.60, 3.60, [116.54, 174.61, 233.08, 293.66]),  # Bb
        (22.00, 3.60, [98.00, 146.83, 196.00, 233.08]),   # Gm
        (25.30, 3.80, [110.00, 164.81, 220.00, 261.63]),  # Am -> warm tender resolve
    ]
    for cs, cd, cf in a3_chords:
        add_stereo_at(bgm, cs, _synth_string_pad(cf, cd, gain=0.056, cutoff_hz=760.0))
    # Distant crackling low ember bed
    ember_mask = smoothstep(15.1, 15.8, t_all) * (1.0 - smoothstep(28.1, 29.0, t_all))
    ember_noise = lowpass_fft(rng.standard_normal(N_SAMPLES).astype(np.float32), 420.0) * ember_mask * 0.032
    bgm[:, 0] += ember_noise * 0.9
    bgm[:, 1] += ember_noise
    # Tender music-box sparkle when baby Lucas grabs Varreth's finger (26.20..28.60s)
    for ct, chz in [(26.25, 587.33), (26.68, 659.25), (27.12, 880.00), (27.60, 1046.50)]:
        add_stereo_at(bgm, ct, pan_stereo(_synth_chime_note(chz, 1.35, vel=0.058), -0.15))

    # ---- Act 4–5 (28.80 .. 53.50s): Lighthearted magical chime groove ----
    chime_chords = [
        [261.63, 329.63, 392.00, 493.88],  # Cmaj7
        [220.00, 261.63, 329.63, 392.00],  # Am7
        [174.61, 220.00, 261.63, 329.63],  # Fmaj7
        [196.00, 246.94, 293.66, 392.00],  # G6
    ]
    bar_idx = 0
    for bt in np.arange(28.80, 53.30, 2.0):
        ch = chime_chords[bar_idx % len(chime_chords)]
        # Warm soft harmonic bed
        add_stereo_at(bgm, float(bt), _synth_string_pad([ch[0] * 0.5, ch[1], ch[2]], 2.15, gain=0.022, cutoff_hz=1100.0))
        # Bouncy chime + marimba arpeggio
        for sub in range(8):
            nt = float(bt) + sub * 0.25
            if nt >= 53.40:
                break
            hz = ch[sub % 4] * (2.0 if sub >= 4 else 1.0)
            if sub % 2 == 0:
                add_stereo_at(bgm, nt, pan_stereo(_synth_marimba_note(hz * 0.5, 0.35, vel=0.070), -0.25 + 0.08 * (sub % 4)))
            add_stereo_at(bgm, nt, pan_stereo(_synth_chime_note(hz, 0.55, vel=0.040), 0.32 if sub % 2 else -0.32))
            # Soft shaker tick
            if sub % 2 == 1:
                sn = int(0.032 * SR)
                shk = bandpass_fft(rng.standard_normal(sn).astype(np.float32), 4500, 10500) * np.exp(-np.arange(sn, dtype=np.float32) / (0.009 * SR)) * 0.024
                add_stereo_at(bgm, nt, pan_stereo(shk, 0.4))
        # Bass pluck on beat 1 & 3
        for off in (0.0, 1.0):
            if float(bt) + off < 53.40:
                add_stereo_at(bgm, float(bt) + off, pan_stereo(_synth_marimba_note(ch[0] * 0.5, 0.48, vel=0.105), 0.0))
        bar_idx += 1

    # ---- Act 6 (53.50 .. 62.20s): Comedic mischievous sneeze/moon/bracelet bridge ----
    pizz_seq = [
        (53.55, 196.00), (54.75, 293.66), (55.05, 369.99), (55.35, 440.00),
        (55.70, 587.33), (56.05, 739.99), (56.45, 880.00), (56.85, 1174.66),
    ]
    for pt, phz in pizz_seq:
        add_stereo_at(bgm, pt, pan_stereo(_synth_marimba_note(phz, 0.36, vel=0.068), 0.15))
    # Twinkling silver-bracelet chord shimmer (57.20 .. 62.20s)
    add_stereo_at(bgm, 57.15, _synth_string_pad([220.00, 277.18, 329.63, 440.00], 5.10, gain=0.032, cutoff_hz=1250.0))
    for ct, chz in [(57.4, 880.0), (57.8, 1108.73), (58.2, 1318.51), (59.2, 1760.0), (60.4, 1318.51), (61.2, 1108.73)]:
        add_stereo_at(bgm, ct, pan_stereo(_synth_chime_note(chz, 0.95, vel=0.042), float(rng.uniform(-0.4, 0.4))))

    # ---- Act 7–9 (62.20 .. 125.60s): Heroic brassy bounce ----
    hero_prog = [
        [146.83, 220.00, 293.66, 369.99],  # D major
        [110.00, 164.81, 220.00, 277.18],  # A major
        [123.47, 185.00, 246.94, 293.66],  # Bm
        [98.00, 146.83, 196.00, 246.94],   # G major
    ]
    # Small comedic hiccup drop right around rock boing (105.8..106.7s)
    hero_bar = 0
    for bt in np.arange(62.20, 125.40, 2.0):
        in_rock_gap = 105.5 <= bt < 106.9
        if not in_rock_gap:
            ch = hero_prog[hero_bar % len(hero_prog)]
            # Warm brass fifths hit on beat 1 and bounce on beat 3.5
            intensity = 1.0 if bt >= 93.5 else 0.72  # bolder at Academy!
            add_stereo_at(bgm, float(bt), _synth_brass_stab(ch, 0.95, vel=intensity))
            if float(bt) + 1.0 < 125.40:
                add_stereo_at(bgm, float(bt) + 1.0, _synth_brass_stab(ch[1:], 0.55, vel=intensity * 0.62))
            # Heroic snare-brush & kick bounce
            for off in (0.0, 1.0):
                kt = float(bt) + off
                if kt >= 125.40:
                    continue
                kn = int(0.18 * SR)
                knt = np.arange(kn, dtype=np.float32) / SR
                kf = 115.0 - 65.0 * np.minimum(1.0, knt / 0.08)
                kick = np.sin(2.0 * np.pi * np.cumsum(kf) / SR) * np.exp(-knt * 16.0) * (0.14 * intensity)
                add_stereo_at(bgm, kt, pan_stereo(kick, 0.0))
            for off in (0.5, 1.5):
                st = float(bt) + off
                if st >= 125.40:
                    continue
                sn = int(0.085 * SR)
                snr = bandpass_fft(rng.standard_normal(sn).astype(np.float32), 1100, 4800) * np.exp(-np.arange(sn, dtype=np.float32) / (0.022 * SR)) * (0.055 * intensity)
                add_stereo_at(bgm, st, pan_stereo(snr, 0.12))
            # Playful melodic chime/horn counter-line
            if hero_bar % 2 == 0:
                for step_i, sub_off in enumerate((0.0, 0.5, 0.75, 1.25)):
                    add_stereo_at(
                        bgm,
                        float(bt) + sub_off,
                        pan_stereo(_synth_flute_note(ch[step_i % len(ch)] * 2.0, 0.34, vel=0.036 * intensity, rng=rng), -0.22),
                    )
        hero_bar += 1

    # ---- Act 10 pre-void (125.60 .. 140.13s): Suspenseful thinning pad -> tiny candle glow ----
    add_stereo_at(bgm, 125.50, _synth_string_pad([146.83, 220.00, 293.66], 9.60, gain=0.034, cutoff_hz=620.0))
    add_stereo_at(bgm, 134.80, _synth_string_pad([110.00, 164.81, 220.00], 5.20, gain=0.022, cutoff_hz=480.0))
    for ct, chz in [(135.8, 523.25), (136.9, 659.25), (138.1, 783.99), (139.2, 659.25)]:
        add_stereo_at(bgm, ct, pan_stereo(_synth_chime_note(chz, 0.90, vel=0.030), 0.18))

    # ---- Soft gentle whimsical chord resolve AFTER Void (145.93 .. 151.83s): The Cow! ----
    add_stereo_at(bgm, 146.02, _synth_string_pad([174.61, 220.00, 261.63, 329.63, 392.00], 5.75, gain=0.048, cutoff_hz=1200.0))
    for ct, chz in [(146.15, 349.23), (146.50, 440.00), (146.85, 523.25), (147.25, 659.25), (148.20, 783.99), (149.40, 698.46)]:
        add_stereo_at(bgm, ct, pan_stereo(_synth_chime_note(chz, 1.55, vel=0.056), float(rng.uniform(-0.25, 0.25))))
    # Final cheeky marimba button at 151.25s
    add_stereo_at(bgm, 151.22, pan_stereo(_synth_marimba_note(523.25, 0.55, vel=0.068), 0.0))

    # Overall smooth fade in/out
    fade = smoothstep(0.0, 0.35, t_all) * (1.0 - smoothstep(DURATION_SEC - 0.55, DURATION_SEC, t_all))
    bgm *= fade[:, None]

    # STRICT eerie dead-silence during Void Annihilation (f4204..f4378 / 140.13s..145.93s)!
    v_fade_in = int(round(0.045 * SR))
    d0 = int(round(VOID_START_S * SR))
    d1 = min(N_SAMPLES, int(round(VOID_END_S * SR)))
    if d0 > v_fade_in:
        ramp = np.linspace(1.0, 0.0, v_fade_in, dtype=np.float32)[:, None]
        bgm[d0 - v_fade_in : d0] *= ramp
    bgm[d0:d1, :] = 0.0
    return bgm


# ---------------------------------------------------------------------------
# Procedural SFX Library (all 24 unique kinds / 25 events in dialogue_script.json)
# ---------------------------------------------------------------------------

def synthesize_sfx(kind: str, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)

    if kind == "torch_crackle":
        dur = 2.8
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        roar = bandpass_fft(rng.standard_normal(n).astype(np.float32), 160, 1200) * 0.22
        pops = np.zeros(n, dtype=np.float32)
        for p in rng.integers(0, n - 400, size=24):
            pn = int(rng.integers(80, 320))
            pops[p : p + pn] += bandpass_fft(rng.standard_normal(pn).astype(np.float32), 1800, 6500) * np.exp(-np.arange(pn) / 45.0) * float(rng.uniform(0.3, 0.9))
        env = smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(dur - 0.6, dur, t))
        return pan_stereo((roar + pops * 0.45) * env, -0.25)

    if kind == "whoosh_cut":
        dur = 0.42
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = np.sin(np.pi * np.linspace(0, 1, n)) ** 1.6
        lo = bandpass_fft(rng.standard_normal(n).astype(np.float32), 180, 900)
        hi = bandpass_fft(rng.standard_normal(n).astype(np.float32), 900, 3600)
        blend = np.sin(np.pi * np.linspace(0, 1, n))
        sig = (lo * (1.0 - blend) + hi * blend) * env * 0.65
        return pan_stereo(sig, 0.0)

    if kind == "fire_roar":
        dur = 2.6
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.35, t) * (1.0 - smoothstep(1.8, dur, t))
        mod = 0.78 + 0.22 * np.sin(2.0 * np.pi * 3.8 * t)
        low = lowpass_fft(rng.standard_normal(n).astype(np.float32), 460) * 0.52
        mid = bandpass_fft(rng.standard_normal(n).astype(np.float32), 500, 2200) * 0.16
        return np.stack([low + mid * 0.85, low * 0.95 + mid], axis=1) * (env * mod)[:, None]

    if kind == "baby_cry":
        dur = 1.15
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        f0 = 430.0 + 95.0 * np.sin(2.0 * np.pi * 2.1 * t) - 60.0 * (t / dur)
        phase = 2.0 * np.pi * np.cumsum(f0) / SR
        raw = sum(np.sin(k * phase) / (k ** 1.1) for k in range(1, 6))
        cry = bandpass_fft(raw, 650, 2400)
        env = (np.maximum(0.0, np.sin(np.pi * t / 0.54)) ** 0.85) * (1.0 - smoothstep(0.92, dur, t))
        return pan_stereo(cry * env * 0.30, 0.12)

    if kind == "magic_fizzle_out":
        dur = 1.1
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        f_drop = 1480.0 * np.exp(-t * 2.6) + 120.0
        tone = np.sin(2.0 * np.pi * np.cumsum(f_drop) / SR) * np.exp(-t * 2.4) * 0.28
        hiss = bandpass_fft(rng.standard_normal(n).astype(np.float32), 1800, 6800) * np.exp(-t * 3.2) * 0.24
        return pan_stereo(tone + hiss, 0.08)

    if kind == "spatial_rift":
        dur = 0.95
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        tear_f = 2800.0 * np.exp(-t * 4.5) + 95.0
        tear = np.sin(2.0 * np.pi * np.cumsum(tear_f) / SR + 2.4 * np.sin(2.0 * np.pi * 170.0 * t)) * np.exp(-t * 2.8)
        sub = np.sin(2.0 * np.pi * np.cumsum(110.0 - 65.0 * np.minimum(1.0, t / 0.4)) / SR) * np.exp(-t * 3.4)
        shimmer = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2600, 9200) * smoothstep(0.0, 0.03, t) * np.exp(-t * 4.5)
        return np.stack([tear * 0.30 + sub * 0.46 + shimmer * 0.24, tear * 0.26 + sub * 0.46 + shimmer * 0.30], axis=1)

    if kind == "wood_chop":
        dur = 0.38
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        thud = np.sin(2.0 * np.pi * np.cumsum(210.0 - 115.0 * np.minimum(1.0, t / 0.06)) / SR) * np.exp(-t * 26.0)
        crack = bandpass_fft(rng.standard_normal(n).astype(np.float32), 700, 3400) * np.exp(-t * 34.0)
        return pan_stereo(thud * 0.65 + crack * 0.42, -0.1)

    if kind == "black_flame_ignite":
        dur = 0.95
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        swell = smoothstep(0.0, 0.14, t) * np.exp(-t * 2.6)
        dark_sub = np.sin(2.0 * np.pi * (56.0 + 24.0 * np.sin(2.0 * np.pi * 6.0 * t)) * t) * swell * 0.50
        whoosh = bandpass_fft(rng.standard_normal(n).astype(np.float32), 240, 2600) * swell * 0.38
        return pan_stereo(dark_sub + whoosh, 0.05)

    if kind == "giant_wave_whoosh":
        dur = 2.0
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.45, t) * (1.0 - smoothstep(1.2, dur, t))
        wl = bandpass_fft(rng.standard_normal(n).astype(np.float32), 140, 2200) * env * 0.46
        wr = bandpass_fft(rng.standard_normal(n).astype(np.float32), 200, 2800) * env * 0.46
        return np.stack([wl, wr], axis=1)

    if kind == "dog_bark_triple":
        dur = 1.1
        n = int(dur * SR)
        buf = np.zeros(n, dtype=np.float32)
        for bi, (bt, f_base) in enumerate([(0.0, 290.0), (0.31, 340.0), (0.63, 250.0)]):
            bn = int(0.20 * SR)
            nt = np.arange(bn, dtype=np.float32) / SR
            f_env = f_base * (1.28 - 0.52 * (nt / 0.20))
            ph = 2.0 * np.pi * np.cumsum(f_env) / SR
            voiced = bandpass_fft(np.sin(ph) + 0.55 * np.sin(2.0 * ph) + 0.3 * rng.standard_normal(bn).astype(np.float32), 260, 1900)
            env = smoothstep(0.0, 0.018, nt) * np.exp(-nt * 12.5)
            i0 = int(bt * SR)
            buf[i0 : i0 + bn] += voiced * env * 0.55
        return pan_stereo(buf, 0.22)

    if kind == "sigh_deadpan":
        dur = 0.85
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.14, t) * np.exp(-t * 2.5)
        breath = bandpass_fft(rng.standard_normal(n).astype(np.float32), 380, 1850)
        tone = np.sin(2.0 * np.pi * np.cumsum(160.0 - 55.0 * (t / dur)) / SR) * 0.08
        return pan_stereo((breath * 0.34 + tone) * env, -0.08)

    if kind == "mega_sneeze":
        dur = 1.25
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        # Comedic inhale gasp (0..0.38s)
        inh_env = smoothstep(0.02, 0.26, t) * (1.0 - smoothstep(0.32, 0.40, t))
        inh = bandpass_fft(rng.standard_normal(n).astype(np.float32), 700, 3200) * inh_env * 0.30
        # Huge explosive "ACHOO!" (0.42..1.10s)
        exp_t = np.maximum(0.0, t - 0.42)
        exp_mask = (t >= 0.42).astype(np.float32)
        exp_env = smoothstep(0.42, 0.445, t) * np.exp(-exp_t * 5.2) * exp_mask
        boom = np.sin(2.0 * np.pi * np.cumsum(160.0 - 110.0 * np.minimum(1.0, exp_t / 0.20)) / SR) * 0.58
        blast = bandpass_fft(rng.standard_normal(n).astype(np.float32), 450, 5600) * 0.65
        return np.stack([(inh + (boom + blast * 0.9) * exp_env), (inh + (boom + blast) * exp_env)], axis=1)

    if kind == "rocket_whoosh":
        dur = 1.65
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.14, t) * np.exp(-t * 1.45)
        whistle_f = 320.0 + 1450.0 * (t / dur) ** 1.4
        whistle = np.sin(2.0 * np.pi * np.cumsum(whistle_f) / SR) * 0.18
        jet = bandpass_fft(rng.standard_normal(n).astype(np.float32), 260, 4200) * 0.42
        return pan_stereo((jet + whistle) * env, 0.25)

    if kind == "bracelet_clink":
        dur = 0.72
        n = int(dur * SR)
        buf = np.zeros(n, dtype=np.float32)
        for off, mult in [(0.0, 1.0), (0.14, 1.12)]:
            cn = int(0.48 * SR)
            ct = np.arange(cn, dtype=np.float32) / SR
            cl = (
                np.sin(2.0 * np.pi * 2420.0 * mult * ct) * np.exp(-ct * 11.0)
                + 0.6 * np.sin(2.0 * np.pi * 3910.0 * mult * ct) * np.exp(-ct * 14.0)
                + 0.35 * np.sin(2.0 * np.pi * 6120.0 * mult * ct) * np.exp(-ct * 22.0)
            )
            i0 = int(off * SR)
            buf[i0 : i0 + cn] += cl * 0.22
        return pan_stereo(buf, 0.08)

    if kind == "candle_blow_soft":
        dur = 0.65
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.09, t) * np.exp(-t * 4.0)
        puff = bandpass_fft(rng.standard_normal(n).astype(np.float32), 260, 1800) * env * 0.48
        return pan_stereo(puff, 0.0)

    if kind == "cake_splat":
        dur = 0.62
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        thud = np.sin(2.0 * np.pi * np.cumsum(145.0 - 95.0 * np.minimum(1.0, t / 0.12)) / SR) * np.exp(-t * 16.0) * 0.62
        squish = bandpass_fft(rng.standard_normal(n).astype(np.float32), 320, 2900) * np.exp(-t * 11.0) * (0.7 + 0.3 * np.sin(2.0 * np.pi * 24.0 * t)) * 0.48
        return pan_stereo(thud + squish, 0.04)

    if kind == "cake_chomp_x3":
        dur = 1.05
        n = int(dur * SR)
        buf = np.zeros(n, dtype=np.float32)
        for bt, f_mod in [(0.0, 220.0), (0.30, 265.0), (0.60, 195.0)]:
            cn = int(0.22 * SR)
            nt = np.arange(cn, dtype=np.float32) / SR
            snap = np.sin(2.0 * np.pi * np.cumsum(f_mod - 110.0 * (nt / 0.22)) / SR) * np.exp(-nt * 22.0) * 0.48
            crunch = bandpass_fft(rng.standard_normal(cn).astype(np.float32), 650, 3800) * np.exp(-nt * 19.0) * 0.42
            i0 = int(bt * SR)
            buf[i0 : i0 + cn] += snap + crunch
        return pan_stereo(buf, 0.18)

    if kind == "rock_boing":
        dur = 0.78
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        f_b = 185.0 + 145.0 * np.exp(-t * 2.5) * np.sin(2.0 * np.pi * 11.5 * t) + 60.0 * (t / dur)
        boing = (np.sin(2.0 * np.pi * np.cumsum(f_b) / SR) + 0.28 * np.sin(4.0 * np.pi * np.cumsum(f_b) / SR)) * np.exp(-t * 2.9)
        return pan_stereo(boing * 0.44, -0.1)

    if kind == "fireball_charge":
        dur = 2.4
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        u = t / dur
        f_r = 95.0 + 480.0 * (u ** 1.8)
        hum = np.sin(2.0 * np.pi * np.cumsum(f_r) / SR) * (u ** 1.4) * 0.34
        crackle = bandpass_fft(rng.standard_normal(n).astype(np.float32), 800, 4600) * (u ** 1.7) * 0.28
        env = smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(dur - 0.12, dur, t))
        return np.stack([(hum + crackle * 0.85) * env, (hum + crackle) * env], axis=1)

    if kind == "fireball_boom":
        dur = 1.9
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        sub = np.sin(2.0 * np.pi * np.cumsum(115.0 * np.exp(-t * 4.5) + 34.0) / SR) * np.exp(-t * 2.1) * 0.72
        blast = lowpass_fft(rng.standard_normal(n).astype(np.float32), 2600) * np.exp(-t * 2.6) * 0.60
        crack = bandpass_fft(rng.standard_normal(n).astype(np.float32), 1800, 7200) * np.exp(-t * 6.5) * 0.32
        return np.stack([sub + blast + crack * 0.8, sub + blast * 0.94 + crack], axis=1)

    if kind == "crowd_cheer":
        dur = 3.2
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.45, t) * (1.0 - smoothstep(2.1, dur, t))
        l_ch = bandpass_fft(rng.standard_normal(n).astype(np.float32), 340, 2600) * (0.76 + 0.24 * np.sin(2.0 * np.pi * 4.3 * t))
        r_ch = bandpass_fft(rng.standard_normal(n).astype(np.float32), 410, 3100) * (0.74 + 0.26 * np.sin(2.0 * np.pi * 5.1 * t + 1.2))
        return np.stack([l_ch * env * 0.30, r_ch * env * 0.30], axis=1)

    if kind == "void_hum_silent":
        # Ultra-low eerie vacuum sub-hum spanning the silence window (tasteful & stark!)
        dur = max(1.0, VOID_END_S - VOID_START_S - 0.15)
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        env = smoothstep(0.0, 0.22, t) * (1.0 - smoothstep(dur - 0.30, dur, t))
        pulse = 0.72 + 0.28 * np.sin(2.0 * np.pi * 0.9 * t)
        hum = (np.sin(2.0 * np.pi * 38.0 * t) + 0.35 * np.sin(2.0 * np.pi * 41.5 * t)) * env * pulse * 0.11
        return pan_stereo(hum, 0.0)

    if kind == "void_pop_clear":
        dur = 0.45
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        pop_f = 580.0 - 420.0 * np.minimum(1.0, t / 0.055)
        pop = np.sin(2.0 * np.pi * np.cumsum(pop_f) / SR) * np.exp(-t * 28.0) * 0.56
        sparkle = np.sin(2.0 * np.pi * 1174.66 * t) * np.exp(-t * 9.0) * 0.16
        return pan_stereo(pop + sparkle, 0.0)

    if kind == "cow_moo_gentle":
        dur = 1.65
        n = int(dur * SR)
        t = np.arange(n, dtype=np.float32) / SR
        # Friendly gentle stylized "moooo" pitch arc
        f0 = 132.0 + 18.0 * np.sin(np.pi * np.minimum(1.0, t / 0.7)) - 22.0 * smoothstep(0.8, dur, t)
        ph = 2.0 * np.pi * np.cumsum(f0) / SR
        raw = sum(np.sin(k * ph) / (k ** 1.05) for k in range(1, 8))
        moo = bandpass_fft(raw, 190, 920)
        env = smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(1.05, dur, t))
        return pan_stereo(moo * env * 0.40, 0.06)

    # Safe fallback click for any unknown future event kind
    n = int(0.2 * SR)
    return pan_stereo(rng.standard_normal(n).astype(np.float32) * np.exp(-np.arange(n) / (0.04 * SR)) * 0.2, 0.0)


# ---------------------------------------------------------------------------
# Async TTS + parallel post-processing orchestration
# ---------------------------------------------------------------------------

async def _batch_fetch_edge_tts(jobs: list[dict[str, Any]]) -> dict[str, tuple[bool, str]]:
    """Concurrently synthesizes edge_tts MP3s bounded by Semaphore(3)."""
    sem = asyncio.Semaphore(3)
    results: dict[str, tuple[bool, str]] = {}

    async def _run_one(job: dict[str, Any]) -> None:
        lid = job["id"]
        fb = job["dna"]["localFallback"]
        async with sem:
            try:
                await _synth_edge_tts_mp3(
                    job["text"],
                    voice=fb["edgeTtsVoice"],
                    rate=fb["edgeRate"],
                    pitch=fb["edgePitch"],
                    out_mp3=job["mp3_path"],
                )
                results[lid] = (True, f"edge_tts:{fb['edgeTtsVoice']}")
            except Exception as exc:
                results[lid] = (False, str(exc))

    await asyncio.gather(*(_run_one(j) for j in jobs))
    return results


def _postprocess_cue(
    cue: dict[str, Any],
    dna: dict[str, Any],
    raw_wav: Path,
    out_wav: Path,
    out_ls: Path,
    text: str,
    win_dur: float,
    tier_used: str,
    apply_pitch: bool,
    cloud_mtime: float,
    skip_wav: bool,
    skip_ls: bool,
) -> str:
    if skip_wav:
        mono = read_wav_mono_48k(out_wav)
        final_dur = len(mono) / SR
    else:
        final_dur = _apply_acoustic_chain(raw_wav, out_wav, dna, win_dur, apply_pitch_sculpt=apply_pitch)
        _save_meta(out_wav, text, cue["speakerId"], win_dur, tier_used, cloud_mtime)

    if skip_ls:
        cue_count = _is_valid_lipsync_json(out_ls)
    else:
        cue_count = generate_lipsync(out_wav, out_ls, final_dur)

    return f"{cue['id']}({cue['speakerId']}): {final_dur:.2f}s cues={cue_count} via={tier_used}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Demon King Dad 152s master audio + lipsync + envelope.")
    parser.add_argument("--force", action="store_true", help="Ignore cached WAV/lipsync files and rebuild all cues.")
    args = parser.parse_args()

    t0 = time.perf_counter()
    script = json.loads(DIALOGUE_SCRIPT_PATH.read_text(encoding="utf-8"))
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)

    # Probe local debpalash/VoiceStudio ONCE with 1.5s timeout so offline skips immediately.
    vs_online = is_voicestudio_available(timeout_s=1.5)
    print(f"VOICESTUDIO_LOCAL_ONLINE={vs_online} FORCE={args.force}")

    cues: list[dict[str, Any]] = script["dialogueCues"]
    dna_cache: dict[str, dict[str, Any]] = {}
    for cue in cues:
        spk = cue["speakerId"]
        if spk not in dna_cache:
            dna_cache[spk] = load_voice_dna(spk)

    voice_bus = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    cue_report: list[str] = []

    with tempfile.TemporaryDirectory() as td_str:
        td = Path(td_str)
        edge_jobs: list[dict[str, Any]] = []
        post_jobs: list[dict[str, Any]] = []

        for idx, cue in enumerate(cues, start=1):
            lid = cue["id"]
            speaker = cue["speakerId"]
            dna = dna_cache[speaker]
            text = clean_speech_text(cue["text"])
            win_dur = float(cue["endSec"]) - float(cue["startSec"])
            out_wav = VOICE_DIR / f"{lid}.wav"
            out_ls = LIPSYNC_DIR / f"{lid}.lipsync.json"
            cloud_wav = CLOUD_DROPS_DIR / f"{lid}.wav"
            raw_wav = td / f"{lid}_raw.wav"

            reuse_wav, reuse_ls, cached_tier = _can_reuse_cache(
                out_wav, out_ls, cloud_wav, text, speaker, win_dur, args.force
            )
            if reuse_wav:
                post_jobs.append({
                    "cue": cue, "dna": dna, "raw_wav": raw_wav, "out_wav": out_wav,
                    "out_ls": out_ls, "text": text, "win_dur": win_dur,
                    "tier_used": cached_tier, "apply_pitch": False, "cloud_mtime": 0.0,
                    "skip_wav": True, "skip_ls": reuse_ls,
                })
                continue

            # Tier 1: Cloud Colab/Kaggle drop WAV
            if cloud_wav.is_file() and cloud_wav.stat().st_size > 1024:
                shutil.copy2(cloud_wav, raw_wav)
                post_jobs.append({
                    "cue": cue, "dna": dna, "raw_wav": raw_wav, "out_wav": out_wav,
                    "out_ls": out_ls, "text": text, "win_dur": win_dur,
                    "tier_used": "cloud_takes", "apply_pitch": False,
                    "cloud_mtime": cloud_wav.stat().st_mtime,
                    "skip_wav": False, "skip_ls": False,
                })
                continue

            # Tier 2: Local debpalash/VoiceStudio (only if startup probe succeeded)
            if vs_online and synthesize_via_voicestudio(text, dna, raw_wav):
                post_jobs.append({
                    "cue": cue, "dna": dna, "raw_wav": raw_wav, "out_wav": out_wav,
                    "out_ls": out_ls, "text": text, "win_dur": win_dur,
                    "tier_used": "local_voicestudio", "apply_pitch": False,
                    "cloud_mtime": 0.0, "skip_wav": False, "skip_ls": False,
                })
                continue

            # Tier 3: Queue async edge_tts batch (Semaphore(3), 3-attempt retry)
            edge_jobs.append({
                "idx": idx,
                "id": lid,
                "cue": cue,
                "dna": dna,
                "text": text,
                "win_dur": win_dur,
                "mp3_path": td / f"{lid}.mp3",
                "raw_wav": raw_wav,
                "out_wav": out_wav,
                "out_ls": out_ls,
            })

        if edge_jobs:
            print(f"Synthesizing {len(edge_jobs)} cue(s) via edge_tts (Semaphore=3)...")
            edge_res = asyncio.run(_batch_fetch_edge_tts(edge_jobs))
            for job in edge_jobs:
                lid = job["id"]
                ok, info = edge_res[lid]
                tier_used = info
                if ok:
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", "-i", str(job["mp3_path"]), "-ar", str(SR), "-ac", "1", str(job["raw_wav"])],
                        check=True,
                    )
                else:
                    print(f"  [WARN] edge_tts fallback on {lid}: {info}")
                    spk = job["cue"]["speakerId"]
                    try:
                        rate_off = 1 if spk == "lucas" else -2 if spk == "varreth" else 0
                        _synth_system_speech_wav(job["text"], rate_off, job["raw_wav"])
                        tier_used = "system_speech"
                    except Exception:
                        mono_fb = _synth_formant_fallback(spk, job["win_dur"], 900 + job["idx"])
                        write_wav_mono_16bit(job["raw_wav"], mono_fb)
                        tier_used = "formant_fallback"

                post_jobs.append({
                    "cue": job["cue"], "dna": job["dna"], "raw_wav": job["raw_wav"],
                    "out_wav": job["out_wav"], "out_ls": job["out_ls"],
                    "text": job["text"], "win_dur": job["win_dur"],
                    "tier_used": tier_used, "apply_pitch": True,
                    "cloud_mtime": 0.0, "skip_wav": False, "skip_ls": False,
                })

        # Acoustic chain + Rhubarb lip-sync in bounded thread pool
        with ThreadPoolExecutor(max_workers=3) as pool:
            futs = [pool.submit(_postprocess_cue, **pj) for pj in post_jobs]
            for fut in as_completed(futs):
                cue_report.append(fut.result())

    cue_report.sort()
    for line in cue_report:
        print(" ", line)

    # Assemble voice bus in deterministic cue order
    for cue in cues:
        out_wav = VOICE_DIR / f"{cue['id']}.wav"
        stem = read_wav_mono_48k(out_wav)
        pan = float(dna_cache[cue["speakerId"]]["localFallback"].get("pan", 0.0))
        add_stereo_at(voice_bus, float(cue["startSec"]), pan_stereo(stem, pan), gain=0.92)

    # Synthesize 151.83s act-shifted fantasy soundtrack
    print("Synthesizing 151.83s fantasy soundtrack...")
    bgm = build_dkd_soundtrack()

    # Gentle voice-driven ducking on BGM (Void silence window remains strictly 0.0!)
    win_n = int(0.08 * SR)
    v_env = np.sqrt(np.convolve(np.mean(voice_bus ** 2, axis=1), np.ones(win_n) / win_n, mode="same"))
    duck = np.clip(1.0 - np.clip(v_env * 2.1, 0.0, 0.44), 0.54, 1.0)
    ducked_bgm = bgm * duck[:, None]

    # Enforce strict zero BGM bleed in Void Annihilation window
    d0 = int(round(VOID_START_S * SR))
    d1 = min(N_SAMPLES, int(round(VOID_END_S * SR)))
    bgm_void_peak = float(np.max(np.abs(ducked_bgm[d0:d1])))
    print(f"VOID_BGM_SILENCE_4204_4378 PEAK={bgm_void_peak:.6f}")

    # Synthesize all 25 SFX events from dialogue_script.json["sfxEvents"]
    sfx_bus = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    sfx_events = script.get("sfxEvents", [])
    print(f"Synthesizing {len(sfx_events)} SFX events...")
    for s_idx, ev in enumerate(sfx_events):
        clip = synthesize_sfx(ev["kind"], seed=3100 + s_idx * 37)
        add_stereo_at(sfx_bus, float(ev["timeSec"]), clip, gain=float(ev.get("gain", 0.65)))

    mix = voice_bus + ducked_bgm + sfx_bus

    # 2-pass FFmpeg loudnorm mastering -> -14.0 LUFS / -1.0 dBFS TP
    OUT_MASTER.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    pre_wav = OUT_MASTER.with_suffix(".pre.wav")
    write_wav_stereo_16bit(pre_wav, mix)

    print("Running 2-pass FFmpeg loudnorm (-14.0 LUFS / -1.0 dBFS TP)...")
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

    # Frame-accurate envelope JSON (4,555 frames with voiceRms & true <140Hz subBass)
    mix_mono = np.mean(mix, axis=1).astype(np.float32)
    sub_bass_sig = lowpass_fft(mix_mono, 140.0)
    frames: list[dict[str, Any]] = []
    for f in range(DURATION_FRAMES):
        i0 = f * SAMPLES_PER_FRAME
        i1 = min(N_SAMPLES, i0 + SAMPLES_PER_FRAME)
        v_seg = voice_bus[i0:i1]
        b_seg = sub_bass_sig[i0:i1]
        v_rms = float(np.sqrt(np.mean(v_seg ** 2))) if len(v_seg) else 0.0
        b_rms = float(np.sqrt(np.mean(b_seg ** 2))) if len(b_seg) else 0.0
        frames.append({
            "frame": f,
            "voiceRms": round(min(1.0, v_rms * 3.8), 4),
            "subBass": round(min(1.0, b_rms * 3.2), 4),
            "inVoidSilence": VOID_START_FRAME <= f <= VOID_END_FRAME,
        })

    OUT_ENV.write_text(
        json.dumps({"fps": FPS, "durationFrames": DURATION_FRAMES, "frames": frames}, indent=2),
        encoding="utf-8",
    )
    elapsed = time.perf_counter() - t0
    print(f"MASTER_READY {OUT_MASTER} public={OUT_PUBLIC} frames={len(frames)} sfx={len(sfx_events)} elapsed={elapsed:.1f}s")


if __name__ == "__main__":
    main()
