import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {EndCardSpec, VaultCalloutSpec} from '../types/episode';
import {THEME, getAccentColor, getAccentDim} from '../theme';

interface VaultHudOverlayProps {
  topMicroBadge?: string;
  callout?: VaultCalloutSpec;
  sceneDurationSec: number;
}

export const VaultHudOverlay: React.FC<VaultHudOverlayProps> = ({
  topMicroBadge,
  callout,
  sceneDurationSec,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const localSec = frame / fps;

  const showCallout =
    callout &&
    localSec >= (callout.startSec ?? 0.25) &&
    localSec <= (callout.endSec ?? sceneDurationSec - 0.15);

  const calloutStartFrame = Math.round((callout?.startSec ?? 0.25) * fps);
  const calloutEndFrame = Math.round((callout?.endSec ?? sceneDurationSec - 0.15) * fps);
  const enter = spring({
    frame: Math.max(0, frame - calloutStartFrame),
    fps,
    config: THEME.springs.hudEnter,
  });
  const exit = interpolate(
    frame,
    [Math.max(calloutStartFrame + 10, calloutEndFrame - 10), calloutEndFrame],
    [0, 1],
    {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  const accent = getAccentColor(callout?.accent ?? 'cyan');
  const accentDim = getAccentDim(callout?.accent ?? 'cyan');
  const pulse = 0.55 + 0.45 * Math.sin((frame / fps) * Math.PI * 3.0);

  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {/* Subtle top micro-badge strictly inside top safe zone (y=170, left=64, max-right < 880) */}
      {topMicroBadge && (
        <div
          style={{
            position: 'absolute',
            top: 170,
            left: THEME.safeZone.hudLeftPx,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 16px',
            borderRadius: 4,
            backgroundColor: 'rgba(6, 9, 16, 0.80)',
            border: '1px solid rgba(255, 42, 75, 0.48)',
            boxShadow: '0 6px 20px rgba(0,0,0,0.55)',
          }}
        >
          <div
            style={{
              width: 9,
              height: 9,
              borderRadius: '50%',
              backgroundColor: THEME.colors.crimson,
              opacity: 0.45 + pulse * 0.55,
              boxShadow: `0 0 10px ${THEME.colors.crimson}`,
            }}
          />
          <span
            style={{
              fontFamily: THEME.fonts.mono,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.16em',
              color: THEME.colors.boneWhite,
              textTransform: 'uppercase',
            }}
          >
            {topMicroBadge}
          </span>
        </div>
      )}

      {/* Brief forensic diegetic callout card (positioned safely below micro-badge, above center action) */}
      {showCallout && callout && (
        <div
          style={{
            position: 'absolute',
            top: 238,
            left: THEME.safeZone.hudLeftPx,
            width: THEME.safeZone.hudWidthPx,
            opacity: Math.min(enter, 1 - exit),
            transform: `translate3d(0, ${interpolate(enter, [0, 1], [-18, 0], {
              easing: THEME.easings.camera,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }).toFixed(1)}px, 0) scale(${interpolate(enter, [0, 1], [0.95, 1], {
              easing: THEME.easings.camera,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }).toFixed(3)})`,
          }}
        >
          <div
            style={{
              backgroundColor:
                callout.type === 'table_note'
                  ? 'rgba(24, 18, 12, 0.90)'
                  : 'rgba(6, 10, 18, 0.88)',
              border: `1.5px solid ${accent}`,
              borderLeft: `6px solid ${accent}`,
              borderRadius: 6,
              padding: '16px 22px',
              boxShadow: `0 12px 32px rgba(0,0,0,0.72), 0 0 22px ${accentDim}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <span
                style={{
                  fontFamily: THEME.fonts.mono,
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: '0.18em',
                  color: accent,
                  textTransform: 'uppercase',
                }}
              >
                {callout.title}
              </span>
              {callout.type === 'wrist_tally' && (
                <span
                  style={{
                    fontFamily: THEME.fonts.display,
                    fontSize: 28,
                    fontWeight: 800,
                    letterSpacing: '0.2em',
                    color: THEME.colors.goldBright,
                    textShadow: `0 0 12px ${THEME.colors.goldDim}`,
                  }}
                >
                  XIII
                </span>
              )}
              {callout.type === 'thermal_scanner' && (
                <span
                  style={{
                    fontFamily: THEME.fonts.mono,
                    fontSize: 18,
                    fontWeight: 700,
                    color: THEME.colors.crimson,
                    opacity: 0.55 + pulse * 0.45,
                  }}
                >
                  ● 4 LOCKS
                </span>
              )}
            </div>

            <div
              style={{
                fontFamily: callout.type === 'table_note' ? THEME.fonts.display : THEME.fonts.sans,
                fontSize: callout.type === 'table_note' ? 26 : 23,
                fontWeight: 700,
                lineHeight: 1.25,
                letterSpacing: '0.04em',
                color: THEME.colors.boneWhite,
                textShadow: '0 2px 10px rgba(0,0,0,0.85)',
              }}
            >
              {callout.body}
            </div>

            {/* Animated crackling waveform for earpiece CH-04 clue */}
            {callout.type === 'radio_waveform' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: 5,
                  height: 30,
                  marginTop: 4,
                }}
              >
                {Array.from({length: 28}).map((_, i) => {
                  const amp =
                    0.22 +
                    0.78 *
                      Math.abs(
                        Math.sin((frame * 0.38) + i * 0.72) *
                          Math.cos((frame * 0.14) - i * 0.33),
                      );
                  return (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        height: `${Math.round(amp * 100)}%`,
                        backgroundColor: i % 5 === 0 ? THEME.colors.crimson : THEME.colors.cyan,
                        borderRadius: 2,
                        opacity: 0.9,
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* Mini thermal threat silhouette indicators */}
            {callout.type === 'thermal_scanner' && (
              <div style={{display: 'flex', gap: 14, marginTop: 2}}>
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 3,
                      border: '1px solid rgba(255,42,75,0.65)',
                      backgroundColor: 'rgba(255,42,75,0.18)',
                    }}
                  >
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: THEME.colors.crimson,
                        opacity: 0.5 + 0.5 * Math.sin(frame * 0.3 + idx),
                      }}
                    />
                    <span
                      style={{
                        fontFamily: THEME.fonts.mono,
                        fontSize: 15,
                        fontWeight: 700,
                        color: THEME.colors.boneWhite,
                      }}
                    >
                      H-{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

/**
 * Hard smash-cut black title card for Episode 3 climax ending.
 */
export const VaultEndCardOverlay: React.FC<{endCard: EndCardSpec}> = ({endCard}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const absSec = frame / fps;

  if (absSec < endCard.startSec) {
    return null;
  }

  const localFrame = Math.max(0, frame - Math.round(endCard.startSec * fps));
  const enter = spring({
    frame: localFrame,
    fps,
    config: THEME.springs.hudEnter,
  });
  const accent = getAccentColor(endCard.accent ?? 'crimson');

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#020306',
        justifyContent: 'center',
        alignItems: 'center',
        paddingLeft: THEME.safeZone.hudLeftPx,
        paddingRight: THEME.safeZone.captionRightPx,
        zIndex: 800,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
          opacity: enter,
          transform: `scale(${interpolate(enter, [0, 1], [0.92, 1], {
            easing: THEME.easings.camera,
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          }).toFixed(3)})`,
        }}
      >
        <div
          style={{
            width: 120,
            height: 3,
            backgroundColor: accent,
            boxShadow: `0 0 18px ${accent}`,
          }}
        />
        <div
          style={{
            fontFamily: THEME.fonts.display,
            fontSize: 48,
            fontWeight: 800,
            letterSpacing: '0.12em',
            color: THEME.colors.boneWhite,
            textAlign: 'center',
            textShadow: `0 0 24px ${accent}`,
          }}
        >
          {endCard.title}
        </div>
        {endCard.subtitle && (
          <div
            style={{
              fontFamily: THEME.fonts.mono,
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '0.2em',
              color: THEME.colors.cyan,
              textTransform: 'uppercase',
              textAlign: 'center',
            }}
          >
            {endCard.subtitle}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
