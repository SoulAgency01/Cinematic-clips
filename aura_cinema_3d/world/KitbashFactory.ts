import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {BiomeStructureSpec, createSeededRng, WorldFrameState} from './types';
import {getWeatheringMaterial} from './WeatheringMaterial';
import {
  BrazierProp,
  HangingLanternProp,
  hashStringSeed,
  WallSconceProp,
  WindBannerProp,
} from './PropLibrary';
import {
  CourtyardBenchStructure,
  FlowerBoxStructure,
  LanternStringStructure,
  MarketAwningStructure,
  StoneBridgeStructure,
  TeaTableStructure,
  WillowTreeStructure,
} from './PeacefulKitbash';

// Helper for R3F intrinsic elements & React components inside a pure .ts module (zero JSX syntax).
const el = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type: string | React.ComponentType<any>,
  props?: Record<string, unknown> | null,
  ...children: React.ReactNode[]
): React.ReactElement =>
  React.createElement(type as unknown as React.ElementType, props, ...children);

export interface BiomeStructureProps {
  spec: BiomeStructureSpec;
  frameState: WorldFrameState;
  windowGlowHex: string;
  bannerHex: string;
  stoneHex?: string;
  trimHex?: string;
}

// ---------------------------------------------------------------------------
// Procedural Stained-Glass Lancet Canvas Texture (disposed on unmount)
// ---------------------------------------------------------------------------

function makeStainedGlassTexture(glowHex: string, accentHex: string): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#3a66c4');
  grad.addColorStop(0.32, glowHex);
  grad.addColorStop(0.68, accentHex);
  grad.addColorStop(1.0, '#1f2d5e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Rose medallion near lancet apex
  const rCx = w * 0.5;
  const rCy = h * 0.20;
  ctx.save();
  ctx.beginPath();
  ctx.arc(rCx, rCy, 66, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd573';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#12151e';
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(rCx + Math.cos(a) * 38, rCy + Math.sin(a) * 38, 17, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#d83846' : '#4a88ff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#12151e';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(rCx, rCy, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#fff5cc';
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Diamond leaded panes across lower lancet body
  ctx.strokeStyle = '#121621';
  ctx.lineWidth = 4;
  const step = 32;
  for (let y = Math.floor(h * 0.32); y < h + step; y += step) {
    for (let x = -step; x < w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + step, y + step);
      ctx.moveTo(x + step, y);
      ctx.lineTo(x, y + step);
      ctx.stroke();
    }
  }
  // Vertical heavy stone mullion shadow lines
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.33);
  ctx.lineTo(w * 0.5, h);
  ctx.stroke();

  // Warm inner luminance glow border
  ctx.strokeStyle = 'rgba(255, 240, 190, 0.35)';
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Pointed Gothic Arch Geometry Helpers
// ---------------------------------------------------------------------------

interface VoussoirPlacement {
  pos: [number, number, number];
  rotZ: number;
  width: number;
  height: number;
}

/** Computes individual beveled voussoir placements along a two-centered pointed Gothic arch. */
function computeGothicVoussoirs(span: number, springY: number, apexRise: number, segmentsPerSide = 6): {
  voussoirs: VoussoirPlacement[];
  keystone: [number, number, number];
} {
  const half = span * 0.5;
  const voussoirs: VoussoirPlacement[] = [];

  for (const side of [-1, 1]) {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= segmentsPerSide; i++) {
      const t = i / segmentsPerSide;
      // Smooth pointed ogival profile curving cleanly into apex
      const x = side * half * (1.0 - Math.pow(t, 1.38));
      const y = springY + apexRise * Math.sin(t * Math.PI * 0.5);
      pts.push(new THREE.Vector2(x, y));
    }
    for (let i = 0; i < segmentsPerSide; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      voussoirs.push({
        pos: [midX, midY, 0],
        rotZ: angle,
        width: len * 1.12,
        height: 0.44,
      });
    }
  }
  return {voussoirs, keystone: [0, springY + apexRise + 0.04, 0]};
}

function buildPointedWindowShape(w: number, h: number): THREE.Shape {
  const hw = w * 0.5;
  const springY = h * 0.58;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw, springY);
  s.quadraticCurveTo(hw * 0.92, h * 0.86, 0, h);
  s.quadraticCurveTo(-hw * 0.92, h * 0.86, -hw, springY);
  s.closePath();
  return s;
}

function buildThroneBackShape(w: number, h: number): THREE.Shape {
  const hw = w * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.lineTo(hw * 1.08, h * 0.62);
  s.quadraticCurveTo(hw * 0.86, h * 0.82, hw * 0.44, h * 0.86);
  s.quadraticCurveTo(hw * 0.24, h * 0.96, 0, h);
  s.quadraticCurveTo(-hw * 0.24, h * 0.96, -hw * 0.44, h * 0.86);
  s.quadraticCurveTo(-hw * 0.86, h * 0.82, -hw * 1.08, h * 0.62);
  s.closePath();
  return s;
}

// ---------------------------------------------------------------------------
// 1. Pillar & Chipped Pillar
// ---------------------------------------------------------------------------

