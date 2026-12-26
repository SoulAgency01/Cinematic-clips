import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {useThree} from '@react-three/fiber';
import {useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {ActorRig} from '../engine/ActorRig';
import {CharacterDNA} from '../engine/types/characterDNA';
import {
  BrowMode,
  EyeMode,
  MouthCue,
  resolveCombatFace,
} from '../engine/FaceDecalSystem';
import {shouldAutoBlink} from '../engine/MotionEngine';
import {CombatActorFrameState, Vec3Tuple} from './types';
import {getWeaponById} from './weapons/WeaponRegistry';
import {WeaponMesh, ScabbardMesh} from './weapons/WeaponMesh';
import {evaluateCombatMovePose, getWeaponDrawState} from './CombatChoreography';
import {getElementTheme} from './vfx/ElementalThemes';
import {SmearAndAfterimage} from './SmearAndAfterimage';
import {clamp01, lerp} from './math/CurveMath';
import {solveFootPlant} from './math/IKSolver';
import {hashSeed, scratchColor, scratchVec3} from './math/ScratchPool';
import {CelStyleProfile} from '../v3/types';
import {
  applyAnimeCelToActorSubtree,
  createToonGradientTexture,
  updateAnimeCelUniforms,
} from '../v3/shaders/AnimeCelMaterial';
import {
  clampVfxTintForMaterial,
  computeRimPreservedHitFlash,
} from '../v3/shaders/AntiWashoutGuard';
import {
  applyFaceShadowStabilizer,
  computeFaceRimBoost,
} from '../v3/shaders/FaceShadowRamp';
import {
  cleanupActorInvertedHullOutlines,
  createInvertedHullOutlineMaterial,
  syncActorInvertedHullOutlines,
  updateInvertedHullOutlineMaterial,
} from '../v3/shaders/InvertedHullOutline';

export interface CombatActorAdapterProps {
  dna: CharacterDNA;
  state: CombatActorFrameState;
  rawFrame: number;
  fps: number;
  vfxAnimTime: number;
  enableTrails?: boolean;
  celProfile?: CelStyleProfile;
  mouthOverride?: MouthCue;
  eyeOverride?: EyeMode;
  browOverride?: BrowMode;
  awakeningFlash?: number;
}

interface StoredEmissive {
  emissiveHex: number;
  emissiveIntensity: number;
}

function useSafeVideoDimensions(): {width: number; height: number} {
  try {
    const cfg = useVideoConfig();
    return {
      width: cfg.width > 0 ? cfg.width : 1080,
      height: cfg.height > 0 ? cfg.height : 1920,
    };
  } catch {
    return {width: 1080, height: 1920};
  }
}

function colorHexMatches(hexA: number, hexB: number, tolSq = 0.004): boolean {
  if (hexA === hexB) return true;
  const cA = scratchColor(58).setHex(hexA);
  const cB = scratchColor(59).setHex(hexB);
  const dr = cA.r - cB.r;
  const dg = cA.g - cB.g;
  const db = cA.b - cB.b;
  return dr * dr + dg * dg + db * db <= tolSq;
}

/**
 * Deterministic gaze tracking keeping fighter eyes locked toward opponent
 * with subtle life micro-saccades (suppressed during peak impact/shock).
 */
function computeCombatGaze(state: CombatActorFrameState, rotY: number): [number, number] {
  const dx = state.opponentPosition[0] - state.position[0];
  const dz = state.opponentPosition[2] - state.position[2];
  const sinR = Math.sin(rotY);
  const cosR = Math.cos(rotY);
  // Actor local +X (right) vector in world XZ
  const localX = dx * cosR - dz * sinR;
  const localZ = dx * sinR + dz * cosR;
  const yawAngle = Math.atan2(localX, Math.max(0.25, Math.abs(localZ)));
  const focus = state.expression === 'hit_shock' ? 0.15 : 1.0;
  const microX = Math.sin(state.localFrame * 0.11 + hashSeed(state.id)) * 0.04 * focus;
  const microY = Math.cos(state.localFrame * 0.08) * 0.025 * focus;
  const gx = Math.max(-0.55, Math.min(0.55, yawAngle * 0.42 + microX));
  const gy = Math.max(-0.25, Math.min(0.25, microY));
  return [gx, gy];
}

export const CombatActorAdapter: React.FC<CombatActorAdapterProps> = ({
  dna,
  state,
  rawFrame,
  fps,
  vfxAnimTime,
  enableTrails = true,
  celProfile,
  mouthOverride,
  eyeOverride,
  browOverride,
  awakeningFlash = 0,
}) => {
  const rootRef = useRef<THREE.Group | null>(null);
  const camera = useThree((s) => s.camera);
  const {width: videoWidth, height: videoHeight} = useSafeVideoDimensions();
  const weapon = getWeaponById(state.weapon);
  const theme = getElementTheme(state.element);
  const actorSeed = useMemo(() => hashSeed(state.id), [state.id]);

  // Pure deterministic combat pose evaluation via Subagent 2's choreography solver
  const poseResult = evaluateCombatMovePose(state, dna, rawFrame, fps);
  const {bodyOffset, bodyRotYOffset} = poseResult;

  // Guard grounded actors against floating hips above y = 0 (exact ActorRig leg span: 0.44 + 0.44)
  const pose = useMemo(() => {
    const rawPose = poseResult.pose;
    const isBodyGrounded = state.grounded && bodyOffset[1] <= 0.02;
    if (!isBodyGrounded || rawPose.hipsPos.y <= 0.025) {
      return rawPose;
    }
    const plant = solveFootPlant(0.88 + rawPose.hipsPos.y, 0, 0.44, 0.44, true);
    if (!plant.clamped) {
      return rawPose;
    }
    return {
      ...rawPose,
      hipsPos: {
        x: rawPose.hipsPos.x,
        y: rawPose.hipsPos.y + plant.hipAdjustmentY,
        z: rawPose.hipsPos.z,
      },
    };
  }, [bodyOffset, poseResult.pose, state.grounded]);

  const worldPos: Vec3Tuple = useMemo(
    () => [
      state.position[0] + bodyOffset[0],
      state.position[1] + bodyOffset[1],
      state.position[2] + bodyOffset[2],
    ],
    [bodyOffset, state.position],
  );
  const worldRotY = state.rotationY + bodyRotYOffset;

  const trailState = useMemo(() => {
    if (
      bodyOffset[0] === 0 &&
      bodyOffset[1] === 0 &&
      bodyOffset[2] === 0 &&
      bodyRotYOffset === 0
    ) {
      return state;
    }
    return {
      ...state,
      position: worldPos,
      rotationY: worldRotY,
    };
  }, [bodyOffset, bodyRotYOffset, state, worldPos, worldRotY]);

  // Resolve weapon holster vs drawn visibility cleanly (keep meshes permanently mounted!)
  const drawState = getWeaponDrawState(state);
  const hasWeapon = weapon.id !== 'unarmed' && weapon.kind !== 'unarmed';
  const isGauntlet = weapon.kind === 'gauntlets';
  const isHipHolster = hasWeapon && weapon.holsterSocket === 'hipScabbard' && !isGauntlet;
  const isBackHolster = hasWeapon && weapon.holsterSocket === 'backSocket';

  const showRightHandWeapon = hasWeapon && drawState.isInHand;
  const showLeftHandWeapon = hasWeapon && drawState.isInHand && weapon.offhandMesh === true;
  const showBackScabbard = isBackHolster;
  const showBackHolsterWeapon = isBackHolster && drawState.isInHolster;
  const showHipScabbard = isHipHolster;
  const showHipHolsteredBlade = isHipHolster && drawState.isInHolster;

  // Resolve facial expression + optional Wave 3 overrides (Rhubarb WAV lip-sync, eye/brow cues)
  const face = resolveCombatFace(state.expression);
  const allowBlink =
    state.move === 'idle_combat_stance' &&
    state.expression !== 'hit_shock' &&
    state.expression !== 'battle_snarl' &&
    state.expression !== 'grit_teeth' &&
    state.hitFlashIntensity <= 0.01 &&
    state.smearIntensity <= 0.05 &&
    !state.eyeTrailActive &&
    state.elementCharge < 0.25;
  const eyeMode: EyeMode =
    eyeOverride ??
    (allowBlink && shouldAutoBlink(rawFrame, actorSeed % 53) ? 'blink' : face.eye);
  const browMode: BrowMode = browOverride ?? face.brow;
  const mouthMode: MouthCue = mouthOverride ?? face.mouth;
  const gaze = computeCombatGaze(trailState, worldRotY);

  const emissiveEyes = useMemo(
    () => ({
      enabled: state.eyeGlowEnabled && state.eyeGlowIntensity > 0.04,
      colorHex: state.eyeGlowHex || theme.primaryHex,
      intensity: state.eyeGlowIntensity,
    }),
    [state.eyeGlowEnabled, state.eyeGlowHex, state.eyeGlowIntensity, theme.primaryHex],
  );

  // Wave 3 cel-shading GPU resources (created cleanly only when celProfile is active & disposed on unmount)
  const celEnabled = Boolean(celProfile?.enabled);
  const celSteps = Math.max(2, Math.min(8, Math.round(celProfile?.rampSteps ?? 3)));
  const outlineEnabled = celEnabled && (celProfile?.outlineThicknessPx ?? 0) > 0.01;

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
      celProfile?.outlineHex ?? '#0b0e17',
      celProfile?.outlineThicknessPx ?? 2.0,
      videoWidth,
      videoHeight,
    );
    // Keep one ShaderMaterial alive while cel is enabled; uniforms update without recompiling.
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

  const skinHex = useMemo(() => scratchColor(56).set(dna.palette.skin).getHex(), [dna.palette.skin]);
  const hairHex = useMemo(() => scratchColor(57).set(dna.palette.hair).getHex(), [dna.palette.hair]);

  // Synchronize AnimeCelMaterial, FaceShadowRamp, InvertedHullOutline, AntiWashoutGuard & hit-flash
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const visitedInit = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.__isOutline === true) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!(mat instanceof THREE.MeshStandardMaterial) || visitedInit.has(mat)) continue;
        visitedInit.add(mat);

        // Snapshot true unmodified base color & emissive once before any shader/flash mutation
        if (mat.userData.__origColorHex === undefined) {
          mat.userData.__origColorHex = mat.color.getHex();
        }
        let origEmissive = obj.userData.__origEmissive as StoredEmissive | undefined;
        if (!origEmissive) {
          origEmissive = mat.userData.__origEmissive as StoredEmissive | undefined;
        }
        if (!origEmissive) {
          origEmissive = {
            emissiveHex: mat.emissive.getHex(),
            emissiveIntensity: mat.emissiveIntensity,
          };
          mat.userData.__origEmissive = origEmissive;
        }
        obj.userData.__origEmissive = origEmissive;
      }
    });

    const isSkinMaterial = (mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): boolean => {
      if (mesh.userData.__isSkin === true || mat.userData.__isSkin === true) return true;
      const baseHex =
        typeof mat.userData.__origColorHex === 'number'
          ? mat.userData.__origColorHex
          : mat.color.getHex();
      return colorHexMatches(baseHex, skinHex);
    };

    const isSkinOrHairMaterial = (mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): boolean => {
      if (isSkinMaterial(mesh, mat)) return true;
      const baseHex =
        typeof mat.userData.__origColorHex === 'number'
          ? mat.userData.__origColorHex
          : mat.color.getHex();
      return colorHexMatches(baseHex, hairHex);
    };

    // 1. Apply/update 3-band AnimeCelMaterial across actor subtree
    if (celProfile && celGradientTexture) {
      applyAnimeCelToActorSubtree(
        root,
        celProfile,
        theme.primaryHex,
        isSkinMaterial,
        celGradientTexture,
      );
    } else if (celProfile && !celProfile.enabled) {
      applyAnimeCelToActorSubtree(root, celProfile, theme.primaryHex, isSkinMaterial);
    }

    // 2. Stabilize 2D face decal plane & angle-aware facial rim boost
    let facePlaneMesh: THREE.Mesh | null = null;
    root.traverse((obj) => {
      if (facePlaneMesh || !(obj instanceof THREE.Mesh)) return;
      if (obj.userData.__isOutline === true) return;
      if (obj.userData.__isFaceDecal === true) {
        facePlaneMesh = obj;
        return;
      }
      if (
        obj.geometry instanceof THREE.PlaneGeometry &&
        obj.material instanceof THREE.MeshBasicMaterial &&
        obj.material.transparent &&
        obj.material.map &&
        obj.material.blending === THREE.NormalBlending &&
        obj.material.toneMapped !== false
      ) {
        facePlaneMesh = obj;
      }
    });

    const flash = clamp01(state.hitFlashIntensity);
    const awakening = clamp01(awakeningFlash);
    const faceStability = celProfile?.faceShadowStability ?? 0;

    if (facePlaneMesh && celEnabled) {
      applyFaceShadowStabilizer(facePlaneMesh, faceStability);
      const headFwd = scratchVec3(40).set(Math.sin(worldRotY), 0, Math.cos(worldRotY)).normalize();
      const headWorld = scratchVec3(41).set(
        worldPos[0],
        worldPos[1] + (1.1 + dna.proportions.torsoHeight) * dna.scale,
        worldPos[2],
      );
      const toCam = scratchVec3(42).copy(camera.position).sub(headWorld);
      const camDist = toCam.length();
      const viewDotForward =
        camDist > 0.001 ? toCam.divideScalar(camDist).dot(headFwd) : 0.7;

      const faceBoost = computeFaceRimBoost({
        viewDotForward,
        stability: faceStability,
        baseRimStrength: celProfile?.rimStrength ?? 0.65,
        hitFlashIntensity: flash,
        awakeningFlash: awakening,
      });

      const parent = (facePlaneMesh as THREE.Mesh).parent;
      if (parent) {
        for (let i = 0; i < parent.children.length; i++) {
          const sib = parent.children[i];
          if (!(sib instanceof THREE.Mesh) || sib.userData.__isSkin !== true) continue;
          const sibMats = Array.isArray(sib.material) ? sib.material : [sib.material];
          for (let m = 0; m < sibMats.length; m++) {
            const sibMat = sibMats[m];
            if (sibMat instanceof THREE.MeshStandardMaterial) {
              const sibBaseRim =
                (sibMat.userData.__celBaseRimStrength as number | undefined) ??
                celProfile?.rimStrength ??
                0.65;
              const resolvedFaceRim = Math.max(sibBaseRim, faceBoost.rimStrength);
              sibMat.userData.__celDynamicBaseRim = resolvedFaceRim;
              updateAnimeCelUniforms(sibMat, {
                rimStrength: resolvedFaceRim,
                shadowFloorLift: faceBoost.shadowLift,
              });
            }
          }
        }
      }
    }

    // 3. Synchronize InvertedHullOutline uniforms & pooled sibling meshes
    if (outlineMaterial && celProfile) {
      updateInvertedHullOutlineMaterial(
        outlineMaterial,
        celProfile.outlineHex,
        celProfile.outlineThicknessPx,
        videoWidth,
        videoHeight,
      );
      syncActorInvertedHullOutlines(root, outlineMaterial, outlineEnabled);
    } else {
      cleanupActorInvertedHullOutlines(root);
    }

    // 4. Hit-flash & VFX rim tint with AntiWashoutGuard (preserving Wave 2B when celProfile unset)
    const rim = clamp01(state.rimTintIntensity);
    const white = scratchColor(60).setHex(0xffffff);
    const rimCol = scratchColor(61).set(state.rimTintHex || theme.primaryHex);
    const themeCoreCol = scratchColor(62).set(theme.coreHex);
    const origColorScratch = scratchColor(63);
    const outColorScratch = scratchColor(54);
    const outEmissiveScratch = scratchColor(55);

    const hitFlashMode = celProfile
      ? celProfile.hitFlashMode ?? 'rim_preserved'
      : 'classic_white';
    const effectiveFlash = clamp01(Math.max(flash, awakening * 0.45));
    const visitedMats = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.__isOutline === true) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        if (visitedMats.has(mat)) continue;
        visitedMats.add(mat);

        const orig = (obj.userData.__origEmissive ?? mat.userData.__origEmissive) as StoredEmissive;
        const origColorHex =
          typeof mat.userData.__origColorHex === 'number'
            ? mat.userData.__origColorHex
            : mat.color.getHex();
        origColorScratch.setHex(origColorHex);

        const baseRimHex = (mat.userData.__celBaseRimHex as string | undefined) ?? theme.primaryHex;
        const baseRimStrength =
          (mat.userData.__celDynamicBaseRim as number | undefined) ??
          (mat.userData.__celBaseRimStrength as number | undefined) ??
          celProfile?.rimStrength ??
          0.65;

        if (effectiveFlash > 0.01) {
          if (hitFlashMode === 'rim_preserved') {
            const flashRes = computeRimPreservedHitFlash(
              effectiveFlash,
              origColorScratch,
              orig.emissiveHex,
              orig.emissiveIntensity,
              outColorScratch,
              outEmissiveScratch,
            );
            mat.color.copy(outColorScratch);
            mat.emissive.copy(outEmissiveScratch);
            mat.emissiveIntensity = flashRes.emissiveIntensity;

            if (celEnabled) {
              const flashTint =
                awakening > flash ? themeCoreCol : white;
              const rimSurgeCol = scratchColor(53).set(baseRimHex).lerp(flashTint, effectiveFlash * 0.92);
              updateAnimeCelUniforms(mat, {
                rimColorHex: `#${rimSurgeCol.getHexString()}`,
                rimStrength: baseRimStrength + effectiveFlash * 2.35,
              });
            }
          } else {
            mat.color.copy(origColorScratch);
            mat.emissive.setHex(orig.emissiveHex).lerp(white, effectiveFlash);
            mat.emissiveIntensity = lerp(orig.emissiveIntensity, 1.55, effectiveFlash);
          }
        } else if (rim > 0.01 || awakening > 0.01) {
          mat.color.copy(origColorScratch);
          const effectiveRim = clamp01(Math.max(rim, awakening * 0.85));
          const activeTint = awakening > rim ? themeCoreCol : rimCol;

          if (celProfile) {
            const isSkinOrHair = isSkinOrHairMaterial(obj, mat);
            const clamped = clampVfxTintForMaterial(
              origColorScratch,
              activeTint,
              effectiveRim,
              celProfile,
              isSkinOrHair,
            );
            mat.emissive.setHex(orig.emissiveHex).lerp(activeTint, clamped.blend);
            mat.emissiveIntensity = orig.emissiveIntensity + clamped.emissiveGain;

            if (celEnabled) {
              const rimDynCol = scratchColor(53)
                .set(baseRimHex)
                .lerp(activeTint, clamp01(effectiveRim * 0.72));
              updateAnimeCelUniforms(mat, {
                rimColorHex: `#${rimDynCol.getHexString()}`,
                rimStrength: baseRimStrength + effectiveRim * 0.6 + awakening * 1.1,
              });
            }
          } else {
            // Subtle elemental whisper only — preserves olive sweater, crimson scarf, hair & black saya!
            const blendAmt = clamp01(rim * 0.14);
            mat.emissive.setHex(orig.emissiveHex).lerp(rimCol, blendAmt);
            mat.emissiveIntensity = orig.emissiveIntensity + rim * 0.055;
          }
        } else {
          mat.color.copy(origColorScratch);
          mat.emissive.setHex(orig.emissiveHex);
          mat.emissiveIntensity = orig.emissiveIntensity;
          if (celEnabled && mat.userData.__celPatched === true) {
            updateAnimeCelUniforms(mat, {
              rimColorHex: baseRimHex,
              rimStrength: baseRimStrength,
            });
          }
        }
      }
    });
  }, [
    awakeningFlash,
    camera.position,
    celEnabled,
    celGradientTexture,
    celProfile,
    dna.id,
    dna.proportions.torsoHeight,
    dna.scale,
    emissiveEyes.enabled,
    hairHex,
    outlineEnabled,
    outlineMaterial,
    skinHex,
    state.hitFlashIntensity,
    state.rimTintHex,
    state.rimTintIntensity,
    theme.coreHex,
    theme.primaryHex,
    videoHeight,
    videoWidth,
    weapon.id,
    worldPos,
    worldRotY,
  ]);

  const handPose = useMemo(() => {
    if (drawState.isInHand && hasWeapon) {
      return isGauntlet ? 'fist_brace' : 'sword_grip';
    }
    if (
      state.move === 'punch_3hit_combo' ||
      state.move === 'uppercut_launch' ||
      state.move === 'guard_block' ||
      state.move === 'power_up_charge'
    ) {
      return 'fist_brace';
    }
    return 'relaxed';
  }, [drawState.isInHand, hasWeapon, isGauntlet, state.move]);

  // Exact ActorRig right/left hand & back weapon socket mounts (always mounted; toggled with visible)
  // WeaponMesh applies WEAPON_GRIP_LOCAL and getHolsterPose internally, so no extra wrapper offsets!
  const rightHandSocketChild = (
    <group visible={showRightHandWeapon}>
      <WeaponMesh
        weapon={weapon}
        element={state.element}
        charge={state.elementCharge}
        time={vfxAnimTime}
        mode="hand"
        side="right"
      />
    </group>
  );

  const leftHandSocketChild = (
    <group visible={showLeftHandWeapon}>
      <WeaponMesh
        weapon={weapon}
        element={state.element}
        charge={state.elementCharge}
        time={vfxAnimTime}
        mode="hand"
        side="left"
      />
    </group>
  );

  const backSocketChild = (
    <group visible={showBackScabbard}>
      <group userData={{__skipOutline: true}}>
        <ScabbardMesh weapon={weapon} drawProgress={drawState.drawProgress} />
      </group>
      <group visible={showBackHolsterWeapon}>
        <WeaponMesh
          weapon={weapon}
          element={state.element}
          charge={0}
          time={vfxAnimTime}
          mode="holstered"
        />
      </group>
    </group>
  );

  return (
    <group name={`combat_actor_${state.id}`}>
      {/* Root wrapper traversed by cel-shading, outlines, hit-flash & anti-washout tint */}
      <group ref={rootRef}>
        <ActorRig
          dna={dna}
          position={worldPos}
          rotationY={worldRotY}
          pose={pose}
          eye={eyeMode}
          brow={browMode}
          mouth={mouthMode}
          gaze={gaze}
          handPose={handPose}
          emissiveEyes={emissiveEyes}
          leftHandSocketChild={leftHandSocketChild}
          rightHandSocketChild={rightHandSocketChild}
          backSocketChild={backSocketChild}
        />

        {/* Hip-tracked katana scabbard + holstered blade matching ActorRig exact hips pivot */}
        <group
          position={worldPos}
          rotation={[0, worldRotY, 0]}
          scale={[dna.scale, dna.scale, dna.scale]}
          visible={showHipScabbard}
        >
          <group
            position={[pose.hipsPos.x, 0.94 + pose.hipsPos.y, pose.hipsPos.z]}
            rotation={[pose.hipsRot.x, pose.hipsRot.y, pose.hipsRot.z]}
          >
            <group userData={{__skipOutline: true}}>
              <ScabbardMesh weapon={weapon} drawProgress={drawState.drawProgress} />
            </group>
            <group visible={showHipHolsteredBlade}>
              <WeaponMesh
                weapon={weapon}
                element={state.element}
                charge={0}
                time={vfxAnimTime}
                mode="holstered"
              />
            </group>
          </group>
        </group>
      </group>

      {/* Permanently mounted ghost afterimages, directional smear arcs & blazing eye trails */}
      {enableTrails && (
        <SmearAndAfterimage
          dna={dna}
          state={trailState}
          rawFrame={rawFrame}
          fps={fps}
          vfxAnimTime={vfxAnimTime}
        />
      )}
    </group>
  );
};
