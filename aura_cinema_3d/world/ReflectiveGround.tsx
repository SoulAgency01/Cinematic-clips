import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';
import {BiomeGroundSpec, resolveQualityPreset, WorldFrameState} from './types';
import {GROUND_REFLECTION_SHADER, GROUND_SURFACE_INDEX} from './shaders/groundReflectionShader';

export interface ReflectiveGroundProps {
  spec: BiomeGroundSpec;
  frameState: WorldFrameState;
  fogColor?: string;
  fogDensity?: number;
  visible?: boolean;
}

/**
 * True planar mirror Reflector floor fused with procedural stone/marble/arena/obsidian/moss
 * shaders, high-contrast fbm puddle wetness masking, deterministic raindrop ripple rings,
 * Fresnel reflection boost, distance fog fade, and a transparent contact-shadow receiver.
 * Enforces an ancestor-chain visibility guard so inactive mounted biomes skip Reflector passes.
 */
export const ReflectiveGround: React.FC<ReflectiveGroundProps> = ({
  spec,
  frameState,
  fogColor = '#121829',
  fogDensity = 0.022,
  visible = true,
}) => {
  const preset = resolveQualityPreset(frameState.quality);
  const floorSize = spec.size ?? 88;
  const reflectionSize = preset.reflectionSize;

  const {reflector, geometry, shadowGeo} = useMemo(() => {
    const geo = new THREE.PlaneGeometry(floorSize, floorSize, 1, 1);
    const sGeo = new THREE.PlaneGeometry(floorSize, floorSize, 1, 1);

    const refl = new Reflector(geo, {
      clipBias: 0.003,
      textureWidth: reflectionSize,
      textureHeight: reflectionSize,
      color: new THREE.Color('#8ea2bd'),
      multisample: 0,
      shader: GROUND_REFLECTION_SHADER,
    });

    refl.renderOrder = 0;
    const origOnBeforeRender = refl.onBeforeRender.bind(refl);
    refl.onBeforeRender = (renderer, scene, camera, gArg, mArg, grpArg) => {
      let node: THREE.Object3D | null = refl;
      while (node) {
        if (!node.visible) return;
        node = node.parent;
      }
      origOnBeforeRender(renderer, scene, camera, gArg, mArg, grpArg);
    };
    const mat = refl.material as THREE.ShaderMaterial;
    mat.uniforms.uBaseColor.value = new THREE.Color(spec.baseHex);
    mat.uniforms.uAccentColor.value = new THREE.Color(spec.accentHex);
    mat.uniforms.uFogColor.value = new THREE.Color(fogColor);

    return {reflector: refl, geometry: geo, shadowGeo: sGeo};
    // Recreate Reflector GPU target only when floor span or reflection quality resolution changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floorSize, reflectionSize]);

  useEffect(() => {
    return () => {
      reflector.getRenderTarget().dispose();
      reflector.dispose();
      geometry.dispose();
      shadowGeo.dispose();
    };
  }, [reflector, geometry, shadowGeo]);

  // Deterministic synchronous uniform updates (zero useFrame delta clocks).
  const mat = reflector.material as THREE.ShaderMaterial;
  const u = mat.uniforms;
  (u.uBaseColor.value as THREE.Color).set(spec.baseHex);
  (u.uAccentColor.value as THREE.Color).set(spec.accentHex);
  (u.uFogColor.value as THREE.Color).set(fogColor);
  u.uFogDensity.value = fogDensity;
  u.uTime.value = frameState.time;
  u.uFbmScale.value = spec.fbmScale;
  u.uPuddleCoverage.value = spec.puddleCoverage;
  u.uReflectionStrength.value = spec.reflectionStrength;
  u.uCrackIntensity.value = spec.crackIntensity;
  u.uRippleStrength.value = preset.enableRipples ? spec.rippleStrength : 0;
  u.uSurfaceType.value = GROUND_SURFACE_INDEX[spec.surfaceType] ?? 0;
  u.uFloorHalfSize.value = floorSize * 0.5;
  u.uLightningFlash.value = frameState.lightningFlash;
  u.uSubBass.value = frameState.subBass;
  u.uFogSilhouette.value = frameState.fogSilhouetteIntensity;

  reflector.visible = visible;
  return (
    <group name="aura_reflective_ground" visible={visible}>
      <primitive object={reflector} position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh
        position={[0, 0.004, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={shadowGeo}
        receiveShadow
        renderOrder={1}
      >
        <shadowMaterial transparent opacity={0.48} color="#090c16" depthWrite={false} />
      </mesh>
    </group>
  );
};
