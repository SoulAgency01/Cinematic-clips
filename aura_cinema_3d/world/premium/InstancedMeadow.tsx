import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {
  BiomePremiumMeadowSpec,
  createSeededRng,
  resolveQualityPreset,
  WorldFrameState,
} from '../types';
import {MoodConfig} from '../MoodRig';
import {
  createFoliageTexture,
  createGrassTuftGeometry,
  createWildflowerSpireGeometry,
} from './AlphaCutFoliage';
import {SSS_FOLIAGE_FRAG, SSS_FOLIAGE_VERT} from './shaders/subsurfaceFoliageShader';

/**
 * Layers 3, 4 & 6: GPU-Instanced swaying meadow grass, backlit lupines/daisies,
 * riverside reeds, mossy boulders, and alpha-cut pine/blossom/willow forest trees.
 * Strictly respects combatClearRadius, clearCorridorHalfX, and waterExclude.
 */
export const InstancedMeadow: React.FC<{
  spec: BiomePremiumMeadowSpec;
  combatClearRadius: number;
  seed: number;
  mood: MoodConfig;
  sunDir: [number, number, number];
  frameState: WorldFrameState;
}> = ({spec, combatClearRadius, seed, mood, sunDir, frameState}) => {
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const reedRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownARef = useRef<THREE.InstancedMesh>(null);
  const crownBRef = useRef<THREE.InstancedMesh>(null);

  const preset = resolveQualityPreset(frameState.quality);
  const densityScale = preset.maxScatterMultiplier < 1 ? 0.72 : 1.0;

  const isExcluded = (x: number, z: number, pad = 0.0): boolean => {
    if (Math.hypot(x, z) < combatClearRadius + pad) return true;
    if (
      spec.clearCorridorHalfX !== undefined &&
      Math.abs(x) < spec.clearCorridorHalfX + pad
    ) {
      const zMin = spec.clearZRange?.[0] ?? -14;
      const zMax = spec.clearZRange?.[1] ?? 10;
      if (z >= zMin && z <= zMax) return true;
    }
    if (spec.waterExclude) {
      const [wx, , wz] = spec.waterExclude.center;
      const [wsx, wsz] = spec.waterExclude.size;
      if (Math.abs(x - wx) < wsx * 0.5 + pad && Math.abs(z - wz) < wsz * 0.5 + pad) {
        return true;
      }
    }
    return false;
  };

  const assets = useMemo(() => {
    const rng = createSeededRng(seed + 907);
    const grassCount = Math.max(80, Math.round(spec.grassCount * densityScale));
    const flowerCount = Math.max(24, Math.round(spec.flowerCount * densityScale));
    const reedCount = Math.max(0, Math.round(spec.reedCount * densityScale));
    const rockCount = Math.max(8, Math.round(spec.rockCount * densityScale));
    const treeCount = Math.max(6, Math.round(spec.treeCount * densityScale));

    const grassGeo = createGrassTuftGeometry();
    const flowerGeo = createWildflowerSpireGeometry();
    const reedGeo = createGrassTuftGeometry();
    const rockGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 1.0, 7);
    trunkGeo.translate(0, 0.5, 0);
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    cardGeo.translate(0, 0.5, 0);

    const pineTex = createFoliageTexture('pine', seed + 17);
    const blossomTex = createFoliageTexture('blossom', seed + 29);

    const makeSssMat = (opts: {
      map: THREE.Texture | null;
      base: string;
      tip: string;
      windAmp: number;
      windFreq: number;
      translucency: number;
      alphaTest?: number;
    }) =>
      new THREE.ShaderMaterial({
        vertexShader: SSS_FOLIAGE_VERT,
        fragmentShader: SSS_FOLIAGE_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: {value: 0},
          uWindAmp: {value: opts.windAmp},
          uWindFreq: {value: opts.windFreq},
          uMap: {value: opts.map},
          uHasMap: {value: opts.map ? 1.0 : 0.0},
          uAlphaTest: {value: opts.alphaTest ?? 0.42},
          uBaseColor: {value: new THREE.Color(opts.base)},
          uTipColor: {value: new THREE.Color(opts.tip)},
          uSunColor: {value: new THREE.Color(mood.keyColor)},
          uSunDir: {value: new THREE.Vector3(...sunDir).normalize()},
          uSkyFillColor: {value: new THREE.Color(mood.hemiSky)},
          uTranslucency: {value: opts.translucency},
          uAmbientBoost: {value: 1.0},
          uHazeColor: {value: new THREE.Color('#b8d4ee')},
          uHazeStrength: {value: 0.22},
        },
      });

    const grassMat = makeSssMat({
      map: null,
      base: spec.grassBaseHex,
      tip: spec.grassTipHex,
      windAmp: 0.14,
      windFreq: 2.1,
      translucency: 0.85,
    });
    const flowerMat = makeSssMat({
      map: null,
      base: '#4e7d3c',
      tip: '#ffffff',
      windAmp: 0.16,
      windFreq: 2.3,
      translucency: 1.05,
    });
    const reedMat = makeSssMat({
      map: null,
      base: '#3b5c34',
      tip: '#9cb56e',
      windAmp: 0.22,
      windFreq: 1.8,
      translucency: 0.72,
    });
    const pineMat = makeSssMat({
      map: pineTex,
      base: '#c9e0c4',
      tip: '#e6f5de',
      windAmp: 0.18,
      windFreq: 1.4,
      translucency: 0.55,
      alphaTest: 0.42,
    });
    const blossomMat = makeSssMat({
      map: blossomTex,
      base: '#f0dce4',
      tip: '#fff4f7',
      windAmp: 0.22,
      windFreq: 1.7,
      translucency: 0.92,
      alphaTest: 0.40,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#5f635e',
      roughness: 0.88,
      metalness: 0.04,
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#4a3529',
      roughness: 0.92,
    });

    // Deterministic transforms generated once per biome
    const grassMatrices: THREE.Matrix4[] = [];
    const grassColors: THREE.Color[] = [];
    const flowerMatrices: THREE.Matrix4[] = [];
    const flowerColors: THREE.Color[] = [];
    const reedMatrices: THREE.Matrix4[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const rockColors: THREE.Color[] = [];
    const trunkMatrices: THREE.Matrix4[] = [];
    const pineCardMatrices: THREE.Matrix4[] = [];
    const blossomCardMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    // Grass tufts (concentrated in lush foreground/midground bands outside paths/water)
    let attempts = 0;
    while (grassMatrices.length < grassCount && attempts < grassCount * 5) {
      attempts++;
      const r = 2.6 + Math.pow(rng(), 0.78) * 18.5;
      const ang = rng() * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (isExcluded(x, z, 0.25)) continue;
      const sc = 0.78 + rng() * 0.95;
      dummy.position.set(x, -0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
      dummy.scale.set(sc, sc * (0.85 + rng() * 0.65), sc);
      dummy.updateMatrix();
      grassMatrices.push(dummy.matrix.clone());
      tmpCol.setRGB(0.84 + rng() * 0.28, 0.88 + rng() * 0.24, 0.78 + rng() * 0.25);
      grassColors.push(tmpCol.clone());
    }

    // Backlit wildflowers (lupines / daisies) tucked naturally in tufts
    attempts = 0;
    while (flowerMatrices.length < flowerCount && attempts < flowerCount * 6) {
      attempts++;
      const r = 2.9 + Math.pow(rng(), 0.75) * 14.5;
      const ang = rng() * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (isExcluded(x, z, 0.35)) continue;
      const sc = 0.82 + rng() * 0.85;
      dummy.position.set(x, -0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.2, rng() * Math.PI * 2, (rng() - 0.5) * 0.2);
      dummy.scale.set(sc, sc * (0.9 + rng() * 0.55), sc);
      dummy.updateMatrix();
      flowerMatrices.push(dummy.matrix.clone());
      const palette = spec.flowerHexes.length > 0 ? spec.flowerHexes : ['#9e7cf5', '#fff2a8', '#ffffff'];
      tmpCol.set(palette[Math.floor(rng() * palette.length)]);
      flowerColors.push(tmpCol.clone());
    }

    // Tall riverside reeds framing water bank edges cleanly
    if (reedCount > 0 && spec.waterExclude) {
      const [wx, , wz] = spec.waterExclude.center;
      const [wsx, wsz] = spec.waterExclude.size;
      for (let i = 0; i < reedCount; i++) {
        const edge = i % 2 === 0 ? 1 : -1;
        const x = wx + (rng() - 0.5) * (wsx * 0.96);
        const z = wz + edge * (wsz * 0.48 + (rng() - 0.3) * 0.9);
        const sc = 1.4 + rng() * 1.1;
        dummy.position.set(x, -0.04, z);
        dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
        dummy.scale.set(sc * 0.8, sc * 1.45, sc * 0.8);
        dummy.updateMatrix();
        reedMatrices.push(dummy.matrix.clone());
      }
    }

    // Mossy riverbank stones
    attempts = 0;
    while (rockMatrices.length < rockCount && attempts < rockCount * 5) {
      attempts++;
      const r = 3.2 + rng() * 16.0;
      const ang = rng() * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (isExcluded(x, z, 0.35)) continue;
      const sx = 0.65 + rng() * 1.45;
      const sy = 0.42 + rng() * 0.78;
      const sz = 0.65 + rng() * 1.35;
      dummy.position.set(x, sy * 0.18, z);
      dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());
      const grey = 0.72 + rng() * 0.34;
      tmpCol.setRGB(grey * 0.92, grey * 0.98, grey * 0.88);
      rockColors.push(tmpCol.clone());
    }

    // Distant & midground alpha-cut trees (3 crossed angled sprig cards per tree, ZERO blob spheres!)
    attempts = 0;
    let treesPlaced = 0;
    while (treesPlaced < treeCount && attempts < treeCount * 6) {
      attempts++;
      const r = 8.4 + rng() * 17.5;
      const ang = rng() * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      // Keep direct camera sightline along +Z open
      if (z > 6.5 && Math.abs(x) < 4.5) continue;
      if (isExcluded(x, z, 1.8)) continue;

      const isBlossom =
        spec.treeStyle === 'blossom' ||
        (spec.treeStyle === 'mixed' && rng() > 0.72);
      const h = isBlossom ? 4.4 + rng() * 2.2 : 6.2 + rng() * 4.8;
      const trunkH = h * (isBlossom ? 0.56 : 0.36);

      dummy.position.set(x, -0.1, z);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(h * 0.12, trunkH, h * 0.12);
      dummy.updateMatrix();
      trunkMatrices.push(dummy.matrix.clone());

      // Crossed vertical foliage planes fanning outward for rich 360-degree silhouette
      const cardW = isBlossom ? h * 0.92 : h * 0.68;
      const cardH = isBlossom ? h * 0.82 : h * 0.94;
      const cardBaseY = trunkH * (isBlossom ? 0.62 : 0.24);
      const baseYaw = rng() * Math.PI;
      for (let c = 0; c < 3; c++) {
        dummy.position.set(x, cardBaseY, z);
        dummy.rotation.set((rng() - 0.5) * 0.12, baseYaw + (c / 3) * Math.PI, (rng() - 0.5) * 0.12);
        dummy.scale.set(cardW, cardH, 1);
        dummy.updateMatrix();
        if (isBlossom) {
          blossomCardMatrices.push(dummy.matrix.clone());
        } else {
          pineCardMatrices.push(dummy.matrix.clone());
        }
      }
      treesPlaced++;
    }

    return {
      grassGeo,
      flowerGeo,
      reedGeo,
      rockGeo,
      trunkGeo,
      cardGeo,
      pineTex,
      blossomTex,
      grassMat,
      flowerMat,
      reedMat,
      pineMat,
      blossomMat,
      rockMat,
      trunkMat,
      grassMatrices,
      grassColors,
      flowerMatrices,
      flowerColors,
      reedMatrices,
      rockMatrices,
      rockColors,
      trunkMatrices,
      pineCardMatrices,
      blossomCardMatrices,
    };
    // Rebuild static scatter matrices only when biome scatter parameters/seed/quality change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    seed,
    densityScale,
    combatClearRadius,
    spec.grassCount,
    spec.flowerCount,
    spec.reedCount,
    spec.rockCount,
    spec.treeCount,
    spec.treeStyle,
    spec.grassBaseHex,
    spec.grassTipHex,
  ]);

  useEffect(() => {
    const apply = (
      mesh: THREE.InstancedMesh | null,
      mats: THREE.Matrix4[],
      cols?: THREE.Color[],
    ) => {
      if (!mesh) return;
      for (let i = 0; i < mats.length; i++) {
        mesh.setMatrixAt(i, mats[i]);
        if (cols && cols[i]) mesh.setColorAt(i, cols[i]);
      }
      mesh.count = mats.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };

    apply(grassRef.current, assets.grassMatrices, assets.grassColors);
    apply(flowerRef.current, assets.flowerMatrices, assets.flowerColors);
    apply(reedRef.current, assets.reedMatrices);
    apply(rockRef.current, assets.rockMatrices, assets.rockColors);
    apply(trunkRef.current, assets.trunkMatrices);
    apply(crownARef.current, assets.pineCardMatrices);
    apply(crownBRef.current, assets.blossomCardMatrices);
  }, [assets]);

  useEffect(() => {
    return () => {
      assets.grassGeo.dispose();
      assets.flowerGeo.dispose();
      assets.reedGeo.dispose();
      assets.rockGeo.dispose();
      assets.trunkGeo.dispose();
      assets.cardGeo.dispose();
      assets.pineTex.dispose();
      assets.blossomTex.dispose();
      assets.grassMat.dispose();
      assets.flowerMat.dispose();
      assets.reedMat.dispose();
      assets.pineMat.dispose();
      assets.blossomMat.dispose();
      assets.rockMat.dispose();
      assets.trunkMat.dispose();
    };
  }, [assets]);

  // Synchronous per-frame deterministic wind + sun/SSS uniform updates
  const isBright = mood.mood === 'morning_sunlight' || mood.mood === 'afternoon_breeze';
  const sssMats = [
    assets.grassMat,
    assets.flowerMat,
    assets.reedMat,
    assets.pineMat,
    assets.blossomMat,
  ];
  for (const m of sssMats) {
    const u = m.uniforms;
    u.uTime.value = frameState.time;
    (u.uSunColor.value as THREE.Color).set(mood.keyColor);
    (u.uSunDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    (u.uSkyFillColor.value as THREE.Color).set(mood.hemiSky);
    u.uAmbientBoost.value = isBright ? 1.15 : 0.72;
    (u.uHazeColor.value as THREE.Color).set(isBright ? '#b8d4ee' : mood.skyHorizon);
    u.uHazeStrength.value = isBright ? 0.22 : 0.34;
  }

  return (
    <group name="premium_instanced_meadow">
      {assets.grassMatrices.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[assets.grassGeo, assets.grassMat, assets.grassMatrices.length]}
          frustumCulled={false}
          receiveShadow
        />
      )}
      {assets.flowerMatrices.length > 0 && (
        <instancedMesh
          ref={flowerRef}
          args={[assets.flowerGeo, assets.flowerMat, assets.flowerMatrices.length]}
          frustumCulled={false}
        />
      )}
      {assets.reedMatrices.length > 0 && (
        <instancedMesh
          ref={reedRef}
          args={[assets.reedGeo, assets.reedMat, assets.reedMatrices.length]}
          frustumCulled={false}
        />
      )}
      {assets.rockMatrices.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[assets.rockGeo, assets.rockMat, assets.rockMatrices.length]}
          castShadow
          receiveShadow
        />
      )}
      {assets.trunkMatrices.length > 0 && (
        <instancedMesh
          ref={trunkRef}
          args={[assets.trunkGeo, assets.trunkMat, assets.trunkMatrices.length]}
          castShadow
          receiveShadow
        />
      )}
      {assets.pineCardMatrices.length > 0 && (
        <instancedMesh
          ref={crownARef}
          args={[assets.cardGeo, assets.pineMat, assets.pineCardMatrices.length]}
          frustumCulled={false}
        />
      )}
      {assets.blossomCardMatrices.length > 0 && (
        <instancedMesh
          ref={crownBRef}
          args={[assets.cardGeo, assets.blossomMat, assets.blossomCardMatrices.length]}
          frustumCulled={false}
        />
      )}
    </group>
  );
};
