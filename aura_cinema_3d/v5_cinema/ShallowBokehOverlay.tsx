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

export interface ShallowBokehOverlayProps {
  /** Bokeh strength [0..1] for 65-75mm tight portrait depth-of-field compression. */
  strength: number;
  /** Color tint for out-of-focus background lantern/arcane orbs. */
  orbHex?: string;
  /** Secondary orb color accent. */
  secondaryHex?: string;
  /** Deterministic focus center [0..1, 0..1]. */
  focus?: [number, number];
  /** Current frame (for gentle parallax shimmer). */
  frame?: number;
  seed?: number;
}

/**
 * Lightweight 2D shallow-DOF bokeh overlay emulating 65-75mm cinema lens compression
 * during screaming close-ups and eye-flare awakening reaction cuts with zero FBO cost.
 */
export const ShallowBokehOverlay: React.FC<ShallowBokehOverlayProps> = ({
  strength,
  orbHex = '#ffb45c',
  secondaryHex = '#5ce6ff',
  focus = [0.5, 0.44],
  frame = 0,
  seed = 31,
}) => {
  const s = Math.max(0, Math.min(1, strength));
  const orbs = useMemo(() => {
    const rng = mulberry32(seed * 41 + 7);
    return Array.from({length: 14}, (_, i) => {
      const edgeLeft = i % 2 === 0;
      const x = edgeLeft ? rng() * 0.28 : 0.72 + rng() * 0.28;
      const y = 0.06 + rng() * 0.88;
      const size = 64 + rng() * 140;
      const alpha = 0.14 + rng() * 0.26;
      return {x, y, size, alpha, alt: i % 3 === 0, phase: rng() * Math.PI * 2};
    });
  }, [seed]);

  if (s <= 0.02) return null;

  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      {/* Masked soft edge defocus */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backdropFilter: `blur(${(s * 7.5).toFixed(2)}px)`,
          WebkitMaskImage: `radial-gradient(ellipse 38% 30% at ${focus[0] * 100}% ${focus[1] * 100}%, transparent 0%, transparent 50%, black 92%)`,
          maskImage: `radial-gradient(ellipse 38% 30% at ${focus[0] * 100}% ${focus[1] * 100}%, transparent 0%, transparent 50%, black 92%)`,
        }}
      />

      {/* Cinematic portrait vignette framing */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 68% 58% at ${focus[0] * 100}% ${focus[1] * 100}%, rgba(0,0,0,0) 46%, rgba(8,12,26,${(s * 0.56).toFixed(3)}) 100%)`,
        }}
      />

      {/* Soft hexagonal/round bokeh orbs along frame edges */}
      {orbs.map((o, i) => {
        const driftY = Math.sin(frame * 0.03 + o.phase) * 14;
        const col = o.alt ? secondaryHex : orbHex;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: o.x * 1080 - o.size * 0.5,
              top: o.y * 1920 - o.size * 0.5 + driftY,
              width: o.size,
              height: o.size,
              borderRadius: '50%',
              background: `radial-gradient(circle, ${col}55 0%, ${col}33 58%, ${col}00 74%)`,
              border: `2px solid ${col}44`,
              opacity: o.alpha * s,
              filter: 'blur(3px)',
              mixBlendMode: 'screen',
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
