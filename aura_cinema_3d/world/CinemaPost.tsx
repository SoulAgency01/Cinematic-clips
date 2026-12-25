import React from 'react';
import {AbsoluteFill} from 'remotion';
import {WorldFrameState, resolveQualityPreset} from './types';
import {MoodConfig} from './MoodRig';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

/**
 * Exact ACESFilmic tone-mapping exposure for the active mood and audio/storm pulse.
 */
export function getCinemaToneMappingExposure(
  mood: MoodConfig,
  frameState: WorldFrameState,
): number {
  const lightning = clamp(frameState.lightningFlash, 0, 1);
  const subBass = clamp(frameState.subBass, 0, 1);
  const fogSil = clamp(frameState.fogSilhouetteIntensity, 0, 1);
  return clamp(mood.exposure + lightning * 0.14 + subBass * 0.04 - fogSil * 0.04, 0.78, 1.55);
}

/**
 * 2D DOM Cinema Finishing Overlay rendered right over <ThreeCanvas>.
 * Zero flaky WebGL post-processing crashes on Intel UHD ANGLE!
 */
export const CinemaPost: React.FC<{
  frameState: WorldFrameState;
  mood: MoodConfig;
  anamorphic?: boolean;
}> = ({frameState, mood, anamorphic = true}) => {
  const preset = resolveQualityPreset(frameState.quality);
  const fogSil = clamp(frameState.fogSilhouetteIntensity, 0, 1);
  const lightning = clamp(frameState.lightningFlash, 0, 1);
  const subBass = clamp(frameState.subBass, 0, 1);

  const showAnamorphic = anamorphic && preset.enableAnamorphic;

  // Deterministic prime-shifted grain offsets (reproducible across renders, zero jitter)
  const gx1 = (frameState.frame * 37) % 13;
  const gy1 = (frameState.frame * 53) % 11;
  const gx2 = (frameState.frame * 71 + 3) % 17;
  const gy2 = (frameState.frame * 29 + 5) % 15;

  const bloomOpacity = clamp(0.11 + lightning * 0.24 + subBass * 0.06, 0, 0.42);
  const anamorphicOpacity = clamp(
    0.16 + lightning * 0.26 + subBass * 0.08 + Math.sin(frameState.time * 1.3) * 0.02,
    0,
    0.48,
  );
  const anamorphicShiftPct = 36 + Math.sin(frameState.time * 0.45) * 1.4;
  const vignetteStrength = clamp(mood.vignetteStrength + fogSil * 0.08, 0.1, 0.78);

  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      {/* 1. Soft selective atmospheric top/center bloom glow wash */}
      <AbsoluteFill
        style={{
          mixBlendMode: 'screen',
          opacity: bloomOpacity,
          background: `radial-gradient(ellipse 85% 58% at 50% 24%, ${hexToRgba(mood.bloomColor, 0.65)} 0%, ${hexToRgba(mood.skyHorizon, 0.22)} 48%, rgba(0,0,0,0) 78%)`,
        }}
      />

      {/* 2. Subtle color-graded mood wash */}
      <AbsoluteFill
        style={{
          backgroundColor: mood.postTint,
          mixBlendMode: 'soft-light',
          opacity: clamp(mood.postTintOpacity, 0, 0.45),
        }}
      />

      {/* 3. Subtle horizontal anamorphic lens flare kiss streak */}
      {showAnamorphic && (
        <div
          style={{
            position: 'absolute',
            left: '-10%',
            right: '-10%',
            top: `${anamorphicShiftPct}%`,
            height: 84,
            transform: 'translateY(-50%)',
            mixBlendMode: 'screen',
            opacity: anamorphicOpacity,
            background: `linear-gradient(90deg, rgba(0,0,0,0) 4%, ${hexToRgba(mood.bloomColor, 0.24)} 30%, ${hexToRgba(mood.bloomColor, 0.62)} 46%, rgba(255,255,255,0.68) 50%, ${hexToRgba(mood.bloomColor, 0.62)} 54%, ${hexToRgba(mood.bloomColor, 0.24)} 70%, rgba(0,0,0,0) 96%)`,
            WebkitMaskImage:
              'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 42%, rgba(0,0,0,1) 50%, rgba(0,0,0,0.45) 58%, rgba(0,0,0,0) 100%)',
            maskImage:
              'linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.45) 42%, rgba(0,0,0,1) 50%, rgba(0,0,0,0.45) 58%, rgba(0,0,0,0) 100%)',
          }}
        />
      )}

      {/* 4. Faint 2px edge chromatic aberration tint border (cool left / warm right) */}
      <AbsoluteFill
        style={{
          boxShadow:
            'inset 2px 0 0 rgba(91, 192, 255, 0.11), inset -2px 0 0 rgba(255, 108, 64, 0.11), inset 0 2px 0 rgba(91, 192, 255, 0.05), inset 0 -2px 0 rgba(255, 108, 64, 0.05)',
        }}
      />

      {/* 5. Feathered theatrical radial vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 72% 68% at 50% 46%, rgba(0,0,0,0) 48%, rgba(4,7,20,${(vignetteStrength * 0.55).toFixed(3)}) 78%, rgba(3,5,14,${vignetteStrength.toFixed(3)}) 100%)`,
        }}
      />

      {/* 6. Fine deterministic dual-layer organic film grain shimmer */}
      <AbsoluteFill
        style={{
          opacity: clamp(mood.grainOpacity, 0, 0.12),
          mixBlendMode: 'overlay',
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.85) 0.7px, transparent 0.9px), radial-gradient(rgba(200,220,255,0.65) 0.6px, transparent 0.9px)',
          backgroundSize: '5px 5px, 7px 7px',
          backgroundPosition: `${gx1}px ${gy1}px, ${gx2}px ${gy2}px`,
        }}
      />

      {/* Subtle distant sheet-lightning edge shimmer during peak flashes */}
      {lightning > 0.02 && (
        <AbsoluteFill
          style={{
            mixBlendMode: 'screen',
            opacity: lightning * 0.14,
            background: `linear-gradient(180deg, ${hexToRgba(mood.bloomColor, 0.85)} 0%, rgba(220,240,255,0.22) 45%, rgba(0,0,0,0) 100%)`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};
