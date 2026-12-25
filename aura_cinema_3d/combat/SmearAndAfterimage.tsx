import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {CharacterDNA} from '../engine/types/characterDNA';
import {CombatActorFrameState, CombatMoveId} from './types';
import {getElementTheme} from './vfx/ElementalThemes';
import {clamp01, lerp} from './math/CurveMath';
import {hashSeed, mulberry32, scratchVec3} from './math/ScratchPool';

export interface SmearAndAfterimageProps {
  dna: CharacterDNA;
  state: CombatActorFrameState;
  rawFrame: number;
  fps: number;
  vfxAnimTime: number;
}

const GHOST_COUNT = 5;
const TRAIL_SEGMENTS = 14;
const TRAIL_VERTS = (TRAIL_SEGMENTS + 1) * 2;

const GHOST_VERT = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vHeightNorm;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    vHeightNorm = clamp(position.y / 2.4, 0.0, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GHOST_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vHeightNorm;
  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = pow(max(1.0 - ndv, 0.0001), 2.15);
    float scan = 0.86 + 0.14 * sin(vHeightNorm * 28.0 - uTime * 16.0);
    float bodyFill = 0.14 + fresnel * 0.92;
    vec3 col = mix(uPrimaryColor, uCoreColor, fresnel * 0.65) * (0.9 + fresnel * 0.95) * scan;
    float alpha = clamp(uOpacity * bodyFill, 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SMEAR_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SMEAR_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uIntensity;
  uniform float uSweepPhase;
  uniform float uSeed;
  varying vec2 vUv;
  void main() {
    float u = vUv.x;
    float v = vUv.y;
    // Taper arc aggressively at trailing tail and crisp razor leading edge
    float arcEnv = smoothstep(0.0, 0.62, u) * smoothstep(1.0, 0.86, u);
    // Radial band peaking near outer rim (anime crescent edge)
    float radialCore = smoothstep(0.55, 0.92, v) * smoothstep(1.0, 0.94, v);
    float radialBody = smoothstep(0.05, 0.75, v) * smoothstep(1.0, 0.82, v);
    // Deterministic streaked motion-blur lines across the crescent
    float streakA = 0.62 + 0.38 * sin(v * 34.0 + uSeed * 6.2831 + uSweepPhase * 4.0);
    float streakB = 0.72 + 0.28 * sin(v * 61.0 - u * 9.0 + uSeed * 3.1415);
    float streak = streakA * streakB;
    float leadBoost = smoothstep(0.58, 0.95, u);
    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(v * 0.95 + streak * 0.25, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(radialCore * 0.85 + leadBoost * 0.55, 0.0, 1.0));
    float alpha = clamp(uIntensity * arcEnv * (radialBody * 0.72 * streak + radialCore * 0.95), 0.0, 0.96);
    gl_FragColor = vec4(col * 1.45, alpha);
  }
`;

const EYE_TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const EYE_TRAIL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    // u = 0 at eye socket, u = 1 at wispy tail end
    float u = vUv.x;
    // v = 0..1 across ribbon width
    float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float coreMask = smoothstep(0.45, 0.96, edge);
    float glowMask = pow(max(edge, 0.0001), 1.45);
    float lengthFade = pow(max(1.0 - u, 0.0001), 1.35);
    float flicker = 0.88 + 0.12 * sin(u * 18.0 - uTime * 26.0);
    vec3 col = mix(uColor, uCoreColor, coreMask * (1.0 - u * 0.55));
    float alpha = clamp(uIntensity * glowMask * lengthFade * flicker, 0.0, 0.98);
    gl_FragColor = vec4(col * (1.25 + coreMask * 0.9), alpha);
  }
`;

/**
 * Builds a flat tapered crescent arc geometry in XZ (centered around origin)
 * for anime limb/blade speed smears. UV.x runs 0 (tail) -> 1 (leading edge),
 * UV.y runs 0 (inner radius) -> 1 (outer blade tip radius).
 */
function buildSmearArcGeometry(
  innerR: number,
  outerR: number,
  arcRad: number,
  radialSegs: number,
  arcSegs: number,
): THREE.BufferGeometry {
  const vertsPerRing = radialSegs + 1;
  const positions = new Float32Array((arcSegs + 1) * vertsPerRing * 3);
  const uvs = new Float32Array((arcSegs + 1) * vertsPerRing * 2);
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const ang = -arcRad * 0.5 + u * arcRad;
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);
    // Slight scythe taper toward tail so silhouette feels razor-whipped
    const tailTaper = lerp(0.18, 1.0, Math.pow(u, 0.65));
    const rOut = innerR + (outerR - innerR) * tailTaper;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const r = lerp(innerR, rOut, v);
      const idx = i * vertsPerRing + j;
      positions[idx * 3 + 0] = sinA * r;
      positions[idx * 3 + 1] = Math.sin(u * Math.PI) * 0.08 * (v - 0.3);
      positions[idx * 3 + 2] = cosA * r;
      uvs[idx * 2 + 0] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * vertsPerRing + j;
      const b = a + 1;
      const c = (i + 1) * vertsPerRing + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Allocates a reusable ribbon BufferGeometry with TRAIL_SEGMENTS+1 cross-section pairs.
 */
function buildRibbonGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array(TRAIL_VERTS * 3);
  const uvs = new Float32Array(TRAIL_VERTS * 2);
  const indices: number[] = [];

  for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
    const u = i / TRAIL_SEGMENTS;
    uvs[i * 4 + 0] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
  }

  for (let i = 0; i < TRAIL_SEGMENTS; i++) {
    const base = i * 2;
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

interface SmearOrientation {
  offsetY: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

function getMoveSmearOrientation(move: CombatMoveId, progress: number): SmearOrientation {
  switch (move) {
    case 'vortex_slash_360':
      return {
        offsetY: 1.28,
        rotX: 0.08,
        rotY: progress * Math.PI * 2.2 - 1.0,
        rotZ: 0.14,
        scaleX: 1.28,
        scaleY: 1.0,
        scaleZ: 1.28,
      };
    case 'uppercut_launch':
      return {
        offsetY: 1.22,
        rotX: 0.25,
        rotY: 0.0,
        rotZ: Math.PI * 0.52,
        scaleX: 0.85,
        scaleY: 1.0,
        scaleZ: 0.92,
      };
    case 'ground_slam':
      return {
        offsetY: 1.15,
        rotX: -0.15,
        rotY: 0.0,
        rotZ: -Math.PI * 0.48,
        scaleX: 1.15,
        scaleY: 1.0,
        scaleZ: 1.15,
      };
    case 'sword_draw_slash':
    case 'judgment_cut':
      return {
        offsetY: 1.32,
        rotX: 0.12,
        rotY: (progress - 0.5) * 1.4,
        rotZ: -0.22,
        scaleX: 1.22,
        scaleY: 1.0,
        scaleZ: 1.26,
      };
    case 'punch_3hit_combo':
      return {
        offsetY: 1.34,
        rotX: 0.05,
        rotY: (progress - 0.5) * 0.8,
        rotZ: 0.35,
        scaleX: 0.72,
        scaleY: 1.0,
        scaleZ: 0.78,
      };
    case 'dash_blitz':
      return {
        offsetY: 1.25,
        rotX: 0.05,
        rotY: 0.0,
        rotZ: 0.18,
        scaleX: 1.05,
        scaleY: 1.0,
        scaleZ: 1.18,
      };
    case 'sword_m1_4hit':
    default: {
      // Alternate slash angle smoothly across the 4-hit chain
      const phase = Math.floor(progress * 4) % 4;
      const tiltZ = phase === 0 ? -0.45 : phase === 1 ? 0.52 : phase === 2 ? -0.18 : 0.82;
      return {
        offsetY: 1.30,
        rotX: 0.10,
        rotY: (progress - 0.5) * 1.1,
        rotZ: tiltZ,
        scaleX: 1.08,
        scaleY: 1.0,
        scaleZ: 1.12,
      };
    }
  }
}

export const SmearAndAfterimage: React.FC<SmearAndAfterimageProps> = ({
  dna,
  state,
  rawFrame,
  fps,
  vfxAnimTime,
}) => {
  const theme = getElementTheme(state.element);
  const {proportions: pr} = dna;

  const ghostRefs = useRef<Array<THREE.Group | null>>([]);
  const smearGroupRef = useRef<THREE.Group | null>(null);
  const leftEyeRibbonRef = useRef<THREE.Mesh | null>(null);
  const rightEyeRibbonRef = useRef<THREE.Mesh | null>(null);
  const leftEyeHaloRef = useRef<THREE.Mesh | null>(null);
  const rightEyeHaloRef = useRef<THREE.Mesh | null>(null);

  const assets = useMemo(() => {
    // Shared stylized silhouette geometries for Fresnel ghosts
    const headGeo = new THREE.BoxGeometry(pr.headWidth * 0.96, pr.headHeight * 0.96, pr.headDepth * 0.96);
    const torsoGeo = new THREE.BoxGeometry(pr.torsoWidth * 0.96, pr.torsoHeight * 0.96, pr.torsoDepth * 0.92);
    const hipGeo = new THREE.BoxGeometry(pr.torsoWidth * 0.88, 0.22, pr.torsoDepth * 0.84);
    const limbGeo = new THREE.BoxGeometry(0.25, 0.72, 0.25);
    const legGeo = new THREE.BoxGeometry(0.32, 0.84, 0.32);

    const ghostMats = Array.from({length: GHOST_COUNT}, () => {
      return new THREE.ShaderMaterial({
        vertexShader: GHOST_VERT,
        fragmentShader: GHOST_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        fog: false,
        toneMapped: false,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uOpacity: {value: 0.0},
          uTime: {value: 0.0},
        },
      });
    });

    const smearGeo = buildSmearArcGeometry(0.72, 2.38, Math.PI * 1.18, 8, 28);
    const smearOuterGeo = buildSmearArcGeometry(1.18, 2.75, Math.PI * 0.92, 6, 22);
    const smearMat = new THREE.ShaderMaterial({
      vertexShader: SMEAR_VERT,
      fragmentShader: SMEAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
        uSecondaryColor: {value: new THREE.Color('#0b75ff')},
        uCoreColor: {value: new THREE.Color('#e8fbff')},
        uIntensity: {value: 0.0},
        uSweepPhase: {value: 0.0},
        uSeed: {value: 0.0},
      },
    });
    const smearOuterMat = smearMat.clone();

    const leftRibbonGeo = buildRibbonGeometry();
    const rightRibbonGeo = buildRibbonGeometry();
    const leftHaloGeo = buildRibbonGeometry();
    const rightHaloGeo = buildRibbonGeometry();

    const eyeTrailMat = new THREE.ShaderMaterial({
      vertexShader: EYE_TRAIL_VERT,
      fragmentShader: EYE_TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
      uniforms: {
        uColor: {value: new THREE.Color('#3bd6ff')},
        uCoreColor: {value: new THREE.Color('#ffffff')},
        uIntensity: {value: 0.0},
        uTime: {value: 0.0},
      },
    });

    const eyeHaloMat = eyeTrailMat.clone();

    return {
      headGeo,
      torsoGeo,
      hipGeo,
      limbGeo,
      legGeo,
      ghostMats,
      smearGeo,
      smearOuterGeo,
      smearMat,
      smearOuterMat,
      leftRibbonGeo,
      rightRibbonGeo,
      leftHaloGeo,
      rightHaloGeo,
      eyeTrailMat,
      eyeHaloMat,
    };
  }, [pr.headDepth, pr.headHeight, pr.headWidth, pr.torsoDepth, pr.torsoHeight, pr.torsoWidth]);

  useEffect(() => {
    return () => {
      assets.headGeo.dispose();
      assets.torsoGeo.dispose();
      assets.hipGeo.dispose();
      assets.limbGeo.dispose();
      assets.legGeo.dispose();
      assets.ghostMats.forEach((m) => m.dispose());
      assets.smearGeo.dispose();
      assets.smearOuterGeo.dispose();
      assets.smearMat.dispose();
      assets.smearOuterMat.dispose();
      assets.leftRibbonGeo.dispose();
      assets.rightRibbonGeo.dispose();
      assets.leftHaloGeo.dispose();
      assets.rightHaloGeo.dispose();
      assets.eyeTrailMat.dispose();
      assets.eyeHaloMat.dispose();
    };
  }, [assets]);

  const showGhosts = state.afterimageIntensity > 0.02;
  const showSmear = state.smearIntensity > 0.05;
  const showEyeTrails = state.eyeTrailActive && state.eyeGlowIntensity > 0.05;

  useLayoutEffect(() => {
    const dtFrame = 1 / Math.max(1, fps);
    const sinR = Math.sin(state.rotationY);
    const cosR = Math.cos(state.rotationY);
    const speedSq =
      state.velocity[0] * state.velocity[0] +
      state.velocity[1] * state.velocity[1] +
      state.velocity[2] * state.velocity[2];
    const hasVelocity = speedSq > 0.04;

    // 1. Update Fresnel ghost afterimages along deterministic motion trail
    if (showGhosts) {
      const seedRng = mulberry32(hashSeed(`${state.id}_${state.move}`));
      for (let i = 0; i < GHOST_COUNT; i++) {
        const g = ghostRefs.current[i];
        const mat = assets.ghostMats[i];
        const lagFrames = (i + 1) * 1.45;
        const lagSec = lagFrames * dtFrame;
        const falloff = 1 - i / (GHOST_COUNT + 0.35);

        const jitter = (seedRng() - 0.5) * 0.08;
        let ox = 0;
        let oy = 0;
        let oz = 0;
        if (hasVelocity) {
          ox = -state.velocity[0] * lagSec * 1.55 + jitter;
          oy = Math.max(-0.22, -state.velocity[1] * lagSec * 1.1);
          oz = -state.velocity[2] * lagSec * 1.55;
        } else {
          // Stationary combo / spin slash fallback trails behind facing direction
          const backDist = (i + 1) * 0.28 * dna.scale;
          const lateral =
            state.move === 'vortex_slash_360' ? Math.sin((i + 1) * 0.72) * 0.35 : jitter * 2.0;
          ox = -sinR * backDist + cosR * lateral;
          oy = state.move === 'uppercut_launch' ? -(i + 1) * 0.14 : Math.sin((i + 1) * 0.6) * 0.03;
          oz = -cosR * backDist - sinR * lateral;
        }

        if (g) {
          g.visible = true;
          g.position.set(
            state.position[0] + ox,
            Math.max(0, state.position[1] + oy),
            state.position[2] + oz,
          );
          const rotLag =
            state.move === 'vortex_slash_360' ? -(i + 1) * 0.28 : (i + 1) * 0.015;
          g.rotation.set(hasVelocity ? 0.14 * falloff : 0.05, state.rotationY + rotLag, 0);
          const s = dna.scale * (1 - i * 0.025);
          g.scale.set(s, s, s);
        }

        mat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
        mat.uniforms.uCoreColor.value.set(theme.coreHex);
        mat.uniforms.uOpacity.value = clamp01(state.afterimageIntensity * falloff * falloff * 0.68);
        mat.uniforms.uTime.value = vfxAnimTime + i * 0.41;
      }
    } else {
      for (let i = 0; i < GHOST_COUNT; i++) {
        const g = ghostRefs.current[i];
        if (g) g.visible = false;
      }
    }

    // 2. Update directional blade/limb smear crescent
    if (smearGroupRef.current) {
      smearGroupRef.current.visible = showSmear;
      if (showSmear) {
        const orient = getMoveSmearOrientation(state.move, state.moveProgress);
        const s = dna.scale;
        smearGroupRef.current.position.set(
          state.position[0] + sinR * 0.18 * s,
          state.position[1] + orient.offsetY * s,
          state.position[2] + cosR * 0.18 * s,
        );
        smearGroupRef.current.rotation.order = 'YXZ';
        smearGroupRef.current.rotation.set(
          orient.rotX,
          state.rotationY + orient.rotY,
          orient.rotZ,
        );
        smearGroupRef.current.scale.set(orient.scaleX * s, orient.scaleY * s, orient.scaleZ * s);

        assets.smearMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
        assets.smearMat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
        assets.smearMat.uniforms.uCoreColor.value.set(theme.coreHex);
        assets.smearMat.uniforms.uIntensity.value = clamp01(state.smearIntensity);
        assets.smearMat.uniforms.uSweepPhase.value = state.moveProgress;
        assets.smearMat.uniforms.uSeed.value = (hashSeed(state.move) % 997) / 997;

        assets.smearOuterMat.uniforms.uPrimaryColor.value.set(theme.lightHex);
        assets.smearOuterMat.uniforms.uSecondaryColor.value.set(theme.primaryHex);
        assets.smearOuterMat.uniforms.uCoreColor.value.set(theme.coreHex);
        assets.smearOuterMat.uniforms.uIntensity.value = clamp01(state.smearIntensity * 0.62);
        assets.smearOuterMat.uniforms.uSweepPhase.value = state.moveProgress + 0.15;
        assets.smearOuterMat.uniforms.uSeed.value = ((hashSeed(state.move) + 37) % 997) / 997;
      }
    }

    // 3. Update blazing eye light-trail ribbons anchored cleanly to head height + dna.scale
    const updateEyeRibbon = (
      geo: THREE.BufferGeometry,
      localEyeX: number,
      halfWidth: number,
      phaseSign: number,
    ) => {
      const planeW = pr.headWidth * 0.90;
      const planeH = pr.headHeight * 0.90;
      const eyeYCanvas = dna.faceStyle === 'stern_glow' ? 468 : 458;
      const eyeLocalY = -0.01 + (0.5 - eyeYCanvas / 1024) * planeH;
      const eyeZ = pr.headDepth * 0.5 + 0.009;

      // Exact ActorRig vertical chain: hips(0.94) + spine(0.12) + headPivot(torsoHeight + 0.02) + headSocketOffset
      const headOffset = dna.sockets.headSocketOffset;
      const lx = (headOffset[0] + localEyeX) * dna.scale;
      const ly = (0.94 + 0.12 + pr.torsoHeight + 0.02 + headOffset[1] + eyeLocalY) * dna.scale;
      const lz = (headOffset[2] + eyeZ) * dna.scale;

      // Anchor in world space
      const anchor = scratchVec3(32).set(
        state.position[0] + lx * cosR + lz * sinR,
        state.position[1] + ly,
        state.position[2] - lx * sinR + lz * cosR,
      );

      // Trail direction: stream smoothly opposite velocity blended with actor rear vector
      const backDir = scratchVec3(33).set(-sinR, 0.08, -cosR).normalize();
      const trailDir = scratchVec3(34).copy(backDir);
      const trailLen = clamp01(Math.sqrt(speedSq) / 14) * 1.15 + 0.92;
      if (hasVelocity) {
        const velBack = scratchVec3(35)
          .set(-state.velocity[0], -state.velocity[1] * 0.35 + 0.12, -state.velocity[2])
          .normalize();
        trailDir.lerp(velBack, 0.72).normalize();
      }

      // Lateral spread vector so ribbons flare cleanly outward past temples
      const rightDir = scratchVec3(36).set(cosR, 0, -sinR);
      const upVec = scratchVec3(37).set(0, 1, 0);

      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;

      for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
        const u = i / TRAIL_SEGMENTS;
        const dist = u * trailLen * dna.scale;
        const curlX = Math.sin(u * 5.2 - vfxAnimTime * 22.0 + phaseSign * 1.1) * u * 0.085;
        const curlY = Math.cos(u * 4.4 - vfxAnimTime * 19.0 + phaseSign * 0.7) * u * 0.065 + u * u * 0.16;
        const flare = u * 0.14 * phaseSign;

        const cx = anchor.x + trailDir.x * dist + rightDir.x * (flare + curlX);
        const cy = anchor.y + trailDir.y * dist + curlY;
        const cz = anchor.z + trailDir.z * dist + rightDir.z * (flare + curlX);

        const w = halfWidth * dna.scale * (1 - u * 0.86) * (0.85 + 0.15 * Math.sin(u * 10 - vfxAnimTime * 24));
        const base = i * 6;
        arr[base + 0] = cx - upVec.x * w;
        arr[base + 1] = cy - upVec.y * w;
        arr[base + 2] = cz - upVec.z * w;
        arr[base + 3] = cx + upVec.x * w;
        arr[base + 4] = cy + upVec.y * w;
        arr[base + 5] = cz + upVec.z * w;
      }

      posAttr.needsUpdate = true;
      geo.computeBoundingSphere();
    };

    const showEye = showEyeTrails;
    if (leftEyeRibbonRef.current) leftEyeRibbonRef.current.visible = showEye;
    if (rightEyeRibbonRef.current) rightEyeRibbonRef.current.visible = showEye;
    if (leftEyeHaloRef.current) leftEyeHaloRef.current.visible = showEye;
    if (rightEyeHaloRef.current) rightEyeHaloRef.current.visible = showEye;

    if (showEye) {
      const planeW = pr.headWidth * 0.90;
      const leftEyeX = ((352 - 512) / 1024) * planeW;
      const rightEyeX = ((672 - 512) / 1024) * planeW;

      updateEyeRibbon(assets.leftRibbonGeo, leftEyeX, 0.022, -1);
      updateEyeRibbon(assets.rightRibbonGeo, rightEyeX, 0.022, 1);
      updateEyeRibbon(assets.leftHaloGeo, leftEyeX, 0.068, -1);
      updateEyeRibbon(assets.rightHaloGeo, rightEyeX, 0.068, 1);

      const eyeColorHex = state.eyeGlowHex || theme.primaryHex;
      const trailPower = clamp01(0.45 + state.eyeGlowIntensity * 0.35);

      assets.eyeTrailMat.uniforms.uColor.value.set(eyeColorHex);
      assets.eyeTrailMat.uniforms.uCoreColor.value.set('#ffffff');
      assets.eyeTrailMat.uniforms.uIntensity.value = trailPower;
      assets.eyeTrailMat.uniforms.uTime.value = vfxAnimTime + rawFrame * 0.02;

      assets.eyeHaloMat.uniforms.uColor.value.set(eyeColorHex);
      assets.eyeHaloMat.uniforms.uCoreColor.value.set(theme.lightHex);
      assets.eyeHaloMat.uniforms.uIntensity.value = trailPower * 0.42;
      assets.eyeHaloMat.uniforms.uTime.value = vfxAnimTime + rawFrame * 0.02;
    }
  }, [
    assets,
    dna.faceStyle,
    dna.scale,
    dna.sockets.headSocketOffset,
    fps,
    pr.headDepth,
    pr.headHeight,
    pr.headWidth,
    pr.torsoHeight,
    rawFrame,
    showEyeTrails,
    showGhosts,
    showSmear,
    state.afterimageIntensity,
    state.element,
    state.eyeGlowHex,
    state.eyeGlowIntensity,
    state.id,
    state.move,
    state.moveProgress,
    state.position,
    state.rotationY,
    state.smearIntensity,
    state.velocity,
    theme.coreHex,
    theme.lightHex,
    theme.primaryHex,
    theme.secondaryHex,
    vfxAnimTime,
  ]);

  return (
    <group name={`smear_afterimage_${state.id}`}>
      {/* Permanently mounted Fresnel ghost afterimage pool */}
      {Array.from({length: GHOST_COUNT}, (_, i) => {
        const mat = assets.ghostMats[i];
        return (
          <group
            key={`ghost_${i}`}
            ref={(el) => {
              ghostRefs.current[i] = el;
            }}
            visible={false}
          >
            {/* Stylized body silhouette matching ActorRig proportions */}
            <mesh
              position={[0, 0.94, 0]}
              geometry={assets.hipGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[-0.2, 0.45, 0]}
              rotation={[0.24 - i * 0.04, 0, 0]}
              geometry={assets.legGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[0.2, 0.45, 0]}
              rotation={[-0.28 + i * 0.04, 0, 0]}
              geometry={assets.legGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[0, 1.06 + pr.torsoHeight * 0.5, 0.04]}
              rotation={[0.14, 0, 0]}
              geometry={assets.torsoGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[-pr.shoulderWidth, 1.44, -0.05]}
              rotation={[0.42, 0, -0.22]}
              geometry={assets.limbGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[pr.shoulderWidth, 1.48, 0.08]}
              rotation={[-0.55, 0, 0.25]}
              geometry={assets.limbGeo}
              material={mat}
              renderOrder={12}
            />
            <mesh
              position={[
                dna.sockets.headSocketOffset[0],
                1.08 + pr.torsoHeight + dna.sockets.headSocketOffset[1],
                dna.sockets.headSocketOffset[2] + 0.05,
              ]}
              geometry={assets.headGeo}
              material={mat}
              renderOrder={12}
            />
          </group>
        );
      })}

      {/* Permanently mounted directional blade/limb smear crescent */}
      <group ref={smearGroupRef} visible={false}>
        <mesh geometry={assets.smearGeo} material={assets.smearMat} renderOrder={21} />
        <mesh
          geometry={assets.smearOuterGeo}
          material={assets.smearOuterMat}
          position={[0, 0.025, 0]}
          renderOrder={20}
        />
      </group>

      {/* Permanently mounted blazing eye light-trail ribbons (world-space vertex driven) */}
      <mesh
        ref={leftEyeHaloRef}
        geometry={assets.leftHaloGeo}
        material={assets.eyeHaloMat}
        visible={false}
        frustumCulled={false}
        renderOrder={22}
      />
      <mesh
        ref={rightEyeHaloRef}
        geometry={assets.rightHaloGeo}
        material={assets.eyeHaloMat}
        visible={false}
        frustumCulled={false}
        renderOrder={22}
      />
      <mesh
        ref={leftEyeRibbonRef}
        geometry={assets.leftRibbonGeo}
        material={assets.eyeTrailMat}
        visible={false}
        frustumCulled={false}
        renderOrder={23}
      />
      <mesh
        ref={rightEyeRibbonRef}
        geometry={assets.rightRibbonGeo}
        material={assets.eyeTrailMat}
        visible={false}
        frustumCulled={false}
        renderOrder={23}
      />
    </group>
  );
};
