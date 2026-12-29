import React, {useMemo} from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {BlackStarGlintOverlay} from '../../../aura_cinema_3d/v5_cinema/BlackStarGlintOverlay';
import {SplitEyeCutOverlay} from '../../../aura_cinema_3d/v4/story/SplitEyeCutOverlay';
import type {SplitEyePanelSpec} from '../../../aura_cinema_3d/v4/story/SplitEyeCutOverlay';
import {EDITING_TOKENS} from '../../editing/editingTokens';
import type {
  BlackStarGlintCue,
  ImpactFlashCue,
  ImpactFlashStyle,
} from '../../editing/editManifestSchema';

/**
 * Deterministic Beat-Cut, Camera-Shake (trauma²), Impact Flash, Star-Glint,
 * Split-Eye Witness Cut, and Subtle Speed-Line/Grain Motion Background FX.
 */

/** Deterministic hash pseudo-noise in [-1, 1] — fully seeded per frame. */
const seededNoise = (frame: number, seed: number): number => {
  const x = Math.sin(frame * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

export interface RhythmMotionWrapperProps {
  durationFrames: number;
  zoomPunch?: number;
  whipIn?: boolean;
  shakeTrauma?: number;
  seed?: number;
  children: React.ReactNode;
}

export const RhythmMotionWrapper: React.FC<RhythmMotionWrapperProps> = ({
  durationFrames,
  zoomPunch = 0,
  whipIn = false,
  shakeTrauma = 0,
  seed = 11,
  children,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const punchSpring = spring({
    frame,
    fps,
    config: EDITING_TOKENS.motion.springs.punch,
  });
  const scale =
    zoomPunch > 0
      ? 1 + (1 - Math.min(1, punchSpring)) * zoomPunch
      : 1;

  const whipX = whipIn
    ? interpolate(frame, [0, 6], [92, 0], {
        easing: EDITING_TOKENS.motion.easing.impactSnap,
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;

  // Deterministic trauma² camera shake decaying smoothly across shot
  const decay = interpolate(frame, [0, Math.max(6, Math.round(durationFrames * 0.65))], [1, 0], {
    easing: EDITING_TOKENS.motion.easing.outExpo,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const traumaSq = (shakeTrauma * decay) ** 2;
  const shakeX = seededNoise(frame, seed) * 24 * traumaSq;
  const shakeY = seededNoise(frame, seed + 31) * 18 * traumaSq;
  const shakeRot = seededNoise(frame, seed + 67) * 1.6 * traumaSq;

  return (
    <AbsoluteFill
      style={{
        overflow: 'hidden',
        transform: `translate3d(${(whipX + shakeX).toFixed(2)}px, ${shakeY.toFixed(2)}px, 0) scale(${scale.toFixed(4)}) rotate(${shakeRot.toFixed(2)}deg)`,
        transformOrigin: '50% 48%',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export interface ImpactFlashOverlayProps {
  style: Exclude<ImpactFlashStyle, 'none'>;
  accentHex?: string;
  progress: number;
}

export const ImpactFlashOverlay: React.FC<ImpactFlashOverlayProps> = ({
  style,
  accentHex,
  progress,
}) => {
  const isCrimson = style === 'crimson_ink';
  const accent = accentHex ?? (isCrimson ? EDITING_TOKENS.colors.darius.primary : EDITING_TOKENS.colors.soren.primary);
  const bg = isCrimson
    ? progress < 0.5
      ? EDITING_TOKENS.colors.ink.crimsonInkFlash
      : EDITING_TOKENS.colors.ink.void
    : progress < 0.5
      ? EDITING_TOKENS.colors.soren.highlight
      : EDITING_TOKENS.colors.ink.electricCyanVoid;

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 520, backgroundColor: bg, opacity: 0.92}}>
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{opacity: 0.85}}>
        {Array.from({length: 18}).map((_, i) => {
          const ang = (i / 18) * Math.PI * 2 + progress * 0.25;
          const r1 = 160 + (i % 3) * 55;
          const r2 = 1120;
          return (
            <line
              key={i}
              x1={540 + Math.cos(ang) * r1}
              y1={860 + Math.sin(ang) * r1}
              x2={540 + Math.cos(ang) * r2}
              y2={860 + Math.sin(ang) * r2}
              stroke={i % 2 === 0 ? '#FFFFFF' : accent}
              strokeWidth={i % 3 === 0 ? 10 : 4}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

export interface GlobalRhythmOverlaysProps {
  impactFlashes?: ImpactFlashCue[];
  starGlints?: BlackStarGlintCue[];
}

export const GlobalRhythmOverlays: React.FC<GlobalRhythmOverlaysProps> = ({
  impactFlashes = [],
  starGlints = [],
}) => {
  const frame = useCurrentFrame();

  const activeGlint = starGlints.find((g) => {
    const dur = g.durationFrames ?? 4; // 0.13s @ 30fps
    return frame >= g.startFrame && frame < g.startFrame + dur;
  });

  const activeFlash = impactFlashes.find((fl) => {
    const dur = fl.durationFrames ?? 2; // 2-frame impact flash
    return frame >= fl.frame && frame < fl.frame + dur;
  });

  return (
    <>
      {activeGlint && (
        <div style={{position: 'absolute', inset: 0, zIndex: 510, pointerEvents: 'none'}}>
          <BlackStarGlintOverlay
            mode="star_glint"
            progress={(frame - activeGlint.startFrame) / Math.max(1, activeGlint.durationFrames ?? 4)}
            center={activeGlint.center ?? [0.5, 0.46]}
            accentHex={activeGlint.accentHex ?? EDITING_TOKENS.colors.soren.primary}
            seed={activeGlint.seed ?? 77}
          />
        </div>
      )}

      {activeFlash && (
        <ImpactFlashOverlay
          style={activeFlash.style}
          accentHex={activeFlash.accentHex}
          progress={(frame - activeFlash.frame) / Math.max(1, activeFlash.durationFrames ?? 2)}
        />
      )}
    </>
  );
};

export const SplitEyeWitnessCut: React.FC<{
  durationFrames: number;
  topActor?: SplitEyePanelSpec;
  bottomActor?: SplitEyePanelSpec;
  label?: string;
  accentHex?: string;
}> = ({durationFrames, topActor, bottomActor, label, accentHex}) => {
  const frame = useCurrentFrame();
  const safeTop: SplitEyePanelSpec = topActor ?? {
    label: 'SOREN',
    irisHex: EDITING_TOKENS.colors.soren.primary,
    skinHex: '#E8D1C0',
    bgHex: EDITING_TOKENS.colors.soren.secondary,
    expression: 'cool',
  };
  const safeBottom: SplitEyePanelSpec = bottomActor ?? {
    label: 'DARIUS',
    irisHex: EDITING_TOKENS.colors.darius.primary,
    skinHex: '#D8B49E',
    bgHex: '#250D17',
    expression: 'shock',
  };
  return (
    <SplitEyeCutOverlay
      rawFrame={frame}
      startFrame={0}
      endFrame={durationFrames}
      topActor={safeTop}
      bottomActor={safeBottom}
      centerLabel={label ?? 'CONTACT'}
      accentHex={accentHex ?? EDITING_TOKENS.colors.darius.secondary}
    />
  );
};

/** Subtle pure-2D animated gradient mesh + deterministic speed-lines + film grain backdrop. */
export const SubtleMotionBackdrop: React.FC<{accentHex: string; speedLines?: boolean}> = ({
  accentHex,
  speedLines = true,
}) => {
  const frame = useCurrentFrame();
  const driftX = 50 + Math.sin(frame * 0.045) * 14;
  const driftY = 42 + Math.cos(frame * 0.035) * 10;

  const lines = useMemo(
    () =>
      Array.from({length: 20}).map((_, i) => ({
        angle: (i / 20) * Math.PI * 2,
        inner: 300 + ((i * 47) % 140),
        width: i % 3 === 0 ? 3.2 : 1.3,
      })),
    [],
  );

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${driftX.toFixed(1)}% ${driftY.toFixed(1)}%, ${accentHex}26 0%, #0D1426 42%, ${EDITING_TOKENS.colors.ink.void} 100%)`,
        overflow: 'hidden',
      }}
    >
      {speedLines && (
        <svg
          width="1080"
          height="1920"
          viewBox="0 0 1080 1920"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.14,
            transform: `rotate(${(Math.sin(frame * 0.18) * 1.4).toFixed(2)}deg)`,
          }}
        >
          {lines.map((ln, idx) => {
            const a = ln.angle + (frame % 4) * 0.012;
            return (
              <line
                key={idx}
                x1={540 + Math.cos(a) * ln.inner}
                y1={860 + Math.sin(a) * ln.inner}
                x2={540 + Math.cos(a) * 1160}
                y2={860 + Math.sin(a) * 1160}
                stroke={idx % 4 === 0 ? accentHex : '#DCEBFF'}
                strokeWidth={ln.width}
              />
            );
          })}
        </svg>
      )}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          opacity: 0.055,
          mixBlendMode: 'screen',
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='${(frame % 10) + 1}' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")`,
          backgroundSize: '180px 180px',
        }}
      />
    </AbsoluteFill>
  );
};
