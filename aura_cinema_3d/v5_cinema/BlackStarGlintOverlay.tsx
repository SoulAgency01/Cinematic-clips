import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BlackStarGlintOverlayProps {
  /** 'none' | 'star_glint' (pitch-black 0.13s star glint) | 'ink_impact' (B&W + cyan manga flash). */
  mode: 'none' | 'star_glint' | 'ink_impact';
  /** Normalized progress within the current flash cut [0..1]. */
  progress: number;
  /** Screen-space normalized glint center [x, y]. */
  center?: [number, number];
  /** Primary glow accent color (e.g., electric cyan '#48f0ff' or crimson '#ff3868'). */
  accentHex?: string;
  /** Secondary highlight color for impact silhouette rim. */
  secondaryHex?: string;
  /** Deterministic seed for starburst & splatter placement. */
  seed?: number;
}

/**
 * High-impact cinema cut overlays inspired by top anime/manhwa fight reels:
 * 1) `star_glint`: ~0.13s (4-frame) pitch-black screen pierced by a razor 4-point glint
 *    star + horizontal/vertical anamorphic cross-flare.
 * 2) `ink_impact`: ~0.10s (3-frame) ultra-high-contrast B&W manga ink frame with jagged
 *    electric accent burst, speed lines, and twin fighter silhouette contrast.
 */
