import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {BreathMistWindow} from '../types';
import {Vec3Tuple} from '../../combat/types';
import {
  clamp01,
  hashString,
  mulberry32,
  smoothstep01,
} from '../../combat/vfx/ElementalThemes';

export interface BreathMistAndAuraProps {
  rawFrame: number;
  window: BreathMistWindow;
  speakerPos: Vec3Tuple;
  speakerRotY: number;
  speakerScale?: number;
  vfxAnimTime: number;
}

const MIST_PUFF_COUNT = 16;

const MIST_PUFF_VERT = /* glsl */ `
  attribute vec4 aPuffParam; // x: scale, y: rollRad, z: lifeP, w: seed
  attribute float aPuffAlpha;
  varying vec2 vUv;
  varying vec4 vPuffParam;
  varying float vPuffAlpha;

  void main() {
    vUv = uv;
    vPuffParam = aPuffParam;
    vPuffAlpha = aPuffAlpha;

    vec4 worldCenter = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
      worldCenter = modelMatrix * instanceMatrix * worldCenter;
    #else
      worldCenter = modelMatrix * worldCenter;
    #endif

    vec4 mvCenter = viewMatrix * worldCenter;
    float c = cos(aPuffParam.y);
    float s = sin(aPuffParam.y);
    vec2 rotPos = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aPuffParam.x;
    mvCenter.xy += rotPos;

    gl_Position = projectionMatrix * mvCenter;
  }
`;

const MIST_PUFF_FRAG = /* glsl */ `
  uniform vec3 uTintColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vPuffParam;
  varying float vPuffAlpha;

  float bmHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float bmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = bmHash21(i);
    float b = bmHash21(i + vec2(1.0, 0.0));
    float c = bmHash21(i + vec2(0.0, 1.0));
    float d = bmHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float bmFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * bmNoise(p);
      p = p * 2.03 + vec2(3.1, 4.7);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float lifeP = clamp(vPuffParam.z, 0.0, 1.0);
    float seed = vPuffParam.w;

    float wisp = bmFbm3(p * 1.9 + vec2(seed * 13.7 + uTime * 0.65, -uTime * 0.9 - lifeP * 1.4));
    float radial = smoothstep(1.0, 0.14, r + (wisp - 0.5) * 0.32);
    float softCore = smoothstep(0.65, 0.0, r) * (0.65 + wisp * 0.35);

    vec3 col = mix(uTintColor, uCoreColor, clamp(softCore * 0.72 + wisp * 0.25, 0.0, 1.0));
    float alpha = clamp(radial * (0.48 + wisp * 0.52) * vPuffAlpha, 0.0, 0.58);
    gl_FragColor = vec4(col * 1.18, alpha);
  }
`;

const PRESSURE_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PRESSURE_RING_FRAG = /* glsl */ `
  uniform vec3 uTintColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  float prHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float prNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = prHash21(i);
    float b = prHash21(i + vec2(1.0, 0.0));
    float c = prHash21(i + vec2(0.0, 1.0));
    float d = prHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float prFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * prNoise(p);
      p = p * 2.07 + vec2(1.3, 8.9);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float safeX = abs(p.x) < 0.0001 ? 0.0001 : p.x;
    float ang = atan(p.y, safeX);

    float swirlA = prFbm3(vec2(ang * 2.2 - uTime * 1.45 + r * 3.2, r * 4.5 - uTime * 0.9));
    float swirlB = prFbm3(vec2(ang * 3.0 + uTime * 1.15 - r * 2.4, r * 3.2 + uTime * 0.7));

    float dInner = (r - 0.44) / 0.048;
    float dOuter = (r - 0.76) / 0.055;
    float dCrisp = (r - 0.77) / 0.015;
    float innerRing = exp(-dInner * dInner * 3.5) * (0.45 + swirlA * 0.75);
    float outerRing = exp(-dOuter * dOuter * 3.2) * (0.42 + swirlB * 0.85);
    float crispEdge = exp(-dCrisp * dCrisp * 4.5) * smoothstep(0.38, 0.78, swirlB);

    float wisps = smoothstep(0.40, 0.82, swirlA * 0.6 + swirlB * 0.4) * (1.0 - smoothstep(0.68, 0.96, r)) * smoothstep(0.24, 0.48, r);
    float mask = clamp(innerRing * 0.62 + outerRing * 0.68 + wisps * 0.36 + crispEdge * 0.55, 0.0, 1.0);

    vec3 col = mix(uTintColor, uCoreColor, clamp(crispEdge * 0.8 + innerRing * 0.35, 0.0, 1.0));
    float alpha = clamp(mask * (1.0 - smoothstep(0.88, 1.0, r)) * uOpacity * 0.62, 0.0, 0.68);
    gl_FragColor = vec4(col * 1.25, alpha);
  }
`;

