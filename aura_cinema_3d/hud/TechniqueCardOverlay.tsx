import React from 'react';
import {Easing, interpolate, spring} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';

import {TechniqueCardCue} from '../v3/types/spacingAndStory';
import {clamp01, getElementTheme, hashString} from '../combat/vfx/ElementalThemes';
import {RiveHudBridge} from './RiveHudBridge';

const {fontFamily: cinzelFamily} = loadCinzel('normal', {weights: ['600', '700']});
const {fontFamily: playfairFamily} = loadPlayfair('italic', {weights: ['400', '600']});

export interface TechniqueCardOverlayProps {
  cards: TechniqueCardCue[];
  rawFrame: number;
  fps: number;
}

const ArcaneSealStamp: React.FC<{
  sealGlyph: string;
  rawFrame: number;
  primaryHex: string;
  secondaryHex: string;
  coreHex: string;
  darkHex: string;
  cardId: string;
}> = ({sealGlyph, rawFrame, primaryHex, secondaryHex, coreHex, darkHex, cardId}) => {
  const cardHash = hashString(cardId);
  // Deterministic dual-ring rotation driven solely by rawFrame and stable cardId hash
  const outerDeg = ((rawFrame * 1.45 + (cardHash % 360)) % 360 + 360) % 360;
  const innerDeg = ((-rawFrame * 0.95 + ((cardHash >>> 8) % 360)) % 360 + 360) % 360;
  const gradId = `seal-glow-${cardHash.toString(16)}`;

  return (
    <div
      style={{
        position: 'relative',
        width: 86,
        height: 86,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        filter: `drop-shadow(0 0 12px ${primaryHex}99) drop-shadow(0 4px 10px rgba(0, 0, 0, 0.9))`,
      }}
    >
      <svg
        width={86}
        height={86}
        viewBox="0 0 100 100"
        style={{position: 'absolute', inset: 0, overflow: 'visible'}}
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={primaryHex} stopOpacity="0.45" />
            <stop offset="65%" stopColor={secondaryHex} stopOpacity="0.22" />
            <stop offset="100%" stopColor={darkHex} stopOpacity="0.92" />
          </radialGradient>
        </defs>

        {/* Obsidian inner medallion */}
        <circle
          cx={50}
          cy={50}
          r={38}
          fill={`url(#${gradId})`}
          stroke={primaryHex}
          strokeWidth={1.6}
          strokeOpacity={0.9}
        />

        {/* Outer rotating arcane rune ring */}
        <g transform={`rotate(${outerDeg.toFixed(2)} 50 50)`}>
          <circle
            cx={50}
            cy={50}
            r={45}
            fill="none"
            stroke={coreHex}
            strokeWidth={1.4}
            strokeDasharray="6 4 2 4"
            strokeOpacity={0.85}
          />
          <polygon
            points="50,2 53,9 47,9"
            fill={coreHex}
            opacity={0.95}
          />
          <polygon
            points="50,98 53,91 47,91"
            fill={coreHex}
            opacity={0.95}
          />
          <polygon
            points="2,50 9,47 9,53"
            fill={primaryHex}
            opacity={0.9}
          />
          <polygon
            points="98,50 91,47 91,53"
            fill={primaryHex}
            opacity={0.9}
          />
        </g>

        {/* Inner counter-rotating octagonal geometry */}
        <g transform={`rotate(${innerDeg.toFixed(2)} 50 50)`}>
          <rect
            x={21}
            y={21}
            width={58}
            height={58}
            rx={2}
            fill="none"
            stroke={primaryHex}
            strokeWidth={1.15}
            strokeOpacity={0.78}
          />
          <rect
            x={21}
            y={21}
            width={58}
            height={58}
            rx={2}
            transform="rotate(45 50 50)"
            fill="none"
            stroke={coreHex}
            strokeWidth={0.9}
            strokeOpacity={0.62}
          />
        </g>
      </svg>

      {/* Upright stationary seal calligraphy glyph */}
      <span
        style={{
          position: 'relative',
          zIndex: 2,
          fontFamily: `"${cinzelFamily}", "Noto Serif", Georgia, serif`,
          fontSize: 32,
          fontWeight: 700,
          lineHeight: 1,
          color: coreHex,
          textShadow: `0 0 10px ${primaryHex}, 0 2px 6px rgba(0, 0, 0, 0.96)`,
          userSelect: 'none',
        }}
      >
        {sealGlyph}
      </span>
    </div>
  );
};

