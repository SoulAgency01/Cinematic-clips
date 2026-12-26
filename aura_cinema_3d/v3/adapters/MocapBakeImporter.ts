import {ActorPose, Vec3} from '../../engine/ChoreographyLibrary';
import {MixamoBoneName} from '../../engine/MocapClipAdapter';
import {solveFootPlant} from '../../combat/math/IKSolver';
import {scratchEuler, scratchQuat} from '../../combat/math/ScratchPool';
import {MocapClipManifest, MocapJointEuler, MocapPoseFrame} from '../types/mocapAndFace';

const THIGH_LEN = 0.44;
const SHIN_TO_SOLE = 0.455;
const HIP_OFFSET_BELOW_ROOT = 0.06;
const REST_HIP_WORLD_Y = 0.94;
const REST_HIP_JOINT_Y = REST_HIP_WORLD_Y - HIP_OFFSET_BELOW_ROOT;
const DEFAULT_FLOOR_CLAMP_CM = 3.0;

// Dedicated ScratchPool slots (32..37) disjoint from IKSolver (40..55) & CurveMath (56..58)
const SLOT_QA = 32;
const SLOT_QB = 33;
const SLOT_QOUT = 34;
const SLOT_EA = 35;
const SLOT_EB = 36;
const SLOT_EOUT = 37;

// Static alias lists so Mixamo/SMPL-X joint lookup never allocates arrays per frame
const ALIAS_HIPS: readonly string[] = ['mixamorigHips', 'mixamorig:Hips', 'Hips', 'pelvis'];
const ALIAS_SPINE: readonly string[] = ['mixamorigSpine', 'mixamorig:Spine', 'Spine', 'spine1'];
const ALIAS_CHEST: readonly string[] = [
  'mixamorigSpine2',
  'mixamorig:Spine2',
  'Spine2',
  'Chest',
  'mixamorigSpine1',
  'mixamorig:Spine1',
  'Spine1',
  'spine3',
];
const ALIAS_HEAD: readonly string[] = ['mixamorigHead', 'mixamorig:Head', 'Head', 'head'];
const ALIAS_L_ARM: readonly string[] = ['mixamorigLeftArm', 'mixamorig:LeftArm', 'LeftArm', 'left_shoulder'];
const ALIAS_L_FOREARM: readonly string[] = ['mixamorigLeftForeArm', 'mixamorig:LeftForeArm', 'LeftForeArm', 'left_elbow'];
const ALIAS_L_HAND: readonly string[] = ['mixamorigLeftHand', 'mixamorig:LeftHand', 'LeftHand', 'left_wrist'];
const ALIAS_R_ARM: readonly string[] = ['mixamorigRightArm', 'mixamorig:RightArm', 'RightArm', 'right_shoulder'];
const ALIAS_R_FOREARM: readonly string[] = ['mixamorigRightForeArm', 'mixamorig:RightForeArm', 'RightForeArm', 'right_elbow'];
const ALIAS_R_HAND: readonly string[] = ['mixamorigRightHand', 'mixamorig:RightHand', 'RightHand', 'right_wrist'];
const ALIAS_L_UPLEG: readonly string[] = ['mixamorigLeftUpLeg', 'mixamorig:LeftUpLeg', 'LeftUpLeg', 'left_hip'];
const ALIAS_L_LEG: readonly string[] = ['mixamorigLeftLeg', 'mixamorig:LeftLeg', 'LeftLeg', 'left_knee'];
const ALIAS_R_UPLEG: readonly string[] = ['mixamorigRightUpLeg', 'mixamorig:RightUpLeg', 'RightUpLeg', 'right_hip'];
const ALIAS_R_LEG: readonly string[] = ['mixamorigRightLeg', 'mixamorig:RightLeg', 'RightLeg', 'right_knee'];
const ALIAS_SCARF: readonly string[] = ['scarfSway', 'mixamorigScarf', 'Scarf'];

