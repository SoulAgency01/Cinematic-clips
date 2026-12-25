import React from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {BiomeDNA, BiomeStructureSpec} from '../world/types';
import {CompiledFrameState, Vec3Tuple} from './types';
import {evaluateCameraShake} from './CameraShake';
import {evaluateCombatMovePose} from './CombatChoreography';
import {CHARACTER_DNA_MAP} from './CombatCore';
import {WEAPON_GRIP_LOCAL} from './weapons/WeaponMesh';

export type CombatDebugZoomTarget = 'none' | 'renn_weapon_grip' | 'parry_midpoint';

export interface CombatCameraProps {
  frameState: CompiledFrameState;
  biome: BiomeDNA;
  debugZoomTarget?: CombatDebugZoomTarget;
}

interface ObstacleCylinder {
  x: number;
  z: number;
  radius: number;
  height: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function normalizeXZ(dx: number, dz: number): [number, number] {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return [0, 1];
  return [dx / len, dz / len];
}

function collectObstacleCylinders(biome: BiomeDNA): ObstacleCylinder[] {
  const archScale = biome.architecture.scale || 1;
  const obstacles: ObstacleCylinder[] = [];

  for (const spec of biome.architecture.structures as BiomeStructureSpec[]) {
    const px = spec.position[0] * archScale;
    const pz = spec.position[2] * archScale;
    const height = (spec.height ?? 7.0) * archScale;

    if (spec.kind === 'pillar' || spec.kind === 'pillar_chipped') {
      const w = (spec.width ?? 1.0) * archScale;
      obstacles.push({
        x: px,
        z: pz,
        radius: Math.max(0.68 * archScale, w * 0.68),
        height,
      });
    } else if (spec.kind === 'townhouse') {
      const footprint = Math.max(spec.width ?? 3.5, spec.depth ?? 3.2) * archScale;
      obstacles.push({
        x: px,
        z: pz,
        radius: footprint * 0.54,
        height,
      });
    } else if (spec.kind === 'brazier') {
      // Guard foreground braziers (e.g. grand_arena ring at r=5.4m) so bowls/stems never clip the lens
      obstacles.push({
        x: px,
        z: pz,
        radius: 0.78 * archScale,
        height: 3.1 * archScale,
      });
    } else if (spec.kind === 'cavern_rib') {
      const w = (spec.width ?? 1.2) * archScale;
      obstacles.push({
        x: px,
        z: pz,
        radius: Math.max(0.65 * archScale, w * 0.62),
        height,
      });
    } else if (spec.kind === 'gothic_arch') {
      // Model the left/right arch piers individually so cameras can cleanly shoot through the center opening.
      const spanHalf = Math.max(1.1, ((spec.width ?? 4.6) * 0.5 - 0.52) * archScale);
      const rotY = spec.rotationY ?? 0;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      const pierRadius = Math.max(0.58 * archScale, (spec.depth ?? 1.2) * 0.45 * archScale);
      obstacles.push({
        x: px + rightX * spanHalf,
        z: pz + rightZ * spanHalf,
        radius: pierRadius,
        height,
      });
      obstacles.push({
        x: px - rightX * spanHalf,
        z: pz - rightZ * spanHalf,
        radius: pierRadius,
        height,
      });
    } else if (spec.kind === 'colonnade_span') {
      const spanHalf = Math.max(0.9, ((spec.width ?? 3.6) * 0.44) * archScale);
      const rotY = spec.rotationY ?? 0;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      const pierRadius = 0.62 * archScale;
      obstacles.push({
        x: px + rightX * spanHalf,
        z: pz + rightZ * spanHalf,
        radius: pierRadius,
        height,
      });
      obstacles.push({
        x: px - rightX * spanHalf,
        z: pz - rightZ * spanHalf,
        radius: pierRadius,
        height,
      });
    }
  }

  return obstacles;
}

/**
 * Returns the earliest intersection parameter t in [0.05..0.99] along XZ ray
 * focus -> cam against a padded obstacle cylinder, or null if unobstructed.
 */
function segmentCircleHitT(
  fx: number,
  fz: number,
  cx: number,
  cz: number,
  ox: number,
  oz: number,
  radius: number,
): number | null {
  const dx = cx - fx;
  const dz = cz - fz;
  const a = dx * dx + dz * dz;
  if (a < 1e-6) return null;

  const mx = fx - ox;
  const mz = fz - oz;
  const b = 2 * (mx * dx + mz * dz);
  const c = mx * mx + mz * mz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) / (2 * a);
  const t2 = (-b + sqrtDisc) / (2 * a);

