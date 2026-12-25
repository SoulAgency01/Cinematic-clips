import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveClashState} from '../types';
import {clamp01, getElementTheme, hashString, mulberry32} from './ElementalThemes';

const MAX_CLASH_POOL = 4;
const SPARKS_PER_CLASH = 28;
const GRAVITY = 8.4;
const DRAG = 2.6;

const CLASH_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLASH_RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float radius = 0.14 + uProgress * 0.78;
    float width = 0.085 * (1.0 - uProgress * 0.55);
    float ring = exp(-pow(max(0.0, (r - radius) / max(width, 0.015)), 2.0) * 3.8);
    float hot = exp(-pow(max(0.0, (r - radius) / max(width * 0.42, 0.01)), 2.0) * 4.5);
    vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), clamp(hot * 0.85, 0.0, 1.0));
    float alpha = clamp(ring * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col * 1.4, alpha);
  }
`;

function buildStarRayGeo(len: number, halfW: number): THREE.BufferGeometry {
  const pos = new Float32Array([
    0, -halfW, 0,
    len * 0.5, 0, 0,
    0, halfW, 0,
    -len * 0.5, 0, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

interface SparkSeed {
  vx: number;
  vy: number;
  vz: number;
  lifeSec: number;
  thickness: number;
  lengthMul: number;
  colorPick: number;
}

interface ClashSlot {
  sparksMat: THREE.MeshBasicMaterial;
  ringMat: THREE.ShaderMaterial;
  flareMat: THREE.MeshBasicMaterial;
  coreFlashMat: THREE.MeshBasicMaterial;
}

const _zAxis = new THREE.Vector3(0, 0, 1);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _normalVec = new THREE.Vector3();
const _tangentA = new THREE.Vector3();
const _tangentB = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _posVec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scaleVec = new THREE.Vector3();
const _matrix = new THREE.Matrix4();
const _color = new THREE.Color();
const _ringQuat = new THREE.Quaternion();

function buildSparkSeeds(seed: number): SparkSeed[] {
  const rng = mulberry32(seed);
  const out: SparkSeed[] = [];
  for (let i = 0; i < SPARKS_PER_CLASH; i++) {
    // Biased radial spray around normal hemisphere + glancing side jets
    const phi = rng() * Math.PI * 2;
    const isGlancing = i % 5 === 0;
    const coneAngle = isGlancing ? Math.PI * (0.42 + rng() * 0.25) : Math.acos(1 - rng() * 0.82);
    const speed = (isGlancing ? 6.5 : 4.2) + rng() * 7.8;

    const sinC = Math.sin(coneAngle);
    out.push({
      vx: sinC * Math.cos(phi) * speed,
      vy: sinC * Math.sin(phi) * speed,
      vz: Math.cos(coneAngle) * speed,
      lifeSec: 0.34 + rng() * 0.36,
      thickness: 0.72 + rng() * 0.85,
      lengthMul: 0.75 + rng() * 1.15,
      colorPick: rng(),
    });
  }
  return out;
}

const ClashBurstSlot: React.FC<{
  clash: ActiveClashState | undefined;
  slot: ClashSlot;
  sparkGeo: THREE.BufferGeometry;
  ringGeo: THREE.BufferGeometry;
  starRayGeo: THREE.BufferGeometry;
  coreGeo: THREE.BufferGeometry;
  fps: number;
  vfxAnimTime: number;
}> = ({clash, slot, sparkGeo, ringGeo, starRayGeo, coreGeo, fps, vfxAnimTime}) => {
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);

  const visible = !!clash && clash.ageFrames >= 0 && clash.ageFrames <= Math.round(fps * 0.72);
  const tSec = clash ? Math.max(0, clash.ageFrames) / Math.max(1, fps) : 0;
  const normAge = clash ? clamp01(tSec / 0.68) : 1;

  // Deterministic spark trajectories updated synchronously before paint via useLayoutEffect
  useLayoutEffect(() => {
    const mesh = sparkMeshRef.current;
    if (!mesh || !clash || !visible) return;
    const primaryTheme = getElementTheme(clash.element);
    const secondaryTheme = getElementTheme(clash.secondaryElement ?? clash.element);
    const seeds = buildSparkSeeds(hashString(clash.id) ^ 0x51a7b3);

    _normalVec.set(clash.normal[0], clash.normal[1], clash.normal[2]);
    if (_normalVec.lengthSq() < 1e-5) _normalVec.set(0, 0.35, 1);
    _normalVec.normalize();
    const refAxis = Math.abs(_normalVec.y) > 0.9 ? _zAxis : _upAxis;
    _tangentA.crossVectors(refAxis, _normalVec).normalize();
    _tangentB.crossVectors(_normalVec, _tangentA).normalize();
    const intensityScale = clash.kind === 'parry_clash' ? 1.24 : clash.kind === 'blocked' ? 0.88 : 1.04;

    for (let i = 0; i < SPARKS_PER_CLASH; i++) {
      const s = seeds[i];
      const sparkLifeP = clamp01(tSec / s.lifeSec);
      if (sparkLifeP >= 1) {
        _scaleVec.set(0, 0, 0);
        _matrix.compose(_posVec.set(0, 0, 0), _quat.identity(), _scaleVec);
        mesh.setMatrixAt(i, _matrix);
        continue;
      }
      const v0x = _tangentA.x * s.vx + _tangentB.x * s.vy + _normalVec.x * s.vz;
      const v0y = _tangentA.y * s.vx + _tangentB.y * s.vy + _normalVec.y * s.vz;
      const v0z = _tangentA.z * s.vx + _tangentB.z * s.vy + _normalVec.z * s.vz;
      const dragExp = Math.exp(-DRAG * tSec);
      const dispFactor = (1 - dragExp) / DRAG;
      _posVec.set(
        v0x * dispFactor,
        v0y * dispFactor - 0.5 * GRAVITY * tSec * tSec,
        v0z * dispFactor,
      );
      _velDir.set(v0x * dragExp, v0y * dragExp - GRAVITY * tSec, v0z * dragExp);
      const speed = _velDir.length();
      if (speed > 1e-4) _velDir.divideScalar(speed);
      else _velDir.copy(_normalVec);
      _quat.setFromUnitVectors(_zAxis, _velDir);
      const fade = Math.pow(Math.max(0, 1 - sparkLifeP), 0.72);
      const streakLen = Math.max(0.08, (0.065 + speed * 0.052) * s.lengthMul * intensityScale * fade);
      const thick = 0.022 * s.thickness * (0.45 + 0.55 * fade);
      _scaleVec.set(thick, thick, streakLen);
      _matrix.compose(_posVec, _quat, _scaleVec);
      mesh.setMatrixAt(i, _matrix);

      if (s.colorPick < 0.36 || sparkLifeP < 0.16) {
        _color.set(primaryTheme.coreHex);
      } else if (s.colorPick < 0.74 || clash.kind !== 'parry_clash') {
        _color.set(primaryTheme.primaryHex);
      } else {
        _color.set(secondaryTheme.primaryHex);
      }
      _color.multiplyScalar(0.55 + fade * 1.15);
      mesh.setColorAt(i, _color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [clash, visible, tSec]);

  const theme = getElementTheme(clash?.element);
  const flareLife = clash ? clamp01(1 - tSec / 0.28) : 0;
  const ringLife = clash ? clamp01(tSec / 0.36) : 1;
  const kindMul = clash?.kind === 'parry_clash' ? 1.32 : clash?.kind === 'blocked' ? 0.92 : 1.08;
  const intensity = clash?.intensity ?? 0;
  const flareScale = (0.35 + Math.pow(flareLife, 0.55) * 1.35) * kindMul * intensity;
  const coreScale = (0.18 + Math.pow(flareLife, 1.4) * 0.55) * kindMul;

  _normalVec.set(clash?.normal[0] ?? 0, clash?.normal[1] ?? 0.35, clash?.normal[2] ?? 1);
  if (_normalVec.lengthSq() < 1e-5) _normalVec.set(0, 0.35, 1);
  _normalVec.normalize();
  _ringQuat.setFromUnitVectors(_zAxis, _normalVec);

  slot.ringMat.uniforms.uProgress.value = ringLife;
  slot.ringMat.uniforms.uOpacity.value = clamp01((1 - ringLife) * 0.95 * intensity);
  slot.ringMat.uniforms.uColor.value.set(theme.primaryHex);
  slot.flareMat.color.set(theme.coreHex);
  slot.flareMat.opacity = clamp01(flareLife * 0.98 * intensity);
  slot.coreFlashMat.color.set(theme.coreHex);
  slot.coreFlashMat.opacity = clamp01(Math.pow(flareLife, 1.5) * 0.92 * intensity);
  slot.sparksMat.opacity = clamp01((1 - normAge * 0.85) * 0.98);

  const subtleSpin = (clash?.kind === 'parry_clash' ? 0.35 : 0.15) + vfxAnimTime * 0.4;

  return (
    <group visible={visible} position={clash?.point ?? [0, 0, 0]}>
      {/* 28 velocity-stretched glowing spark needles */}
      <instancedMesh
        ref={sparkMeshRef}
        args={[sparkGeo, slot.sparksMat, SPARKS_PER_CLASH]}
        frustumCulled={false}
        renderOrder={15}
      />

      {/* Crisp metallic contact cross-flare star-burst */}
      <group visible={flareLife > 0.02} quaternion={_ringQuat} rotation={[0, 0, subtleSpin]} renderOrder={16}>
        <mesh
          geometry={starRayGeo}
          material={slot.flareMat}
          scale={[flareScale * 1.45, flareScale, 1]}
          frustumCulled={false}
        />
        <mesh
          geometry={starRayGeo}
          material={slot.flareMat}
          rotation={[0, 0, Math.PI * 0.5]}
          scale={[flareScale * 1.18, flareScale * 0.88, 1]}
          frustumCulled={false}
        />
        <mesh
          geometry={starRayGeo}
          material={slot.flareMat}
          rotation={[0, 0, Math.PI * 0.25]}
          scale={[flareScale * 0.72, flareScale * 0.58, 1]}
          frustumCulled={false}
        />
        <mesh
          geometry={starRayGeo}
          material={slot.flareMat}
          rotation={[0, 0, -Math.PI * 0.25]}
          scale={[flareScale * 0.72, flareScale * 0.58, 1]}
          frustumCulled={false}
        />
      </group>

      {/* Incandescent core flash */}
      <mesh
        visible={flareLife > 0.04}
        geometry={coreGeo}
        material={slot.coreFlashMat}
        scale={[coreScale, coreScale, coreScale]}
        renderOrder={15}
        frustumCulled={false}
      />

      {/* Expanding thin shock ring aligned to clash.normal */}
      <mesh
        visible={ringLife < 0.99}
        geometry={ringGeo}
        material={slot.ringMat}
        quaternion={_ringQuat}
        scale={[1.85 * kindMul, 1.85 * kindMul, 1]}
        renderOrder={14}
        frustumCulled={false}
      />
    </group>
  );
};

/**
 * Pooled clash impact hit-flash, velocity-stretched directional needle sparks,
 * metallic cross-flare star-burst, and expanding thin shock ring.
 */
export const HitFlashAndSparks: React.FC<{
  clashes: ActiveClashState[];
  vfxAnimTime: number;
  rawFrame: number;
  fps: number;
}> = ({clashes, vfxAnimTime, rawFrame, fps}) => {
  const sharedGeos = useMemo(
    () => ({
      sparkGeo: new THREE.BoxGeometry(1, 1, 1),
      ringGeo: new THREE.PlaneGeometry(1.6, 1.6),
      starRayGeo: buildStarRayGeo(1.15, 0.068),
      coreGeo: new THREE.SphereGeometry(0.45, 14, 12),
    }),
    [],
  );

  const slots = useMemo<ClashSlot[]>(
    () =>
      Array.from({length: MAX_CLASH_POOL}, () => ({
        sparksMat: new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        ringMat: new THREE.ShaderMaterial({
          vertexShader: CLASH_RING_VERT,
          fragmentShader: CLASH_RING_FRAG,
          uniforms: {
            uProgress: {value: 0},
            uOpacity: {value: 0},
            uColor: {value: new THREE.Color('#3bd6ff')},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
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
        coreFlashMat: new THREE.MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      })),
    [],
  );

  useEffect(() => {
    return () => {
      sharedGeos.sparkGeo.dispose();
      sharedGeos.ringGeo.dispose();
      sharedGeos.starRayGeo.dispose();
      sharedGeos.coreGeo.dispose();
      for (const s of slots) {
        s.sparksMat.dispose();
        s.ringMat.dispose();
        s.flareMat.dispose();
        s.coreFlashMat.dispose();
      }
    };
  }, [sharedGeos, slots]);

  // Prioritize newest active clashes cleanly in the 4-slot pool
  const activeSlice = clashes
    .filter((c) => c.ageFrames >= 0 && rawFrame >= c.startFrame)
    .slice(-MAX_CLASH_POOL);

  return (
    <group name="hit_flash_and_sparks_pool">
      {slots.map((slot, i) => (
        <ClashBurstSlot
          key={i}
          clash={activeSlice[i]}
          slot={slot}
          sparkGeo={sharedGeos.sparkGeo}
          ringGeo={sharedGeos.ringGeo}
          starRayGeo={sharedGeos.starRayGeo}
          coreGeo={sharedGeos.coreGeo}
          fps={fps}
          vfxAnimTime={vfxAnimTime}
        />
      ))}
    </group>
  );
};