interface MistPuffSeed {
  phaseOffset: number;
  lateralDrift: number;
  riseHeight: number;
  forwardReach: number;
  rollBase: number;
  rollSpeed: number;
  sizeStart: number;
  sizeEnd: number;
  swirlAmp: number;
  seedVal: number;
}

function buildMistSeeds(seed: number): MistPuffSeed[] {
  const rng = mulberry32(seed);
  const out: MistPuffSeed[] = [];
  for (let i = 0; i < MIST_PUFF_COUNT; i++) {
    out.push({
      phaseOffset: i / MIST_PUFF_COUNT + rng() * 0.04,
      lateralDrift: (rng() - 0.5) * 0.24,
      riseHeight: 0.14 + rng() * 0.24,
      forwardReach: 0.42 + rng() * 0.58,
      rollBase: rng() * Math.PI * 2,
      rollSpeed: (rng() - 0.5) * 1.4,
      sizeStart: 0.11 + rng() * 0.06,
      sizeEnd: 0.34 + rng() * 0.16,
      swirlAmp: 0.03 + rng() * 0.045,
      seedVal: rng(),
    });
  }
  return out;
}

const _mPos = new THREE.Vector3();
const _mQuat = new THREE.Quaternion();
const _mScale = new THREE.Vector3(1, 1, 1);
const _mMat4 = new THREE.Matrix4();
const _coreFrostColor = new THREE.Color('#f0fbff');

