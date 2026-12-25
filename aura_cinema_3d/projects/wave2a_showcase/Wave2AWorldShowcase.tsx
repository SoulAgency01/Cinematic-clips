import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';

import {
  BiomePostOverlay,
  BiomeStage,
  getCinemaToneMappingExposure,
  resolveMoodConfig,
} from '../../world/BiomeComposer';
import {getBiomeById} from '../../world/BiomeRegistry';
import {
  BiomeCameraPreset,
  computeDeterministicLightning,
  createWorldFrameState,
  QualityProfile,
  resolveQualityPreset,
} from '../../world/types';
import {ActorRig} from '../../engine/ActorRig';
import {solveActorPose} from '../../engine/MotionEngine';
import {CharacterDNA} from '../../engine/types/characterDNA';
import {easeInOutCubic} from '../../engine/ChoreographyLibrary';

import rennDNA from '../../characters/renn.json';
import pipDNA from '../../characters/pip.json';
import kingDNA from '../../characters/king.json';
import rawEnvelope from './wave2a_audio_envelope.json';

const {fontFamily: cinzelFamily} = loadCinzel('normal', {weights: ['600', '700']});
const {fontFamily: playfairFamily} = loadPlayfair('italic', {weights: ['400', '600']});

const RENN = rennDNA as CharacterDNA;
const PIP = pipDNA as CharacterDNA;
const KING = kingDNA as CharacterDNA;

interface Wave2AAudioEnvelope {
  fps: number;
  durationFrames: number;
  source?: string;
  subBass: number[];
  midEnergy: number[];
}

const ZERO_ENVELOPE: Wave2AAudioEnvelope = {
  fps: 30,
  durationFrames: 360,
  subBass: new Array(360).fill(0),
  midEnergy: new Array(360).fill(0),
};

const AUDIO_ENVELOPE: Wave2AAudioEnvelope =
  rawEnvelope &&
  Array.isArray((rawEnvelope as Partial<Wave2AAudioEnvelope>).subBass) &&
  Array.isArray((rawEnvelope as Partial<Wave2AAudioEnvelope>).midEnergy)
    ? (rawEnvelope as Wave2AAudioEnvelope)
    : ZERO_ENVELOPE;

const AUDIO_SRC = 'aura_3d_test/wave2a_master_12s.wav';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

interface ResolvedCamera {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  dutchDeg: number;
}

function evalPresetCamera(preset: BiomeCameraPreset, tRaw: number): ResolvedCamera {
  const t = easeInOutCubic(tRaw);
  return {
    pos: lerpVec3(preset.fromPos, preset.toPos, t),
    look: lerpVec3(preset.fromLook, preset.toLook, t),
    fov: preset.fov,
    dutchDeg: preset.dutchDeg ?? 0,
  };
}

/**
 * Deterministic Three.js camera controller bound directly to Remotion's useCurrentFrame().
 */
const ShowcaseCameraRig: React.FC<{cam: ResolvedCamera}> = ({cam}) => {
  const {camera} = useThree();
  camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
  camera.lookAt(cam.look[0], cam.look[1], cam.look[2]);
  if (Math.abs(cam.dutchDeg) > 0.001) {
    camera.rotateZ((cam.dutchDeg * Math.PI) / 180);
  }
  if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - cam.fov) > 0.01) {
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
  return null;
};

interface TitleCardSpec {
  eyebrow: string;
  title: string;
  accentHex: string;
  startFrame: number;
  endFrame: number;
}

const TITLE_CARDS: TitleCardSpec[] = [
  {
    eyebrow: 'Act I  ·  Twilight Rain',
    title: 'TWILIGHT SQUARE',
    accentHex: '#7fb8ff',
    startFrame: 8,
    endFrame: 114,
  },
  {
    eyebrow: 'Act II  ·  Moonlit Mist',
    title: 'ARCANE ACADEMY',
    accentHex: '#5bc0ff',
    startFrame: 126,
    endFrame: 184,
  },
  {
    eyebrow: 'Act III  ·  Crimson Eclipse',
    title: 'GRAND ARENA',
    accentHex: '#ff7a48',
    startFrame: 248,
    endFrame: 354,
  },
];

