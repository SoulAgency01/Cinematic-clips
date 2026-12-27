import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {CharacterDNA, HandPose} from '../../engine/types/characterDNA';
import {ActorPose} from '../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, MouthCue} from '../../engine/FaceDecalSystem';
import {ActorRig} from '../../engine/ActorRig';
import {CelStyleProfile} from '../../v3/types';
import {
  applyAnimeCelToActorSubtree,
  createToonGradientTexture,
} from '../../v3/shaders/AnimeCelMaterial';
import {
  cleanupActorInvertedHullOutlines,
  createInvertedHullOutlineMaterial,
  syncActorInvertedHullOutlines,
  updateInvertedHullOutlineMaterial,
} from '../../v3/shaders/InvertedHullOutline';
import {applyFaceShadowStabilizer} from '../../v3/shaders/FaceShadowRamp';
import {GroundStatusRing} from '../story/StoryVisuals';

export const PEACEFUL_STORY_CEL_PROFILE: CelStyleProfile = {
  enabled: true,
  rampSteps: 3,
  outlineThicknessPx: 1.85,
  outlineHex: '#1f1518',
  maxVfxTintBlend: 0.14,
  rimStrength: 0.34,
  faceShadowStability: 0.86,
  hitFlashMode: 'rim_preserved',
};

export interface CelActorRigProps {
  dna: CharacterDNA;
  position: [number, number, number];
  rotationY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  handPose?: HandPose;
  emissiveEyes?: {enabled: boolean; colorHex: string; intensity: number};
  visible?: boolean;
  celProfile?: CelStyleProfile;
  warmRimHex?: string;
  statusRing?: {
    enabled: boolean;
    colorHex: string;
    radius?: number;
    intensity?: number;
    time?: number;
  };
  headSocketChild?: React.ReactNode;
  leftHandSocketChild?: React.ReactNode;
  rightHandSocketChild?: React.ReactNode;
  backSocketChild?: React.ReactNode;
}

/**
 * Reusable Wave 4 cel-shaded everyday & storytelling ActorRig wrapper pairing
 * Wave 3's 3-band AnimeCelMaterial + InvertedHullOutline + FaceShadowRamp
 * (calibrated for bright warm sunlit/dusk palettes) with optional GroundStatusRing.
 */
export const CelActorRig: React.FC<CelActorRigProps> = ({
  dna,
  position,
  rotationY,
  pose,
  eye,
  brow,
  mouth,
  gaze = [0, 0],
  handPose = 'relaxed',
  emissiveEyes,
  visible = true,
  celProfile = PEACEFUL_STORY_CEL_PROFILE,
  warmRimHex = '#ffe2a6',
  statusRing,
  headSocketChild,
  leftHandSocketChild,
  rightHandSocketChild,
  backSocketChild,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const celEnabled = Boolean(celProfile.enabled);
  const celSteps = Math.max(2, Math.min(8, Math.round(celProfile.rampSteps ?? 3)));
  const outlineEnabled = celEnabled && (celProfile.outlineThicknessPx ?? 0) > 0.01;

  const celGradientTexture = useMemo(() => {
    if (!celEnabled) return null;
    return createToonGradientTexture(celSteps);
  }, [celEnabled, celSteps]);

  useEffect(() => {
    return () => {
      celGradientTexture?.dispose();
    };
  }, [celGradientTexture]);

  const outlineMaterial = useMemo(() => {
    if (!celEnabled) return null;
    return createInvertedHullOutlineMaterial(
      celProfile.outlineHex ?? '#1f1518',
      celProfile.outlineThicknessPx ?? 1.85,
      1080,
      1920,
    );
    // Keep one ShaderMaterial alive while cel is enabled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celEnabled]);

  useEffect(() => {
    return () => {
      outlineMaterial?.dispose();
    };
  }, [outlineMaterial]);

  useEffect(() => {
    const root = rootRef.current;
    return () => {
      if (root) {
        cleanupActorInvertedHullOutlines(root);
      }
    };
  }, []);

  const skinHexNum = useMemo(() => new THREE.Color(dna.palette.skin).getHex(), [dna.palette.skin]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const isSkinMaterial = (mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): boolean => {
      if (mesh.userData.__isSkin === true || mat.userData.__isSkin === true) return true;
      const baseHex =
        typeof mat.userData.__origColorHex === 'number'
          ? mat.userData.__origColorHex
          : mat.color.getHex();
      return baseHex === skinHexNum;
    };

    if (celEnabled && celGradientTexture) {
      applyAnimeCelToActorSubtree(root, celProfile, warmRimHex, isSkinMaterial, celGradientTexture);
    }

    // Stabilize face decal plane against harsh directional shadows in sunlight
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.__isOutline === true) return;
      if (
        obj.geometry instanceof THREE.PlaneGeometry &&
        obj.material instanceof THREE.MeshBasicMaterial &&
        obj.material.transparent &&
        obj.material.map
      ) {
        applyFaceShadowStabilizer(obj, celProfile.faceShadowStability ?? 0.85);
      }
    });

    if (outlineMaterial) {
      updateInvertedHullOutlineMaterial(
        outlineMaterial,
        celProfile.outlineHex,
        celProfile.outlineThicknessPx,
        1080,
        1920,
      );
      syncActorInvertedHullOutlines(root, outlineMaterial, outlineEnabled);
    }
  }, [
    celEnabled,
    celGradientTexture,
    celProfile,
    outlineEnabled,
    outlineMaterial,
    skinHexNum,
    visible,
    warmRimHex,
  ]);

  return (
    <group name={`cel_actor_${dna.id}`} visible={visible}>
      <group ref={rootRef}>
        <ActorRig
          dna={dna}
          position={position}
          rotationY={rotationY}
          pose={pose}
          eye={eye}
          brow={brow}
          mouth={mouth}
          gaze={gaze}
          handPose={handPose}
          emissiveEyes={emissiveEyes}
          headSocketChild={headSocketChild}
          leftHandSocketChild={leftHandSocketChild}
          rightHandSocketChild={rightHandSocketChild}
          backSocketChild={backSocketChild}
        />
      </group>
      {statusRing?.enabled && (
        <GroundStatusRing
          position={position}
          colorHex={statusRing.colorHex}
          radius={statusRing.radius ?? 1.05 * dna.scale}
          intensity={statusRing.intensity ?? 0.52}
          time={statusRing.time ?? 0}
        />
      )}
    </group>
  );
};
