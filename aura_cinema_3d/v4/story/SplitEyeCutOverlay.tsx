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
 * Upgraded Theatrical 3-Band Manga Split-Eye Impact Cut:
 * Sharp anime almond sclera silhouettes, layered radial iris gradients,
 * upper-eyelid shadow bands, twin specular catchlights, crisp ink eyelashes,
 * and dynamic manga speed-hatching accents matching FaceDecalSystem v3.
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
    const gradId = isTop ? 'split_iris_top' : 'split_iris_bot';
    const clipId = isTop ? 'split_sclera_top' : 'split_sclera_bot';

    // Crisp angular anime almond eye contour (zero flat oval clipart!)
    const eyePath =
      exp === 'shock'
        ? 'M 225 142 Q 305 70 390 66 Q 485 70 555 142 Q 478 202 390 206 Q 302 202 225 142 Z'
        : 'M 218 144 Q 302 86 396 86 Q 492 88 564 134 Q 492 178 394 180 Q 294 180 218 144 Z';

    const irisR = exp === 'shock' ? 30 : 48;
    const pupilR = exp === 'shock' ? 12 : 21;

    return (
      <div
        style={{
          position: 'relative',
          width: '112%',
          left: '-6%',
          height: 316,
          background: `linear-gradient(112deg, ${spec.bgHex} 0%, ${spec.skinHex} 52%, ${spec.bgHex} 100%)`,
          borderTop: '8px solid #0b0d14',
          borderBottom: '8px solid #0b0d14',
          boxShadow: '0 10px 28px rgba(0,0,0,0.68)',
          transform: `rotate(-3.2deg) translateX(${tx}px)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <svg width="820" height="250" viewBox="0 0 780 240">
          <defs>
            <radialGradient id={gradId} cx="50%" cy="38%" r="62%">
              <stop offset="0%" stopColor="#fff8d6" stopOpacity="0.92" />
              <stop offset="32%" stopColor={spec.irisHex} stopOpacity="1" />
              <stop offset="82%" stopColor="#140f18" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#07080d" stopOpacity="1" />
            </radialGradient>
            <clipPath id={clipId}>
              <path d={eyePath} />
            </clipPath>
          </defs>

          {/* Dynamic diagonal speed-hatch strokes */}
          {[-340, -260, -195, -135, 165, 225, 290, 345].map((sx, idx) => (
            <line
              key={idx}
              x1={390 + sx}
              y1="6"
              x2={390 + sx - 58}
              y2="236"
              stroke={idx % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(10,12,18,0.22)'}
              strokeWidth={idx % 3 === 0 ? '6' : '3'}
            />
          ))}

          {/* Sharp tapered brow */}
          <path
            d={
              exp === 'shock'
                ? 'M 192 50 Q 390 12 586 52 L 578 68 Q 390 34 198 66 Z'
                : 'M 192 58 Q 390 42 586 78 L 578 96 Q 390 62 198 78 Z'
            }
            fill={spec.browHex ?? '#16100e'}
          />

          {/* Eye art */}
          {exp === 'wink' ? (
            <path
              d="M 222 146 Q 392 84 558 144"
              fill="none"
              stroke="#120c0a"
              strokeWidth="20"
              strokeLinecap="round"
            />
          ) : (
            <g>
              {/* Soft upper-lid ambient shadow tint */}
              <path d={eyePath} fill={spec.scleraHex ?? '#f8f5ef'} />

              <g clipPath={`url(#${clipId})`}>
                {/* Upper eyelid shadow cast across top of sclera & iris */}
                <rect x="200" y="60" width="380" height={exp === 'shock' ? 28 : 48} fill="rgba(22,18,32,0.22)" />

                {/* Layered anime gradient iris */}
                <ellipse
                  cx="392"
                  cy="134"
                  rx={irisR * 1.08}
                  ry={irisR}
                  fill={`url(#${gradId})`}
                />
                {/* Inner bright crescent ring */}
                <ellipse
                  cx="392"
                  cy="152"
                  rx={irisR * 0.65}
                  ry={irisR * 0.34}
                  fill={spec.irisHex}
                  opacity="0.58"
                />
                {/* Deep crisp pupil */}
                <ellipse
                  cx="392"
                  cy="134"
                  rx={pupilR}
                  ry={pupilR * 1.15}
                  fill="#090a0e"
                />
                {/* Twin offset specular catchlights */}
                <circle cx={392 - irisR * 0.38} cy={134 - irisR * 0.34} r={exp === 'shock' ? 8 : 13} fill="#ffffff" />
                <circle cx={392 + irisR * 0.34} cy={134 + irisR * 0.28} r={exp === 'shock' ? 4 : 6} fill="#fff4d8" opacity="0.9" />
              </g>

              {/* Heavy stylized upper lash line + crisp thin lower lid */}
              <path
                d={
                  exp === 'shock'
                    ? 'M 218 144 Q 304 66 390 62 Q 488 66 562 142'
                    : 'M 212 146 Q 302 80 398 80 Q 496 82 572 134'
                }
                fill="none"
                stroke="#0c090b"
                strokeWidth={exp === 'shock' ? '14' : '19'}
                strokeLinecap="round"
              />
              <path
                d={
                  exp === 'shock'
                    ? 'M 244 164 Q 390 212 536 164'
                    : 'M 252 162 Q 394 188 532 158'
                }
                fill="none"
                stroke="#181216"
                strokeWidth="7"
                strokeLinecap="round"
              />
            </g>
          )}
        </svg>

        <div
          style={{
            position: 'absolute',
            [isTop ? 'left' : 'right']: 92,
            bottom: 18,
            padding: '4px 14px',
            backgroundColor: 'rgba(11, 13, 20, 0.88)',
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
        backgroundColor: 'rgba(8, 10, 16, 0.44)',
      }}
    >
      <div style={{width: '100%', display: 'flex', flexDirection: 'column', gap: 18}}>
        {renderEyeStrip(topActor, true)}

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
