import type {CharacterDNA} from '../../../engine/types/characterDNA';
import type {ModularHairStyleId} from '../../../engine/hair/ModularHairCatalog';
import type {CastId} from '../types/frictionZeroTypes';

export {CastSignatureAttachments} from './CastSignatureAttachments';
export type {CastSignatureAttachmentsProps} from './CastSignatureAttachments';

/** Uniform neutral-silver rim lock shared across ALL 10 cast members (zero drift). */
const UNIFORM_RIM_COLOR = '#c8d8f0';
const UNIFORM_RIM_STRENGTH = 0.58;
const UNIFORM_WARM_BOUNCE = 0.22;
const UNIFORM_TORSO_ROUGHNESS = 0.78;
const UNIFORM_SKIN_ROUGHNESS = 0.56;

const BASE_PROPORTIONS = {
  headWidth: 0.72,
  headHeight: 0.68,
  headDepth: 0.68,
  torsoWidth: 0.76,
  torsoHeight: 0.86,
  torsoDepth: 0.44,
  handScale: 0.96,
  shoulderWidth: 1.0,
} as const;

const BASE_SOCKETS = {
  headSocketOffset: [0, 0.94, 0] as [number, number, number],
  leftHandSocketOffset: [-0.52, -0.34, 0.14] as [number, number, number],
  rightHandSocketOffset: [0.52, -0.34, 0.14] as [number, number, number],
  mouthAnchorLocal: [0, -0.14, 0.34] as [number, number, number],
};

function makeMaterialProfile(
  torsoFabric: CharacterDNA['materialProfile']['torsoFabric'],
): CharacterDNA['materialProfile'] {
  return {
    torsoFabric,
    torsoRoughness: UNIFORM_TORSO_ROUGHNESS,
    torsoBumpScale: 0.04,
    skinRoughness: UNIFORM_SKIN_ROUGHNESS,
    accentFabric: 'wovenLinen',
    rimColor: UNIFORM_RIM_COLOR,
    rimStrength: UNIFORM_RIM_STRENGTH,
    warmBounceStrength: UNIFORM_WARM_BOUNCE,
  };
}

/**
 * Exact turnaround-locked CharacterDNA registry for "FRICTION ZERO" Ep 01 (Soul Frames).
 * Every cast member strictly locks:
 *   bodyPreset: 'r15_cinema', handStyle: 'blocky_cuff',
 *   uniform rimColor '#c8d8f0', torsoRoughness 0.78, skinRoughness 0.56.
 */
