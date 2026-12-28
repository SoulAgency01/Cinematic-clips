"""Reusable 3-tier VoiceDNA preparation script for Aura Hybrid LTX-2.5 manifests.

Usage:
  .\\venv\\Scripts\\python.exe aura_hybrid_ltx\\audio\\build_hybrid_voices.py --manifest aura_hybrid_ltx/shot_manifest.json --dry-run
"""
import argparse
import asyncio
import json
import subprocess
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

REPO_ROOT = Path(__file__).resolve().parents[2]
VOICES_DIR = REPO_ROOT / "aura_cinema_3d" / "voices"
CLOUD_TAKES_DIR = REPO_ROOT / "renders" / "voice_takes"
OUT_AUDIO_DIR = REPO_ROOT / "aura_hybrid_ltx" / "kaggle_dataset" / "audio"
TMP_DIR = REPO_ROOT / "remotion-tmp" / "_hybrid_voice_tmp"


def ping_voicestudio() -> bool:
    try:
        with urllib.request.urlopen("http://localhost:3900/health", timeout=1.5) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


def try_voicestudio_tts(text: str, dna: dict, out_wav: Path) -> bool:
    cfg = dna.get("voiceStudioLocal", {})
    payload = json.dumps({
        "model": cfg.get("model", "chatterbox"),
        "input": text,
        "voice": cfg.get("voice", dna.get("characterId", "soren")),
        "speed": float(cfg.get("speed", 1.0)),
    }).encode("utf-8")
    req = urllib.request.Request(
        "http://localhost:3900/v1/audio/speech",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20.0) as resp:
            if 200 <= resp.status < 300:
                out_wav.write_bytes(resp.read())
                return out_wav.stat().st_size > 1000
    except Exception:
        return False
    return False


def load_voice_dna(speaker_id: str) -> dict:
    p = VOICES_DIR / f"{speaker_id}.json"
    if not p.exists():
        raise FileNotFoundError(f"VoiceDNA profile not found: {p}")
    return json.loads(p.read_text(encoding="utf-8"))


def apply_acoustic_chain(audio: np.ndarray, sr: int, chain: dict) -> np.ndarray:
    x = audio.astype(np.float32)
    if x.ndim > 1:
        x = np.mean(x, axis=1)
    hp = float(chain.get("highpassHz", 80))
    sos_hp = butter(2, hp / (sr * 0.5), btype="high", output="sos")
    x = sosfilt(sos_hp, x)

    low_hz = float(chain.get("lowShelfHz", 120))
    low_gain = 10 ** (float(chain.get("lowShelfDb", 1.5)) / 20.0) - 1.0
    sos_lo = butter(2, min(low_hz * 1.8, sr * 0.4) / (sr * 0.5), btype="low", output="sos")
    x = x + sosfilt(sos_lo, x) * (low_gain * 0.5)

    pr_hz = float(chain.get("presenceHz", 3000))
    pr_gain = 10 ** (float(chain.get("presenceDb", 1.5)) / 20.0) - 1.0
    sos_pr = butter(
        2,
        [max(400, pr_hz * 0.65) / (sr * 0.5), min(sr * 0.45, pr_hz * 1.45) / (sr * 0.5)],
        btype="band",
        output="sos",
    )
    x = x + sosfilt(sos_pr, x) * (pr_gain * 0.45)

    mix = float(chain.get("reverbMix", 0.05))
    decay_ms = float(chain.get("reverbDecayMs", 150))
    d1 = int(sr * decay_ms * 0.00045)
    if d1 > 0 and mix > 0:
        wet = np.zeros_like(x)
        if d1 < len(x):
            wet[d1:] += x[:-d1] * 0.55
        d2 = int(d1 * 1.9)
        if d2 < len(x):
            wet[d2:] += x[:-d2] * 0.30
        x = x * (1.0 - mix * 0.35) + wet * mix

    ratio = max(1.0, float(chain.get("compressorRatio", 3.0)))
    x = np.tanh(x * (1.0 + (ratio - 1.0) * 0.18))
    peak = float(np.max(np.abs(x)) + 1e-6)
    return (x / peak * (10 ** (-1.0 / 20.0))).astype(np.float32)


