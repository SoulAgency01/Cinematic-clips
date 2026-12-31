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
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "skipped_no_manifest", "clips": [], "errors": []}, indent=2))
    raise SystemExit(0)

MANIFEST = json.loads(manifest_hits[0].read_text(encoding="utf-8"))
BLOCKED_KEYFRAMES = {"16687.png", "16688.png"}

def find_input(name: str):
    if not name:
        return None
    hits = list(INPUT_ROOT.rglob(name))
    return hits[0] if hits else None

def resolve_voice_pair(wav_name: str):
    """Accept either 48kHz base ('foo.wav') or 24kHz mono ('foo_24k_mono.wav')."""
    if wav_name.endswith("_24k_mono.wav"):
        name_24 = wav_name
        name_48 = wav_name.replace("_24k_mono.wav", ".wav")
    else:
        name_48 = wav_name
        stem = wav_name[:-4] if wav_name.lower().endswith(".wav") else wav_name
        name_24 = f"{stem}_24k_mono.wav"
    wav_24 = find_input(name_24) or find_input(name_48)
    wav_48 = find_input(name_48) or wav_24
    return wav_24, wav_48

ENABLED_SHOTS = []
for s in MANIFEST.get("shots", []):
    if not s.get("enabled", False):
        continue
    kf_name = s.get("keyframeFile", "")
    if Path(kf_name).name in BLOCKED_KEYFRAMES:
        print(f"BLOCKED_DRIFTED_KEYFRAME {s.get('shotId')}: {kf_name} is hard-blocked!")
        continue
    kf = find_input(kf_name)
    if not kf:
        print(f"SKIP {s.get('shotId')}: keyframe missing ({kf_name})")
        continue
    s["_kf_path"] = kf
    if s.get("audioMode") == "voicedna_frozen_audio" and s.get("voiceWavFile"):
        wav_24, wav_48 = resolve_voice_pair(s["voiceWavFile"])
        if not wav_24 or not wav_48:
            print(f"SKIP {s.get('shotId')}: VoiceDNA WAV pair missing ({s['voiceWavFile']})")
            continue
        s["_wav_24"] = wav_24
        s["_wav_48"] = wav_48
    ENABLED_SHOTS.append(s)

if not ENABLED_SHOTS:
    print("EARLY_EXIT: 0 enabled shots with valid keyframes. Exiting in <5s to protect weekly GPU quota.")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "skipped_zero_enabled_shots", "clips": [], "errors": []}, indent=2))
    raise SystemExit(0)

HF_TOKEN = None
HF_TOKEN_SOURCE = "none"
try:
    from kaggle_secrets import UserSecretsClient
    raw_secret = UserSecretsClient().get_secret("HF_TOKEN")
    if raw_secret and raw_secret.strip():
        HF_TOKEN = raw_secret.strip()
        HF_TOKEN_SOURCE = "secret"
except Exception:
    pass
if not HF_TOKEN:
    raw_env = os.environ.get("HF_TOKEN") or os.environ.get("HUGGING_FACE_HUB_TOKEN")
    if raw_env and raw_env.strip():
        HF_TOKEN = raw_env.strip()
        HF_TOKEN_SOURCE = "env"
if not HF_TOKEN:
    tok_hits = list(INPUT_ROOT.rglob("hf_read_token.txt"))
    for tp in tok_hits:
        try:
            raw_ds = tp.read_text(encoding="utf-8", errors="ignore").strip()
            if raw_ds:
                HF_TOKEN = raw_ds
                HF_TOKEN_SOURCE = "dataset"
                break
        except Exception:
            pass

