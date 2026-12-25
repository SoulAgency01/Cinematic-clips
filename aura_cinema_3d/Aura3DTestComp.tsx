import React from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';
import {ActorRig} from './engine/ActorRig';
import {
  ActorId,
  BrowMode,
  computeEyeGaze,
  EyeMode,
  getMouthCueAtTime,
  LipsyncData,
  MouthCue,
} from './engine/FaceDecalSystem';
import {MotionClip, shouldAutoBlink, solveActorPose} from './engine/MotionEngine';
import {Stage25D} from './engine/Stage25D';
import {MotionArcRibbon, PlasmaShockwaveDome} from './engine/GlslVfx';
import {
  CameraDirector,
  CameraPreset,
  CinemaPostOverlay,
  MangaImpactOverlay,
  MobileSerifCaption,
} from './engine/CameraDirector';
import {CharacterDNA, HandPose} from './engine/types/characterDNA';
import {SetPresetId} from './sets/setPresets';

import rennDNA from './characters/renn.json';
import pipDNA from './characters/pip.json';
import kingDNA from './characters/king.json';
import sceneScript from './projects/aura_v_13s/scene_script.json';
import audioEnvelope from './projects/aura_v_13s/audio_envelope.json';
import ls02 from './projects/aura_v_13s/lipsync/line_02.lipsync.json';
import ls03 from './projects/aura_v_13s/lipsync/line_03.lipsync.json';
import ls04 from './projects/aura_v_13s/lipsync/line_04.lipsync.json';
import ls05 from './projects/aura_v_13s/lipsync/line_05.lipsync.json';
import ls06 from './projects/aura_v_13s/lipsync/line_06.lipsync.json';

const CHARACTER_DNA: Record<string, CharacterDNA> = {
  renn: rennDNA as CharacterDNA,
  pip: pipDNA as CharacterDNA,
  king: kingDNA as CharacterDNA,
};

const LIPSYNC_MAP: Record<string, LipsyncData> = {
  line_02: ls02 as LipsyncData,
  line_03: ls03 as LipsyncData,
  line_04: ls04 as LipsyncData,
  line_05: ls05 as LipsyncData,
  line_06: ls06 as LipsyncData,
};

interface BeatActorSpec {
  pos: [number, number, number];
  rotY: number;
  clip: MotionClip;
  secondaryClip?: MotionClip;
  secondaryStartSec?: number;
  eye: EyeMode;
  brow: BrowMode;
  handPose?: HandPose;
  lipsyncId?: string;
  speechStartSec?: number;
  forceSmirkAfterSec?: number;
}

interface MotionArcSpec {
  startFrame: number;
  endFrame: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  color: string;
}

interface BeatSpec {
  id: string;
  startFrame: number;
  endFrame: number;
  setPreset: SetPresetId;
  camera: CameraPreset;
  moodTint?: string;
  rimPulseColor?: string;
  auraHaloColor?: string;
  auraHaloPos?: [number, number, number];
  motionArc?: MotionArcSpec;
  actors: Partial<Record<ActorId, BeatActorSpec>>;
  caption?: {
    text: string;
    emphasis?: string;
    visibleStartFrame?: number;
    visibleEndFrame?: number;
    emphasisColor?: string;
  };
}

const BEATS = sceneScript.beats as unknown as BeatSpec[];

export interface Aura3DTestCompProps {
  debugKingHandZoom?: boolean;
}

