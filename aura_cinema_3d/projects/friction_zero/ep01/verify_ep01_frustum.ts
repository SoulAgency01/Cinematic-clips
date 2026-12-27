import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import {QA_STILL_TARGETS} from '../types/frictionZeroTypes';
import {evaluateEp01Camera} from './Ep01CameraDirector';
import {evaluateDayTrialFrame} from './Ep01DayTrialActs';
import {evaluateNightDuelFrame} from './Ep01NightDuelActs';
import {FRICTION_ZERO_CAST} from '../cast/frictionZeroCast';

function checkFrames(): void {
  const aspect = 1080 / 1920;
  let failures = 0;

  console.log(`FZ_EP01_FRUSTUM_START aspect=${aspect.toFixed(4)} targets=${QA_STILL_TARGETS.length}`);

  for (const t of QA_STILL_TARGETS) {
    const camState = evaluateEp01Camera(t.frame);
    if (camState.starGlintMode !== 'none' || camState.splitEyeActive) {
      console.log(`  [OVERLAY] f${t.frame} ${t.name} mode=${camState.starGlintMode} splitEye=${camState.splitEyeActive}`);
      continue;
    }

    const isDay = camState.activeBeat.biome === 'arcane_academy_day';
    const frameState = isDay
      ? evaluateDayTrialFrame(t.frame, 30)
      : evaluateNightDuelFrame(t.frame, 30);

    const cam = new THREE.PerspectiveCamera(camState.fov, aspect, 0.1, 200);
    cam.position.set(camState.pos[0], camState.pos[1], camState.pos[2]);
    cam.lookAt(camState.look[0], camState.look[1], camState.look[2]);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    // Check active cut's expected actors (on f210 verify all 10!)
    const timelinePath = path.resolve(
      process.cwd(),
      'aura_cinema_3d/projects/friction_zero/ep01/ep01_timeline.json',
    );
    const tl = JSON.parse(fs.readFileSync(timelinePath, 'utf-8'));
    const cut = tl.cameraCuts.find((c: {startFrame: number; endFrame: number}) => t.frame >= c.startFrame && t.frame < c.endFrame);
    const expected: string[] = t.frame === 210 ? camState.activeBeat.expectedActors : (cut?.expectedActors ?? camState.activeBeat.expectedActors);

    const off: string[] = [];
    for (const id of expected) {
      const a = frameState.actors[id as keyof typeof frameState.actors];
      const dna = FRICTION_ZERO_CAST[id as keyof typeof FRICTION_ZERO_CAST];
      if (!a || !dna || !a.visible) {
        off.push(`${id}(HIDDEN)`);
        continue;
      }
      const chest = new THREE.Vector3(a.position[0], a.position[1] + 1.2 * dna.scale, a.position[2]).project(cam);
      const head = new THREE.Vector3(a.position[0], a.position[1] + 1.98 * dna.scale, a.position[2]).project(cam);
      const inChest = Math.abs(chest.x) <= 1.0 && Math.abs(chest.y) <= 1.0 && chest.z >= -1 && chest.z <= 1;
      const inHead = Math.abs(head.x) <= 1.0 && Math.abs(head.y) <= 1.0 && head.z >= -1 && head.z <= 1;
      if (!inChest && !inHead) {
        off.push(`${id}(ndc=[${chest.x.toFixed(2)},${chest.y.toFixed(2)}])`);
      }
    }

    if (off.length > 0) {
      console.error(`  [FAIL] f${t.frame} ${t.name} OFF_FRAME: ${off.join(', ')}`);
      failures++;
    } else {
      console.log(`  [OK] f${t.frame} ${t.name} actors=${expected.length}`);
    }
  }

  if (failures > 0) {
    console.error(`VERIFY_FRUSTUM_FAIL failures=${failures}`);
    process.exit(1);
  }
  console.log('VERIFY_FRUSTUM_PASS off_frame=0');
}

checkFrames();
