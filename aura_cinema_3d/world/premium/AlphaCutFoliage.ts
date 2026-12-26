import * as THREE from 'three';
import {createSeededRng} from '../types';

export type FoliageCardKind = 'pine' | 'willow' | 'blossom' | 'ivy';

/**
 * Layer 3: Procedural 512x512 CanvasTexture Alpha-Cutout Foliage Generators.
 * Eliminates sphere/icosahedron blob trees permanently with real cut pine needles,
 * weeping willow fronds, blossom branchlets, and hanging ivy vines.
 */

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  return [c, ctx];
}

function finalizeTexture(canvas: HTMLCanvasElement, flipY = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createPineBoughTexture(seed = 101): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas();
  const rng = createSeededRng(seed);

  // Dark woody central branch + angled side twigs fanning bottom -> top
  ctx.strokeStyle = '#33241c';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 498);
  ctx.quadraticCurveTo(250, 290, 256, 52);
  ctx.stroke();

  const boughs = 11;
  for (let b = 0; b < boughs; b++) {
    const t = b / (boughs - 1);
    const baseY = 468 - t * 385;
    const span = (1 - t * 0.68) * 195 + 24;

    for (const side of [-1, 1]) {
      const tipX = 256 + side * span * (0.85 + rng() * 0.25);
      const tipY = baseY - 28 - rng() * 28 + (1 - t) * 14;

      // Sub-twig
      ctx.strokeStyle = '#3d2a20';
      ctx.lineWidth = Math.max(3, 8 * (1 - t * 0.55));
      ctx.beginPath();
      ctx.moveTo(256, baseY);
      ctx.quadraticCurveTo(256 + side * span * 0.5, baseY - 18, tipX, tipY);
      ctx.stroke();

      // Fan crisp individual pine needles along twig
      const needles = 30;
      for (let i = 0; i < needles; i++) {
        const u = i / (needles - 1);
        const nx = 256 + (tipX - 256) * u;
        const ny = baseY + (tipY - baseY) * u - Math.sin(u * Math.PI) * 10;
        for (const nSide of [-1, 1]) {
          const ang = Math.atan2(tipY - baseY, tipX - 256) + nSide * (0.55 + rng() * 0.45);
          const len = (24 + rng() * 24) * (1 - u * 0.35);
          const ex = nx + Math.cos(ang) * len;
          const ey = ny + Math.sin(ang) * len;
          const shade = rng();
          ctx.strokeStyle =
            shade > 0.72 ? '#59824f' : shade > 0.35 ? '#355c37' : '#24422a';
          ctx.lineWidth = 4.2 + rng() * 2.2;
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
    }
  }

  return finalizeTexture(canvas);
}

export function createWillowFrondTexture(seed = 202): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas();
  const rng = createSeededRng(seed);

  // Cascading thin vine strands hanging from top bar (uv.y=1 -> top!)
  const strands = 9;
  for (let s = 0; s < strands; s++) {
    const startX = 64 + (s / (strands - 1)) * 384 + (rng() - 0.5) * 24;
    const strandLen = 300 + rng() * 190;
    const drift = (rng() - 0.5) * 65;

    ctx.strokeStyle = '#5c4c34';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(startX, 12);
    ctx.quadraticCurveTo(startX + drift * 0.45, strandLen * 0.55, startX + drift, strandLen);
    ctx.stroke();

    const leaves = 20;
    for (let i = 0; i < leaves; i++) {
      const u = i / (leaves - 1);
      const lx = startX + drift * u * u;
      const ly = 24 + strandLen * u;
      for (const side of [-1, 1]) {
        if (rng() < 0.16) continue;
        const angle = Math.PI * 0.5 + side * (0.45 + rng() * 0.38);
        const leafLen = 28 + rng() * 22;
        const leafW = 7.5 + rng() * 3.5;

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(angle);
        const c = rng();
        ctx.fillStyle = c > 0.72 ? '#a2cf78' : c > 0.36 ? '#6ca156' : '#4a7a42';
        ctx.beginPath();
        ctx.ellipse(leafLen * 0.5, 0, leafLen * 0.5, leafW * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Flip false so uv.y = 1 maps cleanly to canvas top (attachment root at branch!)
  return finalizeTexture(canvas, true);
}

export function createBlossomSprigTexture(seed = 303): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas();
  const rng = createSeededRng(seed);

  // Dark gnarled branch Y-fork
  const drawBranch = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    ctx.strokeStyle = '#472e29';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5 + (rng() - 0.5) * 32, (y0 + y1) * 0.5, x1, y1);
    ctx.stroke();
  };

  drawBranch(256, 488, 250, 210, 14);
  drawBranch(250, 320, 108, 175, 9);
  drawBranch(252, 290, 398, 160, 9);
  drawBranch(250, 210, 185, 86, 6);
  drawBranch(252, 210, 336, 94, 6);

  // Small crisp spring green leaves
  for (let i = 0; i < 38; i++) {
    const cx = 86 + rng() * 340;
    const cy = 62 + rng() * 330;
    const d = Math.hypot((cx - 256) / 195, (cy - 220) / 170);
    if (d > 1.05) continue;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.fillStyle = rng() > 0.5 ? '#75a858' : '#538240';
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Layered 5-petal sakura / peach blossom clusters
  for (let i = 0; i < 64; i++) {
    const cx = 74 + rng() * 364;
    const cy = 54 + rng() * 325;
    const d = Math.hypot((cx - 256) / 205, (cy - 210) / 168);
    if (d > 1.04) continue;
    const rad = 11 + rng() * 14;
    const baseHue = rng();
    const petalCol =
      baseHue > 0.65 ? '#ffd4e0' : baseHue > 0.25 ? '#f5a9c0' : '#ffecee';

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.fillStyle = petalCol;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * rad * 0.58, Math.sin(a) * rad * 0.58, rad * 0.54, rad * 0.38, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e5b864';
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return finalizeTexture(canvas);
}

export function createIvyVineTexture(seed = 404): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas();
  const rng = createSeededRng(seed);

  for (let s = 0; s < 6; s++) {
    const sx = 68 + s * 74 + (rng() - 0.5) * 18;
    const len = 240 + rng() * 210;
    ctx.strokeStyle = '#364d2b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx, 8);
    ctx.lineTo(sx + (rng() - 0.5) * 32, len);
    ctx.stroke();

    for (let y = 26; y < len; y += 26) {
      const lx = sx + (rng() - 0.5) * 28;
      const r = 13 + rng() * 10;
      ctx.save();
      ctx.translate(lx, y);
      ctx.rotate(rng() * Math.PI);
      ctx.fillStyle = rng() > 0.5 ? '#4c7a3e' : '#33592d';
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 1.1, -r * 0.2, 0, r * 1.1);
      ctx.quadraticCurveTo(-r * 1.1, -r * 0.2, 0, -r);
      ctx.fill();
      ctx.restore();
    }
  }

  return finalizeTexture(canvas);
}

export function createFoliageTexture(kind: FoliageCardKind, seed: number): THREE.CanvasTexture {
  switch (kind) {
    case 'pine':
      return createPineBoughTexture(seed);
    case 'willow':
      return createWillowFrondTexture(seed);
    case 'blossom':
      return createBlossomSprigTexture(seed);
    case 'ivy':
      return createIvyVineTexture(seed);
  }
}

/**
 * Curved tapered multi-blade grass tuft geometry (3 crossed arched blades, uv.y=0 at root, 1 at tip).
 */
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bladeCount = 3;
  const segs = 3;
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const yaw = (b / bladeCount) * Math.PI + (b === 1 ? 0.22 : -0.18);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const h = 0.42 + (b % 2) * 0.14;
    const baseW = 0.048;
    const arch = 0.14 + (b === 2 ? 0.06 : 0);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = baseW * (1 - t * 0.88);
      const y = h * t;
      const bend = arch * t * t;

      const lx = bend * cosY;
      const lz = bend * sinY;
      const px = -sinY * w;
      const pz = cosY * w;

      positions.push(lx - px, y, lz - pz, lx + px, y, lz + pz);
      normals.push(cosY, 0.35, sinY, cosY, 0.35, sinY);
      uvs.push(0, t, 1, t);
    }

    for (let s = 0; s < segs; s++) {
      const r0 = vertOffset + s * 2;
      indices.push(r0, r0 + 1, r0 + 2, r0 + 1, r0 + 3, r0 + 2);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender crossed wildflower spire geometry (lupine / meadow daisy stem + tapered blossom crown).
 */
export function createWildflowerSpireGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (let p = 0; p < 2; p++) {
    const yaw = p * (Math.PI * 0.5);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    // Tapered stem -> fuller upper bloom head
    const rows: Array<[number, number]> = [
      [0.0, 0.015],
      [0.24, 0.028],
      [0.36, 0.092],
      [0.52, 0.068],
      [0.64, 0.018],
    ];
    for (const [y, hw] of rows) {
      positions.push(-cosY * hw, y, -sinY * hw, cosY * hw, y, sinY * hw);
      uvs.push(0, y / 0.64, 1, y / 0.64);
    }
    for (let s = 0; s < rows.length - 1; s++) {
      const r0 = vOff + s * 2;
      indices.push(r0, r0 + 1, r0 + 2, r0 + 1, r0 + 3, r0 + 2);
    }
    vOff += rows.length * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
