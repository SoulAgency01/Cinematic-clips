import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {HudBannerSpec} from '../types/episode';
import {THEME, getAccentColor, getAccentDim} from '../theme';

interface RpgHudBannerProps {
  banner: HudBannerSpec;
  sceneDurationFrames: number;
}

export const RpgHudBanner: React.FC<RpgHudBannerProps> = ({
  banner,
  sceneDurationFrames,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const delayFrames = Math.round((banner.delaySec ?? 0.15) * fps);
  const localFrame = Math.max(0, frame - delayFrames);

  // 3-property entrance spring (opacity + translateY + scale)
  const enterProgress = spring({
    frame: localFrame,
    fps,
    config: THEME.springs.hudEnter,
  });

  // Faster exit (~10 frames)
  const exitFrames = Math.max(8, Math.round(fps * 0.33));
  const exitStart = Math.max(delayFrames + 12, sceneDurationFrames - exitFrames);
  const exitProgress = interpolate(frame, [exitStart, sceneDurationFrames], [0, 1], {
    easing: THEME.easings.exit,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Staggered inner text reveal (4-frame offset)
  const textSpring = spring({
    frame: Math.max(0, localFrame - 4),
    fps,
    config: THEME.springs.subtle,
  });

  // Idle breathing micro-motion
  const breatheY = Math.sin((frame / fps) * Math.PI * 1.1) * 3;

  const opacity = frame < delayFrames ? 0 : Math.min(enterProgress, 1 - exitProgress);
  const translateY =
    interpolate(enterProgress, [0, 1], [-36, 0], {
      easing: THEME.easings.camera,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }) +
    interpolate(exitProgress, [0, 1], [0, -24], {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }) +
    breatheY;
  const scale =
    interpolate(enterProgress, [0, 1], [0.91, 1], {
      easing: THEME.easings.camera,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    }) *
    interpolate(exitProgress, [0, 1], [1, 0.94], {
      easing: THEME.easings.exit,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

  const accent = getAccentColor(banner.accent);
  const accentDim = getAccentDim(banner.accent);

  const Diamond: React.FC<{size?: number}> = ({size = 12}) => (
    <div
      style={{
        width: size,
        height: size,
        backgroundColor: accent,
        transform: 'rotate(45deg)',
        boxShadow: `0 0 12px ${accent}`,
        flexShrink: 0,
      }}
    />
  );

  return (
    <div
      style={{
        position: 'absolute',
        top: THEME.safeZone.hudTopPx,
        left: THEME.safeZone.hudLeftPx,
        width: THEME.safeZone.hudWidthPx,
        opacity,
        transform: `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
        transformOrigin: 'center top',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          backgroundColor: THEME.colors.obsidianGlass,
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: `1.5px solid ${accent}`,
          boxShadow: `0 12px 40px rgba(0, 0, 0, 0.65), 0 0 28px ${accentDim}, inset 0 0 22px rgba(255,255,255,0.03)`,
          padding: '20px 30px',
          borderRadius: 6,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
      >
        {/* Corner diamond filigree */}
        <div style={{position: 'absolute', top: -6, left: -6}}>
          <Diamond size={10} />
        </div>
        <div style={{position: 'absolute', top: -6, right: -6}}>
          <Diamond size={10} />
        </div>
        <div style={{position: 'absolute', bottom: -6, left: -6}}>
          <Diamond size={10} />
        </div>
        <div style={{position: 'absolute', bottom: -6, right: -6}}>
          <Diamond size={10} />
        </div>

        {/* Label line with gold/accent divider bars */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            width: '100%',
            justifyContent: 'center',
            opacity: textSpring,
          }}
        >
          <div
            style={{
              height: 1.5,
              flex: 1,
              background: `linear-gradient(90deg, transparent, ${accent})`,
            }}
          />
          <Diamond size={8} />
          <span
            style={{
              fontFamily: THEME.fonts.sans,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.24em',
              color: accent,
              textTransform: 'uppercase',
            }}
          >
            {banner.label}
          </span>
          <Diamond size={8} />
          <div
            style={{
              height: 1.5,
              flex: 1,
              background: `linear-gradient(90deg, ${accent}, transparent)`,
            }}
          />
        </div>

        {/* Main display title */}
        <div
          style={{
            fontFamily: THEME.fonts.display,
            fontSize: 44,
            fontWeight: 800,
            letterSpacing: '0.06em',
            lineHeight: 1.08,
            color: THEME.colors.boneWhite,
            textAlign: 'center',
            textShadow: `0 2px 14px rgba(0,0,0,0.9), 0 0 22px ${accentDim}`,
            transform: `translateY(${interpolate(textSpring, [0, 1], [10, 0], {
              easing: THEME.easings.camera,
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }).toFixed(2)}px)`,
            opacity: textSpring,
          }}
        >
          {banner.title}
        </div>

        {/* Subtitle */}
        <div
          style={{
            fontFamily: THEME.fonts.sans,
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: '0.08em',
            color: THEME.colors.mutedSilver,
            textAlign: 'center',
            opacity: textSpring * 0.95,
          }}
        >
          {banner.subtitle}
        </div>
      </div>
    </div>
  );
};
