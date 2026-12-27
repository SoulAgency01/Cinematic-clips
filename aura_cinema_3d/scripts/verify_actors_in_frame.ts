import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

interface BeatCam {
  id: string;
  startFrame: number;
  endFrame: number;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  fov: number;
  expectedActors: string[];
}

interface CastEntry {
  id: string;
  position: [number, number, number];
  scale: number;
}

interface ScriptData {
  width: number;
  height: number;
  heroes: CastEntry[];
  students: CastEntry[];
  beats: BeatCam[];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

const scriptPath = path.resolve(
  process.cwd(),
  process.argv[2] ?? 'aura_cinema_3d/projects/wave5_cinema_proof/wave5_proof_script.json',
);

const raw = fs.readFileSync(scriptPath, 'utf-8');
const script = JSON.parse(raw) as ScriptData;

const actorMap = new Map<string, CastEntry>();
for (const a of [...script.heroes, ...script.students]) {
  actorMap.set(a.id, a);
}

const checkFrames: Array<{frame: number; label: string}> = [
  {frame: 36, label: 'ten_characters_wide'},
  {frame: 96, label: 'vex_screaming_bokeh'},
  {frame: 116, label: 'kael_eyeflare'},
  {frame: 156, label: 'coupled_block_readable'},
  {frame: 182, label: 'students_reaction'},
  {frame: 272, label: 'radial_blur_knockback'},
  {frame: 330, label: 'victory_landing_hold'},
];

const aspect = script.width / script.height;
let failures = 0;

console.log(`VERIFY_FRUSTUM_START file=${path.basename(scriptPath)} aspect=${aspect.toFixed(4)}`);

for (const cf of checkFrames) {
  const beat = script.beats.find((b) => cf.frame >= b.startFrame && cf.frame < b.endFrame);
  if (!beat) {
    console.error(`  [FAIL] frame=${cf.frame} (${cf.label}) has no matching beat`);
    failures++;
    continue;
  }
  const span = Math.max(1, beat.endFrame - beat.startFrame);
  const u = smoothstep01((cf.frame - beat.startFrame) / span);

  const cam = new THREE.PerspectiveCamera(beat.fov, aspect, 0.1, 200);
  cam.position.set(
    lerp(beat.fromPos[0], beat.toPos[0], u),
    lerp(beat.fromPos[1], beat.toPos[1], u),
    lerp(beat.fromPos[2], beat.toPos[2], u),
  );
  cam.lookAt(
    lerp(beat.fromLook[0], beat.toLook[0], u),
    lerp(beat.fromLook[1], beat.toLook[1], u),
    lerp(beat.fromLook[2], beat.toLook[2], u),
  );
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const expected = beat.expectedActors ?? [];
  const offFrame: string[] = [];

  for (const id of expected) {
    const actor = actorMap.get(id);
    if (!actor) {
      offFrame.push(`${id}(MISSING)`);
      continue;
    }
    const chestY = 1.25 * actor.scale;
    const headY = 2.02 * actor.scale;
    const chest = new THREE.Vector3(actor.position[0], actor.position[1] + chestY, actor.position[2]).project(cam);
    const head = new THREE.Vector3(actor.position[0], actor.position[1] + headY, actor.position[2]).project(cam);

    const chestIn = Math.abs(chest.x) <= 0.98 && Math.abs(chest.y) <= 0.98 && chest.z >= -1 && chest.z <= 1;
    const headIn = Math.abs(head.x) <= 0.98 && Math.abs(head.y) <= 0.98 && head.z >= -1 && head.z <= 1;

    if (!chestIn && !headIn) {
      offFrame.push(`${id}(ndc=[${chest.x.toFixed(2)},${chest.y.toFixed(2)},z=${chest.z.toFixed(2)}])`);
    } else {
      console.log(
        `  [OK] f${cf.frame} ${cf.label} -> ${id} chest=[${chest.x.toFixed(2)},${chest.y.toFixed(2)}] head=[${head.x.toFixed(2)},${head.y.toFixed(2)}]`,
      );
    }
  }

  if (offFrame.length > 0) {
    console.error(`  [FAIL] f${cf.frame} (${cf.label}) OFF_FRAME: ${offFrame.join(', ')}`);
    failures++;
  }
}

if (failures > 0) {
  console.error(`VERIFY_FRUSTUM_FAIL failures=${failures}`);
  process.exit(1);
}
console.log('VERIFY_FRUSTUM_PASS off_frame=0');
