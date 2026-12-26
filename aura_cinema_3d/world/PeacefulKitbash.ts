import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {WorldFrameState} from './types';
import {getWeatheringMaterial} from './WeatheringMaterial';
import {createFoliageTexture} from './premium/AlphaCutFoliage';

const el = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type: string | React.ComponentType<any>,
  props?: Record<string, unknown> | null,
  ...children: React.ReactNode[]
): React.ReactElement =>
  React.createElement(type as unknown as React.ElementType, props, ...children);

export const MarketAwningStructure: React.FC<{
  width: number;
  depth: number;
  accentHex: string;
  trimHex: string;
  variant: number;
}> = ({width, depth, accentHex, trimHex, variant}) => {
  const stripeA = useMemo(() => new THREE.Color(variant % 2 === 0 ? accentHex : '#3a6f8c'), [accentHex, variant]);
  const stripeB = useMemo(() => new THREE.Color('#f7efd8'), []);
  const woodMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: trimHex, roughness: 0.72, grimeHeight: 0.85, grimeStrength: 0.25}),
    [trimHex],
  );
  useEffect(() => () => woodMat.dispose(), [woodMat]);

  const stripeCount = Math.max(4, Math.round(width / 0.42));
  const stripeW = width / stripeCount;

  const boxGeo = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.04), []);
  useEffect(() => () => boxGeo.dispose(), [boxGeo]);

  return el(
    'group',
    null,
    el(
      'group',
      {position: [0, 2.62, depth * 0.45], rotation: [0.34, 0, 0]},
      Array.from({length: stripeCount}, (_, idx) => {
        const sx = -width * 0.5 + stripeW * (idx + 0.5);
        return el(
          'mesh',
          {
            key: idx,
            position: [sx, 0, 0],
            scale: [stripeW * 0.96, 0.06, depth],
            geometry: boxGeo,
            castShadow: true,
            receiveShadow: true,
          },
          el('meshStandardMaterial', {
            color: idx % 2 === 0 ? stripeA : stripeB,
            emissive: idx % 2 === 0 ? stripeA : stripeB,
            emissiveIntensity: 0.14,
            roughness: 0.82,
          }),
        );
      }),
      el(
        'mesh',
        {
          position: [0, -0.09, depth * 0.49],
          rotation: [-0.28, 0, 0],
          scale: [width * 1.01, 0.18, 0.04],
          geometry: boxGeo,
          castShadow: true,
        },
        el('meshStandardMaterial', {color: stripeA, roughness: 0.86}),
      ),
    ),
    [-width * 0.42, width * 0.42].map((px, idx) =>
      el('mesh', {
        key: `strut_${idx}`,
        position: [px, 2.38, depth * 0.25],
        rotation: [-0.65, 0, 0],
        scale: [0.09, 0.85, 0.09],
        geometry: boxGeo,
        material: woodMat,
        castShadow: true,
      }),
    ),
    el('mesh', {
      position: [0, 0.42, depth * 0.22],
      scale: [width * 0.86, 0.84, 0.54],
      geometry: boxGeo,
      material: woodMat,
      castShadow: true,
      receiveShadow: true,
    }),
  );
};

