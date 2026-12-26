import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {DelayedMultiSlashEvent} from '../types';
import {Vec3Tuple} from '../../combat/types';
import {
  clamp01,
  getElementTheme,
  hashString,
  mulberry32,
  smoothstep01,
} from '../../combat/vfx/ElementalThemes';

export interface DelayedMultiSlashBurstProps {
  rawFrame: number;
  event: DelayedMultiSlashEvent;
  targetPos: Vec3Tuple;
  vfxAnimTime: number;
  attackerPos?: Vec3Tuple;
  attackerRotY?: number;
}

const MAX_SLASH_PLANES = 14;
const SPLINTER_COUNT = 42;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const SLASH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLASH_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uSeed;
  varying vec2 vUv;

  float dmHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float dmNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dmHash21(i);
    float b = dmHash21(i + vec2(1.0, 0.0));
    float c = dmHash21(i + vec2(0.0, 1.0));
    float d = dmHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float dmFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * dmNoise(p);
      p = p * 2.07 + vec2(2.3, 6.1);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    // Tapered razor diamond slice profile reaching needle points at u = 0,1
    float lenMask = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.88, u);
    float widthTap = sin(u * 3.14159265);
    float jag = (dmFbm3(vec2(u * 14.0 + uSeed * 11.0, uProgress * 2.0)) - 0.5) * 0.08;
    float distV = abs((v - 0.5) * 2.0 + jag);
    float halfThick = max(0.035, widthTap * (0.48 - uProgress * 0.24));

    float whiteCore = 1.0 - smoothstep(0.0, halfThick * 0.28, distV);
    float azureGlow = 1.0 - smoothstep(0.0, halfThick, distV);

    // Blistering rapid draw across first 20% then taut crystalline shatter fade
    float sweepIn = 1.0 - smoothstep(min(1.08, uProgress * 4.8 + 0.15), min(1.18, uProgress * 4.8 + 0.28), u);
    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(azureGlow * 0.9, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(whiteCore * 0.72, 0.0, 1.0));
    col = mix(col, vec3(1.0, 1.0, 1.0), clamp(pow(max(0.0001, whiteCore), 1.6), 0.0, 1.0));

    float alpha = clamp((azureGlow * 0.74 + whiteCore * 0.98) * lenMask * sweepIn * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col * (1.35 + whiteCore * 1.15), alpha);
  }
`;

const SHOCK_SPHERE_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHOCK_SPHERE_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec2 vUv;

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(0.0001, 1.0 - ndv), 2.4);
    float rimBand = smoothstep(0.18, 0.85, fres);
    float pulse = 0.85 + 0.15 * sin(vUv.y * 22.0 - uTime * 16.0);

    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(rimBand * 0.75, 0.0, 1.0));
    float alpha = clamp((rimBand * 0.82 + 0.06) * pulse * uOpacity, 0.0, 0.78);
    gl_FragColor = vec4(col * 1.65, alpha);
  }
`;

const CLINK_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float target = 0.16 + uProgress * 0.72;
    float dRing = (r - target) / 0.028;
    float ring = exp(-dRing * dRing * 5.0);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(ring, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.85, clamp(ring * uOpacity, 0.0, 0.95));
  }
