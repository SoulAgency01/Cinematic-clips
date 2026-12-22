import React, {useMemo} from 'react';
import {
  AbsoluteFill,
  Audio,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import {AuraCharacterSpec, AuraEpisodeData, AuraShot} from './types';
import {useAuraAssets} from './useAuraAssets';
import {TwilightEnvironment3D} from './TwilightEnvironment3D';
import {AuraCharacter3D} from './AuraCharacter3D';
import {MagicCircle3D} from './MagicCircle3D';
import {AuraShockwave3D} from './AuraShockwave3D';
import {AuraCameraDirector} from './AuraCameraDirector';
import {MangaImpactFrame} from './MangaImpactFrame';
import {AuraSerifCaptions} from './AuraSerifCaptions';
import {AuraRankCard} from './AuraRankCard';
import {SafeAreaGuide} from '../components/SafeAreaGuide';

export type AuraCompositionProps = {
  episode: AuraEpisodeData;
  audioSrc?: string;
  showSafeArea?: boolean;
  muteAudio?: boolean;
};

const StaticBiomeMesh: React.FC<{
  gltf: GLTF;
  position?: [number, number, number];
  rotationY?: number;
  scale?: number;
}> = ({gltf, position = [0, 0, 0], rotationY = 0, scale = 1}) => {
  const cloned = useMemo(() => {
    const c = gltf.scene.clone(true);
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = !m.name.includes('BridgeRoad');
        m.receiveShadow = true;
      }
    });
    return c;
  }, [gltf]);
  return <primitive object={cloned} position={position} rotation={[0, rotationY, 0]} scale={scale} />;
};

const ShadowHandsMesh: React.FC<{
  gltf: GLTF;
  position: [number, number, number];
  riseProgress: number;
}> = ({gltf, position, riseProgress}) => {
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf]);
  if (riseProgress <= 0.01) return null;
  const eased = 1 - Math.pow(1 - riseProgress, 3);
  return (
    <primitive
      object={cloned}
      position={[position[0], -3.6 + eased * 3.6, position[2] - 0.8]}
      scale={[1, 0.7 + eased * 0.45, 1]}
    />
  );
};

function computeHitStopFrame(
  rawFrame: number,
  impacts: AuraEpisodeData['mangaImpacts'] = [],
): number {
  let frozenOffset = 0;
  for (const imp of impacts) {
    const hs = imp.hitStopFrames ?? 0;
    if (hs <= 0) continue;
    if (rawFrame >= imp.startFrame && rawFrame < imp.startFrame + hs) {
      return imp.startFrame - frozenOffset;
    }
    if (rawFrame >= imp.startFrame + hs) {
      frozenOffset += hs;
    }
  }
  return Math.max(0, rawFrame - frozenOffset);
}

function getShotAtFrame(shots: AuraShot[], frame: number): AuraShot {
  return (
    shots.find((s) => frame >= s.startFrame && frame < s.endFrame) ??
    shots[shots.length - 1]
  );
}

function interpolatePos(
  start: [number, number, number],
  end: [number, number, number] | undefined,
  t: number,
  walkSpeedZ: number,
  shotDurSec: number,
): [number, number, number] {
  if (end) {
    const e = t * t * (3 - 2 * t);
    return [
      start[0] + (end[0] - start[0]) * e,
      start[1] + (end[1] - start[1]) * e,
      start[2] + (end[2] - start[2]) * e,
    ];
  }
  return [start[0], start[1], start[2] + walkSpeedZ * shotDurSec * t];
}

