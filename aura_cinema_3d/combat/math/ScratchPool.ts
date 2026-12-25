import * as THREE from 'three';

const POOL_SIZE = 64;
const POOL_MASK = POOL_SIZE - 1;

const vec3Pool: THREE.Vector3[] = Array.from({length: POOL_SIZE}, () => new THREE.Vector3());
const quatPool: THREE.Quaternion[] = Array.from({length: POOL_SIZE}, () => new THREE.Quaternion());
const eulerPool: THREE.Euler[] = Array.from({length: POOL_SIZE}, () => new THREE.Euler());
const mat4Pool: THREE.Matrix4[] = Array.from({length: POOL_SIZE}, () => new THREE.Matrix4());
const colorPool: THREE.Color[] = Array.from({length: POOL_SIZE}, () => new THREE.Color());

/**
 * Deterministic 32-bit FNV-1a string hash returning an unsigned 32-bit integer seed.
 */
export function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Fast, pure, deterministic PRNG (Mulberry32) yielding uniform floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Zero-allocation pre-allocated Vector3 slot (64 slots, wrapped safely via bitmask).
 */
export function scratchVec3(slot: number): THREE.Vector3 {
  return vec3Pool[(slot | 0) & POOL_MASK];
}

/**
 * Zero-allocation pre-allocated Quaternion slot (64 slots, wrapped safely via bitmask).
 */
export function scratchQuat(slot: number): THREE.Quaternion {
  return quatPool[(slot | 0) & POOL_MASK];
}

/**
 * Zero-allocation pre-allocated Euler slot (64 slots, wrapped safely via bitmask).
 */
export function scratchEuler(slot: number): THREE.Euler {
  return eulerPool[(slot | 0) & POOL_MASK];
}

/**
 * Zero-allocation pre-allocated Matrix4 slot (64 slots, wrapped safely via bitmask).
 */
export function scratchMat4(slot: number): THREE.Matrix4 {
  return mat4Pool[(slot | 0) & POOL_MASK];
}

/**
 * Zero-allocation pre-allocated Color slot (64 slots, wrapped safely via bitmask).
 */
export function scratchColor(slot: number): THREE.Color {
  return colorPool[(slot | 0) & POOL_MASK];
}

export const SCRATCH = {
  size: POOL_SIZE,
  vec3: scratchVec3,
  quat: scratchQuat,
  euler: scratchEuler,
  mat4: scratchMat4,
  color: scratchColor,
} as const;
