import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';

import {BiomeDNA, createWorldFrameState} from '../../../world/types';
import {BiomePostOverlay, BiomeStage, getCinemaToneMappingExposure, resolveMoodConfig} from '../../../world/BiomeComposer';
import {ReactionCutCamera} from '../../../v4/director/ReactionCutCamera';
import {MultiCharacterActorState, MultiCharacterDirector} from '../../../v5_cinema/cast/MultiCharacterDirector';
import {InstancedStylizedCrowd} from '../../../v5_cinema/cast/InstancedStylizedCrowd';
import {HorizontalEyeFlare3D, ThinCoreLightning} from '../../../v5_cinema/ThinCoreLightning';
import {AwakeningPulseWave} from '../../../v3/vfx/AwakeningPulseWave';
import {BreathMistAndAura} from '../../../v3/vfx/BreathMistAndAura';
import {CraterAndDebris} from '../../../combat/vfx/CraterAndDebris';
import {CelSmokeExplosion} from '../../../combat/vfx/CelSmokeExplosion';
import {ActiveScarState, ActiveVfxWindow} from '../../../combat/types';

import {
  CAST_LIST,
  CastSignatureAttachments,
  FRICTION_ZERO_CAST,
  buildAcademyCrowdSlots,
} from '../cast/frictionZeroCast';
import {
  ARCANE_ACADEMY_DAY_DNA,
  TWILIGHT_SQUARE_NIGHT_DNA,
} from '../biomes/frictionZeroBiomes';
import {
  AcademyPracticeRack,
  DariusAnkleThruster,
  DariusMedicalSling,
  DariusPlasmaSword,
  DariusWristThruster,
  FloatingRankCrests,
  PlainSteelSword,
  ShatterableBenchAndBadge,
  VeyrGravityHalo,
} from '../props/FrictionZeroProps';
import {
  CastId,
  Ep01DialogueCue,
  FRICTION_ZERO_EP01,
} from '../types/frictionZeroTypes';
import {evaluateEp01Camera} from './Ep01CameraDirector';
import {ActorFrameState, evaluateDayTrialFrame} from './Ep01DayTrialActs';
import {evaluateNightDuelFrame} from './Ep01NightDuelActs';
import {Ep01HudOverlay} from './Ep01HudAndExploits';
import dialogueJson from './dialogue_script.json';

const MemoBiomeStage = React.memo(BiomeStage);
const DIALOGUE_CUES = (dialogueJson.dialogueCues ?? dialogueJson) as ReadonlyArray<Ep01DialogueCue>;

/**
 * Crisp 5-layer-inspired tapered crimson crescent slash ribbon for Beat 09 aerial clash.
 * Pure deterministic geometry driven strictly by local progress (zero X4000 / zero useFrame).
 */
const AerialCrimsonCrescent: React.FC<{
  visible: boolean;
  progress: number;
  position: [number, number, number];
  rotation: [number, number, number];
}> = ({visible, progress, position, rotation}) => {
  const p = Math.max(0, Math.min(1, progress));
  const arcAlpha = visible ? Math.sin(p * Math.PI) : 0;
  return (
    <group
      visible={visible && arcAlpha > 0.02}
      position={position}
      rotation={rotation}
      userData={{__skipOutline: true, __skipCelOutline: true}}
    >
      {/* Outer crimson energy aura */}
      <mesh rotation={[0, 0, -0.45]}>
        <torusGeometry args={[2.15, 0.24 * (0.6 + arcAlpha * 0.6), 8, 40, Math.PI * 0.85]} />
        <meshBasicMaterial
          color="#ff1a3c"
          transparent
          opacity={0.42 * arcAlpha}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Mid hot vermilion crescent */}
      <mesh rotation={[0, 0, -0.42]}>
        <torusGeometry args={[2.15, 0.11 * (0.7 + arcAlpha * 0.5), 8, 40, Math.PI * 0.80]} />
        <meshBasicMaterial
          color="#ff5e28"
          transparent
          opacity={0.78 * arcAlpha}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      {/* Razor white-hot leading core */}
      <mesh rotation={[0, 0, -0.38]}>
        <torusGeometry args={[2.15, 0.036, 6, 40, Math.PI * 0.72]} />
        <meshBasicMaterial
          color="#fff4e0"
          transparent
          opacity={0.95 * arcAlpha}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};

