import React, {useMemo} from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {AuraRankCard} from '../aura/AuraRankCard';
import {SafeAreaGuide} from '../components/SafeAreaGuide';
import {AuraCinemaCaptions} from './AuraCinemaCaptions';
import {AuraCinemaPlaceholder} from './AuraCinemaPlaceholder';
import {
  AuraCinemaBassDrop,
  AuraCinemaClip,
  AuraCinemaCompositionProps,
  AuraCinemaShot,
} from './types';

function computeBassDropEffects(
  frame: number,
  fps: number,
  bassDrops: AuraCinemaBassDrop[],
): {
  tx: number;
  ty: number;
  scale: number;
  flashAlpha: number;
  exposureBoost: number;
  groundPulse: number;
} {
  let tx = 0;
  let ty = 0;
  let scale = 1;
  let flashAlpha = 0;
  let exposureBoost = 0;
  let groundPulse = 0;

  for (const drop of bassDrops) {
    const dt = frame - drop.frame;
    if (dt < 0 || dt > 22) continue;

    const hitStop = drop.hitStopFrames ?? 0;
    const effectiveDt = Math.max(0, dt - hitStop);

    // Damped spring impulse shake
    const decay = spring({
      frame: effectiveDt,
      fps,
      config: {damping: 9, stiffness: 280, mass: 0.45},
    });
    const env = Math.max(0, 1 - decay) * Math.exp(-effectiveDt * 0.14);
    const amp = Math.max(4, drop.shakeIntensity || 18);
    tx += Math.sin(dt * 2.9 + drop.frame) * amp * env;
    ty += Math.cos(dt * 3.7 + drop.frame * 0.3) * amp * 0.72 * env;
    scale = Math.max(scale, 1 + 0.045 * env);

    // 2-frame (or configured) flash exposure punch
    const flashFrames = Math.max(1, drop.flashFrames || 2);
    if (dt < flashFrames) {
      const f = 1 - dt / flashFrames;
      flashAlpha = Math.max(flashAlpha, 0.55 * f);
      exposureBoost = Math.max(exposureBoost, 0.65 * f);
    } else if (dt < flashFrames + 4) {
      const tail = 1 - (dt - flashFrames) / 4;
      exposureBoost = Math.max(exposureBoost, 0.18 * tail);
    }

    if (drop.groundGlowPulse && dt < 18) {
      groundPulse = Math.max(groundPulse, Math.exp(-dt * 0.16));
    }
  }

  return {tx, ty, scale, flashAlpha, exposureBoost, groundPulse};
}

interface ShotLayerProps {
  shot: AuraCinemaShot;
  clip?: AuraCinemaClip;
  mediaPath?: string;
  projectId: string;
  fps: number;
}

