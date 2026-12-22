#!/usr/bin/env python3
"""Master the 20.3s soundtrack & Foley mix for aura_v_20s.

Features:
- Strictly requires voice_studio/line_01.wav..line_06.wav (fails loudly unless
  --allow-dry-run is explicitly passed; NEVER silently falls back to edge-tts).
- Synthesizes lightweight procedural Foley SFX (crowd_gasp, aura_ignite,
  shockwave_boom, armor_march, silence_cut) via pure Python stdlib.
- Selects real Dark Phonk BGM in priority order:
    1) assets/bgm/mortalume_slowwalk.wav
    2) assets/bgm/raw_mortalume.mp3
    3) assets/bgm/aura_phonk_fallback.wav
- Aligns Bass Drop #1 @ 4.300s and Bass Drop #2 @ 11.600s with a zero-bleed
  Dead Silence #1 gate @ 6.800s-11.600s (volume=0:enable='between(t,6.800,11.600)').
- Masters via FFmpeg two-pass loudnorm to -14.0 LUFS / -1.0 dBFS TP @ 48kHz stereo.
- Writes <project>/audio/master_20s.wav and mirrors to public/aura_cinema/<projectId>/master_20s.wav.
"""

from __future__ import annotations

import argparse
import array
import json
import math
import random
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any

SR = 48000
TOTAL_DUR = 20.3
BASS_DROP_1 = 4.3
SILENCE_START = 6.8
SILENCE_END = 11.6
BASS_DROP_2 = 11.6

TARGET_I = -14.0
TARGET_TP = -1.0
TARGET_LRA = 11.0

DEFAULT_VOICE_LINES = [
    {"id": "line_01", "filename": "line_01.wav", "startSec": 0.0, "endSec": 4.2, "maxDurationSec": 4.2},
    {"id": "line_02", "filename": "line_02.wav", "startSec": 6.8, "endSec": 7.8, "maxDurationSec": 1.0},
    {"id": "line_03", "filename": "line_03.wav", "startSec": 7.8, "endSec": 9.8, "maxDurationSec": 2.0},
    {"id": "line_04", "filename": "line_04.wav", "startSec": 9.8, "endSec": 11.6, "maxDurationSec": 1.8},
    {"id": "line_05", "filename": "line_05.wav", "startSec": 15.5, "endSec": 18.5, "maxDurationSec": 3.0},
    {"id": "line_06", "filename": "line_06.wav", "startSec": 18.5, "endSec": 20.3, "maxDurationSec": 1.8},
]

BGM_CANDIDATES = [
    "assets/bgm/mortalume_slowwalk.wav",
    "assets/bgm/raw_mortalume.mp3",
    "assets/bgm/aura_phonk_fallback.wav",
]


def find_repo_root(project_dir: Path) -> Path:
    for parent in [project_dir, *project_dir.parents]:
        if (parent / "assets" / "bgm").is_dir():
            return parent
    cwd = Path.cwd().resolve()
    if (cwd / "assets" / "bgm").is_dir():
        return cwd
    return Path(__file__).resolve().parents[2]


def load_voice_manifest(project_dir: Path) -> tuple[str, list[dict[str, Any]]]:
    project_id = project_dir.name
    bp_path = project_dir / "blueprint.json"
    if bp_path.is_file():
        try:
            bp = json.loads(bp_path.read_text(encoding="utf-8"))
            if isinstance(bp, dict) and bp.get("projectId"):
                project_id = str(bp["projectId"])
        except (OSError, json.JSONDecodeError):
            pass

    vl_path = project_dir / "voice_lines_20s.json"
    if vl_path.is_file():
        try:
            vl = json.loads(vl_path.read_text(encoding="utf-8"))
            if isinstance(vl, dict):
                if vl.get("projectId"):
                    project_id = str(vl["projectId"])
                lines = vl.get("lines")
                if isinstance(lines, list) and len(lines) >= 6:
                    return project_id, lines
        except (OSError, json.JSONDecodeError) as exc:
            print(f"[WARN] Could not parse {vl_path}: {exc}")

    return project_id, list(DEFAULT_VOICE_LINES)


