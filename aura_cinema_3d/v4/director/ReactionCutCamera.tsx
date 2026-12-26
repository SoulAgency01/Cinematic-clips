import React from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {clamp01, lerp, smoothstep} from '../../combat/math/CurveMath';

export type ReactionCameraBeat =
  | 'tracking_dolly'
  | 'action_wide'
  | 'witness_reaction_70mm'
  | 'payoff_closeup_75mm'
  | 'two_shot_bridge'
  | 'courtyard_group_wide';

export interface ReactionCameraRigProps {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchDeg?: number;
  rawFrame: number;
  handheldAmpM?: number;
}

/**
 * Deterministic low-frequency organic handheld breath drift (~0.008m).
 * Pure function of frame (zero Date.now / unseeded Math.random).
 */
export function evaluateHandheldDrift(rawFrame: number, ampM = 0.008): [number, number, number] {
  const t = rawFrame / 30;
  return [
    Math.sin(t * 1.42) * ampM + Math.cos(t * 0.71) * ampM * 0.45,
    Math.cos(t * 1.15) * ampM * 0.65,
    Math.sin(t * 0.94 + 1.2) * ampM * 0.55,
  ];
}

/**
 * Reusable 3-Beat Reaction Cut Grammar helpers:
 * - tracking_dolly: eye-level strolling glide tracking two walking partners
 * - witness_reaction_70mm: tight compressed portrait (fov ~ 34-36) separating witness from background
 * - payoff_closeup_75mm: tight punchline lens push-in (fov ~ 32)
 */
export function computeTrackingDollyShot(
  focusA: [number, number, number],
  focusB: [number, number, number],
  progress: number,
  sideOffset: [number, number, number] = [2.35, 1.42, 4.95],
): {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg: number} {
  const u = smoothstep(0, 1, progress);
  const mx = (focusA[0] + focusB[0]) * 0.5;
  const mz = (focusA[2] + focusB[2]) * 0.5;
  return {
    pos: [
      mx + lerp(sideOffset[0], sideOffset[0] * 0.88, u),
      lerp(sideOffset[1], sideOffset[1] - 0.04, u),
      mz + lerp(sideOffset[2], sideOffset[2] * 0.92, u),
    ],
    look: [mx, 1.32, mz - 0.35],
    fov: lerp(52, 49, u),
    dutchDeg: lerp(-0.4, 0.3, u),
  };
}

export function computePortraitReactionShot(
  targetPos: [number, number, number],
  targetRotY: number,
  targetScale: number,
  progress: number,
  mode: 'witness_reaction_70mm' | 'payoff_closeup_75mm',
  angleBiasRad = 0.42,
): {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg: number} {
  const u = smoothstep(0, 1, progress);
  const isPayoff = mode === 'payoff_closeup_75mm';
  const yaw = targetRotY + angleBiasRad;
  const dirX = Math.sin(yaw);
  const dirZ = Math.cos(yaw);

  const dist = isPayoff ? lerp(3.75, 3.30, u) : lerp(3.95, 3.65, u);
  const headY = targetPos[1] + 1.98 * targetScale;
  const lookY = headY - (isPayoff ? 0.08 : 0.10) * targetScale;

  return {
    pos: [targetPos[0] + dirX * dist, lookY - 0.06, targetPos[2] + dirZ * dist],
    look: [targetPos[0], lookY, targetPos[2]],
    fov: isPayoff ? lerp(39, 36, u) : lerp(41, 39, u),
    dutchDeg: isPayoff ? lerp(-0.4, 0.0, u) : 0.5,
  };
}

/**
 * Deterministic Three.js story camera applying ReactionCut shots + organic handheld breath.
 */
export const ReactionCutCamera: React.FC<ReactionCameraRigProps> = ({
  pos,
  look,
  fov,
  dutchDeg = 0,
  rawFrame,
  handheldAmpM = 0.008,
}) => {
  const {camera} = useThree();
  const drift = evaluateHandheldDrift(rawFrame, handheldAmpM);

  camera.position.set(
    pos[0] + drift[0],
    Math.max(0.25, pos[1] + drift[1]),
    pos[2] + drift[2],
  );
  camera.lookAt(look[0], look[1], look[2]);

  if (Math.abs(dutchDeg) > 0.001) {
    camera.rotateZ((dutchDeg * Math.PI) / 180);
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    const safeFov = Math.max(24, Math.min(72, fov));
    if (Math.abs(camera.fov - safeFov) > 0.01) {
      camera.fov = safeFov;
    }
    camera.far = Math.max(160, camera.far);
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();

  return null;
};

export function mixCameraPoses(
  a: {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg?: number},
  b: {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg?: number},
  rawT: number,
): {pos: [number, number, number]; look: [number, number, number]; fov: number; dutchDeg: number} {
  const u = smoothstep(0, 1, clamp01(rawT));
  return {
    pos: [lerp(a.pos[0], b.pos[0], u), lerp(a.pos[1], b.pos[1], u), lerp(a.pos[2], b.pos[2], u)],
    look: [lerp(a.look[0], b.look[0], u), lerp(a.look[1], b.look[1], u), lerp(a.look[2], b.look[2], u)],
    fov: lerp(a.fov, b.fov, u),
    dutchDeg: lerp(a.dutchDeg ?? 0, b.dutchDeg ?? 0, u),
  };
}
