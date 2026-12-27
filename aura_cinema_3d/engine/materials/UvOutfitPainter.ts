import * as THREE from 'three';

export type OutfitLapelStyle = 'trench_coat' | 'academy_blazer' | 'martial_robe' | 'street_jacket';
export type OutfitButtonStyle = 'gold_double_row' | 'silver_single' | 'none';
export type OutfitEmblemKind = 'atom_crest' | 'academy_shield' | 'sword_sigil' | 'none';

export interface OutfitUVSpec {
  baseHex: string;
  lapelStyle: OutfitLapelStyle;
  trimHex: string;
  buttonStyle: OutfitButtonStyle;
  chestEmblem: OutfitEmblemKind;
  collarHex?: string;
  cuffAccentHex?: string;
  clothSeamShading?: number;
}

const OUTFIT_TEX_CACHE = new Map<string, THREE.CanvasTexture>();

function makeKey(spec: OutfitUVSpec): string {
  return [
    spec.baseHex,
    spec.lapelStyle,
    spec.trimHex,
    spec.buttonStyle,
    spec.chestEmblem,
    spec.collarHex ?? '',
    spec.cuffAccentHex ?? '',
    (spec.clothSeamShading ?? 0.32).toFixed(2),
  ].join('|');
}

/**
 * Deterministic 1024x1024 2D UV Outfit Painter cached across all characters
 * so rendering 10+ unique Academy students allocates zero duplicate GPU textures.
 */
