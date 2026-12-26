import React from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';

import {BiomeDNA, BiomeStructureSpec} from '../../world/types';
import {CharacterDNA} from '../../engine/types/characterDNA';
import {CombatActorFrameState, CompiledFrameState, Vec3Tuple} from '../../combat/types';
import {evaluateCameraShake} from '../../combat/CameraShake';
import {evaluateCombatMovePose} from '../../combat/CombatChoreography';
import {DialogueCue, Epic45sScript} from '../types';
import {HYGIENE_CONSTANTS} from './ReactHygieneGuard';

import rennJson from '../../characters/renn.json';
import pipJson from '../../characters/pip.json';
import kingJson from '../../characters/king.json';
import vaelenJson from '../../characters/vaelen_grandmaster.json';
import malakorJson from '../../characters/malakor_demon_king.json';

const DIRECTOR_CHARACTER_MAP: Record<string, CharacterDNA> = {
  renn: rennJson as unknown as CharacterDNA,
  pip: pipJson as unknown as CharacterDNA,
  king: kingJson as unknown as CharacterDNA,
  vaelen_grandmaster: vaelenJson as unknown as CharacterDNA,
  malakor_demon_king: malakorJson as unknown as CharacterDNA,
};

export interface EpicCameraDirectorProps {
  script: Epic45sScript;
  frameState: CompiledFrameState;
  biome: BiomeDNA;
  rawFrame: number;
  fps: number;
}

export interface ObstacleCylinder {
  x: number;
  z: number;
  radius: number;
  height: number;
}

interface RawCameraPose {
  pos: Vec3Tuple;
  look: Vec3Tuple;
  fov: number;
  dutchDeg: number;
}

