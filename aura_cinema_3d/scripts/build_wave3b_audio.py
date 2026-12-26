#!/usr/bin/env python3
"""Builds Wave 3B voiced dialogue stems, Rhubarb lipsync JSONs, and 45.0s stereo 48kHz master.

Reads:
- aura_cinema_3d/projects/wave3b_sword_grandmaster/dialogue_script.json
- assets/bgm/mortalume_slowwalk.wav (graceful synthesized dark phonk fallback if missing)

Outputs:
- renders/aura_v_3d_test/wave3b_voices/line_01.wav..line_05.wav
- aura_cinema_3d/projects/wave3b_sword_grandmaster/lipsync/line_01.lipsync.json..line_05.lipsync.json
- renders/aura_v_3d_test/wave3b_master_45s.wav          (-14.0 LUFS / -1.0 dBFS TP)
- public/aura_3d_test/wave3b_master_45s.wav             (mirror for Remotion staticFile)
- aura_cinema_3d/projects/wave3b_sword_grandmaster/wave3b_audio_envelope.json (1350 frames)
"""

from __future__ import annotations

import asyncio
import json
import math
import re
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

import numpy as np
from scipy import signal

REPO_ROOT = Path(__file__).resolve().parents[2]
PROJECT_DIR = REPO_ROOT / "aura_cinema_3d" / "projects" / "wave3b_sword_grandmaster"
DIALOGUE_SCRIPT_PATH = PROJECT_DIR / "dialogue_script.json"
LIPSYNC_DIR = PROJECT_DIR / "lipsync"
VOICE_DIR = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave3b_voices"
BGM_PATH = REPO_ROOT / "assets" / "bgm" / "mortalume_slowwalk.wav"
RHUBARB_EXE = (
    REPO_ROOT
    / ".tools"
    / "rhubarb"
    / "Rhubarb-Lip-Sync-1.13.0-Windows"
    / "rhubarb.exe"
)
OUT_MASTER = REPO_ROOT / "renders" / "aura_v_3d_test" / "wave3b_master_45s.wav"
OUT_PUBLIC = REPO_ROOT / "public" / "aura_3d_test" / "wave3b_master_45s.wav"
OUT_ENV = PROJECT_DIR / "wave3b_audio_envelope.json"

SR = 48000
FPS = 30
DURATION_FRAMES = 1350
DURATION_SEC = 45.0
N_SAMPLES = int(round(DURATION_SEC * SR))

# Key Wave 3B timeline anchors (seconds @ 30fps)
AWAKENING_PULSE_FRAME = 138       # 4.60s
BGM_SURGE_START_FRAME = 270       # 9.00s
PARRY_CLANG_FRAME = 463           # 15.433s
VORTEX_START_FRAME = 640          # 21.333s
CRATER_SHATTER_FRAME = 672        # 22.400s
VORTEX_END_FRAME = 730            # 24.333s
SWORD_ARRAY_START_FRAME = 740     # 24.667s
SWORD_ARRAY_END_FRAME = 870       # 29.000s
BEAM_START_FRAME = 930            # 31.000s
BEAM_SPLIT_FRAME = 995            # 33.167s
SILENCE_START_FRAME = 1056        # 35.200s
CLINK_FRAME = 1128                # 37.600s
SHATTER_BURST_FRAME = 1134        # 37.800s
AFTERMATH_START_FRAME = 1215      # 40.500s

BGM_DROP_HINT_SEC = 4.50


# ---------------------------------------------------------------------------
# DSP & Audio Buffer Helpers
# ---------------------------------------------------------------------------


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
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
    """Equal-power pan: pan in [-1.0 (left), +1.0 (right)]."""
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
    if n <= 0:
        return
    buf[i0 : i0 + n] += clip[src_start : src_start + n] * gain


def add_mono_at(
    buf: np.ndarray, start_s: float, mono: np.ndarray, pan: float = 0.0, gain: float = 1.0
) -> None:
    add_stereo_at(buf, start_s, pan_stereo(mono, pan), gain)


def add_stereo_delay_reverb(
    sig: np.ndarray, taps: list[tuple[int, float, float]]
) -> np.ndarray:
    out = sig.copy()
    for d_ms, gl, gr in taps:
        shift = int(SR * d_ms / 1000.0)
        if 0 < shift < len(sig):
            out[shift:, 0] += sig[:-shift, 1] * gl
            out[shift:, 1] += sig[:-shift, 0] * gr
    return out


def read_wav_stereo_48k(path: Path) -> np.ndarray:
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
    if nch == 1:
        data = np.stack([data, data], axis=1)
    else:
        data = data.reshape(-1, nch)[:, :2]
    if sr != SR:
        new_n = int(round(len(data) * SR / sr))
        old_idx = np.linspace(0, len(data) - 1, new_n)
        out = np.zeros((new_n, 2), dtype=np.float32)
        for c in range(2):
            out[:, c] = np.interp(old_idx, np.arange(len(data)), data[:, c])
        return out
    return data


def read_wav_mono_48k(path: Path) -> np.ndarray:
    return read_wav_stereo_48k(path).mean(axis=1).astype(np.float32)


