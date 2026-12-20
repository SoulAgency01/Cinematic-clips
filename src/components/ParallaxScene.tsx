import React from 'react';
import {
  AbsoluteFill,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {CameraMotion} from '../types/episode';
import {THEME} from '../theme';

interface ParallaxSceneProps {
  imageSrc: string;
  cameraMotion: CameraMotion;
  durationInFrames: number;
  hitStopFrameOffset?: number;
  children?: React.ReactNode;
}

const deterministicShake = (frame: number, seed: number): number => {
  return Math.sin(frame * 1.9 + seed * 3.1) * 0.6 + Math.cos(frame * 3.7 + seed) * 0.4;
};

export const ParallaxScene: React.FC<ParallaxSceneProps> = ({
  imageSrc,
  cameraMotion,
  durationInFrames,
  hitStopFrameOffset,
  children,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps} = useVideoConfig();

  // Optional 3-frame hit-stop freeze + 1-frame white impact flash
  const hasHitStop = typeof hitStopFrameOffset === 'number' && hitStopFrameOffset >= 0;
  const hitStart = hasHitStop ? hitStopFrameOffset : -100;
  const hitStopLength = 3;
  const isInHitStop = hasHitStop && rawFrame >= hitStart && rawFrame < hitStart + hitStopLength;
  const isWhiteFlash = hasHitStop && rawFrame === hitStart;

  const effectiveFrame = isInHitStop
    ? hitStart
    : hasHitStop && rawFrame >= hitStart + hitStopLength
      ? rawFrame - hitStopLength
      : rawFrame;

  const clampedDuration = Math.max(2, durationInFrames);
  const t = interpolate(effectiveFrame, [0, clampedDuration - 1], [0, 1], {
    easing: THEME.easings.camera,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Subtle idle breathing wave on top of eased camera motion
  const breathe = Math.sin((rawFrame / fps) * Math.PI * 0.7) * 0.008;

  let scale = 1.06;
  let translateX = 0;
  let translateY = 0;

  if (cameraMotion === 'ken_burns_in') {
    scale = 1.04 + t * 0.14 + breathe;
    translateY = interpolate(t, [0, 1], [18, -22], {
      easing: THEME.easings.smooth,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  } else if (cameraMotion === 'ken_burns_out') {
    scale = 1.18 - t * 0.12 + breathe;
    translateY = interpolate(t, [0, 1], [-18, 16], {
      easing: THEME.easings.smooth,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  } else if (cameraMotion === 'pan_left') {
    scale = 1.12 + breathe;
    translateX = interpolate(t, [0, 1], [42, -42], {
      easing: THEME.easings.smooth,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  } else if (cameraMotion === 'pan_right') {
    scale = 1.12 + breathe;
    translateX = interpolate(t, [0, 1], [-42, 42], {
      easing: THEME.easings.smooth,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
  } else if (cameraMotion === 'impact_shake') {
    const burst = interpolate(rawFrame, [0, Math.round(fps * 0.35)], [1, 0], {
      easing: THEME.easings.burst,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const postHitShake =
      hasHitStop && rawFrame >= hitStart && rawFrame < hitStart + Math.round(fps * 0.45)
        ? interpolate(
            rawFrame,
            [hitStart, hitStart + Math.round(fps * 0.45)],
            [1, 0],
            {
              easing: THEME.easings.burst,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            },
          )
        : 0;
    const amp = Math.max(burst, postHitShake) * 18;
    scale = 1.1 + t * 0.08 + postHitShake * 0.05;
    translateX = deterministicShake(rawFrame, 1.3) * amp;
    translateY = deterministicShake(rawFrame, 4.7) * amp * 0.7;
  }

  // Animated speedlines intensity ramps up on impact_shake or around hit-stop
  const speedlineOpacity =
    cameraMotion === 'impact_shake'
      ? interpolate(
          rawFrame,
          [0, 6, Math.max(12, clampedDuration - 10), clampedDuration],
          [0.0, 0.32, 0.16, 0.0],
          {
            easing: THEME.easings.smooth,
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          },
        )
      : 0.08;

  // Scene entrance & faster exit fade
  const enterOpacity = interpolate(rawFrame, [0, Math.round(fps * 0.2)], [0.0, 1.0], {
    easing: THEME.easings.camera,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitOpacity = interpolate(
    rawFrame,
    [Math.max(0, clampedDuration - Math.round(fps * 0.18)), clampedDuration],
    [1.0, 0.85],
    {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  const resolvedSrc = imageSrc.startsWith('http') || imageSrc.startsWith('data:')
    ? imageSrc
    : staticFile(imageSrc);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: THEME.colors.obsidianDeep,
        overflow: 'hidden',
        opacity: Math.min(enterOpacity, exitOpacity),
      }}
    >
      {/* Layer 1: Dark ambient mesh backdrop */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 35%, #161C30 0%, ${THEME.colors.obsidian} 55%, ${THEME.colors.obsidianDeep} 100%)`,
        }}
      />

      {/* Layer 2: 2.5D Ken Burns artwork plate */}
      <AbsoluteFill
        style={{
          transform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
          transformOrigin: '50% 45%',
        }}
      >
        <Img
          src={resolvedSrc}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: isInHitStop ? 'contrast(1.38) brightness(1.08)' : 'contrast(1.12) saturate(1.06)',
          }}
        />
      </AbsoluteFill>

      {/* Layer 2.5: Animated SVG radial speedlines */}
      <AbsoluteFill style={{pointerEvents: 'none', opacity: speedlineOpacity}}>
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1080 1920"
          style={{
            transform: `rotate(${(Math.sin(rawFrame * 0.25) * 1.4).toFixed(2)}deg)`,
          }}
        >
          {Array.from({length: 28}).map((_, idx) => {
            const angle = (idx / 28) * Math.PI * 2 + (rawFrame % 6) * 0.015;
            const innerR = 340 + ((idx * 53) % 180);
            const outerR = 1150;
            const cx = 540;
            const cy = 820;
            const x1 = cx + Math.cos(angle) * innerR;
            const y1 = cy + Math.sin(angle) * innerR;
            const x2 = cx + Math.cos(angle) * outerR;
            const y2 = cy + Math.sin(angle) * outerR;
            return (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={idx % 3 === 0 ? THEME.colors.cyan : THEME.colors.boneWhite}
                strokeWidth={idx % 4 === 0 ? 3.2 : 1.4}
                strokeOpacity={idx % 2 === 0 ? 0.48 : 0.24}
              />
            );
          })}
        </svg>
      </AbsoluteFill>

      {/* Layer 3: Scene overlays / HUD / Captions passed as children */}
      {children}

      {/* Layer 4: Subtle dark film grain overlay */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          opacity: 0.065,
          mixBlendMode: 'screen',
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2' seed='${(rawFrame % 12) + 1}' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E")`,
          backgroundSize: '240px 240px',
        }}
      />

      {/* Layer 5: Edge vignette (darkens corners to ~0.85x toward obsidian) */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(8,10,18,0) 42%, rgba(4,5,10,0.68) 100%)',
        }}
      />

      {/* Optional 1-frame white impact flash */}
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