export const FRICTION_ZERO_CAST: Record<CastId, CharacterDNA> = {
  // 1. Soren (16672, scale 1.0) — bare silver μ crest via 3D prop; NO tie, NO belt, NO shield, NO winged back crest
  soren: {
    id: 'soren',
    displayName: 'Soren',
    scale: 1.0,
    proportions: {...BASE_PROPORTIONS},
    palette: {
      skin: '#efd2bd',
      torso: '#2c3648',
      pants: '#1d222c',
      boot: '#191d26',
      accent: '#b8c4d4',
      accentDark: '#22262e',
      gold: '#b8c4d4',
      hair: '#262b36',
      eyePrimary: '#6c7888',
      eyeSecondary: '#b8c6d6',
      brow: '#262b36',
      forearmSkin: false,
    },
    hairPreset: 'swept_wavy',
    hatPreset: 'none',
    outfitPreset: 'knit_scarf_casual',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'messy_shonen_layers',
    modularHairTipHex: '#8e98ad',
    outfitUV: {
      baseHex: '#2c3648',
      lapelStyle: 'street_jacket',
      trimHex: '#b8c4d4',
      buttonStyle: 'silver_single',
      chestEmblem: 'none',
      collarHex: '#22262e',
      cuffAccentHex: '#b8c4d4',
      clothSeamShading: 0.34,
    },
  },

  // 2. Darius (16671, scale 1.04) — amber-red eyes, crimson double-breasted coat, dark collar (NO white ruffled cravat)
  darius: {
    id: 'darius',
    displayName: 'Darius',
    scale: 1.04,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.80,
      shoulderWidth: 1.05,
    },
    palette: {
      skin: '#f0d4be',
      torso: '#7a1e24',
      pants: '#1a181e',
      boot: '#6b1b20',
      accent: '#d8b254',
      accentDark: '#1a181e',
      gold: '#d8b254',
      gem: '#ff6430',
      hair: '#361f1a',
      eyePrimary: '#c83820',
      eyeSecondary: '#ff8844',
      brow: '#2c1814',
      forearmSkin: false,
    },
    hairPreset: 'swept_wavy',
    hatPreset: 'none',
    outfitPreset: 'royal_velvet_robe',
    accessories: {},
    faceStyle: 'stern_glow',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'noble_swept_fringe',
    modularHairTipHex: '#4f2c24',
    outfitUV: {
      baseHex: '#7a1e24',
      lapelStyle: 'trench_coat',
      trimHex: '#d8b254',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'none',
      collarHex: '#1a181e',
      cuffAccentHex: '#d8b254',
      clothSeamShading: 0.36,
    },
  },

  // 3. Mina (16673, scale 0.94) — teal-slate blazer, gold trim, triangle prism chest crest via 3D prop
  mina: {
    id: 'mina',
    displayName: 'Mina',
    scale: 0.94,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.70,
      torsoDepth: 0.40,
      shoulderWidth: 0.92,
      handScale: 0.90,
    },
    palette: {
      skin: '#f2d8c4',
      torso: '#245a66',
      pants: '#1d3c45',
      boot: '#2c2320',
      accent: '#d8b454',
      accentDark: '#1b3f47',
      gold: '#d8b454',
      gem: '#5ce8ff',
      hair: '#5c3b28',
      eyePrimary: '#b87826',
      eyeSecondary: '#f2c464',
      brow: '#4a2e1f',
      forearmSkin: false,
    },
    hairPreset: 'short_side_locks',
    hatPreset: 'none',
    outfitPreset: 'baker_apron_satchel',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'long_ponytail',
    modularHairTipHex: '#7a5138',
    outfitUV: {
      baseHex: '#245a66',
      lapelStyle: 'academy_blazer',
      trimHex: '#d8b454',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'none',
      collarHex: '#1c2630',
      cuffAccentHex: '#d8b454',
      clothSeamShading: 0.30,
    },
  },

  // 4. Veyr (16674, scale 1.22) — obsidian sovereign coat, heavy gold-trimmed shoulder capelet via 3D prop
  veyr: {
    id: 'veyr',
    displayName: 'Grand Arbiter Veyr',
    scale: 1.22,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.88,
      torsoHeight: 0.90,
      torsoDepth: 0.48,
      shoulderWidth: 1.14,
      handScale: 1.02,
    },
    palette: {
      skin: '#e8cbb4',
      torso: '#181920',
      pants: '#14151b',
      boot: '#141418',
      accent: '#d8b250',
      accentDark: '#0f1015',
      gold: '#d8b250',
      gem: '#ffcf5c',
      hair: '#23242c',
      eyePrimary: '#c88418',
      eyeSecondary: '#ffcf5c',
      brow: '#23242c',
      forearmSkin: false,
    },
    hairPreset: 'royal_short',
    hatPreset: 'none',
    outfitPreset: 'royal_velvet_robe',
    accessories: {},
    faceStyle: 'stern_glow',
    materialProfile: makeMaterialProfile('royalVelvet'),
    sockets: {
      headSocketOffset: [0, 0.98, 0],
      leftHandSocketOffset: [-0.58, -0.34, 0.15],
      rightHandSocketOffset: [0.58, -0.34, 0.15],
      mouthAnchorLocal: [0, -0.14, 0.34],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'royal_slickback',
    modularHairTipHex: '#a8adb8',
    outfitUV: {
      baseHex: '#181920',
      lapelStyle: 'trench_coat',
      trimHex: '#d8b250',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'none',
      collarHex: '#0f1015',
      cuffAccentHex: '#d8b250',
      clothSeamShading: 0.38,
    },
  },

  // 5. Analytical Student (16683, scale 0.93) — sleek bob, beige vest, silver rectangular glasses + tablet prop
  analytical_student: {
    id: 'analytical_student',
    displayName: 'Analytical Student',
    scale: 0.93,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.70,
      torsoDepth: 0.40,
      shoulderWidth: 0.92,
      handScale: 0.90,
    },
    palette: {
      skin: '#f2d9c6',
      torso: '#213942',
      pants: '#1a272e',
      boot: '#242228',
      accent: '#bfc8d4',
      accentDark: '#162830',
      gold: '#bfc8d4',
      hair: '#382822',
      eyePrimary: '#48505c',
      eyeSecondary: '#8692a4',
      brow: '#2e201b',
      forearmSkin: false,
    },
    hairPreset: 'short_side_locks',
    hatPreset: 'none',
    outfitPreset: 'knit_scarf_casual',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'sleek_bob',
    modularHairTipHex: '#4f3a32',
    outfitUV: {
      baseHex: '#213942',
      lapelStyle: 'academy_blazer',
      trimHex: '#bfc8d4',
      buttonStyle: 'silver_single',
      chestEmblem: 'academy_shield',
      collarHex: '#d6c8ae',
      cuffAccentHex: '#bfc8d4',
      clothSeamShading: 0.30,
    },
  },

  // 6. Noble Crony (16684, scale 0.98) — golden-blonde side part, crimson blazer, white ruffled cravat
  noble_crony: {
    id: 'noble_crony',
    displayName: 'Noble Crony',
    scale: 0.98,
    proportions: {...BASE_PROPORTIONS},
    palette: {
      skin: '#f3d8c2',
      torso: '#7a2026',
      pants: '#1e1c24',
      boot: '#221a1a',
      accent: '#d8b254',
      accentDark: '#52151a',
      gold: '#d8b254',
      hair: '#d4af6e',
      eyePrimary: '#3d78b8',
      eyeSecondary: '#84b8eb',
      brow: '#9a7a42',
      forearmSkin: false,
    },
    hairPreset: 'swept_wavy',
    hatPreset: 'none',
    outfitPreset: 'royal_velvet_robe',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'side_part_classic',
    modularHairTipHex: '#ebd09a',
    outfitUV: {
      baseHex: '#7a2026',
      lapelStyle: 'academy_blazer',
      trimHex: '#d8b254',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'academy_shield',
      collarHex: '#f4f0e8',
      cuffAccentHex: '#d8b254',
      clothSeamShading: 0.32,
    },
  },

  // 7. Bruiser (16685, scale 1.12) — sleeveless burgundy vest, light ivory forearms
  bruiser: {
    id: 'bruiser',
    displayName: 'Bruiser',
    scale: 1.12,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.88,
      torsoDepth: 0.49,
      shoulderWidth: 1.12,
      handScale: 1.08,
    },
    palette: {
      skin: '#e8c4a8',
      torso: '#5e2026',
      pants: '#222026',
      boot: '#261f1e',
      accent: '#e8e6e0',
      accentDark: '#3d1418',
      gold: '#d8b254',
      hair: '#3c261c',
      eyePrimary: '#b57228',
      eyeSecondary: '#e8ad5c',
      brow: '#2d1c15',
      forearmSkin: false,
    },
    hairPreset: 'royal_short',
    hatPreset: 'none',
    outfitPreset: 'knit_scarf_casual',
    accessories: {},
    faceStyle: 'stern_glow',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [0, 0.96, 0],
      leftHandSocketOffset: [-0.57, -0.34, 0.14],
      rightHandSocketOffset: [0.57, -0.34, 0.14],
      mouthAnchorLocal: [0, -0.14, 0.34],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'short_crop_tuft',
    modularHairTipHex: '#59392b',
    outfitUV: {
      baseHex: '#5e2026',
      lapelStyle: 'academy_blazer',
      trimHex: '#d8b254',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'academy_shield',
      collarHex: '#e8e6e0',
      cuffAccentHex: '#e8e6e0',
      clothSeamShading: 0.34,
    },
  },

  // 8. Twin-Braid Mage (16686, scale 0.92) — ash-lavender braids, purple eyes, teal-navy blazer
  twin_braid_mage: {
    id: 'twin_braid_mage',
    displayName: 'Twin-Braid Mage',
    scale: 0.92,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.69,
      torsoDepth: 0.40,
      shoulderWidth: 0.91,
      handScale: 0.89,
    },
    palette: {
      skin: '#f4dccb',
      torso: '#203642',
      pants: '#1a2a36',
      boot: '#24202c',
      accent: '#d8b664',
      accentDark: '#16252e',
      gold: '#d8b664',
      gem: '#9b78f0',
      hair: '#a493ba',
      eyePrimary: '#6e4cc2',
      eyeSecondary: '#b294f2',
      brow: '#7a6991',
      forearmSkin: false,
    },
    hairPreset: 'short_side_locks',
    hatPreset: 'none',
    outfitPreset: 'baker_apron_satchel',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'twin_braids',
    modularHairTipHex: '#cfc2e0',
    outfitUV: {
      baseHex: '#203642',
      lapelStyle: 'academy_blazer',
      trimHex: '#d8b664',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'academy_shield',
      collarHex: '#2a3e4d',
      cuffAccentHex: '#d8b664',
      clothSeamShading: 0.30,
    },
  },

  // 9. Proctor (synthesized official, scale 1.05) — silver-grey slickback, emerald-gold double-breasted coat
  proctor: {
    id: 'proctor',
    displayName: 'Exam Proctor',
    scale: 1.05,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.78,
      shoulderWidth: 1.02,
    },
    palette: {
      skin: '#ebd0ba',
      torso: '#1c4236',
      pants: '#17211e',
      boot: '#1b1e1c',
      accent: '#d8b458',
      accentDark: '#122b23',
      gold: '#d8b458',
      hair: '#a8b0bc',
      eyePrimary: '#4d6458',
      eyeSecondary: '#90b0a0',
      brow: '#7e8691',
      forearmSkin: false,
    },
    hairPreset: 'royal_short',
    hatPreset: 'none',
    outfitPreset: 'royal_velvet_robe',
    accessories: {},
    faceStyle: 'stern_glow',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'royal_slickback',
    modularHairTipHex: '#d2d9e4',
    outfitUV: {
      baseHex: '#1c4236',
      lapelStyle: 'trench_coat',
      trimHex: '#d8b458',
      buttonStyle: 'gold_double_row',
      chestEmblem: 'academy_shield',
      collarHex: '#122b23',
      cuffAccentHex: '#d8b458',
      clothSeamShading: 0.34,
    },
  },

  // 10. Witness Extra (distinct extra, scale 0.95) — auburn curled fluff, teal-slate blazer
  witness_extra: {
    id: 'witness_extra',
    displayName: 'Academy Witness',
    scale: 0.95,
    proportions: {
      ...BASE_PROPORTIONS,
      torsoWidth: 0.72,
      shoulderWidth: 0.95,
    },
    palette: {
      skin: '#f0d2bc',
      torso: '#23424c',
      pants: '#1b2830',
      boot: '#242022',
      accent: '#d8b254',
      accentDark: '#182d34',
      gold: '#d8b254',
      hair: '#7a3f2a',
      eyePrimary: '#526f7a',
      eyeSecondary: '#90b2bf',
      brow: '#5e2f1f',
      forearmSkin: false,
    },
    hairPreset: 'swept_wavy',
    hatPreset: 'none',
    outfitPreset: 'knit_scarf_casual',
    accessories: {},
    faceStyle: 'anime_cool',
    materialProfile: makeMaterialProfile('wovenLinen'),
    sockets: {
      headSocketOffset: [...BASE_SOCKETS.headSocketOffset],
      leftHandSocketOffset: [...BASE_SOCKETS.leftHandSocketOffset],
      rightHandSocketOffset: [...BASE_SOCKETS.rightHandSocketOffset],
      mouthAnchorLocal: [...BASE_SOCKETS.mouthAnchorLocal],
    },
    bodyPreset: 'r15_cinema',
    handStyle: 'blocky_cuff',
    modularHairStyle: 'curled_fluff',
    modularHairTipHex: '#a35b3f',
    outfitUV: {
      baseHex: '#23424c',
      lapelStyle: 'academy_blazer',
      trimHex: '#d8b254',
      buttonStyle: 'silver_single',
      chestEmblem: 'academy_shield',
      collarHex: '#d8d4cc',
      cuffAccentHex: '#d8b254',
      clothSeamShading: 0.30,
    },
  },
};