  if (t1 >= 0.05 && t1 <= 0.99) return t1;
  if (t2 >= 0.05 && t2 <= 0.99 && c < 0) return 0.99;
  return null;
}

function isLineOfSightClear(
  focus: Vec3Tuple,
  camPos: Vec3Tuple,
  obstacles: ObstacleCylinder[],
): {clear: boolean; nearestT: number} {
  const maxY = Math.max(focus[1], camPos[1]);
  let nearestT = Infinity;

  for (const ob of obstacles) {
    if (maxY > ob.height + 0.5 && camPos[1] > ob.height + 0.25) {
      continue;
    }
    // Check both ray intersection and endpoint containment with soft camera-lens padding
    const paddedR = ob.radius + 0.62;
    const hitT = segmentCircleHitT(focus[0], focus[2], camPos[0], camPos[2], ob.x, ob.z, paddedR);
    if (hitT !== null && hitT < nearestT) {
      nearestT = hitT;
    }
    const endDist = Math.hypot(camPos[0] - ob.x, camPos[2] - ob.z);
    if (endDist < paddedR) {
      nearestT = Math.min(nearestT, 0.72);
    }
  }

  return {clear: nearestT === Infinity, nearestT};
}

/**
 * Mandatory Pillar/Obstacle Occlusion Guard:
 * 1) Clamps camera horizontal radius inside combatClearRadius + 1.35 (except high overhead).
 * 2) Checks segment focus -> cam against every perimeter pillar/townhouse/rib/arch pier.
 * 3) If occluded, smoothly deflects azimuthally toward nearest clear gap or pulls slightly inward.
 */
function guardCameraAgainstObstacles(
  focus: Vec3Tuple,
  rawCamPos: Vec3Tuple,
  biome: BiomeDNA,
): Vec3Tuple {
  const obstacles = collectObstacleCylinders(biome);
  // Keep camera comfortably inside the perimeter pillar ring (grand_arena pillars at r=7.4m)
  // while widening past combatClearRadius+1.35 for full-body 9:16 framing.
  const maxClearR = Math.min(6.45, biome.combatClearRadius + 2.95);
  const isHighOverhead = rawCamPos[1] >= 5.2;

  let cx = rawCamPos[0];
  let cy = rawCamPos[1];
  let cz = rawCamPos[2];

  // 1) Clamp inside clear perimeter ring (prevents backing behind columns!)
  if (!isHighOverhead) {
    const r = Math.hypot(cx, cz);
    if (r > maxClearR && r > 1e-4) {
      const s = maxClearR / r;
      cx *= s;
      cz *= s;
    }
  }

  const candidate: Vec3Tuple = [cx, cy, cz];
  const initialCheck = isLineOfSightClear(focus, candidate, obstacles);
  if (initialCheck.clear) {
    return candidate;
  }

  // 2) Probe symmetric azimuthal offsets around focusPoint for nearest clear gap
  const relX = cx - focus[0];
  const relZ = cz - focus[2];
  const baseDist = Math.hypot(relX, relZ);
  const baseAngle = Math.atan2(relX, relZ);
  const deflectCandidates = [0.24, -0.24, 0.48, -0.48, 0.76, -0.76, 1.05, -1.05, 1.35, -1.35];

  for (const delta of deflectCandidates) {
    const ang = baseAngle + delta;
    let tx = focus[0] + Math.sin(ang) * baseDist;
    let tz = focus[2] + Math.cos(ang) * baseDist;

    if (!isHighOverhead) {
      const tr = Math.hypot(tx, tz);
      if (tr > maxClearR && tr > 1e-4) {
        const ts = maxClearR / tr;
        tx *= ts;
        tz *= ts;
      }
    }

    const testPos: Vec3Tuple = [tx, cy, tz];
    if (isLineOfSightClear(focus, testPos, obstacles).clear) {
      return testPos;
    }
  }

  // 3) Fallback: pull straight inward right in front of the nearest occluding obstacle
  const safeDist = Math.max(1.85, baseDist * Math.max(0.45, initialCheck.nearestT - 0.16));
  const [dirX, dirZ] = normalizeXZ(relX, relZ);
  return [
    focus[0] + dirX * safeDist,
    Math.max(0.42, cy + 0.12),
    focus[2] + dirZ * safeDist,
  ];
}

interface RawCameraPose {
  pos: Vec3Tuple;
  look: Vec3Tuple;
  fov: number;
  dutchDeg: number;
}

