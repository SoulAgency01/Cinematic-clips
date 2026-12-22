import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {AuraMangaImpactSpec} from './types';

interface MangaImpactFrameProps {
  impacts?: AuraMangaImpactSpec[];
}

const ACCENT_COLORS = {
  cyan: {primary: '#1ebeff', hot: '#dff9ff', core: '#ffffff'},
  crimson: {primary: '#ff2344', hot: '#ffd4da', core: '#ffffff'},
  gold: {primary: '#ffbe2b', hot: '#fff1b8', core: '#ffffff'},
} as const;

/**
 * Exact @idlemerchantrng Selective-Color Manga Impact Frame (2-4 frames).
 * - Converts the 3D town background into crisp B&W halftone manga ink
 *   via CSS backdrop-filter + radial inked speed-lines.
 * - Renders vivid full-color electric cyan-white / crimson / gold aura
 *   cracks & flames directly over the impact focal point!
 */
export const MangaImpactFrame: React.FC<MangaImpactFrameProps> = ({impacts = []}) => {
  const frame = useCurrentFrame();

  const active = impacts.find(
    (imp) => frame >= imp.startFrame && frame < imp.startFrame + imp.durationFrames,
  );
  if (!active) return null;

  const localF = frame - active.startFrame;
  const accent = ACCENT_COLORS[active.accentColor ?? 'cyan'];
  const fx = Math.round((active.focalX ?? 0.5) * 100);
  const fy = Math.round((active.focalY ?? 0.54) * 100);
  const isInvert = localF === 1;

  // Deterministic radial manga speed-lines + jagged lightning crack rays
  const rays = Array.from({length: 36}, (_, i) => {
    const deg = (i * 360) / 36 + (localF * 5) % 10;
    const thick = i % 3 === 0 ? 11 : i % 2 === 0 ? 6 : 3.5;
    const rInner = 120 + (i % 5) * 32;
    return {deg, thick, rInner};
  });

  const cracks = Array.from({length: 8}, (_, i) => {
    const a = (i * Math.PI * 2) / 8 + localF * 0.25;
    const pts: string[] = [];
    let x = 540;
    let y = (active.focalY ?? 0.54) * 1920;
    pts.push(`${x},${y}`);
    for (let s = 1; s <= 5; s++) {
      const dist = s * 115;
      const jitter = ((i * 17 + s * 31 + localF * 13) % 2 === 0 ? 1 : -1) * (24 + (s % 3) * 18);
      x = 540 + Math.cos(a) * dist + Math.cos(a + Math.PI / 2) * jitter;
      y = (active.focalY ?? 0.54) * 1920 + Math.sin(a) * dist + Math.sin(a + Math.PI / 2) * jitter;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  });

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 420}}>
      {/* B&W high-contrast halftone manga ink backdrop */}
      <AbsoluteFill
        style={{
          backdropFilter: isInvert
            ? 'grayscale(1) contrast(6.5) invert(1)'
            : 'grayscale(1) contrast(5.2) brightness(1.18)',
          WebkitBackdropFilter: isInvert
            ? 'grayscale(1) contrast(6.5) invert(1)'
            : 'grayscale(1) contrast(5.2) brightness(1.18)',
          backgroundImage:
            'radial-gradient(rgba(0,0,0,0.42) 1.5px, transparent 1.6px)',
          backgroundSize: '8px 8px',
        }}
      />

      {/* Inked crosshatch edge vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${fx}% ${fy}%, transparent 24%, rgba(0,0,0,0.88) 92%)`,
        }}
      />

      {/* Radial manga speed lines & vivid selective-color aura flames/cracks */}
      <svg
        width="1080"
        height="1920"
        viewBox="0 0 1080 1920"
        style={{position: 'absolute', inset: 0}}
      >
        <defs>
          <radialGradient id="auraImpactCore" cx={`${fx}%`} cy={`${fy}%`} r="38%">
            <stop offset="0%" stopColor={accent.core} stopOpacity="1" />
            <stop offset="22%" stopColor={accent.hot} stopOpacity="0.92" />
            <stop offset="48%" stopColor={accent.primary} stopOpacity="0.72" />
            <stop offset="100%" stopColor={accent.primary} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Radial B&W manga focus lines */}
        <g transform={`translate(${(active.focalX ?? 0.5) * 1080} ${(active.focalY ?? 0.54) * 1920})`}>
          {rays.map((r, idx) => (
            <polygon
              key={idx}
              points={`${r.rInner},0 1350,${-r.thick} 1350,${r.thick}`}
              fill={idx % 4 === 0 ? accent.primary : isInvert ? '#ffffff' : '#050608'}
              opacity={idx % 4 === 0 ? 0.92 : 0.85}
              transform={`rotate(${r.deg})`}
            />
          ))}
        </g>

        {/* Selective-color vivid cyan/crimson/gold energy burst */}
        <circle
          cx={(active.focalX ?? 0.5) * 1080}
          cy={(active.focalY ?? 0.54) * 1920}
          r={localF === 0 ? 290 : 380}
          fill="url(#auraImpactCore)"
        />

        {/* High-voltage jagged silhouette cracks */}
        {cracks.map((pts, idx) => (
          <polyline
            key={idx}
            points={pts}
            fill="none"
            stroke={idx % 2 === 0 ? accent.core : accent.primary}
            strokeWidth={idx % 2 === 0 ? 10 : 18}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.95}
          />
        ))}
      </svg>
    </AbsoluteFill>
  );
};
