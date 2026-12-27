import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {createFoliageTexture} from '../../../world/premium/AlphaCutFoliage';
import {dkdMulberry32} from '../timeline';

export interface AcademyPlazaStatueProps {
  visible?: boolean;
  tSec: number;
}

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function makePlazaTileTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(7101);

  ctx.fillStyle = '#efe8d8';
  ctx.fillRect(0, 0, size, size);

  const cells = 8;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const isAlt = (x + y) % 2 === 0;
      const base = isAlt ? '#f2ece0' : '#d8ece2';
      ctx.fillStyle = base;
      ctx.fillRect(x * step + 4, y * step + 4, step - 8, step - 8);

      // Subtle marble veining
      ctx.strokeStyle = isAlt ? 'rgba(182, 174, 158, 0.28)' : 'rgba(34, 102, 74, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const vx0 = x * step + 10 + rng() * (step * 0.4);
      const vy0 = y * step + 8;
      ctx.moveTo(vx0, vy0);
      ctx.bezierCurveTo(
        vx0 + (rng() - 0.5) * 44,
        vy0 + step * 0.35,
        vx0 + (rng() - 0.5) * 48,
        vy0 + step * 0.65,
        x * step + 14 + rng() * (step - 28),
        y * step + step - 10,
      );
      ctx.stroke();

      // Gold corner diamond inlay
      ctx.fillStyle = isAlt ? '#d9b452' : '#256b50';
      const cx = x * step;
      const cy = y * step;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 11, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 11, cy);
      ctx.closePath();
      ctx.fill();

      // Grout seams
      ctx.strokeStyle = '#c4bba7';
      ctx.lineWidth = 4;
      ctx.strokeRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  return finalizeTex(c, 5, 5);
}

function makePlazaMedallionTexture(): THREE.CanvasTexture {
  const s = 1024;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const half = s / 2;

  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = '#1e5b44';
  ctx.beginPath();
  ctx.arc(half, half, 492, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#e8c04d';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.arc(half, half, 472, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f5f0e2';
  ctx.beginPath();
  ctx.arc(half, half, 434, 0, Math.PI * 2);
  ctx.fill();

  // Radiating golden compass rays
  ctx.fillStyle = '#d9ae40';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const len = i % 2 === 0 ? 426 : 330;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a - 0.08) * 185, half + Math.sin(a - 0.08) * 185);
    ctx.lineTo(half + Math.cos(a) * len, half + Math.sin(a) * len);
    ctx.lineTo(half + Math.cos(a + 0.08) * 185, half + Math.sin(a + 0.08) * 185);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#256b50';
  ctx.beginPath();
  ctx.arc(half, half, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0cc60';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(half, half, 224, 0, Math.PI * 2);
  ctx.stroke();

  return finalizeTex(c);
}

function makeSunBannerTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 640;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#184b38');
  grad.addColorStop(0.5, '#1f6c4f');
  grad.addColorStop(1, '#133b2c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Ornate gold border trim
  ctx.strokeStyle = '#ecc550';
  ctx.lineWidth = 14;
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.lineWidth = 4;
  ctx.strokeRect(30, 30, w - 60, h - 60);

  // Radiant golden sun emblem
  const cx = w / 2;
  const cy = h * 0.38;
  ctx.fillStyle = '#f4cf5c';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const outer = i % 2 === 0 ? 84 : 62;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - 0.14) * 32, cy + Math.sin(a - 0.14) * 32);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.lineTo(cx + Math.cos(a + 0.14) * 32, cy + Math.sin(a + 0.14) * 32);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#fff0a4';
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c59224';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Academy bottom chevron ornament
  ctx.strokeStyle = '#ecc550';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(56, 468);
  ctx.lineTo(cx, 534);
  ctx.lineTo(w - 56, 468);
  ctx.stroke();

  return finalizeTex(c);
}

function makeMarbleFacadeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(7104);

  ctx.fillStyle = '#f3eee2';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle ashlar stone blocks
  const rows = 8;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 64;
    ctx.strokeStyle = '#d9d1c0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(512, r * rh);
    ctx.stroke();
    for (let x = offset; x < 512; x += 128) {
      const shade = Math.floor((rng() - 0.5) * 10);
      ctx.fillStyle = `rgb(${242 + shade}, ${237 + shade}, ${225 + shade})`;
      ctx.fillRect(x + 2, r * rh + 2, 124, rh - 4);
      ctx.strokeRect(x, r * rh, 128, rh);
    }
  }
  return finalizeTex(c, 3, 2);
}

function makeOrionPlaqueTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1d543f';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#f0c74d';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffe588';
  ctx.font = 'bold 74px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ORION', 256, 108);
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillStyle = '#e7d5a8';
  ctx.fillText('HERO OF THE REALM', 256, 152);
  return finalizeTex(c);
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vDir;

  float sHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
      mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    vec3 horizon = vec3(1.0, 0.93, 0.80);
    vec3 mid = vec3(0.46, 0.76, 0.96);
    vec3 zenith = vec3(0.18, 0.49, 0.84);
    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.34, h));
    col = mix(col, zenith, smoothstep(0.28, 0.92, h));

    // Sunlit glow behind palace crown
    vec3 sunDir = normalize(vec3(0.32, 0.56, -0.76));
    float sDot = max(dot(normalize(vDir), sunDir), 0.0);
    col += vec3(1.0, 0.94, 0.74) * (pow(sDot, 10.0) * 0.35 + pow(sDot, 160.0) * 1.15);

    // Drifting sunlit cumulus cloud puffs
    if (vDir.y > 0.04) {
      vec2 cuv = vDir.xz / (vDir.y + 0.22) * 1.45 + vec2(uTime * 0.012, -uTime * 0.005);
      float n = sNoise(cuv * 1.8) * 0.58 + sNoise(cuv * 3.7 + 4.2) * 0.28 + sNoise(cuv * 7.2) * 0.14;
      float cloud = smoothstep(0.56, 0.80, n) * smoothstep(0.04, 0.24, vDir.y) * 0.82;
      vec3 cCol = mix(vec3(0.88, 0.93, 0.99), vec3(1.0, 0.99, 0.95), smoothstep(0.56, 0.84, n));
      col = mix(col, cCol, cloud);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATERFALL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATERFALL_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  float wHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.3);
    return fract(p.x * p.y);
  }

  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
      mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float s1 = wNoise(vec2(vUv.x * 10.0, vUv.y * 4.2 + uTime * 2.4));
    float s2 = wNoise(vec2(vUv.x * 20.0 + 3.4, vUv.y * 8.4 + uTime * 3.8));
    float streak = s1 * 0.6 + s2 * 0.4;
    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float crest = smoothstep(0.80, 0.99, vUv.y) * 0.6;
    float splash = (1.0 - smoothstep(0.0, 0.22, vUv.y)) * 0.88;
    float foam = clamp(smoothstep(0.42, 0.78, streak) * 0.75 + crest + splash, 0.0, 1.0);
    vec3 col = mix(vec3(0.22, 0.64, 0.92), vec3(0.92, 0.98, 1.0), foam);
    float alpha = clamp(edgeFade * (0.76 + foam * 0.22), 0.0, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

const BASIN_WATER_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ring1 = 0.5 + 0.5 * sin(r * 22.0 - uTime * 3.8);
    float ring2 = 0.5 + 0.5 * sin((p.x * 10.0 + p.y * 6.0) + uTime * 2.1);
    float foam = smoothstep(0.86, 0.98, ring1) * (1.0 - r * 0.7) * 0.45 + smoothstep(0.88, 1.0, r) * 0.3;
    vec3 col = mix(vec3(0.14, 0.52, 0.80), vec3(0.42, 0.82, 0.96), ring2 * 0.4 + (1.0 - r) * 0.35);
    col = mix(col, vec3(0.95, 0.99, 1.0), clamp(foam, 0.0, 0.8));
    gl_FragColor = vec4(col, 0.92);
  }
