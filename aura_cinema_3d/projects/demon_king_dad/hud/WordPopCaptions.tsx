import React from 'react';
import type {DkdDialogueCue, DkdSpeakerId} from '../types';

export interface WordPopCaptionsProps {
  cues: DkdDialogueCue[];
  rawFrame: number;
  fps: number;
}

interface SpeakerBadgeStyle {
  label: string;
  accent: string;
  bg: string;
  border: string;
}

const SPEAKER_BADGES: Record<Exclude<DkdSpeakerId, 'narrator'>, SpeakerBadgeStyle> = {
  varreth: {
    label: 'VARRETH',
    accent: '#ff8899',
    bg: 'rgba(42, 10, 18, 0.84)',
    border: 'rgba(255, 110, 130, 0.72)',
  },
  lucas: {
    label: 'LUCAS',
    accent: '#8fe3ff',
    bg: 'rgba(8, 28, 44, 0.84)',
    border: 'rgba(122, 214, 255, 0.72)',
  },
  lucian: {
    label: 'LUCIAN',
    accent: '#d0a2ff',
    bg: 'rgba(26, 12, 46, 0.84)',
    border: 'rgba(194, 139, 255, 0.74)',
  },
};

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function getWordWeight(word: string): number {
  const cleanLen = word.replace(/[^a-zA-Z0-9]/g, '').length;
  let weight = Math.max(2, cleanLen);
  if (/[.!?]["')]*$/.test(word)) {
    weight += 2.6;
  } else if (/[,;:—–]["')]*$/.test(word)) {
    weight += 1.2;
  }
  return weight;
}

function findActiveCue(cues: DkdDialogueCue[], rawFrame: number): DkdDialogueCue | null {
  let active: DkdDialogueCue | null = null;
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (rawFrame >= cue.startFrame && rawFrame <= cue.endFrame) {
      if (!active || cue.startFrame >= active.startFrame) {
        active = cue;
      }
    }
  }
  return active;
}

function computeActiveWordIndex(
  words: string[],
  progress: number,
): {activeIndex: number; wordProgress: number} {
  if (words.length <= 1) {
    return {activeIndex: 0, wordProgress: progress};
  }
  const weights = words.map(getWordWeight);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const target = progress * totalWeight;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    const nextAcc = acc + weights[i];
    if (target <= nextAcc || i === weights.length - 1) {
      const local = clamp01((target - acc) / Math.max(1e-6, weights[i]));
      return {activeIndex: i, wordProgress: local};
    }
    acc = nextAcc;
  }
  return {activeIndex: words.length - 1, wordProgress: 1};
}

export const WordPopCaptions: React.FC<WordPopCaptionsProps> = ({
  cues,
  rawFrame,
  fps,
}) => {
  const cue = findActiveCue(cues, rawFrame);
  if (!cue) return null;

  const safeFps = Math.max(1, fps);
  const frameInCue = rawFrame - cue.startFrame;
  const totalFrames = Math.max(1, cue.endFrame - cue.startFrame);
  const cueDurationSec = totalFrames / safeFps;

  // Smooth deterministic 3-frame fade in/out.
  const fadeIn = clamp01((frameInCue + 1) / 3);
  const fadeOut = clamp01((cue.endFrame - rawFrame + 1) / 3);
  const opacity = Math.min(fadeIn, fadeOut);
  const slideY = (1 - fadeIn) * 8;

  const words = cue.text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  const timeProgress = clamp01(
    (frameInCue / safeFps) / Math.max(1 / safeFps, cueDurationSec),
  );
  const {activeIndex, wordProgress} = computeActiveWordIndex(words, timeProgress);

  // Rolling 7-word window so long cues stay crisp at 1-2 lines max (never covering the frame).
  const CHUNK_SIZE = 7;
  const chunkStart = Math.floor(activeIndex / CHUNK_SIZE) * CHUNK_SIZE;
  const visibleWords = words.slice(chunkStart, chunkStart + CHUNK_SIZE);

  const badge =
    cue.speakerId === 'narrator' ? null : SPEAKER_BADGES[cue.speakerId] ?? null;

  // Smooth crisp pop peaking at scale(1.08) with generous horizontal breathing room.
  const popLift = Math.min(1, wordProgress * 3.5);
  const activeScale = 1.0 + 0.08 * (0.65 + 0.35 * popLift);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: '12%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-end',
        pointerEvents: 'none',
        zIndex: 40,
        opacity,
        transform: `translateY(${slideY.toFixed(2)}px)`,
        paddingLeft: '5%',
        paddingRight: '5%',
      }}
    >
      <div
        style={{
          maxWidth: '90%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
        }}
      >
        {badge ? (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 14px',
              borderRadius: 999,
              backgroundColor: badge.bg,
              border: `1.5px solid ${badge.border}`,
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.55)',
              fontFamily:
                "'Inter', 'Segoe UI', 'Montserrat', system-ui, -apple-system, sans-serif",
              fontSize: 'clamp(14px, 1.9vw, 20px)',
              fontWeight: 800,
              letterSpacing: '0.12em',
              color: badge.accent,
              lineHeight: 1.1,
              textTransform: 'uppercase',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: badge.accent,
                boxShadow: `0 0 8px ${badge.accent}`,
                display: 'inline-block',
              }}
            />
            {badge.label}
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'baseline',
            columnGap: 18,
            rowGap: 10,
            textAlign: 'center',
            padding: '12px 26px',
            borderRadius: 16,
            backgroundColor: 'rgba(6, 7, 13, 0.44)',
            boxShadow: '0 6px 22px rgba(0, 0, 0, 0.36)',
          }}
        >
          {visibleWords.map((word, localIdx) => {
            const idx = chunkStart + localIdx;
            const isActive = idx === activeIndex;
            const isPast = idx < activeIndex;
            return (
              <span
                key={`${cue.id}-w-${idx}`}
                style={{
                  display: 'inline-block',
                  paddingLeft: 3,
                  paddingRight: 3,
                  fontFamily:
                    "'Inter', 'Segoe UI', 'Montserrat', 'Arial Black', system-ui, -apple-system, sans-serif",
                  fontSize: 'clamp(30px, 4.4vw, 48px)',
                  fontWeight: 900,
                  lineHeight: 1.22,
                  letterSpacing: '0.015em',
                  color: isActive
                    ? cue.captionAccentHex
                    : isPast
                      ? '#ffffff'
                      : '#e3e8f2',
                  opacity: isActive ? 1 : isPast ? 0.96 : 0.88,
                  transform: isActive
                    ? `scale(${activeScale.toFixed(3)})`
                    : 'scale(1)',
                  transformOrigin: 'center bottom',
                  WebkitTextStroke: '3px #06070c',
                  paintOrder: 'stroke fill',
                  textShadow: isActive
                    ? `0 3px 0 #06070c, 0 6px 14px rgba(0, 0, 0, 0.9), 0 0 18px ${cue.captionAccentHex}cc, 0 0 34px ${cue.captionAccentHex}66`
                    : '0 3px 0 #06070c, 0 5px 12px rgba(0, 0, 0, 0.88)',
                  zIndex: isActive ? 2 : 1,
                  position: 'relative',
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
