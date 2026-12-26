import {
  ARKIT_52_KEYS,
  ARKit52Key,
  ARKit52Weights,
  Audio2EmotionWeights,
  Audio2FaceClip,
  Audio2FaceFrame,
} from '../types/mocapAndFace';

export const AUDIO2EMOTION_KEYS = [
  'anger',
  'disgust',
  'fear',
  'joy',
  'neutral',
  'sadness',
  'surprise',
] as const;

export type Audio2EmotionKey = (typeof AUDIO2EMOTION_KEYS)[number];

const ARKIT_KEY_SET: ReadonlySet<string> = new Set<string>(ARKIT_52_KEYS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function assertFiniteNumber(value: unknown, fieldPath: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Audio2FaceClip invalid field "${fieldPath}": expected finite number`);
  }
  return value;
}

function parseEmotionWeights(raw: unknown, fieldPath: string): Audio2EmotionWeights {
  if (!isPlainRecord(raw)) {
    throw new Error(`Audio2FaceClip invalid field "${fieldPath}": expected emotion weights object`);
  }

  const out: Audio2EmotionWeights = {
    anger: 0,
    disgust: 0,
    fear: 0,
    joy: 0,
    neutral: 0,
    sadness: 0,
    surprise: 0,
  };

  for (let i = 0; i < AUDIO2EMOTION_KEYS.length; i++) {
    const key = AUDIO2EMOTION_KEYS[i];
    const val = raw[key];
    if (val !== undefined) {
      out[key] = clamp01(assertFiniteNumber(val, `${fieldPath}.${key}`));
    }
  }

  return out;
}

function parseBlendshapes(raw: unknown, fieldPath: string): ARKit52Weights {
  if (!isPlainRecord(raw)) {
    throw new Error(`Audio2FaceClip invalid field "${fieldPath}": expected ARKit52 blendshapes object`);
  }

  const out: ARKit52Weights = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!ARKIT_KEY_SET.has(key) || val === undefined) continue;
    out[key as ARKit52Key] = clamp01(assertFiniteNumber(val, `${fieldPath}.${key}`));
  }

  return out;
}

/**
 * Creates a neutral reusable Audio2FaceFrame buffer for zero-allocation sampling.
 */
export function createEmptyAudio2FaceFrame(): Audio2FaceFrame {
  const blendshapes: ARKit52Weights = {};
  for (let i = 0; i < ARKIT_52_KEYS.length; i++) {
    blendshapes[ARKIT_52_KEYS[i]] = 0;
  }
  return {
    timeSec: 0,
    blendshapes,
    emotion: {
      anger: 0,
      disgust: 0,
      fear: 0,
      joy: 0,
      neutral: 1,
      sadness: 0,
      surprise: 0,
    },
  };
}

/**
 * Parses and validates an unknown JSON payload (object or JSON string) into a strict
 * `Audio2FaceClip` matching `aura_cinema_3d/v3/types/mocapAndFace.ts`.
 */
export function parseAudio2FaceClip(raw: unknown): Audio2FaceClip {
  let payload: unknown = raw;
  if (typeof raw === 'string') {
    try {
      payload = JSON.parse(raw);
    } catch (err) {
      throw new Error(`Audio2FaceClip JSON parse error: ${String(err)}`);
    }
  }

  if (!isPlainRecord(payload)) {
    throw new Error('Audio2FaceClip root must be a plain object');
  }

  if (typeof payload.clipId !== 'string' || payload.clipId.trim().length === 0) {
    throw new Error('Audio2FaceClip invalid field "clipId": expected non-empty string');
  }

  const fps = assertFiniteNumber(payload.fps, 'fps');
  if (fps <= 0) {
    throw new Error('Audio2FaceClip invalid field "fps": must be > 0');
  }

  const durationSec = assertFiniteNumber(payload.durationSec, 'durationSec');
  if (durationSec < 0) {
    throw new Error('Audio2FaceClip invalid field "durationSec": must be >= 0');
  }

  if (payload.sourceWav !== undefined && typeof payload.sourceWav !== 'string') {
    throw new Error('Audio2FaceClip invalid field "sourceWav": expected string');
  }

  if (!Array.isArray(payload.frames) || payload.frames.length === 0) {
    throw new Error('Audio2FaceClip invalid field "frames": expected non-empty array');
  }

  const frames: Audio2FaceFrame[] = new Array(payload.frames.length);
  for (let i = 0; i < payload.frames.length; i++) {
    const rawFrame = payload.frames[i];
    if (!isPlainRecord(rawFrame)) {
      throw new Error(`Audio2FaceClip invalid frame[${i}]: expected object`);
    }
    const timeSec = assertFiniteNumber(rawFrame.timeSec, `frames[${i}].timeSec`);
    if (timeSec < 0) {
      throw new Error(`Audio2FaceClip invalid frame[${i}].timeSec: must be >= 0`);
    }
    frames[i] = {
      timeSec,
      blendshapes: parseBlendshapes(rawFrame.blendshapes, `frames[${i}].blendshapes`),
      emotion: parseEmotionWeights(rawFrame.emotion, `frames[${i}].emotion`),
    };
  }

  frames.sort((a, b) => a.timeSec - b.timeSec);

  return {
    clipId: payload.clipId,
    fps,
    durationSec,
    ...(payload.sourceWav !== undefined ? {sourceWav: payload.sourceWav} : {}),
    frames,
  };
}

/**
 * Deterministically samples an `Audio2FaceClip` at `timeSec` via linear interpolation
 * across `30fps` (or clip-defined `fps`) frames, clamping cleanly at endpoints.
 * Pure function: zero `Date.now()`, zero `Math.random()`.
 */
export function sampleAudio2FaceAtTime(
  clip: Audio2FaceClip,
  timeSec: number,
  outFrame?: Audio2FaceFrame,
): Audio2FaceFrame {
  const out = outFrame ?? createEmptyAudio2FaceFrame();
  const frames = clip.frames;
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;

  if (!frames || frames.length === 0) {
    out.timeSec = Math.max(0, safeTime);
    for (let i = 0; i < ARKIT_52_KEYS.length; i++) {
      out.blendshapes[ARKIT_52_KEYS[i]] = 0;
    }
    out.emotion.anger = 0;
    out.emotion.disgust = 0;
    out.emotion.fear = 0;
    out.emotion.joy = 0;
    out.emotion.neutral = 1;
    out.emotion.sadness = 0;
    out.emotion.surprise = 0;
    return out;
  }

  const n = frames.length;
  const first = frames[0];
  const last = frames[n - 1];

  let idx0 = 0;
  let idx1 = 0;
  let alpha = 0;

  if (n === 1 || safeTime <= first.timeSec) {
    idx0 = 0;
    idx1 = 0;
    out.timeSec = first.timeSec;
  } else if (safeTime >= last.timeSec) {
    idx0 = n - 1;
    idx1 = n - 1;
    out.timeSec = last.timeSec;
  } else {
    out.timeSec = safeTime;
    const fps = Number.isFinite(clip.fps) && clip.fps > 0 ? clip.fps : 30;
    const est = Math.floor((safeTime - first.timeSec) * fps);
    const est0 = est < 0 ? 0 : est >= n - 1 ? n - 2 : est;
    const est1 = est0 + 1;

    if (
      safeTime >= frames[est0].timeSec - 1e-7 &&
      safeTime <= frames[est1].timeSec + 1e-7
    ) {
      idx0 = est0;
      idx1 = est1;
    } else {
      let lo = 0;
      let hi = n - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].timeSec <= safeTime) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      idx0 = lo;
      idx1 = hi;
    }

    const span = frames[idx1].timeSec - frames[idx0].timeSec;
    alpha = span > 1e-8 ? Math.max(0, Math.min(1, (safeTime - frames[idx0].timeSec) / span)) : 0;
  }

  const f0 = frames[idx0];
  const f1 = frames[idx1];
  const b0 = f0.blendshapes;
  const b1 = f1.blendshapes;

  for (let i = 0; i < ARKIT_52_KEYS.length; i++) {
    const key = ARKIT_52_KEYS[i];
    const v0 = b0[key] ?? 0;
    const v1 = b1[key] ?? 0;
    out.blendshapes[key] = clamp01(v0 + (v1 - v0) * alpha);
  }

  const e0 = f0.emotion;
  const e1 = f1.emotion;
  out.emotion.anger = clamp01(e0.anger + (e1.anger - e0.anger) * alpha);
  out.emotion.disgust = clamp01(e0.disgust + (e1.disgust - e0.disgust) * alpha);
  out.emotion.fear = clamp01(e0.fear + (e1.fear - e0.fear) * alpha);
  out.emotion.joy = clamp01(e0.joy + (e1.joy - e0.joy) * alpha);
  out.emotion.neutral = clamp01(e0.neutral + (e1.neutral - e0.neutral) * alpha);
  out.emotion.sadness = clamp01(e0.sadness + (e1.sadness - e0.sadness) * alpha);
  out.emotion.surprise = clamp01(e0.surprise + (e1.surprise - e0.surprise) * alpha);

  return out;
}
