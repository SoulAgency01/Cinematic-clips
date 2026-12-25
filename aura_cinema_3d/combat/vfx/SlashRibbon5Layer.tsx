import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {
  ActiveVfxWindow,
  CombatActorFrameState,
  ElementThemeId,
  Vec3Tuple,
} from '../types';
import {clamp01, getElementTheme, hashString, mulberry32} from './ElementalThemes';

const MAX_SLASH_POOL = 6;
const SPARKS_PER_SLASH = 12;

interface SlashInstanceSpec {
  key: string;
  position: Vec3Tuple;
  rotation: Vec3Tuple;
  scale: number;
  progress: number;
  isVortex: boolean;
  isCoreExtraHot: boolean;
  element: ElementThemeId;
  seed: number;
  intensity: number;
  arcSpanRad: number;
}

const SLASH_PRIMARY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SLASH_PRIMARY_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uLayerMode; // 0 = primary crescent, 1 = white-hot inner core, 2 = outer glow feather
  uniform float uSeed;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  varying vec2 vUv;

  float sHash(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7) + uSeed * 0.013);
    q += dot(q, q + 37.21);
    return fract(q.x * q.y);
  }

  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = sHash(i);
    float b = sHash(i + vec2(1.0, 0.0));
    float c = sHash(i + vec2(0.0, 1.0));
    float d = sHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    float head = clamp(uProgress * 1.48, 0.0, 1.18);
    float tailBase = clamp((uProgress - 0.18) * 1.42, -0.10, 1.08);
    float streakN = sNoise(vec2(u * 13.0 - uProgress * 9.0, v * 5.0 + uSeed * 0.17));
    float fineN = sNoise(vec2(u * 29.0 - uProgress * 14.0, v * 16.0));

    float leadEdge = 1.0 - smoothstep(head - 0.07, head + 0.012, u);
    float tailEdge = smoothstep(tailBase + (streakN - 0.5) * 0.18 - 0.10, tailBase + (streakN - 0.5) * 0.18 + 0.22, u);
    float ends = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.90, u);
    float leadGlow = smoothstep(head - 0.16, head - 0.005, u) * leadEdge;

    float outAlpha = 0.0;
    vec3 outColor = uPrimaryColor;

    if (uLayerMode < 0.5) {
      // Layer 1: Primary tapered anime crescent with sharp brush wipe
      float bodyV = smoothstep(0.0, 0.55, v) * smoothstep(1.0, 0.88, v);
      float razorRidge = pow(max(0.0, 1.0 - abs(v - 0.82) * 4.5), 2.3);
      float brush = 0.58 + 0.42 * fineN;
      float wipe = leadEdge * tailEdge * ends;
      float hot = clamp(razorRidge * 0.8 + leadGlow * 0.9, 0.0, 1.0);
      outColor = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.05, 0.65, v));
      outColor = mix(outColor, uCoreColor, hot);
      outAlpha = clamp(wipe * (bodyV * 0.72 + razorRidge * 0.95) * brush * uOpacity, 0.0, 0.92);
    } else if (uLayerMode < 1.5) {
      // Layer 2: Additive white-hot inner core razor streak
      float coreBand = pow(max(0.0, 1.0 - abs(v - 0.52) * 2.2), 2.4);
      float leadTight = 1.0 - smoothstep(head - 0.04, head + 0.01, u);
      float tailTight = smoothstep(tailBase + 0.08, tailBase + 0.30, u);
      float wipe = leadTight * tailTight * ends;
      outColor = mix(uCoreColor, vec3(1.0), 0.72) * (1.35 + leadGlow * 0.9);
      outAlpha = clamp(wipe * coreBand * uOpacity * 0.96, 0.0, 1.0);
    } else {
      // Layer 3: Secondary elemental outer glow feather (translucent so fighter reads cleanly!)
      float softV = smoothstep(0.0, 0.38, v) * smoothstep(1.0, 0.35, v);
      float featherTail = smoothstep(tailBase - 0.16 + (streakN - 0.5) * 0.22, tailBase + 0.26, u);
      float wipe = leadEdge * featherTail * ends;
      outColor = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.15, 0.85, streakN));
      outAlpha = clamp(wipe * softV * (0.48 + 0.36 * streakN) * uOpacity * 0.46, 0.0, 0.56);
    }

    gl_FragColor = vec4(outColor, outAlpha);
  }
