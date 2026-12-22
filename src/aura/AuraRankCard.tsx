import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';
import {AuraRankCardSpec, AuraRankTheme} from './types';

const {fontFamily: cinzelFont} = loadCinzel('normal', {weights: ['700', '900'], subsets: ['latin']});
const {fontFamily: playfairFont} = loadPlayfair('normal', {weights: ['600', '700'], subsets: ['latin']});

const THEME_STYLES: Record<AuraRankTheme, {border: string; accent: string; glow: string; bgTint: string}> = {
  gold_divine: {
    border: '#f0c44d',
    accent: '#ffe38a',
    glow: 'rgba(245, 194, 62, 0.45)',
    bgTint: 'rgba(22, 18, 10, 0.88)',
  },
  cyan_error: {
    border: '#25dcff',
    accent: '#9cf1ff',
    glow: 'rgba(30, 206, 255, 0.52)',
    bgTint: 'rgba(8, 16, 28, 0.90)',
  },
  crimson_calamity: {
    border: '#ff304e',
    accent: '#ff96a5',
    glow: 'rgba(255, 42, 75, 0.52)',
    bgTint: 'rgba(26, 8, 14, 0.90)',
  },
};

export const AuraRankCard: React.FC<{cards?: AuraRankCardSpec[]}> = ({cards = []}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const card = cards.find((c) => frame >= c.startFrame && frame <= c.endFrame);
  if (!card) return null;

  const localF = frame - card.startFrame;
  const durF = Math.max(1, card.endFrame - card.startFrame);
  const slam = spring({frame: localF, fps, config: {damping: 12, stiffness: 260, mass: 0.72}});
  const scale = 1.28 - 0.28 * slam;
  const fadeOut = Math.min(1, (durF - localF) / 7);
  const st = THEME_STYLES[card.theme];

  // Diagonal gold/cyan shimmer sweep
  const shimmerPos = -60 + (localF / Math.max(18, durF)) * 220;
  // Brief 2-frame glitch flicker for ERROR ranks
  const isGlitch = card.theme === 'cyan_error' && (localF === 1 || localF === 3);
  const tx = isGlitch ? (localF === 1 ? -14 : 11) : 0;

  // Strictly inside Shorts/Reels safe zones (top >= 195px, right <= 890px, bottom <= 1340px)
  const topPx = card.position === 'lower_mid' ? 960 : 210;

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 530}}>
      <div
        style={{
          position: 'absolute',
          top: topPx,
          left: 64,
          width: 816, // right edge = 880px < 910px right action rail
          transform: `translateX(${tx}px) scale(${scale})`,
          opacity: Math.min(1, localF / 2) * fadeOut,
        }}
      >
        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: 12,
            backgroundColor: st.bgTint,
            border: `2.5px solid ${st.border}`,
            boxShadow: `0 12px 38px rgba(0,0,0,0.75), 0 0 28px ${st.glow}, inset 0 0 18px ${st.glow}`,
            padding: '22px 30px',
            backdropFilter: 'blur(10px)',
          }}
        >
          {/* Diagonal metallic shimmer sweep */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${shimmerPos}%`,
              width: '28%',
              background: 'linear-gradient(110deg, transparent, rgba(255,255,255,0.28), transparent)',
              transform: 'skewX(-18deg)',
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              fontFamily: cinzelFont,
              fontWeight: 700,
              fontSize: 20,
              letterSpacing: '0.26em',
              color: st.accent,
              marginBottom: 6,
              textTransform: 'uppercase',
            }}
          >
            {card.title}
          </div>
          <div
            style={{
              fontFamily: cinzelFont,
              fontWeight: 900,
              fontSize: 44,
              lineHeight: 1.06,
              letterSpacing: '0.06em',
              color: '#fffdf5',
              textShadow: `0 0 18px ${st.glow}`,
            }}
          >
            {card.rankLabel}
          </div>
          {card.subLabel && (
            <div
              style={{
                fontFamily: playfairFont,
                fontWeight: 600,
                fontSize: 23,
                color: 'rgba(255, 250, 238, 0.88)',
                marginTop: 6,
                letterSpacing: '0.04em',
              }}
            >
              {card.subLabel}
            </div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};
