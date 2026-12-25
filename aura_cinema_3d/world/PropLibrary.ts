import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {createSeededRng, WorldFrameState} from './types';
import {getWeatheringMaterial, setMaterialWindTime} from './WeatheringMaterial';

// Helper for R3F intrinsic elements & React components inside a pure .ts module (zero JSX syntax).
const el = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type: string | React.ComponentType<any>,
  props?: Record<string, unknown> | null,
  ...children: React.ReactNode[]
): React.ReactElement =>
  React.createElement(type as unknown as React.ElementType, props, ...children);

/** Deterministic integer seed hash from arbitrary identifier string. */
export function hashStringSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic unit phase offset [0..100] from a seed integer or string. */
export function propPhaseOffset(seed: number | string | undefined, fallback = 0): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return ((Math.abs(seed) * 1.6180339) % 100);
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return (hashStringSeed(seed) % 10000) / 100;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Custom GLSL Multi-Tongue Flame Shader (clamped pow(max(0.0, ...)) for ANGLE)
// ---------------------------------------------------------------------------

const FLAME_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uBass;
  uniform float uSway;
  varying vec2 vUv;
  varying float vHeight;

  void main() {
    vUv = uv;
    vHeight = clamp(uv.y, 0.0, 1.0);
    vec3 p = position;

    // Taper width organically toward upper flame tips while keeping base seated
    float tipBend = pow(max(0.0, vHeight), 1.6);
    float gust = sin(uTime * 6.4 + uPhase + vHeight * 5.2) * 0.55
               + sin(uTime * 11.7 + uPhase * 1.7 + vHeight * 8.4) * 0.25;
    p.x += gust * tipBend * uSway * (1.0 + uBass * 0.55);
    p.z += cos(uTime * 5.3 + uPhase * 1.3 + vHeight * 4.5) * tipBend * uSway * 0.45;
    p.y *= 1.0 + uBass * 0.28 + sin(uTime * 9.2 + uPhase) * 0.06;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uBass;
  uniform vec3 uColorCore;
  uniform vec3 uColorMid;
  uniform vec3 uColorTip;
  varying vec2 vUv;
  varying float vHeight;

  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash2(i);
    float b = hash2(i + vec2(1.0, 0.0));
    float c = hash2(i + vec2(0.0, 1.0));
    float d = hash2(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      v += amp * noise2(p);
      p = p * 2.05 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    float h = clamp(vUv.y, 0.0, 1.0);
    float cx = (vUv.x - 0.5) * 2.0;

    // Multi-tongue sculpted silhouette: central tall tongue + flanking flickers
    float flow1 = fbm(vec2(cx * 2.6 + uPhase * 0.13, h * 3.8 - uTime * 3.4));
    float flow2 = fbm(vec2(cx * 4.4 - uPhase * 0.21, h * 5.6 - uTime * 5.1));
    float tongues = 0.65 + 0.35 * sin(cx * 7.2 + flow1 * 3.5 + uTime * 4.2 + uPhase);

    // Tear-drop flame envelope narrowed sharply toward top
    float widthAtY = mix(0.88, 0.08, pow(max(0.0, h), 0.78));
    float dist = abs(cx + (flow1 - 0.5) * 0.42 * h) / max(0.06, widthAtY);
    float body = smoothstep(1.08, 0.18, dist);

    // Vertical dissolve of licks into wispy tongues near tip
    float lickCut = flow2 * (0.58 + 0.25 * tongues);
    float verticalMask = smoothstep(1.0, 0.12, h - lickCut * 0.48 * pow(max(0.0, h), 1.1));
    float baseRound = smoothstep(0.0, 0.12, h);

    float intensity = clamp(body * verticalMask * baseRound * (1.15 + uBass * 0.42), 0.0, 1.0);
    if (intensity < 0.03) discard;

    // Heat ramp: white-gold core -> bright amber -> ember crimson tip
    float heat = clamp((1.0 - h * 0.85) * 0.72 + (1.0 - dist) * 0.48 + (flow1 - 0.4) * 0.25, 0.0, 1.0);
    vec3 col = mix(uColorTip, uColorMid, smoothstep(0.12, 0.58, heat));
    col = mix(col, uColorCore, smoothstep(0.58, 0.94, heat));

    float alpha = clamp(pow(max(0.0, intensity), 0.85) * 0.92, 0.0, 0.96);
    gl_FragColor = vec4(col * (1.28 + uBass * 0.35), alpha);
  }
`;

const COAL_VERT = /* glsl */ `
  varying vec3 vPos;
  varying vec2 vUv;
  void main() {
    vPos = position;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uBass;
  uniform vec3 uEmberColor;
  varying vec3 vPos;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float n1 = noise(vPos.xz * 10.5);
    float n2 = noise(vPos.xz * 21.0 + 3.1);
    float crack = clamp(1.0 - abs(n1 - n2) * 3.4, 0.0, 1.0);
    float pulse = 0.72 + 0.28 * sin(uTime * 4.8 + uPhase + n1 * 6.0) + uBass * 0.4;
    vec3 ash = vec3(0.06, 0.045, 0.04);
    float glow = pow(max(0.0, crack), 2.1) * pulse;
    vec3 col = ash + uEmberColor * glow * 1.9;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function deriveFlamePalette(flameHex?: string): {core: string; mid: string; tip: string} {
  const base = new THREE.Color(flameHex || '#ff8f22');
  const core = base.clone().lerp(new THREE.Color('#fffbe0'), 0.82);
  const tip = base.clone().lerp(new THREE.Color('#b51a0a'), 0.62);
  return {
    core: `#${core.getHexString()}`,
    mid: `#${base.getHexString()}`,
    tip: `#${tip.getHexString()}`,
  };
}

export function createFlameShaderMaterial(
  flameHex?: string,
  sway = 0.14,
): THREE.ShaderMaterial {
  const palette = deriveFlamePalette(flameHex);
  return new THREE.ShaderMaterial({
    vertexShader: FLAME_VERT,
    fragmentShader: FLAME_FRAG,
    uniforms: {
      uTime: {value: 0},
      uPhase: {value: 0},
      uBass: {value: 0},
      uSway: {value: sway},
      uColorCore: {value: new THREE.Color(palette.core)},
      uColorMid: {value: new THREE.Color(palette.mid)},
      uColorTip: {value: new THREE.Color(palette.tip)},
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createCoalShaderMaterial(flameHex?: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: COAL_VERT,
    fragmentShader: COAL_FRAG,
    uniforms: {
      uTime: {value: 0},
      uPhase: {value: 0},
      uBass: {value: 0},
      uEmberColor: {value: new THREE.Color(flameHex || '#ff6d1c')},
    },
  });
}

// ---------------------------------------------------------------------------
// Shared Pure Geometry Builders (reusable across PropLibrary & MicroScatter)
// ---------------------------------------------------------------------------

/** Curved bulging oak barrel body geometry (base strictly at y = 0). */
export function buildBarrelBodyGeometry(height = 0.88, radius = 0.30): THREE.LatheGeometry {
  const h = height;
  const endR = radius * 0.82;
  const midR = radius * 1.06;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.025),
    new THREE.Vector2(endR * 0.92, 0.025),
    new THREE.Vector2(endR * 0.94, 0.0),
    new THREE.Vector2(endR, 0.0),
    new THREE.Vector2(endR * 1.07, h * 0.14),
    new THREE.Vector2(midR * 0.97, h * 0.33),
    new THREE.Vector2(midR, h * 0.5),
    new THREE.Vector2(midR * 0.97, h * 0.67),
    new THREE.Vector2(endR * 1.07, h * 0.86),
    new THREE.Vector2(endR, h),
    new THREE.Vector2(endR * 0.93, h),
    new THREE.Vector2(endR * 0.91, h - 0.032),
    new THREE.Vector2(0.0, h - 0.032),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

/** Cast-iron brazier pedestal profile (fluted flared stone base, y = 0..0.92). */
function buildPedestalGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.46, 0.09),
    new THREE.Vector2(0.40, 0.14),
    new THREE.Vector2(0.36, 0.19),
    new THREE.Vector2(0.28, 0.25),
    new THREE.Vector2(0.22, 0.34),
    new THREE.Vector2(0.19, 0.56),
    new THREE.Vector2(0.21, 0.72),
    new THREE.Vector2(0.28, 0.80),
    new THREE.Vector2(0.35, 0.86),
    new THREE.Vector2(0.36, 0.92),
    new THREE.Vector2(0.0, 0.92),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

/** Cast-iron fluted brazier bowl profile (thick-walled lip, y = 0..0.44). */
function buildBrazierBowlGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.23, 0.0),
    new THREE.Vector2(0.34, 0.09),
    new THREE.Vector2(0.44, 0.24),
    new THREE.Vector2(0.49, 0.36),
    new THREE.Vector2(0.54, 0.41),
    new THREE.Vector2(0.52, 0.45),
    new THREE.Vector2(0.45, 0.45),
    new THREE.Vector2(0.41, 0.36),
    new THREE.Vector2(0.35, 0.22),
    new THREE.Vector2(0.18, 0.14),
    new THREE.Vector2(0.0, 0.14),
  ];
  const geo = new THREE.LatheGeometry(pts, 16);
  geo.computeVertexNormals();
  return geo;
}

