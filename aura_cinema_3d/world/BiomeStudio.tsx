import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {
  BiomeCameraPreset,
  MoodPreset,
  QualityProfile,
  WorldFrameState,
  computeDeterministicLightning,
  createWorldFrameState,
  resolveQualityPreset,
} from './types';
import {resolveBiomeOrDefault} from './BiomeRegistry';
import {
  BiomePostOverlay,
  BiomeStage,
  MoodConfig,
  getCinemaToneMappingExposure,
  resolveMoodConfig,
} from './BiomeComposer';

export type BiomePreviewAngle =
  | 'establishing'
  | 'low_reflection'
  | 'fog_silhouette'
  | 'combat_overhead';

const ANGLE_ORDER: readonly BiomePreviewAngle[] = [
  'establishing',
  'low_reflection',
  'fog_silhouette',
  'combat_overhead',
] as const;

const FRAMES_PER_ANGLE = 30;

export interface BiomeTurntablePreviewProps {
  biomeId?: string;
  moodOverride?: MoodPreset;
  quality?: QualityProfile;
  angle?: BiomePreviewAngle;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function samplePresetCamera(preset: BiomeCameraPreset, tRaw: number): {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchRad: number;
} {
  const t = easeInOutCubic(tRaw);
  return {
    pos: [
      lerpNum(preset.fromPos[0], preset.toPos[0], t),
      lerpNum(preset.fromPos[1], preset.toPos[1], t),
      lerpNum(preset.fromPos[2], preset.toPos[2], t),
    ],
    look: [
      lerpNum(preset.fromLook[0], preset.toLook[0], t),
      lerpNum(preset.fromLook[1], preset.toLook[1], t),
      lerpNum(preset.fromLook[2], preset.toLook[2], t),
    ],
    fov: preset.fov,
    dutchRad: ((preset.dutchDeg ?? 0) * Math.PI) / 180,
  };
}

const TurntableCameraSync: React.FC<{
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchRad: number;
  mood: MoodConfig;
  frameState: WorldFrameState;
}> = ({pos, look, fov, dutchRad, mood, frameState}) => {
  const {camera, gl} = useThree();

  camera.position.set(pos[0], pos[1], pos[2]);
  camera.lookAt(look[0], look[1], look[2]);
  if (Math.abs(dutchRad) > 0.0001) {
    camera.rotateZ(dutchRad);
  }
  if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  gl.toneMappingExposure = getCinemaToneMappingExposure(mood, frameState);
  return null;
};

/**
 * 1080x1920 @ 30fps Biome Studio turntable preview (120 frames = 4 angles x 30 frames).
 * Pass `angle` to lock onto a single preset for fast `remotion still` QA inspections.
 */
export const BiomeTurntablePreview: React.FC<BiomeTurntablePreviewProps> = ({
  biomeId,
  moodOverride,
  quality = 'studio_laptop',
  angle,
}) => {
  const frame = useCurrentFrame();
  const {width, height, fps, durationInFrames} = useVideoConfig();

  const dna = resolveBiomeOrDefault(biomeId);
  const qualityPreset = resolveQualityPreset(quality);

  const activeAngle: BiomePreviewAngle =
    angle ?? ANGLE_ORDER[Math.min(ANGLE_ORDER.length - 1, Math.floor(frame / FRAMES_PER_ANGLE))];

  const localT = angle
    ? durationInFrames > 1
      ? frame / (durationInFrames - 1)
      : 0.0
    : (frame % FRAMES_PER_ANGLE) / Math.max(1, FRAMES_PER_ANGLE - 1);

  const preset = dna.cameraPresets[activeAngle];
  const cam = samplePresetCamera(preset, localT);

  const fogSilhouetteIntensity = activeAngle === 'fog_silhouette' ? 1.0 : 0.0;
  const lightningFlash = computeDeterministicLightning(frame, dna.atmosphere.stormLightning, dna.seed);

  const frameState = createWorldFrameState(frame, fps, {
    moodOverride,
    fogSilhouetteIntensity,
    lightningFlash,
    quality,
    cameraPos: cam.pos,
  });

  const activeMood = moodOverride ?? dna.mood;
  const mood = resolveMoodConfig(activeMood, dna, fogSilhouetteIntensity);
  const exposure = getCinemaToneMappingExposure(mood, frameState);

  return (
    <AbsoluteFill style={{backgroundColor: mood.fogColor}}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={qualityPreset.dpr}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: exposure,
          preserveDrawingBuffer: true,
        }}
        camera={{fov: cam.fov, near: 0.1, far: 140, position: cam.pos}}
      >
        <TurntableCameraSync
          pos={cam.pos}
          look={cam.look}
          fov={cam.fov}
          dutchRad={cam.dutchRad}
          mood={mood}
          frameState={frameState}
        />
        <BiomeStage dna={dna} frameState={frameState} />
      </ThreeCanvas>

      <BiomePostOverlay dna={dna} frameState={frameState} />
    </AbsoluteFill>
  );
};
