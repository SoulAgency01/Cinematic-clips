import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {clamp01, dkdMulberry32} from '../timeline';

// ---------------------------------------------------------------------------
// Shared WebGL2 / ANGLE zero-warning GLSL utility chunk
// - Bounded 3-octave FBM only
// - Initialized locals, single return paths, safe pow/div/normalize/atan
// ---------------------------------------------------------------------------
const VFX_GLSL_COMMON = /* glsl */ `
  float dkHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float dkNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dkHash21(i);
    float b = dkHash21(i + vec2(1.0, 0.0));
    float c = dkHash21(i + vec2(0.0, 1.0));
    float d = dkHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float dkFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * dkNoise2(p);
      p = p * 2.04 + vec2(3.1, 6.7);
      amp *= 0.5;
    }
    return val;
  }

  vec3 dkSafeNorm(vec3 v) {
    float len = length(v);
    vec3 res = vec3(0.0, 1.0, 0.0);
    if (len > 0.0001) {
      res = v / len;
    }
    return res;
  }

  float dkSafeAtan(float y, float x) {
    float sx = abs(x) < 0.0001 ? 0.0001 : x;
    return atan(y, sx);
  }
`;

/** Builds a smooth teardrop flame profile lathe geometry (base at y=0, tip at y=0.44). */
function buildFlameTeardropGeometry(radialSegs = 24, heightSegs = 20): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= heightSegs; i++) {
    const t = i / heightSegs;
    const y = t * 0.44;
    // Wide bulbous lower belly tapering to a sharp sinuous flame tip
    const baseRound = Math.pow(Math.max(0.0001, t), 0.52);
    const tipPinch = Math.pow(Math.max(0.0001, 1.0 - t), 1.38);
    const r = Math.max(0.0005, baseRound * tipPinch * 0.25);
    pts.push(new THREE.Vector2(i === 0 || i === heightSegs ? 0.0005 : r, y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

// ===========================================================================
// 1. BlackFlameWisp
//    Eerie pitch-black flame core with razor-thin glowing pale-white/violet
//    outer silhouette halo (smoothly flickers with tSec).
// ===========================================================================

export interface BlackFlameWispProps {
  position: [number, number, number];
  scale?: number;
  tSec: number;
  visible?: boolean;
}

const BLACK_FLAME_CORE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vHeight;
  ${VFX_GLSL_COMMON}

  void main() {
    vUv = uv;
    float h = clamp(position.y / 0.44, 0.0, 1.0);
    vHeight = h;

    vec3 p = position;
    float sway = h * h;
    float n1 = sin(uTime * 7.5 + h * 6.2) * 0.032 + cos(uTime * 11.2 - h * 4.8) * 0.014;
    float n2 = cos(uTime * 6.4 + h * 5.5) * 0.024 + sin(uTime * 9.8 + h * 4.0) * 0.012;
    p.x += n1 * sway;
    p.z += n2 * sway;
    p.y *= 1.0 + sin(uTime * 8.6) * 0.06 * h;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = dkSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BLACK_FLAME_CORE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vHeight;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float rim = pow(max(0.0001, 1.0 - ndv), 4.6);

    float ang = dkSafeAtan(n.z, n.x);
    float flick = dkFbm3(vec2(ang * 2.2, vHeight * 4.2 - uTime * 3.8));
    float razorMask = smoothstep(0.46, 0.88, rim * (0.72 + flick * 0.65));

    // Absolute pitch-black interior with razor pale-white/violet edge lick
    vec3 voidBlack = vec3(0.012, 0.004, 0.022);
    vec3 edgeViolet = vec3(0.72, 0.48, 1.0);
    vec3 edgeWhite = vec3(0.97, 0.94, 1.0);
    vec3 col = mix(voidBlack, edgeViolet, razorMask * 0.72);
    col = mix(col, edgeWhite, smoothstep(0.78, 0.98, razorMask));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const BLACK_FLAME_HALO_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uExpand;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vHeight;
  ${VFX_GLSL_COMMON}

  void main() {
    float h = clamp(position.y / 0.44, 0.0, 1.0);
    vHeight = h;

    vec3 nObj = dkSafeNorm(normal);
    vec3 p = position + nObj * (uExpand * (0.55 + h * 0.85));

    float sway = h * h;
    float waveX = sin(uTime * 7.5 + h * 6.2) * 0.036 + cos(uTime * 11.2 - h * 4.8) * 0.016;
    float waveZ = cos(uTime * 6.4 + h * 5.5) * 0.028 + sin(uTime * 9.8 + h * 4.0) * 0.014;
    float tipLick = dkFbm3(vec2(nObj.x * 2.5 + uTime * 0.6, h * 3.6 - uTime * 4.1));
    p.x += waveX * sway;
    p.z += waveZ * sway;
    p.y *= 1.0 + sin(uTime * 8.6) * 0.07 * h;
    p.y += (tipLick - 0.35) * 0.09 * h;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = dkSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BLACK_FLAME_HALO_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uIsOuterGlow;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vHeight;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float ang = dkSafeAtan(n.z, n.x);
    float flicker = dkFbm3(vec2(ang * 2.6 + 1.3, vHeight * 4.5 - uTime * 4.6));

    // BackSide inverted hull creates razor-thin silhouette halo around pitch-black core
    float hullBand = pow(max(0.0001, 1.0 - ndv), uIsOuterGlow > 0.5 ? 2.4 : 1.15);
    float pulse = 0.86 + 0.14 * sin(uTime * 10.5 + flicker * 3.0);

    vec3 paleWhite = vec3(0.98, 0.96, 1.0);
    vec3 violet = vec3(0.60, 0.28, 1.0);
    vec3 col = mix(violet, paleWhite, clamp(smoothstep(0.28, 0.72, 1.0 - ndv) * (0.75 + 0.25 * flicker), 0.0, 1.0));

    float alpha = 0.0;
    if (uIsOuterGlow > 0.5) {
      alpha = clamp(hullBand * (0.28 + 0.34 * flicker) * pulse * smoothstep(0.0, 0.14, vHeight), 0.0, 0.52);
    } else {
      alpha = clamp((0.68 + 0.32 * flicker) * pulse * smoothstep(0.0, 0.08, vHeight), 0.0, 0.98);
    }
    gl_FragColor = vec4(col * (uIsOuterGlow > 0.5 ? 1.25 : 1.75), alpha);
  }
`;

interface SootSeed {
  angle: number;
  speed: number;
  phase: number;
  radius: number;
  scale: number;
}

const WISP_SOOT_COUNT = 6;
const _bfPos = new THREE.Vector3();
const _bfQuat = new THREE.Quaternion();
const _bfEuler = new THREE.Euler();
const _bfScale = new THREE.Vector3();
const _bfMat = new THREE.Matrix4();

export const BlackFlameWisp: React.FC<BlackFlameWispProps> = ({
  position,
  scale = 1,
  tSec,
  visible = true,
}) => {
  const sootRef = useRef<THREE.InstancedMesh>(null);

  const sootSeeds = useMemo<SootSeed[]>(() => {
    const rng = dkdMulberry32(0x51a7c3);
    return Array.from({length: WISP_SOOT_COUNT}, () => ({
      angle: rng() * Math.PI * 2,
      speed: 0.7 + rng() * 0.55,
      phase: rng(),
      radius: 0.055 + rng() * 0.075,
      scale: 0.015 + rng() * 0.016,
    }));
  }, []);

  const assets = useMemo(() => {
    const flameGeo = buildFlameTeardropGeometry(24, 22);
    const sootGeo = new THREE.OctahedronGeometry(1, 0);

    const coreMat = new THREE.ShaderMaterial({
      vertexShader: BLACK_FLAME_CORE_VERT,
      fragmentShader: BLACK_FLAME_CORE_FRAG,
      uniforms: {uTime: {value: 0}},
      depthWrite: true,
      toneMapped: false,
    });

    const razorHaloMat = new THREE.ShaderMaterial({
      vertexShader: BLACK_FLAME_HALO_VERT,
      fragmentShader: BLACK_FLAME_HALO_FRAG,
      uniforms: {
        uTime: {value: 0},
        uExpand: {value: 0.017},
        uIsOuterGlow: {value: 0},
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });

    const outerGlowMat = new THREE.ShaderMaterial({
      vertexShader: BLACK_FLAME_HALO_VERT,
      fragmentShader: BLACK_FLAME_HALO_FRAG,
      uniforms: {
        uTime: {value: 0},
        uExpand: {value: 0.058},
        uIsOuterGlow: {value: 1},
      },
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const sootMat = new THREE.MeshBasicMaterial({
      color: '#180828',
      toneMapped: false,
    });

    return {flameGeo, sootGeo, coreMat, razorHaloMat, outerGlowMat, sootMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.flameGeo.dispose();
      assets.sootGeo.dispose();
      assets.coreMat.dispose();
      assets.razorHaloMat.dispose();
      assets.outerGlowMat.dispose();
      assets.sootMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    assets.coreMat.uniforms.uTime.value = tSec;
    assets.razorHaloMat.uniforms.uTime.value = tSec;
    assets.outerGlowMat.uniforms.uTime.value = tSec;

    const soot = sootRef.current;
    if (!soot || !visible) return;
    for (let i = 0; i < WISP_SOOT_COUNT; i++) {
      const s = sootSeeds[i];
      const life = (s.phase + tSec * s.speed) % 1;
      const ang = s.angle + tSec * 1.9 + life * 2.2;
      const rad = s.radius * (0.65 + life * 1.1);
      const y = 0.24 + life * 0.42;
      const sz = s.scale * Math.sin(life * Math.PI);
      _bfPos.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      _bfEuler.set(tSec * 2.5 + i, ang, tSec * 1.8);
      _bfQuat.setFromEuler(_bfEuler);
      _bfScale.set(sz * 0.85, sz * 1.5, sz * 0.85);
      _bfMat.compose(_bfPos, _bfQuat, _bfScale);
      soot.setMatrixAt(i, _bfMat);
    }
    soot.instanceMatrix.needsUpdate = true;
  }, [assets, sootSeeds, tSec, visible]);

  return (
    <group
      name="dkd_black_flame_wisp"
      position={position}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      {/* Razor-thin pale-white/violet inverted-hull silhouette halo */}
      <mesh
        geometry={assets.flameGeo}
        material={assets.razorHaloMat}
        renderOrder={11}
        frustumCulled={false}
      />
      {/* Pitch-black light-devouring core */}
      <mesh
        geometry={assets.flameGeo}
        material={assets.coreMat}
        renderOrder={12}
        frustumCulled={false}
      />
      {/* Soft additive outer violet aura wisps */}
      <mesh
        geometry={assets.flameGeo}
        material={assets.outerGlowMat}
        renderOrder={13}
        frustumCulled={false}
      />
      {/* Drifting eerie black soot embers */}
      <instancedMesh
        ref={sootRef}
        args={[assets.sootGeo, assets.sootMat, WISP_SOOT_COUNT]}
        renderOrder={12}
        frustumCulled={false}
      />
    </group>
  );
};

// ===========================================================================
// 2. GauntletDemonFire
//    Swirling crimson-black demonic fire orb + giant glowing crimson energy
//    ring on ground surrounding Baby Lucas!
// ===========================================================================

export interface GauntletDemonFireProps {
  position: [number, number, number];
  intensity: number;
  ringRadius?: number;
  tSec: number;
  visible?: boolean;
}

const DEMON_ORB_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vLocalDir = dkSafeNorm(position);
    float ang = dkSafeAtan(vLocalDir.z, vLocalDir.x);
    float boil = dkFbm3(vec2(ang * 2.4 + uTime * 2.8, vLocalDir.y * 3.1 - uTime * 3.4));
    float disp = 1.0 + (boil - 0.45) * 0.16 * uIntensity;
    vec3 p = position * disp;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = dkSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DEMON_ORB_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(0.0001, 1.0 - ndv), 2.0);

    float ang = dkSafeAtan(vLocalDir.z, vLocalDir.x);
    float swirlA = dkFbm3(vec2(ang * 2.6 - uTime * 3.2 + vLocalDir.y * 2.0, vLocalDir.y * 3.4 - uTime * 2.6));
    float swirlB = dkFbm3(vec2(ang * 3.9 + uTime * 2.4, vLocalDir.y * 4.1 + uTime * 2.1));
    float vein = clamp(1.0 - abs(swirlA - swirlB) * 2.5, 0.0, 1.0);
    float heat = clamp(swirlA * 0.52 + pow(max(0.0001, vein), 2.2) * 0.72 + fres * 0.35, 0.0, 1.0);

    vec3 abyss = vec3(0.04, 0.005, 0.014);
    vec3 crimson = vec3(0.86, 0.07, 0.16);
    vec3 flare = vec3(1.0, 0.42, 0.18);

    vec3 col = mix(abyss, crimson, smoothstep(0.24, 0.62, heat));
    col = mix(col, flare, smoothstep(0.70, 0.96, heat));
    float alpha = clamp((0.88 + fres * 0.12) * uOpacity, 0.0, 0.98);
    gl_FragColor = vec4(col * 1.48, alpha);
  }
`;

const DEMON_CORONA_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vLocalDir = dkSafeNorm(position);
    float ang = dkSafeAtan(vLocalDir.z, vLocalDir.x);
    float spikes = dkFbm3(vec2(ang * 3.2 - uTime * 3.5, vLocalDir.y * 3.5 - uTime * 4.2));
    vec3 p = position * (1.22 + spikes * 0.34);
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = dkSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DEMON_CORONA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float rim = pow(max(0.0001, 1.0 - abs(dot(n, v))), 1.55);
    float ang = dkSafeAtan(vLocalDir.z, vLocalDir.x);
    float tongues = dkFbm3(vec2(ang * 3.6 + uTime * 3.0, vLocalDir.y * 4.0 - uTime * 4.5));
    float mask = smoothstep(0.26, 0.78, tongues) * rim;
    vec3 col = mix(vec3(0.55, 0.02, 0.08), vec3(1.0, 0.24, 0.16), smoothstep(0.3, 0.85, tongues));
    gl_FragColor = vec4(col * 1.65, clamp(mask * uOpacity * 0.92, 0.0, 0.92));
  }
`;

const DEMON_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DEMON_GROUND_RING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${VFX_GLSL_COMMON}

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = dkSafeAtan(p.y, p.x);

    // Outer razor crimson circle + mid swirling flame band + inner glowing sigil track
    float dOuter = (r - 0.84) / 0.032;
    float outerRing = exp(-dOuter * dOuter * 5.0);
    float dInner = (r - 0.64) / 0.024;
    float innerRing = exp(-dInner * dInner * 5.2);

    float band = smoothstep(0.95, 0.74, r) * smoothstep(0.54, 0.68, r);
    float flameSwirl = dkFbm3(vec2(ang * 3.2 - uTime * 2.4 + r * 2.5, r * 4.4 - uTime * 2.1));
    float runePulse = smoothstep(0.28, 0.82, sin(ang * 14.0 + uTime * 3.6) * 0.5 + 0.5);
    float ringSpokes = pow(max(0.0001, abs(cos(ang * 3.0 - uTime * 0.7))), 16.0)
      * smoothstep(0.62, 0.68, r) * (1.0 - smoothstep(0.82, 0.86, r));

    float fireBody = band * smoothstep(0.24, 0.76, flameSwirl);
    float mask = clamp(outerRing * 1.15 + innerRing * (0.55 + runePulse * 0.45) + fireBody * 0.88 + ringSpokes * 0.72, 0.0, 1.35);

    vec3 darkRed = vec3(0.45, 0.02, 0.06);
    vec3 crimson = vec3(1.0, 0.12, 0.18);
    vec3 hotCore = vec3(1.0, 0.66, 0.42);
    vec3 col = mix(darkRed, crimson, clamp(mask * 0.9, 0.0, 1.0));
    col = mix(col, hotCore, clamp(outerRing * 0.58 + innerRing * 0.36, 0.0, 1.0));

    float edgeFade = 1.0 - smoothstep(0.92, 1.0, r);
    float alpha = clamp(mask * edgeFade * uOpacity * 0.92, 0.0, 0.92);
    gl_FragColor = vec4(col * 1.55, alpha);
  }
`;

const DEMON_SKIRT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${VFX_GLSL_COMMON}

  void main() {
    float n1 = dkFbm3(vec2(vUv.x * 12.0 - uTime * 1.8, vUv.y * 2.8 - uTime * 3.6));
    float n2 = dkFbm3(vec2(vUv.x * 20.0 + uTime * 1.2, vUv.y * 3.6 - uTime * 2.8));
    float lick = clamp(n1 * 0.58 + n2 * 0.52, 0.0, 1.0);
    float vMask = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.25 + lick * 0.45, vUv.y);
    float cut = smoothstep(0.28, 0.72, lick) * vMask;
    vec3 col = mix(vec3(0.32, 0.01, 0.05), vec3(1.0, 0.16, 0.18), clamp(lick * 1.2, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.56, 0.34), smoothstep(0.76, 0.98, lick));
    gl_FragColor = vec4(col * 1.55, clamp(cut * uOpacity * 0.78, 0.0, 0.78));
  }
`;

const DEMON_EMBER_COUNT = 28;
interface DemonEmberSeed {
  angle: number;
  radialBias: number;
  phase: number;
  speed: number;
  scale: number;
  onRing: boolean;
}

const _dfPos = new THREE.Vector3();
const _dfQuat = new THREE.Quaternion();
const _dfEuler = new THREE.Euler();
const _dfScale = new THREE.Vector3();
const _dfMat = new THREE.Matrix4();

export const GauntletDemonFire: React.FC<GauntletDemonFireProps> = ({
  position,
  intensity,
  ringRadius = 3.2,
  tSec,
  visible = true,
}) => {
  const emberRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const skirtRef = useRef<THREE.Mesh>(null);
  const orbGroupRef = useRef<THREE.Group>(null);
  const arcARef = useRef<THREE.Mesh>(null);
  const arcBRef = useRef<THREE.Mesh>(null);

  const clampedIntensity = clamp01(intensity);
  const orbLocalY = position[1] < 0.25 ? 0.95 : 0;
  const ringLocalY = -position[1] + 0.045;

  const emberSeeds = useMemo<DemonEmberSeed[]>(() => {
    const rng = dkdMulberry32(0x9b12f07);
    return Array.from({length: DEMON_EMBER_COUNT}, (_, i) => ({
      angle: rng() * Math.PI * 2,
      radialBias: 0.76 + rng() * 0.34,
      phase: rng(),
      speed: 0.55 + rng() * 0.65,
      scale: 0.055 + rng() * 0.065,
      onRing: i >= 12,
    }));
  }, []);

  const assets = useMemo(() => {
    const orbGeo = new THREE.SphereGeometry(0.46, 28, 22);
    const groundGeo = new THREE.PlaneGeometry(2.35, 2.35);
    const skirtGeo = new THREE.CylinderGeometry(1.0, 0.96, 1.45, 40, 4, true);
    skirtGeo.translate(0, 0.725, 0);
    const arcGeo = new THREE.PlaneGeometry(2.15, 2.15);
    const emberGeo = new THREE.OctahedronGeometry(1, 0);

    const orbMat = new THREE.ShaderMaterial({
      vertexShader: DEMON_ORB_VERT,
      fragmentShader: DEMON_ORB_FRAG,
      uniforms: {
        uTime: {value: 0},
        uIntensity: {value: 1},
        uOpacity: {value: 1},
      },
      transparent: true,
      depthWrite: true,
      toneMapped: false,
    });

    const coronaMat = new THREE.ShaderMaterial({
      vertexShader: DEMON_CORONA_VERT,
      fragmentShader: DEMON_CORONA_FRAG,
      uniforms: {
        uTime: {value: 0},
        uOpacity: {value: 1},
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const groundMat = new THREE.ShaderMaterial({
      vertexShader: DEMON_RING_VERT,
      fragmentShader: DEMON_GROUND_RING_FRAG,
      uniforms: {
        uTime: {value: 0},
        uOpacity: {value: 1},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
    });

    const skirtMat = new THREE.ShaderMaterial({
      vertexShader: DEMON_RING_VERT,
      fragmentShader: DEMON_SKIRT_FRAG,
      uniforms: {
        uTime: {value: 0},
        uOpacity: {value: 1},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const arcMat = new THREE.ShaderMaterial({
      vertexShader: DEMON_RING_VERT,
      fragmentShader: DEMON_GROUND_RING_FRAG,
      uniforms: {
        uTime: {value: 0},
        uOpacity: {value: 0.72},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const emberMat = new THREE.MeshBasicMaterial({
      color: '#ff492e',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {orbGeo, groundGeo, skirtGeo, arcGeo, emberGeo, orbMat, coronaMat, groundMat, skirtMat, arcMat, emberMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.orbGeo.dispose();
      assets.groundGeo.dispose();
      assets.skirtGeo.dispose();
      assets.arcGeo.dispose();
      assets.emberGeo.dispose();
      assets.orbMat.dispose();
      assets.coronaMat.dispose();
      assets.groundMat.dispose();
      assets.skirtMat.dispose();
      assets.arcMat.dispose();
      assets.emberMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const active = visible && clampedIntensity > 0.01;
    if (!active) return;

    const orbScale = (0.45 + clampedIntensity * 0.78) * (0.94 + 0.08 * Math.sin(tSec * 9.0));
    if (orbGroupRef.current) {
      orbGroupRef.current.scale.set(orbScale, orbScale, orbScale);
      orbGroupRef.current.rotation.y = tSec * 1.4;
    }
    if (arcARef.current) {
      arcARef.current.rotation.set(Math.PI * 0.36, 0.32, tSec * 2.8);
    }
    if (arcBRef.current) {
      arcBRef.current.rotation.set(-Math.PI * 0.28, -0.45, -tSec * 3.4);
    }
    if (ringRef.current) {
      ringRef.current.rotation.set(-Math.PI / 2, 0, tSec * 0.45);
      ringRef.current.scale.set(ringRadius, ringRadius, 1);
    }
    if (skirtRef.current) {
      const skirtScaleR = ringRadius * 0.98;
      skirtRef.current.scale.set(skirtScaleR, 0.65 + clampedIntensity * 0.72, skirtScaleR);
    }

    assets.orbMat.uniforms.uTime.value = tSec;
    assets.orbMat.uniforms.uIntensity.value = clampedIntensity;
    assets.orbMat.uniforms.uOpacity.value = clampedIntensity;
    assets.coronaMat.uniforms.uTime.value = tSec;
    assets.coronaMat.uniforms.uOpacity.value = clampedIntensity;
    assets.groundMat.uniforms.uTime.value = tSec;
    assets.groundMat.uniforms.uOpacity.value = clampedIntensity;
    assets.skirtMat.uniforms.uTime.value = tSec;
    assets.skirtMat.uniforms.uOpacity.value = clampedIntensity;
    assets.arcMat.uniforms.uTime.value = tSec * 1.5;
    assets.arcMat.uniforms.uOpacity.value = clampedIntensity * 0.72;
    assets.emberMat.opacity = clampedIntensity * 0.92;

    const embers = emberRef.current;
    if (!embers) return;
    for (let i = 0; i < DEMON_EMBER_COUNT; i++) {
      const s = emberSeeds[i];
      const life = (s.phase + tSec * s.speed) % 1;
      const sz = s.scale * Math.sin(life * Math.PI) * (0.65 + clampedIntensity * 0.5);
      if (s.onRing) {
        const ang = s.angle + tSec * 1.45;
        const r = ringRadius * (0.86 + (s.radialBias - 0.88) * 0.25);
        _dfPos.set(Math.cos(ang) * r, ringLocalY + 0.08 + life * 2.1, Math.sin(ang) * r);
      } else {
        const ang = s.angle + tSec * 3.8 + life * 3.2;
        const r = (0.45 + life * 0.75) * orbScale;
        _dfPos.set(Math.cos(ang) * r, orbLocalY + (life - 0.28) * 1.35 * orbScale, Math.sin(ang) * r);
      }
      _dfEuler.set(tSec * 3.5 + i, s.angle, tSec * 2.1);
      _dfQuat.setFromEuler(_dfEuler);
      _dfScale.set(sz * 0.65, sz * 1.7, sz * 0.65);
      _dfMat.compose(_dfPos, _dfQuat, _dfScale);
      embers.setMatrixAt(i, _dfMat);
    }
    embers.instanceMatrix.needsUpdate = true;
  }, [assets, clampedIntensity, emberSeeds, orbLocalY, ringLocalY, ringRadius, tSec, visible]);

  return (
    <group name="dkd_gauntlet_demon_fire" position={position} visible={visible && clampedIntensity > 0.01}>
      {/* Swirling crimson-black demonic fire orb */}
      <group ref={orbGroupRef} position={[0, orbLocalY, 0]}>
        <mesh geometry={assets.orbGeo} material={assets.orbMat} renderOrder={14} frustumCulled={false} />
        <mesh geometry={assets.orbGeo} material={assets.coronaMat} renderOrder={15} frustumCulled={false} />
        <mesh ref={arcARef} geometry={assets.arcGeo} material={assets.arcMat} renderOrder={15} frustumCulled={false} />
        <mesh ref={arcBRef} geometry={assets.arcGeo} material={assets.arcMat} renderOrder={15} frustumCulled={false} />
      </group>

      {/* Giant glowing crimson energy ring & licking fire wall on ground */}
      <mesh
        ref={ringRef}
        position={[0, ringLocalY, 0]}
        geometry={assets.groundGeo}
        material={assets.groundMat}
        renderOrder={11}
        frustumCulled={false}
      />
      <mesh
        ref={skirtRef}
        position={[0, ringLocalY, 0]}
        geometry={assets.skirtGeo}
        material={assets.skirtMat}
        renderOrder={12}
        frustumCulled={false}
      />

      {/* Rising crimson ember shards around orb & ground ring */}
      <instancedMesh
        ref={emberRef}
        args={[assets.emberGeo, assets.emberMat, DEMON_EMBER_COUNT]}
        renderOrder={16}
        frustumCulled={false}
      />
    </group>
  );
};

// ===========================================================================
// 3. VoidAnnihilationSphere
//    Silent pitch-black pure void sphere with shimmering glowing magenta-white
//    rim edge + orbiting dark rubble specks peeling off the black rim!
// ===========================================================================

export interface VoidAnnihilationSphereProps {
  position: [number, number, number];
  radius: number;
  rimOpacity?: number;
  tSec: number;
  visible?: boolean;
}

const VOID_CORE_VERT = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const VOID_CORE_FRAG = /* glsl */ `
  void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  }
`;

const VOID_RIM_VERT = /* glsl */ `
  uniform float uExpand;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vLocalDir = dkSafeNorm(position);
    vec3 p = position * uExpand;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = dkSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOID_RIM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRimOpacity;
  uniform float uMode;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);

    float ang = dkSafeAtan(vLocalDir.y, vLocalDir.x);
    float shimmer = dkFbm3(vec2(ang * 3.8 + uTime * 1.4, vLocalDir.z * 3.2 - uTime * 1.1));
    float ripple = 0.84 + 0.16 * sin(ang * 7.0 - uTime * 5.2 + shimmer * 3.0);

    vec3 whiteHot = vec3(1.0, 0.94, 1.0);
    vec3 magenta = vec3(0.94, 0.22, 1.0);
    vec3 deepViolet = vec3(0.45, 0.08, 0.88);

    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (uMode < 0.5) {
      // BackSide crisp glowing event-horizon silhouette rim around pitch-black core
      float band = pow(max(0.0001, 1.0 - ndv), 0.72);
      col = mix(magenta, whiteHot, smoothstep(0.32, 0.78, band * (0.75 + 0.35 * shimmer)));
      alpha = clamp(band * (0.85 + 0.15 * ripple) * uRimOpacity, 0.0, 0.98);
    } else {
      // FrontSide subtle lensing shimmer hugging outer rim so core remains pure black
      float edge = pow(max(0.0001, 1.0 - ndv), 5.2);
      col = mix(deepViolet, magenta, clamp(shimmer * 1.1, 0.0, 1.0));
      col = mix(col, whiteHot, smoothstep(0.68, 0.96, edge * ripple));
      alpha = clamp(edge * (0.45 + 0.55 * shimmer) * uRimOpacity * 0.88, 0.0, 0.88);
    }

    gl_FragColor = vec4(col * 1.65, alpha);
  }
