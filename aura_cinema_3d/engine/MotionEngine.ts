import {
  ActorPose,
  ChoreographyPreset,
  easeInOutCubic,
  easeOutQuint,
  evaluateChoreographyAt,
} from './ChoreographyLibrary';

export type MotionClip = ChoreographyPreset;
export type {ActorPose, Vec3} from './ChoreographyLibrary';
export {easeInOutCubic, easeOutQuint};

/**
 * Deterministic MotionEngine v2 solver with true Disney/Anime overlap:
 * - Hips / spine / chest lead at frame t
 * - Head trails by 2 frames (~0.066s)
 * - Arms / wrists / scarf trail by 3 frames (~0.100s)
 * Supports optional seamless transition into a secondaryClip after reactionAtSec
 * (eliminates dead-air freezes right after dialogue ends!).
 */
export function solveActorPose(
  clip: MotionClip,
  localFrame: number,
  fps: number,
  seed: number,
  speechAmp: number,
  voiceRms = 0,
  secondaryClip?: MotionClip,
  secondaryStartSec?: number,
): ActorPose {
  const blendIntoSecondary = (tRaw: number): ActorPose => {
    const t = Math.max(0, tRaw);
    const primary = evaluateChoreographyAt(clip, t, seed, speechAmp, voiceRms);
    if (!secondaryClip || secondaryStartSec === undefined || t < secondaryStartSec) {
      return primary;
    }
    const secT = t - secondaryStartSec;
    const sec = evaluateChoreographyAt(secondaryClip, secT, seed, speechAmp * 0.15, voiceRms * 0.15);
    const w = easeInOutCubic(Math.min(1, secT / 0.28));

    const lerp = (a: number, b: number) => a + (b - a) * w;
    const lv = (a: {x: number; y: number; z: number}, b: {x: number; y: number; z: number}) => ({
      x: lerp(a.x, b.x),
      y: lerp(a.y, b.y),
      z: lerp(a.z, b.z),
    });

    return {
      hipsPos: lv(primary.hipsPos, sec.hipsPos),
      hipsRot: lv(primary.hipsRot, sec.hipsRot),
      spineRot: lv(primary.spineRot, sec.spineRot),
      chestRot: lv(primary.chestRot, sec.chestRot),
      headRot: lv(primary.headRot, sec.headRot),
      leftShoulderRot: lv(primary.leftShoulderRot, sec.leftShoulderRot),
      leftForearmRot: lv(primary.leftForearmRot, sec.leftForearmRot),
      leftWristRot: lv(primary.leftWristRot, sec.leftWristRot),
      rightShoulderRot: lv(primary.rightShoulderRot, sec.rightShoulderRot),
      rightForearmRot: lv(primary.rightForearmRot, sec.rightForearmRot),
      rightWristRot: lv(primary.rightWristRot, sec.rightWristRot),
      leftHandPose: w > 0.45 ? (sec.leftHandPose ?? primary.leftHandPose) : primary.leftHandPose,
      rightHandPose: w > 0.45 ? (sec.rightHandPose ?? primary.rightHandPose) : primary.rightHandPose,
      leftHipRot: lv(primary.leftHipRot, sec.leftHipRot),
      leftShinRot: lv(primary.leftShinRot, sec.leftShinRot),
      rightHipRot: lv(primary.rightHipRot, sec.rightHipRot),
      rightShinRot: lv(primary.rightShinRot, sec.rightShinRot),
      scarfSway: lv(primary.scarfSway, sec.scarfSway),
    };
  };

  const lead = blendIntoSecondary(localFrame / fps);
  const head = blendIntoSecondary((localFrame - 2) / fps);
  const trail = blendIntoSecondary((localFrame - 3) / fps);

  return {
    hipsPos: lead.hipsPos,
    hipsRot: lead.hipsRot,
    spineRot: lead.spineRot,
    chestRot: lead.chestRot,
    headRot: head.headRot,
    leftShoulderRot: trail.leftShoulderRot,
    leftForearmRot: trail.leftForearmRot,
    leftWristRot: trail.leftWristRot,
    rightShoulderRot: trail.rightShoulderRot,
    rightForearmRot: trail.rightForearmRot,
    rightWristRot: trail.rightWristRot,
    leftHandPose: lead.leftHandPose,
    rightHandPose: lead.rightHandPose,
    leftHipRot: lead.leftHipRot,
    leftShinRot: lead.leftShinRot,
    rightHipRot: lead.rightHipRot,
    rightShinRot: lead.rightShinRot,
    scarfSway: trail.scarfSway,
  };
}

export function shouldAutoBlink(globalFrame: number, seedOffset: number): boolean {
  const period = 88;
  const f = (globalFrame + seedOffset) % period;
  return f >= 84 && f <= 87;
}
