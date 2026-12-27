import type {} from '@react-three/fiber';
import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { dkdMulberry32 } from '../timeline';

export interface TownSquareNightProps {
  visible: boolean;
  tSec: number;
}

interface HouseSpec {
  pos: [number, number, number];
  rotY: number;
  width: number;
  depth: number;
  height: number;
  roofHeight: number;
  wallColor: string;
  roofColor: string;
  hasBalcony?: boolean;
  hasChimney?: boolean;
  windowRows: number;
  windowCols: number;
  seed: number;
}

interface TurretSpec {
  pos: [number, number, number];
  radius: number;
  height: number;
  domeColor: string;
  wallColor: string;
  seed: number;
}

interface TorchSpec {
  pos: [number, number, number];
  phase: number;
}

function makeCobblestoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(701);

  ctx.fillStyle = '#181c2e';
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
      const shade = Math.floor(42 + rand() * 28);
      const blueBias = Math.floor(14 + rand() * 16);
      const warmTint = rand() > 0.78 ? 10 : 0;
      ctx.fillStyle = `rgb(${shade + warmTint}, ${shade + 4}, ${shade + blueBias})`;
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, colW - 6, rowH - 6, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 145, 195, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 5, y + 5, colW - 10, rowH - 10);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeStarLayerGeometry(count: number, seed: number, minR: number, maxR: number): THREE.BufferGeometry {
  const rand = dkdMulberry32(seed);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#dbe8ff'),
    new THREE.Color('#fff2d1'),
    new THREE.Color('#b6d4ff'),
    new THREE.Color('#e8d4ff'),
  ];

  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = 0.08 + Math.pow(rand(), 0.72) * (Math.PI * 0.44);
    const r = minR + rand() * (maxR - minR);
    positions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    positions[i * 3 + 1] = Math.sin(phi) * r;
    positions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;

    const c = palette[Math.floor(rand() * palette.length)];
    const bright = 0.65 + rand() * 0.35;
    colors[i * 3] = c.r * bright;
    colors[i * 3 + 1] = c.g * bright;
    colors[i * 3 + 2] = c.b * bright;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const HOUSE_SPECS: HouseSpec[] = [
  // Left corridor wall
  { pos: [-7.2, 0, 3.2], rotY: Math.PI / 2, width: 4.4, depth: 3.4, height: 5.2, roofHeight: 2.3, wallColor: '#363c54', roofColor: '#1d2740', hasBalcony: true, windowRows: 2, windowCols: 2, seed: 11 },
  { pos: [-7.4, 0, -1.6], rotY: Math.PI / 2, width: 4.6, depth: 3.6, height: 6.1, roofHeight: 2.6, wallColor: '#443c54', roofColor: '#29223c', hasChimney: true, windowRows: 2, windowCols: 2, seed: 12 },
  { pos: [-7.2, 0, -6.5], rotY: Math.PI / 2, width: 4.6, depth: 3.5, height: 5.5, roofHeight: 2.4, wallColor: '#324256', roofColor: '#1b2b3e', hasBalcony: true, windowRows: 2, windowCols: 2, seed: 13 },
  // Right corridor wall
  { pos: [7.2, 0, 3.2], rotY: -Math.PI / 2, width: 4.4, depth: 3.4, height: 5.6, roofHeight: 2.5, wallColor: '#3b3c56', roofColor: '#23203b', hasChimney: true, windowRows: 2, windowCols: 2, seed: 21 },
  { pos: [7.4, 0, -1.6], rotY: -Math.PI / 2, width: 4.7, depth: 3.6, height: 5.1, roofHeight: 2.2, wallColor: '#463f52', roofColor: '#2d243b', hasBalcony: true, windowRows: 2, windowCols: 2, seed: 22 },
  { pos: [7.2, 0, -6.5], rotY: -Math.PI / 2, width: 4.5, depth: 3.5, height: 6.2, roofHeight: 2.7, wallColor: '#333f58', roofColor: '#1d2742', hasChimney: true, windowRows: 2, windowCols: 2, seed: 23 },
  // Back town wall framing central castle/guildhall
  { pos: [-5.1, 0, -13.2], rotY: 0.25, width: 4.4, depth: 3.4, height: 5.8, roofHeight: 2.5, wallColor: '#353b54', roofColor: '#202642', windowRows: 2, windowCols: 2, seed: 31 },
  { pos: [5.1, 0, -13.2], rotY: -0.25, width: 4.4, depth: 3.4, height: 5.9, roofHeight: 2.6, wallColor: '#3d3954', roofColor: '#242140', windowRows: 2, windowCols: 2, seed: 32 },
  { pos: [0, 0, -16.8], rotY: 0, width: 7.4, depth: 4.6, height: 7.4, roofHeight: 2.8, wallColor: '#2f3856', roofColor: '#1c2845', hasBalcony: true, windowRows: 2, windowCols: 3, seed: 33 },
];