def write_wav_mono_16bit(path: Path, mono: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(mono, -0.999, 0.999)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def write_wav_stereo_16bit(path: Path, data: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(data, -0.999, 0.999)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def f2s(frame: float) -> float:
    return float(frame) / FPS


# ---------------------------------------------------------------------------
# Dialogue Generation, Voice Sculpting & Rhubarb Lip Sync
# ---------------------------------------------------------------------------


def clean_speech_text(text: str) -> str:
    """Normalizes em-dashes and ellipses for crisp neural/System.Speech phrasing."""
    cleaned = text.replace("—", ", ").replace("...", ", ")
    return re.sub(r"\s+", " ", cleaned).strip()


async def _synth_edge_tts_mp3(text: str, voice: str, rate: str, pitch: str, out_mp3: Path) -> None:
    import edge_tts

    last_err: Exception | None = None
    for attempt in range(1, 4):
        try:
            comm = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
            await comm.save(str(out_mp3))
            if out_mp3.is_file() and out_mp3.stat().st_size > 256:
                return
        except Exception as exc:
            last_err = exc
            await asyncio.sleep(0.8 * attempt)
    raise RuntimeError(f"edge_tts failed for voice={voice}: {last_err}")


def _synth_system_speech_wav(text: str, rate_offset: int, out_wav: Path) -> None:
    """Offline zero-network Windows System.Speech TTS fallback."""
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
    if not out_wav.is_file() or out_wav.stat().st_size < 1024:
        raise RuntimeError("System.Speech produced empty WAV")


def _synth_formant_speech_fallback(
    text: str, voice_profile: str, target_dur: float, rng: np.random.Generator
) -> np.ndarray:
    """Deterministic spectral formant voice fallback if both edge_tts and System.Speech fail."""
    words = [w for w in re.split(r"\s+", text.strip()) if w]
    n_syl = max(2, sum(max(1, len(re.findall(r"[aeiouy]+", w.lower()))) for w in words))
    dur = float(np.clip(n_syl * 0.21, 0.8, max(0.85, target_dur - 0.12)))
    n = int(round(dur * SR))
    t = np.arange(n, dtype=np.float32) / SR
    f0_base = 96.0 if voice_profile == "demon_king" else 124.0
    f0 = f0_base * (1.0 - 0.12 * (t / max(0.1, dur)) + 0.04 * np.sin(2.0 * np.pi * 3.5 * t))
    phase = 2.0 * np.pi * np.cumsum(f0) / SR
    glottal = np.zeros(n, dtype=np.float32)
    for k in range(1, 9):
        glottal += (np.sin(k * phase) / k) * (0.9 ** k)

    formant_bank = [(720.0, 1180.0), (480.0, 1950.0), (340.0, 880.0), (580.0, 1520.0)]
    out = np.zeros(n, dtype=np.float32)
    syl_len = n // n_syl
    for s in range(n_syl):
        i0 = s * syl_len
        i1 = n if s == n_syl - 1 else (s + 1) * syl_len
        seg = glottal[i0:i1]
        if len(seg) < 64:
            continue
        f1, f2 = formant_bank[s % len(formant_bank)]
        b1 = bandpass_fft(seg, f1 * 0.78, f1 * 1.24)
        b2 = bandpass_fft(seg, f2 * 0.82, f2 * 1.20) * 0.6
        fric = bandpass_fft(rng.standard_normal(len(seg)).astype(np.float32), 2600.0, 6800.0)
        u = np.linspace(0.0, 1.0, len(seg), dtype=np.float32)
        env = np.sin(np.pi * u) ** 0.75
        out[i0:i1] = (b1 + b2) * env + fric * np.exp(-u * 10.0) * 0.12
    return out / (np.max(np.abs(out)) + 1e-6) * 0.55


def _build_short_tail_cavern_ir(dur_s: float, taps_ms: list[tuple[float, float]]) -> np.ndarray:
    """Deterministic short-tail dark cavern / courtyard convolution impulse response."""
    n = int(round(dur_s * SR))
    rng = np.random.default_rng(7703)
    dt = np.arange(n, dtype=np.float32) / SR
    ir = np.zeros(n, dtype=np.float32)
    ir[0] = 1.0
    for ms, amp in taps_ms:
        idx = int(round(ms * SR / 1000.0))
        if 0 < idx < n:
            ir[idx] += amp
    diffuse = rng.standard_normal(n).astype(np.float32) * np.exp(-dt * (5.2 / max(0.08, dur_s)))
    diffuse = lowpass_fft(diffuse, 2700.0) * 0.16
    ir += diffuse
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-8
    return ir.astype(np.float32)


def _sculpt_voice_stem(
    raw_mono_wav: Path,
    out_wav: Path,
    voice_profile: str,
    window_dur: float,
    td: Path,
) -> float:
    """Applies FFmpeg pitch/formant/EQ + SciPy octaver & short-tail cavern reverb, fitting window."""
    # Trim dead leading/trailing air first so dialogue timing locks crisply to startFrame
    trimmed_wav = td / f"{out_wav.stem}_trim.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(raw_mono_wav),
            "-af",
            (
                f"aresample={SR},"
                "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-42dB,"
                "areverse,"
                "silenceremove=start_periods=1:start_duration=0.015:start_threshold=-44dB,"
                "areverse"
            ),
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(trimmed_wav),
        ],
        check=True,
        timeout=25,
    )

    if voice_profile == "demon_king":
        # Resample 48kHz FIRST before asetrate downshift; preserve tempo & tighten low-mid power
        af_chain = (
            f"aresample={SR},"
            f"asetrate={SR}*0.85,"
            f"aresample={SR},"
            "atempo=1.1765,"
            "highpass=f=48,"
            "lowpass=f=9200,"
            "bass=g=4.8:f=112:w=0.65,"
            "equalizer=f=2450:t=q:w=1.1:g=2.5,"
            "acompressor=threshold=-18dB:ratio=3.0:attack=7:release=135"
        )
    else:
        # Grandmaster Vaelen: crisp authoritative baritone EQ + warm chest presence
        af_chain = (
            f"aresample={SR},"
            f"asetrate={SR}*0.955,"
            f"aresample={SR},"
            "atempo=1.0471,"
            "highpass=f=82,"
            "equalizer=f=182:t=q:w=1.0:g=2.9,"
            "equalizer=f=3180:t=q:w=1.15:g=3.4,"
            "acompressor=threshold=-19dB:ratio=2.8:attack=6:release=110"
        )

    eq_wav = td / f"{out_wav.stem}_eq.wav"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(trimmed_wav),
            "-af",
            af_chain,
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(eq_wav),
        ],
        check=True,
        timeout=25,
    )

    # Check duration & gently fit inside cue window (leaving room for short reverb tail)
    dry_sig = read_wav_mono_48k(eq_wav)
    dry_dur = len(dry_sig) / SR
    tail_pad_s = 0.16 if voice_profile == "demon_king" else 0.08
    max_speech_s = max(0.65, window_dur - tail_pad_s - 0.04)
    if dry_dur > max_speech_s:
        tempo_ratio = float(np.clip(dry_dur / max_speech_s, 1.01, 1.24))
        fit_wav = td / f"{out_wav.stem}_fit.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(eq_wav),
                "-af",
                f"atempo={tempo_ratio:.4f}",
                "-ar",
                str(SR),
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(fit_wav),
            ],
            check=True,
            timeout=25,
        )
        dry_sig = read_wav_mono_48k(fit_wav)
        eq_wav = fit_wav

    # Subtle sub-harmonic octaver on Malakor (via -12 semitone FFmpeg octaver, band-limited 48-175 Hz)
    if voice_profile == "demon_king":
        sub_wav = td / f"{out_wav.stem}_sub.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(eq_wav),
                "-af",
                f"aresample={SR},asetrate={SR}*0.50,aresample={SR},atempo=2.0,highpass=f=44,lowpass=f=175",
                "-ar",
                str(SR),
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(sub_wav),
            ],
            check=True,
            timeout=25,
        )
        sub_sig = read_wav_mono_48k(sub_wav)
        n_min = min(len(dry_sig), len(sub_sig))
        dry_sig[:n_min] = dry_sig[:n_min] + sub_sig[:n_min] * 0.22

        # Dark cavern short-tail convolution reverb
        ir = _build_short_tail_cavern_ir(0.24, [(14.0, 0.34), (29.0, 0.24), (47.0, 0.16), (72.0, 0.10)])
        padded = np.pad(dry_sig, (0, int(0.14 * SR)))
        wet = signal.fftconvolve(padded, ir, mode="full")[: len(padded)].astype(np.float32)
        sculpted = padded * 0.90 + wet * 0.20
    else:
        # Tight courtyard air reflection on Vaelen
        ir = _build_short_tail_cavern_ir(0.11, [(12.0, 0.22), (26.0, 0.12)])
        padded = np.pad(dry_sig, (0, int(0.06 * SR)))
        wet = signal.fftconvolve(padded, ir, mode="full")[: len(padded)].astype(np.float32)
        sculpted = padded * 0.95 + wet * 0.08

    # Pad 25ms lead-in + clamp cleanly within window_dur + smooth 30ms fade-out
    lead = np.zeros(int(0.025 * SR), dtype=np.float32)
    sculpted = np.concatenate([lead, sculpted])
    max_samples = int(round((window_dur - 0.015) * SR))
    if len(sculpted) > max_samples:
        sculpted = sculpted[:max_samples]
    fade_in = min(int(0.008 * SR), len(sculpted))
    sculpted[:fade_in] *= np.linspace(0.0, 1.0, fade_in, dtype=np.float32)
    fade_out = min(int(0.035 * SR), len(sculpted))
    sculpted[-fade_out:] *= np.linspace(1.0, 0.0, fade_out, dtype=np.float32)

    # Consistent voice loudness normalization (-17 dB RMS, max peak -2.0 dBFS)
    rms = float(np.sqrt(np.mean(sculpted ** 2))) + 1e-8
    sculpted *= (10.0 ** (-17.0 / 20.0)) / rms
    peak = float(np.max(np.abs(sculpted))) + 1e-8
    if peak > 0.794:
        sculpted *= 0.794 / peak

    write_wav_mono_16bit(out_wav, sculpted)
    return len(sculpted) / SR


def _fallback_lipsync_rms(wav_path: Path) -> dict[str, Any]:
    """Deterministic RMS/spectral-centroid Rhubarb fallback only if rhubarb.exe fails."""
    mono = read_wav_mono_48k(wav_path)
    step_s = 0.06
    step_n = int(round(step_s * SR))
    cues: list[dict[str, Any]] = []
    n_steps = max(1, int(math.ceil(len(mono) / step_n)))
    peak_rms = max(1e-5, float(np.sqrt(np.mean(mono ** 2))) * 2.2)

    for i in range(n_steps):
        seg = mono[i * step_n : (i + 1) * step_n]
        rms = float(np.sqrt(np.mean(seg ** 2))) / peak_rms if len(seg) else 0.0
        if rms < 0.14:
            val = "X"
        else:
            mag = np.abs(np.fft.rfft(seg * np.hanning(len(seg))))
            freqs = np.fft.rfftfreq(len(seg), 1.0 / SR)
            cent = float(np.sum(freqs * mag) / (np.sum(mag) + 1e-6))
            if rms > 0.72:
                val = "D" if cent < 1300 else "C"
            elif cent > 1900:
                val = "F" if rms < 0.42 else "B"
            elif cent < 720:
                val = "E"
            else:
                val = "C"
        t0 = round(i * step_s, 2)
        t1 = round(min(len(mono) / SR, (i + 1) * step_s), 2)
        if cues and cues[-1]["value"] == val:
            cues[-1]["end"] = t1
        else:
            cues.append({"start": t0, "end": t1, "value": val})

    return {
        "metadata": {
            "soundFile": str(wav_path),
            "duration": round(len(mono) / SR, 2),
            "engine": "rms_spectral_fallback",
        },
        "mouthCues": cues,
    }


def run_rhubarb_lipsync(wav_path: Path, out_json: Path) -> str:
    """Runs rhubarb.exe -f json -r phonetic <wav> -o <lipsync.json> with deterministic fallback."""
    out_json.parent.mkdir(parents=True, exist_ok=True)
    if RHUBARB_EXE.is_file():
        try:
            proc = subprocess.run(
                [
                    str(RHUBARB_EXE),
                    "-f",
                    "json",
                    "-r",
                    "phonetic",
                    str(wav_path),
                    "-o",
                    str(out_json),
                ],
                capture_output=True,
                text=True,
                check=True,
                timeout=35,
            )
            parsed = json.loads(out_json.read_text(encoding="utf-8"))
            if isinstance(parsed.get("mouthCues"), list) and len(parsed["mouthCues"]) > 0:
                return f"rhubarb_ok ({len(parsed['mouthCues'])} cues)"
            raise RuntimeError(f"Empty mouthCues from rhubarb: {proc.stderr[:120]}")
        except Exception as exc:
            fb = _fallback_lipsync_rms(wav_path)
            out_json.write_text(json.dumps(fb, indent=2), encoding="utf-8")
            return f"rms_fallback ({exc!r})"

    fb = _fallback_lipsync_rms(wav_path)
    out_json.write_text(json.dumps(fb, indent=2), encoding="utf-8")
    return "rms_fallback (rhubarb.exe missing)"


