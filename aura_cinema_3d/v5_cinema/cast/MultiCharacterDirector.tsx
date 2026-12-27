import React from 'react';
import {CharacterDNA, HandPose} from '../../engine/types/characterDNA';
import {ActorPose} from '../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, MouthCue} from '../../engine/FaceDecalSystem';
import {CelActorRig} from '../../v4/actors/CelActorRig';
import {CelStyleProfile} from '../../v3/types';

export type MultiActorLodTier = 'hero' | 'featured';

export interface MultiCharacterActorState {
  id: string;
  dna: CharacterDNA;
  lodTier: MultiActorLodTier;
  position: [number, number, number];
  rotationY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  handPose?: HandPose;
  visible?: boolean;
  emissiveEyes?: {enabled: boolean; colorHex: string; intensity: number};
  headSocketChild?: React.ReactNode;
  leftHandSocketChild?: React.ReactNode;
  rightHandSocketChild?: React.ReactNode;
  backSocketChild?: React.ReactNode;
}

export const HERO_R15_CEL_PROFILE: CelStyleProfile = {
  enabled: true,
  rampSteps: 3,
  outlineThicknessPx: 2.15,
  outlineHex: '#12101a',
  maxVfxTintBlend: 0.22,
  rimStrength: 0.42,
  faceShadowStability: 0.90,
  hitFlashMode: 'rim_preserved',
};

export const FEATURED_STUDENT_CEL_PROFILE: CelStyleProfile = {
  enabled: true,
  rampSteps: 3,
  outlineThicknessPx: 1.55,
  outlineHex: '#181826',
  maxVfxTintBlend: 0.16,
  rimStrength: 0.28,
  faceShadowStability: 0.86,
  hitFlashMode: 'rim_preserved',
};

export interface MultiCharacterDirectorProps {
  actors: MultiCharacterActorState[];
  warmRimHex?: string;
}

/**
 * GPU-safe Multi-Character Director staging 3 to 12+ unique full `r15_cinema` characters
 * simultaneously inside ONE frame using shared CelActorRig + ModularHair + UvOutfitPainter
 * + FaceDecalSystem v4 + global AntiWashoutGuard (zero throwaway capsule rigs).
 */
export const MultiCharacterDirector: React.FC<MultiCharacterDirectorProps> = ({
  actors,
  warmRimHex = '#ffcb7a',
}) => {
  return (
    <group name="multi_character_director">
      {actors.map((actor) => (
        <CelActorRig
          key={actor.id}
          dna={actor.dna}
          position={actor.position}
          rotationY={actor.rotationY}
          pose={actor.pose}
          eye={actor.eye}
          brow={actor.brow}
          mouth={actor.mouth}
          gaze={actor.gaze}
          handPose={actor.handPose}
          visible={actor.visible ?? true}
          emissiveEyes={actor.emissiveEyes}
          celProfile={actor.lodTier === 'hero' ? HERO_R15_CEL_PROFILE : FEATURED_STUDENT_CEL_PROFILE}
          warmRimHex={warmRimHex}
          headSocketChild={actor.headSocketChild}
          leftHandSocketChild={actor.leftHandSocketChild}
          rightHandSocketChild={actor.rightHandSocketChild}
          backSocketChild={actor.backSocketChild}
        />
      ))}
    </group>
  );
};
