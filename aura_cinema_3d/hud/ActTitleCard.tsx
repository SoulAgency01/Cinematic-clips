import React from 'react';
import {Easing, interpolate} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';

import {ActTitleCue} from '../v3/types/spacingAndStory';

const {fontFamily: cinzelFamily} = loadCinzel('normal', {weights: ['600', '700']});
const {fontFamily: playfairFamily} = loadPlayfair('italic', {weights: ['400', '600']});

export interface ActTitleCardProps {
  cues?: ActTitleCue[];
  rawFrame: number;
  fps: number;
}

/**
 * Minimal obsidian-translucent ink banner anchored strictly in the top safe zone (`top: 8.5%`)
 * during brief act pauses so center fighter faces and combat impact frames stay 100% clear.
 */
export const ActTitleCard: React.FC<ActTitleCardProps> = ({
  cues,
  rawFrame,
  fps,
}) => {
  if (!cues || cues.length === 0) {
    return null;
  }

  const activeCue = cues.find(
    (cue) => rawFrame >= cue.startFrame && rawFrame < cue.endFrame,
  );
  if (!activeCue) {
    return null;
  }

  const safeFps = Math.max(1, fps);
  const localFrame = Math.max(0, rawFrame - activeCue.startFrame);
  const duration = Math.max(1, activeCue.endFrame - activeCue.startFrame);
  const fadeFrames = Math.max(3, Math.min(Math.round(safeFps * 0.4), Math.floor(duration * 0.28)));

  const fadeIn = interpolate(localFrame, [0, fadeFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const fadeOut = interpolate(
    rawFrame,
    [activeCue.endFrame - fadeFrames, activeCue.endFrame],
    [1, 0],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.in(Easing.cubic),
    },
  );

  const opacity = fadeIn * fadeOut;
  if (opacity <= 0.005) {
    return null;
  }

  const riseY = interpolate(fadeIn, [0, 1], [-10, 0]);
  const ruleScale = interpolate(
    localFrame,
    [1, Math.max(6, fadeFrames + 4)],
    [0.15, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.out(Easing.cubic),
    },
  );
  const accentHex = activeCue.accentHex || '#7fb8ff';

  return (
    <div
      style={{
        position: 'absolute',
        top: '8.5%',
        left: '5%',
        right: '5%',
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '12px 34px 14px',
          borderRadius: 10,
          background:
            'linear-gradient(180deg, rgba(7, 8, 15, 0.86) 0%, rgba(4, 5, 10, 0.78) 100%)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          border: `1px solid ${accentHex}55`,
          boxShadow: `0 10px 30px rgba(0, 0, 0, 0.72), 0 0 22px ${accentHex}28`,
          opacity,
          transform: `translate3d(0, ${riseY.toFixed(2)}px, 0)`,
        }}
      >
        {/* Eyebrow with subtle flanking diamond pips */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 6,
          }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              backgroundColor: accentHex,
              transform: 'rotate(45deg)',
              opacity: 0.9,
            }}
          />
          <span
            style={{
              fontFamily: playfairFamily,
              fontSize: 21,
              fontWeight: 400,
              letterSpacing: '0.18em',
              color: accentHex,
              textShadow: '0 2px 8px rgba(0, 0, 0, 0.95)',
              whiteSpace: 'nowrap',
            }}
          >
            {activeCue.actLabel}
          </span>
          <span
            style={{
              width: 5,
              height: 5,
              backgroundColor: accentHex,
              transform: 'rotate(45deg)',
              opacity: 0.9,
            }}
          />
        </div>

        {/* Center-expanding hairline divider */}
        <div
          style={{
            width: 200,
            height: 1.5,
            marginBottom: 8,
            background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${accentHex} 50%, rgba(255,255,255,0) 100%)`,
            transform: `scaleX(${ruleScale.toFixed(4)})`,
            opacity: 0.85,
          }}
        />

        {/* Crisp Cinzel Act title */}
        <div
          style={{
            fontFamily: cinzelFamily,
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: '0.2em',
            paddingLeft: '0.2em',
            lineHeight: 1.08,
            color: '#F8F5EE',
            textAlign: 'center',
            textShadow: `0 3px 14px rgba(0, 0, 0, 0.95), 0 0 18px ${accentHex}44`,
            whiteSpace: 'nowrap',
          }}
        >
          {activeCue.title}
        </div>
      </div>
    </div>
  );
};
