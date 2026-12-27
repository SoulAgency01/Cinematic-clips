import type {} from '@react-three/fiber';
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {makeHeightChartTexture} from '../shared/proceduralTextures';
import {dkdMulberry32} from '../timeline';

export interface CottageDiningInteriorProps {
  visible: boolean;
  tSec: number;
}

function finalizeTex(canvas: HTMLCanvasElement, rx = 1, ry = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeEveningFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(6301);
  ctx.fillStyle = '#68462c';
  ctx.fillRect(0, 0, 512, 512);
  const planks = 8;
  const ph = 512 / planks;
  for (let r = 0; r < planks; r++) {
    const d = (rng() - 0.5) * 20;
    ctx.fillStyle = `rgb(${104 + d},${70 + d * 0.72},${44 + d * 0.5})`;
    ctx.fillRect(0, r * ph + 1, 512, ph - 2);
    ctx.strokeStyle = 'rgba(38, 22, 12, 0.3)';
    ctx.lineWidth = 2;
    for (let g = 0; g < 5; g++) {
      const gy = r * ph + 8 + rng() * (ph - 16);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(180, gy + (rng() - 0.5) * 5, 350, gy + (rng() - 0.5) * 5, 512, gy);
      ctx.stroke();
    }
    ctx.fillStyle = '#3f2818';
    ctx.fillRect(((r * 197 + 60) % 440) + 36, r * ph, 3, ph);
    ctx.fillRect(0, r * ph, 512, 2.5);
  }
  return finalizeTex(c, 3.0, 2.4);
}

function makeEveningPlasterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(6302);
  ctx.fillStyle = '#d5b992';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(246, 224, 188, 0.16)' : 'rgba(130, 96, 62, 0.14)';
    ctx.beginPath();
    ctx.arc(rng() * 512, rng() * 512, 10 + rng() * 32, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 2.0, 1.4);
}

function makeDiningRugTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7b322e';
  ctx.fillRect(0, 0, 512, 384);
  ctx.strokeStyle = '#d9b15f';
  ctx.lineWidth = 18;
  ctx.strokeRect(22, 22, 468, 340);
  ctx.strokeStyle = '#3a6658';
  ctx.lineWidth = 12;
  ctx.strokeRect(48, 48, 416, 288);
  ctx.fillStyle = '#8e3d38';
  ctx.fillRect(66, 66, 380, 252);
  return finalizeTex(c, 1, 1);
}

function makeStarryNightTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(6303);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#0a122e');
  grad.addColorStop(0.58, '#172954');
  grad.addColorStop(1, '#263f70');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Glowing crescent moon
  ctx.fillStyle = '#fff3be';
  ctx.beginPath();
  ctx.arc(365, 128, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#112046';
  ctx.beginPath();
  ctx.arc(384, 114, 40, 0, Math.PI * 2);
  ctx.fill();

  // Twinkling stars
  for (let i = 0; i < 68; i++) {
    const sx = rng() * 512;
    const sy = rng() * 355;
    const sr = 1.4 + rng() * 3.1;
    ctx.fillStyle = rng() > 0.35 ? '#fffdf0' : '#b7dcff';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant dark alpine silhouette
  ctx.fillStyle = '#0d152c';
  ctx.beginPath();
  ctx.moveTo(0, 415);
  ctx.lineTo(95, 345);
  ctx.lineTo(195, 398);
  ctx.lineTo(310, 326);
  ctx.lineTo(425, 392);
  ctx.lineTo(512, 355);
  ctx.lineTo(512, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePennantGeo(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.13, 0);
  s.lineTo(0.13, 0);
  s.lineTo(0, -0.32);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

const BUNTING_COLORS = ['#e54b4b', '#ffd149', '#3fb578', '#4fa3ee', '#b27bf5', '#ff8855'];

interface BuntingLine {
  z: number;
  startY: number;
  sag: number;
  flags: number;
  phase: number;
}

const BUNTING_LINES: BuntingLine[] = [
  {z: -2.4, startY: 3.68, sag: 0.56, flags: 13, phase: 0.2},
  {z: -0.95, startY: 3.74, sag: 0.48, flags: 13, phase: 1.4},
  {z: 0.45, startY: 3.64, sag: 0.42, flags: 11, phase: 2.6},
];

function renderChairGeometry(
  key: string,
  pos: [number, number, number],
  rotY: number,
  woodDark: THREE.Material,
  woodSeat: THREE.Material,
) {
  return (
    <group key={key} position={pos} rotation={[0, rotY, 0]}>
      {/* Seat */}
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow material={woodSeat}>
        <boxGeometry args={[0.48, 0.06, 0.46]} />
      </mesh>
      {/* Legs */}
      {[
        [-0.19, -0.18],
        [0.19, -0.18],
        [-0.19, 0.18],
        [0.19, 0.18],
      ].map(([lx, lz], i) => (
        <mesh key={`cl_${i}`} position={[lx, 0.23, lz]} castShadow material={woodDark}>
          <boxGeometry args={[0.055, 0.46, 0.055]} />
        </mesh>
      ))}
      {/* Backrest posts + slats */}
      {[-0.19, 0.19].map((bx) => (
        <mesh key={`cb_${bx}`} position={[bx, 0.78, -0.19]} castShadow material={woodDark}>
          <boxGeometry args={[0.055, 0.66, 0.055]} />
        </mesh>
      ))}
      <mesh position={[0, 0.96, -0.19]} castShadow material={woodSeat}>
        <boxGeometry args={[0.44, 0.12, 0.04]} />
      </mesh>
      <mesh position={[0, 0.72, -0.19]} castShadow material={woodSeat}>
        <boxGeometry args={[0.42, 0.08, 0.036]} />
      </mesh>
    </group>
  );
}

export const CottageDiningInterior: React.FC<CottageDiningInteriorProps> = ({
  visible,
  tSec,
}) => {
  const lanternRef = useRef<THREE.Group>(null);
  const sconceFlameRefs = useRef<Array<THREE.Mesh | null>>([]);
  const flagRefs = useRef<Array<THREE.Mesh | null>>([]);
  const lanternLightRef = useRef<THREE.PointLight>(null);

  const assets = useMemo(() => {
    const floorTex = makeEveningFloorTexture();
    const plasterTex = makeEveningPlasterTexture();
    const rugTex = makeDiningRugTexture();
    const starryTex = makeStarryNightTexture();
    const heightChartTex = makeHeightChartTexture();

    const pennantGeo = makePennantGeo();

    // Catenary string tubes
    const cordGeos = BUNTING_LINES.map((line) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 18; i++) {
        const u = i / 18;
        const x = -4.3 + u * 8.6;
        const y = line.startY - Math.sin(u * Math.PI) * line.sag;
        pts.push(new THREE.Vector3(x, y, line.z));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.012, 5, false);
    });

    const floorMat = new THREE.MeshStandardMaterial({map: floorTex, roughness: 0.78});
    const wallMat = new THREE.MeshStandardMaterial({map: plasterTex, roughness: 0.9});
    const wainscotMat = new THREE.MeshStandardMaterial({color: '#52341f', roughness: 0.84});
    const timberMat = new THREE.MeshStandardMaterial({color: '#462c1a', roughness: 0.82});
    const tableOakMat = new THREE.MeshStandardMaterial({color: '#7e5230', roughness: 0.66});
    const rugMat = new THREE.MeshStandardMaterial({map: rugTex, roughness: 0.94});
    const starryMat = new THREE.MeshBasicMaterial({map: starryTex});
    const heightChartMat = new THREE.MeshStandardMaterial({
      map: heightChartTex,
      roughness: 0.72,
      emissive: '#3b2412',
      emissiveIntensity: 0.16,
    });
    const cordMat = new THREE.MeshBasicMaterial({color: '#efe2c6'});
    const buntingMats = BUNTING_COLORS.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.75,
          side: THREE.DoubleSide,
          emissive: hex,
          emissiveIntensity: 0.12,
        }),
    );
    const ironMat = new THREE.MeshStandardMaterial({
      color: '#222026',
      metalness: 0.68,
      roughness: 0.42,
    });
    const amberGlassMat = new THREE.MeshStandardMaterial({
      color: '#ffce78',
      emissive: '#ff9d2b',
      emissiveIntensity: 1.9,
      roughness: 0.25,
    });
    const flameMat = new THREE.MeshBasicMaterial({color: '#ffdf88'});
    const linenMat = new THREE.MeshStandardMaterial({color: '#efe4cc', roughness: 0.92});
    const ceramicMat = new THREE.MeshStandardMaterial({color: '#f2ece0', roughness: 0.42});
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d9b04c',
      metalness: 0.76,
      roughness: 0.3,
    });
    const hallwayMat = new THREE.MeshStandardMaterial({color: '#2c1e16', roughness: 0.96});
    const curtainMat = new THREE.MeshStandardMaterial({
      color: '#8f463c',
      roughness: 0.88,
      side: THREE.DoubleSide,
    });

    return {
      floorTex,
      plasterTex,
      rugTex,
      starryTex,
      heightChartTex,
      pennantGeo,
      cordGeos,
      floorMat,
      wallMat,
      wainscotMat,
      timberMat,
      tableOakMat,
      rugMat,
      starryMat,
      heightChartMat,
      cordMat,
      buntingMats,
      ironMat,
      amberGlassMat,
      flameMat,
      linenMat,
      ceramicMat,
      brassMat,
      hallwayMat,
      curtainMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.floorTex.dispose();
      assets.plasterTex.dispose();
      assets.rugTex.dispose();
      assets.starryTex.dispose();
      assets.heightChartTex.dispose();
      assets.pennantGeo.dispose();
      assets.cordGeos.forEach((g) => g.dispose());
      assets.floorMat.dispose();
      assets.wallMat.dispose();
      assets.wainscotMat.dispose();
      assets.timberMat.dispose();
      assets.tableOakMat.dispose();
      assets.rugMat.dispose();
      assets.starryMat.dispose();
      assets.heightChartMat.dispose();
      assets.cordMat.dispose();
      assets.buntingMats.forEach((m) => m.dispose());
      assets.ironMat.dispose();
      assets.amberGlassMat.dispose();
      assets.flameMat.dispose();
      assets.linenMat.dispose();
      assets.ceramicMat.dispose();
      assets.brassMat.dispose();
      assets.hallwayMat.dispose();
      assets.curtainMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const sway = Math.sin(tSec * 1.15) * 0.025;
    if (lanternRef.current) {
      lanternRef.current.rotation.z = sway;
      lanternRef.current.rotation.x = Math.cos(tSec * 0.85) * 0.015;
    }

    if (lanternLightRef.current) {
      lanternLightRef.current.intensity =
        3.4 + Math.sin(tSec * 5.2) * 0.16 + Math.cos(tSec * 8.1) * 0.08;
    }

    sconceFlameRefs.current.forEach((fl, i) => {
      if (!fl) return;
      const flick = 0.92 + Math.sin(tSec * 9.5 + i * 2.1) * 0.12;
      fl.scale.set(0.95, flick * 1.25, 0.95);
    });

    flagRefs.current.forEach((fl, i) => {
      if (!fl) return;
      fl.rotation.x = Math.sin(tSec * 1.8 + i * 0.72) * 0.09;
    });
  }, [tSec]);

  let flagCounter = 0;

  return (
    <group visible={visible} name="cottage_dining_interior">
      {/* Evening Timber Plank Floor */}
      <mesh
        position={[0, 0, -0.25]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        material={assets.floorMat}
      >
        <planeGeometry args={[9.0, 7.2]} />
      </mesh>

      {/* Cozy Woven Rug Under Dining Table */}
      <mesh
        position={[0, 0.014, -1.0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        material={assets.rugMat}
      >
        <planeGeometry args={[4.4, 2.8]} />
      </mesh>

      {/* Walls & Ceiling */}
      <mesh position={[0, 2.12, -3.65]} receiveShadow material={assets.wallMat}>
        <planeGeometry args={[9.0, 4.25]} />
      </mesh>
      <mesh
        position={[-4.4, 2.12, -0.25]}
        rotation={[0, Math.PI / 2, 0]}
        receiveShadow
        material={assets.wallMat}
      >
        <planeGeometry args={[7.2, 4.25]} />
      </mesh>
      <mesh
        position={[4.4, 2.12, -0.25]}
        rotation={[0, -Math.PI / 2, 0]}
        receiveShadow
        material={assets.wallMat}
      >
        <planeGeometry args={[7.2, 4.25]} />
      </mesh>
      <mesh
        position={[0, 4.25, -0.25]}
        rotation={[Math.PI / 2, 0, 0]}
        material={assets.timberMat}
      >
        <planeGeometry args={[9.0, 7.2]} />
      </mesh>

      {/* Warm Dark Timber Wainscoting Lower Band */}
      <mesh position={[0, 0.56, -3.61]} material={assets.wainscotMat}>
        <boxGeometry args={[8.9, 1.12, 0.06]} />
      </mesh>
      <mesh position={[0, 1.13, -3.59]} material={assets.timberMat}>
        <boxGeometry args={[8.9, 0.08, 0.1]} />
      </mesh>
      <mesh position={[-4.36, 0.56, -0.25]} material={assets.wainscotMat}>
        <boxGeometry args={[0.06, 1.12, 7.1]} />
      </mesh>
      <mesh position={[4.36, 0.56, -0.25]} material={assets.wainscotMat}>
        <boxGeometry args={[0.06, 1.12, 7.1]} />
      </mesh>

      {/* Overhead Timber Rafters & Corner Posts */}
      {[-4.3, 4.3].map((cx) => (
        <mesh key={`dc_${cx}`} position={[cx, 2.12, -3.55]} material={assets.timberMat}>
          <boxGeometry args={[0.24, 4.25, 0.24]} />
        </mesh>
      ))}
      {[-2.8, -1.0, 0.8].map((rz) => (
        <mesh key={`dr_${rz}`} position={[0, 4.04, rz]} castShadow material={assets.timberMat}>
          <boxGeometry args={[8.9, 0.22, 0.22]} />
        </mesh>
      ))}

      {/* === NIGHT STARRY WINDOW BEHIND ([0, 2.2, -3.6]) === */}
      <group position={[0, 2.2, -3.6]} name="dining_starry_window">
        <mesh material={assets.starryMat}>
          <planeGeometry args={[2.18, 1.66]} />
        </mesh>
        {/* Cross mullions */}
        <mesh position={[0, 0, 0.03]} material={assets.timberMat}>
          <boxGeometry args={[0.08, 1.68, 0.06]} />
        </mesh>
        <mesh position={[0, 0, 0.03]} material={assets.timberMat}>
          <boxGeometry args={[2.2, 0.08, 0.06]} />
        </mesh>
        {/* Outer frame casing & deep sill */}
        <mesh position={[-1.14, 0, 0.05]} material={assets.timberMat}>
          <boxGeometry args={[0.14, 1.84, 0.14]} />
        </mesh>
        <mesh position={[1.14, 0, 0.05]} material={assets.timberMat}>
          <boxGeometry args={[0.14, 1.84, 0.14]} />
        </mesh>
        <mesh position={[0, 0.9, 0.06]} material={assets.timberMat}>
          <boxGeometry args={[2.46, 0.14, 0.16]} />
        </mesh>
        <mesh position={[0, -0.9, 0.1]} castShadow material={assets.timberMat}>
          <boxGeometry args={[2.52, 0.13, 0.26]} />
        </mesh>
        {/* Warm burgundy cottage drapes */}
        <mesh position={[-1.08, -0.02, 0.14]} material={assets.curtainMat}>
          <boxGeometry args={[0.38, 1.98, 0.05]} />
        </mesh>
        <mesh position={[1.08, -0.02, 0.14]} material={assets.curtainMat}>
          <boxGeometry args={[0.38, 1.98, 0.05]} />
        </mesh>
        {/* Tiny candle on sill */}
        <mesh position={[0.72, -0.775, 0.14]} material={assets.ceramicMat}>
          <cylinderGeometry args={[0.04, 0.04, 0.12, 8]} />
        </mesh>
        <mesh position={[0.72, -0.685, 0.14]} material={assets.flameMat}>
          <sphereGeometry args={[0.028, 6, 6]} />
        </mesh>
      </group>

      {/* === DOORFRAME + TALL WOODEN HEIGHT-GROWTH NOTCH CHART at [2.8, 0, -3.2] === */}
      <group name="dining_doorframe_and_height_chart">
        {/* Doorway opening right beside the jamb post at x = 2.8 */}
        <group position={[3.45, 0, -3.48]}>
          <mesh position={[0, 1.24, -0.08]} material={assets.hallwayMat}>
            <planeGeometry args={[1.06, 2.48]} />
          </mesh>
          <mesh position={[0.56, 1.28, 0.06]} castShadow material={assets.timberMat}>
            <boxGeometry args={[0.14, 2.56, 0.24]} />
          </mesh>
          <mesh position={[-0.08, 2.58, 0.08]} castShadow material={assets.timberMat}>
            <boxGeometry args={[1.56, 0.18, 0.26]} />
          </mesh>
        </group>

        {/* Wide left doorframe jamb post centered at [2.8, 0, -3.2] */}
        <mesh position={[2.8, 1.28, -3.32]} castShadow receiveShadow material={assets.timberMat}>
          <boxGeometry args={[0.58, 2.56, 0.24]} />
        </mesh>

        {/* Tall Wooden Height-Growth Notch Chart mounted visibly facing +Z at [2.8, 0..2.22, -3.2] */}
        <group position={[2.8, 1.14, -3.19]} name="height_growth_chart">
          <mesh position={[0, 0, -0.015]} material={assets.timberMat}>
            <boxGeometry args={[0.56, 2.26, 0.03]} />
          </mesh>
          <mesh position={[0, 0, 0.004]} material={assets.heightChartMat}>
            <planeGeometry args={[0.5, 2.18]} />
          </mesh>
        </group>
      </group>

      {/* Warm Wall Sconce Lanterns flanking back wall */}
      {[-2.18, 1.98].map((sx, si) => (
        <group key={`sconce_${sx}`} position={[sx, 2.38, -3.48]}>
          <mesh material={assets.ironMat}>
            <boxGeometry args={[0.14, 0.28, 0.08]} />
          </mesh>
          <mesh position={[0, 0.05, 0.14]} material={assets.ironMat}>
            <boxGeometry args={[0.05, 0.05, 0.22]} />
          </mesh>
          <mesh position={[0, 0.02, 0.22]} material={assets.amberGlassMat}>
            <boxGeometry args={[0.14, 0.2, 0.14]} />
          </mesh>
          <mesh
            ref={(el) => {
              sconceFlameRefs.current[si] = el;
            }}
            position={[0, 0.04, 0.22]}
            material={assets.flameMat}
          >
            <sphereGeometry args={[0.045, 8, 8]} />
          </mesh>
          <pointLight
            position={[0, 0.04, 0.34]}
            color="#ffba5c"
            intensity={1.35}
            distance={6.2}
            decay={1.6}
          />
        </group>
      ))}

      {/* Wooden Sideboard Hutch against left-back wall */}
      <group position={[-3.32, 0, -3.14]} name="dining_sideboard">
        <mesh position={[0, 0.45, 0]} castShadow receiveShadow material={assets.wainscotMat}>
          <boxGeometry args={[1.42, 0.9, 0.56]} />
        </mesh>
        <mesh position={[0, 0.92, 0.02]} castShadow material={assets.tableOakMat}>
          <boxGeometry args={[1.52, 0.07, 0.62]} />
        </mesh>
        {/* Stacked ceramic dinner plates & bowl */}
        <mesh position={[-0.36, 1.005, 0]} material={assets.ceramicMat}>
          <cylinderGeometry args={[0.15, 0.14, 0.1, 14]} />
        </mesh>
        <mesh position={[0.25, 1.025, 0.04]} material={assets.brassMat}>
          <cylinderGeometry args={[0.085, 0.075, 0.14, 12]} />
        </mesh>
      </group>

      {/* === STURDY WOODEN DINING TABLE CENTERED ([0, 0, -1.0]) === */}
      <group position={[0, 0, -1.0]} name="dining_table">
        {/* Thick oak tabletop (top surface at y = 0.80) */}
        <mesh position={[0, 0.755, 0]} castShadow receiveShadow material={assets.tableOakMat}>
          <boxGeometry args={[2.8, 0.09, 1.25]} />
        </mesh>
        {/* Apron frame */}
        <mesh position={[0, 0.66, 0]} castShadow material={assets.timberMat}>
          <boxGeometry args={[2.46, 0.12, 0.98]} />
        </mesh>
        {/* 4 Sturdy Legs */}
        {[-1.18, 1.18].map((lx) =>
          [-0.45, 0.45].map((lz) => (
            <mesh key={`tl_${lx}_${lz}`} position={[lx, 0.35, lz]} castShadow material={assets.timberMat}>
              <boxGeometry args={[0.12, 0.7, 0.12]} />
            </mesh>
          )),
        )}
        {/* Lower H-stretcher rails */}
        <mesh position={[0, 0.22, 0]} castShadow material={assets.timberMat}>
          <boxGeometry args={[2.36, 0.07, 0.08]} />
        </mesh>
        {[-1.18, 1.18].map((lx) => (
          <mesh key={`st_${lx}`} position={[lx, 0.22, 0]} material={assets.timberMat}>
            <boxGeometry args={[0.08, 0.07, 0.9]} />
          </mesh>
        ))}

        {/* Folded cream table runner (leaves central spot clear for birthday cake!) */}
        <mesh position={[0, 0.804, 0]} receiveShadow material={assets.linenMat}>
          <boxGeometry args={[2.45, 0.008, 0.42]} />
        </mesh>

        {/* Modest end-edge tableware */}
        {[-0.96, 0.96].map((px) => (
          <React.Fragment key={`plate_${px}`}>
            <mesh position={[px, 0.816, 0.22]} receiveShadow material={assets.ceramicMat}>
              <cylinderGeometry args={[0.16, 0.13, 0.025, 16]} />
            </mesh>
            <mesh position={[px + (px > 0 ? 0.18 : -0.18), 0.86, -0.22]} castShadow material={assets.brassMat}>
              <cylinderGeometry args={[0.055, 0.05, 0.12, 10]} />
            </mesh>
          </React.Fragment>
        ))}
      </group>

      {/* Sturdy Cottage Wooden Chairs (front open for camera sightline!) */}
      {renderChairGeometry('ch_left', [-1.72, 0, -1.0], Math.PI / 2, assets.timberMat, assets.tableOakMat)}
      {renderChairGeometry('ch_right', [1.72, 0, -1.0], -Math.PI / 2, assets.timberMat, assets.tableOakMat)}
      {renderChairGeometry('ch_back_l', [-0.72, 0, -1.92], 0.12, assets.timberMat, assets.tableOakMat)}
      {renderChairGeometry('ch_back_r', [0.72, 0, -1.92], -0.12, assets.timberMat, assets.tableOakMat)}

      {/* === FESTIVE COLORFUL TRIANGULAR PAPER BUNTING FLAGS ACROSS CEILING === */}
      <group name="ceiling_bunting_flags">
        {BUNTING_LINES.map((line, lIdx) => (
          <group key={`bline_${lIdx}`}>
            <mesh geometry={assets.cordGeos[lIdx]} material={assets.cordMat} />
            {Array.from({length: line.flags}).map((_, fi) => {
              const u = (fi + 0.5) / line.flags;
              const x = -4.3 + u * 8.6;
              const y = line.startY - Math.sin(u * Math.PI) * line.sag;
              const currentIdx = flagCounter++;
              return (
                <mesh
                  key={`bflag_${lIdx}_${fi}`}
                  ref={(el) => {
                    flagRefs.current[currentIdx] = el;
                  }}
                  position={[x, y, line.z]}
                  geometry={assets.pennantGeo}
                  material={assets.buntingMats[(fi + lIdx * 2) % assets.buntingMats.length]}
                />
              );
            })}
          </group>
        ))}
      </group>

      {/* === WARM AMBER HANGING LANTERN OVERHEAD === */}
      <group position={[0, 4.04, -1.0]} ref={lanternRef} name="overhead_amber_lantern">
        {/* Iron chain rod */}
        <mesh position={[0, -0.68, 0]} material={assets.ironMat}>
          <cylinderGeometry args={[0.02, 0.02, 1.36, 8]} />
        </mesh>
        {/* Lantern body */}
        <group position={[0, -1.48, 0]}>
          <mesh position={[0, 0.22, 0]} rotation={[0, Math.PI / 4, 0]} material={assets.ironMat}>
            <coneGeometry args={[0.28, 0.16, 4]} />
          </mesh>
          <mesh material={assets.amberGlassMat}>
            <cylinderGeometry args={[0.17, 0.14, 0.34, 6]} />
          </mesh>
          <mesh position={[0, -0.19, 0]} material={assets.ironMat}>
            <cylinderGeometry args={[0.18, 0.12, 0.06, 6]} />
          </mesh>
          {/* Warm overhead amber illumination */}
          <pointLight
            ref={lanternLightRef}
            position={[0, -0.18, 0]}
            color="#ffc266"
            intensity={3.4}
            distance={10.5}
            decay={1.4}
          />
        </group>
      </group>
    </group>
  );
};