async def generate_all_voices_and_lipsync(
    cues: list[dict[str, Any]], rng: np.random.Generator
) -> list[dict[str, Any]]:
    VOICE_DIR.mkdir(parents=True, exist_ok=True)
    LIPSYNC_DIR.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []

    with tempfile.TemporaryDirectory() as td_str:
        td = Path(td_str)
        for cue in cues:
            lid = cue["id"]
            profile = cue["voiceProfile"]
            text = clean_speech_text(cue["text"])
            start_s = cue["startFrame"] / FPS
            end_s = cue["endFrame"] / FPS
            window_dur = max(0.5, end_s - start_s)

            wav_out = REPO_ROOT / cue["wavPath"]
            lipsync_out = REPO_ROOT / cue["lipsyncPath"]
            raw_mp3 = td / f"{lid}_raw.mp3"
            raw_wav = td / f"{lid}_raw.wav"

            tts_mode = "edge_tts"
            voice_name = (
                "en-US-ChristopherNeural"
                if profile == "demon_king"
                else "en-US-AndrewNeural"
            )
            base_rate = "+8%" if (profile == "demon_king" and window_dur <= 2.45) else (
                "-3%" if profile == "demon_king" else "-2%"
            )
            base_pitch = "-2Hz" if profile == "demon_king" else "-1Hz"

            try:
                await _synth_edge_tts_mp3(text, voice_name, base_rate, base_pitch, raw_mp3)
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-i",
                        str(raw_mp3),
                        "-ar",
                        str(SR),
                        "-ac",
                        "1",
                        "-c:a",
                        "pcm_s16le",
                        str(raw_wav),
                    ],
                    check=True,
                    timeout=20,
                )
            except Exception as exc:
                print(f"  [TTS_FALLBACK] {lid}: edge_tts failed ({exc!r}), trying System.Speech...")
                try:
                    _synth_system_speech_wav(text, 0 if window_dur <= 2.5 else -1, raw_wav)
                    tts_mode = "system_speech"
                except Exception as exc2:
                    print(f"  [TTS_FALLBACK] {lid}: System.Speech failed ({exc2!r}), using formant synth")
                    f_sig = _synth_formant_speech_fallback(text, profile, window_dur, rng)
                    write_wav_mono_16bit(raw_wav, f_sig)
                    tts_mode = "formant_synth"

            actual_dur = _sculpt_voice_stem(raw_wav, wav_out, profile, window_dur, td)
            rhubarb_status = run_rhubarb_lipsync(wav_out, lipsync_out)
            records.append(
                {
                    "id": lid,
                    "speakerId": cue["speakerId"],
                    "voiceProfile": profile,
                    "startSec": start_s,
                    "endSec": end_s,
                    "windowDur": window_dur,
                    "actualDur": actual_dur,
                    "wavPath": wav_out,
                    "lipsyncPath": lipsync_out,
                    "ttsMode": tts_mode,
                    "rhubarbStatus": rhubarb_status,
                }
            )
    return records


# ---------------------------------------------------------------------------
# Librosa Beat-Lock BGM Builder & Seamless Loop Crossfade
# ---------------------------------------------------------------------------


def synth_dark_phonk_fallback(n_samples: int, rng: np.random.Generator) -> np.ndarray:
    """Deterministic dark phonk bed fallback if mortalume_slowwalk.wav is missing."""
    bpm = 128.0
    beat_s = 60.0 / bpm
    t = np.arange(n_samples, dtype=np.float32) / SR
    out = np.zeros((n_samples, 2), dtype=np.float32)
    drone = 0.08 * np.sin(2.0 * np.pi * 55.0 * t) + 0.04 * np.sin(2.0 * np.pi * 82.41 * t)
    out[:, 0] += drone
    out[:, 1] += drone * 0.98
    for b in range(int(np.ceil((n_samples / SR) / beat_s))):
        bt = b * beat_s
        kdur = int(0.32 * SR)
        kdt = np.arange(kdur, dtype=np.float32) / SR
        kfreq = 44.0 + 95.0 * np.exp(-kdt * 26.0)
        kick = np.sin(2.0 * np.pi * np.cumsum(kfreq) / SR) * np.exp(-kdt * 8.5)
        add_mono_at(out, bt, kick, 0.0, 0.55)
        if b % 2 == 1:
            sdur = int(0.18 * SR)
            sdt = np.arange(sdur, dtype=np.float32) / SR
            sn = bandpass_fft(rng.standard_normal(sdur).astype(np.float32), 700.0, 5200.0)
            add_mono_at(out, bt, sn * np.exp(-sdt * 22.0), 0.0, 0.25)
    return out


