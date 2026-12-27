import type {ActId} from './types';

export const DKD_FPS = 30;
export const DKD_TOTAL_FRAMES = 4555;
export const DKD_DURATION_SEC = DKD_TOTAL_FRAMES / DKD_FPS; // 151.833s

export interface ActRange {
  id: ActId;
  title: string;
  startFrame: number;
  endFrame: number; // exclusive
  durationFrames: number;
}

export const ACT_RANGES: Record<ActId, ActRange> = {
  act1:  {id: 'act1',  title: 'The Demon King / Farmer / Wanted Wall', startFrame: 0,    endFrame: 288,  durationFrames: 288},
  act2:  {id: 'act2',  title: 'Varreth & The Sock / Butter',           startFrame: 288,  endFrame: 456,  durationFrames: 168},
  act3:  {id: 'act3',  title: '17 Years Ago: Burning Village',         startFrame: 456,  endFrame: 864,  durationFrames: 408},
  act4:  {id: 'act4',  title: 'Magic With Chores / Floating River',    startFrame: 864,  endFrame: 1194, durationFrames: 330},
  act5:  {id: 'act5',  title: 'Biscuit, Spoon & Seasons',              startFrame: 1194, endFrame: 1605, durationFrames: 411},
  act6:  {id: 'act6',  title: 'Sneezed Barn To Moon & Bracelets',      startFrame: 1605, endFrame: 1866, durationFrames: 261},
  act7:  {id: 'act7',  title: 'Hero Orion Poster & Practice Pose',     startFrame: 1866, endFrame: 2214, durationFrames: 348},
  act8:  {id: 'act8',  title: '17th Birthday Cake & 1% Warning',       startFrame: 2214, endFrame: 2802, durationFrames: 588},
  act9:  {id: 'act9',  title: 'Royal Academy Exam & Lucian',           startFrame: 2802, endFrame: 3768, durationFrames: 966},
  act10: {id: 'act10', title: 'Black Flame Void & The Cow',            startFrame: 3768, endFrame: 4555, durationFrames: 787},
};

export const ACT_ORDER: ActId[] = [
  'act1', 'act2', 'act3', 'act4', 'act5', 'act6', 'act7', 'act8', 'act9', 'act10',
];

export function getActAtFrame(frame: number): ActRange {
  const f = Math.max(0, Math.min(DKD_TOTAL_FRAMES - 1, Math.floor(frame)));
  for (const id of ACT_ORDER) {
    const r = ACT_RANGES[id];
    if (f >= r.startFrame && f < r.endFrame) return r;
  }
  return ACT_RANGES.act10;
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

export function smoothstep01(a: number, b: number, x: number): number {
  const u = clamp01((x - a) / Math.max(1e-6, b - a));
  return u * u * (3 - 2 * u);
}

export function dkdMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isDkdBlink(frame: number, seed: number, period = 94): boolean {
  const local = Math.abs(Math.floor(frame) + seed * 23) % period;
  return local >= period - 4;
}

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
