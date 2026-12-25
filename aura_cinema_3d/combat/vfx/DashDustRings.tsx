import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {
  ActiveVfxWindow,
  CombatActorFrameState,
  CombatMoveId,
  ElementThemeId,
  Vec3Tuple,
} from '../types';
import {getElementTheme} from './ElementalThemes';
import {mulberry32} from '../math/ScratchPool';

export interface DashDustRingsProps {
  activeVfx: ActiveVfxWindow[];
  actorStates: Record<string, CombatActorFrameState>;
  vfxAnimTime: number;
  rawFrame: number;
  fps: number;
}

const MAX_DUST_SLOTS = 6;
const PUFFS_PER_RING = 12;

const DUST_MOVES = new Set<CombatMoveId>([
  'dash_blitz',
  'ground_slam',
  'knockback_slide',
  'dodge_backstep',
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

const PUFF_VERT = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 instPos = vec4(position, 1.0);
    vec3 instNorm = normal;
    #ifdef USE_INSTANCING
      instPos = instanceMatrix * instPos;
      instNorm = mat3(instanceMatrix) * instNorm;
    #endif
    vec4 mvPos = modelViewMatrix * instPos;
    vViewPos = -mvPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * instNorm);
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * Crisp 3-band anime cel-shaded dust puff shader with subtle elemental rim kiss
 * and stepped erosion dissolve as the ring expands.
 */
const PUFF_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uDissolve;
  uniform float uTime;
  uniform vec3 uLitColor;
  uniform vec3 uShadowColor;
  uniform vec3 uRimColor;
  varying vec3 vNormalWorld;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  float dpHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float dpNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = dpHash(i);
    float b = dpHash(i + vec2(1.0, 0.0));
    float c = dpHash(i + vec2(0.0, 1.0));
    float d = dpHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(-0.35, 0.85, 0.42));

    float ndl = dot(N, L) * 0.5 + 0.5;
    // Crisp 3-band cel shading steps for snappy anime smoke look
    float band = smoothstep(0.24, 0.30, ndl) * 0.52 + smoothstep(0.62, 0.68, ndl) * 0.48;
    float fres = pow(max(0.0, 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0)), 2.6);

    float erodeNoise = dpNoise(vLocalPos.xy * 3.4 + vec2(uTime * 1.1, vLocalPos.z * 2.2));
    float alphaCut = smoothstep(uDissolve - 0.14, uDissolve + 0.08, erodeNoise);

    vec3 col = mix(uShadowColor, uLitColor, band);
    col += uRimColor * fres * 0.58;
    float alpha = clamp(alphaCut * uOpacity * 0.88, 0.0, 0.92);
    if (alpha < 0.04) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const GROUND_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Scalloped anime painted ground dust ring skimming cleanly at y = 0.026..0.032.
 */
const GROUND_RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uLitColor;
  uniform vec3 uRimColor;
  varying vec2 vUv;

  float grHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float grNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = grHash(i);
    float b = grHash(i + vec2(1.0, 0.0));
    float c = grHash(i + vec2(0.0, 1.0));
    float d = grHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float ang = atan(centered.y, centered.x + 0.00001);
    float angNorm = (ang + 3.14159265) / 6.2831853;

    float p = clamp(uProgress, 0.0, 1.0);
    float ease = 1.0 - pow(max(0.0, 1.0 - p), 2.5);
    float scallop = (grNoise(vec2(angNorm * 14.0 + uSeed * 9.1, p * 2.4)) - 0.5) * 0.18;
    float teeth = (grNoise(vec2(angNorm * 32.0 - uSeed * 4.7, 1.9)) - 0.5) * 0.09;

    float radOuter = 0.18 + ease * 0.72 + scallop;
    float radInner = radOuter - mix(0.28, 0.08, p) + teeth * 0.6;
    float ringRaw = smoothstep(radOuter + 0.04, radOuter - 0.02, r) * smoothstep(radInner - 0.03, radInner + 0.04, r);
    // Crisp toon cutoff for illustrated ground dust ring
    float ring = smoothstep(0.28, 0.42, ringRaw);
    float rimHighlight = smoothstep(0.55, 0.92, ringRaw) * smoothstep(radOuter - 0.11, radOuter - 0.02, r);

    vec3 col = mix(uLitColor * 0.78, mix(uLitColor, uRimColor, 0.42), rimHighlight);
    float alpha = clamp(ring * uOpacity * 0.76, 0.0, 0.85);
    gl_FragColor = vec4(col, alpha);
  }
