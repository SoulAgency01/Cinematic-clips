import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {ActiveScarState} from '../types';
import {getElementTheme} from './ElementalThemes';
import {mulberry32} from '../math/ScratchPool';

export interface BattleScarsProps {
  scars: ActiveScarState[];
  vfxAnimTime: number;
}

const MAX_PERSISTENT_SCARS = 10;
const MAX_RIM_ROCKS = 12;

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

const CRATER_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * WebGL2 / ANGLE-safe procedural cracked crater decal shader.
 * Renders dark recessed blast bowl, jagged radial fissure cracks via Voronoi + angle noise,
 * scorched soot halo, and cooling magma/elemental fracture veins that retain a dramatic
 * persistent glowing ember pulse even after uHeat reaches 0.0 (aftermath f408!).
 * Every non-void helper uses a single exit variable (zero HLSL X4000 warnings).
 */
const CRATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uHeat;
  uniform float uSeed;
  uniform float uLavaGlow;
  uniform float uAgeFade;
  uniform vec3 uCoreColor;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uDarkColor;
  varying vec2 vUv;

  float crHash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 crHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float crNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = crHash21(i);
    float b = crHash21(i + vec2(1.0, 0.0));
    float c = crHash21(i + vec2(0.0, 1.0));
    float d = crHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float crFbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      val += amp * crNoise(p);
      p = rot * p * 2.03 + vec2(13.7, -9.4);
      amp *= 0.5;
    }
    return val;
  }

  vec2 crVoronoiEdge(vec2 x) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float md1 = 8.0;
    float md2 = 8.0;
    float cellId = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = crHash22(n + g);
        vec2 r = g + (0.14 + 0.72 * o) - f;
        float d = dot(r, r);
        if (d < md1) {
          md2 = md1;
          md1 = d;
          cellId = crHash21(n + g + vec2(4.7, 8.3));
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    float edge = sqrt(max(0.0, md2)) - sqrt(max(0.0, md1));
    return vec2(edge, cellId);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float seedShift = uSeed * 19.73;
    vec2 pSeeded = p + vec2(seedShift, -seedShift * 0.63);
    float rRaw = length(p);
    float ang = atan(p.y, p.x + 0.00001);

    // Organic jagged warp so blast silhouette never reads as a sterile circle
    vec2 warp = vec2(crFbm(pSeeded * 2.8), crFbm(pSeeded * 2.8 + vec2(5.1, -3.7))) - 0.5;
    float angNorm = (ang + 3.14159265) / 6.2831853;
    float perimeterNoise = (crFbm(vec2(angNorm * 10.0 + seedShift, 1.3)) - 0.5) * 0.19;
    float r = rRaw + perimeterNoise * smoothstep(0.10, 0.45, rRaw);

    // 1. Dark recessed blast bowl + scorched outer soot halo
    float bowlMask = 1.0 - smoothstep(0.32, 0.56, r);
    float innerPit = 1.0 - smoothstep(0.02, 0.36, r);
    float sootNoise = crFbm(pSeeded * 4.2 + warp * 0.9);
    float sootHalo = (1.0 - smoothstep(0.38, 0.88, r - (sootNoise - 0.5) * 0.22)) * 0.68;

    // 2. Jagged primary radial fissure cracks radiating from impact center
    float spokeCount = 8.0 + floor(crHash21(vec2(uSeed * 31.7, 4.2)) * 4.0);
    float crackWarp = (crFbm(pSeeded * 5.2 + warp * 1.4) - 0.5) * 0.62;
    float angWarped = ang + crackWarp * (0.28 + rRaw * 0.45);
    float spokeCoord = fract((angWarped / 6.2831853 + 0.5) * spokeCount + uSeed * 2.13);
    float spokeDist = abs(spokeCoord - 0.5) * 2.0 * max(0.24, rRaw * 1.55);
    float spokeMask = 1.0 - smoothstep(0.015, 0.068 + 0.03 * (1.0 - rRaw), spokeDist);
    float spokeLengthJitter = 0.52 + crHash21(vec2(floor((angWarped / 6.2831853 + 0.5) * spokeCount + uSeed * 2.13), uSeed * 9.1)) * 0.38;
    float radialFade = (1.0 - smoothstep(spokeLengthJitter * 0.62, spokeLengthJitter, rRaw)) * smoothstep(0.03, 0.14, rRaw);
    float radialCrack = spokeMask * radialFade;

    // 3. Secondary Voronoi shattered stone slab cracks inside and around bowl
    vec2 vorMain = crVoronoiEdge(pSeeded * 4.4 + warp * 0.85);
    vec2 vorFine = crVoronoiEdge(pSeeded * 8.6 - warp * 0.45);
    float vorCrack = (1.0 - smoothstep(0.025, 0.095, vorMain.x)) * (1.0 - smoothstep(0.32, 0.72, r));
    float microCrack = (1.0 - smoothstep(0.012, 0.055, vorFine.x)) * (1.0 - smoothstep(0.25, 0.62, r)) * 0.65;

    float totalCrack = clamp(max(radialCrack * 1.08, max(vorCrack * 0.92, microCrack)), 0.0, 1.0);
    float crackGlowZone = clamp(max(radialCrack * 0.85, vorCrack * 0.8), 0.0, 1.0);

    // 4. Recessed crater lighting relief (faked beveled lip catching directional key light)
    float bowlRim = smoothstep(0.24, 0.42, r) * (1.0 - smoothstep(0.42, 0.58, r));
    vec2 lightDir = normalize(vec2(-0.58, -0.81));
    float rimDot = clamp(dot(p / max(length(p), 0.0001), lightDir), -1.0, 1.0);
    float stoneGrain = crFbm(pSeeded * 11.5);
    vec3 darkStone = vec3(0.045, 0.040, 0.048) + vec3(0.048, 0.043, 0.052) * stoneGrain;
    darkStone *= mix(1.0, 0.28, innerPit);
    darkStone += vec3(0.11, 0.10, 0.12) * bowlRim * max(0.0, rimDot) * 0.85;
    // Deep recessed cracks read pitch dark even once embers cool
    darkStone *= (1.0 - totalCrack * 0.72);

    // 5. Organic cooling thermal glow: white-hot -> molten elemental -> persistent charred ember pulse
    float h = clamp(uHeat, 0.0, 1.0);
    float pulseWave = 0.5 + 0.5 * sin(uTime * 1.95 + uSeed * 6.28318 + rRaw * 4.2);
    float flowNoise = crFbm(pSeeded * 6.8 + vec2(uTime * 0.14, -uTime * 0.11));
    float centerConcentration = 1.0 - smoothstep(0.08, 0.76, rRaw);

    // Keep dramatic faint cooled embers alive deep in fissures even when uHeat == 0.0 (f408!)
    float emberFloor = mix(0.09, 0.34, clamp(uLavaGlow, 0.0, 1.0));
    float residualEmber = emberFloor * (0.58 + 0.42 * pulseWave) * (0.45 + 0.55 * centerConcentration);
    float thermal = max(residualEmber, h * (0.72 + 0.42 * flowNoise));

    // White-hot core when freshly struck -> primary molten -> dark ember edge
    vec3 cooledEmber = mix(uDarkColor, uSecondaryColor, 0.78);
    vec3 moltenColor = mix(cooledEmber, uPrimaryColor, smoothstep(0.12, 0.58, thermal));
    moltenColor = mix(moltenColor, uCoreColor, smoothstep(0.58, 0.98, thermal));

    // Inner pit pools molten heat right after slam
    float pitHeatPool = innerPit * (pow(max(0.0, h), 1.35) * 0.92 + clamp(uLavaGlow, 0.0, 1.0) * 0.12 * (0.65 + 0.35 * pulseWave));
    float crackEmissiveMask = crackGlowZone * (0.38 + 0.62 * flowNoise);
    vec3 veinEmission = moltenColor * (crackEmissiveMask * (0.65 + h * 1.85) + pitHeatPool * 1.35);

    // Slight scorched outer soot edge alpha tapering smoothly to zero
    float outerCut = 1.0 - smoothstep(0.84, 0.98, rRaw);
    float bowlAndSootAlpha = clamp(max(bowlMask * 0.94, max(sootHalo, totalCrack * 0.92)) * outerCut * uAgeFade, 0.0, 0.97);

    vec3 finalCol = mix(darkStone, darkStone * 0.35, sootHalo * (1.0 - bowlMask)) + veinEmission * uAgeFade;
    gl_FragColor = vec4(finalCol, bowlAndSootAlpha);
  }
