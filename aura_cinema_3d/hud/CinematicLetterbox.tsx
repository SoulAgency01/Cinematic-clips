import React from 'react';
import {clamp01} from '../combat/vfx/ElementalThemes';

export interface CinematicLetterboxProps {
  amount: number;
}

const MAX_LETTERBOX_BAR_PCT = 11.5;

/**
 * Crisp pitch-black cinema letterbox crop (`0` = full 9:16 vertical, `1` = 2.39:1 at 11.5% top/bottom).
 */
export const CinematicLetterbox: React.FC<CinematicLetterboxProps> = ({amount}) => {
  const safeAmount = Number.isFinite(amount) ? clamp01(amount) : 0;
  if (safeAmount <= 0.001) {
    return null;
  }

  const barHeightPct = (safeAmount * MAX_LETTERBOX_BAR_PCT).toFixed(3);
  const edgeOpacity = (0.06 * safeAmount).toFixed(3);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: `${barHeightPct}%`,
          backgroundColor: '#000000',
          borderBottom: `1px solid rgba(255, 255, 255, ${edgeOpacity})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: `${barHeightPct}%`,
          backgroundColor: '#000000',
          borderTop: `1px solid rgba(255, 255, 255, ${edgeOpacity})`,
        }}
      />
    </div>
  );
};