const ShotLayer: React.FC<ShotLayerProps> = ({
  shot,
  clip,
  mediaPath,
  projectId,
  fps,
}) => {
  const localFrame = useCurrentFrame();
  const durFrames = Math.max(1, shot.endFrame - shot.startFrame);

  if (!mediaPath) {
    return <AuraCinemaPlaceholder shot={shot} clip={clip} projectId={projectId} />;
  }

  if (shot.kind === 'image') {
    const hitStop = shot.hitStopFrames ?? 2;
    const isFlash = localFrame < 2;
    const shakeEnv =
      localFrame < 14
        ? Math.exp(-Math.max(0, localFrame - hitStop) * 0.22)
        : 0;
    const shakeAmp = typeof shot.shake === 'number' ? shot.shake : shot.shake === false ? 0 : 14;
    const tx = Math.sin(localFrame * 3.1) * shakeAmp * shakeEnv;
    const ty = Math.cos(localFrame * 2.7) * shakeAmp * 0.65 * shakeEnv;
    const pushScale = 1.04 + (localFrame / durFrames) * 0.05 + (isFlash ? 0.035 : 0);
    const blueGlow = Math.max(0.28, 0.85 * Math.exp(-localFrame * 0.12));

    return (
      <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#05070e'}}>
        <Img
          src={staticFile(mediaPath)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `translate(${tx}px, ${ty}px) scale(${pushScale})`,
            filter: isFlash
              ? 'brightness(1.72) contrast(1.26) saturate(1.18)'
              : 'contrast(1.06) saturate(1.08)',
          }}
        />
        {/* Crisp electric-blue radial glow pulse on M01 still keyframe */}
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            background: `radial-gradient(circle at 50% 48%, rgba(160,242,255,${(blueGlow * 0.65).toFixed(3)}) 0%, rgba(28,175,255,${(blueGlow * 0.42).toFixed(3)}) 28%, rgba(12,72,220,${(blueGlow * 0.18).toFixed(3)}) 52%, rgba(0,0,0,0) 74%)`,
          }}
        />
        {isFlash && (
          <AbsoluteFill
            style={{
              pointerEvents: 'none',
              backgroundColor:
                localFrame === 0
                  ? 'rgba(225,248,255,0.42)'
                  : 'rgba(120,224,255,0.18)',
            }}
          />
        )}
      </AbsoluteFill>
    );
  }

  // Video shot: supports reusing clip tail cleanly (e.g. S14 reusing C07.mp4)
  const startFrom = Math.max(0, Math.round((shot.clipTrimStartSec ?? 0) * fps));
  const shotFlash =
    shot.flash && localFrame < (typeof shot.flash === 'number' ? shot.flash : 2);
  const pulseWave = shot.groundGlowPulse
    ? 0.55 + 0.45 * Math.sin((localFrame / Math.max(1, fps)) * Math.PI * 5.2)
    : 0;

  return (
    <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#050509'}}>
      <OffthreadVideo
        src={staticFile(mediaPath)}
        startFrom={startFrom}
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          filter: shotFlash ? 'brightness(1.55) contrast(1.18)' : undefined,
        }}
      />
      {shot.groundGlowPulse && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 85% 42% at 50% 82%, rgba(255,245,235,${(0.42 * pulseWave).toFixed(3)}) 0%, rgba(255,58,76,${(0.55 * pulseWave).toFixed(3)}) 34%, rgba(180,10,36,${(0.24 * pulseWave).toFixed(3)}) 60%, rgba(0,0,0,0) 82%)`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

export const AuraCinemaComposition: React.FC<AuraCinemaCompositionProps> = ({
  blueprint,
  projectId,
  availableMedia = {},
  audioSrc,
  showSafeArea = false,
  muteAudio = false,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const resolvedProjectId = projectId ?? blueprint.projectId;

  const clipMap = useMemo(() => {
    const map = new Map<string, AuraCinemaClip>();
    for (const c of blueprint.clips) {
      map.set(c.id, c);
    }
    return map;
  }, [blueprint.clips]);

  const fx = computeBassDropEffects(frame, fps, blueprint.bassDrops ?? []);
  const cameraFilter =
    fx.exposureBoost > 0.01
      ? `brightness(${(1 + fx.exposureBoost).toFixed(3)}) contrast(${(1 + fx.exposureBoost * 0.25).toFixed(3)})`
      : undefined;

  return (
    <AbsoluteFill style={{backgroundColor: '#05050a', overflow: 'hidden'}}>
      {/* Master camera rig: damped spring shake + exposure punch on bass drops */}
      <AbsoluteFill
        style={{
          transform: `translate(${fx.tx.toFixed(2)}px, ${fx.ty.toFixed(2)}px) scale(${fx.scale.toFixed(4)})`,
          transformOrigin: 'center center',
          filter: cameraFilter,
        }}
      >
        {blueprint.shots.map((shot) => {
          const durationInFrames = Math.max(1, shot.endFrame - shot.startFrame);
          const mediaPath = availableMedia[shot.clipId];
          const clip = clipMap.get(shot.clipId);
          return (
            <Sequence
              key={shot.id}
              from={shot.startFrame}
              durationInFrames={durationInFrames}
              name={`${shot.id}_${shot.clipId}`}
            >
              <ShotLayer
                shot={shot}
                clip={clip}
                mediaPath={mediaPath}
                projectId={resolvedProjectId}
                fps={fps}
              />
            </Sequence>
          );
        })}
      </AbsoluteFill>

      {/* Subtle additive crimson/white-hot bass drop ground pulse */}
      {fx.groundPulse > 0.02 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            background: `radial-gradient(ellipse 90% 44% at 50% 80%, rgba(255,244,232,${(fx.groundPulse * 0.45).toFixed(3)}) 0%, rgba(255,48,74,${(fx.groundPulse * 0.5).toFixed(3)}) 38%, rgba(0,0,0,0) 76%)`,
          }}
        />
      )}

      {/* 2-frame bass drop flash exposure overlay */}
      {fx.flashAlpha > 0.01 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            backgroundColor: `rgba(255, 248, 242, ${fx.flashAlpha.toFixed(3)})`,
          }}
        />
      )}

      {/* Rank Cards (optional, reuses AuraRankCard) */}
      {blueprint.rankCards && blueprint.rankCards.length > 0 && (
        <AuraRankCard cards={blueprint.rankCards} />
      )}

      {/* Exact @idlemerchantrng Playfair + Cinzel Captions & Opening Title Card */}
      <AuraCinemaCaptions
        captions={blueprint.captions ?? []}
        shots={blueprint.shots ?? []}
        titleCard={blueprint.titleCard}
      />

      {/* Master audio track */}
      {!muteAudio && audioSrc && <Audio src={staticFile(audioSrc)} />}

      {/* Toggleable YouTube Shorts / Reels safe zone guide */}
      <SafeAreaGuide visible={showSafeArea} />
    </AbsoluteFill>
  );
};
