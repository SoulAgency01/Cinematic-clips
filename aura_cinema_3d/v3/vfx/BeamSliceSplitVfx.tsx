import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {BeamSliceSplitEvent} from '../types';
import {Vec3Tuple} from '../../combat/types';
import {
  clamp01,
  getElementTheme,
  hashString,
  mulberry32,
  smoothstep01,
} from '../../combat/vfx/ElementalThemes';

export interface BeamSliceSplitVfxProps {
  rawFrame: number;
  event: BeamSliceSplitEvent;
  casterPos: Vec3Tuple;
  slicerPos: Vec3Tuple;
  vfxAnimTime: number;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const SPLIT_SPARK_COUNT = 32;

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform vec3 uSliceEdgeColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uLayer;
  uniform float uSliceGlow;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float bsHash21(vec2 p) {
    vec2 q = fract(p * vec2(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
  }

  float bsNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = bsHash21(i);
    float b = bsHash21(i + vec2(1.0, 0.0));
    float c = bsHash21(i + vec2(0.0, 1.0));
    float d = bsHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float bsFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * bsNoise(p);
      p = p * 2.05 + vec2(3.1, 7.2);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(0.0001, 1.0 - ndv), uLayer > 0.5 ? 1.55 : 0.9);

    float flow = bsFbm3(vec2(vUv.x * 10.0, vUv.y * 5.0 - uTime * 11.5));
    float hotStreak = bsNoise(vec2(vUv.x * 22.0 + 2.7, vUv.y * 9.0 - uTime * 18.0));
    float axial = clamp(flow * 0.65 + hotStreak * 0.55, 0.0, 1.0);
    float pulse = 0.86 + 0.14 * sin(vUv.y * 18.0 - uTime * 22.0);
    float endTaper = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.90, vUv.y);

    vec3 innerCol = mix(uPrimaryColor, uCoreColor, clamp(pow(max(0.0001, ndv), 0.72) * 0.86 + 0.18, 0.0, 1.0));
    vec3 outerCol = mix(uSecondaryColor, uPrimaryColor, clamp(axial * 0.78 + fres * 0.45, 0.0, 1.0));
    outerCol = mix(outerCol, uCoreColor, clamp(pow(max(0.0001, axial), 2.8) * 0.62, 0.0, 1.0));
    vec3 col = mix(innerCol, outerCol, uLayer);

    // Highlight razor slice edge near origin of diverging cleaved halves
    float sliceProximity = smoothstep(0.24, 0.0, vUv.y) * uSliceGlow;
    col = mix(col, uSliceEdgeColor, clamp(sliceProximity * 0.82, 0.0, 1.0));

    float intensity = uLayer > 0.5 ? (0.88 + axial * 0.35) : (1.18 * pulse);
    float alphaBase = uLayer > 0.5
      ? clamp((0.22 + fres * 0.62 + pow(max(0.0001, axial), 2.1) * 0.42) * endTaper, 0.0, 0.82)
      : clamp((0.76 + pow(max(0.0001, ndv), 1.4) * 0.24) * endTaper, 0.0, 0.98);

    gl_FragColor = vec4(col * intensity, alphaBase * uOpacity);
  }
`;

const HELIX_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HELIX_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uDirection;
  varying vec2 vUv;

  void main() {
    float flow = sin(vUv.x * 26.0 - uTime * 21.0 * uDirection) * 0.5 + 0.5;
    float hotRibbon = smoothstep(0.22, 0.88, flow);
    float tipFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.90, vUv.x);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(hotRibbon * 0.62, 0.0, 1.0));
    float alpha = clamp((0.32 + hotRibbon * 0.52) * tipFade * uOpacity, 0.0, 0.82);
    gl_FragColor = vec4(col * 1.12, alpha);
  }
`;

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RING_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float safeX = abs(p.x) < 0.0001 ? 0.0001 : p.x;
    float ang = atan(p.y, safeX);
    float ripple = 0.035 * sin(ang * 8.0 + uTime * 11.0);
    float rad = 0.24 + uProgress * 0.64 + ripple;
    float band = (1.0 - smoothstep(rad, rad + 0.11, r)) * smoothstep(rad - 0.19, rad - 0.02, r);
    float dThin = (r - rad) / 0.025;
    float thin = exp(-dThin * dThin * 4.5);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(thin * 0.95, 0.0, 1.0));
    float alpha = clamp((band * 0.65 + thin * 0.52) * uOpacity, 0.0, 0.82);
    gl_FragColor = vec4(col * 1.42, alpha);
  }
