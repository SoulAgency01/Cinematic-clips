import * as THREE from 'three';
import {CharacterDNA} from '../engine/types/characterDNA';
import {CombatActorFrameState, Vec3Tuple, WeaponDNA} from './types';
import {evaluateCombatMovePose} from './CombatChoreography';
import {getWeaponById} from './weapons/WeaponRegistry';
import {WEAPON_GRIP_LOCAL} from './weapons/WeaponMesh';

interface WeaponSegmentWorld {
  guard: THREE.Vector3;
  mid: THREE.Vector3;
  tip: THREE.Vector3;
  chestFront: THREE.Vector3;
  bladeDir: THREE.Vector3;
}

function makeTransform(pos: [number, number, number], rot: [number, number, number], scale = 1): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ'));
  m.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, new THREE.Vector3(scale, scale, scale));
  return m;
}

function getWeaponLocalSpan(weapon: WeaponDNA): {guard: THREE.Vector3; mid: THREE.Vector3; tip: THREE.Vector3} {
  const [gx, gy, gz] = WEAPON_GRIP_LOCAL;
  if (weapon.kind === 'katana') {
    return {
      guard: new THREE.Vector3(gx, gy, gz + 0.19),
      mid: new THREE.Vector3(gx, gy - 0.022, gz + 0.21 + weapon.bladeLength * 0.52),
      tip: new THREE.Vector3(gx, gy - 0.072, gz + 0.21 + weapon.bladeLength),
    };
  }
  if (weapon.kind === 'greatsword') {
    return {
      guard: new THREE.Vector3(gx, gy, gz + 0.20),
      mid: new THREE.Vector3(gx, gy, gz + 0.21 + weapon.bladeLength * 0.52),
      tip: new THREE.Vector3(gx, gy, gz + 0.21 + weapon.bladeLength),
    };
  }
  if (weapon.kind === 'spear') {
    return {
      guard: new THREE.Vector3(gx, gy, gz + 1.07),
      mid: new THREE.Vector3(gx, gy, gz + 1.11 + weapon.bladeLength * 0.45),
      tip: new THREE.Vector3(gx, gy, gz + 1.11 + weapon.bladeLength),
    };
  }
  if (weapon.kind === 'gauntlets') {
    return {
      guard: new THREE.Vector3(gx, gy, gz + 0.08),
      mid: new THREE.Vector3(gx, gy, gz + 0.09 + weapon.bladeLength * 0.5),
      tip: new THREE.Vector3(gx, gy, gz + 0.09 + weapon.bladeLength),
    };
  }
  // Unarmed fist strike zone
  return {
    guard: new THREE.Vector3(gx, gy, gz),
    mid: new THREE.Vector3(gx, gy, gz + 0.06),
    tip: new THREE.Vector3(gx, gy, gz + 0.14),
  };
}

/**
 * Exact ActorRig.tsx forward-kinematics evaluation computing world-space
 * guard, mid-blade, tip, and chest-front anchor points.
 */
function computeWeaponSegmentWorld(
  actor: CombatActorFrameState,
  dna: CharacterDNA,
  weapon: WeaponDNA,
): WeaponSegmentWorld {
  const {pose, bodyOffset, bodyRotYOffset} = evaluateCombatMovePose(actor, dna, actor.localFrame, 30);

  const rootM = makeTransform(
    [
      actor.position[0] + bodyOffset[0],
      actor.position[1] + bodyOffset[1],
      actor.position[2] + bodyOffset[2],
    ],
    [0, actor.rotationY + bodyRotYOffset, 0],
    dna.scale,
  );
  const hipsM = makeTransform(
    [pose.hipsPos.x, 0.94 + pose.hipsPos.y, pose.hipsPos.z],
    [pose.hipsRot.x, pose.hipsRot.y, pose.hipsRot.z],
  );
  const spineM = makeTransform([0, 0.12, 0], [pose.spineRot.x, pose.spineRot.y, pose.spineRot.z]);
  const chestM = makeTransform([0, 0, 0], [pose.chestRot.x, pose.chestRot.y, pose.chestRot.z]);

  const chestWorldM = new THREE.Matrix4().multiplyMatrices(rootM, hipsM).multiply(spineM).multiply(chestM);
  const chestFront = new THREE.Vector3(0, dna.proportions.torsoHeight * 0.54, dna.proportions.torsoDepth * 0.52 + 0.08).applyMatrix4(chestWorldM);

  const shoulderM = makeTransform(
    [dna.proportions.shoulderWidth, 0.72, 0],
    [pose.rightShoulderRot.x, pose.rightShoulderRot.y, pose.rightShoulderRot.z],
  );
  const forearmM = makeTransform([0, -0.36, 0], [pose.rightForearmRot.x, 0, 0]);
  const wristM = makeTransform(
    [0, -0.33, 0.02],
    [pose.rightWristRot.x, pose.rightWristRot.y, pose.rightWristRot.z],
  );

  const handWorldM = new THREE.Matrix4()
    .multiplyMatrices(chestWorldM, shoulderM)
    .multiply(forearmM)
    .multiply(wristM);

  const span = getWeaponLocalSpan(weapon);
  const guard = span.guard.clone().applyMatrix4(handWorldM);
  const mid = span.mid.clone().applyMatrix4(handWorldM);
  const tip = span.tip.clone().applyMatrix4(handWorldM);
  const bladeDir = tip.clone().sub(guard);
  if (bladeDir.lengthSq() > 1e-6) {
    bladeDir.normalize();
  } else {
    bladeDir.set(0, 0, 1);
  }
  return {guard, mid, tip, chestFront, bladeDir};
}