// Keep compile-time alignment check against MocapClipAdapter's MixamoBoneName contract
const _CANONICAL_MIXAMO_CHECK: Record<MixamoBoneName, readonly string[]> = {
  mixamorigHips: ALIAS_HIPS,
  mixamorigSpine: ALIAS_SPINE,
  mixamorigSpine2: ALIAS_CHEST,
  mixamorigHead: ALIAS_HEAD,
  mixamorigLeftArm: ALIAS_L_ARM,
  mixamorigLeftForeArm: ALIAS_L_FOREARM,
  mixamorigLeftHand: ALIAS_L_HAND,
  mixamorigRightArm: ALIAS_R_ARM,
  mixamorigRightForeArm: ALIAS_R_FOREARM,
  mixamorigRightHand: ALIAS_R_HAND,
  mixamorigLeftUpLeg: ALIAS_L_UPLEG,
  mixamorigLeftLeg: ALIAS_L_LEG,
  mixamorigRightUpLeg: ALIAS_R_UPLEG,
  mixamorigRightLeg: ALIAS_R_LEG,
};
void _CANONICAL_MIXAMO_CHECK;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertFiniteNumber(value: unknown, fieldPath: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`MocapClipManifest invalid field "${fieldPath}": expected finite number`);
  }
  return value;
}