const PillarStructure: React.FC<{
  height: number;
  width: number;
  chipped: boolean;
  stoneHex: string;
  trimHex: string;
  seed: number;
}> = ({height, width, chipped, stoneHex, trimHex, seed}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.86, grimeHeight: height * 0.28, grimeStrength: 0.52}),
    [stoneHex, height],
  );
  const darkFractureMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: '#252933', roughness: 0.96}),
    [],
  );
  const trimMat = useMemo(
    () => getWeatheringMaterial('veinedMarble', {colorHex: trimHex, roughness: 0.45, metalness: 0.16}),
    [trimHex],
  );

  const r = width * 0.44;
  const shaftH = Math.max(1.8, height - 1.48);

  const geos = useMemo(() => {
    const plinthBot = new RoundedBoxGeometry(width * 1.42, 0.34, width * 1.42, 3, 0.045);
    const plinthTop = new RoundedBoxGeometry(width * 1.22, 0.22, width * 1.22, 3, 0.04);
    const torusLow = new THREE.TorusGeometry(r * 1.12, r * 0.14, 10, 20);
    const torusHigh = new THREE.TorusGeometry(r * 0.98, r * 0.10, 8, 18);
    const shaft = new THREE.CylinderGeometry(r * 0.90, r, shaftH, 12);
    const rib = new RoundedBoxGeometry(r * 0.20, shaftH * 0.95, r * 0.14, 2, 0.02);
    const capFlare = new THREE.CylinderGeometry(width * 0.68, r * 0.92, 0.44, 12);
    const abacus = new RoundedBoxGeometry(width * 1.42, 0.24, width * 1.42, 3, 0.04);
    const chipNotch = new RoundedBoxGeometry(r * 0.62, shaftH * 0.14, r * 0.44, 2, 0.02);
    const rubble = new RoundedBoxGeometry(r * 0.56, r * 0.28, r * 0.42, 2, 0.04);
    return {plinthBot, plinthTop, torusLow, torusHigh, shaft, rib, capFlare, abacus, chipNotch, rubble};
  }, [width, r, shaftH]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      darkFractureMat.dispose();
      trimMat.dispose();
    };
  }, [geos, stoneMat, darkFractureMat, trimMat]);

  const chipAngles = useMemo(() => {
    const rng = createSeededRng(seed);
    return [rng() * Math.PI * 2, rng() * Math.PI * 2 + 2.1];
  }, [seed]);

  return el(
    'group',
    null,
    // Stepped beveled plinth seated firmly at y = 0
    el('mesh', {geometry: geos.plinthBot, material: stoneMat, position: [0, 0.17, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.plinthTop, material: trimMat, position: [0, 0.45, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.torusLow, material: trimMat, position: [0, 0.61, 0], rotation: [Math.PI / 2, 0, 0], castShadow: true}),
    // Sculpted 12-sided shaft + 8 projecting fluted ribs
    el('mesh', {geometry: geos.shaft, material: stoneMat, position: [0, 0.62 + shaftH * 0.5, 0], castShadow: true, receiveShadow: true}),
    ...Array.from({length: 8}, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      const isBroken = chipped && (i === 1 || i === 5);
      return el('mesh', {
        key: `rib-${i}`,
        geometry: geos.rib,
        material: stoneMat,
        position: [Math.cos(a) * r * 0.91, 0.62 + shaftH * (isBroken ? 0.36 : 0.5), Math.sin(a) * r * 0.91],
        rotation: [0, -a + Math.PI / 2, 0],
        scale: [1, isBroken ? 0.72 : 1, 1],
        castShadow: true,
        receiveShadow: true,
      });
    }),
    // Battle-chipped recessed fracture notches & foot rubble for pillar_chipped
    chipped &&
      el(
        'group',
        null,
        el('mesh', {
          geometry: geos.chipNotch,
          material: darkFractureMat,
          position: [Math.cos(chipAngles[0]) * r * 0.74, 0.62 + shaftH * 0.68, Math.sin(chipAngles[0]) * r * 0.74],
          rotation: [0.18, -chipAngles[0], 0.12],
        }),
        el('mesh', {
          geometry: geos.chipNotch,
          material: darkFractureMat,
          position: [Math.cos(chipAngles[1]) * r * 0.72, 0.62 + shaftH * 0.28, Math.sin(chipAngles[1]) * r * 0.72],
          rotation: [-0.22, -chipAngles[1], -0.1],
        }),
        el('mesh', {
          geometry: geos.rubble,
          material: stoneMat,
          position: [Math.cos(chipAngles[0]) * width * 0.85, 0.11, Math.sin(chipAngles[0]) * width * 0.85],
          rotation: [0.1, chipAngles[0], -0.12],
          castShadow: true,
          receiveShadow: true,
        }),
        el('mesh', {
          geometry: geos.rubble,
          material: stoneMat,
          position: [Math.cos(chipAngles[1]) * width * 0.95, 0.08, Math.sin(chipAngles[1]) * width * 0.95],
          rotation: [-0.14, chipAngles[1] + 1.1, 0.16],
          scale: [0.7, 0.7, 0.7],
          castShadow: true,
          receiveShadow: true,
        }),
      ),
    // Astragal collar + stepped capital + abacus slab
    el('mesh', {geometry: geos.torusHigh, material: trimMat, position: [0, 0.64 + shaftH, 0], rotation: [Math.PI / 2, 0, 0]}),
    el('mesh', {geometry: geos.capFlare, material: stoneMat, position: [0, 0.86 + shaftH, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.abacus, material: trimMat, position: [0, 1.20 + shaftH, 0], castShadow: true, receiveShadow: true}),
  );
};

// ---------------------------------------------------------------------------
// 2. Gothic Arch & Multi-Bay Colonnade Span
// ---------------------------------------------------------------------------

const GothicArchBay: React.FC<{
  span: number;
  height: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
  windowGlowHex: string;
  frameState: WorldFrameState;
  withLantern: boolean;
  includePiers: boolean;
  seed: number;
}> = ({span, height, depth, stoneHex, trimHex, windowGlowHex, frameState, withLantern, includePiers, seed}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.86, grimeHeight: 2.0, grimeStrength: 0.45}),
    [stoneHex],
  );
  const trimMat = useMemo(
    () => getWeatheringMaterial('veinedMarble', {colorHex: trimHex, roughness: 0.5, metalness: 0.14}),
    [trimHex],
  );

  const springY = height * 0.58;
  const apexRise = height * 0.32;
  const innerSpan = Math.max(2.0, span - 0.85);
  const archData = useMemo(() => computeGothicVoussoirs(innerSpan, springY, apexRise, 6), [innerSpan, springY, apexRise]);

  const geos = useMemo(() => {
    const voussoir = new RoundedBoxGeometry(1.0, 0.46, depth * 0.96, 2, 0.045);
    const keystone = new RoundedBoxGeometry(0.56, 0.72, depth * 1.12, 3, 0.055);
    const cornice = new RoundedBoxGeometry(span + 0.45, 0.34, depth * 1.22, 3, 0.045);
    const spandrel = new RoundedBoxGeometry(innerSpan * 0.32, apexRise * 0.58, depth * 0.62, 2, 0.03);
    return {voussoir, keystone, cornice, spandrel};
  }, [span, depth, innerSpan, apexRise]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      trimMat.dispose();
    };
  }, [geos, stoneMat, trimMat]);

  const topBeamY = springY + apexRise + 0.36;

  return el(
    'group',
    null,
    includePiers &&
      el(
        'group',
        null,
        el(
          'group',
          {position: [-span * 0.5, 0, 0]},
          el(PillarStructure, {height: springY, width: Math.min(1.05, depth * 0.92), chipped: false, stoneHex, trimHex, seed}),
        ),
        el(
          'group',
          {position: [span * 0.5, 0, 0]},
          el(PillarStructure, {height: springY, width: Math.min(1.05, depth * 0.92), chipped: false, stoneHex, trimHex, seed: seed + 13}),
        ),
      ),
    // Individual beveled multi-voussoir arch stones following pointed Gothic profile
    ...archData.voussoirs.map((v, i) =>
      el('mesh', {
        key: `v-${i}`,
        geometry: geos.voussoir,
        material: i % 2 === 0 ? stoneMat : trimMat,
        position: v.pos,
        rotation: [0, 0, v.rotZ],
        scale: [v.width, 1, 1],
        castShadow: true,
        receiveShadow: true,
      }),
    ),
    // Sculpted projecting central keystone
    el('mesh', {
      geometry: geos.keystone,
      material: trimMat,
      position: archData.keystone,
      castShadow: true,
      receiveShadow: true,
    }),
    // Recessed masonry spandrel haunches tucked flush outside the pointed arch shoulders
    el('mesh', {
      geometry: geos.spandrel,
      material: stoneMat,
      position: [-innerSpan * 0.56, springY + apexRise * 0.72, 0],
      scale: [0.68, 0.72, 0.92],
      castShadow: true,
      receiveShadow: true,
    }),
    el('mesh', {
      geometry: geos.spandrel,
      material: stoneMat,
      position: [innerSpan * 0.56, springY + apexRise * 0.72, 0],
      scale: [0.68, 0.72, 0.92],
      castShadow: true,
      receiveShadow: true,
    }),
    // Continuous molded stone entablature cornice cap
    el('mesh', {
      geometry: geos.cornice,
      material: stoneMat,
      position: [0, topBeamY, 0],
      castShadow: true,
      receiveShadow: true,
    }),
    // Optional central hanging wrought-iron lantern suspended from keystone
    withLantern &&
      el(HangingLanternProp, {
        position: [0, archData.keystone[1] - 0.30, 0],
        frameState,
        glowHex: windowGlowHex,
        phaseSeed: seed,
        chainLength: 0.48,
        lightEnabled: true,
      }),
  );
};

const ColonnadeSpanStructure: React.FC<{
  span: number;
  height: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
  windowGlowHex: string;
  frameState: WorldFrameState;
  seed: number;
}> = ({span, height, depth, stoneHex, trimHex, windowGlowHex, frameState, seed}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.88}),
    [stoneHex],
  );
  const baySpan = span * 0.5;
  const springY = height * 0.58;
  const topY = springY + height * 0.32 + 0.54;

  const geos = useMemo(() => {
    const dentil = new RoundedBoxGeometry(0.18, 0.22, depth * 1.18, 1, 0.02);
    const parapet = new RoundedBoxGeometry(span + 0.6, 0.28, depth * 0.82, 2, 0.04);
    const baluster = new THREE.CylinderGeometry(0.06, 0.08, 0.46, 8);
    return {dentil, parapet, baluster};
  }, [span, depth]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
    };
  }, [geos, stoneMat]);

  const dentilCount = Math.max(8, Math.floor(span * 1.4));

  return el(
    'group',
    null,
    // 3 supporting piers
    [-baySpan, 0, baySpan].map((px, i) =>
      el(
        'group',
        {key: `cp-${i}`, position: [px, 0, 0]},
        el(PillarStructure, {height: springY, width: Math.min(0.95, depth * 0.9), chipped: false, stoneHex, trimHex, seed: seed + i * 7}),
      ),
    ),
    // Dual pointed Gothic arch bays
    el(
      'group',
      {position: [-baySpan * 0.5, 0, 0]},
      el(GothicArchBay, {
        span: baySpan,
        height,
        depth,
        stoneHex,
        trimHex,
        windowGlowHex,
        frameState,
        withLantern: true,
        includePiers: false,
        seed,
      }),
    ),
    el(
      'group',
      {position: [baySpan * 0.5, 0, 0]},
      el(GothicArchBay, {
        span: baySpan,
        height,
        depth,
        stoneHex,
        trimHex,
        windowGlowHex,
        frameState,
        withLantern: false,
        includePiers: false,
        seed: seed + 31,
      }),
    ),
    // Dentil corbel row beneath upper balustrade
    ...Array.from({length: dentilCount}, (_, i) => {
      const x = -span * 0.48 + (i / (dentilCount - 1)) * span * 0.96;
      return el('mesh', {key: `dn-${i}`, geometry: geos.dentil, material: stoneMat, position: [x, topY - 0.14, 0]});
    }),
    // Upper stone balustrade railing cap
    ...Array.from({length: 9}, (_, i) => {
      const x = -span * 0.44 + (i / 8) * span * 0.88;
      return el('mesh', {key: `bl-${i}`, geometry: geos.baluster, material: stoneMat, position: [x, topY + 0.25, 0]});
    }),
    el('mesh', {geometry: geos.parapet, material: stoneMat, position: [0, topY + 0.55, 0], castShadow: true}),
  );
};

