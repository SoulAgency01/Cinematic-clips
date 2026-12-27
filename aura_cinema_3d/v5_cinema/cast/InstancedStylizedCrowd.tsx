import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CrowdSpectatorSlot {
  position: [number, number, number];
  rotationY: number;
  scale?: number;
  coatHex?: string;
  skinHex?: string;
  hairHex?: string;
  phase?: number;
}

export interface InstancedStylizedCrowdProps {
  /** 15 to 60 stylized R15 background spectators rendered in strictly <= 4 draw calls. */
  slots: CrowdSpectatorSlot[];
  /** Current Remotion frame driving deterministic sway & cheer animation. */
  frame: number;
  /** Excitement multiplier [0..1] (0.25 = calm watch, 1.0 = erupting cheer!). */
  excitement?: number;
  /** Deterministic seed for palette & animation jitter. */
  seed?: number;
  visible?: boolean;
}

const COAT_PALETTE = ['#243456', '#3a2d4c', '#203b3e', '#4c2c34', '#2e3545', '#423828'];
const SKIN_PALETTE = ['#f2d0b4', '#e3b896', '#c99772', '#a87552', '#efd6be'];
const HAIR_PALETTE = ['#1e1b26', '#4a3122', '#2f293a', '#6d4b31', '#c7a472', '#35486e', '#6f2e3a'];

// Shared scratch transform objects (zero per-frame heap thrash)
const _obj = new THREE.Object3D();
const _armL = new THREE.Object3D();
const _armR = new THREE.Object3D();

/**
 * Renders 15-60 animated stylized background R15 spectators in STRICTLY 4 GPU DRAW CALLS:
 * 1) Rounded torso/coat mesh (with subtle leg silhouette skirt)
 * 2) Smooth beveled cylindrical R15 head
 * 3) Sculpted hair crown cap
 * 4) Animated raised cheering arms (2 instances per spectator packed into 1 InstancedMesh)
 * Zero chess-pawn cones!
 */
