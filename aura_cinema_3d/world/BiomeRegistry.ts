import {BiomeDNA} from './types';
import grandArenaJson from '../biomes/grand_arena.json';
import arcaneAcademyJson from '../biomes/arcane_academy.json';
import twilightSquareJson from '../biomes/twilight_square.json';
import sunlitVillageLaneJson from '../biomes/sunlit_village_lane.json';
import whisperingWillowBridgeJson from '../biomes/whispering_willow_bridge.json';
import lanternCourtyardDuskJson from '../biomes/lantern_courtyard_dusk.json';
// @forge-imports-end

export const DEFAULT_BIOME_ID = 'twilight_square';

export const BIOME_REGISTRY: Record<string, BiomeDNA> = {
  grand_arena: grandArenaJson as unknown as BiomeDNA,
  arcane_academy: arcaneAcademyJson as unknown as BiomeDNA,
  twilight_square: twilightSquareJson as unknown as BiomeDNA,
  sunlit_village_lane: sunlitVillageLaneJson as unknown as BiomeDNA,
  whispering_willow_bridge: whisperingWillowBridgeJson as unknown as BiomeDNA,
  lantern_courtyard_dusk: lanternCourtyardDuskJson as unknown as BiomeDNA,
  // @forge-entries-end
};

export interface BiomeSummary {
  id: string;
  name: string;
  archetype: string;
  mood: string;
}

/**
 * Resolves a registered biome by exact ID.
 * Throws a descriptive error listing available IDs if unregistered.
 */
export function getBiomeById(id: string): BiomeDNA {
  const found = BIOME_REGISTRY[id];
  if (!found) {
    const available = Object.keys(BIOME_REGISTRY).join(', ');
    throw new Error(`Unknown biome id "${id}". Registered biomes: ${available}`);
  }
  return found;
}

/** Convenience helper returning the requested biome or twilight_square fallback. */
export function resolveBiomeOrDefault(id?: string): BiomeDNA {
  if (id && BIOME_REGISTRY[id]) {
    return BIOME_REGISTRY[id];
  }
  return BIOME_REGISTRY[DEFAULT_BIOME_ID];
}

export function listBiomes(): BiomeSummary[] {
  return Object.values(BIOME_REGISTRY).map((b) => ({
    id: b.id,
    name: b.name,
    archetype: b.archetype,
    mood: b.mood,
  }));
}