export const AuraComposition: React.FC<AuraCompositionProps> = ({
  episode,
  audioSrc,
  showSafeArea = false,
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();

  // Deterministic delayRender()-guarded asset loader: ZERO missing GLBs or Suspense races!
  const assets = useAuraAssets(episode);

  const effectiveFrame = computeHitStopFrame(rawFrame, episode.mangaImpacts);
  const activeShot = getShotAtFrame(episode.shots, rawFrame);
  const shotDurF = Math.max(1, activeShot.endFrame - activeShot.startFrame);
  const shotDurSec = shotDurF / fps;
  const shotT = Math.max(0, Math.min(1, (rawFrame - activeShot.startFrame) / shotDurF));
  const animTimeSec = Math.max(0, effectiveFrame - activeShot.startFrame) / fps;
  const timeSec = rawFrame / fps;

  const spaceFactor =
    activeShot.cameraPreset === 'macro_earth_pullback'
      ? Math.max(0, Math.min(1, (shotT - 0.08) / 0.52))
      : 0;

  const charPositions: Record<string, [number, number, number]> = {};
  const charStates = episode.characters.map((spec: AuraCharacterSpec, idx: number) => {
    const beat = activeShot.characters[spec.id] ?? {};
    const pos = interpolatePos(
      beat.position ?? spec.position,
      beat.positionEnd,
      shotT,
      beat.walkSpeedZ ?? 0,
      shotDurSec,
    );
    charPositions[spec.id] = pos;
    const isTalking = episode.dialogue.some((d) => {
      const end = d.endSec ?? d.startSec + 2.4;
      return d.characterId === spec.id && timeSec >= d.startSec && timeSec < end;
    });
    return {
      spec,
      position: pos,
      rotationY: beat.rotationY ?? spec.rotationY ?? 0,
      action: beat.action ?? 'Idle',
      expression: beat.expression ?? 'deadpan',
      shadowVoid: Boolean(beat.shadowVoid),
      eyeFlare: Boolean(beat.eyeFlare),
      trail: Boolean(beat.trail),
      isTalking,
      blinkOffset: idx * 31,
    };
  });

  const showGroundShatter = Boolean(activeShot.vfx?.groundShatter);
  const showInfinityDome = Boolean(activeShot.vfx?.infinityDome);
  const showSkyBeam = Boolean(activeShot.vfx?.skyBeam);
  const showEarthShockwave = Boolean(activeShot.vfx?.earthShockwave);
  const showShadowHands = Boolean(activeShot.vfx?.shadowHands);
  const shadowRise = showShadowHands ? Math.min(1, shotT * 2.2) : 0;

  const resolvedAudio = !muteAudio && audioSrc ? staticFile(audioSrc) : undefined;

  return (
    <AbsoluteFill style={{backgroundColor: '#050814', overflow: 'hidden'}}>
      {assets && (
        <ThreeCanvas
          width={width}
          height={height}
          shadows
          dpr={[1, 1.5]}
          gl={{
            preserveDrawingBuffer: true,
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.15,
          }}
          camera={{fov: 46, near: 0.1, far: 260, position: [0, 2.0, 8.0]}}
        >
          <TwilightEnvironment3D
            hdri={assets.hdri}
            skyActs={episode.skyActs}
            chromaticPulseFrames={episode.chromaticPulseFrames}
            spaceFactor={spaceFactor}
            dropFrame={episode.dropFrame}
          />

          <AuraCameraDirector
            shot={activeShot}
            frame={rawFrame}
            fps={fps}
            characterPositions={charPositions}
          />

          {/* Wet Cobblestone Bridge Town & Distant Golden Citadel Gate */}
          {spaceFactor < 0.88 && (
            <>
              {assets.gltfs['assets/models/town_bridge.glb'] && (
                <StaticBiomeMesh
                  gltf={assets.gltfs['assets/models/town_bridge.glb']}
                  position={[0, 0, 0]}
                />
              )}
              {assets.gltfs['assets/models/citadel_gate.glb'] && (
                <StaticBiomeMesh
                  gltf={assets.gltfs['assets/models/citadel_gate.glb']}
                  position={[0, 0, -25]}
                  scale={1.18}
                />
              )}
            </>
          )}

          {/* Rotating Sacred-Geometry Magic Circles */}
          {(episode.magicCircles ?? []).map((mc) => (
            <MagicCircle3D key={mc.id} spec={mc} frame={rawFrame} fps={fps} />
          ))}

          {/* Obsidian Shadow Hands rising behind sidekick_black */}
          {showShadowHands &&
            charPositions.sidekick_black &&
            assets.gltfs['assets/models/shadow_hands.glb'] && (
              <ShadowHandsMesh
                gltf={assets.gltfs['assets/models/shadow_hands.glb']}
                position={charPositions.sidekick_black}
                riseProgress={shadowRise}
              />
            )}

          {/* Articulated Blender-Rigged PBR Characters */}
          {spaceFactor < 0.72 &&
            charStates.map((st) => {
              const g = assets.gltfs[st.spec.glb];
              if (!g) return null;
              return (
                <AuraCharacter3D
                  key={st.spec.id}
                  spec={st.spec}
                  gltf={g}
                  textures={assets.textures}
                  action={st.action}
                  expression={st.expression}
                  position={st.position}
                  rotationY={st.rotationY}
                  shadowVoid={st.shadowVoid}
                  eyeFlare={st.eyeFlare}
                  trail={st.trail}
                  isTalking={st.isTalking}
                  frame={rawFrame}
                  fps={fps}
                  animTimeSec={animTimeSec}
                  blinkPhaseOffset={st.blinkOffset}
                />
              );
            })}

          {/* Micro-to-Macro Apocalyptic Shockwave VFX + Planet Earth Pull-Back */}
          <AuraShockwave3D
            frame={rawFrame}
            fps={fps}
            dropFrame={episode.dropFrame}
            showGroundShatter={showGroundShatter}
            showInfinityDome={showInfinityDome}
            showSkyBeam={showSkyBeam}
            showEarthShockwave={showEarthShockwave}
            spaceFactor={spaceFactor}
            origin={charPositions.hero_white ?? [-0.55, 0, 2.2]}
          />
        </ThreeCanvas>
      )}

      <MangaImpactFrame impacts={episode.mangaImpacts} />
      <AuraRankCard cards={episode.rankCards} />
      <AuraSerifCaptions
        dialogue={episode.dialogue}
        loopTitleCard={episode.loopTitleCard}
      />
      {resolvedAudio && <Audio src={resolvedAudio} volume={1.0} />}
      <SafeAreaGuide visible={showSafeArea} />
    </AbsoluteFill>
  );
};