export const StoneBridgeStructure: React.FC<{
  width: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
  glowHex: string;
  frameState: WorldFrameState;
}> = ({width, depth, stoneHex, trimHex, glowHex, frameState}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.78, grimeHeight: 0.9, grimeStrength: 0.35}),
    [stoneHex],
  );
  const trimMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: trimHex, roughness: 0.74, grimeHeight: 0.8, grimeStrength: 0.28}),
    [trimHex],
  );
  const railGeo = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.045), []);
  useEffect(() => () => {
    stoneMat.dispose();
    trimMat.dispose();
    railGeo.dispose();
  }, [stoneMat, trimMat, railGeo]);

  const deckSpan = Math.max(4.5, width);
  const segCount = 7;

  return el(
    'group',
    null,
    // Stone masonry piers grounding the bridge cleanly into the planar mirror creek below
    [-deckSpan * 0.36, deckSpan * 0.36].map((px, pi) =>
      el('mesh', {
        key: `pier_${pi}`,
        position: [px, 0.18, 0],
        scale: [0.68, 0.72, depth * 1.06],
        geometry: railGeo,
        material: stoneMat,
        castShadow: true,
        receiveShadow: true,
      }),
    ),
    Array.from({length: segCount}, (_, idx) => {
      const u = (idx / (segCount - 1)) * 2 - 1;
      const archY = Math.cos(u * Math.PI * 0.5) * 0.76 + 0.22;
      const pitchZ = Math.sin(u * Math.PI * 0.5) * -0.22;
      const segW = (deckSpan / segCount) * 1.24;
      return el(
        'group',
        {key: idx, position: [u * deckSpan * 0.5, archY, 0], rotation: [0, 0, pitchZ]},
        el('mesh', {
          position: [0, 0, 0],
          scale: [segW, 0.28, depth],
          geometry: railGeo,
          material: stoneMat,
          castShadow: true,
          receiveShadow: true,
        }),
        [-depth * 0.45, depth * 0.45].map((rz, bi) =>
          el('mesh', {
            key: `rail_${bi}`,
            position: [0, 0.46, rz],
            scale: [segW * 0.96, 0.64, 0.18],
            geometry: railGeo,
            material: trimMat,
            castShadow: true,
          }),
        ),
      );
    }),
    [
      [-deckSpan * 0.52, -depth * 0.45],
      [deckSpan * 0.52, -depth * 0.45],
      [-deckSpan * 0.52, depth * 0.45],
      [deckSpan * 0.52, depth * 0.45],
    ].map(([px, pz], idx) =>
      el(
        'group',
        {key: `post_${idx}`, position: [px, 0.55, pz]},
        el('mesh', {
          scale: [0.42, 1.15, 0.42],
          geometry: railGeo,
          material: trimMat,
          castShadow: true,
        }),
        el(
          'mesh',
          {position: [0, 0.72, 0]},
          el('boxGeometry', {args: [0.22, 0.24, 0.22]}),
          el('meshStandardMaterial', {
            color: '#fff6de',
            emissive: glowHex,
            emissiveIntensity: 1.55,
            roughness: 0.2,
          }),
        ),
      ),
    ),
  );
};

export const WillowTreeStructure: React.FC<{
  height: number;
  width: number;
  trunkHex: string;
  foliageHex: string;
  frameState: WorldFrameState;
  seed: number;
}> = ({height, width, trunkHex, foliageHex, frameState, seed}) => {
  const barkMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: trunkHex, roughness: 0.88, grimeHeight: 1.1, grimeStrength: 0.35}),
    [trunkHex],
  );
  const isBlossom = foliageHex.toLowerCase().includes('f2b') || foliageHex.toLowerCase().includes('f4a') || foliageHex.toLowerCase().includes('ffa');
  const frondTex = useMemo(
    () => createFoliageTexture(isBlossom ? 'blossom' : 'willow', Math.round(seed * 100) + 77),
    [isBlossom, seed],
  );
  const foliageCol = useMemo(() => new THREE.Color(foliageHex), [foliageHex]);
  const tintCol = useMemo(
    () => new THREE.Color('#ffffff').lerp(foliageCol, isBlossom ? 0.35 : 0.28),
    [foliageCol, isBlossom],
  );

  useEffect(() => () => {
    barkMat.dispose();
    frondTex.dispose();
  }, [barkMat, frondTex]);

  const sway = Math.sin(frameState.time * 1.25 + seed) * 0.045;
  const frondSway = Math.cos(frameState.time * 1.7 + seed * 1.4) * 0.065;

  // Sculpted gnarled branching trunk + secondary limbs (ZERO green blob spheres!)
  const branchAngles: Array<[number, number, number, number, number]> = [
    [-width * 0.32, height * 0.56, 0.14, 0.52, 0.15],
    [width * 0.34, height * 0.58, -0.10, -0.48, -0.12],
    [0.06, height * 0.62, width * 0.24, 0.18, 0.44],
    [-0.08, height * 0.60, -width * 0.26, -0.12, -0.46],
  ];

  // Crossed alpha-cut leaf frond / blossom sprig cards fanning in 360°
  const cardRings: Array<[number, number, number, number, number, number]> = [
    [0, height * 0.72, 0, 0, 0, width * 1.65],
    [0, height * 0.72, 0, Math.PI / 3, 0.12, width * 1.6],
    [0, height * 0.72, 0, (2 * Math.PI) / 3, -0.1, width * 1.6],
    [-width * 0.52, height * 0.58, width * 0.22, 0.4, 0.18, width * 1.25],
    [width * 0.54, height * 0.58, -width * 0.18, -0.4, -0.18, width * 1.25],
    [0.14, height * 0.62, width * 0.50, 1.35, 0.15, width * 1.22],
    [-0.14, height * 0.60, -width * 0.48, -1.35, -0.14, width * 1.22],
  ];

  return el(
    'group',
    null,
    el(
      'mesh',
      {
        position: [0, height * 0.34, 0],
        rotation: [0.05, 0, 0.08],
        material: barkMat,
        castShadow: true,
        receiveShadow: true,
      },
      el('cylinderGeometry', {args: [width * 0.09, width * 0.18, height * 0.72, 10]}),
    ),
    branchAngles.map(([bx, by, bz, rz, rx], bi) =>
      el(
        'mesh',
        {
          key: `limb_${bi}`,
          position: [bx * 0.55, by, bz * 0.55],
          rotation: [rx, bi * 0.6, rz],
          material: barkMat,
          castShadow: true,
        },
        el('cylinderGeometry', {args: [width * 0.032, width * 0.072, height * 0.38, 7]}),
      ),
    ),
    el(
      'group',
      {rotation: [sway * 0.35, 0, sway]},
      cardRings.map(([cx, cy, cz, ry, rz, cw], idx) =>
        el(
          'mesh',
          {
            key: `card_${idx}`,
            position: [cx, cy, cz],
            rotation: [frondSway * (idx % 2 === 0 ? 0.5 : -0.4), ry, rz + frondSway * 0.5],
          },
          el('planeGeometry', {args: [cw, height * (isBlossom ? 0.54 : 0.66)]}),
          el('meshStandardMaterial', {
            map: frondTex,
            color: tintCol,
            alphaTest: 0.40,
            side: THREE.DoubleSide,
            roughness: 0.78,
            emissive: isBlossom ? '#ffd4df' : '#557d3e',
            emissiveIntensity: isBlossom ? 0.22 : 0.12,
          }),
        ),
      ),
    ),
  );
};