print("HF_TOKEN_PRESENT=", 1 if (HF_TOKEN and len(HF_TOKEN) > 8) else 0)
print("HF_TOKEN_SOURCE=", HF_TOKEN_SOURCE)
if not HF_TOKEN:
    print("AUTH_FAST_FAIL=1 (No HF_TOKEN found in Kaggle Secrets, env, or /kaggle/input/**/hf_read_token.txt)")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_missing_token", "clips": [], "errors": []}, indent=2))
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
        (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": f"auth_fast_fail_http_{he.code}", "clips": [], "errors": []}, indent=2))
        raise SystemExit(0)
except Exception as auth_exc:
    emsg = str(auth_exc)
    if "401" in emsg or "403" in emsg or "gated" in emsg.lower():
        print("AUTH_FAST_FAIL=1 (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
        (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_gated", "clips": [], "errors": []}, indent=2))
        raise SystemExit(0)
    raise

if not _hf_auth_ok:
    print("AUTH_FAST_FAIL=1 (Toggle HF_TOKEN ON in Kaggle UI -> Add-ons -> Secrets -> Save & Run All)")
    (OUT_DIR / "run_metrics.json").write_text(json.dumps({"status": "auth_fast_fail_unknown", "clips": [], "errors": []}, indent=2))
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

# Official ComfyUI Gemma 4 12B LTX-2.5 text encoder WITH embedded tokenizer_json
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

CELL_4 = '''# Cell 4: Self-Healing v2.1 AV Render Loop (ConcatAV + SaveImage PNG->FFmpeg + ComfyUI Watchdog + Checkpointing)
import requests

BASE_URL = "http://127.0.0.1:8188"
COMFY_LOG_PATH = SCRATCH / "comfyui.log"
comfy_proc = None
comfy_log = None

def read_comfy_log_tail(n=35) -> str:
    try:
        if COMFY_LOG_PATH.exists():
            lines = COMFY_LOG_PATH.read_text(encoding="utf-8", errors="replace").splitlines()
            return "\\n".join(lines[-n:])
    except Exception:
        pass
    return ""

def stop_comfyui():
    global comfy_proc, comfy_log
    if comfy_proc is not None:
        try:
            comfy_proc.terminate()
            comfy_proc.wait(timeout=10)
        except Exception:
            try:
                comfy_proc.kill()
            except Exception:
                pass
        comfy_proc = None
    if comfy_log is not None:
        try:
            comfy_log.close()
        except Exception:
            pass
        comfy_log = None

def start_comfyui(fresh_log: bool = False):
    global comfy_proc, comfy_log
    stop_comfyui()
    mode = "w" if fresh_log else "a"
    comfy_log = open(COMFY_LOG_PATH, mode, encoding="utf-8", errors="replace")
    comfy_log.write(f"\\n=== COMFYUI START {time.strftime('%Y-%m-%d %H:%M:%S')} ===\\n")
    comfy_log.flush()
    comfy_proc = subprocess.Popen(
        [sys.executable, "main.py", "--listen", "127.0.0.1", "--port", "8188", "--lowvram", "--preview-method", "none"],
        cwd=str(COMFY_DIR),
        stdout=comfy_log,
        stderr=subprocess.STDOUT,
    )
    for _ in range(90):
        try:
            if requests.get(f"{BASE_URL}/system_stats", timeout=2).status_code == 200:
                print("COMFYUI_ALIVE=1")
                return
        except Exception:
            pass
        time.sleep(2)
    raise RuntimeError(f"ComfyUI server failed to boot within 180s. Tail:\\n{read_comfy_log_tail(25)}")

def ensure_comfyui_alive():
    try:
        if requests.get(f"{BASE_URL}/system_stats", timeout=3).status_code == 200:
            return
    except Exception:
        pass
    print("COMFYUI_WATCHDOG_RESTART=1")
    start_comfyui(fresh_log=False)

def free_comfyui_memory():
    try:
        requests.post(f"{BASE_URL}/free", json={"unload_models": True, "free_memory": True}, timeout=10)
    except Exception:
        pass

start_comfyui(fresh_log=True)
obj_info = requests.get(f"{BASE_URL}/object_info", timeout=15).json()

def node_input_keys(node_name: str):
    spec = obj_info.get(node_name, {}).get("input", {})
    req = spec.get("required", {}) or {}
    opt = spec.get("optional", {}) or {}
    return {**req, **opt}

def write_metrics(metrics_obj):
    clips = metrics_obj.get("clips", [])
    done_clips = [c for c in clips if not c.get("skippedResume")]
    if done_clips:
        avg_m = sum(c["minutes"] for c in done_clips) / len(done_clips)
        metrics_obj["avgMinutesPerClip"] = round(avg_m, 2)
        metrics_obj["projectedClipsPer30hWeek"] = int((30 * 60) / max(0.5, avg_m))
    else:
        metrics_obj["avgMinutesPerClip"] = 0.0
        metrics_obj["projectedClipsPer30hWeek"] = 0
    (OUT_DIR / "run_metrics.json").write_text(json.dumps(metrics_obj, indent=2), encoding="utf-8")

# Fast-fail runtime /object_info node-schema verification (<10s BEFORE queuing any clip!)
REQUIRED_NODE_SCHEMAS = {
    "LTXVImgToVideo": ("positive", "negative", "vae", "image", "width", "height", "length", "batch_size", "strength"),
    "LTXVEmptyLatentAudio": ("frames_number", "frame_rate", "batch_size", "audio_vae"),
    "LTXVConcatAVLatent": ("video_latent", "audio_latent"),
    "LTXVSeparateAVLatent": ("av_latent",),
    "LTXVAudioVAEDecode": ("samples", "audio_vae"),
    "LTXVSetAudioRefTokens": ("positive", "negative", "audio_latent"),
    "LTXVAudioVAEEncode": ("audio", "audio_vae"),
    "LoadAudio": ("audio",),
    "VAELoader": ("vae_name",),
    "LTXVLatentUpsampler": ("samples", "upscale_model", "vae"),
    "LatentUpscaleModelLoader": ("model_name",),
    "SaveImage": ("images", "filename_prefix"),
    "SaveAudio": ("audio", "filename_prefix"),
}

schema_errors = []
for nname, req_keys in REQUIRED_NODE_SCHEMAS.items():
    if nname not in obj_info:
        schema_errors.append(f"MISSING_NODE {nname}")
        continue
    actual = node_input_keys(nname)
    missing_k = [k for k in req_keys if k not in actual]
    if missing_k:
        schema_errors.append(f"SCHEMA_MISMATCH {nname} missing={missing_k} actual_keys={sorted(actual.keys())}")

if schema_errors:
    print("NODE_SCHEMA_FAST_FAIL=1")
    for se in schema_errors:
        print(" ", se)
    write_metrics({"status": "node_schema_mismatch", "schemaErrors": schema_errors, "clips": [], "errors": []})
    stop_comfyui()
    raise RuntimeError(f"NODE_SCHEMA_MISMATCH: {schema_errors}")

def frame_rate_value(fps_int: int):
    fr_spec = node_input_keys("LTXVEmptyLatentAudio").get("frame_rate", [])
    if fr_spec and isinstance(fr_spec[0], str) and fr_spec[0].upper() == "FLOAT":
        return float(fps_int)
    return int(fps_int)

has_audio_ref = True
has_av_sep = True
has_spatial_up = True
print("NODE_SCHEMA_OK=1", {
    "has_audio_ref": has_audio_ref,
    "has_av_sep": has_av_sep,
    "has_spatial_up": has_spatial_up,
    "save_node": "SaveImage",
    "frame_rate_type": type(frame_rate_value(24)).__name__,
})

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

def is_cuda_oom(err_text: str) -> bool:
    el = (err_text or "").lower()
    return any(tok in el for tok in (
        "outofmemoryerror",
        "cuda out of memory",
        "cuda error: out of memory",
        "cublas_status_alloc_failed",
        "cudnn_status_alloc_failed",
        "allocation on device",
    ))

def classify_routing_hint(err_text: str) -> str:
    if is_cuda_oom(err_text):
        return "cuda_oom"
    el = (err_text or "").lower()
    if any(tok in el for tok in ("indexerror", "keyerror", "typeerror", "attributeerror", "schema", "ffmpeg", "exit status", "file not found", "missing output", "too few png", "no native audio", "rejected", "connection refused", "max retries exceeded", "server_crash")):
        return "code_bug"
    return "visual_rescue_flow_kling"

def probe_clip(mp4_path: Path, expected_dur: float, require_audio: bool = True):
    if not mp4_path.exists():
        return False, "missing_file", {}
    sz = mp4_path.stat().st_size
    if sz <= 50 * 1024:
        return False, f"file_too_small({sz}B)", {}
    pr = subprocess.run([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_streams", "-show_format", str(mp4_path),
    ], capture_output=True, text=True)
    if pr.returncode != 0:
        return False, f"ffprobe_failed({pr.stderr.strip()[:120]})", {}
    data = json.loads(pr.stdout or "{}")
    streams = data.get("streams", [])
    v_streams = [s for s in streams if s.get("codec_type") == "video"]
    a_streams = [s for s in streams if s.get("codec_type") == "audio"]
    if not v_streams or v_streams[0].get("codec_name") != "h264":
        return False, "missing_or_non_h264_video", {}
    if require_audio and not a_streams:
        return False, "missing_audio_stream", {}
    dur = float(data.get("format", {}).get("duration", 0.0) or 0.0)
    if abs(dur - expected_dur) > 0.4:
        return False, f"duration_mismatch(got={dur:.2f}s,exp={expected_dur:.2f}s)", {}
    meta = {
        "codec": v_streams[0].get("codec_name"),
        "width": v_streams[0].get("width"),
        "height": v_streams[0].get("height"),
        "durationSec": round(dur, 2),
        "audioCodec": a_streams[0].get("codec_name") if a_streams else None,
        "audioSampleRate": int(a_streams[0].get("sample_rate", 0)) if a_streams else 0,
    }
    return True, "ok", meta

def build_workflow(shot, w1, h1, png_prefix, aud_prefix):
    frames = int(shot.get("numFrames", 121))
    fps_int = int(shot.get("fps", 24))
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
        # Bug A Fix: always load Audio VAE, build empty matching audio latent, and concat into joint AV latent
        "20": {"class_type": "VAELoader", "inputs": {"vae_name": AUDIO_VAE.name}},
        "24": {"class_type": "LTXVEmptyLatentAudio", "inputs": {"frames_number": frames, "frame_rate": frame_rate_value(fps_int), "batch_size": 1, "audio_vae": ["20", 0]}},
        "25": {"class_type": "LTXVConcatAVLatent", "inputs": {"video_latent": ["7", 2], "audio_latent": ["24", 0]}},
    }
    pos_ref, neg_ref = ["7", 0], ["7", 1]

    if mode == "voicedna_frozen_audio" and has_audio_ref and "_wav_24" in shot:
        wf["21"] = {"class_type": "LoadAudio", "inputs": {"audio": shot["_wav_24"].name}}
        wf["22"] = {"class_type": "LTXVAudioVAEEncode", "inputs": {"audio": ["21", 0], "audio_vae": ["20", 0]}}
        wf["23"] = {"class_type": "LTXVSetAudioRefTokens", "inputs": {"positive": pos_ref, "negative": neg_ref, "audio_latent": ["22", 0]}}
        pos_ref, neg_ref = ["23", 0], ["23", 1]

    # Stage 1 joint AV sampling
    wf["8"] = {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": pos_ref, "negative": neg_ref, "latent_image": ["25", 0], "seed": seed, "steps": 8, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}}
    # Separate Stage 1 AV latent so LTXVLatentUpsampler ONLY receives the 5D video latent
    wf["26"] = {"class_type": "LTXVSeparateAVLatent", "inputs": {"av_latent": ["8", 0]}}

    if has_spatial_up:
        wf["10"] = {"class_type": "LatentUpscaleModelLoader", "inputs": {"model_name": SPATIAL_UP.name}}
        wf["11"] = {"class_type": "LTXVLatentUpsampler", "inputs": {"samples": ["26", 0], "upscale_model": ["10", 0], "vae": ["3", 0]}}
        wf["27"] = {"class_type": "LTXVConcatAVLatent", "inputs": {"video_latent": ["11", 0], "audio_latent": ["26", 1]}}
        wf["12"] = {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": pos_ref, "negative": neg_ref, "latent_image": ["27", 0], "seed": seed + 1, "steps": 4, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 0.42}}
        wf["30"] = {"class_type": "LTXVSeparateAVLatent", "inputs": {"av_latent": ["12", 0]}}
        final_vid, final_aud = ["30", 0], ["30", 1]
    else:
        final_vid, final_aud = ["26", 0], ["26", 1]

    # Bug B Fix: decode video to lossless PNG sequence via SaveImage (NEVER SaveAnimatedWEBP)
    wf["13"] = {"class_type": "VAEDecode", "inputs": {"samples": final_vid, "vae": ["3", 0]}}
    wf["14"] = {"class_type": "SaveImage", "inputs": {"images": ["13", 0], "filename_prefix": png_prefix}}
    wf["31"] = {"class_type": "LTXVAudioVAEDecode", "inputs": {"samples": final_aud, "audio_vae": ["20", 0]}}
    wf["32"] = {"class_type": "SaveAudio", "inputs": {"audio": ["31", 0], "filename_prefix": aud_prefix}}
    return wf

def cleanup_shot_tmp(png_hits, aud_hits, seq_dir: Path):
    for p in list(png_hits) + list(aud_hits):
        try:
            Path(p).unlink(missing_ok=True)
        except Exception:
            pass
    if seq_dir.exists():
        shutil.rmtree(seq_dir, ignore_errors=True)

def render_shot(shot, w1, h1):
    t0 = time.time()
    shot_id = shot["shotId"]
    num_frames = int(shot.get("numFrames", 121))
    fps = int(shot.get("fps", 24))
    expected_dur = num_frames / float(fps)
    png_prefix = f"{shot_id}_{w1}x{h1}_f"
    aud_prefix = f"{shot_id}_{w1}x{h1}_audio"
    seq_dir = SCRATCH / f"seq_{shot_id}_{w1}x{h1}"
    comfy_out = COMFY_DIR / "output"

    # Remove stale files sharing prefix (e.g. if re-run)
    for old in list(comfy_out.glob(f"{png_prefix}*.png")) + list(comfy_out.glob(f"{aud_prefix}*")):
        old.unlink(missing_ok=True)
    if seq_dir.exists():
        shutil.rmtree(seq_dir, ignore_errors=True)

    png_hits, aud_hits = [], []
    tmp_v = OUT_DIR / f"_{shot_id}_v.mp4"
    dst_mp4 = OUT_DIR / f"{shot_id}.mp4"
    try:
        wf = build_workflow(shot, w1, h1, png_prefix, aud_prefix)
        resp = requests.post(f"{BASE_URL}/prompt", json={"prompt": wf}, timeout=30).json()
        if "error" in resp or "prompt_id" not in resp:
            raise RuntimeError(f"Rejected {shot_id}: {resp}")
        pid = resp["prompt_id"]
        while True:
            hist = requests.get(f"{BASE_URL}/history/{pid}", timeout=15).json()
            if pid in hist:
                st = hist[pid].get("status", {})
                if st.get("status_str") == "error":
                    raise RuntimeError(f"Error {shot_id}: {st}")
                break
            time.sleep(5)
        mins = (time.time() - t0) / 60.0

        png_hits = sorted(comfy_out.glob(f"{png_prefix}*.png"))
        aud_hits = sorted(comfy_out.glob(f"{aud_prefix}*"))
        if len(png_hits) < num_frames:
            raise RuntimeError(f"Too few PNG frames for {shot_id}: got {len(png_hits)}, expected >= {num_frames}")

        # Symlink sequentially so FFmpeg never depends on ComfyUI padding or glob support
        seq_dir.mkdir(parents=True, exist_ok=True)
        for idx, p in enumerate(png_hits):
            os.symlink(p.resolve(), seq_dir / f"{idx:05d}.png")

        subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-framerate", str(fps),
            "-i", str(seq_dir / "%05d.png"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
            "-movflags", "+faststart",
            str(tmp_v),
        ], check=True)

        mode = shot.get("audioMode", "ltx_native_sfx")
        if mode == "voicedna_frozen_audio" and "_wav_48" in shot:
            if aud_hits:
                subprocess.run([
                    "ffmpeg", "-y", "-v", "error",
                    "-i", str(tmp_v), "-i", str(shot["_wav_48"]), "-i", str(aud_hits[-1]),
                    "-filter_complex", "[1:a]aresample=48000,aformat=channel_layouts=stereo[v];[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=-16dB[a];[v][a]amix=inputs=2:duration=first:normalize=0[out]",
                    "-map", "0:v:0", "-map", "[out]",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-movflags", "+faststart", "-shortest", str(dst_mp4),
                ], check=True)
            else:
                subprocess.run([
                    "ffmpeg", "-y", "-v", "error",
                    "-i", str(tmp_v), "-i", str(shot["_wav_48"]),
                    "-map", "0:v:0", "-map", "1:a:0",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-movflags", "+faststart", "-shortest", str(dst_mp4),
                ], check=True)
            tmp_v.unlink(missing_ok=True)
        else:
            if not aud_hits:
                raise RuntimeError(f"No native audio output generated for {shot_id} ({aud_prefix})")
            subprocess.run([
                "ffmpeg", "-y", "-v", "error",
                "-i", str(tmp_v), "-i", str(aud_hits[-1]),
                "-map", "0:v:0", "-map", "1:a:0",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                "-movflags", "+faststart", "-shortest", str(dst_mp4),
            ], check=True)
            tmp_v.unlink(missing_ok=True)

        ok_probe, probe_msg, probe_meta = probe_clip(dst_mp4, expected_dur, require_audio=True)
        if not ok_probe:
            raise RuntimeError(f"CLIP_PROBE_FAIL {shot_id}: {probe_msg}")
        print(f"CLIP_PROBE_OK=1 shotId={shot_id} dur={probe_meta['durationSec']}s res={probe_meta['width']}x{probe_meta['height']} audio={probe_meta['audioCodec']}@{probe_meta['audioSampleRate']}")
        return {
            "shotId": shot_id,
            "audioMode": mode,
            "stage1Res": f"{w1}x{h1}",
            "stage2Res": f"{w1*2}x{h1*2}",
            "numFrames": num_frames,
            "minutes": round(mins, 2),
            "peakVramMb": get_peak_vram_mb(),
            "sizeMb": round(dst_mp4.stat().st_size / (1024**2), 2),
            "probeOk": True,
            "probe": probe_meta,
            "ambienceDucked": bool(mode == "voicedna_frozen_audio" and aud_hits),
        }
    finally:
        tmp_v.unlink(missing_ok=True)
        cleanup_shot_tmp(png_hits, aud_hits, seq_dir)

def find_resume_clip(shot_id: str, expected_dur: float):
    candidates = [OUT_DIR / f"{shot_id}.mp4"] + list(INPUT_ROOT.rglob(f"{shot_id}.mp4"))
    for cand in candidates:
        if cand.exists():
            ok_p, _, meta_p = probe_clip(cand, expected_dur, require_audio=True)
            if ok_p:
                return cand, meta_p
    return None, {}

metrics = {"status": "running", "clips": [], "errors": []}
write_metrics(metrics)
clips_run_since_restart = 0

for shot in ENABLED_SHOTS:
    shot_id = shot["shotId"]
    num_frames_s = int(shot.get("numFrames", 121))
    expected_dur = num_frames_s / float(shot.get("fps", 24))
    if shot.get("skipIfExists", False) or MANIFEST.get("skipIfExists", False):
        existing_p, existing_meta = find_resume_clip(shot_id, expected_dur)
        if existing_p is not None:
            dst_p = OUT_DIR / f"{shot_id}.mp4"
            if existing_p.resolve() != dst_p.resolve():
                shutil.copy2(existing_p, dst_p)
            info = {
                "shotId": shot_id,
                "audioMode": shot.get("audioMode"),
                "skippedResume": True,
                "minutes": 0.0,
                "sizeMb": round(dst_p.stat().st_size / (1024**2), 2),
                "probeOk": True,
                "probe": existing_meta,
            }
            metrics["clips"].append(info)
            write_metrics(metrics)
            print("CLIP_RESUME_SKIP", info)
            continue

    # Proactively restart ComfyUI with spotless host RAM/VRAM before long (>=97f) clips
    if clips_run_since_restart > 0 and num_frames_s >= 97:
        print(f"PROACTIVE_COMFY_RESTART before {shot_id} ({num_frames_s}f)")
        start_comfyui(fresh_log=False)
        clips_run_since_restart = 0
    else:
        ensure_comfyui_alive()

    w1, h1 = parse_res(shot.get("stage1Res", "448x800"))
    try:
        info = render_shot(shot, w1, h1)
        metrics["clips"].append(info)
        write_metrics(metrics)
        clips_run_since_restart += 1
        free_comfyui_memory()
        print("CLIP_DONE", info)
    except Exception as e1:
        err1 = str(e1)
        crash_tail = read_comfy_log_tail(30)
        is_conn_drop = any(t in err1.lower() for t in ("connection refused", "max retries exceeded", "connection aborted", "remotedisconnected"))
        # Auto-heal ComfyUI process crash once cleanly
        if is_conn_drop:
            print(f"COMFY_CRASH_RETRY {shot_id}: restarting ComfyUI cleanly...")
            print("COMFY_LOG_TAIL:", crash_tail[-800:])
            try:
                start_comfyui(fresh_log=False)
                clips_run_since_restart = 0
                info = render_shot(shot, w1, h1)
                info["comfyRestarted"] = True
                metrics["clips"].append(info)
                write_metrics(metrics)
                clips_run_since_restart += 1
                free_comfyui_memory()
                print("CLIP_DONE_AFTER_RESTART", info)
                continue
            except Exception as er:
                err1 = f"{er} | comfyLogTail={read_comfy_log_tail(20)[-800:]}"
                crash_tail = read_comfy_log_tail(30)

        # Bug C Fix: strictly CUDA-OOM-only fallback (384x672 -> 768x1344)
        if is_cuda_oom(err1) and (w1, h1) != (384, 672):
            print(f"CUDA_OOM_FALLBACK {shot_id} {w1}x{h1} -> 384x672 -> 768x1344")
            try:
                ensure_comfyui_alive()
                info = render_shot(shot, 384, 672)
                info["oomFallback"] = True
                metrics["clips"].append(info)
                write_metrics(metrics)
                clips_run_since_restart += 1
                free_comfyui_memory()
                print("CLIP_DONE_OOM_FALLBACK", info)
            except Exception as e2:
                err2 = str(e2)
                metrics["errors"].append({
                    "shotId": shot_id,
                    "routingHint": classify_routing_hint(err2),
                    "oomFallbackAttempted": True,
                    "error": err2[:1500],
                    "comfyLogTail": read_comfy_log_tail(25)[-1200:],
                })
                write_metrics(metrics)
                print(f"CLIP_FAILED {shot_id} routingHint={classify_routing_hint(err2)}: {err2[:300]}")
        else:
            rh = classify_routing_hint(err1)
            metrics["errors"].append({
                "shotId": shot_id,
                "routingHint": rh,
                "oomFallbackAttempted": False,
                "error": err1[:1500],
                "comfyLogTail": crash_tail[-1200:],
            })
            write_metrics(metrics)
            print(f"CLIP_FAILED_NO_FALLBACK {shot_id} routingHint={rh}: {err1[:300]}")

stop_comfyui()

metrics["status"] = "ok" if not metrics["errors"] else ("partial_ok" if metrics["clips"] else "failed")
write_metrics(metrics)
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
        md("# Aura Hybrid LTX-2.5 Cloud Worker v2.0 (Self-Healing Dual-T4 Factory)\nFixes all 3 Version #5 bugs: `LTXVEmptyLatentAudio`+`LTXVConcatAVLatent` (+ `<10s` `/object_info` schema fast-fail), `SaveImage` lossless PNG sequence -> FFmpeg H.264 encode (zero animated WebP), and strict CUDA-OOM-only fallback (`448x800 -> 896x1600` default, `384x672 -> 768x1344` on OOM only). Includes per-clip `ffprobe` health check, incremental `run_metrics.json`, resume-skip, and `routingHint` classification."),
        code(CELL_1),
        code(CELL_2),
        code(CELL_3),
        code(CELL_4),
    ],
}

OUT_NB.write_text(json.dumps(nb, indent=2), encoding="utf-8")
print(f"NOTEBOOK_WRITTEN {OUT_NB.name} bytes={OUT_NB.stat().st_size}")
