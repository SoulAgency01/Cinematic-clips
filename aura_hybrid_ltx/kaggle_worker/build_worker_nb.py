import json
from pathlib import Path

OUT_NB = Path(__file__).resolve().parent / "ltx25_cloud_worker.ipynb"


def md(text: str):
    return {"cell_type": "markdown", "metadata": {}, "source": [line + "\n" for line in text.splitlines()]}


def code(text: str):
    return {"cell_type": "code", "execution_count": None, "metadata": {}, "outputs": [], "source": [line + "\n" for line in text.splitlines()]}


CELL_1 = '''# Cell 1: Quota-Safe Early Exit (<5s), Dual-T4 Check & Safe HF_TOKEN Load
import json, os, shutil, subprocess, sys, time
from pathlib import Path

SCRATCH = Path("/tmp/ltx2.5")
MODELS_ROOT = SCRATCH / "ComfyUI" / "models"
OUT_DIR = Path("/kaggle/working/outputs")
INPUT_ROOT = Path("/kaggle/input")

for p in [SCRATCH, SCRATCH / "hf_cache", SCRATCH / "tmp", OUT_DIR]:
    p.mkdir(parents=True, exist_ok=True)

os.environ["HF_HOME"] = str(SCRATCH / "hf_cache")
os.environ["TMPDIR"] = str(SCRATCH / "tmp")
os.environ["TOKENIZERS_PARALLELISM"] = "false"

manifest_hits = list(INPUT_ROOT.rglob("shot_manifest.json"))
if not manifest_hits:
    print("EARLY_EXIT: No shot_manifest.json found under /kaggle/input. Zero GPU weights downloaded.")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "skipped_no_manifest", "clips": []}, indent=2))
    raise SystemExit(0)

MANIFEST = json.loads(manifest_hits[0].read_text(encoding="utf-8"))

def find_input(name: str):
    if not name:
        return None
    hits = list(INPUT_ROOT.rglob(name))
    return hits[0] if hits else None

ENABLED_SHOTS = []
for s in MANIFEST.get("shots", []):
    if not s.get("enabled", False):
        continue
    kf = find_input(s.get("keyframeFile", ""))
    if not kf:
        print(f"SKIP {s.get('shotId')}: keyframe missing ({s.get('keyframeFile')})")
        continue
    s["_kf_path"] = kf
    if s.get("audioMode") == "voicedna_frozen_audio" and s.get("voiceWavFile"):
        wav_24 = find_input(s["voiceWavFile"])
        wav_48 = find_input(s["voiceWavFile"].replace("_24k_mono.wav", ".wav")) or wav_24
        if not wav_24:
            print(f"SKIP {s.get('shotId')}: VoiceDNA WAV missing ({s['voiceWavFile']})")
            continue
        s["_wav_24"] = wav_24
        s["_wav_48"] = wav_48
    ENABLED_SHOTS.append(s)

if not ENABLED_SHOTS:
    print("EARLY_EXIT: 0 enabled shots with valid keyframes. Exiting in <5s to protect weekly GPU quota.")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "skipped_zero_enabled_shots", "clips": []}, indent=2))
    raise SystemExit(0)

HF_TOKEN = None
try:
    from kaggle_secrets import UserSecretsClient
    raw_secret = UserSecretsClient().get_secret("HF_TOKEN")
    if raw_secret:
        HF_TOKEN = raw_secret.strip()
except Exception:
    pass
if not HF_TOKEN:
    raw_env = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN")
    if raw_env:
        HF_TOKEN = raw_env.strip()

print("HF_TOKEN_PRESENT=", 1 if (HF_TOKEN and len(HF_TOKEN) > 8) else 0)
if not HF_TOKEN:
    print("AUTH_FAST_FAIL=1 (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_missing_token", "clips": []}, indent=2))
    raise SystemExit(0)

# Export explicitly to both env vars & verify Lightricks/LTX-2.5 access in <5s BEFORE ComfyUI install
os.environ["HF_TOKEN"] = HF_TOKEN
os.environ["HUGGING_FACE_HUB_TOKEN"] = HF_TOKEN

_hf_auth_ok = False
try:
    from huggingface_hub import HfApi, login
    login(token=HF_TOKEN, add_to_git_credential=False)
    HfApi(token=HF_TOKEN).model_info("Lightricks/LTX-2.5")
    _hf_auth_ok = True
except ImportError:
    import urllib.request, urllib.error
    req = urllib.request.Request(
        "https://huggingface.co/api/models/Lightricks/LTX-2.5",
        headers={"Authorization": f"Bearer {HF_TOKEN}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            _hf_auth_ok = (resp.status == 200)
    except urllib.error.HTTPError as he:
        print(f"AUTH_FAST_FAIL=1 HTTP={he.code} (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
        (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": f"auth_fast_fail_http_{he.code}", "clips": []}, indent=2))
        raise SystemExit(0)
except Exception as auth_exc:
    emsg = str(auth_exc)
    if "401" in emsg or "403" in emsg or "gated" in emsg.lower():
        print("AUTH_FAST_FAIL=1 (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
        (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_gated", "clips": []}, indent=2))
        raise SystemExit(0)
    raise

if not _hf_auth_ok:
    print("AUTH_FAST_FAIL=1 (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_unknown", "clips": []}, indent=2))
    raise SystemExit(0)

print("HF_GATE_OK=1")
print("ENABLED_SHOTS=", [s["shotId"] for s in ENABLED_SHOTS])
subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv"], check=False)
subprocess.run(["df", "-h", "/tmp", "/kaggle/working"], check=False)
'''

