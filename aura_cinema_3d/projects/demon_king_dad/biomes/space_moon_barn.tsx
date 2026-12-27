import type {} from '@react-three/fiber';
import React, { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { makeMoonSurfaceTexture } from '../shared/proceduralTextures';
import { dkdMulberry32 } from '../timeline';

export interface SpaceMoonBarnProps {
  visible: boolean;
  tSec: number;
}

const MOON_RADIUS = 18;

function moonSurfaceY(x: number, z: number): number {
  const d2 = x * x + z * z;
  if (d2 >= MOON_RADIUS * MOON_RADIUS) return -MOON_RADIUS;
  return Math.sqrt(MOON_RADIUS * MOON_RADIUS - d2) - MOON_RADIUS;
}

function makeStarSphereGeometry(count: number, seed: number, minR: number, maxR: number): THREE.BufferGeometry {
  const rand = dkdMulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#ffffff'),
    new THREE.Color('#bddcff'),
    new THREE.Color('#ffe9c2'),
    new THREE.Color('#dfccff'),
  ];
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const r = minR + rand() * (maxR - minR);
    pos[i * 3] = s * Math.cos(theta) * r;
    pos[i * 3 + 1] = u * r;
    pos[i * 3 + 2] = s * Math.sin(theta) * r;
    const c = palette[Math.floor(rand() * palette.length)];
    const b = 0.72 + rand() * 0.28;
    col[i * 3] = c.r * b;
    col[i * 3 + 1] = c.g * b;
    col[i * 3 + 2] = c.b * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function makeEarthTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const ocean = ctx.createLinearGradient(0, 0, 0, 256);
  ocean.addColorStop(0, '#4ca2e8');
  ocean.addColorStop(0.25, '#1974d2');
  ocean.addColorStop(0.5, '#0f56b8');
  ocean.addColorStop(0.75, '#1c78d4');
  ocean.addColorStop(1, '#4ca2e8');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, 512, 256);

  // Stylized vibrant blue-green continents
  const blobs = [
    [95, 92, 56, 38, '#34b56a'],
    [125, 134, 42, 48, '#2ea15e'],
    [118, 178, 30, 28, '#53c272'],
    [255, 86, 68, 36, '#39b86c'],
    [282, 132, 48, 52, '#2d9e58'],
    [296, 118, 34, 22, '#92c96b'],
    [392, 108, 66, 44, '#3ab86e'],
    [418, 166, 36, 26, '#50c476'],
    [22, 106, 30, 24, '#36b068'],
  ] as const;
  for (const [x, y, rx, ry, col] of blobs) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // Polar ice caps
  ctx.fillStyle = '#edf6ff';
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 238, 512, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeEarthCloudsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(616);

  ctx.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 42; i++) {
    const x = rand() * 512;
    const y = 26 + rand() * 204;
    const rx = 28 + rand() * 72;
    const ry = 8 + rand() * 18;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rx);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
    g.addColorStop(0.65, 'rgba(235, 248, 255, 0.52)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeRedBarnPlankTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rand = dkdMulberry32(622);

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 256, 256);

  const planks = 12;
  const w = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = Math.floor(rand() * 26);
    ctx.fillStyle = `rgb(${194 + shade}, ${38 + Math.floor(shade * 0.25)}, ${38 + Math.floor(shade * 0.25)})`;
    ctx.fillRect(i * w + 2, 0, w - 4, 256);
    ctx.fillStyle = 'rgba(255, 160, 140, 0.14)';
    ctx.fillRect(i * w + 4, 0, 2, 256);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const MOON_ROCKS = [
  { x: -3.8, z: -2.2, r: 0.48 },
  { x: -2.6, z: 1.5, r: 0.28 },
  { x: 4.5, z: -2.8, r: 0.56 },
  { x: 3.4, z: 1.8, r: 0.34 },
  { x: -1.1, z: -5.4, r: 0.62 },
  { x: 5.8, z: -5.8, r: 0.72 },
];