/** Curved wrought-iron wall scroll bracket for lanterns & sconces. */
function buildScrollBracketGeometry(reach = 0.44, drop = 0.26): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, 0.02),
    new THREE.Vector3(0, 0.14, reach * 0.42),
    new THREE.Vector3(0, 0.04, reach * 0.88),
    new THREE.Vector3(0, -drop * 0.18, reach),
    new THREE.Vector3(0, -drop * 0.45, reach * 0.92),
  ]);
  return new THREE.TubeGeometry(curve, 16, 0.022, 8, false);
}

/** Swallow-tail heraldic banner cloth plane with pinned top edge at y = 0. */
export function buildBannerClothGeometry(width: number, height: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 8, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = 0.5 - y / height; // 0 at top crossbar, 1 at bottom tip
    const uNorm = Math.abs(x) / Math.max(0.001, width * 0.5); // 0 center, 1 side edge

    // Gentle waist taper + classic medieval swallow-tail notch at bottom
    const taper = 1.0 - Math.pow(Math.max(0, v), 1.8) * 0.10;
    const notchDepth = height * 0.16 * Math.max(0, 1.0 - uNorm * 1.15) * Math.pow(Math.max(0, v), 3.4);
    // Subtle cloth drape depth curve so rim light catches gentle vertical folds even at wind=0
    const pleatZ = Math.sin(uNorm * Math.PI * 2.5) * 0.028 * Math.min(1, v * 2.0);

    pos.setX(i, x * taper);
    pos.setY(i, y - height * 0.5 + notchDepth);
    pos.setZ(i, pleatZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Faceted beveled chipped rock / rubble stone geometry (centered slightly grounded). */
export function buildFacetedStoneGeometry(radius = 0.18, seed = 1): THREE.BufferGeometry {
  const rng = createSeededRng(seed);
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const dirs = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const key = `${Math.round(vx * 500)}_${Math.round(vy * 500)}_${Math.round(vz * 500)}`;
    let jitter = dirs.get(key);
    if (jitter === undefined) {
      jitter = 0.78 + rng() * 0.36;
      dirs.set(key, jitter);
    }
    const flattenY = vy < 0 ? 0.58 : 0.74;
    pos.setXYZ(i, vx * jitter * 1.16, vy * jitter * flattenY, vz * jitter * 0.96);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    // Shift so lowest vertex sits cleanly at y = 0
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  return geo;
}

/** Ornate beveled shield wall backplate for sconces. */
function buildShieldBackplateGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.24);
  shape.quadraticCurveTo(0.11, 0.22, 0.13, 0.11);
  shape.lineTo(0.11, -0.06);
  shape.quadraticCurveTo(0.08, -0.18, 0, -0.25);
  shape.quadraticCurveTo(-0.08, -0.18, -0.11, -0.06);
  shape.lineTo(-0.13, 0.11);
  shape.quadraticCurveTo(-0.11, 0.22, 0, 0.24);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.center();
  return geo;
}

