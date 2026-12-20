#!/usr/bin/env python3
"""Dual-Mode Audio Pipeline for Dark Cultivation 2.5D Engine.

1. Automatically prefers high-craft Colab voice stems if found at:
   <episode_dir>/voice_colab/<line_id>.wav
2. Otherwise synthesizes neural speech + word-boundary timestamps via edge-tts.
3. Pipes each character stem through tailored FFmpeg FX filter chains.
4. Mixes dialogue + SFX triggers + optional ducked BGM (-20dB under speech).
5. Normalizes final master with two-pass FFmpeg loudnorm to -14 LUFS, <= -1 dBTP.
6. Verifies output duration/sample-rate via ffprobe and mirrors to public/episodes/<id>/audio/.

Usage:
    python scripts/gen_audio.py episodes/ep00_test
"""
from __future__ import annotations

import asyncio
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import edge_tts

SR = 48000
TAG_PATTERN = re.compile(r"\[(gold|cyan)\](.*?)\[/\1\]", re.IGNORECASE | re.DOTALL)

# Tailored FFmpeg character filter chains
FFMPEG_PROFILES: dict[str, str] = {
    "ancient_god": (
        "asetrate=44100*0.86,aresample=48000,atempo=1.08,"
        "bass=g=8:f=110:w=0.7,"
        "aecho=0.75:0.65:48|96:0.28|0.18,"
        "acompressor=threshold=-18dB:ratio=3:attack=10:release=140"
    ),
    "protagonist": (
        "aresample=48000,"
        "highpass=f=85,"
        "equalizer=f=3200:t=q:w=1.2:g=3,"
        "acompressor=threshold=-20dB:ratio=2.6:attack=8:release=120"
    ),
    "system": (
        "aresample=48000,"
        "highpass=f=240,lowpass=f=6800,"
        "aecho=0.6:0.4:18:0.2,"
        "acompressor=threshold=-18dB:ratio=3.5:attack=5:release=90"
    ),
    "rival": (
        "asetrate=44100*0.95,aresample=48000,atempo=1.04,"
        "equalizer=f=2600:t=q:w=1.2:g=3.5,"
        "acompressor=threshold=-19dB:ratio=3:attack=8:release=120"
    ),
    "female_cultivator": (
        "aresample=48000,"
        "highpass=f=120,"
        "equalizer=f=4200:t=q:w=1.0:g=2.5,"
        "acompressor=threshold=-20dB:ratio=2.4:attack=10:release=130"
    ),
}


def run_cmd(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    res = subprocess.run(cmd, capture_output=True, text=True)
    if check and res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}\n{res.stderr}")
    return res


def probe_audio(path: Path) -> dict[str, Any]:
    res = run_cmd([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_name,sample_rate,channels:format=duration",
        "-of", "json", str(path),
    ])
    return json.loads(res.stdout)


def parse_color_tokens(tagged_text: str) -> tuple[str, list[tuple[str, str]]]:
    """Strip [gold]/[cyan] tags and return (clean_text, [(word, color_tag), ...])."""
    tokens: list[tuple[str, str]] = []
    plain_parts: list[str] = []
    last = 0
    for m in TAG_PATTERN.finditer(tagged_text):
        if m.start() > last:
            seg = tagged_text[last:m.start()]
            plain_parts.append(seg)
            for w in seg.split():
                tokens.append((w, "normal"))
        tag = m.group(1).lower()
        inner = m.group(2)
        plain_parts.append(inner)
        for w in inner.split():
            tokens.append((w, tag))
        last = m.end()
    if last < len(tagged_text):
        seg = tagged_text[last:]
        plain_parts.append(seg)
        for w in seg.split():
            tokens.append((w, "normal"))
    clean_text = re.sub(r"\s+", " ", "".join(plain_parts)).strip()
    return clean_text, tokens


