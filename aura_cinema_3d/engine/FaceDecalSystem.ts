import * as THREE from 'three';
import {CharacterDNA} from './types/characterDNA';
import {CombatExpressionId} from '../combat/types';

export type ActorId = 'renn' | 'pip' | 'king' | string;
export type FaceExpressionV4 =
  | 'screaming_rage'
  | 'gritting_strain'
  | 'eye_flare_awakening'
  | 'shocked_counter'
  | 'cold_smirk_rival';

export type EyeMode =
  | 'neutral'
  | 'half_lidded'
  | 'wide_nervous'
  | 'angry_glow'
  | 'blink'
  | 'focused_glare'
  | 'hit_shock'
  | 'one_eye_wink'
  | 'smug_closed_eyes'
  | 'shy_softened_eyes'
  | 'stunned_jaw_drop'
  | 'suspicious_squint'
  | 'eye_flare_awakening'
  | 'shocked_counter';
export type BrowMode =
  | 'neutral'
  | 'raised'
  | 'skeptical'
  | 'furrowed'
  | 'worried'
  | 'intense_snarl';
export type MouthCue =
  | 'X'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'smirk_half'
  | 'battle_snarl'
  | 'grit_teeth'
  | 'hit_shock'
  | 'stunned_jaw_drop'
  | 'smug_smile'
  | 'screaming_rage'
  | 'gritting_strain';

/**
 * Resolves declarative FaceDecalSystem v4 high-intensity cinema combat expressions
 * while preserving every v1-v3 face expression untouched.
 */
export function resolveFaceExpressionV4(expr: FaceExpressionV4): {
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
} {
  switch (expr) {
    case 'screaming_rage':
      return {eye: 'focused_glare', brow: 'intense_snarl', mouth: 'screaming_rage'};
    case 'gritting_strain':
      return {eye: 'focused_glare', brow: 'intense_snarl', mouth: 'gritting_strain'};
    case 'eye_flare_awakening':
      return {eye: 'eye_flare_awakening', brow: 'furrowed', mouth: 'A'};
    case 'shocked_counter':
      return {eye: 'shocked_counter', brow: 'raised', mouth: 'hit_shock'};
    case 'cold_smirk_rival':
      return {eye: 'half_lidded', brow: 'skeptical', mouth: 'smirk_half'};
  }
}

/**
 * Maps declarative CombatExpressionId into FaceDecalSystem v2 + combat modes.
 */
export function resolveCombatFace(expression: CombatExpressionId): {
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
} {
  switch (expression) {
    case 'battle_snarl':
      return {eye: 'focused_glare', brow: 'intense_snarl', mouth: 'battle_snarl'};
    case 'grit_teeth':
      return {eye: 'focused_glare', brow: 'intense_snarl', mouth: 'grit_teeth'};
    case 'hit_shock':
      return {eye: 'hit_shock', brow: 'raised', mouth: 'hit_shock'};
    case 'focused_glare':
      return {eye: 'focused_glare', brow: 'furrowed', mouth: 'A'};
    case 'smirk_half':
      return {eye: 'half_lidded', brow: 'skeptical', mouth: 'smirk_half'};
    case 'neutral':
    default:
      return {eye: 'half_lidded', brow: 'neutral', mouth: 'X'};
  }
}

export interface MouthCueEntry {
  start: number;
  end: number;
  value: string;
}

export interface LipsyncData {
  metadata?: {
    soundFile?: string;
    duration?: number;
    engine?: string;
  };
  mouthCues: MouthCueEntry[];
}

export function getMouthCueAtTime(data: LipsyncData | undefined, localTimeSec: number): MouthCue {
  if (!data || !data.mouthCues || localTimeSec < 0) return 'X';
  for (const cue of data.mouthCues) {
    if (localTimeSec >= cue.start && localTimeSec <= cue.end) {
      const v = cue.value.toUpperCase();
      if (
        v === 'A' ||
        v === 'B' ||
        v === 'C' ||
        v === 'D' ||
        v === 'E' ||
        v === 'F' ||
        v === 'G' ||
        v === 'H' ||
        v === 'X'
      ) {
        return v as MouthCue;
      }
      return 'X';
    }
  }
  return 'X';
}

/**
 * Computes mouth-corner local offset (in head-group units) so Renn's 3D wheat straw
 * remains physically locked into his lip corner on every Rhubarb cue & smirk.
 */
export function getWheatStrawAnchor(mouth: MouthCue): {
  offset: [number, number, number];
  rotZ: number;
} {
  switch (mouth) {
    case 'smirk_half':
    case 'smug_smile':
      return {offset: [0.062, -0.106, 0.332], rotZ: -0.38};
    case 'battle_snarl':
      return {offset: [0.064, -0.114, 0.332], rotZ: -0.44};
    case 'grit_teeth':
      return {offset: [0.060, -0.120, 0.332], rotZ: -0.50};
    case 'hit_shock':
    case 'stunned_jaw_drop':
      return {offset: [0.058, -0.148, 0.332], rotZ: -0.80};
    case 'D':
    case 'H':
      return {offset: [0.056, -0.138, 0.332], rotZ: -0.70};
    case 'C':
    case 'B':
      return {offset: [0.056, -0.130, 0.332], rotZ: -0.64};
    case 'E':
    case 'F':
      return {offset: [0.044, -0.128, 0.332], rotZ: -0.60};
    case 'A':
    case 'G':
      return {offset: [0.055, -0.125, 0.332], rotZ: -0.56};
    case 'X':
    default:
      return {offset: [0.055, -0.126, 0.332], rotZ: -0.54};
  }
}

/**
 * Deterministic eye micro-saccades + glances so characters feel sentient.
 */
