import React, {useMemo} from 'react';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';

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

export type MotionBlurMode = 'radial' | 'directional' | 'none';

export interface MotionBlurOverlayProps {
  mode: MotionBlurMode;
  /** Blur intensity [0..1]. Renders nothing when <= 0.01 or mode === 'none'. */
  intensity: number;
  /** Screen-space focus center [0..1, 0..1], default [0.5, 0.48]. */
  focus?: [number, number];
  /** Angle in degrees for directional dash streaks (0 = horizontal right, 90 = vertical). */
  angleDeg?: number;
  /** Tint hex for speed streaks & kinetic edge glow. */
  tintHex?: string;
  /** Frame seed for deterministic streak shimmer without random jitter. */
  seed?: number;
}

/**
 * Lightweight, zero-readback screen-space radial zoom & directional dash motion blur
 * overlay (deterministic SVG/CSS streaks + chromatic vignette). Avoids extra FBO
 * EffectComposer passes so Remotion ANGLE renders stay fast and OOM-safe on 8 GB RAM.
 */
export const MotionBlurPass: React.FC<MotionBlurOverlayProps> = ({
  mode,
  intensity,
  focus = [0.5, 0.48],
  angleDeg = -14,
  tintHex = '#66e4ff',
  seed = 11,
}) => {
  const clamped = Math.max(0, Math.min(1, intensity));

  const rays = useMemo(() => {
    const rng = mulberry32(seed * 97 + 13);
    const out: Array<{ang: number; rIn: number; rOut: number; width: number; alpha: number; tint: boolean}> = [];
    const count = 42;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.09;
      const rIn = 0.24 + rng() * 0.22;
      const rOut = 0.96 + rng() * 0.28;
      const width = 1.6 + rng() * 5.2;
      const alpha = 0.22 + rng() * 0.62;
      out.push({ang, rIn, rOut, width, alpha, tint: i % 3 === 0});
    }
    return out;
  }, [seed]);

  const dashLines = useMemo(() => {
    const rng = mulberry32(seed * 53 + 29);
    const out: Array<{y: number; x0: number; len: number; h: number; alpha: number; tint: boolean}> = [];
    for (let i = 0; i < 32; i++) {
      out.push({
        y: rng() * 1920,
        x0: rng() * 880 - 200,
        len: 280 + rng() * 760,
        h: 2.0 + rng() * 7.5,
        alpha: 0.16 + rng() * 0.50,
        tint: i % 2 === 0,
      });
    }
    return out;
  }, [seed]);

  if (mode === 'none' || clamped <= 0.01) return null;

  const fx = focus[0] * 1080;
  const fy = focus[1] * 1920;

  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      {/* Edge radial smear ring keeping focal hero razor-sharp */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            mode === 'radial'
              ? `radial-gradient(ellipse 42% 30% at ${focus[0] * 100}% ${focus[1] * 100}%, rgba(0,0,0,0) 0%, rgba(16,28,54,${(clamped * 0.28).toFixed(3)}) 66%, rgba(8,16,38,${(clamped * 0.58).toFixed(3)}) 100%)`
              : `linear-gradient(${angleDeg + 90}deg, rgba(10,18,40,${(clamped * 0.34).toFixed(3)}) 0%, rgba(0,0,0,0) 26%, rgba(0,0,0,0) 74%, rgba(10,18,40,${(clamped * 0.34).toFixed(3)}) 100%)`,
          backdropFilter: `blur(${(clamped * (mode === 'radial' ? 4.2 : 2.8)).toFixed(2)}px)`,
          WebkitMaskImage:
            mode === 'radial'
              ? `radial-gradient(ellipse 36% 24% at ${focus[0] * 100}% ${focus[1] * 100}%, transparent 0%, transparent 48%, black 88%)`
              : undefined,
          maskImage:
            mode === 'radial'
              ? `radial-gradient(ellipse 36% 24% at ${focus[0] * 100}% ${focus[1] * 100}%, transparent 0%, transparent 48%, black 88%)`
              : undefined,
        }}
      />

      {/* Crisp chromatic kinetic rim flash */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          boxShadow: `inset 0 0 ${Math.round(90 + clamped * 140)}px ${Math.round(clamped * 28)}px ${tintHex}44`,
          opacity: clamped * 0.85,
        }}
      />

      <svg
        width="1080"
        height="1920"
        viewBox="0 0 1080 1920"
        style={{position: 'absolute', inset: 0, mixBlendMode: 'screen'}}
      >
        {mode === 'radial' ? (
          <g opacity={clamped * 0.82}>
            {rays.map((r, i) => {
              const x1 = fx + Math.cos(r.ang) * r.rIn * 1080;
              const y1 = fy + Math.sin(r.ang) * r.rIn * 1160;
              const x2 = fx + Math.cos(r.ang) * r.rOut * 1180;
              const y2 = fy + Math.sin(r.ang) * r.rOut * 1260;
              const perpX = -Math.sin(r.ang) * r.width * (0.9 + clamped * 1.4);
              const perpY = Math.cos(r.ang) * r.width * (0.9 + clamped * 1.4);
              return (
                <polygon
                  key={i}
                  points={`${x1},${y1} ${x2 + perpX},${y2 + perpY} ${x2 - perpX},${y2 - perpY}`}
                  fill={r.tint ? tintHex : '#e6f7ff'}
                  opacity={r.alpha * (0.38 + clamped * 0.42)}
                />
              );
            })}
          </g>
        ) : (
          <g transform={`rotate(${angleDeg} 540 960)`} opacity={clamped}>
            {dashLines.map((l, i) => (
              <rect
                key={i}
                x={l.x0}
                y={l.y}
                width={l.len * (0.75 + clamped * 0.55)}
                height={l.h}
                rx={l.h * 0.5}
                fill={l.tint ? tintHex : '#e9f7ff'}
                opacity={l.alpha}
              />
            ))}
          </g>
        )}
      </svg>
    </AbsoluteFill>
  );
};

/**
 * Optional 3D additive GLSL dash-blur slipstream cone mounted behind a dashing actor.
 * Uses a bounded single-pass shader with zero loops (guaranteed X4000=0 on ANGLE).
 */
export function createDashBlurMaterial(colorHex: string, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: {value: new THREE.Color(colorHex)},
      uOpacity: {value: opacity},
      uPhase: {value: 0},
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPhase;
      varying vec2 vUv;
      void main() {
        float streak = sin(vUv.y * 44.0 + uPhase * 6.0) * 0.5 + 0.5;
        float sharp = smoothstep(0.68, 0.99, streak);
        float fadeX = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.45, 1.0, vUv.x));
        float fadeY = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
        float a = (sharp * 0.72 + 0.18) * fadeX * fadeY * uOpacity;
        vec3 col = mix(uColor, vec3(1.0), sharp * 0.65);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}
