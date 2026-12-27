import type {} from '@react-three/fiber';
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {createFoliageTexture} from '../../../world/premium/AlphaCutFoliage';
import {dkdMulberry32} from '../timeline';

export interface MountainCottageExteriorProps {
  visible: boolean;
  tSec: number;
  showRedBarn?: boolean;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 horizon = vec3(0.84, 0.93, 0.98);
    vec3 midSky = vec3(0.38, 0.69, 0.95);
    vec3 zenith = vec3(0.16, 0.45, 0.84);
    vec3 below = vec3(0.68, 0.82, 0.88);

    vec3 col = dir.y >= 0.0
      ? mix(mix(horizon, midSky, smoothstep(0.0, 0.34, h)), zenith, smoothstep(0.28, 0.92, h))
      : mix(horizon, below, smoothstep(0.0, -0.35, dir.y));

    // Warm sunlit disc & soft golden halo upper-right
    vec3 sunDir = normalize(vec3(0.46, 0.52, -0.72));
    float sunDot = max(dot(dir, sunDir), 0.0);
    col += vec3(1.0, 0.93, 0.72) * pow(sunDot, 12.0) * 0.32;
    col += vec3(1.0, 0.98, 0.88) * smoothstep(0.9965, 0.9992, sunDot) * 1.1;

    // Soft drifting storybook clouds
    if (dir.y > 0.04) {
      vec2 cuv = dir.xz / (dir.y + 0.18) * 1.65 + vec2(uTime * 0.012, -uTime * 0.005);
      float c = fbm(cuv * 1.2);
      float cloud = smoothstep(0.52, 0.78, c) * smoothstep(0.04, 0.22, dir.y) * smoothstep(0.98, 0.55, dir.y);
      vec3 cloudCol = mix(vec3(0.92, 0.95, 0.99), vec3(1.0, 0.99, 0.96), 0.45 + 0.55 * sunDot);
      col = mix(col, cloudCol, cloud * 0.82);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeTerracottaTileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(4101);
  ctx.fillStyle = '#a8442a';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 10;
  const cols = 8;
  const rh = 512 / rows;
  const cw = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + offset;
      const y = r * rh;
      const v = rng();
      ctx.fillStyle = v > 0.66 ? '#d46b42' : v > 0.33 ? '#be5332' : '#9c3d24';
      ctx.beginPath();
      ctx.moveTo(x + 2, y);
      ctx.lineTo(x + cw - 2, y);
      ctx.lineTo(x + cw - 2, y + rh * 0.72);
      ctx.quadraticCurveTo(x + cw * 0.5, y + rh * 1.12, x + 2, y + rh * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(65, 22, 12, 0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      // Sunlit lip highlight
      ctx.strokeStyle = 'rgba(255, 198, 152, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + rh * 0.14);
      ctx.lineTo(x + cw - 8, y + rh * 0.14);
      ctx.stroke();
    }
  }
  return finalizeTex(c, 2.2, 1.8);
}

function makeStuccoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(4102);
  ctx.fillStyle = '#f3e7ce';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 6 + rng() * 26;
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(255,252,240,0.22)' : 'rgba(202,182,148,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 1.5, 1.2);
}

function makeStoneWallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(4103);
  ctx.fillStyle = '#6d6962';
  ctx.fillRect(0, 0, 512, 256);

  const rows = 5;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -28;
    while (x < 512) {
      const w = 52 + rng() * 44;
      const shade = 128 + Math.floor(rng() * 52);
      const warm = Math.floor(rng() * 16);
      ctx.fillStyle = `rgb(${shade + warm},${shade + 4},${shade - 6})`;
      ctx.beginPath();
      ctx.roundRect(x + 4, r * rh + 4, w - 8, rh - 8, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(54, 48, 42, 0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      x += w;
    }
  }
  return finalizeTex(c, 2.0, 1.0);
}

function makeRedBarnSidingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(4104);
  ctx.fillStyle = '#bd2525';
  ctx.fillRect(0, 0, 512, 512);
  const planks = 16;
  const pw = 512 / planks;
  for (let i = 0; i < planks; i++) {
    const v = rng();
    ctx.fillStyle = v > 0.65 ? '#ce3030' : v > 0.3 ? '#bd2424' : '#a81e1e';
    ctx.fillRect(i * pw, 0, pw - 2, 512);
    // Raised batten strip shadow
    ctx.fillStyle = '#7e1414';
    ctx.fillRect(i * pw + pw - 4, 0, 4, 512);
    ctx.fillStyle = 'rgba(255,140,120,0.14)';
    ctx.fillRect(i * pw + 2, 0, 3, 512);
  }
  return finalizeTex(c, 1.5, 1.2);
}

function makeSlateRoofTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(4105);
  ctx.fillStyle = '#3c434e';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const cols = 6;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const shade = 64 + Math.floor(rng() * 34);
      ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 16})`;
      ctx.fillRect(k * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
    }
  }
  return finalizeTex(c, 2.5, 1.6);
}

function makeHilltopGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(76, 76, 56, 56);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  const cCrest = new THREE.Color('#64ad49');
  const cMid = new THREE.Color('#529940');
  const cSlope = new THREE.Color('#3b7333');
  const cPath = new THREE.Color('#6e9d48');

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z + 2.2);

    // Keep playable hilltop crest flat at y = 0 out to r = 9.2 so props sit solidly
    let y = 0;
    if (r > 9.2) {
      const t = (r - 9.2) / 28;
      const drop = t * t * 9.5;
      const roll = Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.65 * Math.min(1, t * 2);
      y = -drop + roll;
    }
    pos.setY(i, y);

    const sunPatch = Math.sin(x * 0.25 + 0.6) * Math.cos(z * 0.22 - 0.3) * 0.5 + 0.5;
    if (r < 11) {
      col.copy(cCrest).lerp(cPath, sunPatch * 0.25);
    } else if (r < 21) {
      col.copy(cCrest).lerp(cMid, (r - 11) / 10);
    } else {
      col.copy(cMid).lerp(cSlope, Math.min(1, (r - 21) / 15));
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeGableGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: false});
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function makeGambrelBodyGeometry(
  width: number,
  wallH: number,
  midH: number,
  topH: number,
  depth: number,
): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, wallH);
  shape.lineTo(hw * 0.62, midH);
  shape.lineTo(0, topH);
  shape.lineTo(-hw * 0.62, midH);
  shape.lineTo(-hw, wallH);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {depth, bevelEnabled: false});
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function makeCurvedGrassTuftGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (let b = 0; b < 3; b++) {
    const yaw = (b / 3) * Math.PI + (b === 1 ? 0.25 : -0.2);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const h = 0.28 + (b % 2) * 0.12;
    const baseW = 0.042;
    const bendMax = 0.12 + b * 0.02;

    for (let s = 0; s <= 3; s++) {
      const t = s / 3;
      const w = baseW * (1 - t * 0.86);
      const y = h * t;
      const bend = bendMax * t * t;
      const px = -sinY * w;
      const pz = cosY * w;
      const lx = bend * cosY;
      const lz = bend * sinY;
      positions.push(lx - px, y, lz - pz, lx + px, y, lz + pz);
      uvs.push(0, t, 1, t);
    }
    for (let s = 0; s < 3; s++) {
      const r0 = vOff + s * 2;
      indices.push(r0, r0 + 1, r0 + 2, r0 + 1, r0 + 3, r0 + 2);
    }
    vOff += 8;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface TreePlacement {
  x: number;
  z: number;
  y: number;
  scale: number;
  yaw: number;
  kind: 'pine' | 'blossom';
  variant: 0 | 1;
}

const TREE_PLACEMENTS: TreePlacement[] = [
  // Framing pines behind cottage & hillsides
  {x: -7.6, z: -7.4, y: 0, scale: 1.28, yaw: 0.4, kind: 'pine', variant: 0},
  {x: -5.4, z: -9.2, y: 0, scale: 1.45, yaw: 1.2, kind: 'pine', variant: 1},
  {x: -2.2, z: -9.8, y: 0, scale: 1.18, yaw: 2.0, kind: 'pine', variant: 0},
  {x: 2.4, z: -9.6, y: 0, scale: 1.38, yaw: 0.8, kind: 'pine', variant: 1},
  {x: 6.4, z: -8.9, y: 0, scale: 1.26, yaw: 2.7, kind: 'pine', variant: 0},
  {x: 9.0, z: -6.4, y: -0.1, scale: 1.32, yaw: 1.9, kind: 'pine', variant: 1},
  {x: -9.8, z: -3.2, y: -0.1, scale: 1.15, yaw: 0.3, kind: 'pine', variant: 0},
  {x: 10.6, z: -2.2, y: -0.15, scale: 1.12, yaw: 2.4, kind: 'pine', variant: 1},
  // Hero sakura / blossom accents framing cottage & barn without blocking sightlines
  {x: -6.6, z: -1.4, y: 0, scale: 1.18, yaw: 0.5, kind: 'blossom', variant: 0},
  {x: 7.4, z: -1.2, y: 0, scale: 1.12, yaw: 2.1, kind: 'blossom', variant: 1},
  {x: -3.6, z: -7.8, y: 0, scale: 1.05, yaw: 1.4, kind: 'blossom', variant: 1},
  {x: 4.5, z: -7.9, y: 0, scale: 1.08, yaw: 0.9, kind: 'blossom', variant: 0},
];

// Roof slope constants (matched identically in cottage_seasons_addon.tsx)
const COTTAGE_Z = -4.6;
const COTTAGE_EAVE_Y = 2.86;
const COTTAGE_RIDGE_H = 1.88;
const COTTAGE_ROOF_HALF_Z = 2.05;
const COTTAGE_ROOF_SLOPE_LEN = Math.hypot(COTTAGE_ROOF_HALF_Z, COTTAGE_RIDGE_H);
const COTTAGE_ROOF_ANGLE = Math.atan2(COTTAGE_RIDGE_H, COTTAGE_ROOF_HALF_Z);

const FENCE_LEFT: Array<[number, number]> = [
  [-7.4, 2.0],
  [-5.6, 1.35],
  [-3.8, 0.88],
  [-2.05, 0.62],
];

const FENCE_RIGHT: Array<[number, number]> = [
  [2.05, 0.62],
  [3.9, 0.84],
  [5.7, 1.25],
  [7.6, 1.9],
];

export const MountainCottageExterior: React.FC<MountainCottageExteriorProps> = ({
  visible,
  tSec,
  showRedBarn = true,
}) => {
  const skyUniforms = useMemo(() => ({uTime: {value: 0}}), []);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerStemRef = useRef<THREE.InstancedMesh>(null);
  const flowerBloomRef = useRef<THREE.InstancedMesh>(null);
  const logRef = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  const treeGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const smokeRefs = useRef<Array<THREE.Mesh | null>>([]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const assets = useMemo(() => {
    const rng = dkdMulberry32(7731);

    // Textures
    const terracottaTex = makeTerracottaTileTexture();
    const stuccoTex = makeStuccoTexture();
    const stoneTex = makeStoneWallTexture();
    const barnRedTex = makeRedBarnSidingTexture();
    const slateTex = makeSlateRoofTexture();
    const pineTexA = createFoliageTexture('pine', 8101);
    const pineTexB = createFoliageTexture('pine', 8102);
    const blossomTexA = createFoliageTexture('blossom', 8201);
    const blossomTexB = createFoliageTexture('blossom', 8202);

    // Geometries
    const skyGeo = new THREE.SphereGeometry(68, 32, 20);
    const hilltopGeo = makeHilltopGeometry();
    const cottageGableGeo = makeGableGeometry(3.2, COTTAGE_RIDGE_H, 4.4);
    cottageGableGeo.rotateY(Math.PI / 2);
    const barnBodyGeo = makeGambrelBodyGeometry(3.6, 2.55, 3.95, 4.78, 4.1);
    const barnRoofTrimGeo = new THREE.ExtrudeGeometry(
      (() => {
        const s = new THREE.Shape();
        const w = 1.98;
        s.moveTo(-w, 2.52);
        s.lineTo(-w * 0.62, 4.08);
        s.lineTo(0, 4.98);
        s.lineTo(w * 0.62, 4.08);
        s.lineTo(w, 2.52);
        s.lineTo(w - 0.16, 2.46);
        s.lineTo(w * 0.62 - 0.08, 3.92);
        s.lineTo(0, 4.78);
        s.lineTo(-w * 0.62 + 0.08, 3.92);
        s.lineTo(-w + 0.16, 2.46);
        s.closePath();
        return s;
      })(),
      {depth: 4.42, bevelEnabled: false},
    );
    barnRoofTrimGeo.translate(0, 0, -2.21);

    const grassGeo = makeCurvedGrassTuftGeo();
    const stemGeo = new THREE.CylinderGeometry(0.015, 0.022, 0.28, 5);
    stemGeo.translate(0, 0.14, 0);
    const bloomGeo = new THREE.DodecahedronGeometry(0.09, 0);
    const logGeo = new THREE.CylinderGeometry(0.095, 0.105, 0.72, 7);
    logGeo.rotateX(Math.PI / 2);
    const stoneGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.07, 7);
    const mountainGeo = new THREE.ConeGeometry(1, 1, 7);
    const snowCapGeo = new THREE.ConeGeometry(0.41, 0.42, 7);
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    cardGeo.translate(0, 0.5, 0);
    const puffGeo = new THREE.IcosahedronGeometry(0.28, 1);

    // Materials
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const hilltopMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    });
    const stuccoMat = new THREE.MeshStandardMaterial({map: stuccoTex, roughness: 0.88});
    const stoneMat = new THREE.MeshStandardMaterial({map: stoneTex, roughness: 0.92});
    const terracottaMat = new THREE.MeshStandardMaterial({map: terracottaTex, roughness: 0.78});
    const timberMat = new THREE.MeshStandardMaterial({color: '#5a3922', roughness: 0.84});
    const porchWoodMat = new THREE.MeshStandardMaterial({color: '#8f623c', roughness: 0.86});
    const doorWoodMat = new THREE.MeshStandardMaterial({color: '#734222', roughness: 0.76});
    const shutterMat = new THREE.MeshStandardMaterial({color: '#467452', roughness: 0.78});
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffd078',
      emissive: '#ffaa38',
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const barnRedMat = new THREE.MeshStandardMaterial({map: barnRedTex, roughness: 0.78});
    const barnWhiteMat = new THREE.MeshStandardMaterial({color: '#f5f2eb', roughness: 0.72});
    const slateMat = new THREE.MeshStandardMaterial({map: slateTex, roughness: 0.82});
    const barkMat = new THREE.MeshStandardMaterial({color: '#4f3728', roughness: 0.95});
    const grassMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const stemMat = new THREE.MeshStandardMaterial({color: '#3f7f38', roughness: 0.88});
    const bloomMat = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.7});
    const logBarkMat = new THREE.MeshStandardMaterial({color: '#6b472d', roughness: 0.92});
    const logFaceMat = new THREE.MeshStandardMaterial({color: '#d8b282', roughness: 0.85});
    const steppingStoneMat = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.92});
    const pineMats = [
      new THREE.MeshStandardMaterial({
        map: pineTexA,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.86,
      }),
      new THREE.MeshStandardMaterial({
        map: pineTexB,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.86,
      }),
    ];
    const blossomMats = [
      new THREE.MeshStandardMaterial({
        map: blossomTexA,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.8,
      }),
      new THREE.MeshStandardMaterial({
        map: blossomTexB,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.8,
      }),
    ];
    const smokeMats = Array.from({length: 10}, () =>
      new THREE.MeshStandardMaterial({
        color: '#f5f7fb',
        roughness: 0.95,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    );

    // Scatter data: grass tufts
    const grassItems: Array<{x: number; z: number; s: number; yaw: number; phase: number; hex: string}> = [];
    for (let i = 0; i < 220; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = 2.6 + rng() * 11.2;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad - 2.0;
      // Keep central yard path, cottage footprint, shed footprint & barn footprint clear
      if (Math.abs(x) < 1.3 && z > -2.8 && z < 3.6) continue;
      if (x > -2.5 && x < 2.5 && z > -6.6 && z < -2.2) continue;
      if (x > -5.9 && x < -2.9 && z > -4.6 && z < -2.3) continue;
      if (x > 2.4 && x < 7.2 && z > -6.6 && z < -1.8) continue;
      if (Math.hypot(x, z + 2.2) > 9.6) continue;
      const palette = ['#5ea844', '#6ec052', '#4c8e39', '#7bc456'];
      grassItems.push({
        x,
        z,
        s: 0.75 + rng() * 0.9,
        yaw: rng() * Math.PI * 2,
        phase: rng() * Math.PI * 2,
        hex: palette[Math.floor(rng() * palette.length)],
      });
    }

    // Scatter data: flower beds (around cottage front, path flanks, shed corner)
    const flowerColors = ['#ff6f80', '#ffd449', '#74b8ff', '#cf8eff', '#fff8eb', '#ff9457'];
    const flowerItems: Array<{x: number; z: number; s: number; phase: number; hex: string}> = [];
    const beds: Array<[number, number, number, number, number]> = [
      [-1.45, -2.18, 0.95, 0.35, 22],
      [1.45, -2.18, 0.95, 0.35, 22],
      [-2.55, 0.95, 1.35, 0.45, 20],
      [2.55, 0.95, 1.35, 0.45, 20],
      [-3.75, -2.25, 0.7, 0.38, 12],
      [0.95, -0.65, 0.48, 0.42, 8],
      [-1.05, 0.15, 0.42, 0.38, 8],
    ];
    for (const [bx, bz, rx, rz, cnt] of beds) {
      for (let i = 0; i < cnt; i++) {
        flowerItems.push({
          x: bx + (rng() - 0.5) * rx * 2,
          z: bz + (rng() - 0.5) * rz * 2,
          s: 0.7 + rng() * 0.65,
          phase: rng() * Math.PI * 2,
          hex: flowerColors[Math.floor(rng() * flowerColors.length)],
        });
      }
    }

    // Stacked split logs inside firewood shed (local shed space)
    const logItems: Array<{x: number; y: number; z: number; rotZ: number}> = [];
    for (let row = 0; row < 5; row++) {
      const cols = 8 - (row % 2);
      for (let c = 0; c < cols; c++) {
        const lx = -0.78 + (c + (row % 2) * 0.5) * 0.21;
        const ly = 0.16 + row * 0.175;
        logItems.push({x: lx, y: ly, z: -0.05 + (rng() - 0.5) * 0.08, rotZ: rng() * Math.PI});
      }
    }

    // Cobblestone garden path stepping stones
    const stones: Array<{x: number; z: number; sx: number; sz: number; yaw: number; hex: string}> = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const z = -1.95 + t * 4.9;
      const x = Math.sin(t * Math.PI * 1.45) * 0.32 + (i % 2 === 0 ? -0.14 : 0.14);
      stones.push({
        x,
        z,
        sx: 0.85 + rng() * 0.45,
        sz: 0.65 + rng() * 0.35,
        yaw: rng() * Math.PI,
        hex: rng() > 0.5 ? '#c9c0aa' : '#b2a68d',
      });
    }

    // Distant snow-capped mountains (rear arc facing camera) + mid foothills
    const peaks: Array<{
      x: number;
      z: number;
      r: number;
      h: number;
      yaw: number;
      hex: string;
      snow: boolean;
    }> = [];
    for (let i = 0; i < 16; i++) {
      const a = Math.PI - 0.28 + (i / 15) * (Math.PI + 0.56);
      const dist = 33 + (i % 3) * 5.2 + rng() * 4;
      peaks.push({
        x: Math.cos(a) * dist,
        z: Math.sin(a) * dist - 6,
        r: 7.5 + rng() * 5.5,
        h: 13 + rng() * 11,
        yaw: rng() * Math.PI,
        hex: i % 2 === 0 ? '#5b7699' : '#4a6485',
        snow: true,
      });
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 23 + rng() * 5;
      peaks.push({
        x: Math.cos(a) * dist,
        z: Math.sin(a) * dist - 3,
        r: 7.2 + rng() * 3.8,
        h: 4.5 + rng() * 3.2,
        yaw: rng() * Math.PI,
        hex: i % 2 === 0 ? '#457e4c' : '#3a6e42',
        snow: false,
      });
    }

    return {
      terracottaTex,
      stuccoTex,
      stoneTex,
      barnRedTex,
      slateTex,
      pineTexA,
      pineTexB,
      blossomTexA,
      blossomTexB,
      skyGeo,
      hilltopGeo,
      cottageGableGeo,
      barnBodyGeo,
      barnRoofTrimGeo,
      grassGeo,
      stemGeo,
      bloomGeo,
      logGeo,
      stoneGeo,
      mountainGeo,
      snowCapGeo,
      cardGeo,
      puffGeo,
      skyMat,
      hilltopMat,
      stuccoMat,
      stoneMat,
      terracottaMat,
      timberMat,
      porchWoodMat,
      doorWoodMat,
      shutterMat,
      windowGlowMat,
      barnRedMat,
      barnWhiteMat,
      slateMat,
      barkMat,
      grassMat,
      stemMat,
      bloomMat,
      logBarkMat,
      logFaceMat,
      steppingStoneMat,
      pineMats,
      blossomMats,
      smokeMats,
      grassItems,
      flowerItems,
      logItems,
      stones,
      peaks,
    };
  }, [skyUniforms]);

  useEffect(() => {
    return () => {
      assets.terracottaTex.dispose();
      assets.stuccoTex.dispose();
      assets.stoneTex.dispose();
      assets.barnRedTex.dispose();
      assets.slateTex.dispose();
      assets.pineTexA.dispose();
      assets.pineTexB.dispose();
      assets.blossomTexA.dispose();
      assets.blossomTexB.dispose();
      assets.skyGeo.dispose();
      assets.hilltopGeo.dispose();
      assets.cottageGableGeo.dispose();
      assets.barnBodyGeo.dispose();
      assets.barnRoofTrimGeo.dispose();
      assets.grassGeo.dispose();
      assets.stemGeo.dispose();
      assets.bloomGeo.dispose();
      assets.logGeo.dispose();
      assets.stoneGeo.dispose();
      assets.mountainGeo.dispose();
      assets.snowCapGeo.dispose();
      assets.cardGeo.dispose();
      assets.puffGeo.dispose();
      assets.skyMat.dispose();
      assets.hilltopMat.dispose();
      assets.stuccoMat.dispose();
      assets.stoneMat.dispose();
      assets.terracottaMat.dispose();
      assets.timberMat.dispose();
      assets.porchWoodMat.dispose();
      assets.doorWoodMat.dispose();
      assets.shutterMat.dispose();
      assets.windowGlowMat.dispose();
      assets.barnRedMat.dispose();
      assets.barnWhiteMat.dispose();
      assets.slateMat.dispose();
      assets.barkMat.dispose();
      assets.grassMat.dispose();
      assets.stemMat.dispose();
      assets.bloomMat.dispose();
      assets.logBarkMat.dispose();
      assets.logFaceMat.dispose();
      assets.steppingStoneMat.dispose();
      assets.pineMats.forEach((m) => m.dispose());
      assets.blossomMats.forEach((m) => m.dispose());
      assets.smokeMats.forEach((m) => m.dispose());
    };
  }, [assets]);

  // Populate static instances once on mount
  useLayoutEffect(() => {
    if (logRef.current) {
      assets.logItems.forEach((l, i) => {
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(0, 0, l.rotZ);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        logRef.current!.setMatrixAt(i, dummy.matrix);
      });
      logRef.current.instanceMatrix.needsUpdate = true;
    }

    if (stoneRef.current) {
      assets.stones.forEach((s, i) => {
        dummy.position.set(s.x, 0.02, s.z);
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.set(s.sx, 1, s.sz);
        dummy.updateMatrix();
        stoneRef.current!.setMatrixAt(i, dummy.matrix);
        tmpColor.set(s.hex);
        stoneRef.current!.setColorAt(i, tmpColor);
      });
      stoneRef.current.instanceMatrix.needsUpdate = true;
      if (stoneRef.current.instanceColor) stoneRef.current.instanceColor.needsUpdate = true;
    }

    if (grassRef.current) {
      assets.grassItems.forEach((g, i) => {
        tmpColor.set(g.hex);
        grassRef.current!.setColorAt(i, tmpColor);
      });
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }

    if (flowerBloomRef.current) {
      assets.flowerItems.forEach((f, i) => {
        tmpColor.set(f.hex);
        flowerBloomRef.current!.setColorAt(i, tmpColor);
      });
      if (flowerBloomRef.current.instanceColor) {
        flowerBloomRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [assets, dummy, tmpColor]);

  // Deterministic animation updates from tSec
  useLayoutEffect(() => {
    skyUniforms.uTime.value = tSec;

    if (grassRef.current) {
      assets.grassItems.forEach((g, i) => {
        const sway = Math.sin(tSec * 2.1 + g.phase + g.x * 0.45) * 0.14;
        dummy.position.set(g.x, 0, g.z);
        dummy.rotation.set(sway * 0.5, g.yaw, sway);
        dummy.scale.setScalar(g.s);
        dummy.updateMatrix();
        grassRef.current!.setMatrixAt(i, dummy.matrix);
      });
      grassRef.current.instanceMatrix.needsUpdate = true;
    }

    if (flowerStemRef.current && flowerBloomRef.current) {
      assets.flowerItems.forEach((f, i) => {
        const nod = Math.sin(tSec * 1.9 + f.phase) * 0.11;
        dummy.position.set(f.x, 0, f.z);
        dummy.rotation.set(nod * 0.6, f.phase, nod);
        dummy.scale.setScalar(f.s);
        dummy.updateMatrix();
        flowerStemRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(
          f.x + Math.sin(nod) * 0.28 * f.s,
          0.28 * f.s,
          f.z + Math.sin(nod * 0.6) * 0.26 * f.s,
        );
        dummy.rotation.set(0, f.phase + tSec * 0.25, 0);
        dummy.scale.set(f.s * 1.05, f.s * 0.72, f.s * 1.05);
        dummy.updateMatrix();
        flowerBloomRef.current!.setMatrixAt(i, dummy.matrix);
      });
      flowerStemRef.current.instanceMatrix.needsUpdate = true;
      flowerBloomRef.current.instanceMatrix.needsUpdate = true;
    }

    // Gentle tree sway
    TREE_PLACEMENTS.forEach((tp, idx) => {
      const grp = treeGroupRefs.current[idx];
      if (!grp) return;
      const sway = Math.sin(tSec * 0.85 + idx * 1.37) * 0.025;
      grp.rotation.set(sway * 0.5, tp.yaw, sway);
    });

    // Rising white chimney smoke puffs
    const count = assets.smokeMats.length;
    for (let i = 0; i < count; i++) {
      const puff = smokeRefs.current[i];
      if (!puff) continue;
      const age = ((tSec * 0.28 + i / count) % 1 + 1) % 1;
      const px = 1.56 + age * 1.35 + Math.sin(age * 6.2 + i * 1.4 + tSec * 0.8) * 0.16;
      const py = 5.26 + age * 3.15;
      const pz = -5.18 + Math.cos(age * 4.5 + i) * 0.18 - age * 0.35;
      const scale = 0.55 + age * 1.95;
      puff.position.set(px, py, pz);
      puff.scale.set(scale * 1.12, scale * 0.88, scale);
      assets.smokeMats[i].opacity = Math.sin(age * Math.PI) * 0.62;
    }
  }, [assets, dummy, skyUniforms, tSec]);

  const frontSlopeZ = COTTAGE_Z + COTTAGE_ROOF_HALF_Z * 0.5;
  const backSlopeZ = COTTAGE_Z - COTTAGE_ROOF_HALF_Z * 0.5;
  const slopeMidY = COTTAGE_EAVE_Y + COTTAGE_RIDGE_H * 0.5 + 0.055;

  const renderFenceRun = (posts: Array<[number, number]>, keyPrefix: string) => (
    <group key={keyPrefix}>
      {posts.map(([px, pz], idx) => (
        <group key={`${keyPrefix}_p_${idx}`} position={[px, 0, pz]}>
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow material={assets.porchWoodMat}>
            <boxGeometry args={[0.13, 0.88, 0.13]} />
          </mesh>
          <mesh position={[0, 0.91, 0]} castShadow material={assets.timberMat}>
            <boxGeometry args={[0.17, 0.07, 0.17]} />
          </mesh>
        </group>
      ))}
      {posts.slice(0, -1).map(([x0, z0], idx) => {
        const [x1, z1] = posts[idx + 1];
        const cx = (x0 + x1) * 0.5;
        const cz = (z0 + z1) * 0.5;
        const len = Math.hypot(x1 - x0, z1 - z0);
        const yaw = -Math.atan2(z1 - z0, x1 - x0);
        return (
          <group key={`${keyPrefix}_r_${idx}`} position={[cx, 0, cz]} rotation={[0, yaw, 0]}>
            <mesh position={[0, 0.68, 0]} castShadow receiveShadow material={assets.porchWoodMat}>
              <boxGeometry args={[len, 0.09, 0.06]} />
            </mesh>
            <mesh position={[0, 0.36, 0]} castShadow receiveShadow material={assets.porchWoodMat}>
              <boxGeometry args={[len, 0.09, 0.06]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );

  return (
    <group visible={visible} name="mountain_cottage_exterior">
      {/* Sunny Sky Dome */}
      <mesh geometry={assets.skyGeo} material={assets.skyMat} renderOrder={-10} />

      {/* Distant Snow-Capped Mountains & Foothills */}
      <group name="distant_mountains">
        {assets.peaks.map((pk, idx) => (
          <group
            key={`peak_${idx}`}
            position={[pk.x, -4.2, pk.z]}
            rotation={[0, pk.yaw, 0]}
          >
            <mesh geometry={assets.mountainGeo} scale={[pk.r, pk.h, pk.r]}>
              <meshStandardMaterial color={pk.hex} roughness={0.96} />
            </mesh>
            {pk.snow && (
              <mesh
                geometry={assets.snowCapGeo}
                position={[0, pk.h * 0.305, 0]}
                scale={[pk.r * 1.015, pk.h, pk.r * 1.015]}
              >
                <meshStandardMaterial color="#f2f7ff" roughness={0.86} />
              </mesh>
            )}
          </group>
        ))}
      </group>

      {/* Sunlit Grassy Hilltop */}
      <mesh
        geometry={assets.hilltopGeo}
        material={assets.hilltopMat}
        receiveShadow
        name="grassy_hilltop"
      />

      {/* Cobblestone Garden Path */}
      <instancedMesh
        ref={stoneRef}
        args={[assets.stoneGeo, assets.steppingStoneMat, assets.stones.length]}
        receiveShadow
      />

      {/* Swaying Yard Grass Tufts & Flower Beds */}
      <instancedMesh
        ref={grassRef}
        args={[assets.grassGeo, assets.grassMat, assets.grassItems.length]}
        receiveShadow
      />
      <instancedMesh
        ref={flowerStemRef}
        args={[assets.stemGeo, assets.stemMat, assets.flowerItems.length]}
      />
      <instancedMesh
        ref={flowerBloomRef}
        args={[assets.bloomGeo, assets.bloomMat, assets.flowerItems.length]}
      />

      {/* Wooden Split-Rail Fence with Entry Gap */}
      {renderFenceRun(FENCE_LEFT, 'fence_left')}
      {renderFenceRun(FENCE_RIGHT, 'fence_right')}

      {/* Charming Timber Cottage at [0, 0, -4.6] */}
      <group position={[0, 0, COTTAGE_Z]} name="timber_cottage">
        {/* River-stone plinth */}
        <mesh position={[0, 0.21, 0]} castShadow receiveShadow material={assets.stoneMat}>
          <boxGeometry args={[4.6, 0.42, 3.4]} />
        </mesh>

        {/* Cream stucco walls */}
        <mesh position={[0, 1.67, 0]} castShadow receiveShadow material={assets.stuccoMat}>
          <boxGeometry args={[4.4, 2.5, 3.2]} />
        </mesh>

        {/* Triangular gable walls */}
        <mesh
          geometry={assets.cottageGableGeo}
          position={[0, 2.9, 0]}
          castShadow
          receiveShadow
          material={assets.stuccoMat}
        />

        {/* Corner timber posts & half-timbering beams */}
        {[-2.2, 2.2].map((cx) =>
          [-1.6, 1.6].map((cz) => (
            <mesh
              key={`cp_${cx}_${cz}`}
              position={[cx, 1.67, cz]}
              castShadow
              material={assets.timberMat}
            >
              <boxGeometry args={[0.18, 2.54, 0.18]} />
            </mesh>
          )),
        )}
        <mesh position={[0, 2.9, 1.62]} castShadow material={assets.timberMat}>
          <boxGeometry args={[4.6, 0.18, 0.16]} />
        </mesh>
        <mesh position={[0, 2.9, -1.62]} castShadow material={assets.timberMat}>
          <boxGeometry args={[4.6, 0.18, 0.16]} />
        </mesh>
        <mesh position={[0, 0.45, 1.62]} material={assets.timberMat}>
          <boxGeometry args={[4.56, 0.12, 0.14]} />
        </mesh>

        {/* Terracotta Shingled Pitched Roof */}
        <mesh
          position={[0, slopeMidY, frontSlopeZ - COTTAGE_Z]}
          rotation={[COTTAGE_ROOF_ANGLE, 0, 0]}
          castShadow
          receiveShadow
          material={assets.terracottaMat}
        >
          <boxGeometry args={[5.24, 0.16, COTTAGE_ROOF_SLOPE_LEN]} />
        </mesh>
        <mesh
          position={[0, slopeMidY, backSlopeZ - COTTAGE_Z]}
          rotation={[-COTTAGE_ROOF_ANGLE, 0, 0]}
          castShadow
          receiveShadow
          material={assets.terracottaMat}
        >
          <boxGeometry args={[5.24, 0.16, COTTAGE_ROOF_SLOPE_LEN]} />
        </mesh>
        {/* Ridge beam */}
        <mesh
          position={[0, COTTAGE_EAVE_Y + COTTAGE_RIDGE_H + 0.12, 0]}
          castShadow
          material={assets.timberMat}
        >
          <boxGeometry args={[5.34, 0.18, 0.24]} />
        </mesh>

        {/* Glowing Cozy Front Windows + Sage Shutters + Flower Boxes */}
        {[-1.34, 1.34].map((wx) => (
          <group key={`win_${wx}`} position={[wx, 1.62, 1.61]}>
            {/* Glowing amber panes */}
            <mesh material={assets.windowGlowMat}>
              <boxGeometry args={[0.82, 0.92, 0.08]} />
            </mesh>
            {/* Outer timber casing & cross mullions */}
            <mesh position={[0, 0, 0.04]} material={assets.timberMat}>
              <boxGeometry args={[0.07, 0.94, 0.07]} />
            </mesh>
            <mesh position={[0, 0.05, 0.04]} material={assets.timberMat}>
              <boxGeometry args={[0.84, 0.07, 0.07]} />
            </mesh>
            <mesh position={[0, 0.49, 0.05]} material={assets.timberMat}>
              <boxGeometry args={[0.96, 0.09, 0.12]} />
            </mesh>
            <mesh position={[0, -0.49, 0.07]} material={assets.timberMat}>
              <boxGeometry args={[0.98, 0.09, 0.16]} />
            </mesh>
            {/* Sage wooden shutters */}
            <mesh position={[-0.55, 0, 0.03]} castShadow material={assets.shutterMat}>
              <boxGeometry args={[0.28, 0.92, 0.06]} />
            </mesh>
            <mesh position={[0.55, 0, 0.03]} castShadow material={assets.shutterMat}>
              <boxGeometry args={[0.28, 0.92, 0.06]} />
            </mesh>
            {/* Flower box */}
            <mesh position={[0, -0.62, 0.16]} castShadow material={assets.porchWoodMat}>
              <boxGeometry args={[0.84, 0.2, 0.22]} />
            </mesh>
            {[-0.26, -0.08, 0.1, 0.28].map((fx, fi) => (
              <mesh key={`wfb_${fi}`} position={[fx, -0.48, 0.16]}>
                <dodecahedronGeometry args={[0.085, 0]} />
                <meshStandardMaterial
                  color={fi % 2 === 0 ? '#ff6f80' : '#ffd54e'}
                  roughness={0.75}
                />
              </mesh>
            ))}
          </group>
        ))}

        {/* Side cottage glowing windows */}
        {[-2.21, 2.21].map((sx) => (
          <group
            key={`swin_${sx}`}
            position={[sx, 1.65, 0]}
            rotation={[0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
          >
            <mesh material={assets.windowGlowMat}>
              <boxGeometry args={[0.78, 0.86, 0.08]} />
            </mesh>
            <mesh position={[0, 0, 0.04]} material={assets.timberMat}>
              <boxGeometry args={[0.07, 0.88, 0.07]} />
            </mesh>
            <mesh position={[0, 0, 0.04]} material={assets.timberMat}>
              <boxGeometry args={[0.8, 0.07, 0.07]} />
            </mesh>
          </group>
        ))}

        {/* Front Porch + Wooden Door + Hanging Lantern */}
        <group position={[0, 0, 2.02]}>
          <mesh position={[0, 0.18, 0]} receiveShadow castShadow material={assets.porchWoodMat}>
            <boxGeometry args={[1.65, 0.36, 0.96]} />
          </mesh>
          <mesh position={[0, 0.08, 0.6]} receiveShadow material={assets.stoneMat}>
            <boxGeometry args={[1.22, 0.16, 0.34]} />
          </mesh>
          {/* Porch posts */}
          {[-0.68, 0.68].map((px) => (
            <mesh
              key={`pp_${px}`}
              position={[px, 1.24, 0.34]}
              castShadow
              material={assets.timberMat}
            >
              <boxGeometry args={[0.12, 1.85, 0.12]} />
            </mesh>
          ))}
          {/* Porch awning */}
          <mesh
            position={[0, 2.22, 0.12]}
            rotation={[0.38, 0, 0]}
            castShadow
            receiveShadow
            material={assets.terracottaMat}
          >
            <boxGeometry args={[1.82, 0.12, 1.18]} />
          </mesh>
          {/* Arched Wooden Door */}
          <mesh position={[0, 1.16, -0.39]} castShadow material={assets.doorWoodMat}>
            <boxGeometry args={[0.92, 1.62, 0.1]} />
          </mesh>
          <mesh position={[0, 1.97, -0.39]} rotation={[Math.PI / 2, 0, 0]} material={assets.doorWoodMat}>
            <cylinderGeometry args={[0.46, 0.46, 0.1, 16, 1, false, Math.PI / 2, Math.PI]} />
          </mesh>
          {/* Door peep window */}
          <mesh position={[0, 1.56, -0.33]} material={assets.windowGlowMat}>
            <boxGeometry args={[0.28, 0.28, 0.03]} />
          </mesh>
          {/* Brass doorknob */}
          <mesh position={[0.31, 1.08, -0.31]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshStandardMaterial color="#e0b248" metalness={0.75} roughness={0.28} />
          </mesh>
          {/* Porch lantern */}
          <mesh position={[0.56, 1.72, 0.02]}>
            <boxGeometry args={[0.16, 0.22, 0.16]} />
            <meshStandardMaterial
              color="#ffe090"
              emissive="#ffaa30"
              emissiveIntensity={2.0}
              roughness={0.3}
            />
          </mesh>
        </group>

        {/* Stone Chimney */}
        <group position={[1.56, 0, -0.58]}>
          <mesh position={[0, 2.58, 0]} castShadow receiveShadow material={assets.stoneMat}>
            <boxGeometry args={[0.74, 5.16, 0.74]} />
          </mesh>
          <mesh position={[0, 5.18, 0]} castShadow material={assets.terracottaMat}>
            <boxGeometry args={[0.92, 0.18, 0.92]} />
          </mesh>
          <mesh position={[0, 5.34, 0]}>
            <cylinderGeometry args={[0.18, 0.22, 0.24, 10]} />
            <meshStandardMaterial color="#4e3d35" roughness={0.9} />
          </mesh>
        </group>
      </group>

      {/* Rising White Chimney Smoke Puffs (world space) */}
      <group name="chimney_smoke">
        {assets.smokeMats.map((mat, i) => (
          <mesh
            key={`smoke_${i}`}
            ref={(el) => {
              smokeRefs.current[i] = el;
            }}
            geometry={assets.puffGeo}
            material={mat}
          />
        ))}
      </group>

      {/* Neat Wooden Firewood Shed at [-4.4, 0, -3.4] */}
      <group position={[-4.4, 0, -3.4]} rotation={[0, 0.26, 0]} name="firewood_shed">
        <mesh position={[0, 0.05, 0]} receiveShadow material={assets.stoneMat}>
          <boxGeometry args={[2.25, 0.1, 1.38]} />
        </mesh>
        {/* Corner posts */}
        {[-0.98, 0.98].map((px) =>
          [-0.56, 0.56].map((pz) => (
            <mesh
              key={`fsp_${px}_${pz}`}
              position={[px, pz > 0 ? 1.02 : 0.88, pz]}
              castShadow
              material={assets.timberMat}
            >
              <boxGeometry args={[0.12, pz > 0 ? 1.94 : 1.66, 0.12]} />
            </mesh>
          )),
        )}
        {/* Back & side plank walls */}
        <mesh position={[0, 0.86, -0.58]} castShadow receiveShadow material={assets.porchWoodMat}>
          <boxGeometry args={[2.06, 1.56, 0.08]} />
        </mesh>
        {[-0.98, 0.98].map((sx) => (
          <mesh
            key={`fsw_${sx}`}
            position={[sx, 0.72, 0]}
            castShadow
            receiveShadow
            material={assets.porchWoodMat}
          >
            <boxGeometry args={[0.08, 1.24, 1.18]} />
          </mesh>
        ))}
        {/* Slanted lean-to roof */}
        <mesh
          position={[0, 1.88, 0.02]}
          rotation={[-0.24, 0, 0]}
          castShadow
          receiveShadow
          material={assets.terracottaMat}
        >
          <boxGeometry args={[2.52, 0.12, 1.72]} />
        </mesh>
        {/* Stacked Firewood Logs */}
        <instancedMesh
          ref={logRef}
          args={[assets.logGeo, assets.logBarkMat, assets.logItems.length]}
          castShadow
        />
        {/* Cut pale end-caps accent rows */}
        {assets.logItems.map((l, idx) =>
          idx % 2 === 0 ? (
            <mesh
              key={`lcap_${idx}`}
              position={[l.x, l.y, l.z + 0.365]}
              material={assets.logFaceMat}
            >
              <circleGeometry args={[0.086, 7]} />
            </mesh>
          ) : null,
        )}
      </group>

      {/* Chopping Stump beside Shed (for Act 4 rift slicing) */}
      <group position={[-3.25, 0, -2.18]} name="chopping_stump">
        <mesh position={[0, 0.3, 0]} castShadow receiveShadow material={assets.barkMat}>
          <cylinderGeometry args={[0.26, 0.31, 0.6, 10]} />
        </mesh>
        <mesh position={[0, 0.605, 0]} rotation={[-Math.PI / 2, 0, 0]} material={assets.logFaceMat}>
          <circleGeometry args={[0.255, 10]} />
        </mesh>
      </group>

      {/* Subtle empty dirt pad where barn stood (visible only after Act 6 sneeze!) */}
      <group position={[4.8, 0.014, -4.2]} rotation={[0, -0.22, 0]} visible={!showRedBarn}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[4.1, 4.6]} />
          <meshStandardMaterial color="#8f754f" roughness={0.98} />
        </mesh>
      </group>

      {/* Bright Red Wooden Barn with White X-Doors (hidden when showRedBarn === false) */}
      <group
        position={[4.8, 0, -4.2]}
        rotation={[0, -0.22, 0]}
        visible={showRedBarn}
        name="red_wooden_barn"
      >
        {/* Foundation */}
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow material={assets.stoneMat}>
          <boxGeometry args={[3.85, 0.28, 4.32]} />
        </mesh>

        {/* Main gambrel red body */}
        <mesh
          geometry={assets.barnBodyGeo}
          position={[0, 0.28, 0]}
          castShadow
          receiveShadow
          material={assets.barnRedMat}
        />

        {/* Slate gambrel roof shell */}
        <mesh
          geometry={assets.barnRoofTrimGeo}
          position={[0, 0.28, 0]}
          castShadow
          receiveShadow
          material={assets.slateMat}
        />

        {/* White corner trims */}
        {[-1.82, 1.82].map((bx) =>
          [-2.06, 2.06].map((bz) => (
            <mesh
              key={`bt_${bx}_${bz}`}
              position={[bx, 1.56, bz]}
              castShadow
              material={assets.barnWhiteMat}
            >
              <boxGeometry args={[0.14, 2.6, 0.14]} />
            </mesh>
          )),
        )}

        {/* Iconic Front Double Doors with White X-Bracing */}
        <group position={[0, 1.18, 2.08]}>
          {/* Door recessed frame */}
          <mesh position={[0, 0, -0.02]} material={assets.barnWhiteMat}>
            <boxGeometry args={[2.08, 1.98, 0.08]} />
          </mesh>
          <mesh position={[0, 0, 0.01]} material={assets.barnRedMat}>
            <boxGeometry args={[1.88, 1.82, 0.06]} />
          </mesh>
          {/* Center seam */}
          <mesh position={[0, 0, 0.045]} material={assets.barnWhiteMat}>
            <boxGeometry args={[0.07, 1.86, 0.04]} />
          </mesh>
          {/* Left & Right White X Crossbars */}
          {[-0.47, 0.47].map((dx) => (
            <group key={`bx_${dx}`} position={[dx, 0, 0.045]}>
              <mesh rotation={[0, 0, 0.48]} material={assets.barnWhiteMat}>
                <boxGeometry args={[0.08, 1.88, 0.04]} />
              </mesh>
              <mesh rotation={[0, 0, -0.48]} material={assets.barnWhiteMat}>
                <boxGeometry args={[0.08, 1.88, 0.04]} />
              </mesh>
              <mesh position={[0, 0.9, 0]} material={assets.barnWhiteMat}>
                <boxGeometry args={[0.92, 0.07, 0.04]} />
              </mesh>
              <mesh position={[0, -0.9, 0]} material={assets.barnWhiteMat}>
                <boxGeometry args={[0.92, 0.07, 0.04]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Hayloft window + white X-trim */}
        <group position={[0, 3.22, 2.07]}>
          <mesh material={assets.barnWhiteMat}>
            <boxGeometry args={[1.02, 0.94, 0.08]} />
          </mesh>
          <mesh position={[0, 0, 0.025]} material={assets.timberMat}>
            <boxGeometry args={[0.84, 0.76, 0.05]} />
          </mesh>
          <mesh position={[0, 0, 0.05]} rotation={[0, 0, 0.78]} material={assets.barnWhiteMat}>
            <boxGeometry args={[0.06, 0.96, 0.03]} />
          </mesh>
          <mesh position={[0, 0, 0.05]} rotation={[0, 0, -0.78]} material={assets.barnWhiteMat}>
            <boxGeometry args={[0.06, 0.96, 0.03]} />
          </mesh>
        </group>

        {/* Roof Cupola */}
        <group position={[0, 5.26, 0]}>
          <mesh castShadow material={assets.barnRedMat}>
            <boxGeometry args={[0.78, 0.62, 0.78]} />
          </mesh>
          <mesh position={[0, 0, 0.4]} material={assets.barnWhiteMat}>
            <boxGeometry args={[0.42, 0.36, 0.05]} />
          </mesh>
          <mesh position={[0, 0.56, 0]} rotation={[0, Math.PI / 4, 0]} castShadow material={assets.slateMat}>
            <coneGeometry args={[0.72, 0.54, 4]} />
          </mesh>
          <mesh position={[0, 0.95, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 0.42, 6]} />
            <meshStandardMaterial color="#e0b248" metalness={0.8} roughness={0.28} />
          </mesh>
        </group>

        {/* Golden Hay Bale next to barn */}
        <mesh position={[-2.2, 0.35, 1.35]} rotation={[0, 0.3, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[0.36, 0.36, 0.78, 12]} />
          <meshStandardMaterial color="#dbb454" roughness={0.94} />
        </mesh>
      </group>

      {/* Alpha-Cut Pine & Blossom Trees (ZERO plastic ball spheres) */}
      <group name="alpha_cut_trees">
        {TREE_PLACEMENTS.map((tp, idx) => (
          <group
            key={`tree_${idx}`}
            ref={(el) => {
              treeGroupRefs.current[idx] = el;
            }}
            position={[tp.x, tp.y, tp.z]}
            scale={[tp.scale, tp.scale, tp.scale]}
          >
            {tp.kind === 'pine' ? (
              <>
                <mesh position={[0, 1.35, 0]} castShadow receiveShadow material={assets.barkMat}>
                  <cylinderGeometry args={[0.11, 0.25, 2.7, 7]} />
                </mesh>
                {/* 4 stacked radial whorls of alpha-cut pine bough cards */}
                {[
                  [1.25, 2.55, 2.45, 5, 0.42],
                  [2.05, 2.1, 2.05, 5, 0.38],
                  [2.78, 1.62, 1.62, 4, 0.32],
                  [3.38, 1.12, 1.18, 4, 0.24],
                ].map(([yPos, w, h, cnt, pitch], tier) =>
                  Array.from({length: cnt}).map((_, cIdx) => {
                    const ang = (cIdx / cnt) * Math.PI * 2 + tier * 0.65;
                    return (
                      <group key={`pc_${tier}_${cIdx}`} position={[0, yPos, 0]} rotation={[0, ang, 0]}>
                        <mesh
                          rotation={[-pitch, 0, 0]}
                          geometry={assets.cardGeo}
                          material={assets.pineMats[tp.variant]}
                          scale={[w, h, 1]}
                        />
                      </group>
                    );
                  }),
                )}
              </>
            ) : (
              <>
                {/* Blossom tree trunk + forked limbs */}
                <mesh position={[0, 0.95, 0]} castShadow receiveShadow material={assets.barkMat}>
                  <cylinderGeometry args={[0.16, 0.28, 1.9, 8]} />
                </mesh>
                <mesh
                  position={[-0.36, 1.85, 0.14]}
                  rotation={[0.25, 0.2, 0.56]}
                  castShadow
                  material={assets.barkMat}
                >
                  <cylinderGeometry args={[0.07, 0.13, 1.25, 7]} />
                </mesh>
                <mesh
                  position={[0.38, 1.82, -0.1]}
                  rotation={[-0.18, -0.2, -0.58]}
                  castShadow
                  material={assets.barkMat}
                >
                  <cylinderGeometry args={[0.07, 0.13, 1.22, 7]} />
                </mesh>
                {/* Cloud of intersecting alpha-cut blossom sprig cards */}
                {[
                  [0, 1.78, 0, 2.5, 2.2, 0.18, 0],
                  [0, 1.72, 0, 2.4, 2.1, -0.15, Math.PI * 0.5],
                  [-0.78, 1.65, 0.35, 1.85, 1.68, 0.32, 0.7],
                  [0.75, 1.62, -0.28, 1.85, 1.68, -0.28, 2.3],
                  [0.12, 2.18, 0.42, 1.9, 1.6, 0.48, 1.15],
                  [-0.15, 2.14, -0.45, 1.9, 1.6, -0.42, 2.85],
                ].map(([cx, cy, cz, w, h, rx, ry], ci) => (
                  <group key={`bc_${ci}`} position={[cx, cy, cz]} rotation={[0, ry, 0]}>
                    <mesh
                      rotation={[rx, 0, 0]}
                      geometry={assets.cardGeo}
                      material={assets.blossomMats[tp.variant]}
                      scale={[w, h, 1]}
                    />
                  </group>
                ))}
              </>
            )}
          </group>
        ))}
      </group>
    </group>
  );
};