export const BlackStarGlintOverlay: React.FC<BlackStarGlintOverlayProps> = ({
  mode,
  progress,
  center = [0.5, 0.44],
  accentHex = '#4df0ff',
  secondaryHex = '#ffffff',
  seed = 77,
}) => {
  const rays = useMemo(() => {
    const rng = mulberry32(seed * 131 + 19);
    const out: Array<{ang: number; r0: number; r1: number; w: number; cyan: boolean}> = [];
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (rng() - 0.5) * 0.06;
      const r0 = 110 + rng() * 160;
      const r1 = 980 + rng() * 480;
      const w = 2 + rng() * 14;
      out.push({ang, r0, r1, w, cyan: i % 5 === 0});
    }
    return out;
  }, [seed]);

  const shards = useMemo(() => {
    const rng = mulberry32(seed * 73 + 41);
    const out: Array<{x: number; y: number; r: number; rot: number; cyan: boolean}> = [];
    for (let i = 0; i < 24; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 160 + rng() * 520;
      out.push({
        x: Math.cos(ang) * dist,
        y: Math.sin(ang) * dist * 1.25,
        r: 10 + rng() * 28,
        rot: rng() * 360,
        cyan: i % 4 === 0,
      });
    }
    return out;
  }, [seed]);

  if (mode === 'none') return null;

  const p = Math.max(0, Math.min(1, progress));
  const cx = center[0] * 1080;
  const cy = center[1] * 1920;

  if (mode === 'star_glint') {
    // Rapid expand-snap scale curve across the 4-frame blackout cut
    const flareScale = 0.62 + Math.sin(p * Math.PI) * 0.85;
    const armLong = 520 * flareScale;
    const armShort = 310 * flareScale;
    const coreR = 26 + Math.sin(p * Math.PI) * 20;

    return (
      <AbsoluteFill
        style={{
          backgroundColor: '#020206',
          pointerEvents: 'none',
        }}
      >
        <svg width="1080" height="1920" viewBox="0 0 1080 1920">
          <defs>
            <radialGradient id="starGlintHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="18%" stopColor={accentHex} stopOpacity="0.92" />
              <stop offset="52%" stopColor={accentHex} stopOpacity="0.24" />
              <stop offset="100%" stopColor={accentHex} stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle diagonal energy slash echo cutting pitch-black frame */}
          <line
            x1={cx - 720}
            y1={cy + 340}
            x2={cx + 720}
            y2={cy - 340}
            stroke={accentHex}
            strokeWidth={4 + p * 6}
            opacity={0.34}
          />
          <line
            x1={cx - 720}
            y1={cy + 340}
            x2={cx + 720}
            y2={cy - 340}
            stroke="#ffffff"
            strokeWidth={1.8}
            opacity={0.82}
          />

          {/* Radial cyan halo */}
          <circle cx={cx} cy={cy} r={260 * flareScale} fill="url(#starGlintHalo)" />

          {/* Ultra-sharp 4-point star glint */}
          <polygon
            points={`
              ${cx},${cy - armShort}
              ${cx + 22 * flareScale},${cy - 22 * flareScale}
              ${cx + armLong},${cy}
              ${cx + 22 * flareScale},${cy + 22 * flareScale}
              ${cx},${cy + armShort}
              ${cx - 22 * flareScale},${cy + 22 * flareScale}
              ${cx - armLong},${cy}
              ${cx - 22 * flareScale},${cy - 22 * flareScale}
            `}
            fill={accentHex}
            opacity={0.95}
          />

          {/* White inner needle cross */}
          <polygon
            points={`
              ${cx},${cy - armShort * 0.78}
              ${cx + 10 * flareScale},${cy - 10 * flareScale}
              ${cx + armLong * 0.92},${cy}
              ${cx + 10 * flareScale},${cy + 10 * flareScale}
              ${cx},${cy + armShort * 0.78}
              ${cx - 10 * flareScale},${cy + 10 * flareScale}
              ${cx - armLong * 0.92},${cy}
              ${cx - 10 * flareScale},${cy - 10 * flareScale}
            `}
            fill="#ffffff"
          />

          {/* Anamorphic razor horizontal streak spanning full width */}
          <rect
            x={0}
            y={cy - 4.5 * flareScale}
            width={1080}
            height={9 * flareScale}
            fill={accentHex}
            opacity={0.55}
          />
          <rect
            x={0}
            y={cy - 1.6}
            width={1080}
            height={3.2}
            fill="#ffffff"
            opacity={0.95}
          />

          <circle cx={cx} cy={cy} r={coreR} fill="#ffffff" />
        </svg>
      </AbsoluteFill>
    );
  }

  // Ink Impact Frame: invert every other frame briefly for classic manga punch
  const invert = p < 0.36;
  const bg = invert ? '#07080f' : '#f7f9ff';
  const ink = invert ? '#f6fbff' : '#070910';

  return (
    <AbsoluteFill style={{backgroundColor: bg, pointerEvents: 'none'}}>
      <svg width="1080" height="1920" viewBox="0 0 1080 1920">
        {/* Radial manga speed-lines */}
        {rays.map((r, i) => {
          const x1 = cx + Math.cos(r.ang) * r.r0;
          const y1 = cy + Math.sin(r.ang) * r.r0 * 1.18;
          const x2 = cx + Math.cos(r.ang) * r.r1;
          const y2 = cy + Math.sin(r.ang) * r.r1 * 1.24;
          return (
            <polygon
              key={i}
              points={`
                ${x1},${y1}
                ${x2 + Math.cos(r.ang + 1.57) * r.w},${y2 + Math.sin(r.ang + 1.57) * r.w}
                ${x2 - Math.cos(r.ang + 1.57) * r.w},${y2 - Math.sin(r.ang + 1.57) * r.w}
              `}
              fill={r.cyan ? accentHex : ink}
              opacity={r.cyan ? 0.92 : 0.96}
            />
          );
        })}

        {/* Jagged electric manga shockwave ring */}
        <polygon
          points={Array.from({length: 24}, (_, i) => {
            const ang = (i / 24) * Math.PI * 2;
            const r = (i % 2 === 0 ? 290 : 145) * (0.9 + p * 0.45);
            return `${cx + Math.cos(ang) * r},${cy + Math.sin(ang) * r * 1.05}`;
          }).join(' ')}
          fill={accentHex}
          opacity={0.95}
          stroke={ink}
          strokeWidth={12}
        />

        {/* Crisp white/ink starburst inner core */}
        <polygon
          points={Array.from({length: 20}, (_, i) => {
            const ang = (i / 20) * Math.PI * 2 + 0.14;
            const r = (i % 2 === 0 ? 185 : 78) * (0.88 + p * 0.35);
            return `${cx + Math.cos(ang) * r},${cy + Math.sin(ang) * r}`;
          }).join(' ')}
          fill={secondaryHex}
        />

        {/* Dynamic stylized anime fighter silhouettes (left striking hero, right recoiling rival) */}
        <polygon
          points={`
            ${cx - 320},${cy + 360} ${cx - 210},${cy + 140} ${cx - 190},${cy + 45}
            ${cx - 235},${cy + 10} ${cx - 180},${cy - 22} ${cx - 215},${cy - 68}
            ${cx - 150},${cy - 48} ${cx - 125},${cy - 102} ${cx - 102},${cy - 36}
            ${cx - 65},${cy + 8} ${cx + 55},${cy - 42} ${cx - 58},${cy + 58}
            ${cx - 115},${cy + 210} ${cx - 155},${cy + 365}
          `}
          fill={ink}
        />
        <polygon
          points={`
            ${cx + 120},${cy + 335} ${cx + 95},${cy + 145} ${cx + 50},${cy + 35}
            ${cx + 92},${cy - 22} ${cx + 75},${cy - 98} ${cx + 128},${cy - 54}
            ${cx + 178},${cy - 105} ${cx + 172},${cy - 38} ${cx + 235},${cy - 48}
            ${cx + 190},${cy + 18} ${cx + 245},${cy + 98} ${cx + 185},${cy + 150}
            ${cx + 280},${cy + 350}
          `}
          fill={ink}
        />

        {/* Dominant diagonal cleave slash tearing across frame */}
        <polygon
          points={`${cx - 640},${cy + 460} ${cx + 640},${cy - 490} ${cx + 640},${cy - 442} ${cx - 640},${cy + 508}`}
          fill="#ffffff"
          stroke={accentHex}
          strokeWidth={10}
        />

        {/* Scattered high-contrast ink rock shards */}
        {shards.map((s, i) => (
          <polygon
            key={i}
            transform={`translate(${cx + s.x} ${cy + s.y}) rotate(${s.rot})`}
            points={`0,${-s.r} ${s.r * 0.85},${s.r * 0.35} ${-s.r * 0.5},${s.r * 0.85}`}
            fill={s.cyan ? accentHex : ink}
          />
        ))}
      </svg>
    </AbsoluteFill>
  );
};
