import {Vec3Tuple} from '../types';

/**
 * Closed-form analytic damped harmonic oscillator solution for:
 *   x'' + damping * x' + stiffness * x = 0   (unit mass)
 * Handles underdamped, critically damped, and overdamped regimes smoothly.
 * 100% deterministic function of elapsed time `tSec` (zero state/delta drift).
 */
export function evaluateDampedSpring(
  tSec: number,
  stiffness: number,
  damping: number,
  initialDisp: number,
  initialVel = 0,
): number {
  if (tSec <= 0) return initialDisp;

  const k = Math.max(1e-6, stiffness);
  const c = Math.max(0, damping);
  const omega0 = Math.sqrt(k);
  const zeta = c / (2 * omega0);

  if (zeta < 0.9995) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const env = Math.exp(-zeta * omega0 * tSec);
    const bCoeff = (initialVel + zeta * omega0 * initialDisp) / omegaD;
    return env * (initialDisp * Math.cos(omegaD * tSec) + bCoeff * Math.sin(omegaD * tSec));
  }

  if (zeta <= 1.0005) {
    const env = Math.exp(-omega0 * tSec);
    return env * (initialDisp + (initialVel + omega0 * initialDisp) * tSec);
  }

  const s = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega0 * (zeta - s);
  const r2 = -omega0 * (zeta + s);
  const denom = r2 - r1;
  if (Math.abs(denom) < 1e-8) {
    return Math.exp(-omega0 * tSec) * initialDisp;
  }
  const c2 = (initialVel - r1 * initialDisp) / denom;
  const c1 = initialDisp - c2;
  return c1 * Math.exp(r1 * tSec) + c2 * Math.exp(r2 * tSec);
}

/**
 * Closed-form spring displacement caused by an instantaneous strike impulse at ageSec = 0.
 * Velocity scales with sqrt(stiffness) so `strength` maps consistently to peak excursion.
 */
export function evaluateSpringImpulse(
  ageSec: number,
  stiffness: number,
  damping: number,
  strength: number,
): number {
  if (ageSec <= 0 || strength === 0) return 0;
  const omega0 = Math.sqrt(Math.max(1e-6, stiffness));
  return evaluateDampedSpring(ageSec, stiffness, damping, 0, strength * omega0);
}

/**
 * Directional 3D recoil offset driven by a closed-form analytic spring impulse.
 */
export function evaluateRecoilVec3(
  ageSec: number,
  dir: Vec3Tuple,
  strength: number,
  stiffness = 220,
  damping = 16,
): Vec3Tuple {
  if (ageSec <= 0 || strength === 0) return [0, 0, 0];

  const lenSq = dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2];
  let nx = 0;
  let ny = 0;
  let nz = -1;
  if (lenSq > 1e-10) {
    const invLen = 1 / Math.sqrt(lenSq);
    nx = dir[0] * invLen;
    ny = dir[1] * invLen;
    nz = dir[2] * invLen;
  }

  const disp = evaluateSpringImpulse(ageSec, stiffness, damping, strength);
  return [nx * disp, ny * disp, nz * disp];
}
