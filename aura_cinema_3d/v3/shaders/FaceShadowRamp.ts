import * as THREE from 'three';
import {updateAnimeCelUniforms} from './AnimeCelMaterial';

export interface FaceRimBoostInput {
  /** Dot product between camera-to-head view direction and head forward vector [-1, 1]. */
  viewDotForward?: number;
  /** Face shadow stability [0, 1] from CelStyleProfile.faceShadowStability. */
  stability?: number;
  /** Base cel rim strength from CelStyleProfile.rimStrength. */
  baseRimStrength?: number;
  /** Active hit-flash intensity [0, 1]. */
  hitFlashIntensity?: number;
  /** Active awakening pulse flash [0, 1]. */
  awakeningFlash?: number;
}

export interface FaceRimBoostResult {
  rimStrength: number;
  shadowLift: number;
  decalContrastBoost: number;
}

interface FaceStabilizerUniforms {
  uFaceStability: {value: number};
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Stabilizes 2D face decal planes and their parent 3D head mesh so anime eyes,
 * brows, mouths, and cheek shading stay crisp at dramatic side/low camera angles
 * without shadow-map acne or muddy shadow blotches.
 */
export function applyFaceShadowStabilizer(
  facePlaneMesh: THREE.Mesh,
  stability: number,
): void {
  const s = clamp01(stability);
  facePlaneMesh.userData.__isFaceDecal = true;
  facePlaneMesh.userData.__faceShadowStability = s;
  facePlaneMesh.castShadow = false;
  facePlaneMesh.receiveShadow = false;
  facePlaneMesh.renderOrder = Math.max(facePlaneMesh.renderOrder, 6);

  const mats = Array.isArray(facePlaneMesh.material)
    ? facePlaneMesh.material
    : [facePlaneMesh.material];

  for (let i = 0; i < mats.length; i++) {
    const mat = mats[i];
    if (!mat) continue;

    if (mat instanceof THREE.MeshBasicMaterial) {
      mat.depthWrite = false;
      mat.alphaTest = Math.max(mat.alphaTest, 0.004);
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = -1;
      mat.polygonOffsetUnits = -1;

      const existing = mat.userData.__faceStabilizerUniforms as
        | FaceStabilizerUniforms
        | undefined;
      if (mat.userData.__faceStabilized === true && existing) {
        existing.uFaceStability.value = s;
      } else {
        const uniforms: FaceStabilizerUniforms = {
          uFaceStability: {value: s},
        };
        mat.userData.__faceStabilizerUniforms = uniforms;
        mat.userData.__faceStabilized = true;
        mat.customProgramCacheKey = () => 'aura_face_decal_stabilizer_v3';

        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uFaceStability = uniforms.uFaceStability;
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform float uFaceStability;`,
            )
            .replace(
              'vec3 outgoingLight = reflectedLight.indirectDiffuse;',
              `vec3 outgoingLight = reflectedLight.indirectDiffuse;
              if (uFaceStability > 0.001) {
                float faceLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
                // Keep sclera/teeth luminous and ink strokes deep at grazing angles
                float darkInkMask = 1.0 - smoothstep(0.02, 0.14, faceLum);
                float lightFeatureMask = smoothstep(0.32, 0.72, faceLum);
                outgoingLight = mix(outgoingLight, outgoingLight * 0.84, darkInkMask * uFaceStability * 0.45);
                outgoingLight = mix(outgoingLight, outgoingLight * 1.12 + vec3(0.02), lightFeatureMask * uFaceStability * 0.42);
              }`,
            );
        };
        mat.needsUpdate = true;
      }
    } else if (mat instanceof THREE.MeshStandardMaterial) {
      updateAnimeCelUniforms(mat, {shadowFloorLift: s * 0.45});
    }
  }

  // Stabilize sibling 3D head mesh directly behind the 2D face decal so hair/arm
  // cast shadows never stamp jagged blotches across the face plane.
  const parent = facePlaneMesh.parent;
  if (parent) {
    for (let i = 0; i < parent.children.length; i++) {
      const sibling = parent.children[i];
      if (!(sibling instanceof THREE.Mesh) || sibling === facePlaneMesh) continue;
      if (sibling.userData.__isOutline === true || sibling.userData.__isFaceDecal === true) {
        continue;
      }
      const sibGeo = sibling.geometry;
      if (!sibGeo) continue;
      if (!sibGeo.boundingBox) sibGeo.computeBoundingBox();
      const bb = sibGeo.boundingBox;
      if (!bb) continue;
      const sx = bb.max.x - bb.min.x;
      const sy = bb.max.y - bb.min.y;
      const sz = bb.max.z - bb.min.z;
      const minAxis = Math.min(sx, sy, sz);
      const maxAxis = Math.max(sx, sy, sz);
      // Target the main rounded head block rather than tiny facial accessories
      if (minAxis < 0.35 || maxAxis < 0.45) continue;

      if (s >= 0.5) {
        sibling.receiveShadow = false;
      }
      sibling.userData.__isSkin = true;

      const sibMats = Array.isArray(sibling.material)
        ? sibling.material
        : [sibling.material];
      for (let m = 0; m < sibMats.length; m++) {
        const sibMat = sibMats[m];
        if (sibMat instanceof THREE.MeshStandardMaterial) {
          updateAnimeCelUniforms(sibMat, {
            shadowFloorLift: s * 0.55,
          });
        }
      }
    }
  }
}

/**
 * Computes angle-aware anime face rim separation & shadow-floor lift so
 * dramatic profile and low-angle hero closeups keep readable facial planes.
 */
export function computeFaceRimBoost(
  input?: FaceRimBoostInput | number,
  baseRimStrengthArg?: number,
  viewDotForwardArg?: number,
): FaceRimBoostResult {
  const opts: FaceRimBoostInput =
    typeof input === 'number'
      ? {
          stability: input,
          baseRimStrength: baseRimStrengthArg,
          viewDotForward: viewDotForwardArg,
        }
      : input ?? {};

  const stability = clamp01(opts.stability ?? 0.78);
  const baseRim = Math.max(0, opts.baseRimStrength ?? 0.65);
  const rawDot = opts.viewDotForward ?? 0.7;
  const absDot = clamp01(Math.abs(Number.isFinite(rawDot) ? rawDot : 0.7));
  const sideAngleFactor = clamp01(1.0 - absDot);
  const hitFlash = clamp01(opts.hitFlashIntensity ?? 0);
  const awakening = clamp01(opts.awakeningFlash ?? 0);

  const rimStrength =
    baseRim * (0.55 + 0.52 * sideAngleFactor * (0.5 + 0.5 * stability)) +
    hitFlash * 1.15 +
    awakening * 0.45;
  const shadowLift = clamp01(stability * (0.28 + 0.34 * sideAngleFactor));
  const decalContrastBoost = 1.0 + stability * 0.12 + sideAngleFactor * 0.08;

  return {
    rimStrength,
    shadowLift,
    decalContrastBoost,
  };
}