// ---------------------------------------------------------------------------
// 1. BrazierProp — fluted pedestal + cast-iron bowl + GLSL flame + embers + light
// ---------------------------------------------------------------------------

export interface BrazierPropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  frameState: WorldFrameState;
  flameHex?: string;
  stoneHex?: string;
  trimHex?: string;
  phaseSeed?: number;
  lightEnabled?: boolean;
}

export const BrazierProp: React.FC<BrazierPropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  frameState,
  flameHex = '#ff8b20',
  stoneHex = '#4a4f5c',
  trimHex = '#9c7d48',
  phaseSeed = 0,
  lightEnabled = true,
}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.86, grimeHeight: 0.9, grimeStrength: 0.55}),
    [stoneHex],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#252830', roughness: 0.52, metalness: 0.82}),
    [],
  );
  const trimMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: trimHex, roughness: 0.36, metalness: 0.88}),
    [trimHex],
  );

  const geos = useMemo(() => {
    const pedestal = buildPedestalGeometry();
    const plinth = new RoundedBoxGeometry(1.06, 0.14, 1.06, 3, 0.03);
    const rib = new RoundedBoxGeometry(0.065, 0.44, 0.075, 2, 0.018);
    const bowl = buildBrazierBowlGeometry();
    const bowlRib = new RoundedBoxGeometry(0.045, 0.34, 0.075, 2, 0.015);
    const coalDome = new THREE.SphereGeometry(0.39, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const flameOuter = new THREE.PlaneGeometry(0.66, 0.96, 8, 12);
    flameOuter.translate(0, 0.44, 0);
    const flameInner = new THREE.PlaneGeometry(0.42, 0.72, 6, 10);
    flameInner.translate(0, 0.33, 0);
    const emberGeo = new THREE.OctahedronGeometry(0.022, 0);
    const handleRing = new THREE.TorusGeometry(0.085, 0.016, 8, 14);
    const molding = new THREE.TorusGeometry(0.34, 0.028, 8, 18);
    return {
      pedestal,
      plinth,
      rib,
      bowl,
      bowlRib,
      coalDome,
      flameOuter,
      flameInner,
      emberGeo,
      handleRing,
      molding,
    };
  }, []);

  const flameMatOuter = useMemo(() => createFlameShaderMaterial(flameHex, 0.16), [flameHex]);
  const flameMatInner = useMemo(() => createFlameShaderMaterial('#fff0a8', 0.09), []);
  const coalMat = useMemo(() => createCoalShaderMaterial(flameHex), [flameHex]);
  const emberMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(flameHex).lerp(new THREE.Color('#fff2b0'), 0.48),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [flameHex],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      ironMat.dispose();
      trimMat.dispose();
      flameMatOuter.dispose();
      flameMatInner.dispose();
      coalMat.dispose();
      emberMat.dispose();
    };
  }, [geos, stoneMat, ironMat, trimMat, flameMatOuter, flameMatInner, coalMat, emberMat]);

  const phase = propPhaseOffset(phaseSeed, 1.3);
  const t = frameState.time;
  const bass = Math.max(0, Math.min(1, frameState.subBass));

  flameMatOuter.uniforms.uTime.value = t;
  flameMatOuter.uniforms.uPhase.value = phase;
  flameMatOuter.uniforms.uBass.value = bass;

  flameMatInner.uniforms.uTime.value = t * 1.18 + 2.4;
  flameMatInner.uniforms.uPhase.value = phase + 4.1;
  flameMatInner.uniforms.uBass.value = bass;

  coalMat.uniforms.uTime.value = t;
  coalMat.uniforms.uPhase.value = phase;
  coalMat.uniforms.uBass.value = bass;

  // Deterministic warm flicker curve for practical pointLight
  const flicker =
    1.0 +
    0.16 * Math.sin(t * 7.3 + phase) +
    0.09 * Math.sin(t * 15.1 + phase * 1.9) +
    0.05 * Math.cos(t * 23.4 + phase * 0.7) +
    bass * 0.45;
  const lightIntensity = 4.2 * flicker;

  const embers = useMemo(() => {
    const rng = createSeededRng(Math.floor(phase * 1000) + 17);
    return Array.from({length: 10}, (_, i) => ({
      angle: (i / 10) * Math.PI * 2 + rng() * 0.5,
      radius: 0.08 + rng() * 0.24,
      speed: 0.42 + rng() * 0.36,
      offset: rng(),
      swirl: 0.07 + rng() * 0.11,
      scale: 0.55 + rng() * 0.85,
    }));
  }, [phase]);

  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    // Square beveled stone sub-plinth grounded at y = 0
    el('mesh', {geometry: geos.plinth, material: stoneMat, position: [0, 0.07, 0], castShadow: true, receiveShadow: true}),
    // Sculpted fluted stone pedestal
    el('mesh', {geometry: geos.pedestal, material: stoneMat, position: [0, 0.12, 0], castShadow: true, receiveShadow: true}),
    // 8 raised architectural vertical flute ribs around pedestal shaft
    ...Array.from({length: 8}, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return el('mesh', {
        key: `flute-${i}`,
        geometry: geos.rib,
        material: stoneMat,
        position: [Math.cos(a) * 0.21, 0.62, Math.sin(a) * 0.21],
        rotation: [0, -a, 0],
        castShadow: true,
        receiveShadow: true,
      });
    }),
    // Brass/bronze collar ring beneath iron bowl
    el('mesh', {geometry: geos.molding, material: trimMat, position: [0, 1.03, 0], rotation: [Math.PI / 2, 0, 0], castShadow: true}),
    // Cast-iron carved bowl
    el('mesh', {geometry: geos.bowl, material: ironMat, position: [0, 1.04, 0], castShadow: true, receiveShadow: true}),
    // 6 riveted vertical buttress ribs curving along bowl exterior
    ...Array.from({length: 6}, (_, i) => {
      const a = (i / 6) * Math.PI * 2;
      return el('mesh', {
        key: `brib-${i}`,
        geometry: geos.bowlRib,
        material: trimMat,
        position: [Math.cos(a) * 0.42, 1.28, Math.sin(a) * 0.42],
        rotation: [0, -a + Math.PI / 2, 0.42],
        castShadow: true,
      });
    }),
    // Twin forged carry handles
    el('mesh', {geometry: geos.handleRing, material: trimMat, position: [0.51, 1.38, 0], rotation: [0, Math.PI / 2, 0.28]}),
    el('mesh', {geometry: geos.handleRing, material: trimMat, position: [-0.51, 1.38, 0], rotation: [0, Math.PI / 2, -0.28]}),
    // Glowing cracked coal bed
    el('mesh', {geometry: geos.coalDome, material: coalMat, position: [0, 1.28, 0], scale: [1, 0.48, 1]}),
    // Crossed multi-tongue GLSL flame sheets (reads lush from 360° camera orbits)
    ...[0, Math.PI / 3, (Math.PI * 2) / 3].map((ry, i) =>
      el('mesh', {
        key: `flm-o-${i}`,
        geometry: geos.flameOuter,
        material: flameMatOuter,
        position: [0, 1.36, 0],
        rotation: [0, ry, 0],
      }),
    ),
    ...[Math.PI / 6, (Math.PI * 5) / 6].map((ry, i) =>
      el('mesh', {
        key: `flm-i-${i}`,
        geometry: geos.flameInner,
        material: flameMatInner,
        position: [0, 1.36, 0],
        rotation: [0, ry, 0],
      }),
    ),
    // Rising deterministic curling ember wisps
    ...embers.map((e, i) => {
      const p = (t * e.speed + e.offset) % 1;
      const y = 1.46 + p * 1.45;
      const r = e.radius + p * e.swirl * 1.6;
      const a = e.angle + p * 3.8 + Math.sin(t * 2.1 + i) * 0.35;
      const s = e.scale * Math.sin(p * Math.PI) * (1 + bass * 0.4);
      return el('mesh', {
        key: `emb-${i}`,
        geometry: geos.emberGeo,
        material: emberMat,
        position: [Math.cos(a) * r, y, Math.sin(a) * r],
        scale: [s, s * 1.6, s],
      });
    }),
    // Warm flickering practical bounce light
    lightEnabled &&
      el('pointLight', {
        position: [0, 1.88, 0],
        color: flameHex,
        intensity: lightIntensity,
        distance: 9.5,
        decay: 2,
      }),
  );
};

