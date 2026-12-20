#!/usr/bin/env python3
"""Cloudflare Workers AI Visual Generator (@cf/black-forest-labs/flux-1-schnell).

Loads CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN strictly from .env via python-dotenv.
Never echoes secrets. Exits cleanly with local setup instructions if keys are missing/placeholders.

Usage:
    venv\\Scripts\\python scripts/gen_visuals.py episodes/ep00_test
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv

PLACEHOLDERS = {
    "",
    "your_cloudflare_account_id_here",
    "your_workers_ai_token_here",
}

DEFAULT_NEGATIVE = (
    "no text, no captions, no speech bubbles, no watermark, "
    "no signature, no logo, vertical 9:16 composition"
)


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/gen_visuals.py <episode_dir>")
        sys.exit(1)

    root = Path(__file__).resolve().parent.parent
    load_dotenv(root / ".env")

    account_id = (os.getenv("CLOUDFLARE_ACCOUNT_ID") or "").strip()
    api_token = (os.getenv("CLOUDFLARE_API_TOKEN") or "").strip()

    if account_id in PLACEHOLDERS or api_token in PLACEHOLDERS:
        print(
            "[SKIP] Cloudflare credentials are not configured in .env yet.\n"
            "Open .env locally in your editor (never paste keys in chat) and set:\n"
            "  CLOUDFLARE_ACCOUNT_ID=<your_account_id>\n"
            "  CLOUDFLARE_API_TOKEN=<your_workers_ai_token>\n"
            "  REMOTION_TMP=./remotion-tmp\n"
            "Then re-run: venv\\Scripts\\python scripts/gen_visuals.py " + sys.argv[1]
        )
        sys.exit(0)

    ep_dir = Path(sys.argv[1]).resolve()
    ep_json = ep_dir / "episode.json"
    dna_json = ep_dir / "character_dna.json"
    if not ep_json.exists():
        print(f"[ERROR] Missing {ep_json}")
        sys.exit(1)

    episode = json.loads(ep_json.read_text(encoding="utf-8"))
    dna = json.loads(dna_json.read_text(encoding="utf-8")) if dna_json.exists() else {}
    style_prefix = dna.get(
        "stylePrefix",
        "dark Korean manhwa digital painting, obsidian shadows, antique gold and cyan rim lighting, vertical 9:16 composition",
    )
    negative_prompt = dna.get("negativePrompt", DEFAULT_NEGATIVE)

    ep_id = episode["id"]
    public_ep_dir = root / "public" / "episodes" / ep_id
    endpoint = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/@cf/black-forest-labs/flux-1-schnell"
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }

    steps = min(8, 6)  # locked to 6, strictly capped at max 8

    for idx, scene in enumerate(episode.get("scenes", [])):
        scene_id = scene["id"]
        rel_path = scene["imageFile"]
        out_path = ep_dir / rel_path
        out_path.parent.mkdir(parents=True, exist_ok=True)

        full_prompt = f"{style_prefix}, {scene['visualPrompt']}, {negative_prompt}"
        payload = {
            "prompt": full_prompt,
            "num_steps": steps,
            "seed": 1001 + idx * 37,
        }

        print(f"[IMG] Generating {scene_id} via flux-1-schnell (steps={steps})...")
        resp = requests.post(endpoint, headers=headers, json=payload, timeout=90)

        # Defensive handling: if sending seed returns HTTP 400, retry once without seed
        if resp.status_code == 400:
            print(f"[NOTICE] HTTP 400 with seed for {scene_id}; retrying without seed...")
            payload.pop("seed", None)
            resp = requests.post(endpoint, headers=headers, json=payload, timeout=90)

        if resp.status_code != 200:
            print(f"[ERROR] Cloudflare API returned HTTP {resp.status_code} for {scene_id}")
            sys.exit(1)

        data = resp.json()
        b64_img = (data.get("result") or {}).get("image")
        if not b64_img:
            print(f"[ERROR] No base64 image field returned for {scene_id}")
            sys.exit(1)

        img_bytes = base64.b64decode(b64_img)
        if len(img_bytes) == 0:
            print(f"[ERROR] Decoded image for {scene_id} is 0 bytes")
            sys.exit(1)

        out_path.write_bytes(img_bytes)
        pub_path = public_ep_dir / rel_path
        pub_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_path, pub_path)
        print(f"[IMG] Saved {out_path} ({len(img_bytes) // 1024} KB) and mirrored to public/")


if __name__ == "__main__":
    main()