export const BreathMistAndAura: React.FC<BreathMistAndAuraProps> = ({
  rawFrame,
  window,
  speakerPos,
  speakerRotY,
  speakerScale = 1.0,
  vfxAnimTime,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const mistMeshRef = useRef<THREE.InstancedMesh>(null);
  const groundRingRef = useRef<THREE.Mesh>(null);

  const puffSeeds = useMemo(
    () => buildMistSeeds(hashString(window.speakerId || 'vaelen') ^ 0x243f6a88),
    [window.speakerId],
  );

  const assets = useMemo(() => {
    const puffGeo = new THREE.PlaneGeometry(1, 1);
    const paramData = new Float32Array(MIST_PUFF_COUNT * 4);
    const alphaData = new Float32Array(MIST_PUFF_COUNT);
    const paramAttr = new THREE.InstancedBufferAttribute(paramData, 4);
    const alphaAttr = new THREE.InstancedBufferAttribute(alphaData, 1);
    puffGeo.setAttribute('aPuffParam', paramAttr);
    puffGeo.setAttribute('aPuffAlpha', alphaAttr);

    const mistMat = new THREE.ShaderMaterial({
      vertexShader: MIST_PUFF_VERT,
      fragmentShader: MIST_PUFF_FRAG,
      uniforms: {
        uTintColor: {value: new THREE.Color('#a8ecff')},
        uCoreColor: {value: new THREE.Color('#f0fbff')},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const ringGeo = new THREE.PlaneGeometry(1, 1);
    const ringMat = new THREE.ShaderMaterial({
      vertexShader: PRESSURE_RING_VERT,
      fragmentShader: PRESSURE_RING_FRAG,
      uniforms: {
        uTintColor: {value: new THREE.Color('#a8ecff')},
        uCoreColor: {value: new THREE.Color('#f0fbff')},
        uTime: {value: 0},
        uOpacity: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    return {
      puffGeo,
      paramData,
      alphaData,
      paramAttr,
      alphaAttr,
      mistMat,
      ringGeo,
      ringMat,
    };
  }, []);

  useEffect(() => {
    const mist = mistMeshRef.current;
    return () => {
      mist?.dispose();
      assets.puffGeo.dispose();
      assets.mistMat.dispose();
      assets.ringGeo.dispose();
      assets.ringMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const mistMesh = mistMeshRef.current;
    const groundRing = groundRingRef.current;
    if (!root || !mistMesh || !groundRing) return;

    const active = rawFrame >= window.startFrame && rawFrame <= window.endFrame;
    root.visible = active;
    if (!active) return;

    const span = Math.max(1, window.endFrame - window.startFrame);
    const progress = clamp01((rawFrame - window.startFrame) / span);
    const scale = Math.max(0.4, speakerScale);
    const tintHex = window.tintHex || '#a8ecff';

    const fwdX = Math.sin(speakerRotY);
    const fwdZ = Math.cos(speakerRotY);
    const rightX = Math.cos(speakerRotY);
    const rightZ = -Math.sin(speakerRotY);

    // Mouth origin positioned directly in front of sculpted anime head mouth anchor
    const mouthX = speakerPos[0] + fwdX * (0.31 * scale);
    const mouthY = speakerPos[1] + 2.16 * scale;
    const mouthZ = speakerPos[2] + fwdZ * (0.31 * scale);

    const winFadeIn = smoothstep01(0.0, 0.14, progress);
    const winFadeOut = 1.0 - smoothstep01(0.76, 1.0, progress);
    const mistMasterAlpha = clamp01(winFadeIn * winFadeOut);

    assets.mistMat.uniforms.uTintColor.value.set(tintHex);
    assets.mistMat.uniforms.uCoreColor.value.copy(_coreFrostColor);
    assets.mistMat.uniforms.uTime.value = vfxAnimTime;

    for (let i = 0; i < MIST_PUFF_COUNT; i++) {
      const s = puffSeeds[i];
      // Two gentle exhale swells across the spoken window
      const cycle = (progress * 1.65 + s.phaseOffset) % 1.0;
      const easeOut = 1.0 - Math.pow(1.0 - cycle, 1.9);

      const swirlLat = Math.sin(cycle * Math.PI * 2.0 + vfxAnimTime * 2.4 + i) * s.swirlAmp;
      const px =
        mouthX +
        fwdX * (0.04 + easeOut * s.forwardReach) * scale +
        rightX * (s.lateralDrift * easeOut + swirlLat) * scale;
      const py = mouthY + Math.pow(cycle, 0.85) * s.riseHeight * scale;
      const pz =
        mouthZ +
        fwdZ * (0.04 + easeOut * s.forwardReach) * scale +
        rightZ * (s.lateralDrift * easeOut + swirlLat) * scale;

      _mPos.set(px, py, pz);
      _mQuat.identity();
      _mScale.set(1, 1, 1);
      _mMat4.compose(_mPos, _mQuat, _mScale);
      mistMesh.setMatrixAt(i, _mMat4);

      const puffSize = (s.sizeStart + (s.sizeEnd - s.sizeStart) * easeOut) * scale;
      const roll = s.rollBase + cycle * s.rollSpeed + vfxAnimTime * 0.4;
      const puffLifeFade = Math.sin(cycle * Math.PI);

      const baseIdx = i * 4;
      assets.paramData[baseIdx + 0] = puffSize;
      assets.paramData[baseIdx + 1] = roll;
      assets.paramData[baseIdx + 2] = cycle;
      assets.paramData[baseIdx + 3] = s.seedVal;
      assets.alphaData[i] = clamp01(puffLifeFade * mistMasterAlpha * 0.94);
    }

    mistMesh.instanceMatrix.needsUpdate = true;
    assets.paramAttr.needsUpdate = true;
    assets.alphaAttr.needsUpdate = true;

    // Subtle swirling ground sword-intent frost pressure rings at y = 0.035
    const ringSpan = (3.4 + 0.35 * Math.sin(vfxAnimTime * 1.9)) * scale;
    groundRing.position.set(speakerPos[0], 0.035, speakerPos[2]);
    groundRing.rotation.set(-Math.PI / 2, 0, vfxAnimTime * 0.35);
    groundRing.scale.set(ringSpan, ringSpan, 1);

    assets.ringMat.uniforms.uTintColor.value.set(tintHex);
    assets.ringMat.uniforms.uCoreColor.value.copy(_coreFrostColor);
    assets.ringMat.uniforms.uTime.value = vfxAnimTime;
    assets.ringMat.uniforms.uOpacity.value = clamp01(
      smoothstep01(0.0, 0.16, progress) * (1.0 - smoothstep01(0.84, 1.0, progress)),
    );
  }, [
    rawFrame,
    window,
    speakerPos,
    speakerRotY,
    speakerScale,
    vfxAnimTime,
    assets,
    puffSeeds,
  ]);

  return (
    <group ref={rootRef} name="v3_breath_mist_and_aura" visible={false}>
      <instancedMesh
        ref={mistMeshRef}
        args={[assets.puffGeo, assets.mistMat, MIST_PUFF_COUNT]}
        renderOrder={21}
        frustumCulled={false}
      />
      <mesh
        ref={groundRingRef}
        geometry={assets.ringGeo}
        material={assets.ringMat}
        renderOrder={13}
        frustumCulled={false}
      />
    </group>
  );
};