// ---------------------------------------------------------------------------
// 3. True 3D Medieval Half-Timbered Townhouse (jetty overhang + recessed windows)
// ---------------------------------------------------------------------------

const TownhouseStructure: React.FC<{
  width: number;
  height: number;
  depth: number;
  stoneHex: string;
  windowGlowHex: string;
  variant: number;
  frameState: WorldFrameState;
  seed: number;
}> = ({width, height, depth, stoneHex, windowGlowHex, variant, frameState, seed}) => {
  const chimneyJitter = useMemo(() => {
    const rng = createSeededRng(seed + variant * 101);
    return (rng() - 0.5) * 0.2;
  }, [seed, variant]);
  const threeStory = variant % 3 === 0;
  const doorSide = variant % 2 === 0 ? -1 : 1;
  const roofPitchH = width * (0.64 + (variant % 3) * 0.12);

  const groundH = height * (threeStory ? 0.34 : 0.45);
  const midH = height * (threeStory ? 0.34 : 0.55);
  const topH = threeStory ? height * 0.32 : 0;

  const wMid = width * 1.11; // projecting upper jetty overhang!
  const dMid = depth * 1.10;
  const wTop = width * 1.18;
  const dTop = depth * 1.16;

  const wallLightHex = variant % 2 === 0 ? '#5c5856' : '#4d505c';
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.88, grimeHeight: 2.0, grimeStrength: 0.5}),
    [stoneHex],
  );
  const plasterMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: wallLightHex, roughness: 0.92, grimeHeight: 1.5, grimeStrength: 0.35}),
    [wallLightHex],
  );
  const timberMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: '#2f2119', roughness: 0.86}),
    [],
  );
  const roofMat = useMemo(
    () => getWeatheringMaterial('slateRoof', {colorHex: variant % 2 === 0 ? '#23283a' : '#2c2635', roughness: 0.68}),
    [variant],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#1b1d24', roughness: 0.52, metalness: 0.82}),
    [],
  );

  // Subtle deterministic candle flicker inside windows
  const glowColorHex = variant % 3 === 1 ? '#ffd068' : windowGlowHex;
  const winFlicker = 0.94 + 0.08 * Math.sin(frameState.time * 3.2 + seed * 0.13);
  const winGlassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(glowColorHex).lerp(new THREE.Color('#fff1c7'), 0.36),
        emissive: new THREE.Color(glowColorHex),
        emissiveIntensity: 1.45,
        roughness: 0.25,
      }),
    [glowColorHex],
  );
  winGlassMat.emissiveIntensity = 1.42 * winFlicker;

  const geos = useMemo(() => {
    const baseStone = new RoundedBoxGeometry(width, groundH, depth, 2, 0.06);
    const midBox = new RoundedBoxGeometry(wMid, midH, dMid, 2, 0.05);
    const topBox = new RoundedBoxGeometry(wTop, Math.max(0.2, topH), dTop, 2, 0.05);
    const beamH = new RoundedBoxGeometry(wMid + 0.14, 0.17, 0.18, 2, 0.02);
    const beamTopH = new RoundedBoxGeometry(wTop + 0.14, 0.17, 0.18, 2, 0.02);
    const beamV = new RoundedBoxGeometry(0.17, midH + 0.06, 0.18, 2, 0.02);
    const brace = new RoundedBoxGeometry(0.12, midH * 0.85, 0.14, 1, 0.015);
    const corbel = new RoundedBoxGeometry(0.18, 0.38, 0.42, 2, 0.03);
    const quoin = new RoundedBoxGeometry(0.30, 0.28, 0.24, 2, 0.03);

    // Pitched slate roof slabs with generous overhanging eaves
    const roofW = wTop + 0.65;
    const roofD = dTop + 0.72;
    const slopeLen = Math.hypot(roofW * 0.5, roofPitchH);
    const roofSlope = new RoundedBoxGeometry(slopeLen, 0.22, roofD, 2, 0.035);
    const ridgeCap = new RoundedBoxGeometry(0.26, 0.24, roofD + 0.12, 2, 0.04);
    const gableFillShape = new THREE.Shape();
    gableFillShape.moveTo(-wTop * 0.5, 0);
    gableFillShape.lineTo(wTop * 0.5, 0);
    gableFillShape.lineTo(0, roofPitchH * 0.96);
    gableFillShape.closePath();
    const gableFill = new THREE.ExtrudeGeometry(gableFillShape, {
      depth: dTop - 0.04,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    gableFill.translate(0, 0, -(dTop - 0.04) * 0.5);

    const chimney = new RoundedBoxGeometry(0.66, roofPitchH * 0.85 + 0.9, 0.66, 2, 0.04);
    const chimneyCap = new RoundedBoxGeometry(0.84, 0.18, 0.84, 2, 0.03);
    const pot = new THREE.CylinderGeometry(0.10, 0.13, 0.32, 8);

    // Recessed mullioned window assembly parts
    const winFrameH = new RoundedBoxGeometry(0.96, 0.12, 0.22, 2, 0.02);
    const winFrameV = new RoundedBoxGeometry(0.12, 1.08, 0.22, 2, 0.02);
    const winSill = new RoundedBoxGeometry(1.08, 0.13, 0.29, 2, 0.025);
    const winPane = new THREE.PlaneGeometry(0.76, 0.90);
    const mullionV = new THREE.BoxGeometry(0.05, 0.92, 0.05);
    const mullionH = new THREE.BoxGeometry(0.78, 0.05, 0.05);
    const diagLead = new THREE.BoxGeometry(0.025, 0.96, 0.03);

    // Oak arched doorway & stone stoop
    const doorBox = new RoundedBoxGeometry(1.02, 1.92, 0.16, 2, 0.03);
    const doorFrame = new RoundedBoxGeometry(1.24, 2.08, 0.26, 2, 0.04);
    const stoop = new RoundedBoxGeometry(1.48, 0.20, 0.72, 2, 0.03);
    const hinge = new RoundedBoxGeometry(0.62, 0.06, 0.04, 1, 0.01);
    const dormerRoof = new THREE.ConeGeometry(0.68, 0.78, 4);
    dormerRoof.rotateY(Math.PI / 4);

    return {
      baseStone,
      midBox,
      topBox,
      beamH,
      beamTopH,
      beamV,
      brace,
      corbel,
      quoin,
      roofSlope,
      ridgeCap,
      gableFill,
      chimney,
      chimneyCap,
      pot,
      winFrameH,
      winFrameV,
      winSill,
      winPane,
      mullionV,
      mullionH,
      diagLead,
      doorBox,
      doorFrame,
      stoop,
      hinge,
      dormerRoof,
    };
  }, [width, depth, groundH, midH, topH, wMid, dMid, wTop, dTop, roofPitchH]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      plasterMat.dispose();
      timberMat.dispose();
      roofMat.dispose();
      ironMat.dispose();
      winGlassMat.dispose();
    };
  }, [geos, stoneMat, plasterMat, timberMat, roofMat, ironMat, winGlassMat]);

  const roofBaseY = groundH + midH + topH;
  const roofAngle = Math.atan2(roofPitchH, (wTop + 0.65) * 0.5);
  const slopeOffsetX = (wTop + 0.65) * 0.25;

  const renderWindow = (key: string, x: number, y: number, z: number, scaleWin = 1): React.ReactElement =>
    el(
      'group',
      {key, position: [x, y, z], scale: [scaleWin, scaleWin, scaleWin]},
      // Deep recessed luminous leaded glass depth pane
      el('mesh', {geometry: geos.winPane, material: winGlassMat, position: [0, 0, -0.05]}),
      // Physical dark iron cross mullions + diagonal leaded glazing bars
      el('mesh', {geometry: geos.mullionV, material: ironMat, position: [0, 0, 0.01]}),
      el('mesh', {geometry: geos.mullionH, material: ironMat, position: [0, 0.06, 0.01]}),
      el('mesh', {geometry: geos.diagLead, material: ironMat, position: [0, 0, 0.0], rotation: [0, 0, 0.68]}),
      el('mesh', {geometry: geos.diagLead, material: ironMat, position: [0, 0, 0.0], rotation: [0, 0, -0.68]}),
      // Outer protruding chamfered timber frame + projecting stone sill
      el('mesh', {geometry: geos.winFrameH, material: timberMat, position: [0, 0.50, 0.04], castShadow: true}),
      el('mesh', {geometry: geos.winFrameV, material: timberMat, position: [-0.42, 0, 0.04], castShadow: true}),
      el('mesh', {geometry: geos.winFrameV, material: timberMat, position: [0.42, 0, 0.04], castShadow: true}),
      el('mesh', {geometry: geos.winSill, material: stoneMat, position: [0, -0.50, 0.06], castShadow: true}),
    );

  const midFrontZ = dMid * 0.5;
  const topFrontZ = dTop * 0.5;
  const doorX = doorSide * width * 0.22;
  const gWinX = -doorSide * width * 0.24;

  return el(
    'group',
    null,
    // Ground stone floor story (seated at y = 0)
    el('mesh', {geometry: geos.baseStone, material: stoneMat, position: [0, groundH * 0.5, 0], castShadow: true, receiveShadow: true}),
    // Corner stone quoins on ground facade
    ...[0.45, 1.05, 1.65, 2.25].filter((qy) => qy < groundH - 0.1).flatMap((qy, qi) => [
      el('mesh', {key: `ql-${qi}`, geometry: geos.quoin, material: plasterMat, position: [-width * 0.48, qy, depth * 0.45]}),
      el('mesh', {key: `qr-${qi}`, geometry: geos.quoin, material: plasterMat, position: [width * 0.48, qy, depth * 0.45]}),
    ]),
    // Arched oak timber doorway + iron strap hinges + stone stoop
    el('mesh', {geometry: geos.stoop, material: stoneMat, position: [doorX, 0.10, depth * 0.5 + 0.22], receiveShadow: true}),
    el('mesh', {geometry: geos.doorFrame, material: stoneMat, position: [doorX, 1.04, depth * 0.5 + 0.02], castShadow: true}),
    el('mesh', {geometry: geos.doorBox, material: timberMat, position: [doorX, 0.96, depth * 0.5 + 0.08], castShadow: true}),
    el('mesh', {geometry: geos.hinge, material: ironMat, position: [doorX - 0.12, 0.65, depth * 0.5 + 0.16]}),
    el('mesh', {geometry: geos.hinge, material: ironMat, position: [doorX - 0.12, 1.38, depth * 0.5 + 0.16]}),
    // Ground floor glowing window beside door
    renderWindow('gwin', gWinX, Math.min(groundH * 0.54, 1.65), depth * 0.5 + 0.08, 0.9),
    // Warm wrought-iron sconce illuminating doorway
    el(WallSconceProp, {
      position: [doorX + doorSide * -0.78, 1.88, depth * 0.5 + 0.04],
      frameState,
      glowHex: glowColorHex,
      phaseSeed: seed,
      lightEnabled: true,
    }),

    // Projecting timber corbel brackets supporting the upper jetty overhang
    ...[-wMid * 0.36, -wMid * 0.12, wMid * 0.12, wMid * 0.36].map((cx, i) =>
      el('mesh', {key: `crb-${i}`, geometry: geos.corbel, material: timberMat, position: [cx, groundH - 0.16, depth * 0.5 + 0.06], castShadow: true}),
    ),

    // Second-story projecting half-timbered jetty block
    el('mesh', {geometry: geos.midBox, material: plasterMat, position: [0, groundH + midH * 0.5, 0], castShadow: true, receiveShadow: true}),
    // Heavy horizontal timber beams & corner posts on front & back
    el('mesh', {geometry: geos.beamH, material: timberMat, position: [0, groundH + 0.08, midFrontZ], castShadow: true}),
    el('mesh', {geometry: geos.beamH, material: timberMat, position: [0, groundH + midH - 0.06, midFrontZ], castShadow: true}),
    el('mesh', {geometry: geos.beamH, material: timberMat, position: [0, groundH + 0.08, -midFrontZ]}),
    el('mesh', {geometry: geos.beamH, material: timberMat, position: [0, groundH + midH - 0.06, -midFrontZ]}),
    ...[-wMid * 0.48, 0, wMid * 0.48].map((bx, i) =>
      el('mesh', {key: `bvm-${i}`, geometry: geos.beamV, material: timberMat, position: [bx, groundH + midH * 0.5, midFrontZ], castShadow: true}),
    ),
    // Diagonal half-timber X-bracing struts
    el('mesh', {geometry: geos.brace, material: timberMat, position: [-wMid * 0.24, groundH + midH * 0.5, midFrontZ + 0.01], rotation: [0, 0, 0.55]}),
    el('mesh', {geometry: geos.brace, material: timberMat, position: [wMid * 0.24, groundH + midH * 0.5, midFrontZ + 0.01], rotation: [0, 0, -0.55]}),
    // Recessed glowing second-story mullioned windows
    renderWindow('mwin-l', -wMid * 0.24, groundH + midH * 0.52, midFrontZ + 0.08, 0.96),
    renderWindow('mwin-r', wMid * 0.24, groundH + midH * 0.52, midFrontZ + 0.08, 0.96),

    // Optional third attic overhang story (for taller medieval street variety)
    threeStory &&
      el(
        'group',
        null,
        el('mesh', {geometry: geos.topBox, material: plasterMat, position: [0, groundH + midH + topH * 0.5, 0], castShadow: true, receiveShadow: true}),
        el('mesh', {geometry: geos.beamTopH, material: timberMat, position: [0, groundH + midH + 0.08, topFrontZ], castShadow: true}),
        el('mesh', {geometry: geos.beamTopH, material: timberMat, position: [0, roofBaseY - 0.06, topFrontZ], castShadow: true}),
        el('mesh', {geometry: geos.brace, material: timberMat, position: [-wTop * 0.30, groundH + midH + topH * 0.5, topFrontZ + 0.02], rotation: [0, 0, 0.62]}),
        el('mesh', {geometry: geos.brace, material: timberMat, position: [wTop * 0.30, groundH + midH + topH * 0.5, topFrontZ + 0.02], rotation: [0, 0, -0.62]}),
        renderWindow('twin-c', 0, groundH + midH + topH * 0.5, topFrontZ + 0.08, 0.92),
      ),

    // Steep pitched slate roof + gable timber bargeboards + ridge beam
    el('mesh', {geometry: geos.gableFill, material: plasterMat, position: [0, roofBaseY, 0], castShadow: true}),
    el('mesh', {
      geometry: geos.roofSlope,
      material: roofMat,
      position: [-slopeOffsetX, roofBaseY + roofPitchH * 0.5, 0],
      rotation: [0, 0, roofAngle],
      castShadow: true,
      receiveShadow: true,
    }),
    el('mesh', {
      geometry: geos.roofSlope,
      material: roofMat,
      position: [slopeOffsetX, roofBaseY + roofPitchH * 0.5, 0],
      rotation: [0, 0, -roofAngle],
      castShadow: true,
      receiveShadow: true,
    }),
    el('mesh', {geometry: geos.ridgeCap, material: ironMat, position: [0, roofBaseY + roofPitchH + 0.08, 0], castShadow: true}),
    // Gable attic glowing window
    renderWindow('attic-win', 0, roofBaseY + roofPitchH * 0.36, dTop * 0.5 + 0.11, 0.66),

    // Tall weathered stone chimney + stepped cap + twin clay chimney pots
    el(
      'group',
      {position: [doorSide * (wTop * 0.34), roofBaseY + roofPitchH * 0.35, -dTop * 0.24 + chimneyJitter]},
      el('mesh', {geometry: geos.chimney, material: stoneMat, position: [0, roofPitchH * 0.32, 0], castShadow: true}),
      el('mesh', {geometry: geos.chimneyCap, material: stoneMat, position: [0, roofPitchH * 0.74 + 0.45, 0], castShadow: true}),
      el('mesh', {geometry: geos.pot, material: plasterMat, position: [-0.16, roofPitchH * 0.74 + 0.68, 0]}),
      el('mesh', {geometry: geos.pot, material: plasterMat, position: [0.16, roofPitchH * 0.74 + 0.68, 0]}),
    ),
  );
};

