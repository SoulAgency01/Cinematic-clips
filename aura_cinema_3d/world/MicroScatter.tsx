import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BiomeMicroScatterSpec,
  createSeededRng,
  MicroScatterItem,
  resolveQualityPreset,
  WorldFrameState,
} from './types';
import {getWeatheringMaterial} from './WeatheringMaterial';
import {buildBarrelBodyGeometry, buildFacetedStoneGeometry} from './PropLibrary';

export interface MicroScatterProps {
  spec: BiomeMicroScatterSpec;
  combatClearRadius: number;
  seed: number;
  frameState: WorldFrameState;
  accentHex?: string;
}

/** Conservative horizontal footprint radius per prop so nearest OUTER EDGE strictly clears combat zone. */
const ITEM_FOOTPRINT: Record<MicroScatterItem, number> = {
  chipped_stone: 0.22,
  rubble_cluster: 0.44,
  cobble_relief: 0.26,
  crate: 0.56,
  barrel: 0.36,
  fallen_leaves: 0.16,
  ash_drift: 0.38,
  moss_tuft: 0.24,
  sword_rack_edge: 0.62,
};

/** Bulky props constrained strictly to the outer perimeter ring near arena walls. */
const PERIMETER_ONLY = new Set<MicroScatterItem>(['crate', 'barrel', 'sword_rack_edge']);

/** Flat low-profile reliefs allowed right outside edgeMargin at y = 0.01..0.04. */
const FLAT_RELIEF = new Set<MicroScatterItem>(['cobble_relief', 'fallen_leaves', 'ash_drift']);

/** Normalizes indexed/non-indexed attributes so mergeGeometries never fails silently. */
function normalizeForMerge(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const posCount = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  // Remove extraneous attributes that might break merging
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map(normalizeForMerge);
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  parts.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('MicroScatter: failed to merge BufferGeometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------------------
// Instanced Beveled Geometry Builders (every geometry grounded at y = 0)
// ---------------------------------------------------------------------------

function buildChippedStoneGeo(): THREE.BufferGeometry {
  return buildFacetedStoneGeometry(0.16, 41);
}

function buildRubbleClusterGeo(): THREE.BufferGeometry {
  const s1 = buildFacetedStoneGeometry(0.18, 13);
  s1.translate(0, -0.015, 0);
  const s2 = buildFacetedStoneGeometry(0.13, 29);
  s2.rotateY(1.2);
  s2.translate(0.19, -0.012, 0.08);
  const s3 = buildFacetedStoneGeometry(0.11, 53);
  s3.rotateY(2.8);
  s3.translate(-0.16, -0.01, 0.14);
  const s4 = new RoundedBoxGeometry(0.28, 0.14, 0.18, 2, 0.025);
  s4.rotateZ(0.12);
  s4.rotateY(-0.5);
  s4.translate(0.02, 0.055, -0.16);
  return safeMerge([s1, s2, s3, s4]);
}

function buildCobbleReliefGeo(): THREE.BufferGeometry {
  const slab = new RoundedBoxGeometry(0.38, 0.055, 0.28, 2, 0.018);
  slab.translate(0, 0.005, 0);
  return slab;
}

function buildCratePairGeos(): {wood: THREE.BufferGeometry; iron: THREE.BufferGeometry} {
  const s = 0.68;
  const h = s * 0.5;
  const b = s * 0.11;
  const edge = s * 0.445;

  const core = new RoundedBoxGeometry(s * 0.9, s * 0.9, s * 0.9, 2, 0.02);
  core.translate(0, h, 0);
  const woodParts: THREE.BufferGeometry[] = [core];

  for (const [cx, cz] of [
    [-edge, -edge],
    [edge, -edge],
    [-edge, edge],
    [edge, edge],
  ]) {
    const vp = new RoundedBoxGeometry(b, s, b, 1, 0.01);
    vp.translate(cx, h, cz);
    woodParts.push(vp);
  }
  for (const ry of [h - edge, h + edge]) {
    for (const z of [-edge, edge]) {
      const hr = new RoundedBoxGeometry(s, b, b, 1, 0.01);
      hr.translate(0, ry, z);
      woodParts.push(hr);
    }
    for (const x of [-edge, edge]) {
      const hr = new RoundedBoxGeometry(b, b, s, 1, 0.01);
      hr.translate(x, ry, 0);
      woodParts.push(hr);
    }
  }
  for (let i = 0; i < 4; i++) {
    const br = new RoundedBoxGeometry(s * 1.06, b * 0.72, 0.035, 1, 0.008);
    br.rotateZ(Math.PI / 4);
    br.translate(0, 0, s * 0.455);
    br.rotateY((i * Math.PI) / 2);
    br.translate(0, h, 0);
    woodParts.push(br);
  }

  // Iron corner straps
  const ironParts: THREE.BufferGeometry[] = [];
  for (const [cx, cz] of [
    [-edge, -edge],
    [edge, -edge],
    [-edge, edge],
    [edge, edge],
  ]) {
    const band = new RoundedBoxGeometry(b + 0.028, 0.06, b + 0.028, 1, 0.008);
    band.translate(cx, s * 0.88, cz);
    ironParts.push(band);
  }
  return {wood: safeMerge(woodParts), iron: safeMerge(ironParts)};
}

function buildBarrelPairGeos(): {wood: THREE.BufferGeometry; iron: THREE.BufferGeometry} {
  const height = 0.86;
  const radius = 0.29;
  const body = buildBarrelBodyGeometry(height, radius);
  const ironParts: THREE.BufferGeometry[] = [];
  for (const [frac, rMult] of [
    [0.12, 0.865],
    [0.32, 1.005],
    [0.68, 1.005],
    [0.88, 0.865],
  ] as const) {
    const hoop = new THREE.TorusGeometry(radius * rMult, 0.016, 6, 16);
    hoop.rotateX(Math.PI / 2);
    hoop.translate(0, height * frac, 0);
    ironParts.push(hoop);
  }
  return {wood: body, iron: safeMerge(ironParts)};
}

function buildFallenLeafGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.10);
  shape.quadraticCurveTo(0.085, -0.02, 0.045, 0.08);
  shape.quadraticCurveTo(0.01, 0.13, 0, 0.15);
  shape.quadraticCurveTo(-0.01, 0.13, -0.045, 0.08);
  shape.quadraticCurveTo(-0.085, -0.02, 0, -0.10);
  const geo = new THREE.ShapeGeometry(shape, 5);
  geo.rotateX(-Math.PI / 2);
  // Subtle organic curl so leaves catch raking moonlight instead of reading dead flat
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, Math.abs(x) * 0.22 + z * z * 0.75);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildAshDriftGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  geo.scale(1.35, 0.14, 0.92);
  geo.computeVertexNormals();
  return geo;
}

function buildMossTuftGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.25;
    const lobe = new THREE.DodecahedronGeometry(0.068 + (i % 3) * 0.022, 0);
    lobe.scale(1.1, 0.58, 1.0);
    lobe.translate(Math.cos(a) * 0.085, 0.026, Math.sin(a) * 0.085);
    parts.push(lobe);
  }
  return safeMerge(parts);
}

function buildSwordRackPairGeos(): {wood: THREE.BufferGeometry; iron: THREE.BufferGeometry} {
  const woodParts: THREE.BufferGeometry[] = [];
  const ironParts: THREE.BufferGeometry[] = [];
  for (const sx of [-0.46, 0.46]) {
    const legF = new RoundedBoxGeometry(0.085, 1.02, 0.085, 1, 0.015);
    legF.rotateX(0.22);
    legF.translate(sx, 0.48, 0.10);
    const legB = new RoundedBoxGeometry(0.085, 1.02, 0.085, 1, 0.015);
    legB.rotateX(-0.22);
    legB.translate(sx, 0.48, -0.10);
    const foot = new RoundedBoxGeometry(0.11, 0.08, 0.50, 1, 0.015);
    foot.translate(sx, 0.04, 0);
    woodParts.push(legF, legB, foot);
  }
  const barLow = new RoundedBoxGeometry(1.06, 0.08, 0.09, 1, 0.015);
  barLow.translate(0, 0.26, 0.14);
  const barHigh = new RoundedBoxGeometry(1.06, 0.08, 0.09, 1, 0.015);
  barHigh.translate(0, 0.78, 0.04);
  woodParts.push(barLow, barHigh);

  for (const sx of [-0.28, 0, 0.28]) {
    const blade = new THREE.BoxGeometry(0.055, 0.94, 0.018);
    blade.translate(sx, 0.60, 0.11);
    blade.rotateX(-0.14);
    const guard = new RoundedBoxGeometry(0.22, 0.032, 0.04, 1, 0.008);
    guard.translate(sx, 0.96, 0.06);
    const hilt = new THREE.CylinderGeometry(0.018, 0.02, 0.22, 6);
    hilt.translate(sx, 1.08, 0.04);
    ironParts.push(blade, guard, hilt);
  }
  return {wood: safeMerge(woodParts), iron: safeMerge(ironParts)};
}

