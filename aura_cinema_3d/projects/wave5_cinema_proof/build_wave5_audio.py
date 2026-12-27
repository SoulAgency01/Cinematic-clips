import json
import os
import shutil
import subprocess
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000
DUR = 12.0
N = int(SR * DUR)
FPS = 30
TOTAL_FRAMES = 360

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
BGM_SRC = os.path.join(REPO_ROOT, "assets", "bgm", "mortalume_slowwalk.wav")
OUT_DIR = os.path.join(REPO_ROOT, "renders", "aura_v_3d_test")
PUB_DIR = os.path.join(REPO_ROOT, "public", "aura_3d_test")
OUT_WAV = os.path.join(OUT_DIR, "wave5_cinema_master_12s.wav")
PUB_WAV = os.path.join(PUB_DIR, "wave5_cinema_master_12s.wav")
ENV_JSON = os.path.join(os.path.dirname(__file__), "wave5_audio_envelope.json")

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(PUB_DIR, exist_ok=True)

rng = np.random.default_rng(505)


def bandpass(sig, low, high):
    sos = butter(3, [low / (SR * 0.5), high / (SR * 0.5)], btype="band", output="sos")
    return sosfilt(sos, sig)


def lowpass(sig, cutoff):
    sos = butter(3, cutoff / (SR * 0.5), btype="low", output="sos")
    return sosfilt(sos, sig)


def load_bgm_or_synth():
    if os.path.exists(BGM_SRC):
        data, sr_in = sf.read(BGM_SRC, always_2d=True)
        if data.shape[1] == 1:
            data = np.repeat(data, 2, axis=1)
        data = data[:, :2].astype(np.float32)
        if sr_in != SR:
            idx = np.linspace(0, len(data) - 1, int(len(data) * SR / sr_in)).astype(np.int32)
            data = data[idx]
        if len(data) < N:
            reps = int(np.ceil(N / len(data)))
            data = np.tile(data, (reps, 1))
        seg = data[:N].copy()
        # Gentle ducking intro + fade-out tail
        fade_in = np.linspace(0.0, 1.0, int(SR * 0.6))[:, None]
        fade_out = np.linspace(1.0, 0.0, int(SR * 0.8))[:, None]
        seg[: len(fade_in)] *= fade_in
        seg[-len(fade_out) :] *= fade_out
        peak = np.max(np.abs(seg)) + 1e-6
        return seg / peak * 0.42

    # Fallback procedural dark phonk pulse
    t = np.arange(N, dtype=np.float32) / SR
    bass = np.sin(2 * np.pi * (46.0 + 4.0 * np.sin(2 * np.pi * 0.5 * t)) * t)
    pulse = np.clip(np.sin(2 * np.pi * 2.1 * t), 0, 1) ** 3
    sig = (bass * 0.55 + np.tanh(bass * 2.4) * 0.25) * (0.4 + 0.6 * pulse)
    return np.stack([sig, sig], axis=1).astype(np.float32) * 0.35


def add_stereo(mix, start_s, sig_mono, gain=1.0, pan=0.0):
    i0 = int(start_s * SR)
    i1 = min(N, i0 + len(sig_mono))
    if i0 >= N or i1 <= i0:
        return
    seg = sig_mono[: i1 - i0] * gain
    gl = np.cos((pan + 1.0) * np.pi * 0.25)
    gr = np.sin((pan + 1.0) * np.pi * 0.25)
    mix[i0:i1, 0] += seg * gl
    mix[i0:i1, 1] += seg * gr


def synth_lightning(dur_s):
    ln = int(dur_s * SR)
    noise = rng.standard_normal(ln).astype(np.float32)
    crackle = bandpass(noise, 1800, 9500)
    gate = (rng.random(ln) > 0.992).astype(np.float32)
    env = np.convolve(gate, np.exp(-np.arange(180) / 36.0), mode="same")
    env = np.clip(env, 0.0, 1.0)
    shape = np.sin(np.linspace(0, np.pi, ln))
    return (crackle * (0.35 + 1.8 * env) * shape).astype(np.float32)


def synth_whoosh(dur_s, f_lo=260, f_hi=1800):
    ln = int(dur_s * SR)
    t = np.linspace(0, 1, ln, dtype=np.float32)
    noise = rng.standard_normal(ln).astype(np.float32)
    s1 = bandpass(noise, f_lo, f_lo * 2.8)
    s2 = bandpass(noise, f_hi * 0.6, f_hi)
    env = np.maximum(0.0, np.sin(t * np.pi)) ** 1.6
    return ((s1 * (1 - t) + s2 * t) * env).astype(np.float32)


def synth_clang(dur_s=0.85):
    ln = int(dur_s * SR)
    t = np.arange(ln, dtype=np.float32) / SR
    freqs = [618, 924, 1480, 2310, 3420]
    sig = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * (4.5 + i * 2.2)) for i, f in enumerate(freqs))
    hit = bandpass(rng.standard_normal(ln).astype(np.float32), 2000, 8000) * np.exp(-t * 38.0)
    return (sig * 0.22 + hit * 0.85).astype(np.float32)


def synth_eyeflare_chime(dur_s=0.68):
    ln = int(dur_s * SR)
    t = np.arange(ln, dtype=np.float32) / SR
    sig = (
        np.sin(2 * np.pi * 880 * t) * 0.4
        + np.sin(2 * np.pi * 1760 * t) * 0.35
        + np.sin(2 * np.pi * 2640 * t) * 0.25
    ) * np.exp(-t * 4.8) * (1.0 - np.exp(-t * 95.0))
    return sig.astype(np.float32)