// ---------------------------------------------------------------------------
// 2. HangingLanternProp — curved wrought-iron bracket + beveled glass + wind sway
// ---------------------------------------------------------------------------

export interface HangingLanternPropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  frameState: WorldFrameState;
  glowHex?: string;
  phaseSeed?: number;
  mountWall?: boolean;
  chainLength?: number;
  lightEnabled?: boolean;
}

export const HangingLanternProp: React.FC<HangingLanternPropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  frameState,
  glowHex = '#ffba52',
  phaseSeed = 0,
  mountWall = false,
  chainLength = 0.42,
  lightEnabled = true,
}) => {
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#20242d', roughness: 0.48, metalness: 0.85}),
    [],
  );
  const brassMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#a5844c', roughness: 0.35, metalness: 0.88}),
    [],
  );

  const geos = useMemo(() => {
    const bracket = buildScrollBracketGeometry(0.46, 0.22);
    const backplate = buildShieldBackplateGeometry();
    const link = new THREE.TorusGeometry(0.032, 0.0085, 6, 12);
    const capTop = new THREE.ConeGeometry(0.24, 0.20, 6);
    const capRim = new THREE.CylinderGeometry(0.255, 0.22, 0.055, 6);
    const spire = new THREE.ConeGeometry(0.038, 0.14, 6);
    const basePan = new THREE.CylinderGeometry(0.185, 0.10, 0.11, 6);
    const dropFinial = new THREE.ConeGeometry(0.04, 0.11, 6);
    const mullion = new RoundedBoxGeometry(0.022, 0.36, 0.022, 1, 0.006);
    const glassPane = new THREE.CylinderGeometry(0.175, 0.14, 0.33, 6);
    const coreFlame = new THREE.OctahedronGeometry(0.068, 1);
    const glowHalo = new THREE.SphereGeometry(0.15, 12, 10);
    return {
      bracket,
      backplate,
      link,
      capTop,
      capRim,
      spire,
      basePan,
      dropFinial,
      mullion,
      glassPane,
      coreFlame,
      glowHalo,
    };
  }, []);

  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(glowHex).lerp(new THREE.Color('#fff2d2'), 0.45),
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 1.85,
        roughness: 0.22,
        metalness: 0.05,
        transparent: true,
        opacity: 0.86,
      }),
    [glowHex],
  );
  const coreMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fffbe2'),
        transparent: true,
        opacity: 0.95,
      }),
    [],
  );
  const haloMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(glowHex),
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [glowHex],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      ironMat.dispose();
      brassMat.dispose();
      glassMat.dispose();
      coreMat.dispose();
      haloMat.dispose();
    };
  }, [geos, ironMat, brassMat, glassMat, coreMat, haloMat]);

  const phase = propPhaseOffset(phaseSeed, 2.7);
  const t = frameState.time;
  const bass = Math.max(0, Math.min(1, frameState.subBass));
  const flicker = 0.94 + 0.07 * Math.sin(t * 8.4 + phase) + 0.04 * Math.sin(t * 17.2 + phase) + bass * 0.22;

  glassMat.emissiveIntensity = 1.75 * flicker;
  haloMat.opacity = 0.22 * flicker;

  // Deterministic wind-pendulum sway around bracket hook pivot
  const swayZ = Math.sin(t * 1.45 + phase) * (0.075 + bass * 0.04) + Math.sin(t * 2.9 + phase * 1.7) * 0.02;
  const swayX = Math.cos(t * 1.12 + phase * 0.8) * 0.035;

  const pivotOffset: [number, number, number] = mountWall ? [0, -0.09, 0.42] : [0, 0, 0];
  const linkCount = Math.max(2, Math.round(chainLength / 0.055));
  const bodyY = -(linkCount * 0.055) - 0.14;
  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    mountWall &&
      el(
        'group',
        null,
        el('mesh', {geometry: geos.backplate, material: ironMat, position: [0, 0.05, 0.02], castShadow: true}),
        el('mesh', {geometry: geos.bracket, material: ironMat, castShadow: true}),
      ),
    // Swaying lantern pendulum anchored cleanly at hook pivot
    el(
      'group',
      {position: pivotOffset, rotation: [swayX, 0, swayZ]},
      // Interlocking forged chain links
      ...Array.from({length: linkCount}, (_, i) =>
        el('mesh', {
          key: `lnk-${i}`,
          geometry: geos.link,
          material: ironMat,
          position: [0, -i * 0.055 - 0.025, 0],
          rotation: [0, (i % 2) * (Math.PI / 2), 0],
        }),
      ),
      // Hexagonal beveled lantern cage
      el(
        'group',
        {position: [0, bodyY, 0]},
        el('mesh', {geometry: geos.spire, material: brassMat, position: [0, 0.34, 0], castShadow: true}),
        el('mesh', {geometry: geos.capTop, material: ironMat, position: [0, 0.21, 0], castShadow: true}),
        el('mesh', {geometry: geos.capRim, material: ironMat, position: [0, 0.11, 0], castShadow: true}),
        // Glowing beveled glass pane cylinder
        el('mesh', {geometry: geos.glassPane, material: glassMat, position: [0, -0.07, 0]}),
        // Luminous filament inner core + soft additive halo
        el('mesh', {geometry: geos.coreFlame, material: coreMat, position: [0, -0.06, 0], scale: [0.85, 1.45 * flicker, 0.85]}),
        el('mesh', {geometry: geos.glowHalo, material: haloMat, position: [0, -0.06, 0]}),
        // 6 forged corner cage mullions
        ...Array.from({length: 6}, (_, i) => {
          const a = (i / 6) * Math.PI * 2;
          return el('mesh', {
            key: `mul-${i}`,
            geometry: geos.mullion,
            material: ironMat,
            position: [Math.cos(a) * 0.175, -0.07, Math.sin(a) * 0.175],
            rotation: [0, -a, 0],
            castShadow: true,
          });
        }),
        el('mesh', {geometry: geos.basePan, material: ironMat, position: [0, -0.28, 0], castShadow: true}),
        el('mesh', {
          geometry: geos.dropFinial,
          material: brassMat,
          position: [0, -0.39, 0],
          rotation: [Math.PI, 0, 0],
        }),
        lightEnabled &&
          el('pointLight', {
            position: [0, -0.06, 0],
            color: glowHex,
            intensity: 2.3 * flicker,
            distance: 7.5,
            decay: 2,
          }),
      ),
    ),
  );
};

