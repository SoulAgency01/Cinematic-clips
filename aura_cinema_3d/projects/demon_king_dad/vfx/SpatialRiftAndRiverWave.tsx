import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';
import {clamp01, dkdMulberry32, smoothstep01} from '../timeline';

// ---------------------------------------------------------------------------
// Shared WebGL2 / ANGLE zero-warning GLSL utility chunk
// ---------------------------------------------------------------------------
const SR_GLSL_COMMON = /* glsl */ `
  float srHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float srNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = srHash21(i);
    float b = srHash21(i + vec2(1.0, 0.0));
    float c = srHash21(i + vec2(0.0, 1.0));
    float d = srHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float srFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * srNoise2(p);
      p = p * 2.05 + vec2(2.7, 5.9);
      amp *= 0.5;
    }
    return val;
  }

  vec3 srSafeNorm(vec3 v) {
    float len = length(v);
    vec3 res = vec3(0.0, 1.0, 0.0);
    if (len > 0.0001) {
      res = v / len;
    }
    return res;
  }
`;

// ===========================================================================
// 4. SpatialRiftTear
//    Jagged glowing purple-white dimensional slash tear slicing open space!
// ===========================================================================

export interface SpatialRiftTearProps {
  position: [number, number, number];
  progress: number;
  tSec: number;
  visible?: boolean;
}

