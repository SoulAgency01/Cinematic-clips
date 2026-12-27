import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {makeStoneTargetTexture} from '../shared/proceduralTextures';
import {clamp01, dkdMulberry32} from '../timeline';

/* ==================== 1. STONE TARGET 10-LAYER ==================== */
export interface StoneTarget10LayerProps {
  visible?: boolean;
  tSec: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  erased?: number;
}

export const StoneTarget10Layer: React.FC<StoneTarget10LayerProps> = ({
  visible = true,
  tSec,
  position = [0, 0, -9],
  rotation = [0, 0, 0],
  scale = 1,
  erased = 0,
}) => {
  const eVal = clamp01(erased);

  const assets = useMemo(() => {
    const faceTex = makeStoneTargetTexture();
    const slabGeo = new RoundedBoxGeometry(4.8, 5.4, 1.15, 3, 0.16);
    const ringGeos = Array.from({length: 10}, (_, i) => {
      const radius = 2.85 + i * 0.34;
      const tube = i % 2 === 0 ? 0.055 : 0.042;
      return new THREE.TorusGeometry(radius, tube, 10, 48);
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#344c44',
      roughness: 0.78,
      metalness: 0.12,
    });
    const trimGoldMat = new THREE.MeshStandardMaterial({
      color: '#e6bc4a',
      roughness: 0.25,
      metalness: 0.85,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.42,
      metalness: 0.22,
    });
    const cyanRingMat = new THREE.MeshStandardMaterial({
      color: '#80f5ff',
      emissive: '#22d9f5',
      emissiveIntensity: 1.45,
      transparent: true,
      opacity: 0.88,
      roughness: 0.18,
    });
    const goldRingMat = new THREE.MeshStandardMaterial({
      color: '#ffe88a',
      emissive: '#f5b822',
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.88,
      roughness: 0.18,
    });
    const voidFlashMat = new THREE.MeshBasicMaterial({
      color: '#d9b8ff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });

    return {
      faceTex,
      slabGeo,
      ringGeos,
      stoneMat,
      trimGoldMat,
      faceMat,
      cyanRingMat,
      goldRingMat,
      voidFlashMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.faceTex.dispose();
      assets.slabGeo.dispose();
      assets.ringGeos.forEach((g) => g.dispose());
      assets.stoneMat.dispose();
      assets.trimGoldMat.dispose();
      assets.faceMat.dispose();
      assets.cyanRingMat.dispose();
      assets.goldRingMat.dispose();
      assets.voidFlashMat.dispose();
    };
  }, [assets]);

  // Smooth fade & shrink as erased -> 1
  const slabScale = Math.max(0.001, 1 - Math.pow(eVal, 1.35));
  const ringOpacity = clamp01((1 - eVal * 1.45)) * 0.88;
  assets.cyanRingMat.opacity = ringOpacity;
  assets.goldRingMat.opacity = ringOpacity;
  assets.cyanRingMat.emissiveIntensity = 1.25 + Math.sin(tSec * 3.1) * 0.35;
  assets.goldRingMat.emissiveIntensity = 1.15 + Math.cos(tSec * 2.7) * 0.3;

  const flashAlpha = eVal > 0.02 && eVal < 0.92 ? Math.sin(eVal * Math.PI) * 0.85 : 0;
  assets.voidFlashMat.opacity = flashAlpha;

  return (
    <group
      visible={visible && eVal < 0.995}
      position={position}
      rotation={rotation}
      scale={scale}
      name="prop_stone_target_10layer"
    >
      {/* House-Sized Stone Monolith Slab */}
      <group scale={[slabScale, slabScale, slabScale]}>
        {/* Pedestal Base */}
        <mesh position={[0, 0.36, 0]} material={assets.stoneMat} castShadow receiveShadow>
          <boxGeometry args={[6.2, 0.72, 2.25]} />
        </mesh>
        <mesh position={[0, 0.76, 0]} material={assets.trimGoldMat}>
          <boxGeometry args={[5.9, 0.14, 1.95]} />
        </mesh>

        {/* Emerald Granite Slab */}
        <mesh geometry={assets.slabGeo} material={assets.stoneMat} position={[0, 3.45, 0]} castShadow receiveShadow />

        {/* Front & Back Sun Target Emblem Faces */}
        <mesh position={[0, 3.45, 0.595]} material={assets.faceMat}>
          <planeGeometry args={[4.15, 4.15]} />
        </mesh>
        <mesh position={[0, 3.45, -0.595]} rotation={[0, Math.PI, 0]} material={assets.faceMat}>
          <planeGeometry args={[4.15, 4.15]} />
        </mesh>

        {/* Flanking Pilasters & Gold Crest */}
        {([-2.55, 2.55] as const).map((x) => (
          <mesh key={x} position={[x, 3.45, 0]} material={assets.trimGoldMat} castShadow>
            <boxGeometry args={[0.38, 5.65, 1.38]} />
          </mesh>
        ))}
        <mesh position={[0, 6.28, 0]} material={assets.trimGoldMat} castShadow>
          <boxGeometry args={[5.45, 0.38, 1.45]} />
        </mesh>
        <mesh position={[0, 6.86, 0]} material={assets.goldRingMat}>
          <octahedronGeometry args={[0.52, 0]} />
        </mesh>
      </group>

      {/* 10 SPINNING GLOWING CONCENTRIC CYAN-GOLD RUNIC BARRIER RINGS */}
      <group position={[0, 3.45, 0.35]}>
        {assets.ringGeos.map((geo, i) => {
          const speed = (i % 2 === 0 ? 1 : -1) * (0.45 + i * 0.12);
          const tiltX = Math.sin(tSec * 0.55 + i * 0.7) * 0.24 + (i % 3 - 1) * 0.14;
          const tiltY = Math.cos(tSec * 0.42 + i * 0.9) * 0.28;
          const expand = 1.0 + eVal * (0.35 + i * 0.08);
          return (
            <group
              key={i}
              rotation={[tiltX, tiltY, tSec * speed + i * 0.6]}
              scale={[expand, expand, expand]}
            >
              <mesh geometry={geo} material={i % 2 === 0 ? assets.cyanRingMat : assets.goldRingMat} />
              {/* 4 Runic Bead Nodes on Each Ring */}
              {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((a) => {
                const rad = 2.85 + i * 0.34;
                return (
                  <mesh
                    key={a}
                    position={[Math.cos(a) * rad, Math.sin(a) * rad, 0]}
                    material={i % 2 === 0 ? assets.goldRingMat : assets.cyanRingMat}
                  >
                    <octahedronGeometry args={[0.14, 0]} />
                  </mesh>
                );
              })}
            </group>
          );
        })}
      </group>

      {/* Erasure Rim Flash Ring */}
      {flashAlpha > 0.01 && (
        <mesh position={[0, 3.45, 0.4]} material={assets.voidFlashMat}>
          <ringGeometry args={[2.2 + eVal * 3.8, 2.7 + eVal * 4.4, 36]} />
        </mesh>
      )}
    </group>
  );
};

/* ==================== 2. THROWING ROCK ==================== */
export interface ThrowingRockProps {
  visible?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

export const ThrowingRock: React.FC<ThrowingRockProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {geo, mat} = useMemo(() => {
    const g = new THREE.DodecahedronGeometry(0.14, 1);
    const rng = dkdMulberry32(9301);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const f = 0.86 + rng() * 0.28;
      pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.84, pos.getZ(i) * f);
    }
    g.computeVertexNormals();
    return {
      geo: g,
      mat: new THREE.MeshStandardMaterial({color: '#807d76', roughness: 0.9, metalness: 0.04}),
    };
  }, []);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_throwing_rock">
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
    </group>
  );
};