export function computeEyeGaze(
  actorId: string,
  beatId: string,
  localFrame: number,
): [number, number] {
  const microX = Math.sin(localFrame * 0.13 + actorId.length) * 0.08;
  const microY = Math.cos(localFrame * 0.09) * 0.05;

  if (beatId === 'beat_01_nudge' && actorId === 'pip') {
    // Nervous glances toward Renn (left) then briefly forward
    return [localFrame < 24 ? -0.45 + microX : -0.15 + microX, -0.05 + microY];
  }
  if (beatId === 'beat_05_pip_banter' && actorId === 'pip') {
    // Conversational glance toward Renn off-camera left, sharpening nervously post-dialogue!
    if (localFrame >= 76) return [-0.55 + microX * 0.4, 0.08 + microY];
    return [-0.26 + Math.sin(localFrame * 0.07) * 0.16, 0.04 + microY];
  }
  if (beatId === 'beat_06_smirk_end' && actorId === 'renn') {
    // Subtle glance off-axis then snap dead-on lens right before "And?"
    if (localFrame < 14) return [0.32, 0.05];
    return [microX * 0.35, -0.02];
  }
  return [microX, microY];
}

/**
 * Renders crisp 1024x1024 Cinema-2D stylized face decals driven directly by CharacterDNA.
 */