def map_color_tag(word: str, tagged_tokens: list[tuple[str, str]], cursor: int) -> tuple[str, int]:
    norm = re.sub(r"[^a-z0-9]", "", word.lower())
    for i in range(cursor, min(len(tagged_tokens), cursor + 4)):
        t_norm = re.sub(r"[^a-z0-9]", "", tagged_tokens[i][0].lower())
        if t_norm == norm and norm:
            return tagged_tokens[i][1], i + 1
    return "normal", cursor


async def synth_edge_tts(
    clean_text: str,
    voice: str,
    rate: str,
    pitch: str,
    out_mp3: Path,
) -> list[dict[str, Any]]:
    communicate = edge_tts.Communicate(clean_text, voice=voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    words: list[dict[str, Any]] = []
    with open(out_mp3, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start_ms = chunk["offset"] / 10_000.0
                dur_ms = chunk["duration"] / 10_000.0
                words.append({
                    "text": chunk["text"],
                    "startMs": round(start_ms),
                    "endMs": round(start_ms + dur_ms),
                })
    return words


def format_vtt_time(ms: float) -> str:
    total_ms = max(0, int(round(ms)))
    h, rem = divmod(total_ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{milli:03d}"


def write_vtt(words: list[dict[str, Any]], path: Path) -> None:
    lines = ["WEBVTT", ""]
    for i in range(0, len(words), 4):
        grp = words[i:i + 4]
        if not grp:
            continue
        lines.append(f"{format_vtt_time(grp[0]['startMs'])} --> {format_vtt_time(grp[-1]['endMs'])}")
        lines.append(" ".join(w["text"] for w in grp))
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def apply_character_fx(src_path: Path, dst_wav: Path, profile: str) -> None:
    af = FFMPEG_PROFILES.get(profile, FFMPEG_PROFILES["protagonist"])
    run_cmd([
        "ffmpeg", "-y", "-i", str(src_path),
        "-af", af,
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
        str(dst_wav),
    ])


def two_pass_loudnorm(src_wav: Path, dst_wav: Path) -> str:
    # Pass 1: measure
    p1 = run_cmd([
        "ffmpeg", "-y", "-i", str(src_wav),
        "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json",
        "-f", "null", "-",
    ])
    json_start = p1.stderr.rfind("{")
    json_end = p1.stderr.rfind("}")
    if json_start == -1 or json_end == -1:
        # Fallback single-pass if silent
        run_cmd([
            "ffmpeg", "-y", "-i", str(src_wav),
            "-af", "loudnorm=I=-14:TP=-1:LRA=11",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            str(dst_wav),
        ])
        return "single-pass fallback"

    m = json.loads(p1.stderr[json_start:json_end + 1])
    af = (
        f"loudnorm=I=-14:TP=-1:LRA=11:"
        f"measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
        f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
        f"offset={m['target_offset']}:linear=true"
    )
    run_cmd([
        "ffmpeg", "-y", "-i", str(src_wav),
        "-af", af,
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
        str(dst_wav),
    ])
    return f"measured_I={m['input_i']} LUFS, TP={m['input_tp']} dBTP"


def distribute_words_evenly(
    tokens: list[tuple[str, str]],
    abs_start_sec: float,
    dur_sec: float,
    line_id: str,
    char_id: str,
) -> list[dict[str, Any]]:
    if not tokens:
        return []
    step_ms = (dur_sec * 1000.0) / len(tokens)
    out = []
    for i, (tok, tag) in enumerate(tokens):
        out.append({
            "text": tok,
            "startMs": round(abs_start_sec * 1000.0 + i * step_ms),
            "endMs": round(abs_start_sec * 1000.0 + (i + 1) * step_ms),
            "lineId": line_id,
            "characterId": char_id,
            "colorTag": tag,
        })
    return out


async def build_episode_audio(ep_dir: Path) -> None:
    root = Path(__file__).resolve().parent.parent
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        raise FileNotFoundError(f"Missing {ep_json}")

    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_id = episode["id"]
    total_dur = max(float(s["endSec"]) for s in episode["scenes"])
    chars = {c["id"]: c for c in episode.get("characters", [])}

    audio_dir = ep_dir / "audio"
    stems_dir = audio_dir / "stems"
    colab_dir = ep_dir / "voice_colab"
    stems_dir.mkdir(parents=True, exist_ok=True)

    all_words: list[dict[str, Any]] = []
    line_records: list[dict[str, Any]] = []
    speech_inputs: list[tuple[Path, float, float]] = []  # (path, start_sec, volume)
    sfx_inputs: list[tuple[Path, float, float]] = []

    for scene in episode.get("scenes", []):
        scene_start = float(scene["startSec"])

        for trig in scene.get("sfxTriggers", []):
            sfx_path = root / trig["file"]
            if sfx_path.exists():
                sfx_inputs.append((sfx_path, scene_start + float(trig.get("atSec", 0.0)), float(trig.get("volume", 0.6))))
            else:
                print(f"[WARN] SFX not found: {sfx_path}")

        for line in scene.get("dialogue", []):
            line_id = line["id"]
            char_id = line["characterId"]
            char = chars.get(char_id, {})
            profile = char.get("ffmpegProfile", "protagonist")
            abs_start = scene_start + float(line.get("startOffsetSec", 0.0))

            clean_text, tagged_tokens = parse_color_tokens(line["text"])
            colab_stem = colab_dir / f"{line_id}.wav"
            raw_stem = stems_dir / f"{line_id}_raw.mp3"
            fx_wav = stems_dir / f"{line_id}_fx.wav"

            raw_words: list[dict[str, Any]] = []
            if colab_stem.exists():
                print(f"[VOICE] Using Colab stem for {line_id}: {colab_stem.name}")
                apply_character_fx(colab_stem, fx_wav, profile)
                source_mode = "colab"
            else:
                voice = char.get("edgeVoice", "en-US-AndrewMultilingualNeural")
                rate = char.get("edgeRate", "+0%")
                pitch = char.get("edgePitch", "+0Hz")
                print(f"[VOICE] Synthesizing {line_id} via edge-tts ({voice}, profile={profile})")
                raw_words = await synth_edge_tts(clean_text, voice, rate, pitch, raw_stem)
                apply_character_fx(raw_stem, fx_wav, profile)
                source_mode = "edge-tts"

            info = probe_audio(fx_wav)
            dur_sec = float(info["format"]["duration"])

            if raw_words:
                cursor = 0
                for rw in raw_words:
                    tag, cursor = map_color_tag(rw["text"], tagged_tokens, cursor)
                    all_words.append({
                        "text": rw["text"],
                        "startMs": round(abs_start * 1000.0 + rw["startMs"]),
                        "endMs": round(abs_start * 1000.0 + rw["endMs"]),
                        "lineId": line_id,
                        "characterId": char_id,
                        "colorTag": tag,
                    })
            else:
                all_words.extend(distribute_words_evenly(tagged_tokens, abs_start, dur_sec, line_id, char_id))

            speech_inputs.append((fx_wav, abs_start, 1.0))
            line_records.append({
                "lineId": line_id,
                "characterId": char_id,
                "source": source_mode,
                "audioFile": f"audio/stems/{fx_wav.name}",
                "startSec": round(abs_start, 3),
                "durationSec": round(dur_sec, 3),
            })

    # Mix dialogue bed + SFX + optional ducked BGM
    dialog_bus = audio_dir / "dialogue_bus.wav"
    cmd_args = ["ffmpeg", "-y", "-f", "lavfi", "-t", f"{total_dur:.3f}", "-i", f"anullsrc=r={SR}:cl=stereo"]
    filter_parts = ["[0:a]volume=1.0[base]"]
    mix_labels = ["[base]"]
    input_idx = 1

    for path, start_sec, vol in speech_inputs:
        delay_ms = max(0, int(round(start_sec * 1000)))
        cmd_args += ["-i", str(path)]
        lbl = f"[sp{input_idx}]"
        filter_parts.append(f"[{input_idx}:a]aresample={SR},volume={vol:.3f},adelay={delay_ms}|{delay_ms}{lbl}")
        mix_labels.append(lbl)
        input_idx += 1

    filter_parts.append(f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0[dbus]")
    run_cmd(cmd_args + ["-filter_complex", ";".join(filter_parts), "-map", "[dbus]", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(dialog_bus)])

    # Build final raw mix with SFX + optional sidechain-ducked BGM (-20dB under speech)
    mix_raw = audio_dir / "mix_raw.wav"
    m_args = ["ffmpeg", "-y", "-i", str(dialog_bus)]
    m_filters = ["[0:a]asplit=2[dmain][dkey]"]
    m_labels = ["[dmain]"]
    idx = 1

    bgm_rel = episode.get("bgmTrack")
    bgm_path = (root / "public" / bgm_rel) if bgm_rel else None
    if bgm_path and bgm_path.exists():
        bgm_db = float(episode.get("bgmVolumeDb", -18))
        bgm_gain = 10 ** (bgm_db / 20.0)
        m_args += ["-stream_loop", "-1", "-i", str(bgm_path)]
        m_filters.append(f"[{idx}:a]aresample={SR},atrim=0:{total_dur:.3f},volume={bgm_gain:.4f}[bgmraw]")
        m_filters.append("[bgmraw][dkey]sidechaincompress=threshold=0.02:ratio=12:attack=25:release=320:makeup=1[bgmduck]")
        m_labels.append("[bgmduck]")
        idx += 1
    else:
        # Consume unused sidechain split
        m_filters = ["[0:a]volume=1.0[dmain]"]

    for sfx_path, start_sec, vol in sfx_inputs:
        delay_ms = max(0, int(round(start_sec * 1000)))
        m_args += ["-i", str(sfx_path)]
        lbl = f"[sfx{idx}]"
        m_filters.append(f"[{idx}:a]aresample={SR},volume={vol:.3f},adelay={delay_ms}|{delay_ms}{lbl}")
        m_labels.append(lbl)
        idx += 1

    m_filters.append(f"{''.join(m_labels)}amix=inputs={len(m_labels)}:duration=first:normalize=0,atrim=0:{total_dur:.3f}[mout]")
    run_cmd(m_args + ["-filter_complex", ";".join(m_filters), "-map", "[mout]", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(mix_raw)])

    # Two-pass loudnorm master to -14 LUFS
    master_wav = audio_dir / "master.wav"
    loud_info = two_pass_loudnorm(mix_raw, master_wav)
    final_probe = probe_audio(master_wav)
    stream = final_probe["streams"][0]
    print(f"[MASTER] {master_wav} | {loud_info} | {stream['sample_rate']}Hz {stream['channels']}ch | {float(final_probe['format']['duration']):.3f}s")

    # Save timestamps JSON + VTT + manifest
    all_words.sort(key=lambda w: w["startMs"])
    (audio_dir / "words.json").write_text(json.dumps(all_words, indent=2), encoding="utf-8")
    write_vtt(all_words, audio_dir / "captions.vtt")

    manifest = {
        "episodeId": ep_id,
        "masterAudioFile": "audio/master.wav",
        "words": all_words,
        "lines": line_records,
    }
    (audio_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Mirror audio artifacts into public/episodes/<id>/audio/ for Remotion staticFile()
    public_audio_dir = root / "public" / "episodes" / ep_id / "audio"
    public_audio_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("master.wav", "words.json", "captions.vtt", "manifest.json"):
        shutil.copy2(audio_dir / fname, public_audio_dir / fname)
    print(f"[SYNC] Mirrored audio + manifest to {public_audio_dir}")


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/gen_audio.py <episode_dir>")
        sys.exit(1)
    asyncio.run(build_episode_audio(Path(sys.argv[1]).resolve()))


if __name__ == "__main__":
    main()
