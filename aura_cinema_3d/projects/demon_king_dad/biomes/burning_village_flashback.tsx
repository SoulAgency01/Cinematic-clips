import type {} from '@react-three/fiber';
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { dkdMulberry32 } from '../timeline';

export interface BurningVillageFlashbackProps {
  visible: boolean;
  tSec: number;
}

interface RuinFrameSpec {
  pos: [number, number, number];
  rotY: number;
  width: number;
  height: number;
  hasChimney?: boolean;
  leanZ: number;
  seed: number;
}

interface FlameClusterSpec {
  pos: [number, number, number];
  scale: number;
  phase: number;
}

function makeCharredGroundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(313);

  ctx.fillStyle = '#1a1424';
  ctx.fillRect(0, 0, 512, 512);

  // Soot & violet-ash blotches
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 14 + rand() * 52;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tone = rand() > 0.45 ? 'rgba(42, 31, 56, 0.36)' : 'rgba(14, 10, 20, 0.44)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(26, 20, 36, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle glowing ember cracks
  ctx.strokeStyle = 'rgba(255, 88, 28, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    let x = rand() * 512;
    let y = rand() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rand() - 0.5) * 44;
      y += (rand() - 0.5) * 44;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const RUIN_FRAMES: RuinFrameSpec[] = [
  { pos: [-5.4, 0, -3.4], rotY: 0.72, width: 3.4, height: 3.6, hasChimney: true, leanZ: 0.09, seed: 1 },
  { pos: [5.4, 0, -3.6], rotY: -0.68, width: 3.2, height: 3.3, leanZ: -0.11, seed: 2 },
  { pos: [-6.6, 0, -8.2], rotY: 0.38, width: 4.0, height: 4.4, hasChimney: true, leanZ: -0.07, seed: 3 },
  { pos: [6.4, 0, -8.0], rotY: -0.44, width: 3.9, height: 4.2, hasChimney: true, leanZ: 0.1, seed: 4 },
  { pos: [-2.6, 0, -10.8], rotY: 0.18, width: 3.6, height: 4.6, leanZ: 0.08, seed: 5 },
  { pos: [2.8, 0, -11.4], rotY: -0.22, width: 3.8, height: 4.0, hasChimney: true, leanZ: -0.09, seed: 6 },
  { pos: [0.0, 0, -14.2], rotY: 0.05, width: 4.8, height: 5.0, leanZ: 0.05, seed: 7 },
];

const FLAME_CLUSTERS: FlameClusterSpec[] = [
  { pos: [-5.1, 1.3, -3.1], scale: 1.4, phase: 0.3 },
  { pos: [-4.4, 0.25, -2.5], scale: 0.9, phase: 1.8 },
  { pos: [5.0, 1.1, -3.3], scale: 1.35, phase: 2.7 },
  { pos: [4.2, 0.25, -2.4], scale: 0.85, phase: 4.1 },
  { pos: [-6.4, 2.2, -7.9], scale: 1.8, phase: 0.9 },
  { pos: [6.1, 2.0, -7.8], scale: 1.75, phase: 3.4 },
  { pos: [-2.9, 1.7, -10.5], scale: 1.6, phase: 2.1 },
  { pos: [-1.8, 0.4, -9.2], scale: 1.15, phase: 5.0 },
  { pos: [2.6, 1.4, -11.1], scale: 1.65, phase: 1.2 },
  { pos: [0.2, 2.1, -13.8], scale: 2.1, phase: 3.9 },
  { pos: [-3.1, 0.2, -4.8], scale: 0.78, phase: 4.7 },
  { pos: [3.0, 0.2, -4.9], scale: 0.82, phase: 0.6 },
];

