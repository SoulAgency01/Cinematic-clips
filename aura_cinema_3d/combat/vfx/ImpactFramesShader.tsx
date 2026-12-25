import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import {ActiveImpactFrameState, ImpactFrameStyle} from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Reusable WebGL fragment shader implementing all 5 anime impact-frame modes:
 *   0 = crimson_ink
 *   1 = inverted_xray
 *   2 = halftone_manga
 *   3 = electric_cyan_void
 *   4 = gold_divine_burst
 *
 * Single output assignment & clamped pow() bases to avoid ANGLE/FXC X4000 warnings.
 */
export const IMPACT_FRAME_GLSL = /* glsl */ `
  uniform sampler2D uDiffuse;
  uniform vec2 uResolution;
  uniform vec2 uFocus;
  uniform float uProgress;
  uniform float uIntensity;
  uniform float uSeed;
  uniform int uStyle;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  varying vec2 vUv;

  float impactHash(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.123);
    return fract(q.x * q.y);
  }

  float impactNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = impactHash(i);
    float b = impactHash(i + vec2(1.0, 0.0));
    float c = impactHash(i + vec2(0.0, 1.0));
    float d = impactHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec4 src = texture2D(uDiffuse, vUv);
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 d = (vUv - uFocus) * vec2(aspect, 1.0);
    float dist = length(d);
    float ang = atan(d.y, d.x);
    float luma = dot(src.rgb, vec3(0.299, 0.587, 0.114));

    vec3 outColor = src.rgb;
    float outAlpha = 1.0;

    float raySeed = floor(uSeed * 37.0 + uProgress * 4.0);
    float raysFine = impactNoise(vec2(ang * 24.0 + raySeed, 1.7));
    float raysBold = impactNoise(vec2(ang * 11.0 - raySeed * 0.5, 4.3));
    float radialSpikes = smoothstep(0.62, 0.88, raysBold * 0.65 + raysFine * 0.35);
    float clearCore = smoothstep(0.10, 0.34, dist);

    if (uStyle == 0) {
      // crimson_ink: stark B&W ink silhouette + blazing crimson radial bursts + eye focus ring
      float ink = smoothstep(0.32, 0.42, luma + (raysFine - 0.5) * 0.14);
      vec3 bw = mix(vec3(0.03, 0.01, 0.02), vec3(0.96, 0.94, 0.92), ink);
      float burst = radialSpikes * clearCore * smoothstep(0.16, 0.52, dist);
      float eyeRing = exp(-pow(max(0.0, abs(dist - (0.14 + uProgress * 0.06)) * 42.0), 1.6));
      vec3 crimson = mix(vec3(0.88, 0.04, 0.14), vec3(1.0, 0.24, 0.30), raysFine);
      outColor = mix(bw, crimson, clamp(burst * 0.92 + eyeRing * 0.78, 0.0, 1.0));
      outColor = mix(outColor, vec3(1.0), eyeRing * 0.35);
    } else if (uStyle == 1) {
      // inverted_xray: negative inversion + razor-white shock cracks + cyan focal glare
      vec3 inv = vec3(1.0) - src.rgb;
      float invLuma = dot(inv, vec3(0.299, 0.587, 0.114));
      vec3 xray = mix(vec3(0.02, 0.03, 0.06), vec3(0.82, 0.96, 1.0), pow(max(0.0, invLuma), 1.15));
      float crackNoise = abs(impactNoise(vec2(ang * 14.0 + raySeed, dist * 7.5)) - 0.5);
      float cracks = (1.0 - smoothstep(0.0, 0.045, crackNoise)) * smoothstep(0.08, 0.22, dist);
      float glare = exp(-dist * 7.5) * 0.65;
      outColor = xray + vec3(0.92, 0.99, 1.0) * cracks * 0.95 + vec3(0.35, 0.90, 1.0) * glare;
    } else if (uStyle == 2) {
      // halftone_manga: Ben-Day dot grid + harsh ink hatching + starburst frame
      vec2 grid = vUv * vec2(uResolution.x / 10.0, uResolution.y / 10.0);
      float dotDist = length(fract(grid) - 0.5);
      float dotRadius = clamp((1.0 - luma) * 0.62, 0.08, 0.48);
      float dots = 1.0 - smoothstep(dotRadius - 0.06, dotRadius + 0.04, dotDist);
      float hatch = smoothstep(0.68, 0.85, sin((vUv.x * 1.1 + vUv.y * 0.7) * 190.0) * 0.5 + 0.5);
      vec3 paper = vec3(0.97, 0.95, 0.90);
      vec3 inkCol = vec3(0.05, 0.05, 0.07);
      float inkMask = clamp(dots * 0.78 + (1.0 - smoothstep(0.28, 0.38, luma)) * 0.55 + hatch * clearCore * 0.28, 0.0, 1.0);
      float starBorder = smoothstep(0.46, 0.66, dist + raysBold * 0.16);
      outColor = mix(paper, inkCol, clamp(inkMask + starBorder * radialSpikes * 0.85, 0.0, 1.0));
    } else if (uStyle == 3) {
      // electric_cyan_void: crushed pitch-black vignette + jagged electric-cyan lightning cuts
      float voidMask = smoothstep(0.18, 0.70, dist);
      vec3 baseDark = mix(src.rgb * 1.15, vec3(0.005, 0.015, 0.04), voidMask * 0.88);
      float zig = impactNoise(vec2(ang * 9.0 + raySeed, dist * 16.0 - uProgress * 6.0));
      float boltLine = (1.0 - smoothstep(0.0, 0.04, abs(zig - 0.5))) * smoothstep(0.11, 0.28, dist);
      vec3 cyan = mix(uPrimaryColor, vec3(0.82, 0.98, 1.0), boltLine);
      outColor = baseDark + cyan * boltLine * 1.35 + uAccentColor * exp(-pow(max(0.0, abs(dist - 0.20) * 28.0), 1.5)) * 0.55;
    } else {
      // gold_divine_burst: solar-gold corona rings + stark dark inner silhouette ring
      float ring1 = exp(-pow(max(0.0, abs(dist - (0.18 + uProgress * 0.08)) * 30.0), 1.7));
      float ring2 = exp(-pow(max(0.0, abs(dist - (0.34 + uProgress * 0.14)) * 22.0), 1.7));
      float innerDarkRing = exp(-pow(max(0.0, abs(dist - 0.12) * 26.0), 1.5));
      vec3 graded = mix(vec3(0.07, 0.04, 0.01), vec3(1.0, 0.86, 0.36), smoothstep(0.24, 0.78, luma));
      vec3 corona = vec3(1.0, 0.78, 0.22) * (ring1 * 1.1 + ring2 * 0.7 + radialSpikes * clearCore * 0.65);
      outColor = mix(graded + corona, vec3(0.06, 0.03, 0.01), innerDarkRing * 0.78);
    }

    outColor = mix(src.rgb, clamp(outColor, 0.0, 1.0), clamp(uIntensity, 0.0, 1.0));
    gl_FragColor = vec4(outColor, outAlpha);
  }
`;