/* ==================== 3. SOUP BOWL CRATER ==================== */
export interface SoupBowlCraterProps {
  visible?: boolean;
  tSec: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

export const SoupBowlCrater: React.FC<SoupBowlCraterProps> = ({
  visible = true,
  tSec,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {craterGeo, craterMat, clods, emberMat} = useMemo(() => {
    // Raised rim & hollow interior cleanly ABOVE ground plane (y=0.02..0.15) so it never gets buried
    const pts = [
      new THREE.Vector2(0.0, 0.026),
      new THREE.Vector2(0.22, 0.032),
      new THREE.Vector2(0.32, 0.095),
      new THREE.Vector2(0.42, 0.155),
      new THREE.Vector2(0.55, 0.055),
      new THREE.Vector2(0.68, 0.018),
    ];
    const cg = new THREE.LatheGeometry(pts, 24);
    const rng = dkdMulberry32(9404);
    const cs: Array<{x: number; z: number; r: number}> = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rng() * 0.4;
      const d = 0.42 + rng() * 0.18;
      cs.push({x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.04 + rng() * 0.04});
    }
    return {
      craterGeo: cg,
      craterMat: new THREE.MeshStandardMaterial({
        color: '#1b1719',
        roughness: 0.96,
        side: THREE.DoubleSide,
      }),
      clods: cs,
      emberMat: new THREE.MeshBasicMaterial({color: '#ff6a22', transparent: true, opacity: 0.65}),
    };
  }, []);

  useEffect(() => {
    return () => {
      craterGeo.dispose();
      craterMat.dispose();
      emberMat.dispose();
    };
  }, [craterGeo, craterMat, emberMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_soup_bowl_crater">
      {/* Comical Tiny Scorched Crater Dish */}
      <mesh geometry={craterGeo} material={craterMat} receiveShadow castShadow />
      {/* Tiny Faintly Cooling Ember Ring inside */}
      <mesh position={[0, 0.036, 0]} rotation={[-Math.PI / 2, 0, 0]} material={emberMat}>
        <ringGeometry args={[0.06, 0.14, 18]} />
      </mesh>
      {/* Scattered Sooty Dirt Clods */}
      {clods.map((cl, i) => (
        <mesh key={i} position={[cl.x, 0.06 + cl.r * 0.7, cl.z]} material={craterMat}>
          <dodecahedronGeometry args={[cl.r, 0]} />
        </mesh>
      ))}
      {/* Gentle Rising Steam Wisps */}
      {[0, 1, 2, 3, 4].map((i) => {
        const cycle = (tSec * 0.55 + i * 0.2) % 1;
        const y = 0.08 + cycle * 1.15;
        const r = 0.09 + cycle * 0.22;
        const swayX = Math.sin(tSec * 1.8 + i * 1.5) * (0.04 + cycle * 0.08);
        const swayZ = Math.cos(tSec * 1.4 + i * 1.1) * (0.03 + cycle * 0.06);
        const opacity = Math.sin(cycle * Math.PI) * 0.42;
        return (
          <mesh key={i} position={[swayX, y, swayZ]}>
            <sphereGeometry args={[r, 10, 8]} />
            <meshBasicMaterial color="#e8eaee" transparent opacity={opacity} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};
