import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActorRig} from '../engine/ActorRig';
import {CharacterDNA} from '../engine/types/characterDNA';
import {resolveCombatFace} from '../engine/FaceDecalSystem';
import {shouldAutoBlink} from '../engine/MotionEngine';
import {CombatActorFrameState, Vec3Tuple} from './types';
import {getWeaponById} from './weapons/WeaponRegistry';
import {WeaponMesh, ScabbardMesh} from './weapons/WeaponMesh';
import {evaluateCombatMovePose, getWeaponDrawState} from './CombatChoreography';
import {getElementTheme} from './vfx/ElementalThemes';
import {SmearAndAfterimage} from './SmearAndAfterimage';
import {clamp01, lerp} from './math/CurveMath';
import {solveFootPlant} from './math/IKSolver';
import {hashSeed, scratchColor} from './math/ScratchPool';

export interface CombatActorAdapterProps {
  dna: CharacterDNA;
  state: CombatActorFrameState;
  rawFrame: number;
  fps: number;
  vfxAnimTime: number;
  enableTrails?: boolean;
}

interface StoredEmissive {
  emissiveHex: number;
  emissiveIntensity: number;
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
}) => {
  const rootRef = useRef<THREE.Group | null>(null);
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

  // Resolve facial expression + restrained auto-blink (calm stances only, never mid-impact)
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
  const eyeMode = allowBlink && shouldAutoBlink(rawFrame, actorSeed % 53) ? 'blink' : face.eye;
  const gaze = computeCombatGaze(trailState, worldRotY);

  const emissiveEyes = useMemo(
    () => ({
      enabled: state.eyeGlowEnabled && state.eyeGlowIntensity > 0.04,
      colorHex: state.eyeGlowHex || theme.primaryHex,
      intensity: state.eyeGlowIntensity,
    }),
    [state.eyeGlowEnabled, state.eyeGlowHex, state.eyeGlowIntensity, theme.primaryHex],
  );

  // 3-frame pure-white emissive hit-flash + subtle elemental bounce rim tint
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const flash = clamp01(state.hitFlashIntensity);
    const rim = clamp01(state.rimTintIntensity);
    const white = scratchColor(60).setHex(0xffffff);
    const rimCol = scratchColor(61).set(state.rimTintHex || theme.primaryHex);
    const visitedMats = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        if (visitedMats.has(mat)) continue;
        visitedMats.add(mat);

        // Save original emissive before any mutation so zero flash residue persists
        let orig = obj.userData.__origEmissive as StoredEmissive | undefined;
        if (!orig) {
          orig = mat.userData.__origEmissive as StoredEmissive | undefined;
        }
        if (!orig) {
          orig = {
            emissiveHex: mat.emissive.getHex(),
            emissiveIntensity: mat.emissiveIntensity,
          };
          mat.userData.__origEmissive = orig;
        }
        obj.userData.__origEmissive = orig;

        if (flash > 0.01) {
          mat.emissive.setHex(orig.emissiveHex).lerp(white, flash);
          mat.emissiveIntensity = lerp(orig.emissiveIntensity, 1.55, flash);
        } else if (rim > 0.01) {
          // Subtle elemental whisper only — preserves olive sweater, crimson scarf, hair & black saya!
          const blendAmt = clamp01(rim * 0.14);
          mat.emissive.setHex(orig.emissiveHex).lerp(rimCol, blendAmt);
          mat.emissiveIntensity = orig.emissiveIntensity + rim * 0.055;
        } else {
          mat.emissive.setHex(orig.emissiveHex);
          mat.emissiveIntensity = orig.emissiveIntensity;
        }
      }
    });
  }, [state.hitFlashIntensity, state.rimTintHex, state.rimTintIntensity, theme.primaryHex]);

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
      <ScabbardMesh weapon={weapon} drawProgress={drawState.drawProgress} />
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
      {/* Root wrapper traversed by pure-white hit-flash & dynamic rim tint */}
      <group ref={rootRef}>
        <ActorRig
          dna={dna}
          position={worldPos}
          rotationY={worldRotY}
          pose={pose}
          eye={eyeMode}
          brow={face.brow}
          mouth={face.mouth}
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
            <ScabbardMesh weapon={weapon} drawProgress={drawState.drawProgress} />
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