def analyze_and_loop_bgm(
    target_start_s: float, target_end_s: float, rng: np.random.Generator
) -> tuple[np.ndarray, dict[str, Any]]:
    """Loads mortalume_slowwalk.wav, beat-tracks via librosa, and builds seamless looped segment."""
    seg_dur = target_end_s - target_start_s
    seg_n = int(round(seg_dur * SR))

    if not BGM_PATH.is_file():
        fb = synth_dark_phonk_fallback(seg_n, rng)
        beat_step = 60.0 / 128.0
        beats_master = [
            round(target_start_s + k * beat_step, 4)
            for k in range(int(seg_dur / beat_step) + 1)
            if target_start_s + k * beat_step <= target_end_s
        ]
        return fb, {
            "source": "synthesized_dark_phonk",
            "method": "fallback",
            "bpm": 128.0,
            "dropSec": 0.0,
            "onsetCount": len(beats_master),
            "beatsMasterSec": beats_master,
        }

    bgm_full = read_wav_stereo_48k(BGM_PATH)
    bgm_mono = bgm_full.mean(axis=1)

    try:
        import librosa

        ana_sr = 22050
        n_ana = int(round(len(bgm_mono) * ana_sr / SR))
        y = np.interp(np.linspace(0, len(bgm_mono) - 1, n_ana), np.arange(len(bgm_mono)), bgm_mono).astype(
            np.float32
        )
        onset_env = librosa.onset.onset_strength(y=y, sr=ana_sr, hop_length=512)
        onset_frames = librosa.onset.onset_detect(
            onset_envelope=onset_env, sr=ana_sr, hop_length=512, backtrack=False
        )
        onset_times = librosa.frames_to_time(onset_frames, sr=ana_sr, hop_length=512)
        tempo, beat_frames = librosa.beat.beat_track(
            onset_envelope=onset_env, sr=ana_sr, hop_length=512
        )
        beat_times = librosa.frames_to_time(beat_frames, sr=ana_sr, hop_length=512)
        bpm_val = float(np.atleast_1d(tempo)[0])
        if not np.isfinite(bpm_val) or bpm_val <= 20.0:
            bpm_val = 128.0
        method = "librosa"
    except Exception as exc:
        print(f"  [BGM_ANALYSIS_FALLBACK] {exc!r}")
        bpm_val = 172.27
        beat_step = 60.0 / bpm_val
        beat_times = np.arange(0.07, len(bgm_mono) / SR, beat_step)
        onset_times = beat_times
        method = "numpy_fallback"

    # Find exact drop beat near BGM_DROP_HINT_SEC (4.50s)
    if len(beat_times) > 0:
        drop_idx = int(np.argmin(np.abs(beat_times - BGM_DROP_HINT_SEC)))
        drop_sec = float(beat_times[drop_idx])
    else:
        drop_idx = 0
        drop_sec = BGM_DROP_HINT_SEC

    # Build seamless beat-locked loop covering seg_n samples
    # Play from drop_idx -> loop_out_idx (~end - 4 beats), then crossfade back to an earlier
    # beat index preserving exact 8-beat bar alignment!
    xfade_n = int(0.090 * SR)  # 90ms equal-power cosine crossfade
    if len(beat_times) >= drop_idx + 24:
        loop_out_idx = len(beat_times) - 5
        bars_beats = ((loop_out_idx - (drop_idx + 8)) // 8) * 8
        loop_in_idx = max(drop_idx + 4, loop_out_idx - max(16, bars_beats))
        # Ensure exact 8-beat alignment
        diff_b = loop_out_idx - loop_in_idx
        loop_in_idx = loop_out_idx - max(8, (diff_b // 8) * 8)

        s_drop = int(round(drop_sec * SR))
        s_out = int(round(float(beat_times[loop_out_idx]) * SR))
        s_in = int(round(float(beat_times[loop_in_idx]) * SR))

        out_buf = np.zeros((seg_n, 2), dtype=np.float32)
        first_len = min(seg_n, s_out - s_drop)
        out_buf[:first_len] = bgm_full[s_drop : s_drop + first_len]

        if first_len < seg_n:
            rem = seg_n - first_len
            loop_len = s_out - s_in
            # Crossfade region right around first_len using equal-power sin/cos weights
            xf = min(xfade_n, first_len, rem, len(bgm_full) - s_in)
            tail_a = bgm_full[s_out : min(len(bgm_full), s_out + xf)]
            head_b = bgm_full[s_in : s_in + xf]
            n_xf = min(len(tail_a), len(head_b), xf)
            pos = first_len
            if n_xf > 0:
                ang = np.linspace(0.0, np.pi * 0.5, n_xf, dtype=np.float32)[:, None]
                # Blend end of first pass smoothly into loop start
                out_buf[pos : pos + n_xf] = tail_a[:n_xf] * np.cos(ang) + head_b[:n_xf] * np.sin(ang)
                pos += n_xf
            # Fill remaining samples from looped section
            src_cursor = s_in + n_xf
            while pos < seg_n:
                chunk = min(seg_n - pos, s_out - src_cursor)
                if chunk <= 0:
                    src_cursor = s_in
                    chunk = min(seg_n - pos, loop_len)
                out_buf[pos : pos + chunk] = bgm_full[src_cursor : src_cursor + chunk]
                pos += chunk
                src_cursor += chunk
    else:
        s_drop = int(round(drop_sec * SR))
        out_buf = np.zeros((seg_n, 2), dtype=np.float32)
        for i in range(seg_n):
            out_buf[i] = bgm_full[(s_drop + i) % len(bgm_full)]

    # Compute exact beat timestamps in master timeline seconds [target_start_s, target_end_s]
    beat_period = 60.0 / bpm_val
    if len(beat_times) > drop_idx + 1:
        # Use measured median beat interval for rock-solid beat markers across loop
        med_step = float(np.median(np.diff(beat_times[drop_idx:])))
        if 0.20 < med_step < 1.20:
            beat_period = med_step
    beats_master = []
    bt_cur = target_start_s
    while bt_cur <= target_end_s + 1e-4:
        beats_master.append(round(bt_cur, 4))
        bt_cur += beat_period

    return out_buf.astype(np.float32), {
        "source": BGM_PATH.name,
        "method": method,
        "bpm": round(bpm_val, 2),
        "dropSec": round(drop_sec, 4),
        "onsetCount": int(len(onset_times)),
        "beatsMasterSec": beats_master,
    }


# ---------------------------------------------------------------------------
# Procedural Anime Soundscape & Combat Foley Synthesizers
# ---------------------------------------------------------------------------


def synth_heartbeat_lubdub(rng: np.random.Generator) -> np.ndarray:
    """Slow 58 Hz visceral heartbeat (lub + dub)."""
    n = int(0.55 * SR)
    out = np.zeros(n, dtype=np.float32)
    for offset_s, f_hi, f_lo, gain in ((0.0, 74.0, 54.0, 1.0), (0.19, 66.0, 48.0, 0.72)):
        i0 = int(offset_s * SR)
        dlen = int(0.24 * SR)
        dt = np.arange(dlen, dtype=np.float32) / SR
        f_inst = f_lo + (f_hi - f_lo) * np.exp(-dt * 28.0)
        pulse = np.sin(2.0 * np.pi * np.cumsum(f_inst) / SR)
        env = np.minimum(1.0, dt / 0.012) * np.exp(-dt * 14.5)
        thump = lowpass_fft(rng.standard_normal(dlen).astype(np.float32), 140.0) * env * 0.16
        end = min(n, i0 + dlen)
        out[i0:end] += (pulse * env * 0.85 + thump)[: end - i0] * gain
    return out.astype(np.float32)


def synth_awakening_chime_and_swell(rng: np.random.Generator) -> np.ndarray:
    """Luminous crystalline azure chime + sub-swell for Awakening Pulse (f138 = 4.60s)."""
    pre_s = 0.45
    post_s = 2.65
    n = int(round((pre_s + post_s) * SR))
    out = np.zeros((n, 2), dtype=np.float32)

    # Reverse frost-shimmer swell leading right into f138
    n_pre = int(round(pre_s * SR))
    dp = np.arange(n_pre, dtype=np.float32) / SR
    up = dp / pre_s
    riser_n = bandpass_fft(rng.standard_normal(n_pre).astype(np.float32), 900.0, 6400.0) * (up ** 2.4) * 0.28
    riser_t = np.sin(2.0 * np.pi * (440.0 * dp + 620.0 * dp * dp)) * (up ** 2.0) * 0.14
    out[:n_pre] += pan_stereo(riser_n + riser_t, 0.0)

    # Crystalline chime harmonics + sub-swell peaking cleanly on impulse at t = pre_s
    n_post = n - n_pre
    dt = np.arange(n_post, dtype=np.float32) / SR
    atk = np.minimum(1.0, dt / 0.008)

    # Sub-swell blooming 42 Hz -> 78 Hz -> 36 Hz
    f_sub = 36.0 + 48.0 * np.exp(-dt * 4.2)
    sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / SR) * np.minimum(1.0, dt / 0.025) * np.exp(-dt * 1.45)

    # Luminous azure crystal bell triad (D5, A5, E6, F#6, A6)
    partials = [
        (587.33, 0.34, 1.55, -0.18),
        (880.00, 0.30, 1.85, 0.18),
        (1318.51, 0.24, 2.25, -0.28),
        (1479.98, 0.18, 2.60, 0.28),
        (1760.00, 0.14, 3.10, 0.00),
        (2637.02, 0.09, 3.80, 0.12),
    ]
    chime_st = np.zeros((n_post, 2), dtype=np.float32)
    for freq, amp, dec, pan in partials:
        ring = (
            np.sin(2.0 * np.pi * freq * dt) * 0.72
            + np.sin(2.0 * np.pi * (freq * 2.003) * dt) * 0.28
        ) * atk * np.exp(-dt * dec) * amp
        chime_st += pan_stereo(ring, pan)

    frost_air = bandpass_fft(rng.standard_normal(n_post).astype(np.float32), 1600.0, 8400.0)
    frost_air *= np.minimum(1.0, dt / 0.015) * np.exp(-dt * 2.2) * 0.20

    out[n_pre:] += pan_stereo(sub * 0.76 + frost_air, 0.0) + chime_st
    return out.astype(np.float32)


def synth_whoosh(
    dur_s: float, lo_start: float, hi_end: float, rng: np.random.Generator, sharp: float = 1.0
) -> np.ndarray:
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    noise = rng.standard_normal(n).astype(np.float32)
    low_band = bandpass_fft(noise, max(120.0, lo_start * 0.6), max(450.0, lo_start * 1.9))
    hi_band = bandpass_fft(noise, max(450.0, hi_end * 0.65), min(12000.0, hi_end * 1.65))
    u = dt / max(1e-4, dur_s)
    sweep = smoothstep(0.0, 1.0, u)
    env = (np.sin(np.pi * u) ** (1.25 * sharp)) * (0.45 + 0.55 * sweep)
    return (low_band * (1.0 - sweep) + hi_band * sweep) * env


def synth_footstep_wet(rng: np.random.Generator) -> np.ndarray:
    n = int(0.11 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    thud = np.sin(2.0 * np.pi * (88.0 * dt + 22.0 * (1.0 - np.exp(-dt * 40.0)) / 40.0)) * np.exp(-dt * 42.0)
    splash = bandpass_fft(rng.standard_normal(n).astype(np.float32), 1400.0, 6200.0) * np.exp(-dt * 28.0)
    return (thud * 0.55 + splash * 0.24).astype(np.float32)


def synth_electric_crackle(
    dur_s: float, rng: np.random.Generator, density_hz: float = 28.0
) -> np.ndarray:
    n = int(round(dur_s * SR))
    out = np.zeros(n, dtype=np.float32)
    n_arcs = max(3, int(round(dur_s * density_hz)))
    for _ in range(n_arcs):
        i0 = int(rng.integers(0, max(1, n - 400)))
        alen = min(int(rng.integers(140, 1100)), n - i0)
        dt = np.arange(alen, dtype=np.float32) / SR
        amp = float(rng.uniform(0.18, 0.72))
        zap_f = float(rng.uniform(1400.0, 5200.0))
        spike = bandpass_fft(rng.standard_normal(alen).astype(np.float32), 1800.0, 9800.0)
        osc = np.sin(2.0 * np.pi * (zap_f * dt - 800.0 * dt * dt))
        env = np.minimum(1.0, dt / 0.001) * np.exp(-dt * float(rng.uniform(95.0, 260.0)))
        out[i0 : i0 + alen] += (spike * 0.65 + osc * 0.35) * env * amp
    return np.tanh(out * 1.4).astype(np.float32)


def synth_katana_unsheathe(rng: np.random.Generator) -> np.ndarray:
    n = int(0.68 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    scrape = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2600.0, 9600.0)
    scrape_env = smoothstep(0.0, 0.04, dt) * (1.0 - smoothstep(0.16, 0.30, dt))
    ring_env = np.minimum(1.0, np.maximum(0.0, dt - 0.04) / 0.015) * np.exp(-np.maximum(0.0, dt - 0.04) * 5.2)
    f0 = 3180.0 + 420.0 * (1.0 - np.exp(-dt * 12.0))
    ring = (
        0.55 * np.sin(2.0 * np.pi * np.cumsum(f0) / SR)
        + 0.36 * np.sin(2.0 * np.pi * np.cumsum(f0 * 1.503) / SR)
        + 0.22 * np.sin(2.0 * np.pi * np.cumsum(f0 * 2.24) / SR)
    ) * ring_env
    return (scrape * scrape_env * 0.48 + ring * 0.42).astype(np.float32)


def synth_sword_slash_arc(rng: np.random.Generator, pitch_scale: float = 1.0) -> np.ndarray:
    """Crisp anime razor blade arc sweep + metallic wind shear."""
    n = int(0.30 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / 0.30
    whoosh = synth_whoosh(0.30, 520.0 * pitch_scale, 6400.0 * pitch_scale, rng, sharp=1.35)
    f_edge = (2200.0 * pitch_scale) * (1.0 - 0.35 * u)
    edge_ring = (
        0.48 * np.sin(2.0 * np.pi * np.cumsum(f_edge) / SR)
        + 0.26 * np.sin(2.0 * np.pi * np.cumsum(f_edge * 1.62) / SR)
    ) * (np.sin(np.pi * u) ** 1.8)
    spark = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2800.0, 11500.0)
    spark *= np.minimum(1.0, dt / 0.002) * np.exp(-dt * 24.0) * 0.35
    return (whoosh * 0.72 + edge_ring * 0.34 + spark).astype(np.float32)


def synth_fm_parry_clang(rng: np.random.Generator) -> np.ndarray:
    """Signature FM metallic steel-on-steel anime parry clang."""
    n = int(1.35 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    ratios = [
        (1.0, 0.72, 3.6, 2.8),
        (1.414, 0.56, 4.4, 3.4),
        (2.756, 0.44, 6.2, 4.2),
        (4.132, 0.28, 9.5, 5.0),
    ]
    base_f = 920.0
    metal = np.zeros(n, dtype=np.float32)
    for ratio, amp, decay, mod_idx in ratios:
        freq = base_f * ratio
        mod = np.sin(2.0 * np.pi * freq * 1.732 * dt) * mod_idx * np.exp(-dt * (decay * 1.4))
        metal += np.sin(2.0 * np.pi * freq * dt + mod) * np.exp(-dt * decay) * amp
    metal *= np.minimum(1.0, dt / 0.0012) * 0.40

    spark = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2400.0, 12500.0)
    spark *= np.minimum(1.0, dt / 0.001) * np.exp(-dt * 28.0) * 0.62

    sub_f = 42.0 + 96.0 * np.exp(-dt * 18.0)
    sub = np.sin(2.0 * np.pi * np.cumsum(sub_f) / SR) * np.minimum(1.0, dt / 0.002) * np.exp(-dt * 7.5) * 0.65
    return (metal + spark + sub).astype(np.float32)


def synth_crater_rumble(
    dur_s: float, rng: np.random.Generator, debris_bursts: int = 20, heavy: float = 1.0
) -> np.ndarray:
    """Rock-shatter crater impact + seismic sub-boom + tumbling rubble ticks."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    f_drop = 32.0 + 82.0 * np.exp(-dt * 11.5)
    sub = np.sin(2.0 * np.pi * np.cumsum(f_drop) / SR) * np.minimum(1.0, dt / 0.003) * np.exp(-dt * 2.5)

    crack = bandpass_fft(rng.standard_normal(n).astype(np.float32), 260.0, 3200.0)
    crack *= np.minimum(1.0, dt / 0.0015) * np.exp(-dt * 15.0)

    rumble = bandpass_fft(rng.standard_normal(n).astype(np.float32), 26.0, 185.0)
    rumble_env = np.minimum(1.0, dt / 0.015) * np.exp(-dt * 1.35) * (0.78 + 0.22 * np.sin(2.0 * np.pi * 4.5 * dt))

    debris = np.zeros(n, dtype=np.float32)
    for _ in range(debris_bursts):
        t0 = float(rng.uniform(0.04, max(0.08, dur_s - 0.12)))
        i0 = int(t0 * SR)
        dlen = min(int(0.09 * SR), n - i0)
        ddt = np.arange(dlen, dtype=np.float32) / SR
        tick = bandpass_fft(rng.standard_normal(dlen).astype(np.float32), 620.0, 4400.0)
        debris[i0 : i0 + dlen] += tick * np.exp(-ddt * 48.0) * float(rng.uniform(0.16, 0.44))

    return ((sub * 0.92 + rumble * rumble_env * 0.95 + crack * 0.78 + debris * 0.60) * heavy).astype(
        np.float32
    )


def synth_fire_vortex(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    """Swirling crimson fire vortex roar + rotating stereo licks + volcanic orb harmonic."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    env = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.84, 1.0, u))
    nl = rng.standard_normal(n).astype(np.float32)
    nr = rng.standard_normal(n).astype(np.float32)
    swirl_l = 0.65 + 0.35 * np.sin(2.0 * np.pi * 3.4 * dt)
    swirl_r = 0.65 + 0.35 * np.sin(2.0 * np.pi * 3.4 * dt + 1.57)
    roar_l = bandpass_fft(nl, 85.0, 620.0) * swirl_l
    roar_r = bandpass_fft(nr, 95.0, 660.0) * swirl_r
    lick_l = bandpass_fft(nl, 720.0, 3100.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 6.2 * dt + 0.4))
    lick_r = bandpass_fft(nr, 760.0, 3300.0) * (0.55 + 0.45 * np.sin(2.0 * np.pi * 6.0 * dt + 2.0))
    orb_env = smoothstep(0.10, 0.42, u) * (1.0 - smoothstep(0.76, 1.0, u))
    orb = (
        0.24 * np.sin(2.0 * np.pi * 98.0 * dt)
        + 0.16 * np.sin(2.0 * np.pi * 147.0 * dt)
        + 0.08 * np.sin(2.0 * np.pi * 294.0 * dt)
    ) * orb_env
    left = (roar_l * 0.78 + lick_l * 0.36) * env + orb
    right = (roar_r * 0.78 + lick_r * 0.36) * env + orb * 0.96
    return np.stack([left, right], axis=1).astype(np.float32)


def synth_celestial_sword_array_hum(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    """Floating imperial sword halo hum (f740-f870): 9 crystalline chimes + shimmering drone + aim surge."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    env = smoothstep(0.0, 0.10, u) * (1.0 - smoothstep(0.92, 1.0, u))
    aim_surge = smoothstep(0.62, 0.92, u)

    # Shimmering resonant metallic harmonic bed
    drone_l = (
        0.20 * np.sin(2.0 * np.pi * 146.83 * dt)
        + 0.16 * np.sin(2.0 * np.pi * 293.66 * dt + 0.4 * np.sin(2.0 * np.pi * 1.8 * dt))
        + 0.14 * np.sin(2.0 * np.pi * 440.00 * dt)
        + 0.10 * np.sin(2.0 * np.pi * 587.33 * dt)
        + 0.06 * np.sin(2.0 * np.pi * 880.00 * dt) * (0.6 + 0.6 * aim_surge)
    ) * env
    drone_r = (
        0.20 * np.sin(2.0 * np.pi * 147.20 * dt + 0.3)
        + 0.16 * np.sin(2.0 * np.pi * 294.40 * dt + 0.4 * np.sin(2.0 * np.pi * 1.8 * dt + 1.1))
        + 0.14 * np.sin(2.0 * np.pi * 440.90 * dt + 0.5)
        + 0.10 * np.sin(2.0 * np.pi * 588.10 * dt + 0.8)
        + 0.06 * np.sin(2.0 * np.pi * 882.00 * dt) * (0.6 + 0.6 * aim_surge)
    ) * env

    air = bandpass_fft(rng.standard_normal(n).astype(np.float32), 950.0, 4200.0) * env * (0.08 + 0.14 * aim_surge)
    out = np.stack([drone_l + air, drone_r + np.roll(air, 180)], axis=1).astype(np.float32)

    # 9 staggered celestial sword materialization harmonic pings across first 1.5s
    scale_freqs = [880.0, 987.77, 1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32, 2637.02]
    for i, freq in enumerate(scale_freqs):
        t0 = 0.06 + i * 0.15
        pan = -0.75 + (i / 8.0) * 1.50
        i0 = int(t0 * SR)
        plen = min(int(0.85 * SR), n - i0)
        if plen <= 0:
            continue
        pdt = np.arange(plen, dtype=np.float32) / SR
        ping = (
            0.52 * np.sin(2.0 * np.pi * freq * pdt)
            + 0.25 * np.sin(2.0 * np.pi * (freq * 2.004) * pdt)
        ) * np.minimum(1.0, pdt / 0.004) * np.exp(-pdt * 4.5)
        add_mono_at(out, t0, ping, pan, 0.24)

    # Aim-lock hover whoosh around 68% through window
    add_mono_at(out, dur_s * 0.66, synth_whoosh(0.65, 340.0, 2900.0, rng, 1.0), 0.0, 0.34)
    return out.astype(np.float32)


def synth_cold_breath_stillness(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    """Cold icy breath exhale + freezing stillness wind during line_04 (f876-f930)."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    # Soft frosty wind whisper
    wind_l = bandpass_fft(rng.standard_normal(n).astype(np.float32), 280.0, 1400.0)
    wind_r = bandpass_fft(rng.standard_normal(n).astype(np.float32), 320.0, 1550.0)
    w_env = smoothstep(0.0, 0.20, u) * (1.0 - smoothstep(0.85, 1.0, u)) * 0.14
    out = np.stack([wind_l * w_env, wind_r * w_env], axis=1).astype(np.float32)

    # Gentle cold breath mist exhale at start of stillness (f876-f892)
    b_len = min(int(0.62 * SR), n)
    bdt = np.arange(b_len, dtype=np.float32) / SR
    bu = bdt / 0.62
    breath = bandpass_fft(rng.standard_normal(b_len).astype(np.float32), 420.0, 2300.0)
    breath *= (np.sin(np.pi * bu) ** 1.35) * 0.26
    add_mono_at(out, 0.04, breath, 0.04, 1.0)
    return out.astype(np.float32)


def synth_helical_beam_cleave(
    charge_s: float, fire_s: float, split_s: float, rng: np.random.Generator
) -> np.ndarray:
    """Roaring helical beam charge + blast + razor blade cleave split (f930-f1056)."""
    n_c = int(round(charge_s * SR))
    n_f = int(round(fire_s * SR))
    n_s = int(round(split_s * SR))
    n = n_c + n_f + n_s
    out = np.zeros((n, 2), dtype=np.float32)

    # 1) Charge turbine whine
    dc = np.arange(n_c, dtype=np.float32) / SR
    uc = dc / max(1e-4, charge_s)
    f_c = 180.0 + 1480.0 * (uc ** 2.1)
    whine = (
        np.sin(2.0 * np.pi * np.cumsum(f_c) / SR) * 0.42
        + np.sin(2.0 * np.pi * np.cumsum(f_c * 1.502) / SR) * 0.24
    ) * (uc ** 1.25)
    c_noise = bandpass_fft(rng.standard_normal(n_c).astype(np.float32), 450.0, 4800.0) * (uc ** 1.7) * 0.30
    out[:n_c] = pan_stereo(whine + c_noise, -0.15)

    # 2) Roaring plasma beam before cleave
    df = np.arange(n_f, dtype=np.float32) / SR
    f_env = np.minimum(1.0, df / 0.018)
    sub_f = np.sin(2.0 * np.pi * 54.0 * df + 0.9 * np.sin(2.0 * np.pi * 15.0 * df)) * 0.60
    roar_l = bandpass_fft(rng.standard_normal(n_f).astype(np.float32), 105.0, 1450.0)
    roar_r = bandpass_fft(rng.standard_normal(n_f).astype(np.float32), 115.0, 1520.0)
    helix = np.sin(2.0 * np.pi * 5.2 * df)
    sizzle = bandpass_fft(rng.standard_normal(n_f).astype(np.float32), 2400.0, 9600.0) * 0.28
    out[n_c : n_c + n_f, 0] = (sub_f + roar_l * 0.88 + sizzle * (0.5 - 0.35 * helix)) * f_env
    out[n_c : n_c + n_f, 1] = (sub_f + roar_r * 0.88 + sizzle * (0.5 + 0.35 * helix)) * f_env

    # 3) Razor Azure Cleave at n_c + n_f -> diverging split beam halves
    ds = np.arange(n_s, dtype=np.float32) / SR
    us = ds / max(1e-4, split_s)
    s_env = (1.0 - smoothstep(0.82, 1.0, us))
    sub_s = np.sin(2.0 * np.pi * 48.0 * ds) * 0.56 * s_env
    half_l = bandpass_fft(rng.standard_normal(n_s).astype(np.float32), 140.0, 2200.0) * s_env * 0.84
    half_r = bandpass_fft(rng.standard_normal(n_s).astype(np.float32), 160.0, 2350.0) * s_env * 0.84
    # Pan split beams progressively outward to L and R
    out[n_c + n_f :] += pan_stereo(half_l, -0.68) + pan_stereo(half_r, 0.68) + pan_stereo(sub_s, 0.0)

    # Cleave slice flash impact right at split boundary
    add_mono_at(out, charge_s + fire_s, synth_fm_parry_clang(rng)[: int(0.85 * SR)], 0.0, 0.76)
    add_mono_at(out, charge_s + fire_s, synth_sword_slash_arc(rng, 1.35), 0.0, 0.80)
    return out.astype(np.float32)


def synth_iaido_clink(rng: np.random.Generator) -> np.ndarray:
    """Razor-sharp metallic *CLINK* click-sheathe ring at exact t = 0.000s (f1128 = 37.600s)."""
    n = int(0.32 * SR)
    dt = np.arange(n, dtype=np.float32) / SR
    click_env = np.minimum(1.0, dt / 0.0005) * np.exp(-dt * 34.0)
    ring_env = np.minimum(1.0, dt / 0.0008) * np.exp(-dt * 9.5)
    latch = (
        0.65 * np.sin(2.0 * np.pi * 2960.0 * dt) * click_env
        + 0.48 * np.sin(2.0 * np.pi * 4420.0 * dt) * ring_env
        + 0.30 * np.sin(2.0 * np.pi * 6840.0 * dt) * np.exp(-dt * 18.0)
        + 0.18 * np.sin(2.0 * np.pi * 9120.0 * dt) * np.exp(-dt * 26.0)
    )
    snap = bandpass_fft(rng.standard_normal(n).astype(np.float32), 2800.0, 13000.0) * np.exp(-dt * 95.0)
    mono = latch * 0.78 + snap * 0.56
    return np.stack([mono, np.roll(mono, 14) * 0.96], axis=1).astype(np.float32)


def synth_14_slash_space_shatter_detonation(rng: np.random.Generator) -> np.ndarray:
    """COLOSSAL SUB-BASS + 14-SLASH SPACE-SHATTER DETONATION at 37.8s (f1134)."""
    dur_s = 2.65
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    out = np.zeros((n, 2), dtype=np.float32)

    # 1) Colossal seismic sub-bass drop (148 Hz -> 27 Hz)
    sub_f = 27.0 + 121.0 * np.exp(-dt * 9.5)
    sub = np.sin(2.0 * np.pi * np.cumsum(sub_f) / SR) * np.minimum(1.0, dt / 0.002) * np.exp(-dt * 1.95)
    sub_harm = np.sin(2.0 * np.pi * np.cumsum(sub_f * 2.0) / SR) * np.exp(-dt * 4.0) * 0.32
    out += pan_stereo(sub * 1.05 + sub_harm, 0.0)

    # 2) Giant dimensional tear + rock crater shatter
    tear = bandpass_fft(rng.standard_normal(n).astype(np.float32), 1800.0, 14500.0)
    tear *= np.minimum(1.0, dt / 0.001) * np.exp(-dt * 8.5)
    out[:, 0] += tear * 0.58
    out[:, 1] += np.roll(tear, 24) * 0.58
    crater = synth_crater_rumble(dur_s, rng, debris_bursts=26, heavy=0.95)
    out[:, 0] += crater * 0.78
    out[:, 1] += np.roll(crater, 52) * 0.76

    # 3) 14 staggered criss-crossing razor space slashes (1 frame = 1/30s apart!)
    for i in range(14):
        t0 = i * (1.0 / FPS)
        pan = -0.85 + (i / 13.0) * 1.70
        if i % 2 == 1:
            pan = -pan * 0.85
        slen = int(0.24 * SR)
        sdt = np.arange(slen, dtype=np.float32) / SR
        f_slash = 3100.0 + (i % 5) * 760.0
        fm = 2.2 * np.sin(2.0 * np.pi * f_slash * 1.47 * sdt) * np.exp(-sdt * 18.0)
        blade = (
            np.sin(2.0 * np.pi * f_slash * sdt + fm) * 0.52
            + np.sin(2.0 * np.pi * (f_slash * 1.71) * sdt) * 0.25
        ) * np.minimum(1.0, sdt / 0.0008) * np.exp(-sdt * 14.0)
        rip = bandpass_fft(rng.standard_normal(slen).astype(np.float32), 2600.0, 13800.0) * np.exp(-sdt * 32.0)
        amp = 0.52 if i < 13 else 0.72
        add_mono_at(out, t0, blade * amp + rip * 0.42, pan, 0.90)

    tail_fade = 1.0 - smoothstep(dur_s - 0.35, dur_s, dt)
    out *= tail_fade[:, None]
    return out.astype(np.float32)


def synth_aftermath_embers(dur_s: float, rng: np.random.Generator) -> np.ndarray:
    """Low atmospheric embers & dying wind hush across 40.5s-45.0s."""
    n = int(round(dur_s * SR))
    dt = np.arange(n, dtype=np.float32) / SR
    u = dt / max(1e-4, dur_s)
    env = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.80, 1.0, u))
    wind_l = bandpass_fft(rng.standard_normal(n).astype(np.float32), 110.0, 440.0)
    wind_r = bandpass_fft(rng.standard_normal(n).astype(np.float32), 125.0, 470.0)
    sub_glow = np.sin(2.0 * np.pi * 48.0 * dt) * 0.06
    out = np.stack([wind_l * 0.12 + sub_glow, wind_r * 0.12 + sub_glow], axis=1) * env[:, None]

    # Subtle glowing ember crackle ticks
    for _ in range(42):
        t0 = float(rng.uniform(0.05, max(0.2, dur_s - 0.55)))
        tlen = int(0.035 * SR)
        tdt = np.arange(tlen, dtype=np.float32) / SR
        tick = bandpass_fft(rng.standard_normal(tlen).astype(np.float32), 1800.0, 7200.0)
        tick *= np.exp(-tdt * 145.0) * float(rng.uniform(0.05, 0.16))
        add_mono_at(out, t0, tick, float(rng.uniform(-0.75, 0.75)), 1.0)
    return out.astype(np.float32)


# ---------------------------------------------------------------------------
# Loudness & Envelope Extraction
# ---------------------------------------------------------------------------


def measure_loudness_ffmpeg(wav_path: Path, target_tp: float = -1.2) -> dict[str, float]:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-i",
            str(wav_path),
            "-af",
            f"loudnorm=I=-14.0:TP={target_tp:.2f}:LRA=9.0:print_format=json",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=True,
        timeout=45,
    )
    stderr = proc.stderr
    j0 = stderr.rfind("{")
    j1 = stderr.rfind("}")
    stats = json.loads(stderr[j0 : j1 + 1])
    return {
        "input_i": float(stats["input_i"]),
        "input_tp": float(stats["input_tp"]),
        "input_lra": float(stats["input_lra"]),
        "input_thresh": float(stats["input_thresh"]),
        "target_offset": float(stats["target_offset"]),
    }


