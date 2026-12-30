#!/usr/bin/env python3
"""Aura Hybrid Studio — FFmpeg Finishing, Resumable Chunk Renderer & Audio Master.

Features:
- Enforces literal 0.000000 peak 0.22s silence drops at manifest silenceDrops[].
- Two-pass FFmpeg loudnorm mastering to -14.0 LUFS / -1.0 dBFS TP (48000 Hz stereo).
- 8 GB RAM safe Remotion invocation (--concurrency=1, 256MB cache, 120s timeout).
- Resumable chunk rendering (--render-chunks --chunk-size 450 --resume) + lossless concat.
- Fast <10s voice/mix swap (--remux-audio-only) without re-rendering video.
- --smoke-test mode synthesizes a lightweight 48kHz test bed so zero-GPU smoke runs
  verify real silence drops and -14.0 LUFS mastering end-to-end.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import struct
import subprocess
import sys
import wave
from pathlib import Path
from typing import Any

SR = 48000
ROOT = Path(__file__).resolve().parent.parent.parent
TMP_DIR = ROOT / "remotion-tmp"
REMOTION_BIN = ROOT / "node_modules" / ".bin" / ("remotion.cmd" if os.name == "nt" else "remotion")


def run_logged(cmd: list[str], log_file: Path, cwd: Path = ROOT) -> subprocess.CompletedProcess[str]:
    log_file.parent.mkdir(parents=True, exist_ok=True)
    with open(log_file, "a", encoding="utf-8") as lf:
        lf.write(f"\n=== CMD: {' '.join(str(c) for c in cmd)} ===\n")
        res = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True)
        lf.write(res.stdout or "")
        lf.write(res.stderr or "")
    if res.returncode != 0:
        tail = "\n".join(((res.stdout or "") + "\n" + (res.stderr or "")).splitlines()[-40:])
        print(f"[ERROR] Command failed ({res.returncode}): {cmd[0]}\n{tail}", file=sys.stderr)
        sys.exit(res.returncode)
    return res


def synthesize_smoke_bed(path: Path, duration_sec: float, beat_markers: list[float]) -> None:
    """Pure stdlib 48kHz stereo cinematic pulse bed + impact ticks for smoke-test verification."""
    path.parent.mkdir(parents=True, exist_ok=True)
    n = int(round(SR * duration_sec))
    phase_sub = 0.0
    phase_pad = 0.0
    beat_set = sorted(beat_markers)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        chunk_frames = bytearray()
        for i in range(n):
            t = i / SR
            # Steady dark pulse (0.5s beat)
            beat_pos = (t * 2.0) % 1.0
            env = math.exp(-beat_pos * 5.0) * 0.45 + 0.25
            phase_sub += 2.0 * math.pi * 65.41 / SR
            phase_pad += 2.0 * math.pi * 196.0 / SR
            sig = (math.sin(phase_sub) * 0.55 + math.sin(phase_pad) * 0.22) * env
            # Accent hit on beatMarkersSec
            for bm in beat_set:
                if bm <= t < bm + 0.25:
                    dt = t - bm
                    sig += math.sin(2.0 * math.pi * (180.0 * math.exp(-dt * 12.0) + 55.0) * dt) * math.exp(-dt * 10.0) * 0.42
            val = max(-32767, min(32767, int(math.tanh(sig) * 0.58 * 32767)))
            chunk_frames += struct.pack("<hh", val, val)
            if len(chunk_frames) >= 48000 * 4:
                wf.writeframes(bytes(chunk_frames))
                chunk_frames.clear()
        if chunk_frames:
            wf.writeframes(bytes(chunk_frames))


def resolve_audio_path(src: str) -> Path:
    for p in (ROOT / "public" / src, ROOT / src, Path(src)):
        if p.exists():
            return p
    return ROOT / "public" / src


def normalize_rescue_slots(manifest: dict[str, Any], work_dir: Path, log_file: Path) -> int:
    """Normalize Flow/Kling rescue MP4s to 1080x1920 @ 30fps yuv420p, optional crop & voice strip."""
    norm_dir = work_dir / "rescue_norm"
    count = 0
    for slot in manifest.get("slots") or []:
        stype = slot.get("sourceType")
        if stype not in ("rescue_flow", "rescue_kling"):
            continue
        if not slot.get("assetReady") or not slot.get("src"):
            continue
        src_p = resolve_audio_path(slot["src"])
        if not src_p.exists():
            continue
        norm_dir.mkdir(parents=True, exist_ok=True)
        out_p = norm_dir / f"{slot['id']}_norm.mp4"
        crop_pct = float(slot.get("cropWatermarkPct") or 0.0)
        vf_parts: list[str] = []
        if 0.0 < crop_pct <= 15.0:
            keep = max(0.75, 1.0 - crop_pct / 100.0)
            vf_parts.append(f"crop=iw*{keep:.4f}:ih*{keep:.4f}")
        vf_parts += [
            "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos",
            "crop=1080:1920",
            "fps=30",
            "eq=contrast=1.02:saturation=1.03",
            "format=yuv420p",
        ]
        # Default muteSourceVoice=True on rescue clips so external AI voices never break VoiceDNA
        mute_voice = True if slot.get("muteSourceVoice") is None else bool(slot.get("muteSourceVoice"))
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(src_p), "-vf", ",".join(vf_parts)]
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
        if mute_voice:
            cmd += ["-an"]
            slot["muted"] = True
        else:
            cmd += ["-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2"]
        cmd.append(str(out_p))
        run_logged(cmd, log_file)
        # Stage normalized copy inside public/hybrid_ltx/rescue_norm/ so Remotion staticFile() serves it
        pub_rel = f"hybrid_ltx/rescue_norm/{out_p.name}"
        pub_dst = ROOT / "public" / pub_rel
        pub_dst.parent.mkdir(parents=True, exist_ok=True)
        pub_dst.write_bytes(out_p.read_bytes())
        slot["src"] = pub_rel
        count += 1
        print(f"[RESCUE_NORM] {slot['id']} ({stype}) crop={crop_pct:.1f}% muteVoice={mute_voice} -> {pub_rel}")
    return count


def enforce_literal_silence_pcm(wav_path: Path, drops: list[dict[str, Any]]) -> None:
    """Zero exact PCM samples across every silenceDrop window (zero filter latency -> peak 0.000000)."""
    if not drops:
        return
    with wave.open(str(wav_path), "rb") as wf:
        params = wf.getparams()
        raw = bytearray(wf.readframes(wf.getnframes()))
    frame_bytes = params.nchannels * params.sampwidth
    sr = params.framerate
    total_frames = params.nframes
    for d in drops:
        s_idx = max(0, min(total_frames, int(round(float(d["startSec"]) * sr))))
        e_idx = max(0, min(total_frames, int(round((float(d["startSec"]) + float(d.get("durationSec", 0.22))) * sr))))
        if e_idx > s_idx:
            start_b = s_idx * frame_bytes
            end_b = e_idx * frame_bytes
            raw[start_b:end_b] = b"\x00" * (end_b - start_b)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setparams(params)
        wf.writeframes(bytes(raw))


def measure_silence_peak(wav_path: Path, drops: list[dict[str, Any]]) -> float:
    if not drops:
        return 0.0
    worst = 0.0
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        nch = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        total_frames = wf.getnframes()
        for d in drops:
            # Measure strictly inside the drop window (skip tiny 2ms boundary edge if needed)
            s_sec = float(d["startSec"]) + 0.005
            e_sec = float(d["startSec"]) + float(d.get("durationSec", 0.22)) - 0.005
            if e_sec <= s_sec:
                continue
            s_idx = max(0, min(total_frames, int(s_sec * sr)))
            count = max(0, min(total_frames - s_idx, int((e_sec - s_sec) * sr)))
            if count == 0:
                continue
            wf.setpos(s_idx)
            raw = wf.readframes(count)
            if sampwidth == 2:
                vals = struct.unpack(f"<{len(raw)//2}h", raw)
                pk = max((abs(v) for v in vals), default=0) / 32768.0
                worst = max(worst, pk)
            elif sampwidth == 4:
                vals = struct.unpack(f"<{len(raw)//4}i", raw)
                pk = max((abs(v) for v in vals), default=0) / 2147483648.0
                worst = max(worst, pk)
    return worst


def master_audio(manifest: dict[str, Any], out_wav: Path, smoke_test: bool, log_file: Path) -> tuple[float, float, float]:
    fps = float(manifest.get("fps", 30))
    total_dur = float(manifest["durationFrames"]) / fps
    audio_cfg = manifest.get("audio") or {}
    drops = audio_cfg.get("silenceDrops") or []
    mute_filter = ""

    work_dir = TMP_DIR / f"finish_{manifest['projectId']}"
    work_dir.mkdir(parents=True, exist_ok=True)
    raw_mix = work_dir / "mix_raw.wav"

    # Determine if real stems are present
    dlg_cues = [c for c in (audio_cfg.get("dialogue") or []) if c.get("assetReady") and resolve_audio_path(c["src"]).exists()]
    ltx_cues = [c for c in (audio_cfg.get("ltxSfx") or []) if c.get("assetReady") and resolve_audio_path(c["src"]).exists()]
    sfx_cues = [c for c in (audio_cfg.get("sfxCues") or []) if c.get("assetReady") and resolve_audio_path(c["src"]).exists()]
    bgm_cue = audio_cfg.get("bgm")
    bgm_ok = bool(bgm_cue and bgm_cue.get("assetReady") and resolve_audio_path(bgm_cue["src"]).exists())
    has_master = bool(audio_cfg.get("masterReady") and audio_cfg.get("masterSrc") and resolve_audio_path(audio_cfg["masterSrc"]).exists())

    if has_master and not smoke_test:
        src = resolve_audio_path(audio_cfg["masterSrc"])
        af = f"aresample={SR},aformat=channel_layouts=stereo,atrim=0:{total_dur:.4f}"
        if mute_filter:
            af += f",{mute_filter}"
        run_logged(["ffmpeg", "-y", "-i", str(src), "-af", af, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(raw_mix)], log_file)
    elif smoke_test or (not dlg_cues and not ltx_cues and not sfx_cues and not bgm_ok):
        bed = work_dir / "smoke_bed.wav"
        synthesize_smoke_bed(bed, total_dur, audio_cfg.get("beatMarkersSec") or [])
        af = f"aresample={SR},aformat=channel_layouts=stereo,atrim=0:{total_dur:.4f}"
        if mute_filter:
            af += f",{mute_filter}"
        run_logged(["ffmpeg", "-y", "-i", str(bed), "-af", af, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(raw_mix)], log_file)
    else:
        # Full multi-stem mix with dialogue sidechain ducking
        cmd = ["ffmpeg", "-y", "-f", "lavfi", "-t", f"{total_dur:.4f}", "-i", f"anullsrc=r={SR}:cl=stereo"]
        filters = ["[0:a]volume=1.0[base]"]
        d_labels = ["[base]"]
        idx = 1

        for c in dlg_cues:
            p = resolve_audio_path(c["src"])
            start_ms = int(round((c.get("startFrame", 0) / fps) * 1000))
            vol = float(c.get("volume", 1.0))
            cmd += ["-i", str(p)]
            filters.append(f"[{idx}:a]aresample={SR},aformat=channel_layouts=stereo,volume={vol:.4f},adelay={start_ms}|{start_ms}[dlg{idx}]")
            d_labels.append(f"[dlg{idx}]")
            idx += 1

        filters.append(f"{''.join(d_labels)}amix=inputs={len(d_labels)}:duration=first:normalize=0,asplit=2[dmain][dkey]")
        mix_labels = ["[dmain]"]

        if bgm_ok and bgm_cue:
            p = resolve_audio_path(bgm_cue["src"])
            vol = float(bgm_cue.get("volume", 0.5))
            duck_db = float(audio_cfg.get("bgmDuckDb", -16))
            ratio = max(2.0, min(20.0, abs(duck_db) * 0.75))
            cmd += ["-stream_loop", "-1", "-i", str(p)]
            filters.append(f"[{idx}:a]aresample={SR},aformat=channel_layouts=stereo,atrim=0:{total_dur:.4f},volume={vol:.4f}[bgmraw]")
            filters.append(f"[bgmraw][dkey]sidechaincompress=threshold=0.02:ratio={ratio:.1f}:attack=25:release=320:makeup=1[bgmduck]")
            mix_labels.append("[bgmduck]")
            idx += 1
        else:
            filters.append("[dkey]anullsink")

        for tag, group in (("ltx", ltx_cues), ("sfx", sfx_cues)):
            for c in group:
                p = resolve_audio_path(c["src"])
                start_ms = int(round((c.get("startFrame", 0) / fps) * 1000))
                vol = float(c.get("volume", 0.85))
                cmd += ["-i", str(p)]
                filters.append(f"[{idx}:a]aresample={SR},aformat=channel_layouts=stereo,volume={vol:.4f},adelay={start_ms}|{start_ms}[{tag}{idx}]")
                mix_labels.append(f"[{tag}{idx}]")
                idx += 1

        tail = f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,atrim=0:{total_dur:.4f}"
        if mute_filter:
            tail += f",{mute_filter}"
        tail += "[mout]"
        filters.append(tail)
        run_logged(cmd + ["-filter_complex", ";".join(filters), "-map", "[mout]", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(raw_mix)], log_file)

    # Two-pass loudnorm targeting -14.0 LUFS / -1.0 dBFS TP
    p1 = run_logged([
        "ffmpeg", "-y", "-i", str(raw_mix),
        "-af", "loudnorm=I=-14.0:TP=-1.0:LRA=11:print_format=json",
        "-f", "null", "-",
    ], log_file)
    j_start = p1.stderr.rfind("{")
    j_end = p1.stderr.rfind("}")
    norm_wav = work_dir / "master_norm.wav"
    if j_start != -1 and j_end != -1:
        m = json.loads(p1.stderr[j_start:j_end + 1])
        af2 = (
            f"loudnorm=I=-14.0:TP=-1.0:LRA=11:"
            f"measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
            f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
            f"offset={m['target_offset']}:linear=true"
        )
    else:
        af2 = "loudnorm=I=-14.0:TP=-1.0:LRA=11"

    # Re-apply literal zero silence drops AFTER loudnorm so normalization can't lift residual dither
    if mute_filter:
        af2 += f",{mute_filter}"

    run_logged([
        "ffmpeg", "-y", "-i", str(raw_mix),
        "-af", af2,
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
        str(out_wav),
    ], log_file)

    # Zero exact PCM frames across every silenceDrop window AFTER loudnorm (no latency leak!)
    enforce_literal_silence_pcm(out_wav, drops)

    # Verify loudness & silence peak directly on final mastered WAV
    eb = run_logged(["ffmpeg", "-i", str(out_wav), "-af", "ebur128=peak=true", "-f", "null", "-"], log_file)
    tail = eb.stderr[eb.stderr.rfind("Summary:"):] if "Summary:" in eb.stderr else eb.stderr
    m_i = re.search(r"I:\s*([-\d.]+)\s*LUFS", tail)
    m_tp = re.search(r"Peak:\s*([-\d.]+)\s*dBFS", tail)
    lufs = float(m_i.group(1)) if m_i else -99.0
    tp = float(m_tp.group(1)) if m_tp else -99.0
    sil_pk = measure_silence_peak(out_wav, drops)
    return lufs, tp, sil_pk


def ensure_bundle(bundle_dir: Path, log_file: Path) -> Path:
    if (bundle_dir / "index.html").exists():
        return bundle_dir
    bundle_dir.mkdir(parents=True, exist_ok=True)
    run_logged([
        str(REMOTION_BIN), "bundle", "src/index.ts",
        f"--out-dir={bundle_dir}",
        "--log=error",
    ], log_file)
    return bundle_dir


def render_video(
    manifest: dict[str, Any],
    composition: str,
    bundle_dir: Path,
    video_only_mp4: Path,
    render_chunks: bool,
    chunk_size: int,
    resume: bool,
    log_file: Path,
) -> None:
    total_frames = int(manifest["durationFrames"])
    work_dir = TMP_DIR / f"finish_{manifest['projectId']}"
    work_dir.mkdir(parents=True, exist_ok=True)
    props_path = work_dir / "render_props.json"
    props_path.write_text(json.dumps({"manifest": manifest, "muteAudio": True}), encoding="utf-8")

    ensure_bundle(bundle_dir, log_file)

    common_flags = [
        "--codec=h264",
        "--pixel-format=yuv420p",
        "--image-format=png",
        "--crf=18",
        "--concurrency=1",
        "--offthreadvideo-cache-size-in-bytes=268435456",
        "--timeout=120000",
        "--muted",
        "--log=error",
        "--overwrite",
        f"--props={props_path}",
    ]

    if not render_chunks or total_frames <= chunk_size:
        run_logged([
            str(REMOTION_BIN), "render",
            str(bundle_dir), composition, str(video_only_mp4),
            *common_flags,
        ], log_file)
        return

    chunks_dir = work_dir / "chunks"
    chunks_dir.mkdir(parents=True, exist_ok=True)
    chunk_files: list[Path] = []
    for idx, start in enumerate(range(0, total_frames, chunk_size)):
        end = min(total_frames - 1, start + chunk_size - 1)
        cpath = chunks_dir / f"chunk_{idx:03d}_{start}_{end}.mp4"
        chunk_files.append(cpath)
        if resume and cpath.exists() and cpath.stat().st_size > 1024:
            print(f"[RESUME] Skipping completed chunk {idx}: {cpath.name}")
            continue
        print(f"[CHUNK] Rendering {idx} frames {start}–{end}...")
        run_logged([
            str(REMOTION_BIN), "render",
            str(bundle_dir), composition, str(cpath),
            f"--frames={start}-{end}",
            *common_flags,
        ], log_file)

    concat_list = chunks_dir / "concat.txt"
    concat_list.write_text(
        "\n".join(f"file '{p.as_posix()}'" for p in chunk_files) + "\n",
        encoding="utf-8",
    )
    run_logged([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0",
        "-i", str(concat_list), "-c:v", "copy", str(video_only_mp4),
    ], log_file)


def probe_pix_fmt(video_mp4: Path) -> str:
    pr = subprocess.run([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=pix_fmt", "-of", "csv=p=0", str(video_mp4),
    ], capture_output=True, text=True)
    return pr.stdout.strip()


def mux_final(video_mp4: Path, master_wav: Path, out_mp4: Path, log_file: Path, force_copy_video: bool = False) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    pix = probe_pix_fmt(video_mp4)
    v_args = ["-c:v", "copy"] if (force_copy_video or pix == "yuv420p") else [
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_range", "tv",
    ]
    run_logged([
        "ffmpeg", "-y",
        "-i", str(video_mp4),
        "-i", str(master_wav),
        "-map", "0:v:0", "-map", "1:a:0",
        *v_args,
        "-c:a", "aac", "-b:a", "192k", "-ar", str(SR), "-ac", "2",
        "-movflags", "+faststart",
        "-shortest",
        str(out_mp4),
    ], log_file)


def main() -> None:
    ap = argparse.ArgumentParser(description="Aura Hybrid Studio FFmpeg finishing pipeline")
    ap.add_argument("--manifest", required=True, help="Path to HybridEditManifest JSON")
    ap.add_argument("--composition", default="HybridLtxTemplate", help="Remotion composition ID")
    ap.add_argument("--bundle", default="", help="Optional prebuilt Remotion bundle dir")
    ap.add_argument("--out", required=True, help="Output final MP4 path (or WAV if --audio-master-only)")
    ap.add_argument("--smoke-test", action="store_true", help="Synthesize test pulse bed to verify silence drops & loudnorm")
    ap.add_argument("--render-chunks", action="store_true", help="Render in resumable chunks + lossless concat")
    ap.add_argument("--chunk-size", type=int, default=450, help="Frames per chunk (default 450)")
    ap.add_argument("--resume", action="store_true", help="Skip already rendered chunk MP4s")
    ap.add_argument("--remux-audio-only", action="store_true", help="Re-master and swap audio without re-rendering video")
    ap.add_argument("--audio-master-only", action="store_true", help="Build only the mastered WAV track")
    ap.add_argument("--normalize-rescue", action="store_true", help="Normalize external Flow/Kling rescue MP4s to 1080x1920@30fps and exit (also runs automatically during render)")
    args = ap.parse_args()

    manifest_path = Path(args.manifest).resolve()
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    out_path = Path(args.out).resolve()
    project_id = manifest["projectId"]
    log_file = TMP_DIR / f"finish_{project_id}.log"
    work_dir = TMP_DIR / f"finish_{project_id}"
    work_dir.mkdir(parents=True, exist_ok=True)
    master_wav = out_path if args.audio_master_only else (work_dir / "master_14lufs.wav")

    norm_count = normalize_rescue_slots(manifest, work_dir, log_file)
    if args.normalize_rescue:
        print(f"RESCUE_NORMALIZED_COUNT={norm_count}")
        return

    lufs, tp, sil_pk = master_audio(manifest, master_wav, args.smoke_test, log_file)
    print(f"SILENCE_PEAK={sil_pk:.6f}")
    print(f"MEASURED_LUFS={lufs:.2f}")
    print(f"MEASURED_TP={tp:.2f}")

    if args.audio_master_only:
        print(f"AUDIO_MASTER_OUT={master_wav}")
        return

    if args.remux_audio_only:
        if not out_path.exists():
            print(f"[ERROR] --remux-audio-only requires existing MP4: {out_path}", file=sys.stderr)
            sys.exit(1)
        tmp_remux = work_dir / "remuxed.mp4"
        mux_final(out_path, master_wav, tmp_remux, log_file)
        tmp_remux.replace(out_path)
        print(f"REMUX_OK=1 OUT={out_path}")
        return

    bundle_dir = Path(args.bundle).resolve() if args.bundle else (TMP_DIR / f"bundle_{project_id}")
    video_only = work_dir / "video_only.mp4"
    render_video(
        manifest=manifest,
        composition=args.composition,
        bundle_dir=bundle_dir,
        video_only_mp4=video_only,
        render_chunks=args.render_chunks,
        chunk_size=args.chunk_size,
        resume=args.resume,
        log_file=log_file,
    )
    mux_final(video_only, master_wav, out_path, log_file)
    print(f"FINISH_OK=1 OUT={out_path} SIZE={out_path.stat().st_size}")


if __name__ == "__main__":
    main()