export const CourtyardBenchStructure: React.FC<{trimHex: string}> = ({trimHex}) => {
  const woodMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: trimHex, roughness: 0.74, grimeHeight: 0.45, grimeStrength: 0.22}),
    [trimHex],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#282c36', roughness: 0.45, metalness: 0.35}),
    [],
  );
  const boxGeo = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.03), []);
  useEffect(() => () => {
    woodMat.dispose();
    ironMat.dispose();
    boxGeo.dispose();
  }, [woodMat, ironMat, boxGeo]);

  return el(
    'group',
    null,
    el('mesh', {position: [0, 0.44, 0], scale: [1.85, 0.08, 0.56], geometry: boxGeo, material: woodMat, castShadow: true, receiveShadow: true}),
    el('mesh', {position: [0, 0.78, -0.24], rotation: [-0.18, 0, 0], scale: [1.85, 0.38, 0.07], geometry: boxGeo, material: woodMat, castShadow: true}),
    [-0.78, 0.78].map((lx, idx) =>
      el(
        'group',
        {key: idx, position: [lx, 0, 0]},
        el('mesh', {position: [0, 0.22, 0.18], scale: [0.08, 0.44, 0.08], geometry: boxGeo, material: ironMat, castShadow: true}),
        el('mesh', {position: [0, 0.44, -0.18], scale: [0.08, 0.88, 0.08], geometry: boxGeo, material: ironMat, castShadow: true}),
      ),
    ),
  );
};

export const TeaTableStructure: React.FC<{trimHex: string}> = ({trimHex}) => {
  const woodMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: trimHex, roughness: 0.68, grimeHeight: 0.5, grimeStrength: 0.18}),
    [trimHex],
  );
  useEffect(() => () => woodMat.dispose(), [woodMat]);

  return el(
    'group',
    null,
    el('mesh', {position: [0, 0.74, 0], material: woodMat, castShadow: true, receiveShadow: true}, el('cylinderGeometry', {args: [0.66, 0.64, 0.07, 20]})),
    el('mesh', {position: [0, 0.37, 0], material: woodMat, castShadow: true}, el('cylinderGeometry', {args: [0.10, 0.16, 0.72, 12]})),
    el('mesh', {position: [0, 0.04, 0], material: woodMat, castShadow: true}, el('cylinderGeometry', {args: [0.38, 0.42, 0.08, 16]})),
    el(
      'mesh',
      {position: [-0.08, 0.88, -0.04], castShadow: true},
      el('sphereGeometry', {args: [0.12, 14, 10]}),
      el('meshStandardMaterial', {color: '#efe7d8', roughness: 0.28}),
    ),
    [
      [0.24, 0.12],
      [-0.22, 0.24],
    ].map(([cx, cz], idx) =>
      el(
        'mesh',
        {key: idx, position: [cx, 0.82, cz], castShadow: true},
        el('cylinderGeometry', {args: [0.055, 0.042, 0.09, 12]}),
        el('meshStandardMaterial', {color: '#f5efe4', roughness: 0.3}),
      ),
    ),
  );
};