export const CAST_LIST: CharacterDNA[] = [
  FRICTION_ZERO_CAST.soren,
  FRICTION_ZERO_CAST.darius,
  FRICTION_ZERO_CAST.mina,
  FRICTION_ZERO_CAST.veyr,
  FRICTION_ZERO_CAST.analytical_student,
  FRICTION_ZERO_CAST.noble_crony,
  FRICTION_ZERO_CAST.bruiser,
  FRICTION_ZERO_CAST.twin_braid_mage,
  FRICTION_ZERO_CAST.proctor,
  FRICTION_ZERO_CAST.witness_extra,
];

export interface CrowdSpectatorSlot {
  id: string;
  index: number;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  coatHex: string;
  trimHex: string;
  hairHex: string;
  skinHex: string;
  pantsHex: string;
  hairStyle: ModularHairStyleId;
  hasUmbrella: boolean;
  umbrellaHex: string;
  heightTier: 'courtyard' | 'balcony';
  phaseOffset: number;
}

const CROWD_COATS = ['#213942', '#26444e', '#1f3644', '#5c2028', '#2a3846', '#1e4238', '#332e44'];
const CROWD_TRIMS = ['#d8b254', '#bfc8d4', '#cfb062', '#a8b6c8'];
const CROWD_HAIRS = ['#2d201c', '#4f3528', '#784d30', '#a98952', '#252936', '#693c34', '#8e84a4', '#4e3c38'];
const CROWD_SKINS = ['#f2d7c2', '#e9c8ae', '#f5decb', '#dfb89a', '#eccfb6'];
const CROWD_PANTS = ['#1b2028', '#1e262e', '#221c22', '#1a2328'];
const CROWD_UMBRELLAS = ['#1d4e5a', '#245866', '#193d4a', '#2b5e68'];
const CROWD_HAIR_STYLES: ModularHairStyleId[] = [
  'side_part_classic',
  'sleek_bob',
  'short_crop_tuft',
  'curled_fluff',
  'messy_shonen_layers',
  'long_ponytail',
  'noble_swept_fringe',
  'twin_braids',
];

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates 28 deterministic, non-clone Academy spectators flanking the courtyard
 * colonnades (20 ground-tier arc slots + 8 upper balcony overlook slots).
 * Clear of combat radius >= 3.9m and front camera sightline corridor.
 */
