import fs from 'node:fs';
import path from 'node:path';
import {validateEditManifest} from './editManifestSchema';
import type {HybridEditManifest} from './editManifestSchema';

const targetPath = process.argv[2];
if (!targetPath) {
  console.error('Usage: tsx validateEditManifest.ts <path/to/manifest.json>');
  process.exit(1);
}

const abs = path.resolve(targetPath);
const raw = JSON.parse(fs.readFileSync(abs, 'utf8')) as HybridEditManifest;
const result = validateEditManifest(raw);
for (const w of result.warnings) console.warn(`[WARN] ${w}`);
for (const e of result.errors) console.error(`[ERROR] ${e}`);
if (!result.ok) {
  console.error(`MANIFEST_OK=0 (${result.errors.length} error(s))`);
  process.exit(1);
}
console.log(
  `MANIFEST_OK=1 projectId=${raw.projectId} mode=${raw.targetMode} frames=${raw.durationFrames} durSec=${(raw.durationFrames / raw.fps).toFixed(2)} warnings=${result.warnings.length}`,
);