const TURRET_SPECS: TurretSpec[] = [
  { pos: [-7.4, 0, -10.8], radius: 1.55, height: 7.6, domeColor: '#25436e', wallColor: '#3d455e', seed: 41 },
  { pos: [7.4, 0, -10.8], radius: 1.55, height: 7.9, domeColor: '#2c3d72', wallColor: '#40445c', seed: 42 },
  { pos: [-3.6, 0, -17.0], radius: 1.35, height: 9.2, domeColor: '#244d75', wallColor: '#353f5b', seed: 43 },
  { pos: [3.6, 0, -17.0], radius: 1.35, height: 9.2, domeColor: '#244d75', wallColor: '#353f5b', seed: 44 },
  { pos: [0, 0, -19.2], radius: 1.85, height: 11.4, domeColor: '#2f3f7a', wallColor: '#2e3854', seed: 45 },
];

const TORCH_SPECS: TorchSpec[] = [
  { pos: [-3.85, 0, 2.6], phase: 0.4 },
  { pos: [3.85, 0, 2.6], phase: 1.9 },
  { pos: [-3.85, 0, -1.2], phase: 3.1 },
  { pos: [3.85, 0, -1.2], phase: 4.5 },
  { pos: [-3.85, 0, -5.0], phase: 2.3 },
  { pos: [3.85, 0, -5.0], phase: 5.2 },
  { pos: [-3.85, 0, -8.8], phase: 1.1 },
  { pos: [3.85, 0, -8.8], phase: 3.9 },
];

const BUNTING_Z = [-3.2, -7.4];