CELL_2 = '''# Cell 2: Install Headless ComfyUI + ComfyUI-LTXVideo Strictly Inside /tmp/ltx2.5
COMFY_DIR = SCRATCH / "ComfyUI"
if not COMFY_DIR.exists():
    subprocess.run(["git", "clone", "--depth", "1", "https://github.com/comfyanonymous/ComfyUI.git", str(COMFY_DIR)], check=True)
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(COMFY_DIR / "requirements.txt")], check=True)

LTX_NODE_DIR = COMFY_DIR / "custom_nodes" / "ComfyUI-LTXVideo"
if not LTX_NODE_DIR.exists():
    subprocess.run(["git", "clone", "--depth", "1", "https://github.com/Lightricks/ComfyUI-LTXVideo.git", str(LTX_NODE_DIR)], check=True)
    req = LTX_NODE_DIR / "requirements.txt"
    if req.exists():
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req)], check=True)

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub", "requests", "soundfile", "imageio-ffmpeg"], check=True)
print("COMFYUI_SETUP_OK")
'''

CELL_3 = '''# Cell 3: Download LTX-2.5 Stack + 2x Latent Spatial Upscaler -> /tmp/ltx2.5 (Temporal OFF)
from huggingface_hub import HfApi, hf_hub_download, login

# Re-assert explicit HF login + token propagation before downloading any weights
os.environ["HF_TOKEN"] = HF_TOKEN
os.environ["HUGGING_FACE_HUB_TOKEN"] = HF_TOKEN
login(token=HF_TOKEN, add_to_git_credential=False)
api = HfApi(token=HF_TOKEN)

def smart_download(repos, matcher, dest_dir: Path, label: str, prefer_order=("int8", "nvfp4", "fp8", "bf16")) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    last_err = None
    for repo in repos:
        try:
            files = api.list_repo_files(repo, token=HF_TOKEN)
            hits = [f for f in files if matcher(f)]
            if not hits:
                continue
            def rank(fname: str):
                fl = fname.lower()
                for idx, tag in enumerate(prefer_order):
                    if tag in fl:
                        return (idx, len(fname))
                return (len(prefer_order), len(fname))
            hits.sort(key=rank)
            target = hits[0]
            print(f"FETCH {label}: {repo} :: {target}")
            lp = hf_hub_download(repo_id=repo, filename=target, local_dir=str(dest_dir), token=HF_TOKEN)
            final_p = dest_dir / Path(target).name
            if Path(lp).resolve() != final_p.resolve():
                shutil.move(lp, final_p)
            print(f"OK {label}: {final_p.name} ({final_p.stat().st_size / (1024**2):.1f} MB)")
            return final_p
        except Exception as exc:
            last_err = exc
            print(f"  WARN {label} on {repo}: {type(exc).__name__}: {exc}")
    raise RuntimeError(f"Failed downloading {label}: {last_err}")

DIFF_MODEL = smart_download(
    ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
    lambda f: f.endswith(".safetensors") and "ltx-2.5" in f.lower() and "distilled" in f.lower() and any(k in f.lower() for k in ("fp8", "int8", "nvfp4", "diffusion_model", "transformer")),
    MODELS_ROOT / "diffusion_models",
    "LTX25_22B_DISTILLED",
    prefer_order=("fp8", "int8", "nvfp4", "bf16"),
)

# Official ComfyUI Gemma 4 12B LTX-2.5 text encoder WITH embedded tokenizer_json!
TEXT_ENC = smart_download(
    ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
    lambda f: f.endswith(".safetensors") and "gemma" in f.lower() and ("ltx" in f.lower() or "proj" in f.lower()) and any(k in f.lower() for k in ("comfy", "with-proj", "int8", "fp8", "bf16")),
    MODELS_ROOT / "text_encoders",
    "GEMMA4_12B_LTX_ENCODER",
    prefer_order=("comfy-int8", "with-proj-ltx-2.5-comfy", "comfy", "with-proj", "int8", "fp8", "bf16"),
)

try:
    VIDEO_VAE = smart_download(
        ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
        lambda f: f.endswith(".safetensors") and "ltx-2.5" in f.lower() and "video-vae-conv" in f.lower(),
        MODELS_ROOT / "vae",
        "LTX25_VIDEO_VAE_CONV",
    )
except RuntimeError:
    VIDEO_VAE = smart_download(
        ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
        lambda f: f.endswith(".safetensors") and "ltx-2.5" in f.lower() and "video-vae" in f.lower(),
        MODELS_ROOT / "vae",
        "LTX25_VIDEO_VAE_BF16",
    )

AUDIO_VAE = smart_download(
    ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
    lambda f: f.endswith(".safetensors") and "ltx-2.5" in f.lower() and "audio-vae" in f.lower(),
    MODELS_ROOT / "vae",
    "LTX25_AUDIO_VAE",
)

# Mirror standalone audio VAE into checkpoints/ too for LTXVAudioVAELoader compatibility
CKPT_DIR = MODELS_ROOT / "checkpoints"
CKPT_DIR.mkdir(parents=True, exist_ok=True)
if not (CKPT_DIR / AUDIO_VAE.name).exists():
    os.symlink(AUDIO_VAE, CKPT_DIR / AUDIO_VAE.name)

SPATIAL_UP = smart_download(
    ["Lightricks/LTX-2.5", "DeepBeepMeep/LTX-2"],
    lambda f: f.endswith(".safetensors") and "latent-spatial-upscaler-x2" in f.lower(),
    MODELS_ROOT / "latent_upscale_models",
    "LTX25_SPATIAL_UPSCALER_X2",
)

COMFY_IN = COMFY_DIR / "input"
COMFY_IN.mkdir(parents=True, exist_ok=True)
for s in ENABLED_SHOTS:
    shutil.copy2(s["_kf_path"], COMFY_IN / s["_kf_path"].name)
    if "_wav_24" in s:
        shutil.copy2(s["_wav_24"], COMFY_IN / s["_wav_24"].name)

subprocess.run(["df", "-h", "/tmp"], check=False)
print("WEIGHTS_READY")
'''