const SingleTechniqueBanner: React.FC<{
  card: TechniqueCardCue;
  rawFrame: number;
  fps: number;
  stackIndex: number;
}> = ({card, rawFrame, fps, stackIndex}) => {
  const safeFps = Math.max(1, fps);
  const localFrame = Math.max(0, rawFrame - card.startFrame);
  const totalDuration = Math.max(1, card.endFrame - card.startFrame);

  // Snappy slide-in overshoot spring + fast clean swipe-out
  const enterSpring = spring({
    frame: localFrame,
    fps: safeFps,
    config: {damping: 11, stiffness: 255, mass: 0.72},
  });

  const exitFrames = Math.max(5, Math.min(9, Math.round(safeFps * 0.25)));
  const exitStart = Math.max(card.startFrame + 1, card.endFrame - exitFrames);
  const exitT = interpolate(rawFrame, [exitStart, card.endFrame], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.in(Easing.cubic),
  });

  const fadeIn = interpolate(localFrame, [0, 3], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = fadeIn * (1 - exitT);
  if (opacity <= 0.005) {
    return null;
  }

  const isTopLeft = card.anchor === 'top_left';
  const dir = isTopLeft ? -1 : 1;
  const slideX = (1 - enterSpring) * dir * 135 + exitT * dir * 165;
  const scaleY =
    interpolate(enterSpring, [0, 1], [0.88, 1]) *
    interpolate(exitT, [0, 1], [1, 0.92]);

  // Sweeping blade-glint highlight across the ink slash banner
  const glintEndFrame = Math.max(10, Math.round(safeFps * 0.48));
  const glintPosPct = interpolate(localFrame, [1, glintEndFrame], [-35, 135], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.quad),
  });
  const glintOpacity = interpolate(localFrame, [1, 5, glintEndFrame - 2, glintEndFrame], [0, 0.55, 0.35, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const theme = getElementTheme(card.element);
  const isVerticalBrush = card.style === 'vertical_brush';
  const progress = clamp01(localFrame / totalDuration);

  // Strictly confined inside top safe zone (top: 8%..19%), never covering center 30%..72% fighter faces
  const topPercent = 10 + stackIndex * 4.2;

  return (
    <div
      style={{
        position: 'absolute',
        top: `${topPercent.toFixed(1)}%`,
        ...(isTopLeft ? {left: '5%'} : {right: '5%'}),
        maxWidth: '78%',
        pointerEvents: 'none',
        opacity,
        transform: `translate3d(${slideX.toFixed(2)}px, 0, 0) scaleY(${scaleY.toFixed(4)})`,
        transformOrigin: isTopLeft ? 'left center' : 'right center',
      }}
    >
      <RiveHudBridge
        frame={rawFrame}
        numericInputs={{
          progress,
          enterSpring,
          exitProgress: exitT,
        }}
        booleanInputs={{
          active: true,
          isDiagonal: card.style === 'diagonal_cut',
        }}
        fallbackRender={() => (
          <div
            style={{
              display: 'flex',
              flexDirection: isTopLeft ? 'row' : 'row-reverse',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <ArcaneSealStamp
              sealGlyph={card.sealGlyph}
              rawFrame={rawFrame}
              primaryHex={theme.primaryHex}
              secondaryHex={theme.secondaryHex}
              coreHex={theme.coreHex}
              darkHex={theme.darkHex}
              cardId={card.id}
            />

            {/* Angled Sumi-Ink Slash Backing Strip */}
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                padding: isVerticalBrush ? '12px 28px' : '10px 26px',
                transform: 'skewX(-12deg)',
                background: isTopLeft
                  ? `linear-gradient(105deg, rgba(6, 7, 13, 0.95) 0%, ${theme.darkHex}ee 64%, rgba(10, 12, 20, 0.84) 100%)`
                  : `linear-gradient(255deg, rgba(6, 7, 13, 0.95) 0%, ${theme.darkHex}ee 64%, rgba(10, 12, 20, 0.84) 100%)`,
                border: `1.5px solid ${theme.primaryHex}`,
                boxShadow: `0 0 22px ${theme.primaryHex}48, 0 10px 28px rgba(0, 0, 0, 0.82), inset 0 0 14px ${theme.secondaryHex}35`,
                borderRadius: isVerticalBrush ? 4 : 2,
              }}
            >
              {/* Inner crisp vector slash hairline & ink splatter streaks */}
              <svg
                width="100%"
                height="100%"
                viewBox="0 0 420 100"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  opacity: 0.42,
                }}
              >
                <line
                  x1="0"
                  y1="8"
                  x2="420"
                  y2="8"
                  stroke={theme.lightHex}
                  strokeWidth="1.2"
                  strokeOpacity="0.6"
                />
                <polygon
                  points={
                    isTopLeft
                      ? '290,94 420,76 420,84 265,98'
                      : '0,76 130,94 155,98 0,84'
                  }
                  fill={theme.primaryHex}
                  fillOpacity="0.7"
                />
                {isVerticalBrush && (
                  <rect
                    x={isTopLeft ? '4' : '410'}
                    y="10"
                    width="6"
                    height="80"
                    fill={theme.coreHex}
                    fillOpacity="0.85"
                  />
                )}
              </svg>

              {/* Sweeping katana-edge highlight */}
              {glintOpacity > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${glintPosPct.toFixed(1)}%`,
                    width: '24%',
                    background: `linear-gradient(90deg, transparent 0%, ${theme.coreHex}88 50%, transparent 100%)`,
                    opacity: glintOpacity,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Counter-skewed upright typography */}
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  transform: 'skewX(12deg)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isTopLeft ? 'flex-start' : 'flex-end',
                  gap: 4,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexDirection: isTopLeft ? 'row' : 'row-reverse',
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      backgroundColor: theme.primaryHex,
                      transform: 'rotate(45deg)',
                      boxShadow: `0 0 8px ${theme.primaryHex}`,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontFamily: isVerticalBrush ? playfairFamily : cinzelFamily,
                      fontSize: 17,
                      fontWeight: 600,
                      letterSpacing: '0.2em',
                      textTransform: 'uppercase',
                      color: theme.lightHex,
                      textShadow: '0 2px 8px rgba(0, 0, 0, 0.96)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {card.formLabel}
                  </span>
                </div>

                <div
                  style={{
                    fontFamily: cinzelFamily,
                    fontSize: 32,
                    fontWeight: 700,
                    lineHeight: 1.08,
                    letterSpacing: '0.08em',
                    color: '#F8F5EE',
                    textAlign: isTopLeft ? 'left' : 'right',
                    textShadow: `0 3px 12px rgba(0, 0, 0, 0.98), 0 0 18px ${theme.primaryHex}66`,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {card.title}
                </div>
              </div>
            </div>
          </div>
        )}
      />
    </div>
  );
};

/**
 * Manhwa Sword-Art Calligraphy technique banners strictly anchored to the top safe zone
 * (`top: 8%–19%`, `left/right: 5%`) so center fighter faces remain 100% unobstructed.
 */
export const TechniqueCardOverlay: React.FC<TechniqueCardOverlayProps> = ({
  cards,
  rawFrame,
  fps,
}) => {
  const activeCards = cards.filter(
    (card) => rawFrame >= card.startFrame && rawFrame < card.endFrame,
  );

  if (activeCards.length === 0) {
    return null;
  }

  let leftCount = 0;
  let rightCount = 0;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {activeCards.map((card) => {
        const stackIndex = card.anchor === 'top_left' ? leftCount++ : rightCount++;
        return (
          <SingleTechniqueBanner
            key={card.id}
            card={card}
            rawFrame={rawFrame}
            fps={fps}
            stackIndex={stackIndex}
          />
        );
      })}
    </div>
  );
};
