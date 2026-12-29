import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {EDITING_TOKENS} from '../../editing/editingTokens';
import type {CountdownCounterCue} from '../../editing/editManifestSchema';
import {KineticMaskLine} from './KineticTitleAndExploitHud';
import {SubtleMotionBackdrop} from './BeatCutAndRhythmFX';

/**
 * Drift-free frame-accurate digit counter (e.g. 10G -> 50G -> 100G) and
 * reusable Soul Frames intro bumper / cliffhanger end-screen card.
 */

export const CountdownGaugeOverlay: React.FC<{counters?: CountdownCounterCue[]}> = ({
  counters = [],
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const active = counters.find((c) => frame >= c.startFrame && frame <= c.endFrame);
  if (!active) return null;

  const localF = frame - active.startFrame;
  const dur = Math.max(1, active.endFrame - active.startFrame);
  const progress = interpolate(localF, [0, dur], [0, 1], {
    easing: EDITING_TOKENS.motion.easing.outExpo,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const enter = spring({
    frame: localF,
    fps,
    config: EDITING_TOKENS.motion.springs.badge,
  });
  const exitProg = interpolate(frame, [active.endFrame - 6, active.endFrame], [0, 1], {
    easing: EDITING_TOKENS.motion.easing.inExit,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const value = active.fromValue + (active.toValue - active.fromValue) * progress;
  const decimals = active.decimals ?? 0;
  const formatted = value.toFixed(decimals);
  const pct = Math.max(0, Math.min(100, progress * 100));

  return (
    <div
      style={{
        position: 'absolute',
        top: 378, // Strictly below hudBand (176..361) & far above captionBand
        left: EDITING_TOKENS.safeAreas.hudBand.left,
        pointerEvents: 'none',
        opacity: Math.min(enter, 1 - exitProg),
        transform: `translate3d(0, ${interpolate(enter, [0, 1], [14, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        }).toFixed(1)}px, 0) scale(${interpolate(enter, [0, 1], [0.92, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        }).toFixed(3)})`,
        zIndex: 425,
      }}
    >
      <div
        style={{
          minWidth: 270,
          backgroundColor: EDITING_TOKENS.colors.ink.plateGlass,
          border: `1.5px solid ${active.accentHex}`,
          borderRadius: 10,
          padding: '10px 20px',
          boxShadow: `0 10px 24px rgba(0,0,0,0.68), 0 0 18px ${active.accentHex}33`,
        }}
      >
        <div
          style={{
            fontFamily: EDITING_TOKENS.typography.mono,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: 2.2,
            color: EDITING_TOKENS.colors.ink.muted,
            textTransform: 'uppercase',
          }}
        >
          {active.label}
        </div>
        <div
          style={{
            fontFamily: EDITING_TOKENS.typography.mono,
            fontSize: 48,
            fontWeight: 900,
            fontVariantNumeric: 'tabular-nums',
            color: active.accentHex,
            lineHeight: 1.08,
            marginTop: 2,
            textShadow: `0 0 16px ${active.accentHex}66`,
          }}
        >
          {formatted}
          <span style={{fontSize: 28, marginLeft: 4, color: EDITING_TOKENS.colors.ink.white}}>
            {active.unit}
          </span>
        </div>
        <div
          style={{
            height: 6,
            borderRadius: 99,
            backgroundColor: 'rgba(255,255,255,0.14)',
            marginTop: 8,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${pct.toFixed(1)}%`,
              backgroundColor: active.accentHex,
              boxShadow: `0 0 12px ${active.accentHex}`,
            }}
          />
        </div>
      </div>
    </div>
  );
};

export interface BrandCardProps {
  mode: 'intro' | 'end_card';
  eyebrow?: string;
  title: string;
  subtitle?: string;
  ctaText?: string;
  accentHex?: string;
}

export const SoulFramesBrandCard: React.FC<BrandCardProps> = ({
  mode,
  eyebrow,
  title,
  subtitle,
  ctaText,
  accentHex = EDITING_TOKENS.colors.soren.primary,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const barSpring = spring({
    frame,
    fps,
    config: EDITING_TOKENS.motion.springs.card,
  });
  const pulse = 0.72 + 0.28 * Math.sin((frame / fps) * Math.PI * 2.4);

  return (
    <AbsoluteFill>
      <SubtleMotionBackdrop accentHex={accentHex} speedLines={mode === 'intro'} />

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          alignItems: 'center',
          paddingTop: 120,
          paddingBottom: 320,
          paddingLeft: EDITING_TOKENS.safeAreas.titleSafe.left,
          paddingRight: EDITING_TOKENS.safeAreas.titleSafe.right,
          textAlign: 'center',
        }}
      >
        {/* Minimalist Soul Frames geometric diamond mark */}
        <div
          style={{
            width: 52,
            height: 52,
            marginBottom: 24,
            border: `2.5px solid ${accentHex}`,
            transform: `rotate(45deg) scale(${interpolate(barSpring, [0, 1], [0.4, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }).toFixed(3)})`,
            boxShadow: `0 0 28px ${accentHex}66`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 16,
              height: 16,
              backgroundColor: accentHex,
              opacity: pulse,
            }}
          />
        </div>

        <div
          style={{
            fontFamily: EDITING_TOKENS.typography.mono,
            fontSize: 19,
            fontWeight: 800,
            letterSpacing: 4.0,
            color: accentHex,
            textTransform: 'uppercase',
            marginBottom: 14,
            opacity: barSpring,
          }}
        >
          {eyebrow ?? (mode === 'intro' ? 'SOUL FRAMES STUDIO' : 'SOUL FRAMES // NEXT EPISODE')}
        </div>

        <KineticMaskLine
          text={title}
          startFrame={3}
          fontSize={mode === 'intro' ? 70 : 62}
          fontFamily={EDITING_TOKENS.typography.display}
          fontWeight={800}
          color={EDITING_TOKENS.colors.ink.white}
          letterSpacing={2.2}
          splitBy="word"
        />

        <div
          style={{
            width: interpolate(barSpring, [0, 1], [0, 180], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }),
            height: 3,
            backgroundColor: accentHex,
            marginTop: 22,
            marginBottom: 18,
            boxShadow: `0 0 18px ${accentHex}`,
          }}
        />

        {subtitle && (
          <div
            style={{
              fontFamily: EDITING_TOKENS.typography.sans,
              fontSize: 28,
              fontWeight: 600,
              color: EDITING_TOKENS.colors.ink.muted,
              letterSpacing: 0.6,
              lineHeight: 1.3,
              opacity: interpolate(frame, [10, 22], [0, 1], {
                easing: EDITING_TOKENS.motion.easing.outExpo,
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              }),
            }}
          >
            {subtitle}
          </div>
        )}

        {ctaText && (
          <div
            style={{
              marginTop: 28,
              padding: '12px 26px',
              borderRadius: 999,
              border: `2px solid ${accentHex}`,
              backgroundColor: 'rgba(6, 12, 22, 0.85)',
              fontFamily: EDITING_TOKENS.typography.mono,
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: 2.0,
              color: EDITING_TOKENS.colors.ink.white,
              boxShadow: `0 0 24px ${accentHex}44`,
              opacity: interpolate(frame, [14, 24], [0, 1], {
                easing: EDITING_TOKENS.motion.easing.outExpo,
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              }),
            }}
          >
            {ctaText}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
