import * as THREE from 'three';

export type ActorId = 'renn' | 'pip' | 'king';
export type EyeMode = 'neutral' | 'half_lidded' | 'wide_nervous' | 'angry_glow' | 'blink';
export type BrowMode = 'neutral' | 'raised' | 'skeptical' | 'furrowed' | 'worried';
export type MouthCue = 'X' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'smirk_half';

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
      if (v === 'A' || v === 'B' || v === 'C' || v === 'D' || v === 'E' || v === 'F' || v === 'G' || v === 'H' || v === 'X') {
        return v as MouthCue;
      }
      return 'X';
    }
  }
  return 'X';
}

export function drawFaceToCanvas(
  ctx: CanvasRenderingContext2D,
  actorId: ActorId,
  eye: EyeMode,
  brow: BrowMode,
  mouth: MouthCue,
): void {
  const S = 512;
  ctx.clearRect(0, 0, S, S);

  // Subtle flour specks on Pip's right cheek (viewer left)
  if (actorId === 'pip') {
    ctx.save();
    ctx.fillStyle = 'rgba(248, 245, 238, 0.78)';
    const specks: Array<[number, number, number, number]> = [
      [118, 304, 16, 10],
      [134, 318, 12, 8],
      [104, 318, 9, 7],
      [146, 296, 8, 5],
      [126, 290, 7, 5],
      [108, 332, 6, 4],
      [148, 330, 5, 4],
    ];
    for (const [x, y, rx, ry] of specks) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, -0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(248, 245, 238, 0.32)';
    ctx.beginPath();
    ctx.ellipse(126, 308, 38, 26, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Slight cheek blush / contour for stylized vinyl depth
  if (actorId !== 'king') {
    ctx.save();
    const gradL = ctx.createRadialGradient(132, 292, 4, 132, 292, 52);
    gradL.addColorStop(0, actorId === 'pip' ? 'rgba(130, 62, 40, 0.14)' : 'rgba(210, 125, 105, 0.14)');
    gradL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradL;
    ctx.fillRect(72, 240, 120, 110);

    const gradR = ctx.createRadialGradient(380, 292, 4, 380, 292, 52);
    gradR.addColorStop(0, actorId === 'pip' ? 'rgba(130, 62, 40, 0.14)' : 'rgba(210, 125, 105, 0.14)');
    gradR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradR;
    ctx.fillRect(320, 240, 120, 110);
    ctx.restore();
  }

  // --- EYES ---
  const eyeY = 232;
  const leftX = 176;
  const rightX = 336;

  const drawSingleEye = (cx: number, isRight: boolean) => {
    ctx.save();
    if (actorId === 'king') {
      // Glowing beveled amber eyes (matching cast_king.png)
      if (eye === 'blink') {
        ctx.strokeStyle = '#201712';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(cx - 42, eyeY + 8);
        ctx.lineTo(cx + 42, eyeY + 8);
        ctx.stroke();
      } else {
        ctx.shadowColor = '#ffaa22';
        ctx.shadowBlur = 28;
        ctx.fillStyle = '#ff9d1a';
        ctx.beginPath();
        ctx.moveTo(cx - (isRight ? 40 : 46), eyeY - (isRight ? 8 : 16));
        ctx.lineTo(cx + (isRight ? 46 : 40), eyeY - (isRight ? 16 : 8));
        ctx.lineTo(cx + 38, eyeY + 20);
        ctx.lineTo(cx - 38, eyeY + 20);
        ctx.closePath();
        ctx.fill();

        // Inner white-gold core
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#fff0a8';
        ctx.beginPath();
        ctx.ellipse(cx, eyeY + 4, 28, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Dark socket outline
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#231610';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx - (isRight ? 40 : 46), eyeY - (isRight ? 8 : 16));
        ctx.lineTo(cx + (isRight ? 46 : 40), eyeY - (isRight ? 16 : 8));
        ctx.lineTo(cx + 38, eyeY + 20);
        ctx.lineTo(cx - 38, eyeY + 20);
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (eye === 'blink') {
      ctx.strokeStyle = '#1b1412';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 38, eyeY + 6);
      ctx.quadraticCurveTo(cx, eyeY + 14, cx + 38, eyeY + 6);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (actorId === 'pip') {
      // Friendly expressive dark-vinyl eyes (matching cast_pip.png)
      const ry = eye === 'wide_nervous' ? 32 : 27;
      const rx = eye === 'wide_nervous' ? 21 : 19;
      ctx.fillStyle = '#201511';
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx - 6, eyeY - 10, 7, 9, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(cx + 6, eyeY + 10, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Renn: crisp anime/vinyl half-lidded eyes with slate-grey iris (matching cast_renn.png)
      const lidOffset = eye === 'half_lidded' ? -6 : eye === 'wide_nervous' ? -14 : -4;
      const bottomY = eyeY + 22;

      // Sclera clip
      ctx.beginPath();
      ctx.moveTo(cx - 46, eyeY + lidOffset);
      ctx.quadraticCurveTo(cx, eyeY + lidOffset - 12, cx + 46, eyeY + lidOffset + (isRight ? -2 : 2));
      ctx.quadraticCurveTo(cx + 38, bottomY, cx, bottomY + 3);
      ctx.quadraticCurveTo(cx - 38, bottomY, cx - 46, eyeY + lidOffset);
      ctx.closePath();
      ctx.fillStyle = '#f5f2ed';
      ctx.fill();

      ctx.save();
      ctx.clip();
      // Iris
      ctx.fillStyle = '#3b3c40';
      ctx.beginPath();
      ctx.ellipse(cx + (isRight ? -2 : 2), eyeY + 5, 22, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      // Lower iris highlight
      ctx.fillStyle = '#6f737c';
      ctx.beginPath();
      ctx.ellipse(cx + (isRight ? -2 : 2), eyeY + 15, 14, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Pupil
      ctx.fillStyle = '#14151a';
      ctx.beginPath();
      ctx.arc(cx + (isRight ? -2 : 2), eyeY + 5, 10, 0, Math.PI * 2);
      ctx.fill();
      // Catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 8, eyeY - 4, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Upper heavy lash line
      ctx.strokeStyle = '#181414';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 48, eyeY + lidOffset + 1);
      ctx.quadraticCurveTo(cx, eyeY + lidOffset - 13, cx + 48, eyeY + lidOffset + (isRight ? -2 : 2));
      ctx.stroke();

      // Soft lower lid line
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 32, bottomY);
      ctx.quadraticCurveTo(cx, bottomY + 5, cx + 32, bottomY);
      ctx.stroke();
    }
    ctx.restore();
  };

  drawSingleEye(leftX, false);
  drawSingleEye(rightX, true);

  // --- EYEBROWS ---
  const drawBrow = (cx: number, isRight: boolean) => {
    ctx.save();
    ctx.strokeStyle = actorId === 'king' ? '#231b18' : actorId === 'pip' ? '#2a1a12' : '#2a1c15';
    ctx.lineWidth = actorId === 'king' ? 24 : 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const baseY = actorId === 'king' ? 182 : 176;
    let yIn = baseY;
    let yOut = baseY;

    if (brow === 'furrowed') {
      yIn = baseY + 18;
      yOut = baseY - 10;
    } else if (brow === 'worried') {
      yIn = baseY - 14;
      yOut = baseY + 12;
    } else if (brow === 'raised') {
      yIn = baseY - 16;
      yOut = baseY - 14;
    } else if (brow === 'skeptical') {
      if (isRight) {
        yIn = baseY - 14;
        yOut = baseY - 18;
      } else {
        yIn = baseY + 6;
        yOut = baseY + 2;
      }
    }

    const xLeft = cx - 44;
    const xRight = cx + 44;
    const yL = isRight ? yIn : yOut;
    const yR = isRight ? yOut : yIn;

    ctx.beginPath();
    ctx.moveTo(xLeft, yL);
    ctx.quadraticCurveTo(cx, (yL + yR) * 0.5 - 6, xRight, yR);
    ctx.stroke();
    ctx.restore();
  };

  drawBrow(leftX, false);
  drawBrow(rightX, true);

  // --- MOUTH ---
  const mY = actorId === 'king' ? 356 : 362;
  ctx.save();
  ctx.strokeStyle = '#1b1210';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawOpenMouth = (w: number, h: number, roundness: number) => {
    ctx.beginPath();
    ctx.moveTo(256 - w, mY - 2);
    ctx.quadraticCurveTo(256, mY - h * roundness, 256 + w, mY - 2);
    ctx.quadraticCurveTo(256, mY + h, 256 - w, mY - 2);
    ctx.closePath();
    ctx.fillStyle = '#3d1518';
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Subtle teeth bar at top
    ctx.fillStyle = '#f5f1ea';
    ctx.fillRect(256 - w, mY - h, w * 2, Math.max(8, h * 0.42));
    // Tongue hint
    ctx.fillStyle = '#b95858';
    ctx.beginPath();
    ctx.ellipse(256, mY + h * 0.55, w * 0.65, h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
  };

  switch (mouth) {
    case 'smirk_half':
      ctx.beginPath();
      ctx.moveTo(208, mY + 4);
      ctx.quadraticCurveTo(266, mY + 12, 308, mY - 16);
      ctx.stroke();
      // Tiny smirk corner crease
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(304, mY - 24);
      ctx.quadraticCurveTo(314, mY - 16, 308, mY - 8);
      ctx.stroke();
      break;
    case 'A': // Closed pressed lips (M, B, P)
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(212, mY + 2);
      ctx.quadraticCurveTo(256, mY + 6, 300, mY + 2);
      ctx.stroke();
      break;
    case 'B': // Slightly open teeth
      drawOpenMouth(42, 16, 0.25);
      break;
    case 'C': // Mid open vowel
      drawOpenMouth(44, 28, 0.35);
      break;
    case 'D': // Wide open shout/vowel
      drawOpenMouth(52, 42, 0.4);
      break;
    case 'E': // Rounded medium vowel
      drawOpenMouth(30, 32, 0.7);
      break;
    case 'F': // Small puckered O/W
      drawOpenMouth(20, 22, 0.85);
      break;
    case 'G': // F/V bite
      drawOpenMouth(36, 12, 0.15);
      break;
    case 'H': // Wide open L
      drawOpenMouth(46, 32, 0.4);
      break;
    case 'X':
    default:
      if (actorId === 'pip') {
        ctx.beginPath();
        ctx.moveTo(218, mY - 2);
        ctx.quadraticCurveTo(260, mY + 16, 294, mY - 6);
        ctx.stroke();
      } else if (actorId === 'king') {
        // Stern downward frown
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(202, mY + 10);
        ctx.quadraticCurveTo(256, mY - 12, 310, mY + 10);
        ctx.stroke();
      } else {
        // Renn cool deadpan flat line
        ctx.beginPath();
        ctx.moveTo(212, mY + 2);
        ctx.quadraticCurveTo(256, mY - 1, 300, mY + 2);
        ctx.stroke();
      }
      break;
  }
  ctx.restore();

  // Subtle lower lip shadow
  if (actorId !== 'king') {
    ctx.save();
    ctx.fillStyle = actorId === 'pip' ? 'rgba(65, 32, 18, 0.18)' : 'rgba(130, 82, 68, 0.18)';
    ctx.beginPath();
    ctx.ellipse(256, mY + 22, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function createFaceCanvasTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return {canvas, ctx, texture};
}