export function buildAcademyCrowdSlots(): CrowdSpectatorSlot[] {
  const rng = mulberry32(16675);
  const slots: CrowdSpectatorSlot[] = [];

  // 20 ground-tier spectators arranged along left/right crescent flanks (10 each)
  for (let i = 0; i < 20; i++) {
    const isLeft = i < 10;
    const localIdx = isLeft ? i : i - 10;
    const backRow = localIdx >= 5;
    const colIdx = localIdx % 5;

    const baseX = (isLeft ? -1 : 1) * (backRow ? 4.85 + rng() * 0.45 : 3.95 + rng() * 0.35);
    const baseZ = -4.2 + colIdx * 1.65 + (backRow ? 0.55 : 0) + (rng() - 0.5) * 0.25;
    const lookX = 0;
    const lookZ = -0.6;
    const rotY = Math.atan2(lookX - baseX, lookZ - baseZ);

    slots.push({
      id: `crowd_ground_${i}`,
      index: i,
      position: [Number(baseX.toFixed(3)), 0, Number(baseZ.toFixed(3))],
      rotationY: Number(rotY.toFixed(3)),
      scale: Number((0.91 + rng() * 0.14).toFixed(3)),
      coatHex: CROWD_COATS[(i * 3 + Math.floor(rng() * 3)) % CROWD_COATS.length],
      trimHex: CROWD_TRIMS[(i + Math.floor(rng() * 2)) % CROWD_TRIMS.length],
      hairHex: CROWD_HAIRS[(i * 5 + Math.floor(rng() * 2)) % CROWD_HAIRS.length],
      skinHex: CROWD_SKINS[(i * 2 + Math.floor(rng() * 3)) % CROWD_SKINS.length],
      pantsHex: CROWD_PANTS[i % CROWD_PANTS.length],
      hairStyle: CROWD_HAIR_STYLES[(i + Math.floor(rng() * 4)) % CROWD_HAIR_STYLES.length],
      hasUmbrella: i % 3 !== 1,
      umbrellaHex: CROWD_UMBRELLAS[i % CROWD_UMBRELLAS.length],
      heightTier: 'courtyard',
      phaseOffset: Number((rng() * Math.PI * 2).toFixed(3)),
    });
  }

  // 8 elevated gallery/balcony flank spectators overlooking the arena (leaving center [0, 3.6, -7.2] clear for Veyr)
  const balconyCoords: ReadonlyArray<[number, number, number]> = [
    [-2.85, 3.6, -7.35],
    [-2.05, 3.6, -7.48],
    [2.05, 3.6, -7.48],
    [2.85, 3.6, -7.35],
    [-5.25, 3.25, -4.5],
    [-5.25, 3.25, -1.6],
    [5.25, 3.25, -4.5],
    [5.25, 3.25, -1.6],
  ];

  balconyCoords.forEach(([bx, by, bz], k) => {
    const idx = 20 + k;
    const rotY = Math.atan2(-bx, -bz);
    slots.push({
      id: `crowd_balcony_${k}`,
      index: idx,
      position: [bx, by, bz],
      rotationY: Number(rotY.toFixed(3)),
      scale: Number((0.92 + rng() * 0.11).toFixed(3)),
      coatHex: CROWD_COATS[(idx * 2 + 1) % CROWD_COATS.length],
      trimHex: CROWD_TRIMS[(idx + 1) % CROWD_TRIMS.length],
      hairHex: CROWD_HAIRS[(idx * 3 + 2) % CROWD_HAIRS.length],
      skinHex: CROWD_SKINS[(idx + 2) % CROWD_SKINS.length],
      pantsHex: CROWD_PANTS[(idx + 1) % CROWD_PANTS.length],
      hairStyle: CROWD_HAIR_STYLES[(idx * 3) % CROWD_HAIR_STYLES.length],
      hasUmbrella: k % 2 === 0,
      umbrellaHex: CROWD_UMBRELLAS[(k + 1) % CROWD_UMBRELLAS.length],
      heightTier: 'balcony',
      phaseOffset: Number((rng() * Math.PI * 2).toFixed(3)),
    });
  });

  return slots;
}