def extract_envelope(
    master_path: Path,
    voice_bus_mono: np.ndarray,
    non_voice_mono: np.ndarray,
    hit_frames: list[int],
    bpm: float,
    beats_sec: list[float],
) -> dict[str, Any]:
    master_st = read_wav_stereo_48k(master_path)
    master = master_st.mean(axis=1)
    hop = SR / FPS
    win = int(SR / 18)  # 55.5ms FFT window (half-win ~27.7ms avoids silence bleed at f1127)
    freqs = np.fft.rfftfreq(win, 1.0 / SR)
    sub_mask = (freqs >= 25.0) & (freqs <= 140.0)
    mid_mask = (freqs > 140.0) & (freqs <= 2200.0)
    hi_mask = (freqs > 1800.0) & (freqs <= 11000.0)
    hann = np.hanning(win).astype(np.float32)

    sub_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    mid_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    nv_hi_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    nv_rms_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)
    voice_raw = np.zeros(DURATION_FRAMES, dtype=np.float32)

    for f in range(DURATION_FRAMES):
        center = int(round(f * hop))
        s0 = max(0, center - win // 2)
        seg = master[s0 : s0 + win]
        if seg.size < win:
            seg = np.pad(seg, (0, win - seg.size))
        spec = np.abs(np.fft.rfft(seg * hann))
        sub_raw[f] = float(np.sqrt(np.mean(spec[sub_mask] ** 2)))
        mid_raw[f] = float(np.sqrt(np.mean(spec[mid_mask] ** 2)))

        nv_seg = non_voice_mono[s0 : s0 + win]
        if nv_seg.size < win:
            nv_seg = np.pad(nv_seg, (0, win - nv_seg.size))
        nv_spec = np.abs(np.fft.rfft(nv_seg * hann))
        nv_hi_raw[f] = float(np.sqrt(np.mean(nv_spec[hi_mask] ** 2)))
        nv_rms_raw[f] = float(np.sqrt(np.mean(nv_seg ** 2)))

        v_s0 = max(0, int(round(f * hop)))
        v_s1 = min(len(voice_bus_mono), int(round((f + 1) * hop)))
        v_seg = voice_bus_mono[v_s0:v_s1]
        if v_seg.size > 0:
            voice_raw[f] = float(np.sqrt(np.mean(v_seg ** 2)))

    flux = np.zeros(DURATION_FRAMES, dtype=np.float32)
    for f in range(1, DURATION_FRAMES):
        d_rms = max(0.0, nv_rms_raw[f] - nv_rms_raw[f - 1] * 0.72)
        d_hi = max(0.0, nv_hi_raw[f] - nv_hi_raw[f - 1] * 0.65)
        flux[f] = d_rms * 2.2 + d_hi * 0.85

    def peak_hold(a: np.ndarray, k: float) -> np.ndarray:
        out = a.copy()
        for i in range(1, len(out)):
            # Do not carry pre-silence decay through the Judgment Cut dead-silence drop
            if SILENCE_START_FRAME <= i < CLINK_FRAME:
                out[i] = 0.0
            else:
                out[i] = max(out[i], out[i - 1] * k)
        return out

    def norm_arr(a: np.ndarray, p: float = 98.5) -> list[float]:
        nz = a[a > 1e-6]
        scale = float(np.percentile(nz, p)) if nz.size else 1.0
        if scale < 1e-6:
            scale = 1.0
        return [round(float(min(1.0, max(0.0, v / scale))), 4) for v in a]

    spike_norm = np.array(norm_arr(peak_hold(flux, 0.45), 99.0), dtype=np.float32)
    for hf in hit_frames:
        if 0 <= hf < duration_frames_val(DURATION_FRAMES):
            spike_norm[hf] = 1.0
            if hf + 1 < DURATION_FRAMES:
                spike_norm[hf + 1] = max(spike_norm[hf + 1], 0.72)
            if hf + 2 < DURATION_FRAMES:
                spike_norm[hf + 2] = max(spike_norm[hf + 2], 0.38)

    # Guarantee exact 0.0 across dead-silence frames [f1056..f1127]
    sub_norm = norm_arr(peak_hold(sub_raw, 0.60), 98.5)
    mid_norm = norm_arr(peak_hold(mid_raw, 0.54), 98.5)
    voice_norm = norm_arr(peak_hold(voice_raw, 0.45), 98.5)
    for f in range(SILENCE_START_FRAME, CLINK_FRAME):
        sub_norm[f] = 0.0
        mid_norm[f] = 0.0
        voice_norm[f] = 0.0
        spike_norm[f] = 0.0

    payload: dict[str, Any] = {
        "fps": FPS,
        "durationFrames": DURATION_FRAMES,
        "source": master_path.name,
        "subBass": sub_norm,
        "midEnergy": mid_norm,
        "voiceRms": voice_norm,
        "impactSpike": [round(float(min(1.0, max(0.0, v))), 4) for v in spike_norm],
        "bpm": bpm,
        "beatsSec": beats_sec,
    }
    OUT_ENV.parent.mkdir(parents=True, exist_ok=True)
    OUT_ENV.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def duration_frames_val(v: int) -> int:
    return v


# ---------------------------------------------------------------------------
# Main 45.0s Mastering Pipeline
# ---------------------------------------------------------------------------


def main() -> None:
    raw_script = json.loads(DIALOGUE_SCRIPT_PATH.read_text(encoding="utf-8"))
    cues: list[dict[str, Any]] = (
        raw_script if isinstance(raw_script, list) else raw_script["dialogueCues"]
    )
    rng = np.random.default_rng(20260309)
    t = np.arange(N_SAMPLES, dtype=np.float32) / SR

    # 1. Generate all 5 sculpted dialogue WAVs + run Rhubarb Lip Sync
    voice_records = asyncio.run(generate_all_voices_and_lipsync(cues, rng))
    print("=== VOICE & RHUBARB LIPSYNC ===")
    for r in voice_records:
        print(
            f"  {r['id']} ({r['speakerId']}/{r['voiceProfile']}): "
            f"[{r['startSec']:.2f}s-{r['endSec']:.2f}s] dur={r['actualDur']:.2f}s "
            f"tts={r['ttsMode']} | {r['rhubarbStatus']}"
        )

    # Assemble stereo voice bus (centered, zero reverb leakage into silence window)
    voice_bus = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    for r in voice_records:
        mono = read_wav_mono_48k(r["wavPath"])
        add_mono_at(voice_bus, r["startSec"], mono, 0.0, 1.08)

    # 2. Build 9.0s-35.2s beat-locked Phonk BGM bed + dynamic ducking
    bgm_seg, bgm_meta = analyze_and_loop_bgm(f2s(BGM_SURGE_START_FRAME), f2s(SILENCE_START_FRAME), rng)
    bgm_track = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    add_stereo_at(bgm_track, f2s(BGM_SURGE_START_FRAME), bgm_seg, 1.0)

    bgm_gain = np.ones(N_SAMPLES, dtype=np.float32) * 0.68
    # Only active across [9.0s, 35.20s)
    bgm_gain *= smoothstep(f2s(BGM_SURGE_START_FRAME) - 0.004, f2s(BGM_SURGE_START_FRAME) + 0.014, t)
    bgm_gain *= 1.0 - smoothstep(f2s(SILENCE_START_FRAME) - 0.010, f2s(SILENCE_START_FRAME) - 0.001, t)

    # Duck beneath line_03 (f552-f624) and key impact transients
    duck_events: list[tuple[float, float, float]] = [
        (f2s(552), f2s(624 - 552), 0.44),   # Malakor line_03 clarity
        (f2s(PARRY_CLANG_FRAME), 0.45, 0.45),
        (f2s(CRATER_SHATTER_FRAME), 0.55, 0.46),
        (f2s(BEAM_SPLIT_FRAME), 0.35, 0.52),
    ]
    for ev_s, dur_s, mul in duck_events:
        dip = 1.0 - (1.0 - mul) * (
            smoothstep(ev_s - 0.05, ev_s + 0.04, t)
            * (1.0 - smoothstep(ev_s + dur_s - 0.06, ev_s + dur_s + 0.08, t))
        )
        bgm_gain *= dip

    # Deep cold stillness dip during line_04 "Watch closely." (f874-f930)
    still_dip = 1.0 - 0.86 * (
        smoothstep(f2s(868), f2s(876), t) * (1.0 - smoothstep(f2s(926), f2s(933), t))
    )
    bgm_gain *= still_dip
    bgm_mixed = bgm_track * bgm_gain[:, None]

    # 3. Synthesize 45.0s theatrical Foley & atmosphere
    foley_pre_silence = np.zeros((N_SAMPLES, 2), dtype=np.float32)

    # --- Act I (0.0s-9.0s): Dark rain/wind dread + slow 58 Hz heartbeat + Awakening Pulse (4.6s) ---
    act1_n = int(round(f2s(BGM_SURGE_START_FRAME) * SR))
    t_act1 = np.arange(act1_n, dtype=np.float32) / SR
    rain_l = bandpass_fft(rng.standard_normal(act1_n).astype(np.float32), 750.0, 5800.0)
    rain_r = bandpass_fft(rng.standard_normal(act1_n).astype(np.float32), 790.0, 6100.0)
    wind_l = bandpass_fft(rng.standard_normal(act1_n).astype(np.float32), 95.0, 420.0)
    wind_r = bandpass_fft(rng.standard_normal(act1_n).astype(np.float32), 110.0, 450.0)
    dread_env = smoothstep(0.0, 0.35, t_act1) * (1.0 - smoothstep(8.40, 9.00, t_act1))
    drone = (
        0.048 * np.sin(2.0 * np.pi * 36.71 * t_act1)
        + 0.036 * np.sin(2.0 * np.pi * 55.00 * t_act1)
    ) * dread_env
    # Gentle drop in rain/wind volume during Malakor & Vaelen Act I dialogue
    act1_voice_duck = (
        1.0
        - 0.40 * smoothstep(1.50, 1.65, t_act1) * (1.0 - smoothstep(4.15, 4.35, t_act1))
        - 0.40 * smoothstep(5.50, 5.65, t_act1) * (1.0 - smoothstep(8.35, 8.55, t_act1))
    )
    foley_pre_silence[:act1_n, 0] += (rain_l * 0.065 + wind_l * 0.14) * dread_env * act1_voice_duck + drone
    foley_pre_silence[:act1_n, 1] += (rain_r * 0.065 + wind_r * 0.14) * dread_env * act1_voice_duck + drone

    # Slow 58 Hz heartbeat pulses in Act I
    for hb_s, hb_gain in ((0.35, 0.56), (1.48, 0.38), (2.60, 0.34), (3.72, 0.44), (7.85, 0.42), (8.45, 0.56)):
        add_mono_at(foley_pre_silence, hb_s, synth_heartbeat_lubdub(rng), 0.0, hb_gain)

    # Awakening Pulse at f138 (4.60s): crystalline azure chime + sub-swell (pre-riser starts at 4.15s)
    add_stereo_at(
        foley_pre_silence,
        f2s(AWAKENING_PULSE_FRAME) - 0.45,
        synth_awakening_chime_and_swell(rng),
        0.92,
    )

    # Pre-drop wind suction riser (8.40s-9.00s)
    n_riser = int(0.60 * SR)
    dr = np.arange(n_riser, dtype=np.float32) / SR
    ur = dr / 0.60
    riser_sig = (
        bandpass_fft(rng.standard_normal(n_riser).astype(np.float32), 380.0, 4600.0) * (ur ** 2.1) * 0.45
        + np.sin(2.0 * np.pi * (140.0 * dr + 520.0 * dr * dr)) * (ur ** 1.8) * 0.18
    )
    add_mono_at(foley_pre_silence, 8.40, riser_sig, 0.0, 0.85)

    # --- Act II-III (9.0s-35.2s): Phonk Combat Foley ---
    # 9.00s (f270): Awakening surge boom + blade draw + azure lightning crackle
    add_mono_at(foley_pre_silence, f2s(BGM_SURGE_START_FRAME), synth_katana_unsheathe(rng), -0.18, 0.86)
    add_stereo_at(
        foley_pre_silence,
        f2s(BGM_SURGE_START_FRAME),
        pan_stereo(synth_electric_crackle(0.95, rng, 28.0), 0.12),
        0.34,
    )

    # Shadow-step dash whooshes & stone foot-steps (f288-f408)
    for dash_f, pan in ((288, -0.55), (318, 0.42), (348, -0.35), (378, 0.55), (402, -0.25)):
        add_mono_at(foley_pre_silence, f2s(dash_f), synth_whoosh(0.42, 240.0, 3400.0, rng, 1.15), pan, 0.54)
        add_mono_at(foley_pre_silence, f2s(dash_f) + 0.06, synth_footstep_wet(rng), pan * 0.7, 0.45)
    add_stereo_at(
        foley_pre_silence,
        f2s(300),
        pan_stereo(synth_electric_crackle(2.8, rng, 18.0), 0.0),
        0.24,
    )

    # 3-arc sword slashes & FM metallic parry clang (f463)
    for slash_f, pan, pscale in ((418, -0.52, 0.95), (434, 0.48, 1.12), (449, -0.28, 1.24)):
        add_mono_at(foley_pre_silence, f2s(slash_f), synth_sword_slash_arc(rng, pscale), pan, 0.76)
    parry_clang = synth_fm_parry_clang(rng)
    add_stereo_at(
        foley_pre_silence,
        f2s(PARRY_CLANG_FRAME),
        np.stack([parry_clang, np.roll(parry_clang, 34)], axis=1),
        1.10,
    )
    add_mono_at(foley_pre_silence, f2s(PARRY_CLANG_FRAME), synth_electric_crackle(0.65, rng, 36.0), 0.0, 0.36)
    # Follow-up recoil slashes before Malakor's shock line_03
    add_mono_at(foley_pre_silence, f2s(494), synth_sword_slash_arc(rng, 1.05), 0.35, 0.62)
    add_mono_at(foley_pre_silence, f2s(524), synth_whoosh(0.32, 320.0, 2400.0, rng, 1.0), -0.22, 0.44)

    # Swirling crimson fire vortex (f640-f730) & crater shatter (f672)
    add_stereo_at(
        foley_pre_silence,
        f2s(VORTEX_START_FRAME),
        synth_fire_vortex(f2s(VORTEX_END_FRAME - VORTEX_START_FRAME) + 0.15, rng),
        0.84,
    )
    crater_l = synth_crater_rumble(1.65, rng, debris_bursts=22, heavy=1.08)
    crater_r = synth_crater_rumble(1.65, rng, debris_bursts=22, heavy=1.04)
    add_stereo_at(foley_pre_silence, f2s(CRATER_SHATTER_FRAME), np.stack([crater_l, crater_r], axis=1), 0.96)

    # Celestial sword-array hum (f740-f870)
    add_stereo_at(
        foley_pre_silence,
        f2s(SWORD_ARRAY_START_FRAME),
        synth_celestial_sword_array_hum(f2s(SWORD_ARRAY_END_FRAME - SWORD_ARRAY_START_FRAME), rng),
        0.82,
    )

    # Cold breath / wind stillness during line_04 "Watch closely." (f876-f930)
    add_stereo_at(
        foley_pre_silence,
        f2s(874),
        synth_cold_breath_stillness(f2s(930 - 874), rng),
        0.92,
    )

    # Roaring helical beam cleave (f930-f1056; split at f995)
    add_stereo_at(
        foley_pre_silence,
        f2s(BEAM_START_FRAME),
        synth_helical_beam_cleave(
            f2s(954 - BEAM_START_FRAME),
            f2s(BEAM_SPLIT_FRAME - 954),
            f2s(SILENCE_START_FRAME - BEAM_SPLIT_FRAME),
            rng,
        ),
        0.88,
    )

    # Courtyard reverb glue ONLY on pre-silence Foley, followed by hard dead-silence gate!
    foley_pre_wet = add_stereo_delay_reverb(foley_pre_silence, [(96, 0.14, 0.11), (215, 0.08, 0.09)])

    # STRICT TOTAL DEAD-SILENCE TENSION DROP across [35.200s, 37.600s) (f1056..f1128)
    silence_gate = np.ones(N_SAMPLES, dtype=np.float32)
    silence_gate *= 1.0 - smoothstep(f2s(SILENCE_START_FRAME) - 0.008, f2s(SILENCE_START_FRAME) - 0.001, t)
    idx_sil0 = int(round(f2s(SILENCE_START_FRAME) * SR))
    idx_sil1 = int(round(f2s(CLINK_FRAME) * SR))
    foley_pre_wet *= silence_gate[:, None]
    foley_pre_wet[idx_sil0:idx_sil1] = 0.0
    bgm_mixed[idx_sil0:] = 0.0
    voice_bus[idx_sil0:idx_sil1] = 0.0

    # --- Act IV (37.6s-40.5s): *CLINK* (f1128) -> COLOSSAL SUB + 14-SLASH DETONATION (f1134) ---
    foley_post_silence = np.zeros((N_SAMPLES, 2), dtype=np.float32)
    add_stereo_at(foley_post_silence, f2s(CLINK_FRAME), synth_iaido_clink(rng), 0.98)
    add_stereo_at(
        foley_post_silence,
        f2s(SHATTER_BURST_FRAME),
        synth_14_slash_space_shatter_detonation(rng),
        1.06,
    )

    # --- Act V (40.5s-45.0s): Low atmospheric embers + line_05 + clean fade to silence ---
    add_stereo_at(
        foley_post_silence,
        f2s(AFTERMATH_START_FRAME),
        synth_aftermath_embers(DURATION_SEC - f2s(AFTERMATH_START_FRAME), rng),
        0.90,
    )

    # Combine all stems + subtle soft-clip saturation (silent samples stay exact 0.0!)
    mix = bgm_mixed + foley_pre_wet + foley_post_silence + voice_bus
    mix = np.tanh(mix * 1.08) * 0.92
    # Enforce hard digital zero in dead-silence tension pocket & final fade-out
    mix[idx_sil0:idx_sil1] = 0.0
    tail_fade = 1.0 - smoothstep(DURATION_SEC - 0.55, DURATION_SEC - 0.02, t)
    mix *= tail_fade[:, None]
    mix[int(round((DURATION_SEC - 0.02) * SR)) :] = 0.0

    # 4. Master via 2-pass FFmpeg loudnorm to -14.0 LUFS / -1.0 dBFS TP
    OUT_MASTER.parent.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    master_method = "ffmpeg_loudnorm_2pass"
    try:
        with tempfile.TemporaryDirectory() as td_str:
            raw_wav = Path(td_str) / "wave3b_raw.wav"
            write_wav_stereo_16bit(raw_wav, mix)
            stats = measure_loudness_ffmpeg(raw_wav, target_tp=-1.2)
            af_pass2 = (
                "loudnorm=I=-14.0:TP=-1.2:LRA=9.0:"
                f"measured_I={stats['input_i']}:"
                f"measured_TP={stats['input_tp']}:"
                f"measured_LRA={stats['input_lra']}:"
                f"measured_thresh={stats['input_thresh']}:"
                f"offset={stats['target_offset']}:"
                "linear=true"
            )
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
                    af_pass2,
                    "-ar",
                    str(SR),
                    "-ac",
                    "2",
                    "-c:a",
                    "pcm_s16le",
                    str(OUT_MASTER),
                ],
                check=True,
                timeout=45,
            )
        final_stats = measure_loudness_ffmpeg(OUT_MASTER, target_tp=-1.0)
        measured_lufs = final_stats["input_i"]
        measured_tp = final_stats["input_tp"]
    except Exception as exc:
        master_method = f"numpy_rms_limiter_fallback ({exc!r})"
        rms = float(np.sqrt(np.mean(mix ** 2))) + 1e-8
        scaled = mix * ((10.0 ** (-14.2 / 20.0)) / rms)
        peak = float(np.max(np.abs(scaled))) + 1e-8
        tp_lin = 10.0 ** (-1.0 / 20.0)
        if peak > tp_lin:
            scaled *= tp_lin / peak
        write_wav_stereo_16bit(OUT_MASTER, scaled)
        measured_lufs = float(20.0 * np.log10(np.sqrt(np.mean(scaled ** 2)) + 1e-8))
        measured_tp = float(20.0 * np.log10(np.max(np.abs(scaled)) + 1e-8))

    shutil.copy2(OUT_MASTER, OUT_PUBLIC)

    # Verify silence floor inside [35.25s, 37.55s]
    master_check = read_wav_stereo_48k(OUT_MASTER)
    sil_slice = master_check[int(35.25 * SR) : int(37.55 * SR)]
    sil_max = float(np.max(np.abs(sil_slice)))

    # 5. Extract 1,350-frame envelope JSON
    hit_frames = [
        AWAKENING_PULSE_FRAME,
        BGM_SURGE_START_FRAME,
        418,
        434,
        449,
        PARRY_CLANG_FRAME,
        CRATER_SHATTER_FRAME,
        BEAM_SPLIT_FRAME,
        CLINK_FRAME,
        SHATTER_BURST_FRAME,
    ]
    non_voice_mono = (bgm_mixed + foley_pre_wet + foley_post_silence).mean(axis=1)
    env_payload = extract_envelope(
        OUT_MASTER,
        voice_bus_mono=voice_bus.mean(axis=1),
        non_voice_mono=non_voice_mono,
        hit_frames=hit_frames,
        bpm=float(bgm_meta["bpm"]),
        beats_sec=bgm_meta["beatsMasterSec"],
    )

    with wave.open(str(OUT_MASTER), "rb") as wf:
        actual_dur = wf.getnframes() / wf.getframerate()
        actual_sr = wf.getframerate()
        actual_ch = wf.getnchannels()

    print("\n=== WAVE 3B MASTER REPORT ===")
    print(f"BGM_SOURCE: {bgm_meta['source']} (analysis={bgm_meta['method']}, dropSec={bgm_meta['dropSec']})")
    print(
        f"BPM: {bgm_meta['bpm']} | BEATS_IN_SURGE: {len(bgm_meta['beatsMasterSec'])} "
        f"| BGM_ONSETS: {bgm_meta['onsetCount']}"
    )
    print(f"MASTER_METHOD: {master_method}")
    print(
        f"MASTER_WAV: {OUT_MASTER} ({actual_dur:.3f}s, {actual_sr}Hz, {actual_ch}ch, "
        f"size={OUT_MASTER.stat().st_size:,} bytes)"
    )
    print(f"PUBLIC_MIRROR: {OUT_PUBLIC} (size={OUT_PUBLIC.stat().st_size:,} bytes)")
    print(f"LOUDNESS: I={measured_lufs:.2f} LUFS | TP={measured_tp:.2f} dBFS | SILENCE_PEAK={sil_max:.6f}")
    print(
        f"ENVELOPE_JSON: {OUT_ENV} (frames={env_payload['durationFrames']}, "
        f"size={OUT_ENV.stat().st_size:,} bytes)"
    )


if __name__ == "__main__":
    main()
