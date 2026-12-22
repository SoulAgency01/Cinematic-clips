import React from 'react';
import {AbsoluteFill} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';
import {AuraCinemaClip, AuraCinemaShot} from './types';

const {fontFamily: cinzelFont} = loadCinzel('normal', {
  weights: ['700', '900'],
  subsets: ['latin'],
});
const {fontFamily: playfairFont} = loadPlayfair('normal', {
  weights: ['600', '700'],
  subsets: ['latin'],
});

interface AuraCinemaPlaceholderProps {
  shot: AuraCinemaShot;
  clip?: AuraCinemaClip;
  projectId: string;
}

export const AuraCinemaPlaceholder: React.FC<AuraCinemaPlaceholderProps> = ({
  shot,
  clip,
  projectId,
}) => {
  const isImage = shot.kind === 'image';
  const accent = isImage ? '#25dcff' : shot.groundGlowPulse ? '#ff415b' : '#f0c44d';
  const folder = isImage ? 'shots_keyframes' : 'shots_video';
  const fallbackName = `${shot.clipId}.${isImage ? 'png' : 'mp4'}`;
  const dropPath = `aura_cinema/projects/${projectId}/${folder}/${clip?.file ?? fallbackName}`;
  const trimStart = (shot.clipTrimStartSec ?? 0).toFixed(2);
  const trimEnd = (shot.clipTrimEndSec ?? shot.endSec - shot.startSec).toFixed(2);

  return (
    <AbsoluteFill
      style={{
        background: isImage
          ? 'radial-gradient(circle at 50% 42%, #132842 0%, #090d16 58%, #04050a 100%)'
          : shot.groundGlowPulse
            ? 'radial-gradient(circle at 50% 68%, #3c101a 0%, #120911 55%, #050509 100%)'
            : 'radial-gradient(circle at 50% 38%, #1e2130 0%, #0c0e16 58%, #05060b 100%)',
        color: '#f7f3e8',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 96px',
        boxSizing: 'border-box',
      }}
    >
      {/* Subtle architectural grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          pointerEvents: 'none',
        }}
      />

      {/* Safe framed placeholder card */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 820,
          borderRadius: 20,
          border: `2px dashed ${accent}`,
          backgroundColor: 'rgba(8, 10, 18, 0.78)',
          boxShadow: `0 24px 64px rgba(0,0,0,0.65), inset 0 0 36px ${accent}22`,
          padding: '44px 48px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
        }}
      >
        <div
          style={{
            fontFamily: cinzelFont,
            fontWeight: 700,
            fontSize: 22,
            letterSpacing: '0.28em',
            color: accent,
            textTransform: 'uppercase',
          }}
        >
          {isImage ? 'KEYFRAME DROP MISSING' : 'VIDEO CLIP DROP MISSING'}
        </div>

        <div
          style={{
            fontFamily: cinzelFont,
            fontWeight: 900,
            fontSize: 78,
            lineHeight: 1,
            letterSpacing: '0.06em',
            color: '#fffdf5',
            textShadow: `0 0 28px ${accent}55`,
          }}
        >
          {shot.id} · {shot.clipId}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 14,
            fontFamily: 'Consolas, Menlo, monospace',
            fontSize: 24,
            color: '#e6e2d8',
          }}
        >
          <span
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              backgroundColor: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.14)',
            }}
          >
            TL: {shot.startSec.toFixed(2)}s–{shot.endSec.toFixed(2)}s
          </span>
          <span
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              backgroundColor: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(255,255,255,0.14)',
            }}
          >
            {isImage ? 'STILL KEYFRAME' : `TRIM: ${trimStart}s–${trimEnd}s`}
          </span>
        </div>

        {(shot.cameraNote || shot.description) && (
          <div
            style={{
              fontFamily: playfairFont,
              fontWeight: 600,
              fontSize: 28,
              lineHeight: 1.35,
              color: 'rgba(255, 250, 238, 0.9)',
              maxWidth: 680,
              marginTop: 6,
            }}
          >
            {shot.cameraNote ?? shot.description}
          </div>
        )}

        <div
          style={{
            marginTop: 12,
            padding: '12px 20px',
            borderRadius: 10,
            backgroundColor: 'rgba(0,0,0,0.48)',
            border: '1px solid rgba(255,255,255,0.12)',
            fontFamily: 'Consolas, Menlo, monospace',
            fontSize: 20,
            color: accent,
            wordBreak: 'break-all',
          }}
        >
          Drop path: {dropPath}
        </div>
      </div>
    </AbsoluteFill>
  );
};
