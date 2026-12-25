import * as THREE from 'three';
import {scratchEuler, scratchMat4, scratchVec3} from './ScratchPool';

const DEFAULT_UP = new THREE.Vector3(0, 1, 0);
let fabrikLenBuf = new Float32Array(32);

function ensureLenBuf(n: number): Float32Array {
  if (fabrikLenBuf.length < n) {
    fabrikLenBuf = new Float32Array(Math.max(n, fabrikLenBuf.length * 2));
  }
  return fabrikLenBuf;
}

/**
 * Exact 3D law-of-cosines two-bone IK solver with anatomical hinge clamping.
 * Zero allocations inside hot frame loops (uses ScratchPool slots 40..47).
 */
export function solveTwoBoneIK(
  root: THREE.Vector3,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  lenA: number,
  lenB: number,
  outMid: THREE.Vector3,
  outEnd: THREE.Vector3,
): void {
  const safeA = Math.max(1e-4, lenA);
  const safeB = Math.max(1e-4, lenB);

  const dir = scratchVec3(40).subVectors(target, root);
  const rawDist = dir.length();

  const minReach = Math.max(1e-4, Math.abs(safeA - safeB) + 1e-4);
  const maxReach = safeA + safeB - 1e-4;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  if (rawDist > 1e-6) {
    dir.multiplyScalar(1 / rawDist);
  } else {
    dir.set(0, -1, 0);
  }

  // Project pole vector onto plane orthogonal to bone-chain axis
  const toPole = scratchVec3(41).subVectors(pole, root);
  const poleAlong = toPole.dot(dir);
  const bendDir = scratchVec3(42).copy(toPole).addScaledVector(dir, -poleAlong);

  if (bendDir.lengthSq() < 1e-8) {
    // Collinear fallback orthogonal to dir
    const ref = Math.abs(dir.y) < 0.9 ? scratchVec3(43).set(0, 1, 0) : scratchVec3(43).set(0, 0, 1);
    bendDir.crossVectors(dir, ref);
    if (bendDir.lengthSq() < 1e-8) bendDir.set(1, 0, 0);
  }
  bendDir.normalize();

  const cosAngleRaw = (safeA * safeA + dist * dist - safeB * safeB) / (2 * safeA * dist);
  // Anatomical hinge clamp preventing hyper-straight singularity snap
  const cosAngle = Math.max(-0.9998, Math.min(0.9998, cosAngleRaw));
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  outMid
    .copy(root)
    .addScaledVector(dir, safeA * cosAngle)
    .addScaledVector(bendDir, safeA * sinAngle);

  outEnd.copy(root).addScaledVector(dir, dist);
}

/**
 * FABRIK (Forward And Backward Reaching Inverse Kinematics) with per-bone length
 * re-normalization. Uses ScratchPool slots 48..50 + reusable Float32Array length buffer.
 */
export function solveFABRIK(
  joints: readonly THREE.Vector3[],
  target: THREE.Vector3,
  iterations: number,
  outJoints: THREE.Vector3[],
): THREE.Vector3[] {
  const n = joints.length;
  if (n === 0) return outJoints;

  // Sync output array length cleanly without reallocating existing Vector3 slots
  while (outJoints.length < n) {
    outJoints.push(new THREE.Vector3());
  }
  if (outJoints.length > n) {
    outJoints.length = n;
  }

  for (let i = 0; i < n; i++) {
    outJoints[i].copy(joints[i]);
  }
  if (n === 1) {
    return outJoints;
  }

  const lens = ensureLenBuf(n - 1);
  let totalLen = 0;
  for (let i = 0; i < n - 1; i++) {
    const l = Math.max(1e-5, joints[i].distanceTo(joints[i + 1]));
    lens[i] = l;
    totalLen += l;
  }

  const rootOrigin = scratchVec3(48).copy(joints[0]);
  const delta = scratchVec3(49);
  const distToTarget = rootOrigin.distanceTo(target);

  // Target out of reach: align chain cleanly straight toward target
  if (distToTarget >= totalLen - 1e-5) {
    delta.subVectors(target, rootOrigin);
    if (delta.lengthSq() < 1e-10) delta.set(0, 1, 0);
    delta.normalize();
    outJoints[0].copy(rootOrigin);
    for (let i = 0; i < n - 1; i++) {
      outJoints[i + 1].copy(outJoints[i]).addScaledVector(delta, lens[i]);
    }
    return outJoints;
  }

  const iters = Math.max(1, iterations | 0);
  for (let iter = 0; iter < iters; iter++) {
    // Forward pass: pin end effector to target and pull chain back
    outJoints[n - 1].copy(target);
    for (let i = n - 2; i >= 0; i--) {
      delta.subVectors(outJoints[i], outJoints[i + 1]);
      const d = delta.length();
      const s = d > 1e-6 ? lens[i] / d : 0;
      if (d > 1e-6) {
        outJoints[i].copy(outJoints[i + 1]).addScaledVector(delta, s);
      } else {
        outJoints[i].copy(outJoints[i + 1]);
        outJoints[i].y += lens[i];
      }
    }

    // Backward pass: pin root back to origin and re-normalize every bone length
    outJoints[0].copy(rootOrigin);
    for (let i = 0; i < n - 1; i++) {
      delta.subVectors(outJoints[i + 1], outJoints[i]);
      const d = delta.length();
      if (d > 1e-6) {
        outJoints[i + 1].copy(outJoints[i]).addScaledVector(delta, lens[i] / d);
      } else {
        outJoints[i + 1].copy(outJoints[i]);
        outJoints[i + 1].y -= lens[i];
      }
    }

    if (outJoints[n - 1].distanceToSquared(target) < 1e-6) {
      break;
    }
  }

  return outJoints;
}