`;

const BLOOM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uHeat;
  uniform float uSeed;
  uniform float uLavaGlow;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float pulse = 0.78 + 0.22 * sin(uTime * 1.95 + uSeed * 6.28318);
    float h = clamp(uHeat, 0.0, 1.0);
    float residual = mix(0.06, 0.22, clamp(uLavaGlow, 0.0, 1.0)) * pulse;
    float glowAmt = max(residual, h * 0.85);
    float radial = exp(-r * r * 5.2) * (1.0 - smoothstep(0.75, 1.0, r));
    vec3 col = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.15, 0.85, h + (1.0 - r) * 0.25));
    gl_FragColor = vec4(col * glowAmt * radial * 1.15, clamp(glowAmt * radial * 0.65, 0.0, 0.65));
  }
`;

/**
 * Builds one beveled upturned flagstone shard geometry with flat-shaded crisp ridges
 * seated near y = 0 so rim-rock rings look torn straight upward from the arena slabs.
 */
function buildRimRockShardGeo(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    // Flatten slab profile & taper top face slightly like lifted jagged masonry
    const topTaper = vy > 0.0 ? 0.78 : 1.08;
    const flattenY = vy < 0.0 ? 0.34 : 0.62;
    pos.setXYZ(i, vx * 1.24 * topTaper, vy * flattenY, vz * 0.78 * topTaper);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y - 0.06, 0);
  }
  return geo;
}