def write_stereo_wav(path: Path, left: list[float], right: list[float], sr: int = SR) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    n = min(len(left), len(right))
    pcm = array.array("h")
    for i in range(n):
        l_val = max(-1.0, min(1.0, left[i]))
        r_val = max(-1.0, min(1.0, right[i]))
        pcm.append(int(l_val * 32767.0))
        pcm.append(int(r_val * 32767.0))
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def generate_sfx_pack(sfx_dir: Path) -> dict[str, Path]:
    """Synthesize 5 procedural Foley SFX using pure Python stdlib."""
    sfx_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(20261222)
    outputs: dict[str, Path] = {}

    # 1. crowd_gasp.wav (0.95s): airy breathy swell across stereo field
    dur = 0.95
    n = int(SR * dur)
    left, right = [], []
    lp_l = lp_r = 0.0
    bp_l = bp_r = 0.0
    for i in range(n):
        t = i / SR
        env = math.sin(math.pi * (t / dur)) ** 1.4
        shimmer = 0.65 + 0.35 * math.sin(2.0 * math.pi * 6.5 * t)
        nl = rng.uniform(-1.0, 1.0)
        nr = rng.uniform(-1.0, 1.0)
        # simple bandpass via diff of two one-pole lowpasses
        lp_l += 0.16 * (nl - lp_l)
        bp_l += 0.04 * (lp_l - bp_l)
        lp_r += 0.15 * (nr - lp_r)
        bp_r += 0.042 * (lp_r - bp_r)
        formant = math.sin(2.0 * math.pi * (420.0 + 180.0 * math.sin(math.pi * t / dur)) * t) * 0.05
        left.append((lp_l - bp_l) * env * shimmer * 1.15 + formant * env)
        right.append((lp_r - bp_r) * env * shimmer * 1.15 - formant * env * 0.7)
    p = sfx_dir / "crowd_gasp.wav"
    write_stereo_wav(p, left, right)
    outputs["crowd_gasp"] = p

    # 2. aura_ignite.wav (1.45s): electric-blue rising plasma roar + crackle
    dur = 1.45
    n = int(SR * dur)
    left, right = [], []
    phase1 = phase2 = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        u = t / dur
        env = min(1.0, t / 0.08) * ((1.0 - max(0.0, u - 0.18) / 0.82) ** 1.6)
        f1 = 78.0 + 260.0 * (u ** 0.7)
        f2 = f1 * 2.01
        phase1 += 2.0 * math.pi * f1 / SR
        phase2 += 2.0 * math.pi * f2 / SR
        hum = 0.34 * math.sin(phase1) + 0.18 * math.sin(phase2)
        noise = rng.uniform(-1.0, 1.0)
        lp += 0.22 * (noise - lp)
        crackle = (rng.uniform(-1.0, 1.0) * 0.45) if rng.random() < 0.035 else 0.0
        left.append((hum + lp * 0.55 + crackle) * env * 0.85)
        right.append((hum * 0.96 + (noise - lp) * 0.28 - crackle * 0.8) * env * 0.85)
    p = sfx_dir / "aura_ignite.wav"
    write_stereo_wav(p, left, right)
    outputs["aura_ignite"] = p

    # 3. shockwave_boom.wav (1.60s): chesty sub drop + wide air blast
    dur = 1.60
    n = int(SR * dur)
    left, right = [], []
    phase = 0.0
    lp_l = lp_r = 0.0
    for i in range(n):
        t = i / SR
        freq = 36.0 + 135.0 * math.exp(-t * 9.5)
        phase += 2.0 * math.pi * freq / SR
        sub = math.tanh(2.1 * math.sin(phase)) * math.exp(-t * 2.4)
        blast_env = min(1.0, t / 0.012) * math.exp(-t * 2.9)
        lp_l += 0.09 * (rng.uniform(-1.0, 1.0) - lp_l)
        lp_r += 0.09 * (rng.uniform(-1.0, 1.0) - lp_r)
        punch = (math.exp(-t * 40.0) * 0.35) * math.sin(2.0 * math.pi * 220.0 * t)
        left.append((sub * 0.72 + lp_l * blast_env * 0.75 + punch) * 0.95)
        right.append((sub * 0.72 + lp_r * blast_env * 0.75 + punch) * 0.95)
    p = sfx_dir / "shockwave_boom.wav"
    write_stereo_wav(p, left, right)
    outputs["shockwave_boom"] = p

    # 4. armor_march.wav (2.60s): 4 synchronized heavy metallic boot + armor steps
    dur = 2.60
    n = int(SR * dur)
    left = [0.0] * n
    right = [0.0] * n
    step_times = [0.05, 0.70, 1.35, 2.00]
    for idx, st in enumerate(step_times):
        start = int(st * SR)
        pan_l = 0.85 if idx % 2 == 0 else 0.62
        pan_r = 0.62 if idx % 2 == 0 else 0.85
        for j in range(int(0.28 * SR)):
            pos = start + j
            if pos >= n:
                break
            tj = j / SR
            thud = math.sin(2.0 * math.pi * (95.0 - 160.0 * tj) * tj) * math.exp(-tj * 24.0) * 0.55
            clink = (
                math.sin(2.0 * math.pi * 1680.0 * tj) * 0.14
                + math.sin(2.0 * math.pi * 2840.0 * tj) * 0.09
            ) * math.exp(-tj * 38.0)
            grit = rng.uniform(-1.0, 1.0) * math.exp(-tj * 34.0) * 0.18
            val = thud + clink + grit
            left[pos] += val * pan_l
            right[pos] += val * pan_r
    p = sfx_dir / "armor_march.wav"
    write_stereo_wav(p, left, right)
    outputs["armor_march"] = p

    # 5. silence_cut.wav (0.22s): reverse-suck vacuum snap cutting sharply to zero
    dur = 0.22
    n = int(SR * dur)
    left, right = [], []
    phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        u = t / dur
        if u < 0.86:
            env = (u / 0.86) ** 2.6
        else:
            env = max(0.0, 1.0 - (u - 0.86) / 0.14) ** 3.0
        freq = 900.0 * ((1.0 - u) ** 1.4) + 52.0
        phase += 2.0 * math.pi * freq / SR
        lp += 0.25 * (rng.uniform(-1.0, 1.0) - lp)
        sig = (0.45 * math.sin(phase) + 0.55 * lp) * env * 0.78
        left.append(sig)
        right.append(sig * 0.96)
    p = sfx_dir / "silence_cut.wav"
    write_stereo_wav(p, left, right)
    outputs["silence_cut"] = p

    return outputs