export interface FootPlantResult {
  hipY: number;
  footY: number;
  kneeBendRad: number;
  hipPitchRad: number;
  hipAdjustmentY: number;
  clamped: boolean;
}

/**
 * Pins grounded feet cleanly to y = 0 to eliminate foot skating and hovering.
 * Computes exact anatomical knee flexion and compensating hip pitch via law of cosines.
 */
export function solveFootPlant(
  hipY: number,
  footTargetY: number,
  thighLen: number,
  shinLen: number,
  grounded: boolean,
): FootPlantResult {
  const safeThigh = Math.max(0.05, thighLen);
  const safeShin = Math.max(0.05, shinLen);
  const maxReach = (safeThigh + safeShin) * 0.996;
  const minReach = Math.max(0.08, Math.abs(safeThigh - safeShin) + 0.06);

  const footY = grounded ? 0 : Math.max(0, footTargetY);
  let resolvedHipY = hipY;
  let clamped = false;

  if (grounded) {
    const rawSpan = hipY - footY;
    if (rawSpan > maxReach) {
      resolvedHipY = footY + maxReach;
      clamped = true;
    } else if (rawSpan < minReach) {
      resolvedHipY = footY + minReach;
      clamped = true;
    }
  }

  const span = Math.max(minReach, Math.min(maxReach, resolvedHipY - footY));

  const cosKneeRaw =
    (safeThigh * safeThigh + safeShin * safeShin - span * span) /
    (2 * safeThigh * safeShin);
  const cosKnee = Math.max(-0.9995, Math.min(0.9995, cosKneeRaw));
  const kneeBendRad = Math.PI - Math.acos(cosKnee);

  const cosHipRaw =
    (safeThigh * safeThigh + span * span - safeShin * safeShin) /
    (2 * safeThigh * span);
  const cosHip = Math.max(-0.9995, Math.min(0.9995, cosHipRaw));
  const hipPitchRad = -Math.acos(cosHip);

  return {
    hipY: resolvedHipY,
    footY,
    kneeBendRad,
    hipPitchRad,
    hipAdjustmentY: resolvedHipY - hipY,
    clamped,
  };
}

/**
 * Computes an orientation Euler aiming local +Z from `from` toward `to` with optional `up`.
 * Uses ScratchPool slots 51..55 internally; pass `out` to guarantee zero allocation.
 */
export function eulerFromAim(
  from: THREE.Vector3,
  to: THREE.Vector3,
  up: THREE.Vector3 = DEFAULT_UP,
  out?: THREE.Euler,
): THREE.Euler {
  const zAxis = scratchVec3(51).subVectors(to, from);
  if (zAxis.lengthSq() < 1e-10) {
    zAxis.set(0, 0, 1);
  } else {
    zAxis.normalize();
  }

  const xAxis = scratchVec3(52).crossVectors(up, zAxis);
  if (xAxis.lengthSq() < 1e-8) {
    const altUp = Math.abs(zAxis.y) < 0.9 ? scratchVec3(53).set(0, 1, 0) : scratchVec3(53).set(1, 0, 0);
    xAxis.crossVectors(altUp, zAxis);
  }
  xAxis.normalize();

  const yAxis = scratchVec3(54).crossVectors(zAxis, xAxis).normalize();
  const mat = scratchMat4(55).makeBasis(xAxis, yAxis, zAxis);

  const target = out ?? new THREE.Euler();
  target.setFromRotationMatrix(mat, 'XYZ');
  void scratchEuler;
  return target;
}