// ---------------------------------------------------------------------------
// 3. WindBannerProp — subdivided royal cloth pennant + gold trim + finials
// ---------------------------------------------------------------------------

export interface WindBannerPropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  frameState: WorldFrameState;
  colorHex?: string;
  trimHex?: string;
  width?: number;
  height?: number;
  phaseSeed?: number;
  wallMounted?: boolean;
}

export const WindBannerProp: React.FC<WindBannerPropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  frameState,
  colorHex = '#7c1824',
  trimHex = '#c89b44',
  width = 0.92,
  height = 2.45,
  phaseSeed = 0,
  wallMounted = false,
}) => {
  const phase = propPhaseOffset(phaseSeed, 3.1);
  // Memoize royalBanner material & update deterministic windTime in-place (zero per-frame allocations!)
  const clothMat = useMemo(
    () =>
      getWeatheringMaterial('royalBanner', {
        colorHex,
        wind: true,
        windTime: 0,
        windStrength: 0.16,
        side: THREE.DoubleSide,
      }),
    [colorHex],
  );
  setMaterialWindTime(
    clothMat,
    frameState.time + phase * 0.37,
    0.16 + Math.max(0, Math.min(1, frameState.subBass)) * 0.08,
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#252830', roughness: 0.48, metalness: 0.85}),
    [],
  );
  const goldMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: trimHex, roughness: 0.30, metalness: 0.92}),
    [trimHex],
  );
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: '#3f4552', roughness: 0.85}),
    [],
  );

  const poleHeight = wallMounted ? 0.5 : Math.max(height + 1.05, 3.6);
  const crossY = wallMounted ? 0 : poleHeight - 0.32;

  const geos = useMemo(() => {
    const cloth = buildBannerClothGeometry(width, height);
    const pole = new THREE.CylinderGeometry(0.036, 0.048, poleHeight, 10);
    const crossbar = new THREE.CylinderGeometry(0.024, 0.024, width + 0.30, 10);
    crossbar.rotateZ(Math.PI / 2);
    const finialOrb = new THREE.SphereGeometry(0.055, 10, 8);
    const spear = new THREE.ConeGeometry(0.048, 0.24, 6);
    const trimTop = new RoundedBoxGeometry(width + 0.04, 0.055, 0.045, 2, 0.012);
    const trimBot = new RoundedBoxGeometry(width * 0.86, 0.042, 0.036, 2, 0.01);
    const crest = new THREE.OctahedronGeometry(Math.min(width, height) * 0.14, 0);
    const plinth = new RoundedBoxGeometry(0.56, 0.16, 0.56, 2, 0.03);
    const collar = new THREE.CylinderGeometry(0.10, 0.18, 0.18, 8);
    const wallPin = new RoundedBoxGeometry(0.10, 0.10, 0.28, 2, 0.02);
    const loopRing = new THREE.TorusGeometry(0.038, 0.008, 6, 12);
    return {cloth, pole, crossbar, finialOrb, spear, trimTop, trimBot, crest, plinth, collar, wallPin, loopRing};
  }, [width, height, poleHeight]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  useEffect(() => {
    return () => {
      clothMat.dispose();
      ironMat.dispose();
      goldMat.dispose();
      stoneMat.dispose();
    };
  }, [clothMat, ironMat, goldMat, stoneMat]);

  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];
  const clothZ = wallMounted ? 0.24 : 0.06;

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    !wallMounted &&
      el(
        'group',
        null,
        el('mesh', {geometry: geos.plinth, material: stoneMat, position: [0, 0.08, 0], castShadow: true, receiveShadow: true}),
        el('mesh', {geometry: geos.collar, material: ironMat, position: [0, 0.24, 0], castShadow: true}),
        el('mesh', {geometry: geos.pole, material: ironMat, position: [0, poleHeight * 0.5, 0], castShadow: true}),
        el('mesh', {geometry: geos.spear, material: goldMat, position: [0, poleHeight + 0.11, 0], castShadow: true}),
      ),
    wallMounted &&
      el(
        'group',
        null,
        el('mesh', {geometry: geos.wallPin, material: ironMat, position: [-width * 0.34, crossY, 0.12], castShadow: true}),
        el('mesh', {geometry: geos.wallPin, material: ironMat, position: [width * 0.34, crossY, 0.12], castShadow: true}),
      ),
    // Crossbar + gold turned finials + hanging rings
    el(
      'group',
      {position: [0, crossY, clothZ]},
      el('mesh', {geometry: geos.crossbar, material: goldMat, castShadow: true}),
      el('mesh', {geometry: geos.finialOrb, material: goldMat, position: [-(width * 0.5 + 0.16), 0, 0], castShadow: true}),
      el('mesh', {geometry: geos.finialOrb, material: goldMat, position: [width * 0.5 + 0.16, 0, 0], castShadow: true}),
      ...[-0.36, -0.12, 0.12, 0.36].map((frac, i) =>
        el('mesh', {
          key: `rng-${i}`,
          geometry: geos.loopRing,
          material: goldMat,
          position: [frac * width, -0.02, 0],
          rotation: [0, Math.PI / 2, 0],
        }),
      ),
      // Top gold hem bar pinned cleanly along crossbar
      el('mesh', {geometry: geos.trimTop, material: goldMat, position: [0, -0.05, 0.008], castShadow: true}),
      // Subdivided vertical cloth pennant with weathered royalBanner wind shader
      el('mesh', {
        geometry: geos.cloth,
        material: clothMat,
        position: [0, -0.05, 0],
        castShadow: true,
        receiveShadow: true,
      }),
      // Subtle lower gold trim hem bar + diamond heraldic emblem
      el('mesh', {
        geometry: geos.trimBot,
        material: goldMat,
        position: [0, -0.05 - height * 0.72, 0.022],
      }),
      el('mesh', {
        geometry: geos.crest,
        material: goldMat,
        position: [0, -0.05 - height * 0.34, 0.025],
        scale: [0.85, 1.35, 0.18],
      }),
    ),
  );
};