interface SpikeData {
  angleDeg: number;
  innerR: number;
  outerR: number;
  halfWidthDeg: number;
  colorKind: 'ink' | 'primary' | 'white';
}

interface BoltPathData {
  d: string;
  strokeWidth: number;
  opacity: number;
}

const STYLE_SEED_OFFSET: Record<ImpactFrameStyle, number> = {
  crimson_ink: 1013,
  inverted_xray: 2029,
  halftone_manga: 3049,
  electric_cyan_void: 4073,
  gold_divine_burst: 5099,
};

function generateRadialSpikes(
  seed: number,
  count: number,
  minInner: number,
  maxInner: number,
  outerR: number,
  maxHalfWidthDeg: number,
): SpikeData[] {
  const rng = mulberry32(seed);
  const out: SpikeData[] = [];
  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * 360 + (rng() - 0.5) * (240 / count);
    const innerR = minInner + rng() * (maxInner - minInner);
    const rOuter = outerR + rng() * 140;
    const hw = 0.7 + rng() * maxHalfWidthDeg;
    const pick = rng();
    out.push({
      angleDeg: baseAngle,
      innerR,
      outerR: rOuter,
      halfWidthDeg: hw,
      colorKind: pick < 0.45 ? 'ink' : pick < 0.8 ? 'primary' : 'white',
    });
  }
  return out;
}

