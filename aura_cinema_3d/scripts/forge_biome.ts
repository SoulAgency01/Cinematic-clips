#!/usr/bin/env tsx
/**
 * Omniversal Biome Forge CLI
 *
 * Generates validated BiomeDNA JSON from an archetype template + optional keyword
 * prompt steering, writes aura_cinema_3d/biomes/<id>.json, and auto-registers it
 * in aura_cinema_3d/world/BiomeRegistry.ts.
 *
 * Usage:
 *   npx tsx aura_cinema_3d/scripts/forge_biome.ts --list
 *   npx tsx aura_cinema_3d/scripts/forge_biome.ts --id obsidian_sanctum --archetype cavern --prompt "obsidian lava dragon" --dry-run
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BIOME_ARCHETYPES,
  MOOD_PRESETS,
  applyPromptKeywords,
  buildBiomeFromArchetype,
  validateBiomeDNA,
} from '../world/ArchetypeTemplates';
import {BiomeArchetype, MoodPreset} from '../world/types';
import {listBiomes} from '../world/BiomeRegistry';

interface CliArgs {
  id?: string;
  name?: string;
  archetype?: string;
  mood?: string;
  seed?: number;
  prompt?: string;
  radius?: number;
  dryRun: boolean;
  list: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { dryRun: false, list: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const readVal = () => {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`Flag "${token}" requires a value.`);
      }
      i++;
      return next;
    };

    switch (token) {
      case '--id':
        args.id = readVal();
        break;
      case '--name':
        args.name = readVal();
        break;
      case '--archetype':
        args.archetype = readVal();
        break;
      case '--mood':
        args.mood = readVal();
        break;
      case '--seed': {
        const parsed = Number(readVal());
        if (!Number.isFinite(parsed)) throw new Error('--seed must be a valid number.');
        args.seed = Math.floor(parsed);
        break;
      }
      case '--prompt':
        args.prompt = readVal();
        break;
      case '--radius': {
        const parsed = Number(readVal());
        if (!Number.isFinite(parsed) || parsed <= 0) throw new Error('--radius must be a positive number.');
        args.radius = parsed;
        break;
      }
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--list':
        args.list = true;
        break;
      default:
        throw new Error(`Unknown CLI argument: ${token}`);
    }
  }
  return args;
}

function toTitleCase(slug: string): string {
  return slug
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function toCamelCase(slug: string): string {
  const parts = slug.split('_').filter(Boolean);
  return parts
    .map((part, idx) => (idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('');
}

function inferArchetypeFromPrompt(promptText?: string): BiomeArchetype {
  if (!promptText) return 'arena';
  const t = promptText.toLowerCase();
  if (/\b(forest|grove|woods|jungle|clearing)\b/.test(t)) return 'forest';
  if (/\b(throne|palace|hall|court)\b/.test(t)) return 'throne';
  if (/\b(cavern|cave|underdark|dungeon|volcan|lava)\b/.test(t)) return 'cavern';
  if (/\b(street|square|town|alley|village|city|plaza)\b/.test(t)) return 'street';
  if (/\b(courtyard|academy|temple|cloister|sanctuary)\b/.test(t)) return 'courtyard';
  return 'arena';
}

function registerBiomeInRegistry(registryPath: string, id: string): boolean {
  const content = fs.readFileSync(registryPath, 'utf8');
  const importVar = `${toCamelCase(id)}Json`;
  const importLine = `import ${importVar} from '../biomes/${id}.json';`;
  const entryLine = `  ${id}: ${importVar} as unknown as BiomeDNA,`;

  const hasImport = content.includes(`'../biomes/${id}.json'`);
  const hasEntry = new RegExp(`^\\s*${id}\\s*:`, 'm').test(content);
  if (hasImport && hasEntry) {
    return false;
  }

  let updated = content;
  if (!hasImport) {
    const importMarker = '// @forge-imports-end';
    if (!updated.includes(importMarker)) {
      throw new Error(`Missing "${importMarker}" marker in ${registryPath}.`);
    }
    updated = updated.replace(importMarker, `${importLine}\n${importMarker}`);
  }
  if (!hasEntry) {
    const entryMarker = '  // @forge-entries-end';
    if (!updated.includes(entryMarker)) {
      throw new Error(`Missing "${entryMarker}" marker in ${registryPath}.`);
    }
    updated = updated.replace(entryMarker, `${entryLine}\n${entryMarker}`);
  }

  fs.writeFileSync(registryPath, updated, 'utf8');
  return true;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    console.log(
      JSON.stringify(
        {
          biomes: listBiomes(),
          archetypes: BIOME_ARCHETYPES,
          moods: MOOD_PRESETS,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (!args.id || !/^[a-z0-9_]+$/.test(args.id)) {
    throw new Error('Provide a valid lowercase slug via --id (matching /^[a-z0-9_]+$/).');
  }

  const archetype = (args.archetype ?? inferArchetypeFromPrompt(args.prompt)) as BiomeArchetype;
  if (!(BIOME_ARCHETYPES as readonly string[]).includes(archetype)) {
    throw new Error(`Unsupported --archetype "${archetype}". Expected one of: ${BIOME_ARCHETYPES.join(', ')}`);
  }

  if (args.mood !== undefined && !(MOOD_PRESETS as readonly string[]).includes(args.mood)) {
    throw new Error(`Unsupported --mood "${args.mood}". Expected one of: ${MOOD_PRESETS.join(', ')}`);
  }

  let dna = buildBiomeFromArchetype(archetype, {
    id: args.id,
    name: args.name ?? toTitleCase(args.id),
    seed: args.seed,
    mood: args.mood as MoodPreset | undefined,
    combatClearRadius: args.radius,
  });

  if (args.prompt && args.prompt.trim().length > 0) {
    dna = applyPromptKeywords(dna, args.prompt);
    if (args.mood) {
      dna.mood = args.mood as MoodPreset;
    }
  }

  const validation = validateBiomeDNA(dna);
  if (!validation.ok) {
    console.error('BiomeDNA validation FAILED:');
    for (const err of validation.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '..', '..');
  const biomesDir = path.join(repoRoot, 'aura_cinema_3d', 'biomes');
  const outPath = path.join(biomesDir, `${args.id}.json`);
  const registryPath = path.join(repoRoot, 'aura_cinema_3d', 'world', 'BiomeRegistry.ts');

  let registryUpdated = false;
  if (!args.dryRun) {
    fs.mkdirSync(biomesDir, { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(dna, null, 2)}\n`, 'utf8');
    registryUpdated = registerBiomeInRegistry(registryPath, args.id);
  }

  console.log(
    JSON.stringify(
      {
        status: args.dryRun ? 'dry_run_valid' : 'forged',
        id: dna.id,
        name: dna.name,
        archetype: dna.archetype,
        mood: dna.mood,
        seed: dna.seed,
        combatClearRadius: dna.combatClearRadius,
        groundSurface: dna.ground.surfaceType,
        puddleCoverage: dna.ground.puddleCoverage,
        reflectionStrength: dna.ground.reflectionStrength,
        weather: dna.atmosphere.weather,
        celestialBody: dna.atmosphere.celestialBody,
        structureCount: dna.architecture.structures.length,
        microScatterDensity: dna.microScatter.density,
        outPath: args.dryRun ? null : outPath,
        registryUpdated,
        validationOk: true,
      },
      null,
      2,
    ),
  );
}

main();