`;

function createOnionDomeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const profile: Array<[number, number]> = [
    [0.0, 0.0],
    [0.72, 0.0],
    [0.86, 0.16],
    [1.06, 0.44],
    [1.08, 0.74],
    [0.92, 1.06],
    [0.64, 1.38],
    [0.34, 1.66],
    [0.14, 1.98],
    [0.06, 2.38],
    [0.015, 2.84],
    [0.0, 2.95],
  ];
  for (const [r, y] of profile) pts.push(new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, 32);
}

function createCapeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1.72, 3.85, 8, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = 1 - (y + 1.925) / 3.85; // 0 top -> 1 hem
    const flare = 0.72 + v * 0.65;
    pos.setX(i, x * flare);
    pos.setZ(i, -0.18 - v * 1.15 - Math.cos((x / 1.0) * Math.PI * 0.8) * (0.14 + v * 0.22));
  }
  geo.computeVertexNormals();
  return geo;
}

export const AcademyPlazaStatue: React.FC<AcademyPlazaStatueProps> = ({
  visible = true,
  tSec,
}) => {
  const assets = useMemo(() => {
    const tileTex = makePlazaTileTexture();
    const medallionTex = makePlazaMedallionTexture();
    const bannerTex = makeSunBannerTexture();
    const facadeTex = makeMarbleFacadeTexture();
    const plaqueTex = makeOrionPlaqueTexture();
    const blossomTex = createFoliageTexture('blossom', 7201);
    const pineTex = createFoliageTexture('pine', 7202);

    const onionGeo = createOnionDomeGeometry();
    const capeGeo = createCapeGeometry();
    const plinthGeo = new RoundedBoxGeometry(4.4, 0.52, 4.4, 3, 0.08);
    const torsoGeo = new RoundedBoxGeometry(1.22, 1.48, 0.72, 4, 0.24);
    const archGeo = new THREE.TorusGeometry(3.4, 0.48, 16, 36, Math.PI);

    // Gently arcing waterfall plane
    const wfGeo = new THREE.PlaneGeometry(5.6, 7.6, 8, 16);
    const wfPos = wfGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wfPos.count; i++) {
      const py = wfPos.getY(i);
      const topT = (py + 3.8) / 7.6;
      wfPos.setZ(i, (1 - topT * topT) * 1.15);
    }
    wfGeo.computeVertexNormals();

    const bannerGeo = new THREE.PlaneGeometry(1.35, 3.8, 4, 10);

    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {uTime: {value: 0}},
    });

    const wfMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERT,
      fragmentShader: WATERFALL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {uTime: {value: 0}},
    });

    const basinMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERT,
      fragmentShader: BASIN_WATER_FRAG,
      transparent: true,
      uniforms: {uTime: {value: 0}},
    });

    const marbleMat = new THREE.MeshStandardMaterial({
      map: facadeTex,
      color: '#fbf8f0',
      roughness: 0.44,
      metalness: 0.06,
    });
    const whiteTrimMat = new THREE.MeshStandardMaterial({
      color: '#f7f4ec',
      roughness: 0.36,
      metalness: 0.08,
    });
    const emeraldMat = new THREE.MeshStandardMaterial({
      color: '#1f6a4f',
      roughness: 0.34,
      metalness: 0.22,
    });
    const emeraldRoofMat = new THREE.MeshStandardMaterial({
      color: '#175940',
      roughness: 0.28,
      metalness: 0.32,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#f0be3c',
      roughness: 0.22,
      metalness: 0.88,
      emissive: '#4d3200',
      emissiveIntensity: 0.14,
    });
    const statueGoldMat = new THREE.MeshStandardMaterial({
      color: '#ffd24d',
      roughness: 0.16,
      metalness: 0.92,
      emissive: '#784e00',
      emissiveIntensity: 0.24,
    });
    const bladeGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff6be',
      emissive: '#ffdf6b',
      emissiveIntensity: 1.45,
      roughness: 0.12,
      metalness: 0.55,
    });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: '#256078',
      emissive: '#1e5c6b',
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.72,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const blossomMat = new THREE.MeshStandardMaterial({
      map: blossomTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
    });
    const pineMat = new THREE.MeshStandardMaterial({
      map: pineTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.82,
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#5a3d2e',
      roughness: 0.9,
    });

    const rng = dkdMulberry32(7299);
    const motes: Array<{x: number; y: number; z: number; phase: number; r: number}> = [];
    for (let i = 0; i < 24; i++) {
      motes.push({
        x: (rng() - 0.5) * 18,
        y: 1.5 + rng() * 11.5,
        z: -12 + rng() * 16,
        phase: rng() * Math.PI * 2,
        r: 0.05 + rng() * 0.06,
      });
    }

    return {
      tileTex,
      medallionTex,
      bannerTex,
      facadeTex,
      plaqueTex,
      blossomTex,
      pineTex,
      onionGeo,
      capeGeo,
      plinthGeo,
      torsoGeo,
      archGeo,
      wfGeo,
      bannerGeo,
      skyMat,
      wfMat,
      basinMat,
      marbleMat,
      whiteTrimMat,
      emeraldMat,
      emeraldRoofMat,
      goldMat,
      statueGoldMat,
      bladeGlowMat,
      windowGlassMat,
      bannerMat,
      blossomMat,
      pineMat,
      trunkMat,
      motes,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.tileTex.dispose();
      assets.medallionTex.dispose();
      assets.bannerTex.dispose();
      assets.facadeTex.dispose();
      assets.plaqueTex.dispose();
      assets.blossomTex.dispose();
      assets.pineTex.dispose();
      assets.onionGeo.dispose();
      assets.capeGeo.dispose();
      assets.plinthGeo.dispose();
      assets.torsoGeo.dispose();
      assets.archGeo.dispose();
      assets.wfGeo.dispose();
      assets.bannerGeo.dispose();
      assets.skyMat.dispose();
      assets.wfMat.dispose();
      assets.basinMat.dispose();
      assets.marbleMat.dispose();
      assets.whiteTrimMat.dispose();
      assets.emeraldMat.dispose();
      assets.emeraldRoofMat.dispose();
      assets.goldMat.dispose();
      assets.statueGoldMat.dispose();
      assets.bladeGlowMat.dispose();
      assets.windowGlassMat.dispose();
      assets.bannerMat.dispose();
      assets.blossomMat.dispose();
      assets.pineMat.dispose();
      assets.trunkMat.dispose();
    };
  }, [assets]);

  assets.skyMat.uniforms.uTime.value = tSec;
  assets.wfMat.uniforms.uTime.value = tSec;
  assets.basinMat.uniforms.uTime.value = tSec;
  assets.bladeGlowMat.emissiveIntensity = 1.3 + Math.sin(tSec * 2.4) * 0.28;

  const breezeAngle = Math.sin(tSec * 1.4) * 0.06;

  return (
    <group visible={visible} name="academy_plaza_statue">
      {/* Sunlit Cerulean Sky Dome */}
      <mesh material={assets.skyMat}>
        <sphereGeometry args={[88, 32, 24]} />
      </mesh>

      {/* Grand Tiled Marble & Emerald Plaza Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -6]} receiveShadow>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial map={assets.tileTex} roughness={0.34} metalness={0.08} />
      </mesh>

      {/* Radiating Emerald & Gold Compass Medallion under Statue */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -5.5]} receiveShadow>
        <planeGeometry args={[12.8, 12.8]} />
        <meshStandardMaterial map={assets.medallionTex} transparent roughness={0.28} metalness={0.18} />
      </mesh>

      {/* Approach Carpet Walkway */}
      <mesh position={[0, 0.01, 4.2]} receiveShadow>
        <boxGeometry args={[4.4, 0.02, 12]} />
        <meshStandardMaterial color="#1f6a4f" roughness={0.72} />
      </mesh>
      <mesh position={[-2.28, 0.012, 4.2]}>
        <boxGeometry args={[0.18, 0.024, 12]} />
        <meshStandardMaterial color="#ecc44e" roughness={0.26} metalness={0.75} />
      </mesh>
      <mesh position={[2.28, 0.012, 4.2]}>
        <boxGeometry args={[0.18, 0.024, 12]} />
        <meshStandardMaterial color="#ecc44e" roughness={0.26} metalness={0.75} />
      </mesh>

      {/* =================== TOWER-TALL GOLDEN ORION STATUE =================== */}
      <group position={[0, 0, -5.5]} name="orion_golden_statue">
        {/* Grand Stepped Marble Pedestal */}
        <mesh geometry={assets.plinthGeo} material={assets.whiteTrimMat} position={[0, 0.26, 0]} receiveShadow castShadow />
        <mesh position={[0, 0.72, 0]} material={assets.emeraldMat} receiveShadow castShadow>
          <boxGeometry args={[3.75, 0.42, 3.75]} />
        </mesh>
        <mesh position={[0, 1.56, 0]} material={assets.marbleMat} castShadow receiveShadow>
          <boxGeometry args={[3.15, 1.28, 3.15]} />
        </mesh>
        {/* Engraved Orion Plaque on front face */}
        <mesh position={[0, 1.56, 1.60]}>
          <planeGeometry args={[2.35, 0.88]} />
          <meshStandardMaterial map={assets.plaqueTex} roughness={0.28} metalness={0.45} />
        </mesh>
        {/* Pedestal Top Cornice & Gold Rim */}
        <mesh position={[0, 2.28, 0]} material={assets.whiteTrimMat} castShadow receiveShadow>
          <boxGeometry args={[3.55, 0.24, 3.55]} />
        </mesh>
        <mesh position={[0, 2.43, 0]} material={assets.goldMat} castShadow>
          <boxGeometry args={[3.22, 0.09, 3.22]} />
        </mesh>
        {/* Four Corner Pedestal Finial Urns */}
        {([-1.95, 1.95] as const).map((cx) =>
          ([-1.95, 1.95] as const).map((cz) => (
            <group key={`${cx}_${cz}`} position={[cx, 0.52, cz]}>
              <mesh material={assets.whiteTrimMat} position={[0, 0.32, 0]} castShadow>
                <cylinderGeometry args={[0.24, 0.30, 0.64, 12]} />
              </mesh>
              <mesh material={assets.goldMat} position={[0, 0.72, 0]}>
                <sphereGeometry args={[0.20, 14, 12]} />
              </mesh>
            </group>
          )),
        )}

        {/* Solid Gold Hero Orion Figure (~6.2m figure + sword rising to y = 14.2m!) */}
        <group position={[0, 2.46, 0]} scale={[1.18, 1.18, 1.18]}>
          {/* Solid Gold Foot Plate */}
          <mesh position={[0, 0.09, 0]} material={assets.statueGoldMat} castShadow>
            <cylinderGeometry args={[1.18, 1.32, 0.18, 16]} />
          </mesh>

          {/* Heroic Straddling Armored Legs */}
          <group position={[-0.38, 0.16, 0.08]} rotation={[0.04, 0.08, 0.06]}>
            <mesh position={[0, 0.85, 0]} material={assets.statueGoldMat} castShadow>
              <cylinderGeometry args={[0.24, 0.20, 1.65, 12]} />
            </mesh>
            <mesh position={[0, 1.62, 0.08]} material={assets.goldMat}>
              <sphereGeometry args={[0.25, 12, 10]} />
            </mesh>
            <mesh position={[0, 0.12, 0.14]} material={assets.statueGoldMat} castShadow>
              <boxGeometry args={[0.38, 0.22, 0.62]} />
            </mesh>
          </group>
          <group position={[0.38, 0.16, -0.06]} rotation={[-0.06, -0.1, -0.06]}>
            <mesh position={[0, 0.85, 0]} material={assets.statueGoldMat} castShadow>
              <cylinderGeometry args={[0.24, 0.20, 1.65, 12]} />
            </mesh>
            <mesh position={[0, 1.62, 0.08]} material={assets.goldMat}>
              <sphereGeometry args={[0.25, 12, 10]} />
            </mesh>
            <mesh position={[0, 0.12, 0.14]} material={assets.statueGoldMat} castShadow>
              <boxGeometry args={[0.38, 0.22, 0.62]} />
            </mesh>
          </group>

          {/* Armored Tassets & Waist Belt */}
          <mesh position={[0, 2.08, 0]} material={assets.goldMat} castShadow>
            <cylinderGeometry args={[0.62, 0.78, 0.56, 12]} />
          </mesh>
          <mesh position={[0, 2.38, 0]} material={assets.statueGoldMat}>
            <torusGeometry args={[0.58, 0.1, 10, 24]} />
          </mesh>

          {/* Broad Sculpted Cuirass Torso */}
          <mesh geometry={assets.torsoGeo} material={assets.statueGoldMat} position={[0, 3.12, 0]} castShadow />
          {/* Chest Sun Crest */}
          <mesh position={[0, 3.32, 0.39]} material={assets.bladeGlowMat}>
            <octahedronGeometry args={[0.22, 0]} />
          </mesh>

          {/* Sweeping Sculpted Gold Cape (attached cleanly at shoulders) */}
          <mesh geometry={assets.capeGeo} position={[0, 1.72, -0.26]} material={assets.goldMat} castShadow />

          {/* Layered Shoulder Pauldrons */}
          <mesh position={[-0.86, 3.68, 0]} rotation={[0, 0, 0.25]} material={assets.statueGoldMat} castShadow>
            <sphereGeometry args={[0.40, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
          </mesh>
          <mesh position={[0.86, 3.68, 0]} rotation={[0, 0, -0.25]} material={assets.statueGoldMat} castShadow>
            <sphereGeometry args={[0.40, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
          </mesh>

          {/* Left Arm resting boldly on hip */}
          <group position={[-0.88, 3.55, 0]} rotation={[0.18, 0, 0.52]}>
            <mesh position={[0, -0.52, 0]} material={assets.statueGoldMat} castShadow>
              <cylinderGeometry args={[0.18, 0.16, 1.0, 10]} />
            </mesh>
            <group position={[0, -1.0, 0]} rotation={[-0.35, 0, -0.95]}>
              <mesh position={[0, -0.44, 0]} material={assets.statueGoldMat} castShadow>
                <cylinderGeometry args={[0.15, 0.14, 0.88, 10]} />
              </mesh>
              <mesh position={[0, -0.9, 0]} material={assets.statueGoldMat}>
                <sphereGeometry args={[0.17, 10, 10]} />
              </mesh>
            </group>
          </group>

          {/* Right Arm Raised STRAIGHT UP Holding Radiant Sword */}
          <group position={[0.84, 3.65, 0.08]} rotation={[-0.08, 0, -0.14]}>
            <mesh position={[0, 0.92, 0]} material={assets.statueGoldMat} castShadow>
              <cylinderGeometry args={[0.17, 0.21, 1.88, 12]} />
            </mesh>
            <mesh position={[0, 1.92, 0]} material={assets.statueGoldMat}>
              <sphereGeometry args={[0.21, 12, 10]} />
            </mesh>

            {/* TOWERING RADIANT GOLD SWORD */}
            <group position={[0, 2.02, 0]} rotation={[0.04, 0, 0.14]}>
              {/* Pommel & Grip */}
              <mesh position={[0, -0.46, 0]} material={assets.goldMat}>
                <sphereGeometry args={[0.16, 12, 10]} />
              </mesh>
              <mesh position={[0, -0.05, 0]} material={assets.goldMat}>
                <cylinderGeometry args={[0.09, 0.1, 0.72, 10]} />
              </mesh>
              {/* Ornate Crossguard */}
              <mesh position={[0, 0.34, 0]} material={assets.statueGoldMat} castShadow>
                <boxGeometry args={[1.38, 0.18, 0.26]} />
              </mesh>
              <mesh position={[-0.72, 0.36, 0]} material={assets.goldMat}>
                <octahedronGeometry args={[0.18, 0]} />
              </mesh>
              <mesh position={[0.72, 0.36, 0]} material={assets.goldMat}>
                <octahedronGeometry args={[0.18, 0]} />
              </mesh>
              {/* Tapered Radiant Broadsword Blade */}
              <mesh position={[0, 2.15, 0]} material={assets.statueGoldMat} castShadow>
                <boxGeometry args={[0.38, 3.55, 0.1]} />
              </mesh>
              <mesh position={[0, 4.18, 0]} rotation={[0, 0, Math.PI / 4]} material={assets.statueGoldMat}>
                <boxGeometry args={[0.28, 0.28, 0.1]} />
              </mesh>
              {/* Glowing Inner Fuller Strip */}
              <mesh position={[0, 2.18, 0.055]} material={assets.bladeGlowMat}>
                <boxGeometry args={[0.11, 3.35, 0.03]} />
              </mesh>
              <mesh position={[0, 2.18, -0.055]} material={assets.bladeGlowMat}>
                <boxGeometry args={[0.11, 3.35, 0.03]} />
              </mesh>
              {/* Pulsing Heroic Halo Ring */}
              <mesh position={[0, 2.9, 0]} rotation={[0, tSec * 0.6, 0]}>
                <torusGeometry args={[1.05 + Math.sin(tSec * 2.2) * 0.06, 0.035, 8, 36]} />
                <meshBasicMaterial color="#fff1a6" transparent opacity={0.55} />
              </mesh>
            </group>
          </group>

          {/* Noble Head, Circlet Crown & Swept Hair */}
          <group position={[0, 4.24, 0.06]} rotation={[-0.08, 0, 0]}>
            <mesh position={[0, -0.32, 0]} material={assets.statueGoldMat}>
              <cylinderGeometry args={[0.20, 0.24, 0.34, 12]} />
            </mesh>
            <mesh material={assets.statueGoldMat} castShadow>
              <sphereGeometry args={[0.42, 18, 16]} />
            </mesh>
            {/* Heroic swept crest locks */}
            <mesh position={[0, 0.22, -0.14]} rotation={[0.45, 0, 0]} material={assets.goldMat}>
              <coneGeometry args={[0.44, 0.72, 10]} />
            </mesh>
            <mesh position={[-0.28, 0.14, -0.06]} rotation={[0.2, 0, 0.55]} material={assets.goldMat}>
              <coneGeometry args={[0.22, 0.55, 8]} />
            </mesh>
            <mesh position={[0.28, 0.14, -0.06]} rotation={[0.2, 0, -0.55]} material={assets.goldMat}>
              <coneGeometry args={[0.22, 0.55, 8]} />
            </mesh>
            {/* Gold Circlet Crown */}
            <mesh position={[0, 0.18, 0.02]} rotation={[Math.PI / 2, 0, 0]} material={assets.bladeGlowMat}>
              <torusGeometry args={[0.41, 0.055, 8, 24]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* =================== GRAND ROYAL MAGIC ACADEMY PALACE =================== */}
      <group position={[0, 0, -20.2]} name="royal_academy_palace">
        {/* Stepped Palace Terrace Base */}
        <mesh position={[0, 0.45, 2.2]} material={assets.whiteTrimMat} receiveShadow castShadow>
          <boxGeometry args={[36, 0.9, 8.2]} />
        </mesh>
        <mesh position={[0, 0.18, 6.7]} material={assets.whiteTrimMat} receiveShadow>
          <boxGeometry args={[18, 0.36, 1.4]} />
        </mesh>

        {/* Main Palace Body (left & right wings flanking central waterfall archway) */}
        <mesh position={[-11.2, 5.2, 0]} material={assets.marbleMat} castShadow receiveShadow>
          <boxGeometry args={[15.2, 9.6, 5.6]} />
        </mesh>
        <mesh position={[11.2, 5.2, 0]} material={assets.marbleMat} castShadow receiveShadow>
          <boxGeometry args={[15.2, 9.6, 5.6]} />
        </mesh>
        {/* Central Upper Facade Bridge above Waterfall Arch */}
        <mesh position={[0, 9.2, 0]} material={assets.marbleMat} castShadow receiveShadow>
          <boxGeometry args={[9.4, 4.4, 6.4]} />
        </mesh>
        {/* Deep Shadowed Backing Wall inside Arch */}
        <mesh position={[0, 4.2, -1.6]} material={assets.emeraldMat}>
          <boxGeometry args={[8.4, 8.0, 1.2]} />
        </mesh>

        {/* Emerald Frieze Trim Bands */}
        <mesh position={[0, 10.1, 0.2]} material={assets.emeraldMat}>
          <boxGeometry args={[38.2, 0.56, 6.8]} />
        </mesh>
        <mesh position={[0, 11.45, 0.2]} material={assets.goldMat}>
          <boxGeometry args={[9.8, 0.32, 6.7]} />
        </mesh>
        <mesh position={[0, 10.55, 0.2]} material={assets.whiteTrimMat}>
          <boxGeometry args={[38.6, 0.42, 7.1]} />
        </mesh>

        {/* Grand Central Arch Frame */}
        <mesh geometry={assets.archGeo} material={assets.goldMat} position={[0, 4.8, 3.05]} castShadow />
        <mesh geometry={assets.archGeo} material={assets.whiteTrimMat} position={[0, 4.8, 2.75]} scale={[1.08, 1.08, 1.2]} />

        {/* CASCADING BLUE ARCHWAY WATERFALL RIBBON */}
        <mesh geometry={assets.wfGeo} material={assets.wfMat} position={[0, 4.45, 1.65]} renderOrder={4} />
        {/* Marble Basin Pool catching Waterfall */}
        <mesh position={[0, 0.72, 4.1]} material={assets.whiteTrimMat} receiveShadow castShadow>
          <boxGeometry args={[8.6, 0.78, 4.2]} />
        </mesh>
        <mesh position={[0, 1.12, 4.1]} material={assets.goldMat}>
          <boxGeometry args={[8.8, 0.1, 4.4]} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.08, 4.1]} material={assets.basinMat} renderOrder={3}>
          <planeGeometry args={[7.8, 3.4]} />
        </mesh>

        {/* Classical Colonnade Columns along Facade */}
        {([-16.8, -12.8, -8.8, -4.6, 4.6, 8.8, 12.8, 16.8] as const).map((x) => (
          <group key={x} position={[x, 0.9, 3.15]}>
            <mesh position={[0, 4.4, 0]} material={assets.whiteTrimMat} castShadow>
              <cylinderGeometry args={[0.42, 0.50, 8.8, 14]} />
            </mesh>
            <mesh position={[0, 8.85, 0]} material={assets.goldMat}>
              <boxGeometry args={[1.18, 0.36, 1.18]} />
            </mesh>
            <mesh position={[0, 0.22, 0]} material={assets.emeraldMat}>
              <boxGeometry args={[1.22, 0.44, 1.22]} />
            </mesh>
          </group>
        ))}

        {/* Tall Palace Windows */}
        {([-14.8, -10.8, -6.7, 6.7, 10.8, 14.8] as const).map((x) => (
          <group key={`win_${x}`} position={[x, 5.4, 2.86]}>
            <mesh material={assets.windowGlassMat}>
              <boxGeometry args={[1.6, 3.8, 0.14]} />
            </mesh>
            <mesh position={[0, 1.9, 0]} material={assets.windowGlassMat}>
              <circleGeometry args={[0.8, 16, 0, Math.PI]} />
            </mesh>
            <mesh position={[0, 0, 0.08]} material={assets.goldMat}>
              <boxGeometry args={[0.1, 3.8, 0.08]} />
            </mesh>
          </group>
        ))}

        {/* Hanging Emerald Sun Banners on Palace Facade */}
        {([-14.8, -6.7, 6.7, 14.8] as const).map((x, idx) => (
          <group key={`ban_${x}`} position={[x, 9.6, 3.65]}>
            <mesh material={assets.goldMat} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.08, 0.08, 1.75, 10]} />
            </mesh>
            <mesh
              geometry={assets.bannerGeo}
              material={assets.bannerMat}
              position={[0, -1.95, 0.05]}
              rotation={[breezeAngle * (idx % 2 === 0 ? 1 : -1) + 0.05, 0, 0]}
              castShadow
            />
          </group>
        ))}

        {/* Central Drum & GLEAMING GOLDEN ONION DOME */}
        <group position={[0, 11.4, -0.2]}>
          <mesh position={[0, 1.65, 0]} material={assets.whiteTrimMat} castShadow>
            <cylinderGeometry args={[3.45, 3.7, 3.3, 24]} />
          </mesh>
          <mesh position={[0, 3.25, 0]} material={assets.emeraldRoofMat}>
            <cylinderGeometry args={[3.65, 3.55, 0.45, 24]} />
          </mesh>
          <mesh geometry={assets.onionGeo} material={assets.goldMat} position={[0, 3.4, 0]} scale={[3.4, 2.95, 3.4]} castShadow />
          <mesh position={[0, 12.25, 0]} material={assets.bladeGlowMat}>
            <sphereGeometry args={[0.42, 16, 14]} />
          </mesh>
        </group>

        {/* Flanking Mid Golden Onion Domes */}
        {([-9.6, 9.6] as const).map((x) => (
          <group key={`dome_${x}`} position={[x, 10.6, -0.2]}>
            <mesh position={[0, 1.25, 0]} material={assets.whiteTrimMat} castShadow>
              <cylinderGeometry args={[2.3, 2.48, 2.5, 20]} />
            </mesh>
            <mesh position={[0, 2.5, 0]} material={assets.emeraldRoofMat}>
              <cylinderGeometry args={[2.45, 2.38, 0.35, 20]} />
            </mesh>
            <mesh geometry={assets.onionGeo} material={assets.goldMat} position={[0, 2.6, 0]} scale={[2.25, 2.15, 2.25]} castShadow />
          </group>
        ))}

        {/* Outer Corner Tall Turrets with Emerald & Gold Onion Domes */}
        {([-17.8, 17.8] as const).map((x) => (
          <group key={`tur_${x}`} position={[x, 0, 1.4]}>
            <mesh position={[0, 7.6, 0]} material={assets.marbleMat} castShadow receiveShadow>
              <cylinderGeometry args={[2.15, 2.45, 15.2, 20]} />
            </mesh>
            <mesh position={[0, 15.2, 0]} material={assets.emeraldMat}>
              <cylinderGeometry args={[2.38, 2.2, 0.65, 20]} />
            </mesh>
            <mesh geometry={assets.onionGeo} material={assets.goldMat} position={[0, 15.5, 0]} scale={[1.85, 1.95, 1.85]} castShadow />
          </group>
        ))}
      </group>

      {/* Ornamental Plaza Banner Poles & Blossom/Pine Planters */}
      {([-8.5, 8.5] as const).map((x, idx) => (
        <group key={`pole_${x}`}>
          <group position={[x, 0, 0.5]}>
            <mesh position={[0, 0.28, 0]} material={assets.whiteTrimMat} castShadow>
              <cylinderGeometry args={[0.42, 0.55, 0.56, 12]} />
            </mesh>
            <mesh position={[0, 3.8, 0]} material={assets.goldMat} castShadow>
              <cylinderGeometry args={[0.07, 0.09, 6.8, 10]} />
            </mesh>
            <mesh position={[0, 7.35, 0]} material={assets.goldMat}>
              <sphereGeometry args={[0.18, 12, 10]} />
            </mesh>
            <mesh
              geometry={assets.bannerGeo}
              material={assets.bannerMat}
              position={[idx === 0 ? 0.72 : -0.72, 5.15, 0]}
              rotation={[0, 0, breezeAngle * 0.7]}
              scale={[0.88, 0.85, 1]}
              castShadow
            />
          </group>

          {/* Alpha-Cut Ornamental Planter Trees */}
          <group position={[x * 1.18, 0, -9.8]}>
            <mesh position={[0, 0.52, 0]} material={assets.whiteTrimMat} castShadow>
              <cylinderGeometry args={[1.05, 0.82, 1.04, 14]} />
            </mesh>
            <mesh position={[0, 1.06, 0]} material={assets.goldMat}>
              <torusGeometry args={[1.02, 0.08, 8, 20]} />
            </mesh>
            <mesh position={[0, 2.5, 0]} material={assets.trunkMat} castShadow>
              <cylinderGeometry args={[0.16, 0.28, 3.2, 8]} />
            </mesh>
            {[0, Math.PI / 3, (Math.PI * 2) / 3].map((rotY) => (
              <mesh
                key={rotY}
                position={[0, 4.15, 0]}
                rotation={[0, rotY, 0]}
                material={idx === 0 ? assets.blossomMat : assets.pineMat}
              >
                <planeGeometry args={[4.4, 4.4]} />
              </mesh>
            ))}
          </group>
        </group>
      ))}

      {/* Subtle Floating Sun-Mote Particles */}
      {assets.motes.map((m, i) => (
        <mesh
          key={i}
          position={[
            m.x + Math.sin(tSec * 0.5 + m.phase) * 0.35,
            m.y + Math.sin(tSec * 0.75 + m.phase * 1.3) * 0.25,
            m.z,
          ]}
        >
          <sphereGeometry args={[m.r, 6, 6]} />
          <meshBasicMaterial color="#fff3b5" transparent opacity={0.55 + Math.sin(tSec * 1.6 + m.phase) * 0.25} />
        </mesh>
      ))}
    </group>
  );
};