`;

const VOID_RUBBLE_VERT = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  ${VFX_GLSL_COMMON}

  void main() {
    vec4 localPos = vec4(position, 1.0);
    vec3 localN = normal;
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localN = mat3(instanceMatrix) * localN;
    #endif
    vec4 mvPos = modelViewMatrix * localPos;
    vNormalV = dkSafeNorm(normalMatrix * localN);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOID_RUBBLE_FRAG = /* glsl */ `
  uniform float uRimOpacity;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  ${VFX_GLSL_COMMON}

  void main() {
    vec3 n = dkSafeNorm(vNormalV);
    vec3 v = dkSafeNorm(vViewPos);
    float fres = pow(max(0.0001, 1.0 - clamp(abs(dot(n, v)), 0.0, 1.0)), 2.6);
    vec3 rockDark = vec3(0.04, 0.015, 0.06);
    vec3 magEdge = vec3(0.92, 0.34, 1.0);
    vec3 col = mix(rockDark, magEdge, fres * 0.88 * uRimOpacity);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VOID_RUBBLE_COUNT = 48;
interface VoidRubbleSeed {
  theta: number;
  tiltX: number;
  tiltZ: number;
  phase: number;
  speed: number;
  radialAmp: number;
  scale: [number, number, number];
}

const _vrPos = new THREE.Vector3();
const _vrQuat = new THREE.Quaternion();
const _vrEuler = new THREE.Euler();
const _vrScale = new THREE.Vector3();
const _vrMat = new THREE.Matrix4();

export const VoidAnnihilationSphere: React.FC<VoidAnnihilationSphereProps> = ({
  position,
  radius,
  rimOpacity = 1,
  tSec,
  visible = true,
}) => {
  const rubbleRef = useRef<THREE.InstancedMesh>(null);
  const safeRadius = Math.max(0.01, radius);
  const safeRim = clamp01(rimOpacity);

  const rubbleSeeds = useMemo<VoidRubbleSeed[]>(() => {
    const rng = dkdMulberry32(0x701d9e0f);
    return Array.from({length: VOID_RUBBLE_COUNT}, () => ({
      theta: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * Math.PI,
      tiltZ: (rng() - 0.5) * Math.PI,
      phase: rng(),
      speed: 0.25 + rng() * 0.45,
      radialAmp: 1.05 + rng() * 0.42,
      scale: [0.028 + rng() * 0.045, 0.02 + rng() * 0.036, 0.025 + rng() * 0.04],
    }));
  }, []);

  const assets = useMemo(() => {
    const sphereGeo = new THREE.SphereGeometry(1, 44, 34);
    const rubbleGeo = new THREE.DodecahedronGeometry(1, 0);

    const coreMat = new THREE.ShaderMaterial({
      vertexShader: VOID_CORE_VERT,
      fragmentShader: VOID_CORE_FRAG,
      depthWrite: true,
      fog: false,
      toneMapped: false,
    });

    const backRimMat = new THREE.ShaderMaterial({
      vertexShader: VOID_RIM_VERT,
      fragmentShader: VOID_RIM_FRAG,
      uniforms: {
        uExpand: {value: 1.045},
        uTime: {value: 0},
        uRimOpacity: {value: 1},
        uMode: {value: 0},
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });

    const frontRimMat = new THREE.ShaderMaterial({
      vertexShader: VOID_RIM_VERT,
      fragmentShader: VOID_RIM_FRAG,
      uniforms: {
        uExpand: {value: 1.09},
        uTime: {value: 0},
        uRimOpacity: {value: 1},
        uMode: {value: 1},
      },
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });

    const rubbleMat = new THREE.ShaderMaterial({
      vertexShader: VOID_RUBBLE_VERT,
      fragmentShader: VOID_RUBBLE_FRAG,
      uniforms: {uRimOpacity: {value: 1}},
      fog: false,
      toneMapped: false,
    });

    return {sphereGeo, rubbleGeo, coreMat, backRimMat, frontRimMat, rubbleMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.sphereGeo.dispose();
      assets.rubbleGeo.dispose();
      assets.coreMat.dispose();
      assets.backRimMat.dispose();
      assets.frontRimMat.dispose();
      assets.rubbleMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    assets.backRimMat.uniforms.uTime.value = tSec;
    assets.backRimMat.uniforms.uRimOpacity.value = safeRim;
    assets.frontRimMat.uniforms.uTime.value = tSec;
    assets.frontRimMat.uniforms.uRimOpacity.value = safeRim;
    assets.rubbleMat.uniforms.uRimOpacity.value = safeRim;

    const rubble = rubbleRef.current;
    if (!rubble || !visible) return;
    for (let i = 0; i < VOID_RUBBLE_COUNT; i++) {
      const s = rubbleSeeds[i];
      const peelLife = (s.phase + tSec * s.speed) % 1;
      const orbAng = s.theta + tSec * (0.65 + s.speed * 0.9);
      const r = safeRadius * (1.015 + peelLife * (s.radialAmp - 0.96));
      const baseVec = _vrPos.set(Math.cos(orbAng) * r, 0, Math.sin(orbAng) * r);
      _vrEuler.set(s.tiltX, 0, s.tiltZ);
      _vrQuat.setFromEuler(_vrEuler);
      baseVec.applyQuaternion(_vrQuat);

      const fade = Math.sin(peelLife * Math.PI);
      const sz = fade * Math.max(0.4, Math.min(2.2, safeRadius * 0.52));
      _vrEuler.set(tSec * 2.1 + i, tSec * 1.4 + s.theta, i * 0.7);
      _vrQuat.setFromEuler(_vrEuler);
      _vrScale.set(s.scale[0] * sz, s.scale[1] * sz, s.scale[2] * sz);
      _vrMat.compose(baseVec, _vrQuat, _vrScale);
      rubble.setMatrixAt(i, _vrMat);
    }
    rubble.instanceMatrix.needsUpdate = true;
  }, [assets, rubbleSeeds, safeRadius, safeRim, tSec, visible]);

  return (
    <group name="dkd_void_annihilation_sphere" position={position} visible={visible && radius > 0.01}>
      {/* Silent pitch-black pure void core (zero shading, zero fog wash) */}
      <mesh
        geometry={assets.sphereGeo}
        material={assets.coreMat}
        scale={[safeRadius, safeRadius, safeRadius]}
        renderOrder={12}
        frustumCulled={false}
      />
      {/* Shimmering magenta-white silhouette horizon rim */}
      <mesh
        geometry={assets.sphereGeo}
        material={assets.backRimMat}
        scale={[safeRadius, safeRadius, safeRadius]}
        renderOrder={13}
        frustumCulled={false}
      />
      {/* Ultra-thin lensing shimmer shell */}
      <mesh
        geometry={assets.sphereGeo}
        material={assets.frontRimMat}
        scale={[safeRadius, safeRadius, safeRadius]}
        renderOrder={14}
        frustumCulled={false}
      />
      {/* Orbiting dark rubble specks peeling off the black rim */}
      <instancedMesh
        ref={rubbleRef}
        args={[assets.rubbleGeo, assets.rubbleMat, VOID_RUBBLE_COUNT]}
        renderOrder={15}
        frustumCulled={false}
      />
    </group>
  );
};