export function drawFaceToCanvasV2(
  ctx: CanvasRenderingContext2D,
  dna: CharacterDNA,
  eye: EyeMode,
  brow: BrowMode,
  mouth: MouthCue,
  gaze: [number, number],
): void {
  const S = 1024;
  ctx.clearRect(0, 0, S, S);

  const [gx, gy] = gaze;

  // --- Soft Nose-Bridge & Cheek Warmth ---
  if (dna.faceStyle !== 'stern_glow') {
    ctx.save();
    const shyBoost = eye === 'shy_softened_eyes' || eye === 'smug_closed_eyes';
    const blushCol =
      dna.faceStyle === 'vinyl_friendly'
        ? shyBoost
          ? 'rgba(215, 86, 62, 0.34)'
          : 'rgba(135, 58, 32, 0.16)'
        : shyBoost
          ? 'rgba(235, 118, 102, 0.30)'
          : 'rgba(218, 122, 98, 0.16)';
    for (const bx of [268, 756]) {
      const g = ctx.createRadialGradient(bx, 584, 10, bx, 584, shyBoost ? 132 : 118);
      g.addColorStop(0, blushCol);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(bx - 135, 458, 270, 250);
    }
    // Very faint stylized under-nose contour shadow (keeps clean Roblox/anime nose-free silhouette)
    const noseG = ctx.createRadialGradient(512, 598, 6, 512, 598, 60);
    noseG.addColorStop(0, 'rgba(65, 30, 18, 0.08)');
    noseG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = noseG;
    ctx.fillRect(440, 540, 144, 120);
    ctx.restore();
  }

  // --- Pip's Soft Feathered Organic Flour Dusting (zero hard white oval dot!) ---
  if (dna.accessories.flourDust) {
    ctx.save();
    // Soft feathered base puff
    const dustPatches: Array<[number, number, number, number, number]> = [
      [252, 622, 96, 62, 0.28],
      [212, 646, 58, 42, 0.22],
      [294, 608, 48, 30, 0.18],
      [246, 668, 62, 28, 0.14],
    ];
    for (const [cx, cy, rx, ry, alpha] of dustPatches) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.32);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
      grad.addColorStop(0, `rgba(252, 249, 243, ${alpha})`);
      grad.addColorStop(0.55, `rgba(248, 244, 236, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(248, 244, 236, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Fine organic dusted micro-specks
    for (let i = 0; i < 42; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = ((i * 37) % 100) / 100;
      const sx = 248 + Math.cos(ang) * rad * 88;
      const sy = 626 + Math.sin(ang) * rad * 64;
      const sr = 2.0 + (i % 5) * 1.4;
      const op = (1 - rad * 0.72) * (0.28 + (i % 3) * 0.16);
      ctx.fillStyle = `rgba(255, 252, 247, ${op.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr * 1.25, sr * 0.85, i * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // --- EYES ---
  const eyeY = dna.faceStyle === 'stern_glow' ? 468 : 458;
  const leftX = 352;
  const rightX = 672;

  const drawSingleEye = (cx: number, isRight: boolean) => {
    ctx.save();

    if (dna.faceStyle === 'stern_glow') {
      if (eye === 'blink' || eye === 'smug_closed_eyes' || (eye === 'one_eye_wink' && isRight)) {
        ctx.strokeStyle = '#1c120d';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (eye === 'smug_closed_eyes' || eye === 'one_eye_wink') {
          ctx.moveTo(cx - 84, eyeY + 20);
          ctx.quadraticCurveTo(cx, eyeY - 18, cx + 84, eyeY + 20);
        } else {
          ctx.moveTo(cx - 86, eyeY + 14);
          ctx.lineTo(cx + 86, eyeY + 14);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Recessed dark orbital socket shading
      const sock = ctx.createRadialGradient(cx, eyeY, 20, cx, eyeY, 130);
      sock.addColorStop(0, 'rgba(35, 18, 12, 0.55)');
      sock.addColorStop(1, 'rgba(35, 18, 12, 0)');
      ctx.fillStyle = sock;
      ctx.fillRect(cx - 135, eyeY - 90, 270, 180);

      // Fierce glowing amber trapezoidal eye
      const isGlare = eye === 'focused_glare' || eye === 'suspicious_squint';
      const isShock = eye === 'hit_shock' || eye === 'stunned_jaw_drop';
      const outerRaise = isGlare ? -34 : isShock ? -42 : -26;
      const innerDip = isGlare ? 20 : isShock ? -20 : 8;
      const botDrop = isGlare ? 26 : isShock ? 72 : 42;
      const buildEyePath = () => {
        ctx.beginPath();
        ctx.moveTo(cx - (isRight ? 78 : 92), eyeY + (isRight ? innerDip : outerRaise));
        ctx.lineTo(cx + (isRight ? 92 : 78), eyeY + (isRight ? outerRaise : innerDip));
        ctx.lineTo(cx + 76, eyeY + botDrop);
        ctx.lineTo(cx - 76, eyeY + botDrop);
        ctx.closePath();
      };

      ctx.shadowColor = dna.palette.eyePrimary;
      ctx.shadowBlur = isGlare ? 68 : 52;
      buildEyePath();
      ctx.fillStyle = dna.palette.eyePrimary;
      ctx.fill();

      // White-hot inner core gradient
      ctx.shadowBlur = isGlare ? 28 : 18;
      const coreG = ctx.createRadialGradient(cx + gx * 12, eyeY + 12 + gy * 8, 6, cx, eyeY + 12, 68);
      coreG.addColorStop(0, '#ffffff');
      coreG.addColorStop(0.45, dna.palette.eyeSecondary);
      coreG.addColorStop(1, dna.palette.eyePrimary);
      buildEyePath();
      ctx.fillStyle = coreG;
      ctx.fill();

      if (isShock) {
        // Shrunk startled pupil ring inside blazing socket
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#140907';
        ctx.beginPath();
        ctx.arc(cx + gx * 8, eyeY + 16 + gy * 6, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + gx * 8 - 5, eyeY + 11 + gy * 6, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (isGlare) {
        // Razor-sharp horizontal glint slash
        ctx.shadowBlur = 12;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(cx - 64, eyeY + 14);
        ctx.lineTo(cx + 64, eyeY + 6);
        ctx.stroke();
      }

      // Crisp heavy carved bezel outline
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#24150f';
      ctx.lineWidth = 14;
      ctx.lineJoin = 'round';
      buildEyePath();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (eye === 'blink') {
      ctx.strokeStyle = '#1d1411';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 76, eyeY + 14);
      ctx.quadraticCurveTo(cx, eyeY + 34, cx + 76, eyeY + 14);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Playful upward closed smile arc (^ ^) for smug_closed_eyes or right-eye wink
    if (eye === 'smug_closed_eyes' || (eye === 'one_eye_wink' && isRight)) {
      ctx.strokeStyle = '#1a110e';
      ctx.lineWidth = 19;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 78, eyeY + 18);
      ctx.quadraticCurveTo(cx, eyeY - 26, cx + 78, eyeY + 18);
      ctx.stroke();
      if (eye === 'one_eye_wink') {
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(cx + 80, eyeY + 10);
        ctx.quadraticCurveTo(cx + 96, eyeY + 2, cx + 102, eyeY - 12);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (dna.faceStyle === 'vinyl_friendly') {
      // Pip: expressive dark vinyl eyes with deep iris warmth + dual specular catchlights
      const ox = gx * 18;
      const oy = gy * 12;

      if (eye === 'shocked_counter') {
        // Pinpoint contracted anime pupils + sweat drop on cheek
        const buildSc = () => {
          ctx.beginPath();
          ctx.ellipse(cx, eyeY + 8, 92, 74, 0, 0, Math.PI * 2);
        };
        buildSc();
        ctx.fillStyle = '#faf8f2';
        ctx.fill();
        ctx.save();
        buildSc();
        ctx.clip();
        const ix = cx + gx * 8;
        const iy = eyeY + 12 + gy * 6;
        ctx.strokeStyle = dna.palette.eyePrimary;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(ix, iy, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#0c0d12';
        ctx.beginPath();
        ctx.arc(ix, iy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ix - 5, iy - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#141012';
        ctx.lineWidth = 15;
        buildSc();
        ctx.stroke();
        if (isRight) {
          // Crisp anime cheek sweat drop
          ctx.fillStyle = '#8ad8ff';
          ctx.strokeStyle = '#20557a';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx + 124, eyeY - 36);
          ctx.quadraticCurveTo(cx + 150, eyeY + 12, cx + 124, eyeY + 26);
          ctx.quadraticCurveTo(cx + 98, eyeY + 12, cx + 124, eyeY - 36);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      if (eye === 'eye_flare_awakening') {
        // Razor-narrow predatory eyes emitting horizontal glowing anime flare streaks
        const outerY = eyeY - 6;
        const innerY = eyeY + 12;
        const buildFl = () => {
          ctx.beginPath();
          ctx.moveTo(cx - (isRight ? 88 : 108), isRight ? innerY : outerY);
          ctx.quadraticCurveTo(cx, eyeY - 8, cx + (isRight ? 108 : 88), isRight ? outerY : innerY);
          ctx.quadraticCurveTo(cx + 76, eyeY + 26, cx, eyeY + 28);
          ctx.quadraticCurveTo(cx - 76, eyeY + 26, cx - (isRight ? 88 : 108), isRight ? innerY : outerY);
          ctx.closePath();
        };
        buildFl();
        ctx.fillStyle = '#120f18';
        ctx.fill();
        // Horizontal glowing anime streak beaming across eye
        const flareG = ctx.createLinearGradient(cx - 175, eyeY + 8, cx + 175, eyeY + 8);
        flareG.addColorStop(0.0, 'rgba(255,255,255,0)');
        flareG.addColorStop(0.32, dna.palette.eyePrimary);
        flareG.addColorStop(0.50, '#ffffff');
        flareG.addColorStop(0.68, dna.palette.eyePrimary);
        flareG.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = flareG;
        ctx.fillRect(cx - 175, eyeY + 1, 350, 14);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx + gx * 12, eyeY + 8, 22, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#09090d';
        ctx.lineWidth = 14;
        buildFl();
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eye === 'hit_shock' || eye === 'stunned_jaw_drop') {
        // Wide anime shock sclera + shrunk trembling pinpoint pupil
        ctx.fillStyle = '#f8f5f0';
        ctx.strokeStyle = '#150d0a';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.ellipse(cx + ox * 0.4, eyeY + oy * 0.4, 74, eye === 'stunned_jaw_drop' ? 86 : 82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#120b09';
        ctx.beginPath();
        ctx.arc(cx + ox, eyeY + oy, eye === 'stunned_jaw_drop' ? 12 : 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + ox - 6, eyeY + oy - 6, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      if (eye === 'suspicious_squint') {
        ctx.fillStyle = '#f5f0ea';
        ctx.strokeStyle = '#150d0a';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.roundRect(cx - 70, eyeY - 12, 140, 34, 16);
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = dna.palette.eyePrimary;
        ctx.beginPath();
        ctx.arc(cx + ox * 0.8, eyeY + 5 + oy * 0.4, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0c0907';
        ctx.beginPath();
        ctx.arc(cx + ox * 0.8, eyeY + 5 + oy * 0.4, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.beginPath();
        ctx.roundRect(cx - 70, eyeY - 12, 140, 34, 16);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eye === 'focused_glare') {
        // Narrowed determined predatory vinyl eyes with sharp white glint
        const outerY = eyeY - 22;
        const innerY = eyeY + 8;
        const buildGlare = () => {
          ctx.beginPath();
          ctx.moveTo(cx - (isRight ? 68 : 82), isRight ? innerY : outerY);
          ctx.lineTo(cx + (isRight ? 82 : 68), isRight ? outerY : innerY);
          ctx.lineTo(cx + 66, eyeY + 34);
          ctx.lineTo(cx - 66, eyeY + 34);
          ctx.closePath();
        };
        buildGlare();
        ctx.fillStyle = '#f5f0ea';
        ctx.fill();
        ctx.save();
        buildGlare();
        ctx.clip();
        const irisG = ctx.createLinearGradient(cx, eyeY - 30, cx, eyeY + 38);
        irisG.addColorStop(0, '#0f0908');
        irisG.addColorStop(0.65, dna.palette.eyePrimary);
        irisG.addColorStop(1, dna.palette.eyeSecondary);
        ctx.fillStyle = irisG;
        ctx.beginPath();
        ctx.ellipse(cx + ox, eyeY + 12 + oy * 0.5, 34, 38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx + ox - 10, eyeY + 2, 11, 6, -0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#150d0a';
        ctx.lineWidth = 14;
        ctx.lineJoin = 'round';
        buildGlare();
        ctx.stroke();
        ctx.restore();
        return;
      }

      const isShy = eye === 'shy_softened_eyes';
      const rx = eye === 'wide_nervous' || isShy ? 45 : 40;
      const ry = eye === 'wide_nervous' || isShy ? 68 : 58;

      const irisG = ctx.createLinearGradient(cx, eyeY - ry, cx, eyeY + ry);
      irisG.addColorStop(0, '#120b09');
      irisG.addColorStop(0.65, dna.palette.eyePrimary);
      irisG.addColorStop(1, dna.palette.eyeSecondary);
      ctx.fillStyle = irisG;
      ctx.beginPath();
      ctx.ellipse(cx + ox, eyeY + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Upper lid crisp dark cap
      ctx.strokeStyle = '#150d0a';
      ctx.lineWidth = isShy ? 10 : 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx + ox, eyeY + oy - 4, rx + 2, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // Dual/Triple specular catchlights (extra anime sparkle on shy_softened_eyes!)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx + ox - 12, eyeY + oy - 22, isShy ? 16 : 13, isShy ? 20 : 18, -0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 250, 240, 0.85)';
      ctx.beginPath();
      ctx.arc(cx + ox + 12, eyeY + oy + 20, isShy ? 9.5 : 7.5, 0, Math.PI * 2);
      ctx.fill();
      if (isShy) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + ox + 16, eyeY + oy - 16, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Renn: Cinema-2D cool half-lidded anime eyes with upper-eyelid shadow & iris depth
      if (eye === 'shocked_counter') {
        // Pinpoint contracted anime pupils + sweat drop on cheek
        const buildSc = () => {
          ctx.beginPath();
          ctx.ellipse(cx, eyeY + 8, 92, 74, 0, 0, Math.PI * 2);
        };
        buildSc();
        ctx.fillStyle = '#faf8f2';
        ctx.fill();
        ctx.save();
        buildSc();
        ctx.clip();
        const ix = cx + gx * 8;
        const iy = eyeY + 12 + gy * 6;
        ctx.strokeStyle = dna.palette.eyePrimary;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(ix, iy, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#0c0d12';
        ctx.beginPath();
        ctx.arc(ix, iy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ix - 5, iy - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#141012';
        ctx.lineWidth = 15;
        buildSc();
        ctx.stroke();
        if (isRight) {
          // Crisp anime cheek sweat drop
          ctx.fillStyle = '#8ad8ff';
          ctx.strokeStyle = '#20557a';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx + 124, eyeY - 36);
          ctx.quadraticCurveTo(cx + 150, eyeY + 12, cx + 124, eyeY + 26);
          ctx.quadraticCurveTo(cx + 98, eyeY + 12, cx + 124, eyeY - 36);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
        return;
      }

      if (eye === 'eye_flare_awakening') {
        // Razor-narrow predatory eyes emitting horizontal glowing anime flare streaks
        const outerY = eyeY - 6;
        const innerY = eyeY + 12;
        const buildFl = () => {
          ctx.beginPath();
          ctx.moveTo(cx - (isRight ? 88 : 108), isRight ? innerY : outerY);
          ctx.quadraticCurveTo(cx, eyeY - 8, cx + (isRight ? 108 : 88), isRight ? outerY : innerY);
          ctx.quadraticCurveTo(cx + 76, eyeY + 26, cx, eyeY + 28);
          ctx.quadraticCurveTo(cx - 76, eyeY + 26, cx - (isRight ? 88 : 108), isRight ? innerY : outerY);
          ctx.closePath();
        };
        buildFl();
        ctx.fillStyle = '#120f18';
        ctx.fill();
        // Horizontal glowing anime streak beaming across eye
        const flareG = ctx.createLinearGradient(cx - 175, eyeY + 8, cx + 175, eyeY + 8);
        flareG.addColorStop(0.0, 'rgba(255,255,255,0)');
        flareG.addColorStop(0.32, dna.palette.eyePrimary);
        flareG.addColorStop(0.50, '#ffffff');
        flareG.addColorStop(0.68, dna.palette.eyePrimary);
        flareG.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = flareG;
        ctx.fillRect(cx - 175, eyeY + 1, 350, 14);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx + gx * 12, eyeY + 8, 22, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#09090d';
        ctx.lineWidth = 14;
        buildFl();
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eye === 'hit_shock' || eye === 'stunned_jaw_drop') {
        // Wide startled sclera + contracted pinpoint anime shock pupil
        const buildShock = () => {
          ctx.beginPath();
          ctx.ellipse(cx, eyeY + 8, 92, eye === 'stunned_jaw_drop' ? 80 : 74, 0, 0, Math.PI * 2);
        };
        buildShock();
        ctx.fillStyle = '#faf7f2';
        ctx.fill();
        ctx.save();
        buildShock();
        ctx.clip();

        // Outer shocked iris halo
        const ix = cx + gx * 10 + (isRight ? -4 : 4);
        const iy = eyeY + 10 + gy * 8;
        ctx.strokeStyle = dna.palette.eyePrimary;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(ix, iy, 28, 0, Math.PI * 2);
        ctx.stroke();

        // Tiny contracted pupil
        ctx.fillStyle = '#0c0d12';
        ctx.beginPath();
        ctx.arc(ix, iy, eye === 'stunned_jaw_drop' ? 10 : 12, 0, Math.PI * 2);
        ctx.fill();

        // Sharp shocked highlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ix - 8, iy - 9, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = '#181211';
        ctx.lineWidth = 15;
        buildShock();
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eye === 'suspicious_squint') {
        const sqLid = isRight ? 4 : -4;
        const buildSquint = () => {
          ctx.beginPath();
          ctx.roundRect(cx - 88, eyeY - 6 + sqLid, 176, 36, 14);
        };
        buildSquint();
        ctx.fillStyle = '#f6f2ed';
        ctx.fill();
        ctx.save();
        buildSquint();
        ctx.clip();
        const ix = cx + gx * 22;
        const iy = eyeY + 12 + gy * 6;
        ctx.fillStyle = dna.palette.eyePrimary;
        ctx.beginPath();
        ctx.arc(ix, iy, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0e0f14';
        ctx.beginPath();
        ctx.arc(ix, iy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ix - 9, iy - 7, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#181211';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.moveTo(cx - 94, eyeY - 4 + sqLid);
        ctx.lineTo(cx + 94, eyeY - 8 - sqLid);
        ctx.stroke();
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx - 72, eyeY + 30 + sqLid);
        ctx.lineTo(cx + 72, eyeY + 30 + sqLid);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (eye === 'focused_glare') {
        // Narrowed predatory anime lids angled inward + razor-sharp catchlight glint
        const outerY = eyeY - 12;
        const innerY = eyeY + 14;
        const botY = eyeY + 38;
        const buildGlare = () => {
          ctx.beginPath();
          ctx.moveTo(cx - (isRight ? 88 : 104), isRight ? innerY : outerY);
          ctx.quadraticCurveTo(cx, eyeY - 10, cx + (isRight ? 104 : 88), isRight ? outerY : innerY);
          ctx.quadraticCurveTo(cx + 76, botY + 2, cx, botY + 6);
          ctx.quadraticCurveTo(cx - 76, botY + 2, cx - (isRight ? 88 : 104), isRight ? innerY : outerY);
          ctx.closePath();
        };

        buildGlare();
        ctx.fillStyle = '#f8f5f0';
        ctx.fill();
        ctx.save();
        buildGlare();
        ctx.clip();

        const lidShade = ctx.createLinearGradient(cx, eyeY - 14, cx, eyeY + 24);
        lidShade.addColorStop(0, 'rgba(22, 18, 30, 0.56)');
        lidShade.addColorStop(1, 'rgba(22, 18, 30, 0)');
        ctx.fillStyle = lidShade;
        ctx.fillRect(cx - 110, eyeY - 22, 220, 48);

        const ix = cx + gx * 20 + (isRight ? -6 : 6);
        const iy = eyeY + 16 + gy * 8;
        const ig = ctx.createLinearGradient(ix, iy - 34, ix, iy + 34);
        ig.addColorStop(0, '#14171f');
        ig.addColorStop(0.5, dna.palette.eyePrimary);
        ig.addColorStop(1, dna.palette.eyeSecondary);
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.ellipse(ix, iy, 36, 36, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp contracted combat pupil
        ctx.fillStyle = '#090a0e';
        ctx.beginPath();
        ctx.arc(ix, iy, 13, 0, Math.PI * 2);
        ctx.fill();

        // Sharp horizontal combat glint across pupil
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(ix - 28, iy - 5);
        ctx.lineTo(ix + 24, iy - 10);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(ix - 12, iy - 10, 9, 10, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Heavy sharp winged upper lid stroke
        ctx.strokeStyle = '#140f0e';
        ctx.lineWidth = 22;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - (isRight ? 92 : 108), isRight ? innerY : outerY);
        ctx.quadraticCurveTo(cx, eyeY - 12, cx + (isRight ? 108 : 92), isRight ? outerY : innerY);
        ctx.stroke();
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(24, 16, 14, 0.85)';
        ctx.beginPath();
        ctx.moveTo(cx - 66, botY);
        ctx.quadraticCurveTo(cx, botY + 8, cx + 66, botY);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const isShy = eye === 'shy_softened_eyes';
      const lidOffset = eye === 'half_lidded' ? -10 : eye === 'wide_nervous' || isShy ? -28 : -8;
      const bottomY = eyeY + 46;

      const buildSclera = () => {
        ctx.beginPath();
        ctx.moveTo(cx - 94, eyeY + lidOffset + 4);
        ctx.quadraticCurveTo(cx, eyeY + lidOffset - 26, cx + 94, eyeY + lidOffset + (isRight ? -2 : 4));
        ctx.quadraticCurveTo(cx + 76, bottomY, cx, bottomY + 8);
        ctx.quadraticCurveTo(cx - 76, bottomY, cx - 94, eyeY + lidOffset + 4);
        ctx.closePath();
      };

      buildSclera();
      ctx.fillStyle = '#f6f2ed';
      ctx.fill();

      ctx.save();
      buildSclera();
      ctx.clip();

      // Soft upper-eyelid shadow cast across sclera & iris
      const lidShadow = ctx.createLinearGradient(cx, eyeY + lidOffset - 24, cx, eyeY + lidOffset + 32);
      lidShadow.addColorStop(0, 'rgba(38, 30, 44, 0.42)');
      lidShadow.addColorStop(1, 'rgba(38, 30, 44, 0)');
      ctx.fillStyle = lidShadow;
      ctx.fillRect(cx - 104, eyeY + lidOffset - 26, 208, 60);

      // Multi-stop slate-grey iris shifted by eye gaze micro-saccade
      const ix = cx + gx * 24 + (isRight ? -4 : 4);
      const iy = eyeY + 12 + gy * 12;
      const irisGrad = ctx.createLinearGradient(ix, iy - 44, ix, iy + 46);
      irisGrad.addColorStop(0, '#1e2128');
      irisGrad.addColorStop(0.55, dna.palette.eyePrimary);
      irisGrad.addColorStop(1, dna.palette.eyeSecondary);
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ix, iy, 44, 48, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lower luminous arc inside iris
      ctx.fillStyle = 'rgba(185, 205, 232, 0.45)';
      ctx.beginPath();
      ctx.ellipse(ix, iy + 26, 26, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep pupil
      ctx.fillStyle = '#0f1014';
      ctx.beginPath();
      ctx.arc(ix, iy, 19, 0, Math.PI * 2);
      ctx.fill();

      // Dual specular catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ix - 16, iy - 12, 12, 14, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(215, 238, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(ix + 14, iy + 18, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Heavy upper lash line with subtle tapered wing
      ctx.strokeStyle = '#181211';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 98, eyeY + lidOffset + 6);
      ctx.quadraticCurveTo(cx, eyeY + lidOffset - 26, cx + 98, eyeY + lidOffset + (isRight ? -2 : 4));
      ctx.stroke();

      // Delicate lower lid line
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(28, 20, 18, 0.78)';
      ctx.beginPath();
      ctx.moveTo(cx - 64, bottomY + 1);
      ctx.quadraticCurveTo(cx, bottomY + 10, cx + 64, bottomY + 1);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawSingleEye(leftX, false);
  drawSingleEye(rightX, true);

  // --- EYEBROWS ---
  const drawBrow = (cx: number, isRight: boolean) => {
    ctx.save();
    ctx.strokeStyle = dna.palette.brow;
    ctx.lineWidth = dna.faceStyle === 'stern_glow' ? 46 : 26;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const baseY = dna.faceStyle === 'stern_glow' ? 356 : 344;
    let yIn = baseY;
    let yOut = baseY;
    if (brow === 'intense_snarl') {
      yIn = baseY + 62;
      yOut = baseY - 38;
      ctx.lineWidth = dna.faceStyle === 'stern_glow' ? 54 : 32;
    } else if (brow === 'furrowed') {
      yIn = baseY + 34;
      yOut = baseY - 22;
    } else if (brow === 'worried') {
      yIn = baseY - 28;
      yOut = baseY + 24;
    } else if (brow === 'raised') {
      yIn = baseY - 34;
      yOut = baseY - 28;
    } else if (brow === 'skeptical') {
      if (isRight) {
        yIn = baseY - 28;
        yOut = baseY - 38;
      } else {
        yIn = baseY + 12;
        yOut = baseY + 4;
      }
    }

    const xL = cx - 88;
    const xR = cx + 88;
    const yL = isRight ? yIn : yOut;
    const yR = isRight ? yOut : yIn;

    ctx.beginPath();
    ctx.moveTo(xL, yL);
    ctx.quadraticCurveTo(cx, (yL + yR) * 0.5 - (brow === 'intense_snarl' ? 4 : 12), xR, yR);
    ctx.stroke();

    // Anime bridge furrow crease lines on intense_snarl
    if (brow === 'intense_snarl' && isRight) {
      ctx.strokeStyle = dna.faceStyle === 'stern_glow' ? 'rgba(20, 8, 5, 0.9)' : 'rgba(65, 28, 22, 0.65)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(494, baseY + 36);
      ctx.lineTo(486, baseY + 76);
      ctx.moveTo(530, baseY + 36);
      ctx.lineTo(538, baseY + 76);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawBrow(leftX, false);
  drawBrow(rightX, true);

  // --- MOUTH (Rhubarb cues A–H, X, smirk_half) ---
  const mY = dna.faceStyle === 'stern_glow' ? 682 : 716;
  ctx.save();
  ctx.strokeStyle = '#1b110f';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawOpenMouth = (w: number, h: number, roundness: number) => {
    ctx.beginPath();
    ctx.moveTo(512 - w, mY - 4);
    ctx.quadraticCurveTo(512, mY - h * roundness, 512 + w, mY - 4);
    ctx.quadraticCurveTo(512, mY + h, 512 - w, mY - 4);
    ctx.closePath();
    ctx.fillStyle = '#3b1318';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Clean upper teeth highlight
    ctx.fillStyle = '#f6f1ea';
    ctx.fillRect(512 - w, mY - h, w * 2, Math.max(16, h * 0.44));
    // Soft tongue arc
    ctx.fillStyle = '#ba5959';
    ctx.beginPath();
    ctx.ellipse(512, mY + h * 0.58, w * 0.65, h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
  };

  switch (mouth) {
    case 'battle_snarl': {
      // Fierce asymmetric anime battle snarl with clenched sharp teeth & dark corners
      const buildSnarl = () => {
        ctx.beginPath();
        ctx.moveTo(392, mY + 26);
        ctx.quadraticCurveTo(496, mY - 18, 636, mY - 34);
        ctx.quadraticCurveTo(644, mY + 22, 608, mY + 48);
        ctx.quadraticCurveTo(506, mY + 62, 412, mY + 52);
        ctx.quadraticCurveTo(384, mY + 46, 392, mY + 26);
        ctx.closePath();
      };
      buildSnarl();
      ctx.fillStyle = '#2d0b10';
      ctx.fill();
      ctx.save();
      buildSnarl();
      ctx.clip();
      // Upper clenched teeth band
      ctx.fillStyle = '#faf6f0';
      ctx.beginPath();
      ctx.moveTo(390, mY - 14);
      ctx.lineTo(642, mY - 38);
      ctx.lineTo(642, mY + 14);
      ctx.lineTo(390, mY + 24);
      ctx.closePath();
      ctx.fill();
      // Lower clenched teeth band
      ctx.fillStyle = '#eee8de';
      ctx.beginPath();
      ctx.moveTo(398, mY + 26);
      ctx.lineTo(632, mY + 14);
      ctx.lineTo(632, mY + 62);
      ctx.lineTo(398, mY + 60);
      ctx.closePath();
      ctx.fill();
      // Jagged anime teeth parting line + verticals
      ctx.strokeStyle = '#1b0f0f';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(400, mY + 25);
      ctx.lineTo(626, mY + 12);
      for (let i = 0; i < 6; i++) {
        const tx = 428 + i * 32;
        const tyTop = mY + 2 - i * 4.5;
        ctx.moveTo(tx, tyTop - 22);
        ctx.lineTo(tx + 3, tyTop + 42);
      }
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 15;
      buildSnarl();
      ctx.stroke();
      // Cheek strain crease on high snarl corner
      ctx.lineWidth = 8;
      ctx.strokeStyle = dna.faceStyle === 'stern_glow' ? '#1a0c09' : 'rgba(55, 22, 18, 0.72)';
      ctx.beginPath();
      ctx.moveTo(642, mY - 46);
      ctx.quadraticCurveTo(662, mY - 22, 646, mY + 4);
      ctx.stroke();
      break;
    }
    case 'grit_teeth': {
      // Intense taut strain grimace with vertical clenched-teeth lines
      const hw = 104;
      const hh = 34;
      const buildGrit = () => {
        ctx.beginPath();
        ctx.roundRect(512 - hw, mY - hh * 0.65, hw * 2, hh * 1.45, 20);
      };
      buildGrit();
      ctx.fillStyle = '#f8f3ec';
      ctx.fill();
      ctx.save();
      buildGrit();
      ctx.clip();
      // Slight dark gum shadow at corners
      ctx.fillStyle = '#331116';
      ctx.fillRect(512 - hw - 4, mY - hh, 16, hh * 2.2);
      ctx.fillRect(512 + hw - 12, mY - hh, 16, hh * 2.2);
      // Horizontal bite seam + crisp teeth grid
      ctx.strokeStyle = '#1b110f';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(512 - hw, mY + 3);
      ctx.lineTo(512 + hw, mY + 3);
      for (let i = -3; i <= 3; i++) {
        const tx = 512 + i * 26;
        ctx.moveTo(tx, mY - hh);
        ctx.lineTo(tx, mY + hh);
      }
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 15;
      buildGrit();
      ctx.stroke();
      break;
    }
    case 'screaming_rage': {
      // Wide roaring anime mouth with upper/lower bared clenched teeth & deep throat cavity
      const buildRage = () => {
        ctx.beginPath();
        ctx.moveTo(392, mY - 22);
        ctx.quadraticCurveTo(512, mY - 56, 632, mY - 22);
        ctx.lineTo(618, mY + 74);
        ctx.quadraticCurveTo(512, mY + 98, 406, mY + 74);
        ctx.closePath();
      };
      buildRage();
      ctx.fillStyle = '#2d060b';
      ctx.fill();
      ctx.save();
      buildRage();
      ctx.clip();
      ctx.fillStyle = '#c43e48';
      ctx.beginPath();
      ctx.ellipse(512, mY + 62, 74, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fcf9f2';
      ctx.fillRect(386, mY - 52, 252, 34);
      ctx.fillRect(398, mY + 54, 228, 30);
      ctx.strokeStyle = '#180c0d';
      ctx.lineWidth = 6;
      for (let i = 0; i < 6; i++) {
        const tx = 428 + i * 33;
        ctx.beginPath();
        ctx.moveTo(tx, mY - 50);
        ctx.lineTo(tx, mY - 18);
        ctx.moveTo(tx, mY + 54);
        ctx.lineTo(tx, mY + 84);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = '#140b0c';
      ctx.lineWidth = 15;
      buildRage();
      ctx.stroke();
      break;
    }
    case 'gritting_strain': {
      // Tightly clenched grinning/gritting anime teeth with crisp vertical dividers
      const buildGrit = () => {
        ctx.beginPath();
        ctx.roundRect(408, mY - 18, 208, 56, 18);
      };
      buildGrit();
      ctx.fillStyle = '#fcfaf4';
      ctx.fill();
      ctx.save();
      buildGrit();
      ctx.clip();
      ctx.strokeStyle = '#180e0e';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(408, mY + 10);
      ctx.lineTo(616, mY + 10);
      for (let i = 1; i <= 5; i++) {
        const tx = 408 + i * 34;
        ctx.moveTo(tx, mY - 18);
        ctx.lineTo(tx, mY + 38);
      }
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#140b0c';
      ctx.lineWidth = 14;
      buildGrit();
      ctx.stroke();
      break;
    }
    case 'hit_shock': {
      // Wide tall gasped impact shout / shock mouth
      const buildGasp = () => {
        ctx.beginPath();
        ctx.ellipse(512, mY + 12, 68, 86, 0, 0, Math.PI * 2);
      };
      buildGasp();
      ctx.fillStyle = '#340d14';
      ctx.fill();
      ctx.save();
      buildGasp();
      ctx.clip();
      // Upper teeth crest
      ctx.fillStyle = '#f8f4ed';
      ctx.fillRect(436, mY - 76, 152, 34);
      // Receded trembling tongue
      ctx.fillStyle = '#c45258';
      ctx.beginPath();
      ctx.ellipse(512, mY + 72, 56, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 16;
      buildGasp();
      ctx.stroke();
      break;
    }
    case 'stunned_jaw_drop': {
      // Classic tall comic dropped O-jaw reaction
      const buildDrop = () => {
        ctx.beginPath();
        ctx.ellipse(512, mY + 22, 62, 92, 0, 0, Math.PI * 2);
      };
      buildDrop();
      ctx.fillStyle = '#2d0b12';
      ctx.fill();
      ctx.save();
      buildDrop();
      ctx.clip();
      ctx.fillStyle = '#faf6ee';
      ctx.fillRect(442, mY - 74, 140, 26);
      ctx.fillStyle = '#cf6066';
      ctx.beginPath();
      ctx.ellipse(512, mY + 88, 48, 38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.lineWidth = 16;
      buildDrop();
      ctx.stroke();
      break;
    }
    case 'smug_smile':
      ctx.beginPath();
      ctx.moveTo(418, mY + 2);
      ctx.quadraticCurveTo(516, mY + 38, 616, mY - 22);
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(614, mY - 40);
      ctx.quadraticCurveTo(632, mY - 22, 620, mY - 4);
      ctx.stroke();
      break;
    case 'smirk_half':
      ctx.beginPath();
      ctx.moveTo(416, mY + 6);
      ctx.quadraticCurveTo(532, mY + 26, 618, mY - 34);
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(612, mY - 52);
      ctx.quadraticCurveTo(632, mY - 34, 618, mY - 16);
      ctx.stroke();
      break;
    case 'A':
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(424, mY + 4);
      ctx.quadraticCurveTo(512, mY + 12, 600, mY + 4);
      ctx.stroke();
      break;
    case 'B':
      drawOpenMouth(78, 30, 0.25);
      break;
    case 'C':
      drawOpenMouth(82, 50, 0.35);
      break;
    case 'D':
      drawOpenMouth(96, 74, 0.4);
      break;
    case 'E':
      drawOpenMouth(56, 56, 0.72);
      break;
    case 'F':
      drawOpenMouth(38, 40, 0.85);
      break;
    case 'G':
      drawOpenMouth(68, 22, 0.16);
      break;
    case 'H':
      drawOpenMouth(86, 58, 0.4);
      break;
    case 'X':
    default:
      if (dna.faceStyle === 'vinyl_friendly') {
        ctx.beginPath();
        ctx.moveTo(436, mY - 2);
        ctx.quadraticCurveTo(520, mY + 34, 590, mY - 12);
        ctx.stroke();
      } else if (dna.faceStyle === 'stern_glow') {
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.moveTo(404, mY + 18);
        ctx.quadraticCurveTo(512, mY - 22, 620, mY + 18);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(424, mY + 4);
        ctx.quadraticCurveTo(512, mY - 2, 600, mY + 4);
        ctx.stroke();
      }
      break;
  }
  ctx.restore();

  // Subtle lower-lip ambient shadow
  if (dna.faceStyle !== 'stern_glow') {
    ctx.save();
    ctx.fillStyle = dna.faceStyle === 'vinyl_friendly' ? 'rgba(65, 32, 18, 0.22)' : 'rgba(130, 78, 62, 0.20)';
    ctx.beginPath();
    ctx.ellipse(512, mY + 44, 38, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function createFaceCanvasTextureV2(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return {canvas, ctx, texture};
}