async def synth_edge_tts(text: str, out_mp3: Path, voice: str, rate: str, pitch: str) -> bool:
    import edge_tts
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 1000:
                return True
        except Exception:
            await asyncio.sleep(0.8 * (attempt + 1))
    return False


def ffmpeg_convert(src: Path, dst: Path, sr: int, channels: int) -> None:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-ar", str(sr), "-ac", str(channels), "-c:a", "pcm_s16le", str(dst)],
        check=True,
    )


def main() -> None:
    ap = argparse.ArgumentParser(description="Build VoiceDNA WAVs for hybrid LTX-2.5 manifests.")
    ap.add_argument("--manifest", default="aura_hybrid_ltx/shot_manifest.json")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--include-disabled", action="store_true")
    args = ap.parse_args()

    manifest_path = (REPO_ROOT / args.manifest).resolve() if not Path(args.manifest).is_absolute() else Path(args.manifest)
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    shots = manifest.get("shots", [])
    targets = [
        s for s in shots
        if s.get("audioMode") == "voicedna_frozen_audio"
        and (s.get("enabled") or args.include_disabled)
        and s.get("voiceSpeakerId")
        and s.get("voiceText")
    ]

    if args.dry_run:
        available = sorted(p.stem for p in VOICES_DIR.glob("*.json"))
        vs_live = ping_voicestudio()
        print(f"DRY_RUN=1 manifest={manifest_path.name} total_shots={len(shots)} voicedna_targets={len(targets)} voicestudio_live={vs_live} voices={len(available)}")
        for s in shots:
            if s.get("voiceSpeakerId"):
                load_voice_dna(s["voiceSpeakerId"])
                print(f"  PLAN {s['shotId']} enabled={s.get('enabled')} mode={s.get('audioMode')} speaker={s['voiceSpeakerId']} wav={s.get('voiceWavFile')}")
        print("DRY_RUN_OK")
        return

    OUT_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    vs_live = ping_voicestudio()

    for shot in targets:
        sid = shot["shotId"]
        speaker = shot["voiceSpeakerId"]
        text = shot["voiceText"]
        wav_name = shot.get("voiceWavFile") or f"{sid}_24k_mono.wav"
        stem = wav_name.replace("_24k_mono.wav", "").replace(".wav", "")
        dna = load_voice_dna(speaker)
        fb = dna["localFallback"]

        raw_wav = TMP_DIR / f"{sid}_raw.wav"
        tier = "unknown"
        cloud_hits = list(CLOUD_TAKES_DIR.rglob(f"{sid}.wav")) + list(CLOUD_TAKES_DIR.rglob(f"{stem}.wav"))
        if cloud_hits:
            ffmpeg_convert(cloud_hits[0], raw_wav, 48000, 1)
            tier = "tier1_cloud_take"
        elif vs_live and try_voicestudio_tts(text, dna, raw_wav):
            tier = "tier2_local_voicestudio"
        else:
            mp3_tmp = TMP_DIR / f"{sid}.mp3"
            ok = asyncio.run(synth_edge_tts(text, mp3_tmp, fb["edgeTtsVoice"], fb["edgeRate"], fb["edgePitch"]))
            if not ok:
                raise RuntimeError(f"Synthesis failed for {sid}")
            ffmpeg_convert(mp3_tmp, raw_wav, 48000, 1)
            tier = f"tier3_edge_tts({fb['edgeTtsVoice']})"

        data, sr = sf.read(str(raw_wav))
        proc = apply_acoustic_chain(data, sr, dna.get("acousticChain", {}))
        proc_tmp = TMP_DIR / f"{sid}_dsp.wav"
        sf.write(str(proc_tmp), proc, sr, subtype="PCM_16")

        out_48 = OUT_AUDIO_DIR / f"{stem}.wav"
        out_24 = OUT_AUDIO_DIR / f"{stem}_24k_mono.wav"
        ffmpeg_convert(proc_tmp, out_48, 48000, 2)
        ffmpeg_convert(proc_tmp, out_24, 24000, 1)
        print(f"VOICE_BUILT {sid} speaker={speaker} tier={tier} out48={out_48.name} out24={out_24.name}")

    print("HYBRID_VOICES_DONE")


if __name__ == "__main__":
    main()