export function getOrCreateOutfitUVTexture(spec: OutfitUVSpec): THREE.CanvasTexture {
  const key = makeKey(spec);
  const cached = OUTFIT_TEX_CACHE.get(key);
  if (cached) return cached;

  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const seam = spec.clothSeamShading ?? 0.32;
  const collar = spec.collarHex ?? spec.trimHex;
  const cuff = spec.cuffAccentHex ?? spec.trimHex;

  // Base cloth fill + subtle vertical fold/seam shading gradient
  ctx.fillStyle = spec.baseHex;
  ctx.fillRect(0, 0, size, size);

  const vertShade = ctx.createLinearGradient(0, 0, 0, size);
  vertShade.addColorStop(0.0, `rgba(255,255,255,${(seam * 0.16).toFixed(3)})`);
  vertShade.addColorStop(0.55, 'rgba(0,0,0,0)');
  vertShade.addColorStop(1.0, `rgba(0,0,0,${(seam * 0.42).toFixed(3)})`);
  ctx.fillStyle = vertShade;
  ctx.fillRect(0, 0, size, size);

  // Fine woven cloth grain lines
  ctx.strokeStyle = `rgba(255,255,255,${(seam * 0.06).toFixed(3)})`;
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Side tailoring seam shadows
  const leftEdge = ctx.createLinearGradient(0, 0, 140, 0);
  leftEdge.addColorStop(0, `rgba(0,0,0,${(seam * 0.48).toFixed(3)})`);
  leftEdge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, 140, size);
  const rightEdge = ctx.createLinearGradient(size, 0, size - 140, 0);
  rightEdge.addColorStop(0, `rgba(0,0,0,${(seam * 0.48).toFixed(3)})`);
  rightEdge.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightEdge;
  ctx.fillRect(size - 140, 0, 140, size);

  // Inner dress shirt / collar V-neck zone
  ctx.fillStyle = collar;
  if (spec.lapelStyle === 'trench_coat' || spec.lapelStyle === 'academy_blazer') {
    ctx.beginPath();
    ctx.moveTo(310, 0);
    ctx.lineTo(512, 410);
    ctx.lineTo(714, 0);
    ctx.closePath();
    ctx.fill();

    // Inner white shirt triangle + tie/cravat accent
    ctx.fillStyle = '#f2f0eb';
    ctx.beginPath();
    ctx.moveTo(380, 0);
    ctx.lineTo(512, 340);
    ctx.lineTo(644, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = spec.trimHex;
    ctx.beginPath();
    ctx.moveTo(480, 0);
    ctx.lineTo(544, 0);
    ctx.lineTo(526, 286);
    ctx.lineTo(512, 316);
    ctx.lineTo(498, 286);
    ctx.closePath();
    ctx.fill();

    // Crisp notched lapels with bright gold/trim edge piping
    ctx.strokeStyle = spec.trimHex;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(310, 0);
    ctx.lineTo(240, 210);
    ctx.lineTo(310, 248);
    ctx.lineTo(512, 445);
    ctx.lineTo(714, 248);
    ctx.lineTo(784, 210);
    ctx.lineTo(714, 0);
    ctx.stroke();

    // Center coat split seam + pocket flaps
    ctx.strokeStyle = 'rgba(0,0,0,0.52)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(512, 420);
    ctx.lineTo(512, size);
    ctx.stroke();

    ctx.strokeStyle = spec.trimHex;
    ctx.lineWidth = 12;
    ctx.strokeRect(148, 690, 215, 22);
    ctx.strokeRect(661, 690, 215, 22);
  } else if (spec.lapelStyle === 'martial_robe') {
    // Diagonal wrap kimono-style martial lapel
    ctx.strokeStyle = spec.trimHex;
    ctx.lineWidth = 48;
    ctx.beginPath();
    ctx.moveTo(290, 0);
    ctx.lineTo(680, 620);
    ctx.moveTo(734, 0);
    ctx.lineTo(485, 360);
    ctx.stroke();
    // Waist sash band
    ctx.fillStyle = spec.trimHex;
    ctx.fillRect(0, 725, size, 125);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 725, size, 125);
  } else {
    // Street jacket vertical zipper & angled collar
    ctx.fillStyle = collar;
    ctx.fillRect(0, 0, size, 88);
    ctx.strokeStyle = spec.trimHex;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(512, 0);
    ctx.lineTo(512, size);
    ctx.stroke();
    ctx.fillStyle = '#d4dbe6';
    for (let y = 120; y < size; y += 36) {
      ctx.fillRect(504, y, 16, 12);
    }
  }

  // Waist belt / bottom cuff trim
  if (spec.lapelStyle === 'trench_coat') {
    ctx.fillStyle = '#1b1a20';
    ctx.fillRect(0, 760, size, 72);
    ctx.strokeStyle = spec.trimHex;
    ctx.lineWidth = 14;
    ctx.strokeRect(442, 748, 140, 96);
  }
  ctx.fillStyle = cuff;
  ctx.fillRect(0, size - 46, size, 46);

  // Coat buttons
  if (spec.buttonStyle === 'gold_double_row') {
    const drawBtn = (bx: number, by: number) => {
      ctx.fillStyle = '#f2cc5a';
      ctx.beginPath(); ctx.arc(bx, by, 24, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6b4e16';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#fff5c2';
      ctx.beginPath(); ctx.arc(bx - 7, by - 7, 7, 0, Math.PI * 2); ctx.fill();
    };
    for (const by of [475, 585, 695]) {
      drawBtn(396, by);
      drawBtn(628, by);
    }
  } else if (spec.buttonStyle === 'silver_single') {
    for (const by of [465, 575, 685, 795]) {
      ctx.fillStyle = '#dfe6f0';
      ctx.beginPath(); ctx.arc(512, by, 20, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4f5866';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }

  // Chest emblems (atom crest, academy shield, sword sigil)
  if (spec.chestEmblem !== 'none') {
    ctx.save();
    ctx.translate(290, 415);
    if (spec.chestEmblem === 'atom_crest') {
      ctx.strokeStyle = spec.trimHex;
      ctx.lineWidth = 10;
      for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath(); ctx.ellipse(0, 0, 74, 26, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#aef4ff';
      ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    } else if (spec.chestEmblem === 'academy_shield') {
      ctx.fillStyle = spec.trimHex;
      ctx.beginPath();
      ctx.moveTo(0, -64); ctx.lineTo(54, -44); ctx.lineTo(44, 26); ctx.lineTo(0, 70); ctx.lineTo(-44, 26); ctx.lineTo(-54, -44);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff5cf';
      ctx.lineWidth = 8;
      ctx.stroke();
    } else if (spec.chestEmblem === 'sword_sigil') {
      ctx.strokeStyle = spec.trimHex;
      ctx.lineWidth = 16;
      ctx.beginPath(); ctx.moveTo(0, -66); ctx.lineTo(0, 62); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-40, 22); ctx.lineTo(40, 22); ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  OUTFIT_TEX_CACHE.set(key, tex);
  return tex;
}

export function disposeOutfitUVCache(): void {
  OUTFIT_TEX_CACHE.forEach((tex) => tex.dispose());
  OUTFIT_TEX_CACHE.clear();
}