function evaluateCueCamera(frameState: CompiledFrameState): RawCameraPose {
  const ct = frameState.cameraTarget;
  const p = ct.primaryPos;
  const s = ct.secondaryPos;
  const focus = ct.focusPoint;
  const t = clamp(ct.beatProgress, 0, 1);
  const tSmooth = easeInOutCubic(t);
  const camTime = frameState.cameraAnimTime;

  // Orthogonal horizontal axis perpendicular to duel line (keeps both fighters readable in 9:16)
  const [lineX, lineZ] = normalizeXZ(s[0] - p[0], s[2] - p[2]);
  // Right perpendicular in XZ plane
  const sideX = -lineZ;
  const sideZ = lineX;
  const fighterSep = Math.hypot(s[0] - p[0], s[2] - p[2]);

  // Keep camera primarily in front (+Z side) when duel runs mostly left-right for consistent cinema continuity
  const flipSign = sideZ < -0.15 ? -1 : 1;
  const perpX = sideX * flipSign;
  const perpZ = sideZ * flipSign;

  switch (ct.cue) {
    case 'wide_duel': {
      // Wide 9:16 hero framing capturing King + roaring 5-layer vortex + overhead Solar Orb
      const dist = clamp(5.85 + fighterSep * 0.28, 5.85, 6.42) - tSmooth * 0.22;
      const sway = (tSmooth - 0.5) * 0.72;
      return {
        pos: [
          focus[0] + perpX * dist + lineX * sway,
          lerp(1.55, 1.48, tSmooth),
          focus[2] + perpZ * dist + lineZ * sway,
        ],
        look: [lerp(p[0], focus[0], 0.38), 1.92, lerp(p[2], focus[2], 0.38)],
        fov: 55,
        dutchDeg: lerp(-1.0, 0.7, tSmooth),
      };
    }

    case 'whip_pan': {
      const whip = easeOutExpo(clamp(t * 1.4, 0, 1));
      const ang = lerp(-0.55, -0.18, whip);
      const dist = lerp(5.95, 5.45, whip);
      const dirX = perpX * Math.cos(ang) + lineX * Math.sin(ang);
      const dirZ = perpZ * Math.cos(ang) + lineZ * Math.sin(ang);
      return {
        pos: [focus[0] + dirX * dist, lerp(1.55, 1.38, whip), focus[2] + dirZ * dist],
        look: [
          lerp(p[0], focus[0], whip),
          1.22,
          lerp(p[2], focus[2], whip),
        ],
        fov: lerp(54, 52, whip),
        dutchDeg: lerp(-3.6, 1.2, whip) * (1 - t * 0.4),
      };
    }

    case 'orbit_hitstop': {
      // Smooth real-time 9:16 orbit around frozen steel-on-steel clash midpoint!
      const orbitRate = ct.isHitstop ? 1.35 : 0.6;
      const baseAngle = Math.atan2(perpX, perpZ) + (ct.isHitstop ? 0.14 : -0.18);
      const theta = baseAngle + Math.sin(camTime * 0.85) * 0.16 + t * 0.65 + (ct.isHitstop ? ct.hitstopProgress * 0.45 * orbitRate : 0);
      const dist = ct.isHitstop ? 4.95 : lerp(5.55, 5.05, tSmooth);
      return {
        pos: [
          focus[0] + Math.sin(theta) * dist,
          lerp(1.38, 1.48, tSmooth) + Math.sin(camTime * 1.3) * 0.06,
          focus[2] + Math.cos(theta) * dist,
        ],
        look: [focus[0], 1.26, focus[2]],
        fov: 49,
        dutchDeg: ct.isHitstop ? -2.8 + ct.hitstopProgress * 1.4 : ct.dutchDeg * 0.65,
      };
    }

    case 'dutch_dash': {
      const dist = lerp(5.35, 4.75, easeOutExpo(t));
      const trackX = p[0];
      const trackZ = p[2];
      return {
        pos: [
          trackX + perpX * dist + lineX * lerp(1.45, 0.72, tSmooth),
          lerp(1.24, 1.32, tSmooth),
          trackZ + perpZ * dist + lineZ * lerp(1.45, 0.72, tSmooth),
        ],
        look: [trackX + lineX * 0.22, 1.18, trackZ + lineZ * 0.22],
        fov: lerp(54, 51, tSmooth),
        dutchDeg: clamp(ct.dutchDeg !== 0 ? ct.dutchDeg : 6.0, -7.5, 7.5),
      };
    }

    case 'low_hero': {
      const hasAuraStand = frameState.activeVfx.some((v) => v.cue === 'aura_stand');
      if (hasAuraStand) {
        // Pull camera cleanly on front-LEFT-3/4 side of caster (clear of opponent on the right!)
        const [fX, fZ] = normalizeXZ(ct.attackerForward[0], ct.attackerForward[2]);
        const rX = -fZ;
        const rZ = fX;
        const standX = p[0] - fX * 0.52;
        const standZ = p[2] - fZ * 0.52;
        const camDirX = fX * 0.90 - rX * 0.44;
        const camDirZ = fZ * 0.90 - rZ * 0.44;
        const normD = normalizeXZ(camDirX, camDirZ);
        return {
          pos: [standX + normD[0] * 6.05, 1.22, standZ + normD[1] * 6.05],
          look: [standX, 2.38, standZ],
          fov: 60,
          dutchDeg: -1.1,
        };
      }
      const dist = lerp(5.75, 5.25, tSmooth);
      const sideBias = 0.28;
      const dirX = perpX * Math.cos(sideBias) - lineX * Math.sin(sideBias);
      const dirZ = perpZ * Math.cos(sideBias) - lineZ * Math.sin(sideBias);
      const lookTargetX = lerp(p[0], focus[0], 0.42);
      const lookTargetZ = lerp(p[2], focus[2], 0.42);
      return {
        pos: [
          lookTargetX + dirX * dist,
          lerp(1.22, 1.32, tSmooth),
          lookTargetZ + dirZ * dist,
        ],
        look: [lookTargetX, 1.05, lookTargetZ],
        fov: 53,
        dutchDeg: -1.8,
      };
    }

    case 'beam_clash': {
      const dist = 6.25;
      const pan = Math.sin(t * Math.PI) * 0.45;
      return {
        pos: [
          focus[0] + perpX * dist + lineX * pan,
          lerp(1.48, 1.62, tSmooth),
          focus[2] + perpZ * dist + lineZ * pan,
        ],
        look: [focus[0], 1.24, focus[2]],
        fov: 55,
        dutchDeg: lerp(-2.2, 1.6, tSmooth),
      };
    }

    case 'judgment_split': {
      const dist = lerp(5.85, 5.15, tSmooth);
      const swing = (tSmooth - 0.5) * 0.85;
      return {
        pos: [
          focus[0] + perpX * dist + lineX * swing,
          lerp(1.72, 1.26, tSmooth),
          focus[2] + perpZ * dist + lineZ * swing,
        ],
        look: [focus[0], 1.22, focus[2]],
        fov: lerp(53, 49, tSmooth),
        dutchDeg: lerp(4.2, -3.2, tSmooth),
      };
    }

    case 'aftermath_push': {
      // Frame front-3/4 hero side of winner so smirk, blazing eyes, katana sheathe & floor scars shine!
      const [fX, fZ] = normalizeXZ(ct.attackerForward[0], ct.attackerForward[2]);
      const rX = -fZ;
      const rZ = fX;
      const dist = lerp(5.25, 4.35, tSmooth);
      const norm = normalizeXZ(fX * 0.72 + rX * 0.68, fZ * 0.72 + rZ * 0.68);
      return {
        pos: [
          p[0] + norm[0] * dist,
          lerp(1.42, 1.28, tSmooth),
          p[2] + norm[1] * dist,
        ],
        look: [p[0] + fX * 0.15, 0.98, p[2] + fZ * 0.15],
        fov: lerp(52, 48, tSmooth),
        dutchDeg: lerp(-0.9, -0.2, tSmooth),
      };
    }
  }
}