def synth_sub_explosion(dur_s=1.9):
    ln = int(dur_s * SR)
    t = np.arange(ln, dtype=np.float32) / SR
    f = 128.0 * np.exp(-t * 5.2) + 34.0
    phase = 2 * np.pi * np.cumsum(f) / SR
    sub = np.tanh(np.sin(phase) * 2.2) * np.exp(-t * 2.2)
    boom = lowpass(rng.standard_normal(ln).astype(np.float32), 420) * np.exp(-t * 3.1) * 0.9
    crack = bandpass(rng.standard_normal(ln).astype(np.float32), 1800, 9000) * np.exp(-t * 26.0) * 1.1
    return (sub * 0.85 + boom * 0.65 + crack).astype(np.float32)


def synth_crowd(dur_s, energy=0.6):
    ln = int(dur_s * SR)
    t = np.linspace(0, 1, ln, dtype=np.float32)
    n = rng.standard_normal(ln).astype(np.float32)
    murmur = bandpass(n, 380, 1650) * (0.55 + 0.45 * np.sin(t * np.pi * 3.0))
    env = np.maximum(0.0, np.sin(t * np.pi)) ** 0.7
    return (murmur * env * energy).astype(np.float32)


def main():
    mix = load_bgm_or_synth()

    # Beat 1 (0.0-2.6s): subtle Academy courtyard ambiance
    add_stereo(mix, 0.0, synth_whoosh(2.6, 120, 460), gain=0.14)

    # Beat 2 (2.6-3.47s): Vex screaming crimson lightning burst
    add_stereo(mix, 2.60, synth_lightning(0.90), gain=0.58, pan=0.35)
    add_stereo(mix, 2.62, synth_whoosh(0.65, 180, 920), gain=0.34, pan=0.25)

    # Beat 3 (3.47-4.20s): Kael electric eye-flare awakening chime
    add_stereo(mix, 3.47, synth_eyeflare_chime(0.72), gain=0.48, pan=-0.25)

    # Beat 4 (4.20-4.80s): Low-angle dash blur whoosh
    add_stereo(mix, 4.18, synth_whoosh(0.66, 280, 2600), gain=0.68, pan=0.0)

    # Beat 5 (4.80-5.73s): Coupled sword block CLANG + blade-lock sizzle
    add_stereo(mix, 4.80, synth_clang(0.95), gain=0.72, pan=0.0)
    add_stereo(mix, 4.82, synth_lightning(0.92), gain=0.42, pan=0.0)

    # Beat 6 (5.73-6.47s): Shocked students gasp swell
    add_stereo(mix, 5.70, synth_crowd(0.82, 0.55), gain=0.38, pan=0.0)

    # Beat 7 (6.47-7.60s): Rising lightning counter-charge
    add_stereo(mix, 6.47, synth_lightning(1.12), gain=0.62, pan=-0.2)
    add_stereo(mix, 6.50, synth_whoosh(1.08, 300, 3400), gain=0.48, pan=-0.1)

    # Beat 8 (7.60-7.73s = f228-f231): DEAD DRAMATIC SILENCE on pitch-black star-glint!
    sil_0 = int((228 / FPS) * SR)
    sil_1 = int((232 / FPS) * SR)
    mix[sil_0:sil_1, :] *= 0.015

    # Beat 9 (7.73-7.83s = f232-f234): SUB-BASS EXPLOSION on manga ink impact frame!
    add_stereo(mix, 232 / FPS, synth_sub_explosion(2.0), gain=0.95, pan=0.0)
    add_stereo(mix, 232 / FPS, synth_lightning(1.65), gain=0.55, pan=0.25)

    # Beat 11 (9.87-12.0s): Crowd erupts cheering + smooth cooldown hum
    add_stereo(mix, 9.85, synth_crowd(2.15, 0.90), gain=0.50, pan=0.0)

    # Soft peak limit + write raw temp WAV
    raw_tmp = os.path.join(OUT_DIR, "_wave5_raw.wav")
    mix = np.tanh(mix * 1.12) * 0.94
    sf.write(raw_tmp, mix.astype(np.float32), SR, subtype="PCM_16")

    # Loudness master to -14.0 LUFS / -1.0 dBTP via FFmpeg loudnorm
    cmd = [
        "ffmpeg", "-y", "-i", raw_tmp,
        "-af", "loudnorm=I=-14:TP=-1.0:LRA=11",
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
        OUT_WAV,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if os.path.exists(raw_tmp):
        os.remove(raw_tmp)

    shutil.copy2(OUT_WAV, PUB_WAV)

    # Build deterministic 360-frame audio envelope JSON
    master, _ = sf.read(OUT_WAV, always_2d=True)
    mono = np.mean(master, axis=1)
    spf = SR // FPS
    frames = []
    for f in range(TOTAL_FRAMES):
        chunk = mono[f * spf : (f + 1) * spf]
        rms = float(np.sqrt(np.mean(chunk ** 2) + 1e-12))
        frames.append({
            "frame": f,
            "rms": round(min(1.0, rms * 3.0), 4),
            "silenceDrop": 228 <= f < 232,
        })
    with open(ENV_JSON, "w", encoding="utf-8") as fh:
        json.dump({"fps": FPS, "durationFrames": TOTAL_FRAMES, "frames": frames}, fh, indent=2)

    print(f"WAVE5_AUDIO_OK wav={OUT_WAV} size_kb={os.path.getsize(OUT_WAV)//1024} frames={len(frames)}")


if __name__ == "__main__":
    main()