function parseJointEuler(value: unknown, fieldPath: string): MocapJointEuler {
  if (!isPlainRecord(value)) {
    throw new Error(`MocapClipManifest invalid field "${fieldPath}": expected {x, y, z} object`);
  }
  return {
    x: assertFiniteNumber(value.x, `${fieldPath}.x`),
    y: assertFiniteNumber(value.y, `${fieldPath}.y`),
    z: assertFiniteNumber(value.z, `${fieldPath}.z`),
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function legDropMeters(hipX: number, shinX: number): number {
  return HIP_OFFSET_BELOW_ROOT + THIGH_LEN * Math.cos(hipX) + SHIN_TO_SOLE * Math.cos(hipX + shinX);
}

function resolveJoint(
  joints: Record<string, MocapJointEuler>,
  aliases: readonly string[],
): MocapJointEuler | undefined {
  for (let i = 0; i < aliases.length; i++) {
    const entry = joints[aliases[i]];
    if (entry !== undefined) {
      return entry;
    }
  }
  return undefined;
}

function slerpJointInto(
  out: Vec3,
  j0: MocapJointEuler | undefined,
  j1: MocapJointEuler | undefined,
  alpha: number,
  defX: number,
  defY: number,
  defZ: number,
): void {
  if (j0 === undefined && j1 === undefined) {
    out.x = defX;
    out.y = defY;
    out.z = defZ;
    return;
  }

  const ax = j0 !== undefined ? j0.x : defX;
  const ay = j0 !== undefined ? j0.y : defY;
  const az = j0 !== undefined ? j0.z : defZ;

  if (alpha <= 1e-6) {
    out.x = ax;
    out.y = ay;
    out.z = az;
    return;
  }

  const bx = j1 !== undefined ? j1.x : defX;
  const by = j1 !== undefined ? j1.y : defY;
  const bz = j1 !== undefined ? j1.z : defZ;

  if (alpha >= 1 - 1e-6) {
    out.x = bx;
    out.y = by;
    out.z = bz;
    return;
  }

  if (
    Math.abs(ax - bx) < 1e-7 &&
    Math.abs(ay - by) < 1e-7 &&
    Math.abs(az - bz) < 1e-7
  ) {
    out.x = ax;
    out.y = ay;
    out.z = az;
    return;
  }

  const ea = scratchEuler(SLOT_EA).set(ax, ay, az, 'XYZ');
  const eb = scratchEuler(SLOT_EB).set(bx, by, bz, 'XYZ');
  const qa = scratchQuat(SLOT_QA).setFromEuler(ea);
  const qb = scratchQuat(SLOT_QB).setFromEuler(eb);
  const qOut = scratchQuat(SLOT_QOUT).slerpQuaternions(qa, qb, alpha);
  const eOut = scratchEuler(SLOT_EOUT).setFromQuaternion(qOut, 'XYZ');

  out.x = eOut.x;
  out.y = eOut.y;
  out.z = eOut.z;
}

function resetRestPoseInPlace(pose: ActorPose, timeSec: number, seed: number): ActorPose {
  const breath = Math.sin(timeSec * 2.25 + seed) * 0.024;
  pose.hipsPos.x = 0;
  pose.hipsPos.y = 0.015;
  pose.hipsPos.z = 0;
  pose.hipsRot.x = 0;
  pose.hipsRot.y = 0;
  pose.hipsRot.z = 0;
  pose.spineRot.x = breath * 0.5;
  pose.spineRot.y = 0;
  pose.spineRot.z = 0;
  pose.chestRot.x = breath * 0.65;
  pose.chestRot.y = 0;
  pose.chestRot.z = 0;
  pose.headRot.x = -breath * 0.45;
  pose.headRot.y = 0;
  pose.headRot.z = 0;
  pose.leftShoulderRot.x = 0.05;
  pose.leftShoulderRot.y = 0;
  pose.leftShoulderRot.z = 0.14;
  pose.leftForearmRot.x = -0.18;
  pose.leftForearmRot.y = 0;
  pose.leftForearmRot.z = 0;
  pose.leftWristRot.x = 0;
  pose.leftWristRot.y = 0;
  pose.leftWristRot.z = 0;
  pose.rightShoulderRot.x = 0.05;
  pose.rightShoulderRot.y = 0;
  pose.rightShoulderRot.z = -0.14;
  pose.rightForearmRot.x = -0.18;
  pose.rightForearmRot.y = 0;
  pose.rightForearmRot.z = 0;
  pose.rightWristRot.x = 0;
  pose.rightWristRot.y = 0;
  pose.rightWristRot.z = 0;
  pose.leftHipRot.x = 0;
  pose.leftHipRot.y = 0;
  pose.leftHipRot.z = 0;
  pose.leftShinRot.x = 0;
  pose.leftShinRot.y = 0;
  pose.leftShinRot.z = 0;
  pose.rightHipRot.x = 0;
  pose.rightHipRot.y = 0;
  pose.rightHipRot.z = 0;
  pose.rightShinRot.x = 0;
  pose.rightShinRot.y = 0;
  pose.rightShinRot.z = 0;
  pose.scarfSway.x = 0.07 + Math.sin(timeSec * 2.7 + seed) * 0.04;
  pose.scarfSway.y = 0;
  pose.scarfSway.z = Math.cos(timeSec * 2.1 + seed) * 0.035;
  return pose;
}

/**
 * Creates a reusable ActorPose container so hot Remotion/R3F render loops can pass
 * `outPose` into `evaluateMocapManifestPose` with literally zero heap allocations.
 */
export function createEmptyActorPose(): ActorPose {
  return {
    hipsPos: {x: 0, y: 0, z: 0},
    hipsRot: {x: 0, y: 0, z: 0},
    spineRot: {x: 0, y: 0, z: 0},
    chestRot: {x: 0, y: 0, z: 0},
    headRot: {x: 0, y: 0, z: 0},
    leftShoulderRot: {x: 0.05, y: 0, z: 0.14},
    leftForearmRot: {x: -0.18, y: 0, z: 0},
    leftWristRot: {x: 0, y: 0, z: 0},
    rightShoulderRot: {x: 0.05, y: 0, z: -0.14},
    rightForearmRot: {x: -0.18, y: 0, z: 0},
    rightWristRot: {x: 0, y: 0, z: 0},
    leftHipRot: {x: 0, y: 0, z: 0},
    leftShinRot: {x: 0, y: 0, z: 0},
    rightHipRot: {x: 0, y: 0, z: 0},
    rightShinRot: {x: 0, y: 0, z: 0},
    scarfSway: {x: 0.07, y: 0, z: 0},
  };
}

/**
 * Validates and normalizes an unknown payload (object or JSON string) against the
 * Phase 0 `MocapClipManifest` contract. Throws a descriptive Error on violation.
 */
export function validateMocapManifest(raw: unknown): MocapClipManifest {
  let payload: unknown = raw;
  if (typeof raw === 'string') {
    try {
      payload = JSON.parse(raw);
    } catch (err) {
      throw new Error(`MocapClipManifest JSON parse error: ${String(err)}`);
    }
  }

  if (!isPlainRecord(payload)) {
    throw new Error('MocapClipManifest root must be a plain object');
  }

  if (typeof payload.id !== 'string' || payload.id.trim().length === 0) {
    throw new Error('MocapClipManifest invalid field "id": expected non-empty string');
  }

  const fps = assertFiniteNumber(payload.fps, 'fps');
  if (fps <= 0) {
    throw new Error('MocapClipManifest invalid field "fps": must be > 0');
  }

  const durationSec = assertFiniteNumber(payload.durationSec, 'durationSec');
  if (durationSec < 0) {
    throw new Error('MocapClipManifest invalid field "durationSec": must be >= 0');
  }

  const floorClampedCm =
    payload.floorClampedCm === undefined
      ? DEFAULT_FLOOR_CLAMP_CM
      : assertFiniteNumber(payload.floorClampedCm, 'floorClampedCm');
  if (floorClampedCm < 0) {
    throw new Error('MocapClipManifest invalid field "floorClampedCm": must be >= 0');
  }

  if (payload.sourceVideo !== undefined && typeof payload.sourceVideo !== 'string') {
    throw new Error('MocapClipManifest invalid field "sourceVideo": expected string');
  }
  if (payload.glbPath !== undefined && typeof payload.glbPath !== 'string') {
    throw new Error('MocapClipManifest invalid field "glbPath": expected string');
  }

  if (!Array.isArray(payload.frames) || payload.frames.length === 0) {
    throw new Error('MocapClipManifest invalid field "frames": expected non-empty array');
  }

  const frames: MocapPoseFrame[] = new Array(payload.frames.length);
  for (let i = 0; i < payload.frames.length; i++) {
    const rawFrame = payload.frames[i];
    if (!isPlainRecord(rawFrame)) {
      throw new Error(`MocapClipManifest invalid frame[${i}]: expected object`);
    }

    const timeSec = assertFiniteNumber(rawFrame.timeSec, `frames[${i}].timeSec`);
    if (timeSec < 0) {
      throw new Error(`MocapClipManifest invalid frame[${i}].timeSec: must be >= 0`);
    }

    if (!Array.isArray(rawFrame.rootPos) || rawFrame.rootPos.length !== 3) {
      throw new Error(`MocapClipManifest invalid frame[${i}].rootPos: expected [x, y, z] tuple`);
    }
    const rootPos: [number, number, number] = [
      assertFiniteNumber(rawFrame.rootPos[0], `frames[${i}].rootPos[0]`),
      assertFiniteNumber(rawFrame.rootPos[1], `frames[${i}].rootPos[1]`),
      assertFiniteNumber(rawFrame.rootPos[2], `frames[${i}].rootPos[2]`),
    ];

    if (!isPlainRecord(rawFrame.joints)) {
      throw new Error(`MocapClipManifest invalid frame[${i}].joints: expected record`);
    }
    const joints: Record<string, MocapJointEuler> = {};
    for (const [jointName, eulerVal] of Object.entries(rawFrame.joints)) {
      joints[jointName] = parseJointEuler(eulerVal, `frames[${i}].joints.${jointName}`);
    }

    if (
      rawFrame.footContactLeft !== undefined &&
      typeof rawFrame.footContactLeft !== 'boolean'
    ) {
      throw new Error(`MocapClipManifest invalid frame[${i}].footContactLeft: expected boolean`);
    }
    if (
      rawFrame.footContactRight !== undefined &&
      typeof rawFrame.footContactRight !== 'boolean'
    ) {
      throw new Error(`MocapClipManifest invalid frame[${i}].footContactRight: expected boolean`);
    }

    frames[i] = {
      timeSec,
      rootPos,
      joints,
      ...(rawFrame.footContactLeft !== undefined ? {footContactLeft: rawFrame.footContactLeft} : {}),
      ...(rawFrame.footContactRight !== undefined ? {footContactRight: rawFrame.footContactRight} : {}),
    };
  }

  return {
    id: payload.id,
    fps,
    durationSec,
    floorClampedCm,
    ...(payload.sourceVideo !== undefined ? {sourceVideo: payload.sourceVideo} : {}),
    ...(payload.glbPath !== undefined ? {glbPath: payload.glbPath} : {}),
    frames,
  };
}

/**
 * Deterministically evaluates a baked `MocapClipManifest` into an `ActorPose` as a pure
 * function of `timeSec` (`frame = timeSec * fps`) with gimbal-free quaternion slerp via
 * `ScratchPool` and strict `y = 0` boot-sole floor-contact clamping.
 *
 * Pass `outPose` (from `createEmptyActorPose()`) in hot loops for strict zero-allocation reuse.
 */
export function evaluateMocapManifestPose(
  manifest: MocapClipManifest,
  timeSec: number,
  seed = 0,
  outPose?: ActorPose,
): ActorPose {
  const pose = outPose ?? createEmptyActorPose();
  const frames = manifest.frames;
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const safeSeed = Number.isFinite(seed) ? seed : 0;

  if (!frames || frames.length === 0) {
    return resetRestPoseInPlace(pose, safeTime, safeSeed);
  }

  const fps = Number.isFinite(manifest.fps) && manifest.fps > 0 ? manifest.fps : 30;
  const n = frames.length;
  const lastIdx = n - 1;
  const duration =
    Number.isFinite(manifest.durationSec) && manifest.durationSec > 0
      ? manifest.durationSec
      : frames[lastIdx].timeSec;
  const tClamped = clamp(safeTime, 0, Math.max(0, duration));

  // Locate interpolation bracket [f0, f1] purely deterministically (zero allocations)
  let idx0 = 0;
  let idx1 = 0;
  let alpha = 0;

  if (n > 1) {
    const fFloat = clamp(tClamped * fps, 0, lastIdx);
    const est0 = Math.floor(fFloat);
    const est1 = est0 < lastIdx ? est0 + 1 : lastIdx;

    if (
      tClamped >= frames[est0].timeSec - 1e-6 &&
      tClamped <= frames[est1].timeSec + 1e-6
    ) {
      idx0 = est0;
      idx1 = est1;
    } else if (tClamped <= frames[0].timeSec) {
      idx0 = 0;
      idx1 = 0;
    } else if (tClamped >= frames[lastIdx].timeSec) {
      idx0 = lastIdx;
      idx1 = lastIdx;
    } else {
      // Binary search fallback for manifests with variable frame timestamps
      let lo = 0;
      let hi = lastIdx;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].timeSec <= tClamped) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      idx0 = lo;
      idx1 = hi;
    }

    if (idx1 > idx0) {
      const span = frames[idx1].timeSec - frames[idx0].timeSec;
      alpha = span > 1e-7 ? clamp((tClamped - frames[idx0].timeSec) / span, 0, 1) : fFloat - idx0;
    }
  }

  const s0 = frames[idx0];
  const s1 = frames[idx1];
  const j0 = s0.joints;
  const j1 = s1.joints;

  // Interpolate canonical Mixamo skeleton Euler tracks via ScratchPool quaternion slerp
  slerpJointInto(pose.hipsRot, resolveJoint(j0, ALIAS_HIPS), resolveJoint(j1, ALIAS_HIPS), alpha, 0, 0, 0);
  slerpJointInto(pose.spineRot, resolveJoint(j0, ALIAS_SPINE), resolveJoint(j1, ALIAS_SPINE), alpha, 0, 0, 0);
  slerpJointInto(pose.chestRot, resolveJoint(j0, ALIAS_CHEST), resolveJoint(j1, ALIAS_CHEST), alpha, 0, 0, 0);
  slerpJointInto(pose.headRot, resolveJoint(j0, ALIAS_HEAD), resolveJoint(j1, ALIAS_HEAD), alpha, 0, 0, 0);

  slerpJointInto(
    pose.leftShoulderRot,
    resolveJoint(j0, ALIAS_L_ARM),
    resolveJoint(j1, ALIAS_L_ARM),
    alpha,
    0.05,
    0,
    0.14,
  );
  slerpJointInto(
    pose.leftForearmRot,
    resolveJoint(j0, ALIAS_L_FOREARM),
    resolveJoint(j1, ALIAS_L_FOREARM),
    alpha,
    -0.18,
    0,
    0,
  );
  slerpJointInto(
    pose.leftWristRot,
    resolveJoint(j0, ALIAS_L_HAND),
    resolveJoint(j1, ALIAS_L_HAND),
    alpha,
    0,
    0,
    0,
  );

  slerpJointInto(
    pose.rightShoulderRot,
    resolveJoint(j0, ALIAS_R_ARM),
    resolveJoint(j1, ALIAS_R_ARM),
    alpha,
    0.05,
    0,
    -0.14,
  );
  slerpJointInto(
    pose.rightForearmRot,
    resolveJoint(j0, ALIAS_R_FOREARM),
    resolveJoint(j1, ALIAS_R_FOREARM),
    alpha,
    -0.18,
    0,
    0,
  );
  slerpJointInto(
    pose.rightWristRot,
    resolveJoint(j0, ALIAS_R_HAND),
    resolveJoint(j1, ALIAS_R_HAND),
    alpha,
    0,
    0,
    0,
  );

  slerpJointInto(pose.leftHipRot, resolveJoint(j0, ALIAS_L_UPLEG), resolveJoint(j1, ALIAS_L_UPLEG), alpha, 0, 0, 0);
  slerpJointInto(pose.leftShinRot, resolveJoint(j0, ALIAS_L_LEG), resolveJoint(j1, ALIAS_L_LEG), alpha, 0, 0, 0);
  slerpJointInto(pose.rightHipRot, resolveJoint(j0, ALIAS_R_UPLEG), resolveJoint(j1, ALIAS_R_UPLEG), alpha, 0, 0, 0);
  slerpJointInto(pose.rightShinRot, resolveJoint(j0, ALIAS_R_LEG), resolveJoint(j1, ALIAS_R_LEG), alpha, 0, 0, 0);

  // Anatomical knee flexion clamp (knees flex backward >= 0 rad)
  pose.leftShinRot.x = clamp(pose.leftShinRot.x, 0, 2.05);
  pose.rightShinRot.x = clamp(pose.rightShinRot.x, 0, 2.05);

  // Deterministic secondary scarf sway (from baked track if present, otherwise seeded air wave)
  const scarf0 = resolveJoint(j0, ALIAS_SCARF);
  const scarf1 = resolveJoint(j1, ALIAS_SCARF);
  if (scarf0 !== undefined || scarf1 !== undefined) {
    slerpJointInto(pose.scarfSway, scarf0, scarf1, alpha, 0.07, 0, 0);
  } else {
    pose.scarfSway.x = 0.07 + Math.sin(tClamped * 2.7 + safeSeed) * 0.04;
    pose.scarfSway.y = 0;
    pose.scarfSway.z = Math.cos(tClamped * 2.1 + safeSeed) * 0.035;
  }

  // Root translation interpolation: converts world-space pelvis (y >= 0.45m) to ActorRig hip offset
  const rawX = s0.rootPos[0] + (s1.rootPos[0] - s0.rootPos[0]) * alpha;
  const rawY = s0.rootPos[1] + (s1.rootPos[1] - s0.rootPos[1]) * alpha;
  const rawZ = s0.rootPos[2] + (s1.rootPos[2] - s0.rootPos[2]) * alpha;

  const isWorldSpaceRoot = frames[0].rootPos[1] >= 0.45;
  let hipsOffsetY = isWorldSpaceRoot ? rawY - REST_HIP_WORLD_Y : rawY;

  // Floor-contact Y clamping: eliminate boot hover within floorClampedCm and prevent y < 0 sinking
  const dropL = legDropMeters(pose.leftHipRot.x, pose.leftShinRot.x);
  const dropR = legDropMeters(pose.rightHipRot.x, pose.rightShinRot.x);
  const maxDrop = Math.max(dropL, dropR);
  const lowestSoleY = REST_HIP_WORLD_Y + hipsOffsetY - maxDrop;

  const clampBandM = Math.max(
    0.03,
    (Number.isFinite(manifest.floorClampedCm) ? manifest.floorClampedCm : DEFAULT_FLOOR_CLAMP_CM) * 0.01,
  );
  const activeSample = alpha < 0.5 ? s0 : s1;
  const contactL = activeSample.footContactLeft;
  const contactR = activeSample.footContactRight;

  if (lowestSoleY < 0) {
    hipsOffsetY = maxDrop - REST_HIP_WORLD_Y;
  } else if (contactL === true || contactR === true) {
    const groundedDrop =
      contactL && contactR ? maxDrop : contactL ? dropL : dropR;
    hipsOffsetY = Math.max(groundedDrop, maxDrop) - REST_HIP_WORLD_Y;
  } else if (lowestSoleY <= clampBandM && contactL !== false && contactR !== false) {
    hipsOffsetY = maxDrop - REST_HIP_WORLD_Y;
  }

  // Guard maximum leg reach when grounded so pelvis never hovers above boot sole reach
  if (contactL === true || contactR === true || lowestSoleY <= clampBandM) {
    const plant = solveFootPlant(REST_HIP_JOINT_Y + hipsOffsetY, 0, THIGH_LEN, SHIN_TO_SOLE, true);
    if (plant.clamped && plant.hipAdjustmentY < 0) {
      hipsOffsetY = Math.max(maxDrop - REST_HIP_WORLD_Y, hipsOffsetY + plant.hipAdjustmentY);
    }
  }

  // Final hard invariant: lowest boot sole never sinks below y = 0
  if (REST_HIP_WORLD_Y + hipsOffsetY - maxDrop < 0) {
    hipsOffsetY = maxDrop - REST_HIP_WORLD_Y;
  }

  pose.hipsPos.x = rawX;
  pose.hipsPos.y = clamp(hipsOffsetY, -0.62, 1.5);
  pose.hipsPos.z = rawZ;

  return pose;
}