function generateFractureBolts(
  seed: number,
  count: number,
  cx: number,
  cy: number,
  startR: number,
  endR: number,
  jitterScale: number,
  baseStroke: number,
): BoltPathData[] {
  const rng = mulberry32(seed);
  const paths: BoltPathData[] = [];
  for (let i = 0; i < count; i++) {
    const baseAng = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const r0 = startR + rng() * 65;
    const r1 = endR + rng() * 240;
    const segs = 7;
    let d = '';
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const r = r0 + (r1 - r0) * t;
      const lateral = s === 0 ? 0 : (rng() - 0.5) * jitterScale * (0.4 + t * 1.15);
      const x = cx + Math.cos(baseAng) * r - Math.sin(baseAng) * lateral;
      const y = cy + Math.sin(baseAng) * r + Math.cos(baseAng) * lateral;
      d += s === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    paths.push({
      d,
      strokeWidth: baseStroke * (0.55 + rng() * 1.15),
      opacity: 0.65 + rng() * 0.35,
    });
  }
  return paths;
}

function wedgePath(cx: number, cy: number, sp: SpikeData): string {
  const a0 = ((sp.angleDeg - sp.halfWidthDeg) * Math.PI) / 180;
  const a1 = ((sp.angleDeg + sp.halfWidthDeg) * Math.PI) / 180;
  const am = (sp.angleDeg * Math.PI) / 180;
  const xTip = cx + Math.cos(am) * sp.innerR;
  const yTip = cy + Math.sin(am) * sp.innerR;
  const xL = cx + Math.cos(a0) * sp.outerR;
  const yL = cy + Math.sin(a0) * sp.outerR;
  const xR = cx + Math.cos(a1) * sp.outerR;
  const yR = cy + Math.sin(a1) * sp.outerR;
  return `M ${xTip.toFixed(1)} ${yTip.toFixed(1)} L ${xL.toFixed(1)} ${yL.toFixed(1)} L ${xR.toFixed(1)} ${yR.toFixed(1)} Z`;
}

