import {Easing} from 'remotion';

/**
 * Aura Hybrid Studio — Pillar #1 Editing Design Tokens
 * Applies: motion-art-direction, animation-principles, color-motion, shot-composition.
 * Pure deterministic constants — zero runtime randomness, zero Three.js imports.
 */

export const EDITING_TOKENS = {
  canvas: {
    width: 1080,
    height: 1920,
    fps: 30,
  },

  /** Motion curves & damped spring presets (cubic-bezier tuples + Remotion easings). */
  motion: {
    bezier: {
      easeOutExpo: [0.16, 1, 0.3, 1] as const,
      easeInExit: [0.7, 0, 0.84, 0] as const,
      easeImpactSnap: [0.08, 0.96, 0.22, 1] as const,
      easeInOutQuart: [0.76, 0, 0.24, 1] as const,
    },
    easing: {
      outExpo: Easing.bezier(0.16, 1, 0.3, 1),
      inExit: Easing.bezier(0.7, 0, 0.84, 0),
      impactSnap: Easing.bezier(0.08, 0.96, 0.22, 1),
      inOutQuart: Easing.bezier(0.76, 0, 0.24, 1),
    },
    springs: {
      punch: {damping: 12, stiffness: 320, mass: 0.55},
      card: {damping: 16, stiffness: 190, mass: 0.85},
      badge: {damping: 18, stiffness: 260, mass: 0.65},
      float: {damping: 22, stiffness: 90, mass: 1.15},
      caption: {damping: 15, stiffness: 280, mass: 0.52},
    },
    durationsMs: {
      revealMin: 400,
      revealMax: 600,
      exitFast: 240,
      starGlint: 130, // 0.13s ≈ 4 frames @ 30fps
      silenceDrop: 220, // 0.22s ≈ 7 frames @ 30fps
      equationHoldMin: 800,
      equationHoldMax: 1200,
    },
    staggerMs: {
      lines: 80, // 60–100ms
      words: 55, // 40–70ms
      chars: 28, // 20–40ms
      maxTotal: 800,
    },
    staggerFrames(fps: number, kind: 'lines' | 'words' | 'chars', count: number): number {
      const base = (this.staggerMs[kind] / 1000) * fps;
      const maxFrames = (this.staggerMs.maxTotal / 1000) * fps;
      if (count <= 1) return Math.round(base);
      return Math.min(base, maxFrames / count);
    },
  },

  /** 9:16 Safe Areas (1080×1920) — clears Reels/Shorts/TikTok chrome & action rails. */
  safeAreas: {
    top: 150,
    bottom: 1380, // bottom 28% reserved for channel handle, caption & audio bar
    left: 60,
    rightRail: 905, // x >= 905 reserved for Like / Comment / Share / Remix buttons
    hudBand: {
      top: 176,
      left: 64,
      width: 816, // right edge = 880 < 905
      height: 185,
    },
    captionBand: {
      top: 1120,
      bottom: 585, // 1920 - 585 = 1335 (strictly above bottom=1380)
      left: 64,
      right: 195, // 1080 - 195 = 885 < 905
      maxWidth: 821,
    },
    titleSafe: {
      top: 260,
      bottom: 1320,
      left: 72,
      right: 180,
    },
  },

  /** Locked Soul Frames / Friction Zero Character & Ink Color Tokens (with OKLCH notes). */
  colors: {
    soren: {
      primary: '#00F0FF', // oklch(0.87 0.16 205) — icy kinetic cyan
      secondary: '#1E2B3A', // slate navy coat
      highlight: '#F4FAFF', // crisp frost white
      glow: 'rgba(0, 240, 255, 0.34)',
    },
    darius: {
      primary: '#E11D48', // oklch(0.58 0.23 16) — pressure crimson
      secondary: '#F59E0B', // molten gold
      highlight: '#FFF1F2',
      glow: 'rgba(225, 29, 72, 0.36)',
    },
    veyr: {
      primary: '#D97706', // oklch(0.68 0.17 65) — amber gold
      secondary: '#0F1117', // obsidian ink
      highlight: '#FEF3C7',
      glow: 'rgba(217, 119, 6, 0.34)',
    },
    ink: {
      void: '#04060D',
      obsidian: '#080C16',
      plateGlass: 'rgba(7, 11, 20, 0.84)',
      plateBorder: 'rgba(244, 250, 255, 0.18)',
      stroke: '#05070B',
      white: '#F6F9FF',
      muted: '#9FB0CA',
      scrim: 'rgba(4, 6, 12, 0.72)',
      crimsonInkFlash: '#B80C2E',
      electricCyanVoid: '#00222E',
    },
  },

  typography: {
    display: "'Cinzel', 'Palatino Linotype', Georgia, serif",
    sans: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace",
  },
} as const;

export type CharacterPaletteKey = 'soren' | 'darius' | 'veyr';

export const getCharacterAccent = (key?: CharacterPaletteKey): string => {
  if (key === 'darius') return EDITING_TOKENS.colors.darius.primary;
  if (key === 'veyr') return EDITING_TOKENS.colors.veyr.primary;
  return EDITING_TOKENS.colors.soren.primary;
};
