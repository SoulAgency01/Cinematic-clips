import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {BiomePremiumMistSpec, WorldFrameState} from '../types';

/**
 * Layers 9 & 10: Low-lying golden-hour volumetric lake/valley mist (NEVER white-washes sky!)
 * plus soft radial additive window/lantern optical bloom halos.
 */

const LAKE_MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAKE_MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  float mHash(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float mNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
      mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float n1 = mNoise(vec2(vUv.x * 4.5 + uTime * 0.06, vUv.y * 3.2 - uTime * 0.04));
    float n2 = mNoise(vec2(vUv.x * 8.2 - uTime * 0.04, vUv.y * 5.1 + uTime * 0.03));
    float edgeX = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
    float edgeY = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
    float alpha = edgeX * edgeY * (0.35 + 0.65 * (n1 * 0.6 + n2 * 0.4)) * uOpacity;
    gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.42));
  }
`;

const BLOOM_HALO_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p);
    float core = exp(-d * d * 7.5);
    float halo = exp(-d * 3.4) * 0.45;
    float mask = clamp((core + halo) * (1.0 - smoothstep(0.84, 1.0, d)), 0.0, 1.0);
    gl_FragColor = vec4(uColor * (0.9 + core * 0.9), mask * uIntensity);
  }
`;

export const VolumetricMistAndBloom: React.FC<{
  spec: BiomePremiumMistSpec;
  frameState: WorldFrameState;
}> = ({spec, frameState}) => {
  const {mistGeo, mistMat, haloGeo, haloMats} = useMemo(() => {
    const mGeo = new THREE.PlaneGeometry(34, 24);
    const mMat = new THREE.ShaderMaterial({
      vertexShader: LAKE_MIST_VERT,
      fragmentShader: LAKE_MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: {value: 0},
        uOpacity: {value: spec.mistOpacity},
        uColor: {value: new THREE.Color(spec.mistColorHex)},
      },
    });
    const hGeo = new THREE.PlaneGeometry(1, 1);
    const hMats = (spec.bloomPositions ?? []).map(
      (bp) =>
        new THREE.ShaderMaterial({
          vertexShader: LAKE_MIST_VERT,
          fragmentShader: BLOOM_HALO_FRAG,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uColor: {value: new THREE.Color(bp.colorHex)},
            uIntensity: {value: bp.intensity},
          },
        }),
    );
    return {mistGeo: mGeo, mistMat: mMat, haloGeo: hGeo, haloMats: hMats};
    // Rebuild halo array only when bloom count changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(spec.bloomPositions ?? []).length]);

  useEffect(() => {
    return () => {
      mistGeo.dispose();
      mistMat.dispose();
      haloGeo.dispose();
      haloMats.forEach((m) => m.dispose());
    };
  }, [mistGeo, mistMat, haloGeo, haloMats]);

  mistMat.uniforms.uTime.value = frameState.time;
  mistMat.uniforms.uOpacity.value = spec.mistOpacity;
  (mistMat.uniforms.uColor.value as THREE.Color).set(spec.mistColorHex);

  const pulse = 0.88 + 0.12 * Math.sin(frameState.time * 2.1);
  (spec.bloomPositions ?? []).forEach((bp, i) => {
    if (haloMats[i]) {
      (haloMats[i].uniforms.uColor.value as THREE.Color).set(bp.colorHex);
      haloMats[i].uniforms.uIntensity.value = bp.intensity * (pulse + (i % 2 === 0 ? 0.05 : -0.05));
    }
  });

  return (
    <group name="premium_mist_and_bloom">
      {/* Two gentle low-lying horizontal lake/valley mist planes (y = mistBaseY..+height) */}
      <mesh
        geometry={mistGeo}
        material={mistMat}
        position={[0, spec.mistBaseY, -10.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={6}
      />
      <mesh
        geometry={mistGeo}
        material={mistMat}
        position={[0, spec.mistBaseY + spec.mistHeight * 0.55, -14.5]}
        rotation={[-Math.PI / 2, 0, 0.35]}
        scale={[1.25, 0.85, 1]}
        renderOrder={6}
      />

      {/* Emissive window & lantern optical bloom halos */}
      {(spec.bloomPositions ?? []).map((bp, i) => (
        <mesh
          key={`bloom_${i}`}
          geometry={haloGeo}
          material={haloMats[i]}
          position={bp.position}
          scale={[bp.size, bp.size, 1]}
          renderOrder={7}
        />
      ))}
    </group>
  );
};
