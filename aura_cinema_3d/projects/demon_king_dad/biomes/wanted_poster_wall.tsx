import type {} from '@react-three/fiber';
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { makeWantedBadManTexture, makeWantedVarrethTexture } from '../shared/proceduralTextures';
import { dkdMulberry32 } from '../timeline';

export interface WantedPosterWallProps {
  visible: boolean;
  tSec: number;
}

function makeSunnyCobbleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(902);

  ctx.fillStyle = '#9c8669';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 10 + (r % 2);
    const colW = 512 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let i = -1; i <= cols; i++) {
      const x = i * colW + offset;
      const base = 178 + Math.floor(rand() * 38);
      const warm = 8 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${base + warm}, ${base - 4}, ${base - 24})`;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, colW - 6, rowH - 6, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 248, 224, 0.22)';
      ctx.fillRect(x + 6, y + 5, colW - 14, 5);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeWarmTimberPlankTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(909);

  ctx.fillStyle = '#5c381f';
  ctx.fillRect(0, 0, 512, 512);

  const plankCount = 12;
  const pH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * pH;
    const r = 138 + Math.floor(rand() * 34);
    const g = 90 + Math.floor(rand() * 24);
    const b = 50 + Math.floor(rand() * 16);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, y + 2, 512, pH - 4);

    // Grain streaks
    for (let s = 0; s < 10; s++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(84, 46, 20, 0.26)' : 'rgba(224, 174, 114, 0.16)';
      ctx.lineWidth = 1.5 + rand() * 1.5;
      const gy = y + 4 + rand() * (pH - 8);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (rand() - 0.5) * 6, 340, gy + (rand() - 0.5) * 6, 512, gy);
      ctx.stroke();
    }

    // Iron nails at seams
    for (const nx of [26, 256, 486]) {
      ctx.fillStyle = '#362c28';
      ctx.beginPath();
      ctx.arc(nx, y + pH * 0.35, 3, 0, Math.PI * 2);
      ctx.arc(nx, y + pH * 0.7, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.6);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeMinorFlyerTexture(seed: number, header: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(seed);
  ctx.fillStyle = seed % 2 === 0 ? '#f0e3c4' : '#e8d7b0';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#6c4d2f';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 232, 296);
  ctx.fillStyle = accent;
  ctx.font = 'bold 28px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(header, 128, 60);
  ctx.fillStyle = '#5a432d';
  for (let i = 0; i < 6; i++) {
    const w = 120 + rand() * 68;
    ctx.fillRect(128 - w / 2, 98 + i * 28, w, 9);
  }
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(128, 276, 16, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const BACK_BUILDINGS = [
  { pos: [-7.2, 0, -9.2] as [number, number, number], w: 4.8, h: 6.4, d: 3.8, wall: '#f2dfb9', roof: '#c8583c' },
  { pos: [-2.2, 0, -10.8] as [number, number, number], w: 5.0, h: 7.4, d: 4.0, wall: '#e5edf2', roof: '#4e6f8c' },
  { pos: [3.2, 0, -10.4] as [number, number, number], w: 4.6, h: 6.8, d: 3.8, wall: '#f4d9be', roof: '#b84c35' },
  { pos: [8.0, 0, -8.8] as [number, number, number], w: 4.6, h: 6.2, d: 3.6, wall: '#e6edd2', roof: '#4d7c5f' },
];

const CLOUDS = [
  { baseX: -12, y: 12.2, z: -26, s: 1.5, speed: 0.25 },
  { baseX: -2, y: 14.5, z: -29, s: 1.9, speed: 0.18 },
  { baseX: 9, y: 11.4, z: -25, s: 1.4, speed: 0.22 },
  { baseX: 16, y: 13.8, z: -28, s: 1.25, speed: 0.15 },
];

export const WantedPosterWall: React.FC<WantedPosterWallProps> = ({ visible, tSec }) => {
  const cobbleTex = useMemo(() => makeSunnyCobbleTexture(), []);
  const timberTex = useMemo(() => makeWarmTimberPlankTexture(), []);
  const varrethTex = useMemo(() => makeWantedVarrethTexture(), []);
  const badManTex = useMemo(() => makeWantedBadManTexture(), []);
  const minorTexA = useMemo(() => makeMinorFlyerTexture(44, 'NOTICE', '#8a3228'), []);
  const minorTexB = useMemo(() => makeMinorFlyerTexture(45, 'LOST CAT', '#2e5d7a'), []);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color('#2d7ce6') },
          uMid: { value: new THREE.Color('#6dbdff') },
          uHorizon: { value: new THREE.Color('#dcf3ff') },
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
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.35, h));
            col = mix(col, uTop, smoothstep(0.32, 0.88, h));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [],
  );

  const gableRoofGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.56, 0);
    shape.lineTo(0, 1.0);
    shape.lineTo(0.56, 0);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    g.translate(0, 0, -0.5);
    g.rotateY(Math.PI / 2);
    return g;
  }, []);

  const pollen = useMemo(() => {
    const rand = dkdMulberry32(955);
    return Array.from({ length: 18 }, (_, i) => ({
      x: -4.8 + rand() * 9.6,
      y: 0.7 + rand() * 3.4,
      z: -1.6 + rand() * 3.8,
      phase: rand() * Math.PI * 2,
      idx: i,
    }));
  }, []);

  useEffect(() => {
    return () => {
      cobbleTex.dispose();
      timberTex.dispose();
      varrethTex.dispose();
      badManTex.dispose();
      minorTexA.dispose();
      minorTexB.dispose();
      skyMat.dispose();
      gableRoofGeo.dispose();
    };
  }, [cobbleTex, timberTex, varrethTex, badManTex, minorTexA, minorTexB, skyMat, gableRoofGeo]);

  return (
    <group visible={visible}>
      {/* Sunlit blue sky dome */}
      <mesh material={skyMat}>
        <sphereGeometry args={[48, 24, 16]} />
      </mesh>

      {/* Warm golden sun disc high right */}
      <group position={[14, 18.5, -29]}>
        <mesh>
          <sphereGeometry args={[2.1, 18, 14]} />
          <meshBasicMaterial color="#fff9d6" />
        </mesh>
        <mesh>
          <sphereGeometry args={[4.4, 16, 12]} />
          <meshBasicMaterial color="#ffe899" transparent opacity={0.22} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>

      {/* Fluffy drifting low-poly clouds behind rooftops */}
      {CLOUDS.map((cl, i) => {
        const cx = ((cl.baseX + tSec * cl.speed + 24) % 48) - 24;
        return (
          <group key={i} position={[cx, cl.y, cl.z]} scale={[cl.s, cl.s * 0.72, cl.s * 0.8]}>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[1.3, 12, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh position={[-1.1, -0.25, 0.1]}>
              <sphereGeometry args={[0.95, 10, 8]} />
              <meshBasicMaterial color="#f2f9ff" />
            </mesh>
            <mesh position={[1.15, -0.22, -0.05]}>
              <sphereGeometry args={[1.05, 10, 8]} />
              <meshBasicMaterial color="#f7fbff" />
            </mesh>
          </group>
        );
      })}

      {/* Bright sunny cobblestone street */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[44, 44]} />
        <meshStandardMaterial map={cobbleTex} roughness={0.86} />
      </mesh>
      {/* Stone curb directly along front base of poster wall */}
      <mesh position={[0, 0.12, -2.06]} receiveShadow>
        <boxGeometry args={[15.6, 0.24, 0.56]} />
        <meshStandardMaterial color="#b9aa92" roughness={0.92} />
      </mesh>

      {/* Warm timber plank wall prominently centered at z = -2.2 */}
      <group position={[0, 0, -2.2]}>
        {/* Stone wall skirt */}
        <mesh position={[0, 0.34, -0.28]} castShadow receiveShadow>
          <boxGeometry args={[15.2, 0.68, 0.56]} />
          <meshStandardMaterial color="#a69882" roughness={0.95} />
        </mesh>
        {/* Main warm timber plank board facing +Z at z = -2.2 */}
        <mesh position={[0, 2.38, -0.26]} castShadow receiveShadow>
          <boxGeometry args={[15.0, 3.85, 0.52]} />
          <meshStandardMaterial map={timberTex} roughness={0.82} />
        </mesh>

        {/* Heavy dark oak framing beams & posts flanking the hero posters */}
        {[-5.6, -2.25, 2.15, 5.6].map((px) => (
          <mesh key={px} position={[px, 2.28, -0.02]} castShadow>
            <boxGeometry args={[0.26, 4.35, 0.24]} />
            <meshStandardMaterial color="#59361e" roughness={0.88} />
          </mesh>
        ))}
        {[0.68, 4.18].map((py) => (
          <mesh key={py} position={[0, py, 0.0]} castShadow>
            <boxGeometry args={[15.4, 0.24, 0.28]} />
            <meshStandardMaterial color="#59361e" roughness={0.88} />
          </mesh>
        ))}

        {/* Overhanging sunlit terracotta awning roof */}
        <mesh position={[0, 4.58, 0.25]} rotation={[0.38, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[15.8, 0.22, 1.55]} />
          <meshStandardMaterial color="#c95b3c" roughness={0.78} />
        </mesh>
        {[-5.6, -2.25, 2.15, 5.6].map((bx) => (
          <mesh key={bx} position={[bx, 3.92, 0.34]} rotation={[-0.78, 0, 0]}>
            <boxGeometry args={[0.16, 0.92, 0.16]} />
            <meshStandardMaterial color="#4e2e18" roughness={0.9} />
          </mesh>
        ))}

        {/* HERO POSTER 1: HUGE "WANTED — VARRETH — 1,000,000,000 GOLD" */}
        <group position={[-0.78, 2.38, 0.075]} rotation={[0, 0, -0.025]}>
          {/* Dark wood backing frame */}
          <mesh position={[0, 0, -0.025]} castShadow>
            <boxGeometry args={[2.12, 2.76, 0.04]} />
            <meshStandardMaterial color="#432815" roughness={0.85} />
          </mesh>
          <mesh>
            <planeGeometry args={[1.95, 2.59]} />
            <meshStandardMaterial
              map={varrethTex}
              emissiveMap={varrethTex}
              emissive="#ffffff"
              emissiveIntensity={0.28}
              roughness={0.88}
            />
          </mesh>
          {/* Brass corner nails / tacks */}
          {[
            [-0.86, 1.18],
            [0.86, 1.18],
            [-0.86, -1.18],
            [0.86, -1.18],
          ].map(([nx, ny], ni) => (
            <mesh key={ni} position={[nx, ny, 0.015]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 0.03, 10]} />
              <meshStandardMaterial color="#d9aa3e" metalness={0.78} roughness={0.32} />
            </mesh>
          ))}
        </group>

        {/* HERO POSTER 2: Crude hilarious stick-face "BAD MAN — 40 goats" */}
        <group position={[1.15, 2.08, 0.09]} rotation={[0, 0, 0.065]}>
          <mesh position={[0, 0, -0.02]} castShadow>
            <boxGeometry args={[1.3, 1.69, 0.032]} />
            <meshStandardMaterial color="#6e4b28" roughness={0.9} />
          </mesh>
          <mesh>
            <planeGeometry args={[1.18, 1.57]} />
            <meshStandardMaterial
              map={badManTex}
              emissiveMap={badManTex}
              emissive="#ffffff"
              emissiveIntensity={0.28}
              roughness={0.9}
            />
          </mesh>
          {[-0.48, 0.48].map((nx, ni) => (
            <mesh key={ni} position={[nx, 0.7, 0.018]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 0.032, 8]} />
              <meshStandardMaterial color="#3c3a40" metalness={0.7} roughness={0.45} />
            </mesh>
          ))}
        </group>

        {/* Secondary minor flyers tucked on outer board wings */}
        <group position={[-3.35, 2.62, 0.065]} rotation={[0, 0, 0.05]}>
          <mesh>
            <planeGeometry args={[0.78, 0.98]} />
            <meshStandardMaterial map={minorTexA} roughness={0.92} />
          </mesh>
        </group>
        <group position={[-4.45, 2.15, 0.068]} rotation={[0, 0, -0.07]}>
          <mesh>
            <planeGeometry args={[0.72, 0.92]} />
            <meshStandardMaterial map={minorTexB} roughness={0.92} />
          </mesh>
        </group>
        <group position={[3.25, 2.55, 0.066]} rotation={[0, 0, -0.045]}>
          <mesh>
            <planeGeometry args={[0.76, 0.96]} />
            <meshStandardMaterial map={minorTexB} roughness={0.92} />
          </mesh>
        </group>
        <group position={[4.38, 2.02, 0.068]} rotation={[0, 0, 0.06]}>
          <mesh>
            <planeGeometry args={[0.78, 0.98]} />
            <meshStandardMaterial map={minorTexA} roughness={0.92} />
          </mesh>
        </group>

        {/* Flower planter box & leaning barrel props at far wall wings */}
        {[-3.9, 3.85].map((fx, fi) => (
          <group key={fi} position={[fx, 0.42, 0.56]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[1.35, 0.42, 0.46]} />
              <meshStandardMaterial color="#7b4e2b" roughness={0.88} />
            </mesh>
            {[-0.4, -0.1, 0.2, 0.46].map((bl, bi) => (
              <mesh key={bi} position={[bl, 0.34, 0]}>
                <dodecahedronGeometry args={[0.17, 0]} />
                <meshStandardMaterial color={bi % 2 === 0 ? '#e35555' : '#f2c744'} roughness={0.8} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Wooden barrel + spare spoked wheel on outer left */}
        <group position={[-6.0, 0, 0.75]}>
          <mesh position={[0, 0.46, 0]} castShadow>
            <cylinderGeometry args={[0.35, 0.31, 0.92, 10]} />
            <meshStandardMaterial color="#7d5232" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <cylinderGeometry args={[0.355, 0.355, 0.06, 10]} />
            <meshStandardMaterial color="#3b3a3e" metalness={0.65} roughness={0.5} />
          </mesh>
          <mesh position={[0.45, 0.58, -0.45]} rotation={[0.12, 0.35, 0]} castShadow>
            <torusGeometry args={[0.56, 0.06, 8, 18]} />
            <meshStandardMaterial color="#6e4426" roughness={0.88} />
          </mesh>
        </group>
      </group>

      {/* Colorful sunlit medieval rooftops rising behind the poster wall */}
      {BACK_BUILDINGS.map((b, i) => (
        <group key={i} position={b.pos}>
          <mesh position={[0, b.h / 2, 0]} receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial color={b.wall} roughness={0.86} />
          </mesh>
          <mesh geometry={gableRoofGeo} position={[0, b.h, 0]} scale={[b.w + 0.5, 2.5, b.d + 0.6]}>
            <meshStandardMaterial color={b.roof} roughness={0.76} />
          </mesh>
          {/* Sunny upstairs window */}
          <mesh position={[0, b.h * 0.76, b.d / 2 + 0.05]}>
            <planeGeometry args={[1.05, 1.25]} />
            <meshStandardMaterial color="#7cb0d9" roughness={0.25} metalness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Festive daytime pennant bunting high behind the wall */}
      <group position={[0, 5.85, -3.5]} rotation={[0.05 * Math.sin(tSec * 1.9), 0, 0]}>
        {Array.from({ length: 12 }).map((_, pi) => {
          const u = (pi / 11) * 2 - 1;
          const x = u * 6.4;
          const sag = -(1 - u * u) * 0.55;
          const color = pi % 3 === 0 ? '#e05a47' : pi % 3 === 1 ? '#f2c144' : '#4091c9';
          return (
            <mesh key={pi} position={[x, sag, 0]} rotation={[0.08 * Math.sin(tSec * 2.8 + pi), 0, Math.PI]}>
              <coneGeometry args={[0.25, 0.54, 3]} />
              <meshStandardMaterial color={color} roughness={0.78} />
            </mesh>
          );
        })}
      </group>

      {/* Gentle sunlit pollen motes drifting in the foreground */}
      {pollen.map((p) => {
        const y = p.y + Math.sin(tSec * 1.1 + p.phase) * 0.18;
        const x = p.x + Math.cos(tSec * 0.75 + p.phase) * 0.22;
        return (
          <mesh key={p.idx} position={[x, y, p.z]}>
            <sphereGeometry args={[0.032, 6, 6]} />
            <meshBasicMaterial color="#fff8cc" transparent opacity={0.65} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};