def pick_bgm(repo_root: Path) -> Path:
    for rel in BGM_CANDIDATES:
        candidate = repo_root / rel
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(
        "No Dark Phonk BGM found. Expected one of: " + ", ".join(BGM_CANDIDATES)
    )


def detect_drop_offset_sec(wav_path: Path, min_offset_sec: float = 2.5) -> float:
    """Pure-Python RMS jump detector to find the first heavy bass drop in a WAV."""
    try:
        with wave.open(str(wav_path), "rb") as wf:
            ch = wf.getnchannels()
            sw = wf.getsampwidth()
            sr = wf.getframerate()
            total_frames = wf.getnframes()
            if sw != 2 or total_frames < sr * 6:
                return min(min_offset_sec, max(0.0, (total_frames / max(sr, 1)) - 10.0))
            max_frames = min(total_frames, sr * 45)
            raw = wf.readframes(max_frames)
    except Exception:
        return min_offset_sec

    step = max(1, sr // 10)  # 100ms windows
    total_samples = len(raw) // (2 * ch)
    energies: list[float] = []
    for start in range(0, total_samples - step, step):
        # stride every 8th sample for speed and low memory
        acc = 0.0
        count = 0
        for s in range(start, start + step, 8):
            off = s * 2 * ch
            sample = struct.unpack_from("<h", raw, off)[0] / 32768.0
            acc += sample * sample
            count += 1
        energies.append(math.sqrt(acc / max(count, 1)))

    if len(energies) < 20:
        return min_offset_sec

    best_score = -1.0
    best_idx = int(min_offset_sec * 10)
    max_search_idx = min(len(energies) - 90, int(25 * 10))
    for i in range(int(min_offset_sec * 10), max(int(min_offset_sec * 10) + 1, max_search_idx)):
        prev_avg = sum(energies[max(0, i - 10) : i]) / max(1, min(10, i))
        post_avg = sum(energies[i : i + 10]) / 10.0
        score = post_avg - 0.65 * prev_avg
        if score > best_score:
            best_score = score
            best_idx = i
    return best_idx / 10.0


def run_cmd(cmd: list[str], label: str) -> subprocess.CompletedProcess[str]:
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        tail = "\n".join((res.stderr or "").strip().splitlines()[-12:])
        raise RuntimeError(f"{label} failed:\n{tail}")
    return res


def two_pass_loudnorm(ffmpeg_bin: str, input_wav: Path, output_wav: Path) -> dict[str, str]:
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    p1_cmd = [
        ffmpeg_bin,
        "-y",
        "-i", str(input_wav),
        "-af", f"loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA={TARGET_LRA}:print_format=json",
        "-f", "null",
        "-",
    ]
    res1 = run_cmd(p1_cmd, "FFmpeg loudnorm pass 1")
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", res1.stderr, re.DOTALL)
    if not match:
        raise RuntimeError("Could not parse loudnorm JSON stats from pass 1 stderr.")
    stats = json.loads(match.group(0))

    ln_filter = (
        f"loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA={TARGET_LRA}"
        f":measured_I={stats['input_i']}"
        f":measured_TP={stats['input_tp']}"
        f":measured_LRA={stats['input_lra']}"
        f":measured_thresh={stats['input_thresh']}"
        f":offset={stats['target_offset']}"
        ":linear=true:print_format=summary"
    )
    p2_cmd = [
        ffmpeg_bin,
        "-y",
        "-i", str(input_wav),
        "-af", ln_filter,
        "-ar", str(SR),
        "-ac", "2",
        "-c:a", "pcm_s16le",
        "-t", f"{TOTAL_DUR:.3f}",
        str(output_wav),
    ]
    run_cmd(p2_cmd, "FFmpeg loudnorm pass 2")
    return stats


def make_dry_run_cue(path: Path, dur_sec: float) -> None:
    """Create a near-silent placeholder WAV solely for explicit --allow-dry-run tests."""
    n = int(SR * max(0.2, min(dur_sec, 3.0)))
    silence = [0.0] * n
    write_stereo_wav(path, silence, silence)


def main() -> int:
    parser = argparse.ArgumentParser(description="Master aura_v_20s audio (-14 LUFS / -1.0 dBFS @ 48kHz).")
    parser.add_argument(
        "--project",
        default="aura_cinema/projects/aura_v_20s",
        help="Path to project directory (default: aura_cinema/projects/aura_v_20s)",
    )
    parser.add_argument(
        "--allow-dry-run",
        action="store_true",
        help="Explicitly allow mastering without voice_studio/line_01..06.wav (BGM + SFX test only).",
    )
    args = parser.parse_args()

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        print("[ERROR] ffmpeg not found in PATH. Install FFmpeg to master audio.")
        return 1

    project_dir = Path(args.project).resolve()
    if not project_dir.is_dir():
        print(f"[ERROR] Project directory not found: {project_dir}")
        return 1

    repo_root = find_repo_root(project_dir)
    project_id, voice_lines = load_voice_manifest(project_dir)
    voice_dir = project_dir / "voice_studio"
    audio_dir = project_dir / "audio"
    sfx_dir = audio_dir / "sfx"
    audio_dir.mkdir(parents=True, exist_ok=True)

    # Strict check for voice_studio/line_01.wav .. line_06.wav
    missing = [vl["filename"] for vl in voice_lines if not (voice_dir / vl["filename"]).is_file()]
    if missing and not args.allow_dry_run:
        print(
            "[ERROR] Missing required Chatterbox voice stems in "
            f"{voice_dir}:\n  - " + "\n  - ".join(missing)
        )
        print(
            "\nGenerate them on free Colab T4 using colab/aura_v_20s_voice.ipynb "
            "and drop WAVs into voice_studio/.\n"
            "Refusing to fall back to edge-tts silently. "
            "Pass --allow-dry-run only to test BGM + SFX + silence gating."
        )
        return 1

    if missing and args.allow_dry_run:
        print(f"[DRY RUN] Missing voice stems ({', '.join(missing)}) — using silent placeholders in temp dir only.")

    # Pick Dark Phonk BGM
    bgm_src = pick_bgm(repo_root)
    print(f"[BGM] Using: {bgm_src}")

    # Synthesize procedural Foley SFX
    sfx_paths = generate_sfx_pack(sfx_dir)
    print(f"[SFX] Synthesized {len(sfx_paths)} procedural WAVs in {sfx_dir}")

    with tempfile.TemporaryDirectory(prefix="aura_master_") as tmp_s:
        tmp = Path(tmp_s)

        # Decode BGM to 48kHz stereo WAV for accurate energy scan & clean slicing
        bgm_wav = tmp / "bgm_48k.wav"
        run_cmd(
            [ffmpeg_bin, "-y", "-i", str(bgm_src), "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(bgm_wav)],
            "Decode BGM to 48kHz WAV",
        )
        with wave.open(str(bgm_wav), "rb") as wf:
            bgm_dur = wf.getnframes() / float(wf.getframerate())

        # Determine drop alignment offset inside BGM
        drop_in_track = detect_drop_offset_sec(bgm_wav, min_offset_sec=2.5)
        seg1_start = max(0.0, drop_in_track - BASS_DROP_1)
        # Ensure bed 1 covers 6.8s and bed 2 covers 8.7s cleanly
        if seg1_start + SILENCE_START > bgm_dur:
            seg1_start = 0.0
        seg2_start = drop_in_track
        if seg2_start + (TOTAL_DUR - BASS_DROP_2) > bgm_dur:
            seg2_start = max(0.0, bgm_dur - (TOTAL_DUR - BASS_DROP_2))
        print(
            f"[BGM] Track duration={bgm_dur:.2f}s | detected drop={drop_in_track:.2f}s | "
            f"Bed1@{seg1_start:.2f}s (-> drop @ {BASS_DROP_1:.1f}s) | "
            f"Silence {SILENCE_START:.1f}-{SILENCE_END:.1f}s | "
            f"Bed2@{seg2_start:.2f}s (drop @ {BASS_DROP_2:.1f}s)"
        )

        # Prepare voice cue paths (real files or silent dry-run placeholders in temp)
        cue_inputs: list[tuple[Path, dict[str, Any]]] = []
        for vl in voice_lines:
            vp = voice_dir / vl["filename"]
            if vp.is_file():
                cue_inputs.append((vp, vl))
            else:
                ph = tmp / f"dry_{vl['filename']}"
                make_dry_run_cue(ph, float(vl.get("maxDurationSec", 1.5)))
                cue_inputs.append((ph, vl))

        # Build FFmpeg filter_complex graph
        # Input 0: bgm_wav
        # Inputs 1..5: armor_march, crowd_gasp, silence_cut, aura_ignite, shockwave_boom
        # Inputs 6..11: line_01..line_06
        cmd = [ffmpeg_bin, "-y", "-i", str(bgm_wav)]
        sfx_order = ["armor_march", "crowd_gasp", "silence_cut", "aura_ignite", "shockwave_boom"]
        for name in sfx_order:
            cmd.extend(["-i", str(sfx_paths[name])])
        for vp, _ in cue_inputs:
            cmd.extend(["-i", str(vp)])

        fc_parts: list[str] = []

        # BGM Bed 1 (0.0 -> 6.8s) aligned so Bass Drop #1 hits at 4.3s; subtle dip under narrator line_01
        fc_parts.append(
            f"[0:a]atrim=start={seg1_start:.3f}:duration={SILENCE_START:.3f},asetpts=PTS-STARTPTS,"
            "volume='if(between(t,0,4.2),0.34,0.78)':eval=frame,"
            "afade=t=in:st=0:d=0.18,afade=t=out:st=6.74:d=0.06[bgm1]"
        )
        # BGM Bed 2 (11.6 -> 20.3s) snapping hard on Bass Drop #2 @ 11.6s; ducks lightly for banter
        bed2_dur = TOTAL_DUR - BASS_DROP_2
        delay2_ms = int(round(BASS_DROP_2 * 1000))
        fc_parts.append(
            f"[0:a]atrim=start={seg2_start:.3f}:duration={bed2_dur:.3f},asetpts=PTS-STARTPTS,"
            "volume='if(between(t,3.9,8.7),0.36,0.88)':eval=frame,"
            "afade=t=in:st=0:d=0.015,"
            f"afade=t=out:st={max(0.0, bed2_dur - 0.30):.3f}:d=0.30,"
            f"adelay={delay2_ms}|{delay2_ms}[bgm2]"
        )

        # Foley SFX placements (inputs 1..5)
        fc_parts.append("[1:a]volume=0.28,adelay=200|200[sfx_march]")
        fc_parts.append("[2:a]volume=0.48,adelay=3800|3800[sfx_gasp]")
        fc_parts.append("[3:a]volume=0.62,adelay=6580|6580[sfx_cut]")
        fc_parts.append("[4:a]volume=0.68,adelay=11540|11540[sfx_ignite]")
        fc_parts.append("[5:a]asplit=2[sw1][sw2]")
        fc_parts.append("[sw1]volume=0.72,adelay=11600|11600[sfx_boom1]")
        fc_parts.append("[sw2]volume=0.48,adelay=13000|13000[sfx_boom2]")

        # Zero-bleed Dead Silence #1 gate on the combined music + ambient SFX bed @ 6.800-11.600s
        fc_parts.append(
            "[bgm1][bgm2][sfx_march][sfx_gasp][sfx_cut][sfx_ignite][sfx_boom1][sfx_boom2]"
            "amix=inputs=8:duration=longest:normalize=0,"
            f"atrim=0:{TOTAL_DUR:.3f},apad=whole_dur={TOTAL_DUR:.3f},"
            f"volume=0:enable='between(t,{SILENCE_START:.3f},{SILENCE_END:.3f})'[bed_gated]"
        )

        # Dialogue stems (inputs 6..6+N-1)
        v_labels: list[str] = []
        for idx, (_, vl) in enumerate(cue_inputs):
            inp_idx = 6 + idx
            start_s = float(vl.get("startSec", 0.0))
            end_s = float(vl.get("endSec", TOTAL_DUR))
            max_d = max(0.2, float(vl.get("maxDurationSec", end_s - start_s)))
            delay_ms = int(round(start_s * 1000))
            lbl = f"v{idx + 1}"
            # Crisp gentle vocal presence polish + safety trim to cue window
            fc_parts.append(
                f"[{inp_idx}:a]aformat=sample_rates={SR}:channel_layouts=stereo,"
                f"atrim=0:{max_d:.3f},asetpts=PTS-STARTPTS,"
                "highpass=f=85,volume=1.18,"
                f"adelay={delay_ms}|{delay_ms}[{lbl}]"
            )
            v_labels.append(f"[{lbl}]")

        mix_inputs = "[bed_gated]" + "".join(v_labels)
        total_inputs = 1 + len(v_labels)
        fc_parts.append(
            f"{mix_inputs}amix=inputs={total_inputs}:duration=first:normalize=0,"
            "alimiter=limit=0.95,"
            f"atrim=0:{TOTAL_DUR:.3f},asetpts=PTS-STARTPTS[premaster]"
        )

        premaster_wav = tmp / "premaster.wav"
        cmd.extend([
            "-filter_complex", ";".join(fc_parts),
            "-map", "[premaster]",
            "-ar", str(SR),
            "-ac", "2",
            "-c:a", "pcm_s16le",
            "-t", f"{TOTAL_DUR:.3f}",
            str(premaster_wav),
        ])
        run_cmd(cmd, "FFmpeg mixdown")

        # Two-pass loudnorm mastering to -14.0 LUFS / -1.0 dBFS TP @ 48kHz stereo
        out_wav = audio_dir / "master_20s.wav"
        stats = two_pass_loudnorm(ffmpeg_bin, premaster_wav, out_wav)

    # Mirror to public/aura_cinema/<projectId>/master_20s.wav
    public_wav = repo_root / "public" / "aura_cinema" / project_id / "master_20s.wav"
    public_wav.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(out_wav, public_wav)

    print(
        f"[OK] Mastered {out_wav} ({TOTAL_DUR:.1f}s @ {SR}Hz stereo | "
        f"input_I={stats['input_i']} -> target {TARGET_I} LUFS / {TARGET_TP} dBFS TP)"
    )
    print(f"[OK] Mirrored -> {public_wav}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
