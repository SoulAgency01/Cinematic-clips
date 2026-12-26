import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {BiomePremiumTerrainSpec, WorldFrameState} from '../types';
import {MoodConfig} from '../MoodRig';
import {TERRAIN_STRATA_FRAG, TERRAIN_STRATA_VERT} from './shaders/terrainStrataShader';

function hash2(x: number, z: number, seed: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < 4; i++) {
    let n = 1.0 - Math.abs(noise2(x * freq, z * freq, seed + i * 19) * 2.0 - 1.0);
    n = n * n * weight;
    weight = Math.max(0.25, Math.min(1.0, n * 1.65));
    sum += n * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum;
}

/**
 * Layers 1 & 2: True vertex-displaced 3D alpine valley terrain ring + optional waterfall cliff.
 * Uses procedural slope/elevation rock, moss, and snow-cap shader (zero external textures).
 */
export const DisplacedTerrain: React.FC<{
  spec: BiomePremiumTerrainSpec;
  seed: number;
  mood: MoodConfig;
  sunDir: [number, number, number];
  frameState: WorldFrameState;
}> = ({spec, seed, mood, sunDir}) => {
  const {valleyGeo, cliffGeo, material} = useMemo(() => {
    const innerR = Math.max(10.5, spec.valleyRadius);
    const outerR = 66.0;
    const radSegs = 96;
    const ringSegs = 22;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r <= ringSegs; r++) {
      const rt = r / ringSegs;
      const radius = innerR + (outerR - innerR) * Math.pow(rt, 1.18);
      for (let a = 0; a <= radSegs; a++) {
        const at = a / radSegs;
        const ang = at * Math.PI * 2;
        const x = Math.cos(ang) * radius;
        const z = Math.sin(ang) * radius;

        // Smooth valley bowl floor -> dramatic jagged alpine peaks along horizon
        const riseT = Math.max(0, (rt - 0.08) / 0.92);
        const bowl = Math.pow(riseT, 1.65);
        const ridge = ridgedFbm(x * 0.055, z * 0.055, seed);
        const macro = noise2(x * 0.028 + 3.1, z * 0.028 - 1.7, seed + 51);
        // Frame dramatic mountain peaks prominently in front/north (-Z) while keeping south camera open
        const northBias = 0.62 + 0.58 * Math.max(0, -Math.sin(ang) * 0.85 + 0.15);
        const saddle = 0.72 + 0.28 * Math.sin(ang * 3.0 + 0.8);

        let y = (ridge * 0.78 + macro * 0.42) * spec.mountainHeight * bowl * northBias * saddle;
        if (r === 0) y = -0.35;
        else if (r === 1) y = Math.max(-0.18, y * 0.45 - 0.15);

        positions.push(x, y, z);
        uvs.push(at, rt);
      }
    }

    const rowStride = radSegs + 1;
    for (let r = 0; r < ringSegs; r++) {
      for (let a = 0; a < radSegs; a++) {
        const i0 = r * rowStride + a;
        const i1 = i0 + 1;
        const i2 = i0 + rowStride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    vGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    vGeo.setIndex(indices);
    vGeo.computeVertexNormals();

    // Optional sculpted rock buttress anchoring the waterfall directly behind the bridge
    let cGeo: THREE.BufferGeometry | null = null;
    if (spec.waterfallCliff?.enabled) {
      const cw = spec.waterfallCliff.width;
      const ch = spec.waterfallCliff.height;
      cGeo = new THREE.BoxGeometry(cw, ch, cw * 0.52, 22, 18, 12);
      const posAttr = cGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let vx = posAttr.getX(i);
        let vy = posAttr.getY(i);
        let vz = posAttr.getZ(i);
        const ny = (vy + ch * 0.5) / ch;
        const nx = Math.abs(vx) / (cw * 0.5);
        // Taper top ledge organically & carve slight central chute where waterfall pours
        const chute = Math.exp(-Math.pow(vx / Math.max(1.4, cw * 0.19), 2)) * (0.55 + ny * 0.45);
        const rockDisp = Math.min(0.65, (ridgedFbm(vx * 0.24, vy * 0.22, seed + 131) - 0.35) * 1.15);
        if (vz > 0) {
          vz += rockDisp * 0.65 - chute * 1.25;
        } else {
          vz -= rockDisp * 0.5;
        }
        vx *= 1.0 - ny * 0.14 * nx;
        vy = Math.max(-0.4, vy + ch * 0.48 + rockDisp * 0.42 * ny);
        posAttr.setXYZ(i, vx, vy, vz);
      }
      cGeo.computeVertexNormals();
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_STRATA_VERT,
      fragmentShader: TERRAIN_STRATA_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uRockColor: {value: new THREE.Color(spec.rockHex)},
        uMossColor: {value: new THREE.Color(spec.mossHex)},
        uSnowColor: {value: new THREE.Color(spec.snowHex)},
        uSunColor: {value: new THREE.Color(mood.keyColor)},
        uSunDir: {value: new THREE.Vector3(...sunDir).normalize()},
        uSkyFillColor: {value: new THREE.Color(mood.hemiSky)},
        uHazeColor: {value: new THREE.Color(mood.skyHorizon)},
        uSnowLineY: {value: spec.snowLineY},
        uHazeStrength: {value: 0.30},
        uAmbientBoost: {value: 1.0},
      },
    });

    return {valleyGeo: vGeo, cliffGeo: cGeo, material: mat};
    // Rebuild displaced geometry only when core terrain dimensions or seed change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    spec.valleyRadius,
    spec.mountainHeight,
    spec.waterfallCliff?.enabled,
    spec.waterfallCliff?.width,
    spec.waterfallCliff?.height,
    seed,
  ]);

  useEffect(() => {
    return () => {
      valleyGeo.dispose();
      cliffGeo?.dispose();
      material.dispose();
    };
  }, [valleyGeo, cliffGeo, material]);

  const u = material.uniforms;
  const isBright = mood.mood === 'morning_sunlight' || mood.mood === 'afternoon_breeze';
  (u.uRockColor.value as THREE.Color).set(spec.rockHex);
  (u.uMossColor.value as THREE.Color).set(spec.mossHex);
  (u.uSnowColor.value as THREE.Color).set(spec.snowHex);
  (u.uSunColor.value as THREE.Color).set(mood.keyColor);
  (u.uSunDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
  (u.uSkyFillColor.value as THREE.Color).set(mood.hemiSky);
  (u.uHazeColor.value as THREE.Color).set(isBright ? '#b8d4ee' : mood.skyHorizon);
  u.uSnowLineY.value = spec.snowLineY;
  u.uHazeStrength.value = isBright ? 0.16 : 0.28;
  u.uAmbientBoost.value = isBright ? 1.32 : 0.88;

  return (
    <group name="premium_displaced_terrain">
      <mesh geometry={valleyGeo} material={material} receiveShadow />
      {cliffGeo && spec.waterfallCliff?.enabled && (
        <mesh
          geometry={cliffGeo}
          material={material}
          position={spec.waterfallCliff.position}
          castShadow
          receiveShadow
        />
      )}
    </group>
  );
};