function computeDebugZoomPose(
  frameState: CompiledFrameState,
  target: Exclude<CombatDebugZoomTarget, 'none'>,
): RawCameraPose | null {
  if (target === 'renn_weapon_grip') {
    const actor =
      frameState.actorStates['renn'] ??
      Object.values(frameState.actorStates).find((a) => a.characterId === 'renn') ??
      Object.values(frameState.actorStates)[0];
    if (!actor) return null;

    const dna = CHARACTER_DNA_MAP[actor.characterId] ?? CHARACTER_DNA_MAP['renn'];
    const {pose, bodyOffset, bodyRotYOffset} = evaluateCombatMovePose(actor, dna, actor.localFrame, 30);

    // Exact ActorRig.tsx FK chain to WEAPON_GRIP_LOCAL inside curled right fingers!
    const mk = (pos: [number, number, number], rot: [number, number, number], sc = 1) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(pos[0], pos[1], pos[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ')),
        new THREE.Vector3(sc, sc, sc),
      );
    const mat = mk(
      [actor.position[0] + bodyOffset[0], actor.position[1] + bodyOffset[1], actor.position[2] + bodyOffset[2]],
      [0, actor.rotationY + bodyRotYOffset, 0],
      dna.scale,
    )
      .multiply(mk([pose.hipsPos.x, 0.94 + pose.hipsPos.y, pose.hipsPos.z], [pose.hipsRot.x, pose.hipsRot.y, pose.hipsRot.z]))
      .multiply(mk([0, 0.12, 0], [pose.spineRot.x, pose.spineRot.y, pose.spineRot.z]))
      .multiply(mk([0, 0, 0], [pose.chestRot.x, pose.chestRot.y, pose.chestRot.z]))
      .multiply(mk([dna.proportions.shoulderWidth, 0.72, 0], [pose.rightShoulderRot.x, pose.rightShoulderRot.y, pose.rightShoulderRot.z]))
      .multiply(mk([0, -0.36, 0], [pose.rightForearmRot.x, 0, 0]))
      .multiply(mk([0, -0.33, 0.02], [pose.rightWristRot.x, pose.rightWristRot.y, pose.rightWristRot.z]));

    const gripPos = new THREE.Vector3(WEAPON_GRIP_LOCAL[0], WEAPON_GRIP_LOCAL[1], WEAPON_GRIP_LOCAL[2]).applyMatrix4(mat);
    const yaw = actor.rotationY + bodyRotYOffset;
    // Shoot from the outer-front-right side facing cleanly toward the curled palm & katana tsuba
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    return {
      pos: [
        gripPos.x + rightX * 0.92 + fwdX * 0.58,
        gripPos.y + 0.16,
        gripPos.z + rightZ * 0.92 + fwdZ * 0.58,
      ],
      look: [gripPos.x, gripPos.y, gripPos.z],
      fov: 38,
      dutchDeg: 0,
    };
  }

  if (target === 'parry_midpoint') {
    const clashPoint = frameState.activeClashes[0]?.point ?? frameState.cameraTarget.focusPoint;
    const [lineX, lineZ] = normalizeXZ(
      frameState.cameraTarget.secondaryPos[0] - frameState.cameraTarget.primaryPos[0],
      frameState.cameraTarget.secondaryPos[2] - frameState.cameraTarget.primaryPos[2],
    );
    const perpX = -lineZ;
    const perpZ = lineX;
    const sign = perpZ < -0.15 ? -1 : 1;
    return {
      pos: [
        clashPoint[0] + perpX * sign * 1.48 + lineX * 0.22,
        clashPoint[1] + 0.14,
        clashPoint[2] + perpZ * sign * 1.48 + lineZ * 0.22,
      ],
      look: clashPoint,
      fov: 34,
      dutchDeg: 0,
    };
  }

  return null;
}

/**
 * Pure deterministic Three.js combat camera rig with:
 * - All 8 CameraCueKinds (including smooth real-time orbit during frozen hitstop)
 * - Snappy +7..10 deg Impact FOV Punch
 * - Trauma^2 deterministic camera shake
 * - Mandatory pillar/obstacle line-of-sight occlusion guard
 * - Debug macro zoom targets for weapon-grip and parry-midpoint QA stills
 */
export const CombatCamera: React.FC<CombatCameraProps> = ({
  frameState,
  biome,
  debugZoomTarget = 'none',
}) => {
  const {camera} = useThree();

  const debugPose =
    debugZoomTarget !== 'none' ? computeDebugZoomPose(frameState, debugZoomTarget) : null;

  const basePose = debugPose ?? evaluateCueCamera(frameState);

  const guardedPos =
    debugPose !== null
      ? basePose.pos
      : guardCameraAgainstObstacles(frameState.cameraTarget.focusPoint, basePose.pos, biome);

  const shake =
    debugPose !== null
      ? {offsetX: 0, offsetY: 0, offsetZ: 0, rollRad: 0}
      : evaluateCameraShake(frameState.rawFrame, frameState.shakeTrauma, 77);

  const finalPosX = guardedPos[0] + shake.offsetX;
  const finalPosY = Math.max(0.28, guardedPos[1] + shake.offsetY);
  const finalPosZ = guardedPos[2] + shake.offsetZ;

  const finalFov =
    debugPose !== null
      ? basePose.fov
      : clamp(basePose.fov + frameState.cameraTarget.fovPunch, 28, 74);

  const totalRollRad =
    (basePose.dutchDeg * Math.PI) / 180 + shake.rollRad;

  camera.position.set(finalPosX, finalPosY, finalPosZ);
  camera.lookAt(basePose.look[0], basePose.look[1], basePose.look[2]);
  if (Math.abs(totalRollRad) > 0.0001) {
    camera.rotateZ(totalRollRad);
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    if (Math.abs(camera.fov - finalFov) > 0.01) {
      camera.fov = finalFov;
    }
    if (camera.far < 120) {
      camera.far = 120;
    }
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();

  return null;
};
