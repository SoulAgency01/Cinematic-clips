import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import {ElementThemeId} from '../types';
import {clamp01, getElementTheme, mulberry32} from './ElementalThemes';

interface SpeedWedge {
  path: string;
  isTinted: boolean;
  opacity: number;
}

/**
 * Deterministic radial anime action speed-lines drawn cleanly via SVG around screen margins.
 * Center safe-zone stays 100% clear so fighters remain razor-readable!
 */
export const SpeedLinesOverlay: React.FC<{
  intensity: number;
  rawFrame: number;
  element?: ElementThemeId;
}> = ({intensity, rawFrame, element}) => {
  const clamped = clamp01(intensity);
  // Step on twos for authentic hand-inked anime speed energy without strobe flicker
  const animStep = Math.floor(rawFrame * 0.5);

  const wedges = useMemo<SpeedWedge[]>(() => {
    if (clamped <= 0.02) return [];
    const rng = mulberry32(88411 + animStep * 499);
    const count = Math.round(28 + clamped * 38);
    const cx = 960;
    const cy = 500;
    const out: SpeedWedge[] = [];

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * (Math.PI / count) * 1.1;
      const hwRad = ((0.22 + rng() * 0.85) * Math.PI) / 180;

      // Elliptical clear center safe-zone so fighters never get obscured
      const clearRx = 520 + rng() * 230 - clamped * 70;
      const clearRy = 340 + rng() * 145 - clamped * 45;
      const outerR = 1320 + rng() * 180;

      const xTip = cx + Math.cos(ang) * clearRx;
      const yTip = cy + Math.sin(ang) * clearRy;
      const xL = cx + Math.cos(ang - hwRad) * outerR;
      const yL = cy + Math.sin(ang - hwRad) * outerR;
      const xR = cx + Math.cos(ang + hwRad) * outerR;
      const yR = cy + Math.sin(ang + hwRad) * outerR;

      out.push({
        path: `M ${xTip.toFixed(1)} ${yTip.toFixed(1)} L ${xL.toFixed(1)} ${yL.toFixed(1)} L ${xR.toFixed(1)} ${yR.toFixed(1)} Z`,
        isTinted: rng() < 0.34,
        opacity: 0.42 + rng() * 0.46,
      });
    }
    return out;
  }, [animStep, clamped]);

  if (clamped <= 0.02 || wedges.length === 0) {
    return null;
  }

  const theme = getElementTheme(element);
  const overallOpacity = clamp01(clamped * 0.76);

  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: overallOpacity}}>
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}
      >
        <defs>
          <radialGradient id="speedLineFade" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#000000" stopOpacity="0" />
            <stop offset="46%" stopColor="#000000" stopOpacity="0" />
            <stop offset="66%" stopColor="#ffffff" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
          </radialGradient>
          <mask id="speedLineMask">
            <rect x={0} y={0} width={1920} height={1080} fill="url(#speedLineFade)" />
          </mask>
        </defs>

        <g mask="url(#speedLineMask)">
          {wedges.map((w, i) => (
            <path
              key={i}
              d={w.path}
              fill={w.isTinted ? theme.lightHex : '#f5f9ff'}
              opacity={w.opacity}
            />
          ))}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