/**
 * Closest midpoint between two 3D line segments P1->Q1 and P2->Q2.
 * Returns midpoint and separation distance.
 */
function closestMidpointBetweenSegments(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
): {midpoint: THREE.Vector3; distance: number} {
  const d1 = q1.clone().sub(p1);
  const d2 = q2.clone().sub(p2);
  const r = p1.clone().sub(p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);

  let s = 0;
  let t = 0;
  const eps = 1e-6;

  if (a <= eps && e <= eps) {
    return {midpoint: p1.clone().add(p2).multiplyScalar(0.5), distance: p1.distanceTo(p2)};
  }
  if (a <= eps) {
    s = 0;
    t = Math.max(0, Math.min(1, f / Math.max(e, eps)));
  } else {
    const c = d1.dot(r);
    if (e <= eps) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1.dot(d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  const c1 = p1.clone().addScaledVector(d1, s);
  const c2 = p2.clone().addScaledVector(d2, t);
  return {
    midpoint: c1.clone().add(c2).multiplyScalar(0.5),
    distance: c1.distanceTo(c2),
  };
}

function toTuple(v: THREE.Vector3): Vec3Tuple {
  return [v.x, v.y, v.z];
}

export function estimateWeaponTipWorld(
  actor: CombatActorFrameState,
  dna: CharacterDNA,
  weapon: WeaponDNA,
): Vec3Tuple {
  const seg = computeWeaponSegmentWorld(actor, dna, weapon);
  return toTuple(seg.tip);
}

export function resolveClashPoint(
  attacker: CombatActorFrameState,
  attackerDna: CharacterDNA,
  defender: CombatActorFrameState | undefined,
  defenderDna: CharacterDNA | undefined,
  kind: 'parry_clash' | 'clean_hit' | 'blocked',
): {point: Vec3Tuple; normal: Vec3Tuple} {
  const attWeapon = getWeaponById(attacker.weapon);
  const attSeg = computeWeaponSegmentWorld(attacker, attackerDna, attWeapon);

  if (!defender || !defenderDna) {
    const fwd = new THREE.Vector3(Math.sin(attacker.rotationY), 0.15, Math.cos(attacker.rotationY)).normalize();
    return {point: toTuple(attSeg.tip), normal: toTuple(fwd)};
  }

  const defWeapon = getWeaponById(defender.weapon);
  const defSeg = computeWeaponSegmentWorld(defender, defenderDna, defWeapon);

  const attToDef = new THREE.Vector3(
    defender.position[0] - attacker.position[0],
    0,
    defender.position[2] - attacker.position[2],
  );
  if (attToDef.lengthSq() > 1e-6) {
    attToDef.normalize();
  } else {
    attToDef.set(Math.sin(attacker.rotationY), 0, Math.cos(attacker.rotationY));
  }
  const defToAtt = attToDef.clone().negate();

  if (kind === 'parry_clash') {
    const hit = closestMidpointBetweenSegments(attSeg.guard, attSeg.tip, defSeg.guard, defSeg.tip);
    const point =
      hit.distance < 1.9
        ? hit.midpoint
        : attSeg.mid.clone().lerp(defSeg.mid, 0.5).lerp(defSeg.chestFront.clone().addScaledVector(defToAtt, 0.48), 0.35);

    const bladeCross = attSeg.bladeDir.clone().cross(defSeg.bladeDir);
    const normal =
      bladeCross.lengthSq() > 0.04
        ? bladeCross.normalize()
        : defToAtt.clone().setY(0.28).normalize();
    if (normal.dot(defToAtt) < 0) {
      normal.negate();
    }
    return {point: toTuple(point), normal: toTuple(normal)};
  }

  if (kind === 'blocked') {
    const guardAnchor =
      defWeapon.kind === 'unarmed' || defWeapon.kind === 'gauntlets'
        ? defSeg.chestFront.clone().addScaledVector(defToAtt, 0.24)
        : defSeg.guard.clone().lerp(defSeg.mid, 0.55);
    const point = attSeg.mid.clone().lerp(attSeg.tip, 0.35).lerp(guardAnchor, 0.62);
    const normal = defToAtt.clone().setY(0.20).normalize();
    return {point: toTuple(point), normal: toTuple(normal)};
  }

  // clean_hit: lock burst firmly onto defender's front torso plane blended with strike blade
  const point = attSeg.mid.clone().lerp(attSeg.tip, 0.45).lerp(defSeg.chestFront, 0.64);
  const normal = defToAtt.clone().setY(0.18).normalize();
  return {point: toTuple(point), normal: toTuple(normal)};
}
