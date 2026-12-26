import React from 'react';
import {BiomeDNA, WorldFrameState} from '../types';
import {MoodConfig} from '../MoodRig';
import {DisplacedTerrain} from './DisplacedTerrain';
import {InstancedMeadow} from './InstancedMeadow';
import {AnimatedWaterAndWaterfall} from './AnimatedWaterAndWaterfall';
import {VolumetricMistAndBloom} from './VolumetricMistAndBloom';

/**
 * Unified 10-layer code-only World Realism Engine orchestrator.
 * Rendered inside BiomeStage strictly when dna.premiumWorld?.enabled is true,
 * leaving grand_arena, arcane_academy, and twilight_square untouched.
 */
export const PremiumWorldLayers: React.FC<{
  dna: BiomeDNA;
  frameState: WorldFrameState;
  mood: MoodConfig;
}> = ({dna, frameState, mood}) => {
  const pw = dna.premiumWorld;
  if (!pw?.enabled) return null;

  const sunDir: [number, number, number] = pw.sunDir ?? [0.42, 0.52, -0.74];

  return (
    <group name={`premium_world_${dna.id}`}>
      {pw.terrain?.enabled && (
        <DisplacedTerrain
          spec={pw.terrain}
          seed={dna.seed}
          mood={mood}
          sunDir={sunDir}
          frameState={frameState}
        />
      )}

      {pw.meadow?.enabled && (
        <InstancedMeadow
          spec={pw.meadow}
          combatClearRadius={dna.combatClearRadius}
          seed={dna.seed}
          mood={mood}
          sunDir={sunDir}
          frameState={frameState}
        />
      )}

      {pw.water?.enabled && (
        <AnimatedWaterAndWaterfall
          spec={pw.water}
          mood={mood}
          sunDir={sunDir}
          frameState={frameState}
        />
      )}

      {pw.mist?.enabled && (
        <VolumetricMistAndBloom spec={pw.mist} frameState={frameState} />
      )}
    </group>
  );
};
