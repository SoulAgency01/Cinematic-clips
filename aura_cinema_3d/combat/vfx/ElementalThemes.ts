import {ElementThemeId} from '../types';

export interface ElementThemePalette {
  id: ElementThemeId;
  name: string;
  primaryHex: string;
  secondaryHex: string;
  coreHex: string;
  darkHex: string;
  lightHex: string;
  smokeTintHex: string;
}

export const ELEMENT_THEMES: Record<ElementThemeId, ElementThemePalette> = {
  lightning_cyan: {
    id: 'lightning_cyan',
    name: 'Lightning Cyan',
    primaryHex: '#3bd6ff',
    secondaryHex: '#0b75ff',
    coreHex: '#e8fbff',
    darkHex: '#061d3d',
    lightHex: '#92ebff',
    smokeTintHex: '#1d3652',
  },
  solar_gold: {
    id: 'solar_gold',
    name: 'Solar Gold',
    primaryHex: '#ffcf48',
    secondaryHex: '#ff7a14',
    coreHex: '#fff8d6',
    darkHex: '#421d04',
    lightHex: '#ffe896',
    smokeTintHex: '#4a331d',
  },
  crimson_flame: {
    id: 'crimson_flame',
    name: 'Crimson Flame',
    primaryHex: '#ff3b28',
    secondaryHex: '#a40d1e',
    coreHex: '#ffd9a8',
    darkHex: '#2b040a',
    lightHex: '#ff8561',
    smokeTintHex: '#381c20',
  },
  void_purple: {
    id: 'void_purple',
    name: 'Void Purple',
    primaryHex: '#9b4bff',
    secondaryHex: '#4714a8',
    coreHex: '#ebd6ff',
    darkHex: '#16042e',
    lightHex: '#cda3ff',
    smokeTintHex: '#26173b',
  },
  frost_blue: {
    id: 'frost_blue',
    name: 'Frost Blue',
    primaryHex: '#7ce8ff',
    secondaryHex: '#2885d6',
    coreHex: '#f2fcff',
    darkHex: '#0b223d',
    lightHex: '#c4f5ff',
    smokeTintHex: '#264259',
  },
};

export function getElementTheme(id: ElementThemeId | undefined): ElementThemePalette {
  if (id && id in ELEMENT_THEMES) {
    return ELEMENT_THEMES[id];
  }
  return ELEMENT_THEMES.lightning_cyan;
}

/**
 * Pure deterministic Mulberry32 PRNG — safe for Remotion frame scrubbing.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic 32-bit FNV-1a string hash for deriving stable per-beat seeds.
 */
export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  const t = denom === 0 ? 0 : clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}