// ---------------------------------------------------------------------------
// 4. Dais & Grand Steps
// ---------------------------------------------------------------------------

const DaisStructure: React.FC<{
  width: number;
  height: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
  variant: number;
}> = ({width, height, depth, stoneHex, trimHex, variant}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.84}),
    [stoneHex],
  );
  const marbleMat = useMemo(
    () => getWeatheringMaterial('veinedMarble', {colorHex: trimHex, roughness: 0.38, metalness: 0.14}),
    [trimHex],
  );
  const isRound = variant % 2 === 0;
  const tierH = height / 3;

  const geos = useMemo(() => {
    if (isRound) {
      return {
        t1: new THREE.CylinderGeometry(width * 0.5, width * 0.53, tierH, 12),
        t2: new THREE.CylinderGeometry(width * 0.41, width * 0.43, tierH, 12),
        t3: new THREE.CylinderGeometry(width * 0.32, width * 0.34, tierH, 12),
        ring: new THREE.TorusGeometry(width * 0.33, 0.035, 8, 24),
        bollard: new THREE.CylinderGeometry(0.11, 0.14, 0.46, 8),
      };
    }
    return {
      t1: new RoundedBoxGeometry(width, tierH, depth, 2, 0.04),
      t2: new RoundedBoxGeometry(width * 0.82, tierH, depth * 0.82, 2, 0.04),
      t3: new RoundedBoxGeometry(width * 0.64, tierH, depth * 0.64, 2, 0.04),
      ring: new RoundedBoxGeometry(width * 0.65, 0.045, depth * 0.65, 2, 0.015),
      bollard: new THREE.CylinderGeometry(0.11, 0.14, 0.46, 8),
    };
  }, [isRound, width, depth, tierH]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      marbleMat.dispose();
    };
  }, [geos, stoneMat, marbleMat]);

  return el(
    'group',
    null,
    el('mesh', {geometry: geos.t1, material: stoneMat, position: [0, tierH * 0.5, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.t2, material: stoneMat, position: [0, tierH * 1.5, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.t3, material: marbleMat, position: [0, tierH * 2.5, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {
      geometry: geos.ring,
      material: marbleMat,
      position: [0, height - 0.02, 0],
      rotation: isRound ? [Math.PI / 2, 0, 0] : [0, 0, 0],
    }),
    // Corner low carved stone bollards
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const rad = Math.min(width, depth) * 0.48;
      return el('mesh', {
        key: `bd-${i}`,
        geometry: geos.bollard,
        material: stoneMat,
        position: [Math.cos(a) * rad, tierH + 0.22, Math.sin(a) * rad],
        castShadow: true,
      });
    }),
  );
};

const StepsStructure: React.FC<{
  width: number;
  height: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
}> = ({width, height, depth, stoneHex, trimHex}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.86}),
    [stoneHex],
  );
  const trimMat = useMemo(
    () => getWeatheringMaterial('veinedMarble', {colorHex: trimHex, roughness: 0.45}),
    [trimHex],
  );

  const count = 6;
  const riser = height / count;
  const tread = depth / count;

  const geos = useMemo(() => {
    const step = new RoundedBoxGeometry(width, riser, tread + 0.08, 2, 0.028);
    const nose = new RoundedBoxGeometry(width + 0.04, riser * 0.34, 0.09, 2, 0.02);
    const cheek = new RoundedBoxGeometry(0.32, height * 0.65, depth + 0.25, 2, 0.04);
    const newel = new RoundedBoxGeometry(0.46, riser * 2.8, 0.46, 2, 0.04);
    return {step, nose, cheek, newel};
  }, [width, height, depth, riser, tread]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      trimMat.dispose();
    };
  }, [geos, stoneMat, trimMat]);

  return el(
    'group',
    null,
    ...Array.from({length: count}, (_, i) => {
      const sy = riser * (i + 0.5);
      const sz = depth * 0.5 - tread * (i + 0.5);
      const stackedH = i + 1;
      return el(
        'group',
        {key: `st-${i}`},
        el('mesh', {
          geometry: geos.step,
          material: stoneMat,
          position: [0, riser * stackedH * 0.5, sz],
          scale: [1, stackedH, 1],
          castShadow: true,
          receiveShadow: true,
        }),
        el('mesh', {
          geometry: geos.nose,
          material: trimMat,
          position: [0, sy + riser * 0.36, sz + tread * 0.52],
        }),
      );
    }),
    // Flanking stone stringer cheek walls + bottom newel posts
    el('mesh', {geometry: geos.cheek, material: stoneMat, position: [-width * 0.5 - 0.14, height * 0.32, 0], castShadow: true}),
    el('mesh', {geometry: geos.cheek, material: stoneMat, position: [width * 0.5 + 0.14, height * 0.32, 0], castShadow: true}),
    el('mesh', {geometry: geos.newel, material: trimMat, position: [-width * 0.5 - 0.14, riser * 1.4, depth * 0.55], castShadow: true}),
    el('mesh', {geometry: geos.newel, material: trimMat, position: [width * 0.5 + 0.14, riser * 1.4, depth * 0.55], castShadow: true}),
  );
};