interface ResolvedActorAnchors {
  worldPos: Vec3Tuple;
  worldRotY: number;
  headY: number;
  chestY: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  scale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutExpo(t: number): number {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function normalizeXZ(dx: number, dz: number): [number, number] {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return [0, 1];
  return [dx / len, dz / len];
}

function resolveDna(characterId: string): CharacterDNA {
  return DIRECTOR_CHARACTER_MAP[characterId] ?? DIRECTOR_CHARACTER_MAP.renn;
}

function resolveActorAnchors(
  actor: CombatActorFrameState | undefined,
  rawFrame: number,
  fps: number,
): ResolvedActorAnchors {
  if (!actor) {
    return {
      worldPos: [0, 0, 0],
      worldRotY: 0,
      headY: 2.25,
      chestY: 1.55,
      fwdX: 0,
      fwdZ: 1,
      rightX: 1,
      rightZ: 0,
      scale: 1,
    };
  }
  const dna = resolveDna(actor.characterId);
  const {pose, bodyOffset, bodyRotYOffset} = evaluateCombatMovePose(
    actor,
    dna,
    rawFrame,
    Math.max(1, fps),
  );
  const worldPos: Vec3Tuple = [
    actor.position[0] + bodyOffset[0],
    actor.position[1] + bodyOffset[1],
    actor.position[2] + bodyOffset[2],
  ];
  const worldRotY = actor.rotationY + bodyRotYOffset;
  const scale = dna.scale > 0 ? dna.scale : 1;
  const hipBaseY = 0.94 + pose.hipsPos.y;
  const chestLocalY = hipBaseY + 0.12 + dna.proportions.torsoHeight * 0.56;
  const headLocalY =
    hipBaseY + 0.12 + dna.proportions.torsoHeight + 0.02 + dna.sockets.headSocketOffset[1];

  return {
    worldPos,
    worldRotY,
    headY: worldPos[1] + headLocalY * scale,
    chestY: worldPos[1] + chestLocalY * scale,
    fwdX: Math.sin(worldRotY),
    fwdZ: Math.cos(worldRotY),
    rightX: Math.cos(worldRotY),
    rightZ: -Math.sin(worldRotY),
    scale,
  };
}

/**
 * Collects cylinder exclusion bounds for all pillars, braziers, arch piers,
 * townhouses, and cavern ribs so zero foreground geometry clips the camera lens.
 */
export function collectObstacleCylinders(biome: BiomeDNA): ObstacleCylinder[] {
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
    } else if (spec.kind === 'brazier') {
      // Guard foreground braziers + flame plumes (e.g. grand_arena ring at r=5.4m)
      obstacles.push({
        x: px,
        z: pz,
        radius: 0.78 * archScale,
        height: Math.max(height, 3.1 * archScale),
      });
    } else if (spec.kind === 'townhouse') {
      const footprint = Math.max(spec.width ?? 3.5, spec.depth ?? 3.2) * archScale;
      obstacles.push({
        x: px,
        z: pz,
        radius: footprint * 0.54,
        height,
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
      const spanHalf = Math.max(0.9, (spec.width ?? 3.6) * 0.44 * archScale);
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
    } else if (spec.kind === 'spire' || spec.kind === 'gnarled_tree') {
      const w = (spec.width ?? 1.6) * archScale;
      obstacles.push({
        x: px,
        z: pz,
        radius: Math.max(0.65 * archScale, w * 0.52),
        height,
      });
    }
  }

  return obstacles;
}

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
 * Mandatory pillar & brazier cylinder occlusion guard keeping every camera orbit
 * inside `maxClearR = Math.min(6.45, biome.combatClearRadius + 2.95)` and deflecting
 * smoothly around any obstructing column/brazier along the line of sight.
 */
export function guardCameraAgainstObstacles(
  focus: Vec3Tuple,
  rawCamPos: Vec3Tuple,
  biome: BiomeDNA,
): Vec3Tuple {
  const obstacles = collectObstacleCylinders(biome);
  const maxClearR = Math.min(
    6.45,
    biome.combatClearRadius + Math.max(HYGIENE_CONSTANTS.MIN_CLEAR_RADIUS_MARGIN, 2.95),
  );
  const isHighOverhead = rawCamPos[1] >= 5.2;

  let cx = rawCamPos[0];
  const cy = rawCamPos[1];
  let cz = rawCamPos[2];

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

  const relX = cx - focus[0];
  const relZ = cz - focus[2];
  const baseDist = Math.hypot(relX, relZ);
  const baseAngle = Math.atan2(relX, relZ);
  const deflectCandidates = [0.22, -0.22, 0.44, -0.44, 0.70, -0.70, 0.98, -0.98, 1.32, -1.32];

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

  const safeDist = Math.max(1.85, baseDist * Math.max(0.45, initialCheck.nearestT - 0.16));
  const [dirX, dirZ] = normalizeXZ(relX, relZ);
  return [
    focus[0] + dirX * safeDist,
    Math.max(0.42, cy + 0.12),
    focus[2] + dirZ * safeDist,
  ];
}

function evaluateCueCamera(
  script: Epic45sScript,
  frameState: CompiledFrameState,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const ct = frameState.cameraTarget;
  const p = ct.primaryPos;
  const s = ct.secondaryPos;
  const focus = ct.focusPoint;
  const t = clamp01(ct.beatProgress);
  const tSmooth = easeInOutCubic(t);
  const camTime = frameState.cameraAnimTime;

  const activeBeat = script.beats[frameState.activeBeatIndex];
  const primaryActor =
    (activeBeat && frameState.actorStates[activeBeat.attackerId]) ||
    Object.values(frameState.actorStates)[0];
  const primaryAnchors = resolveActorAnchors(primaryActor, rawFrame, fps);

  const [lineX, lineZ] = normalizeXZ(s[0] - p[0], s[2] - p[2]);
  const sideX = -lineZ;
  const sideZ = lineX;
  const fighterSep = Math.hypot(s[0] - p[0], s[2] - p[2]);

  const flipSign = sideZ < -0.15 ? -1 : 1;
  const perpX = sideX * flipSign;
  const perpZ = sideZ * flipSign;

  switch (ct.cue) {
    case 'wide_duel': {
      const dist = clamp(5.75 + fighterSep * 0.25, 5.75, 6.38) - tSmooth * 0.22;
      const sway = (tSmooth - 0.5) * 0.72;
      // Track tall leaps (e.g. demon_sovereign_cataclysm) smoothly
      const leapLift = Math.max(0, primaryAnchors.worldPos[1] - p[1]) * 0.55;
      return {
        pos: [
          focus[0] + perpX * dist + lineX * sway,
          lerp(1.52, 1.46, tSmooth) + leapLift * 0.45,
          focus[2] + perpZ * dist + lineZ * sway,
        ],
        look: [
          lerp(p[0], focus[0], 0.45),
          1.78 + leapLift,
          lerp(p[2], focus[2], 0.45),
        ],
        fov: 55,
        dutchDeg: lerp(-1.0, 0.7, tSmooth),
      };
    }

    case 'whip_pan': {
      const whip = easeOutExpo(clamp01(t * 1.4));
      const ang = lerp(-0.55, -0.18, whip);
      const dist = lerp(5.9, 5.4, whip);
      const dirX = perpX * Math.cos(ang) + lineX * Math.sin(ang);
      const dirZ = perpZ * Math.cos(ang) + lineZ * Math.sin(ang);
      return {
        pos: [focus[0] + dirX * dist, lerp(1.55, 1.38, whip), focus[2] + dirZ * dist],
        look: [lerp(p[0], focus[0], whip), 1.45, lerp(p[2], focus[2], whip)],
        fov: lerp(54, 52, whip),
        dutchDeg: lerp(-3.6, 1.2, whip) * (1 - t * 0.4),
      };
    }

    case 'orbit_hitstop': {
      const orbitRate = ct.isHitstop ? 1.35 : 0.6;
      const baseAngle = Math.atan2(perpX, perpZ) + (ct.isHitstop ? 0.14 : -0.18);
      const theta =
        baseAngle +
        Math.sin(camTime * 0.85) * 0.16 +
        t * 0.65 +
        (ct.isHitstop ? ct.hitstopProgress * 0.45 * orbitRate : 0);
      const dist = ct.isHitstop ? 4.95 : lerp(5.55, 5.05, tSmooth);
      return {
        pos: [
          focus[0] + Math.sin(theta) * dist,
          lerp(1.42, 1.54, tSmooth) + Math.sin(camTime * 1.3) * 0.06,
          focus[2] + Math.cos(theta) * dist,
        ],
        look: [focus[0], clamp(focus[1], 1.26, 2.2), focus[2]],
        fov: 49,
        dutchDeg: ct.isHitstop ? -2.8 + ct.hitstopProgress * 1.4 : ct.dutchDeg * 0.65,
      };
    }

    case 'dutch_dash': {
      const dist = lerp(5.35, 4.75, easeOutExpo(t));
      return {
        pos: [
          p[0] + perpX * dist + lineX * lerp(1.45, 0.72, tSmooth),
          lerp(1.26, 1.34, tSmooth),
          p[2] + perpZ * dist + lineZ * lerp(1.45, 0.72, tSmooth),
        ],
        look: [p[0] + lineX * 0.22, Math.max(1.24, primaryAnchors.chestY * 0.85), p[2] + lineZ * 0.22],
        fov: lerp(54, 51, tSmooth),
        dutchDeg: clamp(ct.dutchDeg !== 0 ? ct.dutchDeg : 6.0, -7.5, 7.5),
      };
    }

    case 'low_hero': {
      if (primaryActor?.move === 'grandmaster_awakening_rise') {
        const pulseSpan = Math.max(1, ct.beatEndFrame - ct.beatStartFrame);
        const pulseRel = clamp01((script.awakeningPulseFrame - ct.beatStartFrame) / pulseSpan);
        const riseT = smoothstepVal(pulseRel - 0.08, pulseRel + 0.35, t);
        const fX = primaryAnchors.fwdX;
        const fZ = primaryAnchors.fwdZ;
        const rX = primaryAnchors.rightX;
        const rZ = primaryAnchors.rightZ;
        const norm = normalizeXZ(fX * 0.56 + rX * lerp(0.83, 0.35, tSmooth), fZ * 0.56 + rZ * lerp(0.83, 0.35, tSmooth));
        const dist = lerp(4.15, 5.15, riseT);
        const opp = Object.values(frameState.actorStates).find((a) => a.id !== primaryActor?.id);
        const rawPos: Vec3Tuple = [
          primaryAnchors.worldPos[0] + norm[0] * dist,
          lerp(0.92, 1.24, riseT),
          primaryAnchors.worldPos[2] + norm[1] * dist,
        ];
        return {
          pos: ensureCloseUpClearOfOpponent(primaryAnchors.worldPos, rawPos, opp, 2.2),
          look: [
            primaryAnchors.worldPos[0] + fX * 0.08,
            lerp(primaryAnchors.headY - 0.14, primaryAnchors.chestY + 0.12, riseT),
            primaryAnchors.worldPos[2] + fZ * 0.08,
          ],
          fov: lerp(48, 54, riseT),
          dutchDeg: lerp(-1.8, -0.7, riseT),
        };
      }

      const hasAuraStand = frameState.activeVfx.some((v) => v.cue === 'aura_stand');
      if (hasAuraStand) {
        const [fX, fZ] = normalizeXZ(ct.attackerForward[0], ct.attackerForward[2]);
        const rX = -fZ;
        const rZ = fX;
        const standX = p[0] - fX * 0.52;
        const standZ = p[2] - fZ * 0.52;
        const normD = normalizeXZ(fX * 0.9 - rX * 0.44, fZ * 0.9 - rZ * 0.44);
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
      const leapLift = Math.max(0, primaryAnchors.worldPos[1] - p[1]) * 0.65;
      return {
        pos: [
          lookTargetX + dirX * dist,
          lerp(1.22, 1.32, tSmooth) + leapLift * 0.35,
          lookTargetZ + dirZ * dist,
        ],
        look: [lookTargetX, 1.28 + leapLift, lookTargetZ],
        fov: 54,
        dutchDeg: -1.8,
      };
    }

    case 'beam_clash': {
      const dist = 6.18;
      const pan = Math.sin(t * Math.PI) * 0.45;
      return {
        pos: [
          focus[0] + perpX * dist + lineX * pan,
          lerp(1.48, 1.62, tSmooth),
          focus[2] + perpZ * dist + lineZ * pan,
        ],
        look: [focus[0], 1.52, focus[2]],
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
          lerp(1.72, 1.28, tSmooth),
          focus[2] + perpZ * dist + lineZ * swing,
        ],
        look: [focus[0], 1.48, focus[2]],
        fov: lerp(53, 49, tSmooth),
        dutchDeg: lerp(4.2, -3.2, tSmooth),
      };
    }

    case 'aftermath_push': {
      const fX = primaryAnchors.fwdX;
      const fZ = primaryAnchors.fwdZ;
      const rX = primaryAnchors.rightX;
      const rZ = primaryAnchors.rightZ;
      const dist = lerp(5.15, 4.15, tSmooth);
      const norm = normalizeXZ(fX * 0.76 + rX * 0.65, fZ * 0.76 + rZ * 0.65);
      return {
        pos: [
          primaryAnchors.worldPos[0] + norm[0] * dist,
          lerp(1.48, 1.42, tSmooth),
          primaryAnchors.worldPos[2] + norm[1] * dist,
        ],
        look: [
          primaryAnchors.worldPos[0] + fX * 0.14,
          lerp(primaryAnchors.chestY - 0.18, primaryAnchors.headY - 0.24, tSmooth),
          primaryAnchors.worldPos[2] + fZ * 0.14,
        ],
        fov: lerp(50, 44, tSmooth),
        dutchDeg: lerp(-0.8, -0.15, tSmooth),
      };
    }
  }
}

function smoothstepVal(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  const t = denom === 0 ? 0 : clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

function findActiveDialogueCue(
  cues: DialogueCue[] | undefined,
  rawFrame: number,
): DialogueCue | undefined {
  if (!Array.isArray(cues)) return undefined;
  return cues.find((c) => rawFrame >= c.startFrame && rawFrame <= c.endFrame);
}

function ensureCloseUpClearOfOpponent(
  speakerPos: Vec3Tuple,
  camPos: Vec3Tuple,
  opponent: CombatActorFrameState | undefined,
  minOppClearance = 1.45,
): Vec3Tuple {
  if (!opponent) return camPos;
  const dx = camPos[0] - opponent.position[0];
  const dz = camPos[2] - opponent.position[2];
  const oppDist = Math.hypot(dx, dz);
  if (oppDist >= minOppClearance) {
    return camPos;
  }
  const relX = camPos[0] - speakerPos[0];
  const relZ = camPos[2] - speakerPos[2];
  const baseDist = Math.hypot(relX, relZ);
  if (baseDist < 1e-4) return camPos;
  const baseAng = Math.atan2(relX, relZ);
  for (const offset of [0.35, -0.35, 0.68, -0.68, 1.0, -1.0]) {
    const ang = baseAng + offset;
    const tx = speakerPos[0] + Math.sin(ang) * baseDist;
    const tz = speakerPos[2] + Math.cos(ang) * baseDist;
    if (Math.hypot(tx - opponent.position[0], tz - opponent.position[2]) >= minOppClearance) {
      return [tx, camPos[1], tz];
    }
  }
  return camPos;
}

function evaluatePortraitBreathMistPose(
  speaker: CombatActorFrameState | undefined,
  opponent: CombatActorFrameState | undefined,
  progress: number,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const a = resolveActorAnchors(speaker, rawFrame, fps);
  const t = easeInOutCubic(progress);
  const dir = normalizeXZ(a.fwdX * 0.80 + a.rightX * 0.60, a.fwdZ * 0.80 + a.rightZ * 0.60);
  const dist = lerp(3.05, 2.75, t);
  const lookY = a.headY - 0.14 * a.scale;
  const rawPos: Vec3Tuple = [
    a.worldPos[0] + dir[0] * dist,
    lookY - 0.04,
    a.worldPos[2] + dir[1] * dist,
  ];

  return {
    pos: ensureCloseUpClearOfOpponent(a.worldPos, rawPos, opponent, 2.2),
    look: [
      a.worldPos[0] + a.fwdX * 0.05,
      lookY,
      a.worldPos[2] + a.fwdZ * 0.05,
    ],
    fov: 40,
    dutchDeg: lerp(-0.85, -0.35, t),
  };
}

function evaluateMalakorSnarlCloseUp(
  speaker: CombatActorFrameState | undefined,
  opponent: CombatActorFrameState | undefined,
  progress: number,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const a = resolveActorAnchors(speaker, rawFrame, fps);
  const t = easeInOutCubic(progress);
  const dir = normalizeXZ(a.fwdX * 0.84 - a.rightX * 0.54, a.fwdZ * 0.84 - a.rightZ * 0.54);
  const dist = lerp(4.35, 3.95, t);
  const lookY = a.headY + 0.04 * a.scale;
  const rawPos: Vec3Tuple = [
    a.worldPos[0] + dir[0] * dist,
    lookY - 0.34 * a.scale,
    a.worldPos[2] + dir[1] * dist,
  ];

  return {
    pos: ensureCloseUpClearOfOpponent(a.worldPos, rawPos, opponent, 2.0),
    look: [
      a.worldPos[0] + a.fwdX * 0.04,
      lookY,
      a.worldPos[2] + a.fwdZ * 0.04,
    ],
    fov: lerp(48, 45, t),
    dutchDeg: lerp(2.0, 2.6, t),
  };
}

function evaluateVaelenVowMediumPose(
  speaker: CombatActorFrameState | undefined,
  opponent: CombatActorFrameState | undefined,
  progress: number,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const a = resolveActorAnchors(speaker, rawFrame, fps);
  const t = easeInOutCubic(progress);
  const dir = normalizeXZ(a.fwdX * 0.78 + a.rightX * 0.62, a.fwdZ * 0.78 + a.rightZ * 0.62);
  const dist = lerp(4.15, 3.70, t);
  const lookY = lerp(a.chestY + 0.14, a.headY - 0.18 * a.scale, t);
  const rawPos: Vec3Tuple = [
    a.worldPos[0] + dir[0] * dist,
    lerp(1.26, 1.38, t),
    a.worldPos[2] + dir[1] * dist,
  ];

  return {
    pos: ensureCloseUpClearOfOpponent(a.worldPos, rawPos, opponent, 2.1),
    look: [
      a.worldPos[0] + a.fwdX * 0.08,
      lookY,
      a.worldPos[2] + a.fwdZ * 0.08,
    ],
    fov: lerp(47, 44, t),
    dutchDeg: lerp(-1.1, -0.4, t),
  };
}

function evaluateFinalePushInPose(
  speaker: CombatActorFrameState | undefined,
  opponent: CombatActorFrameState | undefined,
  progress: number,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const a = resolveActorAnchors(speaker, rawFrame, fps);
  const t = easeInOutCubic(progress);
  const dir = normalizeXZ(a.fwdX * 0.72 + a.rightX * 0.69, a.fwdZ * 0.72 + a.rightZ * 0.69);
  const dist = lerp(5.20, 4.35, t);
  const lookY = lerp(a.chestY - 0.05, a.headY - 0.24 * a.scale, t);
  const rawPos: Vec3Tuple = [
    a.worldPos[0] + dir[0] * dist,
    lerp(1.36, 1.44, t),
    a.worldPos[2] + dir[1] * dist,
  ];

  return {
    pos: ensureCloseUpClearOfOpponent(a.worldPos, rawPos, opponent, 2.1),
    look: [
      a.worldPos[0] + a.fwdX * 0.06,
      lookY,
      a.worldPos[2] + a.fwdZ * 0.06,
    ],
    fov: lerp(49, 44, t),
    dutchDeg: lerp(-0.5, 0.0, t),
  };
}

function evaluateSwordArrayHeroPose(
  script: Epic45sScript,
  frameState: CompiledFrameState,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const sw = script.swordArrayWindow;
  const caster = frameState.actorStates[sw.casterId];
  const opponent = Object.values(frameState.actorStates).find((a) => a.id !== sw.casterId);
  const cAnchors = resolveActorAnchors(caster, rawFrame, fps);

  const span = Math.max(1, sw.endFrame - sw.startFrame);
  const p = clamp01((rawFrame - sw.startFrame) / span);
  const tSmooth = easeInOutCubic(p);

  // Place camera well off Vaelen's front-right flank (60 deg -> 44 deg off fwd) so Malakor never blocks the shot
  const sideSweep = lerp(1.05, 0.78, tSmooth);
  const dir = normalizeXZ(
    cAnchors.fwdX * Math.cos(sideSweep) + cAnchors.rightX * Math.sin(sideSweep),
    cAnchors.fwdZ * Math.cos(sideSweep) + cAnchors.rightZ * Math.sin(sideSweep),
  );
  const dist = lerp(6.75, 6.25, tSmooth);
  const rawPos: Vec3Tuple = [
    cAnchors.worldPos[0] + dir[0] * dist,
    lerp(1.16, 1.28, tSmooth),
    cAnchors.worldPos[2] + dir[1] * dist,
  ];

  return {
    pos: ensureCloseUpClearOfOpponent(cAnchors.worldPos, rawPos, opponent, 2.9),
    look: [
      cAnchors.worldPos[0] - cAnchors.fwdX * 0.45,
      lerp(2.38, 2.48, tSmooth),
      cAnchors.worldPos[2] - cAnchors.fwdZ * 0.45,
    ],
    fov: lerp(61, 63, smoothstepVal(0.0, 0.65, p)),
    dutchDeg: lerp(-1.2, -0.5, tSmooth),
  };
}

function evaluateBeamSplitCleavePose(
  script: Epic45sScript,
  frameState: CompiledFrameState,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const ev = script.beamSplitEvent;
  const caster = frameState.actorStates[ev.casterId];
  const slicer = frameState.actorStates[ev.slicerId];
  const cA = resolveActorAnchors(caster, rawFrame, fps);
  const sA = resolveActorAnchors(slicer, rawFrame, fps);

  const [lineX, lineZ] = normalizeXZ(sA.worldPos[0] - cA.worldPos[0], sA.worldPos[2] - cA.worldPos[2]);
  const sideX = -lineZ;
  const sideZ = lineX;
  const sign = sideZ < -0.15 ? -1 : 1;
  const perpX = sideX * sign;
  const perpZ = sideZ * sign;

  const isSplit = rawFrame >= ev.splitFrame;
  const preSpan = Math.max(1, ev.splitFrame - ev.beamStartFrame);
  const postSpan = Math.max(1, ev.beamEndFrame - ev.splitFrame);

  const midX = (cA.worldPos[0] + sA.worldPos[0]) * 0.5;
  const midZ = (cA.worldPos[2] + sA.worldPos[2]) * 0.5;
  // Slice apex right in front of Vaelen toward Malakor's incoming beam
  const apexX = sA.worldPos[0] - lineX * 0.45;
  const apexZ = sA.worldPos[2] - lineZ * 0.45;

  if (!isSplit) {
    const preP = easeInOutCubic((rawFrame - ev.beamStartFrame) / preSpan);
    const lookX = lerp(midX, apexX, preP * 0.48);
    const lookZ = lerp(midZ, apexZ, preP * 0.48);
    const dir = normalizeXZ(perpX * 0.92 - lineX * lerp(0.15, 0.42, preP), perpZ * 0.92 - lineZ * lerp(0.15, 0.42, preP));
    const dist = lerp(6.15, 5.45, preP);
    return {
      pos: [lookX + dir[0] * dist, lerp(1.52, 1.38, preP), lookZ + dir[1] * dist],
      look: [lookX, lerp(1.62, 1.72, preP), lookZ],
      fov: lerp(55, 51, preP),
      dutchDeg: lerp(-1.8, 2.6, preP),
    };
  }

  const splitP = easeInOutCubic((rawFrame - ev.splitFrame) / postSpan);
  const focusX = lerp(apexX, midX, 0.48);
  const focusZ = lerp(apexZ, midZ, 0.48);
  // Broadside orbit biased cleanly on Vaelen's flank (+line) so both split beam forks & cleave read sharply
  const angShift = lerp(-0.18, 0.24, splitP);
  const baseDirX = perpX * 0.90 + lineX * 0.44;
  const baseDirZ = perpZ * 0.90 + lineZ * 0.44;
  const rotX = baseDirX * Math.cos(angShift) - baseDirZ * Math.sin(angShift);
  const rotZ = baseDirX * Math.sin(angShift) + baseDirZ * Math.cos(angShift);
  const dir = normalizeXZ(rotX, rotZ);
  const dist = lerp(6.75, 6.25, splitP);

  return {
    pos: [focusX + dir[0] * dist, lerp(1.48, 1.72, splitP), focusZ + dir[1] * dist],
    look: [focusX, lerp(1.62, 1.76, splitP), focusZ],
    fov: lerp(54, 51, splitP),
    dutchDeg: lerp(2.4, -1.6, splitP),
  };
}

function evaluateDelayedMultiSlashPose(
  script: Epic45sScript,
  frameState: CompiledFrameState,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const ev = script.delayedMultiSlashEvent;
  const attacker = frameState.actorStates[ev.attackerId];
  const target = frameState.actorStates[ev.targetId];
  const aA = resolveActorAnchors(attacker, rawFrame, fps);
  const tA = resolveActorAnchors(target, rawFrame, fps);

  const [toTargetX, toTargetZ] = normalizeXZ(
    tA.worldPos[0] - aA.worldPos[0],
    tA.worldPos[2] - aA.worldPos[2],
  );
  const sideX = -toTargetZ;
  const sideZ = toTargetX;

  if (rawFrame < ev.burstStartFrame) {
    // Sub-phase 1: Back-turned hero *CLINK* framing Vaelen's left-hip scabbard in foreground
    // while Malakor looms frozen in the opposing third behind him!
    const clinkSpan = Math.max(1, ev.burstStartFrame - ev.sheatheFrame);
    const cp = easeInOutCubic((rawFrame - ev.sheatheFrame) / clinkSpan);
    const leftHipOffsetSign = aA.rightX * sideX + aA.rightZ * sideZ >= 0 ? -1 : 1;
    const camDir = normalizeXZ(
      -toTargetX * 0.88 + sideX * leftHipOffsetSign * 0.48,
      -toTargetZ * 0.88 + sideZ * leftHipOffsetSign * 0.48,
    );
    const dist = lerp(3.45, 2.95, cp);
    const lookX = lerp(aA.worldPos[0], tA.worldPos[0], 0.34);
    const lookZ = lerp(aA.worldPos[2], tA.worldPos[2], 0.34);

    return {
      pos: [
        aA.worldPos[0] + camDir[0] * dist,
        lerp(1.36, 1.24, cp),
        aA.worldPos[2] + camDir[1] * dist,
      ],
      look: [lookX, lerp(1.62, 1.82, cp), lookZ],
      fov: lerp(45, 39, cp),
      dutchDeg: lerp(-1.4, -2.4, cp),
    };
  }

  // Sub-phase 2: Delayed 14-slash detonation engulfing target with stoic hero in foreground
  const burstSpan = Math.max(1, ev.burstEndFrame - ev.burstStartFrame);
  const bp = easeInOutCubic((rawFrame - ev.burstStartFrame) / burstSpan);
  const sign = sideZ < -0.15 ? -1 : 1;
  const perpX = sideX * sign;
  const perpZ = sideZ * sign;
  const midX = lerp(aA.worldPos[0], tA.worldPos[0], 0.62);
  const midZ = lerp(aA.worldPos[2], tA.worldPos[2], 0.62);
  const dir = normalizeXZ(perpX * 0.90 - toTargetX * 0.36, perpZ * 0.90 - toTargetZ * 0.36);
  const dist = lerp(5.55, 5.95, bp);

  return {
    pos: [midX + dir[0] * dist, lerp(1.42, 1.66, bp), midZ + dir[1] * dist],
    look: [midX, lerp(1.85, 2.02, bp), midZ],
    fov: lerp(51, 55, bp),
    dutchDeg: lerp(-2.8, 0.6, bp),
  };
}

/**
 * Evaluates the deterministic raw camera pose prior to obstacle guarding and shake.
 */
export function evaluateEpicCameraPose(
  script: Epic45sScript,
  frameState: CompiledFrameState,
  rawFrame: number,
  fps: number,
): RawCameraPose {
  const beamEv = script.beamSplitEvent;
  if (rawFrame >= beamEv.beamStartFrame && rawFrame <= beamEv.beamEndFrame) {
    return evaluateBeamSplitCleavePose(script, frameState, rawFrame, fps);
  }

  const multiEv = script.delayedMultiSlashEvent;
  if (rawFrame >= multiEv.sheatheFrame && rawFrame <= multiEv.burstEndFrame) {
    return evaluateDelayedMultiSlashPose(script, frameState, rawFrame, fps);
  }

  const activeCue = findActiveDialogueCue(script.dialogueCues, rawFrame);
  const mistWin = script.breathMistWindow;
  const inMistWindow = rawFrame >= mistWin.startFrame && rawFrame <= mistWin.endFrame;

  if (activeCue) {
    const span = Math.max(1, activeCue.endFrame - activeCue.startFrame);
    const cueP = clamp01((rawFrame - activeCue.startFrame) / span);
    const speaker = frameState.actorStates[activeCue.speakerId];
    const opponent = Object.values(frameState.actorStates).find((a) => a.id !== activeCue.speakerId);

    const isBreathPortrait =
      activeCue.id === 'line_04' ||
      (inMistWindow && activeCue.speakerId === mistWin.speakerId) ||
      activeCue.text.toLowerCase().includes('watch closely');

    if (isBreathPortrait) {
      return evaluatePortraitBreathMistPose(speaker, opponent, cueP, rawFrame, fps);
    }

    const isSnarlCloseUp =
      activeCue.id === 'line_03' || activeCue.voiceProfile === 'demon_king';
    if (isSnarlCloseUp) {
      return evaluateMalakorSnarlCloseUp(speaker, opponent, cueP, rawFrame, fps);
    }

    if (activeCue.id === 'line_02') {
      return evaluateVaelenVowMediumPose(speaker, opponent, cueP, rawFrame, fps);
    }

    const isFinalePushIn =
      activeCue.id === 'line_05' ||
      rawFrame > multiEv.burstEndFrame ||
      frameState.cameraTarget.cue === 'aftermath_push';
    if (isFinalePushIn) {
      return evaluateFinalePushInPose(speaker, opponent, cueP, rawFrame, fps);
    }
  }

  if (inMistWindow) {
    const span = Math.max(1, mistWin.endFrame - mistWin.startFrame);
    const mistP = clamp01((rawFrame - mistWin.startFrame) / span);
    const mistOpponent = Object.values(frameState.actorStates).find((a) => a.id !== mistWin.speakerId);
    return evaluatePortraitBreathMistPose(
      frameState.actorStates[mistWin.speakerId],
      mistOpponent,
      mistP,
      rawFrame,
      fps,
    );
  }

  const sw = script.swordArrayWindow;
  if (rawFrame >= sw.startFrame && rawFrame <= sw.endFrame) {
    return evaluateSwordArrayHeroPose(script, frameState, rawFrame, fps);
  }

  return evaluateCueCamera(script, frameState, rawFrame, fps);
}

/**
 * Pure deterministic Three.js epic camera director supporting:
 * - All 8 Wave 2B CameraCueKinds + orbit_hitstop
 * - Dialogue close-ups (Malakor snarl, 70mm `fov: 35` breath-mist portrait, calm finale push-in)
 * - Celestial FloatingSwordArray wide hero framing, slow-mo BeamSliceSplit cleave,
 *   and back-turned *CLINK* + delayed slash burst framing
 * - `evaluateCameraShake` + `fovPunch` + strict pillar & brazier exclusion guard
 */
export const EpicCameraDirector: React.FC<EpicCameraDirectorProps> = ({
  script,
  frameState,
  biome,
  rawFrame,
  fps,
}) => {
  const {camera} = useThree();

  const basePose = evaluateEpicCameraPose(script, frameState, rawFrame, fps);
  const guardedPos = guardCameraAgainstObstacles(basePose.look, basePose.pos, biome);

  const shake = evaluateCameraShake(frameState.rawFrame, frameState.shakeTrauma, 77);
  const finalPosX = guardedPos[0] + shake.offsetX;
  const finalPosY = Math.max(0.28, guardedPos[1] + shake.offsetY);
  const finalPosZ = guardedPos[2] + shake.offsetZ;

  const finalFov = clamp(basePose.fov + frameState.cameraTarget.fovPunch, 28, 74);
  const totalRollRad = (basePose.dutchDeg * Math.PI) / 180 + shake.rollRad;

  camera.position.set(finalPosX, finalPosY, finalPosZ);
  camera.lookAt(basePose.look[0], basePose.look[1], basePose.look[2]);
  if (Math.abs(totalRollRad) > 0.0001) {
    camera.rotateZ(totalRollRad);
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    if (Math.abs(camera.fov - finalFov) > 0.01) {
      camera.fov = finalFov;
    }
    if (camera.far < HYGIENE_CONSTANTS.SAFE_FAR_PLANE) {
      camera.far = HYGIENE_CONSTANTS.SAFE_FAR_PLANE;
    }
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();

  return null;
};