`;

const CRESCENT_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float safeX = abs(p.x) < 0.0001 ? 0.0001 : p.x;
    float ang = atan(p.y, safeX);

    // Asymmetric blazing blade-edge crescent arc sweeping around the slice apex (true quadratic ring curve)
    float arcMask = smoothstep(-0.25, 0.45, p.x + 0.28 * cos(ang));
    float rad = 0.42 + uProgress * 0.34;
    float thickness = 0.12 * (1.0 - 0.35 * abs(p.y));
    float dArc = (r - rad) / max(0.025, thickness);
    float dRazor = (r - rad) / 0.022;
    float arc = exp(-dArc * dArc * 4.0);
    float razor = exp(-dRazor * dRazor * 5.2);
    float sizzle = 0.8 + 0.2 * sin(ang * 14.0 - uTime * 24.0);

    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(razor * 1.05, 0.0, 1.0));
    float alpha = clamp((arc * 0.68 + razor * 0.88) * arcMask * sizzle * uOpacity, 0.0, 0.90);
    gl_FragColor = vec4(col * 1.55, alpha);
  }
`;

function createHelixGeometry(turns: number, radius: number, tubeRadius: number, phaseOffset: number): THREE.TubeGeometry {
  const samples = 52;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const ang = t * Math.PI * 2 * turns + phaseOffset;
    const r = radius * (0.92 + 0.14 * Math.sin(t * Math.PI));
    pts.push(new THREE.Vector3(Math.cos(ang) * r, t, Math.sin(ang) * r));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, tubeRadius, 6, false);
}

/**
 * Builds a gracefully curving split-beam half along +Y (0..1) curving outward in +X
 * so two mirrored halves form an unmistakable diverging cleave silhouette!
 */