export const TownSquareNight: React.FC<TownSquareNightProps> = ({ visible, tSec }) => {
  const cobbleTex = useMemo(() => makeCobblestoneTexture(), []);
  const starsA = useMemo(() => makeStarLayerGeometry(130, 101, 36, 44), []);
  const starsB = useMemo(() => makeStarLayerGeometry(110, 202, 34, 43), []);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color('#06091a') },
          uMid: { value: new THREE.Color('#121a3f') },
          uHorizon: { value: new THREE.Color('#2c2458') },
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
            vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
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

  const spireDomeGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 1.0),
      new THREE.Vector2(0.14, 0.82),
      new THREE.Vector2(0.45, 0.56),
      new THREE.Vector2(0.86, 0.28),
      new THREE.Vector2(1.06, 0.08),
      new THREE.Vector2(1.0, 0.0),
    ];
    return new THREE.LatheGeometry(pts, 18);
  }, []);

  const moteData = useMemo(() => {
    const rand = dkdMulberry32(818);
    return Array.from({ length: 22 }, (_, i) => ({
      x: (rand() > 0.5 ? 1 : -1) * (2.8 + rand() * 1.9),
      z: -9.2 + rand() * 12.2,
      speed: 0.24 + rand() * 0.28,
      phase: rand(),
      sway: 0.12 + rand() * 0.2,
      idx: i,
    }));
  }, []);

  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);

  const starMatA = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.24,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [],
  );

  const starMatB = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.18,
        vertexColors: true,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [],
  );

  useLayoutEffect(() => {
    starMatA.opacity = 0.68 + 0.22 * Math.sin(tSec * 1.5);
    starMatB.opacity = 0.54 + 0.26 * Math.cos(tSec * 2.1 + 1.2);
  }, [starMatA, starMatB, tSec]);

  useEffect(() => {
    return () => {
      cobbleTex.dispose();
      starsA.dispose();
      starsB.dispose();
      skyMat.dispose();
      gableRoofGeo.dispose();
      spireDomeGeo.dispose();
      sparkGeo.dispose();
      starMatA.dispose();
      starMatB.dispose();
    };
  }, [cobbleTex, starsA, starsB, skyMat, gableRoofGeo, spireDomeGeo, sparkGeo, starMatA, starMatB]);

  const torchPulseL = 2.8 + 0.55 * Math.sin(tSec * 9.3) + 0.28 * Math.sin(tSec * 17.1);
  const torchPulseR = 2.8 + 0.55 * Math.cos(tSec * 8.7 + 1.0) + 0.28 * Math.sin(tSec * 15.4);

  return (
    <group visible={visible}>
      {/* Deep indigo night sky dome + stars */}
      <mesh material={skyMat}>
        <sphereGeometry args={[48, 24, 16]} />
      </mesh>
      <points geometry={starsA} material={starMatA} />
      <points geometry={starsB} material={starMatB} />

      {/* Harvest moon & soft atmospheric halo */}
      <group position={[11.5, 16.5, -31]}>
        <mesh>
          <sphereGeometry args={[2.2, 20, 16]} />
          <meshBasicMaterial color="#eef3ff" />
        </mesh>
        <mesh>
          <sphereGeometry args={[3.4, 18, 14]} />
          <meshBasicMaterial color="#8fa8f5" transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
        <mesh>
          <sphereGeometry args={[5.0, 16, 12]} />
          <meshBasicMaterial color="#5c78d6" transparent opacity={0.06} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>

      {/* Cobblestone ground + raised inner plaza ring + curb stones */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -4]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial map={cobbleTex} roughness={0.86} metalness={0.08} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -2.2]} receiveShadow>
        <ringGeometry args={[2.45, 2.85, 32]} />
        <meshStandardMaterial color="#4a5170" roughness={0.8} metalness={0.12} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -2.2]} receiveShadow>
        <circleGeometry args={[2.45, 32]} />
        <meshStandardMaterial color="#2a3048" roughness={0.9} />
      </mesh>
      {[-4.75, 4.75].map((cx) => (
        <mesh key={cx} position={[cx, 0.1, -2.2]} receiveShadow>
          <boxGeometry args={[0.45, 0.2, 20]} />
          <meshStandardMaterial color="#434a66" roughness={0.88} />
        </mesh>
      ))}

      {/* Subtle warm torchlight pools on the corridor */}
      <pointLight position={[-3.3, 2.4, -2.2]} color="#ff993b" intensity={visible ? torchPulseL : 0} distance={14} decay={2} />
      <pointLight position={[3.3, 2.4, -2.2]} color="#ff993b" intensity={visible ? torchPulseR : 0} distance={14} decay={2} />
      <pointLight position={[0, 4.5, -13]} color="#7a98ff" intensity={visible ? 1.4 : 0} distance={20} decay={2} />

      {/* Surrounding medieval timber-and-stone houses */}
      {HOUSE_SPECS.map((h, idx) => (
        <group key={idx} position={h.pos} rotation={[0, h.rotY, 0]}>
          {/* Stone plinth */}
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <boxGeometry args={[h.width + 0.12, 1.1, h.depth + 0.12]} />
            <meshStandardMaterial color="#353b4f" roughness={0.92} />
          </mesh>
          {/* Main wall */}
          <mesh position={[0, h.height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[h.width, h.height, h.depth]} />
            <meshStandardMaterial color={h.wallColor} roughness={0.85} />
          </mesh>
          {/* Dark walnut timber posts & horizontal beams */}
          {[-0.48, 0, 0.48].map((fx) => (
            <mesh key={fx} position={[fx * h.width, h.height / 2, h.depth / 2 + 0.05]}>
              <boxGeometry args={[0.18, h.height, 0.12]} />
              <meshStandardMaterial color="#211819" roughness={0.92} />
            </mesh>
          ))}
          {[1.15, h.height * 0.52, h.height - 0.12].map((fy) => (
            <mesh key={fy} position={[0, fy, h.depth / 2 + 0.055]}>
              <boxGeometry args={[h.width + 0.16, 0.18, 0.14]} />
              <meshStandardMaterial color="#211819" roughness={0.92} />
            </mesh>
          ))}
          {/* Overhanging pitched roof */}
          <mesh
            geometry={gableRoofGeo}
            position={[0, h.height - 0.05, 0]}
            scale={[h.width + 0.4, h.roofHeight, h.depth + 0.55]}
            castShadow
          >
            <meshStandardMaterial color={h.roofColor} roughness={0.78} metalness={0.14} />
          </mesh>
          {/* Chimney */}
          {h.hasChimney && (
            <mesh position={[h.width * 0.28, h.height + h.roofHeight * 0.65, -h.depth * 0.2]}>
              <boxGeometry args={[0.62, 1.4, 0.62]} />
              <meshStandardMaterial color="#3c3f52" roughness={0.95} />
            </mesh>
          )}
          {/* Wooden door */}
          <mesh position={[0, 0.95, h.depth / 2 + 0.04]}>
            <boxGeometry args={[0.92, 1.78, 0.1]} />
            <meshStandardMaterial color="#2e1e18" roughness={0.9} />
          </mesh>
          {/* Optional balcony */}
          {h.hasBalcony && (
            <group position={[0, h.height * 0.54, h.depth / 2 + 0.36]}>
              <mesh>
                <boxGeometry args={[h.width * 0.62, 0.14, 0.68]} />
                <meshStandardMaterial color="#251a18" roughness={0.9} />
              </mesh>
              <mesh position={[0, 0.45, 0.3]}>
                <boxGeometry args={[h.width * 0.62, 0.1, 0.1]} />
                <meshStandardMaterial color="#251a18" roughness={0.9} />
              </mesh>
              {[-0.28, 0, 0.28].map((bx) => (
                <mesh key={bx} position={[bx * h.width, 0.22, 0.3]}>
                  <boxGeometry args={[0.09, 0.48, 0.09]} />
                  <meshStandardMaterial color="#251a18" roughness={0.9} />
                </mesh>
              ))}
            </group>
          )}
          {/* Warm glowing amber windows */}
          {Array.from({ length: h.windowRows }).flatMap((_, r) =>
            Array.from({ length: h.windowCols })
              .map((__, c) => ({ r, c, wy: 2.0 + r * 1.95 }))
              .filter((w) => w.wy <= h.height - 0.65)
              .map(({ c, wy }) => {
                const wx = (c - (h.windowCols - 1) / 2) * (h.width / (h.windowCols + 0.3));
                const flicker = 0.72 + 0.22 * Math.sin(tSec * (2.1 + (h.seed % 3) * 0.7) + r * 2.1 + c * 1.3 + h.seed);
                return (
                  <group key={`${r}-${c}`} position={[wx, wy, h.depth / 2 + 0.05]}>
                    <mesh>
                      <boxGeometry args={[0.88, 1.08, 0.08]} />
                      <meshStandardMaterial color="#1f1716" roughness={0.9} />
                    </mesh>
                    <mesh position={[0, 0, 0.03]}>
                      <planeGeometry args={[0.68, 0.86]} />
                      <meshStandardMaterial color="#ffd073" emissive="#ffaa33" emissiveIntensity={flicker * 1.15} roughness={0.5} />
                    </mesh>
                    <mesh position={[0, 0, 0.05]}>
                      <boxGeometry args={[0.7, 0.06, 0.04]} />
                      <meshStandardMaterial color="#231817" />
                    </mesh>
                    <mesh position={[0, 0, 0.05]}>
                      <boxGeometry args={[0.06, 0.88, 0.04]} />
                      <meshStandardMaterial color="#231817" />
                    </mesh>
                  </group>
                );
              }),
          )}
        </group>
      ))}

      {/* Flanking stone watchtowers & guildhall turret domes */}
      {TURRET_SPECS.map((t, idx) => (
        <group key={idx} position={t.pos}>
          <mesh position={[0, t.height / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[t.radius * 0.94, t.radius * 1.06, t.height, 16]} />
            <meshStandardMaterial color={t.wallColor} roughness={0.86} />
          </mesh>
          <mesh position={[0, t.height - 0.15, 0]}>
            <cylinderGeometry args={[t.radius * 1.12, t.radius * 1.04, 0.42, 16]} />
            <meshStandardMaterial color="#2b3146" roughness={0.84} />
          </mesh>
          {/* Curved copper/indigo dome */}
          <mesh
            geometry={spireDomeGeo}
            position={[0, t.height + 0.05, 0]}
            scale={[t.radius * 1.12, t.radius * 1.9, t.radius * 1.12]}
          >
            <meshStandardMaterial color={t.domeColor} roughness={0.48} metalness={0.38} />
          </mesh>
          {/* Gold finial spire */}
          <mesh position={[0, t.height + t.radius * 2.15, 0]}>
            <cylinderGeometry args={[0.03, 0.08, 0.9, 8]} />
            <meshStandardMaterial color="#e6ba52" roughness={0.32} metalness={0.82} />
          </mesh>
          <mesh position={[0, t.height + t.radius * 2.55, 0]}>
            <sphereGeometry args={[0.14, 10, 8]} />
            <meshStandardMaterial color="#f5cf6e" roughness={0.28} metalness={0.86} />
          </mesh>
          {/* Amber turret slit windows */}
          {[0, 0.65, -0.65].map((ang, wi) => (
            <mesh
              key={wi}
              position={[
                Math.sin(ang) * (t.radius * 0.97),
                t.height * 0.66 - wi * 0.9,
                Math.cos(ang) * (t.radius * 0.97),
              ]}
              rotation={[0, ang, 0]}
            >
              <planeGeometry args={[0.38, 0.85]} />
              <meshBasicMaterial color={wi === 0 ? '#ffc766' : '#ff9b38'} />
            </mesh>
          ))}
        </group>
      ))}

      {/* High night-festival bunting swaying across the corridor */}
      {BUNTING_Z.map((bz, bi) => (
        <group key={bz} position={[0, 5.1 + bi * 0.35, bz]} rotation={[0.06 * Math.sin(tSec * 1.6 + bi), 0, 0]}>
          {Array.from({ length: 11 }).map((_, pi) => {
            const u = (pi / 10) * 2 - 1;
            const x = u * 5.2;
            const sag = -(1 - u * u) * 0.62;
            const flagCol = pi % 3 === 0 ? '#9e2a47' : pi % 3 === 1 ? '#2f528f' : '#c98e2c';
            return (
              <mesh
                key={pi}
                position={[x, sag, 0]}
                rotation={[0.08 * Math.sin(tSec * 2.5 + pi + bi), 0, Math.PI]}
              >
                <coneGeometry args={[0.26, 0.56, 3]} />
                <meshStandardMaterial color={flagCol} roughness={0.8} />
              </mesh>
            );
          })}
        </group>
      ))}

      {/* Flickering warm torches lining the crowd corridor */}
      {TORCH_SPECS.map((tr, idx) => {
        const wob = Math.sin(tSec * 10.2 + tr.phase);
        const wob2 = Math.cos(tSec * 15.8 + tr.phase * 1.4);
        const flameScaleY = 0.92 + 0.24 * wob + 0.1 * wob2;
        const flameScaleXZ = 0.92 + 0.12 * wob2;
        return (
          <group key={idx} position={tr.pos}>
            <mesh position={[0, 0.16, 0]} castShadow>
              <cylinderGeometry args={[0.26, 0.32, 0.32, 8]} />
              <meshStandardMaterial color="#454a5f" roughness={0.9} />
            </mesh>
            <mesh position={[0, 1.15, 0]} castShadow>
              <cylinderGeometry args={[0.065, 0.09, 1.9, 8]} />
              <meshStandardMaterial color="#20212b" roughness={0.55} metalness={0.7} />
            </mesh>
            {/* Brazier bowl */}
            <mesh position={[0, 2.08, 0]}>
              <cylinderGeometry args={[0.28, 0.12, 0.28, 8]} />
              <meshStandardMaterial color="#23222b" roughness={0.5} metalness={0.75} />
            </mesh>
            <mesh position={[0, 2.18, 0]}>
              <cylinderGeometry args={[0.2, 0.2, 0.08, 8]} />
              <meshBasicMaterial color="#ff5514" />
            </mesh>
            {/* Animated outer + inner flame cones */}
            <mesh
              position={[0.03 * wob, 2.48 + 0.05 * wob, 0.02 * wob2]}
              rotation={[0.08 * wob2, 0, -0.1 * wob]}
              scale={[flameScaleXZ, flameScaleY, flameScaleXZ]}
            >
              <coneGeometry args={[0.21, 0.68, 7]} />
              <meshBasicMaterial color="#ff6a18" transparent opacity={0.86} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            <mesh
              position={[0.015 * wob2, 2.41 + 0.03 * wob, 0]}
              scale={[flameScaleXZ * 0.66, flameScaleY * 0.72, flameScaleXZ * 0.66]}
            >
              <coneGeometry args={[0.13, 0.44, 7]} />
              <meshBasicMaterial color="#ffe066" transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
            {/* Soft warm halo */}
            <mesh position={[0, 2.42, 0]} scale={[1 + 0.08 * wob, 1 + 0.08 * wob, 1 + 0.08 * wob]}>
              <sphereGeometry args={[0.58, 12, 10]} />
              <meshBasicMaterial color="#ff9b3d" transparent opacity={0.14} blending={THREE.AdditiveBlending} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {/* Wooden crates & barrels tucked near walls */}
      {[
        [-5.35, -0.2],
        [-5.25, -4.2],
        [5.35, 0.9],
        [5.3, -3.8],
      ].map(([bx, bz], i) => (
        <group key={i} position={[bx, 0, bz]}>
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.32, 0.29, 0.84, 10]} />
            <meshStandardMaterial color="#4e3424" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.66, 0]}>
            <cylinderGeometry args={[0.325, 0.325, 0.06, 10]} />
            <meshStandardMaterial color="#202026" roughness={0.5} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.06, 10]} />
            <meshStandardMaterial color="#202026" roughness={0.5} metalness={0.7} />
          </mesh>
        </group>
      ))}

      {/* Subtle drifting amber sparks near the torches */}
      {moteData.map((m) => {
        const cycle = (tSec * m.speed + m.phase) % 1;
        const y = 2.3 + cycle * 2.8;
        const x = m.x + Math.sin(tSec * 2.2 + m.idx) * m.sway;
        const s = 0.045 * (1 - cycle * 0.7);
        return (
          <mesh key={m.idx} geometry={sparkGeo} position={[x, y, m.z]} scale={[s, s, s]}>
            <meshBasicMaterial color="#ffbb55" transparent opacity={(1 - cycle) * 0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        );
      })}
    </group>
  );
};