export const SpaceMoonBarn: React.FC<SpaceMoonBarnProps> = ({ visible, tSec }) => {
  const moonTex = useMemo(() => {
    const t = makeMoonSurfaceTexture();
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(4, 3);
    return t;
  }, []);
  const earthTex = useMemo(() => makeEarthTexture(), []);
  const cloudTex = useMemo(() => makeEarthCloudsTexture(), []);
  const barnPlankTex = useMemo(() => makeRedBarnPlankTexture(), []);

  const starsA = useMemo(() => makeStarSphereGeometry(200, 404, 38, 52), []);
  const starsB = useMemo(() => makeStarSphereGeometry(180, 505, 36, 50), []);
  const starsC = useMemo(() => makeStarSphereGeometry(110, 606, 40, 54), []);

  const starMatA = useMemo(
    () => new THREE.PointsMaterial({ size: 0.28, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
    [],
  );
  const starMatB = useMemo(
    () => new THREE.PointsMaterial({ size: 0.19, vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false }),
    [],
  );
  const starMatC = useMemo(
    () => new THREE.PointsMaterial({ size: 0.36, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }),
    [],
  );

  const earthGlowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color('#4db8ff') },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            vNormal = normalize(normalMatrix * normal);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec3 vNormal;
          varying vec3 vViewPos;
          void main() {
            float rim = clamp(dot(-normalize(vNormal), normalize(vViewPos)), 0.0, 1.0);
            float intensity = pow(rim, 2.6) * 2.1;
            gl_FragColor = vec4(uColor * intensity, min(intensity, 1.0));
          }
        `,
      }),
    [],
  );

  // Classic curved gambrel barn roof geometry
  const gambrelRoofGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.82, 0.0);
    shape.lineTo(-1.52, 0.85);
    shape.lineTo(-0.78, 1.56);
    shape.lineTo(0.0, 1.82);
    shape.lineTo(0.78, 1.56);
    shape.lineTo(1.52, 0.85);
    shape.lineTo(1.82, 0.0);
    shape.lineTo(1.64, -0.05);
    shape.lineTo(1.38, 0.76);
    shape.lineTo(0.72, 1.41);
    shape.lineTo(0.0, 1.65);
    shape.lineTo(-0.72, 1.41);
    shape.lineTo(-1.38, 0.76);
    shape.lineTo(-1.64, -0.05);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false });
    g.translate(0, 0, -1.7);
    return g;
  }, []);

  const gambrelGableGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.64, 0.0);
    shape.lineTo(-1.38, 0.76);
    shape.lineTo(-0.72, 1.41);
    shape.lineTo(0.0, 1.65);
    shape.lineTo(0.72, 1.41);
    shape.lineTo(1.38, 0.76);
    shape.lineTo(1.64, 0.0);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 3.06, bevelEnabled: false });
    g.translate(0, 0, -1.53);
    return g;
  }, []);

  useLayoutEffect(() => {
    starMatA.opacity = 0.72 + 0.24 * Math.sin(tSec * 1.4);
    starMatB.opacity = 0.56 + 0.30 * Math.cos(tSec * 2.2 + 0.8);
    starMatC.opacity = 0.65 + 0.30 * Math.sin(tSec * 1.85 + 2.4);
  }, [starMatA, starMatB, starMatC, tSec]);

  useEffect(() => {
    return () => {
      moonTex.dispose();
      earthTex.dispose();
      cloudTex.dispose();
      barnPlankTex.dispose();
      starsA.dispose();
      starsB.dispose();
      starsC.dispose();
      starMatA.dispose();
      starMatB.dispose();
      starMatC.dispose();
      earthGlowMat.dispose();
      gambrelRoofGeo.dispose();
      gambrelGableGeo.dispose();
    };
  }, [
    moonTex,
    earthTex,
    cloudTex,
    barnPlankTex,
    starsA,
    starsB,
    starsC,
    starMatA,
    starMatB,
    starMatC,
    earthGlowMat,
    gambrelRoofGeo,
    gambrelGableGeo,
  ]);

  const barnX = 1.35;
  const barnZ = -2.25;
  const barnY = moonSurfaceY(barnX, barnZ) - 0.14;

  return (
    <group visible={visible}>
      {/* Deep starry outer space dome (#04060d) */}
      <mesh>
        <sphereGeometry args={[60, 24, 16]} />
        <meshBasicMaterial color="#04060d" side={THREE.BackSide} depthWrite={false} />
      </mesh>
      <points geometry={starsA} material={starMatA} />
      <points geometry={starsB} material={starMatB} />
      <points geometry={starsC} material={starMatC} />

      {/* Distant solar glint rim */}
      <group position={[18, 12.5, -34]}>
        <mesh>
          <sphereGeometry args={[1.1, 14, 10]} />
          <meshBasicMaterial color="#fffbe6" />
        </mesh>
        <mesh>
          <sphereGeometry args={[2.6, 14, 10]} />
          <meshBasicMaterial color="#ffe4a8" transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>

      {/* Soft blue Earthshine cast gently onto the barn & Moon crest */}
      <pointLight position={[-3.2, 3.8, -6.5]} color="#6cc4ff" intensity={visible ? 2.4 : 0} distance={24} decay={1.5} />

      {/* HUGE glowing blue-green Earth with white cloud swirls at [-4.5, 4.5, -14] */}
      <group position={[-4.5, 4.5, -14]}>
        <mesh rotation={[0.18, 0.35 + tSec * 0.025, -0.2]}>
          <sphereGeometry args={[3.7, 36, 26]} />
          <meshStandardMaterial
            map={earthTex}
            emissiveMap={earthTex}
            emissive="#ffffff"
            emissiveIntensity={0.48}
            roughness={0.65}
          />
        </mesh>
        {/* Drifting white cloud swirl layer */}
        <mesh rotation={[0.14, 0.9 + tSec * 0.055, -0.18]}>
          <sphereGeometry args={[3.79, 32, 22]} />
          <meshBasicMaterial map={cloudTex} transparent opacity={0.92} depthWrite={false} />
        </mesh>
        {/* Glowing blue atmospheric halo shell */}
        <mesh material={earthGlowMat}>
          <sphereGeometry args={[4.28, 32, 22]} />
        </mesh>
      </group>

      {/* Curved white cratered Moon sphere surface beneath [0, 0, 0] */}
      <mesh position={[0, -MOON_RADIUS, 0]} receiveShadow>
        <sphereGeometry args={[MOON_RADIUS, 48, 36]} />
        <meshStandardMaterial
          map={moonTex}
          bumpMap={moonTex}
          bumpScale={0.09}
          color="#edf0f7"
          roughness={0.94}
          metalness={0.02}
        />
      </mesh>

      {/* Raised sculptural lunar crater rims & rocks seated cleanly on sphere */}
      {MOON_ROCKS.map((rk, i) => (
        <mesh
          key={i}
          position={[rk.x, moonSurfaceY(rk.x, rk.z) + rk.r * 0.28, rk.z]}
          rotation={[i * 0.4, i * 1.1, i * 0.3]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[rk.r, 0]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#b6bcc8' : '#ced2dc'} roughness={0.96} />
        </mesh>
      ))}
      <mesh position={[-2.2, moonSurfaceY(-2.2, -0.8) + 0.02, -0.8]} rotation={[-Math.PI / 2, -0.1, 0]}>
        <torusGeometry args={[1.05, 0.14, 8, 22]} />
        <meshStandardMaterial color="#c4c8d4" roughness={0.95} />
      </mesh>

      {/* Slightly tilted bright RED wooden barn with white X-trim doors sitting peacefully on the Moon */}
      <group position={[barnX, barnY, barnZ]} rotation={[-0.04, -0.36, 0.085]}>
        {/* Main red plank body */}
        <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.2, 2.3, 3.06]} />
          <meshStandardMaterial map={barnPlankTex} roughness={0.78} />
        </mesh>

        {/* Upper gambrel gable infill */}
        <mesh geometry={gambrelGableGeo} position={[0, 2.28, 0]} castShadow>
          <meshStandardMaterial map={barnPlankTex} roughness={0.78} />
        </mesh>

        {/* Classic slate gambrel roof */}
        <mesh geometry={gambrelRoofGeo} position={[0, 2.28, 0]} castShadow>
          <meshStandardMaterial color="#3c4252" roughness={0.72} metalness={0.18} />
        </mesh>

        {/* White vertical corner trim boards */}
        {[
          [-1.6, 1.53],
          [1.6, 1.53],
          [-1.6, -1.53],
          [1.6, -1.53],
        ].map(([cx, cz], i) => (
          <mesh key={i} position={[cx, 1.15, cz]}>
            <boxGeometry args={[0.14, 2.34, 0.14]} />
            <meshStandardMaterial color="#f5f7fc" roughness={0.7} />
          </mesh>
        ))}

        {/* Crisp white front & back roof fascia trim lines */}
        {[1.68, -1.68].map((fz, fi) => (
          <group key={fi} position={[0, 2.28, fz]}>
            <mesh position={[-1.51, 0.36, 0]} rotation={[0, 0, -0.31]}>
              <boxGeometry args={[0.11, 0.88, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
            <mesh position={[1.51, 0.36, 0]} rotation={[0, 0, 0.31]}>
              <boxGeometry args={[0.11, 0.88, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
            <mesh position={[-1.05, 1.09, 0]} rotation={[0, 0, -0.79]}>
              <boxGeometry args={[0.11, 0.96, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
            <mesh position={[1.05, 1.09, 0]} rotation={[0, 0, 0.79]}>
              <boxGeometry args={[0.11, 0.96, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
            <mesh position={[-0.36, 1.53, 0]} rotation={[0, 0, -1.25]}>
              <boxGeometry args={[0.11, 0.78, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
            <mesh position={[0.36, 1.53, 0]} rotation={[0, 0, 1.25]}>
              <boxGeometry args={[0.11, 0.78, 0.09]} />
              <meshStandardMaterial color="#f5f7fc" roughness={0.68} />
            </mesh>
          </group>
        ))}

        {/* Double front barn doors with bright iconic WHITE X-TRIM */}
        <group position={[0, 0.86, 1.56]}>
          {/* Outer frame */}
          <mesh position={[0, 0, -0.02]}>
            <boxGeometry args={[1.82, 1.72, 0.06]} />
            <meshStandardMaterial color="#b22222" roughness={0.8} />
          </mesh>
          {[-0.45, 0.45].map((dx, di) => (
            <group key={di} position={[dx, 0, 0.02]}>
              {/* White door perimeter border */}
              <mesh position={[0, 0.78, 0]}><boxGeometry args={[0.84, 0.09, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              <mesh position={[0, -0.78, 0]}><boxGeometry args={[0.84, 0.09, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              <mesh position={[-0.38, 0, 0]}><boxGeometry args={[0.09, 1.64, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              <mesh position={[0.38, 0, 0]}><boxGeometry args={[0.09, 1.64, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              {/* Iconic diagonal X braces */}
              <mesh rotation={[0, 0, 0.45]}><boxGeometry args={[0.085, 1.72, 0.045]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              <mesh rotation={[0, 0, -0.45]}><boxGeometry args={[0.085, 1.72, 0.045]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
              {/* Dark iron latch handle */}
              <mesh position={[di === 0 ? 0.3 : -0.3, -0.02, 0.04]}>
                <boxGeometry args={[0.06, 0.22, 0.05]} />
                <meshStandardMaterial color="#252830" metalness={0.7} roughness={0.4} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Upper hayloft window door with white X-trim */}
        <group position={[0, 2.75, 1.56]}>
          <mesh>
            <boxGeometry args={[0.86, 0.86, 0.06]} />
            <meshStandardMaterial color="#281d26" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.4, 0.03]}><boxGeometry args={[0.96, 0.08, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          <mesh position={[0, -0.4, 0.03]}><boxGeometry args={[0.96, 0.08, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          <mesh position={[-0.44, 0, 0.03]}><boxGeometry args={[0.08, 0.88, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          <mesh position={[0.44, 0, 0.03]}><boxGeometry args={[0.08, 0.88, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          <mesh position={[0, 0, 0.04]} rotation={[0, 0, 0.78]}><boxGeometry args={[0.075, 1.12, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          <mesh position={[0, 0, 0.04]} rotation={[0, 0, -0.78]}><boxGeometry args={[0.075, 1.12, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
        </group>

        {/* Side window with white cross muntins */}
        {[-1.62, 1.62].map((sx, si) => (
          <group key={si} position={[sx, 1.35, 0]} rotation={[0, si === 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
            <mesh><boxGeometry args={[0.74, 0.74, 0.05]} /><meshStandardMaterial color="#3c4c6b" roughness={0.4} /></mesh>
            <mesh position={[0, 0.36, 0.03]}><boxGeometry args={[0.82, 0.08, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
            <mesh position={[0, -0.36, 0.03]}><boxGeometry args={[0.82, 0.08, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
            <mesh position={[-0.38, 0, 0.03]}><boxGeometry args={[0.08, 0.78, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
            <mesh position={[0.38, 0, 0.03]}><boxGeometry args={[0.08, 0.78, 0.04]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
            <mesh position={[0, 0, 0.04]}><boxGeometry args={[0.76, 0.06, 0.03]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
            <mesh position={[0, 0, 0.04]}><boxGeometry args={[0.06, 0.76, 0.03]} /><meshStandardMaterial color="#f8f9fc" /></mesh>
          </group>
        ))}

        {/* Rooftop cupola ventilator */}
        <group position={[0, 4.18, 0]}>
          <mesh>
            <boxGeometry args={[0.74, 0.56, 0.74]} />
            <meshStandardMaterial color="#f5f7fc" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.48, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[0.64, 0.48, 4]} />
            <meshStandardMaterial color="#3c4252" roughness={0.72} />
          </mesh>
        </group>

        {/* Charming zero-g drifting golden hay wisps floating gently beside the barn */}
        <mesh
          position={[-2.15, 2.35 + 0.16 * Math.sin(tSec * 1.3), 0.8]}
          rotation={[tSec * 0.35, tSec * 0.28, 0.4]}
        >
          <boxGeometry args={[0.52, 0.09, 0.12]} />
          <meshStandardMaterial color="#e8be58" roughness={0.9} />
        </mesh>
        <mesh
          position={[2.05, 1.85 + 0.14 * Math.cos(tSec * 1.1), 1.15]}
          rotation={[0.2, tSec * 0.4, -tSec * 0.25]}
        >
          <boxGeometry args={[0.42, 0.08, 0.1]} />
          <meshStandardMaterial color="#f0c967" roughness={0.9} />
        </mesh>
        {/* Golden hay bale plopped peacefully beside the front corner */}
        <mesh position={[-1.95, 0.34, 1.65]} rotation={[0, 0.45, -0.06]} castShadow>
          <boxGeometry args={[0.85, 0.62, 0.55]} />
          <meshStandardMaterial color="#dfb14b" roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
};