export const Aura3DTestComp: React.FC<Aura3DTestCompProps> = ({debugKingHandZoom = false}) => {
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();

  // Hit-stop freeze on Bass Drop #2 frames
  const effectiveFrame = sceneScript.hitstopFrames.includes(frame) ? sceneScript.hitstopFrames[0] : frame;

  const beat =
    BEATS.find((b) => effectiveFrame >= b.startFrame && effectiveFrame < b.endFrame) ??
    BEATS[BEATS.length - 1];

  const localFrame = Math.max(0, effectiveFrame - beat.startFrame);
  const beatDur = Math.max(1, beat.endFrame - beat.startFrame);
  const localTimeSec = localFrame / fps;

  // Deterministic audio-reactive envelope values for this frame
  const envIdx = Math.min(audioEnvelope.subBass.length - 1, Math.max(0, effectiveFrame));
  const subBass = effectiveFrame >= (sceneScript.bassReactiveFromFrame ?? 144) ? audioEnvelope.subBass[envIdx] : 0;
  const voiceRms = audioEnvelope.voiceRms[envIdx] ?? 0;

  // Optional debug camera zoom directly in front of King's pointing hand for mandatory chirality QA!
  const activeCamera: CameraPreset = debugKingHandZoom
    ? {
        fromPos: [0.36, 2.38, 2.65],
        toPos: [0.36, 2.38, 2.65],
        fromLook: [0.46, 2.18, 0.85],
        toLook: [0.46, 2.18, 0.85],
        fov: 32,
        dutchDeg: 0,
        sway: 0,
      }
    : beat.camera;

  // Punchline clean cut-to-black on final 3 frames
  const endFade = frame >= sceneScript.durationFrames - 3 ? 0.0 : 1.0;

  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <Audio src={staticFile(sceneScript.audioSrc)} />

      <AbsoluteFill style={{opacity: endFade}}>
        <ThreeCanvas
          width={width}
          height={height}
          shadows
          dpr={1}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.18,
            preserveDrawingBuffer: true,
          }}
          camera={{fov: activeCamera.fov, near: 0.1, far: 45, position: activeCamera.fromPos}}
        >
          <Stage25D
            setPresetId={beat.setPreset}
            frame={effectiveFrame}
            rimPulseColor={beat.rimPulseColor}
            subBass={subBass}
            auraHaloColor={beat.auraHaloColor}
            auraHaloPos={beat.auraHaloPos}
          />

          <CameraDirector
            preset={activeCamera}
            localFrame={localFrame}
            durationFrames={beatDur}
            globalFrame={effectiveFrame}
            subBass={subBass}
            bassReactive={effectiveFrame >= (sceneScript.bassReactiveFromFrame ?? 144)}
          />

          {Object.entries(beat.actors).map(([actorId, spec], idx) => {
            if (!spec) return null;
            const dna = CHARACTER_DNA[actorId];
            if (!dna) return null;

            let mouth: MouthCue = 'X';
            let speechAmp = 0;
            if (spec.lipsyncId && LIPSYNC_MAP[spec.lipsyncId]) {
              const tSpeech = localTimeSec - (spec.speechStartSec ?? 0);
              mouth = getMouthCueAtTime(LIPSYNC_MAP[spec.lipsyncId], tSpeech);
              speechAmp = mouth === 'X' ? 0 : mouth === 'D' ? 1.0 : mouth === 'C' || mouth === 'H' ? 0.78 : 0.48;
            }
            if (spec.forceSmirkAfterSec !== undefined && localTimeSec >= spec.forceSmirkAfterSec) {
              mouth = 'smirk_half';
              speechAmp = 0;
            }

            // Head-turn-synced natural blinks (also blinks when Pip reacts post-dialogue!)
            const beatTurnBlink =
              (beat.id === 'beat_06_smirk_end' && localFrame >= 10 && localFrame <= 13) ||
              (beat.id === 'beat_05_pip_banter' && localFrame >= 76 && localFrame <= 79);
            const eye: EyeMode =
              actorId !== 'king' && (beatTurnBlink || shouldAutoBlink(effectiveFrame, idx * 31 + 17))
                ? 'blink'
                : spec.eye;

            const gaze = computeEyeGaze(actorId, beat.id, localFrame);
            const pose = solveActorPose(
              spec.clip,
              localFrame,
              fps,
              idx * 1.9,
              speechAmp,
              voiceRms,
              spec.secondaryClip,
              spec.secondaryStartSec,
            );

            return (
              <ActorRig
                key={actorId}
                dna={dna}
                position={spec.pos}
                rotationY={spec.rotY}
                pose={pose}
                eye={eye}
                brow={spec.brow}
                mouth={mouth}
                gaze={gaze}
                handPose={spec.handPose ?? 'relaxed'}
              />
            );
          })}

          {beat.motionArc && (
            <MotionArcRibbon
              frame={effectiveFrame}
              startFrame={beat.motionArc.startFrame}
              endFrame={beat.motionArc.endFrame}
              position={beat.motionArc.position}
              rotation={beat.motionArc.rotation}
              scale={beat.motionArc.scale}
              color={beat.motionArc.color}
            />
          )}

          <PlasmaShockwaveDome
            frame={effectiveFrame}
            startFrame={sceneScript.shockwaveFrameStart}
            endFrame={sceneScript.shockwaveFrameEnd}
            bassEnergy={subBass}
          />
        </ThreeCanvas>

        {/* Full-screen 1-frame silhouette flash + 4-frame clean M01.png manga impact cut */}
        <MangaImpactOverlay
          frame={frame}
          startFrame={sceneScript.mangaFlashFrameStart}
          endFrame={sceneScript.mangaFlashFrameEnd}
        />

        {/* Cinema vignette, subtle mood wash & organic grain */}
        {!debugKingHandZoom && <CinemaPostOverlay frame={frame} tintHex={beat.moodTint} />}

        {/* Word-tight mobile serif captions (disappear cleanly right after speech!) */}
        {!debugKingHandZoom && beat.caption && (
          <MobileSerifCaption
            text={beat.caption.text}
            emphasis={beat.caption.emphasis}
            localFrame={localFrame}
            visibleStartFrame={beat.caption.visibleStartFrame}
            visibleEndFrame={beat.caption.visibleEndFrame}
            emphasisColor={beat.caption.emphasisColor}
          />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