// ---------------------------------------------------------------------------
// 4. WallSconceProp — ornate wrought-iron sconce + warm amber flame glass
// ---------------------------------------------------------------------------

export interface WallSconcePropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  frameState: WorldFrameState;
  glowHex?: string;
  phaseSeed?: number;
  lightEnabled?: boolean;
}

export const WallSconceProp: React.FC<WallSconcePropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  frameState,
  glowHex = '#ffaa3d',
  phaseSeed = 0,
  lightEnabled = true,
}) => {
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#22262f', roughness: 0.48, metalness: 0.85}),
    [],
  );
  const brassMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#a5844c', roughness: 0.34, metalness: 0.9}),
    [],
  );
  const geos = useMemo(() => {
    const plate = buildShieldBackplateGeometry();
    const arm = buildScrollBracketGeometry(0.28, 0.10);
    const cup = new THREE.CylinderGeometry(0.095, 0.042, 0.09, 10);
    const glass = new THREE.CylinderGeometry(0.088, 0.068, 0.22, 8);
    const cap = new THREE.ConeGeometry(0.11, 0.09, 8);
    const flame = new THREE.PlaneGeometry(0.12, 0.22, 4, 8);
    flame.translate(0, 0.10, 0);
    return {plate, arm, cup, glass, cap, flame};
  }, []);

  const flameMat = useMemo(() => createFlameShaderMaterial(glowHex, 0.08), [glowHex]);
  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(glowHex).lerp(new THREE.Color('#fff5dc'), 0.45),
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 1.5,
        roughness: 0.2,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    [glowHex],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      ironMat.dispose();
      brassMat.dispose();
      flameMat.dispose();
      glassMat.dispose();
    };
  }, [geos, ironMat, brassMat, flameMat, glassMat]);

  const phase = propPhaseOffset(phaseSeed, 4.7);
  const t = frameState.time;
  const bass = Math.max(0, Math.min(1, frameState.subBass));
  const flicker = 0.92 + 0.11 * Math.sin(t * 9.5 + phase) + 0.06 * Math.sin(t * 18.2 + phase) + bass * 0.28;

  flameMat.uniforms.uTime.value = t;
  flameMat.uniforms.uPhase.value = phase;
  flameMat.uniforms.uBass.value = bass;
  glassMat.emissiveIntensity = 1.45 * flicker;

  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    el('mesh', {geometry: geos.plate, material: ironMat, position: [0, 0, 0.02], castShadow: true}),
    el('mesh', {geometry: geos.arm, material: ironMat, position: [0, -0.02, 0], castShadow: true}),
    el(
      'group',
      {position: [0, 0.02, 0.28]},
      el('mesh', {geometry: geos.cup, material: brassMat, position: [0, -0.06, 0], castShadow: true}),
      el('mesh', {geometry: geos.flame, material: flameMat, position: [0, -0.02, 0]}),
      el('mesh', {geometry: geos.flame, material: flameMat, position: [0, -0.02, 0], rotation: [0, Math.PI / 2, 0]}),
      el('mesh', {geometry: geos.glass, material: glassMat, position: [0, 0.09, 0]}),
      el('mesh', {geometry: geos.cap, material: ironMat, position: [0, 0.24, 0], castShadow: true}),
      lightEnabled &&
        el('pointLight', {
          position: [0, 0.12, 0.08],
          color: glowHex,
          intensity: 1.85 * flicker,
          distance: 6.2,
          decay: 2,
        }),
    ),
  );
};