`;

const AIR_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Directional anime air-kick sonic cone shader with crisp longitudinal wind streaks.
 */
const AIR_CONE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uBaseColor;
  uniform vec3 uAccentColor;
  varying vec2 vUv;

  float acHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float acNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = acHash(i);
    float b = acHash(i + vec2(1.0, 0.0));
    float c = acHash(i + vec2(0.0, 1.0));
    float d = acHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float p = clamp(uProgress, 0.0, 1.0);
    // Longitudinal streaks zooming away from the launch vertex (vUv.y = 1 tip -> 0 flare)
    float streak1 = acNoise(vec2(vUv.x * 16.0 + uSeed * 5.0, vUv.y * 4.5 + uTime * 9.0 + p * 6.0));
    float streak2 = acNoise(vec2(vUv.x * 30.0 - uSeed * 3.1, vUv.y * 7.5 + uTime * 13.0));
    float bands = smoothstep(0.32, 0.62, streak1 * 0.68 + streak2 * 0.32);

    float tipFade = smoothstep(0.0, 0.16, 1.0 - vUv.y);
    float tailFade = smoothstep(0.0, 0.42, vUv.y);
    float leadingRim = smoothstep(0.70, 0.94, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));

    float shape = clamp((bands * 0.85 + leadingRim * 1.15) * tipFade * tailFade, 0.0, 1.0);
    float cel = smoothstep(0.22, 0.36, shape);
    vec3 col = mix(uBaseColor, uAccentColor, clamp(leadingRim * 0.9 + (1.0 - p) * 0.35, 0.0, 1.0));
    float alpha = clamp(cel * uOpacity * 0.72, 0.0, 0.84);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface DustEventDescriptor {
  key: string;
  move: CombatMoveId;
  origin: Vec3Tuple;
  dirX: number;
  dirZ: number;
  progress: number;
  intensity: number;
  element: ElementThemeId;
  seed: number;
}

interface PuffSeedSpec {
  angle: number;
  distMul: number;
  sizeMul: number;
  liftMul: number;
  spin: number;
  delay: number;
  sx: number;
  sy: number;
  sz: number;
}

function buildPuffSpecs(seed: number): PuffSeedSpec[] {
  const rng = mulberry32(seed + 887);
  const specs: PuffSeedSpec[] = [];
  for (let i = 0; i < PUFFS_PER_RING; i++) {
    const angle = (i / PUFFS_PER_RING) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    specs.push({
      angle,
      distMul: 0.78 + rng() * 0.46,
      sizeMul: 0.72 + rng() * 0.62,
      liftMul: 0.65 + rng() * 0.75,
      spin: (rng() - 0.5) * 4.5,
      delay: rng() * 0.14,
      sx: 0.88 + rng() * 0.44,
      sy: 0.62 + rng() * 0.42,
      sz: 0.86 + rng() * 0.44,
    });
  }
  return specs;
}

function normalizeXZ(dx: number, dz: number, fallbackRotY: number): [number, number] {
  const len = Math.hypot(dx, dz);
  if (len > 0.001) {
    return [dx / len, dz / len];
  }
  return [Math.sin(fallbackRotY), Math.cos(fallbackRotY)];
}

/** Module-level scratch objects (zero per-frame allocations). */
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _dirVec = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _colStone = new THREE.Color('#ada298');
const _colShadow = new THREE.Color('#3b3440');
const _colTmp = new THREE.Color();

interface DustSlotResources {
  group: THREE.Group;
  puffMesh: THREE.InstancedMesh;
  puffMat: THREE.ShaderMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  outerConeMesh: THREE.Mesh;
  outerConeMat: THREE.ShaderMaterial;
  innerConeMesh: THREE.Mesh;
  innerConeMat: THREE.ShaderMaterial;
  cachedSeed: number;
  puffSpecs: PuffSeedSpec[];
}

/**
 * Snappy anime toon-shaded expanding ground dust puff rings + directional air-kick cones
 * erupting beneath boots during dash_blitz, ground_slam, knockback_slide, and dodge_backstep.
 */
export const DashDustRings: React.FC<DashDustRingsProps> = ({
  activeVfx,
  actorStates,
  vfxAnimTime,
  rawFrame,
  fps,
}) => {
  const safeFps = Math.max(1, fps);

  const shared = useMemo(() => {
    // Low-poly slightly jittered icosahedron reads like hand-sculpted anime smoke clouds
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const ringGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const outerConeGeo = new THREE.CylinderGeometry(0.18, 1.0, 2.35, 20, 1, true);
    const innerConeGeo = new THREE.CylinderGeometry(0.08, 0.62, 1.7, 16, 1, true);

    // Offset cones so origin sits at narrow launch tip (y = 0) extending along +Y
    outerConeGeo.translate(0, -1.175, 0);
    innerConeGeo.translate(0, -0.85, 0);

    const slots: DustSlotResources[] = [];
    for (let s = 0; s < MAX_DUST_SLOTS; s++) {
      const group = new THREE.Group();
      group.name = `combat_dash_dust_slot_${s}`;
      group.visible = false;

      const puffMat = new THREE.ShaderMaterial({
        vertexShader: PUFF_VERT,
        fragmentShader: PUFF_FRAG,
        uniforms: {
          uOpacity: {value: 0},
          uDissolve: {value: 0},
          uTime: {value: 0},
          uLitColor: {value: new THREE.Color('#c2b6aa')},
          uShadowColor: {value: new THREE.Color('#3b3440')},
          uRimColor: {value: new THREE.Color('#77d8ff')},
        },
        transparent: true,
        depthWrite: false,
      });

      const puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, PUFFS_PER_RING);
      puffMesh.frustumCulled = false;
      puffMesh.renderOrder = 8;

      _mat4.makeScale(0.0001, 0.0001, 0.0001);
      for (let i = 0; i < PUFFS_PER_RING; i++) {
        puffMesh.setMatrixAt(i, _mat4);
      }
      puffMesh.instanceMatrix.needsUpdate = true;

      const ringMat = new THREE.ShaderMaterial({
        vertexShader: GROUND_RING_VERT,
        fragmentShader: GROUND_RING_FRAG,
        uniforms: {
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uSeed: {value: s * 0.27},
          uLitColor: {value: new THREE.Color('#c2b6aa')},
          uRimColor: {value: new THREE.Color('#77d8ff')},
        },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3 - s,
        polygonOffsetUnits: -3,
      });

      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.026 + (s % 4) * 0.0014;
      ringMesh.renderOrder = 6;
      ringMesh.frustumCulled = false;

      const outerConeMat = new THREE.ShaderMaterial({
        vertexShader: AIR_CONE_VERT,
        fragmentShader: AIR_CONE_FRAG,
        uniforms: {
          uTime: {value: 0},
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uSeed: {value: s * 0.41},
          uBaseColor: {value: new THREE.Color('#d2c8be')},
          uAccentColor: {value: new THREE.Color('#8ee6ff')},
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const innerConeMat = new THREE.ShaderMaterial({
        vertexShader: AIR_CONE_VERT,
        fragmentShader: AIR_CONE_FRAG,
        uniforms: {
          uTime: {value: 0},
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uSeed: {value: s * 0.63 + 0.19},
          uBaseColor: {value: new THREE.Color('#e8f6ff')},
          uAccentColor: {value: new THREE.Color('#ffffff')},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const outerConeMesh = new THREE.Mesh(outerConeGeo, outerConeMat);
      outerConeMesh.renderOrder = 7;
      outerConeMesh.frustumCulled = false;

      const innerConeMesh = new THREE.Mesh(innerConeGeo, innerConeMat);
      innerConeMesh.renderOrder = 8;
      innerConeMesh.frustumCulled = false;

      group.add(ringMesh);
      group.add(puffMesh);
      group.add(outerConeMesh);
      group.add(innerConeMesh);

      slots.push({
        group,
        puffMesh,
        puffMat,
        ringMesh,
        ringMat,
        outerConeMesh,
        outerConeMat,
        innerConeMesh,
        innerConeMat,
        cachedSeed: -1,
        puffSpecs: buildPuffSpecs(s * 101 + 17),
      });
    }

    return {puffGeo, ringGeo, outerConeGeo, innerConeGeo, slots};
  }, []);

  useEffect(() => {
    return () => {
      shared.slots.forEach((slot) => {
        slot.puffMat.dispose();
        slot.ringMat.dispose();
        slot.outerConeMat.dispose();
        slot.innerConeMat.dispose();
        slot.puffMesh.dispose();
      });
      shared.puffGeo.dispose();
      shared.ringGeo.dispose();
      shared.outerConeGeo.dispose();
      shared.innerConeGeo.dispose();
    };
  }, [shared]);

  // Gather & deduplicate dust ring bursts from activeVfx windows and live actorStates
  const events: DustEventDescriptor[] = [];
  const coveredActorMoves = new Set<string>();

  for (const w of activeVfx) {
    const isDustCue = w.cue === 'dash_dust' || DUST_MOVES.has(w.move);
    if (!isDustCue) continue;

    const actor = actorStates[w.attackerId];
    const defender = w.defenderId ? actorStates[w.defenderId] : undefined;
    const targetActor = w.move === 'knockback_slide' && defender ? defender : actor;
    const dedupeKey = `${targetActor?.id ?? w.attackerId}_${w.move}`;
    if (coveredActorMoves.has(dedupeKey)) continue;
    coveredActorMoves.add(dedupeKey);

    const progress = clamp(
      Number.isFinite(w.progress)
        ? w.progress
        : (rawFrame - w.startFrame) / Math.max(1, w.endFrame - w.startFrame),
      0,
      1,
    );

    const pos: Vec3Tuple =
      w.move === 'ground_slam'
        ? [w.origin[0], 0, w.origin[2]]
        : targetActor
          ? [targetActor.position[0], 0, targetActor.position[2]]
          : [w.origin[0], 0, w.origin[2]];

    let dx = w.target[0] - w.origin[0];
    let dz = w.target[2] - w.origin[2];
    if (targetActor && Math.hypot(targetActor.velocity[0], targetActor.velocity[2]) > 0.05) {
      dx = targetActor.velocity[0];
      dz = targetActor.velocity[2];
    }
    const [dirX, dirZ] = normalizeXZ(dx, dz, targetActor?.rotationY ?? 0);

    events.push({
      key: `${w.beatId}_${dedupeKey}`,
      move: w.move,
      origin: pos,
      dirX,
      dirZ,
      progress,
      intensity: clamp(w.intensity || 1.0, 0.35, 1.5),
      element: w.element,
      seed: hashSeed(`${w.beatId}_${w.move}_${w.startFrame}`),
    });
  }

  // Fallback: drive bursts directly from actorStates if a move isn't tagged with an explicit dash_dust window
  for (const actor of Object.values(actorStates)) {
    if (!DUST_MOVES.has(actor.move)) continue;
    const dedupeKey = `${actor.id}_${actor.move}`;
    if (coveredActorMoves.has(dedupeKey)) continue;
    coveredActorMoves.add(dedupeKey);

    const progress = clamp(
      Number.isFinite(actor.moveProgress)
        ? actor.moveProgress
        : actor.localFrame / Math.max(1, actor.beatDurationFrames),
      0,
      1,
    );
    const [dirX, dirZ] = normalizeXZ(actor.velocity[0], actor.velocity[2], actor.rotationY);

    events.push({
      key: `actor_${dedupeKey}_${rawFrame > -1 ? 'f' : 'z'}`,
      move: actor.move,
      origin: [actor.position[0], 0, actor.position[2]],
      dirX,
      dirZ,
      progress,
      intensity: 0.92,
      element: actor.element,
      seed: hashSeed(`${actor.id}_${actor.move}`),
    });
  }

  const activeEvents = events.slice(0, MAX_DUST_SLOTS);
  const timeClock = Number.isFinite(vfxAnimTime) ? vfxAnimTime : rawFrame / safeFps;

  for (let s = 0; s < MAX_DUST_SLOTS; s++) {
    const slot = shared.slots[s];
    const ev = activeEvents[s];

    if (!ev) {
      slot.group.visible = false;
      continue;
    }

    if (slot.cachedSeed !== ev.seed) {
      slot.cachedSeed = ev.seed;
      slot.puffSpecs = buildPuffSpecs(ev.seed);
    }

    const theme = getElementTheme(ev.element);
    const p = ev.progress;
    const isSlam = ev.move === 'ground_slam';
    const isSlide = ev.move === 'knockback_slide';
    const isDodge = ev.move === 'dodge_backstep';
    const easeOut = 1.0 - Math.pow(1.0 - p, 2.6);
    const opacity = clamp(
      smoothstepJS(0.0, 0.08, p) * (1.0 - smoothstepJS(0.58, 1.0, p)) * ev.intensity,
      0,
      1,
    );

    slot.group.visible = opacity > 0.015;
    if (!slot.group.visible) continue;

    slot.group.position.set(ev.origin[0], 0, ev.origin[2]);

    // Ground scalloped toon dust ring sizing per move archetype
    const maxRingSpan = isSlam ? 6.6 : isSlide ? 2.6 : isDodge ? 2.2 : 3.2;
    const ringSpan = maxRingSpan * (0.34 + easeOut * 0.72) * (0.85 + ev.intensity * 0.2);
    slot.ringMesh.scale.set(ringSpan, ringSpan, 1);
    const slideRingP = (p * 1.4) % 1.0;
    const slideRingFade = Math.sin(slideRingP * Math.PI);
    slot.ringMat.uniforms.uProgress.value = isSlide ? slideRingP : p;
    slot.ringMat.uniforms.uOpacity.value =
      opacity * (isSlam ? 1.05 : isSlide ? 0.88 * slideRingFade : 0.88);
    slot.ringMat.uniforms.uSeed.value = (ev.seed % 997) / 997;

    _colTmp.set(theme.smokeTintHex).lerp(_colStone, 0.58);
    (slot.ringMat.uniforms.uLitColor.value as THREE.Color).copy(_colTmp);
    (slot.ringMat.uniforms.uRimColor.value as THREE.Color).set(theme.primaryHex);

    // Snappy cel-shaded billowing puff ring
    const baseRadius = isSlam ? 2.65 : isSlide ? 0.65 : isDodge ? 0.78 : 1.05;
    const puffBaseSize = isSlam ? 0.42 : isSlide ? 0.23 : isDodge ? 0.21 : 0.27;
    const dissolve = smoothstepJS(0.46, 1.0, p) * 0.92;

    slot.puffMat.uniforms.uOpacity.value = opacity;
    slot.puffMat.uniforms.uDissolve.value = dissolve;
    slot.puffMat.uniforms.uTime.value = timeClock;
    (slot.puffMat.uniforms.uLitColor.value as THREE.Color).copy(_colTmp);
    (slot.puffMat.uniforms.uShadowColor.value as THREE.Color)
      .copy(_colShadow)
      .lerp(_colTmp, 0.16);
    (slot.puffMat.uniforms.uRimColor.value as THREE.Color).set(theme.lightHex);

    for (let i = 0; i < PUFFS_PER_RING; i++) {
      const spec = slot.puffSpecs[i];
      const lp = clamp((p - spec.delay) / Math.max(0.25, 1.0 - spec.delay), 0, 1);
      const lEase = 1.0 - Math.pow(1.0 - lp, 2.4);

      let px = 0;
      let py = 0;
      let pz = 0;

      if (isSlide) {
        // Staggered heel skid puffs trailing behind sliding fighter
        const wave = (i % 3) * 0.42;
        const side = i % 2 === 0 ? 1 : -1;
        px = -ev.dirX * (wave + lEase * 1.45) + -ev.dirZ * side * (0.24 + lEase * 0.28);
        pz = -ev.dirZ * (wave + lEase * 1.45) + ev.dirX * side * (0.24 + lEase * 0.28);
        py = 0.08 + lEase * (0.28 + spec.liftMul * 0.34);
      } else {
        const dist = baseRadius * spec.distMul * (0.24 + lEase * 0.88);
        // Slightly bias dash_blitz puffs backward behind the launch boot
        const biasBack = ev.move === 'dash_blitz' ? -0.45 * lEase : isDodge ? 0.22 * lEase : 0;
        px = Math.cos(spec.angle) * dist + ev.dirX * biasBack;
        pz = Math.sin(spec.angle) * dist + ev.dirZ * biasBack;
        py = (isSlam ? 0.16 : 0.09) + Math.sin(lp * Math.PI) * (isSlam ? 0.62 : 0.28) * spec.liftMul;
      }

      const swell = Math.sin(Math.min(1, lp * 1.35) * Math.PI * 0.5) * (1.0 - Math.max(0, lp - 0.58) * 1.45);
      const szUnit = Math.max(0.001, puffBaseSize * spec.sizeMul * swell * (0.85 + ev.intensity * 0.2));

      _pos.set(px, py, pz);
      _euler.set(lp * spec.spin, spec.angle + lp * 1.6, lp * spec.spin * 0.7);
      _quat.setFromEuler(_euler);
      _scale.set(szUnit * spec.sx, szUnit * spec.sy, szUnit * spec.sz);
      _mat4.compose(_pos, _quat, _scale);
      slot.puffMesh.setMatrixAt(i, _mat4);
    }
    slot.puffMesh.instanceMatrix.needsUpdate = true;

    // Directional air-kick cones oriented cleanly against travel vector (or upturned for ground_slam!)
    if (isSlam) {
      // Flip cones upside-down so narrow luminous rim hugs the crater floor (y = 0.04) and flares skyward!
      slot.outerConeMesh.position.set(0, 0.04, 0);
      slot.outerConeMesh.quaternion.setFromEuler(_euler.set(Math.PI, timeClock * 0.6, 0));
      slot.outerConeMesh.scale.set(1.45 + easeOut * 1.85, 0.78 + easeOut * 0.35, 1.45 + easeOut * 1.85);

      slot.innerConeMesh.position.set(0, 0.06, 0);
      slot.innerConeMesh.quaternion.setFromEuler(_euler.set(Math.PI, -timeClock * 1.1, 0));
      slot.innerConeMesh.scale.set(1.1 + easeOut * 1.55, 0.9 + easeOut * 0.45, 1.1 + easeOut * 1.55);
    } else {
      // Horizontal sonic air-kick cones punching backward behind launch/dodge/slide vector
      const backX = isDodge ? -ev.dirX : ev.dirX;
      const backZ = isDodge ? -ev.dirZ : ev.dirZ;
      _dirVec.set(backX, isDodge ? 0.16 : 0.08, backZ).normalize();
      _quat.setFromUnitVectors(_upAxis, _dirVec);

      const coneLen = ev.move === 'dash_blitz' ? 1.15 + easeOut * 0.55 : isSlide ? 0.85 : 0.75 + easeOut * 0.3;
      const coneRad = ev.move === 'dash_blitz' ? 0.72 + easeOut * 0.48 : 0.55 + easeOut * 0.32;

      slot.outerConeMesh.position.set(backX * 0.15, 0.42, backZ * 0.15);
      slot.outerConeMesh.quaternion.copy(_quat);
      slot.outerConeMesh.scale.set(coneRad, coneLen, coneRad);

      slot.innerConeMesh.position.set(backX * 0.25, 0.46, backZ * 0.25);
      slot.innerConeMesh.quaternion.copy(_quat);
      slot.innerConeMesh.scale.set(coneRad * 0.72, coneLen * 1.12, coneRad * 0.72);
    }

    const coneOpacity = opacity * (isSlide ? 0.58 : ev.move === 'dash_blitz' ? 1.0 : 0.85);
    slot.outerConeMat.uniforms.uTime.value = timeClock;
    slot.outerConeMat.uniforms.uProgress.value = p;
    slot.outerConeMat.uniforms.uOpacity.value = coneOpacity;
    slot.outerConeMat.uniforms.uSeed.value = (ev.seed % 997) / 997;
    (slot.outerConeMat.uniforms.uBaseColor.value as THREE.Color).copy(_colTmp);
    (slot.outerConeMat.uniforms.uAccentColor.value as THREE.Color).set(theme.primaryHex);

    slot.innerConeMat.uniforms.uTime.value = timeClock;
    slot.innerConeMat.uniforms.uProgress.value = p;
    slot.innerConeMat.uniforms.uOpacity.value = coneOpacity * 0.92;
    slot.innerConeMat.uniforms.uSeed.value = ((ev.seed + 37) % 997) / 997;
    (slot.innerConeMat.uniforms.uBaseColor.value as THREE.Color).set(theme.lightHex);
    (slot.innerConeMat.uniforms.uAccentColor.value as THREE.Color).set(theme.coreHex);
  }

  return (
    <group name="combat_dash_dust_rings">
      {shared.slots.map((slot, idx) => (
        <primitive key={`dash-dust-slot-${idx}`} object={slot.group} />
      ))}
    </group>
  );
};

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
