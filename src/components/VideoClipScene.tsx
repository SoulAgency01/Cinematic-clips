import React from 'react';
import {
  AbsoluteFill,
  Freeze,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {THEME} from '../theme';

interface VideoClipSceneProps {
  videoSrc: string;
  muted?: boolean;
  volume?: number;
  durationInFrames: number;
  hitStopFrameOffset?: number;
  children?: React.ReactNode;
}

/**
 * AI Image-to-Video / MP4 Clip Layer (uses <OffthreadVideo/> for frame-accurate cloud renders).
 * Supports scale-to-cover 1080x1920, hit-stop freeze frames, 1-frame white impact flash,
 * color grading, subtle dark film grain, and vignette.
 */
export const VideoClipScene: React.FC<VideoClipSceneProps> = ({
  videoSrc,
  muted = true,
  volume = 0,
  durationInFrames,
  hitStopFrameOffset,
  children,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const hasHitStop = typeof hitStopFrameOffset === 'number' && hitStopFrameOffset >= 0;
  const hitStart = hasHitStop ? hitStopFrameOffset : -100;
  const hitStopLength = 3;
  const isInHitStop = hasHitStop && frame >= hitStart && frame < hitStart + hitStopLength;
  const isWhiteFlash = hasHitStop && frame === hitStart;

  const resolvedSrc =
    videoSrc.startsWith('http') || videoSrc.startsWith('data:')
      ? videoSrc
      : staticFile(videoSrc);

  const clampedDuration = Math.max(2, durationInFrames);
  const enterOpacity = interpolate(frame, [0, Math.round(fps * 0.16)], [0.0, 1.0], {
    easing: THEME.easings.camera,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitOpacity = interpolate(
    frame,
    [Math.max(0, clampedDuration - Math.round(fps * 0.16)), clampedDuration],
    [1.0, 0.88],
    {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  // Subtle camera punch-in scale on hit-stop
  const impactZoom = isInHitStop ? 1.06 : 1.02;

  const videoEl = (
    <OffthreadVideo
      src={resolvedSrc}
      muted={muted}
      volume={muted ? 0 : volume}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: `scale(${impactZoom})`,
        filter: isInHitStop
          ? 'contrast(1.36) brightness(1.08)'
          : 'contrast(1.1) saturate(1.06)',
      }}
    />
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: THEME.colors.obsidianDeep,
        overflow: 'hidden',
        opacity: Math.min(enterOpacity, exitOpacity),
      }}
    >
      {/* Layer 1: OffthreadVideo with optional 3-frame hit-stop freeze */}
      <AbsoluteFill>
        {isInHitStop ? <Freeze frame={hitStart}>{videoEl}</Freeze> : videoEl}
      </AbsoluteFill>

      {/* Layer 2: Overlays (Atmosphere, HUD, Captions) */}
      {children}

      {/* Layer 3: Subtle dark film grain */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          opacity: 0.055,
          mixBlendMode: 'screen',
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2' seed='${(frame % 12) + 1}' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E")`,
          backgroundSize: '240px 240px',
        }}
      />

      {/* Layer 4: Edge vignette */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(8,10,18,0) 45%, rgba(4,5,10,0.62) 100%)',
        }}
      />

      {/* Layer 5: 1-frame white impact flash */}
      {isWhiteFlash && (
        <AbsoluteFill
          style={{
            backgroundColor: '#FFFFFF',
            opacity: 0.88,
            pointerEvents: 'none',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
