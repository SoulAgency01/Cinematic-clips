import React from 'react';
import {AbsoluteFill} from 'remotion';
import {clamp01, smoothstep} from '../../combat/math/CurveMath';

export interface SplitEyePanelSpec {
  label: string;
  irisHex: string;
  scleraHex?: string;
  browHex?: string;
  skinHex: string;
  bgHex: string;
  /** Subtle expression feel inside panel strip: 'cool' | 'shock' | 'wink'. */
  expression?: 'cool' | 'shock' | 'wink';
}

export interface SplitEyeCutOverlayProps {
  rawFrame: number;
  startFrame: number;
  endFrame: number;
  topActor: SplitEyePanelSpec;
  bottomActor: SplitEyePanelSpec;
  centerLabel?: string;
  accentHex?: string;
}

/**
 * Theatrical 3-Band Manga Split-Eye Impact Cut:
 * Top strip = Actor A gaze, center strip = focal comedic/dramatic callout,
 * bottom strip = Actor B reaction, separated by crisp angled dark ink gutters.
 */
export const SplitEyeCutOverlay: React.FC<SplitEyeCutOverlayProps> = ({
  rawFrame,
  startFrame,
  endFrame,
  topActor,
  bottomActor,
  centerLabel = 'WAIT A SECOND...',
  accentHex = '#ffd258',
}) => {
  if (rawFrame < startFrame || rawFrame > endFrame) {
    return null;
  }

  const span = Math.max(1, endFrame - startFrame);
  const p = clamp01((rawFrame - startFrame) / span);
  const inP = smoothstep(0.0, 0.22, p);
  const outP = 1 - smoothstep(0.80, 1.0, p);
  const alpha = clamp01(inP * outP);
  const slideShift = (1 - inP) * 90;

  const renderEyeStrip = (spec: SplitEyePanelSpec, isTop: boolean) => {
    const dirSign = isTop ? -1 : 1;
    const tx = slideShift * dirSign;
    const exp = spec.expression ?? 'cool';
    return (
      <div
        style={{
          position: 'relative',
          width: '112%',
          left: '-6%',
          height: 310,
          background: `linear-gradient(110deg, ${spec.bgHex} 0%, ${spec.skinHex} 58%, ${spec.bgHex} 100%)`,
          borderTop: '8px solid #0b0d14',
          borderBottom: '8px solid #0b0d14',
          boxShadow: '0 10px 28px rgba(0,0,0,0.65)',
          transform: `rotate(-3.2deg) translateX(${tx}px)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <svg width="780" height="240" viewBox="0 0 780 240">
          {/* Stylized speed strokes */}
          {[-260, -140, 180, 290].map((sx, idx) => (
            <line
              key={idx}
              x1={390 + sx}
              y1="10"
              x2={390 + sx - 45}
              y2="230"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="4"
            />
          ))}

          {/* Brow */}
          <path
            d={
              exp === 'shock'
                ? 'M 190 56 Q 390 22 590 56'
                : 'M 200 66 Q 390 48 580 74'
            }
            fill="none"
            stroke={spec.browHex ?? '#1b1412'}
            strokeWidth="18"
            strokeLinecap="round"
          />

          {/* Eye shape */}
          {exp === 'wink' ? (
            <path
              d="M 220 142 Q 390 88 560 142"
              fill="none"
              stroke="#140e0c"
              strokeWidth="22"
              strokeLinecap="round"
            />
          ) : (
            <g>
              <ellipse
                cx="390"
                cy="140"
                rx="132"
                ry={exp === 'shock' ? 62 : 44}
                fill={spec.scleraHex ?? '#f8f5ef'}
                stroke="#140e0c"
                strokeWidth="14"
              />
              <circle
                cx="390"
                cy="140"
                r={exp === 'shock' ? 22 : 38}
                fill={spec.irisHex}
              />
              <circle
                cx="390"
                cy="140"
                r={exp === 'shock' ? 10 : 18}
                fill="#0b0c10"
              />
              <circle cx="372" cy="126" r="10" fill="#ffffff" />
            </g>
          )}
        </svg>

        <div
          style={{
            position: 'absolute',
            [isTop ? 'left' : 'right']: 92,
            bottom: 18,
            padding: '4px 14px',
            backgroundColor: 'rgba(11, 13, 20, 0.85)',
            color: '#f8f4e8',
            fontFamily: 'Georgia, serif',
            fontWeight: 700,
            fontSize: 22,
            letterSpacing: 3,
            textTransform: 'uppercase',
            borderLeft: `4px solid ${accentHex}`,
          }}
        >
          {spec.label}
        </div>
      </div>
    );
  };

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        opacity: alpha,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'rgba(8, 10, 16, 0.42)',
      }}
    >
      <div style={{width: '100%', display: 'flex', flexDirection: 'column', gap: 18}}>
        {renderEyeStrip(topActor, true)}

        {/* Center diagonal callout strip */}
        <div
          style={{
            width: '112%',
            left: '-6%',
            position: 'relative',
            height: 112,
            backgroundColor: '#0e111a',
            borderTop: `4px solid ${accentHex}`,
            borderBottom: `4px solid ${accentHex}`,
            transform: 'rotate(-3.2deg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              color: '#fff8e8',
              fontFamily: 'Georgia, serif',
              fontWeight: 800,
              fontSize: 40,
              letterSpacing: 5,
              textTransform: 'uppercase',
              textShadow: `0 0 18px ${accentHex}`,
            }}
          >
            {centerLabel}
          </span>
        </div>

        {renderEyeStrip(bottomActor, false)}
      </div>
    </AbsoluteFill>
  );
};