function createCurvedSplitHalfGeometry(baseRadius: number, tipRadius: number, curveOutX: number): THREE.TubeGeometry {
  const samples = 36;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    // Slight initial split offset at apex + smooth outward arc
    const x = 0.05 + Math.pow(t, 1.38) * curveOutX;
    const y = t;
    pts.push(new THREE.Vector3(x, y, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 36, baseRadius, 12, false);

  // Taper radius slightly toward far end for sleek anime energy lance tip
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    const t = clamp01(vy);
    const cx = 0.05 + Math.pow(t, 1.38) * curveOutX;
    const ratio = (baseRadius + (tipRadius - baseRadius) * Math.pow(t, 0.85)) / baseRadius;
    pos.setX(i, cx + (pos.getX(i) - cx) * ratio);
    pos.setZ(i, pos.getZ(i) * ratio);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

interface SplitSparkSeed {
  side: number;
  spreadAng: number;
  elev: number;
  speed: number;
  lifeSec: number;
  size: number;
  colorPick: number;
}

function buildSplitSparks(seed: number): SplitSparkSeed[] {
  const rng = mulberry32(seed);
  const out: SplitSparkSeed[] = [];
  for (let i = 0; i < SPLIT_SPARK_COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    out.push({
      side,
      spreadAng: (0.28 + rng() * 0.85) * side,
      elev: (rng() - 0.35) * 0.9,
      speed: 4.5 + rng() * 7.5,
      lifeSec: 0.32 + rng() * 0.38,
      size: 0.032 + rng() * 0.042,
      colorPick: rng(),
    });
  }
  return out;
}

const _origin = new THREE.Vector3();
const _slicer = new THREE.Vector3();
const _apex = new THREE.Vector3();
const _toCasterXZ = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _beamRight = new THREE.Vector3();
const _planeUp = new THREE.Vector3();
const _beamQuat = new THREE.Quaternion();
const _branchDir = new THREE.Vector3();
const _branchOut = new THREE.Vector3();
const _branchZ = new THREE.Vector3();
const _branchBasis = new THREE.Matrix4();
const _branchQuat = new THREE.Quaternion();
const _sparkPos = new THREE.Vector3();
const _sparkVel = new THREE.Vector3();
const _sparkQuat = new THREE.Quaternion();
const _sparkScale = new THREE.Vector3();
const _sparkMat4 = new THREE.Matrix4();
const _sparkCol = new THREE.Color();
const _goldAccent = new THREE.Color('#ffba38');
const _tmpCol = new THREE.Color();

export const BeamSliceSplitVfx: React.FC<BeamSliceSplitVfxProps> = ({
  rawFrame,
  event,
  casterPos,
  slicerPos,
  vfxAnimTime,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const mainGroupRef = useRef<THREE.Group>(null);
  const mainShaftRef = useRef<THREE.Group>(null);
  const mainHelixARef = useRef<THREE.Mesh>(null);
  const mainHelixBRef = useRef<THREE.Mesh>(null);
  const emitterGroupRef = useRef<THREE.Group>(null);
  const emitterCoreRef = useRef<THREE.Mesh>(null);
  const emitterRingRefs = useRef<Array<THREE.Mesh | null>>([null, null, null]);

  const splitGroupRef = useRef<THREE.Group>(null);
  const leftBranchRef = useRef<THREE.Group>(null);
  const rightBranchRef = useRef<THREE.Group>(null);
  const crescentGroupRef = useRef<THREE.Group>(null);
  const crescentMeshRef = useRef<THREE.Mesh>(null);
  const sliceRingRef = useRef<THREE.Mesh>(null);
  const sliceFlashRef = useRef<THREE.Mesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);

  const sparkSeeds = useMemo(
    () => buildSplitSparks(hashString(`${event.casterId}_${event.slicerId}_${event.splitFrame}`) ^ 0xa5a55a5a),
    [event.casterId, event.slicerId, event.splitFrame],
  );

  const assets = useMemo(() => {
    const coreCyl = new THREE.CylinderGeometry(0.17, 0.22, 1, 16, 1, true);
    coreCyl.translate(0, 0.5, 0);
    const sheathCyl = new THREE.CylinderGeometry(0.46, 0.60, 1, 20, 1, true);
    sheathCyl.translate(0, 0.5, 0);
    const helixA = createHelixGeometry(3.2, 0.58, 0.046, 0);
    const helixB = createHelixGeometry(2.6, 0.74, 0.038, Math.PI);

    const splitCoreGeo = createCurvedSplitHalfGeometry(0.11, 0.035, 0.28);
    const splitSheathGeo = createCurvedSplitHalfGeometry(0.28, 0.095, 0.30);

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
    const sparkGeo = new THREE.BoxGeometry(1, 1, 1);

    const makeBeamMat = (layer: number) =>
      new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#ff3b28')},
          uSecondaryColor: {value: new THREE.Color('#a40d1e')},
          uCoreColor: {value: new THREE.Color('#ffd9a8')},
          uSliceEdgeColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uLayer: {value: layer},
          uSliceGlow: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

    const coreMat = makeBeamMat(0);
    const sheathMat = makeBeamMat(1);
    const splitCoreMat = makeBeamMat(0);
    const splitSheathMat = makeBeamMat(1);

    const helixMatA = new THREE.ShaderMaterial({
      vertexShader: HELIX_VERT,
      fragmentShader: HELIX_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#ffba38')},
        uCoreColor: {value: new THREE.Color('#fff8d6')},
        uTime: {value: 0},
        uOpacity: {value: 0},
        uDirection: {value: 1},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const helixMatB = new THREE.ShaderMaterial({
      vertexShader: HELIX_VERT,
      fragmentShader: HELIX_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#ff3b28')},
        uCoreColor: {value: new THREE.Color('#ffd9a8')},
        uTime: {value: 0},
        uOpacity: {value: 0},
        uDirection: {value: -1},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const emitterRingMats = [0, 1, 2].map(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: RING_VERT,
          fragmentShader: RING_FRAG,
          uniforms: {
            uPrimaryColor: {value: new THREE.Color('#ff3b28')},
            uCoreColor: {value: new THREE.Color('#ffd9a8')},
            uProgress: {value: 0.3},
            uOpacity: {value: 0},
            uTime: {value: 0},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
    );

    const sliceRingMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
        uCoreColor: {value: new THREE.Color('#e8fbff')},
        uProgress: {value: 0.2},
        uOpacity: {value: 0},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const crescentMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: CRESCENT_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
        uCoreColor: {value: new THREE.Color('#ffffff')},
        uProgress: {value: 0},
        uOpacity: {value: 0},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const emitterCoreMat = new THREE.MeshBasicMaterial({
      color: '#ffd9a8',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const sliceFlashMat = new THREE.MeshBasicMaterial({
      color: '#e8fbff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {
      coreCyl,
      sheathCyl,
      helixA,
      helixB,
      splitCoreGeo,
      splitSheathGeo,
      planeGeo,
      sphereGeo,
      sparkGeo,
      coreMat,
      sheathMat,
      splitCoreMat,
      splitSheathMat,
      helixMatA,
      helixMatB,
      emitterRingMats,
      sliceRingMat,
      crescentMat,
      emitterCoreMat,
      sliceFlashMat,
      sparkMat,
    };
  }, []);

  useEffect(() => {
    const sparks = sparkMeshRef.current;
    if (sparks) {
      _sparkScale.set(0, 0, 0);
      _sparkMat4.compose(_sparkPos.set(0, 0, 0), _sparkQuat.identity(), _sparkScale);
      _sparkCol.set('#ffffff');
      for (let i = 0; i < SPLIT_SPARK_COUNT; i++) {
        sparks.setMatrixAt(i, _sparkMat4);
        sparks.setColorAt(i, _sparkCol);
      }
      sparks.instanceMatrix.needsUpdate = true;
      if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    }
    return () => {
      sparks?.dispose();
      assets.coreCyl.dispose();
      assets.sheathCyl.dispose();
      assets.helixA.dispose();
      assets.helixB.dispose();
      assets.splitCoreGeo.dispose();
      assets.splitSheathGeo.dispose();
      assets.planeGeo.dispose();
      assets.sphereGeo.dispose();
      assets.sparkGeo.dispose();
      assets.coreMat.dispose();
      assets.sheathMat.dispose();
      assets.splitCoreMat.dispose();
      assets.splitSheathMat.dispose();
      assets.helixMatA.dispose();
      assets.helixMatB.dispose();
      assets.emitterRingMats.forEach((m) => m.dispose());
      assets.sliceRingMat.dispose();
      assets.crescentMat.dispose();
      assets.emitterCoreMat.dispose();
      assets.sliceFlashMat.dispose();
      assets.sparkMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const mainGroup = mainGroupRef.current;
    const mainShaft = mainShaftRef.current;
    const splitGroup = splitGroupRef.current;
    if (!root || !mainGroup || !mainShaft || !splitGroup) return;

    const active = rawFrame >= event.beamStartFrame && rawFrame <= event.beamEndFrame;
    root.visible = active;
    if (!active) return;

    const beamTheme = getElementTheme(event.elementBeam);
    const sliceTheme = getElementTheme(event.elementSlice);

    const totalSpan = Math.max(1, event.beamEndFrame - event.beamStartFrame);
    const totalP = clamp01((rawFrame - event.beamStartFrame) / totalSpan);
    const isSplit = rawFrame >= event.splitFrame;

    _slicer.set(slicerPos[0], slicerPos[1], slicerPos[2]);
    _toCasterXZ.set(casterPos[0] - slicerPos[0], 0, casterPos[2] - slicerPos[2]);
    if (_toCasterXZ.lengthSq() < 1e-5) {
      _toCasterXZ.set(0, 0, -1);
    } else {
      _toCasterXZ.normalize();
    }

    // Muzzle from Malakor (casterPos + chest height + forward cast reach)
    _origin.set(
      casterPos[0] - _toCasterXZ.x * 0.45,
      casterPos[1] + 1.38,
      casterPos[2] - _toCasterXZ.z * 0.45,
    );

    // Exact raised celestial_jian slice apex in front of Vaelen
    _apex.set(
      slicerPos[0] + _toCasterXZ.x * 0.55,
      slicerPos[1] + 1.32,
      slicerPos[2] + _toCasterXZ.z * 0.55,
    );

    _beamDir.subVectors(_apex, _origin);
    const distToApex = Math.max(0.6, _beamDir.length());
    _beamDir.normalize();
    _beamQuat.setFromUnitVectors(UP_AXIS, _beamDir);

    // Pre-split & post-split timing envelopes
    const preSpan = Math.max(1, event.splitFrame - event.beamStartFrame);
    const preP = clamp01((rawFrame - event.beamStartFrame) / preSpan);
    const chargePhase = smoothstep01(0.0, 0.20, preP);
    const firePhase = isSplit ? 1.0 : smoothstep01(0.16, 0.34, preP);
    const beamExtend = isSplit ? 1.0 : smoothstep01(0.08, 0.38, preP);
    const endFadeOut = 1.0 - smoothstep01(0.82, 1.0, totalP);

    const flutter = 0.92 + 0.10 * Math.sin(vfxAnimTime * 42.0);
    const mainRadiusScale = Math.max(0.06, (0.28 + 0.86 * firePhase) * endFadeOut * flutter);
    const mainOpacity = clamp01((0.35 + 0.65 * firePhase) * endFadeOut);

    mainGroup.position.copy(_origin);
    mainGroup.quaternion.copy(_beamQuat);

    // In Phase A, beam shoots across arena up to apex; in Phase B, shaft terminates cleanly right at apex!
    const curLen = Math.max(0.02, distToApex * beamExtend);
    mainShaft.visible = beamExtend > 0.02 && mainOpacity > 0.02;
    mainShaft.scale.set(mainRadiusScale, curLen, mainRadiusScale);

    if (mainHelixARef.current) {
      mainHelixARef.current.rotation.y = vfxAnimTime * 11.8;
    }
    if (mainHelixBRef.current) {
      mainHelixBRef.current.rotation.y = -vfxAnimTime * 8.6;
    }

    // Molten gold accent blends nicely with crimson abyssal beams
    _tmpCol.copy(_goldAccent).lerp(new THREE.Color(beamTheme.coreHex), 0.35);

    assets.coreMat.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
    assets.coreMat.uniforms.uSecondaryColor.value.set(beamTheme.secondaryHex);
    assets.coreMat.uniforms.uCoreColor.value.set(beamTheme.coreHex);
    assets.coreMat.uniforms.uSliceEdgeColor.value.set(sliceTheme.coreHex);
    assets.coreMat.uniforms.uTime.value = vfxAnimTime;
    assets.coreMat.uniforms.uOpacity.value = mainOpacity;
    assets.coreMat.uniforms.uSliceGlow.value = 0;

    assets.sheathMat.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
    assets.sheathMat.uniforms.uSecondaryColor.value.set(beamTheme.secondaryHex);
    assets.sheathMat.uniforms.uCoreColor.value.copy(_tmpCol);
    assets.sheathMat.uniforms.uSliceEdgeColor.value.set(sliceTheme.primaryHex);
    assets.sheathMat.uniforms.uTime.value = vfxAnimTime;
    assets.sheathMat.uniforms.uOpacity.value = mainOpacity;
    assets.sheathMat.uniforms.uSliceGlow.value = 0;

    assets.helixMatA.uniforms.uPrimaryColor.value.copy(_tmpCol);
    assets.helixMatA.uniforms.uCoreColor.value.set(beamTheme.coreHex);
    assets.helixMatA.uniforms.uTime.value = vfxAnimTime;
    assets.helixMatA.uniforms.uOpacity.value = mainOpacity * firePhase;

    assets.helixMatB.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
    assets.helixMatB.uniforms.uCoreColor.value.set(beamTheme.coreHex);
    assets.helixMatB.uniforms.uTime.value = vfxAnimTime;
    assets.helixMatB.uniforms.uOpacity.value = mainOpacity * firePhase * 0.92;

    if (emitterGroupRef.current) {
      emitterGroupRef.current.visible = chargePhase * endFadeOut > 0.02;
      if (emitterCoreRef.current) {
        const ec = (0.30 + chargePhase * 0.44 + firePhase * 0.14) * endFadeOut * flutter;
        emitterCoreRef.current.scale.set(ec, ec, ec);
        assets.emitterCoreMat.color.set(beamTheme.coreHex);
        assets.emitterCoreMat.opacity = clamp01(chargePhase * endFadeOut * 0.92);
      }
      for (let r = 0; r < 3; r++) {
        const rm = emitterRingRefs.current[r];
        const rMat = assets.emitterRingMats[r];
        if (!rm || !rMat) continue;
        const cycle = (vfxAnimTime * 2.2 + r * 0.33) % 1;
        const ringScale = 1.2 + r * 0.65 + (1 - chargePhase) * 0.65;
        rm.position.set(0, 0.06 + r * 0.36, 0);
        rm.rotation.set(Math.PI / 2, 0, vfxAnimTime * (r % 2 === 0 ? 4.2 : -4.2));
        rm.scale.set(ringScale, ringScale, 1);
        if (r === 1) {
          rMat.uniforms.uPrimaryColor.value.copy(_tmpCol);
        } else {
          rMat.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
        }
        rMat.uniforms.uCoreColor.value.set(beamTheme.coreHex);
        rMat.uniforms.uProgress.value = cycle * 0.72 + 0.12;
        rMat.uniforms.uOpacity.value = clamp01(chargePhase * endFadeOut * 0.9);
        rMat.uniforms.uTime.value = vfxAnimTime;
      }
    }

    // Phase B: Cleave cleanly into TWO diverging curved beam halves + electric-cyan slice sparks!
    splitGroup.visible = isSplit && endFadeOut > 0.02;
    if (!splitGroup.visible) return;

    const splitAgeFrames = Math.max(0, rawFrame - event.splitFrame);
    const splitSpan = Math.max(1, event.beamEndFrame - event.splitFrame);
    const splitP = clamp01(splitAgeFrames / splitSpan);
    const shootLenP = smoothstep01(0.0, 0.20, splitP);
    const spreadEase = smoothstep01(0.0, 0.55, splitP);

    // Diverging angle spreads from +-22 deg up to +-32 deg past Vaelen's left & right shoulders
    const spreadRad = THREE.MathUtils.degToRad(22 + 10 * spreadEase);
    const branchLen = 1.4 + shootLenP * 5.6;
    const branchWidth = Math.max(0.12, (0.85 + 0.22 * (1.0 - splitP * 0.25)) * endFadeOut * flutter);

    splitGroup.position.copy(_apex);
    // Orthonormal horizontal basis around beamDir so curved halves ALWAYS bow outward symmetrically
    _beamRight.crossVectors(UP_AXIS, _beamDir);
    if (_beamRight.lengthSq() < 1e-5) _beamRight.set(1, 0, 0);
    _beamRight.normalize();
    _planeUp.crossVectors(_beamDir, _beamRight).normalize();

    // Right split half: bends cleanly outward toward +_beamRight
    if (rightBranchRef.current) {
      _branchDir
        .copy(_beamDir)
        .multiplyScalar(Math.cos(spreadRad))
        .addScaledVector(_beamRight, Math.sin(spreadRad))
        .addScaledVector(UP_AXIS, 0.09)
        .normalize();
      _branchOut.crossVectors(_planeUp, _branchDir).normalize();
      _branchZ.crossVectors(_branchOut, _branchDir).normalize();
      _branchBasis.makeBasis(_branchOut, _branchDir, _branchZ);
      _branchQuat.setFromRotationMatrix(_branchBasis);
      rightBranchRef.current.quaternion.copy(_branchQuat);
      rightBranchRef.current.scale.set(branchWidth, branchLen, branchWidth);
    }

    // Left split half: bends cleanly outward toward -_beamRight (right-handed basis, positive scale)
    if (leftBranchRef.current) {
      _branchDir
        .copy(_beamDir)
        .multiplyScalar(Math.cos(spreadRad))
        .addScaledVector(_beamRight, -Math.sin(spreadRad))
        .addScaledVector(UP_AXIS, 0.09)
        .normalize();
      _branchOut.crossVectors(_branchDir, _planeUp).normalize();
      _branchZ.crossVectors(_branchOut, _branchDir).normalize();
      _branchBasis.makeBasis(_branchOut, _branchDir, _branchZ);
      _branchQuat.setFromRotationMatrix(_branchBasis);
      leftBranchRef.current.quaternion.copy(_branchQuat);
      leftBranchRef.current.scale.set(branchWidth, branchLen, branchWidth);
    }

    assets.splitCoreMat.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
    assets.splitCoreMat.uniforms.uSecondaryColor.value.set(beamTheme.secondaryHex);
    assets.splitCoreMat.uniforms.uCoreColor.value.set(beamTheme.coreHex);
    assets.splitCoreMat.uniforms.uSliceEdgeColor.value.set(sliceTheme.coreHex);
    assets.splitCoreMat.uniforms.uTime.value = vfxAnimTime;
    assets.splitCoreMat.uniforms.uOpacity.value = clamp01(endFadeOut * 0.96);
    assets.splitCoreMat.uniforms.uSliceGlow.value = 1.0;

    assets.splitSheathMat.uniforms.uPrimaryColor.value.set(beamTheme.primaryHex);
    assets.splitSheathMat.uniforms.uSecondaryColor.value.set(beamTheme.secondaryHex);
    assets.splitSheathMat.uniforms.uCoreColor.value.copy(_tmpCol);
    assets.splitSheathMat.uniforms.uSliceEdgeColor.value.set(sliceTheme.primaryHex);
    assets.splitSheathMat.uniforms.uTime.value = vfxAnimTime;
    assets.splitSheathMat.uniforms.uOpacity.value = clamp01(endFadeOut * 0.92);
    assets.splitSheathMat.uniforms.uSliceGlow.value = 0.85;

    // Blinding electric-cyan blade-edge slice crescent sparks right at the apex
    const sliceBurstP = clamp01(splitAgeFrames / Math.min(18, Math.max(8, splitSpan * 0.65)));
    const sliceFade = (1.0 - smoothstep01(0.45, 1.0, sliceBurstP)) * endFadeOut;

    if (crescentGroupRef.current && crescentMeshRef.current) {
      crescentGroupRef.current.quaternion.copy(_beamQuat);
      // Tilt crescent diagonally (~62 deg) matching heaven_splitting_crescent cleave plane
      crescentMeshRef.current.rotation.set(Math.PI * 0.5, 0.32, 0.46 + sliceBurstP * 0.45);
      const cScale = 1.20 + sliceBurstP * 1.45;
      crescentMeshRef.current.scale.set(cScale, cScale * 1.15, 1);

      assets.crescentMat.uniforms.uPrimaryColor.value.set(sliceTheme.primaryHex);
      assets.crescentMat.uniforms.uCoreColor.value.set(sliceTheme.coreHex);
      assets.crescentMat.uniforms.uProgress.value = sliceBurstP;
      assets.crescentMat.uniforms.uOpacity.value = clamp01(sliceFade * 1.15);
      assets.crescentMat.uniforms.uTime.value = vfxAnimTime;
    }

    if (sliceRingRef.current) {
      sliceRingRef.current.quaternion.copy(_beamQuat);
      sliceRingRef.current.rotateX(Math.PI * 0.5);
      const sr = 1.45 + sliceBurstP * 2.85;
      sliceRingRef.current.scale.set(sr, sr, 1);
      assets.sliceRingMat.uniforms.uPrimaryColor.value.set(sliceTheme.primaryHex);
      assets.sliceRingMat.uniforms.uCoreColor.value.set(sliceTheme.coreHex);
      assets.sliceRingMat.uniforms.uProgress.value = sliceBurstP;
      assets.sliceRingMat.uniforms.uOpacity.value = clamp01(sliceFade * 0.95);
      assets.sliceRingMat.uniforms.uTime.value = vfxAnimTime;
    }

    if (sliceFlashRef.current) {
      const fSize = (0.18 + (1.0 - sliceBurstP) * 0.18) * endFadeOut;
      sliceFlashRef.current.scale.set(fSize, fSize, fSize);
      assets.sliceFlashMat.color.set(sliceTheme.coreHex);
      assets.sliceFlashMat.opacity = clamp01(sliceFade * 0.34);
    }

    if (sparkMeshRef.current) {
      const tSec = splitAgeFrames / 30.0;
      const drag = 2.4;
      const gravity = 6.8;
      for (let i = 0; i < SPLIT_SPARK_COUNT; i++) {
        const sp = sparkSeeds[i];
        const lp = clamp01(tSec / sp.lifeSec);
        if (lp >= 0.99 || endFadeOut <= 0.02) {
          _sparkScale.set(0, 0, 0);
          _sparkMat4.compose(_sparkPos.set(0, 0, 0), _sparkQuat.identity(), _sparkScale);
          sparkMeshRef.current.setMatrixAt(i, _sparkMat4);
          continue;
        }

        const v0x =
          _beamDir.x * Math.cos(sp.spreadAng) * sp.speed +
          _beamRight.x * Math.sin(sp.spreadAng) * sp.speed;
        const v0y = sp.elev * sp.speed;
        const v0z =
          _beamDir.z * Math.cos(sp.spreadAng) * sp.speed +
          _beamRight.z * Math.sin(sp.spreadAng) * sp.speed;

        const dragExp = Math.exp(-drag * tSec);
        const disp = (1.0 - dragExp) / drag;
        _sparkPos.set(
          v0x * disp,
          v0y * disp - 0.5 * gravity * tSec * tSec,
          v0z * disp,
        );
        _sparkVel.set(v0x * dragExp, v0y * dragExp - gravity * tSec, v0z * dragExp);
        const speed = _sparkVel.length();
        if (speed > 1e-4) _sparkVel.divideScalar(speed);
        else _sparkVel.copy(_beamDir);

        _sparkQuat.setFromUnitVectors(Z_AXIS, _sparkVel);
        const fade = Math.pow(Math.max(0, 1.0 - lp), 0.72) * endFadeOut;
        const streakLen = Math.max(0.10, (0.09 + speed * 0.055) * fade);
        const thick = sp.size * (0.45 + 0.55 * fade);
        _sparkScale.set(thick, thick, streakLen);
        _sparkMat4.compose(_sparkPos, _sparkQuat, _sparkScale);
        sparkMeshRef.current.setMatrixAt(i, _sparkMat4);

        if (sp.colorPick < 0.45 || lp < 0.2) {
          _sparkCol.set(sliceTheme.coreHex);
        } else if (sp.colorPick < 0.85) {
          _sparkCol.set(sliceTheme.primaryHex);
        } else {
          _sparkCol.set(beamTheme.coreHex);
        }
        _sparkCol.multiplyScalar(0.75 + fade * 1.1);
        sparkMeshRef.current.setColorAt(i, _sparkCol);
      }
      sparkMeshRef.current.instanceMatrix.needsUpdate = true;
      if (sparkMeshRef.current.instanceColor) {
        sparkMeshRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [rawFrame, event, casterPos, slicerPos, vfxAnimTime, assets, sparkSeeds]);

  return (
    <group ref={rootRef} name="v3_beam_slice_split_vfx" visible={false}>
      {/* Incoming roaring helical beam shaft & emitter charge rings */}
      <group ref={mainGroupRef}>
        <group ref={mainShaftRef}>
          <mesh
            geometry={assets.sheathCyl}
            material={assets.sheathMat}
            renderOrder={21}
            frustumCulled={false}
          />
          <mesh
            geometry={assets.coreCyl}
            material={assets.coreMat}
            renderOrder={23}
            frustumCulled={false}
          />
          <mesh
            ref={mainHelixARef}
            geometry={assets.helixA}
            material={assets.helixMatA}
            renderOrder={22}
            frustumCulled={false}
          />
          <mesh
            ref={mainHelixBRef}
            geometry={assets.helixB}
            material={assets.helixMatB}
            renderOrder={22}
            frustumCulled={false}
          />
        </group>

        <group ref={emitterGroupRef}>
          <mesh
            ref={emitterCoreRef}
            geometry={assets.sphereGeo}
            material={assets.emitterCoreMat}
            renderOrder={24}
            frustumCulled={false}
          />
          {[0, 1, 2].map((idx) => (
            <mesh
              key={idx}
              ref={(el: THREE.Mesh | null) => {
                emitterRingRefs.current[idx] = el;
              }}
              geometry={assets.planeGeo}
              material={assets.emitterRingMats[idx]}
              renderOrder={22}
              frustumCulled={false}
            />
          ))}
        </group>
      </group>

      {/* Cleaved diverging beam halves + electric-cyan apex blade crescent sparks */}
      <group ref={splitGroupRef} visible={false}>
        <group ref={leftBranchRef}>
          <mesh
            geometry={assets.splitSheathGeo}
            material={assets.splitSheathMat}
            renderOrder={21}
            frustumCulled={false}
          />
          <mesh
            geometry={assets.splitCoreGeo}
            material={assets.splitCoreMat}
            renderOrder={23}
            frustumCulled={false}
          />
        </group>

        <group ref={rightBranchRef}>
          <mesh
            geometry={assets.splitSheathGeo}
            material={assets.splitSheathMat}
            renderOrder={21}
            frustumCulled={false}
          />
          <mesh
            geometry={assets.splitCoreGeo}
            material={assets.splitCoreMat}
            renderOrder={23}
            frustumCulled={false}
          />
        </group>

        <group ref={crescentGroupRef}>
          <mesh
            ref={crescentMeshRef}
            geometry={assets.planeGeo}
            material={assets.crescentMat}
            renderOrder={25}
            frustumCulled={false}
          />
        </group>

        <mesh
          ref={sliceRingRef}
          geometry={assets.planeGeo}
          material={assets.sliceRingMat}
          renderOrder={24}
          frustumCulled={false}
        />

        <mesh
          ref={sliceFlashRef}
          geometry={assets.sphereGeo}
          material={assets.sliceFlashMat}
          renderOrder={26}
          frustumCulled={false}
        />

        <instancedMesh
          ref={sparkMeshRef}
          args={[assets.sparkGeo, assets.sparkMat, SPLIT_SPARK_COUNT]}
          renderOrder={25}
          frustumCulled={false}
        />
      </group>
    </group>
  );
};
