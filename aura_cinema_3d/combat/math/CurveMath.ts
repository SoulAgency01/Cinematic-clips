import * as THREE from 'three';
import {Vec3Tuple} from '../types';
import {scratchQuat} from './ScratchPool';

export function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-8) return x >= edge1 ? 1 : 0;
  const u = clamp01((x - edge0) / span);
  return u * u * (3 - 2 * u);
}

export function easeOutExpo(t: number): number {
  const u = clamp01(t);
  if (u >= 1) return 1;
  return 1 - Math.pow(2, -10 * u);
}

export function easeInOutQuart(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
}

/**
 * Accurate cubic Bezier easing supporting negative y1 (anticipation pullback)
 * and y2 > 1 (impact overshoot). Solved with Newton-Raphson + bisection fallback.
 */
export function cubicBezier(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const x = clamp01(t);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx1 = clamp01(x1);
  const cx2 = clamp01(x2);

  // Bernstein coefficients for X(u) and Y(u) with P0=(0,0), P3=(1,1)
  const ax = 1 - 3 * cx2 + 3 * cx1;
  const bx = 3 * cx2 - 6 * cx1;
  const cx = 3 * cx1;

  const ay = 1 - 3 * y2 + 3 * y1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleDX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;

  let lo = 0;
  let hi = 1;
  let u = x;

  for (let i = 0; i < 8; i++) {
    const err = sampleX(u) - x;
    if (Math.abs(err) < 1e-6) {
      return sampleY(u);
    }
    if (err < 0) lo = u;
    else hi = u;

    const dx = sampleDX(u);
    if (Math.abs(dx) < 1e-6) {
      u = 0.5 * (lo + hi);
    } else {
      const next = u - err / dx;
      if (next <= lo || next >= hi) {
        u = 0.5 * (lo + hi);
      } else {
        u = next;
      }
    }
  }

  // Final bisection polish if Newton did not hit tolerance
  for (let i = 0; i < 6; i++) {
    const mid = 0.5 * (lo + hi);
    const err = sampleX(mid) - x;
    if (Math.abs(err) < 1e-6) return sampleY(mid);
    if (err < 0) lo = mid;
    else hi = mid;
  }

  return sampleY(0.5 * (lo + hi));
}

/**
 * Signature anime combat timing curve:
 * - 0.00 -> 0.52 (52%): slow telegraphed anticipation pullback dipping negative (~ -0.14)
 * - 0.52 -> 0.65 (13%): violent strike snap surging past 1.0 (~ 1.09 overshoot)
 * - 0.65 -> 1.00 (35%): crisp damped impact hold settling cleanly to 1.0
 */
export function windupFastSnapHold(t: number): number {
  const x = clamp01(t);
  if (x <= 0.52) {
    const u = x / 0.52;
    const pullback = -0.14 * Math.sin(u * Math.PI * 0.96);
    const creep = 0.08 * Math.pow(u, 2.4);
    return pullback + creep;
  }
  if (x <= 0.65) {
    const u = (x - 0.52) / 0.13;
    const snap = 1 - Math.pow(1 - u, 3.6);
    return lerp(0.062376, 1.09, snap);
  }
  const u = (x - 0.65) / 0.35;
  // Crisp hold with subtle micro-recoil settle straight to exact 1.0
  const settle = 0.09 * Math.exp(-u * 7.5) * Math.cos(u * 2.4) * (1 - u);
  return 1.0 + settle;
}

/**
 * High-velocity blitz dash curve: explosive initial burst, sustained speed, hard braking stop.
 */
export function dashBurstCurve(t: number): number {
  return cubicBezier(clamp01(t), 0.07, 0.96, 0.18, 1.0);
}

/**
 * Gimbal-lock-free Euler interpolation routed strictly through Quaternion slerp
 * using zero-allocation ScratchPool slots (56..58).
 */
export function slerpEulerViaQuat(
  out: THREE.Euler,
  a: THREE.Euler,
  b: THREE.Euler,
  t: number,
): THREE.Euler {
  const qa = scratchQuat(56).setFromEuler(a);
  const qb = scratchQuat(57).setFromEuler(b);
  const qOut = scratchQuat(58).slerpQuaternions(qa, qb, t);
  out.setFromQuaternion(qOut, a.order);
  return out;
}

/**
 * Linear interpolation of 3-tuple world vectors.
 */
export function lerpVec3Tuple(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}