CELL_4 = '''# Cell 4: Manifest-Driven 2-Stage Spatial Upscale Render Loop + All 3 Audio Modes + Metrics
import requests

comfy_log = open(SCRATCH / "comfyui.log", "w")
comfy_proc = subprocess.Popen(
    [sys.executable, "main.py", "--listen", "127.0.0.1", "--port", "8188", "--lowvram", "--preview-method", "none"],
    cwd=str(COMFY_DIR),
    stdout=comfy_log,
    stderr=subprocess.STDOUT,
)

BASE_URL = "http://127.0.0.1:8188"
for _ in range(90):
    try:
        if requests.get(f"{BASE_URL}/system_stats", timeout=2).status_code == 200:
            break
    except Exception:
        pass
    time.sleep(2)
else:
    raise RuntimeError("ComfyUI server failed to boot within 180s.")

obj_info = requests.get(f"{BASE_URL}/object_info", timeout=15).json()
has_audio_ref = all(k in obj_info for k in ("LTXVSetAudioRefTokens", "VAELoader", "LTXVAudioVAEEncode", "LoadAudio"))
has_av_sep = "LTXVSeparateAVLatent" in obj_info and "LTXVAudioVAEDecode" in obj_info and "VAELoader" in obj_info
has_spatial_up = all(k in obj_info for k in ("LTXVLatentUpsampler", "LatentUpscaleModelLoader"))
print("NODE_CHECK", {"has_audio_ref": has_audio_ref, "has_av_sep": has_av_sep, "has_spatial_up": has_spatial_up})

def parse_res(res_str: str):
    w, h = res_str.lower().split("x")
    wi, hi = int(w), int(h)
    assert wi % 32 == 0 and hi % 32 == 0, f"Resolution must be divisible by 32: {res_str}"
    return wi, hi

def get_peak_vram_mb() -> int:
    try:
        out = subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], text=True)
        return max(int(x.strip()) for x in out.strip().splitlines() if x.strip())
    except Exception:
        return 0

def build_workflow(shot, w1, h1):
    frames = int(shot.get("numFrames", 121))
    assert frames % 8 == 1, f"numFrames must satisfy % 8 == 1, got {frames}"
    mode = shot.get("audioMode", "ltx_native_sfx")
    seed = int(shot.get("seed", 42))

    wf = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": DIFF_MODEL.name, "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": TEXT_ENC.name, "type": "ltxv"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": VIDEO_VAE.name}},
        "4": {"class_type": "LoadImage", "inputs": {"image": shot["_kf_path"].name}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"text": shot["prompt"], "clip": ["2", 0]}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": shot.get("negativePrompt", "blurry, warped, watermark"), "clip": ["2", 0]}},
        "7": {"class_type": "LTXVImgToVideo", "inputs": {"positive": ["5", 0], "negative": ["6", 0], "vae": ["3", 0], "image": ["4", 0], "width": w1, "height": h1, "length": frames, "batch_size": 1, "strength": 0.92}},
        "8": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["7", 0], "negative": ["7", 1], "latent_image": ["7", 2], "seed": seed, "steps": 8, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
    }
    pos_ref, neg_ref = ["7", 0], ["7", 1]
    stage1_latent = ["8", 0]

    if mode == "voicedna_frozen_audio" and has_audio_ref and "_wav_24" in shot:
        wf["20"] = {"class_type": "VAELoader", "inputs": {"vae_name": AUDIO_VAE.name}}
        wf["21"] = {"class_type": "LoadAudio", "inputs": {"audio": shot["_wav_24"].name}}
        wf["22"] = {"class_type": "LTXVAudioVAEEncode", "inputs": {"audio": ["21", 0], "audio_vae": ["20", 0]}}
        wf["23"] = {"class_type": "LTXVSetAudioRefTokens", "inputs": {"positive": pos_ref, "negative": neg_ref, "audio_latent": ["22", 0]}}
        pos_ref, neg_ref = ["23", 0], ["23", 1]
        wf["8"]["inputs"]["positive"] = pos_ref
        wf["8"]["inputs"]["negative"] = neg_ref

    if has_spatial_up:
        wf["10"] = {"class_type": "LatentUpscaleModelLoader", "inputs": {"model_name": SPATIAL_UP.name}}
        wf["11"] = {"class_type": "LTXVLatentUpsampler", "inputs": {"samples": stage1_latent, "upscale_model": ["10", 0], "vae": ["3", 0]}}
        wf["12"] = {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": pos_ref, "negative": neg_ref, "latent_image": ["11", 0], "seed": seed + 1, "steps": 4, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 0.42}}
        final_latent = ["12", 0]
    else:
        final_latent = stage1_latent

    wf["13"] = {"class_type": "VAEDecode", "inputs": {"samples": final_latent, "vae": ["3", 0]}}
    # Decode genuine LTX-2.5 native audio stream when available
    if mode in ("ltx_native_dialogue", "ltx_native_sfx") and has_av_sep and "SaveAudio" in obj_info:
        wf["30"] = {"class_type": "LTXVSeparateAVLatent", "inputs": {"av_latent": final_latent}}
        wf["13"]["inputs"]["samples"] = ["30", 0]
        if "20" not in wf:
            wf["20"] = {"class_type": "VAELoader", "inputs": {"vae_name": AUDIO_VAE.name}}
        wf["31"] = {"class_type": "LTXVAudioVAEDecode", "inputs": {"samples": ["30", 1], "audio_vae": ["20", 0]}}
        wf["32"] = {"class_type": "SaveAudio", "inputs": {"audio": ["31", 0], "filename_prefix": f"{shot['shotId']}_audio"}}
    wf["14"] = {"class_type": "SaveAnimatedWEBP", "inputs": {"images": ["13", 0], "filename_prefix": shot["shotId"], "fps": float(shot.get("fps", 24)), "lossless": False, "quality": 92, "method": "default"}}
    return wf

def render_shot(shot, w1, h1):
    t0 = time.time()
    wf = build_workflow(shot, w1, h1)
    resp = requests.post(f"{BASE_URL}/prompt", json={"prompt": wf}, timeout=30).json()
    if "error" in resp or "prompt_id" not in resp:
        raise RuntimeError(f"Rejected {shot['shotId']}: {resp}")
    pid = resp["prompt_id"]
    while True:
        hist = requests.get(f"{BASE_URL}/history/{pid}", timeout=15).json()
        if pid in hist:
            st = hist[pid].get("status", {})
            if st.get("status_str") == "error":
                raise RuntimeError(f"Error {shot['shotId']}: {st}")
            break
        time.sleep(5)
    mins = (time.time() - t0) / 60.0
    hits = sorted((COMFY_DIR / "output").glob(f"{shot['shotId']}*"))
    if not hits:
        raise FileNotFoundError(f"Missing output for {shot['shotId']}")
    dst_mp4 = OUT_DIR / f"{shot['shotId']}.mp4"
    tmp_v = OUT_DIR / f"_{shot['shotId']}_v.mp4"
    fps = int(shot.get("fps", 24))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(hits[-1]), "-r", str(fps), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", str(tmp_v)], check=True)
    if shot.get("audioMode") == "voicedna_frozen_audio" and "_wav_48" in shot:
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp_v), "-i", str(shot["_wav_48"]), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", str(dst_mp4)], check=True)
        tmp_v.unlink(missing_ok=True)
    else:
        aud_hits = sorted((COMFY_DIR / "output").glob(f"{shot['shotId']}_audio*"))
        if aud_hits:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp_v), "-i", str(aud_hits[-1]), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", str(dst_mp4)], check=True)
            tmp_v.unlink(missing_ok=True)
        else:
            shutil.move(tmp_v, dst_mp4)
    return {"shotId": shot["shotId"], "audioMode": shot.get("audioMode"), "stage1Res": f"{w1}x{h1}", "stage2Res": f"{w1*2}x{h1*2}", "minutes": round(mins, 2), "peakVramMb": get_peak_vram_mb(), "sizeMb": round(dst_mp4.stat().st_size / (1024**2), 2)}

metrics = {"status": "ok", "clips": [], "errors": []}
for shot in ENABLED_SHOTS:
    w1, h1 = parse_res(shot.get("stage1Res", "544x960"))
    try:
        info = render_shot(shot, w1, h1)
    except Exception as e1:
        print(f"WARN {shot['shotId']} {w1}x{h1} failed ({e1}); retrying OOM fallback 448x800 -> 896x1600")
        try:
            info = render_shot(shot, 448, 800)
        except Exception as e2:
            metrics["errors"].append({"shotId": shot["shotId"], "error": str(e2)})
            continue
    metrics["clips"].append(info)
    print("CLIP_DONE", info)

comfy_proc.terminate()
comfy_log.close()

avg_m = sum(c["minutes"] for c in metrics["clips"]) / max(1, len(metrics["clips"]))
metrics["avgMinutesPer5sClip"] = round(avg_m, 2)
metrics["projectedClipsPer30hWeek"] = int((30 * 60) / max(0.5, avg_m)) if metrics["clips"] else 0
(OUT_DIR / "run_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
print("RUN_METRICS_WRITTEN", json.dumps(metrics, indent=2))
'''

nb = {
    "nbformat": 4,
    "nbformat_minor": 5,
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {"name": "python", "version": "3.10"},
    },
    "cells": [
        md("# Aura Hybrid LTX-2.5 Cloud Worker (Setup-Ready Template)\nManifest-driven Dual-T4 pipeline: `/tmp/ltx2.5` weights only, 2× Latent Spatial Upscaler ON (Temporal OFF), 3 audio modes (`ltx_native_sfx`, `ltx_native_dialogue`, `voicedna_frozen_audio`). Exits cleanly in `<5s` if zero shots are enabled."),
        code(CELL_1),
        code(CELL_2),
        code(CELL_3),
        code(CELL_4),
    ],
}

OUT_NB.write_text(json.dumps(nb, indent=2), encoding="utf-8")
print(f"NOTEBOOK_WRITTEN {OUT_NB.name} bytes={OUT_NB.stat().st_size}")
