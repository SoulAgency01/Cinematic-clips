import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {AuraDialogueLine, AuraLoopTitleCardSpec} from './types';

// Load exact @idlemerchantrng fonts via @remotion/google-fonts
const {fontFamily: playfairFont} = loadPlayfair('normal', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
});
const {fontFamily: playfairItalic} = loadPlayfair('italic', {
  weights: ['600', '700'],
  subsets: ['latin'],
});
const {fontFamily: cinzelFont} = loadCinzel('normal', {
  weights: ['700', '900'],
  subsets: ['latin'],
});

interface AuraSerifCaptionsProps {
  dialogue: AuraDialogueLine[];
  loopTitleCard?: AuraLoopTitleCardSpec;
}

interface ParsedSegment {
  text: string;
  upper: boolean;
}

function parseUpperTags(raw: string): ParsedSegment[] {
  const regex = /\[UPPER\](.*?)\[\/UPPER\]/gi;
  const parts: ParsedSegment[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    if (m.index > last) {
      parts.push({text: raw.slice(last, m.index), upper: false});
    }
    parts.push({text: m[1].toUpperCase(), upper: true});
    last = m.index + m[0].length;
  }
  if (last < raw.length) {
    parts.push({text: raw.slice(last), upper: false});
  }
  return parts;
}

/**
 * Exact @idlemerchantrng Playfair Display + Cinzel Serif Captions & Loop Card.
 * Strictly inside YouTube Shorts & Reels safe zones:
 *   left: 64px, right: 190px (max x=890 < 910), bottom >= 575px (y <= 1345 < 1360)
 */
export const AuraSerifCaptions: React.FC<AuraSerifCaptionsProps> = ({
  dialogue,
  loopTitleCard,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const timeSec = frame / fps;

  // Check active loop title card
  const showLoopCard =
    loopTitleCard &&
    frame >= loopTitleCard.startFrame &&
    frame <= loopTitleCard.endFrame;

  const activeLine = dialogue.find((d) => {
    const end = d.endSec ?? d.startSec + 2.8;
    return timeSec >= d.startSec && timeSec < end;
  });

  if (showLoopCard && loopTitleCard) {
    const lf = frame - loopTitleCard.startFrame;
    const pop = spring({
      frame: lf,
      fps,
      config: {damping: 16, stiffness: 200, mass: 0.75},
    });
    const scale = 0.90 + 0.10 * pop;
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
            background: 'radial-gradient(ellipse at center, rgba(6,8,18,0.72) 0%, rgba(6,8,18,0.38) 58%, rgba(6,8,18,0) 100%)',
            transform: `scale(${scale})`,
            opacity: Math.min(1, lf / 4),
          }}
        >
          {/* Thin gold-cream horizontal rule + episode label */}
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
              {loopTitleCard.label}
            </span>
            <div style={{width: 48, height: 1.5, backgroundColor: 'rgba(245,214,132,0.85)'}} />
          </div>

          {/* Bold mixed serif hook bridging back to frame 0 */}
          <div
            style={{
              fontFamily: playfairItalic,
              fontStyle: 'italic',
              fontWeight: 700,
              fontSize: 54,
              lineHeight: 1.02,
              color: '#fffdf5',
              textShadow: '0 4px 16px rgba(0,0,0,0.96), 0 0 24px rgba(0,0,0,0.8)',
            }}
          >
            {loopTitleCard.leadText}
          </div>
          <div
            style={{
              fontFamily: cinzelFont,
              fontWeight: 900,
              fontSize: 82,
              lineHeight: 0.98,
              letterSpacing: '0.06em',
              color: '#fffdf5',
              textShadow:
                '0 6px 20px rgba(0,0,0,0.98), 0 0 30px rgba(30,190,255,0.45)',
            }}
          >
            {loopTitleCard.heroWord}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (!activeLine) return null;

  const lineStartFrame = Math.round(activeLine.startSec * fps);
  const localF = Math.max(0, frame - lineStartFrame);
  const pop = spring({
    frame: localF,
    fps,
    config: {damping: 18, stiffness: 320, mass: 0.5},
  });
  const scale = 0.94 + 0.06 * pop;
  const segments = parseUpperTags(activeLine.text);
  const isItalicLine = activeLine.style === 'italic';

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 510}}>
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 190,
          bottom: 585, // 1920 - 585 = 1335px (strictly above y = 1360 safe zone!)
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
            fontFamily: isItalicLine ? playfairItalic : playfairFont,
            fontStyle: isItalicLine ? 'italic' : 'normal',
            fontWeight: 700,
            fontSize: 49,
            lineHeight: 1.18,
            color: '#fffdf5',
            WebkitTextStroke: '1.6px rgba(10, 12, 20, 0.92)',
            paintOrder: 'stroke fill',
            textShadow: '0 4px 14px rgba(0,0,0,0.92), 0 2px 6px rgba(0,0,0,0.98)',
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