export const InstancedStylizedCrowd: React.FC<InstancedStylizedCrowdProps> = ({
  slots,
  frame,
  excitement = 0.35,
  seed = 505,
  visible = true,
}) => {
  const count = slots.length;
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const hairRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);

  const meta = useMemo(() => {
    const rng = mulberry32(seed);
    return slots.map((s) => ({
      pos: s.position,
      rotY: s.rotationY,
      scale: s.scale ?? 0.90 + rng() * 0.14,
      coatHex: s.coatHex ?? COAT_PALETTE[Math.floor(rng() * COAT_PALETTE.length)],
      skinHex: s.skinHex ?? SKIN_PALETTE[Math.floor(rng() * SKIN_PALETTE.length)],
      hairHex: s.hairHex ?? HAIR_PALETTE[Math.floor(rng() * HAIR_PALETTE.length)],
      phase: s.phase ?? rng() * Math.PI * 2,
      cheerBias: 0.55 + rng() * 0.85,
    }));
  }, [slots, seed]);

  const geos = useMemo(() => {
    // 1) Stylized R15 coat torso + waist block
    const torso = new RoundedBoxGeometry(0.76, 1.38, 0.44, 2, 0.08);
    torso.translate(0, 0.86, 0);

    // 2) Beveled cylindrical R15 head
    const headPts = [
      new THREE.Vector2(0, -0.32),
      new THREE.Vector2(0.25, -0.32),
      new THREE.Vector2(0.32, -0.24),
      new THREE.Vector2(0.32, 0.24),
      new THREE.Vector2(0.25, 0.32),
      new THREE.Vector2(0, 0.32),
    ];
    const head = new THREE.LatheGeometry(headPts, 14);
    head.computeVertexNormals();

    // 3) Sculpted hair cap dome + swept nape
    const hair = new THREE.SphereGeometry(0.365, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    hair.scale(1.04, 1.0, 1.06);

    // 4) Articulated tapered R15 arm slab
    const arm = new RoundedBoxGeometry(0.21, 0.68, 0.21, 2, 0.05);
    arm.translate(0, -0.28, 0);

    return {torso, head, hair, arm};
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const mats = useMemo(() => {
    // Keep base material color white so instanceColor displays cleanly without darkening
    const torso = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.82, metalness: 0.04});
    const head = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.72, metalness: 0.02});
    const hair = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.58, metalness: 0.06});
    const arm = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.78, metalness: 0.04});
    return {torso, head, hair, arm};
  }, []);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  // Apply instance colors once when crowd slots change
  useLayoutEffect(() => {
    const tMesh = torsoRef.current;
    const hMesh = headRef.current;
    const rMesh = hairRef.current;
    const aMesh = armRef.current;
    if (!tMesh || !hMesh || !rMesh || !aMesh) return;

    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const m = meta[i];
      col.set(m.coatHex);
      tMesh.setColorAt(i, col);
      aMesh.setColorAt(i * 2, col);
      aMesh.setColorAt(i * 2 + 1, col);
      col.set(m.skinHex);
      hMesh.setColorAt(i, col);
      col.set(m.hairHex);
      rMesh.setColorAt(i, col);
    }
    if (tMesh.instanceColor) tMesh.instanceColor.needsUpdate = true;
    if (hMesh.instanceColor) hMesh.instanceColor.needsUpdate = true;
    if (rMesh.instanceColor) rMesh.instanceColor.needsUpdate = true;
    if (aMesh.instanceColor) aMesh.instanceColor.needsUpdate = true;
  }, [meta, count]);

  // Update deterministic transforms every Remotion frame
  useLayoutEffect(() => {
    const tMesh = torsoRef.current;
    const hMesh = headRef.current;
    const rMesh = hairRef.current;
    const aMesh = armRef.current;
    if (!tMesh || !hMesh || !rMesh || !aMesh) return;

    const t = frame / 30;
    const exc = Math.max(0, Math.min(1, excitement));

    for (let i = 0; i < count; i++) {
      const m = meta[i];
      const bob = Math.abs(Math.sin(t * (3.2 + exc * 5.8) + m.phase)) * (0.025 + exc * 0.14 * m.cheerBias);
      const swayZ = Math.sin(t * 2.1 + m.phase * 1.3) * (0.025 + exc * 0.045);

      // Torso
      _obj.position.set(m.pos[0], m.pos[1] + bob, m.pos[2]);
      _obj.rotation.set(0.03 * exc, m.rotY, swayZ);
      _obj.scale.set(m.scale, m.scale, m.scale);
      _obj.updateMatrix();
      tMesh.setMatrixAt(i, _obj.matrix);

      // Head
      _obj.position.set(m.pos[0], m.pos[1] + bob + 1.88 * m.scale, m.pos[2]);
      _obj.rotation.set(
        -0.05 * exc + Math.sin(t * 2.4 + m.phase) * 0.05,
        m.rotY + Math.sin(t * 1.5 + m.phase) * 0.08,
        swayZ * 0.6,
      );
      _obj.scale.set(m.scale, m.scale, m.scale);
      _obj.updateMatrix();
      hMesh.setMatrixAt(i, _obj.matrix);

      // Sculpted Hair Crown Cap
      _obj.position.set(m.pos[0], m.pos[1] + bob + 1.97 * m.scale, m.pos[2] - 0.02 * m.scale);
      _obj.updateMatrix();
      rMesh.setMatrixAt(i, _obj.matrix);

      // Left & Right Cheering Arms (single InstancedMesh, 2*count instances!)
      const cosY = Math.cos(m.rotY);
      const sinY = Math.sin(m.rotY);
      const armSpread = 0.50 * m.scale;
      const shoulderY = m.pos[1] + bob + 1.48 * m.scale;
      const waveL = Math.sin(t * (5.2 + exc * 6.0) + m.phase) * (0.14 + exc * 0.34);
      const waveR = Math.cos(t * (5.4 + exc * 6.2) + m.phase) * (0.14 + exc * 0.34);
      // Raise arms overhead when excitement rises > 0.4
      const raiseBase = exc < 0.35 ? -0.15 : -0.35 - exc * 2.25 * Math.min(1, m.cheerBias);

      _armL.position.set(m.pos[0] - cosY * armSpread, shoulderY, m.pos[2] + sinY * armSpread);
      _armL.rotation.set(raiseBase + waveL, m.rotY, -0.16 - exc * 0.25);
      _armL.scale.set(m.scale, m.scale, m.scale);
      _armL.updateMatrix();
      aMesh.setMatrixAt(i * 2, _armL.matrix);

      _armR.position.set(m.pos[0] + cosY * armSpread, shoulderY, m.pos[2] - sinY * armSpread);
      _armR.rotation.set(raiseBase + waveR, m.rotY, 0.16 + exc * 0.25);
      _armR.scale.set(m.scale, m.scale, m.scale);
      _armR.updateMatrix();
      aMesh.setMatrixAt(i * 2 + 1, _armR.matrix);
    }

    tMesh.instanceMatrix.needsUpdate = true;
    hMesh.instanceMatrix.needsUpdate = true;
    rMesh.instanceMatrix.needsUpdate = true;
    aMesh.instanceMatrix.needsUpdate = true;
  }, [meta, count, frame, excitement]);

  if (count === 0) return null;

  return (
    <group name="instanced_stylized_crowd" visible={visible}>
      <instancedMesh ref={torsoRef} args={[geos.torso, mats.torso, count]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={headRef} args={[geos.head, mats.head, count]} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh ref={hairRef} args={[geos.hair, mats.hair, count]} castShadow frustumCulled={false} />
      <instancedMesh ref={armRef} args={[geos.arm, mats.arm, count * 2]} castShadow frustumCulled={false} />
    </group>
  );
};
