import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {ActiveScarState} from '../types';
import {getElementTheme} from './ElementalThemes';
import {mulberry32} from '../math/ScratchPool';

export interface CraterAndDebrisProps {
  scars: ActiveScarState[];
  rawFrame: number;
  fps: number;
}

const MAX_BURST_SLOTS = 4;
const MAX_CHUNKS_PER_BURST = 22;
const MAX_EMBERS_PER_BURST = 14;
const GRAVITY = 15.8;
const RESTITUTION = 0.36;
const AIR_DRAG = 0.58;
const BOUNCE_FRICTION = 0.64;
const SPIN_BOUNCE_DECAY = 0.42;
const SHOCKWAVE_MAX_AGE = 30;
const EMBER_MAX_AGE = 46;
const MAX_BOUNCES = 5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hashIdFallback(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

const SHOCKWAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * WebGL2 / ANGLE-safe multi-ring expanding ground shockwave shader.
 * Single return variable per helper, guarded pow() and sqrt().
 */
const SHOCKWAVE_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uCoreColor;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  varying vec2 vUv;

  float swHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float swNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = swHash(i);
    float b = swHash(i + vec2(1.0, 0.0));
    float c = swHash(i + vec2(0.0, 1.0));
    float d = swHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float makeRing(float r, float radius, float outerWidth, float innerWidth) {
    float outerMask = smoothstep(radius + outerWidth, radius, r);
    float innerMask = smoothstep(radius - innerWidth, radius - innerWidth * 0.12, r);
    float val = outerMask * innerMask;
    return val;
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float ang = atan(centered.y, centered.x + 0.00001);

    float p = clamp(uProgress, 0.0, 1.0);
    float easePrimary = 1.0 - pow(max(0.0, 1.0 - p), 2.85);
    float easeSecondary = 1.0 - pow(max(0.0, 1.0 - clamp((p - 0.12) / 0.88, 0.0, 1.0)), 2.2);
    float easeOuter = 1.0 - pow(max(0.0, 1.0 - clamp((p - 0.04) / 0.96, 0.0, 1.0)), 1.9);

    // Jagged angular perturbation so the shock front feels electric & fractured
    float angNorm = (ang + 3.14159265) / 6.2831853;
    float spikeN1 = swNoise(vec2(angNorm * 18.0 + uSeed * 7.1, p * 4.5));
    float spikeN2 = swNoise(vec2(angNorm * 38.0 - uSeed * 3.7, p * 8.0));
    float jagged = (spikeN1 * 0.65 + spikeN2 * 0.35 - 0.5) * (0.075 * (1.0 - p * 0.55));
    float rJagged = r + jagged;

    // 1. Primary supersonic white-hot shockwave ring
    float r1 = 0.08 + easePrimary * 0.82;
    float ring1 = makeRing(rJagged, r1, 0.032, 0.135 * (1.0 - p * 0.38));

    // 2. Secondary thicker elemental pressure ring trailing behind
    float r2 = 0.05 + easeSecondary * 0.66;
    float ring2 = makeRing(r + jagged * 0.55, r2, 0.055, 0.17) * smoothstep(0.08, 0.2, p) * 0.78;

    // 3. Faint outer atmospheric pressure halo ring
    float r3 = 0.14 + easeOuter * 0.84;
    float ring3 = makeRing(r, r3, 0.045, 0.09) * 0.36 * (1.0 - p);

    // 4. Radial burst streaks fanning out during initial slam frames
    float streakFade = 1.0 - smoothstep(0.08, 0.45, p);
    float spokeNoise = swNoise(vec2(angNorm * 46.0 + uSeed * 13.3, 1.7));
    float spoke = pow(max(0.0, spokeNoise), 3.6);
    float streakMask = smoothstep(0.04, r1 * 0.72, r) * smoothstep(r1 + 0.06, r1 * 0.55, r);
    float streaks = spoke * streakMask * streakFade * 1.15;

    // 5. Tight ground flash core on frame 0..5
    float flash = exp(-r * r * 14.0) * (1.0 - smoothstep(0.0, 0.22, p)) * 0.95;

    vec3 col = vec3(0.0);
    col += mix(uPrimaryColor, uCoreColor, smoothstep(0.32, 0.92, ring1)) * ring1 * 1.55;
    col += mix(uSecondaryColor, uPrimaryColor, smoothstep(0.2, 0.85, ring2)) * ring2 * 1.12;
    col += uSecondaryColor * ring3 * 0.85;
    col += mix(uPrimaryColor, uCoreColor, 0.6) * streaks * 1.35;
    col += uCoreColor * flash * 1.7;

    float edgeGuard = 1.0 - smoothstep(0.90, 1.0, r);
    float alpha = clamp((ring1 * 0.95 + ring2 * 0.75 + ring3 * 0.45 + streaks * 0.72 + flash) * uOpacity * edgeGuard, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
  }
`;

interface ChunkSpec {
  startX: number;
  startZ: number;
  vx0: number;
  vy0: number;
  vz0: number;
  radius: number;
  restY: number;
  sx: number;
  sy: number;
  sz: number;
  rx0: number;
  ry0: number;
  rz0: number;
  ox0: number;
  oy0: number;
  oz0: number;
  shade: number;
  warmth: number;
}

interface EmberSpec {
  startX: number;
  startZ: number;
  vx0: number;
  vy0: number;
  vz0: number;
  size: number;
  life: number;
  delay: number;
}

interface BallisticState {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  settled: boolean;
}

/**
 * Closed-form analytical ballistic trajectory with piecewise floor bounce
 * (restitution e = 0.36), continuous exponential horizontal drag, and spin decay.
 * Zero iterative Euler integration — O(1) exact at any rawFrame (even scrubbed backwards).
 */
function solveChunkBallistics(spec: ChunkSpec, elapsedSec: number, out: BallisticState): void {
  const tTarget = Math.max(0, elapsedSec);
  let x = spec.startX;
  let z = spec.startZ;
  let y = spec.restY + 0.04;
  let vx = spec.vx0;
  let vz = spec.vz0;
  let vy = spec.vy0;

  let rx = spec.rx0;
  let ry = spec.ry0;
  let rz = spec.rz0;
  let ox = spec.ox0;
  let oy = spec.oy0;
  let oz = spec.oz0;

  let tRemaining = tTarget;
  let settled = false;

  for (let b = 0; b <= MAX_BOUNCES; b++) {
    const heightAboveRest = Math.max(0, y - spec.restY);
    const disc = vy * vy + 2.0 * GRAVITY * heightAboveRest;
    const tImpact = (vy + Math.sqrt(Math.max(0, disc))) / GRAVITY;

    if (tRemaining <= tImpact && tImpact > 0.0001) {
      const airDist = (1.0 - Math.exp(-AIR_DRAG * tRemaining)) / AIR_DRAG;
      const spinDist = (1.0 - Math.exp(-0.55 * tRemaining)) / 0.55;
      x += vx * airDist;
      z += vz * airDist;
      y = Math.max(spec.restY, y + vy * tRemaining - 0.5 * GRAVITY * tRemaining * tRemaining);
      rx += ox * spinDist;
      ry += oy * spinDist;
      rz += oz * spinDist;
      out.x = x;
      out.y = y;
      out.z = z;
      out.rx = rx;
      out.ry = ry;
      out.rz = rz;
      out.settled = false;
      return;
    }

    // Advance analytically to impact point of this bounce segment
    const airDist = (1.0 - Math.exp(-AIR_DRAG * tImpact)) / AIR_DRAG;
    const spinDist = (1.0 - Math.exp(-0.55 * tImpact)) / 0.55;
    x += vx * airDist;
    z += vz * airDist;
    rx += ox * spinDist;
    ry += oy * spinDist;
    rz += oz * spinDist;
    y = spec.restY;
    tRemaining -= tImpact;

    const airDecay = Math.exp(-AIR_DRAG * tImpact);
    vx *= airDecay * BOUNCE_FRICTION;
    vz *= airDecay * BOUNCE_FRICTION;

    const vyImpact = Math.abs(vy - GRAVITY * tImpact);
    vy = vyImpact * RESTITUTION;

    const spinDecay = Math.exp(-0.55 * tImpact) * SPIN_BOUNCE_DECAY;
    ox *= spinDecay;
    oy *= spinDecay;
    oz *= spinDecay;

    if (vy < 0.44 || b === MAX_BOUNCES) {
      settled = true;
      // Gently settle horizontal micro-slide to a dead stop right after the final hop
      const slideT = Math.min(tRemaining, 0.28);
      const slideDist = (1.0 - Math.exp(-4.6 * slideT)) / 4.6;
      x += vx * 0.45 * slideDist;
      z += vz * 0.45 * slideDist;
      break;
    }
  }

  out.x = x;
  out.y = spec.restY;
  out.z = z;
  // Softly settle final tumbled rock pitch/roll over 0.28s so resting slabs never snap
  const settleBlend = Math.min(1, Math.max(0, tRemaining / 0.28));
  const tiltFactor = 1.0 - 0.68 * settleBlend;
  out.rx = rx * tiltFactor;
  out.ry = ry;
  out.rz = rz * tiltFactor;
  out.settled = settled;
}

function buildChunkSpecs(seed: number, craterRadius: number, count: number): ChunkSpec[] {
  const rng = mulberry32(seed + 131);
  const rScale = clamp(craterRadius / 1.45, 0.55, 2.2);
  const specs: ChunkSpec[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / Math.max(1, count)) * Math.PI * 2 + (rng() - 0.5) * 0.65;
    const radialStart = craterRadius * (0.14 + rng() * 0.52);
    const radius = (0.075 + Math.pow(rng(), 1.35) * 0.135) * clamp(rScale, 0.72, 1.45);
    const restY = radius * 0.65;

    const outwardSpeed = (1.85 + rng() * 4.55) * Math.sqrt(rScale);
    const swirl = (rng() - 0.5) * 1.45;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    specs.push({
      startX: cosA * radialStart,
      startZ: sinA * radialStart,
      vx0: cosA * outwardSpeed - sinA * swirl,
      vy0: (3.35 + rng() * 5.65) * Math.pow(rScale, 0.38),
      vz0: sinA * outwardSpeed + cosA * swirl,
      radius,
      restY,
      sx: 0.76 + rng() * 0.62,
      sy: 0.52 + rng() * 0.38,
      sz: 0.72 + rng() * 0.56,
      rx0: rng() * Math.PI * 2,
      ry0: rng() * Math.PI * 2,
      rz0: rng() * Math.PI * 2,
      ox0: (rng() - 0.5) * 14.0,
      oy0: (rng() - 0.5) * 11.5,
      oz0: (rng() - 0.5) * 14.0,
      shade: 0.58 + rng() * 0.68,
      warmth: rng(),
    });
  }
  return specs;
}

function buildEmberSpecs(seed: number, craterRadius: number): EmberSpec[] {
  const rng = mulberry32(seed + 709);
  const rScale = clamp(craterRadius / 1.45, 0.55, 2.2);
  const specs: EmberSpec[] = [];

  for (let i = 0; i < MAX_EMBERS_PER_BURST; i++) {
    const angle = (i / MAX_EMBERS_PER_BURST) * Math.PI * 2 + (rng() - 0.5) * 0.7;
    const speed = (2.2 + rng() * 4.8) * Math.sqrt(rScale);
    const r0 = craterRadius * (0.08 + rng() * 0.42);
    specs.push({
      startX: Math.cos(angle) * r0,
      startZ: Math.sin(angle) * r0,
      vx0: Math.cos(angle) * speed,
      vy0: (4.6 + rng() * 6.8) * Math.pow(rScale, 0.35),
      vz0: Math.sin(angle) * speed,
      size: 0.032 + rng() * 0.048,
      life: 0.55 + rng() * 0.45,
      delay: rng() * 0.08,
    });
  }
  return specs;
}

/** Module-level scratch objects (zero per-frame GC allocation). */
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();
const _col2 = new THREE.Color();
const _colDark = new THREE.Color('#272227');
const _colSlate = new THREE.Color('#3b343b');
const _colEmber = new THREE.Color('#ff5e1f');
const _ballistic: BallisticState = {x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, settled: false};

interface BurstSlotResources {
  group: THREE.Group;
  chunkMesh: THREE.InstancedMesh;
  chunkMat: THREE.MeshStandardMaterial;
  emberMesh: THREE.InstancedMesh;
  emberMat: THREE.MeshBasicMaterial;
  shockMesh: THREE.Mesh;
  shockMat: THREE.ShaderMaterial;
  cachedKey: string;
  chunkSpecs: ChunkSpec[];
  emberSpecs: EmberSpec[];
}

/**
 * Deterministic pooled 3D debris burst physics & ground shockwave ripples.
 * Mounts up to 4 reusable burst pools permanently (zero mid-clip shader recompiles).
 */
export const CraterAndDebris: React.FC<CraterAndDebrisProps> = ({scars, rawFrame, fps}) => {
  const safeFps = Math.max(1, fps);

  const shared = useMemo(() => {
    const chunkGeo = new THREE.DodecahedronGeometry(1, 0);
    // Slightly sharpen facets for beveled fractured stone silhouette
    chunkGeo.computeVertexNormals();

    const emberGeo = new THREE.OctahedronGeometry(1, 0);
    const shockGeo = new THREE.PlaneGeometry(1, 1, 1, 1);

    const slots: BurstSlotResources[] = [];
    for (let s = 0; s < MAX_BURST_SLOTS; s++) {
      const group = new THREE.Group();
      group.name = `combat_crater_burst_slot_${s}`;
      group.visible = false;

      const chunkMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.86,
        metalness: 0.08,
        flatShading: true,
        emissive: new THREE.Color('#ff4d1a'),
        emissiveIntensity: 0.0,
      });

      const chunkMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, MAX_CHUNKS_PER_BURST);
      chunkMesh.castShadow = true;
      chunkMesh.receiveShadow = true;
      chunkMesh.frustumCulled = false;
      chunkMesh.renderOrder = 5;

      const emberMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffffff'),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const emberMesh = new THREE.InstancedMesh(emberGeo, emberMat, MAX_EMBERS_PER_BURST);
      emberMesh.frustumCulled = false;
      emberMesh.renderOrder = 7;

      // Pre-initialize instance matrices & instanceColor on mount so Three.js compiles
      // USE_INSTANCING_COLOR upfront (zero mid-clip shader stutter/recompiles!).
      _mat4.makeScale(0.0001, 0.0001, 0.0001);
      _col.set('#342d33');
      for (let i = 0; i < MAX_CHUNKS_PER_BURST; i++) {
        chunkMesh.setMatrixAt(i, _mat4);
        chunkMesh.setColorAt(i, _col);
      }
      chunkMesh.instanceMatrix.needsUpdate = true;
      if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;

      _col.set('#ffd288');
      for (let i = 0; i < MAX_EMBERS_PER_BURST; i++) {
        emberMesh.setMatrixAt(i, _mat4);
        emberMesh.setColorAt(i, _col);
      }
      emberMesh.instanceMatrix.needsUpdate = true;
      if (emberMesh.instanceColor) emberMesh.instanceColor.needsUpdate = true;

      const shockMat = new THREE.ShaderMaterial({
        vertexShader: SHOCKWAVE_VERT,
        fragmentShader: SHOCKWAVE_FRAG,
        uniforms: {
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uSeed: {value: s * 0.37},
          uCoreColor: {value: new THREE.Color('#fff5e0')},
          uPrimaryColor: {value: new THREE.Color('#ff8c33')},
          uSecondaryColor: {value: new THREE.Color('#ff3d14')},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3 - s,
        polygonOffsetUnits: -3,
      });

      const shockMesh = new THREE.Mesh(shockGeo, shockMat);
      shockMesh.rotation.x = -Math.PI / 2;
      shockMesh.position.y = 0.028 + s * 0.0007;
      shockMesh.frustumCulled = false;
      shockMesh.renderOrder = 6;
      shockMesh.visible = false;

      group.add(chunkMesh);
      group.add(emberMesh);
      group.add(shockMesh);

      slots.push({
        group,
        chunkMesh,
        chunkMat,
        emberMesh,
        emberMat,
        shockMesh,
        shockMat,
        cachedKey: '',
        chunkSpecs: [],
        emberSpecs: [],
      });
    }

    return {chunkGeo, emberGeo, shockGeo, slots};
  }, []);

  useEffect(() => {
    return () => {
      shared.slots.forEach((slot) => {
        slot.chunkMat.dispose();
        slot.emberMat.dispose();
        slot.shockMat.dispose();
        slot.chunkMesh.dispose();
        slot.emberMesh.dispose();
      });
      shared.chunkGeo.dispose();
      shared.emberGeo.dispose();
      shared.shockGeo.dispose();
    };
  }, [shared]);

  // Select up to 4 most recent active scars so fresh slams always burst cleanly
  const activeBurstScars = [...scars]
    .filter((s) => {
      const age = Number.isFinite(s.ageFrames) ? s.ageFrames : rawFrame - s.createdAtFrame;
      return age >= 0;
    })
    .sort((a, b) => {
      const ageA = Number.isFinite(a.ageFrames) ? a.ageFrames : rawFrame - a.createdAtFrame;
      const ageB = Number.isFinite(b.ageFrames) ? b.ageFrames : rawFrame - b.createdAtFrame;
      return ageA - ageB;
    })
    .slice(0, MAX_BURST_SLOTS);

  // Synchronous update guarantees frame-accurate WebGL capture on frame 0 in Remotion
  for (let s = 0; s < MAX_BURST_SLOTS; s++) {
    const slot = shared.slots[s];
    const scar = activeBurstScars[s];

    if (!scar) {
      slot.group.visible = false;
      slot.shockMesh.visible = false;
      slot.emberMesh.visible = false;
      continue;
    }

    const ageFrames = Math.max(
      0,
      Number.isFinite(scar.ageFrames) ? scar.ageFrames : rawFrame - scar.createdAtFrame,
    );
    const elapsedSec = ageFrames / safeFps;
    const theme = getElementTheme(scar.element);
    const seed = Number.isFinite(scar.seed) ? scar.seed : hashIdFallback(scar.id);
    const chunkCount = Math.round(clamp(scar.debrisCount || 18, 14, MAX_CHUNKS_PER_BURST));
    const craterRadius = clamp(scar.craterRadius || 1.35, 0.5, 4.5);

    const cacheKey = `${scar.id}_${seed}_${chunkCount}_${craterRadius.toFixed(3)}`;
    if (slot.cachedKey !== cacheKey) {
      slot.cachedKey = cacheKey;
      slot.chunkSpecs = buildChunkSpecs(seed, craterRadius, chunkCount);
      slot.emberSpecs = buildEmberSpecs(seed, craterRadius);
    }

    slot.group.visible = true;
    // Always seat crater debris and shockwave ripples cleanly on the arena ground plane y = 0
    slot.group.position.set(scar.position[0], 0, scar.position[2]);

    // Molten edge glow cooling smoothly on freshly erupted rock chunks
    const eruptionHeat = Math.pow(clamp(1.0 - ageFrames / 78.0, 0, 1), 1.85);
    const scarHeat = clamp(Number.isFinite(scar.heat) ? scar.heat : eruptionHeat, 0, 1);
    const effectiveHeat = scar.lavaGlow ? Math.max(eruptionHeat, scarHeat * 0.65) : eruptionHeat * 0.72;

    _col.set(theme.secondaryHex);
    _col2.set(theme.primaryHex);
    slot.chunkMat.emissive.copy(_col).lerp(_col2, clamp(effectiveHeat * 1.15, 0, 1));
    slot.chunkMat.emissiveIntensity = scar.lavaGlow
      ? 0.05 + effectiveHeat * 1.25
      : effectiveHeat * 0.9;

    // Update 14..22 beveled stone chunks via closed-form analytical ballistics
    for (let i = 0; i < MAX_CHUNKS_PER_BURST; i++) {
      if (i >= chunkCount) {
        _mat4.makeScale(0.0001, 0.0001, 0.0001);
        slot.chunkMesh.setMatrixAt(i, _mat4);
        continue;
      }

      const spec = slot.chunkSpecs[i];
      solveChunkBallistics(spec, elapsedSec, _ballistic);

      _pos.set(_ballistic.x, _ballistic.y, _ballistic.z);
      _euler.set(_ballistic.rx, _ballistic.ry, _ballistic.rz);
      _quat.setFromEuler(_euler);
      _scale.set(
        spec.radius * spec.sx,
        spec.radius * spec.sy,
        spec.radius * spec.sz,
      );
      _mat4.compose(_pos, _quat, _scale);
      slot.chunkMesh.setMatrixAt(i, _mat4);

      // Dark weathered rock variation with subtle hot molten tint on freshly erupted stones
      _col.copy(_colDark).lerp(_colSlate, spec.shade * 0.75);
      if (effectiveHeat > 0.04) {
        _colEmber.set(theme.primaryHex);
        _col.lerp(_colEmber, effectiveHeat * (0.16 + spec.warmth * 0.24));
      }
      slot.chunkMesh.setColorAt(i, _col);
    }
    slot.chunkMesh.instanceMatrix.needsUpdate = true;
    if (slot.chunkMesh.instanceColor) slot.chunkMesh.instanceColor.needsUpdate = true;

    // Update hot flying ember shards during the explosive first ~46 frames
    if (ageFrames <= EMBER_MAX_AGE) {
      slot.emberMesh.visible = true;
      slot.emberMat.opacity = clamp(1.0 - ageFrames / EMBER_MAX_AGE, 0, 1);
      for (let i = 0; i < MAX_EMBERS_PER_BURST; i++) {
        const es = slot.emberSpecs[i];
        const localT = elapsedSec - es.delay;
        const lifeSec = (EMBER_MAX_AGE / safeFps) * es.life;
        if (localT < 0 || localT > lifeSec) {
          _mat4.makeScale(0.0001, 0.0001, 0.0001);
          slot.emberMesh.setMatrixAt(i, _mat4);
          continue;
        }
        const drag = (1.0 - Math.exp(-0.42 * localT)) / 0.42;
        const px = es.startX + es.vx0 * drag;
        const pz = es.startZ + es.vz0 * drag;
        const py = Math.max(0.04, 0.14 + es.vy0 * localT - 0.5 * 11.4 * localT * localT);
        const fade = 1.0 - localT / Math.max(0.001, lifeSec);
        const sVal = es.size * (0.45 + fade * 0.95);
        _pos.set(px, py, pz);
        _euler.set(localT * 11.0 + i, localT * 7.5 + i * 0.7, localT * 9.2);
        _quat.setFromEuler(_euler);
        _scale.set(sVal * 0.55, sVal * 2.1, sVal * 0.55);
        _mat4.compose(_pos, _quat, _scale);
        slot.emberMesh.setMatrixAt(i, _mat4);

        _col.set(theme.coreHex).lerp(_col2.set(theme.primaryHex), clamp(1.0 - fade, 0, 1));
        slot.emberMesh.setColorAt(i, _col);
      }
      slot.emberMesh.instanceMatrix.needsUpdate = true;
      if (slot.emberMesh.instanceColor) slot.emberMesh.instanceColor.needsUpdate = true;
    } else {
      slot.emberMesh.visible = false;
    }

    // Multi-ring expanding ground shockwave ripples skimming y = 0.028 (ageFrames <= 30)
    if (ageFrames <= SHOCKWAVE_MAX_AGE) {
      const p = clamp(ageFrames / SHOCKWAVE_MAX_AGE, 0, 1);
      const span = craterRadius * (4.4 + p * 2.2);
      slot.shockMesh.visible = true;
      slot.shockMesh.scale.set(span, span, 1);
      slot.shockMat.uniforms.uProgress.value = p;
      slot.shockMat.uniforms.uOpacity.value = Math.pow(clamp(1.0 - p, 0, 1), 1.35);
      slot.shockMat.uniforms.uSeed.value = (seed % 997) / 997;
      (slot.shockMat.uniforms.uCoreColor.value as THREE.Color).set(theme.coreHex);
      (slot.shockMat.uniforms.uPrimaryColor.value as THREE.Color).set(theme.primaryHex);
      (slot.shockMat.uniforms.uSecondaryColor.value as THREE.Color).set(theme.secondaryHex);
    } else {
      slot.shockMesh.visible = false;
    }
  }

  return (
    <group name="combat_crater_and_debris">
      {shared.slots.map((slot, idx) => (
        <primitive key={`crater-burst-slot-${idx}`} object={slot.group} />
      ))}
    </group>
  );
};
