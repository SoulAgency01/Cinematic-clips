import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {BiomeAtmosphereSpec, WorldFrameState} from './types';
import {CELESTIAL_MODE_INDEX, SKY_DOME_FRAG, SKY_DOME_VERT} from './shaders/skyDomeShader';

export interface DynamicSkyDomeProps {
  atmosphere: BiomeAtmosphereSpec;
  frameState: WorldFrameState;
  skyTopOverride?: string;
  skyHorizonOverride?: string;
}

const SKY_RADIUS = 75;
const DEFAULT_CELESTIAL_DIR = new THREE.Vector3(-0.22, 0.28, -0.93).normalize();

/**
 * Inverted atmospheric sky dome (radius 75) with multi-stop twilight gradient,
 * perspective-foreshortened drifting volumetric fbm clouds, glowing Moon or
 * Crimson Eclipse corona disc, and deterministic distant storm sheet-lightning.
 */
export const DynamicSkyDome: React.FC<DynamicSkyDomeProps> = ({
  atmosphere,
  frameState,
  skyTopOverride,
  skyHorizonOverride,
}) => {
  const topHex = skyTopOverride ?? atmosphere.skyTopHex;
  const horizonHex = skyHorizonOverride ?? atmosphere.skyHorizonHex;

  const {geometry, material} = useMemo(() => {
    const geo = new THREE.SphereGeometry(SKY_RADIUS, 48, 32);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_DOME_VERT,
      fragmentShader: SKY_DOME_FRAG,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      uniforms: {
        uSkyTop: {value: new THREE.Color(topHex)},
        uSkyMid: {value: new THREE.Color(topHex)},
        uSkyHorizon: {value: new THREE.Color(horizonHex)},
        uFogColor: {value: new THREE.Color(atmosphere.fogHex)},
        uTime: {value: 0},
        uLightningFlash: {value: 0},
        uFogSilhouette: {value: 0},
        uCelestialMode: {value: 1},
        uCelestialDir: {value: DEFAULT_CELESTIAL_DIR.clone()},
      },
    });
    return {geometry: geo, material: mat};
    // Allocate dome geometry/material once and mutate uniforms synchronously per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Compute rich storm-indigo intermediate band between top & horizon colors.
  const u = material.uniforms;
  const topCol = u.uSkyTop.value as THREE.Color;
  const midCol = u.uSkyMid.value as THREE.Color;
  const horCol = u.uSkyHorizon.value as THREE.Color;
  const fogCol = u.uFogColor.value as THREE.Color;

  topCol.set(topHex);
  horCol.set(horizonHex);
  fogCol.set(atmosphere.fogHex);
  midCol.copy(topCol).lerp(horCol, 0.44);
  if (atmosphere.celestialBody === 'crimson_eclipse') {
    midCol.lerp(new THREE.Color('#3b1420'), 0.25);
  } else if (atmosphere.celestialBody === 'sun') {
    midCol.lerp(horCol, 0.32);
  } else {
    midCol.lerp(new THREE.Color('#1a2642'), 0.22);
  }

  u.uTime.value = frameState.time;
  u.uLightningFlash.value = atmosphere.stormLightning ? frameState.lightningFlash : 0;
  u.uFogSilhouette.value = frameState.fogSilhouetteIntensity;
  u.uCelestialMode.value = CELESTIAL_MODE_INDEX[atmosphere.celestialBody] ?? 0;

  return (
    <mesh
      name="aura_dynamic_sky_dome"
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={-10}
    />
  );
};