export const LanternStringStructure: React.FC<{
  width: number;
  glowHex: string;
  frameState: WorldFrameState;
  seed: number;
}> = ({width, glowHex, frameState, seed}) => {
  const cordMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#252126', roughness: 0.65, metalness: 0.2}),
    [],
  );
  useEffect(() => () => cordMat.dispose(), [cordMat]);

  const count = 5;
  const span = Math.max(3.6, width);

  return el(
    'group',
    null,
    el('mesh', {position: [0, 0.26, 0], scale: [span, 0.04, 0.04], material: cordMat}, el('boxGeometry')),
    Array.from({length: count}, (_, idx) => {
      const u = (idx / (count - 1)) * 2 - 1;
      const lx = u * span * 0.42;
      const sagY = -(1 - u * u) * 0.36;
      const swayZ = Math.sin(frameState.time * 1.9 + seed + idx * 1.1) * 0.08;
      return el(
        'group',
        {key: idx, position: [lx, sagY + 0.12, 0], rotation: [swayZ, 0, swayZ * 0.6]},
        el('mesh', {position: [0, 0.08, 0], scale: [0.02, 0.22, 0.02], material: cordMat}, el('boxGeometry')),
        el(
          'mesh',
          {position: [0, -0.10, 0], scale: [1.0, 1.25, 1.0], castShadow: true},
          el('sphereGeometry', {args: [0.16, 12, 10]}),
          el('meshStandardMaterial', {
            color: '#fff4d8',
            emissive: glowHex,
            emissiveIntensity: 2.25,
            roughness: 0.30,
          }),
        ),
        el('mesh', {position: [0, -0.30, 0], scale: [0.14, 0.03, 0.14], material: cordMat}, el('boxGeometry')),
      );
    }),
  );
};

export const FlowerBoxStructure: React.FC<{trimHex: string; variant: number}> = ({trimHex, variant}) => {
  const woodMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: trimHex, roughness: 0.82, grimeHeight: 0.35, grimeStrength: 0.24}),
    [trimHex],
  );
  const ivyTex = useMemo(() => createFoliageTexture('ivy', 410 + variant * 17), [variant]);
  const boxGeo = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.03), []);
  useEffect(() => () => {
    woodMat.dispose();
    ivyTex.dispose();
    boxGeo.dispose();
  }, [woodMat, ivyTex, boxGeo]);

  const bloomCols = ['#f492b4', '#ffe17a', '#c9a0ff', '#ff9d76'];
  const colA = bloomCols[variant % bloomCols.length];
  const colB = bloomCols[(variant + 1) % bloomCols.length];

  return el(
    'group',
    null,
    el('mesh', {position: [0, 0.22, 0], scale: [1.18, 0.44, 0.48], geometry: boxGeo, material: woodMat, castShadow: true, receiveShadow: true}),
    el(
      'mesh',
      {position: [0, 0.44, 0], scale: [1.1, 0.14, 0.42]},
      el('boxGeometry'),
      el('meshStandardMaterial', {color: '#3c6131', roughness: 0.94}),
    ),
    // Alpha-cut trailing ivy vine cards spilling cleanly over planter edges
    el(
      'mesh',
      {position: [0, 0.30, 0.27], rotation: [0.18, 0, 0]},
      el('planeGeometry', {args: [1.12, 0.56]}),
      el('meshStandardMaterial', {map: ivyTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8}),
    ),
    [-0.38, -0.14, 0.12, 0.36].map((fx, idx) =>
      el(
        'group',
        {key: idx, position: [fx, 0.56 + (idx % 2) * 0.05, idx % 2 === 0 ? 0.07 : -0.05]},
        el(
          'mesh',
          {rotation: [0, idx * 0.8, 0.2], castShadow: true},
          el('coneGeometry', {args: [0.065, 0.24, 6]}),
          el('meshStandardMaterial', {
            color: idx % 2 === 0 ? colA : colB,
            emissive: idx % 2 === 0 ? colA : colB,
            emissiveIntensity: 0.16,
            roughness: 0.65,
          }),
        ),
      ),
    ),
  );
};