/** Soft rising steam plumes above the melted sword on wet cobblestones (Beat 11). */
const MeltedSwordSteam: React.FC<{
  visible: boolean;
  frame: number;
  position: [number, number, number];
}> = ({visible, frame, position}) => {
  const puffs = [0, 1, 2, 3, 4];
  return (
    <group visible={visible} position={position} userData={{__skipOutline: true, __skipCelOutline: true}}>
      {puffs.map((i) => {
        const cycle = ((frame * 0.045 + i * 0.2) % 1);
        const y = 0.08 + cycle * 1.45;
        const x = Math.sin(frame * 0.06 + i * 2.1) * 0.14;
        const z = Math.cos(frame * 0.05 + i * 1.7) * 0.10;
        const sc = 0.16 + cycle * 0.42;
        const op = Math.sin(cycle * Math.PI) * 0.34;
        return (
          <mesh key={i} position={[x, y, z]} scale={[sc, sc * 1.25, sc]}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshBasicMaterial color="#e6f2ff" transparent opacity={op} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};

export interface FrictionZeroEp01Props {
  qualityProfile?: 'studio_laptop' | 'ultra_cinematic';
  muteAudio?: boolean;
}

export const FrictionZeroEp01: React.FC<FrictionZeroEp01Props> = ({
  qualityProfile = 'studio_laptop',
  muteAudio = false,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const safeFps = fps || FRICTION_ZERO_EP01.fps;
  const f = Math.max(0, Math.min(FRICTION_ZERO_EP01.totalFrames - 1, rawFrame));

  const cam = evaluateEp01Camera(f);
  const isDay = cam.activeBeat.biome === 'arcane_academy_day';

  const dayState = useMemo(() => (isDay ? evaluateDayTrialFrame(f, safeFps) : null), [isDay, f, safeFps]);
  const nightState = useMemo(() => (!isDay ? evaluateNightDuelFrame(f, safeFps) : null), [isDay, f, safeFps]);

  const activeActors: Record<CastId, ActorFrameState> = (isDay ? dayState!.actors : nightState!.actors);
  const propState = isDay ? dayState!.propState : nightState!.propState;

  const dayBiome: BiomeDNA = ARCANE_ACADEMY_DAY_DNA;
  const nightBiome: BiomeDNA = TWILIGHT_SQUARE_NIGHT_DNA;
  const activeBiome = isDay ? dayBiome : nightBiome;

  const worldState = useMemo(() => {
    const subBass =
      (f >= 1093 && f < 1145) || (f >= 1552 && f < 1605) || (f >= 3049 && f < 3120) || f >= 3225
        ? 0.92
        : f >= 2400 && f < 2790
          ? 0.55
          : 0.14;
    const lightningFlash =
      (f >= 1552 && f < 1556) || (f >= 3049 && f < 3055) ? 0.85 : 0;
    return createWorldFrameState(f, safeFps, {
      quality: qualityProfile,
      subBass,
      lightningFlash,
      cameraPos: cam.pos,
    });
  }, [f, safeFps, qualityProfile, cam.pos]);

  const mood = useMemo(() => resolveMoodConfig(activeBiome.mood, activeBiome, 0.08), [activeBiome]);
  const crowdSlots = useMemo(() => buildAcademyCrowdSlots(), []);

  // Build uniform r15_cinema + blocky_cuff cast array (all 10 rigs!)
  const multiActors: MultiCharacterActorState[] = useMemo(() => {
    return CAST_LIST.map((dna) => {
      const id = dna.id as CastId;
      const st = activeActors[id];
      const isSoren = id === 'soren';
      const isDarius = id === 'darius';
      const isVeyr = id === 'veyr';

      // Right-hand socket weapon / prop
      let rightHandSocketChild: React.ReactNode = undefined;
      if (isSoren && propState.sorenHasSword) {
        rightHandSocketChild = (
          <group position={[0, -0.04, 0.06]} rotation={[1.38, 0, 0]}>
            <PlainSteelSword highlightEdge={f >= 2880 && f < 3160} frame={f} />
          </group>
        );
      } else if (isDarius && propState.dariusBladeIgnited && !propState.dariusBladeDroppedOnGround) {
        rightHandSocketChild = (
          <group position={[0, -0.04, 0.08]} rotation={[1.38, 0, 0]}>
            <DariusPlasmaSword
              ignited={propState.dariusBladeIgnited}
              meltProgress={propState.dariusBladeMeltProgress}
              frame={f}
            />
          </group>
        );
      } else if (isDarius && propState.dariusThrustersActive) {
        rightHandSocketChild = (
          <DariusWristThruster active frame={f} side="right" />
        );
      }

      // Left-hand thruster mirror when Darius flies airborne
      const leftHandSocketChild: React.ReactNode =
        isDarius && propState.dariusThrustersActive ? (
          <DariusWristThruster active frame={f} side="left" />
        ) : undefined;

      // Head socket: icy-cyan eye-flare for Soren (guaranteed live on 70mm Beat 10 ignition zoom!)
      const forceThermalFlare = isSoren && !isDay && f >= 2790 && f < 3140;
      const headSocketChild: React.ReactNode =
        isSoren && (st.eyeFlare || forceThermalFlare) ? (
          <HorizontalEyeFlare3D
            visible
            colorHex="#00f0ff"
            streakWidth={1.38}
            intensity={forceThermalFlare ? 1.25 : st.eyeFlareIntensity ?? 1.15}
            headDepth={dna.proportions.headDepth}
          />
        ) : undefined;

      // Back socket: CastSignatureAttachments + Veyr's amber-gold geometric halo + Clip 2 sling hook
      const backSocketChild: React.ReactNode = (
        <>
          <CastSignatureAttachments
            castId={id}
            sorenSleeveTorn={isSoren && propState.sorenSleeveTorn}
            showTablet={id === 'analytical_student'}
            showScroll={id === 'proctor'}
            frame={f}
          />
          {isVeyr && (
            <VeyrGravityHalo
              intensity={propState.veyrHaloIntensity}
              frame={f}
              position={[0, 1.38, -0.34]}
              scale={0.96}
            />
          )}
          {isDarius && (
            <DariusMedicalSling visible={propState.dariusMedicalSling} />
          )}
        </>
      );

      return {
        id,
        dna: FRICTION_ZERO_CAST[id],
        lodTier: id === 'soren' || id === 'darius' || id === 'mina' || id === 'veyr' ? 'hero' : 'featured',
        position: st.position,
        rotationY: st.rotationY,
        pose: st.pose,
        eye: st.eye,
        brow: st.brow,
        mouth: st.mouth,
        gaze: st.gaze,
        visible: st.visible,
        handPose: isSoren && propState.sorenHasSword ? 'sword_grip' : isDarius && propState.dariusBladeIgnited ? 'sword_grip' : 'relaxed',
        emissiveEyes: st.emissiveEyes,
        headSocketChild,
        leftHandSocketChild,
        rightHandSocketChild,
        backSocketChild,
      };
    });
  }, [activeActors, propState, f]);

  // Persistent Crater/Debris & CelSmokeExplosion scar windows
  const activeScars: ActiveScarState[] = useMemo(() => {
    const list: ActiveScarState[] = [];
    if (isDay && f >= 1190) {
      const age = f - 1190;
      list.push({
        id: 'bench_crash_scar',
        createdAtFrame: 1190,
        ageFrames: age,
        position: [2.85, 0.01, -0.95],
        craterRadius: 1.45,
        debrisCount: 16,
        lavaGlow: false,
        element: 'crimson_flame',
        seed: 101,
        heat: Math.max(0, 1 - age / 90),
      });
    }
    if (isDay && f >= 1552) {
      const age = f - 1552;
      list.push({
        id: 'torque_flip_crater',
        createdAtFrame: 1552,
        ageFrames: age,
        position: [2.15, 0.01, 0.55],
        craterRadius: 1.95,
        debrisCount: 20,
        lavaGlow: false,
        element: 'lightning_cyan',
        seed: 202,
        heat: Math.max(0, 1 - age / 90),
      });
    }
    if (!isDay && f >= 3049) {
      const age = f - 3049;
      list.push({
        id: 'thermal_melt_blast',
        createdAtFrame: 3049,
        ageFrames: age,
        position: [1.35, 0.01, 0.0],
        craterRadius: 2.35,
        debrisCount: 22,
        lavaGlow: true,
        element: 'solar_gold',
        seed: 303,
        heat: Math.max(0, 1 - age / 110),
      });
    }
    return list;
  }, [isDay, f]);

  const activeSmokeVfx: ActiveVfxWindow[] = useMemo(() => {
    if (!isDay && f >= 3049 && f < 3120) {
      const age = f - 3049;
      return [{
        beatId: 'beat_10_drag_thermal_melt',
        cue: 'cel_smoke',
        startFrame: 3049,
        endFrame: 3120,
        hitFrames: [3049],
        progress: age / 71,
        ageFrames: age,
        element: 'solar_gold',
        origin: [0.85, 1.15, 0.1],
        target: [1.85, 0.9, 0.2],
        attackerId: 'soren',
        defenderId: 'darius',
        intensity: 1.1,
        move: 'sword_m1_4hit',
      }];
    }
    return [];
  }, [isDay, f]);

  const sorenSt = activeActors.soren;
  const dariusSt = activeActors.darius;
  const showAerialCrescent = !isDay && f >= 2490 && f < 2730;
  const crescentP = showAerialCrescent ? ((f - 2490) % 60) / 60 : 0;

  // Deterministic breath mist window on Beat 10 70mm Soren close-up
  const breathWindow = useMemo(
    () => ({
      startFrame: 2795,
      endFrame: 3045,
      speakerId: 'soren',
      tintHex: '#d8f4ff',
    }),
    [],
  );

  return (
    <AbsoluteFill style={{backgroundColor: isDay ? '#6d8db0' : '#090f1f'}}>
      {!muteAudio && (
        <Audio src={staticFile('aura_3d_test/friction_zero_ep01_master_112s.wav')} volume={1.0} />
      )}

      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: getCinemaToneMappingExposure(mood, worldState),
          powerPreference: 'high-performance',
        }}
        camera={{fov: cam.fov, near: 0.1, far: 200, position: cam.pos}}
      >
        <ReactionCutCamera
          pos={cam.pos}
          look={cam.look}
          fov={cam.fov}
          dutchDeg={cam.dutchDeg}
          rawFrame={f}
          handheldAmpM={f >= 2400 && f < 3060 ? 0.011 : 0.006}
        />

        {/* Both biomes permanently mounted — Reflector skip guard skips hidden biome! */}
        <group visible={isDay}>
          <MemoBiomeStage dna={dayBiome} frameState={worldState} />
        </group>
        <group visible={!isDay}>
          <MemoBiomeStage dna={nightBiome} frameState={worldState} />
        </group>

        {/* Shared 10-character normalized r15_cinema cast */}
        <MultiCharacterDirector actors={multiActors} warmRimHex={mood.rimColor} />

        {/* 28 stylized background R15 spectators in <= 4 GPU draw calls */}
        <InstancedStylizedCrowd
          slots={crowdSlots}
          frame={f}
          excitement={propState.crowdExcitement}
          seed={16675}
        />

        {/* Darius ankle thrusters when airborne in Night Duel */}
        {!isDay && propState.dariusThrustersActive && (
          <group position={dariusSt.position} rotation={[0, dariusSt.rotationY, 0]}>
            <DariusAnkleThruster side="left" active frame={f} />
            <DariusAnkleThruster side="right" active frame={f} />
          </group>
        )}

        {/* Dropped glowing molten blade on wet cobblestones in Beat 11 */}
        {!isDay && propState.dariusBladeDroppedOnGround && (
          <group>
            <DariusPlasmaSword
              ignited
              meltProgress={1.0}
              droppedOnGround
              dropPos={[1.25, 0.07, 0.35]}
              frame={f}
            />
            <MeltedSwordSteam visible frame={f} position={[1.25, 0.08, 0.35]} />
          </group>
        )}

        {/* Floating Rank Holograms & Floor Physics Ring (μ = 0.00 / μ = ∞ / Gold Gravity) */}
        <FloatingRankCrests
          frame={f}
          muRingMode={propState.muRingMode}
          muRingIntensity={propState.muRingIntensity}
          ringCenter={isDay ? [0, 0.028, 0] : [0, 0.028, 0.15]}
          ringRadius={isDay ? 3.25 : 3.55}
          showSorenCrest={isDay && f < 220}
          showDariusCrest={isDay && f < 135}
          sorenCrestPos={[sorenSt.position[0], sorenSt.position[1] + 2.75, sorenSt.position[2]]}
          dariusCrestPos={[dariusSt.position[0], dariusSt.position[1] + 2.85, dariusSt.position[2]]}
          sorenCrestOpacity={isDay && f < 220 ? Math.min(1, (220 - f) / 40) : 0}
          dariusCrestOpacity={isDay && f < 135 ? 1 : 0}
        />

        {/* Metallic "F" Practice Badge + Shatterable Stone Bench (Day Trial) */}
        <group visible={isDay}>
          <ShatterableBenchAndBadge
            badgeOnGround={propState.badgeOnGround}
            badgePos={propState.badgePos}
            benchShattered={propState.benchShattered}
            benchBreakProgress={propState.benchBreakProgress}
            benchPos={[2.95, 0, -1.15]}
            benchRotationY={-0.65}
          />
        </group>

        {/* Academy Practice Weapon Rack (Night Duel) */}
        <group visible={!isDay}>
          <AcademyPracticeRack
            position={[-3.25, 0, -1.65]}
            rotationY={0.72}
            swordCount={propState.sorenHasSword ? 3 : 4}
          />
        </group>

        {/* Thin-Core High-Bloom Lightning Pool (permanently mounted, visible-toggled) */}
        <ThinCoreLightning
          visible={isDay && f >= 990 && f < 1150}
          start={[dariusSt.position[0], 0.18, dariusSt.position[2]]}
          end={[dariusSt.position[0] - 0.35, 2.4, dariusSt.position[2] + 0.3]}
          frame={f}
          colorHex="#ff2a4b"
          coreRadius={0.017}
          seed={11}
        />
        <ThinCoreLightning
          visible={isDay && f >= 1093 && f < 1160}
          start={[sorenSt.position[0] - 0.4, 0.08, sorenSt.position[2] + 0.2]}
          end={[dariusSt.position[0] + 0.4, 0.28, dariusSt.position[2] - 0.2]}
          frame={f}
          colorHex="#00f0ff"
          coreRadius={0.019}
          seed={22}
        />
        <ThinCoreLightning
          visible={!isDay && f >= 2480 && f < 2760}
          start={[sorenSt.position[0] + 0.35, 1.35, sorenSt.position[2]]}
          end={[dariusSt.position[0] - 0.35, dariusSt.position[1] + 1.4, dariusSt.position[2]]}
          frame={f}
          colorHex="#ff2d55"
          coreRadius={0.020}
          seed={33}
        />
        <ThinCoreLightning
          visible={!isDay && f >= 3035 && f < 3125}
          start={[-0.6, 1.15, 0.25]}
          end={[1.2, 2.35, -0.15]}
          frame={f}
          colorHex="#ffaa28"
          coreRadius={0.022}
          haloMultiplier={5.2}
          seed={44}
        />
        <ThinCoreLightning
          visible={!isDay && f >= 3035 && f < 3115}
          start={[-0.45, 1.65, 0.35]}
          end={[0.85, 0.65, 0.15]}
          frame={f}
          colorHex="#00f0ff"
          coreRadius={0.018}
          seed={55}
        />

        {/* Beat 09 5-Layer-Inspired Crimson Crescent Arc */}
        <AerialCrimsonCrescent
          visible={showAerialCrescent}
          progress={crescentP}
          position={[(sorenSt.position[0] + dariusSt.position[0]) * 0.5, 2.15, 0.15]}
          rotation={[0.28, -0.18, 0.65]}
        />

        {/* Beat 10 Second Law Boundary Lock Wave (AIR DRAG = infinity) */}
        {!isDay && f >= 2893 && f < 2945 && (
          <AwakeningPulseWave
            rawFrame={f}
            pulseFrame={2893}
            origin={[0.15, 1.65, 0.15]}
            element="lightning_cyan"
            vfxAnimTime={f / safeFps}
          />
        )}

        {/* Beat 10 Cold Breath Mist on Soren 70mm Ignition Zoom */}
        {!isDay && f >= 2795 && f < 3045 && (
          <BreathMistAndAura
            rawFrame={f}
            window={breathWindow}
            speakerPos={sorenSt.position}
            speakerRotY={sorenSt.rotationY}
            speakerScale={1.0}
            vfxAnimTime={f / safeFps}
          />
        )}

        {/* Ballistic Craters/Debris & Cel Smoke Explosions */}
        <CraterAndDebris scars={activeScars} rawFrame={f} fps={safeFps} />
        <CelSmokeExplosion
          activeScars={activeScars}
          activeVfx={activeSmokeVfx}
          vfxAnimTime={f / safeFps}
          rawFrame={f}
        />
      </ThreeCanvas>

      {/* Atmospheric bloom/vignette finishing */}
      <BiomePostOverlay dna={activeBiome} frameState={worldState} />

      {/* Complete HUD, Equation Flashes, Split-Eye, Star-Glint, Captions, Letterbox */}
      <Ep01HudOverlay
        frame={f}
        dialogueCues={DIALOGUE_CUES}
        letterboxAmount={0.26}
        showSubtitles
      />
    </AbsoluteFill>
  );
};
