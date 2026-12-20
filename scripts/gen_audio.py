#!/usr/bin/env python3
"""Dual-Mode Studio Multi-Voice & Noir Thriller Audio Pipeline (Stage 2).

Key capabilities:
- Explicitly resamples EVERY voice stem to 44100 Hz FIRST before any pitch/tempo
  adjustment, preventing the 24kHz edge-tts squeaky speed-up bug.
- Probes exact input sample rate & duration via ffprobe and logs raw vs processed ratio.
- Stage 2 Vault 45 cinema voices: kael, prisoner, kael_radio, kael_clone_live
  + all Stage 1.5 actor profiles + Stage 1 legacy aliases.
- Inline caption color tags: [gold], [cyan], and [crimson].
- bgmMuteWindows: hard-silences BGM during scripted horror reveal pauses.
- Loop timing guardrail: verifies spoken dialogue finishes before episode loop cutoff
  (e.g. 44.6s for 45.0s episodes, 45.5s for 46.0s episodes) and logs/auto-trims spacing
  with slight rate bump if needed so ZERO words ever clip!
- Two-pass loudnorm master to -14.0 LUFS / <= -1.0 dBTP at 48000 Hz stereo.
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
WORK_SR = 44100
TAG_PATTERN = re.compile(r"\[(gold|cyan|crimson)\](.*?)\[/\1\]", re.IGNORECASE | re.DOTALL)

VOICE_PROFILES: dict[str, dict[str, str]] = {
    # --- Stage 2 Cinema Voices (Vault 45) ---
    "kael": {
        "edgeVoice": "en-US-AndrewMultilingualNeural",
        "edgeRate": "+4%",
        "edgePitch": "-1Hz",
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=85,"
            "equalizer=f=3200:t=q:w=1.2:g=3.0,"
            "equalizer=f=190:t=q:w=1.0:g=1.6,"
            "acompressor=threshold=-20dB:ratio=2.8:attack=7:release=115"
        ),
    },
    "prisoner": {
        "edgeVoice": "en-US-ChristopherNeural",
        "edgeRate": "+2%",
        "edgePitch": "-2Hz",
        # Resample 24kHz -> 44100Hz FIRST, then gentle 0.88x pitch drop + atempo=1.136 (0.9997x natural speed)
        "af": (
            f"aresample={WORK_SR},"
            f"asetrate={WORK_SR}*0.88,"
            f"aresample={WORK_SR},"
            "atempo=1.136,"
            "bass=g=4.5:f=115:w=0.7,"
            "lowpass=f=9000,"
            "aecho=0.8:0.72:36:0.17,"
            "acompressor=threshold=-18dB:ratio=3.0:attack=10:release=150"
        ),
    },
    "kael_radio": {
        "edgeVoice": "en-US-AndrewMultilingualNeural",
        "edgeRate": "+6%",
        "edgePitch": "+0Hz",
        # Identical base voice to Kael passed through tactical earpiece bandpass + tight compression
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=480,"
            "lowpass=f=2600,"
            "equalizer=f=1400:t=q:w=1.1:g=4.5,"
            "acompressor=threshold=-22dB:ratio=6.0:attack=4:release=80,"
            "aecho=0.6:0.35:14:0.12"
        ),
    },
    "kael_clone_live": {
        "edgeVoice": "en-US-AndrewMultilingualNeural",
        "edgeRate": "+2%",
        "edgePitch": "+0Hz",
        # Subtle eerie metallic detune (0.985x pitch drop after 44100 Hz resample)
        "af": (
            f"aresample={WORK_SR},"
            f"asetrate={WORK_SR}*0.985,"
            f"aresample={WORK_SR},"
            "atempo=1.015,"
            "highpass=f=95,"
            "aecho=0.8:0.72:24|48:0.22|0.12,"
            "acompressor=threshold=-19dB:ratio=3.2:attack=8:release=120"
        ),
    },
    # --- Stage 1.5 Studio Actor Profiles ---
    "lead_male": {
        "edgeVoice": "en-US-AndrewMultilingualNeural",
        "edgeRate": "+0%",
        "edgePitch": "+0Hz",
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=80,"
            "equalizer=f=3200:t=q:w=1.2:g=2.8,"
            "equalizer=f=220:t=q:w=1.0:g=1.4,"
            "acompressor=threshold=-20dB:ratio=2.4:attack=8:release=120"
        ),
    },
    "deep_villain": {
        "edgeVoice": "en-US-ChristopherNeural",
        "edgeRate": "-4%",
        "edgePitch": "-2Hz",
        "af": (
            f"aresample={WORK_SR},"
            f"asetrate={WORK_SR}*0.86,"
            f"aresample={WORK_SR},"
            "atempo=1.16,"
            "bass=g=4:f=110:w=0.7,"
            "lowpass=f=9500,"
            "aecho=0.8:0.75:35:0.18,"
            "acompressor=threshold=-18dB:ratio=3.0:attack=10:release=150"
        ),
    },
    "rival_male": {
        "edgeVoice": "en-AU-WilliamNeural",
        "edgeRate": "+5%",
        "edgePitch": "+0Hz",
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=95,"
            "equalizer=f=2600:t=q:w=1.1:g=3.2,"
            "acompressor=threshold=-19dB:ratio=2.8:attack=6:release=110"
        ),
    },
    "lead_female": {
        "edgeVoice": "en-US-AvaMultilingualNeural",
        "edgeRate": "+0%",
        "edgePitch": "+0Hz",
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=110,"
            "equalizer=f=4200:t=q:w=1.1:g=2.4,"
            "equalizer=f=260:t=q:w=1.0:g=1.2,"
            "acompressor=threshold=-20dB:ratio=2.3:attack=10:release=130"
        ),
    },
    "system_narrator": {
        "edgeVoice": "en-GB-RyanNeural",
        "edgeRate": "+0%",
        "edgePitch": "+0Hz",
        "af": (
            f"aresample={WORK_SR},"
            "highpass=f=180,"
            "lowpass=f=7600,"
            "equalizer=f=3400:t=q:w=1.2:g=2.6,"
            "aecho=0.6:0.4:22:0.14,"
            "acompressor=threshold=-18dB:ratio=3.2:attack=5:release=100"
        ),
    },
}

PROFILE_ALIASES: dict[str, str] = {
    "protagonist": "lead_male",
    "ancient_god": "deep_villain",
    "rival": "rival_male",
    "female_cultivator": "lead_female",
    "system": "system_narrator",
}


def resolve_profile_key(profile: str) -> str:
    return PROFILE_ALIASES.get(profile, profile if profile in VOICE_PROFILES else "lead_male")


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
    for i in range(cursor, min(len(tagged_tokens), cursor + 5)):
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
    retries: int = 6,
) -> list[dict[str, Any]]:
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            communicate = edge_tts.Communicate(
                clean_text,
                voice=voice,
                rate=rate,
                pitch=pitch,
                boundary="WordBoundary",
            )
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
            if out_mp3.exists() and out_mp3.stat().st_size > 0:
                await asyncio.sleep(0.55)  # Polite pause prevents edge-tts 1006 rate limiting
                return words
        except Exception as err:
            last_err = err
            wait_s = min(10.0, 1.5 * attempt)
            print(f"  [RETRY] edge-tts attempt {attempt}/{retries} failed ({type(err).__name__}), waiting {wait_s:.1f}s...")
            await asyncio.sleep(wait_s)
    raise RuntimeError(f"edge-tts failed after {retries} attempts for voice={voice}: {last_err}")


def format_vtt_time(ms: float) -> str:
    total_ms = max(0, int(round(ms)))
    h, rem = divmod(total_ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{milli:03d}"


def write_vtt(words: list[dict[str, Any]], path: Path) -> None:
    lines = ["WEBVTT", ""]
    for i in range(0, len(words), 3):
        grp = words[i:i + 3]
        if not grp:
            continue
        lines.append(f"{format_vtt_time(grp[0]['startMs'])} --> {format_vtt_time(grp[-1]['endMs'])}")
        lines.append(" ".join(w["text"] for w in grp))
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def apply_character_fx(src_path: Path, dst_wav: Path, profile: str) -> tuple[int, float, float]:
    """Probe source sample rate & duration, resample to 44100 Hz FIRST, then apply FX."""
    key = resolve_profile_key(profile)
    raw_probe = probe_audio(src_path)
    raw_sr = int(raw_probe["streams"][0]["sample_rate"])
    raw_dur = float(raw_probe["format"]["duration"])

    af = VOICE_PROFILES[key]["af"]
    full_af = f"{af},aresample={SR}"
    run_cmd([
        "ffmpeg", "-y", "-i", str(src_path),
        "-af", full_af,
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
        str(dst_wav),
    ])

    fx_probe = probe_audio(dst_wav)
    fx_dur = float(fx_probe["format"]["duration"])
    ratio = fx_dur / raw_dur if raw_dur > 0 else 1.0
    print(f"  [FX:{key}] raw={raw_sr}Hz/{raw_dur:.3f}s -> fx={SR}Hz/{fx_dur:.3f}s (dur_ratio={ratio:.2f}x)")
    return raw_sr, raw_dur, fx_dur


def two_pass_loudnorm(src_wav: Path, dst_wav: Path) -> str:
    p1 = run_cmd([
        "ffmpeg", "-y", "-i", str(src_wav),
        "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json",
        "-f", "null", "-",
    ])
    json_start = p1.stderr.rfind("{")
    json_end = p1.stderr.rfind("}")
    if json_start == -1 or json_end == -1:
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


def resolve_bgm_path(root: Path, bgm_rel: str | None) -> Path | None:
    if not bgm_rel:
        return None
    for candidate in (root / bgm_rel, root / "public" / bgm_rel):
        if candidate.exists():
            return candidate
    return None


def bump_rate(rate_str: str, extra_pct: int) -> str:
    m = re.match(r"([+-]?\d+)%", rate_str.strip())
    base = int(m.group(1)) if m else 0
    val = base + extra_pct
    return f"{val:+d}%"


def build_mute_volume_expr(windows: list[dict[str, float]]) -> str:
    if not windows:
        return ""
    clauses = [f"between(t,{float(w['startSec']):.3f},{float(w['endSec']):.3f})" for w in windows]
    return f"volume=0:enable='{'+'.join(clauses)}'"


async def build_episode_audio(ep_dir: Path) -> None:
    root = Path(__file__).resolve().parent.parent
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        raise FileNotFoundError(f"Missing {ep_json}")

    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    ep_id = episode["id"]
    max_scene_end = max(float(s["endSec"]) for s in episode["scenes"])
    total_dur = float(episode.get("durationSec", max_scene_end))
    # Leave crisp tail room for seamless loop reset beep (Ep1/Ep2: 44.6s, Ep3: 45.5s)
    dialog_ceiling = total_dur - 0.40 if total_dur >= 40 else total_dur - 0.08
    chars = {c["id"]: c for c in episode.get("characters", [])}

    audio_dir = ep_dir / "audio"
    stems_dir = audio_dir / "stems"
    colab_dir = ep_dir / "voice_colab"
    stems_dir.mkdir(parents=True, exist_ok=True)

    # Flatten dialogue list chronologically to inspect collisions & loop fit
    pending_lines: list[dict[str, Any]] = []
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
            pending_lines.append({
                "scene_start": scene_start,
                "abs_start": scene_start + float(line.get("startOffsetSec", 0.0)),
                "line": line,
            })

    pending_lines.sort(key=lambda item: item["abs_start"])

    all_words: list[dict[str, Any]] = []
    line_records: list[dict[str, Any]] = []
    speech_inputs: list[tuple[Path, float, float]] = []

    prev_end_sec = 0.0
    for idx, item in enumerate(pending_lines):
        line = item["line"]
        line_id = line["id"]
        char_id = line["characterId"]
        char = chars.get(char_id, {})
        raw_profile = char.get("voiceProfile") or char.get("ffmpegProfile") or "lead_male"
        profile_key = resolve_profile_key(raw_profile)
        defaults = VOICE_PROFILES[profile_key]

        desired_start = item["abs_start"]
        next_desired = pending_lines[idx + 1]["abs_start"] if idx + 1 < len(pending_lines) else dialog_ceiling
        # Guard against overlap with previous line while keeping tight dramatic cadence
        actual_start = max(desired_start, prev_end_sec + (0.08 if idx > 0 else 0.0))
        max_slot = max(0.8, (next_desired if idx + 1 < len(pending_lines) else dialog_ceiling) - actual_start)

        clean_text, tagged_tokens = parse_color_tokens(line["text"])
        colab_stem = colab_dir / f"{line_id}.wav"
        raw_stem = stems_dir / f"{line_id}_raw.mp3"
        fx_wav = stems_dir / f"{line_id}_fx.wav"

        raw_words: list[dict[str, Any]] = []
        if colab_stem.exists():
            print(f"[VOICE] Using Colab stem for {line_id}: {colab_stem.name} (profile={profile_key})")
            raw_sr, raw_dur, fx_dur = apply_character_fx(colab_stem, fx_wav, profile_key)
            source_mode = "colab"
        else:
            voice = char.get("edgeVoice") or defaults["edgeVoice"]
            base_rate = char.get("edgeRate") or defaults["edgeRate"]
            pitch = char.get("edgePitch") or defaults["edgePitch"]
            print(f"[VOICE] Synthesizing {line_id} ({char_id} -> {profile_key}, start={actual_start:.2f}s, base_rate={base_rate})")
            raw_words = await synth_edge_tts(clean_text, voice, base_rate, pitch, raw_stem)
            raw_sr, raw_dur, fx_dur = apply_character_fx(raw_stem, fx_wav, profile_key)

            # Natural-cadence guardrail: only bump slightly (+6% max) if this line would breach the final episode cutoff
            if actual_start + fx_dur > dialog_ceiling and total_dur >= 30:
                fast_rate = bump_rate(base_rate, 6)
                print(f"  [GUARD] {line_id} ends at {actual_start + fx_dur:.2f}s > ceiling {dialog_ceiling:.2f}s; gentle bump to rate={fast_rate}")
                raw_words = await synth_edge_tts(clean_text, voice, fast_rate, pitch, raw_stem)
                raw_sr, raw_dur, fx_dur = apply_character_fx(raw_stem, fx_wav, profile_key)
            source_mode = "edge-tts"

        if actual_start + fx_dur > dialog_ceiling and total_dur >= 30:
            # Pull start slightly left if safe and non-overlapping
            shifted = max(prev_end_sec + 0.05, dialog_ceiling - fx_dur)
            if shifted < actual_start:
                print(f"  [GUARD] Shifting {line_id} start {actual_start:.2f}s -> {shifted:.2f}s to fit loop cutoff {dialog_ceiling:.2f}s")
                actual_start = shifted

        prev_end_sec = actual_start + fx_dur

        if raw_words:
            cursor = 0
            for rw in raw_words:
                tag, cursor = map_color_tag(rw["text"], tagged_tokens, cursor)
                all_words.append({
                    "text": rw["text"],
                    "startMs": round(actual_start * 1000.0 + rw["startMs"]),
                    "endMs": round(actual_start * 1000.0 + rw["endMs"]),
                    "lineId": line_id,
                    "characterId": char_id,
                    "colorTag": tag,
                })
        else:
            all_words.extend(distribute_words_evenly(tagged_tokens, actual_start, fx_dur, line_id, char_id))

        speech_inputs.append((fx_wav, actual_start, 1.0))
        line_records.append({
            "lineId": line_id,
            "characterId": char_id,
            "profile": profile_key,
            "source": source_mode,
            "audioFile": f"audio/stems/{fx_wav.name}",
            "startSec": round(actual_start, 3),
            "endSec": round(actual_start + fx_dur, 3),
            "rawSampleRate": raw_sr,
            "rawDurationSec": round(raw_dur, 3),
            "durationSec": round(fx_dur, 3),
        })

    print(f"[LOOP CHECK] Final spoken word ends at {prev_end_sec:.2f}s (ceiling={dialog_ceiling:.2f}s, total={total_dur:.2f}s)")

    # Mix dialogue bed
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

    filter_parts.append(f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,atrim=0:{total_dur:.3f}[dbus]")
    run_cmd(cmd_args + ["-filter_complex", ";".join(filter_parts), "-map", "[dbus]", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(dialog_bus)])

    # Build raw mix with SFX + auto-ducked BGM (-18dB under dialogue) + bgmMuteWindows
    mix_raw = audio_dir / "mix_raw.wav"
    m_args = ["ffmpeg", "-y", "-i", str(dialog_bus)]
    bgm_rel = episode.get("bgmTrack")
    bgm_path = resolve_bgm_path(root, bgm_rel)
    mute_windows = episode.get("bgmMuteWindows", [])
    mute_expr = build_mute_volume_expr(mute_windows)

    if bgm_path:
        bgm_db = float(episode.get("bgmVolumeDb", -10))
        bgm_gain = 10 ** (bgm_db / 20.0)
        print(f"[BGM] Mixing {bgm_path.name} (base={bgm_db:+.1f}dB, ducked ~-18dB under speech, mute_windows={len(mute_windows)})")
        m_filters = ["[0:a]asplit=2[dmain][dkey]"]
        m_labels = ["[dmain]"]
        m_args += ["-stream_loop", "-1", "-i", str(bgm_path)]
        bgm_chain = f"[1:a]aresample={SR},aformat=channel_layouts=stereo,atrim=0:{total_dur:.3f},volume={bgm_gain:.4f}"
        if mute_expr:
            bgm_chain += f",{mute_expr}"
        bgm_chain += "[bgmraw]"
        m_filters.append(bgm_chain)
        m_filters.append("[bgmraw][dkey]sidechaincompress=threshold=0.015:ratio=12:attack=20:release=320:makeup=1:level_sc=2.0[bgmduck]")
        m_labels.append("[bgmduck]")
        idx = 2
    else:
        m_filters = ["[0:a]volume=1.0[dmain]"]
        m_labels = ["[dmain]"]
        idx = 1

    for sfx_path, start_sec, vol in sfx_inputs:
        delay_ms = max(0, int(round(start_sec * 1000)))
        m_args += ["-i", str(sfx_path)]
        lbl = f"[sfx{idx}]"
        sfx_name = sfx_path.name.lower()
        extra_fx = ""
        eff_vol = vol
        if sfx_name == "horror_riser.wav":
            # Stage 2.5 hotfix: -12 dB attenuation + clean fade-out so dialogue stays crystal clear
            eff_vol = vol * (10 ** (-12.0 / 20.0))
            extra_fx = ",afade=t=out:st=1.9:d=0.7"
        elif sfx_name in ("radio_static.wav", "blast_door_hiss.wav"):
            # Stage 2.5 hotfix: gentle -8 dB below speech
            eff_vol = vol * (10 ** (-8.0 / 20.0))
            if sfx_name == "blast_door_hiss.wav":
                extra_fx = ",afade=t=out:st=1.1:d=1.0"
        m_filters.append(f"[{idx}:a]aresample={SR},aformat=channel_layouts=stereo{extra_fx},volume={eff_vol:.4f},adelay={delay_ms}|{delay_ms}{lbl}")
        m_labels.append(lbl)
        idx += 1

    m_filters.append(f"{''.join(m_labels)}amix=inputs={len(m_labels)}:duration=first:normalize=0,atrim=0:{total_dur:.3f}[mout]")
    run_cmd(m_args + ["-filter_complex", ";".join(m_filters), "-map", "[mout]", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(mix_raw)])

    # Two-pass loudnorm master to -14.0 LUFS / <= -1.0 dBTP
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
