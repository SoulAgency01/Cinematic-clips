import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {AuraMagicCircleSpec} from './types';

const COLOR_HEX: Record<AuraMagicCircleSpec['color'], string> = {
  cyan: '#1ee0ff',
  violet: '#a84dff',
  gold: '#ffc938',
  crimson: '#ff2f4b',
};

function makeRingTexture(hex: string, variant: 'outer' | 'inner'): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = hex;
  ctx.fillStyle = hex;
  ctx.shadowColor = hex;
  ctx.shadowBlur = 12;

  if (variant === 'outer') {
    // Double rim + radial tick marks + rune glyphs
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 206, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 4;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 186 : 196;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * 206, cy + Math.sin(a) * 206);
      ctx.stroke();
    }

    // Sacred rune glyph chevrons between outer rings
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 219, cy + Math.sin(a) * 219);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-6, 5);
      ctx.lineTo(0, -6);
      ctx.lineTo(6, 5);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 8);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Inner hexagram + interlocking triangles + sacred core ring
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 168, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.stroke();

    for (let tri = 0; tri < 2; tri++) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let v = 0; v < 3; v++) {
        const a = (v / 3) * Math.PI * 2 + (tri * Math.PI) / 3 - Math.PI / 2;
        const px = cx + Math.cos(a) * 165;
        const py = cy + Math.sin(a) * 165;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Core glowing sigil dot
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
      ctx.lineTo(cx + Math.cos(a) * 96, cy + Math.sin(a) * 96);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface MagicCircle3DProps {
  spec: AuraMagicCircleSpec;
  frame: number;
  fps: number;
}

export const MagicCircle3D: React.FC<MagicCircle3DProps> = ({spec, frame, fps}) => {
  const hex = COLOR_HEX[spec.color];
  const outerTex = useMemo(() => makeRingTexture(hex, 'outer'), [hex]);
  const innerTex = useMemo(() => makeRingTexture(hex, 'inner'), [hex]);

  useEffect(() => {
    return () => {
      outerTex.dispose();
      innerTex.dispose();
    };
  }, [outerTex, innerTex]);

  if (frame < spec.startFrame || frame > spec.endFrame) {
    return null;
  }

  const localF = frame - spec.startFrame;
  const durF = Math.max(1, spec.endFrame - spec.startFrame);
  const fadeIn = Math.min(1, localF / 8);
  const fadeOut = Math.min(1, (durF - localF) / 10);
  const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
  const expand = 0.25 + 0.75 * (1 - Math.pow(1 - fadeIn, 3));
  const tSec = localF / fps;
  const spin = spec.spinSpeed ?? 1.2;
  const intensity = spec.emissiveIntensity ?? 1.9;
  const boostColor = new THREE.Color(hex).multiplyScalar(intensity);

  return (
    <group position={[spec.position[0], spec.position[1] + 0.045, spec.position[2]]}>
      {/* Outer rune ring rotating clockwise */}
      <mesh rotation={[-Math.PI / 2, 0, tSec * spin]} scale={spec.radius * 2 * expand}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={outerTex}
          color={boostColor}
          transparent
          opacity={0.92 * alpha}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Inner hexagram ring counter-rotating */}
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, -tSec * spin * 1.45]} scale={spec.radius * 1.78 * expand}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={innerTex}
          color={boostColor}
          transparent
          opacity={0.95 * alpha}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Elevated third halo ring for dramatic ritual aura */}
      {(spec.rings ?? 3) >= 3 && (
        <mesh position={[0, 0.35 + Math.sin(tSec * 3.0) * 0.06, 0]} rotation={[-Math.PI / 2, 0, tSec * spin * 0.8]} scale={spec.radius * 1.15 * expand}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={outerTex}
            color={boostColor}
            transparent
            opacity={0.55 * alpha}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
};