// ---------------------------------------------------------------------------
// 5. Gothic Indigo Academy Spire
// ---------------------------------------------------------------------------

const SpireStructure: React.FC<{
  width: number;
  height: number;
  stoneHex: string;
  trimHex: string;
  windowGlowHex: string;
  frameState: WorldFrameState;
}> = ({width, height, stoneHex, trimHex, windowGlowHex, frameState}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.85, grimeHeight: height * 0.25, grimeStrength: 0.45}),
    [stoneHex, height],
  );
  const roofMat = useMemo(
    () => getWeatheringMaterial('slateRoof', {colorHex: '#1b223b', roughness: 0.62, metalness: 0.18}),
    [],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: trimHex, roughness: 0.35, metalness: 0.85}),
    [trimHex],
  );
  const slitMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(windowGlowHex),
        emissive: new THREE.Color(windowGlowHex),
        emissiveIntensity: 1.75,
        roughness: 0.2,
      }),
    [windowGlowHex],
  );
  slitMat.emissiveIntensity = 1.65 + 0.16 * Math.sin(frameState.time * 2.2);

  const baseH = height * 0.46;
  const belfryH = height * 0.18;
  const coneH = height * 0.36;

  const geos = useMemo(() => {
    const base = new THREE.CylinderGeometry(width * 0.44, width * 0.56, baseH, 8);
    const fin = new RoundedBoxGeometry(width * 0.16, baseH * 0.9, width * 0.34, 2, 0.04);
    const cornice = new THREE.CylinderGeometry(width * 0.52, width * 0.46, 0.46, 8);
    const belfry = new THREE.CylinderGeometry(width * 0.38, width * 0.42, belfryH, 8);
    const cap = new THREE.ConeGeometry(width * 0.46, coneH, 8);
    const pinnacle = new THREE.ConeGeometry(width * 0.11, coneH * 0.30, 6);
    const finialShaft = new THREE.CylinderGeometry(0.03, 0.06, 1.35, 6);
    const finialOrb = new THREE.SphereGeometry(0.16, 10, 8);
    const lancet = new RoundedBoxGeometry(width * 0.13, belfryH * 0.72, 0.12, 1, 0.03);
    const tallSlit = new RoundedBoxGeometry(width * 0.10, baseH * 0.42, 0.12, 1, 0.03);
    return {base, fin, cornice, belfry, cap, pinnacle, finialShaft, finialOrb, lancet, tallSlit};
  }, [width, baseH, belfryH, coneH]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      roofMat.dispose();
      ironMat.dispose();
      slitMat.dispose();
    };
  }, [geos, stoneMat, roofMat, ironMat, slitMat]);

  return el(
    'group',
    null,
    el('mesh', {geometry: geos.base, material: stoneMat, position: [0, baseH * 0.5, 0], castShadow: true, receiveShadow: true}),
    // 4 corner flying-buttress fins
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      return el('mesh', {
        key: `fin-${i}`,
        geometry: geos.fin,
        material: stoneMat,
        position: [Math.cos(a) * width * 0.52, baseH * 0.42, Math.sin(a) * width * 0.52],
        rotation: [0, -a + Math.PI / 2, 0],
        castShadow: true,
      });
    }),
    // Narrow glowing lancet slits on lower tower & belfry
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2;
      return el(
        'group',
        {key: `sl-${i}`},
        el('mesh', {
          geometry: geos.tallSlit,
          material: slitMat,
          position: [Math.cos(a) * width * 0.46, baseH * 0.62, Math.sin(a) * width * 0.46],
          rotation: [0, -a + Math.PI / 2, 0],
        }),
        el('mesh', {
          geometry: geos.lancet,
          material: slitMat,
          position: [Math.cos(a) * width * 0.37, baseH + belfryH * 0.55, Math.sin(a) * width * 0.37],
          rotation: [0, -a + Math.PI / 2, 0],
        }),
      );
    }),
    el('mesh', {geometry: geos.cornice, material: stoneMat, position: [0, baseH + 0.16, 0], castShadow: true}),
    el('mesh', {geometry: geos.belfry, material: stoneMat, position: [0, baseH + belfryH * 0.5 + 0.25, 0], castShadow: true}),
    // Ring of 4 corner dormer pinnacles
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      return el('mesh', {
        key: `pn-${i}`,
        geometry: geos.pinnacle,
        material: roofMat,
        position: [Math.cos(a) * width * 0.40, baseH + belfryH + 0.55, Math.sin(a) * width * 0.40],
        castShadow: true,
      });
    }),
    // Tapering octagonal slate roof spire + gilded finial
    el('mesh', {geometry: geos.cap, material: roofMat, position: [0, baseH + belfryH + coneH * 0.5 + 0.18, 0], castShadow: true}),
    el('mesh', {geometry: geos.finialShaft, material: ironMat, position: [0, height + 0.55, 0]}),
    el('mesh', {geometry: geos.finialOrb, material: ironMat, position: [0, height + 0.92, 0]}),
  );
};