// ---------------------------------------------------------------------------
// 5. CrateProp — braced beveled wooden crate with iron corner studs
// ---------------------------------------------------------------------------

export interface CratePropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  size?: number;
}

export const CrateProp: React.FC<CratePropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  size = 0.72,
}) => {
  const timberMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: '#5a3d28', roughness: 0.86, grimeHeight: 0.45, grimeStrength: 0.4}),
    [],
  );
  const trimTimberMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: '#3f2919', roughness: 0.9}),
    [],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#252830', roughness: 0.55, metalness: 0.8}),
    [],
  );

  const geos = useMemo(() => {
    const s = size;
    const batten = s * 0.11;
    const core = new RoundedBoxGeometry(s * 0.90, s * 0.90, s * 0.90, 2, s * 0.025);
    const vPost = new RoundedBoxGeometry(batten, s, batten, 2, s * 0.015);
    const hRail = new RoundedBoxGeometry(s, batten, batten, 2, s * 0.015);
    const brace = new RoundedBoxGeometry(s * 1.10, batten * 0.82, s * 0.045, 1, s * 0.01);
    const stud = new RoundedBoxGeometry(s * 0.048, s * 0.048, s * 0.03, 1, s * 0.008);
    return {core, vPost, hRail, brace, stud};
  }, [size]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      timberMat.dispose();
      trimTimberMat.dispose();
      ironMat.dispose();
    };
  }, [geos, timberMat, trimTimberMat, ironMat]);

  const half = size * 0.5;
  const edge = size * 0.445;
  const faceZ = size * 0.458;
  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    el(
      'group',
      {position: [0, half, 0]},
      // Inner recessed planked box core
      el('mesh', {geometry: geos.core, material: timberMat, castShadow: true, receiveShadow: true}),
      // 4 vertical corner framing posts
      ...[
        [-edge, -edge],
        [edge, -edge],
        [-edge, edge],
        [edge, edge],
      ].map(([cx, cz], i) =>
        el('mesh', {key: `vp-${i}`, geometry: geos.vPost, material: trimTimberMat, position: [cx, 0, cz], castShadow: true}),
      ),
      // Top & bottom horizontal perimeter rails
      ...[-edge, edge].flatMap((ry, yi) => [
        el('mesh', {key: `hrz-${yi}-0`, geometry: geos.hRail, material: trimTimberMat, position: [0, ry, edge], castShadow: true}),
        el('mesh', {key: `hrz-${yi}-1`, geometry: geos.hRail, material: trimTimberMat, position: [0, ry, -edge], castShadow: true}),
        el('mesh', {
          key: `hrx-${yi}-0`,
          geometry: geos.hRail,
          material: trimTimberMat,
          position: [edge, ry, 0],
          rotation: [0, Math.PI / 2, 0],
          castShadow: true,
        }),
        el('mesh', {
          key: `hrx-${yi}-1`,
          geometry: geos.hRail,
          material: trimTimberMat,
          position: [-edge, ry, 0],
          rotation: [0, Math.PI / 2, 0],
          castShadow: true,
        }),
      ]),
      // Diagonal bracing battens on all 4 vertical faces
      ...[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((ry, i) =>
        el(
          'group',
          {key: `br-${i}`, rotation: [0, ry, 0]},
          el('mesh', {
            geometry: geos.brace,
            material: trimTimberMat,
            position: [0, 0, faceZ],
            rotation: [0, 0, Math.PI / 4],
            castShadow: true,
          }),
          el('mesh', {geometry: geos.stud, material: ironMat, position: [-edge, edge, faceZ + 0.025]}),
          el('mesh', {geometry: geos.stud, material: ironMat, position: [edge, -edge, faceZ + 0.025]}),
        ),
      ),
    ),
  );
};