const RIFT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIFT_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${SR_GLSL_COMMON}

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;

    // Slight dramatic diagonal slash tilt
    float ang = -0.34;
    float ca = cos(ang);
    float sa = sin(ang);
    vec2 q = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

    // Snappy open -> tremble -> snap shut envelope
    float openIn = smoothstep(0.0, 0.24, uProgress);
    float closeOut = 1.0 - smoothstep(0.72, 1.0, uProgress);
    float openAmt = openIn * closeOut;
    float sliceDraw = smoothstep(0.0, 0.20, uProgress);

    // Jagged dimensional centerline
    float jagA = sin(q.y * 11.0 + uTime * 2.2) * 0.085;
    float jagB = (srFbm3(vec2(q.y * 4.6, uTime * 1.4)) - 0.5) * 0.24;
    float centerDist = abs(q.x - (jagA + jagB));

    float ySpan = max(0.001, 0.92 * sliceDraw);
    float tipTaper = smoothstep(ySpan, ySpan * 0.14, abs(q.y));
    float halfWidth = (0.045 + 0.28 * openAmt) * tipTaper;

    // Dark cosmic void inside rip with twinkling white-violet pinpoint stars
    float inside = 1.0 - smoothstep(max(0.001, halfWidth * 0.62), max(0.002, halfWidth * 0.85), centerDist);
    float starCell = srHash21(floor((q + vec2(0.0, uTime * 0.08)) * 28.0));
    float twinkle = smoothstep(0.962, 0.996, starCell) * (0.55 + 0.45 * sin(uTime * 11.0 + starCell * 90.0));
    vec3 voidCol = vec3(0.025, 0.005, 0.065) + vec3(0.88, 0.72, 1.0) * twinkle;

    // Razor white-hot seam edge + pulsing electric violet bleed
    float edgeDist = abs(centerDist - halfWidth * 0.74);
    float rw = edgeDist / max(0.012, 0.028 * tipTaper + 0.008);
    float rh = edgeDist / max(0.02, 0.14 * tipTaper + 0.02);
    float whiteRim = exp(-rw * rw * 3.8) * tipTaper;
    float purpleHalo = exp(-rh * rh * 2.2) * tipTaper;

    // Secondary jagged hairline fracture branches radiating from seam
    float branchNoise = srFbm3(vec2(abs(q.y) * 5.8 - uTime * 1.2, centerDist * 6.5));
    float branchLine = smoothstep(0.76, 0.93, branchNoise) * exp(-centerDist * 3.2) * tipTaper * openAmt;

    vec3 glowCol = vec3(0.56, 0.14, 0.98) * purpleHalo * 1.25
      + vec3(0.78, 0.44, 1.0) * branchLine * 1.4
      + vec3(1.0, 0.97, 1.0) * whiteRim * 1.85;

    vec3 finalCol = mix(glowCol, voidCol + glowCol * 0.5, inside);
    float alpha = clamp((inside * 0.96 + whiteRim * 0.98 + purpleHalo * 0.76 + branchLine * 0.65) * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

const RIFT_SHARD_COUNT = 20;
interface RiftShardSeed {
  y: number;
  side: number;
  dist: number;
  speed: number;
  scale: [number, number, number];
  rot: [number, number, number];
}

const _srPos = new THREE.Vector3();
const _srQuat = new THREE.Quaternion();
const _srEuler = new THREE.Euler();
const _srScale = new THREE.Vector3();
const _srMat = new THREE.Matrix4();

export const SpatialRiftTear: React.FC<SpatialRiftTearProps> = ({
  position,
  progress,
  tSec,
  visible = true,
}) => {
  const shardRef = useRef<THREE.InstancedMesh>(null);
  const p = clamp01(progress);
  const openEnv = smoothstep01(0.0, 0.22, p) * (1.0 - smoothstep01(0.74, 1.0, p));

  const shardSeeds = useMemo<RiftShardSeed[]>(() => {
    const rng = dkdMulberry32(0x1f7c4a12);
    return Array.from({length: RIFT_SHARD_COUNT}, (_, i) => ({
      y: (rng() - 0.5) * 3.6,
      side: i % 2 === 0 ? 1 : -1,
      dist: 0.25 + rng() * 0.95,
      speed: 0.6 + rng() * 0.9,
      scale: [0.045 + rng() * 0.06, 0.14 + rng() * 0.24, 0.025 + rng() * 0.03],
      rot: [(rng() - 0.5) * 1.4, (rng() - 0.5) * 1.8, (rng() - 0.5) * 2.2],
    }));
  }, []);

  const assets = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(3.8, 5.2);
    const shardGeo = new THREE.OctahedronGeometry(1, 0);

    const riftMat = new THREE.ShaderMaterial({
      vertexShader: RIFT_VERT,
      fragmentShader: RIFT_FRAG,
      uniforms: {
        uProgress: {value: 0},
        uTime: {value: 0},
        uOpacity: {value: 1},
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const shardMat = new THREE.MeshBasicMaterial({
      color: '#d9b2ff',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {planeGeo, shardGeo, riftMat, shardMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.planeGeo.dispose();
      assets.shardGeo.dispose();
      assets.riftMat.dispose();
      assets.shardMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    assets.riftMat.uniforms.uProgress.value = p;
    assets.riftMat.uniforms.uTime.value = tSec;
    assets.riftMat.uniforms.uOpacity.value = visible && openEnv > 0.01 ? 1.0 : 0.0;
    assets.shardMat.opacity = clamp01(openEnv * 0.92);

    const shards = shardRef.current;
    if (!shards || !visible) return;
    const tilt = -0.34;
    const ca = Math.cos(tilt);
    const sa = Math.sin(tilt);
    for (let i = 0; i < RIFT_SHARD_COUNT; i++) {
      const s = shardSeeds[i];
      const d = s.side * s.dist * (0.25 + openEnv * 0.95);
      const bob = Math.sin(tSec * 3.8 * s.speed + i) * 0.09;
      const sx = d * ca - (s.y + bob) * sa;
      const sy = d * sa + (s.y + bob) * ca;
      const sz = Math.sin(i * 1.7 + tSec * 2.0) * 0.35 * openEnv;
      _srPos.set(sx, sy, sz);
      _srEuler.set(s.rot[0] + tSec * 0.8, s.rot[1] + tSec * 1.1, s.rot[2]);
      _srQuat.setFromEuler(_srEuler);
      _srScale.set(s.scale[0] * openEnv, s.scale[1] * openEnv, s.scale[2] * openEnv);
      _srMat.compose(_srPos, _srQuat, _srScale);
      shards.setMatrixAt(i, _srMat);
    }
    shards.instanceMatrix.needsUpdate = true;
  }, [assets, openEnv, p, shardSeeds, tSec, visible]);

  return (
    <group name="dkd_spatial_rift_tear" position={position} visible={visible && openEnv > 0.01}>
      <mesh geometry={assets.planeGeo} material={assets.riftMat} renderOrder={16} frustumCulled={false} />
      <mesh
        geometry={assets.planeGeo}
        material={assets.riftMat}
        rotation={[0, 0.44, 0]}
        scale={[0.88, 0.96, 1]}
        renderOrder={15}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shardRef}
        args={[assets.shardGeo, assets.shardMat, RIFT_SHARD_COUNT]}
        renderOrder={17}
        frustumCulled={false}
      />
    </group>
  );
};

// ===========================================================================
// 5. SkyTsunamiRiverWave
//    COLOSSAL curved blue tsunami wave of the entire river hovering in the sky
//    with translucent scrolling white foam streaks, an animated flying orange
//    fish leaping inside the wave, and a tiny tilted wooden rowboat bobbing
//    right on the crest!
// ===========================================================================

export interface SkyTsunamiRiverWaveProps {
  position: [number, number, number];
  tSec: number;
  visible?: boolean;
  scale?: number;
}

/**
 * Builds a closed, tapered, crescent-sweeping Hokusai-style curling river wave
 * BufferGeometry (span ~10.6m along X, height ~5.6m along Y, curling toward +Z).
 */
function buildTsunamiWaveGeometry(spanSegs = 44, profileSegs = 32): THREE.BufferGeometry {
  const halfSpan = 5.3;
  // Closed cross-section profile loop [z, y] in counter-clockwise order
  const rawProfile: Array<[number, number]> = [
    [-2.75, 0.42],
    [-2.55, 1.85],
    [-2.05, 3.25],
    [-1.20, 4.45],
    [-0.15, 5.28],
    [0.95, 5.58],
    [1.82, 5.38],
    [2.32, 4.82],
    [2.20, 4.30],
    [1.70, 4.45],
    [1.08, 4.32],
    [0.52, 3.68],
    [0.24, 2.72],
    [0.45, 1.62],
    [1.12, 0.72],
    [1.38, 0.28],
    [0.45, -0.06],
    [-0.85, -0.14],
    [-2.05, 0.04],
  ];

  const profileCurve = new THREE.CatmullRomCurve3(
    rawProfile.map(([z, y]) => new THREE.Vector3(0, y, z)),
    true,
    'catmullrom',
    0.5,
  );
  const sampled = profileCurve.getPoints(profileSegs);

  // Centroid for clean tapered ends
  let cy = 0;
  let cz = 0;
  for (let j = 0; j < profileSegs; j++) {
    cy += sampled[j].y;
    cz += sampled[j].z;
  }
  cy /= profileSegs;
  cz /= profileSegs;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringStride = profileSegs + 1;

  for (let i = 0; i <= spanSegs; i++) {
    const v = i / spanSegs;
    const x = (v - 0.5) * 2.0 * halfSpan;
    const normX = (v - 0.5) * 2.0;
    const archZ = -normX * normX * 1.65;
    const endTaper = 0.28 + 0.72 * Math.pow(Math.max(0.0001, Math.sin(v * Math.PI)), 0.55);
    const heightWave = 0.90 + 0.14 * Math.sin(v * Math.PI * 3.0 + 0.6);

    for (let j = 0; j <= profileSegs; j++) {
      const u = j / profileSegs;
      const pt = sampled[j % profileSegs];
      const py = cy + (pt.y - cy) * endTaper * heightWave;
      const pz = cz + (pt.z - cz) * endTaper + archZ;
      positions.push(x, py, pz);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Seal left and right ends with center fan caps
  const leftCenterIdx = positions.length / 3;
  positions.push(-halfSpan, cy, cz - 1.65);
  uvs.push(0.5, 0.0);
  for (let j = 0; j < profileSegs; j++) {
    indices.push(leftCenterIdx, j + 1, j);
  }

  const rightCenterIdx = positions.length / 3;
  positions.push(halfSpan, cy, cz - 1.65);
  uvs.push(0.5, 1.0);
  const lastRow = spanSegs * ringStride;
  for (let j = 0; j < profileSegs; j++) {
    indices.push(rightCenterIdx, lastRow + j, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds the curved white foam crest tube hugging the curling overhang lip. */
function buildCrestFoamTubeGeometry(): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 18;
  for (let i = 0; i <= count; i++) {
    const v = i / count;
    const x = (v - 0.5) * 9.8;
    const normX = (v - 0.5) * 2.0;
    const archZ = -normX * normX * 1.65;
    const endTaper = 0.34 + 0.66 * Math.pow(Math.max(0.0001, Math.sin(v * Math.PI)), 0.55);
    const heightWave = 0.90 + 0.14 * Math.sin(v * Math.PI * 3.0 + 0.6);
    const y = 2.6 + (4.92 - 2.6) * endTaper * heightWave + Math.sin(v * 16.0) * 0.08;
    const z = 0.15 + (2.18 - 0.15) * endTaper + archZ;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 36, 0.28, 10, false);
}

/** Builds a curved wooden rowboat hull via ExtrudeGeometry rotated horizontally. */
function buildRowboatHullGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.82, 0.0);
  shape.quadraticCurveTo(-0.36, 0.34, 0.0, 0.35);
  shape.quadraticCurveTo(0.42, 0.34, 0.86, 0.0);
  shape.quadraticCurveTo(0.42, -0.34, 0.0, -0.35);
  shape.quadraticCurveTo(-0.36, -0.34, -0.82, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.16, 0);
  geo.computeVertexNormals();
  return geo;
}

const WAVE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vWorldY;

  void main() {
    vUv = uv;
    vec3 p = position;
    float swell = sin(p.x * 1.15 - uTime * 2.4) * 0.11 + cos(p.y * 1.4 - uTime * 3.1) * 0.06;
    p.y += swell * smoothstep(0.4, 4.5, p.y);
    p.z += sin(p.x * 0.8 + uTime * 2.0) * 0.08;
    vWorldY = p.y;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = normalMatrix * normal;
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WAVE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vWorldY;
  ${SR_GLSL_COMMON}

  void main() {
    vec3 n = srSafeNorm(vNormalV);
    vec3 v = srSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(0.0001, 1.0 - ndv), 2.1);

    float hNorm = clamp((vWorldY + 0.15) / 5.7, 0.0, 1.0);
    float light = clamp(dot(n, srSafeNorm(vec3(0.35, 0.85, 0.55))) * 0.5 + 0.5, 0.0, 1.0);

    // Rich anime tsunami gradient: deep cobalt base -> vibrant ocean blue -> translucent cyan lip
    vec3 deepBlue = vec3(0.04, 0.21, 0.56);
    vec3 midBlue = vec3(0.11, 0.49, 0.86);
    vec3 cyanLip = vec3(0.29, 0.84, 0.96);
    vec3 waterCol = mix(deepBlue, midBlue, smoothstep(0.12, 0.56, hNorm));
    waterCol = mix(waterCol, cyanLip, smoothstep(0.58, 0.96, hNorm));
    // Crisp cel sunlight band
    waterCol *= 0.82 + smoothstep(0.42, 0.50, light) * 0.28;

    // Translucent scrolling white foam streaks climbing the face & spilling over the curl
    float streakA = srFbm3(vec2(vUv.x * 9.0 - uTime * 0.85, vUv.y * 22.0 + sin(uTime * 0.9) * 0.4));
    float streakB = srFbm3(vec2(vUv.x * 16.0 - uTime * 1.4, vUv.y * 10.0));
    float ribbon = smoothstep(0.56, 0.78, streakA * 0.65 + streakB * 0.48);
    float crestFoam = smoothstep(0.22, 0.44, vUv.x) * (1.0 - smoothstep(0.44, 0.58, vUv.x));
    float foamMask = clamp(ribbon * 0.62 + crestFoam * (0.48 + 0.52 * streakB), 0.0, 1.0);

    vec3 foamWhite = vec3(0.94, 0.98, 1.0);
    vec3 col = mix(waterCol, foamWhite, foamMask * 0.84);
    col += cyanLip * fres * 0.38;

    float alpha = clamp(0.84 - hNorm * 0.14 + foamMask * 0.18 + fres * 0.12, 0.62, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

const FOAM_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying float vWorldY;
  ${SR_GLSL_COMMON}

  void main() {
    vec3 n = srSafeNorm(vNormalV);
    float l = clamp(dot(n, srSafeNorm(vec3(0.3, 0.9, 0.45))) * 0.5 + 0.5, 0.0, 1.0);
    float boil = srFbm3(vec2(vUv.x * 14.0 - uTime * 1.8, vUv.y * 6.0 + uTime * 1.2));
    vec3 shadowCyan = vec3(0.68, 0.91, 1.0);
    vec3 pureWhite = vec3(0.98, 0.99, 1.0);
    vec3 col = mix(shadowCyan, pureWhite, smoothstep(0.32, 0.55, l * 0.72 + boil * 0.45));
    gl_FragColor = vec4(col, 0.94);
  }
`;

const WAVE_SPRAY_COUNT = 22;
const SKY_DROP_COUNT = 20;

interface SpraySeed {
  v: number;
  jitterY: number;
  jitterZ: number;
  scale: number;
  phase: number;
}

const _swPos = new THREE.Vector3();
const _swQuat = new THREE.Quaternion();
const _swEuler = new THREE.Euler();
const _swScale = new THREE.Vector3();
const _swMat = new THREE.Matrix4();

export const SkyTsunamiRiverWave: React.FC<SkyTsunamiRiverWaveProps> = ({
  position,
  tSec,
  visible = true,
  scale = 1,
}) => {
  const sprayRef = useRef<THREE.InstancedMesh>(null);
  const dropsRef = useRef<THREE.InstancedMesh>(null);
  const fishGroupRef = useRef<THREE.Group>(null);
  const fishTailRef = useRef<THREE.Mesh>(null);
  const boatGroupRef = useRef<THREE.Group>(null);

  const spraySeeds = useMemo<SpraySeed[]>(() => {
    const rng = dkdMulberry32(0x3a91e52);
    return Array.from({length: WAVE_SPRAY_COUNT}, (_, i) => ({
      v: (i + 0.35 + rng() * 0.3) / WAVE_SPRAY_COUNT,
      jitterY: (rng() - 0.5) * 0.42,
      jitterZ: (rng() - 0.5) * 0.48,
      scale: 0.24 + rng() * 0.32,
      phase: rng() * Math.PI * 2,
    }));
  }, []);

  const dropSeeds = useMemo<SpraySeed[]>(() => {
    const rng = dkdMulberry32(0x88b4d90);
    return Array.from({length: SKY_DROP_COUNT}, (_, i) => ({
      v: (i + 0.2 + rng() * 0.6) / SKY_DROP_COUNT,
      jitterY: rng() * 1.45,
      jitterZ: (rng() - 0.5) * 2.2,
      scale: 0.08 + rng() * 0.14,
      phase: rng(),
    }));
  }, []);

  const assets = useMemo(() => {
    const waveGeo = buildTsunamiWaveGeometry(44, 32);
    const foamTubeGeo = buildCrestFoamTubeGeometry();
    const sprayGeo = new THREE.SphereGeometry(1, 10, 8);
    const boatHullGeo = buildRowboatHullGeometry();
    const seatGeo = new THREE.BoxGeometry(0.14, 0.04, 0.56);
    const oarGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.92, 6);
    const oarBladeGeo = new THREE.BoxGeometry(0.09, 0.28, 0.02);

    const fishBodyGeo = new THREE.SphereGeometry(0.32, 16, 12);
    const fishTailGeo = new THREE.ConeGeometry(0.24, 0.42, 4);
    const fishFinGeo = new THREE.ConeGeometry(0.11, 0.26, 4);
    const fishEyeWhiteGeo = new THREE.SphereGeometry(0.055, 10, 8);
    const fishPupilGeo = new THREE.SphereGeometry(0.032, 8, 8);

    const waveMat = new THREE.ShaderMaterial({
      vertexShader: WAVE_VERT,
      fragmentShader: WAVE_FRAG,
      uniforms: {uTime: {value: 0}},
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const foamMat = new THREE.ShaderMaterial({
      vertexShader: WAVE_VERT,
      fragmentShader: FOAM_FRAG,
      uniforms: {uTime: {value: 0}},
      transparent: true,
      depthWrite: true,
    });

    const sprayMat = new THREE.MeshBasicMaterial({
      color: '#f2fbff',
      transparent: true,
      opacity: 0.88,
    });

    const dropMat = new THREE.MeshBasicMaterial({
      color: '#5ad7ff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    const woodMat = new THREE.MeshStandardMaterial({
      color: '#824d25',
      roughness: 0.82,
      metalness: 0.04,
    });

    const woodDarkMat = new THREE.MeshStandardMaterial({
      color: '#4f2c14',
      roughness: 0.85,
      metalness: 0.05,
    });

    const fishOrangeMat = new THREE.MeshStandardMaterial({
      color: '#ff6f1c',
      roughness: 0.35,
      metalness: 0.05,
      emissive: '#4d1a00',
      emissiveIntensity: 0.35,
    });

    const fishFinMat = new THREE.MeshStandardMaterial({
      color: '#ffb44a',
      roughness: 0.42,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });

    const eyeWhiteMat = new THREE.MeshBasicMaterial({color: '#ffffff'});
    const pupilMat = new THREE.MeshBasicMaterial({color: '#111216'});

    return {
      waveGeo,
      foamTubeGeo,
      sprayGeo,
      boatHullGeo,
      seatGeo,
      oarGeo,
      oarBladeGeo,
      fishBodyGeo,
      fishTailGeo,
      fishFinGeo,
      fishEyeWhiteGeo,
      fishPupilGeo,
      waveMat,
      foamMat,
      sprayMat,
      dropMat,
      woodMat,
      woodDarkMat,
      fishOrangeMat,
      fishFinMat,
      eyeWhiteMat,
      pupilMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.waveGeo.dispose();
      assets.foamTubeGeo.dispose();
      assets.sprayGeo.dispose();
      assets.boatHullGeo.dispose();
      assets.seatGeo.dispose();
      assets.oarGeo.dispose();
      assets.oarBladeGeo.dispose();
      assets.fishBodyGeo.dispose();
      assets.fishTailGeo.dispose();
      assets.fishFinGeo.dispose();
      assets.fishEyeWhiteGeo.dispose();
      assets.fishPupilGeo.dispose();
      assets.waveMat.dispose();
      assets.foamMat.dispose();
      assets.sprayMat.dispose();
      assets.dropMat.dispose();
      assets.woodMat.dispose();
      assets.woodDarkMat.dispose();
      assets.fishOrangeMat.dispose();
      assets.fishFinMat.dispose();
      assets.eyeWhiteMat.dispose();
      assets.pupilMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    assets.waveMat.uniforms.uTime.value = tSec;
    assets.foamMat.uniforms.uTime.value = tSec;

    if (!visible) return;

    // Animated foam spray blobs bobbing along the curling overhang crest
    const spray = sprayRef.current;
    if (spray) {
      for (let i = 0; i < WAVE_SPRAY_COUNT; i++) {
        const s = spraySeeds[i];
        const x = (s.v - 0.5) * 9.9;
        const normX = (s.v - 0.5) * 2.0;
        const archZ = -normX * normX * 1.65;
        const endTaper = 0.34 + 0.66 * Math.pow(Math.max(0.0001, Math.sin(s.v * Math.PI)), 0.55);
        const heightWave = 0.90 + 0.14 * Math.sin(s.v * Math.PI * 3.0 + 0.6);
        const y = 2.6 + (4.78 - 2.6) * endTaper * heightWave + s.jitterY + Math.sin(tSec * 3.8 + s.phase) * 0.14;
        const z = 0.15 + (2.32 - 0.15) * endTaper + archZ + s.jitterZ + Math.cos(tSec * 3.1 + s.phase) * 0.1;
        const sz = s.scale * (0.85 + 0.2 * Math.sin(tSec * 4.5 + s.phase));
        _swPos.set(x, y, z);
        _swQuat.identity();
        _swScale.set(sz * 1.25, sz * 0.88, sz);
        _swMat.compose(_swPos, _swQuat, _swScale);
        spray.setMatrixAt(i, _swMat);
      }
      spray.instanceMatrix.needsUpdate = true;
    }

    // Hovering gravity-defying river water droplets beneath the sky wave
    const drops = dropsRef.current;
    if (drops) {
      for (let i = 0; i < SKY_DROP_COUNT; i++) {
        const s = dropSeeds[i];
        const cycle = (s.phase + tSec * 0.42) % 1;
        const x = (s.v - 0.5) * 8.4;
        const normX = (s.v - 0.5) * 2.0;
        const archZ = -normX * normX * 1.5;
        const y = 0.05 - cycle * 1.65 - s.jitterY * 0.2;
        const z = archZ + s.jitterZ * 0.7;
        const sz = s.scale * Math.sin(cycle * Math.PI);
        _swPos.set(x, y, z);
        _swQuat.identity();
        _swScale.set(sz * 0.78, sz * 1.28, sz * 0.78);
        _swMat.compose(_swPos, _swQuat, _swScale);
        drops.setMatrixAt(i, _swMat);
      }
      drops.instanceMatrix.needsUpdate = true;
    }

    // Animated flying orange fish leaping gracefully across the translucent wave face
    if (fishGroupRef.current) {
      const leapPhase = (tSec * 0.48) % 1;
      const fx = -2.35 + leapPhase * 4.7;
      const arcH = Math.sin(leapPhase * Math.PI);
      const fy = 1.55 + arcH * 2.35;
      const fz = 1.28 + arcH * 0.58;
      // Tangent pitch nose-up rising, nose-down diving
      const pitchZ = (0.5 - leapPhase) * 1.25;
      fishGroupRef.current.position.set(fx, fy, fz);
      fishGroupRef.current.rotation.set(0.08 * Math.sin(tSec * 6.0), 0.14, pitchZ);
    }
    if (fishTailRef.current) {
      fishTailRef.current.rotation.y = Math.sin(tSec * 16.0) * 0.45;
    }

    // Tiny tilted wooden rowboat bobbing right on top of the tsunami crest
    if (boatGroupRef.current) {
      const bob = Math.sin(tSec * 2.3) * 0.16;
      const driftX = -0.35 + Math.sin(tSec * 0.65) * 0.25;
      boatGroupRef.current.position.set(driftX, 5.56 + bob, 0.85);
      boatGroupRef.current.rotation.set(
        0.16 + Math.sin(tSec * 1.9) * 0.08,
        0.24 + Math.cos(tSec * 0.8) * 0.06,
        0.22 + Math.cos(tSec * 2.1) * 0.11,
      );
    }
  }, [assets, dropSeeds, spraySeeds, tSec, visible]);

  return (
    <group
      name="dkd_sky_tsunami_river_wave"
      position={position}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      {/* Colossal curling river wave body */}
      <mesh geometry={assets.waveGeo} material={assets.waveMat} renderOrder={8} frustumCulled={false} />
      {/* Sculpted white foam crest lip */}
      <mesh geometry={assets.foamTubeGeo} material={assets.foamMat} renderOrder={9} frustumCulled={false} />
      {/* Boiling crest spray puffs */}
      <instancedMesh
        ref={sprayRef}
        args={[assets.sprayGeo, assets.sprayMat, WAVE_SPRAY_COUNT]}
        renderOrder={10}
        frustumCulled={false}
      />
      {/* Suspended river droplets hovering below the floating wave */}
      <instancedMesh
        ref={dropsRef}
        args={[assets.sprayGeo, assets.dropMat, SKY_DROP_COUNT]}
        renderOrder={7}
        frustumCulled={false}
      />

      {/* Animated flying orange fish leaping inside the translucent wave */}
      <group ref={fishGroupRef} name="dkd_wave_flying_fish" scale={[1.25, 1.25, 1.25]}>
        <mesh
          geometry={assets.fishBodyGeo}
          material={assets.fishOrangeMat}
          scale={[1.45, 0.85, 0.56]}
        />
        <mesh
          ref={fishTailRef}
          geometry={assets.fishTailGeo}
          material={assets.fishFinMat}
          position={[-0.56, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          scale={[1.05, 1.1, 0.35]}
        />
        <mesh
          geometry={assets.fishFinGeo}
          material={assets.fishFinMat}
          position={[-0.04, 0.27, 0]}
          rotation={[0, 0, 0.42]}
          scale={[1.0, 1.1, 0.25]}
        />
        <mesh
          geometry={assets.fishFinGeo}
          material={assets.fishFinMat}
          position={[0.04, -0.10, 0.22]}
          rotation={[0.9, 0.3, -0.6]}
          scale={[0.7, 0.85, 0.22]}
        />
        {/* Surprised cartoon eyes (both sides) */}
        <mesh geometry={assets.fishEyeWhiteGeo} material={assets.eyeWhiteMat} position={[0.28, 0.08, 0.14]} />
        <mesh geometry={assets.fishPupilGeo} material={assets.pupilMat} position={[0.31, 0.08, 0.178]} />
        <mesh geometry={assets.fishEyeWhiteGeo} material={assets.eyeWhiteMat} position={[0.28, 0.08, -0.14]} />
        <mesh geometry={assets.fishPupilGeo} material={assets.pupilMat} position={[0.31, 0.08, -0.178]} />
      </group>

      {/* Tiny tilted wooden rowboat bobbing right on the crest */}
      <group ref={boatGroupRef} name="dkd_wave_tiny_rowboat" scale={[1.15, 1.15, 1.15]}>
        <mesh geometry={assets.boatHullGeo} material={assets.woodMat} />
        {/* Dark timber inner hull floor inset for unmistakable rowboat read */}
        <mesh geometry={assets.seatGeo} material={assets.woodDarkMat} position={[0, 0.214, 0]} scale={[7.2, 0.5, 0.84]} />
        <mesh geometry={assets.seatGeo} material={assets.woodMat} position={[-0.24, 0.232, 0]} scale={[1.05, 1.0, 0.96]} />
        <mesh geometry={assets.seatGeo} material={assets.woodMat} position={[0.24, 0.232, 0]} scale={[1.05, 1.0, 0.96]} />
        {/* Pair of tilted wooden oars */}
        <group position={[0.05, 0.26, 0.32]} rotation={[0.85, 0.15, 0.35]}>
          <mesh geometry={assets.oarGeo} material={assets.woodDarkMat} position={[0, 0.32, 0]} />
          <mesh geometry={assets.oarBladeGeo} material={assets.woodMat} position={[0, 0.80, 0]} />
        </group>
        <group position={[0.05, 0.26, -0.32]} rotation={[-0.85, -0.15, 0.35]}>
          <mesh geometry={assets.oarGeo} material={assets.woodDarkMat} position={[0, 0.32, 0]} />
          <mesh geometry={assets.oarBladeGeo} material={assets.woodMat} position={[0, 0.80, 0]} />
        </group>
      </group>
    </group>
  );
};

// ===========================================================================
// 6. SneezeShockwave
//    Explosive white radial shockwave torus + puffy yellow-cream cartoon dust
//    cloud spheres expanding outward!
// ===========================================================================

export interface SneezeShockwaveProps {
  position: [number, number, number];
  progress: number;
  visible?: boolean;
}

const DUST_PUFF_VERT = /* glsl */ `
  varying vec3 vNormalV;
  ${SR_GLSL_COMMON}

  void main() {
    vec4 localPos = vec4(position, 1.0);
    vec3 localN = normal;
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localN = mat3(instanceMatrix) * localN;
    #endif
    vNormalV = srSafeNorm(normalMatrix * localN);
    gl_Position = projectionMatrix * modelViewMatrix * localPos;
  }
`;

const DUST_PUFF_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vNormalV;
  ${SR_GLSL_COMMON}

  void main() {
    vec3 n = srSafeNorm(vNormalV);
    float l = clamp(dot(n, srSafeNorm(vec3(0.35, 0.88, 0.35))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 creamLight = vec3(1.0, 0.96, 0.80);
    vec3 yellowMid = vec3(0.95, 0.85, 0.58);
    vec3 dustShadow = vec3(0.80, 0.65, 0.39);
    vec3 col = mix(dustShadow, yellowMid, smoothstep(0.28, 0.42, l));
    col = mix(col, creamLight, smoothstep(0.56, 0.68, l));
    gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
  }
`;

const SNEEZE_DUST_COUNT = 28;
const SNEEZE_STREAK_COUNT = 12;
interface DustSeed {
  angle: number;
  elev: number;
  speed: number;
  size: number;
  delay: number;
}

const _snPos = new THREE.Vector3();
const _snQuat = new THREE.Quaternion();
const _snEuler = new THREE.Euler();
const _snScale = new THREE.Vector3();
const _snMat = new THREE.Matrix4();

export const SneezeShockwave: React.FC<SneezeShockwaveProps> = ({
  position,
  progress,
  visible = true,
}) => {
  const torusRef = useRef<THREE.Mesh>(null);
  const innerTorusRef = useRef<THREE.Mesh>(null);
  const dustRef = useRef<THREE.InstancedMesh>(null);
  const streakRef = useRef<THREE.InstancedMesh>(null);

  const p = clamp01(progress);
  const easeOut = 1.0 - Math.pow(1.0 - p, 3.0);
  const ringOpacity = clamp01(1.0 - smoothstep01(0.45, 1.0, p));

  const dustSeeds = useMemo<DustSeed[]>(() => {
    const rng = dkdMulberry32(0x5ee5e01);
    return Array.from({length: SNEEZE_DUST_COUNT}, (_, i) => ({
      angle: (i / SNEEZE_DUST_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.25,
      elev: 0.04 + rng() * 0.45,
      speed: 0.68 + rng() * 0.55,
      size: 0.34 + rng() * 0.46,
      delay: rng() * 0.14,
    }));
  }, []);

  const assets = useMemo(() => {
    const torusGeo = new THREE.TorusGeometry(1, 0.11, 14, 48);
    const dustGeo = new THREE.SphereGeometry(1, 12, 10);
    const streakGeo = new THREE.ConeGeometry(0.09, 1.0, 4);
    streakGeo.rotateX(Math.PI / 2);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const streakMat = new THREE.MeshBasicMaterial({
      color: '#fffce8',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_PUFF_VERT,
      fragmentShader: DUST_PUFF_FRAG,
      uniforms: {uOpacity: {value: 1}},
      transparent: true,
      depthWrite: true,
    });

    return {torusGeo, dustGeo, streakGeo, ringMat, streakMat, dustMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.torusGeo.dispose();
      assets.dustGeo.dispose();
      assets.streakGeo.dispose();
      assets.ringMat.dispose();
      assets.streakMat.dispose();
      assets.dustMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    if (!visible || p <= 0.005 || p >= 0.999) return;

    const rMain = 0.35 + easeOut * 6.8;
    if (torusRef.current) {
      torusRef.current.rotation.set(Math.PI / 2, 0, 0);
      torusRef.current.scale.set(rMain, rMain, Math.max(0.25, 1.15 - p * 0.85));
    }
    if (innerTorusRef.current) {
      const rSec = 0.25 + easeOut * 5.2;
      innerTorusRef.current.rotation.set(Math.PI * 0.42, 0.18, 0.22);
      innerTorusRef.current.scale.set(rSec, rSec, Math.max(0.2, 0.85 - p * 0.65));
    }
    assets.ringMat.opacity = ringOpacity * 0.95;
    assets.streakMat.opacity = ringOpacity * 0.88;
    assets.dustMat.uniforms.uOpacity.value = clamp01(1.0 - smoothstep01(0.60, 1.0, p));

    const dust = dustRef.current;
    if (dust) {
      for (let i = 0; i < SNEEZE_DUST_COUNT; i++) {
        const s = dustSeeds[i];
        const lp = clamp01((p - s.delay) / Math.max(0.25, 1.0 - s.delay));
        const le = 1.0 - Math.pow(1.0 - lp, 2.4);
        const rad = 0.35 + le * 5.2 * s.speed;
        const puffGrow = Math.sin(clamp01(lp * 1.15) * Math.PI * 0.72) * (1.0 - smoothstep01(0.68, 1.0, lp));
        const sz = s.size * (0.4 + puffGrow * 1.35);
        _snPos.set(
          Math.cos(s.angle) * rad,
          0.18 + le * 1.9 * s.elev + Math.sin(lp * Math.PI) * 0.28,
          Math.sin(s.angle) * rad,
        );
        _snQuat.identity();
        _snScale.set(sz * 1.25, sz * 0.92, sz * 1.15);
        _snMat.compose(_snPos, _snQuat, _snScale);
        dust.setMatrixAt(i, _snMat);
      }
      dust.instanceMatrix.needsUpdate = true;
    }

    const streaks = streakRef.current;
    if (streaks) {
      for (let i = 0; i < SNEEZE_STREAK_COUNT; i++) {
        const ang = (i / SNEEZE_STREAK_COUNT) * Math.PI * 2;
        const dist = 0.75 + easeOut * 6.4;
        _snPos.set(Math.cos(ang) * dist, 0.45 + (i % 3) * 0.22, Math.sin(ang) * dist);
        _snEuler.set(0, -ang + Math.PI / 2, 0);
        _snQuat.setFromEuler(_snEuler);
        const len = (1.6 - p * 0.8) * (0.75 + (i % 2) * 0.35);
        _snScale.set(0.85, 0.85, Math.max(0.01, len * ringOpacity));
        _snMat.compose(_snPos, _snQuat, _snScale);
        streaks.setMatrixAt(i, _snMat);
      }
      streaks.instanceMatrix.needsUpdate = true;
    }
  }, [assets, dustSeeds, easeOut, p, ringOpacity, visible]);

  return (
    <group
      name="dkd_sneeze_shockwave"
      position={position}
      visible={visible && p > 0.005 && p < 0.999}
    >
      <mesh ref={torusRef} geometry={assets.torusGeo} material={assets.ringMat} renderOrder={15} frustumCulled={false} />
      <mesh ref={innerTorusRef} geometry={assets.torusGeo} material={assets.ringMat} renderOrder={14} frustumCulled={false} />
      <instancedMesh
        ref={dustRef}
        args={[assets.dustGeo, assets.dustMat, SNEEZE_DUST_COUNT]}
        renderOrder={12}
        frustumCulled={false}
      />
      <instancedMesh
        ref={streakRef}
        args={[assets.streakGeo, assets.streakMat, SNEEZE_STREAK_COUNT]}
        renderOrder={16}
        frustumCulled={false}
      />
    </group>
  );
};

// ===========================================================================
// 7. LucianFireballVfx
//    Bright cel-shaded orange/yellow blazing fireball with trailing ember flecks!
// ===========================================================================

export interface LucianFireballVfxProps {
  position: [number, number, number];
  scale?: number;
  tSec: number;
  visible?: boolean;
}

const FIREBALL_CORE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${SR_GLSL_COMMON}

  void main() {
    vLocalDir = srSafeNorm(position);
    float boil = srFbm3(vec2(vLocalDir.x * 3.0 + uTime * 3.5, vLocalDir.y * 3.0 - uTime * 4.2));
    vec3 p = position * (0.96 + boil * 0.14);
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = srSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FIREBALL_CORE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${SR_GLSL_COMMON}

  void main() {
    vec3 n = srSafeNorm(vNormalV);
    vec3 v = srSafeNorm(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float boil = srFbm3(vec2(vLocalDir.x * 3.4 - uTime * 2.8, vLocalDir.y * 3.6 - uTime * 5.0));
    float heat = clamp(ndv * 0.72 + boil * 0.54, 0.0, 1.0);

    // Crisp 3-band anime cel-shaded fire palette
    vec3 redOrange = vec3(0.92, 0.20, 0.04);
    vec3 brightOrange = vec3(1.0, 0.56, 0.08);
    vec3 hotYellow = vec3(1.0, 0.96, 0.58);

    vec3 col = mix(redOrange, brightOrange, smoothstep(0.32, 0.42, heat));
    col = mix(col, hotYellow, smoothstep(0.68, 0.78, heat));
    gl_FragColor = vec4(col * 1.28, 1.0);
  }
`;

const FIREBALL_SHELL_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${SR_GLSL_COMMON}

  void main() {
    vLocalDir = srSafeNorm(position);
    float lick = srFbm3(vec2(vLocalDir.x * 4.2 + uTime * 4.0, vLocalDir.y * 3.4 - uTime * 5.8));
    vec3 p = position * (1.18 + lick * 0.34);
    p.y += max(0.0, vLocalDir.y) * lick * 0.26;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormalV = srSafeNorm(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FIREBALL_SHELL_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${SR_GLSL_COMMON}

  void main() {
    vec3 n = srSafeNorm(vNormalV);
    vec3 v = srSafeNorm(vViewPos);
    float rim = pow(max(0.0001, 1.0 - clamp(abs(dot(n, v)), 0.0, 1.0)), 1.35);
    float flame = srFbm3(vec2(vLocalDir.z * 3.5 + uTime * 3.2, vLocalDir.y * 4.4 - uTime * 6.0));
    float mask = smoothstep(0.24, 0.68, flame) * rim;
    vec3 col = mix(vec3(1.0, 0.26, 0.06), vec3(1.0, 0.85, 0.22), smoothstep(0.35, 0.78, flame));
    gl_FragColor = vec4(col * 1.45, clamp(mask * 0.92, 0.0, 0.92));
  }
`;

const FB_EMBER_COUNT = 26;
interface FbEmberSeed {
  angle: number;
  radius: number;
  phase: number;
  speed: number;
  scale: number;
}

const _fbPos = new THREE.Vector3();
const _fbQuat = new THREE.Quaternion();
const _fbEuler = new THREE.Euler();
const _fbScale = new THREE.Vector3();
const _fbMat = new THREE.Matrix4();
const _fbColor = new THREE.Color();

export const LucianFireballVfx: React.FC<LucianFireballVfxProps> = ({
  position,
  scale = 1,
  tSec,
  visible = true,
}) => {
  const emberRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);

  const emberSeeds = useMemo<FbEmberSeed[]>(() => {
    const rng = dkdMulberry32(0xf1aeb411);
    return Array.from({length: FB_EMBER_COUNT}, () => ({
      angle: rng() * Math.PI * 2,
      radius: 0.42 + rng() * 0.68,
      phase: rng(),
      speed: 0.85 + rng() * 0.95,
      scale: 0.045 + rng() * 0.055,
    }));
  }, []);

  const assets = useMemo(() => {
    const sphereGeo = new THREE.SphereGeometry(0.62, 26, 20);
    const emberGeo = new THREE.OctahedronGeometry(1, 0);

    const coreMat = new THREE.ShaderMaterial({
      vertexShader: FIREBALL_CORE_VERT,
      fragmentShader: FIREBALL_CORE_FRAG,
      uniforms: {uTime: {value: 0}},
      toneMapped: false,
    });

    const shellMat = new THREE.ShaderMaterial({
      vertexShader: FIREBALL_SHELL_VERT,
      fragmentShader: FIREBALL_SHELL_FRAG,
      uniforms: {uTime: {value: 0}},
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    const emberMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {sphereGeo, emberGeo, coreMat, shellMat, emberMat};
  }, []);

  useEffect(() => {
    return () => {
      assets.sphereGeo.dispose();
      assets.emberGeo.dispose();
      assets.coreMat.dispose();
      assets.shellMat.dispose();
      assets.emberMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    assets.coreMat.uniforms.uTime.value = tSec;
    assets.shellMat.uniforms.uTime.value = tSec;

    if (coreRef.current) {
      coreRef.current.rotation.y = tSec * 2.1;
    }

    const embers = emberRef.current;
    if (!embers || !visible) return;
    for (let i = 0; i < FB_EMBER_COUNT; i++) {
      const s = emberSeeds[i];
      const life = (s.phase + tSec * s.speed) % 1;
      const ang = s.angle + tSec * 2.8 + life * 2.6;
      const rad = s.radius * (0.68 + life * 0.85);
      const y = -0.15 + life * 1.65;
      const sz = s.scale * Math.sin(life * Math.PI);
      _fbPos.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      _fbEuler.set(tSec * 4.5 + i, ang, tSec * 3.0);
      _fbQuat.setFromEuler(_fbEuler);
      _fbScale.set(sz * 0.72, sz * 1.55, sz * 0.72);
      _fbMat.compose(_fbPos, _fbQuat, _fbScale);
      embers.setMatrixAt(i, _fbMat);

      _fbColor.set(i % 3 === 0 ? '#fff080' : i % 3 === 1 ? '#ff8b14' : '#ff3a14');
      embers.setColorAt(i, _fbColor);
    }
    embers.instanceMatrix.needsUpdate = true;
    if (embers.instanceColor) embers.instanceColor.needsUpdate = true;
  }, [assets, emberSeeds, tSec, visible]);

  return (
    <group
      name="dkd_lucian_fireball_vfx"
      position={position}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      <mesh ref={coreRef} geometry={assets.sphereGeo} material={assets.coreMat} renderOrder={14} frustumCulled={false} />
      <mesh geometry={assets.sphereGeo} material={assets.shellMat} renderOrder={15} frustumCulled={false} />
      <instancedMesh
        ref={emberRef}
        args={[assets.emberGeo, assets.emberMat, FB_EMBER_COUNT]}
        renderOrder={16}
        frustumCulled={false}
      />
    </group>
  );
};

// ===========================================================================
// 8. ComicBoomOverlay
//    Dynamic 2D Remotion overlay jagged comic starburst "BOOM!"
//    Pure CSS/SVG, zero flicker!
// ===========================================================================

export interface ComicBoomOverlayProps {
  rawFrame: number;
  startFrame: number;
  endFrame: number;
  label?: string;
}

function buildStarburstPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  phase: number,
): string {
  const pts: string[] = [];
  const total = spikes * 2;
  for (let i = 0; i < total; i++) {
    const a = (i / total) * Math.PI * 2 + phase;
    const isOuter = i % 2 === 0;
    // Deterministic comic irregularity with zero flicker
    const mod = isOuter
      ? 0.86 + 0.24 * Math.abs(Math.sin(i * 1.9 + phase))
      : 0.84 + 0.20 * Math.abs(Math.cos(i * 2.3));
    const r = (isOuter ? outerR : innerR) * mod;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
}

export const ComicBoomOverlay: React.FC<ComicBoomOverlayProps> = ({
  rawFrame,
  startFrame,
  endFrame,
  label = 'BOOM!',
}) => {
  if (rawFrame < startFrame || rawFrame > endFrame) {
    return null;
  }

  const span = Math.max(1, endFrame - startFrame);
  const local = rawFrame - startFrame;
  const p = clamp01(local / span);

  // Snappy comic punch pop-in (overshoot to 1.18 -> settle to 1.0) & clean fade-out
  const popIn = smoothstep01(0.0, 0.16, p);
  const settle = smoothstep01(0.16, 0.34, p);
  const scalePop = 0.22 + popIn * 0.96 - settle * 0.18 + smoothstep01(0.80, 1.0, p) * 0.12;
  const alpha = clamp01(smoothstep01(0.0, 0.08, p) * (1.0 - smoothstep01(0.78, 1.0, p)));
  // Gentle smooth harmonic tremble (zero strobe / zero flicker)
  const wobbleDeg = -6 + Math.sin(local * 0.85) * 2.2 * (1.0 - p * 0.7);
  const offsetX = Math.cos(local * 1.1) * 4.0 * (1.0 - p);
  const offsetY = Math.sin(local * 1.35) * 3.0 * (1.0 - p);

  const outerBurst = buildStarburstPath(450, 290, 275, 148, 14, -0.18);
  const midBurst = buildStarburstPath(450, 290, 224, 122, 14, -0.06);
  const innerBurst = buildStarburstPath(450, 290, 168, 96, 12, 0.12);

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        opacity: alpha,
      }}
    >
      <div
        style={{
          width: 900,
          height: 580,
          transform: `translate(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px) rotate(${wobbleDeg.toFixed(2)}deg) scale(${scalePop.toFixed(3)})`,
          filter: 'drop-shadow(10px 12px 0px rgba(13, 9, 16, 0.88))',
        }}
      >
        <svg viewBox="0 0 900 580" width="900" height="580" style={{overflow: 'visible'}}>
          {/* Comic speed wedges */}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
            const ang = (idx / 8) * Math.PI * 2 + 0.25;
            const x1 = 450 + Math.cos(ang) * 265;
            const y1 = 290 + Math.sin(ang) * 245;
            const x2 = 450 + Math.cos(ang - 0.045) * 365;
            const y2 = 290 + Math.sin(ang - 0.045) * 330;
            const x3 = 450 + Math.cos(ang + 0.045) * 365;
            const y3 = 290 + Math.sin(ang + 0.045) * 330;
            return (
              <polygon
                key={idx}
                points={`${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x3.toFixed(1)},${y3.toFixed(1)}`}
                fill="#0d0910"
                opacity="0.92"
              />
            );
          })}

          {/* Multi-layered jagged comic starburst */}
          <path d={outerBurst} fill="#ff3419" stroke="#0d0910" strokeWidth="14" strokeLinejoin="miter" />
          <path d={midBurst} fill="#ff9d1c" stroke="#0d0910" strokeWidth="8" strokeLinejoin="miter" />
          <path d={innerBurst} fill="#ffe947" />
          <ellipse cx="450" cy="290" rx="115" ry="72" fill="#fffbe0" opacity="0.82" />

          {/* Bold comic action lettering */}
          <text
            x="456"
            y="335"
            textAnchor="middle"
            fill="#0d0910"
            style={{
              fontFamily: 'Impact, "Arial Black", sans-serif',
              fontSize: '126px',
              fontWeight: 900,
              letterSpacing: '4px',
            }}
          >
            {label}
          </text>
          <text
            x="450"
            y="328"
            textAnchor="middle"
            fill="#ff2614"
            stroke="#0d0910"
            strokeWidth="22"
            strokeLinejoin="round"
            style={{
              fontFamily: 'Impact, "Arial Black", sans-serif',
              fontSize: '126px',
              fontWeight: 900,
              letterSpacing: '4px',
              paintOrder: 'stroke',
            }}
          >
            {label}
          </text>
        </svg>
      </div>
    </AbsoluteFill>
  );
};