`;

/** Builds slender four-point metallic diamond star-flare geometry in XY. */
function buildFourPointStarGeometry(longHalf: number, shortHalf: number): THREE.BufferGeometry {
  const pos = new Float32Array([
    0, -shortHalf, 0,
    longHalf, 0, 0,
    0, shortHalf, 0,
    -longHalf, 0, 0,

    -shortHalf, 0, 0,
    0, longHalf * 0.86, 0,
    shortHalf, 0, 0,
    0, -longHalf * 0.86, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Dual-crossed orthogonal slash plane geometry along X (XY + XZ) so every
 * space-rending slash retains crisp razor thickness from all camera angles & floor reflections.
 */
function buildCrossedSlashGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.PlaneGeometry(1, 1);
  const g2 = new THREE.PlaneGeometry(1, 1);
  g2.rotateX(Math.PI * 0.5);

  const p1 = g1.attributes.position.array as Float32Array;
  const p2 = g2.attributes.position.array as Float32Array;
  const u1 = g1.attributes.uv.array as Float32Array;
  const u2 = g2.attributes.uv.array as Float32Array;
  const i1 = g1.index!.array;
  const i2 = g2.index!.array;

  const pos = new Float32Array(p1.length + p2.length);
  pos.set(p1, 0);
  pos.set(p2, p1.length);

  const uv = new Float32Array(u1.length + u2.length);
  uv.set(u1, 0);
  uv.set(u2, u1.length);

  const vOffset = p1.length / 3;
  const idx = new Uint16Array(i1.length + i2.length);
  idx.set(i1, 0);
  for (let k = 0; k < i2.length; k++) {
    idx[i1.length + k] = i2[k] + vOffset;
  }

  g1.dispose();
  g2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeVertexNormals();
  return merged;
}

interface SlashSpec {
  pos: Vec3Tuple;
  rot: Vec3Tuple;
  len: number;
  width: number;
  seed: number;
}

interface SplinterSpec {
  offsetY: number;
  dir: Vec3Tuple;
  speed: number;
  delayIdx: number;
  size: number;
  colorPick: number;
}

function buildSlashSpecs(seed: number): SlashSpec[] {
  const rng = mulberry32(seed);
  const out: SlashSpec[] = [];
  for (let i = 0; i < MAX_SLASH_PLANES; i++) {
    const phi = rng() * Math.PI * 2;
    const rad = 0.08 + rng() * 0.68;
    // Span y = 0.6 .. 2.8m around target ground anchor
    const y = 0.62 + (i / (MAX_SLASH_PLANES - 1)) * 2.12 + (rng() - 0.5) * 0.24;
    out.push({
      pos: [Math.cos(phi) * rad, Math.max(0.6, Math.min(2.8, y)), Math.sin(phi) * rad],
      rot: [
        (rng() - 0.5) * 1.65,
        (rng() - 0.5) * Math.PI * 1.5,
        (i % 2 === 0 ? 1 : -1) * (0.28 + rng() * 1.05),
      ],
      len: 2.55 + rng() * 1.85,
      width: 0.12 + rng() * 0.14,
      seed: rng(),
    });
  }
  return out;
}

function buildSplinterSpecs(seed: number): SplinterSpec[] {
  const rng = mulberry32(seed ^ 0x517cc1b7);
  const out: SplinterSpec[] = [];
  for (let i = 0; i < SPLINTER_COUNT; i++) {
    const theta = rng() * Math.PI * 2;
    const z = rng() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    out.push({
      offsetY: 0.68 + rng() * 2.02,
      dir: [r * Math.cos(theta), z * 0.78, r * Math.sin(theta)],
      speed: 3.4 + rng() * 5.8,
      delayIdx: i % MAX_SLASH_PLANES,
      size: 0.032 + rng() * 0.044,
      colorPick: rng(),
    });
  }
  return out;
}

const _spPos = new THREE.Vector3();
const _spDir = new THREE.Vector3();
const _spQuat = new THREE.Quaternion();
const _spScale = new THREE.Vector3();
const _spMat4 = new THREE.Matrix4();
const _spColor = new THREE.Color();
const _tmpCoreCol = new THREE.Color();

export const DelayedMultiSlashBurst: React.FC<DelayedMultiSlashBurstProps> = ({
  rawFrame,
  event,
  targetPos,
  vfxAnimTime,
  attackerPos,
  attackerRotY = 0,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const clinkGroupRef = useRef<THREE.Group>(null);
  const clinkStarRef = useRef<THREE.Group>(null);
  const clinkRingRef = useRef<THREE.Mesh>(null);
  const clinkCoreRef = useRef<THREE.Mesh>(null);

  const burstGroupRef = useRef<THREE.Group>(null);
  const slashMeshRefs = useRef<Array<THREE.Mesh | null>>(
    Array.from({length: MAX_SLASH_PLANES}, () => null),
  );
  const shockSphereRef = useRef<THREE.Mesh>(null);
  const shockFlashRef = useRef<THREE.Mesh>(null);
  const shockRingARef = useRef<THREE.Mesh>(null);
  const shockRingBRef = useRef<THREE.Mesh>(null);
  const splinterMeshRef = useRef<THREE.InstancedMesh>(null);

  const eventSeed = useMemo(
    () => hashString(`${event.attackerId}_${event.targetId}_${event.burstStartFrame}`),
    [event.attackerId, event.targetId, event.burstStartFrame],
  );
  const slashSpecs = useMemo(() => buildSlashSpecs(eventSeed), [eventSeed]);
  const splinterSpecs = useMemo(() => buildSplinterSpecs(eventSeed), [eventSeed]);

  const assets = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const slashGeo = buildCrossedSlashGeometry();
    const starGeo = buildFourPointStarGeometry(0.55, 0.036);
    const sphereGeo = new THREE.SphereGeometry(1, 20, 16);
    const splinterGeo = new THREE.BoxGeometry(1, 1, 1);

    const slashMats = Array.from({length: MAX_SLASH_PLANES}, () =>
      new THREE.ShaderMaterial({
        vertexShader: SLASH_VERT,
        fragmentShader: SLASH_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uSeed: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );

    const shockSphereMat = new THREE.ShaderMaterial({
      vertexShader: SHOCK_SPHERE_VERT,
      fragmentShader: SHOCK_SPHERE_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
        uCoreColor: {value: new THREE.Color('#e8fbff')},
        uOpacity: {value: 0},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const ringMat = new THREE.ShaderMaterial({
      vertexShader: SLASH_VERT,
      fragmentShader: CLINK_RING_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
        uCoreColor: {value: new THREE.Color('#ffffff')},
        uProgress: {value: 0},
        uOpacity: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const clinkRingMat = new THREE.ShaderMaterial({
      vertexShader: SLASH_VERT,
      fragmentShader: CLINK_RING_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#7ce8ff')},
        uCoreColor: {value: new THREE.Color('#ffffff')},
        uProgress: {value: 0},
        uOpacity: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const clinkStarMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const clinkCoreMat = new THREE.MeshBasicMaterial({
      color: '#e8fbff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const shockFlashMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const splinterMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {
      planeGeo,
      slashGeo,
      starGeo,
      sphereGeo,
      splinterGeo,
      slashMats,
      shockSphereMat,
      ringMat,
      clinkRingMat,
      clinkStarMat,
      clinkCoreMat,
      shockFlashMat,
      splinterMat,
    };
  }, []);

  useEffect(() => {
    const splinters = splinterMeshRef.current;
    if (splinters) {
      _spScale.set(0, 0, 0);
      _spMat4.compose(_spPos.set(0, 0, 0), _spQuat.identity(), _spScale);
      _spColor.set('#ffffff');
      for (let i = 0; i < SPLINTER_COUNT; i++) {
        splinters.setMatrixAt(i, _spMat4);
        splinters.setColorAt(i, _spColor);
      }
      splinters.instanceMatrix.needsUpdate = true;
      if (splinters.instanceColor) splinters.instanceColor.needsUpdate = true;
    }
    return () => {
      splinters?.dispose();
      assets.planeGeo.dispose();
      assets.slashGeo.dispose();
      assets.starGeo.dispose();
      assets.sphereGeo.dispose();
      assets.splinterGeo.dispose();
      assets.slashMats.forEach((m) => m.dispose());
      assets.shockSphereMat.dispose();
      assets.ringMat.dispose();
      assets.clinkRingMat.dispose();
      assets.clinkStarMat.dispose();
      assets.clinkCoreMat.dispose();
      assets.shockFlashMat.dispose();
      assets.splinterMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const clinkGroup = clinkGroupRef.current;
    const burstGroup = burstGroupRef.current;
    if (!root || !clinkGroup || !burstGroup) return;

    const isClinkPhase =
      rawFrame >= event.clinkFrame && rawFrame <= event.burstStartFrame - 1;
    const isBurstPhase =
      rawFrame >= event.burstStartFrame && rawFrame <= event.burstEndFrame;

    root.visible = isClinkPhase || isBurstPhase;
    if (!root.visible) return;

    const theme = getElementTheme(event.element);

    // Phase 1: Razor metallic *CLINK* four-point star flare near Vaelen's hip scabbard
    clinkGroup.visible = isClinkPhase;
    if (isClinkPhase) {
      const clinkSpan = Math.max(1, event.burstStartFrame - event.clinkFrame);
      const cp = clamp01((rawFrame - event.clinkFrame) / clinkSpan);
      // Crisp metallic snap: instant glint pop tapering smoothly into burst anticipation
      const snap = smoothstep01(0.0, 0.08, cp) * 0.45 + 0.55;
      const glintFade = (1.0 - smoothstep01(0.32, 1.0, cp)) * snap;
      const pulsePeak = 0.72 + 0.45 * Math.exp(-Math.pow((cp - 0.14) / 0.12, 2.0));

      if (attackerPos) {
        const sinR = Math.sin(attackerRotY);
        const cosR = Math.cos(attackerRotY);
        // Left-hip scabbard mount offset (-0.46, 1.02, 0.14) transformed by actor yaw
        clinkGroup.position.set(
          attackerPos[0] - 0.46 * cosR + 0.14 * sinR,
          attackerPos[1] + 1.02,
          attackerPos[2] + 0.46 * sinR + 0.14 * cosR,
        );
      } else {
        clinkGroup.position.set(
          targetPos[0] - 0.48,
          targetPos[1] + 1.02,
          targetPos[2] + 0.42,
        );
      }

      if (clinkStarRef.current) {
        const starScale = (0.55 + pulsePeak * 0.75) * (0.4 + 0.6 * (1.0 - cp * 0.55));
        clinkStarRef.current.rotation.set(0.18, attackerRotY, 0.12 + cp * 0.42);
        clinkStarRef.current.scale.set(starScale, starScale, starScale);
        _tmpCoreCol.set(theme.coreHex);
        assets.clinkStarMat.color.set('#ffffff').lerp(_tmpCoreCol, 0.32);
        assets.clinkStarMat.opacity = clamp01(glintFade * 1.1);
      }

      if (clinkCoreRef.current) {
        const cs = 0.065 * pulsePeak;
        clinkCoreRef.current.scale.set(cs, cs, cs);
        assets.clinkCoreMat.color.set(theme.coreHex);
        assets.clinkCoreMat.opacity = clamp01(glintFade * 0.95);
      }

      if (clinkRingRef.current) {
        const rs = 0.65 + cp * 0.85;
        clinkRingRef.current.rotation.set(0.2, attackerRotY, 0);
        clinkRingRef.current.scale.set(rs, rs, 1);
        assets.clinkRingMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
        assets.clinkRingMat.uniforms.uCoreColor.value.set(theme.coreHex);
        assets.clinkRingMat.uniforms.uProgress.value = cp;
        assets.clinkRingMat.uniforms.uOpacity.value = clamp01(glintFade * 0.85);
      }
    }

    // Phase 2: 14 criss-crossing tapered razor electric-azure & white space-rending slash planes
    burstGroup.visible = isBurstPhase;
    if (!isBurstPhase) return;

    burstGroup.position.set(targetPos[0], targetPos[1], targetPos[2]);

    const burstSpan = Math.max(1, event.burstEndFrame - event.burstStartFrame);
    const burstAge = rawFrame - event.burstStartFrame;
    const burstP = clamp01(burstAge / burstSpan);
    const masterFade = 1.0 - smoothstep01(0.82, 1.0, burstP);

    const activeCount = Math.max(1, Math.min(MAX_SLASH_PLANES, Math.round(event.slashCount || 14)));
    // Staggered 1-frame bursts when burstSpan >= activeCount (scaled proportionally if shorter)
    const frameStep = burstSpan >= activeCount ? 1.0 : burstSpan / activeCount;
    const slashDuration = Math.max(8, Math.min(18, burstSpan * 0.68));

    for (let i = 0; i < MAX_SLASH_PLANES; i++) {
      const m = slashMeshRefs.current[i];
      const mat = assets.slashMats[i];
      if (!m || !mat) continue;

      if (i >= activeCount) {
        m.visible = false;
        continue;
      }

      const sl = slashSpecs[i];
      const localAge = burstAge - i * frameStep;
      const lp = clamp01(localAge / slashDuration);
      const slVisible = localAge >= 0 && lp < 0.99 && masterFade > 0.015;
      m.visible = slVisible;
      if (!slVisible) continue;

      const op = Math.sin(lp * Math.PI) * masterFade;
      m.position.set(sl.pos[0], sl.pos[1], sl.pos[2]);
      m.rotation.set(sl.rot[0], sl.rot[1], sl.rot[2]);
      m.scale.set(sl.len * (0.86 + lp * 0.24), sl.width, sl.width);

      mat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
      mat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.uniforms.uProgress.value = lp;
      mat.uniforms.uOpacity.value = clamp01(op * 1.18);
      mat.uniforms.uSeed.value = sl.seed;
    }

    // Shock-sphere flash centered on target torso/chest height (y ~ 1.55m)
    const sphereP = clamp01(burstAge / Math.min(18, burstSpan * 0.75));
    const sphereEase = 1.0 - Math.pow(1.0 - sphereP, 2.5);
    const sphereOp = (1.0 - smoothstep01(0.28, 1.0, sphereP)) * masterFade;

    if (shockSphereRef.current) {
      shockSphereRef.current.visible = sphereOp > 0.02;
      const rad = 0.65 + sphereEase * 2.35;
      shockSphereRef.current.position.set(0, 1.55, 0);
      shockSphereRef.current.scale.set(rad, rad, rad);
      assets.shockSphereMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      assets.shockSphereMat.uniforms.uCoreColor.value.set(theme.coreHex);
      assets.shockSphereMat.uniforms.uOpacity.value = clamp01(sphereOp * 0.85);
      assets.shockSphereMat.uniforms.uTime.value = vfxAnimTime;
    }

    if (shockFlashRef.current) {
      const flashP = clamp01(burstAge / 7);
      const flashOp = (1.0 - flashP) * masterFade;
      shockFlashRef.current.visible = flashOp > 0.02;
      const fRad = 0.35 + flashP * 0.75;
      shockFlashRef.current.position.set(0, 1.55, 0);
      shockFlashRef.current.scale.set(fRad, fRad, fRad);
      _tmpCoreCol.set(theme.coreHex);
      assets.shockFlashMat.color.set('#ffffff').lerp(_tmpCoreCol, 0.3);
      assets.shockFlashMat.opacity = clamp01(flashOp * 0.92);
    }

    if (shockRingARef.current && shockRingBRef.current) {
      const ringOp = clamp01((1.0 - sphereP) * 0.92 * masterFade);
      shockRingARef.current.visible = ringOp > 0.02;
      shockRingBRef.current.visible = ringOp > 0.02;

      const rsA = 2.6 + sphereEase * 2.8;
      shockRingARef.current.position.set(0, 1.55, 0);
      shockRingARef.current.rotation.set(Math.PI * 0.38, vfxAnimTime * 0.35, 0.35);
      shockRingARef.current.scale.set(rsA, rsA, 1);

      const rsB = 2.1 + sphereEase * 2.4;
      shockRingBRef.current.position.set(0, 1.55, 0);
      shockRingBRef.current.rotation.set(-Math.PI * 0.32, -vfxAnimTime * 0.28, -0.58);
      shockRingBRef.current.scale.set(rsB, rsB, 1);

      assets.ringMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      assets.ringMat.uniforms.uCoreColor.value.set(theme.coreHex);
      assets.ringMat.uniforms.uProgress.value = sphereP;
      assets.ringMat.uniforms.uOpacity.value = ringOp;
    }

    // Flying needle spark splinters staggered with the 1-frame bursts
    if (splinterMeshRef.current) {
      const drag = 2.2;
      const gravity = 7.4;
      for (let i = 0; i < SPLINTER_COUNT; i++) {
        const sp = splinterSpecs[i];
        const localAge = burstAge - sp.delayIdx * frameStep;
        const tSec = localAge / 30.0;
        const lifeSec = 0.42;
        const lp = clamp01(tSec / lifeSec);

        if (localAge < 0 || lp >= 0.99 || masterFade <= 0.02) {
          _spScale.set(0, 0, 0);
          _spMat4.compose(_spPos.set(0, 0, 0), _spQuat.identity(), _spScale);
          splinterMeshRef.current.setMatrixAt(i, _spMat4);
          continue;
        }

        const dragExp = Math.exp(-drag * tSec);
        const disp = (1.0 - dragExp) / drag;
        const v0x = sp.dir[0] * sp.speed;
        const v0y = sp.dir[1] * sp.speed;
        const v0z = sp.dir[2] * sp.speed;

        _spPos.set(
          v0x * disp,
          sp.offsetY + v0y * disp - 0.5 * gravity * tSec * tSec,
          v0z * disp,
        );
        _spDir.set(v0x * dragExp, v0y * dragExp - gravity * tSec, v0z * dragExp);
        const spd = _spDir.length();
        if (spd > 1e-4) _spDir.divideScalar(spd);
        else _spDir.set(0, 1, 0);

        _spQuat.setFromUnitVectors(Z_AXIS, _spDir);
        const fade = Math.pow(Math.max(0, 1.0 - lp), 0.72) * masterFade;
        const streakLen = Math.max(0.11, (0.09 + spd * 0.062) * fade);
        const thick = sp.size * (0.45 + 0.55 * fade);
        _spScale.set(thick, thick, streakLen);
        _spMat4.compose(_spPos, _spQuat, _spScale);
        splinterMeshRef.current.setMatrixAt(i, _spMat4);

        if (sp.colorPick < 0.42 || lp < 0.18) {
          _spColor.set('#ffffff');
        } else if (sp.colorPick < 0.80) {
          _spColor.set(theme.coreHex);
        } else {
          _spColor.set(theme.primaryHex);
        }
        _spColor.multiplyScalar(0.85 + fade * 1.15);
        splinterMeshRef.current.setColorAt(i, _spColor);
      }
      splinterMeshRef.current.instanceMatrix.needsUpdate = true;
      if (splinterMeshRef.current.instanceColor) {
        splinterMeshRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [
    rawFrame,
    event,
    targetPos,
    vfxAnimTime,
    attackerPos,
    attackerRotY,
    assets,
    slashSpecs,
    splinterSpecs,
  ]);

  return (
    <group ref={rootRef} name="v3_delayed_multi_slash_burst" visible={false}>
      {/* *CLINK* metallic 4-point star flare near hip scabbard */}
      <group ref={clinkGroupRef} visible={false}>
        <group ref={clinkStarRef}>
          <mesh
            geometry={assets.starGeo}
            material={assets.clinkStarMat}
            renderOrder={24}
            frustumCulled={false}
          />
          <mesh
            geometry={assets.starGeo}
            material={assets.clinkStarMat}
            rotation={[0, Math.PI * 0.5, 0]}
            renderOrder={24}
            frustumCulled={false}
          />
        </group>
        <mesh
          ref={clinkCoreRef}
          geometry={assets.sphereGeo}
          material={assets.clinkCoreMat}
          renderOrder={25}
          frustumCulled={false}
        />
        <mesh
          ref={clinkRingRef}
          geometry={assets.planeGeo}
          material={assets.clinkRingMat}
          renderOrder={23}
          frustumCulled={false}
        />
      </group>

      {/* Delayed 14 space-rending slash burst + shock-sphere + needle splinters */}
      <group ref={burstGroupRef} visible={false}>
        {assets.slashMats.map((mat, i) => (
          <mesh
            key={i}
            ref={(el: THREE.Mesh | null) => {
              slashMeshRefs.current[i] = el;
            }}
            visible={false}
            geometry={assets.slashGeo}
            material={mat}
            renderOrder={22}
            frustumCulled={false}
          />
        ))}

        <mesh
          ref={shockSphereRef}
          geometry={assets.sphereGeo}
          material={assets.shockSphereMat}
          renderOrder={21}
          frustumCulled={false}
        />
        <mesh
          ref={shockFlashRef}
          geometry={assets.sphereGeo}
          material={assets.shockFlashMat}
          renderOrder={24}
          frustumCulled={false}
        />
        <mesh
          ref={shockRingARef}
          geometry={assets.planeGeo}
          material={assets.ringMat}
          renderOrder={23}
          frustumCulled={false}
        />
        <mesh
          ref={shockRingBRef}
          geometry={assets.planeGeo}
          material={assets.ringMat}
          renderOrder={23}
          frustumCulled={false}
        />
        <instancedMesh
          ref={splinterMeshRef}
          args={[assets.splinterGeo, assets.splinterMat, SPLINTER_COUNT]}
          renderOrder={24}
          frustumCulled={false}
        />
      </group>
    </group>
  );
};
