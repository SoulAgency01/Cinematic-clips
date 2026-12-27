import type {} from '@react-three/fiber';
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {
  makeOrionLunchboxTexture,
  makeOrionPosterTexture,
} from '../shared/proceduralTextures';
import {dkdMulberry32} from '../timeline';

export interface LucasBedroomInteriorProps {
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

function makeWoodFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(5201);
  ctx.fillStyle = '#8a6342';
  ctx.fillRect(0, 0, 512, 512);

  const planks = 8;
  const ph = 512 / planks;
  for (let r = 0; r < planks; r++) {
    const shade = (rng() - 0.5) * 26;
    ctx.fillStyle = `rgb(${138 + shade},${99 + shade * 0.72},${66 + shade * 0.52})`;
    ctx.fillRect(0, r * ph + 1, 512, ph - 2);
    // Subtle wood grain lines
    ctx.strokeStyle = 'rgba(72, 46, 24, 0.22)';
    ctx.lineWidth = 2;
    for (let g = 0; g < 6; g++) {
      const gy = r * ph + 8 + rng() * (ph - 16);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (rng() - 0.5) * 6, 340, gy + (rng() - 0.5) * 6, 512, gy);
      ctx.stroke();
    }
    // Staggered butt joint
    const jx = ((r * 173 + 90) % 440) + 36;
    ctx.fillStyle = '#5c3c22';
    ctx.fillRect(jx, r * ph, 3, ph);
    ctx.fillRect(0, r * ph, 512, 2.5);
  }
  return finalizeTex(c, 3.0, 2.5);
}

function makeCreamPlasterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(5202);
  ctx.fillStyle = '#f3e7ce';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(255,253,245,0.2)' : 'rgba(210,192,158,0.14)';
    ctx.beginPath();
    ctx.arc(rng() * 512, rng() * 512, 10 + rng() * 34, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 2.0, 1.4);
}

function makeTealQuiltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d8d8a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(214, 245, 240, 0.25)';
  ctx.lineWidth = 4;
  for (let i = -512; i < 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 512, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 512, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f2c94c';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, 472, 472);
  return finalizeTex(c, 1, 1);
}

function makeBraidedRugTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7d5b4';
  ctx.fillRect(0, 0, 512, 512);
  const rings: Array<[number, string]> = [
    [250, '#2e7d78'],
    [220, '#d9b25f'],
    [192, '#efe2c6'],
    [148, '#3d9993'],
    [118, '#e3cb9a'],
    [72, '#d49e48'],
    [38, '#efe2c6'],
  ];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 1, 1);
}

function makeSunbeamTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255, 240, 178, 0.34)');
  grad.addColorStop(0.55, 'rgba(255, 232, 160, 0.14)');
  grad.addColorStop(1, 'rgba(255, 226, 145, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeMorningWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#5ba9ef');
  grad.addColorStop(0.6, '#b7e3ff');
  grad.addColorStop(1, '#fff4cf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  // Soft distant sunlit meadow & cloud puffs
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(140, 150, 54, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(192, 158, 42, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(380, 118, 48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6db359';
  ctx.beginPath();
  ctx.moveTo(0, 415);
  ctx.quadraticCurveTo(150, 355, 310, 405);
  ctx.quadraticCurveTo(420, 365, 512, 395);
  ctx.lineTo(512, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePaperStarGeo(outerR = 0.17, innerR = 0.072): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

const HANGING_STARS: Array<{x: number; z: number; len: number; yellow: boolean; phase: number; scale: number}> = [
  {x: -3.1, z: -2.4, len: 0.95, yellow: true, phase: 0.2, scale: 1.0},
  {x: -2.1, z: -1.6, len: 0.72, yellow: false, phase: 1.1, scale: 0.88},
  {x: -1.2, z: -2.6, len: 1.08, yellow: true, phase: 2.0, scale: 1.12},
  {x: -0.3, z: -1.4, len: 0.82, yellow: false, phase: 2.9, scale: 0.92},
  {x: 0.65, z: -2.35, len: 0.68, yellow: true, phase: 0.8, scale: 1.05},
  {x: 1.55, z: -1.55, len: 0.98, yellow: false, phase: 1.9, scale: 0.96},
  {x: 2.4, z: -2.25, len: 0.76, yellow: true, phase: 3.1, scale: 0.85},
  {x: -2.65, z: -0.7, len: 0.86, yellow: false, phase: 0.5, scale: 0.9},
  {x: -0.75, z: -0.6, len: 0.65, yellow: true, phase: 2.4, scale: 0.82},
  {x: 1.05, z: -0.5, len: 0.92, yellow: true, phase: 1.5, scale: 1.0},
  {x: 2.25, z: -0.8, len: 0.78, yellow: false, phase: 0.9, scale: 0.92},
  {x: 0.05, z: -2.9, len: 1.15, yellow: false, phase: 2.6, scale: 0.86},
];

export const LucasBedroomInterior: React.FC<LucasBedroomInteriorProps> = ({
  visible,
  tSec,
}) => {
  const starRefs = useRef<Array<THREE.Group | null>>([]);
  const leftCurtainRef = useRef<THREE.Mesh>(null);
  const rightCurtainRef = useRef<THREE.Mesh>(null);

  const assets = useMemo(() => {
    const floorTex = makeWoodFloorTexture();
    const plasterTex = makeCreamPlasterTexture();
    const quiltTex = makeTealQuiltTexture();
    const rugTex = makeBraidedRugTexture();
    const sunbeamTex = makeSunbeamTexture();
    const windowSkyTex = makeMorningWindowTexture();
    const orionPosterTex = makeOrionPosterTexture();
    const orionLunchboxTex = makeOrionLunchboxTexture();

    const starGeo = makePaperStarGeo(0.16, 0.068);
    const stringGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 5);

    const floorMat = new THREE.MeshStandardMaterial({map: floorTex, roughness: 0.76});
    const wallMat = new THREE.MeshStandardMaterial({map: plasterTex, roughness: 0.9});
    const timberMat = new THREE.MeshStandardMaterial({color: '#613f25', roughness: 0.82});
    const oakLightMat = new THREE.MeshStandardMaterial({color: '#9c6e44', roughness: 0.76});
    const quiltMat = new THREE.MeshStandardMaterial({map: quiltTex, roughness: 0.86});
    const sheetMat = new THREE.MeshStandardMaterial({color: '#f8f3e8', roughness: 0.88});
    const throwGoldMat = new THREE.MeshStandardMaterial({color: '#e6b84c', roughness: 0.84});
    const rugMat = new THREE.MeshStandardMaterial({map: rugTex, roughness: 0.92});
    const orionPosterMat = new THREE.MeshStandardMaterial({
      map: orionPosterTex,
      roughness: 0.58,
      emissive: '#385c34',
      emissiveIntensity: 0.14,
    });
    const lunchboxFrontMat = new THREE.MeshStandardMaterial({
      map: orionLunchboxTex,
      metalness: 0.42,
      roughness: 0.34,
    });
    const lunchboxBodyMat = new THREE.MeshStandardMaterial({
      color: '#257c4b',
      metalness: 0.48,
      roughness: 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#f0c850',
      metalness: 0.78,
      roughness: 0.28,
    });
    const windowGlassMat = new THREE.MeshBasicMaterial({map: windowSkyTex});
    const sunbeamMat = new THREE.MeshBasicMaterial({
      map: sunbeamTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: '#fff8ea',
      roughness: 0.9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const yellowStarMat = new THREE.MeshStandardMaterial({
      color: '#ffd84d',
      emissive: '#ffbe2b',
      emissiveIntensity: 0.42,
      roughness: 0.55,
    });
    const blueStarMat = new THREE.MeshStandardMaterial({
      color: '#5ca9ec',
      emissive: '#2f7fd1',
      emissiveIntensity: 0.36,
      roughness: 0.55,
    });
    const stringMat = new THREE.MeshBasicMaterial({color: '#e8dec8'});
    const blockRedMat = new THREE.MeshStandardMaterial({color: '#d94438', roughness: 0.65});
    const blockBlueMat = new THREE.MeshStandardMaterial({color: '#2f71cf', roughness: 0.65});
    const blockYellowMat = new THREE.MeshStandardMaterial({color: '#f2c844', roughness: 0.65});
    const blockGreenMat = new THREE.MeshStandardMaterial({color: '#3c9c5c', roughness: 0.65});
    const hallwayMat = new THREE.MeshStandardMaterial({color: '#3b281c', roughness: 0.95});

    return {
      floorTex,
      plasterTex,
      quiltTex,
      rugTex,
      sunbeamTex,
      windowSkyTex,
      orionPosterTex,
      orionLunchboxTex,
      starGeo,
      stringGeo,
      floorMat,
      wallMat,
      timberMat,
      oakLightMat,
      quiltMat,
      sheetMat,
      throwGoldMat,
      rugMat,
      orionPosterMat,
      lunchboxFrontMat,
      lunchboxBodyMat,
      brassMat,
      windowGlassMat,
      sunbeamMat,
      curtainMat,
      yellowStarMat,
      blueStarMat,
      stringMat,
      blockRedMat,
      blockBlueMat,
      blockYellowMat,
      blockGreenMat,
      hallwayMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.floorTex.dispose();
      assets.plasterTex.dispose();
      assets.quiltTex.dispose();
      assets.rugTex.dispose();
      assets.sunbeamTex.dispose();
      assets.windowSkyTex.dispose();
      assets.orionPosterTex.dispose();
      assets.orionLunchboxTex.dispose();
      assets.starGeo.dispose();
      assets.stringGeo.dispose();
      assets.floorMat.dispose();
      assets.wallMat.dispose();
      assets.timberMat.dispose();
      assets.oakLightMat.dispose();
      assets.quiltMat.dispose();
      assets.sheetMat.dispose();
      assets.throwGoldMat.dispose();
      assets.rugMat.dispose();
      assets.orionPosterMat.dispose();
      assets.lunchboxFrontMat.dispose();
      assets.lunchboxBodyMat.dispose();
      assets.brassMat.dispose();
      assets.windowGlassMat.dispose();
      assets.sunbeamMat.dispose();
      assets.curtainMat.dispose();
      assets.yellowStarMat.dispose();
      assets.blueStarMat.dispose();
      assets.stringMat.dispose();
      assets.blockRedMat.dispose();
      assets.blockBlueMat.dispose();
      assets.blockYellowMat.dispose();
      assets.blockGreenMat.dispose();
      assets.hallwayMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    HANGING_STARS.forEach((st, i) => {
      const grp = starRefs.current[i];
      if (!grp) return;
      grp.rotation.y = tSec * 0.55 + st.phase;
      grp.rotation.z = Math.sin(tSec * 1.15 + st.phase) * 0.08;
    });

    if (leftCurtainRef.current) {
      leftCurtainRef.current.rotation.y = 0.08 + Math.sin(tSec * 1.1) * 0.05;
    }
    if (rightCurtainRef.current) {
      rightCurtainRef.current.rotation.y = -0.08 - Math.sin(tSec * 1.1 + 0.6) * 0.05;
    }
  }, [tSec]);

  return (
    <group visible={visible} name="lucas_bedroom_interior">
      {/* Sunlit Warm Timber Floor (#8a6342) */}
      <mesh
        position={[0, 0, -0.2]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        material={assets.floorMat}
      >
        <planeGeometry args={[9.0, 7.2]} />
      </mesh>

      {/* Braided Round Bedroom Rug */}
      <mesh
        position={[0.15, 0.014, -0.55]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        material={assets.rugMat}
      >
        <circleGeometry args={[1.65, 36]} />
      </mesh>

      {/* Warm Cream Plaster Back Wall + Side Walls + Ceiling Beams */}
      <mesh position={[0, 2.1, -3.6]} receiveShadow material={assets.wallMat}>
        <planeGeometry args={[9.0, 4.2]} />
      </mesh>
      <mesh
        position={[-4.4, 2.1, -0.2]}
        rotation={[0, Math.PI / 2, 0]}
        receiveShadow
        material={assets.wallMat}
      >
        <planeGeometry args={[7.2, 4.2]} />
      </mesh>
      <mesh
        position={[4.4, 2.1, -0.2]}
        rotation={[0, -Math.PI / 2, 0]}
        receiveShadow
        material={assets.wallMat}
      >
        <planeGeometry args={[7.2, 4.2]} />
      </mesh>
      {/* Ceiling */}
      <mesh
        position={[0, 4.2, -0.2]}
        rotation={[Math.PI / 2, 0, 0]}
        material={assets.oakLightMat}
      >
        <planeGeometry args={[9.0, 7.2]} />
      </mesh>

      {/* Timber Baseboards, Chair Rails, Corner Posts & Ceiling Rafters */}
      <mesh position={[0, 0.14, -3.56]} material={assets.timberMat}>
        <boxGeometry args={[8.9, 0.28, 0.08]} />
      </mesh>
      <mesh position={[-4.36, 0.14, -0.2]} material={assets.timberMat}>
        <boxGeometry args={[0.08, 0.28, 7.1]} />
      </mesh>
      <mesh position={[4.36, 0.14, -0.2]} material={assets.timberMat}>
        <boxGeometry args={[0.08, 0.28, 7.1]} />
      </mesh>
      {[-4.3, 4.3].map((cx) => (
        <mesh key={`bc_${cx}`} position={[cx, 2.1, -3.52]} material={assets.timberMat}>
          <boxGeometry args={[0.24, 4.2, 0.24]} />
        </mesh>
      ))}
      {[-2.8, -1.2, 0.4, 2.0].map((rz) => (
        <mesh key={`rafter_${rz}`} position={[0, 4.02, rz]} castShadow material={assets.timberMat}>
          <boxGeometry args={[8.9, 0.22, 0.2]} />
        </mesh>
      ))}

      {/* === NEATLY MADE BED at [-2.0, 0, -2.2] with Teal Quilt === */}
      <group position={[-2.0, 0, -2.2]} name="lucas_bed">
        {/* Headboard & Footboard posts */}
        {[-0.78, 0.78].map((px) => (
          <React.Fragment key={`bp_${px}`}>
            <mesh position={[px, 0.68, -1.1]} castShadow material={assets.timberMat}>
              <boxGeometry args={[0.12, 1.36, 0.12]} />
            </mesh>
            <mesh position={[px, 0.44, 1.1]} castShadow material={assets.timberMat}>
              <boxGeometry args={[0.12, 0.88, 0.12]} />
            </mesh>
          </React.Fragment>
        ))}
        {/* Paneled headboard & footboard */}
        <mesh position={[0, 0.76, -1.1]} castShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.52, 0.82, 0.08]} />
        </mesh>
        <mesh position={[0, 0.48, 1.1]} castShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.52, 0.36, 0.08]} />
        </mesh>
        {/* Bed rails & base deck */}
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow material={assets.timberMat}>
          <boxGeometry args={[1.56, 0.2, 2.18]} />
        </mesh>
        {/* Mattress sheet */}
        <mesh position={[0, 0.46, 0]} castShadow receiveShadow material={assets.sheetMat}>
          <boxGeometry args={[1.48, 0.22, 2.08]} />
        </mesh>
        {/* Teal Quilt */}
        <mesh position={[0, 0.56, 0.24]} castShadow receiveShadow material={assets.quiltMat}>
          <boxGeometry args={[1.54, 0.14, 1.62]} />
        </mesh>
        {/* Folded cream top cuff */}
        <mesh position={[0, 0.62, -0.45]} castShadow material={assets.sheetMat}>
          <boxGeometry args={[1.52, 0.09, 0.26]} />
        </mesh>
        {/* Golden folded throw blanket at foot */}
        <mesh position={[0, 0.64, 0.82]} castShadow material={assets.throwGoldMat}>
          <boxGeometry args={[1.56, 0.08, 0.42]} />
        </mesh>
        {/* Plump cream pillow */}
        <mesh position={[0, 0.68, -0.78]} scale={[1.25, 0.42, 0.78]} castShadow material={assets.sheetMat}>
          <sphereGeometry args={[0.38, 14, 12]} />
        </mesh>
      </group>

      {/* === GIANT GREEN-GOLD SUNBURST "ORION" POSTER RIGHT OVER THE BED === */}
      <group position={[-2.0, 2.48, -3.53]} name="orion_wall_poster">
        {/* Pine outer frame */}
        <mesh position={[0, 0, -0.015]} castShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.64, 2.14, 0.05]} />
        </mesh>
        {/* Poster canvas plane */}
        <mesh position={[0, 0, 0.016]} material={assets.orionPosterMat}>
          <planeGeometry args={[1.5, 2.0]} />
        </mesh>
        {/* Brass corner thumbtacks */}
        {[
          [-0.7, 0.94],
          [0.7, 0.94],
          [-0.7, -0.94],
          [0.7, -0.94],
        ].map(([tx, ty], i) => (
          <mesh key={`tack_${i}`} position={[tx, ty, 0.025]} rotation={[Math.PI / 2, 0, 0]} material={assets.brassMat}>
            <cylinderGeometry args={[0.022, 0.022, 0.016, 10]} />
          </mesh>
        ))}
      </group>

      {/* Bedside Nightstand */}
      <group position={[-3.32, 0, -2.92]} name="bedside_nightstand">
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow material={assets.oakLightMat}>
          <boxGeometry args={[0.64, 0.68, 0.56]} />
        </mesh>
        <mesh position={[0, 0.7, 0]} castShadow material={assets.timberMat}>
          <boxGeometry args={[0.72, 0.06, 0.62]} />
        </mesh>
        {/* Cute tiny bedside lamp */}
        <mesh position={[0, 0.84, 0]} material={assets.brassMat}>
          <cylinderGeometry args={[0.06, 0.1, 0.22, 10]} />
        </mesh>
        <mesh position={[0, 1.04, 0]}>
          <cylinderGeometry args={[0.13, 0.2, 0.24, 14]} />
          <meshStandardMaterial
            color="#ffeec2"
            emissive="#ffcb66"
            emissiveIntensity={0.95}
            roughness={0.65}
          />
        </mesh>
      </group>

      {/* === SUNLIT WINDOW === */}
      <group position={[0.68, 2.34, -3.55]} name="bedroom_sunlit_window">
        <mesh material={assets.windowGlassMat}>
          <planeGeometry args={[1.82, 1.66]} />
        </mesh>
        {/* Timber window frame & cross mullions */}
        <mesh position={[0, 0, 0.03]} material={assets.timberMat}>
          <boxGeometry args={[0.08, 1.68, 0.06]} />
        </mesh>
        <mesh position={[0, 0, 0.03]} material={assets.timberMat}>
          <boxGeometry args={[1.84, 0.08, 0.06]} />
        </mesh>
        <mesh position={[-0.95, 0, 0.04]} material={assets.timberMat}>
          <boxGeometry args={[0.12, 1.82, 0.12]} />
        </mesh>
        <mesh position={[0.95, 0, 0.04]} material={assets.timberMat}>
          <boxGeometry args={[0.12, 1.82, 0.12]} />
        </mesh>
        <mesh position={[0, 0.88, 0.05]} material={assets.timberMat}>
          <boxGeometry args={[2.06, 0.12, 0.14]} />
        </mesh>
        <mesh position={[0, -0.88, 0.09]} castShadow material={assets.timberMat}>
          <boxGeometry args={[2.12, 0.12, 0.22]} />
        </mesh>
        {/* Curtain rod + sheer fluttering curtains */}
        <mesh position={[0, 1.06, 0.18]} rotation={[0, 0, Math.PI / 2]} material={assets.oakLightMat}>
          <cylinderGeometry args={[0.025, 0.025, 2.48, 8]} />
        </mesh>
        <mesh
          ref={leftCurtainRef}
          position={[-0.92, -0.02, 0.2]}
          material={assets.curtainMat}
        >
          <boxGeometry args={[0.42, 2.08, 0.03]} />
        </mesh>
        <mesh
          ref={rightCurtainRef}
          position={[0.92, -0.02, 0.2]}
          material={assets.curtainMat}
        >
          <boxGeometry args={[0.42, 2.08, 0.03]} />
        </mesh>
      </group>

      {/* Soft Diagonal Morning Sunbeams */}
      <group position={[0.68, 1.55, -2.05]} rotation={[-0.78, 0.22, 0]}>
        <mesh material={assets.sunbeamMat}>
          <planeGeometry args={[1.65, 3.3]} />
        </mesh>
        <mesh rotation={[0, 0.35, 0]} position={[0.2, 0.05, 0.18]} material={assets.sunbeamMat}>
          <planeGeometry args={[1.3, 3.1]} />
        </mesh>
      </group>

      {/* === STUDY DESK with ORION METAL LUNCHBOX & COLORFUL TOY BLOCKS === */}
      <group position={[0.72, 0, -2.86]} name="lucas_desk">
        {/* Desk legs */}
        {[-0.82, 0.82].map((lx) =>
          [-0.32, 0.32].map((lz) => (
            <mesh key={`dl_${lx}_${lz}`} position={[lx, 0.39, lz]} castShadow material={assets.timberMat}>
              <boxGeometry args={[0.09, 0.78, 0.09]} />
            </mesh>
          )),
        )}
        {/* Apron */}
        <mesh position={[0, 0.7, -0.26]} castShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.62, 0.16, 0.06]} />
        </mesh>
        {/* Tabletop */}
        <mesh position={[0, 0.81, 0]} castShadow receiveShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.82, 0.07, 0.78]} />
        </mesh>

        {/* Green-Gold "ORION" Metal Lunchbox */}
        <group position={[-0.36, 1.005, 0.08]} rotation={[0, 0.24, 0]} name="orion_lunchbox">
          <mesh castShadow material={assets.lunchboxBodyMat}>
            <boxGeometry args={[0.48, 0.32, 0.2]} />
          </mesh>
          {/* Crisp Orion Lunchbox Front Art */}
          <mesh position={[0, 0, 0.103]} material={assets.lunchboxFrontMat}>
            <planeGeometry args={[0.46, 0.3]} />
          </mesh>
          {/* Brass lid seam & corner trim */}
          <mesh position={[0, 0.095, 0]} material={assets.brassMat}>
            <boxGeometry args={[0.495, 0.022, 0.215]} />
          </mesh>
          <mesh position={[0, 0.105, 0.108]} material={assets.brassMat}>
            <boxGeometry args={[0.08, 0.048, 0.028]} />
          </mesh>
          {/* Carry handle arch */}
          <mesh position={[0, 0.165, 0]} material={assets.brassMat}>
            <torusGeometry args={[0.078, 0.015, 8, 16, Math.PI]} />
          </mesh>
        </group>

        {/* Colorful Red/Blue/Yellow/Green Toy Blocks */}
        <group position={[0.4, 0.845, 0.06]} name="toy_blocks_desk">
          <mesh position={[-0.18, 0.085, 0]} rotation={[0, 0.18, 0]} castShadow material={assets.blockRedMat}>
            <boxGeometry args={[0.17, 0.17, 0.17]} />
          </mesh>
          <mesh position={[0.02, 0.085, -0.02]} rotation={[0, -0.15, 0]} castShadow material={assets.blockBlueMat}>
            <boxGeometry args={[0.17, 0.17, 0.17]} />
          </mesh>
          <mesh position={[0.21, 0.085, 0.06]} rotation={[0, 0.42, 0]} castShadow material={assets.blockYellowMat}>
            <boxGeometry args={[0.17, 0.17, 0.17]} />
          </mesh>
          <mesh position={[-0.08, 0.25, 0.0]} rotation={[0, 0.35, 0]} castShadow material={assets.blockBlueMat}>
            <boxGeometry args={[0.16, 0.16, 0.16]} />
          </mesh>
          <mesh position={[0.11, 0.25, -0.01]} rotation={[0, -0.28, 0]} castShadow material={assets.blockRedMat}>
            <boxGeometry args={[0.16, 0.16, 0.16]} />
          </mesh>
          <mesh position={[0.02, 0.405, 0]} rotation={[0, 0.5, 0]} castShadow material={assets.blockGreenMat}>
            <boxGeometry args={[0.15, 0.15, 0.15]} />
          </mesh>
        </group>

        {/* Wooden practice sword leaned against desk right edge */}
        <group position={[0.98, 0.48, 0.16]} rotation={[0.06, -0.2, -0.24]}>
          <mesh castShadow material={assets.oakLightMat}>
            <boxGeometry args={[0.065, 0.72, 0.026]} />
          </mesh>
          <mesh position={[0, -0.22, 0]} material={assets.timberMat}>
            <boxGeometry args={[0.24, 0.045, 0.048]} />
          </mesh>
          <mesh position={[0, -0.34, 0]} material={assets.throwGoldMat}>
            <cylinderGeometry args={[0.024, 0.024, 0.2, 8]} />
          </mesh>
        </group>

        {/* Cute desk stool tucked off-center */}
        <group position={[-0.18, 0, 0.62]}>
          <mesh position={[0, 0.46, 0]} castShadow receiveShadow material={assets.oakLightMat}>
            <cylinderGeometry args={[0.24, 0.24, 0.06, 14]} />
          </mesh>
          {[
            [-0.14, -0.14],
            [0.14, -0.14],
            [-0.14, 0.14],
            [0.14, 0.14],
          ].map(([sx, sz], i) => (
            <mesh key={`sl_${i}`} position={[sx, 0.22, sz]} material={assets.timberMat}>
              <boxGeometry args={[0.055, 0.44, 0.055]} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Low Toy Shelf on Left Wall with extra Red/Blue Blocks */}
      <group position={[-4.02, 0, -0.7]} rotation={[0, Math.PI / 2, 0]} name="left_toy_shelf">
        <mesh position={[0, 0.46, 0]} castShadow receiveShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.6, 0.07, 0.56]} />
        </mesh>
        <mesh position={[0, 0.9, 0]} castShadow receiveShadow material={assets.oakLightMat}>
          <boxGeometry args={[1.6, 0.07, 0.56]} />
        </mesh>
        {[-0.72, 0.72].map((sx) => (
          <mesh key={`ls_${sx}`} position={[sx, 0.48, 0]} castShadow material={assets.timberMat}>
            <boxGeometry args={[0.08, 0.96, 0.54]} />
          </mesh>
        ))}
        <mesh position={[-0.36, 1.03, 0.05]} rotation={[0, 0.2, 0]} material={assets.blockRedMat}>
          <boxGeometry args={[0.19, 0.19, 0.19]} />
        </mesh>
        <mesh position={[-0.12, 1.03, -0.02]} rotation={[0, -0.25, 0]} material={assets.blockBlueMat}>
          <boxGeometry args={[0.19, 0.19, 0.19]} />
        </mesh>
        <mesh position={[0.35, 1.055, 0]} material={assets.blockYellowMat}>
          <boxGeometry args={[0.32, 0.24, 0.24]} />
        </mesh>
      </group>

      {/* === WOODEN DOORFRAME ON THE RIGHT EDGE === */}
      <group position={[3.1, 0, -3.52]} name="bedroom_doorframe">
        {/* Warm shadowy hallway backing */}
        <mesh position={[0, 1.24, -0.06]} material={assets.hallwayMat}>
          <planeGeometry args={[1.18, 2.48]} />
        </mesh>
        {/* Left & Right wooden jamb posts */}
        <mesh position={[-0.64, 1.28, 0.03]} castShadow material={assets.timberMat}>
          <boxGeometry args={[0.14, 2.56, 0.2]} />
        </mesh>
        <mesh position={[0.64, 1.28, 0.03]} castShadow material={assets.timberMat}>
          <boxGeometry args={[0.14, 2.56, 0.2]} />
        </mesh>
        {/* Header lintel */}
        <mesh position={[0, 2.58, 0.04]} castShadow material={assets.timberMat}>
          <boxGeometry args={[1.48, 0.18, 0.22]} />
        </mesh>
        {/* Slightly ajar wooden door */}
        <group position={[-0.55, 1.24, 0.05]} rotation={[0, -0.45, 0]}>
          <mesh position={[0.52, 0, 0]} castShadow material={assets.oakLightMat}>
            <boxGeometry args={[1.04, 2.42, 0.07]} />
          </mesh>
          <mesh position={[0.88, -0.06, 0.06]} material={assets.brassMat}>
            <sphereGeometry args={[0.048, 10, 10]} />
          </mesh>
        </group>
      </group>

      {/* === HANGING YELLOW & BLUE PAPER STARS ON STRINGS OVERHEAD === */}
      <group name="hanging_paper_stars">
        {HANGING_STARS.map((st, idx) => (
          <group
            key={`hstar_${idx}`}
            position={[st.x, 4.02, st.z]}
            ref={(el) => {
              starRefs.current[idx] = el;
            }}
          >
            <mesh
              position={[0, -st.len * 0.5, 0]}
              scale={[1, st.len, 1]}
              geometry={assets.stringGeo}
              material={assets.stringMat}
            />
            <mesh
              position={[0, -st.len - 0.1, 0]}
              scale={[st.scale, st.scale, st.scale]}
              geometry={assets.starGeo}
              material={st.yellow ? assets.yellowStarMat : assets.blueStarMat}
            />
          </group>
        ))}
      </group>
    </group>
  );
};