// ---------------------------------------------------------------------------
// 6. Curved Stadium Arena Tier
// ---------------------------------------------------------------------------

const ArenaTierStructure: React.FC<{
  width: number;
  height: number;
  depth: number;
  stoneHex: string;
  trimHex: string;
}> = ({width, height, depth, stoneHex, trimHex}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.88, grimeHeight: 2.2, grimeStrength: 0.5}),
    [stoneHex],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: trimHex, roughness: 0.52, metalness: 0.8}),
    [trimHex],
  );

  const segments = 5;
  const rows = 4;
  const segW = (width / segments) * 1.08;
  const curveDepth = depth * 0.28;

  const geos = useMemo(() => {
    const retain = new RoundedBoxGeometry(segW, height * 0.42, depth * 0.34, 2, 0.045);
    const tierBlock = new RoundedBoxGeometry(segW, height * 0.22, depth * 0.28, 2, 0.035);
    const rail = new RoundedBoxGeometry(segW, 0.09, 0.09, 1, 0.02);
    const post = new THREE.CylinderGeometry(0.055, 0.065, 0.85, 8);
    const buttress = new RoundedBoxGeometry(0.42, height, depth * 0.55, 2, 0.05);
    const bracket = new RoundedBoxGeometry(0.14, 0.42, 0.32, 1, 0.02);
    return {retain, tierBlock, rail, post, buttress, bracket};
  }, [segW, height, depth]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      ironMat.dispose();
    };
  }, [geos, stoneMat, ironMat]);

  return el(
    'group',
    null,
    ...Array.from({length: segments}, (_, s) => {
      const u = (s / (segments - 1)) - 0.5;
      const x = u * width * 0.88;
      const z = Math.pow(u * 2, 2) * curveDepth;
      const rotY = -u * 0.38;
      return el(
        'group',
        {key: `seg-${s}`, position: [x, 0, z], rotation: [0, rotY, 0]},
        // Lower stadium retaining wall
        el('mesh', {geometry: geos.retain, material: stoneMat, position: [0, height * 0.21, 0], castShadow: true, receiveShadow: true}),
        // 4 stepped curved seating tier risers
        ...Array.from({length: rows}, (_, r) =>
          el('mesh', {
            key: `tr-${r}`,
            geometry: geos.tierBlock,
            material: stoneMat,
            position: [0, height * 0.40 + r * (height * 0.17), -depth * (0.16 + r * 0.24)],
            castShadow: true,
            receiveShadow: true,
          }),
        ),
        // Upper safety crowd railing + torch mounting brackets
        el('mesh', {geometry: geos.rail, material: ironMat, position: [0, height * 0.42 + 0.72, depth * 0.14]}),
        el('mesh', {geometry: geos.post, material: ironMat, position: [-segW * 0.42, height * 0.42 + 0.38, depth * 0.14]}),
        el('mesh', {geometry: geos.bracket, material: ironMat, position: [0, height * 0.32, depth * 0.26]}),
        s % 2 === 0 &&
          el('mesh', {geometry: geos.buttress, material: stoneMat, position: [segW * 0.48, height * 0.5, -depth * 0.6], castShadow: true}),
      );
    }),
  );
};

// ---------------------------------------------------------------------------
// 7. Towering Jagged Basalt Cavern Rib + Glowing Vein
// ---------------------------------------------------------------------------

const CavernRibStructure: React.FC<{
  width: number;
  height: number;
  glowHex: string;
  stoneHex: string;
  seed: number;
  frameState: WorldFrameState;
}> = ({width, height, glowHex, stoneHex, seed, frameState}) => {
  const rockMat = useMemo(
    () => getWeatheringMaterial('crackedEarth', {colorHex: stoneHex, roughness: 0.94, grimeHeight: 2.5, grimeStrength: 0.6}),
    [stoneHex],
  );
  const pulse = 0.78 + 0.26 * Math.sin(frameState.time * 2.4 + seed * 0.3) + frameState.subBass * 0.35;
  const veinMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(glowHex),
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 1.5,
        roughness: 0.3,
      }),
    [glowHex],
  );
  veinMat.emissiveIntensity = 1.45 * pulse;

  const geos = useMemo(() => {
    const rng = createSeededRng(seed);
    const ribPts = [
      new THREE.Vector3(-width * 0.36, -0.2, 0),
      new THREE.Vector3(-width * 0.28, height * 0.34, (rng() - 0.5) * 0.6),
      new THREE.Vector3(-width * 0.06, height * 0.72, (rng() - 0.5) * 0.8),
      new THREE.Vector3(width * 0.26, height * 0.96, (rng() - 0.5) * 0.7),
      new THREE.Vector3(width * 0.48, height * 1.04, 0),
    ];
    const ribCurve = new THREE.CatmullRomCurve3(ribPts);
    const main = new THREE.TubeGeometry(ribCurve, 22, Math.max(0.55, width * 0.14), 7, false);

    // Inner glowing magma/crystal vein hugging underside of rib curve
    const veinPts = ribPts.map((p) => p.clone().add(new THREE.Vector3(0.28, -0.22, 0.26)));
    const vein = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(veinPts), 18, 0.085, 6, false);

    // Jagged basalt root buttresses gripping ground y = 0
    const root1 = new RoundedBoxGeometry(width * 0.36, height * 0.34, width * 0.28, 1, 0.09);
    const shard = new THREE.ConeGeometry(0.42, 1.45, 5);
    return {main, vein, root1, shard};
  }, [width, height, seed]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      rockMat.dispose();
      veinMat.dispose();
    };
  }, [geos, rockMat, veinMat]);

  return el(
    'group',
    null,
    el('mesh', {geometry: geos.main, material: rockMat, castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.vein, material: veinMat}),
    el('mesh', {geometry: geos.root1, material: rockMat, position: [-width * 0.38, height * 0.12, 0], rotation: [0.08, 0.3, -0.18], castShadow: true}),
    el('mesh', {geometry: geos.shard, material: veinMat, position: [-width * 0.18, 0.45, 0.52], rotation: [0.22, 0.4, -0.25], scale: [0.42, 0.65, 0.42]}),
  );
};

// ---------------------------------------------------------------------------
// 8. Imposing Obsidian Stepped Throne & Tall Glowing Stained Lancet
// ---------------------------------------------------------------------------

const ThroneSeatStructure: React.FC<{
  width: number;
  height: number;
  stoneHex: string;
  trimHex: string;
  bannerHex: string;
}> = ({width, height, stoneHex, trimHex, bannerHex}) => {
  const obsMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: stoneHex === '#484d59' ? '#171923' : stoneHex, roughness: 0.28, metalness: 0.62}),
    [stoneHex],
  );
  const goldMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: trimHex, roughness: 0.30, metalness: 0.90}),
    [trimHex],
  );
  const velvetMat = useMemo(
    () => getWeatheringMaterial('royalBanner', {colorHex: bannerHex, roughness: 0.92}),
    [bannerHex],
  );

  const geos = useMemo(() => {
    const step1 = new RoundedBoxGeometry(width * 2.2, 0.24, width * 1.9, 2, 0.04);
    const step2 = new RoundedBoxGeometry(width * 1.65, 0.24, width * 1.45, 2, 0.04);
    const plinth = new RoundedBoxGeometry(width * 1.05, 0.52, width * 0.92, 3, 0.045);
    const cushion = new RoundedBoxGeometry(width * 0.86, 0.16, width * 0.78, 3, 0.055);
    const backShape = buildThroneBackShape(width * 1.18, height * 0.86);
    const back = new THREE.ExtrudeGeometry(backShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
      curveSegments: 10,
    });
    back.translate(0, 0, -0.14);
    const arm = new RoundedBoxGeometry(0.24, 0.34, width * 0.96, 3, 0.045);
    const spire = new THREE.ConeGeometry(0.095, 0.72, 6);
    const trimBar = new RoundedBoxGeometry(width * 0.96, 0.08, 0.08, 2, 0.02);
    return {step1, step2, plinth, cushion, back, arm, spire, trimBar};
  }, [width, height]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      obsMat.dispose();
      goldMat.dispose();
      velvetMat.dispose();
    };
  }, [geos, obsMat, goldMat, velvetMat]);

  return el(
    'group',
    null,
    // Stepped obsidian throne podium grounded at y = 0
    el('mesh', {geometry: geos.step1, material: obsMat, position: [0, 0.12, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.step2, material: obsMat, position: [0, 0.36, -0.10], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.plinth, material: obsMat, position: [0, 0.74, -0.16], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.cushion, material: velvetMat, position: [0, 1.06, -0.10], castShadow: true}),
    // High winged Gothic backrest + gold crest trim
    el('mesh', {geometry: geos.back, material: obsMat, position: [0, 0.82, -width * 0.56], castShadow: true}),
    el('mesh', {geometry: geos.trimBar, material: goldMat, position: [0, 1.95, -width * 0.42]}),
    // Carved armrests & flanking pointed Gothic crown finials
    el('mesh', {geometry: geos.arm, material: obsMat, position: [-width * 0.56, 1.18, -0.12], castShadow: true}),
    el('mesh', {geometry: geos.arm, material: obsMat, position: [width * 0.56, 1.18, -0.12], castShadow: true}),
    el('mesh', {geometry: geos.spire, material: goldMat, position: [-width * 0.54, height * 0.74 + 0.86, -width * 0.56], castShadow: true}),
    el('mesh', {geometry: geos.spire, material: goldMat, position: [width * 0.54, height * 0.74 + 0.86, -width * 0.56], castShadow: true}),
    el('mesh', {geometry: geos.spire, material: goldMat, position: [0, height * 0.86 + 0.96, -width * 0.56], scale: [1.15, 1.35, 1.15], castShadow: true}),
  );
};

