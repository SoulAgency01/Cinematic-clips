import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {createFoliageTexture} from '../../../world/premium/AlphaCutFoliage';
import {clamp01, dkdMulberry32} from '../timeline';

export interface AcademyExamArenaProps {
  visible?: boolean;
  tSec: number;
  grassCharred?: number;
  wallAndMountainErased?: number;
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

function makeExamTileTexture(): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7dfc9';
  ctx.fillRect(0, 0, s, s);
  const cells = 4;
  const step = s / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const emerald = (x + y) % 2 === 0;
      ctx.fillStyle = emerald ? '#206349' : '#ebe4d2';
      ctx.fillRect(x * step + 5, y * step + 5, step - 10, step - 10);
      ctx.strokeStyle = '#d9b34a';
      ctx.lineWidth = 4;
      ctx.strokeRect(x * step + 10, y * step + 10, step - 20, step - 20);
      if (emerald) {
        ctx.fillStyle = '#e6c04f';
        ctx.beginPath();
        ctx.moveTo(x * step + step / 2, y * step + 34);
        ctx.lineTo(x * step + step - 34, y * step + step / 2);
        ctx.lineTo(x * step + step / 2, y * step + step - 34);
        ctx.lineTo(x * step + 34, y * step + step / 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  return finalizeTex(c, 5, 4);
}

function makeStripeTentTexture(primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const stripes = 12;
  const sw = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? primaryHex : secondaryHex;
    ctx.fillRect(i * sw, 0, sw + 1, 256);
  }
  // Decorative bottom gold trim
  ctx.fillStyle = '#e5be4d';
  ctx.fillRect(0, 232, 512, 24);
  return finalizeTex(c);
}

function makeDirtGroundTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(8201);
  ctx.fillStyle = '#c97b3a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 4 + rng() * 20;
    const pick = rng();
    ctx.fillStyle =
      pick > 0.65 ? 'rgba(222,148,78,0.32)' : pick > 0.3 ? 'rgba(166,92,38,0.28)' : 'rgba(130,68,26,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, 4, 4);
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
  float h2(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 39.2);
    return fract(p.x * p.y);
  }
  float n2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + vec2(1,1)), f.x), f.y);
  }
  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    vec3 col = mix(vec3(1.0, 0.94, 0.82), vec3(0.49, 0.78, 0.96), smoothstep(0.0, 0.32, h));
    col = mix(col, vec3(0.20, 0.50, 0.85), smoothstep(0.28, 0.92, h));
    if (vDir.y > 0.03) {
      vec2 cuv = vDir.xz / (vDir.y + 0.24) * 1.4 + vec2(uTime * 0.01, 0.0);
      float cn = n2(cuv * 1.9) * 0.6 + n2(cuv * 4.1 + 2.3) * 0.4;
      float cl = smoothstep(0.55, 0.78, cn) * smoothstep(0.03, 0.2, vDir.y) * 0.78;
      col = mix(col, vec3(0.99, 0.99, 0.96), cl);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const LAWN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAWN_FRAG = /* glsl */ `
  uniform float uCharred;
  varying vec2 vUv;

  float gHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.7);
    return fract(p.x * p.y);
  }
  float gNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x),
      mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float fine = gNoise(p * 11.0) * 0.55 + gNoise(p * 26.0) * 0.45;
    vec3 lushGrass = mix(vec3(0.24, 0.54, 0.19), vec3(0.42, 0.72, 0.27), fine);
    vec3 singeBrown = vec3(0.32, 0.20, 0.11);
    vec3 sootBlack = mix(vec3(0.07, 0.06, 0.065), vec3(0.14, 0.12, 0.12), fine);

    // Progressive scorching radiating outward around center of target lawn
    float jitter = (gNoise(p * 5.8) - 0.5) * 0.18;
    float radiusBurn = uCharred * 1.16;
    float dist = r + jitter;
    float charMask = smoothstep(radiusBurn, radiusBurn - 0.22, dist);
    float rimMask = smoothstep(radiusBurn + 0.12, radiusBurn - 0.06, dist) * (1.0 - charMask);

    vec3 col = mix(lushGrass, singeBrown, rimMask * 0.85 * step(0.02, uCharred));
    col = mix(col, sootBlack, charMask * step(0.01, uCharred));

    // Faint cooling orange ember fringe while actively burning (avoid pow(negative, 2.0))
    float activeGlow = smoothstep(0.02, 0.18, uCharred) * (1.0 - smoothstep(0.75, 1.0, uCharred));
    float emberOffset = (dist - radiusBurn + 0.08) * 14.0;
    float emberBand = exp(-(emberOffset * emberOffset)) * activeGlow;
    col += vec3(1.0, 0.36, 0.06) * emberBand * 0.7;

    float edgeAlpha = 1.0 - smoothstep(0.92, 1.0, r);
    gl_FragColor = vec4(col, edgeAlpha);
  }
`;

const ERASE_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vColor;
  void main() {
    #ifdef USE_COLOR
      vColor = color;
    #else
      vColor = vec3(1.0);
    #endif
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ERASE_FRAG = /* glsl */ `
  uniform float uErase;
  uniform vec3 uBaseColor;
  uniform int uUseVertexColor;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vColor;

  void main() {
    // Expand a crisp void-cut beam corridor from target [0, 3.0, -14.0] backwards
    float dx = abs(vWorldPos.x) * 0.72;
    float dy = max(0.0, vWorldPos.y - 3.2) * 0.36;
    float metric = length(vec2(dx, dy));
    float cutRadius = uErase * 19.5;
    if (uErase > 0.005 && metric < cutRadius) discard;

    vec3 lightDir = normalize(vec3(0.45, 0.72, 0.52));
    float ndl = max(dot(normalize(vNormal), lightDir), 0.0);
    vec3 surf = uUseVertexColor == 1 ? vColor : uBaseColor;
    vec3 col = surf * (0.46 + 0.58 * ndl);

    // Subtle glowing lavender-white erasure edge while vanishing
    if (uErase > 0.01 && uErase < 0.98) {
      float rim = 1.0 - smoothstep(0.0, 1.35, abs(metric - cutRadius));
      col = mix(col, vec3(0.92, 0.84, 1.0), rim * 0.92);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createJaggedMountainGeometry(
  radius: number,
  height: number,
  seed: number,
  snowRatio = 0.54,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 18, 12);
  geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const rng = dkdMulberry32(seed);
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = y / height;
    const angle = Math.atan2(z, x);

    // Dramatic alpine ridge crags
    const ridge = Math.sin(angle * 5.0 + seed) * 0.16 + Math.cos(angle * 9.0 - seed * 0.5) * 0.09;
    if (t > 0.04 && t < 0.96) {
      const jitter = 1.0 + ridge + (rng() - 0.5) * 0.16 * (1 - t * 0.35);
      x *= jitter;
      z *= jitter * 0.68; // Slightly wider east-west cliff face
      y += (rng() - 0.5) * 0.55 * (1 - t);
    }
    pos.setXYZ(i, x, y, z);

    // Vertex-colored rock -> pine foothill -> crisp snow cap
    const snowLine = snowRatio + Math.sin(angle * 6.0 + seed * 0.7) * 0.07;
    if (t >= snowLine) {
      c.set(t > 0.8 ? '#f4f8ff' : '#dce6f4');
    } else if (t > snowLine - 0.14) {
      c.set('#6a7284');
    } else if (t > 0.18) {
      c.set('#4c5566');
    } else {
      c.set('#42593e');
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export const AcademyExamArena: React.FC<AcademyExamArenaProps> = ({
  visible = true,
  tSec,
  grassCharred = 0,
  wallAndMountainErased = 0,
}) => {
  const cVal = clamp01(grassCharred);
  const eVal = clamp01(wallAndMountainErased);

  const assets = useMemo(() => {
    const tileTex = makeExamTileTexture();
    const tentTexEmerald = makeStripeTentTexture('#1f6a4f', '#f7f1e1');
    const tentTexGold = makeStripeTentTexture('#c89222', '#faf4e6');
    const dirtTex = makeDirtGroundTexture();
    const pineTex = createFoliageTexture('pine', 8222);
    const blossomTex = createFoliageTexture('blossom', 8223);

    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {uTime: {value: 0}},
    });

    const lawnMat = new THREE.ShaderMaterial({
      vertexShader: LAWN_VERT,
      fragmentShader: LAWN_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {uCharred: {value: 0}},
    });

    const mountainEraseMat = new THREE.ShaderMaterial({
      vertexShader: ERASE_VERT,
      fragmentShader: ERASE_FRAG,
      vertexColors: true,
      uniforms: {
        uErase: {value: 0},
        uBaseColor: {value: new THREE.Color('#667082')},
        uUseVertexColor: {value: 1},
      },
    });

    const wallEraseMat = new THREE.ShaderMaterial({
      vertexShader: ERASE_VERT,
      fragmentShader: ERASE_FRAG,
      uniforms: {
        uErase: {value: 0},
        uBaseColor: {value: new THREE.Color('#f4efe3')},
        uUseVertexColor: {value: 0},
      },
    });

    const trimEraseMat = new THREE.ShaderMaterial({
      vertexShader: ERASE_VERT,
      fragmentShader: ERASE_FRAG,
      uniforms: {
        uErase: {value: 0},
        uBaseColor: {value: new THREE.Color('#1f684d')},
        uUseVertexColor: {value: 0},
      },
    });

    const mainPeakGeo = createJaggedMountainGeometry(11.6, 20.5, 9101, 0.56);
    const leftPeakGeo = createJaggedMountainGeometry(8.8, 15.2, 9102, 0.60);
    const rightPeakGeo = createJaggedMountainGeometry(9.4, 16.4, 9103, 0.58);

    const marbleMat = new THREE.MeshStandardMaterial({color: '#f2ece0', roughness: 0.48});
    const emeraldMat = new THREE.MeshStandardMaterial({color: '#1e664b', roughness: 0.36, metalness: 0.16});
    const goldMat = new THREE.MeshStandardMaterial({color: '#ebb93e', roughness: 0.25, metalness: 0.85});
    const tentMatE = new THREE.MeshStandardMaterial({map: tentTexEmerald, roughness: 0.68, side: THREE.DoubleSide});
    const tentMatG = new THREE.MeshStandardMaterial({map: tentTexGold, roughness: 0.68, side: THREE.DoubleSide});
    const dirtMat = new THREE.MeshStandardMaterial({map: dirtTex, color: '#c97b3a', roughness: 0.92});
    const terraceLipMat = new THREE.MeshStandardMaterial({color: '#a85d26', roughness: 0.9});
    const pineMat = new THREE.MeshStandardMaterial({map: pineTex, alphaTest: 0.38, side: THREE.DoubleSide});
    const blossomMat = new THREE.MeshStandardMaterial({map: blossomTex, alphaTest: 0.38, side: THREE.DoubleSide});
    const trunkMat = new THREE.MeshStandardMaterial({color: '#52382a', roughness: 0.92});

    // Seeded crowd spectators seated on side stands
    const rng = dkdMulberry32(8411);
    const palette = ['#2a5c8f', '#b8423f', '#2e7d57', '#d99e32', '#6a4b8a', '#dce3ed', '#d46b48'];
    const spectators: Array<{
      side: -1 | 1;
      row: number;
      z: number;
      color: string;
      phase: number;
    }> = [];
    for (const side of [-1, 1] as const) {
      for (let row = 0; row < 3; row++) {
        for (let z = -10; z <= 6; z += 1.45) {
          if (rng() < 0.14) continue;
          spectators.push({
            side,
            row,
            z: z + (rng() - 0.5) * 0.25,
            color: palette[Math.floor(rng() * palette.length)],
            phase: rng() * Math.PI * 2,
          });
        }
      }
    }

    // Scattered small orange pebbles on terraced dirt pasture behind mountain
    const pebbles: Array<{x: number; z: number; s: number}> = [];
    for (let i = 0; i < 18; i++) {
      pebbles.push({
        x: (rng() - 0.5) * 24,
        z: -18 - rng() * 14,
        s: 0.16 + rng() * 0.24,
      });
    }

    return {
      tileTex,
      tentTexEmerald,
      tentTexGold,
      dirtTex,
      pineTex,
      blossomTex,
      skyMat,
      lawnMat,
      mountainEraseMat,
      wallEraseMat,
      trimEraseMat,
      mainPeakGeo,
      leftPeakGeo,
      rightPeakGeo,
      marbleMat,
      emeraldMat,
      goldMat,
      tentMatE,
      tentMatG,
      dirtMat,
      terraceLipMat,
      pineMat,
      blossomMat,
      trunkMat,
      spectators,
      pebbles,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.tileTex.dispose();
      assets.tentTexEmerald.dispose();
      assets.tentTexGold.dispose();
      assets.dirtTex.dispose();
      assets.pineTex.dispose();
      assets.blossomTex.dispose();
      assets.skyMat.dispose();
      assets.lawnMat.dispose();
      assets.mountainEraseMat.dispose();
      assets.wallEraseMat.dispose();
      assets.trimEraseMat.dispose();
      assets.mainPeakGeo.dispose();
      assets.leftPeakGeo.dispose();
      assets.rightPeakGeo.dispose();
      assets.marbleMat.dispose();
      assets.emeraldMat.dispose();
      assets.goldMat.dispose();
      assets.tentMatE.dispose();
      assets.tentMatG.dispose();
      assets.dirtMat.dispose();
      assets.terraceLipMat.dispose();
      assets.pineMat.dispose();
      assets.blossomMat.dispose();
      assets.trunkMat.dispose();
    };
  }, [assets]);

  assets.skyMat.uniforms.uTime.value = tSec;
  assets.lawnMat.uniforms.uCharred.value = cVal;
  assets.mountainEraseMat.uniforms.uErase.value = eVal;
  assets.wallEraseMat.uniforms.uErase.value = eVal;
  assets.trimEraseMat.uniforms.uErase.value = eVal;

  return (
    <group visible={visible} name="academy_exam_arena">
      {/* Sunlit Sky Dome */}
      <mesh material={assets.skyMat}>
        <sphereGeometry args={[92, 32, 24]} />
      </mesh>

      {/* Main Arena Ground Apron */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -4]} receiveShadow>
        <planeGeometry args={[76, 48]} />
        <meshStandardMaterial color="#d8cfb8" roughness={0.82} />
      </mesh>

      {/* Ornate Emerald & Gold Tiled Exam Field */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, 2.0]} receiveShadow>
        <planeGeometry args={[23, 21]} />
        <meshStandardMaterial map={assets.tileTex} roughness={0.38} metalness={0.12} />
      </mesh>
      {/* Exam Runner Gold Border */}
      <mesh position={[-11.55, 0.02, 2.0]} material={assets.goldMat}>
        <boxGeometry args={[0.24, 0.04, 21.2]} />
      </mesh>
      <mesh position={[11.55, 0.02, 2.0]} material={assets.goldMat}>
        <boxGeometry args={[0.24, 0.04, 21.2]} />
      </mesh>

      {/* Green Target Lawn (progressively chars black near target as grassCharred: 0 -> 1!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, -8.5]} material={assets.lawnMat} receiveShadow>
        <planeGeometry args={[17.5, 13.5]} />
      </mesh>

      {/* TERRACED ORANGE DIRT GROUND (#c97b3a) REVEALED WHERE THE MOUNTAIN STOOD */}
      <group name="revealed_orange_dirt_terraces">
        {/* Flat primary terrace at y=0.0 right at [0, 0, -22] where the Cow stands */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, -24]} material={assets.dirtMat} receiveShadow>
          <planeGeometry args={[56, 20]} />
        </mesh>
        {/* Layered rising warm terracotta hillside terraces further back */}
        <mesh position={[0, 0.45, -36]} material={assets.dirtMat} receiveShadow>
          <boxGeometry args={[62, 0.9, 10]} />
        </mesh>
        <mesh position={[0, 0.9, -31.1]} material={assets.terraceLipMat} receiveShadow>
          <boxGeometry args={[62, 0.14, 0.35]} />
        </mesh>
        <mesh position={[0, 1.15, -45]} material={assets.dirtMat} receiveShadow>
          <boxGeometry args={[68, 2.3, 12]} />
        </mesh>
        <mesh position={[0, 2.28, -39.1]} material={assets.terraceLipMat} receiveShadow>
          <boxGeometry args={[68, 0.18, 0.42]} />
        </mesh>
        {assets.pebbles.map((p, i) => (
          <mesh key={i} position={[p.x, p.s * 0.45, p.z]} scale={[1.2, 0.7, 1.0]} receiveShadow>
            <dodecahedronGeometry args={[p.s, 0]} />
            <meshStandardMaterial color="#9e5a2b" roughness={0.95} />
          </mesh>
        ))}
      </group>

      {/* Spectator Tiered Stands & Striped Tents (Left & Right) */}
      {([-1, 1] as const).map((side) => (
        <group key={`stand_${side}`} position={[side * 14.5, 0, -2.0]} name={side < 0 ? 'stand_left' : 'stand_right'}>
          {/* 3 Stepped Marble Tiers */}
          {[0, 1, 2].map((r) => (
            <group key={r} position={[side * (r * 1.45), r * 0.78 + 0.39, 0]}>
              <mesh material={assets.marbleMat} castShadow receiveShadow>
                <boxGeometry args={[1.55, 0.78, 20.4]} />
              </mesh>
              <mesh position={[side * -0.72, 0.42, 0]} material={assets.emeraldMat}>
                <boxGeometry args={[0.14, 0.1, 20.4]} />
              </mesh>
            </group>
          ))}
          {/* Front Low Gold Balustrade */}
          <mesh position={[side * -0.82, 0.85, 0]} material={assets.goldMat}>
            <boxGeometry args={[0.12, 0.12, 20.2]} />
          </mesh>
          {/* Striped Royal Pavilion Tents */}
          {[-6.2, 0.2, 6.6].map((tz, idx) => (
            <group key={tz} position={[side * 3.1, 2.34, tz]}>
              {/* 4 Corner Poles */}
              {([-1.8, 1.8] as const).map((px) =>
                ([-2.4, 2.4] as const).map((pz) => (
                  <mesh key={`${px}_${pz}`} position={[px, 1.55, pz]} material={assets.goldMat} castShadow>
                    <cylinderGeometry args={[0.07, 0.08, 3.1, 8]} />
                  </mesh>
                )),
              )}
              {/* Striped Pagoda Roof */}
              <mesh
                position={[0, 3.85, 0]}
                material={idx === 1 ? assets.tentMatG : assets.tentMatE}
                rotation={[0, Math.PI / 4, 0]}
                castShadow
              >
                <coneGeometry args={[3.7, 2.15, 4]} />
              </mesh>
              {/* Gold Tent Finial */}
              <mesh position={[0, 5.05, 0]} material={assets.goldMat}>
                <sphereGeometry args={[0.2, 12, 10]} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* Stylized Seated Spectators */}
      {assets.spectators.map((sp, idx) => {
        const bob = Math.abs(Math.sin(tSec * 2.8 + sp.phase)) * 0.05;
        return (
          <group
            key={idx}
            position={[
              sp.side * (14.4 + sp.row * 1.45),
              sp.row * 0.78 + 1.05 + bob,
              sp.z - 2.0,
            ]}
          >
            <mesh position={[0, 0.22, 0]}>
              <cylinderGeometry args={[0.22, 0.28, 0.56, 8]} />
              <meshStandardMaterial color={sp.color} roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.62, 0]}>
              <sphereGeometry args={[0.18, 8, 8]} />
              <meshStandardMaterial color="#f0c8a8" roughness={0.72} />
            </mesh>
          </group>
        );
      })}

      {/* ERASABLE: WHITE-EMERALD ACADEMY REAR WALL + JAGGED SNOW-CAPPED MOUNTAIN */}
      <group visible={eVal < 0.999} name="erasable_wall_and_mountain">
        {/* Rear Curtain Wall */}
        <mesh position={[0, 3.0, -16.5]} material={assets.wallEraseMat} castShadow receiveShadow>
          <boxGeometry args={[42, 6.0, 1.8]} />
        </mesh>
        {/* Emerald Trim Band */}
        <mesh position={[0, 5.2, -16.4]} material={assets.trimEraseMat}>
          <boxGeometry args={[42.2, 0.65, 2.05]} />
        </mesh>
        {/* Wall Battlement Crenellations */}
        {Array.from({length: 13}, (_, i) => -18 + i * 3).map((x) => (
          <mesh key={`mer_${x}`} position={[x, 6.42, -16.5]} material={assets.wallEraseMat}>
            <boxGeometry args={[1.6, 0.9, 1.9]} />
          </mesh>
        ))}
        {/* Flanking Gate Buttresses */}
        {([-11.5, 11.5] as const).map((x) => (
          <group key={`but_${x}`} position={[x, 0, -16.1]}>
            <mesh position={[0, 3.9, 0]} material={assets.wallEraseMat} castShadow>
              <boxGeometry args={[2.6, 7.8, 2.6]} />
            </mesh>
            <mesh position={[0, 8.3, 0]} material={assets.trimEraseMat}>
              <coneGeometry args={[2.1, 2.2, 4]} />
            </mesh>
          </group>
        ))}

        {/* TOWERING JAGGED SNOW-CAPPED MOUNTAIN BEHIND [0, 0, -22] */}
        <mesh geometry={assets.mainPeakGeo} material={assets.mountainEraseMat} position={[0, 0, -22.8]} castShadow />
        <mesh geometry={assets.leftPeakGeo} material={assets.mountainEraseMat} position={[-11.8, 0, -24.5]} />
        <mesh geometry={assets.rightPeakGeo} material={assets.mountainEraseMat} position={[12.4, 0, -24.2]} />
      </group>

      {/* Perimeter Framing Alpha-Cut Foliage Trees */}
      {([-12.5, 12.5] as const).map((x, idx) => (
        <group key={`tree_${x}`} position={[x, 0, -14.2]}>
          <mesh position={[0, 1.8, 0]} material={assets.trunkMat} castShadow>
            <cylinderGeometry args={[0.24, 0.36, 3.6, 8]} />
          </mesh>
          {[0, Math.PI / 3, (Math.PI * 2) / 3].map((rotY) => (
            <mesh
              key={rotY}
              position={[0, 4.1, 0]}
              rotation={[0, rotY, 0]}
              material={idx === 0 ? assets.pineMat : assets.blossomMat}
            >
              <planeGeometry args={[5.2, 5.4]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};