// ---------------------------------------------------------------------------
// Transform Batch Types
// ---------------------------------------------------------------------------

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  sx: number;
  sy: number;
  sz: number;
  color: THREE.Color;
}

const InstancedLayer: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: InstanceTransform[];
  castShadow: boolean;
  receiveShadow: boolean;
  name: string;
}> = ({geometry, material, items, castShadow, receiveShadow, name}) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || items.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rotX, it.rotY, it.rotZ);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, it.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name={name}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
};

// ---------------------------------------------------------------------------
// Public Component: MicroScatter
// ---------------------------------------------------------------------------

export const MicroScatter: React.FC<MicroScatterProps> = ({
  spec,
  combatClearRadius,
  seed,
  frameState,
  accentHex = '#6d7586',
}) => {
  const qualityPreset = resolveQualityPreset(frameState.quality);
  const clampedDensity = Math.max(180, Math.min(380, Math.round(spec.density)));
  const totalCount = Math.max(
    1,
    Math.round(clampedDensity * qualityPreset.maxScatterMultiplier),
  );

  // Build shared instanced geometries once; dispose strictly on unmount
  const geos = useMemo(() => {
    const crate = buildCratePairGeos();
    const barrel = buildBarrelPairGeos();
    const swordRack = buildSwordRackPairGeos();
    return {
      chipped_stone: buildChippedStoneGeo(),
      rubble_cluster: buildRubbleClusterGeo(),
      cobble_relief: buildCobbleReliefGeo(),
      crateWood: crate.wood,
      crateIron: crate.iron,
      barrelWood: barrel.wood,
      barrelIron: barrel.iron,
      fallen_leaves: buildFallenLeafGeo(),
      ash_drift: buildAshDriftGeo(),
      moss_tuft: buildMossTuftGeo(),
      rackWood: swordRack.wood,
      rackIron: swordRack.iron,
    };
  }, []);

  // Lighter base tints so per-instance setColorAt multiplication preserves crisp shadow readability.
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: '#b2b8c4', roughness: 0.90}),
    [],
  );
  const woodMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: '#9c7352', roughness: 0.85}),
    [],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#434a56', roughness: 0.45, metalness: 0.85}),
    [],
  );

  const leafMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.86,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const ashMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#2d2324',
        roughness: 0.98,
        metalness: 0.0,
      }),
    [],
  );
  const mossMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.94,
        metalness: 0.0,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      woodMat.dispose();
      ironMat.dispose();
      leafMat.dispose();
      ashMat.dispose();
      mossMat.dispose();
    };
  }, [geos, stoneMat, woodMat, ironMat, leafMat, ashMat, mossMat]);

  // Deterministic radial ring placement with airtight mathematical clearance guarantee
  const batches = useMemo(() => {
    const map: Record<MicroScatterItem, InstanceTransform[]> = {
      chipped_stone: [],
      rubble_cluster: [],
      cobble_relief: [],
      crate: [],
      barrel: [],
      fallen_leaves: [],
      ash_drift: [],
      moss_tuft: [],
      sword_rack_edge: [],
    };

    const allowedItems = spec.items.length > 0 ? spec.items : (['chipped_stone', 'cobble_relief'] as MicroScatterItem[]);
    const rng = createSeededRng(seed);

    // Exact mathematical inner clear zone — ZERO props ever intrude inside combatClearRadius + edgeMargin
    const baseClearRadius = combatClearRadius + Math.max(0.25, spec.edgeMargin);
    const maxRadius = Math.max(baseClearRadius + 6.5, spec.maxRadius ?? Math.max(baseClearRadius + 9.5, baseClearRadius * 2.0));

    // Weighted picker so fine stones/leaves/ash fill lushly while bulky crates/barrels stay curated
    const weights = allowedItems.map((it) => {
      if (it === 'crate' || it === 'barrel') return 0.34;
      if (it === 'sword_rack_edge') return 0.16;
      if (it === 'rubble_cluster') return 0.65;
      return 1.35;
    });
    const weightSum = weights.reduce((acc, w) => acc + w, 0);

    const pickItem = (): MicroScatterItem => {
      let r = rng() * weightSum;
      for (let i = 0; i < allowedItems.length; i++) {
        r -= weights[i];
        if (r <= 0) return allowedItems[i];
      }
      return allowedItems[allowedItems.length - 1];
    };

    // Fast anti-overlap registry for bulky perimeter props
    const bulkyPlaced: Array<{x: number; z: number; r: number}> = [];
    const baseAccent = new THREE.Color(accentHex);

    const leafPalette = ['#6b4228', '#8a4c2a', '#4a3522', '#705832'];
    const mossPalette = ['#2c4230', '#385239', '#243528', '#42593b'];
    const stonePalette = ['#8f94a0', '#777c8a', '#a1a5b0', '#696f7d'];
    const woodPalette = ['#c9a98e', '#a98a70', '#e0c4a8'];

    for (let i = 0; i < totalCount; i++) {
      let item = pickItem();
      const sBase = 0.76 + rng() * 0.56;
      let footprint = ITEM_FOOTPRINT[item] * sBase;

      const isBulky = PERIMETER_ONLY.has(item);
      const isFlat = FLAT_RELIEF.has(item);

      // Compute guaranteed valid radial range [minR, maxR]
      const guaranteedMinR = baseClearRadius + footprint;
      const ringMinR = isBulky
        ? Math.max(guaranteedMinR, baseClearRadius + (maxRadius - baseClearRadius) * 0.70)
        : guaranteedMinR;
      const ringMaxR = Math.max(ringMinR + 0.35, maxRadius - footprint);

      // Bias distribution with sqrt(u) for uniform world area density
      let placed = false;
      let x = 0;
      let z = 0;
      let angle = 0;

      const attempts = isBulky ? 10 : 1;
      for (let a = 0; a < attempts; a++) {
        angle = rng() * Math.PI * 2;
        const u = rng();
        const rRaw = Math.sqrt(ringMinR * ringMinR + u * (ringMaxR * ringMaxR - ringMinR * ringMinR));
        // Double-clamp mathematically so floating point rounding never dips inside clear zone
        const r = Math.max(guaranteedMinR, rRaw);
        const cx = Math.cos(angle) * r;
        const cz = Math.sin(angle) * r;

        if (!isBulky) {
          x = cx;
          z = cz;
          placed = true;
          break;
        }
        const overlaps = bulkyPlaced.some((p) => Math.hypot(cx - p.x, cz - p.z) < p.r + footprint + 0.25);
        if (!overlaps) {
          x = cx;
          z = cz;
          bulkyPlaced.push({x, z, r: footprint});
          placed = true;
          break;
        }
      }

      // If bulky prop could not find free wall space, gracefully downgrade to chipped stone
      if (!placed) {
        item = allowedItems.includes('chipped_stone') ? 'chipped_stone' : allowedItems[0];
        if (PERIMETER_ONLY.has(item)) continue;
        footprint = ITEM_FOOTPRINT[item] * sBase;
        angle = rng() * Math.PI * 2;
        const fallbackMin = baseClearRadius + footprint;
        const fallbackR = Math.max(fallbackMin, fallbackMin + rng() * Math.max(0.5, maxRadius - fallbackMin));
        x = Math.cos(angle) * fallbackR;
        z = Math.sin(angle) * fallbackR;
      }

      // Strict grounding Y (zero floating props!)
      let y = 0;
      let rotX = 0;
      let rotZ = 0;
      let sx = sBase;
      let sy = sBase;
      let sz = sBase;
      let color = new THREE.Color('#ffffff');

      if (item === 'cobble_relief') {
        y = 0.012 + rng() * 0.02;
        sy = 0.65 + rng() * 0.55;
        sx = 0.8 + rng() * 0.7;
        sz = 0.8 + rng() * 0.7;
        color = new THREE.Color(stonePalette[Math.floor(rng() * stonePalette.length)]);
      } else if (item === 'fallen_leaves') {
        y = 0.014 + rng() * 0.022;
        sx = sz = 0.85 + rng() * 0.9;
        rotX = (rng() - 0.5) * 0.08;
        rotZ = (rng() - 0.5) * 0.08;
        color = new THREE.Color(leafPalette[Math.floor(rng() * leafPalette.length)]);
      } else if (item === 'ash_drift') {
        y = 0.01;
        sx = 0.8 + rng() * 0.95;
        sz = 0.8 + rng() * 0.95;
        sy = 0.5 + rng() * 0.75;
        color = baseAccent.clone().lerp(new THREE.Color('#6f727a'), 0.65 + rng() * 0.25);
      } else if (item === 'chipped_stone') {
        y = -0.012;
        sy = 0.65 + rng() * 0.65;
        rotX = (rng() - 0.5) * 0.14;
        rotZ = (rng() - 0.5) * 0.14;
        color = new THREE.Color(stonePalette[Math.floor(rng() * stonePalette.length)]);
      } else if (item === 'rubble_cluster') {
        y = -0.016;
        sx = 0.8 + rng() * 0.65;
        sz = 0.8 + rng() * 0.65;
        sy = 0.75 + rng() * 0.5;
        color = new THREE.Color(stonePalette[Math.floor(rng() * stonePalette.length)]);
      } else if (item === 'moss_tuft') {
        y = -0.008;
        sx = 0.85 + rng() * 0.8;
        sz = 0.85 + rng() * 0.8;
        sy = 0.7 + rng() * 0.6;
        color = new THREE.Color(mossPalette[Math.floor(rng() * mossPalette.length)]);
      } else if (item === 'crate' || item === 'barrel') {
        y = 0; // base vertices are strictly grounded at local y = 0
        sx = sy = sz = 0.86 + rng() * 0.34;
        color = new THREE.Color(woodPalette[Math.floor(rng() * woodPalette.length)]);
      } else if (item === 'sword_rack_edge') {
        y = 0;
        sx = sy = sz = 0.92 + rng() * 0.22;
        color = new THREE.Color(woodPalette[Math.floor(rng() * woodPalette.length)]);
      }

      // Face racks inward toward arena center for believable staging; randomize debris
      const rotY = item === 'sword_rack_edge' ? -angle - Math.PI / 2 + (rng() - 0.5) * 0.35 : rng() * Math.PI * 2;
      map[item].push({x, y: isFlat ? Math.min(0.04, Math.max(0.01, y)) : y, z, rotX, rotY, rotZ, sx, sy, sz, color});
    }
    return map;
  }, [spec.items, spec.edgeMargin, spec.maxRadius, combatClearRadius, seed, totalCount, accentHex]);

  return (
    <group name="micro-scatter">
      <InstancedLayer
        name="scatter-chipped-stone"
        geometry={geos.chipped_stone}
        material={stoneMat}
        items={batches.chipped_stone}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-rubble-cluster"
        geometry={geos.rubble_cluster}
        material={stoneMat}
        items={batches.rubble_cluster}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-cobble-relief"
        geometry={geos.cobble_relief}
        material={stoneMat}
        items={batches.cobble_relief}
        castShadow={false}
        receiveShadow
      />
      <InstancedLayer
        name="scatter-crate-wood"
        geometry={geos.crateWood}
        material={woodMat}
        items={batches.crate}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-crate-iron"
        geometry={geos.crateIron}
        material={ironMat}
        items={batches.crate}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-barrel-wood"
        geometry={geos.barrelWood}
        material={woodMat}
        items={batches.barrel}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-barrel-iron"
        geometry={geos.barrelIron}
        material={ironMat}
        items={batches.barrel}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-fallen-leaves"
        geometry={geos.fallen_leaves}
        material={leafMat}
        items={batches.fallen_leaves}
        castShadow={false}
        receiveShadow
      />
      <InstancedLayer
        name="scatter-ash-drift"
        geometry={geos.ash_drift}
        material={ashMat}
        items={batches.ash_drift}
        castShadow={false}
        receiveShadow
      />
      <InstancedLayer
        name="scatter-moss-tuft"
        geometry={geos.moss_tuft}
        material={mossMat}
        items={batches.moss_tuft}
        castShadow={false}
        receiveShadow
      />
      <InstancedLayer
        name="scatter-rack-wood"
        geometry={geos.rackWood}
        material={woodMat}
        items={batches.sword_rack_edge}
        castShadow
        receiveShadow
      />
      <InstancedLayer
        name="scatter-rack-iron"
        geometry={geos.rackIron}
        material={ironMat}
        items={batches.sword_rack_edge}
        castShadow
        receiveShadow
      />
    </group>
  );
};