const StainedLancetStructure: React.FC<{
  width: number;
  height: number;
  stoneHex: string;
  windowGlowHex: string;
  bannerHex: string;
  frameState: WorldFrameState;
}> = ({width, height, stoneHex, windowGlowHex, bannerHex, frameState}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.86}),
    [stoneHex],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#1b1e26', roughness: 0.5, metalness: 0.82}),
    [],
  );

  const glassTex = useMemo(() => makeStainedGlassTexture(windowGlowHex, bannerHex), [windowGlowHex, bannerHex]);
  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: glassTex,
        emissiveMap: glassTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.55,
        roughness: 0.25,
      }),
    [glassTex],
  );
  glassMat.emissiveIntensity = 1.48 + 0.12 * Math.sin(frameState.time * 1.4);

  const geos = useMemo(() => {
    const wh = Math.min(height * 0.84, Math.max(1.2, height - 0.82));
    const winShape = buildPointedWindowShape(width * 0.78, wh);
    const glass = new THREE.ShapeGeometry(winShape, 16);

    // Thick surrounding beveled stone embrasure with punched lancet opening
    const outerShape = new THREE.Shape();
    outerShape.moveTo(-width * 0.62, 0);
    outerShape.lineTo(width * 0.62, 0);
    outerShape.lineTo(width * 0.62, height);
    outerShape.lineTo(-width * 0.62, height);
    outerShape.closePath();

    const hole = new THREE.Path();
    const hw = width * 0.39;
    hole.moveTo(-hw, 0.55);
    hole.lineTo(hw, 0.55);
    hole.lineTo(hw, 0.55 + wh * 0.58);
    hole.quadraticCurveTo(hw * 0.92, 0.55 + wh * 0.86, 0, 0.55 + wh);
    hole.quadraticCurveTo(-hw * 0.92, 0.55 + wh * 0.86, -hw, 0.55 + wh * 0.58);
    hole.closePath();
    outerShape.holes.push(hole);

    const frame = new THREE.ExtrudeGeometry(outerShape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 2,
      curveSegments: 12,
    });
    frame.translate(0, 0, -0.34);

    const mullionV = new RoundedBoxGeometry(0.11, wh * 0.70, 0.18, 1, 0.02);
    const oculus = new THREE.TorusGeometry(width * 0.17, 0.05, 8, 20);
    const sill = new RoundedBoxGeometry(width * 1.38, 0.28, 0.92, 2, 0.04);
    return {glass, frame, mullionV, oculus, sill};
  }, [width, height]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      ironMat.dispose();
      glassMat.dispose();
      glassTex.dispose();
    };
  }, [geos, stoneMat, ironMat, glassMat, glassTex]);

  return el(
    'group',
    null,
    el('mesh', {geometry: geos.frame, material: stoneMat, castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.sill, material: stoneMat, position: [0, 0.14, 0.04], castShadow: true}),
    // Luminous procedural stained-glass lancet pane
    el('mesh', {geometry: geos.glass, material: glassMat, position: [0, 0.55, -0.06]}),
    // Iron tracery mullions + rose oculus ring
    el('mesh', {geometry: geos.mullionV, material: ironMat, position: [0, 0.55 + height * 0.30, 0.04]}),
    el('mesh', {geometry: geos.oculus, material: ironMat, position: [0, 0.55 + height * 0.65, 0.05]}),
  );
};

// ---------------------------------------------------------------------------
// 9. Twisted Gnarled Dark-Forest Tree (TubeGeometry splines + root flares)
// ---------------------------------------------------------------------------

const GnarledTreeStructure: React.FC<{
  height: number;
  width: number;
  stoneHex: string;
  seed: number;
}> = ({height, width, stoneHex, seed}) => {
  const barkMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: stoneHex === '#484d59' ? '#252126' : stoneHex, roughness: 0.95, grimeHeight: 1.8, grimeStrength: 0.6}),
    [stoneHex],
  );

  const geos = useMemo(() => {
    const rng = createSeededRng(seed);
    const list: THREE.BufferGeometry[] = [];
    const baseR = Math.max(0.28, width * 0.24);

    // Primary twisted dark trunk curve
    const trunkPts = [
      new THREE.Vector3(0, -0.15, 0),
      new THREE.Vector3((rng() - 0.5) * 0.55, height * 0.24, (rng() - 0.5) * 0.55),
      new THREE.Vector3((rng() - 0.5) * 0.9, height * 0.52, (rng() - 0.5) * 0.7),
      new THREE.Vector3((rng() - 0.5) * 0.65, height * 0.78, (rng() - 0.5) * 0.5),
      new THREE.Vector3((rng() - 0.5) * 0.8, height, (rng() - 0.5) * 0.6),
    ];
    const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 22, baseR, 9, false);
    // Taper trunk radius smoothly upward for organic gnarled silhouette
    const pos = trunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, y / Math.max(0.1, height)));
      const center = trunkCurve.getPoint(t);
      const factor = 1.18 - t * 0.76 + Math.sin(t * 14.0) * 0.05;
      pos.setXYZ(
        i,
        center.x + (pos.getX(i) - center.x) * factor,
        pos.getY(i),
        center.z + (pos.getZ(i) - center.z) * factor,
      );
    }
    trunkGeo.computeVertexNormals();
    list.push(trunkGeo);

    // 4 gnarled root buttresses gripping ground y = 0
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + rng() * 0.6;
      const spread = baseR * (3.6 + rng() * 1.4);
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * baseR * 0.35, height * 0.16, Math.sin(a) * baseR * 0.35),
        new THREE.Vector3(Math.cos(a) * spread * 0.55, height * 0.06, Math.sin(a) * spread * 0.55),
        new THREE.Vector3(Math.cos(a) * spread, -0.08, Math.sin(a) * spread),
      ]);
      list.push(new THREE.TubeGeometry(rootCurve, 10, baseR * 0.32, 7, false));
    }

    // 6 twisting arching limbs + fine secondary twigs
    const limbCount = 6;
    for (let b = 0; b < limbCount; b++) {
      const tStart = 0.42 + (b / limbCount) * 0.46;
      const origin = trunkCurve.getPoint(tStart);
      const a = b * 2.15 + rng() * 0.55;
      const reach = height * (0.28 + rng() * 0.22);
      const mid = origin.clone().add(new THREE.Vector3(Math.cos(a) * reach * 0.55, reach * 0.32, Math.sin(a) * reach * 0.55));
      const end = origin.clone().add(new THREE.Vector3(Math.cos(a + 0.35) * reach, reach * (0.48 + rng() * 0.28), Math.sin(a + 0.35) * reach));
      const limbCurve = new THREE.CatmullRomCurve3([origin, mid, end]);
      list.push(new THREE.TubeGeometry(limbCurve, 12, baseR * 0.24 * (1.1 - tStart * 0.55), 6, false));

      // Forked twig off mid-limb
      const twigA = a + (b % 2 === 0 ? 0.85 : -0.85);
      const twigEnd = mid.clone().add(new THREE.Vector3(Math.cos(twigA) * reach * 0.48, reach * 0.34, Math.sin(twigA) * reach * 0.48));
      list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([mid, twigEnd]), 7, baseR * 0.11, 5, false));
    }
    return list;
  }, [height, width, seed]);

  useEffect(() => {
    return () => {
      geos.forEach((g) => g.dispose());
      barkMat.dispose();
    };
  }, [geos, barkMat]);

  return el(
    'group',
    null,
    ...geos.map((g, i) =>
      el('mesh', {key: `tr-${i}`, geometry: g, material: barkMat, castShadow: true, receiveShadow: true}),
    ),
  );
};