export const ImpactFramesOverlay: React.FC<{
  activeImpact?: ActiveImpactFrameState;
  rawFrame: number;
}> = ({activeImpact, rawFrame}) => {
  const style = activeImpact?.style;
  const localFrame = activeImpact?.localFrame ?? 0;
  const durationFrames = Math.max(1, activeImpact?.durationFrames ?? 3);
  const intensity = clamp(activeImpact?.intensity ?? 0, 0, 1);

  // Screen focal center derived deterministically from impact world point
  const focusXNorm = clamp(0.5 + (activeImpact?.focusPoint[0] ?? 0) * 0.04, 0.34, 0.66);
  const focusYNorm = clamp(0.46 - ((activeImpact?.focusPoint[1] ?? 1.2) - 1.2) * 0.075, 0.30, 0.62);
  const viewW = 1920;
  const viewH = 1080;
  const cx = focusXNorm * viewW;
  const cy = focusYNorm * viewH;

  // Step seed slightly per impact frame for hand-drawn anime animation feel (zero flicker noise!)
  const animStep = Math.floor(localFrame);
  const baseSeed = style ? STYLE_SEED_OFFSET[style] + Math.floor(rawFrame * 0.5) * 19 + animStep * 131 : 1;

  const geometry = useMemo(() => {
    if (!style) return null;
    if (style === 'crimson_ink') {
      return {
        spikes: generateRadialSpikes(baseSeed, 44, 145, 360, 1320, 2.7),
        bolts: generateFractureBolts(baseSeed + 7, 10, cx, cy, 135, 920, 52, 4.2),
      };
    }
    if (style === 'inverted_xray') {
      return {
        spikes: generateRadialSpikes(baseSeed, 28, 175, 420, 1300, 1.3),
        bolts: generateFractureBolts(baseSeed + 13, 18, cx, cy, 105, 1040, 88, 3.8),
      };
    }
    if (style === 'halftone_manga') {
      return {
        spikes: generateRadialSpikes(baseSeed, 52, 230, 480, 1380, 3.4),
        bolts: generateFractureBolts(baseSeed + 19, 12, cx, cy, 190, 980, 36, 2.8),
      };
    }
    if (style === 'electric_cyan_void') {
      return {
        spikes: generateRadialSpikes(baseSeed, 24, 210, 420, 1320, 1.8),
        bolts: generateFractureBolts(baseSeed + 23, 16, cx, cy, 95, 980, 118, 4.8),
      };
    }
    return {
      spikes: generateRadialSpikes(baseSeed, 40, 165, 380, 1360, 2.9),
      bolts: generateFractureBolts(baseSeed + 29, 12, cx, cy, 150, 920, 42, 3.4),
    };
  }, [style, baseSeed, cx, cy]);

  if (!activeImpact || intensity <= 0.01 || !style || !geometry) {
    return null;
  }

  const p = clamp(localFrame / Math.max(1, durationFrames - 1), 0, 1);
  // Crisp anime snap envelope: punch strongest on frame 0-1, stay bold & readable, release cleanly
  const snapOpacity = clamp(intensity * (1 - p * 0.24), 0, 0.96);
  const ringExpand = 1 + p * 0.34;
  const fxPct = (focusXNorm * 100).toFixed(1);
  const fyPct = (focusYNorm * 100).toFixed(1);

  if (style === 'crimson_ink') {
    return (
      <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: snapOpacity}}>
        {/* Stark high-contrast B&W ink silhouette backdrop */}
        <AbsoluteFill
          style={{
            backdropFilter: 'grayscale(1) contrast(3.6) brightness(1.06)',
            WebkitBackdropFilter: 'grayscale(1) contrast(3.6) brightness(1.06)',
          }}
        />
        {/* Blazing crimson ink border vignette leaving crisp readable center */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(255,255,255,0) 16%, rgba(225,16,42,0.18) 42%, rgba(16,2,6,0.74) 86%, rgba(8,0,2,0.92) 100%)`,
          }}
        />
        <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          <defs>
            <filter id="impCrimsonGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* Alternating black ink & blazing crimson radial slash bursts */}
          {geometry.spikes.map((sp, i) => {
            const fill =
              sp.colorKind === 'ink'
                ? '#0a0204'
                : sp.colorKind === 'primary'
                  ? '#ff1a3c'
                  : '#fff4f5';
            return (
              <path
                key={i}
                d={wedgePath(cx, cy, sp)}
                fill={fill}
                opacity={sp.colorKind === 'white' ? 0.88 : 0.94}
              />
            );
          })}
          {/* Jagged crimson ink slash cuts + asymmetric manga clash cross-star (no target bullseye!) */}
          <g filter="url(#impCrimsonGlow)">
            {geometry.bolts.map((b, i) => (
              <path
                key={i}
                d={b.d}
                fill="none"
                stroke={i % 2 === 0 ? '#ff2442' : '#ffffff'}
                strokeWidth={b.strokeWidth}
                strokeLinecap="round"
                opacity={b.opacity}
              />
            ))}
            <g transform={`translate(${cx} ${cy}) rotate(-18) scale(${ringExpand.toFixed(3)})`}>
              <polygon points="0,-245 7,-14 310,0 7,14 0,245 -7,14 -310,0 -7,-14" fill="#ff1d3a" opacity={0.9} />
              <polygon points="0,-165 4,-9 215,0 4,9 0,165 -4,9 -215,0 -4,-9" fill="#ffffff" opacity={0.95} />
            </g>
          </g>
        </svg>
      </AbsoluteFill>
    );
  }

  if (style === 'inverted_xray') {
    return (
      <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: snapOpacity}}>
        {/* Pitch-black negative inversion flash (0.92 avoids muddy pure-flat wash) */}
        <AbsoluteFill
          style={{
            backdropFilter: 'invert(0.92) contrast(1.88) saturate(0.22) brightness(0.90)',
            WebkitBackdropFilter: 'invert(0.92) contrast(1.88) saturate(0.22) brightness(0.90)',
          }}
        />
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(160,248,255,0.28) 0%, rgba(12,24,38,0.18) 28%, rgba(2,4,10,0.84) 90%)`,
          }}
        />
        <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          <defs>
            <filter id="impXrayGlow" x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* Razor-white shock needles */}
          {geometry.spikes.map((sp, i) => (
            <path
              key={i}
              d={wedgePath(cx, cy, sp)}
              fill={sp.colorKind === 'ink' ? '#040812' : '#eefbff'}
              opacity={sp.colorKind === 'ink' ? 0.72 : 0.85}
            />
          ))}
          {/* Fracture crack network */}
          <g filter="url(#impXrayGlow)">
            {geometry.bolts.map((b, i) => (
              <path
                key={i}
                d={b.d}
                fill="none"
                stroke={i % 3 === 0 ? '#68f2ff' : '#ffffff'}
                strokeWidth={b.strokeWidth}
                strokeLinejoin="miter"
                opacity={b.opacity}
              />
            ))}
          </g>
          {/* Cyan/white focal cross-glare star */}
          <g transform={`translate(${cx} ${cy}) scale(${ringExpand.toFixed(3)})`}>
            <polygon points="0,-240 8,-14 290,0 8,14 0,240 -8,14 -290,0 -8,-14" fill="#ffffff" opacity={0.86} />
            <circle cx={0} cy={0} r={82} fill="none" stroke="#6df4ff" strokeWidth={5} opacity={0.9} />
          </g>
        </svg>
      </AbsoluteFill>
    );
  }

  if (style === 'halftone_manga') {
    return (
      <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: snapOpacity}}>
        {/* Harsh manga ink grayscale */}
        <AbsoluteFill
          style={{
            backdropFilter: 'grayscale(1) contrast(2.9) brightness(1.10)',
            WebkitBackdropFilter: 'grayscale(1) contrast(2.9) brightness(1.10)',
          }}
        />
        {/* Classic Ben-Day halftone dot screen around margins, keeping center crisp */}
        <AbsoluteFill
          style={{
            backgroundImage: 'radial-gradient(rgba(10,10,14,0.88) 2.2px, transparent 2.8px)',
            backgroundSize: '12px 12px',
            WebkitMaskImage: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(0,0,0,0) 18%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.95) 84%)`,
            maskImage: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(0,0,0,0) 18%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.95) 84%)`,
          }}
        />
        {/* Angled comic ink hatching overlay on far corners */}
        <AbsoluteFill
          style={{
            backgroundImage:
              'repeating-linear-gradient(-34deg, rgba(12,12,16,0.52) 0px, rgba(12,12,16,0.52) 2px, transparent 2px, transparent 9px)',
            WebkitMaskImage: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(0,0,0,0) 32%, rgba(0,0,0,0.75) 88%)`,
            maskImage: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(0,0,0,0) 32%, rgba(0,0,0,0.75) 88%)`,
          }}
        />
        <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          {/* Starburst comic frame border */}
          {geometry.spikes.map((sp, i) => (
            <path
              key={i}
              d={wedgePath(cx, cy, sp)}
              fill={sp.colorKind === 'white' ? '#fbf8ee' : '#09090d'}
              opacity={sp.colorKind === 'white' ? 0.9 : 0.95}
            />
          ))}
          {geometry.bolts.map((b, i) => (
            <path
              key={i}
              d={b.d}
              fill="none"
              stroke="#09090d"
              strokeWidth={b.strokeWidth * 1.1}
              opacity={0.78}
            />
          ))}
          <rect
            x={16}
            y={16}
            width={1888}
            height={1048}
            fill="none"
            stroke="#09090d"
            strokeWidth={18}
          />
          <circle cx={cx} cy={cy} r={148 * ringExpand} fill="none" stroke="#0b0b10" strokeWidth={5} strokeDasharray="34 16" opacity={0.82} />
        </svg>
      </AbsoluteFill>
    );
  }

  if (style === 'electric_cyan_void') {
    return (
      <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: snapOpacity}}>
        {/* Crushed dark backdrop keeping glowing hero silhouette sharp */}
        <AbsoluteFill
          style={{
            backdropFilter: 'grayscale(0.65) contrast(2.35) brightness(0.62)',
            WebkitBackdropFilter: 'grayscale(0.65) contrast(2.35) brightness(0.62)',
          }}
        />
        {/* Pitch-black void vignette with crystal center aperture */}
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(28,225,255,0.16) 0%, rgba(1,8,20,0.42) 26%, rgba(1,3,10,0.90) 76%, rgba(0,1,6,0.96) 100%)`,
          }}
        />
        <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
          <defs>
            <filter id="impVoidCyan" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="7" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* Void ink razor spikes */}
          {geometry.spikes.map((sp, i) => (
            <path
              key={i}
              d={wedgePath(cx, cy, sp)}
              fill={sp.colorKind === 'ink' ? '#01040c' : sp.colorKind === 'primary' ? '#12d8ff' : '#d8fbff'}
              opacity={sp.colorKind === 'ink' ? 0.85 : 0.72}
            />
          ))}
          {/* Outer glowing electric-cyan ink lightning cuts */}
          <g filter="url(#impVoidCyan)">
            {geometry.bolts.map((b, i) => (
              <path
                key={i}
                d={b.d}
                fill="none"
                stroke="#18e6ff"
                strokeWidth={b.strokeWidth * 1.4}
                strokeLinejoin="miter"
                opacity={b.opacity}
              />
            ))}
          </g>
          {/* Inner razor white lightning cores */}
          {geometry.bolts.map((b, i) => (
            <path
              key={`core-${i}`}
              d={b.d}
              fill="none"
              stroke="#f0fdff"
              strokeWidth={Math.max(1.4, b.strokeWidth * 0.48)}
              strokeLinejoin="miter"
              opacity={0.95}
            />
          ))}
          <circle cx={cx} cy={cy} r={126 * ringExpand} fill="none" stroke="#2aeaff" strokeWidth={5.5} opacity={0.92} />
          <circle cx={cx} cy={cy} r={134 * ringExpand} fill="none" stroke="#eaffff" strokeWidth={1.8} opacity={0.95} />
        </svg>
      </AbsoluteFill>
    );
  }

  // gold_divine_burst
  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden', opacity: snapOpacity}}>
      <AbsoluteFill
        style={{
          backdropFilter: 'contrast(2.1) saturate(1.38) sepia(0.42) brightness(1.0)',
          WebkitBackdropFilter: 'contrast(2.1) saturate(1.38) sepia(0.42) brightness(1.0)',
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${fxPct}% ${fyPct}%, rgba(255,232,128,0.22) 0%, rgba(255,172,36,0.26) 28%, rgba(24,10,2,0.82) 86%, rgba(10,4,1,0.92) 100%)`,
        }}
      />
      <svg viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, width: '100%', height: '100%'}}>
        <defs>
          <filter id="impGoldGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* Solar-gold sun-flare rays */}
        {geometry.spikes.map((sp, i) => (
          <path
            key={i}
            d={wedgePath(cx, cy, sp)}
            fill={sp.colorKind === 'ink' ? '#160902' : sp.colorKind === 'primary' ? '#ffba26' : '#fff6cf'}
            opacity={sp.colorKind === 'ink' ? 0.88 : 0.9}
          />
        ))}
        {/* Blinding solar-gold corona rings */}
        <g filter="url(#impGoldGlow)">
          <circle cx={cx} cy={cy} r={205 * ringExpand} fill="none" stroke="#ffd85e" strokeWidth={18} opacity={0.86} />
          <circle cx={cx} cy={cy} r={345 * ringExpand} fill="none" stroke="#ff9a1f" strokeWidth={9} opacity={0.75} />
          <circle cx={cx} cy={cy} r={465 * ringExpand} fill="none" stroke="#fff2c2" strokeWidth={3.5} opacity={0.62} />
          {geometry.bolts.map((b, i) => (
            <path
              key={i}
              d={b.d}
              fill="none"
              stroke={i % 2 === 0 ? '#ffe072' : '#ffffff'}
              strokeWidth={b.strokeWidth}
              opacity={0.78}
            />
          ))}
        </g>
        {/* Stark dark obsidian inner silhouette ring framing the strike */}
        <circle cx={cx} cy={cy} r={126 * ringExpand} fill="none" stroke="#120701" strokeWidth={16} opacity={0.92} />
        <circle cx={cx} cy={cy} r={116 * ringExpand} fill="none" stroke="#fff9de" strokeWidth={3} opacity={0.96} />
      </svg>
    </AbsoluteFill>
  );
};
