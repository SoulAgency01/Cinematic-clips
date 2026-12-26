import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {
  WeatherKind,
  WorldFrameState,
  createSeededRng,
  resolveQualityPreset,
} from './types';

interface ParticleSeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  driftX: number;
  driftZ: number;
  phase: number;
  scale: number;
  tone: number;
}

const BASE_COUNTS: Record<Exclude<WeatherKind, 'none'>, number> = {
  rain_streaks: 240,
  ash_embers: 130,
  arcane_motes: 100,
  golden_dust: 80,
  storm_sparks: 90,
  blossom_petals: 95,
  warm_fireflies: 72,
};

const WEATHER_SEEDS: Record<Exclude<WeatherKind, 'none'>, number> = {
  rain_streaks: 4109,
  ash_embers: 7213,
  arcane_motes: 5519,
  golden_dust: 8831,
  storm_sparks: 9371,
  blossom_petals: 6427,
  warm_fireflies: 7919,
};

function wrap(val: number, min: number, max: number): number {
  const span = max - min;
  return ((((val - min) % span) + span) % span) + min;
}

/**
 * Deterministic single-draw-call InstancedMesh weather particles.
 * Zero useFrame delta clocks — 100% reproducible under Remotion frame scrubbing.
 */
export const WeatherParticles: React.FC<{
  weather: WeatherKind;
  frameState: WorldFrameState;
  colorHex?: string;
}> = ({weather, frameState, colorHex}) => {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const quality = resolveQualityPreset(frameState.quality);

  const count = useMemo(() => {
    if (weather === 'none') return 0;
    return Math.max(12, Math.round(BASE_COUNTS[weather] * quality.weatherDensity));
  }, [weather, quality.weatherDensity]);

  const seeds = useMemo<ParticleSeed[]>(() => {
    if (weather === 'none' || count === 0) return [];
    const rng = createSeededRng(WEATHER_SEEDS[weather]);
    return Array.from({length: count}, () => {
      // Polar disk distribution keeps streaks lush around mid-ground arches & streetlights
      const radius =
        weather === 'rain_streaks' || weather === 'storm_sparks'
          ? 2.2 + Math.sqrt(rng()) * 13.8
          : 1.4 + Math.sqrt(rng()) * 11.2;
      const theta = rng() * Math.PI * 2;
      return {
        x: Math.cos(theta) * radius,
        y: rng() * 11.5,
        z: Math.sin(theta) * radius - 0.8,
        speed: 0.72 + rng() * 0.65,
        driftX: (rng() - 0.5) * 2.0,
        driftZ: (rng() - 0.5) * 2.0,
        phase: rng() * Math.PI * 2,
        scale: 0.65 + rng() * 0.85,
        tone: rng(),
      };
    });
  }, [weather, count]);

  const {geometry, material} = useMemo(() => {
    let geo: THREE.BufferGeometry;
    let mat: THREE.MeshBasicMaterial;

    switch (weather) {
      case 'rain_streaks':
        // Slender 3-sided prism visible from every yaw angle with minimal triangles
        geo = new THREE.CylinderGeometry(0.0035, 0.0085, 0.76, 3, 1);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      case 'ash_embers':
        geo = new THREE.SphereGeometry(0.030, 8, 6);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      case 'arcane_motes':
        geo = new THREE.SphereGeometry(0.034, 8, 6);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      case 'golden_dust':
        geo = new THREE.SphereGeometry(0.024, 8, 6);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      case 'blossom_petals':
        geo = new THREE.PlaneGeometry(0.068, 0.042);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: true,
        });
        break;
      case 'warm_fireflies':
        geo = new THREE.SphereGeometry(0.032, 8, 6);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      case 'storm_sparks':
        geo = new THREE.CylinderGeometry(0.005, 0.011, 0.36, 3, 1);
        mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffffff'),
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        break;
      default:
        geo = new THREE.BufferGeometry();
        mat = new THREE.MeshBasicMaterial();
        break;
    }

    return {geometry: geo, material: mat};
  }, [weather]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Pre-allocate scratch math object to avoid per-frame GC allocations
  const scratch = useMemo(
    () => ({
      dummy: new THREE.Object3D(),
      color: new THREE.Color(),
      altA: new THREE.Color(),
      altB: new THREE.Color(),
    }),
    [],
  );

  // Assign deterministic per-instance colors before first WebGL draw
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || weather === 'none') return;

    const customCol = colorHex ? new THREE.Color(colorHex) : null;

    seeds.forEach((s, i) => {
      if (weather === 'rain_streaks') {
        scratch.altA.set('#9fd2ff');
        scratch.altB.set('#e8f4ff');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.48);
      } else if (weather === 'ash_embers') {
        scratch.altA.set('#ff3d1a');
        scratch.altB.set('#ffb444');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.38);
      } else if (weather === 'arcane_motes') {
        // Classic dual-tone cyan & gold arcane energy specks
        scratch.color.set(s.tone < 0.56 ? '#5bc0ff' : '#ffd24a');
        if (customCol) scratch.color.lerp(customCol, 0.25);
      } else if (weather === 'golden_dust') {
        scratch.altA.set('#ffcf78');
        scratch.altB.set('#fff1c9');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.4);
      } else if (weather === 'blossom_petals') {
        scratch.altA.set('#ffd2de');
        scratch.altB.set('#fff4f7');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.35);
      } else if (weather === 'warm_fireflies') {
        scratch.altA.set('#ffbe4a');
        scratch.altB.set('#ffe985');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.3);
      } else {
        // storm_sparks
        scratch.altA.set('#5bc0ff');
        scratch.altB.set('#eef9ff');
        scratch.color.copy(scratch.altA).lerp(scratch.altB, s.tone * s.tone);
        if (customCol) scratch.color.lerp(customCol, 0.35);
      }
      mesh.setColorAt(i, scratch.color);
    });

    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [weather, seeds, colorHex, scratch]);

  // Update deterministic instance transforms before WebGL draw (frame-0 safe)
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || weather === 'none') return;

    const t = frameState.time;
    const bass = Math.max(0, Math.min(1, frameState.subBass));
    const lightning = Math.max(0, Math.min(1, frameState.lightningFlash));
    const dummy = scratch.dummy;

    if (weather === 'rain_streaks') {
      const slant = 0.19; // ~11 deg wind angle
      material.opacity = Math.min(0.68, 0.32 + lightning * 0.24 + bass * 0.06);

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const fallSpeed = 12.2 * s.speed;
        const y = wrap(s.y - t * fallSpeed, -0.4, 11.8);
        const x = wrap(s.x - t * fallSpeed * Math.sin(slant), -14.5, 14.5);
        dummy.position.set(x, y, s.z);
        dummy.rotation.set(0.05, 0, -slant);
        dummy.scale.set(0.85 + s.tone * 0.3, s.scale * (0.9 + bass * 0.2), 0.85);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else if (weather === 'ash_embers') {
      material.opacity = Math.min(1.0, 0.78 + bass * 0.22);

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const riseSpeed = 1.15 * s.speed;
        const y = wrap(s.y + t * riseSpeed, 0.2, 10.5);
        const x = s.x + Math.sin(t * 0.9 + s.phase) * 0.85 + Math.cos(t * 0.43 + s.phase * 2.1) * 0.45;
        const z = s.z + Math.cos(t * 0.72 + s.phase) * 0.72;
        const pulse = 0.75 + 0.35 * Math.sin(t * 4.2 + s.phase) + bass * 0.55;
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * 1.8 + s.phase, t * 2.4 + s.phase, t * 1.1);
        const sz = s.scale * pulse;
        dummy.scale.set(sz * 1.25, sz * 0.65, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else if (weather === 'arcane_motes') {
      material.opacity = Math.min(0.95, 0.66 + bass * 0.24);

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const y = wrap(s.y + t * 0.34 * s.speed + Math.sin(t * 1.1 + s.phase) * 0.32, 0.35, 9.2);
        const x = s.x + Math.sin(t * 0.55 + s.phase) * 0.95;
        const z = s.z + Math.cos(t * 0.48 + s.phase * 1.3) * 0.95;
        const pulse = 0.7 + 0.38 * Math.sin(t * 2.8 + s.phase) + bass * 0.48;
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * 0.9 + s.phase, t * 1.2, 0);
        dummy.scale.setScalar(s.scale * pulse);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else if (weather === 'golden_dust') {
      material.opacity = 0.46 + bass * 0.14;

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const y = wrap(s.y - t * 0.16 * s.speed + Math.sin(t * 0.6 + s.phase) * 0.25, 0.3, 8.8);
        const x = s.x + Math.sin(t * 0.32 + s.phase) * 1.1;
        const z = s.z + Math.cos(t * 0.28 + s.phase) * 0.85;
        const twinkle = 0.45 + 0.55 * Math.sin(t * 2.2 + s.phase * 1.7);
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * 0.4 + s.phase, t * 0.5, 0);
        dummy.scale.setScalar(s.scale * twinkle);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else if (weather === 'blossom_petals') {
      material.opacity = 0.85;

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const y = wrap(s.y - t * 0.52 * s.speed, 0.15, 7.6);
        const x = wrap(s.x + t * 0.65 * s.speed + Math.sin(t * 1.4 + s.phase) * 0.65, -13.0, 13.0);
        const z = s.z + Math.cos(t * 1.1 + s.phase * 1.3) * 0.65;
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * 1.9 + s.phase, t * 1.4 + s.phase * 0.7, Math.sin(t * 2.2 + s.phase) * 0.9);
        dummy.scale.setScalar(0.85 + s.scale * 0.55);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else if (weather === 'warm_fireflies') {
      material.opacity = 0.76 + bass * 0.16;

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const y = wrap(s.y * 0.48 + 0.4 + Math.sin(t * 0.9 + s.phase) * 0.45, 0.35, 5.2);
        const x = s.x + Math.sin(t * 0.55 + s.phase) * 1.15;
        const z = s.z + Math.cos(t * 0.48 + s.phase * 1.2) * 1.05;
        const blink = 0.22 + 0.95 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.6 + s.phase * 2.3), 2.0);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(s.scale * blink);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    } else {
      // storm_sparks: crisp wind-whipped electric sparks
      const windAngle = 0.95;
      material.opacity = Math.min(1.0, 0.72 + lightning * 0.28 + bass * 0.18);

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const sp = 7.4 * s.speed;
        const x = wrap(s.x - t * sp * Math.sin(windAngle), -15.0, 15.0);
        const y = wrap(
          s.y - t * sp * Math.cos(windAngle) * 0.45 + Math.sin(t * 5.0 + s.phase) * 0.22,
          0.3,
          10.8,
        );
        const z = s.z + Math.cos(t * 2.4 + s.phase) * 0.35;
        const flicker = Math.sin(t * 14.0 + s.phase * 3.1) > -0.2 ? 1.0 : 0.25;
        const streakLen = s.scale * (0.9 + lightning * 0.75 + bass * 0.4) * flicker;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0.15 * s.driftZ, 0, -1.24);
        dummy.scale.set(0.95, streakLen, 0.95);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
    }

    mesh.instanceMatrix.needsUpdate = true;
  }, [weather, seeds, frameState.time, frameState.subBass, frameState.lightningFlash, material, scratch]);

  if (weather === 'none' || count === 0) return null;

  return (
    <instancedMesh
      key={`${weather}-${count}`}
      ref={meshRef}
      args={[geometry, material, count]}
      frustumCulled={false}
      renderOrder={5}
    />
  );
};