const LowerThirdTitleCard: React.FC<{spec: TitleCardSpec; frame: number}> = ({spec, frame}) => {
  if (frame < spec.startFrame || frame > spec.endFrame) return null;
  const fadeIn = interpolate(frame, [spec.startFrame, spec.startFrame + 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [spec.endFrame - 14, spec.endFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opacity = fadeIn * fadeOut;
  const riseY = interpolate(frame, [spec.startFrame, spec.startFrame + 18], [16, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ruleScale = interpolate(frame, [spec.startFrame + 2, spec.startFrame + 22], [0.15, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 158,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity,
          transform: `translateY(${riseY}px)`,
          textShadow: '0 4px 20px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.9)',
        }}
      >
        <div
          style={{
            fontFamily: playfairFamily,
            fontSize: 28,
            fontWeight: 400,
            letterSpacing: '0.16em',
            color: spec.accentHex,
            marginBottom: 10,
            opacity: 0.94,
          }}
        >
          {spec.eyebrow}
        </div>
        <div
          style={{
            width: 220,
            height: 1.5,
            marginBottom: 14,
            background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${spec.accentHex} 50%, rgba(255,255,255,0) 100%)`,
            transform: `scaleX(${ruleScale})`,
            opacity: 0.85,
          }}
        />
        <div
          style={{
            fontFamily: cinzelFamily,
            fontSize: 54,
            fontWeight: 700,
            letterSpacing: '0.22em',
            color: '#f8f5ee',
            textAlign: 'center',
            lineHeight: 1.08,
            paddingLeft: '0.22em',
          }}
        >
          {spec.title}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export interface Wave2AWorldShowcaseProps {
  quality?: QualityProfile;
  debugKingHandZoom?: boolean;
}

/**
 * Aura 3D Engine v3.0 — Wave 2A World Showcase (360 frames @ 30fps = 12.0s, 1080x1920).
 * Act 1 (0-120):   Twilight Square (low puddle reflection glide -> crane reveal of Renn & Pip)
 * Act 2 (120-240): Arcane Academy (Gothic glide -> fogSilhouette roll-in w/ blazing cyan eyes)
 * Act 3 (240-360): Grand Arena (bass-drop orbital reveal -> combat overhead -> King accuse_point)
 */
export const Wave2AWorldShowcase: React.FC<Wave2AWorldShowcaseProps> = ({
  quality = 'studio_laptop',
  debugKingHandZoom = false,
}) => {
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();

  const qualityPreset = useMemo(() => resolveQualityPreset(quality), [quality]);

  // Biome definitions resolved deterministically from BiomeRegistry
  const twilightDna = useMemo(() => getBiomeById('twilight_square'), []);
  const academyDna = useMemo(() => getBiomeById('arcane_academy'), []);
  const arenaDna = useMemo(() => getBiomeById('grand_arena'), []);

  // Deterministic audio-reactive energy
  const envIdx = Math.min(AUDIO_ENVELOPE.subBass.length - 1, Math.max(0, frame));
  const subBass = AUDIO_ENVELOPE.subBass[envIdx] ?? 0;

  // Act selection (debugKingHandZoom forces Act 3 King accusation biome cleanly)
  const act: 1 | 2 | 3 = debugKingHandZoom
    ? 3
    : frame < 120
      ? 1
      : frame < 240
        ? 2
        : 3;

  const activeDna = act === 1 ? twilightDna : act === 2 ? academyDna : arenaDna;

  // Fog silhouette ramp during Act 2 (frames 180 -> 220)
  const fogSilhouetteIntensity =
    act === 2 ? smoothstep01((frame - 180) / 40) : 0;

  // Storm lightning pulses across Act 3 (plus heroic strike during King's accusation!)
  const heroKingLightning =
    act === 3 && (frame === 322 || frame === 323 || frame === 334 || frame === 335)
      ? frame % 2 === 0
        ? 0.92
        : 0.56
      : 0;
  const lightningFlash =
    act === 3
      ? Math.max(computeDeterministicLightning(frame, true, 7), heroKingLightning)
      : act === 1
        ? computeDeterministicLightning(frame, true, 19) * 0.45
        : 0;

  // Resolve exact camera for this frame
  const activeCam = useMemo<ResolvedCamera>(() => {
    if (debugKingHandZoom) {
      // Locked tightly directly in front of the King's pointing index finger & palm
      return {
        pos: [-0.28, 1.82, 2.68],
        look: [0.20, 1.95, 0.88],
        fov: 36,
        dutchDeg: 0,
      };
    }

    if (act === 1) {
      if (frame < 55) {
        const preset: BiomeCameraPreset = {
          fromPos: [0.34, 0.42, 4.75],
          toPos: [-0.16, 0.95, 3.85],
          fromLook: [0.0, 1.25, -3.4],
          toLook: [0.0, 1.55, -2.3],
          fov: 46,
          dutchDeg: 0.6,
        };
        return evalPresetCamera(preset, frame / 54);
      }
      const preset: BiomeCameraPreset = {
        fromPos: [-0.16, 0.95, 3.85],
        toPos: [0.38, 2.02, 5.15],
        fromLook: [0.0, 1.55, -2.3],
        toLook: [0.0, 1.38, -0.05],
        fov: 47,
        dutchDeg: -0.45,
      };
      return evalPresetCamera(preset, (frame - 55) / 64);
    }

    if (act === 2) {
      if (frame < 185) {
        const preset: BiomeCameraPreset = {
          fromPos: [-0.88, 1.42, 6.45],
          toPos: [0.34, 1.56, 5.15],
          fromLook: [0.0, 2.35, -5.8],
          toLook: [0.0, 1.92, -2.2],
          fov: 48,
          dutchDeg: -0.5,
        };
        return evalPresetCamera(preset, (frame - 120) / 64);
      }
      // Pull back low enough to frame Renn's blazing cyan eyes AND crisp floor mirror reflection
      const preset: BiomeCameraPreset = {
        fromPos: [0.22, 1.12, 6.55],
        toPos: [0.0, 1.04, 5.75],
        fromLook: [0.0, 0.62, -1.2],
        toLook: [0.0, 0.52, -1.2],
        fov: 46,
        dutchDeg: 0,
      };
      return evalPresetCamera(preset, (frame - 185) / 54);
    }

    // Act 3: Grand Arena
    if (frame < 280) {
      // Bass-drop wide orbital reveal around circular cracked arena slabs
      const t = easeInOutCubic((frame - 240) / 39);
      const angle = lerpNum(-0.48, 0.36, t);
      const radius = lerpNum(8.2, 8.6, t);
      const kickDrop = subBass * 0.045;
      return {
        pos: [Math.sin(angle) * radius, lerpNum(2.45, 2.22, t) - kickDrop, Math.cos(angle) * radius],
        look: [0.0, lerpNum(2.05, 1.95, t), -1.4],
        fov: 52,
        dutchDeg: lerpNum(-1.2, 0.5, t),
      };
    }

    if (frame < 316) {
      // High combat-overview verifying clean obstacle-free combatClearRadius
      const preset: BiomeCameraPreset = {
        fromPos: [3.25, 8.2, 5.85],
        toPos: [-2.85, 7.55, 5.35],
        fromLook: [0.0, 0.45, -0.3],
        toLook: [0.0, 0.45, -0.1],
        fov: 48,
        dutchDeg: 0,
      };
      return evalPresetCamera(preset, (frame - 280) / 35);
    }

    // Commanding low-angle hero sweep tightening onto the King thrusting his index finger at the lens
    const t = easeInOutCubic((frame - 316) / 43);
    const kickDrop = subBass * 0.032;
    return {
      pos: [
        lerpNum(-0.92, -0.22, t),
        lerpNum(1.48, 1.62, t) - kickDrop,
        lerpNum(5.65, 3.65, t),
      ],
      look: [
        lerpNum(0.05, 0.08, t),
        lerpNum(2.26, 2.48, t),
        lerpNum(-0.2, 0.25, t),
      ],
      fov: 44,
      dutchDeg: lerpNum(0.4, 1.15, t),
    };
  }, [act, debugKingHandZoom, frame, subBass]);

  const frameState = useMemo(
    () =>
      createWorldFrameState(frame, fps, {
        subBass: act === 3 ? subBass : subBass * 0.25,
        moodOverride: act === 1 ? 'twilight_rain' : act === 2 ? 'moonlit_mist' : 'crimson_eclipse',
        fogSilhouetteIntensity,
        lightningFlash,
        quality,
        cameraPos: activeCam.pos,
      }),
    [act, activeCam.pos, fogSilhouetteIntensity, fps, frame, lightningFlash, quality, subBass],
  );

  const activeMoodConfig = useMemo(
    () => resolveMoodConfig(frameState.moodOverride ?? activeDna.mood, activeDna, fogSilhouetteIntensity),
    [activeDna, fogSilhouetteIntensity, frameState.moodOverride],
  );
  const exposure = getCinemaToneMappingExposure(activeMoodConfig, frameState);

  // Subtle Act-boundary impact flashes (bass-drop thunder crack at frame 240!)
  const actCutFlashOpacity =
    debugKingHandZoom
      ? 0
      : frame >= 240 && frame <= 246
        ? (1 - (frame - 240) / 6) * 0.42
        : frame >= 120 && frame <= 124
          ? (1 - (frame - 120) / 4) * 0.22
          : 0;
  const actCutFlashColor = act === 3 ? '#ff8855' : '#9ed4ff';

  // Actor staging per Act
  const renderActors = () => {
    if (act === 1) {
      const walkProg = frame / 119;
      const zRenn = lerpNum(-3.0, 0.35, walkProg);
      const zPip = lerpNum(-3.45, -0.08, walkProg);
      const rennPose = solveActorPose('walk_brisk', frame, fps, 0.4, 0, 0);
      const pipPose = solveActorPose('walk_brisk', frame + 6, fps, 2.1, 0, 0);

      return (
        <>
          <ActorRig
            dna={RENN}
            position={[-0.72, 0, zRenn]}
            rotationY={0.08}
            pose={rennPose}
            eye="half_lidded"
            brow="neutral"
            mouth="X"
            gaze={[0.04, -0.04]}
          />
          <ActorRig
            dna={PIP}
            position={[0.72, 0, zPip]}
            rotationY={-0.06}
            pose={pipPose}
            eye="neutral"
            brow="raised"
            mouth="X"
            gaze={[-0.08, 0.02]}
          />
        </>
      );
    }

    if (act === 2) {
      const localF = frame - 120;
      const useSmirk = frame >= 176;
      const rennPose = useSmirk
        ? solveActorPose('smirk_turn', frame - 176, fps, 0.7, 0, 0)
        : solveActorPose('idle', localF, fps, 0.7, 0, 0);
      const eyeGlowOn = frame >= 185;
      const eyeGlowIntensity = eyeGlowOn ? 2.0 : 0;

      return (
        <ActorRig
          dna={RENN}
          position={[0, 0, -1.2]}
          rotationY={0}
          pose={rennPose}
          eye="half_lidded"
          brow={eyeGlowOn ? 'furrowed' : 'neutral'}
          mouth={eyeGlowOn ? 'smirk_half' : 'X'}
          gaze={[0, -0.02]}
          emissiveEyes={
            eyeGlowOn
              ? {enabled: true, colorHex: '#5bc0ff', intensity: eyeGlowIntensity}
              : undefined
          }
        />
      );
    }

    // Act 3: King commanding the Grand Arena (accuse_point forward-downward aim!)
    const isAccusing = debugKingHandZoom || frame >= 316;
    const accuseLocalFrame = debugKingHandZoom ? Math.max(20, frame - 316) : Math.max(0, frame - 316);
    const kingPose = isAccusing
      ? solveActorPose('accuse_point', accuseLocalFrame, fps, 0.0, 0.25, subBass * 0.4)
      : solveActorPose('idle', frame - 240, fps, 0.0, 0, subBass * 0.2);

    return (
      <ActorRig
        dna={KING}
        position={[0, 0, -0.3]}
        rotationY={0}
        pose={kingPose}
        eye="angry_glow"
        brow="furrowed"
        mouth={isAccusing ? 'D' : 'X'}
        gaze={[0, -0.05]}
        handPose={isAccusing ? 'point_accuse' : 'relaxed'}
      />
    );
  };

  const activeTitleCard = TITLE_CARDS.find((c) => frame >= c.startFrame && frame <= c.endFrame);

  return (
    <AbsoluteFill style={{backgroundColor: '#050814'}}>
      <Audio src={staticFile(AUDIO_SRC)} />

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
        camera={{
          fov: activeCam.fov,
          near: 0.1,
          far: 120,
          position: activeCam.pos,
        }}
      >
        <ShowcaseCameraRig cam={activeCam} />
        <BiomeStage dna={activeDna} frameState={frameState}>
          {renderActors()}
        </BiomeStage>
      </ThreeCanvas>

      {/* Cinema finishing overlay (bloom tint, anamorphic kiss streak, vignette, grain) */}
      <BiomePostOverlay dna={activeDna} frameState={frameState} />

      {/* Subtle Act-boundary / bass-drop flash kiss */}
      {actCutFlashOpacity > 0.005 && (
        <AbsoluteFill
          style={{
            backgroundColor: actCutFlashColor,
            mixBlendMode: 'screen',
            opacity: actCutFlashOpacity,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Minimal lower-third serif title cards (hidden during King hand debug zoom) */}
      {!debugKingHandZoom && activeTitleCard && (
        <LowerThirdTitleCard spec={activeTitleCard} frame={frame} />
      )}
    </AbsoluteFill>
  );
};
