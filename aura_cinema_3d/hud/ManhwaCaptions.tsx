import React from 'react';
import {interpolate, spring} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';

import {DialogueCue} from '../v3/types/spacingAndStory';

const {fontFamily: cinzelFamily} = loadCinzel('normal', {weights: ['600', '700']});
const {fontFamily: playfairNormalFamily} = loadPlayfair('normal', {weights: ['600', '700']});

export interface ManhwaCaptionsProps {
  cues: DialogueCue[];
  rawFrame: number;
  fps: number;
}

function formatSpeakerBadge(speakerId: string): string {
  return speakerId.replace(/[_-]+/g, ' ').trim().toUpperCase();
}

/**
 * Centered bold mobile serif dialogue captions anchored in the lower margin (`bottom: 13%`, `maxWidth: 88%`)
 * with heavy sumi-ink outline/shadow over wet floor reflections and speaker-colored accents.
 */
export const ManhwaCaptions: React.FC<ManhwaCaptionsProps> = ({
  cues,
  rawFrame,
  fps,
}) => {
  const activeCue = cues.find(
    (cue) => rawFrame >= cue.startFrame && rawFrame < cue.endFrame,
  );

  if (!activeCue) {
    return null;
  }

  const safeFps = Math.max(1, fps);
  const localFrame = Math.max(0, rawFrame - activeCue.startFrame);
  const cueDuration = Math.max(1, activeCue.endFrame - activeCue.startFrame);

  const popProgress = spring({
    frame: localFrame,
    fps: safeFps,
    config: {damping: 15, stiffness: 270, mass: 0.62},
  });

  const fadeIn = interpolate(localFrame, [0, 3], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const exitFrames = Math.min(4, Math.max(2, Math.floor(cueDuration * 0.14)));
  const exitStart = Math.max(activeCue.startFrame, activeCue.endFrame - exitFrames);
  const fadeOut = interpolate(rawFrame, [exitStart, activeCue.endFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const opacity = fadeIn * fadeOut;
  if (opacity <= 0.005) {
    return null;
  }

  const scale = interpolate(popProgress, [0, 1], [0.92, 1]);
  const translateY = interpolate(popProgress, [0, 1], [16, 0]);
  const accentHex = activeCue.captionAccentHex || '#7ce8ff';
  const speakerLabel = formatSpeakerBadge(activeCue.speakerId);

  return (
    <div
      style={{
        position: 'absolute',
        bottom: '13%',
        left: 0,
        right: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          maxWidth: '88%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          opacity,
          transform: `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
          transformOrigin: 'center bottom',
        }}
      >
        {/* Subtle speaker badge colored by captionAccentHex */}
        {speakerLabel.length > 0 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '5px 16px 5px 12px',
              backgroundColor: 'rgba(6, 8, 14, 0.84)',
              border: `1px solid ${accentHex}66`,
              borderLeft: `4px solid ${accentHex}`,
              borderRadius: 4,
              boxShadow: `0 6px 20px rgba(0, 0, 0, 0.78), 0 0 14px ${accentHex}33`,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                backgroundColor: accentHex,
                transform: 'rotate(45deg)',
                boxShadow: `0 0 8px ${accentHex}`,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: cinzelFamily,
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: '0.2em',
                color: accentHex,
                textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)',
              }}
            >
              {speakerLabel}
            </span>
          </div>
        )}

        {/* Caption plate with subtle left-bar accent and radial dark ink scrim over wet reflections */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'stretch',
            justifyContent: 'center',
            gap: 16,
            padding: '10px 22px',
            borderRadius: 10,
            background:
              'radial-gradient(ellipse 95% 85% at 50% 50%, rgba(5, 6, 12, 0.74) 0%, rgba(5, 6, 12, 0.42) 68%, rgba(5, 6, 12, 0) 100%)',
          }}
        >
          {/* Sleek vertical left-bar accent */}
          <div
            style={{
              width: 5,
              borderRadius: 3,
              background: `linear-gradient(180deg, ${accentHex}00 0%, ${accentHex} 22%, ${accentHex} 78%, ${accentHex}00 100%)`,
              boxShadow: `0 0 14px ${accentHex}aa`,
              flexShrink: 0,
            }}
          />

          <div
            style={{
              fontFamily: `"${playfairNormalFamily}", Georgia, "Times New Roman", serif`,
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '0.01em',
              color: '#FAF7F0',
              textAlign: 'center',
              WebkitTextStroke: '3px #05060B',
              paintOrder: 'stroke fill',
              textShadow: [
                '-2px -2px 0 #05060B',
                '2px -2px 0 #05060B',
                '-2px 2px 0 #05060B',
                '2px 2px 0 #05060B',
                '0 5px 16px rgba(0, 0, 0, 0.98)',
                '0 0 28px rgba(0, 0, 0, 0.95)',
                `0 0 18px ${accentHex}38`,
              ].join(', '),
            }}
          >
            {activeCue.text}
          </div>
        </div>
      </div>
    </div>
  );
};
