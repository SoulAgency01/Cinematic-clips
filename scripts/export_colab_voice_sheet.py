#!/usr/bin/env python3
"""Zero-RAM Expressive Voice-Acting Bridge Exporter (Phase 10.4).

Reads any episode.json (Aura Engine OR legacy Vault 45 format) and exports:
  <episode_dir>/colab_voice_lines.json
containing each line's id, speaker, cleaned text, and acting direction tags
([deadpan], [gasp_tremble], [smug_laugh], [booming_echo]) for Google Colab's
free T4 GPU Chatterbox TTS notebook (colab/peak_voiceover_studio.ipynb).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

TAG_STRIP = re.compile(r"\[/?(?:UPPER|gold|cyan|crimson)\]", re.IGNORECASE)

DEFAULT_ACTING = {
    "hero_white": "[deadpan]",
    "sidekick_black": "[deadpan]",
    "giant_titan": "[booming_echo]",
    "giant_villain": "[booming_echo]",
    "kael": "[deadpan]",
    "prisoner": "[booming_echo]",
}


def extract_lines(ep: dict) -> list[dict]:
    out: list[dict] = []
    char_map = {c["id"]: c for c in ep.get("characters", [])}

    # Aura Engine flat dialogue[] format
    for d in ep.get("dialogue", []):
        cid = d["characterId"]
        c = char_map.get(cid, {})
        clean_text = re.sub(r"\s+", " ", TAG_STRIP.sub("", d["text"])).strip()
        out.append({
            "id": d["id"],
            "speaker": d.get("speaker") or c.get("name") or cid,
            "characterId": cid,
            "text": clean_text,
            "actingTag": d.get("actingTag") or DEFAULT_ACTING.get(cid, "[deadpan]"),
            "startSec": float(d.get("startSec", 0.0)),
        })

    # Legacy Vault 45 scene.dialogue[] format
    for sc in ep.get("scenes", []):
        sc_start = float(sc.get("startSec", 0.0))
        for d in sc.get("dialogue", []):
            cid = d["characterId"]
            c = char_map.get(cid, {})
            clean_text = re.sub(r"\s+", " ", TAG_STRIP.sub("", d["text"])).strip()
            out.append({
                "id": d["id"],
                "speaker": c.get("name") or cid,
                "characterId": cid,
                "text": clean_text,
                "actingTag": d.get("actingTag") or DEFAULT_ACTING.get(cid, "[deadpan]"),
                "startSec": round(sc_start + float(d.get("startOffsetSec", 0.0)), 3),
            })

    return out


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python scripts/export_colab_voice_sheet.py <episode_dir>")
        sys.exit(1)

    ep_dir = Path(sys.argv[1]).resolve()
    ep_json = ep_dir / "episode.json"
    if not ep_json.exists():
        raise FileNotFoundError(f"Missing {ep_json}")

    ep = json.loads(ep_json.read_text(encoding="utf-8"))
    lines = extract_lines(ep)
    sheet = {
        "episodeId": ep["id"],
        "title": ep.get("title", ep["id"]),
        "engine": "aura" if "shots" in ep else "vault45",
        "supportedActingTags": ["[deadpan]", "[gasp_tremble]", "[smug_laugh]", "[booming_echo]"],
        "lines": lines,
    }
    out_path = ep_dir / "colab_voice_lines.json"
    out_path.write_text(json.dumps(sheet, indent=2) + "\n", encoding="utf-8")
    print(f"[COLAB BRIDGE] Exported {len(lines)} acting lines -> {out_path}")


if __name__ == "__main__":
    main()
