import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {AbsoluteFill} from 'remotion';
import {clamp01, smoothstep} from '../../combat/math/CurveMath';

export interface GroundStatusRingProps {
  position: [number, number, number];
  colorHex: string;
  radius?: number;
  intensity?: number;
  time?: number;
  visible?: boolean;
}

const STATUS_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STATUS_RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = atan(p.y, abs(p.x) < 0.0001 ? 0.0001 : p.x);

    float dMain = (r - 0.78) / 0.052;
    float dInner = (r - 0.58) / 0.032;
    float mainRing = exp(-dMain * dMain * 3.8);
    float innerRing = exp(-dInner * dInner * 4.5) * 0.45;
    float rotWave = 0.72 + 0.28 * sin(ang * 4.0 - uTime * 2.2);

    float mask = clamp((mainRing * rotWave + innerRing) * (1.0 - smoothstep(0.90, 1.0, r)), 0.0, 1.0);
    gl_FragColor = vec4(uColor * 1.15, mask * uOpacity);
  }
`;

/**
 * Optional soft glowing colored status ring hovering cleanly at y = 0.022m under
 * a character's feet (royal presence, alliance marker, or quiet aura indicator).
 */
export const GroundStatusRing: React.FC<GroundStatusRingProps> = ({
  position,
  colorHex,
  radius = 1.05,
  intensity = 0.55,
  time = 0,
  visible = true,
}) => {
  const {geo, mat} = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const shaderMat = new THREE.ShaderMaterial({
      vertexShader: STATUS_RING_VERT,
      fragmentShader: STATUS_RING_FRAG,
      uniforms: {
        uColor: {value: new THREE.Color(colorHex)},
        uTime: {value: 0},
        uOpacity: {value: 0.55},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return {geo: planeGeo, mat: shaderMat};
    // Keep one ShaderMaterial alive; update uniforms synchronously.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  const pulse = 0.84 + 0.16 * Math.sin(time * 2.4);
  (mat.uniforms.uColor.value as THREE.Color).set(colorHex);
  mat.uniforms.uTime.value = time;
  mat.uniforms.uOpacity.value = clamp01(intensity * pulse);

  const span = Math.max(0.5, radius) * 2;
  return (
    <mesh
      position={[position[0], 0.022, position[2]]}
      rotation={[-Math.PI / 2, 0, time * 0.25]}
      scale={[span, span, 1]}
      geometry={geo}
      material={mat}
      visible={visible && intensity > 0.01}
      renderOrder={3}
    />
  );
};

export interface BiomeTitleCardProps {
  rawFrame: number;
  startFrame: number;
  endFrame: number;
  title: string;
  subtitle?: string;
  accentHex?: string;
}

/**
 * Clean minimal lower-third location card introducing each peaceful biome.
 */
export const BiomeTitleCard: React.FC<BiomeTitleCardProps> = ({
  rawFrame,
  startFrame,
  endFrame,
  title,
  subtitle,
  accentHex = '#ffd27a',
}) => {
  if (rawFrame < startFrame || rawFrame > endFrame) return null;

  const p = clamp01((rawFrame - startFrame) / Math.max(1, endFrame - startFrame));
  const fadeIn = smoothstep(0.0, 0.22, p);
  const fadeOut = 1 - smoothstep(0.76, 1.0, p);
  const alpha = clamp01(fadeIn * fadeOut);
  const shiftY = (1 - fadeIn) * 14;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        justifyContent: 'flex-start',
        alignItems: 'flex-start',
        paddingLeft: 48,
        paddingTop: 148,
        opacity: alpha,
      }}
    >
      <div
        style={{
          transform: `translateY(${shiftY}px)`,
          padding: '10px 22px',
          backgroundColor: 'rgba(18, 22, 34, 0.72)',
          borderLeft: `4px solid ${accentHex}`,
          borderRadius: 4,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        }}
      >
        {subtitle && (
          <div
            style={{
              fontFamily: 'Georgia, serif',
              fontSize: 18,
              letterSpacing: 3,
              color: accentHex,
              textTransform: 'uppercase',
              marginBottom: 2,
            }}
          >
            {subtitle}
          </div>
        )}
        <div
          style={{
            fontFamily: 'Georgia, serif',
            fontWeight: 700,
            fontSize: 28,
            letterSpacing: 4,
            color: '#fff9ed',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </div>
      </div>
    </AbsoluteFill>
  );
};