interface RimRockPlacement {
  x: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  sx: number;
  sy: number;
  sz: number;
  shade: number;
}

function buildRimRocks(seed: number, craterRadius: number): RimRockPlacement[] {
  const rng = mulberry32(seed + 421);
  const count = 8 + Math.floor(rng() * 5); // 8..12 beveled low stone shards
  const placements: RimRockPlacement[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.32;
    const dist = craterRadius * (0.80 + rng() * 0.24);
    const scaleBase = clamp(craterRadius * (0.19 + rng() * 0.14), 0.16, 0.58);
    placements.push({
      x: Math.cos(angle) * dist,
      z: Math.sin(angle) * dist,
      // Face outward along radial normal so tiltX pitches shard up away from pit edge
      rotY: -angle + Math.PI * 0.5 + (rng() - 0.5) * 0.35,
      tiltX: -(0.28 + rng() * 0.36),
      tiltZ: (rng() - 0.5) * 0.22,
      sx: scaleBase * (0.95 + rng() * 0.55),
      sy: scaleBase * (0.48 + rng() * 0.52),
      sz: scaleBase * (0.78 + rng() * 0.44),
      shade: 0.55 + rng() * 0.65,
    });
  }
  return placements;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();
const _colBase = new THREE.Color('#2d272e');
const _colLit = new THREE.Color('#443c44');

interface ScarSlotResources {
  group: THREE.Group;
  decalMesh: THREE.Mesh;
  decalMat: THREE.ShaderMaterial;
  bloomMesh: THREE.Mesh;
  bloomMat: THREE.ShaderMaterial;
  rimMesh: THREE.InstancedMesh;
  rimMat: THREE.MeshStandardMaterial;
  cachedKey: string;
}

/**
 * Persistent Arena Memory System:
 * Keeps every battle crater decal, glowing cooling magma vein network, soft bounce glow,
 * and upturned beveled rim-rock ring rendered for the remainder of the duel.
 */
export const BattleScars: React.FC<BattleScarsProps> = ({scars, vfxAnimTime}) => {
  const shared = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const rimGeo = buildRimRockShardGeo();

    const slots: ScarSlotResources[] = [];
    for (let s = 0; s < MAX_PERSISTENT_SCARS; s++) {
      const group = new THREE.Group();
      group.name = `combat_battle_scar_slot_${s}`;
      group.visible = false;

      const decalMat = new THREE.ShaderMaterial({
        vertexShader: CRATER_VERT,
        fragmentShader: CRATER_FRAG,
        uniforms: {
          uTime: {value: 0},
          uHeat: {value: 0},
          uSeed: {value: s * 0.21},
          uLavaGlow: {value: 1},
          uAgeFade: {value: 1},
          uCoreColor: {value: new THREE.Color('#fff5dc')},
          uPrimaryColor: {value: new THREE.Color('#ff6e24')},
          uSecondaryColor: {value: new THREE.Color('#c82818')},
          uDarkColor: {value: new THREE.Color('#2a0808')},
        },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2 - s,
        polygonOffsetUnits: -2,
      });

      const decalMesh = new THREE.Mesh(planeGeo, decalMat);
      decalMesh.rotation.x = -Math.PI / 2;
      // Staggered cleanly above Wave 2A ReflectiveGround (y = 0) & ShadowMaterial (y = 0.004)
      decalMesh.position.y = 0.019 + s * 0.0005;
      decalMesh.renderOrder = 3;
      decalMesh.frustumCulled = false;

      const bloomMat = new THREE.ShaderMaterial({
        vertexShader: CRATER_VERT,
        fragmentShader: BLOOM_FRAG,
        uniforms: {
          uTime: {value: 0},
          uHeat: {value: 0},
          uSeed: {value: s * 0.21},
          uLavaGlow: {value: 1},
          uPrimaryColor: {value: new THREE.Color('#ff6e24')},
          uSecondaryColor: {value: new THREE.Color('#c82818')},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2 - s,
        polygonOffsetUnits: -3,
      });

      const bloomMesh = new THREE.Mesh(planeGeo, bloomMat);
      bloomMesh.rotation.x = -Math.PI / 2;
      bloomMesh.position.y = 0.0235 + s * 0.0004;
      bloomMesh.renderOrder = 4;
      bloomMesh.frustumCulled = false;

      const rimMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.78,
        metalness: 0.08,
        flatShading: true,
        emissive: new THREE.Color('#ff5518'),
        emissiveIntensity: 0.06,
      });

      const rimMesh = new THREE.InstancedMesh(rimGeo, rimMat, MAX_RIM_ROCKS);
      rimMesh.castShadow = true;
      rimMesh.receiveShadow = true;
      rimMesh.frustumCulled = false;
      rimMesh.renderOrder = 5;

      // Pre-initialize instanceColor upfront so USE_INSTANCING_COLOR compiles once on mount
      _mat4.makeScale(0.0001, 0.0001, 0.0001);
      _col.copy(_colBase);
      for (let i = 0; i < MAX_RIM_ROCKS; i++) {
        rimMesh.setMatrixAt(i, _mat4);
        rimMesh.setColorAt(i, _col);
      }
      rimMesh.instanceMatrix.needsUpdate = true;
      if (rimMesh.instanceColor) rimMesh.instanceColor.needsUpdate = true;

      group.add(decalMesh);
      group.add(bloomMesh);
      group.add(rimMesh);

      slots.push({
        group,
        decalMesh,
        decalMat,
        bloomMesh,
        bloomMat,
        rimMesh,
        rimMat,
        cachedKey: '',
      });
    }

    return {planeGeo, rimGeo, slots};
  }, []);

  useEffect(() => {
    return () => {
      shared.slots.forEach((slot) => {
        slot.decalMat.dispose();
        slot.bloomMat.dispose();
        slot.rimMat.dispose();
        slot.rimMesh.dispose();
      });
      shared.planeGeo.dispose();
      shared.rimGeo.dispose();
    };
  }, [shared]);

  // Preserve stable slot ordering (oldest scars stay in lowest slots so overlapping decals never swap)
  const visibleScars = [...scars]
    .filter((s) => s.ageFrames >= 0)
    .sort((a, b) => a.createdAtFrame - b.createdAtFrame)
    .slice(-MAX_PERSISTENT_SCARS);

  for (let s = 0; s < MAX_PERSISTENT_SCARS; s++) {
    const slot = shared.slots[s];
    const scar = visibleScars[s];

    if (!scar) {
      slot.group.visible = false;
      continue;
    }

    const theme = getElementTheme(scar.element);
    const seed = Number.isFinite(scar.seed) ? scar.seed : hashIdFallback(scar.id);
    const seedNorm = (seed % 997) / 997;
    const craterRadius = clamp(scar.craterRadius || 1.35, 0.5, 4.5);
    const heat = clamp(Number.isFinite(scar.heat) ? scar.heat : 0, 0, 1);
    const lavaFlag = scar.lavaGlow ? 1.0 : 0.0;
    const popIn = clamp(0.45 + (scar.ageFrames / 4.0) * 0.55, 0.45, 1.0);
    const decalSpan = craterRadius * 3.15 * popIn;

    slot.group.visible = true;
    // Always anchor floor craters cleanly on the arena ground plane y = 0
    slot.group.position.set(scar.position[0], 0, scar.position[2]);

    // Update procedural cracked crater decal uniforms
    slot.decalMesh.scale.set(decalSpan, decalSpan, 1);
    const du = slot.decalMat.uniforms;
    du.uTime.value = vfxAnimTime;
    du.uHeat.value = heat;
    du.uSeed.value = seedNorm;
    du.uLavaGlow.value = lavaFlag;
    du.uAgeFade.value = clamp(scar.ageFrames / 2.5 + 0.35, 0.35, 1.0);
    (du.uCoreColor.value as THREE.Color).set(theme.coreHex);
    (du.uPrimaryColor.value as THREE.Color).set(theme.primaryHex);
    (du.uSecondaryColor.value as THREE.Color).set(theme.secondaryHex);
    (du.uDarkColor.value as THREE.Color).set(theme.darkHex);

    // Soft additive ember glow hovering right over crater cracks
    const bloomSpan = craterRadius * 2.75 * popIn;
    slot.bloomMesh.scale.set(bloomSpan, bloomSpan, 1);
    const bu = slot.bloomMat.uniforms;
    bu.uTime.value = vfxAnimTime;
    bu.uHeat.value = heat;
    bu.uSeed.value = seedNorm;
    bu.uLavaGlow.value = lavaFlag;
    (bu.uPrimaryColor.value as THREE.Color).set(theme.primaryHex);
    (bu.uSecondaryColor.value as THREE.Color).set(theme.secondaryHex);

    // Raised sculpted rim-rock ring (rebuild matrices only when scar id/seed/radius changes)
    const cacheKey = `${scar.id}_${seed}_${craterRadius.toFixed(3)}`;
    if (slot.cachedKey !== cacheKey) {
      slot.cachedKey = cacheKey;
      const rocks = buildRimRocks(seed, craterRadius);
      for (let i = 0; i < MAX_RIM_ROCKS; i++) {
        if (i >= rocks.length) {
          _mat4.makeScale(0.0001, 0.0001, 0.0001);
          slot.rimMesh.setMatrixAt(i, _mat4);
          continue;
        }
        const r = rocks[i];
        _pos.set(r.x, -0.015, r.z);
        _euler.set(r.tiltX, r.rotY, r.tiltZ, 'YXZ');
        _quat.setFromEuler(_euler);
        _scale.set(r.sx, r.sy, r.sz);
        _mat4.compose(_pos, _quat, _scale);
        slot.rimMesh.setMatrixAt(i, _mat4);

        _col.copy(_colBase).lerp(_colLit, clamp((r.shade - 0.5) * 1.4, 0, 1));
        slot.rimMesh.setColorAt(i, _col);
      }
      slot.rimMesh.instanceMatrix.needsUpdate = true;
      if (slot.rimMesh.instanceColor) slot.rimMesh.instanceColor.needsUpdate = true;
    }

    // Rim-rocks erupt upward swiftly on slam frames 0..4 and catch cooling ember bounce
    const rimLift = clamp(scar.ageFrames / 4.0, 0.25, 1.0);
    slot.rimMesh.scale.set(1, 0.35 + rimLift * 0.65, 1);
    const emberPulse = 0.72 + 0.28 * Math.sin(vfxAnimTime * 1.95 + seedNorm * Math.PI * 2);
    const rimEmissive = scar.lavaGlow
      ? 0.055 * emberPulse + heat * 0.52
      : 0.02 * emberPulse + heat * 0.26;
    slot.rimMat.emissive.set(theme.secondaryHex).lerp(_col.set(theme.primaryHex), clamp(heat, 0, 1));
    slot.rimMat.emissiveIntensity = rimEmissive;
  }

  return (
    <group name="combat_battle_scars">
      {shared.slots.map((slot, idx) => (
        <primitive key={`battle-scar-slot-${idx}`} object={slot.group} />
      ))}
    </group>
  );
};
