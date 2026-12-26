import React from 'react';
import {
  BiomeDNA,
  WorldFrameState,
  resolveQualityPreset,
} from './types';
import {ReflectiveGround} from './ReflectiveGround';
import {DynamicSkyDome} from './DynamicSkyDome';
import {BiomeStructure} from './KitbashFactory';
import {MicroScatter} from './MicroScatter';
import {ForegroundFraming} from './ForegroundFraming';
import {MoodConfig, MoodRig, resolveMoodConfig} from './MoodRig';
import {VolumetricAtmosphere} from './VolumetricAtmosphere';
import {WeatherParticles} from './WeatherParticles';
import {CinemaPost, getCinemaToneMappingExposure} from './CinemaPost';
import {PremiumWorldLayers} from './premium/PremiumWorldLayers';

export {getCinemaToneMappingExposure, resolveMoodConfig};
export type {MoodConfig};

export interface BiomeStageProps {
  dna: BiomeDNA;
  frameState: WorldFrameState;
  children?: React.ReactNode;
}

/**
 * Composes a complete Cinema-3D BiomeDNA world inside a ThreeCanvas:
 * sky dome, mood lighting rig, planar mirror ground, kitbashed architecture,
 * instanced edge micro-scatter, volumetric mist/god-rays/horizons, weather,
 * subtle foreground framing, and arbitrary actor / VFX children.
 */
export const BiomeStage: React.FC<BiomeStageProps> = ({dna, frameState, children}) => {
  const activeMood = frameState.moodOverride ?? dna.mood;
  const mood = resolveMoodConfig(activeMood, dna, frameState.fogSilhouetteIntensity);

  return (
    <group name={`biome_stage_${dna.id}`}>
      <color attach="background" args={[mood.fogColor]} />
      <fogExp2 attach="fog" args={[mood.fogColor, mood.fogDensity]} />

      <DynamicSkyDome
        atmosphere={dna.atmosphere}
        frameState={frameState}
        skyTopOverride={mood.skyTop}
        skyHorizonOverride={mood.skyHorizon}
      />

      <MoodRig dna={dna} frameState={frameState} />

      <ReflectiveGround
        spec={dna.ground}
        frameState={frameState}
        fogColor={mood.fogColor}
        fogDensity={mood.fogDensity}
      />

      <group name="biome_architecture" scale={[dna.architecture.scale, dna.architecture.scale, dna.architecture.scale]}>
        {dna.architecture.structures.map((spec) => (
          <BiomeStructure
            key={spec.id}
            spec={spec}
            frameState={frameState}
            windowGlowHex={dna.architecture.windowGlowHex}
            bannerHex={dna.architecture.bannerHex}
            stoneHex={dna.architecture.stoneHex}
            trimHex={dna.architecture.trimHex}
          />
        ))}
      </group>

      <MicroScatter
        spec={dna.microScatter}
        combatClearRadius={dna.combatClearRadius}
        seed={dna.seed}
        frameState={frameState}
        accentHex={dna.ground.accentHex}
      />

      <VolumetricAtmosphere dna={dna} frameState={frameState} mood={mood} />

      <PremiumWorldLayers dna={dna} frameState={frameState} mood={mood} />

      <WeatherParticles weather={dna.atmosphere.weather} frameState={frameState} />

      <ForegroundFraming spec={dna.foregroundFraming} frameState={frameState} />

      {children}
    </group>
  );
};

export interface BiomePostOverlayProps {
  dna: BiomeDNA;
  frameState: WorldFrameState;
}

/**
 * 2D DOM Cinema Finishing Overlay rendered directly above <ThreeCanvas>.
 * Shares the exact mood resolution logic with BiomeStage.
 */
export const BiomePostOverlay: React.FC<BiomePostOverlayProps> = ({dna, frameState}) => {
  const activeMood = frameState.moodOverride ?? dna.mood;
  const mood = resolveMoodConfig(activeMood, dna, frameState.fogSilhouetteIntensity);
  const quality = resolveQualityPreset(frameState.quality);

  return (
    <CinemaPost
      frameState={frameState}
      mood={mood}
      anamorphic={quality.enableAnamorphic}
    />
  );
};
