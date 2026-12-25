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
import {CameraPreset, CameraRig, MangaImpactOverlay, MobileSerifCaption, ShockwaveRing3D} from './engine/CameraAndFx';
import {CharacterDNA, HandPose} from './engine/types/characterDNA';
import {SetPresetId} from './sets/setPresets';

import rennDNA from './characters/renn.json';
import pipDNA from './characters/pip.json';
import kingDNA from './characters/king.json';
import sceneScript from './projects/aura_v_13s/scene_script.json';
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
  eye: EyeMode;
  brow: BrowMode;
  handPose?: HandPose;
  lipsyncId?: string;
  speechStartSec?: number;
  forceSmirkAfterSec?: number;
}

interface BeatSpec {
  id: string;
  startFrame: number;
  endFrame: number;
  setPreset: SetPresetId;
  camera: CameraPreset;
  actors: Partial<Record<ActorId, BeatActorSpec>>;
  caption?: {text: string; emphasis?: string};
  rimPulseColor?: string;
}

const BEATS = sceneScript.beats as unknown as BeatSpec[];

export const Aura3DTestComp: React.FC = () => {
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
          camera={{fov: beat.camera.fov, near: 0.1, far: 45, position: beat.camera.fromPos}}
        >
          <Stage25D setPresetId={beat.setPreset} frame={effectiveFrame} rimPulseColor={beat.rimPulseColor} />

          <CameraRig
            preset={beat.camera}
            localFrame={localFrame}
            durationFrames={beatDur}
            globalFrame={effectiveFrame}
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

            // Head-turn-synced natural 4-frame blink right at start of close-up smirk beat
            const beatTurnBlink = beat.id === 'beat_06_smirk_end' && localFrame >= 10 && localFrame <= 13;
            const eye: EyeMode =
              actorId !== 'king' && (beatTurnBlink || shouldAutoBlink(effectiveFrame, idx * 31 + 17))
                ? 'blink'
                : spec.eye;

            const gaze = computeEyeGaze(actorId, beat.id, localFrame);
            const pose = solveActorPose(spec.clip, localFrame, fps, idx * 1.9, speechAmp);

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

          <ShockwaveRing3D
            frame={effectiveFrame}
            startFrame={sceneScript.shockwaveFrameStart}
            endFrame={sceneScript.shockwaveFrameEnd}
          />
        </ThreeCanvas>

        {/* Full-screen hand-inked Manga Impact Flash (Beat 4) */}
        <MangaImpactOverlay
          frame={frame}
          startFrame={sceneScript.mangaFlashFrameStart}
          endFrame={sceneScript.mangaFlashFrameEnd}
        />

        {/* Bold mobile-scale serif captions */}
        {beat.caption && (
          <MobileSerifCaption
            text={beat.caption.text}
            emphasis={beat.caption.emphasis}
            localFrame={localFrame}
          />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
