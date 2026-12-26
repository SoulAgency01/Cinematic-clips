#!/usr/bin/env python3
"""Optional local debpalash/VoiceStudio OpenAI-compatible TTS client hook.

Targets http://localhost:3900/v1/audio/speech with a strict 1.5s health check so
offline Windows workflows fall back cleanly in < 2s with zero stalls.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_BASE_URL = "http://localhost:3900"
DEFAULT_TIMEOUT_S = 1.5


def is_voicestudio_available(base_url: str = DEFAULT_BASE_URL, timeout_s: float = DEFAULT_TIMEOUT_S) -> bool:
    """Fast probe checking whether a local VoiceStudio server is listening."""
    root = base_url.rstrip("/")
    for endpoint in ("/health", "/v1/models", "/"):
        req = urllib.request.Request(f"{root}{endpoint}", method="GET")
        try:
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                if 200 <= resp.status < 500:
                    return True
        except (urllib.error.URLError, TimeoutError, OSError):
            continue
    return False


def synthesize_via_voicestudio(
    text: str,
    voice_dna: dict[str, Any],
    out_wav: Path,
    base_url: str = DEFAULT_BASE_URL,
    request_timeout_s: float = 45.0,
) -> bool:
    """Requests audio from local VoiceStudio /v1/audio/speech matching VoiceDNA.

    Returns True on success, False if unavailable or any HTTP error occurs.
    """
    if not is_voicestudio_available(base_url=base_url, timeout_s=DEFAULT_TIMEOUT_S):
        return False

    vs_cfg = voice_dna.get("voiceStudioLocal", {})
    payload = {
        "model": vs_cfg.get("model", "chatterbox"),
        "voice": vs_cfg.get("voice", voice_dna.get("characterId", "narrator")),
        "input": text,
        "speed": float(vs_cfg.get("speed", 1.0)),
        "response_format": "wav",
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/v1/audio/speech",
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=request_timeout_s) as resp:
            body = resp.read()
            if resp.status == 200 and len(body) >= 512:
                out_wav.parent.mkdir(parents=True, exist_ok=True)
                out_wav.write_bytes(body)
                return True
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return False
    return False
