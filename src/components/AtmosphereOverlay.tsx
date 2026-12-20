import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {AtmosphereMode} from '../types/episode';
import {THEME} from '../theme';

interface AtmosphereOverlayProps {
  mode: AtmosphereMode;
  durationInFrames: number;
}

export const AtmosphereOverlay: React.FC<AtmosphereOverlayProps> = ({
  mode,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  if (mode === 'normal') {
    return null;
  }

  const enter = interpolate(frame, [0, Math.round(fps * 0.3)], [0, 1], {
    easing: THEME.easings.camera,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const pulse = 0.5 + 0.5 * Math.sin((frame / fps) * Math.PI * 2.2);

  if (mode === 'time_stop') {
    const waveProgress = spring({
      frame,
      fps,
      config: THEME.springs.shockwave,
    });
    const ringRadius = interpolate(waveProgress, [0, 1], [60, 1180], {
      easing: THEME.easings.camera,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const ringOpacity = interpolate(frame, [0, 6, Math.round(fps * 1.1)], [0, 0.92, 0], {
      easing: THEME.easings.camera,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill style={{pointerEvents: 'none'}}>
        {/* Cold desaturated cyan color wash */}
        <AbsoluteFill
          style={{
            backdropFilter: `saturate(${(1 - enter * 0.62).toFixed(2)}) contrast(1.08)`,
            WebkitBackdropFilter: `saturate(${(1 - enter * 0.62).toFixed(2)}) contrast(1.08)`,
            background: `radial-gradient(circle at 50% 45%, rgba(0, 229, 255, ${(0.06 * enter).toFixed(3)}) 0%, rgba(8, 22, 38, ${(0.38 * enter).toFixed(3)}) 100%)`,
          }}
        />
        {/* Radial cyan shockwave ring */}
        <svg
          width="1080"
          height="1920"
          viewBox="0 0 1080 1920"
          style={{position: 'absolute', inset: 0, opacity: ringOpacity}}
        >
          <circle
            cx={540}
            cy={820}
            r={ringRadius}
            fill="none"
            stroke={THEME.colors.cyan}
            strokeWidth={6}
            strokeOpacity={0.9}
          />
          <circle
            cx={540}
            cy={820}
            r={Math.max(0, ringRadius * 0.82)}
            fill="none"
            stroke={THEME.colors.boneWhite}
            strokeWidth={2}
            strokeOpacity={0.55}
            strokeDasharray="24 18"
          />
        </svg>
      </AbsoluteFill>
    );
  }

  if (mode === 'tribulation_gold') {
    const glowAlpha = (0.14 + pulse * 0.08) * enter;
    return (
      <AbsoluteFill style={{pointerEvents: 'none'}}>
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 25%, rgba(212, 175, 55, ${glowAlpha.toFixed(3)}) 0%, rgba(242, 208, 107, ${(glowAlpha * 0.3).toFixed(3)}) 38%, rgba(8, 10, 18, 0.18) 100%)`,
            mixBlendMode: 'screen',
          }}
        />
        {/* Subtle vertical lightning-pillar shimmer */}
        <div
          style={{
            position: 'absolute',
            left: 340,
            top: 0,
            width: 400,
            height: 1920,
            opacity: (0.08 + pulse * 0.05) * enter,
            background: `linear-gradient(180deg, rgba(242, 208, 107, 0.45) 0%, rgba(212, 175, 55, 0.0) 70%)`,
            filter: 'blur(26px)',
          }}
        />
      </AbsoluteFill>
    );
  }

  // blood_qi
  const crimsonAlpha = (0.24 + pulse * 0.18) * enter;
  const fadeEnd = interpolate(
    frame,
    [Math.max(0, durationInFrames - 10), durationInFrames],
    [1, 0.65],
    {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        opacity: fadeEnd,
        background: `radial-gradient(ellipse at 50% 48%, rgba(255, 42, 75, 0) 35%, rgba(255, 42, 75, ${crimsonAlpha.toFixed(3)}) 100%)`,
        boxShadow: `inset 0 0 120px rgba(255, 42, 75, ${(crimsonAlpha * 0.8).toFixed(3)})`,
      }}
    />
  );
};