`;

/**
 * Builds a custom zero-width tapered crescent BufferGeometry curving around the Y axis.
 * Inner edge sweeps at (radius - innerRatio*width), outer razor edge sweeps outward.
 */
function buildCrescentArcGeometry(
  arcSpanRad: number,
  radius: number,
  maxWidth: number,
  widthBiasOffset: number,
  segments: number,
): THREE.BufferGeometry {
  const rows = 3;
  const positions = new Float32Array((segments + 1) * rows * 3);
  const uvs = new Float32Array((segments + 1) * rows * 2);
  const indices: number[] = [];

  const isFullRing = arcSpanRad > Math.PI * 1.65;
  const peakT = 0.62;
  const peakVal = Math.pow(peakT, 0.68) * Math.pow(1 - peakT, 0.44);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = (t - 0.5) * arcSpanRad;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    let taper: number;
    if (i === 0 || i === segments) {
      taper = 0;
    } else if (isFullRing) {
      // Smooth continuous vortex ring tapering pinpoint at open seam
      const seam = Math.sin(t * Math.PI);
      taper = Math.pow(Math.max(0, seam), 0.52) * (0.72 + 0.28 * Math.sin(t * Math.PI * 3.0));
    } else {
      taper =
        (Math.pow(Math.max(0, t), 0.68) * Math.pow(Math.max(0, 1 - t), 0.44)) / peakVal;
    }

    const w = taper * maxWidth;
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const rad = radius + (v - 0.35 + widthBiasOffset) * w;
      const camberY = r === 1 ? w * 0.065 : (r === 2 ? -w * 0.015 : 0);

      // Sweeps across front (+Z) from left (-X) to right (+X)
      const vi = (i * rows + r) * 3;
      positions[vi] = sinA * rad;
      positions[vi + 1] = camberY;
      positions[vi + 2] = cosA * rad;

      const ti = (i * rows + r) * 2;
      uvs[ti] = t;
      uvs[ti + 1] = v;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r;
      const b = (i + 1) * rows + r;
      const c = (i + 1) * rows + r + 1;
      const d = i * rows + r + 1;
      indices.push(a, b, d, b, c, d);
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
 * Razor-tapered diamond star-flare quad for peak strike cross-flare & sparks.
 */
function buildDiamondFlareGeometry(length: number, halfWidth: number): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, -halfWidth, 0,
    length * 0.5, 0, 0,
    0, halfWidth, 0,
    -length * 0.5, 0, 0,
  ]);
  const indices = [0, 1, 2, 0, 2, 3];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface SlashPoolRig {
  primaryMat: THREE.ShaderMaterial;
  coreMat: THREE.ShaderMaterial;
  featherMat: THREE.ShaderMaterial;
  sparkMat: THREE.MeshBasicMaterial;
  flareMat: THREE.MeshBasicMaterial;
  flareHaloMat: THREE.MeshBasicMaterial;
}

function makeSlashMat(layerMode: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SLASH_PRIMARY_VERT,
    fragmentShader: SLASH_PRIMARY_FRAG,
    uniforms: {
      uProgress: {value: 0},
      uOpacity: {value: 0},
      uLayerMode: {value: layerMode},
      uSeed: {value: 1},
      uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
      uSecondaryColor: {value: new THREE.Color('#0b75ff')},
      uCoreColor: {value: new THREE.Color('#e8fbff')},
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

const M1_PLANES: Array<{rot: Vec3Tuple; radiusScale: number}> = [
  {rot: [0.38, -0.08, -0.52], radiusScale: 1.0}, // High-right -> low-left
  {rot: [-0.32, 0.14, 2.58], radiusScale: 1.04}, // Rising reverse diagonal
  {rot: [0.06, 0.0, 0.10], radiusScale: 1.08}, // Wide horizontal sweep
  {rot: [0.14, 0.0, -1.46], radiusScale: 1.12}, // Overhead vertical cleave
];

function resolveAttackerRotY(
  v: ActiveVfxWindow,
  actorStates: Record<string, CombatActorFrameState>,
): number {
  const actor = actorStates[v.attackerId];
  if (actor) {
    return actor.rotationY;
  }
  const dx = v.target[0] - v.origin[0];
  const dz = v.target[2] - v.origin[2];
  if (dx * dx + dz * dz > 1e-4) {
    return Math.atan2(dx, dz);
  }
  return 0;
}

function expandSlashInstances(
  activeVfx: ActiveVfxWindow[],
  actorStates: Record<string, CombatActorFrameState>,
  rawFrame: number,
): SlashInstanceSpec[] {
  const out: SlashInstanceSpec[] = [];

  for (const v of activeVfx) {
    if (v.cue !== 'slash_5layer') continue;
    if (out.length >= MAX_SLASH_POOL) break;

    const actor = actorStates[v.attackerId];
    const basePos: Vec3Tuple = actor
      ? [actor.position[0], actor.position[1] + 1.08, actor.position[2]]
      : [v.origin[0], v.origin[1] + 1.08, v.origin[2]];
    const yaw = resolveAttackerRotY(v, actorStates);
    const beatSeed = hashString(v.beatId);

    if (v.move === 'sword_m1_4hit') {
      if (v.hitFrames.length > 0) {
        for (let hi = 0; hi < v.hitFrames.length && out.length < MAX_SLASH_POOL; hi++) {
          const hf = v.hitFrames[hi];
          const winStart = hf - 3;
          const winLen = 14;
          if (rawFrame < winStart || rawFrame > winStart + winLen) continue;
          const p = clamp01((rawFrame - winStart) / winLen);
          const plane = M1_PLANES[hi % M1_PLANES.length];
          out.push({
            key: `${v.beatId}_m1_${hi}`,
            position: basePos,
            rotation: [plane.rot[0], yaw + plane.rot[1], plane.rot[2]],
            scale: plane.radiusScale,
            progress: p,
            isVortex: false,
            isCoreExtraHot: hi === v.hitFrames.length - 1,
            element: v.element,
            seed: (beatSeed + hi * 97) % 997,
            intensity: v.intensity,
            arcSpanRad: Math.PI * 1.06,
          });
        }
      } else {
        const subF = v.progress * 4;
        const hi = Math.min(3, Math.floor(subF));
        const p = clamp01(subF - hi);
        const plane = M1_PLANES[hi];
        out.push({
          key: `${v.beatId}_m1_fb`,
          position: basePos,
          rotation: [plane.rot[0], yaw + plane.rot[1], plane.rot[2]],
          scale: plane.radiusScale,
          progress: p,
          isVortex: false,
          isCoreExtraHot: hi === 3,
          element: v.element,
          seed: (beatSeed + hi * 97) % 997,
          intensity: v.intensity,
          arcSpanRad: Math.PI * 1.06,
        });
      }
    } else if (v.move === 'vortex_slash_360') {
      // Full wide horizontal 360 ring arc + tilted secondary echo ring
      out.push({
        key: `${v.beatId}_vortex_0`,
        position: [basePos[0], basePos[1] - 0.04, basePos[2]],
        rotation: [0.06, yaw + v.progress * Math.PI * 2.15, 0.04],
        scale: 1.06,
        progress: clamp01(v.progress * 1.08),
        isVortex: true,
        isCoreExtraHot: true,
        element: v.element,
        seed: beatSeed % 997,
        intensity: v.intensity,
        arcSpanRad: Math.PI * 1.9,
      });
      if (out.length < MAX_SLASH_POOL && v.progress > 0.14) {
        out.push({
          key: `${v.beatId}_vortex_1`,
          position: [basePos[0], basePos[1] + 0.16, basePos[2]],
          rotation: [-0.28, yaw - v.progress * Math.PI * 1.7 + 1.2, 0.22],
          scale: 0.94,
          progress: clamp01((v.progress - 0.14) / 0.86),
          isVortex: true,
          isCoreExtraHot: false,
          element: v.secondaryElement ?? v.element,
          seed: (beatSeed + 313) % 997,
          intensity: v.intensity * 0.78,
          arcSpanRad: Math.PI * 1.9,
        });
      }
    } else if (v.move === 'sword_draw_slash') {
      out.push({
        key: `${v.beatId}_draw`,
        position: [basePos[0], basePos[1] - 0.08, basePos[2]],
        rotation: [0.12, yaw + 0.06, -0.18],
        scale: 1.18,
        progress: clamp01(v.progress * 1.18),
        isVortex: false,
        isCoreExtraHot: true,
        element: v.element,
        seed: beatSeed % 997,
        intensity: v.intensity * 1.15,
        arcSpanRad: Math.PI * 1.06,
      });
    } else if (v.move === 'parry_counter') {
      out.push({
        key: `${v.beatId}_parry`,
        position: basePos,
        rotation: [-0.24, yaw, 0.68],
        scale: 0.92,
        progress: clamp01(v.progress),
        isVortex: false,
        isCoreExtraHot: true,
        element: v.element,
        seed: (beatSeed + 71) % 997,
        intensity: v.intensity * 1.12,
        arcSpanRad: Math.PI * 1.06,
      });
    } else {
      const rising = v.move === 'uppercut_launch';
      out.push({
        key: `${v.beatId}_gen`,
        position: basePos,
        rotation: [rising ? -0.35 : 0.18, yaw, rising ? 1.52 : -0.36],
        scale: rising ? 0.92 : 0.88,
        progress: clamp01(v.progress),
        isVortex: false,
        isCoreExtraHot: false,
        element: v.element,
        seed: beatSeed % 997,
        intensity: v.intensity,
        arcSpanRad: Math.PI * 1.06,
      });
    }
  }

  return out.slice(0, MAX_SLASH_POOL);
}

/**
 * 5-layer synchronized anime sword/attack slash VFX pool (permanently mounted, visible-toggled):
 *   1. Primary tapered crescent arc (GLSL animated noise wipe + razor leading edge)
 *   2. Additive white-hot inner core streak ribbon
 *   3. Secondary elemental outer glow feather
 *   4. Leading-edge directional spark debris streaking along the blade curve
 *   5. Peak contact star-burst cross-flare at strike apex
 */
export const SlashRibbon5Layer: React.FC<{
  activeVfx: ActiveVfxWindow[];
  actorStates: Record<string, CombatActorFrameState>;
  vfxAnimTime: number;
  rawFrame: number;
  fps: number;
}> = ({activeVfx, actorStates, vfxAnimTime, rawFrame, fps}) => {
  const sharedGeos = useMemo(
    () => ({
      primaryArc: buildCrescentArcGeometry(Math.PI * 1.06, 1.82, 0.56, 0.0, 52),
      coreArc: buildCrescentArcGeometry(Math.PI * 1.06, 1.88, 0.16, 0.25, 52),
      featherArc: buildCrescentArcGeometry(Math.PI * 1.06, 1.94, 0.92, 0.15, 44),
      primaryVortex: buildCrescentArcGeometry(Math.PI * 1.9, 1.96, 0.52, 0.0, 68),
      coreVortex: buildCrescentArcGeometry(Math.PI * 1.9, 2.02, 0.15, 0.22, 68),
      featherVortex: buildCrescentArcGeometry(Math.PI * 1.9, 2.06, 0.88, 0.14, 56),
      sparkNeedle: buildDiamondFlareGeometry(0.46, 0.026),
      flareRay: buildDiamondFlareGeometry(1.18, 0.068),
      flareHalo: new THREE.CircleGeometry(0.32, 20),
    }),
    [],
  );

  const pool = useMemo<SlashPoolRig[]>(
    () =>
      Array.from({length: MAX_SLASH_POOL}, () => ({
        primaryMat: makeSlashMat(0),
        coreMat: makeSlashMat(1),
        featherMat: makeSlashMat(2),
        sparkMat: new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        flareMat: new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        flareHaloMat: new THREE.MeshBasicMaterial({
          color: '#3bd6ff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      })),
    [],
  );

  useEffect(() => {
    return () => {
      sharedGeos.primaryArc.dispose();
      sharedGeos.coreArc.dispose();
      sharedGeos.featherArc.dispose();
      sharedGeos.primaryVortex.dispose();
      sharedGeos.coreVortex.dispose();
      sharedGeos.featherVortex.dispose();
      sharedGeos.sparkNeedle.dispose();
      sharedGeos.flareRay.dispose();
      sharedGeos.flareHalo.dispose();
      for (const rig of pool) {
        rig.primaryMat.dispose();
        rig.coreMat.dispose();
        rig.featherMat.dispose();
        rig.sparkMat.dispose();
        rig.flareMat.dispose();
        rig.flareHaloMat.dispose();
      }
    };
  }, [sharedGeos, pool]);

  const instances = expandSlashInstances(activeVfx, actorStates, rawFrame);
  const pulseBias = 0.96 + 0.04 * Math.sin(vfxAnimTime * fps * 0.25);

  return (
    <group name="slash_ribbon_5layer_pool">
      {pool.map((rig, slotIdx) => {
        const spec = instances[slotIdx];
        const hasSpec = !!spec;
        const theme = getElementTheme(spec?.element);
        const p = spec ? spec.progress : 0;
        const fade = Math.sin(clamp01(p) * Math.PI);
        const opacity = spec
          ? clamp01(fade * (0.95 + (spec.isCoreExtraHot ? 0.15 : 0)) * spec.intensity) * pulseBias
          : 0;

        const updateUniforms = (mat: THREE.ShaderMaterial, opMul: number) => {
          mat.uniforms.uProgress.value = p;
          mat.uniforms.uOpacity.value = opacity * opMul;
          mat.uniforms.uSeed.value = spec ? spec.seed : 1;
          mat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
          mat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
          mat.uniforms.uCoreColor.value.set(theme.coreHex);
        };

        updateUniforms(rig.primaryMat, 1.0);
        updateUniforms(rig.coreMat, spec?.isCoreExtraHot ? 1.15 : 0.98);
        updateUniforms(rig.featherMat, 0.85);
        rig.sparkMat.color.set(theme.lightHex);
        rig.sparkMat.opacity = clamp01(opacity * 0.95);
        rig.flareMat.color.set(theme.coreHex);
        rig.flareHaloMat.color.set(theme.primaryHex);

        const isVortex = spec?.isVortex ?? false;
        const radius = isVortex ? 1.98 : 1.85;
        const arcSpanRad = spec?.arcSpanRad ?? Math.PI * 1.06;
        const headT = clamp01(p * 1.18);
        const sparks: Array<{pos: Vec3Tuple; rot: Vec3Tuple; sx: number; sy: number}> = [];
        if (hasSpec && spec) {
          // Layer 4: Deterministic leading-edge directional spark debris along curve
          const rng = mulberry32(spec.seed * 7919 + 31);
          for (let si = 0; si < SPARKS_PER_SLASH; si++) {
            const lag = rng() * 0.34;
            const uT = clamp01(headT - lag);
            const ang = (uT - 0.5) * arcSpanRad;
            const radOff = (rng() - 0.3) * 0.42 + lag * 0.48;
            const yOff = (rng() - 0.5) * 0.34;
            const r = radius + radOff;
            const sx = 0.65 + rng() * 1.35 * (1 - lag * 1.5);
            const sy = 0.65 + rng() * 0.95;
            sparks.push({
              pos: [Math.sin(ang) * r, yOff, Math.cos(ang) * r],
              rot: [(rng() - 0.5) * 0.35, ang, (rng() - 0.5) * 0.25],
              sx: Math.max(0.25, sx),
              sy,
            });
          }
        } else {
          for (let si = 0; si < SPARKS_PER_SLASH; si++) {
            sparks.push({pos: [0, 0, 0], rot: [0, 0, 0], sx: 0, sy: 0});
          }
        }

        // Layer 5: Peak contact star-burst cross-flare at strike apex
        const apexWindow = hasSpec ? clamp01(1 - Math.abs(p - 0.46) / 0.24) : 0;
        const flareScale = (0.35 + apexWindow * 1.05) * (spec?.isCoreExtraHot ? 1.24 : 1.0);
        const flareAng = (0.04 + (isVortex ? 0.35 : 0.0)) * arcSpanRad;
        const flarePos: Vec3Tuple = [
          Math.sin(flareAng) * radius,
          0.02,
          Math.cos(flareAng) * radius,
        ];
        const intensity = spec?.intensity ?? 0;
        rig.flareMat.opacity = clamp01(apexWindow * intensity * 1.0);
        rig.flareHaloMat.opacity = clamp01(apexWindow * intensity * 0.52);

        const s = spec ? spec.scale * (0.86 + p * 0.22) : 1;

        return (
          <group
            key={slotIdx}
            visible={hasSpec && opacity > 0.01}
            position={spec?.position ?? [0, 0, 0]}
            rotation={spec?.rotation ?? [0, 0, 0]}
            scale={[s, s, s]}
          >
            {/* Layer 3: Outer elemental glow feather */}
            <mesh
              geometry={isVortex ? sharedGeos.featherVortex : sharedGeos.featherArc}
              material={rig.featherMat}
              renderOrder={10}
              frustumCulled={false}
            />
            {/* Layer 1: Primary tapered crescent arc */}
            <mesh
              geometry={isVortex ? sharedGeos.primaryVortex : sharedGeos.primaryArc}
              material={rig.primaryMat}
              renderOrder={11}
              frustumCulled={false}
            />
            {/* Layer 2: White-hot inner core razor streak */}
            <mesh
              geometry={isVortex ? sharedGeos.coreVortex : sharedGeos.coreArc}
              material={rig.coreMat}
              renderOrder={12}
              frustumCulled={false}
            />
            {/* Layer 4: Leading-edge directional spark streaks */}
            <group renderOrder={13}>
              {sparks.map((sp, si) => (
                <mesh
                  key={si}
                  geometry={sharedGeos.sparkNeedle}
                  material={rig.sparkMat}
                  position={sp.pos}
                  rotation={sp.rot}
                  scale={[sp.sx, sp.sy, 1]}
                  frustumCulled={false}
                />
              ))}
            </group>
            {/* Layer 5: Peak contact star-burst cross-flare */}
            <group visible={apexWindow > 0.02} position={flarePos} renderOrder={14}>
              <mesh
                geometry={sharedGeos.flareRay}
                material={rig.flareMat}
                rotation={[0, flareAng, 0]}
                scale={[flareScale * 1.15, flareScale, 1]}
                frustumCulled={false}
              />
              <mesh
                geometry={sharedGeos.flareRay}
                material={rig.flareMat}
                rotation={[0, flareAng, Math.PI * 0.5]}
                scale={[flareScale * 0.92, flareScale * 0.85, 1]}
                frustumCulled={false}
              />
              <mesh
                geometry={sharedGeos.flareRay}
                material={rig.flareMat}
                rotation={[0, flareAng + Math.PI * 0.5, Math.PI * 0.25]}
                scale={[flareScale * 0.65, flareScale * 0.6, 1]}
                frustumCulled={false}
              />
              <mesh
                geometry={sharedGeos.flareHalo}
                material={rig.flareHaloMat}
                rotation={[0, flareAng, 0]}
                scale={[flareScale * 1.4, flareScale * 1.4, 1]}
                frustumCulled={false}
              />
            </group>
          </group>
        );
      })}
    </group>
  );
};
