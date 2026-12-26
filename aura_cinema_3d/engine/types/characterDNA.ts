export type HairPreset = 'swept_wavy' | 'short_side_locks' | 'royal_short';
export type HatPreset = 'none' | 'bakers_toque' | 'royal_crown';
export type OutfitPreset = 'knit_scarf_casual' | 'baker_apron_satchel' | 'royal_velvet_robe';
export type FaceStyle = 'anime_cool' | 'vinyl_friendly' | 'stern_glow';
export type HandPose =
  | 'relaxed'
  | 'open_gesture'
  | 'point_accuse'
  | 'fist_brace'
  | 'shrug_palm'
  | 'sword_grip';
export type FabricType = 'knitRib' | 'wovenLinen' | 'royalVelvet' | 'matteVinylSkin';

export interface CharacterMaterialProfile {
  torsoFabric: FabricType;
  torsoRoughness: number;
  torsoBumpScale: number;
  skinRoughness: number;
  accentFabric?: FabricType;
  rimColor: string;
  rimStrength: number;
  warmBounceStrength: number;
}

export interface CharacterProportions {
  headWidth: number;
  headHeight: number;
  headDepth: number;
  torsoWidth: number;
  torsoHeight: number;
  torsoDepth: number;
  handScale: number;
  shoulderWidth: number;
}

export interface CharacterSockets {
  headSocketOffset: [number, number, number];
  leftHandSocketOffset: [number, number, number];
  rightHandSocketOffset: [number, number, number];
  mouthAnchorLocal: [number, number, number];
}

export interface ActorRigV3DNAExtensions {
  hornStyle?: 'demon_curved' | 'none';
  robeHemStyle?: 'martial_split' | 'tattered_cape' | 'none';
  pauldronStyle?: 'obsidian_spiked' | 'none';
  magmaCrackHex?: string;
  sideLockLength?: number;
}

export interface CharacterDNA {
  id: string;
  displayName: string;
  scale: number;
  proportions: CharacterProportions;
  palette: {
    skin: string;
    torso: string;
    pants: string;
    boot: string;
    accent: string;
    accentDark: string;
    gold: string;
    gem?: string;
    hair: string;
    eyePrimary: string;
    eyeSecondary: string;
    brow: string;
    hat?: string;
    forearmSkin?: boolean;
  };
  hairPreset: HairPreset;
  hatPreset: HatPreset;
  outfitPreset: OutfitPreset;
  accessories: {
    wheatStraw?: boolean;
    scarfBrooch?: boolean;
    flourDust?: boolean;
    apronTools?: boolean;
    satchel?: boolean;
    royalBeard?: boolean;
    royalPendant?: boolean;
  };
  faceStyle: FaceStyle;
  materialProfile: CharacterMaterialProfile;
  sockets: CharacterSockets;
  v3Extensions?: ActorRigV3DNAExtensions;
}
