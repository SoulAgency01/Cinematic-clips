import React from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {AuraShot} from './types';

interface AuraCameraDirectorProps {
  shot: AuraShot;
  frame: number;
  fps: number;
  characterPositions: Record<string, [number, number, number]>;
}

/**
 * Deterministic 1.5-3.0s Viral Shot Camera Director with:
 * - Signature @idlemerchantrng shot presets
 * - Damped spring shake on giant steps / bass drops / stone shatters
 * - Strict anti-clipping distance guard (>= 1.1 units from every character head/torso)
 */
export const AuraCameraDirector: React.FC<AuraCameraDirectorProps> = ({
  shot,
  frame,
  fps,
  characterPositions,
}) => {
  const {camera} = useThree();
  const durF = Math.max(1, shot.endFrame - shot.startFrame);
  const t = Math.max(0, Math.min(1, (frame - shot.startFrame) / durF));
  const ease = 1 - Math.pow(1 - t, 2.2);

  const focusPos =
    (shot.focusCharacter && characterPositions[shot.focusCharacter]) ||
    characterPositions.hero_white ||
    [0, 0, 0];
  const secPos =
    (shot.secondaryCharacter && characterPositions[shot.secondaryCharacter]) ||
    characterPositions.giant_titan ||
    [0, 0, -6];

  const isFocusTitan = shot.focusCharacter?.includes('titan');
  const headY = isFocusTitan ? 6.65 : 1.72;

  let cx = 0;
  let cy = 2.0;
  let cz = 8.0;
  let tx = focusPos[0];
  let ty = headY;
  let tz = focusPos[2];
  let fov = shot.fov ?? 44;

  switch (shot.cameraPreset) {
    case 'backward_walk_dolly': {
      const midX = (focusPos[0] + (characterPositions.sidekick_black?.[0] ?? 0.55)) * 0.5;
      cx = midX + Math.sin(t * Math.PI) * 0.28;
      cy = 1.62 + Math.sin(t * Math.PI * 2) * 0.04;
      cz = focusPos[2] + 6.15;
      tx = midX;
      ty = 1.65;
      tz = focusPos[2] - 2.2;
      fov = shot.fov ?? 46;
      break;
    }
    case 'tight_deadpan_face': {
      // Balanced head-and-shoulders close-up showing spiky hair, collar, and sky!
      cx = focusPos[0] + (shot.cameraOffset?.[0] ?? 0.16);
      cy = headY + 0.08 + (shot.cameraOffset?.[1] ?? 0);
      cz = focusPos[2] + (shot.cameraOffset?.[2] ?? 2.38 - ease * 0.22);
      tx = focusPos[0];
      ty = headY - 0.08;
      tz = focusPos[2];
      fov = shot.fov ?? 36;
      break;
    }
    case 'towering_giant_low_angle': {
      cx = focusPos[0] + 0.45 + (shot.cameraOffset?.[0] ?? 0);
      cy = 0.95 + (shot.cameraOffset?.[1] ?? 0);
      cz = focusPos[2] + 4.1 + (shot.cameraOffset?.[2] ?? 0);
      tx = secPos[0];
      ty = 4.65;
      tz = secPos[2];
      fov = shot.fov ?? 50;
      break;
    }
    case 'over_shoulder_confrontation': {
      cx = focusPos[0] - 0.72 + ease * 0.18;
      cy = 1.78;
      cz = focusPos[2] + 1.85;
      tx = secPos[0];
      ty = isFocusTitan ? 1.6 : 4.2;
      tz = secPos[2];
      fov = shot.fov ?? 42;
      break;
    }
    case 'sky_beam_wide': {
      cx = Math.sin(t * Math.PI * 0.6) * 2.0;
      cy = 3.2 + ease * 3.8;
      cz = 15.2 + ease * 6.0;
      tx = 0;
      ty = 5.8 + ease * 4.0;
      tz = -10;
      fov = shot.fov ?? 52;
      break;
    }
    case 'macro_earth_pullback': {
      // Wide dramatic orbit framing the FULL Planet Earth globe + glowing shockwave ring
      const e2 = t * t * (3 - 2 * t);
      cx = Math.sin(e2 * 0.45) * 8.0;
      cy = 48 + e2 * 22;
      cz = 24 + e2 * 28;
      tx = 0;
      ty = 62;
      tz = -26;
      fov = shot.fov ?? 48;
      break;
    }
  }

  // Apply optional custom offsets (except macro earth)
  if (shot.cameraOffset && shot.cameraPreset !== 'towering_giant_low_angle' && shot.cameraPreset !== 'tight_deadpan_face') {
    cx += shot.cameraOffset[0];
    cy += shot.cameraOffset[1];
    cz += shot.cameraOffset[2];
  }
  if (shot.lookAtOffset) {
    tx += shot.lookAtOffset[0];
    ty += shot.lookAtOffset[1];
    tz += shot.lookAtOffset[2];
  }

  // Strict anti-clipping distance guard (>= 1.1 units from every character head/torso)
  if (shot.cameraPreset !== 'macro_earth_pullback') {
    for (const [cid, cpos] of Object.entries(characterPositions)) {
      const cyCenter = cid.includes('titan') ? 3.8 : 1.55;
      const minD = cid.includes('titan') ? 2.4 : 1.12;
      const dx = cx - cpos[0];
      const dy = cy - cyCenter;
      const dz = cz - cpos[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist > 0.001 && dist < minD) {
        const push = minD / dist;
        cx = cpos[0] + dx * push;
        cy = Math.max(0.55, cyCenter + dy * push);
        cz = cpos[2] + dz * push;
      }
    }
  }

  // Damped spring camera shake
  const shakeStart = shot.shakeStartFrame ?? shot.startFrame;
  const shakeDur = shot.shakeDurationFrames ?? Math.round(fps * 0.45);
  const shakeAmp = shot.shakeIntensity ?? 0;
  if (shakeAmp > 0 && frame >= shakeStart && frame < shakeStart + shakeDur) {
    const dt = (frame - shakeStart) / Math.max(1, shakeDur);
    const decay = Math.exp(-dt * 4.5);
    const timeSec = frame / fps;
    cx += Math.sin(timeSec * 82.0) * shakeAmp * decay;
    cy += Math.cos(timeSec * 96.0) * shakeAmp * 0.72 * decay;
  }

  camera.position.set(cx, cy, cz);
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const pc = camera as THREE.PerspectiveCamera;
    if (Math.abs(pc.fov - fov) > 0.01) {
      pc.fov = fov;
      pc.updateProjectionMatrix();
    }
  }
  camera.lookAt(tx, ty, tz);
  return null;
};
