import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {AuraCinemaCaption, AuraCinemaShot, AuraCinemaTitleCard} from './types';

const {fontFamily: playfairFont} = loadPlayfair('normal', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
});
const {fontFamily: playfairItalic} = loadPlayfair('italic', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
});
const {fontFamily: cinzelFont} = loadCinzel('normal', {
  weights: ['700', '900'],
  subsets: ['latin'],
});

interface ParsedSegment {
  text: string;
  upper: boolean;
}

function parseUpperTags(raw: string): ParsedSegment[] {
  const regex = /\[UPPER\](.*?)\[\/UPPER\]/gi;
  const parts: ParsedSegment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > last) {
      parts.push({text: raw.slice(last, match.index), upper: false});
    }
    parts.push({text: match[1].toUpperCase(), upper: true});
    last = match.index + match[0].length;
  }
  if (last < raw.length) {
    parts.push({text: raw.slice(last), upper: false});
  }
  return parts;
}

interface AuraCinemaCaptionsProps {
  captions: AuraCinemaCaption[];
  shots: AuraCinemaShot[];
  titleCard?: AuraCinemaTitleCard;
}

/**
 * Exact @idlemerchantrng Playfair Display + Cinzel captions & opening title card.
 * Kept strictly inside Shorts/Reels safe zones.
 */
export const AuraCinemaCaptions: React.FC<AuraCinemaCaptionsProps> = ({
  captions,
  shots,
  titleCard,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const timeSec = frame / fps;

  const activeShot = shots.find((s) => frame >= s.startFrame && frame < s.endFrame);

  // Opening / episode title card (e.g. "— AURA V —" / "In this" / "TOWN...")
  const showTitleCard =
    titleCard && frame >= titleCard.startFrame && frame <= titleCard.endFrame;

  if (showTitleCard && titleCard) {
    const localF = Math.max(0, frame - titleCard.startFrame);
    const durF = Math.max(1, titleCard.endFrame - titleCard.startFrame);
    const pop = spring({
      frame: localF,
      fps,
      config: {damping: 16, stiffness: 210, mass: 0.72},
    });
    const scale = 0.9 + 0.1 * pop;
    const fadeOut = Math.min(1, Math.max(0, (durF - localF) / 6));
    const fadeIn = Math.min(1, localF / 4);

    return (
      <AbsoluteFill style={{pointerEvents: 'none', zIndex: 520}}>
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 190,
            bottom: 620,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            padding: '22px 34px',
            borderRadius: 16,
            background:
              'radial-gradient(ellipse at center, rgba(6,8,18,0.72) 0%, rgba(6,8,18,0.36) 58%, rgba(6,8,18,0) 100%)',
            transform: `scale(${scale})`,
            opacity: fadeIn * fadeOut,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              marginBottom: 14,
            }}
          >
            <div style={{width: 48, height: 1.5, backgroundColor: 'rgba(245,214,132,0.85)'}} />
            <span
              style={{
                fontFamily: cinzelFont,
                fontWeight: 700,
                fontSize: 22,
                letterSpacing: '0.28em',
                color: '#f5d98a',
                textShadow: '0 3px 10px rgba(0,0,0,0.95)',
              }}
            >
              {titleCard.label}
            </span>
            <div style={{width: 48, height: 1.5, backgroundColor: 'rgba(245,214,132,0.85)'}} />
          </div>

          <div
            style={{
              fontFamily: playfairItalic,
              fontStyle: 'italic',
              fontWeight: 700,
              fontSize: 54,
              lineHeight: 1.04,
              color: '#fffdf5',
              WebkitTextStroke: '1.8px rgba(10,12,20,0.94)',
              paintOrder: 'stroke fill',
              textShadow: '0 4px 16px rgba(0,0,0,0.96), 0 0 24px rgba(0,0,0,0.8)',
            }}
          >
            {titleCard.leadText}
          </div>

          <div
            style={{
              fontFamily: cinzelFont,
              fontWeight: 900,
              fontSize: 84,
              lineHeight: 0.98,
              letterSpacing: '0.06em',
              color: '#fffdf5',
              WebkitTextStroke: '2px rgba(10,12,20,0.94)',
              paintOrder: 'stroke fill',
              textShadow:
                '0 6px 20px rgba(0,0,0,0.98), 0 0 30px rgba(30,190,255,0.45)',
            }}
          >
            {titleCard.heroWord}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // Auto-hide captions on shots explicitly marked hideCaption: true
  if (activeShot?.hideCaption) return null;

  const activeCaption = captions.find(
    (c) => timeSec >= c.startSec && timeSec < c.endSec,
  );
  if (!activeCaption) return null;

  const lineStartFrame = Math.round(activeCaption.startSec * fps);
  const localF = Math.max(0, frame - lineStartFrame);
  const pop = spring({
    frame: localF,
    fps,
    config: {damping: 18, stiffness: 320, mass: 0.5},
  });
  const scale = 0.94 + 0.06 * pop;
  const segments = parseUpperTags(activeCaption.text);
  const isItalic = activeCaption.style === 'italic';

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 510}}>
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 190,
          bottom: 585,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          textAlign: 'center',
          transform: `scale(${scale})`,
          transformOrigin: 'center bottom',
        }}
      >
        <p
          style={{
            margin: 0,
            maxWidth: 810,
            fontFamily: isItalic ? playfairItalic : playfairFont,
            fontStyle: isItalic ? 'italic' : 'normal',
            fontWeight: 700,
            fontSize: 50,
            lineHeight: 1.18,
            color: '#fffdf5',
            WebkitTextStroke: '1.8px rgba(10,12,20,0.94)',
            paintOrder: 'stroke fill',
            textShadow: '0 4px 14px rgba(0,0,0,0.94), 0 2px 6px rgba(0,0,0,0.98)',
          }}
        >
          {segments.map((seg, i) =>
            seg.upper ? (
              <span
                key={i}
                style={{
                  fontFamily: cinzelFont,
                  fontStyle: 'normal',
                  fontWeight: 900,
                  fontSize: '1.08em',
                  letterSpacing: '0.04em',
                  color: '#fff6d6',
                }}
              >
                {seg.text}
              </span>
            ) : (
              <span key={i}>{seg.text}</span>
            ),
          )}
        </p>
      </div>
    </AbsoluteFill>
  );
};
