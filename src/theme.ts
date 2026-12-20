import {Easing} from 'remotion';

export const THEME = {
  colors: {
    obsidian: '#080A12',
    obsidianGlass: 'rgba(8, 10, 18, 0.86)',
    obsidianDeep: '#04050A',
    gold: '#D4AF37',
    goldBright: '#F2D06B',
    goldDim: 'rgba(212, 175, 55, 0.35)',
    cyan: '#00E5FF',
    cyanDim: 'rgba(0, 229, 255, 0.28)',
    crimson: '#FF2A4B',
    crimsonDim: 'rgba(255, 42, 75, 0.30)',
    boneWhite: '#F5F7FA',
    mutedSilver: '#A8B2C1',
    inkBlack: '#0B0A0C',
  },
  fonts: {
    display: '"Cinzel", "Trajan Pro", "Palatino Linotype", "Book Antiqua", Georgia, serif',
    sans: '"Inter", "Segoe UI", "Roboto", system-ui, -apple-system, sans-serif',
    mono: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace',
  },
  springs: {
    hudEnter: {damping: 14, stiffness: 150, mass: 0.9},
    captionPop: {damping: 16, stiffness: 260, mass: 0.6},
    shockwave: {damping: 20, stiffness: 90, mass: 1.1},
    subtle: {damping: 22, stiffness: 110, mass: 1.0},
  },
  easings: {
    camera: Easing.out(Easing.cubic),
    smooth: Easing.inOut(Easing.cubic),
    exit: Easing.in(Easing.cubic),
    burst: Easing.out(Easing.exp),
  },
  safeZone: {
    topDangerPx: 150,
    rightDangerX: 910,
    rightDangerTopY: 820,
    rightDangerBottomY: 1600,
    bottomDangerY: 1382, // 1920 * 0.72 => bottom 28% reserved for YouTube Shorts / Reels UI
    hudTopPx: 190,
    hudLeftPx: 64,
    hudWidthPx: 816, // stays well left of right rail (64 + 816 = 880 < 910)
    captionBottomPx: 590, // 1920 - 590 = 1330 (strictly above y = 1360 & 1382)
    captionLeftPx: 64,
    captionRightPx: 190, // 1080 - 190 = 890 < 910 (strictly left of right action rail)
    captionWidthPx: 826, // 1080 - 64 - 190 = 826
  },
} as const;

export type AccentKey = 'gold' | 'cyan' | 'crimson';

export const getAccentColor = (accent: AccentKey = 'gold'): string => {
  if (accent === 'cyan') return THEME.colors.cyan;
  if (accent === 'crimson') return THEME.colors.crimson;
  return THEME.colors.gold;
};

export const getAccentDim = (accent: AccentKey = 'gold'): string => {
  if (accent === 'cyan') return THEME.colors.cyanDim;
  if (accent === 'crimson') return THEME.colors.crimsonDim;
  return THEME.colors.goldDim;
};