// ---------------------------------------------------------------------------
// 6. BarrelProp — iron-banded bulging oak barrel (strictly grounded at y = 0)
// ---------------------------------------------------------------------------

export interface BarrelPropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  height?: number;
  radius?: number;
}

export const BarrelProp: React.FC<BarrelPropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  height = 0.88,
  radius = 0.30,
}) => {
  const oakMat = useMemo(
    () => getWeatheringMaterial('darkTimber', {colorHex: '#593822', roughness: 0.82, grimeHeight: 0.5, grimeStrength: 0.42}),
    [],
  );
  const ironMat = useMemo(
    () => getWeatheringMaterial('castIron', {colorHex: '#23262e', roughness: 0.50, metalness: 0.84}),
    [],
  );

  const geos = useMemo(() => {
    const body = buildBarrelBodyGeometry(height, radius);
    const hoopTop = new THREE.TorusGeometry(radius * 0.865, 0.017, 6, 20);
    const hoopMid = new THREE.TorusGeometry(radius * 1.005, 0.018, 6, 20);
    const bung = new THREE.CylinderGeometry(0.026, 0.022, 0.04, 8);
    return {body, hoopTop, hoopMid, bung};
  }, [height, radius]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      oakMat.dispose();
      ironMat.dispose();
    };
  }, [geos, oakMat, ironMat]);

  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    el('mesh', {geometry: geos.body, material: oakMat, castShadow: true, receiveShadow: true}),
    el('mesh', {geometry: geos.hoopTop, material: ironMat, position: [0, height * 0.11, 0], rotation: [Math.PI / 2, 0, 0]}),
    el('mesh', {geometry: geos.hoopMid, material: ironMat, position: [0, height * 0.31, 0], rotation: [Math.PI / 2, 0, 0]}),
    el('mesh', {geometry: geos.hoopMid, material: ironMat, position: [0, height * 0.69, 0], rotation: [Math.PI / 2, 0, 0]}),
    el('mesh', {geometry: geos.hoopTop, material: ironMat, position: [0, height * 0.89, 0], rotation: [Math.PI / 2, 0, 0]}),
    el('mesh', {
      geometry: geos.bung,
      material: ironMat,
      position: [0, height * 0.5, radius * 1.055],
      rotation: [Math.PI / 2, 0, 0],
    }),
  );
};

// ---------------------------------------------------------------------------
// 7. RubbleClusterProp — deterministic multi-stone beveled rubble cluster
// ---------------------------------------------------------------------------

export interface RubbleClusterPropProps {
  position?: [number, number, number];
  rotationY?: number;
  scale?: number | [number, number, number];
  stoneHex?: string;
  seed?: number;
}

export const RubbleClusterProp: React.FC<RubbleClusterPropProps> = ({
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  stoneHex = '#484d59',
  seed = 101,
}) => {
  const stoneMat = useMemo(
    () => getWeatheringMaterial('weatheredStone', {colorHex: stoneHex, roughness: 0.9, grimeHeight: 0.35, grimeStrength: 0.5}),
    [stoneHex],
  );

  const pieces = useMemo(() => {
    const rng = createSeededRng(seed);
    const count = 6 + Math.floor(rng() * 3);
    const list: Array<{geo: THREE.BufferGeometry; pos: [number, number, number]; rot: [number, number, number]}> = [];
    for (let i = 0; i < count; i++) {
      const isSlab = i === 0;
      const r = isSlab ? 0.25 + rng() * 0.1 : 0.09 + rng() * 0.13;
      const geo = isSlab
        ? new RoundedBoxGeometry(r * 2.1, r * 0.9, r * 1.35, 2, r * 0.16)
        : buildFacetedStoneGeometry(r, seed + i * 37);
      const ang = (i / count) * Math.PI * 2 + rng() * 0.6;
      const dist = isSlab ? 0 : 0.18 + rng() * 0.30;
      const y = isSlab ? r * 0.32 : -0.015;
      list.push({
        geo,
        pos: [Math.cos(ang) * dist, y, Math.sin(ang) * dist],
        rot: isSlab ? [0.12, rng() * Math.PI, -0.08] : [rng() * 0.25, rng() * Math.PI * 2, rng() * 0.25],
      });
    }
    return list;
  }, [seed]);

  useEffect(() => {
    return () => {
      pieces.forEach((p) => p.geo.dispose());
      stoneMat.dispose();
    };
  }, [pieces, stoneMat]);

  const scaleArr: [number, number, number] = Array.isArray(scale) ? scale : [scale, scale, scale];

  return el(
    'group',
    {position, rotation: [0, rotationY, 0], scale: scaleArr},
    ...pieces.map((p, i) =>
      el('mesh', {
        key: `rbl-${i}`,
        geometry: p.geo,
        material: stoneMat,
        position: p.pos,
        rotation: p.rot,
        castShadow: true,
        receiveShadow: true,
      }),
    ),
  );
};
