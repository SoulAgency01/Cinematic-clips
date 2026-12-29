import React, {useMemo} from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {EDITING_TOKENS} from '../../editing/editingTokens';
import type {CaptionWord} from '../../editing/editManifestSchema';

/**
 * Word-Pop Karaoke / Hormozi-Style Caption Layer.
 * Applies: caption-animation, remotion-captions.
 * Strictly pinned inside EDITING_TOKENS.safeAreas.captionBand (never touches bottom 28% or right rail).
 */

interface CaptionPage {
  speaker?: string;
  accentHex: string;
  words: CaptionWord[];
  startFrame: number;
  endFrame: number;
}

const buildCaptionPages = (words: CaptionWord[]): CaptionPage[] => {
  if (!words || words.length === 0) return [];
  const sorted = [...words].sort((a, b) => a.startFrame - b.startFrame);

  const bySpeaker: CaptionWord[][] = [];
  for (const w of sorted) {
    const prev = bySpeaker[bySpeaker.length - 1];
    const prevLast = prev?.[prev.length - 1];
    const sameSpeaker = prevLast && (prevLast.speaker ?? '') === (w.speaker ?? '');
    const smallGap = prevLast && w.startFrame - prevLast.endFrame <= 18;
    if (prev && sameSpeaker && smallGap) {
      prev.push(w);
    } else {
      bySpeaker.push([w]);
    }
  }

  const pages: CaptionPage[] = [];
  for (const group of bySpeaker) {
    let i = 0;
    while (i < group.length) {
      const rem = group.length - i;
      // Avoid orphan 1-word trailing page when 4 remain (split 2 + 2)
      const take = rem === 4 ? 2 : Math.min(3, rem);
      const slice = group.slice(i, i + take);
      const accent = slice.find((s) => s.accentHex)?.accentHex ?? EDITING_TOKENS.colors.soren.primary;
      pages.push({
        speaker: slice[0].speaker,
        accentHex: accent,
        words: slice,
        startFrame: slice[0].startFrame,
        endFrame: slice[slice.length - 1].endFrame,
      });
      i += take;
    }
  }
  return pages;
};

export interface WordPopCaptionLayerProps {
  words: CaptionWord[];
}

export const WordPopCaptionLayer: React.FC<WordPopCaptionLayerProps> = ({words}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const pages = useMemo(() => buildCaptionPages(words), [words]);
  const activePage = pages.find((p) => frame >= p.startFrame - 2 && frame <= p.endFrame + 6);

  if (!activePage) return null;

  const pagePop = spring({
    frame: Math.max(0, frame - activePage.startFrame),
    fps,
    config: EDITING_TOKENS.motion.springs.caption,
  });

  const opacity = interpolate(pagePop, [0, 1], [0.2, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const translateY = interpolate(pagePop, [0, 1], [16, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <>
      {/* Subtle lower-third readability scrim (confined above bottom chrome) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 430,
          height: 360,
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse 86% 62% at 44% 58%, rgba(4, 6, 12, 0.72) 0%, rgba(4, 6, 12, 0.28) 58%, rgba(4, 6, 12, 0) 100%)',
          zIndex: 440,
        }}
      />

      <div
        style={{
          position: 'absolute',
          bottom: EDITING_TOKENS.safeAreas.captionBand.bottom,
          left: EDITING_TOKENS.safeAreas.captionBand.left,
          right: EDITING_TOKENS.safeAreas.captionBand.right,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          pointerEvents: 'none',
          opacity,
          transform: `translate3d(0, ${translateY.toFixed(1)}px, 0)`,
          zIndex: 450,
        }}
      >
        {activePage.speaker && (
          <div
            style={{
              fontFamily: EDITING_TOKENS.typography.mono,
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: 2.6,
              textTransform: 'uppercase',
              color: activePage.accentHex,
              backgroundColor: 'rgba(6, 10, 18, 0.88)',
              border: `1.5px solid ${activePage.accentHex}88`,
              padding: '4px 14px',
              borderRadius: 6,
            }}
          >
            {activePage.speaker}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            columnGap: 18,
            rowGap: 10,
            padding: '10px 18px',
            borderRadius: 12,
            backgroundColor: 'rgba(5, 8, 16, 0.46)',
            maxWidth: EDITING_TOKENS.safeAreas.captionBand.maxWidth,
          }}
        >
          {activePage.words.map((w, idx) => {
            const isActive = frame >= w.startFrame && frame <= w.endFrame;
            const accent = w.accentHex ?? activePage.accentHex;
            const wordPop = spring({
              frame: Math.max(0, frame - w.startFrame),
              fps,
              config: EDITING_TOKENS.motion.springs.punch,
            });
            const scale = isActive ? 1.0 + wordPop * 0.09 : 1.0;
            const textColor = isActive
              ? w.emphasis
                ? EDITING_TOKENS.colors.ink.void
                : accent
              : EDITING_TOKENS.colors.ink.white;

            return (
              <span
                key={`${w.startFrame}-${idx}-${w.word}`}
                style={{
                  display: 'inline-block',
                  whiteSpace: 'nowrap',
                  fontFamily: EDITING_TOKENS.typography.sans,
                  fontSize: 46,
                  fontWeight: 900,
                  lineHeight: 1.1,
                  letterSpacing: 0.6,
                  textTransform: 'uppercase',
                  color: textColor,
                  padding: isActive && w.emphasis ? '2px 12px' : '2px 2px',
                  borderRadius: 8,
                  backgroundColor: isActive && w.emphasis ? accent : 'transparent',
                  WebkitTextStroke:
                    isActive && w.emphasis ? '0px transparent' : `5px ${EDITING_TOKENS.colors.ink.stroke}`,
                  paintOrder: 'stroke fill',
                  textShadow: isActive
                    ? w.emphasis
                      ? `0 0 22px ${accent}88`
                      : `0 6px 20px rgba(0,0,0,0.95), 0 0 16px ${accent}66`
                    : '0 5px 14px rgba(0,0,0,0.95)',
                  transform: `scale(${scale.toFixed(3)})`,
                }}
              >
                {w.word}
              </span>
            );
          })}
        </div>
      </div>
    </>
  );
};