export const BurningVillageFlashback: React.FC<BurningVillageFlashbackProps> = ({ visible, tSec }) => {
  const groundTex = useMemo(() => makeCharredGroundTexture(), []);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color('#0c0917') },
          uMid: { value: new THREE.Color('#2c1324') },
          uHorizon: { value: new THREE.Color('#7a261c') },
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTop;
          uniform vec3 uMid;
          uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.30, h));
            col = mix(col, uTop, smoothstep(0.28, 0.82, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [],
  );

  const embers = useMemo(() => {
    const rand = dkdMulberry32(303);
    return Array.from({ length: 56 }, (_, i) => ({
      x: (rand() - 0.5) * 16,
      z: -13 + rand() * 14,
      speed: 0.14 + rand() * 0.2,
      phase: rand(),
      driftX: 0.5 + rand() * 1.4,
      scale: 0.035 + rand() * 0.045,
      color: rand() > 0.35 ? '#ff7b24' : '#ffd15c',
      idx: i,
    }));
  }, []);

  const smokePuffs = useMemo(() => {
    const rand = dkdMulberry32(355);
    return Array.from({ length: 20 }, (_, i) => ({
      x: (rand() - 0.5) * 14,
      z: -4.2 - rand() * 10,
      speed: 0.06 + rand() * 0.06,
      phase: rand(),
      baseR: 0.85 + rand() * 0.75,
      idx: i,
    }));
  }, []);

  const rubble = useMemo(() => {
    const rand = dkdMulberry32(377);
    return Array.from({ length: 28 }, (_, i) => {
      let x = (rand() - 0.5) * 15;
      let z = -11 + rand() * 14;
      // Keep the cart hiding shelter at [0, 0, -1.2] clear
      if (Math.hypot(x, z + 1.2) < 2.2) {
        x += x >= 0 ? 2.4 : -2.4;
      }
      return {
        x,
        z,
        sx: 0.25 + rand() * 0.55,
        sy: 0.12 + rand() * 0.22,
        sz: 0.22 + rand() * 0.45,
        ry: rand() * Math.PI,
        isEmber: rand() > 0.82,
        idx: i,
      };
    });
  }, []);

  const emberGeo = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);
  const smokeGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const rubbleGeo = useMemo(() => new THREE.DodecahedronGeometry(0.6, 0), []);

  useEffect(() => {
    return () => {
      groundTex.dispose();
      skyMat.dispose();
      emberGeo.dispose();
      smokeGeo.dispose();
      rubbleGeo.dispose();
    };
  }, [groundTex, skyMat, emberGeo, smokeGeo, rubbleGeo]);

  const firePulseL = 3.2 + 0.7 * Math.sin(tSec * 8.4) + 0.35 * Math.cos(tSec * 16.3);
  const firePulseR = 3.0 + 0.6 * Math.cos(tSec * 9.1 + 1.1) + 0.3 * Math.sin(tSec * 14.9);

  return (
    <group visible={visible}>
      {/* Smoky indigo-crimson flashback sky dome */}
      <mesh material={skyMat}>
        <sphereGeometry args={[46, 24, 16]} />
      </mesh>

      {/* Dark indigo charred ruins ground (#1a1424) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -3]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial map={groundTex} color="#282034" roughness={0.96} />
      </mesh>

      {/* Subtle warm flickering firelight illuminating the ruined flanks & cart shelter */}
      <pointLight position={[-3.9, 1.9, -2.5]} color="#ff6a1e" intensity={visible ? firePulseL : 0} distance={15} decay={2} />
      <pointLight position={[3.9, 1.8, -2.9]} color="#ff5a18" intensity={visible ? firePulseR : 0} distance={15} decay={2} />
      <pointLight position={[0, 0.85, -0.35]} color="#ffaa55" intensity={visible ? 1.15 : 0} distance={5.2} decay={2} />

      {/* CENTERPIECE: Crooked broken wooden cart at [0, 0, -1.2] where Baby Lucas hides */}
      <group position={[0, 0, -1.2]} rotation={[0, 0.16, 0]}>
        {/* Intact left spoked wooden wheel propping up the left side */}
        <group position={[-1.08, 0.56, 0]} rotation={[0, 0, 0.08]}>
          <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[0.56, 0.065, 8, 18]} />
            <meshStandardMaterial color="#3b261b" roughness={0.92} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 0.14, 10]} />
            <meshStandardMaterial color="#2a1b14" roughness={0.9} />
          </mesh>
          {[0, 1, 2, 3].map((si) => (
            <mesh key={si} rotation={[si * (Math.PI / 4), 0, 0]}>
              <boxGeometry args={[0.06, 1.06, 0.06]} />
              <meshStandardMaterial color="#422b1e" roughness={0.92} />
            </mesh>
          ))}
        </group>

        {/* Crooked snapped wooden axle running under the tilted cart */}
        <mesh position={[-0.08, 0.36, 0]} rotation={[0, 0, -0.26]} castShadow>
          <boxGeometry args={[2.15, 0.13, 0.14]} />
          <meshStandardMaterial color="#2e1e16" roughness={0.95} />
        </mesh>

        {/* Tilted planked cart bed creating sheltered cave underneath at [0, 0..0.48, -1.2] */}
        <group position={[-0.06, 0.62, 0]} rotation={[0.06, 0, -0.27]}>
          {[-0.54, -0.27, 0, 0.27, 0.54].map((pz, i) => (
            <mesh key={i} position={[i === 4 ? -0.18 : 0, 0, pz]} castShadow receiveShadow>
              <boxGeometry args={[i === 4 ? 1.65 : 2.02, 0.09, 0.23]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#422a1e' : '#352118'} roughness={0.93} />
            </mesh>
          ))}
          {/* Back slatted side-rail */}
          <mesh position={[0, 0.38, -0.68]} castShadow>
            <boxGeometry args={[2.0, 0.1, 0.08]} />
            <meshStandardMaterial color="#3c251a" roughness={0.93} />
          </mesh>
          {[-0.78, -0.26, 0.26, 0.78].map((px, i) => (
            <mesh key={i} position={[px, 0.22, -0.68]} rotation={[0, 0, i === 3 ? -0.35 : 0.05]}>
              <boxGeometry args={[0.09, i === 3 ? 0.42 : 0.5, 0.08]} />
              <meshStandardMaterial color="#2d1c14" roughness={0.94} />
            </mesh>
          ))}
          {/* Broken pull-shafts sticking forward/sideways crookedly */}
          <mesh position={[-1.32, 0.04, 0.42]} rotation={[0.1, -0.18, 0.12]}>
            <boxGeometry args={[1.15, 0.09, 0.09]} />
            <meshStandardMaterial color="#3c251a" roughness={0.94} />
          </mesh>
          <mesh position={[-1.18, -0.02, -0.44]} rotation={[-0.08, 0.12, 0.24]}>
            <boxGeometry args={[0.82, 0.09, 0.09]} />
            <meshStandardMaterial color="#291a13" roughness={0.95} />
          </mesh>
        </group>

        {/* Fallen broken wheel lying crooked to the right */}
        <group position={[1.28, 0.09, 0.34]} rotation={[Math.PI / 2 - 0.16, 0.2, 0.42]}>
          <mesh castShadow>
            <torusGeometry args={[0.52, 0.06, 8, 16, Math.PI * 1.55]} />
            <meshStandardMaterial color="#352218" roughness={0.94} />
          </mesh>
          {[0, 1.1, 2.2].map((ang, si) => (
            <mesh key={si} rotation={[0, 0, ang]}>
              <boxGeometry args={[0.055, 0.96, 0.055]} />
              <meshStandardMaterial color="#2c1b13" roughness={0.94} />
            </mesh>
          ))}
        </group>

        {/* Broken splintered plank leaning right */}
        <mesh position={[0.92, 0.26, -0.35]} rotation={[0.18, -0.22, -0.58]} castShadow>
          <boxGeometry args={[0.95, 0.075, 0.22]} />
          <meshStandardMaterial color="#3a251a" roughness={0.94} />
        </mesh>
      </group>

      {/* Splintered blackened timber house frames ringing the burned village */}
      {RUIN_FRAMES.map((rf, idx) => (
        <group key={idx} position={rf.pos} rotation={[0, rf.rotY, 0]}>
          {/* Four corner charred posts */}
          {[
            [-rf.width / 2, 0],
            [rf.width / 2, 0],
            [-rf.width / 2, -1.6],
            [rf.width / 2, -1.6],
          ].map(([px, pz], pi) => (
            <mesh
              key={pi}
              position={[px, (rf.height * (pi === 1 ? 0.72 : 1)) / 2, pz]}
              rotation={[pi % 2 === 0 ? 0.05 : -0.06, 0, rf.leanZ * (pi < 2 ? 1 : -0.8)]}
              castShadow
            >
              <boxGeometry args={[0.26, rf.height * (pi === 1 ? 0.72 : 1), 0.26]} />
              <meshStandardMaterial color="#17131d" roughness={0.97} />
            </mesh>
          ))}
          {/* Broken jagged crossbar & rafters */}
          <mesh position={[-0.2, rf.height * 0.64, 0]} rotation={[0, 0, -0.14 + rf.leanZ]}>
            <boxGeometry args={[rf.width * 0.92, 0.22, 0.22]} />
            <meshStandardMaterial color="#1d1624" roughness={0.96} />
          </mesh>
          <mesh position={[-rf.width * 0.22, rf.height * 0.92, -0.4]} rotation={[0.1, 0, 0.62]}>
            <boxGeometry args={[rf.width * 0.66, 0.2, 0.2]} />
            <meshStandardMaterial color="#14101a" roughness={0.97} />
          </mesh>
          <mesh position={[rf.width * 0.26, rf.height * 0.78, -0.75]} rotation={[-0.12, 0, -0.52]}>
            <boxGeometry args={[rf.width * 0.52, 0.18, 0.18]} />
            <meshStandardMaterial color="#1a1421" roughness={0.96} />
          </mesh>
          {/* Low scorched stone foundation wall */}
          <mesh position={[0, 0.45, -0.8]}>
            <boxGeometry args={[rf.width + 0.18, 0.9, 1.9]} />
            <meshStandardMaterial color="#251d2e" roughness={0.96} />
          </mesh>
          {/* Standing stone fireplace chimney */}
          {rf.hasChimney && (
            <mesh position={[rf.width * 0.34, (rf.height + 1.8) / 2, -1.55]} castShadow>
              <boxGeometry args={[0.92, rf.height + 1.8, 0.92]} />
              <meshStandardMaterial color="#2b2235" roughness={0.96} />
            </mesh>
          )}
        </group>
      ))}

      {/* Scattered blackened rubble stones & glowing coal bits */}
      {rubble.map((rb) => (
        <mesh
          key={rb.idx}
          geometry={rubbleGeo}
          position={[rb.x, rb.sy * 0.45, rb.z]}
          rotation={[0, rb.ry, 0]}
          scale={[rb.sx, rb.sy, rb.sz]}
        >
          <meshStandardMaterial
            color={rb.isEmber ? '#3a1a14' : '#21192a'}
            emissive={rb.isEmber ? '#ff4e14' : '#000000'}
            emissiveIntensity={rb.isEmber ? 0.95 + 0.35 * Math.sin(tSec * 6 + rb.idx) : 0}
            roughness={0.95}
          />
        </mesh>
      ))}

      {/* Animated crackling orange/red flame cones */}
      {FLAME_CLUSTERS.map((fl, idx) => {
        const w1 = Math.sin(tSec * 9.6 + fl.phase);
        const w2 = Math.cos(tSec * 14.3 + fl.phase * 1.5);
        const sy = fl.scale * (0.9 + 0.25 * w1 + 0.1 * w2);
        const sxz = fl.scale * (0.92 + 0.14 * w2);
        return (
          <group key={idx} position={fl.pos}>
            {/* Outer crimson flame */}
            <mesh
              position={[0.05 * w1, 0.52 * sy, 0.04 * w2]}
              rotation={[0.09 * w2, 0, -0.11 * w1]}
              scale={[sxz * 0.58, sy, sxz * 0.58]}
            >
              <coneGeometry args={[0.56, 1.35, 7]} />
              <meshBasicMaterial color="#d9291a" transparent opacity={0.84} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            {/* Mid bright orange flame */}
            <mesh
              position={[-0.04 * w2, 0.42 * sy, 0.03 * w1]}
              rotation={[0.06 * w1, 0, 0.08 * w2]}
              scale={[sxz * 0.42, sy * 0.82, sxz * 0.42]}
            >
              <coneGeometry args={[0.45, 1.15, 7]} />
              <meshBasicMaterial color="#ff6e1a" transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            {/* Hot yellow-white core */}
            <mesh position={[0, 0.28 * sy, 0]} scale={[sxz * 0.24, sy * 0.55, sxz * 0.24]}>
              <coneGeometry args={[0.32, 0.85, 6]} />
              <meshBasicMaterial color="#ffe06b" transparent opacity={0.96} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {/* Rising glowing orange ember particles */}
      {embers.map((em) => {
        const u = (tSec * em.speed + em.phase) % 1;
        const y = 0.25 + u * 8.4;
        const x = em.x + Math.sin(tSec * 2.2 + em.idx) * 0.55 + u * em.driftX;
        const z = em.z + Math.cos(tSec * 1.7 + em.idx) * 0.35;
        const s = em.scale * (1 - u * 0.55);
        return (
          <mesh key={em.idx} geometry={emberGeo} position={[x, y, z]} scale={[s, s, s]}>
            <meshBasicMaterial
              color={em.color}
              transparent
              opacity={(1 - u * 0.85) * 0.92}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
      })}

      {/* Dark rising smoke puffs */}
      {smokePuffs.map((sp) => {
        const u = (tSec * sp.speed + sp.phase) % 1;
        const y = 1.6 + u * 9.8;
        const x = sp.x + u * 2.4 + Math.sin(tSec * 0.8 + sp.idx) * 0.4;
        const r = sp.baseR * (0.75 + u * 1.35);
        const alpha = Math.sin(u * Math.PI) * 0.46;
        return (
          <mesh key={sp.idx} geometry={smokeGeo} position={[x, y, sp.z]} scale={[r, r * 0.82, r]}>
            <meshBasicMaterial color="#1d1624" transparent opacity={alpha} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};
