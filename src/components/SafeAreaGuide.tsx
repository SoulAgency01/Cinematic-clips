import React from 'react';
import {AbsoluteFill} from 'remotion';
import {THEME} from '../theme';

interface SafeAreaGuideProps {
  visible?: boolean;
}

/**
 * Toggleable YouTube Shorts / Instagram Reels UI danger-zone guide.
 * Strictly default false in production renders; enabled in qa_contact_sheet.py.
 */
export const SafeAreaGuide: React.FC<SafeAreaGuideProps> = ({visible = false}) => {
  if (!visible) {
    return null;
  }

  const dangerBg = 'rgba(255, 42, 75, 0.22)';
  const dangerBorder = '2px dashed rgba(255, 42, 75, 0.85)';

  return (
    <AbsoluteFill style={{pointerEvents: 'none', zIndex: 999}}>
      {/* Top status bar danger zone */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: 1080,
          height: THEME.safeZone.topDangerPx,
          backgroundColor: dangerBg,
          borderBottom: dangerBorder,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: 12,
        }}
      >
        <span
          style={{
            fontFamily: THEME.fonts.mono,
            fontSize: 22,
            fontWeight: 700,
            color: THEME.colors.boneWhite,
          }}
        >
          TOP UI DANGER (0–{THEME.safeZone.topDangerPx}px)
        </span>
      </div>

      {/* Right action buttons rail */}
      <div
        style={{
          position: 'absolute',
          top: THEME.safeZone.rightDangerTopY,
          left: THEME.safeZone.rightDangerX,
          width: 1080 - THEME.safeZone.rightDangerX,
          height: THEME.safeZone.rightDangerBottomY - THEME.safeZone.rightDangerTopY,
          backgroundColor: dangerBg,
          borderLeft: dangerBorder,
          borderTop: dangerBorder,
          borderBottom: dangerBorder,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          style={{
            fontFamily: THEME.fonts.mono,
            fontSize: 18,
            fontWeight: 700,
            color: THEME.colors.boneWhite,
            writingMode: 'vertical-rl',
            transform: 'rotate(180deg)',
          }}
        >
          SHORTS ACTION RAIL (x≥{THEME.safeZone.rightDangerX})
        </span>
      </div>

      {/* Bottom 28% title / description / audio bar danger zone */}
      <div
        style={{
          position: 'absolute',
          top: THEME.safeZone.bottomDangerY,
          left: 0,
          width: 1080,
          height: 1920 - THEME.safeZone.bottomDangerY,
          backgroundColor: dangerBg,
          borderTop: dangerBorder,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          paddingTop: 18,
        }}
      >
        <span
          style={{
            fontFamily: THEME.fonts.mono,
            fontSize: 24,
            fontWeight: 700,
            color: THEME.colors.boneWhite,
          }}
        >
          BOTTOM 28% DESCRIPTION DANGER (y≥{THEME.safeZone.bottomDangerY}px)
        </span>
      </div>

      {/* Safe content frame outline */}
      <div
        style={{
          position: 'absolute',
          top: THEME.safeZone.topDangerPx + 20,
          left: THEME.safeZone.hudLeftPx,
          width: THEME.safeZone.hudWidthPx,
          height: THEME.safeZone.bottomDangerY - (THEME.safeZone.topDangerPx + 40),
          border: '2px dashed rgba(0, 229, 255, 0.72)',
          borderRadius: 6,
        }}
      />
    </AbsoluteFill>
  );
};