// ---------------------------------------------------------------------------
// 10. Freestanding Street Lamppost wrapper (when lantern has y === 0)
// ---------------------------------------------------------------------------

const LamppostWrapper: React.FC<{
  height: number;
  glowHex: string;
  frameState: WorldFrameState;
  seed: number;
}> = ({height, glowHex, frameState, seed}) => {
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#20242e', roughness: 0.48, metalness: 0.85}),
    [],
  );
  const geos = useMemo(() => {
    const base = new THREE.CylinderGeometry(0.14, 0.24, 0.55, 8);
    const shaft = new THREE.CylinderGeometry(0.055, 0.088, height, 8);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, height - 0.12, 0),
      new THREE.Vector3(0, height + 0.32, 0.22),
      new THREE.Vector3(0, height + 0.26, 0.58),
      new THREE.Vector3(0, height + 0.08, 0.62),
    ]);
    const arm = new THREE.TubeGeometry(armCurve, 12, 0.032, 6, false);
    return {base, shaft, arm};
  }, [height]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      ironMat.dispose();
    };
  }, [geos, ironMat]);

  return el(
    'group',
    null,
    el('mesh', {geometry: geos.base, material: ironMat, position: [0, 0.275, 0], castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.shaft, material: ironMat, position: [0, height * 0.5, 0], castShadow: true}),
    el('mesh', {geometry: geos.arm, material: ironMat, castShadow: true}),
    el(HangingLanternProp, {
      position: [0, height + 0.04, 0.62],
      frameState,
      glowHex,
      phaseSeed: seed,
      chainLength: 0.26,
      lightEnabled: true,
    }),
  );
};

// ---------------------------------------------------------------------------
// Public Dispatcher Component: BiomeStructure
// ---------------------------------------------------------------------------

export const BiomeStructure: React.FC<BiomeStructureProps> = ({
  spec,
  frameState,
  windowGlowHex,
  bannerHex,
  stoneHex = '#484d59',
  trimHex = '#7c7568',
}) => {
  const seed = useMemo(() => hashStringSeed(spec.id), [spec.id]);
  const sColor = spec.colorHex ?? stoneHex;
  const gColor = spec.glowHex ?? windowGlowHex;
  const rotY = spec.rotationY ?? 0;
  const scale = spec.scale ?? [1, 1, 1];
  const variant = spec.variant ?? 0;

  let body: React.ReactNode = null;
  switch (spec.kind) {
    case 'pillar':
    case 'pillar_chipped':
      body = el(PillarStructure, {
        height: spec.height ?? 6.2,
        width: spec.width ?? 1.0,
        chipped: spec.kind === 'pillar_chipped',
        stoneHex: sColor,
        trimHex,
        seed,
      });
      break;
    case 'gothic_arch':
      body = el(GothicArchBay, {
        span: spec.width ?? 5.4,
        height: spec.height ?? 6.6,
        depth: spec.depth ?? 1.1,
        stoneHex: sColor,
        trimHex,
        windowGlowHex: gColor,
        frameState,
        withLantern: variant % 2 === 0,
        includePiers: true,
        seed,
      });
      break;
    case 'colonnade_span':
      body = el(ColonnadeSpanStructure, {
        span: spec.width ?? 10.2,
        height: spec.height ?? 6.8,
        depth: spec.depth ?? 1.05,
        stoneHex: sColor,
        trimHex,
        windowGlowHex: gColor,
        frameState,
        seed,
      });
      break;
    case 'townhouse':
      body = el(TownhouseStructure, {
        width: spec.width ?? 4.4,
        height: spec.height ?? 7.2,
        depth: spec.depth ?? 3.8,
        stoneHex: sColor,
        windowGlowHex: gColor,
        variant,
        frameState,
        seed,
      });
      break;
    case 'brazier':
      body = el(BrazierProp, {
        frameState,
        flameHex: spec.glowHex ?? '#ff8b20',
        stoneHex: sColor,
        trimHex,
        phaseSeed: seed,
        lightEnabled: true,
      });
      break;
    case 'lantern':
      if (spec.position[1] <= 0.15) {
        body = el(LamppostWrapper, {
          height: spec.height ?? 3.4,
          glowHex: gColor,
          frameState,
          seed,
        });
      } else {
        body = el(HangingLanternProp, {
          frameState,
          glowHex: gColor,
          phaseSeed: seed,
          mountWall: variant % 2 === 1,
          lightEnabled: true,
        });
      }
      break;
    case 'banner':
      body = el(WindBannerProp, {
        frameState,
        colorHex: spec.colorHex ?? bannerHex,
        trimHex: trimHex === '#7c7568' ? '#c89b44' : trimHex,
        width: spec.width ?? 0.92,
        height: spec.height ?? 2.45,
        phaseSeed: seed,
        wallMounted: spec.position[1] > 0.35,
      });
      break;
    case 'wall_sconce':
      body = el(WallSconceProp, {
        frameState,
        glowHex: gColor,
        phaseSeed: seed,
        lightEnabled: true,
      });
      break;
    case 'dais':
      body = el(DaisStructure, {
        width: spec.width ?? 4.8,
        height: spec.height ?? 0.72,
        depth: spec.depth ?? 4.8,
        stoneHex: sColor,
        trimHex,
        variant,
      });
      break;
    case 'steps':
      body = el(StepsStructure, {
        width: spec.width ?? 4.2,
        height: spec.height ?? 1.25,
        depth: spec.depth ?? 2.8,
        stoneHex: sColor,
        trimHex,
      });
      break;
    case 'spire':
      body = el(SpireStructure, {
        width: spec.width ?? 3.4,
        height: spec.height ?? 14.5,
        stoneHex: sColor,
        trimHex,
        windowGlowHex: gColor,
        frameState,
      });
      break;
    case 'arena_tier':
      body = el(ArenaTierStructure, {
        width: spec.width ?? 9.2,
        height: spec.height ?? 4.2,
        depth: spec.depth ?? 4.0,
        stoneHex: sColor,
        trimHex,
      });
      break;
    case 'cavern_rib':
      body = el(CavernRibStructure, {
        width: spec.width ?? 7.0,
        height: spec.height ?? 11.5,
        glowHex: gColor,
        stoneHex: sColor,
        seed,
        frameState,
      });
      break;
    case 'throne_seat':
      body = el(ThroneSeatStructure, {
        width: spec.width ?? 1.8,
        height: spec.height ?? 3.8,
        stoneHex: sColor,
        trimHex: trimHex === '#7c7568' ? '#c89b44' : trimHex,
        bannerHex: spec.colorHex ?? bannerHex,
      });
      break;
    case 'stained_lancet':
      body = el(StainedLancetStructure, {
        width: spec.width ?? 3.2,
        height: spec.height ?? 8.2,
        stoneHex: sColor,
        windowGlowHex: gColor,
        bannerHex,
        frameState,
      });
      break;
    case 'gnarled_tree':
      body = el(GnarledTreeStructure, {
        height: spec.height ?? 6.8,
        width: spec.width ?? 2.4,
        stoneHex: sColor,
        seed,
      });
      break;
    case 'market_awning':
      body = el(MarketAwningStructure, {
        width: spec.width ?? 3.2,
        depth: spec.depth ?? 1.5,
        accentHex: spec.colorHex ?? bannerHex,
        trimHex,
        variant,
      });
      break;
    case 'stone_bridge':
      body = el(StoneBridgeStructure, {
        width: spec.width ?? 8.5,
        depth: spec.depth ?? 2.8,
        stoneHex: sColor,
        trimHex,
        glowHex: gColor,
        frameState,
      });
      break;
    case 'willow_tree':
      body = el(WillowTreeStructure, {
        height: spec.height ?? 6.4,
        width: spec.width ?? 2.8,
        trunkHex: trimHex,
        foliageHex: spec.colorHex ?? '#6fa866',
        frameState,
        seed,
      });
      break;
    case 'courtyard_bench':
      body = el(CourtyardBenchStructure, {trimHex});
      break;
    case 'tea_table':
      body = el(TeaTableStructure, {trimHex});
      break;
    case 'lantern_string':
      body = el(LanternStringStructure, {
        width: spec.width ?? 6.8,
        glowHex: gColor,
        frameState,
        seed,
      });
      break;
    case 'flower_box':
      body = el(FlowerBoxStructure, {trimHex, variant});
      break;
  }

  return el(
    'group',
    {
      name: spec.id,
      position: spec.position,
      rotation: [0, rotY, 0],
      scale,
    },
    body,
  );
};
